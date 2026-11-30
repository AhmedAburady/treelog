mod git;

use std::fs;
use std::path::Path;

use declutter::{DEFAULT_OUTPUT_NAME, DeclutterIndex, DiffResult, ScanOptions, diff_indices, scan};
use serde::Serialize;
use tauri_plugin_opener::OpenerExt;

use crate::git::CommitInfo;

#[derive(Debug, Serialize)]
pub struct FolderState {
    pub folder_path: String,
    pub is_git_repo: bool,
    pub commits: Vec<CommitInfo>,
    pub diff: DiffResult,
}

fn load_working_index(folder: &Path) -> Result<DeclutterIndex, String> {
    let index_path = folder.join(DEFAULT_OUTPUT_NAME);
    let raw = fs::read_to_string(&index_path)
        .map_err(|err| format!("failed to read {}: {err}", index_path.display()))?;
    serde_json::from_str(&raw)
        .map_err(|err| format!("failed to parse {}: {err}", index_path.display()))
}

#[tauri::command]
fn open_folder(folder_path: &str) -> Result<FolderState, String> {
    let folder = Path::new(folder_path);
    let index = load_working_index(folder)?;
    let is_git_repo = git::is_git_repo(folder);
    let commits = if is_git_repo {
        git::list_commits(folder)
    } else {
        Vec::new()
    };
    let diff = diff_indices(None, &index);

    Ok(FolderState {
        folder_path: folder_path.to_string(),
        is_git_repo,
        commits,
        diff,
    })
}

#[tauri::command]
fn diff_folder(folder_path: &str, rev: Option<String>, mode: String) -> Result<DiffResult, String> {
    let folder = Path::new(folder_path);
    match (mode.as_str(), rev.as_deref()) {
        ("commit", Some(commit_rev)) => {
            let target = git::load_index_at_commit(folder, commit_rev)?;
            let parent_rev = format!("{commit_rev}^");
            let base =
                git::load_index_at_commit(folder, &parent_rev).unwrap_or_else(|_| DeclutterIndex {
                    version: target.version,
                    name: target.name.clone(),
                    max_depth: target.max_depth,
                    entries: Vec::new(),
                });
            Ok(diff_indices(Some(&base), &target))
        }
        ("since", Some(base_rev)) => {
            let base = git::load_index_at_commit(folder, base_rev)?;
            let target = load_working_index(folder)?;
            Ok(diff_indices(Some(&base), &target))
        }
        _ => {
            let target = load_working_index(folder)?;
            Ok(diff_indices(None, &target))
        }
    }
}

#[tauri::command]
fn rescan_folder(folder_path: &str, max_depth: usize) -> Result<FolderState, String> {
    let folder = Path::new(folder_path)
        .canonicalize()
        .map_err(|err| format!("failed to access {folder_path}: {err}"))?;

    let output_path = folder.join(DEFAULT_OUTPUT_NAME);
    let opts = ScanOptions {
        max_depth: if max_depth == 0 {
            None
        } else {
            Some(max_depth)
        },
        include_hidden: false,
        output_path: Some(output_path.clone()),
        ..ScanOptions::default()
    };

    let index = scan(&folder, &opts).map_err(|err| format!("scan failed: {err}"))?;
    let mut json =
        serde_json::to_string_pretty(&index).map_err(|err| format!("serialize failed: {err}"))?;
    json.push('\n');
    fs::write(&output_path, json)
        .map_err(|err| format!("failed to write {}: {err}", output_path.display()))?;

    let is_git_repo = git::is_git_repo(&folder);
    let commits = if is_git_repo {
        git::list_commits(&folder)
    } else {
        Vec::new()
    };
    let diff = diff_indices(None, &index);

    Ok(FolderState {
        folder_path: folder.display().to_string(),
        is_git_repo,
        commits,
        diff,
    })
}

#[tauri::command]
fn open_item(app: tauri::AppHandle, path: String) -> Result<(), String> {
    app.opener()
        .open_path(&path, None::<&str>)
        .map_err(|err| format!("failed to open {path}: {err}"))
}

#[tauri::command]
fn reveal_item(app: tauri::AppHandle, path: String) -> Result<(), String> {
    app.opener()
        .reveal_item_in_dir(&path)
        .map_err(|err| format!("failed to reveal {path}: {err}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            open_folder,
            diff_folder,
            rescan_folder,
            open_item,
            reveal_item
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
