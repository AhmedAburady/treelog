export type DiffStatus = "unchanged" | "added" | "deleted" | "modified";

export interface DiffCounts {
  added: number;
  deleted: number;
  modified: number;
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
  is_git_repo: boolean;
  commits: CommitInfo[];
  diff: DiffResult;
}
