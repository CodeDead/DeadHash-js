mod cancel;
mod export;
mod hasher;

use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use cancel::{FileHashCancelState, FilesHashCancelState, HashCancelState, TextHashCancelState};
use export::{FileExportEntry, save_exported_file, serialize_hashes, serialize_multi_file_hashes};
use hasher::{
    HashOptions, HashOutcome, HashProgress, HashResult, hash_bytes_cancellable,
    hash_file_with_progress, hash_file_with_progress_buffered,
};
use serde::Serialize;
use tauri::Manager;
use tauri::ipc::Channel;
use tauri::path::BaseDirectory;
use tauri_plugin_opener::OpenerExt;

const BATCH_PROGRESS_INTERVAL: Duration = Duration::from_millis(50);

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct FilesHashProgress {
    current_index: usize,
    total_files: usize,
    current_file_path: String,
    file_bytes_processed: u64,
    file_total_bytes: u64,
    file_percentage: f64,
    overall_bytes_processed: u64,
    overall_total_bytes: u64,
    overall_percentage: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "status", rename_all = "camelCase")]
enum FileBatchItemOutcome {
    #[serde(rename_all = "camelCase")]
    Completed {
        path: String,
        hashes: Vec<HashResult>,
        total_bytes: u64,
        elapsed_ms: f64,
    },
    #[serde(rename_all = "camelCase")]
    Error { path: String, error: String },
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "status", rename_all = "camelCase")]
enum FilesHashOutcome {
    #[serde(rename_all = "camelCase")]
    Completed {
        results: Vec<FileBatchItemOutcome>,
        total_bytes: u64,
        elapsed_ms: f64,
    },
    Cancelled,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct ResolvedPaths {
    files: Vec<String>,
    had_directory: bool,
}

struct BatchProgressEmitter<F> {
    last_emit: Option<Instant>,
    on_progress: F,
}

impl<F: FnMut(FilesHashProgress)> BatchProgressEmitter<F> {
    fn new(on_progress: F) -> Self {
        Self {
            last_emit: None,
            on_progress,
        }
    }

