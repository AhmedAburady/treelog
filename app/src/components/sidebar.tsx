import { useState } from "react";
import {
  Check,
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
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatCommitDate, formatCommitTime } from "@/lib/format";
import { type CommitInfo, type DiffCounts, hasAnyChanges } from "@/types";

interface SidebarProps {
  folderPath: string | null;
  initialized: boolean;
  folders: string[];
  commits: CommitInfo[];
  isGitRepo: boolean;
  uncommittedCounts: DiffCounts;
  selectedRev: string | null;
  isScanning: boolean;
  isCommitting: boolean;
  onOpenFolderDialog: () => void;
  onSelectFolder: (path: string) => void;
  onRemoveFolder: (path: string) => void;
  onRescan: () => void;
  onCommitSnapshot: (message: string) => void;
  onSelectRev: (rev: string | null) => void;
  onOpenSettings: () => void;
}

function folderBasename(path: string): string {
  const parts = path.replace(/\/+$/, "").split("/");
  return parts[parts.length - 1] || path;
}

export function Sidebar({
  folderPath,
  initialized,
  folders,
  commits,
  isGitRepo,
  uncommittedCounts,
  selectedRev,
  isScanning,
  isCommitting,
  onOpenFolderDialog,
  onSelectFolder,
  onRemoveFolder,
  onRescan,
  onCommitSnapshot,
  onSelectRev,
  onOpenSettings,
}: SidebarProps) {
  const [commitMsg, setCommitMsg] = useState("");
  const hasUncommitted = hasAnyChanges(uncommittedCounts);

  function handleCommitSubmit(e: React.FormEvent) {
    e.preventDefault();
    onCommitSnapshot(commitMsg);
    setCommitMsg("");
  }

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-sidebar-border bg-sidebar">
      {/* Native macOS overlay titlebar drag region (leaves room for traffic lights) */}
      <div
        data-tauri-drag-region
        className="flex h-11 shrink-0 items-center justify-end px-3"
      >
        <div className="flex items-center gap-1">
          {folderPath && initialized && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Rescan folder"
                    onClick={onRescan}
                    disabled={isScanning}
                    className="size-7 text-muted-foreground hover:text-foreground"
                  />
                }
              >
                <RefreshCw className={`size-3.5 ${isScanning ? "animate-spin" : ""}`} />
              </TooltipTrigger>
              <TooltipContent side="bottom">Refresh live scan</TooltipContent>
            </Tooltip>
          )}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Add folder"
                  onClick={onOpenFolderDialog}
                  className="size-7 text-muted-foreground hover:text-foreground"
                />
              }
            >
              <Plus className="size-4" />
            </TooltipTrigger>
            <TooltipContent side="bottom">Add folder</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Stable Folders list (never reorders on click) */}
      <div className="px-2.5 pb-3">
        <div className="flex h-6 items-center px-2">
          <span className="text-[0.6875rem] font-medium tracking-wider text-muted-foreground uppercase">
            Folders
          </span>
        </div>

        {folders.length === 0 ? (
          <div className="mt-1 px-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={onOpenFolderDialog}
              className="w-full justify-start gap-2 text-xs"
            >
              <FolderOpen className="size-4" />
              Open folder…
            </Button>
          </div>
        ) : (
          <div className="mt-0.5 space-y-0.5">
            {folders.map((path) => {
              const active = path === folderPath;
              return (
                <div
                  key={path}
                  className={`group flex h-8 items-center gap-1.5 rounded-md px-2 text-[0.8125rem] transition-colors ${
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
                      <FolderOpen className="size-4 shrink-0 text-foreground/80" />
                    ) : (
                      <Folder className="size-4 shrink-0 opacity-65" />
                    )}
                    <span className="truncate font-medium">{folderBasename(path)}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${folderBasename(path)}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveFolder(path);
                    }}
                    title="Remove from sidebar"
                    className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Separator className="bg-sidebar-border" />

      {/* Git commit history */}
      <div className="flex min-h-0 flex-1 flex-col pt-2.5">
        <div className="flex h-6 shrink-0 items-center px-4">
          <div className="flex items-center gap-1.5 text-[0.6875rem] font-medium tracking-wider text-muted-foreground uppercase">
            <History className="size-3.5" />
            History
          </div>
        </div>

        <ScrollArea className="min-h-0 flex-1 px-2.5 pt-1 pb-3">
          {!folderPath ? (
            <div className="px-2 py-4 text-xs text-muted-foreground">
              Open any folder to browse its tree and track changes in{" "}
              <code className="text-foreground/80">.treelog.json</code>.
            </div>
          ) : !initialized ? (
            <div className="px-2 py-4 text-xs text-muted-foreground">
              Initialize Treelog in this folder to start tracking snapshots.
            </div>
          ) : (
            <div className="space-y-1">
              {/* Live / Uncommitted row */}
              <div
                className={`rounded-md transition-colors ${
                  selectedRev === null ? "bg-sidebar-accent text-foreground" : ""
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectRev(null)}
                  className={`flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[0.8125rem] transition-colors ${
                    selectedRev === null
                      ? "text-foreground"
                      : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground"
                  }`}
                >
                  <span
                    className={`size-2 shrink-0 rounded-full ${
                      hasUncommitted ? "bg-change-modified" : "bg-change-added/80"
                    }`}
                  />
                  <span className="flex-1 truncate font-medium">
                    {hasUncommitted ? "Uncommitted changes" : "Current (up to date)"}
                  </span>
                </button>

                {hasUncommitted && (
                  <form onSubmit={handleCommitSubmit} className="space-y-1.5 px-2 pb-2">
                    <div className="flex items-center gap-2 pl-4 font-mono text-[0.6875rem] tabular-nums">
                      {uncommittedCounts.added > 0 && (
                        <span className="text-change-added">+{uncommittedCounts.added}</span>
                      )}
                      {uncommittedCounts.modified > 0 && (
                        <span className="text-change-modified">~{uncommittedCounts.modified}</span>
                      )}
                      {uncommittedCounts.moved > 0 && (
                        <span className="text-change-moved">⇄{uncommittedCounts.moved}</span>
                      )}
                      {uncommittedCounts.deleted > 0 && (
                        <span className="text-change-deleted">-{uncommittedCounts.deleted}</span>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Textarea
                        rows={2}
                        value={commitMsg}
                        onChange={(e) => setCommitMsg(e.target.value)}
                        onKeyDown={(e) => {
                          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                            e.preventDefault();
                            onCommitSnapshot(commitMsg);
                            setCommitMsg("");
                          }
                        }}
                        placeholder={
                          isGitRepo ? "Snapshot message… (⌘↵ to commit)" : "Update .treelog.json"
                        }
                        aria-label="Snapshot commit message"
                        className="min-h-14 resize-none border-transparent bg-background/70 px-2 py-1.5 text-xs leading-snug"
                      />
                      <Button
                        type="submit"
                        size="sm"
                        disabled={isCommitting}
                        className="h-7 w-full gap-1.5 text-xs"
                      >
                        <Check className="size-3.5" />
                        {isGitRepo ? "Commit snapshot" : "Save .treelog.json"}
                      </Button>
                    </div>
                  </form>
                )}
              </div>

              {!isGitRepo ? (
                <div className="px-2 py-2 text-xs text-muted-foreground">
                  Git is not initialized in this folder; only the latest{" "}
                  <code className="text-foreground/80">.treelog.json</code> is saved.
                </div>
              ) : commits.length === 0 ? (
                <div className="px-2 py-2 text-xs text-muted-foreground">
                  No commits yet for <code className="text-foreground/80">.treelog.json</code>.
                </div>
              ) : (
                commits.map((commit) => {
                  const isSelected = selectedRev === commit.hash;
                  return (
                    <button
                      key={commit.hash}
                      type="button"
                      onClick={() => onSelectRev(isSelected ? null : commit.hash)}
                      className={`flex w-full flex-col gap-0.5 rounded-md px-2 py-2 text-left transition-colors ${
                        isSelected
                          ? "bg-sidebar-accent text-foreground"
                          : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-1.5 font-medium text-foreground/90">
                          <GitCommitHorizontal className="size-3.5 shrink-0 opacity-60" />
                          {formatCommitDate(commit.date)}
                        </span>
                        <span className="font-mono text-[0.6875rem] opacity-60">
                          {formatCommitTime(commit.date)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pl-5 text-xs">
                        <span className="truncate opacity-80">{commit.message}</span>
                        <span className="shrink-0 font-mono text-[0.6875rem] opacity-50">
                          {commit.short_hash}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </ScrollArea>
      </div>

      {/* Subtle footer with Settings button */}
      <div className="flex h-8 shrink-0 items-center justify-between border-t border-sidebar-border px-2.5">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex items-center gap-1.5 rounded px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
        >
          <Settings className="size-3.5" />
          Settings
        </button>
        <span className="pr-1 font-mono text-[0.6875rem] text-muted-foreground/60">⌘,</span>
      </div>
    </aside>
  );
}
