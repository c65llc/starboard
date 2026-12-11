// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

//! The app's native menu (D13): Tauri's standard one (Menu::default), whose
//! Edit menu keeps copy and paste working (with Undo and Redo of the app's
//! own, below) and whose Window menu has the
//! window commands (none on Linux), with two entries at the top of File (a
//! File menu of their own on Linux, where Tauri's has none):
//!
//! - **Open Folder…** (Cmd/Ctrl+O) sends the page `menu-open {kind: "folder"}`;
//! - **Open Recent** is a submenu of the recent projects, each of which
//!   sends `menu-open {kind: "recent", path}`;
//! - **Close Project** (Shift+Cmd/Ctrl+W) sends the page `menu-close`,
//!   which goes back to the start screen, as the project menu's Close
//!   Project does (@ruling:chrome-brand-on-start-only);
//! - **Check for Updates…** runs update.rs's check, which never involves
//!   the page;
//! - **Install Command Line Tools…** runs cli.rs's install, which puts the
//!   `starboard` CLI inside the app on PATH, and never involves the page.
//!
//! The page opens each through its own open path, as the start screen's
//! buttons do: open_dialog, or open_recent, which refuses a path the recent
//! list does not hold and drops one that has moved. The menu is rebuilt
//! (refresh) whenever the recent list may have changed.
//!
//! The About item (in the app menu on macOS, in Help elsewhere) is Tauri's
//! native About panel, given the version, copyright, license and website
//! (about_metadata): the version is there, and nowhere in the window
//! (@ruling:chrome-version-in-about).
//!
//! Edit's **Undo** (Cmd/Ctrl+Z) and **Redo** (Shift+Cmd+Z on macOS,
//! Ctrl+Y on Windows, Shift+Ctrl+Z on Linux) are the app's own items in
//! place of Tauri's predefined ones (#32), and send the page `menu-undo` and
//! `menu-redo`. The predefined items do the OS's own undo (on macOS the
//! `undo:` action, which the page never sees as a key press), so the
//! canvas's undo could not be reached from them, and GTK 3 has none at
//! all. The page decides what each does: the focused text field's own undo,
//! or the canvas's (web/app src/host/desktop-edit.ts).

use serde::Serialize;
use tauri::menu::{
    AboutMetadata, IsMenuItem, Menu, MenuItem, MenuItemKind, PredefinedMenuItem, Submenu,
};
use tauri::{AppHandle, Emitter, Manager, Runtime};

use crate::recents::Recent;
use crate::Desktop;

/// The event a menu entry sends the page.
pub const MENU_OPEN: &str = "menu-open";

/// The events Edit → Undo and Redo send the page.
pub const MENU_UNDO: &str = "menu-undo";
pub const MENU_REDO: &str = "menu-redo";

/// The event File → Close Project sends the page.
pub const MENU_CLOSE: &str = "menu-close";

/// The About panel's website and copyright.
pub const WEBSITE: &str = "https://starboard.uijig.com";
pub const SOURCE: &str = "https://github.com/c65llc/starboard";
pub const COPYRIGHT: &str = "© 2026 C65 LLC";
pub const LICENSE: &str = "AGPL-3.0-only";

/// The window the page is in.
const MAIN_WINDOW: &str = "main";

const ID_OPEN_FOLDER: &str = "open-folder";
const ID_OPEN_RECENT: &str = "open-recent";
const ID_NO_RECENT: &str = "no-recent";
const ID_RECENT: &str = "recent:";
const ID_CLOSE_PROJECT: &str = "close-project";
const ID_UNDO: &str = "edit-undo";
const ID_REDO: &str = "edit-redo";

/// The labels of Tauri's predefined Edit items that edit_entries replace.
const PREDEFINED_EDIT: [&str; 2] = ["Undo", "Redo"];

/// The most characters of a recent project's name shown in the menu.
const LABEL_MAX: usize = 48;

/// What a menu entry asks the page to open, as `menu-open` carries it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum MenuOpen {
    /// Open Folder…: the folder dialog.
    Folder,
    /// A recent project, by the path the recent list gave.
    Recent { path: String },
}

/// One entry of File's part of the menu, before Tauri builds it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Entry {
    Item {
        id: String,
        label: String,
        enabled: bool,
        accelerator: Option<&'static str>,
    },
    Submenu {
        id: String,
        label: String,
        items: Vec<Entry>,
    },
    Separator,
}

