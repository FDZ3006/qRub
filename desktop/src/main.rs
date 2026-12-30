#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod online;
mod store;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{env, fs, path::Path, process::Command};
use store::{Result, Store, IO};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
use url::Url;

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase", deny_unknown_fields)]
enum Request {
    Profile,
    Profiles,
    Load,
    Partitioned,
    Migrate { revision: u64 },
    FetchPublic { url: String, image: bool },
    Index,
    Asset { id: String },
    Patch { body: String },
    ImportLibrary { body: String },
    ReplaceLibrary { body: String },
    Save { body: String },
    Create { id: String, body: String },
    Select { id: String },
    Due,
    Versions,
    Snapshot { revision: u64 },
    Backup { body: String, manual: bool },
    Export { body: String, name: String },
    Open { url: String },
}
fn local(url: &Url) -> bool {
    url.origin().ascii_serialization() == "https://tauri.localhost"
        && matches!(url.path(), "/" | "/index.html")
        && url.username().is_empty()
        && url.password().is_none()
}
fn external(input: &str) -> Result<Url> {
    let url = Url::parse(input).map_err(|_| IO)?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.username().is_empty()
        || url.password().is_some()
        || url
            .host_str()
            .is_none_or(|h| h.ends_with(".localhost") || h == "localhost")
        || input.len() > 8192
    {
        return Err(IO);
    }
    Ok(url)
}
fn export(path: &Path, body: &str) -> Result<()> {
    let temp = store::stage(path.parent().ok_or(IO)?, body.as_bytes())?;
    temp.persist_noclobber(path).map_err(|_| "exportFile")?;
    Ok(())
}
#[tauri::command]
async fn desktop(
    window: tauri::WebviewWindow,
    store: tauri::State<'_, Store>,
    request: Request,
) -> Result<Value> {
    if window.label() != "main" || !local(&window.url().map_err(|_| IO)?) {
        return Err(IO);
    }
    match request {
        Request::FetchPublic { url, image } => {
            return Ok(Value::String(
                tauri::async_runtime::spawn_blocking(move || online::get(url, image))
                    .await
                    .map_err(|_| IO)??,
            ))
        }
        Request::Profile => return Ok(json!(store.id)),
        Request::Profiles => return Ok(json!(store.profiles()?)),
        Request::Migrate { revision } => store.migrate(revision)?,
        Request::Partitioned => return Ok(json!(store.partitioned()?)),
        Request::Index => return Ok(Value::String(store.document(true)?)),
        Request::Asset { id } => return Ok(Value::String(store.asset(&id)?)),
        Request::Patch { body } => store.patch(&body)?,
        Request::ImportLibrary { body } => store.import_library(&body, false)?,
        Request::ReplaceLibrary { body } => store.import_library(&body, true)?,
        Request::Load => return Ok(Value::String(store.load()?)),
        Request::Save { body } => store.save(&body)?,
        Request::Create { id, body } => {
            if id == "primary" {
                return Err(IO);
            }
            store.create(&id, Some(&body))?;
        }
        Request::Select { id } => {
            store.select(&id)?;
            Command::new(env::current_exe().map_err(|_| IO)?)
                .spawn()
                .map_err(|_| IO)?;
            window.app_handle().exit(0);
        }
        Request::Due => return Ok(json!(store.due()?)),
        Request::Versions => return Ok(json!(store.versions()?)),
        Request::Snapshot { revision } => return Ok(Value::String(store.snapshot(revision)?)),
        Request::Backup { body, manual } => store.backup(&body, manual)?,
        Request::Open { url } => open::that(external(&url)?.as_str()).map_err(|_| IO)?,
        Request::Export { body, name } => {
            if !name.starts_with("qrub-")
                || name.len() > 90
                || !name
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'.'))
                || body.len() > 200000000
            {
                return Err("exportFile");
            }
            let ext = if name.ends_with(".csv") {
                "csv"
            } else if name.ends_with(".json") {
                "json"
            } else {
                return Err("exportFile");
            };
            let Some(path) = rfd::FileDialog::new()
                .set_file_name(name)
                .add_filter("qRub", &[ext])
                .save_file()
            else {
                return Ok(json!(false));
            };
            if path.extension().and_then(|s| s.to_str()) != Some(ext) {
                return Err("exportFile");
            }
            export(&path, &body)?;
            return Ok(json!(true));
        }
    }
    Ok(Value::Null)
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let root = match env::var_os("QRUB_TEST_ID") {
                None => app.path().app_local_data_dir()?,
                Some(id)
                    if id
                        .to_str()
                        .is_some_and(|s| store::valid(s) && s != "primary") =>
                {
                    env::temp_dir().join("qrub-alpha-tests").join(id)
                }
                _ => return Err("Invalid test profile".into()),
            };
            fs::create_dir_all(&root)?;
            let storage = Store::start(root.join("profiles"))?;
            let cache = root.join("view").join(&storage.id);
            app.manage(storage);
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("qRub Desktop Beta")
                .inner_size(1240., 820.)
                .min_inner_size(720., 520.)
                .data_directory(cache)
                .use_https_scheme(true)
                .disable_drag_drop_handler()
                .on_navigation(local)
                .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
                .on_download(|_, _| false)
                .build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![desktop])
        .run(tauri::generate_context!())
        .expect("Could not start qRub Desktop Beta");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn navigation_and_export() {
        for link in [
            "file:///C:/Windows",
            "javascript:alert(1)",
            "https://user:secret@example.org/",
            "https://tauri.localhost/",
            "data:text/html,x",
        ] {
            assert!(external(link).is_err());
        }
        assert!(external("https://reader.example/series/1").is_ok());
        assert!(!local(
            &Url::parse("https://tauri.localhost.example/").unwrap()
        ));
        assert!(local(
            &Url::parse("https://tauri.localhost/index.html").unwrap()
        ));
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("portable.json");
        export(&path, "one").unwrap();
        assert!(export(&path, "two").is_err());
        assert_eq!(fs::read_to_string(path).unwrap(), "one");
    }
}
