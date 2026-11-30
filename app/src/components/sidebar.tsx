import {
  FolderOpen,
  GitCommitHorizontal,
  History,
  RefreshCw,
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
  folderName: string | null;
  folderPath: string | null;
  recentFolders: string[];
  commits: CommitInfo[];
  isGitRepo: boolean;
  selectedBaseRev: string | null;
  isScanning: boolean;
  onOpenFolderDialog: () => void;
  onSelectRecentFolder: (path: string) => void;
  onRescan: () => void;
  onSelectBaseRev: (rev: string | null) => void;
}

function folderBasename(path: string): string {
  const parts = path.replace(/\/+$/, "").split("/");
  return parts[parts.length - 1] || path;
}

export function Sidebar({
  folderName,
  folderPath,
  recentFolders,
  commits,
  isGitRepo,
  selectedBaseRev,
  isScanning,
  onOpenFolderDialog,
  onSelectRecentFolder,
  onRescan,
  onSelectBaseRev,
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
              <FolderOpen className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent side="bottom">Open folder</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Active folder summary */}
      <div className="px-3 pb-3">
        {folderName ? (
          <div className="rounded-md bg-sidebar-accent/55 px-2.5 py-2">
            <div className="truncate text-[13px] font-medium text-foreground">
              {folderName}
            </div>
            <div
              className="mt-0.5 truncate text-[11px] text-muted-foreground"
              title={folderPath ?? undefined}
            >
              {folderPath}
            </div>
          </div>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            onClick={onOpenFolderDialog}
            className="w-full justify-start gap-2 text-xs"
          >
            <FolderOpen className="size-3.5" />
            Open folder…
          </Button>
        )}
      </div>

      {/* Recent folders */}
      {recentFolders.length > 1 && (
        <>
          <div className="px-3 pb-2">
            <div className="mb-1.5 px-1 text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
              Recent
            </div>
            <div className="space-y-0.5">
              {recentFolders.map((path) => {
                const active = path === folderPath;
                return (
                  <button
                    key={path}
                    type="button"
                    onClick={() => onSelectRecentFolder(path)}
                    title={path}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs transition-colors ${
                      active
                        ? "bg-sidebar-accent text-foreground"
                        : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground"
                    }`}
                  >
                    <FolderOpen className="size-3 shrink-0 opacity-70" />
                    <span className="truncate">{folderBasename(path)}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <Separator className="bg-sidebar-border" />
        </>
      )}

      {/* Git commit history */}
      <div className="flex min-h-0 flex-1 flex-col pt-3">
        <div className="flex items-center justify-between px-4 pb-2">
          <div className="flex items-center gap-1.5 text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
            <History className="size-3" />
            History
          </div>
          {selectedBaseRev && (
            <button
              type="button"
              onClick={() => onSelectBaseRev(null)}
              className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
            >
              <X className="size-2.5" />
              Clear diff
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
              <code className="text-foreground/80">declutter.json</code> to compare dates.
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
                onClick={() => onSelectBaseRev(null)}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                  selectedBaseRev === null
                    ? "bg-sidebar-accent text-foreground"
                    : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground"
                }`}
              >
                <span className="size-1.5 shrink-0 rounded-full bg-foreground/70" />
                <span className="flex-1 truncate font-medium">Current (working)</span>
              </button>

              {commits.map((commit) => {
                const isSelected = selectedBaseRev === commit.hash;
                return (
                  <button
                    key={commit.hash}
                    type="button"
                    onClick={() => onSelectBaseRev(isSelected ? null : commit.hash)}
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
    </aside>
  );
}
