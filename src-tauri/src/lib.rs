mod hasher;

use std::collections::{HashMap, HashSet};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use hasher::{
    FileHashOutcome, HashOptions, HashProgress, HashResult, hash_bytes_cancellable,
    hash_file_with_progress,
};
use serde::{Deserialize, Serialize};
use tauri::Manager;
use tauri::ipc::Channel;
use tauri::path::BaseDirectory;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

static TEMP_FILE_COUNTER: AtomicU64 = AtomicU64::new(0);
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

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct FileExportEntry {
    file_name: String,
    file_path: String,
    hashes: Vec<HashResult>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "status", rename_all = "camelCase")]
enum TextHashOutcome {
    #[serde(rename_all = "camelCase")]
    Completed {
        hashes: Vec<HashResult>,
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

struct ActiveCalculation {
    calc_id: u64,
    cancel_flag: Arc<AtomicBool>,
}

#[derive(Default)]
struct CancelTracker {
    active: Option<ActiveCalculation>,
    highest_registered_id: u64,
    pending_cancellations: HashSet<u64>,
}

#[derive(Default)]
struct HashCancelState(Mutex<CancelTracker>);

impl HashCancelState {
    fn register(&self, calc_id: u64) -> Result<Option<Arc<AtomicBool>>, String> {
        let mut guard = self
            .0
            .lock()
            .map_err(|_| "Failed to acquire cancellation lock".to_string())?;

        if guard.pending_cancellations.remove(&calc_id) || calc_id <= guard.highest_registered_id {
            return Ok(None);
        }

        guard.highest_registered_id = calc_id;
        guard.pending_cancellations.retain(|&id| id > calc_id);

        let cancel_flag = Arc::new(AtomicBool::new(false));
        if let Some(previous) = guard.active.replace(ActiveCalculation {
            calc_id,
            cancel_flag: Arc::clone(&cancel_flag),
        }) {
            previous.cancel_flag.store(true, Ordering::Relaxed);
        }
        Ok(Some(cancel_flag))
    }

    fn cancel(&self, calc_id: Option<u64>) -> Result<(), String> {
        let mut guard = self
            .0
            .lock()
            .map_err(|_| "Failed to acquire cancellation lock".to_string())?;

        match calc_id {
            Some(id) => {
                if let Some(active) = guard.active.as_ref()
                    && active.calc_id == id
                {
                    active.cancel_flag.store(true, Ordering::Relaxed);
                } else if id > guard.highest_registered_id {
                    guard.pending_cancellations.insert(id);
                }
            }
            None => {
                if let Some(active) = guard.active.as_ref() {
                    active.cancel_flag.store(true, Ordering::Relaxed);
                }
            }
        }
        Ok(())
    }

    fn clear_if_same(&self, cancel_flag: &Arc<AtomicBool>) {
        if let Ok(mut guard) = self.0.lock()
            && guard
                .active
                .as_ref()
                .is_some_and(|active| Arc::ptr_eq(&active.cancel_flag, cancel_flag))
        {
            guard.active = None;
        }
    }

    fn reset(&self) -> Result<(), String> {
        let mut guard = self
            .0
            .lock()
            .map_err(|_| "Failed to acquire cancellation lock".to_string())?;
        if let Some(active) = guard.active.take() {
            active.cancel_flag.store(true, Ordering::Relaxed);
        }
        guard.highest_registered_id = 0;
        guard.pending_cancellations.clear();
        Ok(())
    }
}

#[derive(Default)]
struct FileHashCancelState(HashCancelState);

#[derive(Default)]
struct FilesHashCancelState(HashCancelState);

#[derive(Default)]
struct TextHashCancelState(HashCancelState);

fn export_filter_for_format(format: &str) -> Result<(&'static str, &'static str), String> {
    match format {
        "csv" => Ok(("CSV", "csv")),
        "json" => Ok(("JSON", "json")),
        "html" => Ok(("HTML", "html")),
        "txt" => Ok(("Text", "txt")),
        other => Err(format!("Unsupported export format: {other}")),
    }
}

fn write_file_atomically(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = target
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    let file_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("export");

    let mut temp_path = None;
    let mut temp_file = None;

    for _ in 0..16 {
        let seq = TEMP_FILE_COUNTER.fetch_add(1, Ordering::Relaxed);
        let candidate = parent.join(format!(".{file_name}.tmp.{}.{seq}", std::process::id()));
        match OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&candidate)
        {
            Ok(file) => {
                temp_path = Some(candidate);
                temp_file = Some(file);
                break;
            }
            Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(err) => return Err(format!("Failed to export file: {err}")),
        }
    }

    let (Some(temp_path), Some(mut file)) = (temp_path, temp_file) else {
        return Err("Failed to export file: could not create temporary file".to_string());
    };

    let write_result = file.write_all(bytes).and_then(|()| file.sync_all());
    drop(file);

    if let Err(err) = write_result {
        let _ = fs::remove_file(&temp_path);
        return Err(format!("Failed to export file: {err}"));
    }

    if let Err(err) = fs::rename(&temp_path, target) {
        let _ = fs::remove_file(&temp_path);
        return Err(format!("Failed to export file: {err}"));
    }

    Ok(())
}

fn escape_html(input: &str) -> String {
    let mut escaped = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            '\'' => escaped.push_str("&#39;"),
            _ => escaped.push(ch),
        }
    }
    escaped
}

