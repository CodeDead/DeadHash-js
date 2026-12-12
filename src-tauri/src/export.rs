use std::collections::{HashMap, HashSet};
use std::fmt::Write as _;
use std::fs::{self, OpenOptions};
use std::io::Write as _;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};

use serde::{Deserialize, Serialize};
use tauri_plugin_dialog::DialogExt;

use crate::hasher::HashResult;

static TEMP_FILE_COUNTER: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FileExportEntry {
    pub file_name: String,
    pub file_path: String,
    pub hashes: Vec<HashResult>,
}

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

    let mut temp_path = None;
    let mut temp_file = None;

    for _ in 0..16 {
        let seq = TEMP_FILE_COUNTER.fetch_add(1, Ordering::Relaxed);
        let candidate = parent.join(format!(".deadhash-export.tmp.{}.{seq}", std::process::id()));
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

fn build_hashes_by_type(hashes: &[HashResult]) -> HashMap<&str, &str> {
    let mut map = HashMap::with_capacity(hashes.len());
    for item in hashes {
        map.entry(item.hash_type.as_str())
            .or_insert(item.hash.as_str());
    }
    map
}

fn wrap_html_document(extra_styles: &str, body_content: &str) -> String {
    format!(
        "<!doctype html>\n\
<html lang=\"en\">\n\
<head>\n\
  <meta charset=\"UTF-8\">\n\
  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n\
  <title>DeadHash Export</title>\n\
  <style>\n\
    :root {{ color-scheme: light dark; }}\n\
    body {{ font-family: system-ui, -apple-system, sans-serif; margin: 2rem; }}\n\
{extra_styles}\
    table {{ border-collapse: collapse; width: 100%; }}\n\
    th, td {{ border: 1px solid #8884; padding: 0.5rem 0.75rem; text-align: left; vertical-align: top; }}\n\
    code {{ word-break: break-all; }}\n\
  </style>\n\
</head>\n\
<body>\n\
  <h1>DeadHash Export</h1>\n\
{body_content}\
</body>\n\
</html>\n"
    )
}

pub fn serialize_hashes(format: &str, hashes: &[HashResult]) -> Result<String, String> {
    match format {
        "csv" => {
            let mut csv_content = String::new();
            for item in hashes {
                let _ = writeln!(
                    csv_content,
                    "{},{}",
                    escape_csv_field(&item.hash_type),
                    escape_csv_field(&item.hash)
                );
            }
            Ok(csv_content)
        }
        "json" => serde_json::to_string_pretty(hashes)
            .map(|json| format!("{json}\n"))
            .map_err(|err| format!("Failed to serialize JSON: {err}")),
        "txt" => {
            let mut text_content = String::new();
            for item in hashes {
                let _ = writeln!(text_content, "{}: {}", item.hash_type, item.hash);
            }
            Ok(text_content)
        }
        "html" => {
            let mut rows = String::new();
            for item in hashes {
                let _ = writeln!(
                    rows,
                    "      <tr><td>{}</td><td><code>{}</code></td></tr>",
                    escape_html(&item.hash_type),
                    escape_html(&item.hash)
                );
            }
            let table = format!(
                "  <table>\n\
    <thead>\n\
      <tr><th>Algorithm</th><th>Hash</th></tr>\n\
    </thead>\n\
    <tbody>\n\
{rows}\
    </tbody>\n\
  </table>\n"
            );
            Ok(wrap_html_document("", &table))
        }
        other => Err(format!("Unsupported export format: {other}")),
    }
}

fn collect_export_algorithms(entries: &[FileExportEntry]) -> Vec<&str> {
    let mut algorithms: Vec<&str> = Vec::new();
    let mut seen: HashSet<&str> = HashSet::new();
    for entry in entries {
        for item in &entry.hashes {
            let hash_type = item.hash_type.as_str();
            if seen.insert(hash_type) {
                algorithms.push(hash_type);
            }
        }
    }
    algorithms
}

pub fn serialize_multi_file_hashes(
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
                let hashes_by_type = build_hashes_by_type(&entry.hashes);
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
                if !entry.file_path.is_empty() && entry.file_path != entry.file_name {
                    let _ = writeln!(text_content, "{} ({})", entry.file_name, entry.file_path);
                } else if !entry.file_name.is_empty() {
                    let _ = writeln!(text_content, "{}", entry.file_name);
                } else {
                    let _ = writeln!(text_content, "{}", entry.file_path);
                }
                for item in &entry.hashes {
                    let _ = writeln!(text_content, "{}: {}", item.hash_type, item.hash);
                }
            }
            Ok(text_content)
        }
        "html" => {
            let algorithms = collect_export_algorithms(entries);
            let mut header_cells = String::from("<th>File</th><th>Path</th>");
            for alg in &algorithms {
                let _ = write!(header_cells, "<th>{}</th>", escape_html(alg));
            }

            let mut rows = String::new();
            for entry in entries {
                let hashes_by_type = build_hashes_by_type(&entry.hashes);
                let _ = write!(
                    rows,
                    "      <tr><td>{}</td><td><code>{}</code></td>",
                    escape_html(&entry.file_name),
                    escape_html(&entry.file_path)
                );
                for alg in &algorithms {
                    let hash = hashes_by_type.get(alg).copied().unwrap_or("");
                    let _ = write!(rows, "<td><code>{}</code></td>", escape_html(hash));
                }
                rows.push_str("</tr>\n");
            }

            let table = format!(
                "  <div class=\"table-wrap\">\n\
    <table>\n\
      <thead>\n\
        <tr>{header_cells}</tr>\n\
      </thead>\n\
      <tbody>\n\
{rows}\
      </tbody>\n\
    </table>\n\
  </div>\n"
            );
            Ok(wrap_html_document(
                "    .table-wrap { overflow-x: auto; }\n",
                &table,
            ))
        }
        other => Err(format!("Unsupported export format: {other}")),
    }
}