fn item(id: &str, label: &str, enabled: bool, accelerator: Option<&'static str>) -> Entry {
    Entry::Item {
        id: id.to_string(),
        label: label.to_string(),
        enabled,
        accelerator,
    }
}

/// menu_label is a recent project's name as a menu entry: cut to LABEL_MAX
/// characters, control characters out, and `&` doubled where a menu would
/// take it for a mnemonic.
pub fn menu_label(name: &str) -> String {
    let clean: String = name
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .take(LABEL_MAX)
        .collect();
    let clean = clean.trim();
    let shown = if clean.is_empty() { "(unnamed)" } else { clean };
    shown.replace('&', "&&")
}

fn recent_id(path: &str) -> String {
    format!("{ID_RECENT}{path}")
}

/// file_entries is what the menu puts at the top of File, for the recent
/// list given: Open Folder…, Open Recent with each recent project newest
/// first (or a disabled line saying there are none), Close Project, a
/// separator, Check for Updates…, Install Command Line Tools…, and a
/// separator.
pub fn file_entries(recents: &[Recent]) -> Vec<Entry> {
    let mut list: Vec<Entry> = recents
        .iter()
        .map(|r| item(&recent_id(&r.path), &menu_label(&r.name), true, None))
        .collect();
    if list.is_empty() {
        list.push(item(ID_NO_RECENT, "No Recent Projects", false, None));
    }
    vec![
        item(ID_OPEN_FOLDER, "Open Folder…", true, Some("CmdOrCtrl+O")),
        Entry::Submenu {
            id: ID_OPEN_RECENT.to_string(),
            label: "Open Recent".to_string(),
            items: list,
        },
        item(
            ID_CLOSE_PROJECT,
            "Close Project",
            true,
            Some("Shift+CmdOrCtrl+W"),
        ),
        Entry::Separator,
        item(crate::update::ID_CHECK, "Check for Updates…", true, None),
        item(
            crate::cli::ID_INSTALL,
            "Install Command Line Tools…",
            true,
            None,
        ),
        Entry::Separator,
    ]
}

/// edit_entries is what the menu puts at the top of Edit on os (as
/// std::env::consts::OS names it): Undo, then Redo with that OS's own key.
pub fn edit_entries(os: &str) -> Vec<Entry> {
    let redo = if os == "windows" {
        "Ctrl+Y"
    } else {
        "Shift+CmdOrCtrl+Z"
    };
    vec![
        item(ID_UNDO, "Undo", true, Some("CmdOrCtrl+Z")),
        item(ID_REDO, "Redo", true, Some(redo)),
    ]
}

/// edit_event is the event the menu entry of id sends the page with no
/// payload, if it is Undo, Redo or Close Project.
pub fn edit_event(id: &str) -> Option<&'static str> {
    match id {
        ID_UNDO => Some(MENU_UNDO),
        ID_REDO => Some(MENU_REDO),
        ID_CLOSE_PROJECT => Some(MENU_CLOSE),
        _ => None,
    }
}

/// is_predefined_edit reports whether a predefined item labelled text is
/// one edit_entries replace.
pub fn is_predefined_edit(text: &str) -> bool {
    PREDEFINED_EDIT.contains(&text)
}

/// action is what the menu entry of id asks the page to open, if anything.
pub fn action(id: &str) -> Option<MenuOpen> {
    if id == ID_OPEN_FOLDER {
        return Some(MenuOpen::Folder);
    }
    id.strip_prefix(ID_RECENT)
        .filter(|p| !p.is_empty())
        .map(|p| MenuOpen::Recent {
            path: p.to_string(),
        })
}

/// make is entry built by Tauri.
fn make<R: Runtime>(app: &AppHandle<R>, entry: &Entry) -> tauri::Result<Box<dyn IsMenuItem<R>>> {
    Ok(match entry {
        Entry::Item {
            id,
            label,
            enabled,
            accelerator,
        } => Box::new(MenuItem::with_id(
            app,
            id.as_str(),
            label,
            *enabled,
            *accelerator,
        )?),
        Entry::Submenu { id, label, items } => {
            let sub = Submenu::with_id(app, id.as_str(), label, true)?;
            for e in items {
                sub.append(make(app, e)?.as_ref())?;
            }
            Box::new(sub)
        }
        Entry::Separator => Box::new(PredefinedMenuItem::separator(app)?),
    })
}