    fn emit_if_due(&mut self, force: bool, build: impl FnOnce() -> FilesHashProgress) {
        let should_emit = force
            || self
                .last_emit
                .is_none_or(|prev| prev.elapsed() >= BATCH_PROGRESS_INTERVAL);
        if should_emit {
            (self.on_progress)(build());
            self.last_emit = Some(Instant::now());
        }
    }
}

fn hash_files_batch<F>(
    file_paths: Vec<String>,
    options: &HashOptions,
    cancel_flag: &AtomicBool,
    on_progress: F,
) -> Result<FilesHashOutcome, String>
where
    F: FnMut(FilesHashProgress),
{
    if cancel_flag.load(Ordering::Relaxed) {
        return Ok(FilesHashOutcome::Cancelled);
    }

    let total_files = file_paths.len();
    if total_files == 0 {
        return Ok(FilesHashOutcome::Completed {
            results: Vec::new(),
            total_bytes: 0,
            elapsed_ms: 0.0,
        });
    }

    let mut emitter = BatchProgressEmitter::new(on_progress);
    let mut planned_sizes = Vec::with_capacity(total_files);
    let mut overall_total_bytes: u64 = 0;
    let scan_started_at = Instant::now();
    for p in &file_paths {
        if cancel_flag.load(Ordering::Relaxed) {
            return Ok(FilesHashOutcome::Cancelled);
        }
        let size = fs::metadata(p)
            .ok()
            .filter(|m| m.is_file())
            .map_or(0, |m| m.len());
        planned_sizes.push(size);
        overall_total_bytes = overall_total_bytes.saturating_add(size);

        if emitter.last_emit.unwrap_or(scan_started_at).elapsed() >= BATCH_PROGRESS_INTERVAL {
            emitter.emit_if_due(true, || FilesHashProgress {
                current_index: 0,
                total_files,
                current_file_path: String::new(),
                file_bytes_processed: 0,
                file_total_bytes: 0,
                file_percentage: 0.0,
                overall_bytes_processed: 0,
                overall_total_bytes,
                overall_percentage: 0.0,
            });
        }
    }

    let mut completed_bytes: u64 = 0;
    let mut results = Vec::with_capacity(total_files);
    let started_at = Instant::now();
    let last_file_path = file_paths.last().cloned().unwrap_or_default();
    let mut last_file_bytes: u64 = 0;
    let mut sequential_buffer = Vec::new();

    for (index, file_path) in file_paths.into_iter().enumerate() {
        if cancel_flag.load(Ordering::Relaxed) {
            return Ok(FilesHashOutcome::Cancelled);
        }

        let planned_size = planned_sizes[index];
        emitter.emit_if_due(index == 0, || {
            let initial_overall_percentage = if overall_total_bytes > 0 {
                ((completed_bytes as f64 / overall_total_bytes as f64) * 100.0).clamp(0.0, 99.9)
            } else {
                ((index as f64 / total_files as f64) * 100.0).clamp(0.0, 99.9)
            };
            FilesHashProgress {
                current_index: index,
                total_files,
                current_file_path: file_path.clone(),
                file_bytes_processed: 0,
                file_total_bytes: planned_size,
                file_percentage: 0.0,
                overall_bytes_processed: completed_bytes,
                overall_total_bytes,
                overall_percentage: initial_overall_percentage,
            }
        });

        let path_ref = PathBuf::from(&file_path);
        let base_overall_without_current = overall_total_bytes.saturating_sub(planned_size);
        let outcome = hash_file_with_progress_buffered(
            &path_ref,
            options,
            cancel_flag,
            Some(&mut sequential_buffer),
            |p| {
                emitter.emit_if_due(false, || {
                    let overall_processed = completed_bytes.saturating_add(p.bytes_processed);
                    let effective_overall_total = base_overall_without_current
                        .saturating_add(p.total_bytes)
                        .max(overall_processed);
                    let overall_percentage = if effective_overall_total > 0 {
                        ((overall_processed as f64 / effective_overall_total as f64) * 100.0)
                            .clamp(0.0, 99.9)
                    } else {
                        (((index as f64 + (p.percentage / 100.0)) / total_files as f64) * 100.0)
                            .clamp(0.0, 99.9)
                    };
                    FilesHashProgress {
                        current_index: index,
                        total_files,
                        current_file_path: file_path.clone(),
                        file_bytes_processed: p.bytes_processed,
                        file_total_bytes: p.total_bytes,
                        file_percentage: p.percentage,
                        overall_bytes_processed: overall_processed,
                        overall_total_bytes: effective_overall_total,
                        overall_percentage,
                    }
                });
            },
        );

        match outcome {
            Ok(HashOutcome::Cancelled) => return Ok(FilesHashOutcome::Cancelled),
            Ok(HashOutcome::Completed {
                hashes,
                total_bytes,
                elapsed_ms,
            }) => {
                overall_total_bytes = base_overall_without_current.saturating_add(total_bytes);
                completed_bytes = completed_bytes.saturating_add(total_bytes);
                last_file_bytes = total_bytes;
                results.push(FileBatchItemOutcome::Completed {
                    path: file_path,
                    hashes,
                    total_bytes,
                    elapsed_ms,
                });
            }
            Err(error) => {
                overall_total_bytes = base_overall_without_current;
                last_file_bytes = 0;
                results.push(FileBatchItemOutcome::Error {
                    path: file_path,
                    error,
                });
            }
        }
    }

    if cancel_flag.load(Ordering::Relaxed) {
        return Ok(FilesHashOutcome::Cancelled);
    }

    emitter.emit_if_due(true, || FilesHashProgress {
        current_index: total_files.saturating_sub(1),
        total_files,
        current_file_path: last_file_path,
        file_bytes_processed: last_file_bytes,
        file_total_bytes: last_file_bytes,
        file_percentage: 100.0,
        overall_bytes_processed: completed_bytes,
        overall_total_bytes: completed_bytes,
        overall_percentage: 100.0,
    });

    Ok(FilesHashOutcome::Completed {
        results,
        total_bytes: completed_bytes,
        elapsed_ms: started_at.elapsed().as_secs_f64() * 1000.0,
    })
}

async fn run_cancellable_blocking<T, F>(
    cancel_state: &HashCancelState,
    calc_id: u64,
    cancelled_outcome: T,
    task: F,
) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce(Arc<AtomicBool>) -> Result<T, String> + Send + 'static,
{
    let Some(cancel_flag) = cancel_state.register(calc_id)? else {
        return Ok(cancelled_outcome);
    };

    let task_cancel = Arc::clone(&cancel_flag);
    let join_result = tokio::task::spawn_blocking(move || task(task_cancel)).await;

    cancel_state.clear_if_same(&cancel_flag);

    join_result.map_err(|err| format!("Hash task failed: {err}"))?
}

#[tauri::command]
async fn calculate_file_hash(
    file_path: String,
    options: HashOptions,
    calc_id: u64,
    on_progress: Channel<HashProgress>,
    cancel_state: tauri::State<'_, FileHashCancelState>,
) -> Result<HashOutcome, String> {
    run_cancellable_blocking(
        &cancel_state.0,
        calc_id,
        HashOutcome::Cancelled,
        move |task_cancel| {
            hash_file_with_progress(&PathBuf::from(file_path), &options, &task_cancel, |p| {
                let _ = on_progress.send(p);
            })
        },
    )
    .await
}

#[tauri::command]
fn cancel_file_hash(
    calc_id: Option<u64>,
    cancel_state: tauri::State<'_, FileHashCancelState>,
) -> Result<(), String> {
    cancel_state.0.cancel(calc_id)
}

#[tauri::command]
async fn calculate_files_hash(
    file_paths: Vec<String>,
    options: HashOptions,
    calc_id: u64,
    on_progress: Channel<FilesHashProgress>,
    cancel_state: tauri::State<'_, FilesHashCancelState>,
) -> Result<FilesHashOutcome, String> {
    run_cancellable_blocking(
        &cancel_state.0,
        calc_id,
        FilesHashOutcome::Cancelled,
        move |task_cancel| {
            hash_files_batch(file_paths, &options, &task_cancel, |p| {
                let _ = on_progress.send(p);
            })
        },
    )
    .await
}

#[tauri::command]
fn cancel_files_hash(
    calc_id: Option<u64>,
    cancel_state: tauri::State<'_, FilesHashCancelState>,
) -> Result<(), String> {
    cancel_state.0.cancel(calc_id)
}

fn collect_directory_files(
    dir: &Path,
    recursive: bool,
    visited_dirs: &mut HashSet<PathBuf>,
    seen_files: &mut HashSet<String>,
    out: &mut Vec<String>,
) {
    enum WalkEntry {
        Dir(PathBuf),
        File(PathBuf),
    }

    let mut stack = vec![WalkEntry::Dir(dir.to_path_buf())];

    while let Some(item) = stack.pop() {
        match item {
            WalkEntry::File(file_path) => {
                let path_str = file_path.to_string_lossy().into_owned();
                if seen_files.insert(path_str.clone()) {
                    out.push(path_str);
                }
            }
            WalkEntry::Dir(current_dir) => {
                let canonical =
                    fs::canonicalize(&current_dir).unwrap_or_else(|_| current_dir.clone());
                if !visited_dirs.insert(canonical) {
                    continue;
                }

                let Ok(read_dir) = fs::read_dir(&current_dir) else {
                    continue;
                };

                let mut entries: Vec<PathBuf> = read_dir
                    .filter_map(Result::ok)
                    .map(|entry| entry.path())
                    .collect();
                entries.sort();

                for entry_path in entries.into_iter().rev() {
                    let Ok(metadata) = fs::metadata(&entry_path) else {
                        continue;
                    };
                    if metadata.is_file() {
                        stack.push(WalkEntry::File(entry_path));
                    } else if metadata.is_dir() && recursive {
                        stack.push(WalkEntry::Dir(entry_path));
                    }
                }
            }
        }
    }
}

fn collect_paths_from_inputs(
    paths: &[String],
    recursive: bool,
    expand_directories: bool,
) -> ResolvedPaths {
    let mut files = Vec::new();
    let mut visited_dirs = HashSet::new();
    let mut seen_files = HashSet::new();
    let mut had_directory = false;

    for raw in paths {
        if raw.is_empty() {
            continue;
        }
        let path = Path::new(raw);
        if fs::metadata(path).is_ok_and(|meta| meta.is_dir()) {
            had_directory = true;
            if expand_directories {
                collect_directory_files(
                    path,
                    recursive,
                    &mut visited_dirs,
                    &mut seen_files,
                    &mut files,
                );
            }
        } else if seen_files.insert(raw.clone()) {
            files.push(raw.clone());
        }
    }

    ResolvedPaths {
        files,
        had_directory,
    }
}

#[tauri::command]
async fn resolve_dropped_paths(
    paths: Vec<String>,
    recursive: Option<bool>,
    expand_directories: Option<bool>,
) -> Result<ResolvedPaths, String> {
    let recursive = recursive.unwrap_or(true);
    let expand_directories = expand_directories.unwrap_or(true);
    tokio::task::spawn_blocking(move || {
        collect_paths_from_inputs(&paths, recursive, expand_directories)
    })
    .await
    .map_err(|err| format!("Path resolution task failed: {err}"))
}

#[tauri::command]
async fn calculate_text_hash(
    text: String,
    options: HashOptions,
    calc_id: u64,
    cancel_state: tauri::State<'_, TextHashCancelState>,
) -> Result<HashOutcome, String> {
    run_cancellable_blocking(
        &cancel_state.0,
        calc_id,
        HashOutcome::Cancelled,
        move |task_cancel| {
            let total_bytes = text.len() as u64;
            let started_at = Instant::now();
            let maybe_hashes = hash_bytes_cancellable(text.as_bytes(), &options, &task_cancel)?;
            let elapsed_ms = started_at.elapsed().as_secs_f64() * 1000.0;
            Ok(match maybe_hashes {
                Some(hashes) => HashOutcome::Completed {
                    hashes,
                    total_bytes,
                    elapsed_ms,
                },
                None => HashOutcome::Cancelled,
            })
        },
    )
    .await
}

#[tauri::command]
fn cancel_text_hash(
    calc_id: Option<u64>,
    cancel_state: tauri::State<'_, TextHashCancelState>,
) -> Result<(), String> {
    cancel_state.0.cancel(calc_id)
}

#[tauri::command]
fn reset_hash_calculations(
    file_cancel_state: tauri::State<'_, FileHashCancelState>,
    files_cancel_state: tauri::State<'_, FilesHashCancelState>,
    text_cancel_state: tauri::State<'_, TextHashCancelState>,
) -> Result<(), String> {
    file_cancel_state.0.reset()?;
    files_cancel_state.0.reset()?;
    text_cancel_state.0.reset()?;
    Ok(())
}

#[tauri::command]
async fn export_hashes(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    format: String,
    default_file_name: String,
    hashes: Vec<HashResult>,
) -> Result<bool, String> {
    save_exported_file(app, window, format, default_file_name, move |fmt| {
        serialize_hashes(fmt, &hashes)
    })
    .await
}

#[tauri::command]
async fn export_multi_file_hashes(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    format: String,
    default_file_name: String,
    entries: Vec<FileExportEntry>,
) -> Result<bool, String> {
    save_exported_file(app, window, format, default_file_name, move |fmt| {
        serialize_multi_file_hashes(fmt, &entries)
    })
    .await
}

#[cfg(any(target_os = "linux", test))]
fn is_flatpak_env(flatpak_id: Option<&std::ffi::OsStr>, flatpak_info_exists: bool) -> bool {
    flatpak_id.is_some_and(|value| !value.is_empty()) || flatpak_info_exists
}

fn is_running_in_flatpak() -> bool {
    #[cfg(target_os = "linux")]
    {
        is_flatpak_env(
            std::env::var_os("FLATPAK_ID").as_deref(),
            Path::new("/.flatpak-info").exists(),
        )
    }
    #[cfg(not(target_os = "linux"))]
    {
        false
    }
}

#[cfg(any(target_os = "linux", test))]
fn linux_help_candidates(exe_path: Option<&Path>) -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(prefix) = exe_path.and_then(Path::parent).and_then(Path::parent) {
        candidates.push(prefix.join("lib/DeadHash/docs/help.pdf"));
    }
    candidates.push(PathBuf::from("/app/lib/DeadHash/docs/help.pdf"));
    candidates
}

