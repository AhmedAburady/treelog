import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { FolderOpen, X } from "lucide-react";
import { InitFolderCard } from "@/components/init-folder-card";
import { SettingsDialog } from "@/components/settings-dialog";
import { AppSidebar } from "@/components/sidebar";
import { type DiffMode, TopToolbar } from "@/components/top-toolbar";
import { TreeView } from "@/components/tree-view";
import { Button } from "@/components/ui/button";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWindowZoom } from "@/hooks/use-window-zoom";
import {
  collectDirPaths,
  countTotals,
  filterTree,
  formatSize,
} from "@/lib/format";
import {
  type DiffCounts,
  type DiffResult,
  type FolderState,
  hasAnyChanges,
} from "@/types";

const FOLDERS_STORAGE_KEY = "treelog.folders";
const EMPTY_COUNTS: DiffCounts = { added: 0, deleted: 0, modified: 0, moved: 0 };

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
  const [isInitializing, setIsInitializing] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [, startTransition] = useTransition();

  const deferredSearch = useDeferredValue(search);

  function applyLoadedState(state: FolderState, resetExpand: boolean) {
    setFolderState(state);
    setDiff(state.diff);
    if (resetExpand && state.diff) {
      const initialDepth = hasAnyChanges(state.uncommitted_counts) ? 0 : 1;
      setExpanded(new Set(collectDirPaths(state.diff.entries, initialDepth)));
    }
  }

  async function openFolderPath(path: string, resetExpand = true) {
    setError(null);
    try {
      const state = await invoke<FolderState>("open_folder", { folderPath: path });
      setSelectedRev(null);
      setChangesOnly(false);
      applyLoadedState(state, resetExpand);
      if (!folders.includes(state.folder_path)) {
        const next = [...folders, state.folder_path];
        setFolders(next);
        persistFolders(next);
      }
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
    }
  }

  async function handleInitFolder(depth: number, initGit: boolean) {
    if (!folderState) return;
    setError(null);
    setIsInitializing(true);
    try {
      const state = await invoke<FolderState>("init_folder", {
        folderPath: folderState.folder_path,
        maxDepth: depth,
        initGit,
      });
      setSelectedRev(null);
      setChangesOnly(false);
      applyLoadedState(state, true);
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setIsInitializing(false);
    }
  }

  async function handleCommitSnapshot(message: string) {
    if (!folderState) return;
    setError(null);
    setIsCommitting(true);
    try {
      const state = await invoke<FolderState>("commit_snapshot", {
        folderPath: folderState.folder_path,
        message: message.trim() || null,
      });
      setSelectedRev(null);
      setChangesOnly(false);
      applyLoadedState(state, false);
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setIsCommitting(false);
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
      const state = await invoke<FolderState>("open_folder", {
        folderPath: folderState.folder_path,
      });
      setSelectedRev(null);
      applyLoadedState(state, false);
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

  // Live refresh on window focus when viewing the current working folder
  useEffect(() => {
    const onFocus = () => {
      if (folderState?.initialized && selectedRev === null) {
        void invoke<FolderState>("open_folder", {
          folderPath: folderState.folder_path,
        })
          .then((state) => applyLoadedState(state, false))
          .catch(() => {});
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [folderState?.folder_path, folderState?.initialized, selectedRev]);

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
  const isCommitSelected = selectedRev !== null;
  const hasActiveDiff =
    isCommitSelected || (diff !== null && hasAnyChanges(diff.counts));

  const visibleNodes = useMemo(() => {
    if (!diff) return [];
    return filterTree(diff.entries, deferredSearch, changesOnly && hasActiveDiff, numericDepth);
  }, [diff, deferredSearch, changesOnly, hasActiveDiff, numericDepth]);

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

  const statusRight = isCommitSelected
    ? diffMode === "commit"
      ? `Commit ${selectedRev.slice(0, 7)} (parent → commit)`
      : `Since ${selectedRev.slice(0, 7)} → live`
    : hasActiveDiff
      ? "Uncommitted changes vs HEAD"
      : diff?.max_depth
        ? `Indexed max depth ${diff.max_depth}`
        : "Unlimited depth";

  return (
    <TooltipProvider delay={250}>
      <SidebarProvider className="h-svh overflow-hidden">
        <AppSidebar
          folderPath={folderState?.folder_path ?? null}
          initialized={folderState?.initialized ?? false}
          folders={folders}
          commits={folderState?.commits ?? []}
          isGitRepo={folderState?.is_git_repo ?? false}
          uncommittedCounts={folderState?.uncommitted_counts ?? EMPTY_COUNTS}
          selectedRev={selectedRev}
          isScanning={isScanning}
          isCommitting={isCommitting}
          onOpenFolderDialog={handleOpenFolderDialog}
          onSelectFolder={(p) => void openFolderPath(p)}
          onRemoveFolder={handleRemoveFolder}
          onRescan={() => void handleRescan()}
          onCommitSnapshot={(msg) => void handleCommitSnapshot(msg)}
          onSelectRev={(rev) => void handleSelectRev(rev)}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <SidebarInset className="min-w-0 overflow-hidden">
          <TopToolbar
            title={folderState?.folder_name ?? null}
            search={search}
            searchInputRef={searchInputRef}
            onSearchChange={setSearch}
            showCommitMode={isCommitSelected}
            showDiffControls={hasActiveDiff}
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

          {folderState && !folderState.initialized ? (
            <InitFolderCard
              folderName={folderState.folder_name}
              folderPath={folderState.folder_path}
              isGitRepo={folderState.is_git_repo}
              isInitializing={isInitializing}
              onInitialize={(depth, initGit) => void handleInitFolder(depth, initGit)}
            />
          ) : diff ? (
            <>
              <TreeView
                nodes={visibleNodes}
                expanded={expanded}
                forceExpand={deferredSearch.trim().length > 0 || (hasActiveDiff && changesOnly)}
                onToggleDir={handleToggleDir}
                onOpenNode={(p) => void handleOpenNode(p)}
                onRevealNode={(p) => void handleRevealNode(p)}
                onCopyPath={(p, rel) => void handleCopyPath(p, rel)}
              />
              <div className="flex h-8 shrink-0 items-center justify-between border-t border-border px-3 text-xs text-muted-foreground tabular-nums">
                <span>{statusLeft}</span>
                <span>{statusRight}</span>
              </div>
            </>
          ) : (
            <EmptyState onOpenFolder={() => void handleOpenFolderDialog()} />
          )}
        </SidebarInset>

        <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      </SidebarProvider>
    </TooltipProvider>
  );
}