/// with_own_undo puts edit_entries at the top of the menu's Edit, in place
/// of Tauri's predefined Undo and Redo (an Edit of their own if it has none).
fn with_own_undo<R: Runtime>(app: &AppHandle<R>, menu: &Menu<R>) -> tauri::Result<()> {
    let made = edit_entries(std::env::consts::OS)
        .iter()
        .map(|e| make(app, e))
        .collect::<tauri::Result<Vec<_>>>()?;
    let ours: Vec<&dyn IsMenuItem<R>> = made.iter().map(|b| b.as_ref()).collect();
    for kind in menu.items()? {
        let Some(edit) = kind.as_submenu() else {
            continue;
        };
        if edit.text()? != "Edit" {
            continue;
        }
        for item in edit.items()? {
            if let Some(predefined) = item.as_predefined_menuitem() {
                if is_predefined_edit(&predefined.text()?) {
                    edit.remove(predefined)?;
                }
            }
        }
        return edit.insert_items(&ours, 0);
    }
    menu.append(&Submenu::with_items(app, "Edit", true, &ours)?)
}

/// about_metadata is what the native About panel shows: the app's name and
/// version, the copyright, the license and the website, with the source's
/// address as the comment.
pub fn about_metadata(name: &str, version: &str) -> AboutMetadata<'static> {
    AboutMetadata {
        name: Some(name.to_string()),
        version: Some(version.to_string()),
        short_version: about_build(),
        copyright: Some(COPYRIGHT.to_string()),
        license: Some(LICENSE.to_string()),
        website: Some(WEBSITE.to_string()),
        website_label: Some("starboard.uijig.com".to_string()),
        comments: Some(format!(
            "Screens and flows, as plain files.\nSource: {SOURCE}"
        )),
        credits: Some(format!("Source: {SOURCE}")),
        ..Default::default()
    }
}

/// about_build is the About panel's build, shown in brackets after the
/// version. macOS reads it from the bundle's CFBundleVersion when it is not
/// given, which Tauri sets to the version itself, so the panel said the
/// version twice ("1.2.3 (1.2.3)"); an empty build shows none. Elsewhere
/// muda puts any build in brackets after the version, so there is none.
fn about_build() -> Option<String> {
    cfg!(target_os = "macos").then(String::new)
}

/// is_about reports whether a predefined item labelled text is Tauri's About.
pub fn is_about(text: &str) -> bool {
    text.starts_with("About")
}

/// with_about puts an About with about_metadata in place of Tauri's own
/// (whose panel has no license or website), wherever Tauri's menu put it:
/// the app menu on macOS, Help elsewhere.
fn with_about<R: Runtime>(app: &AppHandle<R>, menu: &Menu<R>) -> tauri::Result<()> {
    let info = app.package_info();
    let meta = about_metadata(&info.name, &info.version.to_string());
    for kind in menu.items()? {
        let Some(sub) = kind.as_submenu() else {
            continue;
        };
        for (at, item) in sub.items()?.iter().enumerate() {
            if let MenuItemKind::Predefined(p) = item {
                if is_about(&p.text()?) {
                    sub.remove(p)?;
                    let ours = PredefinedMenuItem::about(app, None, Some(meta))?;
                    return sub.insert(&ours, at);
                }
            }
        }
    }
    Ok(())
}

/// build is Tauri's standard menu with file_entries at the top of File, and
/// edit_entries in place of its Undo and Redo.
pub fn build<R: Runtime>(app: &AppHandle<R>, recents: &[Recent]) -> tauri::Result<Menu<R>> {
    let menu = Menu::default(app)?;
    with_own_undo(app, &menu)?;
    with_about(app, &menu)?;
    let made = file_entries(recents)
        .iter()
        .map(|e| make(app, e))
        .collect::<tauri::Result<Vec<_>>>()?;
    let ours: Vec<&dyn IsMenuItem<R>> = made.iter().map(|b| b.as_ref()).collect();
    let mut file = None;
    for kind in menu.items()? {
        if let Some(sub) = kind.as_submenu() {
            if sub.text()? == "File" {
                file = Some(sub.clone());
                break;
            }
        }
    }
    match file {
        Some(file) => file.insert_items(&ours, 0)?,
        None => {
            // Linux: Tauri's menu has no File; ours goes first.
            let file = Submenu::with_items(app, "File", true, &ours[..ours.len() - 1])?;
            menu.prepend(&file)?;
        }
    }
    Ok(menu)
}

fn recents_now<R: Runtime>(app: &AppHandle<R>) -> Vec<Recent> {
    app.try_state::<Desktop>()
        .map(|d| d.recents())
        .unwrap_or_default()
}

