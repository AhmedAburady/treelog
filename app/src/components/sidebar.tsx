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
import { TreelogLogo } from "@/components/treelog-logo";
import { Button } from "@/components/ui/button";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import {
  Sidebar as ShadcnSidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "@/components/ui/sidebar";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatCommitDate, formatCommitTime, MOD_KEY } from "@/lib/format";
import { type CommitInfo, type DiffCounts, hasAnyChanges } from "@/types";

interface AppSidebarProps {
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

export function AppSidebar({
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
}: AppSidebarProps) {
  const [commitMsg, setCommitMsg] = useState("");
  const hasUncommitted = hasAnyChanges(uncommittedCounts);

  function handleCommitSubmit(e: React.FormEvent) {
    e.preventDefault();
    onCommitSnapshot(commitMsg);
    setCommitMsg("");
  }

  // Left inset: `pl-0` here plus `pl-sidebar-edge` on each section lines content up with the
  // traffic lights (see --spacing-sidebar-edge in index.css).
  return (
    <ShadcnSidebar variant="inset" className="pl-0">
      {/* macOS overlay titlebar spacer (clears traffic lights and drags window) */}
      <SidebarHeader
        data-tauri-drag-region
        className="h-titlebar flex-row items-center justify-end gap-1 px-2 py-0"
      >
        {folderPath && initialized && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Refresh live scan"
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
      </SidebarHeader>

      {/* Brand (shadcn sidebar block pattern: SidebarMenuButton size="lg" with a logo square) */}
      <SidebarHeader className="pt-0 pl-sidebar-edge">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" className="pointer-events-none">
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-[linear-gradient(180deg,#3a3a40_0%,#131316_55%,#050506_100%)] text-brand-lime shadow-[inset_0_1px_0_rgb(255_255_255/0.18),inset_0_0_0_1px_rgb(255_255_255/0.08),0_1px_2px_rgb(24_24_28/0.45)]">
                <TreelogLogo className="size-4" />
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-heading font-semibold">Treelog</span>
                <span className="truncate text-xs text-muted-foreground">Track the untrackable</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {/* Stable Folders list */}
        <SidebarGroup className="pl-sidebar-edge">
          <SidebarGroupLabel>Folders</SidebarGroupLabel>
          <SidebarGroupAction
            title="Add folder"
            aria-label="Add folder"
            onClick={onOpenFolderDialog}
          >
            <Plus />
          </SidebarGroupAction>
          <SidebarGroupContent>
            {folders.length === 0 ? (
              <div className="px-2 py-1">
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
              <SidebarMenu>
                {folders.map((path) => {
                  const active = path === folderPath;
                  return (
                    <SidebarMenuItem key={path}>
                      <SidebarMenuButton
                        isActive={active}
                        tooltip={path}
                        onClick={() => onSelectFolder(path)}
                      >
                        {active ? <FolderOpen /> : <Folder />}
                        <span>{folderBasename(path)}</span>
                      </SidebarMenuButton>
                      <SidebarMenuAction
                        showOnHover
                        aria-label={`Remove ${folderBasename(path)}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveFolder(path);
                        }}
                      >
                        <X />
                      </SidebarMenuAction>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            )}
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarSeparator />

        {/* Git commit history */}
        <SidebarGroup className="flex-1 pl-sidebar-edge">
          <SidebarGroupLabel className="gap-1.5">
            <History className="size-3.5" />
            History
          </SidebarGroupLabel>
          <SidebarGroupContent>
            {!folderPath ? (
              <div className="px-2 py-3 text-xs text-muted-foreground">
                Open any folder to browse its tree and track changes in{" "}
                <code className="text-foreground/80">.treelog.json</code>.
              </div>
            ) : !initialized ? (
              <div className="px-2 py-3 text-xs text-muted-foreground">
                Initialize Treelog in this folder to start tracking snapshots.
              </div>
            ) : (
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={selectedRev === null}
                    onClick={() => onSelectRev(null)}
                  >
                    <span
                      className={`size-2 shrink-0 rounded-full ${
                        hasUncommitted ? "bg-change-modified" : "bg-change-added/80"
                      }`}
                    />
                    <span className="truncate font-medium">
                      {hasUncommitted ? "Uncommitted changes" : "Current (up to date)"}
                    </span>
                  </SidebarMenuButton>
                </SidebarMenuItem>

                {hasUncommitted && (
                  <li className="px-2 py-1.5">
                    <form onSubmit={handleCommitSubmit} className="space-y-1.5">
                      <div className="flex items-center gap-2 px-1 font-mono text-xs tabular-nums">
                        {uncommittedCounts.added > 0 && (
                          <span className="text-change-added">+{uncommittedCounts.added}</span>
                        )}
                        {uncommittedCounts.modified > 0 && (
                          <span className="text-change-modified">
                            ~{uncommittedCounts.modified}
                          </span>
                        )}
                        {uncommittedCounts.moved > 0 && (
                          <span className="text-change-moved">⇄{uncommittedCounts.moved}</span>
                        )}
                        {uncommittedCounts.deleted > 0 && (
                          <span className="text-change-deleted">
                            -{uncommittedCounts.deleted}
                          </span>
                        )}
                      </div>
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
                          isGitRepo
                            ? "Snapshot message… (⌘↵ to commit)"
                            : "Update .treelog.json"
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
                    </form>
                  </li>
                )}

                {!isGitRepo ? (
                  <li className="p-2 text-xs text-muted-foreground">
                    Git is not initialized in this folder; only the latest{" "}
                    <code className="text-foreground/80">.treelog.json</code> is saved.
                  </li>
                ) : commits.length === 0 ? (
                  <li className="p-2 text-xs text-muted-foreground">
                    No commits yet for <code className="text-foreground/80">.treelog.json</code>.
                  </li>
                ) : (
                  commits.map((commit) => {
                    const isSelected = selectedRev === commit.hash;
                    return (
                      <SidebarMenuItem key={commit.hash}>
                        <SidebarMenuButton
                          isActive={isSelected}
                          onClick={() => onSelectRev(isSelected ? null : commit.hash)}
                          className="h-auto flex-col items-stretch gap-0.5 py-2"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="flex items-center gap-1.5 font-medium text-foreground/90">
                              <GitCommitHorizontal className="size-3.5 shrink-0 opacity-60" />
                              {formatCommitDate(commit.date)}
                            </span>
                            <span className="font-mono text-xs opacity-60">
                              {formatCommitTime(commit.date)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 pl-5 text-xs text-muted-foreground">
                            <span className="truncate">{commit.message}</span>
                            <span className="shrink-0 font-mono text-xs opacity-60">
                              {commit.short_hash}
                            </span>
                          </div>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })
                )}
              </SidebarMenu>
            )}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="pl-sidebar-edge">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={onOpenSettings}>
              <Settings />
              <span>Settings</span>
              <KbdGroup className="ml-auto">
                <Kbd>{MOD_KEY}</Kbd>
                <Kbd>,</Kbd>
              </KbdGroup>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </ShadcnSidebar>
  );
}