fn escape_csv_field(input: &str) -> String {
    if input.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", input.replace('"', "\"\""))
    } else {
        input.to_string()
    }
}

fn serialize_hashes(format: &str, hashes: &[HashResult]) -> Result<String, String> {
    match format {
        "csv" => {
            let mut csv_content = String::new();
            for item in hashes {
                csv_content.push_str(&format!(
                    "{},{}\n",
                    escape_csv_field(&item.hash_type),
                    escape_csv_field(&item.hash)
                ));
            }
            Ok(csv_content)
        }
        "json" => serde_json::to_string_pretty(hashes)
            .map(|json| format!("{json}\n"))
            .map_err(|err| format!("Failed to serialize JSON: {err}")),
        "txt" => {
            let mut text_content = String::new();
            for item in hashes {
                text_content.push_str(&format!("{}: {}\n", item.hash_type, item.hash));
            }
            Ok(text_content)
        }
        "html" => {
            let mut rows = String::new();
            for item in hashes {
                rows.push_str(&format!(
                    "      <tr><td>{}</td><td><code>{}</code></td></tr>\n",
                    escape_html(&item.hash_type),
                    escape_html(&item.hash)
                ));
            }
            Ok(format!(
                "<!doctype html>\n\
<html lang=\"en\">\n\
<head>\n\
  <meta charset=\"UTF-8\">\n\
  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n\
  <title>DeadHash Export</title>\n\
  <style>\n\
    :root {{ color-scheme: light dark; }}\n\
    body {{ font-family: system-ui, -apple-system, sans-serif; margin: 2rem; }}\n\
    table {{ border-collapse: collapse; width: 100%; }}\n\
    th, td {{ border: 1px solid #8884; padding: 0.5rem 0.75rem; text-align: left; }}\n\
    code {{ word-break: break-all; }}\n\
  </style>\n\
</head>\n\
<body>\n\
  <h1>DeadHash Export</h1>\n\
  <table>\n\
    <thead>\n\
      <tr><th>Algorithm</th><th>Hash</th></tr>\n\
    </thead>\n\
    <tbody>\n\
{rows}\
    </tbody>\n\
  </table>\n\
</body>\n\
</html>\n"
            ))
        }
        other => Err(format!("Unsupported export format: {other}")),
    }
}

fn collect_export_algorithms(entries: &[FileExportEntry]) -> Vec<&str> {
    let mut algorithms: Vec<&str> = Vec::new();
    for entry in entries {
        for item in &entry.hashes {
            if !algorithms.contains(&item.hash_type.as_str()) {
                algorithms.push(item.hash_type.as_str());
            }
        }
    }
    algorithms
}

