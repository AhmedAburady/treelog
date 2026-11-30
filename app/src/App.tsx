import { useDeferredValue, useEffect, useMemo, useState, useTransition } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ChevronsDownUp,
  ChevronsUpDown,
  FolderOpen,
  Search,
  X,
} from "lucide-react";
import { SettingsDialog } from "@/components/settings-dialog";
import { Sidebar } from "@/components/sidebar";
import { TreeView } from "@/components/tree-view";
import { useWindowZoom } from "@/hooks/use-window-zoom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  collectDirPaths,
  countTotals,
  filterTree,
  formatSize,
} from "@/lib/format";
import type { DiffResult, FolderState } from "@/types";

const FOLDERS_STORAGE_KEY = "declutter.recentFolders";

const DEPTH_LABELS: Record<string, string> = {
  "0": "All",
  "1": "Depth 1",
  "2": "Depth 2",
  "3": "Depth 3",
  "4": "Depth 4",
};

type DiffMode = "commit" | "since";

function loadSavedFolders(): string[] {
  try {
    const raw = localStorage.getItem(FOLDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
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
      setFolders((prev) => {
        if (prev.includes(state.folder_path)) return prev;
        const next = [...prev, state.folder_path];
        persistFolders(next);
        return next;
      });
      setExpanded(new Set(collectDirPaths(state.diff.entries, 1)));
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
    }
  }

  function handleRemoveFolder(path: string) {
    setFolders((prev) => {
      const next = prev.filter((p) => p !== path);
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
      return next;
    });
  }

  async function handleOpenFolderDialog() {
    const selected = await open({
      directory: true,
      multiple: false,
    });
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
        maxDepth: Number.isNaN(depthNum) ? 3 : depthNum === 0 ? 3 : depthNum,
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
    if (!rev) {
      setChangesOnly(false);
    }
    await loadDiff(rev, diffMode);
  }

  async function handleChangeDiffMode(nextMode: DiffMode) {
    setDiffMode(nextMode);
    if (selectedRev) {
      await loadDiff(selectedRev, nextMode);
    }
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
      if (target?.closest("input, textarea, [contenteditable='true']")) {
        return;
      }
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
    const base = folderState.folder_path.replace(/\/+$/, "");
    return `${base}/${relPath}`;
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

  const visibleNodes = useMemo(() => {
    if (!diff) return [];
    return filterTree(
      diff.entries,
      deferredSearch,
      changesOnly && selectedRev !== null,
      numericDepth,
    );
  }, [diff, deferredSearch, changesOnly, selectedRev, numericDepth]);

  const totals = useMemo(() => {
    if (!diff) return null;
    return countTotals(diff.entries);
  }, [diff]);

  function handleToggleDir(path: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }

  function handleExpandAll() {
    if (!diff) return;
    setExpanded(new Set(collectDirPaths(diff.entries, numericDepth)));
  }

  function handleCollapseAll() {
    setExpanded(new Set());
  }

  const isDiffActive = selectedRev !== null;
  const forceExpand = deferredSearch.trim().length > 0 || (isDiffActive && changesOnly);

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
          {/* Minimal draggable top control strip (no web header) */}
          <div
            data-tauri-drag-region
            className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3"
          >
            <div className="relative flex w-64 max-w-full items-center">
              <Search className="pointer-events-none absolute left-2.5 size-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter files and folders…"
                className="h-8 border-transparent bg-secondary/70 pl-8 pr-7 text-[0.8125rem] placeholder:text-muted-foreground/70 hover:bg-secondary focus:border-border focus:bg-secondary"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {isDiffActive && diff && (
                <>
                  <div className="flex items-center gap-2 rounded-md bg-secondary/70 px-2.5 py-1 font-mono text-xs tabular-nums">
                    <span className="text-change-added">+{diff.counts.added}</span>
                    <span className="text-change-modified">~{diff.counts.modified}</span>
                    <span className="text-change-deleted">-{diff.counts.deleted}</span>
                  </div>

                  <ToggleGroup
                    value={[diffMode]}
                    onValueChange={(vals) => {
                      const picked = vals[vals.length - 1];
                      if (picked === "commit" || picked === "since") {
                        void handleChangeDiffMode(picked);
                      }
                    }}
                    size="sm"
                    spacing={0}
                    className="rounded-md bg-secondary/70 p-0.5"
                  >
                    <ToggleGroupItem
                      value="commit"
                      className="h-7 rounded-sm px-2.5 text-xs data-pressed:bg-accent data-pressed:text-foreground"
                    >
                      This commit
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value="since"
                      className="h-7 rounded-sm px-2.5 text-xs data-pressed:bg-accent data-pressed:text-foreground"
                    >
                      Since → now
                    </ToggleGroupItem>
                  </ToggleGroup>

                  <ToggleGroup
                    value={[changesOnly ? "changes" : "all"]}
                    onValueChange={(vals) => {
                      const picked = vals[vals.length - 1];
                      if (picked === "changes") setChangesOnly(true);
                      if (picked === "all") setChangesOnly(false);
                    }}
                    size="sm"
                    spacing={0}
                    className="rounded-md bg-secondary/70 p-0.5"
                  >
                    <ToggleGroupItem
                      value="all"
                      className="h-7 rounded-sm px-2.5 text-xs data-pressed:bg-accent data-pressed:text-foreground"
                    >
                      All
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value="changes"
                      className="h-7 rounded-sm px-2.5 text-xs data-pressed:bg-accent data-pressed:text-foreground"
                    >
                      Changes
                    </ToggleGroupItem>
                  </ToggleGroup>
                </>
              )}

              <Select
                value={maxDepth}
                onValueChange={(val) => {
                  if (val !== null) setMaxDepth(val);
                }}
              >
                <SelectTrigger
                  size="sm"
                  className="h-8 border-transparent bg-secondary/70 px-2.5 text-xs hover:bg-secondary"
                >
                  <SelectValue>{DEPTH_LABELS[maxDepth] ?? "All"}</SelectValue>
                </SelectTrigger>
                <SelectContent align="end">
                  <SelectItem value="0">All</SelectItem>
                  <SelectItem value="1">Depth 1</SelectItem>
                  <SelectItem value="2">Depth 2</SelectItem>
                  <SelectItem value="3">Depth 3</SelectItem>
                  <SelectItem value="4">Depth 4</SelectItem>
                </SelectContent>
              </Select>

              <div className="flex items-center gap-0.5">
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={handleExpandAll}
                        disabled={!diff}
                        className="size-7 text-muted-foreground hover:text-foreground"
                      />
                    }
                  >
                    <ChevronsUpDown className="size-4" />
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Expand all</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={handleCollapseAll}
                        disabled={!diff}
                        className="size-7 text-muted-foreground hover:text-foreground"
                      />
                    }
                  >
                    <ChevronsDownUp className="size-4" />
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Collapse all</TooltipContent>
                </Tooltip>
              </div>
            </div>
          </div>

          {error && (
            <div className="flex items-center justify-between border-b border-destructive/20 bg-destructive/10 px-4 py-2 text-xs text-destructive">
              <span className="truncate">{error}</span>
              <button type="button" onClick={() => setError(null)} className="ml-2">
                <X className="size-3.5" />
              </button>
            </div>
          )}

          {diff ? (
            <>
              <TreeView
                nodes={visibleNodes}
                expanded={expanded}
                forceExpand={forceExpand}
                onToggleDir={handleToggleDir}
                onOpenNode={handleOpenNode}
                onRevealNode={handleRevealNode}
                onCopyPath={handleCopyPath}
              />

              {/* Subtle bottom status bar */}
              <div className="flex h-8 shrink-0 items-center justify-between border-t border-border px-3 text-xs text-muted-foreground tabular-nums">
                <span>
                  {copiedNotice
                    ? copiedNotice
                    : totals
                      ? `${totals.files} files · ${totals.dirs} folders · ${formatSize(totals.bytes)}`
                      : ""}
                </span>
                <span>
                  {isDiffActive
                    ? diffMode === "commit"
                      ? `Commit ${selectedRev.slice(0, 7)} (parent → commit)`
                      : `Since ${selectedRev.slice(0, 7)} → current`
                    : diff.max_depth
                      ? `Indexed max depth ${diff.max_depth}`
                      : "Unlimited depth"}
                </span>
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <div className="flex size-10 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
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
                onClick={handleOpenFolderDialog}
                className="mt-1 gap-2 text-xs"
              >
                <FolderOpen className="size-3.5" />
                Open Folder
              </Button>
            </div>
          )}
        </main>
        <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      </div>
    </TooltipProvider>
  );
}
