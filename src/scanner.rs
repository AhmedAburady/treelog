use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use anyhow::Result;
use ignore::WalkBuilder;
use jiff::Timestamp;
use jiff::tz::TimeZone;

use crate::model::{INDEX_VERSION, Node, TreeIndex, compare_nodes};

pub const DEFAULT_OUTPUT_NAME: &str = ".treelog.json";
pub const IGNORE_FILENAME: &str = ".treelogignore";

#[derive(Debug, Clone)]
pub struct ScanOptions {
    pub max_depth: Option<usize>,
    pub include_hidden: bool,
    pub output_path: Option<PathBuf>,
    pub tz: TimeZone,
}

impl Default for ScanOptions {
    fn default() -> Self {
        Self {
            max_depth: Some(3),
            include_hidden: false,
            output_path: None,
            tz: TimeZone::system(),
        }
    }
}

struct WalkedItem {
    path: PathBuf,
    name: String,
    is_dir: bool,
    depth: usize,
    size: u64,
    modified: Option<String>,
}

/// Resolves an output path to a canonical form even when the file does not exist yet.
pub fn resolve_output_path(output: Option<&Path>) -> Option<PathBuf> {
    let out = output?;
    if let Ok(canon) = out.canonicalize() {
        return Some(canon);
    }
    let parent = out.parent()?.canonicalize().ok()?;
    let file_name = out.file_name()?;
    Some(parent.join(file_name))
}

/// Scans `root` using metadata-only, single-threaded traversal and returns a deterministic index.
pub fn scan(root: &Path, opts: &ScanOptions) -> Result<TreeIndex> {
    let mut builder = WalkBuilder::new(root);
    builder
        .standard_filters(false)
        .hidden(!opts.include_hidden)
        .add_custom_ignore_filename(IGNORE_FILENAME)
        .follow_links(false)
        .max_depth(opts.max_depth);

    let out_owned = opts.output_path.clone();
    builder.filter_entry(move |entry| {
        if entry.depth() == 0 {
            return true;
        }
        let name = entry.file_name().to_string_lossy();
        !is_always_excluded(entry.path(), &name, out_owned.as_deref())
    });

    let mut by_parent: HashMap<PathBuf, Vec<WalkedItem>> = HashMap::new();

    for entry_res in builder.build() {
        let entry = match entry_res {
            Ok(e) => e,
            Err(err) => {
                eprintln!("warning: skipping entry: {err}");
                continue;
            }
        };

        if entry.depth() == 0 {
            continue;
        }

        let Some(parent) = entry.path().parent() else {
            continue;
        };

        let is_dir = entry.file_type().is_some_and(|ft| ft.is_dir());
        let name = entry.file_name().to_string_lossy().into_owned();

        let (size, modified) = if is_dir {
            (0, None)
        } else {
            let meta = entry.metadata().ok();
            let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
            let modified = format_date(meta.as_ref().and_then(|m| m.modified().ok()), &opts.tz);
            (size, modified)
        };

        by_parent
            .entry(parent.to_path_buf())
            .or_default()
            .push(WalkedItem {
                path: entry.path().to_path_buf(),
                name,
                is_dir,
                depth: entry.depth(),
                size,
                modified,
            });
    }

    let name = root
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| root.display().to_string());

    let entries = assemble_children(root, &mut by_parent, opts.max_depth);

    Ok(TreeIndex {
        version: INDEX_VERSION,
        name,
        max_depth: opts.max_depth,
        entries,
    })
}

fn format_date(time: Option<SystemTime>, tz: &TimeZone) -> Option<String> {
    let sys_time = time?;
    let ts = Timestamp::try_from(sys_time).ok()?;
    Some(
        ts.to_zoned_datetime(tz.clone())
            .strftime("%Y-%m-%d")
            .to_string(),
    )
}

fn is_always_excluded(path: &Path, name: &str, output_path: Option<&Path>) -> bool {
    if name == ".git" || name == IGNORE_FILENAME || name == DEFAULT_OUTPUT_NAME {
        return true;
    }
    if let Some(out) = output_path
        && path == out
    {
        return true;
    }
    false
}

fn assemble_children(
    parent: &Path,
    by_parent: &mut HashMap<PathBuf, Vec<WalkedItem>>,
    max_depth: Option<usize>,
) -> Vec<Node> {
    let Some(items) = by_parent.remove(parent) else {
        return Vec::new();
    };

    let mut nodes: Vec<Node> = items
        .into_iter()
        .map(|item| {
            if item.is_dir {
                let truncated = max_depth.is_some_and(|d| item.depth >= d);
                let children = if truncated {
                    Vec::new()
                } else {
                    assemble_children(&item.path, by_parent, max_depth)
                };
                Node::Dir {
                    name: item.name,
                    truncated,
                    children,
                }
            } else {
                Node::File {
                    name: item.name,
                    size: item.size,
                    modified: item.modified,
                }
            }
        })
        .collect();

    nodes.sort_by(compare_nodes);
    nodes
}