fn serialize_multi_file_hashes(
    format: &str,
    entries: &[FileExportEntry],
) -> Result<String, String> {
    match format {
        "csv" => {
            let algorithms = collect_export_algorithms(entries);
            let mut csv_content = String::from("File,Path");
            for alg in &algorithms {
                csv_content.push(',');
                csv_content.push_str(&escape_csv_field(alg));
            }
            csv_content.push('\n');

            for entry in entries {
                let mut hashes_by_type: HashMap<&str, &str> =
                    HashMap::with_capacity(entry.hashes.len());
                for item in &entry.hashes {
                    hashes_by_type
                        .entry(item.hash_type.as_str())
                        .or_insert(item.hash.as_str());
                }
                csv_content.push_str(&escape_csv_field(&entry.file_name));
                csv_content.push(',');
                csv_content.push_str(&escape_csv_field(&entry.file_path));
                for alg in &algorithms {
                    let hash = hashes_by_type.get(alg).copied().unwrap_or("");
                    csv_content.push(',');
                    csv_content.push_str(&escape_csv_field(hash));
                }
                csv_content.push('\n');
            }
            Ok(csv_content)
        }
        "json" => serde_json::to_string_pretty(entries)
            .map(|json| format!("{json}\n"))
            .map_err(|err| format!("Failed to serialize JSON: {err}")),
        "txt" => {
            let mut text_content = String::new();
            for (idx, entry) in entries.iter().enumerate() {
                if idx > 0 {
                    text_content.push('\n');
                }
                text_content.push_str(&format!("{} ({})\n", entry.file_name, entry.file_path));
                for item in &entry.hashes {
                    text_content.push_str(&format!("{}: {}\n", item.hash_type, item.hash));
                }
            }
            Ok(text_content)
        }
        "html" => {
            let algorithms = collect_export_algorithms(entries);
            let mut header_cells = String::from("<th>File</th><th>Path</th>");
            for alg in &algorithms {
                header_cells.push_str(&format!("<th>{}</th>", escape_html(alg)));
            }

            let mut rows = String::new();
            for entry in entries {
                let mut hashes_by_type: HashMap<&str, &str> =
                    HashMap::with_capacity(entry.hashes.len());
                for item in &entry.hashes {
                    hashes_by_type
                        .entry(item.hash_type.as_str())
                        .or_insert(item.hash.as_str());
                }
                rows.push_str(&format!(
                    "      <tr><td>{}</td><td><code>{}</code></td>",
                    escape_html(&entry.file_name),
                    escape_html(&entry.file_path)
                ));
                for alg in &algorithms {
                    let hash = hashes_by_type.get(alg).copied().unwrap_or("");
                    rows.push_str(&format!("<td><code>{}</code></td>", escape_html(hash)));
                }
                rows.push_str("</tr>\n");
            }

            Ok(format!(
                "<!doctype html>\n\
<html lang=\"en\">\n\
<head>\n\
  <meta charset=\"UTF-8\">\n\
  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n\
  <title>DeadHash Export</title>\n\
  <style>\n\
    :root {{ color-scheme: light dark; }}\n\
    body {{ font-family: system-ui, -apple-system, sans-serif; margin: 2rem; }}\n\
    .table-wrap {{ overflow-x: auto; }}\n\
    table {{ border-collapse: collapse; width: 100%; }}\n\
    th, td {{ border: 1px solid #8884; padding: 0.5rem 0.75rem; text-align: left; vertical-align: top; }}\n\
    code {{ word-break: break-all; }}\n\
  </style>\n\
</head>\n\
<body>\n\
  <h1>DeadHash Export</h1>\n\
  <div class=\"table-wrap\">\n\
    <table>\n\
      <thead>\n\
        <tr>{header_cells}</tr>\n\
      </thead>\n\
      <tbody>\n\
{rows}\
      </tbody>\n\
    </table>\n\
  </div>\n\
</body>\n\
</html>\n"
            ))
        }
        other => Err(format!("Unsupported export format: {other}")),
    }
}

