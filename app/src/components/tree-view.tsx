import {
  ChevronRight,
  Clipboard,
  Copy,
  ExternalLink,
  FileText,
  Folder,
  FolderOpen,
  FolderSearch,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatSize } from "@/lib/format";
import type { DiffDirNode, DiffFileNode, DiffNode, DiffStatus } from "@/types";

interface TreeActions {
  onOpenNode: (relPath: string) => void;
  onRevealNode: (relPath: string) => void;
  onCopyPath: (relPath: string, relative: boolean) => void;
}

interface TreeViewProps extends TreeActions {
  nodes: DiffNode[];
  expanded: Set<string>;
  forceExpand: boolean;
  onToggleDir: (path: string) => void;
}

function statusRowClass(status: DiffStatus): string {
  switch (status) {
    case "added":
      return "bg-change-added/8 hover:bg-change-added/14";
    case "deleted":
      return "bg-change-deleted/8 hover:bg-change-deleted/14 opacity-75";
    case "modified":
      return "bg-change-modified/8 hover:bg-change-modified/14";
    case "moved":
      return "bg-change-moved/8 hover:bg-change-moved/14";
    default:
      return "hover:bg-accent/60";
  }
}

const PIP_STYLES: Record<Exclude<DiffStatus, "unchanged">, { label: string; cls: string }> = {
  added: {
    label: "A",
    cls: "text-change-added border-change-added/30 bg-change-added/10",
  },
  modified: {
    label: "M",
    cls: "text-change-modified border-change-modified/30 bg-change-modified/10",
  },
  deleted: {
    label: "D",
    cls: "text-change-deleted border-change-deleted/30 bg-change-deleted/10",
  },
  moved: {
    label: "R",
    cls: "text-change-moved border-change-moved/30 bg-change-moved/10",
  },
};

function StatusPip({ status }: { status: DiffStatus }) {
  if (status === "unchanged") return null;
  const { label, cls } = PIP_STYLES[status];
  return (
    <Badge
      variant="outline"
      className={`h-5 min-w-5 justify-center rounded px-1 font-mono text-[0.6875rem] font-medium ${cls}`}
    >
      {label}
    </Badge>
  );
}

interface NodeContextMenuProps extends TreeActions {
  relPath: string;
  isDeleted: boolean;
  children: React.ReactNode;
}

function NodeContextMenu({
  relPath,
  isDeleted,
  onOpenNode,
  onRevealNode,
  onCopyPath,
  children,
}: NodeContextMenuProps) {
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<div />}>{children}</ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <ContextMenuItem disabled={isDeleted} onClick={() => onOpenNode(relPath)}>
          <ExternalLink className="size-4" />
          Open
        </ContextMenuItem>
        <ContextMenuItem disabled={isDeleted} onClick={() => onRevealNode(relPath)}>
          <FolderSearch className="size-4" />
          Reveal in Finder
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => onCopyPath(relPath, false)}>
          <Copy className="size-4" />
          Copy Path
        </ContextMenuItem>
        <ContextMenuItem onClick={() => onCopyPath(relPath, true)}>
          <Clipboard className="size-4" />
          Copy Relative Path
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

function FileSizeLabel({ node }: { node: DiffFileNode }) {
  const showDelta =
    node.status === "modified" && node.old_size !== undefined && node.old_size !== node.size;
  if (!showDelta) return <span>{formatSize(node.size)}</span>;

  return (
    <span>
      <span className="line-through opacity-60">{formatSize(node.old_size!)}</span>
      {" → "}
      <span className="text-change-modified">{formatSize(node.size)}</span>
    </span>
  );
}

