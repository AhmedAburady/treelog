use std::fs;
use std::io::ErrorKind;
use std::path::Path;
use std::process::{Command, Output};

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

/// Treelog's own files: the snapshot index and its ignore rules.
const TREELOG_FILES: [&str; 2] = [DEFAULT_OUTPUT_NAME, IGNORE_FILENAME];

const GITIGNORE: &str = ".gitignore";

/// Introduces the lines Treelog appends to a `.gitignore` that hides its files.
const UNHIDE_COMMENT: &str = "# Treelog: keep its snapshot files tracked";

/// Runs git in `folder_path`.
fn git(folder_path: &Path, args: &[&str]) -> Result<Output, String> {
    Command::new("git")
        .arg("-C")
        .arg(folder_path)
        .args(args)
        .output()
        .map_err(|err| format!("failed to run git {}: {err}", args.first().unwrap_or(&"")))
}

fn git_ok(folder_path: &Path, args: &[&str]) -> Result<Output, String> {
    let out = git(folder_path, args)?;
    if out.status.success() {
        Ok(out)
    } else {
        let stderr = String::from_utf8_lossy(&out.stderr);
        Err(format!(
            "git {} failed: {}",
            args.first().unwrap_or(&""),
            stderr.trim()
        ))
    }
}

/// Initializes a git repo in `folder_path` if it is not in one yet, with a `.gitignore` that
/// tracks only Treelog's files. An existing repo keeps its own `.gitignore`, except that
/// Treelog's files are unhidden when its rules ignore them (`unhide_treelog_files`).
///
/// Returns whether an existing `.gitignore` changed, so it can join the initial commit.
pub fn init_repo(folder_path: &Path) -> Result<bool, String> {
    if is_git_repo(folder_path) {
        return unhide_treelog_files(folder_path);
    }

    git_ok(folder_path, &["init", "-b", "main"])?;
    let gitignore = folder_path.join(GITIGNORE);
    if gitignore.exists() {
        return unhide_treelog_files(folder_path);
    }
    let content = format!("*\n!{DEFAULT_OUTPUT_NAME}\n!{IGNORE_FILENAME}\n");
    fs::write(&gitignore, content)
        .map_err(|err| format!("failed to write {}: {err}", gitignore.display()))?;
    Ok(false)
}

/// Treelog's files that the repo's ignore rules match, whether or not they are tracked yet.
/// Empty outside a git repo.
pub fn hidden_treelog_files(folder_path: &Path) -> Vec<String> {
    let mut args = vec!["check-ignore", "--no-index", "--"];
    args.extend(TREELOG_FILES);
    // Exit 0 lists the ignored paths, 1 means none are, 128 is an error (no repo).
    match git(folder_path, &args) {
        Ok(out) if out.status.success() => String::from_utf8_lossy(&out.stdout)
            .lines()
            .map(str::to_owned)
            .collect(),
        _ => Vec::new(),
    }
}

/// Appends `!<file>` exceptions to the folder's `.gitignore` for each of Treelog's files that
/// the ignore rules hide, leaving the rest of the file as it was. Returns whether it changed.
///
/// An exception can't re-include a file whose parent directory is ignored; then the
/// `.gitignore` is restored and this fails with an explanation.
pub fn unhide_treelog_files(folder_path: &Path) -> Result<bool, String> {
    let hidden = hidden_treelog_files(folder_path);
    if hidden.is_empty() {
        return Ok(false);
    }

    let gitignore = folder_path.join(GITIGNORE);
    let original = match fs::read_to_string(&gitignore) {
        Ok(content) => Some(content),
        Err(err) if err.kind() == ErrorKind::NotFound => None,
        Err(err) => return Err(format!("failed to read {}: {err}", gitignore.display())),
    };

    let mut content = original.clone().unwrap_or_default();
    if !content.is_empty() && !content.ends_with('\n') {
        content.push('\n');
    }
    if !content.is_empty() {
        content.push('\n');
    }
    content.push_str(UNHIDE_COMMENT);
    content.push('\n');
    for file in &hidden {
        content.push_str(&format!("!{file}\n"));
    }
    fs::write(&gitignore, &content)
        .map_err(|err| format!("failed to write {}: {err}", gitignore.display()))?;

    if hidden_treelog_files(folder_path).is_empty() {
        return Ok(true);
    }

    let restored = match &original {
        Some(content) => fs::write(&gitignore, content),
        None => fs::remove_file(&gitignore),
    };
    restored.map_err(|err| format!("failed to restore {}: {err}", gitignore.display()))?;
    Err(format!(
        "{} stays ignored because a parent folder is ignored. Change the ignore rules that hide this folder, then try again.",
        hidden.join(" and ")
    ))
}

