import { useEffect, useRef } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";

const ZOOM_STORAGE_KEY = "declutter.zoom";
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 2.0;
const STEP = 0.1;

function clampZoom(value: number): number {
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value)) * 10) / 10;
}

function loadSavedZoom(): number {
  try {
    const raw = localStorage.getItem(ZOOM_STORAGE_KEY);
    if (!raw) return 1;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? clampZoom(parsed) : 1;
  } catch {
    return 1;
  }
}

export function useWindowZoom() {
  const zoomRef = useRef<number>(loadSavedZoom());

  useEffect(() => {
    const webview = getCurrentWebview();

    const applyZoom = (next: number) => {
      const clamped = clampZoom(next);
      zoomRef.current = clamped;
      try {
        localStorage.setItem(ZOOM_STORAGE_KEY, String(clamped));
      } catch {
        // ignore storage errors
      }
      void webview.setZoom(clamped);
    };

    if (zoomRef.current !== 1) {
      void webview.setZoom(zoomRef.current);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;

      if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        applyZoom(zoomRef.current + STEP);
      } else if (e.key === "-") {
        e.preventDefault();
        applyZoom(zoomRef.current - STEP);
      } else if (e.key === "0") {
        e.preventDefault();
        applyZoom(1);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