fn hash_files_batch<F>(
    file_paths: Vec<String>,
    options: &HashOptions,
    cancel_flag: &AtomicBool,
    mut on_progress: F,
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

    let mut last_emit: Option<Instant> = None;
    let mut emit_progress = |progress: FilesHashProgress, force: bool| {
        let should_emit =
            force || last_emit.is_none_or(|prev| prev.elapsed() >= BATCH_PROGRESS_INTERVAL);
        if should_emit {
            on_progress(progress);
            last_emit = Some(Instant::now());
        }
    };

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

        if scan_started_at.elapsed() >= BATCH_PROGRESS_INTERVAL {
            emit_progress(
                FilesHashProgress {
                    current_index: 0,
                    total_files,
                    current_file_path: String::new(),
                    file_bytes_processed: 0,
                    file_total_bytes: 0,
                    file_percentage: 0.0,
                    overall_bytes_processed: 0,
                    overall_total_bytes,
                    overall_percentage: 0.0,
                },
                false,
            );
        }
    }

    let mut completed_bytes: u64 = 0;
    let mut results = Vec::with_capacity(total_files);
    let started_at = Instant::now();
    let last_file_path = file_paths.last().cloned().unwrap_or_default();
    let mut last_file_bytes: u64 = 0;

    for (index, file_path) in file_paths.into_iter().enumerate() {
        if cancel_flag.load(Ordering::Relaxed) {
            return Ok(FilesHashOutcome::Cancelled);
        }

        let planned_size = planned_sizes[index];
        let initial_overall_percentage = if overall_total_bytes > 0 {
            ((completed_bytes as f64 / overall_total_bytes as f64) * 100.0).clamp(0.0, 99.9)
        } else {
            ((index as f64 / total_files as f64) * 100.0).clamp(0.0, 99.9)
        };
        emit_progress(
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
            },
            index == 0,
        );

        let path_ref = PathBuf::from(&file_path);
        let base_overall_without_current = overall_total_bytes.saturating_sub(planned_size);
        let outcome = hash_file_with_progress(&path_ref, options, cancel_flag, |p| {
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
            emit_progress(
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
                },
                false,
            );
        });

        match outcome {
            Ok(FileHashOutcome::Cancelled) => return Ok(FilesHashOutcome::Cancelled),
            Ok(FileHashOutcome::Completed {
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

    emit_progress(
        FilesHashProgress {
            current_index: total_files.saturating_sub(1),
            total_files,
            current_file_path: last_file_path,
            file_bytes_processed: last_file_bytes,
            file_total_bytes: last_file_bytes,
            file_percentage: 100.0,
            overall_bytes_processed: completed_bytes,
            overall_total_bytes: completed_bytes,
            overall_percentage: 100.0,
        },
        true,
    );

    Ok(FilesHashOutcome::Completed {
        results,
        total_bytes: completed_bytes,
        elapsed_ms: started_at.elapsed().as_secs_f64() * 1000.0,
    })
}

#[tauri::command]
async fn calculate_file_hash(
    file_path: String,
    options: HashOptions,
    calc_id: u64,
    on_progress: Channel<HashProgress>,
    cancel_state: tauri::State<'_, FileHashCancelState>,
) -> Result<FileHashOutcome, String> {
    let Some(cancel_flag) = cancel_state.0.register(calc_id)? else {
        return Ok(FileHashOutcome::Cancelled);
    };

    let task_cancel = Arc::clone(&cancel_flag);
    let join_result = tokio::task::spawn_blocking(move || {
        hash_file_with_progress(&PathBuf::from(file_path), &options, &task_cancel, |p| {
            let _ = on_progress.send(p);
        })
    })
    .await;

    cancel_state.0.clear_if_same(&cancel_flag);

    join_result.map_err(|err| format!("Hash task failed: {err}"))?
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
    let Some(cancel_flag) = cancel_state.0.register(calc_id)? else {
        return Ok(FilesHashOutcome::Cancelled);
    };

    let task_cancel = Arc::clone(&cancel_flag);
    let join_result = tokio::task::spawn_blocking(move || {
        hash_files_batch(file_paths, &options, &task_cancel, |p| {
            let _ = on_progress.send(p);
        })
    })
    .await;

    cancel_state.0.clear_if_same(&cancel_flag);

    join_result.map_err(|err| format!("Hash task failed: {err}"))?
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
) -> Result<TextHashOutcome, String> {
    let Some(cancel_flag) = cancel_state.0.register(calc_id)? else {
        return Ok(TextHashOutcome::Cancelled);
    };

    let task_cancel = Arc::clone(&cancel_flag);
    let join_result = tokio::task::spawn_blocking(move || {
        let total_bytes = text.len() as u64;
        let started_at = Instant::now();
        let maybe_hashes = hash_bytes_cancellable(text.as_bytes(), &options, &task_cancel);
        let elapsed_ms = started_at.elapsed().as_secs_f64() * 1000.0;
        (maybe_hashes, total_bytes, elapsed_ms)
    })
    .await;

    cancel_state.0.clear_if_same(&cancel_flag);

    let (maybe_hashes, total_bytes, elapsed_ms) =
        join_result.map_err(|err| format!("Hash task failed: {err}"))?;
    Ok(match maybe_hashes {
        Some(hashes) => TextHashOutcome::Completed {
            hashes,
            total_bytes,
            elapsed_ms,
        },
        None => TextHashOutcome::Cancelled,
    })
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
    let (filter_name, extension) = export_filter_for_format(&format)?;
    let content = serialize_hashes(&format, &hashes)?;

    tokio::task::spawn_blocking(move || {
        let selected = app
            .dialog()
            .file()
            .set_parent(&window)
            .set_file_name(&default_file_name)
            .add_filter(filter_name, &[extension])
            .blocking_save_file();

        let Some(file_path) = selected else {
            return Ok(false);
        };

        let target = file_path
            .into_path()
            .map_err(|err| format!("Invalid export path: {err}"))?;
        write_file_atomically(&target, content.as_bytes())?;
        Ok(true)
    })
    .await
    .map_err(|err| format!("Export task failed: {err}"))?
}

#[tauri::command]
async fn export_multi_file_hashes(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    format: String,
    default_file_name: String,
    entries: Vec<FileExportEntry>,
) -> Result<bool, String> {
    let (filter_name, extension) = export_filter_for_format(&format)?;

    tokio::task::spawn_blocking(move || {
        let selected = app
            .dialog()
            .file()
            .set_parent(&window)
            .set_file_name(&default_file_name)
            .add_filter(filter_name, &[extension])
            .blocking_save_file();

        let Some(file_path) = selected else {
            return Ok(false);
        };

        let target = file_path
            .into_path()
            .map_err(|err| format!("Invalid export path: {err}"))?;
        let content = serialize_multi_file_hashes(&format, &entries)?;
        write_file_atomically(&target, content.as_bytes())?;
        Ok(true)
    })
    .await
    .map_err(|err| format!("Export task failed: {err}"))?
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
            candidates.push(PathBuf::from("/app/lib/DeadHash/docs/help.pdf"));
            candidates.push(PathBuf::from("/app/share/deadhash/docs/help.pdf"));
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
    fn serializes_all_export_formats() {
        let sample = vec![HashResult {
            hash_type: "MD5".into(),
            hash: "5d41402abc4b2a76b9719d911017c592".into(),
        }];

        let csv = serialize_hashes("csv", &sample).unwrap();
        assert_eq!(csv, "MD5,5d41402abc4b2a76b9719d911017c592\n");

        let json = serialize_hashes("json", &sample).unwrap();
        let parsed: Vec<HashResult> = serde_json::from_str(&json).unwrap();
        assert_eq!(parsed, sample);

        let txt = serialize_hashes("txt", &sample).unwrap();
        assert_eq!(txt, "MD5: 5d41402abc4b2a76b9719d911017c592\n");

        let html = serialize_hashes("html", &sample).unwrap();
        assert!(html.contains("<!doctype html>"));
        assert!(
            html.contains("<td>MD5</td><td><code>5d41402abc4b2a76b9719d911017c592</code></td>")
        );

        assert_eq!(escape_html("<a&\"'>"), "&lt;a&amp;&quot;&#39;&gt;");
        assert_eq!(escape_csv_field("MD5"), "MD5");
        assert_eq!(escape_csv_field("a,b\"c\nd"), "\"a,b\"\"c\nd\"");
        assert!(serialize_hashes("xml", &sample).is_err());
        assert!(export_filter_for_format("xml").is_err());
        assert_eq!(export_filter_for_format("csv").unwrap(), ("CSV", "csv"));
    }

    #[test]
    fn cancel_state_handles_stale_pre_cancelled_and_out_of_order_ids() {
        let state = HashCancelState::default();

        // Cancel before register must prevent registration from starting.
        state.cancel(Some(1)).unwrap();
        assert!(state.register(1).unwrap().is_none());

        let second = state.register(2).unwrap().expect("id 2 should register");
        assert!(!second.load(Ordering::Relaxed));

        // Out-of-order stale registration must not clobber newer active calculation.
        assert!(state.register(1).unwrap().is_none());
        assert!(!second.load(Ordering::Relaxed));

        let third = state.register(3).unwrap().expect("id 3 should register");
        assert!(second.load(Ordering::Relaxed));
        assert!(!third.load(Ordering::Relaxed));

        // Stale cancel must not affect newer calculation.
        state.cancel(Some(2)).unwrap();
        assert!(!third.load(Ordering::Relaxed));

        state.cancel(Some(3)).unwrap();
        assert!(third.load(Ordering::Relaxed));

        state.clear_if_same(&second);
        let fourth = state.register(4).unwrap().expect("id 4 should register");
        assert!(!fourth.load(Ordering::Relaxed));
        state.cancel(None).unwrap();
        assert!(fourth.load(Ordering::Relaxed));
        state.clear_if_same(&fourth);
    }

    #[test]
    fn cancel_state_reset_cancels_active_and_restarts_ids() {
        let state = HashCancelState::default();

        let active = state.register(5).unwrap().expect("id 5 should register");
        state.cancel(Some(9)).unwrap();
        assert!(!active.load(Ordering::Relaxed));

        state.reset().unwrap();
        assert!(active.load(Ordering::Relaxed));

        // IDs starting back at 1 must register cleanly after reset.
        let restarted = state
            .register(1)
            .unwrap()
            .expect("id 1 should register after reset");
        assert!(!restarted.load(Ordering::Relaxed));

        // Previously pending cancellations must not carry over across reset.
        let ninth = state
            .register(9)
            .unwrap()
            .expect("id 9 should register after reset");
        assert!(restarted.load(Ordering::Relaxed));
        assert!(!ninth.load(Ordering::Relaxed));
    }

    #[test]
    fn writes_export_file_atomically() {
        let target =
            std::env::temp_dir().join(format!("deadhash_atomic_export_{}.txt", std::process::id()));
        write_file_atomically(&target, b"first").unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "first");

        write_file_atomically(&target, b"second").unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "second");

        let _ = fs::remove_file(&target);
    }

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
    fn serializes_multi_file_export_formats() {
        let entries = vec![
            FileExportEntry {
                file_name: "hello,world.txt".into(),
                file_path: "/tmp/hello,world.txt".into(),
                hashes: vec![
                    HashResult {
                        hash_type: "MD5".into(),
                        hash: "5d41402abc4b2a76b9719d911017c592".into(),
                    },
                    HashResult {
                        hash_type: "SHA-256".into(),
                        hash: "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
                            .into(),
                    },
                ],
            },
            FileExportEntry {
                file_name: "<tag>.bin".into(),
                file_path: "/tmp/<tag>.bin".into(),
                hashes: vec![HashResult {
                    hash_type: "MD5".into(),
                    hash: "d41d8cd98f00b204e9800998ecf8427e".into(),
                }],
            },
        ];

        let csv = serialize_multi_file_hashes("csv", &entries).unwrap();
        assert_eq!(
            csv,
            "File,Path,MD5,SHA-256\n\
\"hello,world.txt\",\"/tmp/hello,world.txt\",5d41402abc4b2a76b9719d911017c592,2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824\n\
<tag>.bin,/tmp/<tag>.bin,d41d8cd98f00b204e9800998ecf8427e,\n"
        );

        let json = serialize_multi_file_hashes("json", &entries).unwrap();
        let parsed: Vec<FileExportEntry> = serde_json::from_str(&json).unwrap();
        assert_eq!(parsed, entries);

        let txt = serialize_multi_file_hashes("txt", &entries).unwrap();
        assert_eq!(
            txt,
            "hello,world.txt (/tmp/hello,world.txt)\n\
MD5: 5d41402abc4b2a76b9719d911017c592\n\
SHA-256: 2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824\n\
\n\
<tag>.bin (/tmp/<tag>.bin)\n\
MD5: d41d8cd98f00b204e9800998ecf8427e\n"
        );

        let html = serialize_multi_file_hashes("html", &entries).unwrap();
        assert!(html.contains("<th>File</th><th>Path</th><th>MD5</th><th>SHA-256</th>"));
        assert!(html.contains("&lt;tag&gt;.bin"));
        assert!(serialize_multi_file_hashes("xml", &entries).is_err());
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
