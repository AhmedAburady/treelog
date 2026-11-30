//! In-app updates (docs/releasing.md).
//!
//! Release builds check once at launch. An update comes from the latest published GitHub
//! release's `latest.json` (`plugins.updater` in tauri.conf.json), signed with the updater key;
//! the plugin checks that signature, and the version signed into it, before installing. Only
//! release builds load the plugin (lib.rs), so a development build reports `Development` and
//! never checks.
//!
//! The page follows the status through `update-status` events and starts the install with
//! `install_update`, which downloads, installs and restarts Treelog.

use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime, State};
use tauri_plugin_updater::{Update, UpdaterExt};

const EVENT: &str = "update-status";

/// How long a check may take before it fails. Without one, a stalled request would leave the
/// status `Checking` until a restart (the plugin sets no timeout by default).
const CHECK_TIMEOUT: Duration = Duration::from_secs(30);

/// Where updating stands.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum UpdateStatus {
    /// A development build: it never updates.
    Development,
    /// Not checked yet.
    Idle,
    Checking,
    UpToDate,
    Available {
        version: String,
    },
    /// Downloading `version`; `percent` once the size is known.
    Downloading {
        version: String,
        percent: Option<u8>,
    },
    /// Installed; Treelog is restarting into it.
    Restarting,
    /// What went wrong, for the user.
    Failed {
        message: String,
    },
}

struct Slot {
    status: UpdateStatus,
    update: Option<Update>,
}

pub struct Updates(Mutex<Slot>);

impl Default for Updates {
    fn default() -> Self {
        let status = if cfg!(debug_assertions) {
            UpdateStatus::Development
        } else {
            UpdateStatus::Idle
        };
        Self(Mutex::new(Slot {
            status,
            update: None,
        }))
    }
}

/// A poisoned lock still holds a usable status; keep going rather than panic.
fn lock(updates: &Updates) -> MutexGuard<'_, Slot> {
    updates
        .0
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Records `status` and tells the page.
fn set<R: Runtime>(app: &AppHandle<R>, status: UpdateStatus) {
    lock(&app.state::<Updates>()).status = status.clone();
    let _ = app.emit(EVENT, &status);
}

/// Checks for an update in the background, once, as a release build starts.
pub fn check_in_background<R: Runtime>(app: &AppHandle<R>) {
    if cfg!(debug_assertions) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        check(&app).await;
    });
}

/// The current status, for a page that mounts after the launch check already finished.
#[tauri::command]
pub fn update_status(updates: State<'_, Updates>) -> UpdateStatus {
    lock(&updates).status.clone()
}

/// Downloads and installs the update the last check found, then restarts Treelog.
#[tauri::command]
pub async fn install_update<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    let update = {
        let updates = app.state::<Updates>();
        let slot = lock(&updates);
        match (&slot.status, &slot.update) {
            (UpdateStatus::Available { .. }, Some(update)) => update.clone(),
            _ => return Err("There's no update to install.".into()),
        }
    };
    let version = update.version.clone();

    set(
        &app,
        UpdateStatus::Downloading {
            version: version.clone(),
            percent: None,
        },
    );
    let mut downloaded: u64 = 0;
    let mut shown = None;
    let bytes = update
        .download(
            |chunk, total| {
                downloaded += chunk as u64;
                let percent = total
                    .filter(|total| *total > 0)
                    .map(|total| (downloaded.min(total) * 100 / total) as u8);
                // One event per percent, not per chunk.
                if percent != shown {
                    shown = percent;
                    set(
                        &app,
                        UpdateStatus::Downloading {
                            version: version.clone(),
                            percent,
                        },
                    );
                }
            },
            || {},
        )
        .await;

    let bytes = match bytes {
        Ok(bytes) => bytes,
        Err(error) => {
            eprintln!("update {version} failed to download: {error}");
            set(&app, UpdateStatus::Available { version });
            return Err(
                "Treelog couldn't download the update. Check your connection and try again.".into(),
            );
        }
    };

    set(&app, UpdateStatus::Restarting);
    match update.install(&bytes) {
        Ok(()) => {
            app.request_restart();
            Ok(())
        }
        Err(error) => {
            eprintln!("update {version} failed to install: {error}");
            set(&app, UpdateStatus::Available { version });
            Err("Treelog couldn't install the update. Make sure it's in your Applications folder, then try again.".into())
        }
    }
}

async fn check<R: Runtime>(app: &AppHandle<R>) {
    if cfg!(debug_assertions) {
        return;
    }
    set(app, UpdateStatus::Checking);

    let found = match app.updater_builder().timeout(CHECK_TIMEOUT).build() {
        Ok(updater) => updater.check().await,
        Err(error) => Err(error),
    };
    let (status, update) = match found {
        Ok(Some(mut update)) => {
            // The timeout is a total time, too short for a download on a slow connection.
            update.timeout = None;
            (
                UpdateStatus::Available {
                    version: update.version.clone(),
                },
                Some(update),
            )
        }
        Ok(None) => (UpdateStatus::UpToDate, None),
        Err(error) => {
            eprintln!("update check failed: {error}");
            (
                UpdateStatus::Failed {
                    message: "Treelog couldn't check for updates.".into(),
                },
                None,
            )
        }
    };
    lock(&app.state::<Updates>()).update = update;
    set(app, status);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn statuses_reach_the_page_tagged_by_kind() {
        let available = UpdateStatus::Available {
            version: "0.1.1".into(),
        };
        assert_eq!(
            serde_json::to_value(&available).ok(),
            Some(serde_json::json!({ "kind": "available", "version": "0.1.1" }))
        );
        let downloading = UpdateStatus::Downloading {
            version: "0.1.1".into(),
            percent: Some(40),
        };
        assert_eq!(
            serde_json::to_value(&downloading).ok(),
            Some(serde_json::json!({ "kind": "downloading", "version": "0.1.1", "percent": 40 }))
        );
        assert_eq!(
            serde_json::to_value(UpdateStatus::UpToDate).ok(),
            Some(serde_json::json!({ "kind": "upToDate" }))
        );
    }

    #[test]
    fn development_builds_never_check() {
        if cfg!(debug_assertions) {
            assert_eq!(lock(&Updates::default()).status, UpdateStatus::Development);
        }
    }
}
