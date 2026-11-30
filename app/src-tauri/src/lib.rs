mod git;

use std::fs;
use std::path::Path;

use serde::Serialize;
use tauri_plugin_opener::OpenerExt;
use treelog::{
    DEFAULT_OUTPUT_NAME, DeclutterIndex, DiffCounts, DiffResult, ScanOptions, diff_indices, scan,
};

use crate::git::CommitInfo;

#[derive(Debug, Serialize)]
pub struct FolderState {
    pub folder_path: String,
    pub folder_name: String,
    pub initialized: bool,
    pub is_git_repo: bool,
    pub commits: Vec<CommitInfo>,
    pub uncommitted_counts: DiffCounts,
    pub diff: Option<DiffResult>,
}

fn folder_display_name(folder: &Path) -> String {
    folder
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| folder.display().to_string())
}

fn load_saved_index(folder: &Path) -> Result<DeclutterIndex, String> {
    let index_path = folder.join(DEFAULT_OUTPUT_NAME);
    let raw = fs::read_to_string(&index_path)
        .map_err(|err| format!("failed to read {}: {err}", index_path.display()))?;
    serde_json::from_str(&raw)
        .map_err(|err| format!("failed to parse {}: {err}", index_path.display()))
}

fn scan_live(folder: &Path, max_depth: Option<usize>) -> Result<DeclutterIndex, String> {
    let opts = ScanOptions {
        max_depth,
        include_hidden: false,
        output_path: Some(folder.join(DEFAULT_OUTPUT_NAME)),
        ..ScanOptions::default()
    };
    scan(folder, &opts).map_err(|err| format!("scan failed: {err}"))
}

fn write_index(folder: &Path, index: &DeclutterIndex) -> Result<(), String> {
    let mut json =
        serde_json::to_string_pretty(index).map_err(|err| format!("serialize failed: {err}"))?;
    json.push('\n');
    let out = folder.join(DEFAULT_OUTPUT_NAME);
    fs::write(&out, json).map_err(|err| format!("failed to write {}: {err}", out.display()))
}

fn build_folder_state(folder: &Path) -> Result<FolderState, String> {
    let folder_name = folder_display_name(folder);
    let is_git_repo = git::is_git_repo(folder);
    let index_path = folder.join(DEFAULT_OUTPUT_NAME);

    if !index_path.exists() {
        return Ok(FolderState {
            folder_path: folder.display().to_string(),
            folder_name,
            initialized: false,
            is_git_repo,
            commits: Vec::new(),
            uncommitted_counts: DiffCounts::default(),
            diff: None,
        });
    }

    let saved = load_saved_index(folder)?;
    let live = scan_live(folder, saved.max_depth)?;
    let commits = if is_git_repo {
        git::list_commits(folder)
    } else {
        Vec::new()
    };

    let head_base = commits
        .first()
        .and_then(|c| git::load_index_at_commit(folder, &c.hash).ok());

    let diff = match head_base.as_ref() {
        Some(base) => diff_indices(Some(base), &live),
        None => diff_indices(Some(&saved), &live),
    };

    let uncommitted_counts = diff.counts;

    Ok(FolderState {
        folder_path: folder.display().to_string(),
        folder_name,
        initialized: true,
        is_git_repo,
        commits,
        uncommitted_counts,
        diff: Some(diff),
    })
}

#[tauri::command]
fn open_folder(folder_path: &str) -> Result<FolderState, String> {
    let folder = Path::new(folder_path);
    if !folder.is_dir() {
        return Err(format!("not a directory: {folder_path}"));
    }
    build_folder_state(folder)
}

#[tauri::command]
fn init_folder(folder_path: &str, max_depth: usize, init_git: bool) -> Result<FolderState, String> {
    let folder = Path::new(folder_path)
        .canonicalize()
        .map_err(|err| format!("failed to access {folder_path}: {err}"))?;

    if init_git {
        git::init_repo(&folder)?;
    }

    let depth = if max_depth == 0 {
        None
    } else {
        Some(max_depth)
    };
    let index = scan_live(&folder, depth)?;
    write_index(&folder, &index)?;

    if init_git {
        git::commit_index(&folder, "treelog: initial snapshot")?;
    }

    build_folder_state(&folder)
}

#[tauri::command]
fn commit_snapshot(folder_path: &str, message: Option<String>) -> Result<FolderState, String> {
    let folder = Path::new(folder_path)
        .canonicalize()
        .map_err(|err| format!("failed to access {folder_path}: {err}"))?;

    let saved_depth = load_saved_index(&folder).ok().and_then(|i| i.max_depth);
    let live = scan_live(&folder, saved_depth)?;
    write_index(&folder, &live)?;

    if git::is_git_repo(&folder) {
        let msg = message
            .as_deref()
            .map(str::trim)
            .filter(|m| !m.is_empty())
            .unwrap_or("treelog: update snapshot");
        git::commit_index(&folder, msg)?;
    }

    build_folder_state(&folder)
}

#[tauri::command]
fn diff_folder(folder_path: &str, rev: Option<String>, mode: String) -> Result<DiffResult, String> {
    let folder = Path::new(folder_path);
    let saved = load_saved_index(folder)?;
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
            let live = scan_live(folder, saved.max_depth)?;
            Ok(diff_indices(Some(&base), &live))
        }
        _ => {
            let live = scan_live(folder, saved.max_depth)?;
            let head_base = git::list_commits(folder)
                .first()
                .and_then(|c| git::load_index_at_commit(folder, &c.hash).ok());
            match head_base.as_ref() {
                Some(base) => Ok(diff_indices(Some(base), &live)),
                None => Ok(diff_indices(Some(&saved), &live)),
            }
        }
    }
}

#[tauri::command]
fn rescan_folder(folder_path: &str, max_depth: usize) -> Result<FolderState, String> {
    let folder = Path::new(folder_path)
        .canonicalize()
        .map_err(|err| format!("failed to access {folder_path}: {err}"))?;

    let depth = if max_depth == 0 {
        None
    } else {
        Some(max_depth)
    };
    let index = scan_live(&folder, depth)?;
    write_index(&folder, &index)?;
    build_folder_state(&folder)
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
            init_folder,
            commit_snapshot,
            diff_folder,
            rescan_folder,
            open_item,
            reveal_item
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
