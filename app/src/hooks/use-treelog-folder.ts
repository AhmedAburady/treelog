import { useEffect, useRef, useState, useTransition } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type { DiffMode } from "@/components/top-toolbar";
import { collectDirPaths } from "@/lib/format";
import {
  type DiffResult,
  type FolderState,
  hasAnyChanges,
} from "@/types";

const FOLDERS_STORAGE_KEY = "treelog.folders";
const EXPANDED_STORAGE_KEY = "treelog.expanded";
const FOCUS_COOLDOWN_MS = 2500;

/** Expanded folders of each folder's live tree, by folder path. */
type SavedExpanded = Record<string, string[]>;

function loadAllExpanded(): SavedExpanded {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(EXPANDED_STORAGE_KEY) ?? "{}");
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as SavedExpanded)
      : {};
  } catch {
    return {};
  }
}

/** The folders the user left expanded in `folderPath`, or null if never saved. */
function loadExpanded(folderPath: string): Set<string> | null {
  const saved = loadAllExpanded()[folderPath];
  return Array.isArray(saved)
    ? new Set(saved.filter((v): v is string => typeof v === "string"))
    : null;
}

function persistExpanded(folderPath: string, expanded: Set<string> | null) {
  try {
    const all = loadAllExpanded();
    if (expanded) all[folderPath] = [...expanded];
    else delete all[folderPath];
    localStorage.setItem(EXPANDED_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage errors
  }
}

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

export function useTreelogFolder() {
  const [folderState, setFolderState] = useState<FolderState | null>(null);
  const [diff, setDiff] = useState<DiffResult | null>(null);
  const [folders, setFolders] = useState<string[]>(loadSavedFolders);
  const [selectedRev, setSelectedRev] = useState<string | null>(null);
  const [diffMode, setDiffMode] = useState<DiffMode>("commit");
  const [changesOnly, setChangesOnly] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isInitializing, setIsInitializing] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [isUnhiding, setIsUnhiding] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const requestIdRef = useRef(0);
  const focusInFlightRef = useRef(false);
  const lastFocusRefreshRef = useRef(0);
  const copyTimerRef = useRef<number | null>(null);

  function applyLoadedState(state: FolderState, resetExpand: boolean) {
    setFolderState(state);
    setDiff(state.diff);
    if (resetExpand && state.diff) {
      const saved = loadExpanded(state.folder_path);
      const initialDepth = hasAnyChanges(state.uncommitted_counts) ? 0 : 1;
      setExpanded(saved ?? new Set(collectDirPaths(state.diff.entries, initialDepth)));
    }
  }

  async function openFolderPath(path: string, resetExpand = true) {
    const reqId = ++requestIdRef.current;
    setError(null);
    try {
      const state = await invoke<FolderState>("open_folder", { folderPath: path });
      if (reqId !== requestIdRef.current) return;
      setSelectedRev(null);
      setChangesOnly(false);
      applyLoadedState(state, resetExpand);
      setFolders((prev) => {
        if (prev.includes(state.folder_path)) return prev;
        return [...prev, state.folder_path];
      });
      if (!folders.includes(state.folder_path)) {
        persistFolders([...folders, state.folder_path]);
      }
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(typeof err === "string" ? err : String(err));
    }
  }

  async function initFolder(depth: number, initGit: boolean) {
    if (!folderState) return;
    const reqId = ++requestIdRef.current;
    setError(null);
    setIsInitializing(true);
    try {
      const state = await invoke<FolderState>("init_folder", {
        folderPath: folderState.folder_path,
        maxDepth: depth,
        initGit,
      });
      if (reqId !== requestIdRef.current) return;
      setSelectedRev(null);
      setChangesOnly(false);
      applyLoadedState(state, true);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setIsInitializing(false);
    }
  }

  async function commitSnapshot(message: string) {
    if (!folderState) return;
    const reqId = ++requestIdRef.current;
    setError(null);
    setIsCommitting(true);
    try {
      const state = await invoke<FolderState>("commit_snapshot", {
        folderPath: folderState.folder_path,
        message: message.trim() || null,
      });
      if (reqId !== requestIdRef.current) return;
      setSelectedRev(null);
      setChangesOnly(false);
      applyLoadedState(state, false);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setIsCommitting(false);
    }
  }

  /** Adds `.gitignore` exceptions for Treelog's files and commits them. */
  async function unhideFiles() {
    if (!folderState) return;
    const reqId = ++requestIdRef.current;
    setError(null);
    setIsUnhiding(true);
    try {
      const state = await invoke<FolderState>("unhide_treelog_files", {
        folderPath: folderState.folder_path,
      });
      if (reqId !== requestIdRef.current) return;
      applyLoadedState(state, false);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setIsUnhiding(false);
    }
  }

  function removeFolder(path: string) {
    const next = folders.filter((p) => p !== path);
    setFolders(next);
    persistFolders(next);
    persistExpanded(path, null);

    if (folderState?.folder_path === path) {
      if (next.length > 0) {
        void openFolderPath(next[0]);
      } else {
        requestIdRef.current += 1;
        setFolderState(null);
        setDiff(null);
        setSelectedRev(null);
      }
    }
  }

  async function openFolderDialog() {
    const selected = await open({ directory: true, multiple: false });
    if (typeof selected === "string") {
      await openFolderPath(selected);
    }
  }

  async function refreshLive() {
    if (!folderState) return;
    const reqId = ++requestIdRef.current;
    setError(null);
    setIsScanning(true);
    try {
      const state = await invoke<FolderState>("open_folder", {
        folderPath: folderState.folder_path,
      });
      if (reqId !== requestIdRef.current) return;
      setSelectedRev(null);
      applyLoadedState(state, false);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setIsScanning(false);
    }
  }

  async function loadDiff(rev: string, mode: DiffMode) {
    if (!folderState) return;
    const reqId = ++requestIdRef.current;
    setError(null);
    try {
      const result = await invoke<DiffResult>("diff_folder", {
        folderPath: folderState.folder_path,
        rev,
        mode,
      });
      if (reqId !== requestIdRef.current) return;
      startTransition(() => {
        setDiff(result);
        setExpanded(new Set(collectDirPaths(result.entries, 0)));
      });
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(typeof err === "string" ? err : String(err));
    }
  }

  async function selectRev(rev: string | null) {
    setSelectedRev(rev);
    if (!rev) {
      setChangesOnly(false);
      // Zero-IPC instant restore to the in-memory live diff, as the user left it
      if (folderState?.diff) {
        setDiff(folderState.diff);
        const saved = loadExpanded(folderState.folder_path);
        if (saved) setExpanded(saved);
      }
      return;
    }
    await loadDiff(rev, diffMode);
  }

  async function changeDiffMode(nextMode: DiffMode) {
    setDiffMode(nextMode);
    if (selectedRev) {
      await loadDiff(selectedRev, nextMode);
    }
  }

  function fullItemPath(relPath: string): string | null {
    if (!folderState) return null;
    return `${folderState.folder_path.replace(/\/+$/, "")}/${relPath}`;
  }

  async function openNode(relPath: string) {
    const full = fullItemPath(relPath);
    if (!full) return;
    setError(null);
    try {
      await invoke("open_item", { path: full });
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
    }
  }

  async function revealNode(relPath: string) {
    const full = fullItemPath(relPath);
    if (!full) return;
    setError(null);
    try {
      await invoke("reveal_item", { path: full });
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
    }
  }

  async function copyPath(relPath: string, relative: boolean) {
    const text = relative ? relPath : fullItemPath(relPath);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      setCopiedNotice(relative ? "Copied relative path" : "Copied path");
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedNotice(null);
        copyTimerRef.current = null;
      }, 1600);
    } catch (err) {
      setError(`failed to copy path: ${String(err)}`);
    }
  }

  function toggleDir(path: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function expandAll(depth: number) {
    if (diff) setExpanded(new Set(collectDirPaths(diff.entries, depth)));
  }

  function collapseAll() {
    setExpanded(new Set());
  }

  // Load the first saved folder once on startup
  useEffect(() => {
    const first = folders[0];
    if (first && !folderState) {
      void openFolderPath(first);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Throttled live refresh on window focus (with in-flight guard + cooldown)
  useEffect(() => {
    const onFocus = () => {
      if (
        !folderState?.initialized ||
        selectedRev !== null ||
        focusInFlightRef.current ||
        isScanning ||
        isCommitting ||
        isInitializing ||
        isUnhiding
      ) {
        return;
      }
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < FOCUS_COOLDOWN_MS) return;

      lastFocusRefreshRef.current = now;
      focusInFlightRef.current = true;
      const reqId = ++requestIdRef.current;

      void invoke<FolderState>("open_folder", {
        folderPath: folderState.folder_path,
      })
        .then((state) => {
          if (reqId === requestIdRef.current) {
            applyLoadedState(state, false);
          }
        })
        .catch(() => {})
        .finally(() => {
          focusInFlightRef.current = false;
        });
    };

    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [
    folderState?.folder_path,
    folderState?.initialized,
    selectedRev,
    isScanning,
    isCommitting,
    isInitializing,
    isUnhiding,
  ]);

  // Remember the live tree's expanded folders. A commit's diff expands to show its changes,
  // which is not the user's choice, so only the live tree is saved.
  const liveFolderPath =
    folderState?.initialized && selectedRev === null ? folderState.folder_path : null;
  useEffect(() => {
    if (liveFolderPath) persistExpanded(liveFolderPath, expanded);
  }, [liveFolderPath, expanded]);

  // Clean up copy notification timer on unmount
  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  return {
    folderState,
    diff,
    folders,
    selectedRev,
    diffMode,
    changesOnly,
    expanded,
    error,
    isScanning,
    isInitializing,
    isCommitting,
    isUnhiding,
    copiedNotice,
    setChangesOnly,
    clearError: () => setError(null),
    openFolderPath,
    openFolderDialog,
    removeFolder,
    initFolder,
    commitSnapshot,
    unhideFiles,
    refreshLive,
    selectRev,
    changeDiffMode,
    openNode,
    revealNode,
    copyPath,
    toggleDir,
    expandAll,
    collapseAll,
  };
}