pub async fn save_exported_file<F>(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    format: String,
    default_file_name: String,
    serialize: F,
) -> Result<bool, String>
where
    F: FnOnce(&str) -> Result<String, String> + Send + 'static,
{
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
        let content = serialize(&format)?;
        write_file_atomically(&target, content.as_bytes())?;
        Ok(true)
    })
    .await
    .map_err(|err| format!("Export task failed: {err}"))?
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
    fn writes_export_file_atomically() {
        let target =
            std::env::temp_dir().join(format!("deadhash_atomic_export_{}.txt", std::process::id()));
        write_file_atomically(&target, b"first").unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "first");

        write_file_atomically(&target, b"second").unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "second");

        let _ = fs::remove_file(&target);

        let long_name = format!("deadhash_{}_{}.txt", std::process::id(), "a".repeat(220));
        let long_target = std::env::temp_dir().join(long_name);
        write_file_atomically(&long_target, b"long-name").unwrap();
        assert_eq!(fs::read_to_string(&long_target).unwrap(), "long-name");
        let _ = fs::remove_file(&long_target);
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

        let header_edge_entries = vec![
            FileExportEntry {
                file_name: "same.txt".into(),
                file_path: "same.txt".into(),
                hashes: vec![HashResult {
                    hash_type: "MD5".into(),
                    hash: "5d41402abc4b2a76b9719d911017c592".into(),
                }],
            },
            FileExportEntry {
                file_name: "name_only.txt".into(),
                file_path: String::new(),
                hashes: vec![HashResult {
                    hash_type: "MD5".into(),
                    hash: "d41d8cd98f00b204e9800998ecf8427e".into(),
                }],
            },
        ];
        let edge_txt = serialize_multi_file_hashes("txt", &header_edge_entries).unwrap();
        assert_eq!(
            edge_txt,
            "same.txt\n\
MD5: 5d41402abc4b2a76b9719d911017c592\n\
\n\
name_only.txt\n\
MD5: d41d8cd98f00b204e9800998ecf8427e\n"
        );
    }
}
