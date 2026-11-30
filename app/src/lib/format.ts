import type { DiffNode } from "@/types";

export const MOD_KEY =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.userAgent)
    ? "⌘"
    : "Ctrl";

export function formatSize(bytes: number): string {
  const kb = 1024;
  const mb = kb * 1024;
  const gb = mb * 1024;

  if (bytes >= gb) return `${(bytes / gb).toFixed(1)} GB`;
  if (bytes >= mb) return `${(bytes / mb).toFixed(1)} MB`;
  if (bytes >= kb) return `${(bytes / kb).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function formatCommitDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatCommitTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function filterTree(
  nodes: DiffNode[],
  query: string,
  changesOnly: boolean,
  maxDepth: number,
  currentDepth = 1,
): DiffNode[] {
  const q = query.trim().toLowerCase();
  const out: DiffNode[] = [];

  for (const node of nodes) {
    if (node.kind === "file") {
      if (changesOnly && node.status === "unchanged") continue;
      if (q && !node.path.toLowerCase().includes(q)) continue;
      out.push(node);
    } else {
      const withinDepth = maxDepth === 0 || currentDepth < maxDepth;
      const filteredChildren = withinDepth
        ? filterTree(node.children, q, changesOnly, maxDepth, currentDepth + 1)
        : [];

      const selfMatchesQuery = !q || node.path.toLowerCase().includes(q);
      const selfHasChange =
        node.status !== "unchanged" ||
        node.counts.added > 0 ||
        node.counts.deleted > 0 ||
        node.counts.modified > 0 ||
        node.counts.moved > 0;

      if (changesOnly && !selfHasChange && filteredChildren.length === 0) {
        continue;
      }

      if (q && !selfMatchesQuery && filteredChildren.length === 0) {
        continue;
      }

      out.push({
        ...node,
        children: filteredChildren,
      });
    }
  }

  return out;
}

export function collectDirPaths(nodes: DiffNode[], maxDepth = 0, depth = 1): string[] {
  const paths: string[] = [];
  for (const node of nodes) {
    if (node.kind === "dir") {
      paths.push(node.path);
      if (maxDepth === 0 || depth < maxDepth) {
        paths.push(...collectDirPaths(node.children, maxDepth, depth + 1));
      }
    }
  }
  return paths;
}

export function countTotals(nodes: DiffNode[]): { files: number; dirs: number; bytes: number } {
  let files = 0;
  let dirs = 0;
  let bytes = 0;

  for (const node of nodes) {
    if (node.kind === "file") {
      files += 1;
      bytes += node.size;
    } else {
      dirs += 1;
      const sub = countTotals(node.children);
      files += sub.files;
      dirs += sub.dirs;
      bytes += sub.bytes;
    }
  }

  return { files, dirs, bytes };
}

/** "Treelog's files are hidden" or ".treelog.json is hidden", for the `.gitignore` warnings. */
export function hiddenFilesSentence(files: string[]): string {
  return files.length === 1 ? `${files[0]} is hidden` : "Treelog's files are hidden";
}