function FileRow({
  node,
  indentRem,
  actions,
}: {
  node: DiffFileNode;
  indentRem: number;
  actions: TreeActions;
}) {
  const isDeleted = node.status === "deleted";
  return (
    <NodeContextMenu relPath={node.path} isDeleted={isDeleted} {...actions}>
      <div
        onDoubleClick={() => {
          if (!isDeleted) actions.onOpenNode(node.path);
        }}
        className={`group flex h-8 items-center gap-2 rounded-md pr-3 text-sm transition-colors ${statusRowClass(node.status)}`}
        style={{ paddingLeft: `${indentRem + 1.25}rem` }}
      >
        <FileText className="size-4 shrink-0 text-muted-foreground/70" />
        <span
          className={`min-w-0 truncate ${
            isDeleted ? "line-through text-muted-foreground" : "text-foreground/90"
          }`}
          title={node.path}
        >
          {node.name}
        </span>

        {node.moved_from && (
          <span
            className="min-w-0 flex-1 truncate text-xs text-change-moved/85"
            title={`Moved from ${node.moved_from}`}
          >
            ← {node.moved_from}
          </span>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-3.5 text-xs tabular-nums text-muted-foreground">
          <FileSizeLabel node={node} />
          {node.modified && (
            <span className="w-[5.25rem] text-right text-muted-foreground/80">
              {node.modified}
            </span>
          )}
          <div className="flex w-6 justify-end">
            <StatusPip status={node.status} />
          </div>
        </div>
      </div>
    </NodeContextMenu>
  );
}

function DirRow({
  node,
  depth,
  indentRem,
  expanded,
  forceExpand,
  onToggleDir,
  actions,
}: {
  node: DiffDirNode;
  depth: number;
  indentRem: number;
  expanded: Set<string>;
  forceExpand: boolean;
  onToggleDir: (path: string) => void;
  actions: TreeActions;
}) {
  const isOpen = forceExpand || expanded.has(node.path);
  const hasChildren = node.children.length > 0;
  const hasCounts =
    node.counts.added > 0 ||
    node.counts.deleted > 0 ||
    node.counts.modified > 0 ||
    node.counts.moved > 0;
  const isDeleted = node.status === "deleted";

  return (
    <Collapsible open={isOpen} onOpenChange={() => onToggleDir(node.path)}>
      <NodeContextMenu relPath={node.path} isDeleted={isDeleted} {...actions}>
        <CollapsibleTrigger
          render={
            <button
              type="button"
              className={`group flex h-8 w-full items-center gap-2 rounded-md pr-3 text-left text-sm transition-colors ${statusRowClass(node.status)}`}
              style={{ paddingLeft: `${indentRem}rem` }}
            />
          }
        >
          <ChevronRight
            className={`size-3.5 shrink-0 text-muted-foreground/70 transition-transform duration-150 ${
              isOpen ? "rotate-90" : ""
            } ${hasChildren ? "" : "opacity-25"}`}
          />
          {isOpen ? (
            <FolderOpen className="size-4 shrink-0 text-foreground/75" />
          ) : (
            <Folder className="size-4 shrink-0 text-muted-foreground" />
          )}

          <span
            className={`min-w-0 flex-1 truncate font-medium ${
              isDeleted ? "line-through text-muted-foreground" : "text-foreground"
            }`}
            title={node.path}
          >
            {node.name}
          </span>

          {node.truncated && (
            <span className="rounded bg-secondary px-1.5 py-0.5 text-[0.6875rem] text-muted-foreground">
              depth limit
            </span>
          )}

          {hasCounts && (
            <div className="flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums">
              {node.counts.added > 0 && (
                <span className="text-change-added">+{node.counts.added}</span>
              )}
              {node.counts.modified > 0 && (
                <span className="text-change-modified">~{node.counts.modified}</span>
              )}
              {node.counts.moved > 0 && (
                <span className="text-change-moved">⇄{node.counts.moved}</span>
              )}
              {node.counts.deleted > 0 && (
                <span className="text-change-deleted">-{node.counts.deleted}</span>
              )}
            </div>
          )}

          <div className="flex w-6 justify-end">
            <StatusPip status={node.status} />
          </div>
        </CollapsibleTrigger>
      </NodeContextMenu>

      {hasChildren && (
        <CollapsibleContent>
          <div className="relative">
            <span
              className="pointer-events-none absolute top-0 bottom-0 w-px bg-border/60"
              style={{ left: `${indentRem + 0.4375}rem` }}
            />
            {node.children.map((child) => (
              <TreeBranch
                key={child.path}
                node={child}
                depth={depth + 1}
                expanded={expanded}
                forceExpand={forceExpand}
                onToggleDir={onToggleDir}
                actions={actions}
              />
            ))}
          </div>
        </CollapsibleContent>
      )}
    </Collapsible>
  );
}

function TreeBranch({
  node,
  depth,
  expanded,
  forceExpand,
  onToggleDir,
  actions,
}: {
  node: DiffNode;
  depth: number;
  expanded: Set<string>;
  forceExpand: boolean;
  onToggleDir: (path: string) => void;
  actions: TreeActions;
}) {
  const indentRem = depth * 1.125 + 0.625;
  if (node.kind === "file") {
    return <FileRow node={node} indentRem={indentRem} actions={actions} />;
  }
  return (
    <DirRow
      node={node}
      depth={depth}
      indentRem={indentRem}
      expanded={expanded}
      forceExpand={forceExpand}
      onToggleDir={onToggleDir}
      actions={actions}
    />
  );
}

export function TreeView({
  nodes,
  expanded,
  forceExpand,
  onToggleDir,
  onOpenNode,
  onRevealNode,
  onCopyPath,
}: TreeViewProps) {
  if (nodes.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
        No matching files or folders.
      </div>
    );
  }

  const actions: TreeActions = { onOpenNode, onRevealNode, onCopyPath };

  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="px-2.5 py-2">
        {nodes.map((node) => (
          <TreeBranch
            key={node.path}
            node={node}
            depth={0}
            expanded={expanded}
            forceExpand={forceExpand}
            onToggleDir={onToggleDir}
            actions={actions}
          />
        ))}
      </div>
    </ScrollArea>
  );
}
