use std::cmp::Ordering;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use anyhow::{Context, Result};
use clap::Parser;
use ignore::WalkBuilder;
use jiff::Timestamp;
use jiff::tz::TimeZone;
use serde::Serialize;

const DEFAULT_OUTPUT_NAME: &str = "declutter.json";
const IGNORE_FILENAME: &str = ".declutterignore";

#[derive(Parser, Debug)]
#[command(name = "declutter", version, about)]
struct Cli {
    /// Directory to index
    #[arg(default_value = ".")]
    path: PathBuf,

    /// Output file path [default: <PATH>/declutter.json]
    #[arg(short, long, conflicts_with = "stdout")]
    output: Option<PathBuf>,

    /// Print JSON to stdout instead of writing a file
    #[arg(long)]
    stdout: bool,

    /// Maximum directory depth to traverse (0 = unlimited)
    #[arg(short = 'd', long, default_value_t = 3)]
    max_depth: usize,

    /// Include hidden files and directories (names starting with '.')
    #[arg(long)]
    include_hidden: bool,
}

#[derive(Debug, Serialize)]
struct DeclutterIndex {
    version: u32,
    name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    max_depth: Option<usize>,
    entries: Vec<Node>,
}

#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
enum Node {
    Dir {
        name: String,
        #[serde(skip_serializing_if = "is_false")]
        truncated: bool,
        children: Vec<Node>,
    },
    File {
        name: String,
        size: u64,
        #[serde(skip_serializing_if = "Option::is_none")]
        modified: Option<String>,
    },
}

fn is_false(v: &bool) -> bool {
    !*v
}

struct WalkedItem {
    path: PathBuf,
    name: String,
    is_dir: bool,
    depth: usize,
    size: u64,
    modified: Option<String>,
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    let root = cli
        .path
        .canonicalize()
        .with_context(|| format!("failed to access path: {}", cli.path.display()))?;

    let target_output = if cli.stdout {
        None
    } else {
        Some(cli.output.unwrap_or_else(|| root.join(DEFAULT_OUTPUT_NAME)))
    };

    let output_canonical = resolve_output_path(target_output.as_deref());
    let max_depth = if cli.max_depth == 0 {
        None
    } else {
        Some(cli.max_depth)
    };

    let index = build_index(
        &root,
        max_depth,
        cli.include_hidden,
        output_canonical.as_deref(),
        &TimeZone::system(),
    )?;

    let mut json = serde_json::to_string_pretty(&index)?;
    json.push('\n');

    match target_output {
        Some(out_path) => {
            fs::write(&out_path, json)
                .with_context(|| format!("failed to write output to {}", out_path.display()))?;
        }
        None => print!("{json}"),
    }

    Ok(())
}

fn resolve_output_path(output: Option<&Path>) -> Option<PathBuf> {
    let out = output?;
    if let Ok(canon) = out.canonicalize() {
        return Some(canon);
    }
    let parent = out.parent()?.canonicalize().ok()?;
    let file_name = out.file_name()?;
    Some(parent.join(file_name))
}

fn format_date(time: Option<SystemTime>, tz: &TimeZone) -> Option<String> {
    let sys_time = time?;
    let ts = Timestamp::try_from(sys_time).ok()?;
    Some(ts.to_zoned(tz.clone()).strftime("%Y-%m-%d").to_string())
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

fn compare_nodes(a: &Node, b: &Node) -> Ordering {
    let (a_is_dir, a_name) = match a {
        Node::Dir { name, .. } => (true, name.as_str()),
        Node::File { name, .. } => (false, name.as_str()),
    };
    let (b_is_dir, b_name) = match b {
        Node::Dir { name, .. } => (true, name.as_str()),
        Node::File { name, .. } => (false, name.as_str()),
    };

    b_is_dir.cmp(&a_is_dir).then_with(|| {
        a_name
            .to_lowercase()
            .cmp(&b_name.to_lowercase())
            .then_with(|| a_name.cmp(b_name))
    })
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

fn build_index(
    root: &Path,
    max_depth: Option<usize>,
    include_hidden: bool,
    output_path: Option<&Path>,
    tz: &TimeZone,
) -> Result<DeclutterIndex> {
    let mut builder = WalkBuilder::new(root);
    builder
        .standard_filters(false)
        .hidden(!include_hidden)
        .add_custom_ignore_filename(IGNORE_FILENAME)
        .follow_links(false)
        .max_depth(max_depth);

    let out_owned = output_path.map(Path::to_path_buf);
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
            let modified = format_date(meta.as_ref().and_then(|m| m.modified().ok()), tz);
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

    let entries = assemble_children(root, &mut by_parent, max_depth);

    Ok(DeclutterIndex {
        version: 1,
        name,
        max_depth,
        entries,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn builds_deterministic_json_and_ignores_gitignore() -> Result<()> {
        let tmp = TempDir::new()?;
        let root = tmp.path();

        // .gitignore ignores everything except declutter.json, which must NOT hide files from declutter
        fs::write(root.join(".gitignore"), "*\n!declutter.json\n")?;
        fs::write(root.join("declutter.json"), "{}")?;
        fs::create_dir_all(root.join("Zebra"))?;
        fs::create_dir_all(root.join("alpha/sub"))?;
        fs::write(root.join("b.txt"), "hello")?;
        fs::write(root.join("A.txt"), "world!")?;
        fs::write(root.join("alpha/sub/deep.md"), "1234")?;

        let index = build_index(root, Some(3), false, None, &TimeZone::UTC)?;
        assert_eq!(index.version, 1);
        assert_eq!(index.max_depth, Some(3));
        assert_eq!(index.entries.len(), 4);

        // Dirs first, case-insensitive alphabetical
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
    fn respects_declutterignore_hiding_and_opaque_dirs() -> Result<()> {
        let tmp = TempDir::new()?;
        let root = tmp.path();

        // Hide secret/ completely, keep node_modules/ opaque (show dir, skip internals)
        fs::write(
            root.join(".declutterignore"),
            "secret/\nnode_modules/*\n*.tmp\n",
        )?;
        fs::create_dir_all(root.join("secret"))?;
        fs::write(root.join("secret/key.txt"), "nope")?;
        fs::create_dir_all(root.join("node_modules/pkg"))?;
        fs::write(root.join("node_modules/pkg/index.js"), "js")?;
        fs::write(root.join("scratch.tmp"), "temp")?;
        fs::write(root.join("keep.md"), "ok")?;

        let index = build_index(root, None, false, None, &TimeZone::UTC)?;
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

        let shallow = build_index(root, Some(1), false, None, &TimeZone::UTC)?;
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

        let unlimited = build_index(root, None, false, None, &TimeZone::UTC)?;
        let json = serde_json::to_string(&unlimited)?;
        assert!(json.contains("leaf.txt"));
        assert!(!json.contains("truncated"));

        Ok(())
    }
}