/// Commits `.gitignore` after `unhide_treelog_files` changed it. Returns whether it committed.
pub fn commit_gitignore(folder_path: &Path, message: &str) -> Result<bool, String> {
    commit(folder_path, &[], true, message)
}

/// Commits `.treelog.json` (and `.treelogignore` if present) if changed, plus `.gitignore`
/// when `with_gitignore` (Treelog just changed it), all in one commit.
pub fn commit_index(
    folder_path: &Path,
    message: &str,
    with_gitignore: bool,
) -> Result<bool, String> {
    let mut paths = vec![DEFAULT_OUTPUT_NAME];
    if folder_path.join(IGNORE_FILENAME).exists() {
        paths.push(IGNORE_FILENAME);
    }
    commit(folder_path, &paths, with_gitignore, message)
}

/// Stages `treelog_paths` (forced: snapshots still commit while ignore rules hide them) and,
/// if asked and git tracks or would track it, `.gitignore`. Commits only those paths, leaving
/// anything else the user staged alone. Returns whether it committed.
fn commit(
    folder_path: &Path,
    treelog_paths: &[&str],
    with_gitignore: bool,
    message: &str,
) -> Result<bool, String> {
    let mut paths = treelog_paths.to_vec();
    if !treelog_paths.is_empty() {
        let mut add = vec!["add", "-f", "--"];
        add.extend(treelog_paths);
        git_ok(folder_path, &add)?;
    }
    // An ignored, untracked `.gitignore` stays the user's choice.
    if with_gitignore && gitignore_is_trackable(folder_path) {
        git_ok(folder_path, &["add", "--", GITIGNORE])?;
        paths.push(GITIGNORE);
    }
    if paths.is_empty() {
        return Ok(false);
    }

    let mut diff = vec!["diff", "--cached", "--quiet", "--"];
    diff.extend(&paths);
    if git(folder_path, &diff)?.status.success() {
        return Ok(false);
    }

    let mut commit = vec!["commit", "-m", message, "--only", "--"];
    commit.extend(&paths);
    git_ok(folder_path, &commit)?;
    Ok(true)
}

