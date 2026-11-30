import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { toast } from "sonner";

/** Mirrors `UpdateStatus` in src-tauri/src/updates.rs. */
type UpdateStatus =
  | { kind: "development" }
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "upToDate" }
  | { kind: "available"; version: string }
  | { kind: "downloading"; version: string; percent: number | null }
  | { kind: "restarting" }
  | { kind: "failed"; message: string };

/** One toast for the whole update flow: each status replaces the previous one. */
const TOAST_ID = "app-update";

function install() {
  invoke("install_update").catch((error: unknown) => {
    toast.error(String(error), { id: TOAST_ID });
  });
}

function show(status: UpdateStatus) {
  switch (status.kind) {
    case "available":
      toast(`New version available v${status.version}`, {
        id: TOAST_ID,
        duration: Number.POSITIVE_INFINITY,
        action: { label: "Update", onClick: install },
      });
      break;
    case "downloading":
      toast.loading(
        `Downloading v${status.version}${status.percent === null ? "…" : ` ${status.percent}%`}`,
        { id: TOAST_ID, duration: Number.POSITIVE_INFINITY },
      );
      break;
    case "restarting":
      toast.loading("Restarting to update…", {
        id: TOAST_ID,
        duration: Number.POSITIVE_INFINITY,
      });
      break;
    default:
      // Checking, up to date, development builds and a failed background check stay quiet.
      break;
  }
}

/** Shows a bottom toast when a release build finds an update (src-tauri/src/updates.rs). */
export function useAppUpdate() {
  useEffect(() => {
    let active = true;
    const unlisten = listen<UpdateStatus>("update-status", (event) => show(event.payload));
    // The launch check may finish before this page mounts.
    invoke<UpdateStatus>("update_status")
      .then((status) => {
        if (active) show(status);
      })
      .catch(() => {});
    return () => {
      active = false;
      void unlisten.then((stop) => stop());
    };
  }, []);
}