/// install sets the app's menu, with the recent list as it is now.
pub fn install<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    app.set_menu(build(app, &recents_now(app))?)?;
    Ok(())
}

/// refresh rebuilds the menu, so Open Recent shows the list as it now is:
/// the project just opened first, and one that has moved gone.
pub fn refresh<R: Runtime>(app: &AppHandle<R>) {
    if let Err(e) = install(app) {
        eprintln!("starboard: could not update the menu: {e}");
    }
}

/// on_event sends the page what a chosen menu entry asks it to open, or
/// menu-undo, menu-redo or menu-close; Check for Updates… runs update::check instead,
/// and Install Command Line Tools… cli::install.
pub fn on_event<R: Runtime>(app: &AppHandle<R>, id: &str) {
    if id == crate::update::ID_CHECK {
        crate::update::check(app, true);
        return;
    }
    if id == crate::cli::ID_INSTALL {
        crate::cli::install(app);
        return;
    }
    if let Some(event) = edit_event(id) {
        if let Err(e) = app.emit_to(MAIN_WINDOW, event, ()) {
            eprintln!("starboard: could not send {event}: {e}");
        }
        return;
    }
    if let Some(open) = action(id) {
        if let Err(e) = app.emit_to(MAIN_WINDOW, MENU_OPEN, open) {
            eprintln!("starboard: could not send {MENU_OPEN}: {e}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn recent(path: &str, name: &str) -> Recent {
        Recent {
            path: path.to_string(),
            name: name.to_string(),
            opened_at: 0.0,
        }
    }

    fn recent_items(entries: &[Entry]) -> Vec<(String, String, bool)> {
        let Some(Entry::Submenu { id, label, items }) = entries.get(1) else {
            panic!("no Open Recent submenu: {entries:?}");
        };
        assert_eq!(
            (id.as_str(), label.as_str()),
            (ID_OPEN_RECENT, "Open Recent")
        );
        items
            .iter()
            .map(|e| match e {
                Entry::Item {
                    id, label, enabled, ..
                } => (id.clone(), label.clone(), *enabled),
                other => panic!("not an item: {other:?}"),
            })
            .collect()
    }

    #[test]
    fn file_opens_a_folder_with_cmd_or_ctrl_o_then_lists_the_recent_projects() {
        let entries = file_entries(&[recent("/w/alpha", "alpha"), recent("/w/beta", "beta")]);
        assert_eq!(
            entries[0],
            item(ID_OPEN_FOLDER, "Open Folder…", true, Some("CmdOrCtrl+O"))
        );
        assert_eq!(
            recent_items(&entries),
            [
                ("recent:/w/alpha".to_string(), "alpha".to_string(), true),
                ("recent:/w/beta".to_string(), "beta".to_string(), true),
            ]
        );
        assert_eq!(
            entries[2],
            item(
                ID_CLOSE_PROJECT,
                "Close Project",
                true,
                Some("Shift+CmdOrCtrl+W")
            )
        );
        assert_eq!(entries[3], Entry::Separator);
        assert_eq!(
            entries[4],
            item(crate::update::ID_CHECK, "Check for Updates…", true, None)
        );
        assert_eq!(
            entries[5],
            item(
                crate::cli::ID_INSTALL,
                "Install Command Line Tools…",
                true,
                None
            )
        );
        assert_eq!(entries[6], Entry::Separator);
        assert_eq!(entries.len(), 7);
    }

    #[test]
    fn with_no_recent_projects_open_recent_says_so_and_offers_nothing() {
        assert_eq!(
            recent_items(&file_entries(&[])),
            [(
                ID_NO_RECENT.to_string(),
                "No Recent Projects".to_string(),
                false
            )]
        );
    }

    #[test]
    fn the_menu_follows_the_recent_list_as_it_changes() {
        let before = recent_items(&file_entries(&[recent("/w/a", "a"), recent("/w/b", "b")]));
        let after = recent_items(&file_entries(&[recent("/w/b", "b")]));
        assert_eq!(before.len(), 2);
        assert_eq!(after, [("recent:/w/b".to_string(), "b".to_string(), true)]);
    }

    #[test]
    fn each_entry_asks_the_page_for_what_it_names() {
        assert_eq!(action(ID_OPEN_FOLDER), Some(MenuOpen::Folder));
        let entries = file_entries(&[recent("C:\\w\\a & b", "a & b")]);
        let (id, label, _) = recent_items(&entries).remove(0);
        assert_eq!(label, "a && b");
        assert_eq!(
            action(&id),
            Some(MenuOpen::Recent {
                path: "C:\\w\\a & b".to_string()
            })
        );
        for none in [
            "recent:",
            ID_OPEN_RECENT,
            ID_NO_RECENT,
            crate::update::ID_CHECK,
            crate::cli::ID_INSTALL,
            "quit",
            "",
        ] {
            assert_eq!(action(none), None, "{none}");
        }
    }

    /// Close Project goes back to the start screen: the page closes the
    /// project on menu-close, and nothing opens.
    #[test]
    fn close_project_sends_the_page_menu_close() {
        assert_eq!(edit_event(ID_CLOSE_PROJECT), Some("menu-close"));
        assert_eq!(action(ID_CLOSE_PROJECT), None);
    }

    /// The version is in About, with the copyright, license and website.
    #[test]
    fn about_shows_the_version_copyright_license_and_website() {
        let meta = about_metadata("Starboard", "1.2.3");
        assert_eq!(meta.name.as_deref(), Some("Starboard"));
        assert_eq!(meta.version.as_deref(), Some("1.2.3"));
        // The version once: no build after it, on macOS an empty one.
        let build = meta.short_version.clone();
        if cfg!(target_os = "macos") {
            assert_eq!(build.as_deref(), Some(""));
        } else {
            assert_eq!(build, None);
        }
        assert_eq!(meta.copyright.as_deref(), Some("© 2026 C65 LLC"));
        assert_eq!(meta.license.as_deref(), Some("AGPL-3.0-only"));
        assert_eq!(meta.website.as_deref(), Some("https://starboard.uijig.com"));
        assert!(meta.comments.unwrap().contains(SOURCE));
        assert!(is_about("About Starboard"));
        assert!(!is_about("Quit Starboard"));
    }

    #[test]
    fn a_menu_label_is_cut_cleaned_and_keeps_ampersands_literal() {
        assert_eq!(menu_label("Tom & Jerry"), "Tom && Jerry");
        assert_eq!(menu_label("a\nb"), "a b");
        assert_eq!(menu_label(&"n".repeat(100)).chars().count(), LABEL_MAX);
        assert_eq!(menu_label("  "), "(unnamed)");
    }

    /// #32: Edit's Undo and Redo are the app's own, so they reach the page
    /// (menu-undo, menu-redo) whatever has focus, each with its OS's key.
    #[test]
    fn edit_undoes_and_redoes_with_each_oss_own_keys() {
        for os in ["macos", "linux", "windows"] {
            let entries = edit_entries(os);
            assert_eq!(
                entries[0],
                item(ID_UNDO, "Undo", true, Some("CmdOrCtrl+Z")),
                "{os}"
            );
            let redo = if os == "windows" {
                "Ctrl+Y"
            } else {
                "Shift+CmdOrCtrl+Z"
            };
            assert_eq!(entries[1], item(ID_REDO, "Redo", true, Some(redo)), "{os}");
            assert_eq!(entries.len(), 2);
        }
        assert_eq!(edit_event(ID_UNDO), Some("menu-undo"));
        assert_eq!(edit_event(ID_REDO), Some("menu-redo"));
        for none in [ID_OPEN_FOLDER, "undo", "redo", "recent:/p", ""] {
            assert_eq!(edit_event(none), None, "{none}");
        }
        // Undo and Redo open nothing.
        assert_eq!(action(ID_UNDO), None);
        assert_eq!(action(ID_REDO), None);
    }

    /// Only Tauri's own Undo and Redo give way; Cut, Copy, Paste and Select
    /// All stay the OS's.
    #[test]
    fn only_the_predefined_undo_and_redo_are_replaced() {
        assert!(is_predefined_edit("Undo"));
        assert!(is_predefined_edit("Redo"));
        for kept in ["Cut", "Copy", "Paste", "Select All", "", "undo"] {
            assert!(!is_predefined_edit(kept), "{kept}");
        }
    }

    #[test]
    fn menu_open_carries_its_kind_and_a_recent_path() {
        assert_eq!(
            serde_json::to_value(MenuOpen::Folder).unwrap(),
            serde_json::json!({"kind": "folder"})
        );
        assert_eq!(
            serde_json::to_value(MenuOpen::Recent { path: "/p".into() }).unwrap(),
            serde_json::json!({"kind": "recent", "path": "/p"})
        );
    }
}