/// Whether the folder has a `.gitignore` that git tracks or would track.
fn gitignore_is_trackable(folder_path: &Path) -> bool {
    folder_path.join(GITIGNORE).exists()
        // Exit 1: not ignored. A tracked file never counts as ignored without --no-index.
        && git(folder_path, &["check-ignore", "-q", "--", GITIGNORE])
            .is_ok_and(|out| out.status.code() == Some(1))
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

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    /// A repo with a committer identity, so tests don't depend on the machine's git config.
    fn repo() -> TempDir {
        let dir = TempDir::new().unwrap();
        let path = dir.path();
        git_ok(path, &["init", "-b", "main"]).unwrap();
        git_ok(path, &["config", "user.name", "Treelog Test"]).unwrap();
        git_ok(path, &["config", "user.email", "test@example.com"]).unwrap();
        git_ok(path, &["config", "commit.gpgsign", "false"]).unwrap();
        dir
    }

    fn write(dir: &Path, name: &str, content: &str) {
        fs::write(dir.join(name), content).unwrap();
    }

    fn read(dir: &Path, name: &str) -> String {
        fs::read_to_string(dir.join(name)).unwrap()
    }

    fn committed_files(dir: &Path, rev: &str) -> Vec<String> {
        let out = git_ok(dir, &["show", "--name-only", "--format=", rev]).unwrap();
        String::from_utf8_lossy(&out.stdout)
            .lines()
            .map(str::to_owned)
            .collect()
    }

    #[test]
    fn an_ignore_everything_gitignore_hides_treelog_files() {
        let dir = repo();
        write(dir.path(), GITIGNORE, "*\n!content.md");
        assert_eq!(
            hidden_treelog_files(dir.path()),
            vec![DEFAULT_OUTPUT_NAME, IGNORE_FILENAME]
        );
    }

    #[test]
    fn hidden_treelog_files_counts_tracked_files_too() {
        let dir = repo();
        write(dir.path(), GITIGNORE, "*\n");
        write(dir.path(), DEFAULT_OUTPUT_NAME, "{}\n");
        commit_index(dir.path(), "snapshot", false).unwrap();
        assert!(hidden_treelog_files(dir.path()).contains(&DEFAULT_OUTPUT_NAME.to_owned()));
    }

    #[test]
    fn unhiding_appends_exceptions_and_keeps_the_users_rules() {
        let dir = repo();
        write(dir.path(), GITIGNORE, "*\n!content.md");
        assert!(unhide_treelog_files(dir.path()).unwrap());
        assert_eq!(
            read(dir.path(), GITIGNORE),
            format!("*\n!content.md\n\n{UNHIDE_COMMENT}\n!.treelog.json\n!.treelogignore\n")
        );
        assert!(hidden_treelog_files(dir.path()).is_empty());
        // Nothing left to do the second time.
        assert!(!unhide_treelog_files(dir.path()).unwrap());
    }

    #[test]
    fn unhiding_only_adds_what_is_hidden() {
        let dir = repo();
        write(dir.path(), GITIGNORE, "node_modules/\n.treelogignore\n");
        assert!(unhide_treelog_files(dir.path()).unwrap());
        assert_eq!(
            read(dir.path(), GITIGNORE),
            format!("node_modules/\n.treelogignore\n\n{UNHIDE_COMMENT}\n!.treelogignore\n")
        );
    }

    #[test]
    fn a_gitignore_that_hides_nothing_is_left_alone() {
        let dir = repo();
        write(dir.path(), GITIGNORE, "target/\n");
        assert!(!unhide_treelog_files(dir.path()).unwrap());
        assert_eq!(read(dir.path(), GITIGNORE), "target/\n");
    }

    #[test]
    fn unhiding_fails_and_restores_when_a_parent_folder_is_ignored() {
        let dir = repo();
        write(dir.path(), GITIGNORE, "tracked/\n");
        let folder = dir.path().join("tracked");
        fs::create_dir(&folder).unwrap();
        write(&folder, GITIGNORE, "*.log\n");

        let err = unhide_treelog_files(&folder).unwrap_err();
        assert!(err.contains("parent folder is ignored"), "{err}");
        assert_eq!(read(&folder, GITIGNORE), "*.log\n");
    }

    #[test]
    fn initializing_an_existing_repo_unhides_and_commits_once() {
        let dir = repo();
        write(dir.path(), GITIGNORE, "*\n!content.md\n");
        git_ok(dir.path(), &["add", "-f", GITIGNORE]).unwrap();
        git_ok(dir.path(), &["commit", "-m", "user setup"]).unwrap();

        let changed = init_repo(dir.path()).unwrap();
        write(dir.path(), DEFAULT_OUTPUT_NAME, "{}\n");
        assert!(commit_index(dir.path(), "treelog: initial snapshot", changed).unwrap());

        assert_eq!(
            committed_files(dir.path(), "HEAD"),
            vec![GITIGNORE, DEFAULT_OUTPUT_NAME]
        );
        assert_eq!(committed_files(dir.path(), "HEAD~1"), vec![GITIGNORE]);
        assert!(hidden_treelog_files(dir.path()).is_empty());
    }

    #[test]
    fn initializing_a_new_repo_writes_the_default_gitignore() {
        let dir = TempDir::new().unwrap();
        assert!(!init_repo(dir.path()).unwrap());
        assert_eq!(
            read(dir.path(), GITIGNORE),
            format!("*\n!{DEFAULT_OUTPUT_NAME}\n!{IGNORE_FILENAME}\n")
        );
        assert!(hidden_treelog_files(dir.path()).is_empty());
    }

    #[test]
    fn an_ignored_untracked_gitignore_is_never_committed() {
        let dir = repo();
        write(dir.path(), GITIGNORE, "*\n");
        assert!(unhide_treelog_files(dir.path()).unwrap());
        assert!(!commit_gitignore(dir.path(), "treelog: keep snapshot files tracked").unwrap());
    }

    #[test]
    fn snapshots_leave_other_staged_changes_alone() {
        let dir = repo();
        write(dir.path(), "notes.md", "draft\n");
        git_ok(dir.path(), &["add", "notes.md"]).unwrap();
        write(dir.path(), DEFAULT_OUTPUT_NAME, "{}\n");

        assert!(commit_index(dir.path(), "snapshot", false).unwrap());
        assert_eq!(
            committed_files(dir.path(), "HEAD"),
            vec![DEFAULT_OUTPUT_NAME]
        );
        let staged = git_ok(dir.path(), &["diff", "--cached", "--name-only"]).unwrap();
        assert_eq!(String::from_utf8_lossy(&staged.stdout).trim(), "notes.md");
    }
}
