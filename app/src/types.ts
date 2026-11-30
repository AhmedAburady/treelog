export type DiffStatus = "unchanged" | "added" | "deleted" | "modified" | "moved";

export interface DiffCounts {
  added: number;
  deleted: number;
  modified: number;
  moved: number;
}

export interface DiffDirNode {
  kind: "dir";
  name: string;
  path: string;
  status: DiffStatus;
  truncated?: boolean;
  counts: DiffCounts;
  children: DiffNode[];
}

export interface DiffFileNode {
  kind: "file";
  name: string;
  path: string;
  status: DiffStatus;
  size: number;
  old_size?: number;
  modified?: string;
  old_modified?: string;
  moved_from?: string;
}

export type DiffNode = DiffDirNode | DiffFileNode;

export interface DiffResult {
  name: string;
  max_depth?: number;
  counts: DiffCounts;
  entries: DiffNode[];
}

export interface CommitInfo {
  hash: string;
  short_hash: string;
  date: string;
  message: string;
}

export interface FolderState {
  folder_path: string;
  folder_name: string;
  initialized: boolean;
  is_git_repo: boolean;
  /** Treelog's files that the repo's ignore rules hide (src-tauri/src/git.rs). */
  hidden_files: string[];
  commits: CommitInfo[];
  uncommitted_counts: DiffCounts;
  diff: DiffResult | null;
}

export function hasAnyChanges(counts: DiffCounts): boolean {
  return counts.added > 0 || counts.deleted > 0 || counts.modified > 0 || counts.moved > 0;
}