fn find_existing_file(candidates: impl IntoIterator<Item = PathBuf>) -> Option<PathBuf> {
    candidates.into_iter().find(|path| path.is_file())
}

#[tauri::command]
fn is_flatpak() -> bool {
    is_running_in_flatpak()
}

#[tauri::command]
async fn open_help_documentation(app: tauri::AppHandle) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let mut candidates = Vec::new();
        if let Ok(resource_path) = app.path().resolve("docs/help.pdf", BaseDirectory::Resource) {
            candidates.push(resource_path);
        }

        #[cfg(target_os = "linux")]
        {
            let exe_path = std::env::current_exe().ok();
            candidates.extend(linux_help_candidates(exe_path.as_deref()));
        }

        #[cfg(debug_assertions)]
        {
            candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../docs/help.pdf"));
        }

        let help_path = find_existing_file(candidates).ok_or_else(|| {
            "Help documentation file (docs/help.pdf) could not be found".to_string()
        })?;

        app.opener()
            .open_path(help_path.to_string_lossy(), None::<&str>)
            .map_err(|err| format!("Failed to open help documentation: {err}"))
    })
    .await
    .map_err(|err| format!("Help task failed: {err}"))?
}

pub fn run() {
    tauri::Builder::default()
        .manage(FileHashCancelState::default())
        .manage(FilesHashCancelState::default())
        .manage(TextHashCancelState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_os::init())
        .invoke_handler(tauri::generate_handler![
            calculate_file_hash,
            cancel_file_hash,
            calculate_files_hash,
            cancel_files_hash,
            resolve_dropped_paths,
            calculate_text_hash,
            cancel_text_hash,
            reset_hash_calculations,
            export_hashes,
            export_multi_file_hashes,
            is_flatpak,
            open_help_documentation
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_flatpak_environment() {
        use std::ffi::OsStr;

        assert!(!is_flatpak_env(None, false));
        assert!(!is_flatpak_env(Some(OsStr::new("")), false));
        assert!(is_flatpak_env(
            Some(OsStr::new("com.codedead.deadhash")),
            false
        ));
        assert!(is_flatpak_env(None, true));
    }

    #[test]
    fn resolves_linux_help_candidates_relative_to_prefix() {
        let candidates = linux_help_candidates(Some(Path::new("/usr/local/bin/deadhash")));
        assert_eq!(
            candidates[0],
            PathBuf::from("/usr/local/lib/DeadHash/docs/help.pdf")
        );
        assert!(candidates.contains(&PathBuf::from("/app/lib/DeadHash/docs/help.pdf")));
    }

    #[test]
    fn finds_first_existing_candidate_file() {
        let missing =
            std::env::temp_dir().join(format!("deadhash_missing_help_{}.pdf", std::process::id()));
        let existing =
            std::env::temp_dir().join(format!("deadhash_existing_help_{}.pdf", std::process::id()));
        fs::write(&existing, b"%PDF-1.4").unwrap();

        let resolved = find_existing_file([missing.clone(), existing.clone()]);
        assert_eq!(resolved.as_deref(), Some(existing.as_path()));
        assert_eq!(find_existing_file([missing]), None);

        let _ = fs::remove_file(&existing);
    }

    #[test]
    fn hashes_multiple_files_with_progress_and_error_resilience() {
        let dir = std::env::temp_dir().join(format!("deadhash_batch_test_{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let file_a = dir.join("a.txt");
        let file_b = dir.join("b.txt");
        let missing = dir.join("does_not_exist.txt");
        fs::write(&file_a, b"hello").unwrap();
        fs::write(&file_b, b"").unwrap();

        let options = HashOptions {
            md5: true,
            ..HashOptions::default()
        };
        let cancel_flag = AtomicBool::new(false);
        let mut progress_events = Vec::new();

        let outcome = hash_files_batch(
            vec![
                file_a.to_string_lossy().into_owned(),
                missing.to_string_lossy().into_owned(),
                file_b.to_string_lossy().into_owned(),
            ],
            &options,
            &cancel_flag,
            |p| progress_events.push(p),
        )
        .unwrap();

        match outcome {
            FilesHashOutcome::Completed {
                results,
                total_bytes,
                ..
            } => {
                assert_eq!(total_bytes, 5);
                assert_eq!(results.len(), 3);
                match &results[0] {
                    FileBatchItemOutcome::Completed { hashes, .. } => {
                        assert_eq!(hashes[0].hash_type, "MD5");
                        assert_eq!(hashes[0].hash, "5d41402abc4b2a76b9719d911017c592");
                    }
                    other => panic!("Expected completed result for file_a, got {other:?}"),
                }
                assert!(matches!(results[1], FileBatchItemOutcome::Error { .. }));
                match &results[2] {
                    FileBatchItemOutcome::Completed {
                        hashes,
                        total_bytes,
                        ..
                    } => {
                        assert_eq!(*total_bytes, 0);
                        assert_eq!(hashes[0].hash, "d41d8cd98f00b204e9800998ecf8427e");
                    }
                    other => panic!("Expected completed result for file_b, got {other:?}"),
                }
            }
            FilesHashOutcome::Cancelled => panic!("Expected completed batch"),
        }

        assert!(
            progress_events
                .last()
                .is_some_and(|p| (p.overall_percentage - 100.0).abs() < f64::EPSILON)
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn cancels_multi_file_hashing_cleanly() {
        let cancel_flag = AtomicBool::new(true);
        let options = HashOptions {
            sha256: true,
            ..HashOptions::default()
        };
        let outcome = hash_files_batch(
            vec!["/nonexistent/file.bin".into()],
            &options,
            &cancel_flag,
            |_| {},
        )
        .unwrap();
        assert_eq!(outcome, FilesHashOutcome::Cancelled);
    }

    #[test]
    fn resolves_directories_recursively_and_preserves_regular_files() {
        let dir =
            std::env::temp_dir().join(format!("deadhash_resolve_test_{}", std::process::id()));
        let nested_a = dir.join("a_sub");
        let nested_z = dir.join("sub");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&nested_a).unwrap();
        fs::create_dir_all(&nested_z).unwrap();

        let file_a_sub = nested_a.join("0.txt");
        let file_a = dir.join("a.txt");
        let file_b = dir.join("b.txt");
        let file_c = nested_z.join("c.txt");
        fs::write(&file_a_sub, b"0").unwrap();
        fs::write(&file_a, b"a").unwrap();
        fs::write(&file_b, b"b").unwrap();
        fs::write(&file_c, b"c").unwrap();

        let a_sub_str = file_a_sub.to_string_lossy().into_owned();
        let a_str = file_a.to_string_lossy().into_owned();
        let b_str = file_b.to_string_lossy().into_owned();
        let c_str = file_c.to_string_lossy().into_owned();
        let dir_str = dir.to_string_lossy().into_owned();

        let files_only = collect_paths_from_inputs(&[a_str.clone(), a_str.clone()], true, true);
        assert!(!files_only.had_directory);
        assert_eq!(files_only.files, vec![a_str.clone()]);

        let no_expand_dir =
            collect_paths_from_inputs(&[dir_str.clone(), a_str.clone()], true, false);
        assert!(no_expand_dir.had_directory);
        assert_eq!(no_expand_dir.files, vec![a_str.clone()]);

        let shallow = collect_paths_from_inputs(std::slice::from_ref(&dir_str), false, true);
        assert!(shallow.had_directory);
        assert_eq!(shallow.files, vec![a_str.clone(), b_str.clone()]);

        let deep = collect_paths_from_inputs(std::slice::from_ref(&dir_str), true, true);
        assert!(deep.had_directory);
        assert_eq!(deep.files, vec![a_str, a_sub_str, b_str, c_str]);

        #[cfg(unix)]
        {
            use std::os::unix::fs::symlink;
            let loop_link = nested_z.join("loop_back");
            symlink(&dir, &loop_link).unwrap();
            let with_loop = collect_paths_from_inputs(std::slice::from_ref(&dir_str), true, true);
            assert!(with_loop.had_directory);
            assert_eq!(with_loop.files.len(), 4);
        }

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn throttles_batch_progress_emissions_for_many_small_files() {
        let dir =
            std::env::temp_dir().join(format!("deadhash_throttle_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let mut paths = Vec::with_capacity(200);
        for i in 0..200 {
            let file_path = dir.join(format!("file_{i:03}.txt"));
            fs::write(&file_path, b"hello").unwrap();
            paths.push(file_path.to_string_lossy().into_owned());
        }

        let options = HashOptions {
            md5: true,
            ..HashOptions::default()
        };
        let cancel_flag = AtomicBool::new(false);
        let mut events = Vec::new();

        let outcome = hash_files_batch(paths, &options, &cancel_flag, |p| events.push(p)).unwrap();
        match outcome {
            FilesHashOutcome::Completed {
                results,
                total_bytes,
                ..
            } => {
                assert_eq!(results.len(), 200);
                assert_eq!(total_bytes, 1000);
            }
            FilesHashOutcome::Cancelled => panic!("Expected completed batch"),
        }

        // Unthrottled code emitted 3 * 200 + 1 = 601 events; throttled must emit far fewer.
        assert!(events.len() >= 2, "Expected initial and final events");
        assert!(
            events.len() < 100,
            "Expected throttled progress events, got {}",
            events.len()
        );
        assert!(events.iter().any(|e| e.overall_total_bytes == 1000));
        assert_eq!(events.last().unwrap().overall_total_bytes, 1000);
        assert_eq!(events.last().unwrap().overall_bytes_processed, 1000);
        assert!((events.last().unwrap().overall_percentage - 100.0).abs() < f64::EPSILON);

        let _ = fs::remove_dir_all(&dir);
    }
}
