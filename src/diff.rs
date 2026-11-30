use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::model::{DeclutterIndex, Node};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DiffStatus {
    Unchanged,
    Added,
    Deleted,
    Modified,
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct DiffCounts {
    pub added: usize,
    pub deleted: usize,
    pub modified: usize,
}

impl DiffCounts {
    pub fn add_assign(&mut self, other: Self) {
        self.added += other.added;
        self.deleted += other.deleted;
        self.modified += other.modified;
    }

    pub fn has_changes(self) -> bool {
        self.added > 0 || self.deleted > 0 || self.modified > 0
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

/// Computes a deterministic tree diff between an optional `base` snapshot and `target`.
/// When `base` is `None`, all nodes in `target` are marked `Unchanged`.
pub fn diff_indices(base: Option<&DeclutterIndex>, target: &DeclutterIndex) -> DiffResult {
    let (entries, counts) = match base {
        Some(old) => diff_children(&old.entries, &target.entries, ""),
        None => (
            target
                .entries
                .iter()
                .map(|n| mark_subtree(n, DiffStatus::Unchanged, "").0)
                .collect(),
            DiffCounts::default(),
        ),
    };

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

fn mark_subtree(node: &Node, status: DiffStatus, prefix: &str) -> (DiffNode, DiffCounts) {
    let mut counts = DiffCounts::default();
    match node {
        Node::Dir {
            name,
            truncated,
            children,
        } => {
            let path = join_rel(prefix, name);
            let mut diff_children = Vec::with_capacity(children.len());
            for child in children {
                let (c_node, c_counts) = mark_subtree(child, status, &path);
                counts.add_assign(c_counts);
                diff_children.push(c_node);
            }
            (
                DiffNode::Dir {
                    name: name.clone(),
                    path,
                    status,
                    truncated: *truncated,
                    counts,
                    children: diff_children,
                },
                counts,
            )
        }
        Node::File {
            name,
            size,
            modified,
        } => {
            match status {
                DiffStatus::Added => counts.added = 1,
                DiffStatus::Deleted => counts.deleted = 1,
                DiffStatus::Modified => counts.modified = 1,
                DiffStatus::Unchanged => {}
            }
            (
                DiffNode::File {
                    name: name.clone(),
                    path: join_rel(prefix, name),
                    status,
                    size: *size,
                    old_size: None,
                    modified: modified.clone(),
                    old_modified: None,
                },
                counts,
            )
        }
    }
}

fn diff_children(
    old_nodes: &[Node],
    new_nodes: &[Node],
    prefix: &str,
) -> (Vec<DiffNode>, DiffCounts) {
    // Key by (is_dir_rank, lowercase_name, exact_name) so ordering stays deterministic:
    // directories first (0), files second (1).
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
    let mut total_counts = DiffCounts::default();

    for key in all_keys.into_keys() {
        match (old_map.get(&key).copied(), new_map.get(&key).copied()) {
            (None, Some(new_node)) => {
                let (dn, c) = mark_subtree(new_node, DiffStatus::Added, prefix);
                total_counts.add_assign(c);
                result.push(dn);
            }
            (Some(old_node), None) => {
                let (dn, c) = mark_subtree(old_node, DiffStatus::Deleted, prefix);
                total_counts.add_assign(c);
                result.push(dn);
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
                let (children, c) = diff_children(old_ch, new_ch, &path);
                total_counts.add_assign(c);
                result.push(DiffNode::Dir {
                    name: name.clone(),
                    path,
                    status: DiffStatus::Unchanged,
                    truncated: *truncated,
                    counts: c,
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
                    total_counts.modified += 1;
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
                });
            }
            // Same name switched between dir and file: impossible under (rank, ...) key
            _ => {}
        }
    }

    (result, total_counts)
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
    }
}
