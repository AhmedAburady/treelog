import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { EyeOff, FolderOpen, X } from "lucide-react";
import { InitFolderCard } from "@/components/init-folder-card";
import { SettingsDialog } from "@/components/settings-dialog";
import { AppSidebar } from "@/components/sidebar";
import { TopToolbar } from "@/components/top-toolbar";
import { TreeView } from "@/components/tree-view";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAppUpdate } from "@/hooks/use-app-update";
import { useTreelogFolder } from "@/hooks/use-treelog-folder";
import { useWindowZoom } from "@/hooks/use-window-zoom";
import { countTotals, filterTree, formatSize, hiddenFilesSentence } from "@/lib/format";
import { type DiffCounts, hasAnyChanges } from "@/types";

const EMPTY_COUNTS: DiffCounts = { added: 0, deleted: 0, modified: 0, moved: 0 };

function EmptyState({ onOpenFolder }: { onOpenFolder: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <div className="flex size-11 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
        <FolderOpen className="size-5" />
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">No folder opened</p>
        <p className="max-w-xs text-xs text-muted-foreground">
          Open any folder to browse its tree, initialize{" "}
          <code className="text-foreground/80">.treelog.json</code>, and inspect git diffs.
        </p>
      </div>
      <Button
        variant="secondary"
        size="sm"
        onClick={onOpenFolder}
        className="mt-1 gap-2 text-xs"
      >
        <FolderOpen className="size-4" />
        Open Folder
      </Button>
    </div>
  );
}

export default function App() {
  useWindowZoom();
  useAppUpdate();

  const treelog = useTreelogFolder();
  const [search, setSearch] = useState("");
  const [maxDepth, setMaxDepth] = useState<string>("0");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const deferredSearch = useDeferredValue(search);

  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      e.preventDefault();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === ",") {
        e.preventDefault();
        setSettingsOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const numericDepth = Number(maxDepth) || 0;
  const isCommitSelected = treelog.selectedRev !== null;
  const hasActiveDiff =
    isCommitSelected || (treelog.diff !== null && hasAnyChanges(treelog.diff.counts));

  const visibleNodes = useMemo(() => {
    if (!treelog.diff) return [];
    return filterTree(
      treelog.diff.entries,
      deferredSearch,
      treelog.changesOnly && hasActiveDiff,
      numericDepth,
    );
  }, [treelog.diff, deferredSearch, treelog.changesOnly, hasActiveDiff, numericDepth]);

  const totals = useMemo(
    () => (treelog.diff ? countTotals(treelog.diff.entries) : null),
    [treelog.diff],
  );

  const statusLeft = treelog.copiedNotice
    ? treelog.copiedNotice
    : totals
      ? `${totals.files} files · ${totals.dirs} folders · ${formatSize(totals.bytes)}`
      : "";

  const statusRight = treelog.selectedRev
    ? treelog.diffMode === "commit"
      ? `Commit ${treelog.selectedRev.slice(0, 7)} (parent → commit)`
      : `Since ${treelog.selectedRev.slice(0, 7)} → live`
    : hasActiveDiff
      ? "Uncommitted changes vs HEAD"
      : treelog.diff?.max_depth
        ? `Indexed max depth ${treelog.diff.max_depth}`
        : "Unlimited depth";

  return (
    <TooltipProvider delay={250}>
      <SidebarProvider className="h-svh overflow-hidden">
        <AppSidebar
          folderPath={treelog.folderState?.folder_path ?? null}
          initialized={treelog.folderState?.initialized ?? false}
          folders={treelog.folders}
          commits={treelog.folderState?.commits ?? []}
          isGitRepo={treelog.folderState?.is_git_repo ?? false}
          uncommittedCounts={treelog.folderState?.uncommitted_counts ?? EMPTY_COUNTS}
          selectedRev={treelog.selectedRev}
          isScanning={treelog.isScanning}
          isCommitting={treelog.isCommitting}
          onOpenFolderDialog={() => void treelog.openFolderDialog()}
          onSelectFolder={(p) => void treelog.openFolderPath(p)}
          onRemoveFolder={treelog.removeFolder}
          onRescan={() => void treelog.refreshLive()}
          onCommitSnapshot={(msg) => void treelog.commitSnapshot(msg)}
          onSelectRev={(rev) => void treelog.selectRev(rev)}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <SidebarInset className="min-w-0 overflow-hidden">
          <TopToolbar
            title={treelog.folderState?.folder_name ?? null}
            search={search}
            searchInputRef={searchInputRef}
            onSearchChange={setSearch}
            showCommitMode={isCommitSelected}
            showDiffControls={hasActiveDiff}
            diffCounts={treelog.diff?.counts ?? null}
            diffMode={treelog.diffMode}
            onDiffModeChange={(mode) => void treelog.changeDiffMode(mode)}
            changesOnly={treelog.changesOnly}
            onChangesOnlyChange={treelog.setChangesOnly}
            maxDepth={maxDepth}
            onMaxDepthChange={setMaxDepth}
            hasTree={treelog.diff !== null}
            onExpandAll={() => treelog.expandAll(numericDepth)}
            onCollapseAll={treelog.collapseAll}
          />

          {treelog.error && (
            <div className="flex items-center justify-between border-b border-destructive/20 bg-destructive/10 px-4 py-2 text-xs text-destructive">
              <span className="truncate">{treelog.error}</span>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={treelog.clearError}
                className="ml-2"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}

          {treelog.folderState?.initialized && treelog.folderState.hidden_files.length > 0 && (
            <div className="border-b border-border px-3 py-2">
              <Alert className="text-xs">
                <EyeOff />
                <AlertDescription className="text-xs">
                  {hiddenFilesSentence(treelog.folderState.hidden_files)} by{" "}
                  <code className="text-foreground/85">.gitignore</code>.
                </AlertDescription>
                <AlertAction>
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={treelog.isUnhiding}
                    onClick={() => void treelog.unhideFiles()}
                  >
                    {treelog.isUnhiding ? "Fixing…" : "Fix"}
                  </Button>
                </AlertAction>
              </Alert>
            </div>
          )}

          {treelog.folderState && !treelog.folderState.initialized ? (
            <InitFolderCard
              folderName={treelog.folderState.folder_name}
              folderPath={treelog.folderState.folder_path}
              isGitRepo={treelog.folderState.is_git_repo}
              hiddenFiles={treelog.folderState.hidden_files}
              isInitializing={treelog.isInitializing}
              onInitialize={(depth, initGit) => void treelog.initFolder(depth, initGit)}
            />
          ) : treelog.diff ? (
            <>
              <TreeView
                nodes={visibleNodes}
                expanded={treelog.expanded}
                forceExpand={
                  deferredSearch.trim().length > 0 || (hasActiveDiff && treelog.changesOnly)
                }
                onToggleDir={treelog.toggleDir}
                onOpenNode={(p) => void treelog.openNode(p)}
                onRevealNode={(p) => void treelog.revealNode(p)}
                onCopyPath={(p, rel) => void treelog.copyPath(p, rel)}
              />
              <div className="flex h-8 shrink-0 items-center justify-between border-t border-border px-3 text-xs text-muted-foreground tabular-nums">
                <span>{statusLeft}</span>
                <span>{statusRight}</span>
              </div>
            </>
          ) : (
            <EmptyState onOpenFolder={() => void treelog.openFolderDialog()} />
          )}
        </SidebarInset>

        <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      </SidebarProvider>
      <Toaster position="bottom-right" />
    </TooltipProvider>
  );
}
