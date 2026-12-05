mod hasher;

use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use hasher::{
    FileHashOutcome, HashOptions, HashProgress, HashResult, hash_bytes, hash_file_with_progress,
};
use tauri::Manager;
use tauri::ipc::Channel;
use tauri::path::BaseDirectory;
use tauri_plugin_opener::OpenerExt;

#[derive(Default)]
struct FileHashCancelState(Mutex<Option<Arc<AtomicBool>>>);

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
    on_progress: Channel<HashProgress>,
    cancel_state: tauri::State<'_, FileHashCancelState>,
) -> Result<FileHashOutcome, String> {
    let cancel_flag = Arc::new(AtomicBool::new(false));
    {
        let mut guard = cancel_state
            .0
            .lock()
            .map_err(|_| "Failed to acquire cancellation lock".to_string())?;
        if let Some(previous) = guard.replace(Arc::clone(&cancel_flag)) {
            previous.store(true, Ordering::Relaxed);
        }
    }

    let task_cancel = Arc::clone(&cancel_flag);
    let join_result = tokio::task::spawn_blocking(move || {
        hash_file_with_progress(&PathBuf::from(file_path), &options, &task_cancel, |p| {
            let _ = on_progress.send(p);
        })
    })
    .await;

    if let Ok(mut guard) = cancel_state.0.lock()
        && guard
            .as_ref()
            .is_some_and(|active| Arc::ptr_eq(active, &cancel_flag))
    {
        *guard = None;
    }

    join_result.map_err(|err| format!("Hash task failed: {err}"))?
}

#[tauri::command]
fn cancel_file_hash(cancel_state: tauri::State<'_, FileHashCancelState>) -> Result<(), String> {
    let guard = cancel_state
        .0
        .lock()
        .map_err(|_| "Failed to acquire cancellation lock".to_string())?;
    if let Some(flag) = guard.as_ref() {
        flag.store(true, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
async fn calculate_text_hash(
    text: String,
    options: HashOptions,
) -> Result<Vec<HashResult>, String> {
    tokio::task::spawn_blocking(move || hash_bytes(text.as_bytes(), &options))
        .await
        .map_err(|err| format!("Hash task failed: {err}"))
}

#[tauri::command]
async fn export_hashes(
    file_path: String,
    format: String,
    hashes: Vec<HashResult>,
) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let content = serialize_hashes(&format, &hashes)?;
        fs::write(file_path, content).map_err(|err| format!("Failed to export file: {err}"))
    })
    .await
    .map_err(|err| format!("Export task failed: {err}"))?
}

#[tauri::command]
fn open_help_documentation(app: tauri::AppHandle) -> Result<(), String> {
    let resource_path = app
        .path()
        .resolve("docs/help.pdf", BaseDirectory::Resource)
        .ok()
        .filter(|path| path.is_file());

    #[cfg(debug_assertions)]
    let help_path = resource_path.or_else(|| {
        let dev_path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../docs/help.pdf");
        dev_path.is_file().then_some(dev_path)
    });

    #[cfg(not(debug_assertions))]
    let help_path = resource_path;

    let help_path = help_path
        .ok_or_else(|| "Help documentation file (docs/help.pdf) could not be found".to_string())?;

    app.opener()
        .open_path(help_path.to_string_lossy(), None::<&str>)
        .map_err(|err| format!("Failed to open help documentation: {err}"))
}

pub fn run() {
    tauri::Builder::default()
        .manage(FileHashCancelState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_os::init())
        .invoke_handler(tauri::generate_handler![
            calculate_file_hash,
            cancel_file_hash,
            calculate_text_hash,
            export_hashes,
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
    }
}
