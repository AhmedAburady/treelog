import { useDeferredValue, useEffect, useMemo, useState, useTransition } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { FolderOpen, X } from "lucide-react";
import { SettingsDialog } from "@/components/settings-dialog";
import { Sidebar } from "@/components/sidebar";
import { type DiffMode, TopToolbar } from "@/components/top-toolbar";
import { TreeView } from "@/components/tree-view";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWindowZoom } from "@/hooks/use-window-zoom";
import {
  collectDirPaths,
  countTotals,
  filterTree,
  formatSize,
} from "@/lib/format";
import type { DiffResult, FolderState } from "@/types";

const FOLDERS_STORAGE_KEY = "declutter.recentFolders";

function loadSavedFolders(): string[] {
  try {
    const raw = localStorage.getItem(FOLDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    return [];
  }
}

function persistFolders(list: string[]) {
  try {
    localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

function EmptyState({ onOpenFolder }: { onOpenFolder: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <div className="flex size-11 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
        <FolderOpen className="size-5" />
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">No folder opened</p>
        <p className="max-w-xs text-xs text-muted-foreground">
          Choose any folder with a <code className="text-foreground/80">declutter.json</code>{" "}
          index to browse its tree and inspect git diffs.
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

  const [folderState, setFolderState] = useState<FolderState | null>(null);
  const [diff, setDiff] = useState<DiffResult | null>(null);
  const [folders, setFolders] = useState<string[]>(loadSavedFolders);
  const [selectedRev, setSelectedRev] = useState<string | null>(null);
  const [diffMode, setDiffMode] = useState<DiffMode>("commit");
  const [search, setSearch] = useState("");
  const [maxDepth, setMaxDepth] = useState<string>("0");
  const [changesOnly, setChangesOnly] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const deferredSearch = useDeferredValue(search);

  async function openFolderPath(path: string) {
    setError(null);
    try {
      const state = await invoke<FolderState>("open_folder", { folderPath: path });
      setFolderState(state);
      setDiff(state.diff);
      setSelectedRev(null);
      setChangesOnly(false);
      if (!folders.includes(state.folder_path)) {
        const next = [...folders, state.folder_path];
        setFolders(next);
        persistFolders(next);
      }
      setExpanded(new Set(collectDirPaths(state.diff.entries, 1)));
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
    }
  }

  function handleRemoveFolder(path: string) {
    const next = folders.filter((p) => p !== path);
    setFolders(next);
    persistFolders(next);

    if (folderState?.folder_path === path) {
      if (next.length > 0) {
        void openFolderPath(next[0]);
      } else {
        setFolderState(null);
        setDiff(null);
        setSelectedRev(null);
      }
    }
  }

  async function handleOpenFolderDialog() {
    const selected = await open({ directory: true, multiple: false });
    if (typeof selected === "string") {
      await openFolderPath(selected);
    }
  }

  async function handleRescan() {
    if (!folderState) return;
    setError(null);
    setIsScanning(true);
    try {
      const depthNum = Number(maxDepth);
      const state = await invoke<FolderState>("rescan_folder", {
        folderPath: folderState.folder_path,
        maxDepth: Number.isNaN(depthNum) || depthNum === 0 ? 3 : depthNum,
      });
      setFolderState(state);
      setDiff(state.diff);
      setSelectedRev(null);
      setChangesOnly(false);
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setIsScanning(false);
    }
  }

  async function loadDiff(rev: string | null, mode: DiffMode) {
    if (!folderState) return;
    setError(null);
    try {
      const result = await invoke<DiffResult>("diff_folder", {
        folderPath: folderState.folder_path,
        rev,
        mode: rev ? mode : "view",
      });
      startTransition(() => {
        setDiff(result);
        if (rev) {
          setExpanded(new Set(collectDirPaths(result.entries, 0)));
        }
      });
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
    }
  }

  async function handleSelectRev(rev: string | null) {
    setSelectedRev(rev);
    if (!rev) setChangesOnly(false);
    await loadDiff(rev, diffMode);
  }

  async function handleChangeDiffMode(nextMode: DiffMode) {
    setDiffMode(nextMode);
    if (selectedRev) await loadDiff(selectedRev, nextMode);
  }

  useEffect(() => {
    const first = folders[0];
    if (first && !folderState) {
      void openFolderPath(first);
    }
    // Load the first saved folder once on startup
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      }
    };
    window.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  function fullItemPath(relPath: string): string | null {
    if (!folderState) return null;
    return `${folderState.folder_path.replace(/\/+$/, "")}/${relPath}`;
  }

  async function handleOpenNode(relPath: string) {
    const full = fullItemPath(relPath);
    if (!full) return;
    setError(null);
    try {
      await invoke("open_item", { path: full });
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
    }
  }

  async function handleRevealNode(relPath: string) {
    const full = fullItemPath(relPath);
    if (!full) return;
    setError(null);
    try {
      await invoke("reveal_item", { path: full });
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
    }
  }

  async function handleCopyPath(relPath: string, relative: boolean) {
    const text = relative ? relPath : fullItemPath(relPath);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotice(relative ? "Copied relative path" : "Copied path");
      window.setTimeout(() => setCopiedNotice(null), 1600);
    } catch (err) {
      setError(`failed to copy path: ${String(err)}`);
    }
  }

  const numericDepth = Number(maxDepth) || 0;
  const isDiffActive = selectedRev !== null;

  const visibleNodes = useMemo(() => {
    if (!diff) return [];
    return filterTree(diff.entries, deferredSearch, changesOnly && isDiffActive, numericDepth);
  }, [diff, deferredSearch, changesOnly, isDiffActive, numericDepth]);

  const totals = useMemo(() => (diff ? countTotals(diff.entries) : null), [diff]);

  function handleToggleDir(path: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  const statusLeft = copiedNotice
    ? copiedNotice
    : totals
      ? `${totals.files} files · ${totals.dirs} folders · ${formatSize(totals.bytes)}`
      : "";

  const statusRight = isDiffActive
    ? diffMode === "commit"
      ? `Commit ${selectedRev.slice(0, 7)} (parent → commit)`
      : `Since ${selectedRev.slice(0, 7)} → current`
    : diff?.max_depth
      ? `Indexed max depth ${diff.max_depth}`
      : "Unlimited depth";

  return (
    <TooltipProvider delay={250}>
      <div className="flex h-full w-full overflow-hidden bg-background text-foreground">
        <Sidebar
          folderPath={folderState?.folder_path ?? null}
          folders={folders}
          commits={folderState?.commits ?? []}
          isGitRepo={folderState?.is_git_repo ?? false}
          selectedRev={selectedRev}
          isScanning={isScanning}
          onOpenFolderDialog={handleOpenFolderDialog}
          onSelectFolder={openFolderPath}
          onRemoveFolder={handleRemoveFolder}
          onRescan={handleRescan}
          onSelectRev={handleSelectRev}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <main className="flex min-w-0 flex-1 flex-col bg-background">
          <TopToolbar
            search={search}
            onSearchChange={setSearch}
            isDiffActive={isDiffActive}
            diffCounts={diff?.counts ?? null}
            diffMode={diffMode}
            onDiffModeChange={(mode) => void handleChangeDiffMode(mode)}
            changesOnly={changesOnly}
            onChangesOnlyChange={setChangesOnly}
            maxDepth={maxDepth}
            onMaxDepthChange={setMaxDepth}
            hasTree={diff !== null}
            onExpandAll={() => {
              if (diff) setExpanded(new Set(collectDirPaths(diff.entries, numericDepth)));
            }}
            onCollapseAll={() => setExpanded(new Set())}
          />

          {error && (
            <div className="flex items-center justify-between border-b border-destructive/20 bg-destructive/10 px-4 py-2 text-xs text-destructive">
              <span className="truncate">{error}</span>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setError(null)}
                className="ml-2"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}

          {diff ? (
            <>
              <TreeView
                nodes={visibleNodes}
                expanded={expanded}
                forceExpand={deferredSearch.trim().length > 0 || (isDiffActive && changesOnly)}
                onToggleDir={handleToggleDir}
                onOpenNode={handleOpenNode}
                onRevealNode={handleRevealNode}
                onCopyPath={handleCopyPath}
              />
              <div className="flex h-8 shrink-0 items-center justify-between border-t border-border px-3 text-xs text-muted-foreground tabular-nums">
                <span>{statusLeft}</span>
                <span>{statusRight}</span>
              </div>
            </>
          ) : (
            <EmptyState onOpenFolder={handleOpenFolderDialog} />
          )}
        </main>

        <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      </div>
    </TooltipProvider>
  );
}
