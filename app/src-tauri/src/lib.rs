use std::fs;
use std::path::Path;

use declutter::{DEFAULT_OUTPUT_NAME, DeclutterIndex};

#[tauri::command]
fn load_index(folder_path: &str) -> Result<DeclutterIndex, String> {
    let index_path = Path::new(folder_path).join(DEFAULT_OUTPUT_NAME);
    let raw = fs::read_to_string(&index_path)
        .map_err(|err| format!("failed to read {}: {err}", index_path.display()))?;
    serde_json::from_str(&raw)
        .map_err(|err| format!("failed to parse {}: {err}", index_path.display()))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![load_index])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