#[cfg(test)]
mod tests {
    use std::fs;

    use tempfile::TempDir;

    use super::*;

    fn utc_opts(max_depth: Option<usize>) -> ScanOptions {
        ScanOptions {
            max_depth,
            include_hidden: false,
            output_path: None,
            tz: TimeZone::UTC,
        }
    }

    #[test]
    fn builds_deterministic_json_and_ignores_gitignore() -> Result<()> {
        let tmp = TempDir::new()?;
        let root = tmp.path();

        fs::write(root.join(".gitignore"), "*\n!.treelog.json\n")?;
        fs::write(root.join(".treelog.json"), "{}")?;
        fs::create_dir_all(root.join("Zebra"))?;
        fs::create_dir_all(root.join("alpha/sub"))?;
        fs::write(root.join("b.txt"), "hello")?;
        fs::write(root.join("A.txt"), "world!")?;
        fs::write(root.join("alpha/sub/deep.md"), "1234")?;

        let index = scan(root, &utc_opts(Some(3)))?;
        assert_eq!(index.version, INDEX_VERSION);
        assert_eq!(index.max_depth, Some(3));
        assert_eq!(index.entries.len(), 4);

        match &index.entries[0] {
            Node::Dir {
                name,
                truncated,
                children,
            } => {
                assert_eq!(name, "alpha");
                assert!(!truncated);
                assert_eq!(children.len(), 1);
            }
            _ => panic!("expected alpha dir"),
        }
        match &index.entries[1] {
            Node::Dir { name, .. } => assert_eq!(name, "Zebra"),
            _ => panic!("expected Zebra dir"),
        }
        match &index.entries[2] {
            Node::File { name, size, .. } => {
                assert_eq!(name, "A.txt");
                assert_eq!(*size, 6);
            }
            _ => panic!("expected A.txt"),
        }
        match &index.entries[3] {
            Node::File { name, size, .. } => {
                assert_eq!(name, "b.txt");
                assert_eq!(*size, 5);
            }
            _ => panic!("expected b.txt"),
        }

        Ok(())
    }

    #[test]
    fn respects_treelogignore_hiding_and_opaque_dirs() -> Result<()> {
        let tmp = TempDir::new()?;
        let root = tmp.path();

        fs::write(
            root.join(".treelogignore"),
            "secret/\nnode_modules/*\n*.tmp\n",
        )?;
        fs::create_dir_all(root.join("secret"))?;
        fs::write(root.join("secret/key.txt"), "nope")?;
        fs::create_dir_all(root.join("node_modules/pkg"))?;
        fs::write(root.join("node_modules/pkg/index.js"), "js")?;
        fs::write(root.join("scratch.tmp"), "temp")?;
        fs::write(root.join("keep.md"), "ok")?;

        let index = scan(root, &utc_opts(None))?;
        assert_eq!(index.entries.len(), 2);

        match &index.entries[0] {
            Node::Dir { name, children, .. } => {
                assert_eq!(name, "node_modules");
                assert!(children.is_empty());
            }
            _ => panic!("expected opaque node_modules dir"),
        }
        match &index.entries[1] {
            Node::File { name, .. } => assert_eq!(name, "keep.md"),
            _ => panic!("expected keep.md"),
        }

        Ok(())
    }

    #[test]
    fn marks_truncated_dirs_at_max_depth_and_supports_unlimited() -> Result<()> {
        let tmp = TempDir::new()?;
        let root = tmp.path();

        fs::create_dir_all(root.join("a/b/c"))?;
        fs::write(root.join("a/b/c/leaf.txt"), "hi")?;

        let shallow = scan(root, &utc_opts(Some(1)))?;
        match &shallow.entries[0] {
            Node::Dir {
                name,
                truncated,
                children,
            } => {
                assert_eq!(name, "a");
                assert!(*truncated);
                assert!(children.is_empty());
            }
            _ => panic!("expected truncated dir a"),
        }

        let unlimited = scan(root, &utc_opts(None))?;
        let json = serde_json::to_string(&unlimited)?;
        assert!(json.contains("leaf.txt"));
        assert!(!json.contains("truncated"));

        Ok(())
    }
}
