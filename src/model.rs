use std::cmp::Ordering;

use serde::{Deserialize, Serialize};

pub const INDEX_VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DeclutterIndex {
    pub version: u32,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_depth: Option<usize>,
    pub entries: Vec<Node>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Node {
    Dir {
        name: String,
        #[serde(default, skip_serializing_if = "is_false")]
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

impl Node {
    pub fn name(&self) -> &str {
        match self {
            Self::Dir { name, .. } | Self::File { name, .. } => name,
        }
    }

    pub fn is_dir(&self) -> bool {
        matches!(self, Self::Dir { .. })
    }
}

/// Locale-independent deterministic ordering: directories first, then case-insensitive
/// alphabetical with exact UTF-8 byte-order tie-breaking.
pub fn compare_nodes(a: &Node, b: &Node) -> Ordering {
    b.is_dir().cmp(&a.is_dir()).then_with(|| {
        a.name()
            .to_lowercase()
            .cmp(&b.name().to_lowercase())
            .then_with(|| a.name().cmp(b.name()))
    })
}

fn is_false(v: &bool) -> bool {
    !*v
}
