use std::collections::{BTreeMap, HashMap, HashSet};

use serde::{Deserialize, Serialize};

use crate::model::{DeclutterIndex, Node};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DiffStatus {
    Unchanged,
    Added,
    Deleted,
    Modified,
    Moved,
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct DiffCounts {
    pub added: usize,
    pub deleted: usize,
    pub modified: usize,
    pub moved: usize,
}

impl DiffCounts {
    pub fn add_assign(&mut self, other: Self) {
        self.added += other.added;
        self.deleted += other.deleted;
        self.modified += other.modified;
        self.moved += other.moved;
    }

    pub fn has_changes(self) -> bool {
        self.added > 0 || self.deleted > 0 || self.modified > 0 || self.moved > 0
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum DiffNode {
    Dir {
        name: String,
        path: String,
        status: DiffStatus,
        #[serde(default, skip_serializing_if = "is_false")]
        truncated: bool,
        counts: DiffCounts,
        children: Vec<DiffNode>,
    },
    File {
        name: String,
        path: String,
        status: DiffStatus,
        size: u64,
        #[serde(skip_serializing_if = "Option::is_none")]
        old_size: Option<u64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        modified: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        old_modified: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        moved_from: Option<String>,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DiffResult {
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_depth: Option<usize>,
    pub counts: DiffCounts,
    pub entries: Vec<DiffNode>,
}

/// Computes a deterministic tree diff between an optional `base` snapshot and `target`,
/// including metadata-based move and rename detection.
pub fn diff_indices(base: Option<&DeclutterIndex>, target: &DeclutterIndex) -> DiffResult {
    let mut entries = match base {
        Some(old) => diff_children(&old.entries, &target.entries, ""),
        None => target
            .entries
            .iter()
            .map(|n| mark_subtree(n, DiffStatus::Unchanged, ""))
            .collect(),
    };

    if base.is_some() {
        detect_moves_and_renames(&mut entries);
    }

    let counts = recompute_counts(&mut entries);

    DiffResult {
        name: target.name.clone(),
        max_depth: target.max_depth,
        counts,
        entries,
    }
}

fn join_rel(prefix: &str, name: &str) -> String {
    if prefix.is_empty() {
        name.to_string()
    } else {
        format!("{prefix}/{name}")
    }
}

fn parent_of(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(p, _)| p)
}

fn mark_subtree(node: &Node, status: DiffStatus, prefix: &str) -> DiffNode {
    match node {
        Node::Dir {
            name,
            truncated,
            children,
        } => {
            let path = join_rel(prefix, name);
            let diff_children = children
                .iter()
                .map(|c| mark_subtree(c, status, &path))
                .collect();
            DiffNode::Dir {
                name: name.clone(),
                path,
                status,
                truncated: *truncated,
                counts: DiffCounts::default(),
                children: diff_children,
            }
        }
        Node::File {
            name,
            size,
            modified,
        } => DiffNode::File {
            name: name.clone(),
            path: join_rel(prefix, name),
            status,
            size: *size,
            old_size: None,
            modified: modified.clone(),
            old_modified: None,
            moved_from: None,
        },
    }
}

fn diff_children(old_nodes: &[Node], new_nodes: &[Node], prefix: &str) -> Vec<DiffNode> {
    type SortKey = (u8, String, String);

    let make_key = |n: &Node| -> SortKey {
        let rank = if n.is_dir() { 0 } else { 1 };
        (rank, n.name().to_lowercase(), n.name().to_string())
    };

    let mut old_map: BTreeMap<SortKey, &Node> = BTreeMap::new();
    for n in old_nodes {
        old_map.insert(make_key(n), n);
    }

    let mut new_map: BTreeMap<SortKey, &Node> = BTreeMap::new();
    for n in new_nodes {
        new_map.insert(make_key(n), n);
    }

    let mut all_keys: BTreeMap<SortKey, ()> = BTreeMap::new();
    for k in old_map.keys().chain(new_map.keys()) {
        all_keys.insert(k.clone(), ());
    }

    let mut result = Vec::with_capacity(all_keys.len());

    for key in all_keys.into_keys() {
        match (old_map.get(&key).copied(), new_map.get(&key).copied()) {
            (None, Some(new_node)) => {
                result.push(mark_subtree(new_node, DiffStatus::Added, prefix));
            }
            (Some(old_node), None) => {
                result.push(mark_subtree(old_node, DiffStatus::Deleted, prefix));
            }
            (
                Some(Node::Dir {
                    children: old_ch, ..
                }),
                Some(Node::Dir {
                    name,
                    truncated,
                    children: new_ch,
                }),
            ) => {
                let path = join_rel(prefix, name);
                let children = diff_children(old_ch, new_ch, &path);
                result.push(DiffNode::Dir {
                    name: name.clone(),
                    path,
                    status: DiffStatus::Unchanged,
                    truncated: *truncated,
                    counts: DiffCounts::default(),
                    children,
                });
            }
            (
                Some(Node::File {
                    size: old_size,
                    modified: old_mod,
                    ..
                }),
                Some(Node::File {
                    name,
                    size: new_size,
                    modified: new_mod,
                }),
            ) => {
                let changed = old_size != new_size || old_mod != new_mod;
                let status = if changed {
                    DiffStatus::Modified
                } else {
                    DiffStatus::Unchanged
                };
                result.push(DiffNode::File {
                    name: name.clone(),
                    path: join_rel(prefix, name),
                    status,
                    size: *new_size,
                    old_size: changed.then_some(*old_size),
                    modified: new_mod.clone(),
                    old_modified: changed.then(|| old_mod.clone()).flatten(),
                    moved_from: None,
                });
            }
            _ => {}
        }
    }

    result
}

#[derive(Clone)]
struct FileSig {
    path: String,
    name: String,
    size: u64,
    modified: Option<String>,
}

fn collect_status_files(nodes: &[DiffNode], target: DiffStatus, out: &mut Vec<FileSig>) {
    for node in nodes {
        match node {
            DiffNode::Dir { children, .. } => collect_status_files(children, target, out),
            DiffNode::File {
                name,
                path,
                status,
                size,
                modified,
                ..
            } if *status == target => {
                out.push(FileSig {
                    path: path.clone(),
                    name: name.clone(),
                    size: *size,
                    modified: modified.clone(),
                });
            }
            DiffNode::File { .. } => {}
        }
    }
}

fn detect_moves_and_renames(entries: &mut Vec<DiffNode>) {
    let mut deleted = Vec::new();
    let mut added = Vec::new();
    collect_status_files(entries, DiffStatus::Deleted, &mut deleted);
    collect_status_files(entries, DiffStatus::Added, &mut added);

    if deleted.is_empty() || added.is_empty() {
        return;
    }

    let mut matched_deleted: HashSet<String> = HashSet::new();
    // Map: new_path -> old_path
    let mut moved_map: HashMap<String, String> = HashMap::new();

    // Pass 1: Cross-folder move (exact name + size + modified, unique on both sides)
    type MoveKey = (String, u64, Option<String>);
    let mut del_by_move: HashMap<MoveKey, Vec<&FileSig>> = HashMap::new();
    let mut add_by_move: HashMap<MoveKey, Vec<&FileSig>> = HashMap::new();
    for f in &deleted {
        del_by_move
            .entry((f.name.clone(), f.size, f.modified.clone()))
            .or_default()
            .push(f);
    }
    for f in &added {
        add_by_move
            .entry((f.name.clone(), f.size, f.modified.clone()))
            .or_default()
            .push(f);
    }
    for (key, del_list) in &del_by_move {
        if del_list.len() == 1
            && let Some(add_list) = add_by_move.get(key)
            && add_list.len() == 1
            && del_list[0].path != add_list[0].path
        {
            matched_deleted.insert(del_list[0].path.clone());
            moved_map.insert(add_list[0].path.clone(), del_list[0].path.clone());
        }
    }

    // Pass 2: Same-folder rename (same parent + non-zero size + modified, unique on both sides)
    type RenameKey = (String, u64, Option<String>);
    let mut del_by_rename: HashMap<RenameKey, Vec<&FileSig>> = HashMap::new();
    let mut add_by_rename: HashMap<RenameKey, Vec<&FileSig>> = HashMap::new();
    for f in &deleted {
        if matched_deleted.contains(&f.path) || f.size == 0 {
            continue;
        }
        del_by_rename
            .entry((parent_of(&f.path).to_string(), f.size, f.modified.clone()))
            .or_default()
            .push(f);
    }
    for f in &added {
        if moved_map.contains_key(&f.path) || f.size == 0 {
            continue;
        }
        add_by_rename
            .entry((parent_of(&f.path).to_string(), f.size, f.modified.clone()))
            .or_default()
            .push(f);
    }
    for (key, del_list) in &del_by_rename {
        if del_list.len() == 1
            && let Some(add_list) = add_by_rename.get(key)
            && add_list.len() == 1
        {
            matched_deleted.insert(del_list[0].path.clone());
            moved_map.insert(add_list[0].path.clone(), del_list[0].path.clone());
        }
    }

    if moved_map.is_empty() {
        return;
    }

    apply_moves(entries, &matched_deleted, &moved_map);
}

fn apply_moves(
    nodes: &mut Vec<DiffNode>,
    matched_deleted: &HashSet<String>,
    moved_map: &HashMap<String, String>,
) {
    nodes.retain(|node| {
        !matches!(
            node,
            DiffNode::File { path, status: DiffStatus::Deleted, .. }
                if matched_deleted.contains(path)
        )
    });

    for node in nodes.iter_mut() {
        match node {
            DiffNode::Dir { children, .. } => apply_moves(children, matched_deleted, moved_map),
            DiffNode::File {
                path,
                status,
                moved_from,
                ..
            } if *status == DiffStatus::Added => {
                if let Some(old_path) = moved_map.get(path) {
                    *status = DiffStatus::Moved;
                    *moved_from = Some(old_path.clone());
                }
            }
            DiffNode::File { .. } => {}
        }
    }
}

fn recompute_counts(nodes: &mut [DiffNode]) -> DiffCounts {
    let mut total = DiffCounts::default();
    for node in nodes.iter_mut() {
        match node {
            DiffNode::Dir {
                status,
                counts,
                children,
                ..
            } => {
                let sub = recompute_counts(children);
                *counts = sub;
                total.add_assign(sub);
                if children.is_empty() {
                    match status {
                        DiffStatus::Added => total.added += 1,
                        DiffStatus::Deleted => total.deleted += 1,
                        _ => {}
                    }
                }
            }
            DiffNode::File { status, .. } => match status {
                DiffStatus::Added => total.added += 1,
                DiffStatus::Deleted => total.deleted += 1,
                DiffStatus::Modified => total.modified += 1,
                DiffStatus::Moved => total.moved += 1,
                DiffStatus::Unchanged => {}
            },
        }
    }
    total
}

fn is_false(v: &bool) -> bool {
    !*v
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::INDEX_VERSION;

    fn file(name: &str, size: u64, modified: &str) -> Node {
        Node::File {
            name: name.to_string(),
            size,
            modified: Some(modified.to_string()),
        }
    }

    fn dir(name: &str, children: Vec<Node>) -> Node {
        Node::Dir {
            name: name.to_string(),
            truncated: false,
            children,
        }
    }

    #[test]
    fn computes_added_deleted_and_modified_counts() {
        let base = DeclutterIndex {
            version: INDEX_VERSION,
            name: "root".to_string(),
            max_depth: Some(3),
            entries: vec![
                dir("docs", vec![file("a.md", 100, "2026-08-01")]),
                file("old.txt", 50, "2026-08-01"),
            ],
        };
        let target = DeclutterIndex {
            version: INDEX_VERSION,
            name: "root".to_string(),
            max_depth: Some(3),
            entries: vec![
                dir(
                    "docs",
                    vec![
                        file("a.md", 120, "2026-08-02"),
                        file("b.md", 200, "2026-08-02"),
                    ],
                ),
                file("new.txt", 10, "2026-08-02"),
            ],
        };

        let diff = diff_indices(Some(&base), &target);
        assert_eq!(diff.counts.added, 2);
        assert_eq!(diff.counts.deleted, 1);
        assert_eq!(diff.counts.modified, 1);
        assert_eq!(diff.counts.moved, 0);
    }

    #[test]
    fn detects_moves_across_folders_and_renames_in_same_folder() {
        let base = DeclutterIndex {
            version: INDEX_VERSION,
            name: "root".to_string(),
            max_depth: Some(3),
            entries: vec![
                dir("inbox", vec![file("invoice.pdf", 4200, "2026-11-20")]),
                dir("docs", vec![file("draft.md", 512, "2026-11-21")]),
            ],
        };
        let target = DeclutterIndex {
            version: INDEX_VERSION,
            name: "root".to_string(),
            max_depth: Some(3),
            entries: vec![
                dir("inbox", vec![]),
                dir("archive", vec![file("invoice.pdf", 4200, "2026-11-20")]),
                dir("docs", vec![file("final.md", 512, "2026-11-21")]),
            ],
        };

        let diff = diff_indices(Some(&base), &target);
        assert_eq!(diff.counts.moved, 2);
        assert_eq!(diff.counts.added, 0);
        assert_eq!(diff.counts.deleted, 0);
    }

    #[test]
    fn counts_added_and_deleted_empty_directories() {
        let base = DeclutterIndex {
            version: INDEX_VERSION,
            name: "root".to_string(),
            max_depth: Some(3),
            entries: vec![dir("old-empty", vec![])],
        };
        let target = DeclutterIndex {
            version: INDEX_VERSION,
            name: "root".to_string(),
            max_depth: Some(3),
            entries: vec![dir("test1", vec![]), dir("test2", vec![])],
        };

        let diff = diff_indices(Some(&base), &target);
        assert_eq!(diff.counts.added, 2);
        assert_eq!(diff.counts.deleted, 1);
        assert!(diff.counts.has_changes());
    }
}
