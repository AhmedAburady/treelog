use std::fs;
use std::path::Path;
use std::process::Command;

use serde::Serialize;
use treelog::{DEFAULT_OUTPUT_NAME, IGNORE_FILENAME, TreeIndex};

#[derive(Debug, Clone, Serialize)]
pub struct CommitInfo {
    pub hash: String,
    pub short_hash: String,
    pub date: String,
    pub message: String,
}

/// Returns `true` if `folder_path` is inside a git repository.
pub fn is_git_repo(folder_path: &Path) -> bool {
    Command::new("git")
        .arg("-C")
        .arg(folder_path)
        .args(["rev-parse", "--is-inside-work-tree"])
        .output()
        .is_ok_and(|o| o.status.success())
}

/// Initializes a git repo in `folder_path` and writes a `.gitignore` tracking only
/// `.treelog.json` and `.treelogignore` if `.gitignore` does not already exist.
pub fn init_repo(folder_path: &Path) -> Result<(), String> {
    if !is_git_repo(folder_path) {
        let out = Command::new("git")
            .arg("-C")
            .arg(folder_path)
            .args(["init", "-b", "main"])
            .output()
            .map_err(|err| format!("failed to run git init: {err}"))?;
        if !out.status.success() {
            let stderr = String::from_utf8_lossy(&out.stderr);
            return Err(format!("git init failed: {}", stderr.trim()));
        }
    }

    let gitignore = folder_path.join(".gitignore");
    if !gitignore.exists() {
        let content = format!("*\n!{DEFAULT_OUTPUT_NAME}\n!{IGNORE_FILENAME}\n");
        fs::write(&gitignore, content)
            .map_err(|err| format!("failed to write {}: {err}", gitignore.display()))?;
    }

    Ok(())
}

/// Stages `.treelog.json` (and `.treelogignore` if present) and commits if changed.
pub fn commit_index(folder_path: &Path, message: &str) -> Result<bool, String> {
    let mut add_args = vec!["add", "-f", DEFAULT_OUTPUT_NAME];
    if folder_path.join(IGNORE_FILENAME).exists() {
        add_args.push(IGNORE_FILENAME);
    }

    let add_out = Command::new("git")
        .arg("-C")
        .arg(folder_path)
        .args(&add_args)
        .output()
        .map_err(|err| format!("failed to run git add: {err}"))?;
    if !add_out.status.success() {
        let stderr = String::from_utf8_lossy(&add_out.stderr);
        return Err(format!("git add failed: {}", stderr.trim()));
    }

    let diff_status = Command::new("git")
        .arg("-C")
        .arg(folder_path)
        .args(["diff", "--cached", "--quiet"])
        .status()
        .map_err(|err| format!("failed to check staged changes: {err}"))?;

    if diff_status.success() {
        return Ok(false);
    }

    let commit_out = Command::new("git")
        .arg("-C")
        .arg(folder_path)
        .args(["commit", "-m", message])
        .output()
        .map_err(|err| format!("failed to run git commit: {err}"))?;
    if !commit_out.status.success() {
        let stderr = String::from_utf8_lossy(&commit_out.stderr);
        return Err(format!("git commit failed: {}", stderr.trim()));
    }

    Ok(true)
}

/// Lists commits touching `.treelog.json`, newest first.
pub fn list_commits(folder_path: &Path) -> Vec<CommitInfo> {
    let output = match Command::new("git")
        .arg("-C")
        .arg(folder_path)
        .args([
            "log",
            "--follow",
            "--format=%H%x1f%h%x1f%aI%x1f%s",
            "--",
            DEFAULT_OUTPUT_NAME,
        ])
        .output()
    {
        Ok(out) if out.status.success() => out,
        _ => return Vec::new(),
    };

    let stdout = String::from_utf8_lossy(&output.stdout);
    stdout
        .lines()
        .filter_map(|line| {
            let mut parts = line.split('\x1f');
            let hash = parts.next()?.to_string();
            let short_hash = parts.next()?.to_string();
            let date = parts.next()?.to_string();
            let message = parts.next()?.to_string();
            Some(CommitInfo {
                hash,
                short_hash,
                date,
                message,
            })
        })
        .collect()
}

/// Returns `true` if `.treelog.json` exists at `rev`.
pub fn has_index_at_commit(folder_path: &Path, rev: &str) -> bool {
    if rev.starts_with('-') || rev.is_empty() {
        return false;
    }
    let spec = format!("{rev}:{DEFAULT_OUTPUT_NAME}");
    Command::new("git")
        .arg("-C")
        .arg(folder_path)
        .args(["cat-file", "-e", &spec])
        .status()
        .is_ok_and(|s| s.success())
}

/// Loads `.treelog.json` at a specific git revision.
pub fn load_index_at_commit(folder_path: &Path, rev: &str) -> Result<TreeIndex, String> {
    if rev.starts_with('-') || rev.is_empty() {
        return Err(format!("invalid git revision: {rev}"));
    }

    let spec = format!("{rev}:{DEFAULT_OUTPUT_NAME}");
    let output = Command::new("git")
        .arg("-C")
        .arg(folder_path)
        .args(["show", &spec])
        .output()
        .map_err(|err| format!("failed to run git show: {err}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("git show {spec} failed: {}", stderr.trim()));
    }

    serde_json::from_slice(&output.stdout).map_err(|err| format!("failed to parse {spec}: {err}"))
}
