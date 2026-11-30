import { useEffect, useRef } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";

const ZOOM_STORAGE_KEY = "declutter.zoom";
const BASE_FONT_PX = 16;
const MIN_ZOOM = 0.75;
const MAX_ZOOM = 1.6;
const STEP = 0.1;

function clampZoom(value: number): number {
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value)) * 100) / 100;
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

function applyRootScale(scale: number) {
  document.documentElement.style.fontSize = `${BASE_FONT_PX * scale}px`;
}

/**
 * Scales the UI via the root `font-size` (`rem`) instead of WKWebView's native
 * `setZoom()`, which avoids macOS Core Animation bitmap blurriness at non-1.0 zoom.
 */
export function useWindowZoom() {
  const zoomRef = useRef<number>(1);

  useEffect(() => {
    zoomRef.current = loadSavedZoom();
    // Keep native webview zoom locked at 1.0 for crisp Retina glyph rendering.
    void getCurrentWebview().setZoom(1);
    applyRootScale(zoomRef.current);

    const setScale = (next: number) => {
      const clamped = clampZoom(next);
      zoomRef.current = clamped;
      try {
        localStorage.setItem(ZOOM_STORAGE_KEY, String(clamped));
      } catch {
        // ignore storage errors
      }
      applyRootScale(clamped);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;

      if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        setScale(zoomRef.current + STEP);
      } else if (e.key === "-") {
        e.preventDefault();
        setScale(zoomRef.current - STEP);
      } else if (e.key === "0") {
        e.preventDefault();
        setScale(1);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
