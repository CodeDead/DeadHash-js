mod hasher;

use std::collections::HashSet;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use hasher::{
    FileHashOutcome, HashOptions, HashProgress, HashResult, hash_bytes_cancellable,
    hash_file_with_progress,
};
use serde::Serialize;
use tauri::Manager;
use tauri::ipc::Channel;
use tauri::path::BaseDirectory;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

static TEMP_FILE_COUNTER: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(tag = "status", rename_all = "camelCase")]
enum TextHashOutcome {
    Completed { hashes: Vec<HashResult> },
    Cancelled,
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
}

#[derive(Default)]
struct FileHashCancelState(HashCancelState);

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
        hash_bytes_cancellable(text.as_bytes(), &options, &task_cancel)
    })
    .await;

    cancel_state.0.clear_if_same(&cancel_flag);

    let maybe_hashes = join_result.map_err(|err| format!("Hash task failed: {err}"))?;
    Ok(match maybe_hashes {
        Some(hashes) => TextHashOutcome::Completed { hashes },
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
        .manage(TextHashCancelState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_os::init())
        .invoke_handler(tauri::generate_handler![
            calculate_file_hash,
            cancel_file_hash,
            calculate_text_hash,
            cancel_text_hash,
            export_hashes,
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
}
