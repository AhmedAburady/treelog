import {
  Folder,
  FolderOpen,
  GitCommitHorizontal,
  History,
  Plus,
  RefreshCw,
  Settings,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatCommitDate, formatCommitTime } from "@/lib/format";
import type { CommitInfo } from "@/types";

interface SidebarProps {
  folderPath: string | null;
  folders: string[];
  commits: CommitInfo[];
  isGitRepo: boolean;
  selectedRev: string | null;
  isScanning: boolean;
  onOpenFolderDialog: () => void;
  onSelectFolder: (path: string) => void;
  onRemoveFolder: (path: string) => void;
  onRescan: () => void;
  onSelectRev: (rev: string | null) => void;
  onOpenSettings: () => void;
}

function folderBasename(path: string): string {
  const parts = path.replace(/\/+$/, "").split("/");
  return parts[parts.length - 1] || path;
}

export function Sidebar({
  folderPath,
  folders,
  commits,
  isGitRepo,
  selectedRev,
  isScanning,
  onOpenFolderDialog,
  onSelectFolder,
  onRemoveFolder,
  onRescan,
  onSelectRev,
  onOpenSettings,
}: SidebarProps) {
  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar">
      {/* Native macOS overlay titlebar drag region (leaves room for traffic lights) */}
      <div
        data-tauri-drag-region
        className="flex h-10 shrink-0 items-center justify-end px-2.5"
      >
        <div className="flex items-center gap-1">
          {folderPath && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={onRescan}
                    disabled={isScanning}
                    className="text-muted-foreground hover:text-foreground"
                  />
                }
              >
                <RefreshCw className={`size-3.5 ${isScanning ? "animate-spin" : ""}`} />
              </TooltipTrigger>
              <TooltipContent side="bottom">Rescan declutter.json</TooltipContent>
            </Tooltip>
          )}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={onOpenFolderDialog}
                  className="text-muted-foreground hover:text-foreground"
                />
              }
            >
              <Plus className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent side="bottom">Add folder</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Stable Folders list (never reorders on click) */}
      <div className="px-2 pb-2.5">
        <div className="mb-1.5 flex items-center justify-between px-2">
          <span className="text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
            Folders
          </span>
        </div>

        {folders.length === 0 ? (
          <div className="px-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={onOpenFolderDialog}
              className="w-full justify-start gap-2 text-xs"
            >
              <FolderOpen className="size-3.5" />
              Open folder…
            </Button>
          </div>
        ) : (
          <div className="space-y-0.5">
            {folders.map((path) => {
              const active = path === folderPath;
              return (
                <div
                  key={path}
                  className={`group flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs transition-colors ${
                    active
                      ? "bg-sidebar-accent text-foreground"
                      : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectFolder(path)}
                    title={path}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    {active ? (
                      <FolderOpen className="size-3.5 shrink-0 text-foreground/80" />
                    ) : (
                      <Folder className="size-3.5 shrink-0 opacity-65" />
                    )}
                    <span className="truncate font-medium">{folderBasename(path)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveFolder(path);
                    }}
                    title="Remove from sidebar"
                    className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Separator className="bg-sidebar-border" />

      {/* Git commit history */}
      <div className="flex min-h-0 flex-1 flex-col pt-3">
        <div className="flex items-center justify-between px-4 pb-2">
          <div className="flex items-center gap-1.5 text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
            <History className="size-3" />
            History
          </div>
          {selectedRev && (
            <button
              type="button"
              onClick={() => onSelectRev(null)}
              className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
            >
              <X className="size-2.5" />
              Current
            </button>
          )}
        </div>

        <ScrollArea className="min-h-0 flex-1 px-2 pb-3">
          {!folderPath ? (
            <div className="px-2 py-4 text-xs text-muted-foreground">
              Open a folder containing <code className="text-foreground/80">declutter.json</code> to
              browse its tree and git diffs.
            </div>
          ) : !isGitRepo ? (
            <div className="px-2 py-4 text-xs text-muted-foreground">
              Not a git repository. Initialize git and commit{" "}
              <code className="text-foreground/80">declutter.json</code> to inspect history.
            </div>
          ) : commits.length === 0 ? (
            <div className="px-2 py-4 text-xs text-muted-foreground">
              No git commits found for <code className="text-foreground/80">declutter.json</code>{" "}
              yet.
            </div>
          ) : (
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => onSelectRev(null)}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                  selectedRev === null
                    ? "bg-sidebar-accent text-foreground"
                    : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground"
                }`}
              >
                <span className="size-1.5 shrink-0 rounded-full bg-foreground/70" />
                <span className="flex-1 truncate font-medium">Current (working)</span>
              </button>

              {commits.map((commit) => {
                const isSelected = selectedRev === commit.hash;
                return (
                  <button
                    key={commit.hash}
                    type="button"
                    onClick={() => onSelectRev(isSelected ? null : commit.hash)}
                    className={`flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left transition-colors ${
                      isSelected
                        ? "bg-sidebar-accent text-foreground"
                        : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="flex items-center gap-1 font-medium text-foreground/90">
                        <GitCommitHorizontal className="size-3 shrink-0 opacity-60" />
                        {formatCommitDate(commit.date)}
                      </span>
                      <span className="font-mono text-[10px] opacity-60">
                        {formatCommitTime(commit.date)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pl-4 text-[11px]">
                      <span className="truncate opacity-80">{commit.message}</span>
                      <span className="shrink-0 font-mono text-[10px] opacity-50">
                        {commit.short_hash}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </ScrollArea>
      </div>

      {/* Subtle footer with Settings button */}
      <div className="flex h-7 shrink-0 items-center justify-between border-t border-sidebar-border px-2">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
        >
          <Settings className="size-3" />
          Settings
        </button>
        <span className="pr-1 font-mono text-[10px] text-muted-foreground/60">⌘,</span>
      </div>
    </aside>
  );
}
