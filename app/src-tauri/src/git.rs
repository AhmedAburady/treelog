use std::path::Path;
use std::process::Command;

use declutter::{DEFAULT_OUTPUT_NAME, DeclutterIndex};
use serde::Serialize;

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

/// Lists commits touching `declutter.json`, newest first.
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

/// Loads `declutter.json` at a specific git revision.
pub fn load_index_at_commit(folder_path: &Path, rev: &str) -> Result<DeclutterIndex, String> {
    // Reject revs starting with '-' so git cannot interpret them as flags.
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
