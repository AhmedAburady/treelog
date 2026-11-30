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
import { Sidebar } from "@/components/sidebar";
import { TreeView } from "@/components/tree-view";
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

const RECENT_STORAGE_KEY = "declutter.recentFolders";

function loadRecentFolders(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function saveRecentFolder(path: string, current: string[]): string[] {
  const next = [path, ...current.filter((p) => p !== path)].slice(0, 6);
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export default function App() {
  const [folderState, setFolderState] = useState<FolderState | null>(null);
  const [diff, setDiff] = useState<DiffResult | null>(null);
  const [recentFolders, setRecentFolders] = useState<string[]>(loadRecentFolders);
  const [selectedBaseRev, setSelectedBaseRev] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [maxDepth, setMaxDepth] = useState<string>("0");
  const [changesOnly, setChangesOnly] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [, startTransition] = useTransition();

  const deferredSearch = useDeferredValue(search);

  async function openFolderPath(path: string) {
    setError(null);
    try {
      const state = await invoke<FolderState>("open_folder", { folderPath: path });
      setFolderState(state);
      setDiff(state.diff);
      setSelectedBaseRev(null);
      setChangesOnly(false);
      setRecentFolders((prev) => saveRecentFolder(state.folder_path, prev));
      setExpanded(new Set(collectDirPaths(state.diff.entries, 1)));
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
    }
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
      setSelectedBaseRev(null);
      setChangesOnly(false);
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setIsScanning(false);
    }
  }

  async function handleSelectBaseRev(rev: string | null) {
    if (!folderState) return;
    setError(null);
    setSelectedBaseRev(rev);
    if (!rev) {
      setChangesOnly(false);
    }
    try {
      const result = await invoke<DiffResult>("diff_folder", {
        folderPath: folderState.folder_path,
        baseRev: rev,
        targetRev: null,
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

  useEffect(() => {
    const first = recentFolders[0];
    if (first && !folderState) {
      void openFolderPath(first);
    }
    // Load the most recent folder once on startup
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const numericDepth = Number(maxDepth) || 0;

  const visibleNodes = useMemo(() => {
    if (!diff) return [];
    return filterTree(diff.entries, deferredSearch, changesOnly && selectedBaseRev !== null, numericDepth);
  }, [diff, deferredSearch, changesOnly, selectedBaseRev, numericDepth]);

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

  const isDiffActive = selectedBaseRev !== null;
  const forceExpand = deferredSearch.trim().length > 0 || (isDiffActive && changesOnly);

  return (
    <TooltipProvider delay={250}>
      <div className="flex h-full w-full overflow-hidden bg-background text-foreground">
        <Sidebar
          folderName={diff?.name ?? null}
          folderPath={folderState?.folder_path ?? null}
          recentFolders={recentFolders}
          commits={folderState?.commits ?? []}
          isGitRepo={folderState?.is_git_repo ?? false}
          selectedBaseRev={selectedBaseRev}
          isScanning={isScanning}
          onOpenFolderDialog={handleOpenFolderDialog}
          onSelectRecentFolder={openFolderPath}
          onRescan={handleRescan}
          onSelectBaseRev={handleSelectBaseRev}
        />

        <main className="flex min-w-0 flex-1 flex-col bg-background">
          {/* Minimal draggable top control strip (no web header) */}
          <div
            data-tauri-drag-region
            className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border px-3"
          >
            <div className="relative flex w-64 max-w-full items-center">
              <Search className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter files and folders…"
                className="h-7 border-transparent bg-secondary/70 pl-8 pr-7 text-xs placeholder:text-muted-foreground/70 hover:bg-secondary focus:border-border focus:bg-secondary"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {isDiffActive && diff && (
                <>
                  <div className="flex items-center gap-2 rounded-md bg-secondary/70 px-2 py-1 font-mono text-[11px] tabular-nums">
                    <span className="text-change-added">+{diff.counts.added}</span>
                    <span className="text-change-modified">~{diff.counts.modified}</span>
                    <span className="text-change-deleted">-{diff.counts.deleted}</span>
                  </div>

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
                      className="h-6 rounded-sm px-2 text-[11px] data-pressed:bg-accent data-pressed:text-foreground"
                    >
                      All
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value="changes"
                      className="h-6 rounded-sm px-2 text-[11px] data-pressed:bg-accent data-pressed:text-foreground"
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
                  className="h-7 border-transparent bg-secondary/70 px-2 text-xs hover:bg-secondary"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="end">
                  <SelectItem value="0">All depths</SelectItem>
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
                        size="icon-xs"
                        onClick={handleExpandAll}
                        disabled={!diff}
                        className="text-muted-foreground hover:text-foreground"
                      />
                    }
                  >
                    <ChevronsUpDown className="size-3.5" />
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Expand all</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onClick={handleCollapseAll}
                        disabled={!diff}
                        className="text-muted-foreground hover:text-foreground"
                      />
                    }
                  >
                    <ChevronsDownUp className="size-3.5" />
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
              />

              {/* Subtle bottom status bar */}
              <div className="flex h-7 shrink-0 items-center justify-between border-t border-border px-3 text-[11px] text-muted-foreground tabular-nums">
                <span>
                  {totals
                    ? `${totals.files} files · ${totals.dirs} folders · ${formatSize(totals.bytes)}`
                    : ""}
                </span>
                <span>
                  {isDiffActive
                    ? `Comparing ${selectedBaseRev.slice(0, 7)} → current`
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
      </div>
    </TooltipProvider>
  );
}
