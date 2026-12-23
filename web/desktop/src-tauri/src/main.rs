// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

//! Starboard's desktop app: a Tauri window around web/app's desktop build
//! (src/desktop.tsx), whose `tauri` host (web/app/src/host/tauri.ts) reads
//! and writes a project through the commands here. The page names files
//! only as project-relative slash paths under a root the user opened, by
//! its root_id: a root is added only through the folder dialog
//! (open_dialog), a recent project (open_recent) or the folder the app was
//! started with (open_arg), and project paths go through confine. SVG exports
//! name only a basename: the native save dialog alone selects their destination. Core runs
//! in the page, as in the browser; Rust does file I/O (and the agent
//! panel's provider requests, agent.rs), and
//! runs the bundled CLI for fixed project actions after native authorization and
//! confirmation, the local agent, the updater and command-line-tool installers. While a project is open, watch.rs follows its folder
//! and sends files-changed, which runs the page's own check for changes on
//! disk; the page moves the watch to another project (follow) once its
//! open of that project has succeeded. The native menu bar (menu.rs, laid
//! out by tarmac) has File → Open Folder… and Open Recent, which send the
//! page menu-open, and the page opens them through these same commands;
//! the page sends its own commands (menu_commands), which the menu runs by
//! sending menu-command. update.rs checks GitHub for a newer release at
//! launch and from Check for Updates… (the Starboard menu on macOS, Help
//! elsewhere), and installs it only when the user says yes and its
//! signature checks out; the page has no part in it. cli.rs puts the
//! `starboard` CLI the app carries on PATH from Install Command Line
//! Tools…, and keeps a copy it installed up to date at each launch.
//! agent.rs keeps the agent panel's provider keys in the OS keychain and
//! sends the panel's requests to the provider with them, so the page never
//! holds a key.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod acp;
mod agent;
mod cli;
mod confine;
mod fsops;
mod git_access;
mod history;
mod menu;
mod navigation;
mod new_project;
pub mod project_commands;
mod project_jobs;
mod recents;
mod roots;
mod studio;
mod studio_index;
mod suite_index;
mod svg_export;
mod update;
mod watch;

use std::collections::BTreeMap;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};

use serde::Serialize;
use tarmac_desktop::kept::{About, Kept};

use crate::recents::Recent;
use crate::roots::Roots;

/// A refusal, as the page receives it: the name of the error (the host's
/// own names, such as DeletionRefusedError, where it has one) and a
/// sentence saying what was refused and why.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Refusal {
    pub name: String,
    pub message: String,
}

impl Refusal {
    pub fn new(name: &str, message: String) -> Self {
        Self {
            name: name.to_string(),
            message,
        }
    }

    /// invalid_path is web/app's InvalidPathError, word for word.
    pub fn invalid_path(rel: &str) -> Self {
        Self::new(
            "InvalidPathError",
            format!(
                "{} is not a path inside the project; use a relative path written with /.",
                json_string(rel)
            ),
        )
    }

    /// deletion_refused is web/app's DeletionRefusedError, word for word.
    pub fn deletion_refused(rel: &str) -> Self {
        Self::new(
            "DeletionRefusedError",
            format!(
                "Starboard deletes only generated pages and flows, under the content root's generated/ and flows/ folders; \
                 {rel} was not deleted. Delete it yourself if you meant to."
            ),
        )
    }

    pub fn io(rel: &str, err: &std::io::Error) -> Self {
        Self::new("IoError", format!("{rel}: {err}"))
    }
}

fn json_string(s: &str) -> String {
    serde_json::to_string(s).unwrap_or_else(|_| s.to_string())
}

/// What opening a folder gives the page: the id it names the root by from
/// then on, and the folder's name for the header.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Opened {
    pub root_id: u32,
    pub name: String,
}

/// Desktop is the commands' state and their logic, apart from Tauri so the
/// tests drive it directly.
pub struct Desktop {
    roots: Mutex<Roots>,
    /// Where the recent projects are kept; None when the OS gives no config folder.
    recents_file: Option<PathBuf>,
    /// The folder the app was started with, if any (open_arg).
    arg: Option<PathBuf>,
    /// The watch on the root the window shows, replaced at each follow.
    watching: Arc<Mutex<Watching>>,
    /// How a watch is started: watch::watch_project, but for tests.
    start_watch: StartWatch,
}

/// StartWatch starts watching a root, sending to the sink.
type StartWatch =
    Arc<dyn Fn(PathBuf, watch::Sink) -> notify::Result<watch::ProjectWatch> + Send + Sync>;

/// Watching is the watch on the open root, if one has started, and the
/// number of the latest request for one: a setup that finishes after a
/// later request is dropped.
#[derive(Default)]
struct Watching {
    request: u64,
    current: Option<(PathBuf, watch::ProjectWatch)>,
    /// The files the page named to be news under a skipped folder
    /// (watch_also), with the root they were named under: kept apart from
    /// `current`, as the page may name them before the watch has started.
    extra: Option<(PathBuf, Vec<PathBuf>)>,
}

/// The most files the page may name to be watched under a skipped folder: a
/// design system has one contract.
const MAX_WATCH_ALSO: usize = 4;

fn lock_watching(watching: &Mutex<Watching>) -> MutexGuard<'_, Watching> {
    // Each change to it is one field, so a panic elsewhere leaves it whole.
    watching.lock().unwrap_or_else(|e| e.into_inner())
}

fn now_ms() -> f64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0.0, |d| d.as_secs_f64() * 1000.0)
}

/// project_arg is the folder named on the command line: the first argument
/// that is not an option (macOS once passed `-psn_…` to an app it launched).
fn project_arg(args: impl IntoIterator<Item = OsString>) -> Option<PathBuf> {
    args.into_iter()
        .skip(1)
        .find(|a| !a.to_string_lossy().starts_with('-'))
        .map(PathBuf::from)
}

impl Desktop {
    pub fn new(recents_file: Option<PathBuf>, arg: Option<PathBuf>) -> Self {
        Self {
            roots: Mutex::new(Roots::default()),
            recents_file,
            arg,
            watching: Arc::default(),
            start_watch: Arc::new(watch::watch_project),
        }
    }

    #[cfg(test)]
    fn with_watch_start(mut self, start: StartWatch) -> Self {
        self.start_watch = start;
        self
    }

    /// watched_root is the root the started watch follows, if one has started.
    #[cfg(test)]
    fn watched_root(&self) -> Option<PathBuf> {
        lock_watching(&self.watching)
            .current
            .as_ref()
            .map(|(root, _)| root.clone())
    }

    fn lock(&self) -> MutexGuard<'_, Roots> {
        // A panic elsewhere never leaves the list half changed: each change is one push or one field.
        self.roots.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// root is the canonical path of the root id names.
    fn root(&self, id: u32) -> Result<PathBuf, Refusal> {
        Ok(self.lock().get(id)?.path.clone())
    }

    /// Resolve only a registered root and verify the exact config approved by the page.
    fn project_command_root(&self, id: u32, expected: &str) -> Result<PathBuf, Refusal> {
        let root = self.root(id)?;
        project_jobs::check_config(&root, expected)?;
        Ok(root)
    }

    /// open adds the folder at path as a root, once it is seen to be a
    /// Starboard project (it holds starboard.yaml), and puts it first in
    /// the recent projects. Only open_dialog, open_recent and open_arg
    /// call it: each is a folder the user named.
    fn open(&self, path: &Path) -> Result<Opened, Refusal> {
        let root = roots::open_project(path)?;
        if let Some(file) = &self.recents_file {
            // Not remembering it is no reason to refuse the folder.
            if let Err(e) = recents::record(file, &root.path, &root.name, now_ms()) {
                eprintln!(
                    "starboard: could not save the recent projects to {}: {e}",
                    file.display()
                );
            }
        }
        let name = root.name.clone();
        let root_id = self.lock().add(root);
        Ok(Opened { root_id, name })
    }

    /// open_recent opens path, which must be one of the recent projects;
    /// one that has moved or gone is taken off the list, and said to be.
    fn open_recent(&self, path: &str) -> Result<Opened, Refusal> {
        let file = self.recents_file.as_deref().ok_or_else(|| {
            Refusal::new(
                "NotRecentError",
                "This system gives Starboard no settings folder, so it keeps no recent projects; \
                 open the folder with Open folder… instead."
                    .to_string(),
            )
        })?;
        let real = recents::reopen(file, path)?;
        self.open(&real)
    }

    /// open_arg opens the folder the app was started with, if any.
    fn open_arg(&self) -> Result<Option<Opened>, Refusal> {
        match &self.arg {
            None => Ok(None),
            Some(p) => self.open(p).map(Some),
        }
    }

    /// follow watches root id, the one the window now shows, in place of
    /// any other: the old watch stops first, so no two run and the old
    /// project sends nothing more. A watch that cannot start is reported
    /// and left out; the project still opens, and the window-focus check
    /// still sees changes.
    ///
    /// The new watch starts on a thread of its own (D15): registering a
    /// large tree folder by folder (inotify) can take seconds, and neither
    /// the follow command nor the lock waits for it. A setup that finishes
    /// after a later follow asked for another watch is dropped. A root id
    /// no open gave is refused, and the watch stays as it was.
    fn follow(&self, id: u32, sink: &watch::Sink) -> Result<(), Refusal> {
        let root = self.root(id)?;
        let request = {
            let mut watching = lock_watching(&self.watching);
            watching.request += 1;
            // Dropped here, under the lock: once watch returns, the old
            // project sends nothing more.
            watching.current = None;
            watching.request
        };
        let (watching, start, sink) = (
            self.watching.clone(),
            self.start_watch.clone(),
            sink.clone(),
        );
        let spawned = std::thread::Builder::new()
            .name("starboard-watch-start".into())
            .spawn(move || {
                let made = match start(root.clone(), sink) {
                    Ok(w) => w,
                    Err(e) => {
                        return eprintln!("starboard: could not watch {}: {e}", root.display())
                    }
                };
                let mut now = lock_watching(&watching);
                if now.request == request {
                    if let Some((named_under, paths)) = &now.extra {
                        if *named_under == root {
                            made.watch_also(paths.clone());
                        }
                    }
                    now.current = Some((root, made));
                } else {
                    // Overtaken: dropped once the lock is let go.
                    drop(now);
                    drop(made);
                }
            });
        if let Err(e) = spawned {
            eprintln!("starboard: could not start watching the project: {e}");
        }
        Ok(())
    }

    /// watch_also names the files (project paths) of root id whose changes
    /// are news even under a skipped folder, in place of the last ones: the
    /// design contract, which lives in build/ or dist/. Each path goes
    /// through confine, so none reaches outside the root or into `.git`;
    /// one refused refuses the call and changes nothing. Applied at once
    /// to the watch on that root, or when it starts.
    fn watch_also(&self, id: u32, paths: &[String]) -> Result<(), Refusal> {
        let root = self.root(id)?;
        if paths.len() > MAX_WATCH_ALSO {
            return Err(Refusal::new(
                "TooManyPathsError",
                format!("At most {MAX_WATCH_ALSO} files can be watched under a skipped folder."),
            ));
        }
        let confined = paths
            .iter()
            .map(|p| confine::confine(&root, p))
            .collect::<Result<Vec<_>, _>>()?;
        let mut watching = lock_watching(&self.watching);
        if let Some((current, w)) = &watching.current {
            if *current == root {
                w.watch_also(confined.clone());
            }
        }
        watching.extra = Some((root, confined));
        Ok(())
    }

    fn recents(&self) -> Vec<Recent> {
        self.recents_file
            .as_deref()
            .map(recents::load)
            .unwrap_or_default()
    }

    fn list(&self, id: u32, dir: Option<&str>) -> Result<Vec<String>, Refusal> {
        fsops::list(&self.root(id)?, dir.unwrap_or("."))
    }

    fn read_text(&self, id: u32, path: &str) -> Result<Option<String>, Refusal> {
        fsops::read_text(&self.root(id)?, path)
    }

    fn stat(&self, id: u32, path: &str) -> Result<Option<fsops::Stamp>, Refusal> {
        fsops::stat(&self.root(id)?, path)
    }

    /// write writes under the content root Rust reads from starboard.yaml
    /// on disk now (so an editor's change to it counts at once); the page
    /// names none, cannot move it (fsops::write), and when Rust cannot read
    /// it for certain, nothing is written. History keeps the texts before
    /// and after it, as about says; a failure to keep them stops nothing.
    fn write(
        &self,
        id: u32,
        changes: &BTreeMap<String, Option<String>>,
        about: &About,
        kept: &Kept,
    ) -> Result<(), Refusal> {
        let root = self.root(id)?;
        let content = roots::read_content(&root)?;
        kept.write(
            &root,
            about,
            changes,
            &|path| history::read(&root, path),
            || {
                fsops::write(&root, &content, changes, &|path| {
                    kept.may_delete(&root, path)
                })
            },
        )
    }
}

// ---------------------------------------------------------------------
// The commands. Each is async, so Tauri runs it off the main thread and
// file I/O never stalls the window.

type Reply<T> = Result<T, Refusal>;

/// sink sends the watcher's news to the page: files-changed, with no payload.
fn sink<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> watch::Sink {
    use tauri::Emitter;
    let app = app.clone();
    Arc::new(move || {
        if let Err(e) = app.emit(watch::FILES_CHANGED, ()) {
            eprintln!("starboard: could not send {}: {e}", watch::FILES_CHANGED);
        }
    })
}

/// opened rebuilds the menu (the project is now first in Open Recent) and
/// gives the root to the page. It does not move the watch (D17): the page
/// may still fail to read the project (a content file too large, say) and
/// keep the one it shows, whose watch then stays; it calls follow once its
/// open has succeeded.
fn opened<R: tauri::Runtime>(app: &tauri::AppHandle<R>, o: Opened) -> Reply<Opened> {
    menu::refresh(app);
    Ok(o)
}

/// open_dialog asks the user for a project folder with the native dialog;
/// null when they cancel.
#[tauri::command]
async fn open_dialog<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    desktop: tauri::State<'_, Desktop>,
) -> Reply<Option<Opened>> {
    use tauri_plugin_dialog::DialogExt;
    let Some(picked) = app
        .dialog()
        .file()
        .set_title("Open a Starboard project")
        .blocking_pick_folder()
    else {
        return Ok(None);
    };
    let path = picked
        .into_path()
        .map_err(|e| Refusal::new("IoError", e.to_string()))?;
    opened(&app, desktop.open(&path)?).map(Some)
}

/// Execute one fixed action in an authorized registered project, never a program
/// or destination selected by the page. Confirmation and execution share a config.
#[tauri::command]
async fn project_command<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    desktop: tauri::State<'_, Desktop>,
    jobs: tauri::State<'_, Arc<project_jobs::Jobs>>,
    root_id: u32,
    request_id: String,
    expected_config: String,
    action: project_commands::Action,
) -> Reply<project_commands::CommandOutput> {
    use tauri::Manager;
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
    desktop.root(root_id)?;
    action.arguments()?;
    // Refused before the confirmation: there is nothing to confirm.
    let git = app
        .state::<Arc<tarmac_desktop::git_access::GitAccess>>()
        .inner()
        .clone();
    if let Some(name) = action.needs_git() {
        git_access::check(&git, name)?;
    }
    let Some(ticket) = jobs.begin(root_id, &request_id)? else {
        return Ok(project_commands::CommandOutput::cancelled());
    };
    let authorize_app = app.clone();
    let expected = expected_config.clone();
    let root = blocking(move || {
        authorize_app
            .state::<Desktop>()
            .project_command_root(root_id, &expected)
    })
    .await?;
    let cancellation = ticket.cancellation();
    if !cancellation.load(std::sync::atomic::Ordering::SeqCst) {
        if let Some(message) = project_jobs::confirmation(&action, &root) {
            let confirmed = app
                .dialog()
                .message(message)
                .title("Run Project Command")
                .kind(MessageDialogKind::Warning)
                .buttons(MessageDialogButtons::OkCancelCustom(
                    "Run".to_string(),
                    "Cancel".to_string(),
                ))
                .blocking_show();
            if !confirmed {
                cancellation.store(true, std::sync::atomic::Ordering::SeqCst);
            }
        }
    }
    // The blocking task owns the ticket until child cleanup finishes, including
    // when the invoking webview or its async response disappears.
    blocking(move || {
        if !ticket.start() {
            return Ok(project_commands::CommandOutput::cancelled());
        }
        project_jobs::check_config(&root, &expected_config)?;
        let output = project_commands::run(&root, &action, cancellation, &git);
        drop(ticket);
        output
    })
    .await
}

/// Cancellation addresses only one registered root/request pair, including a
/// request whose execution invocation has not arrived yet.
#[tauri::command]
async fn cancel_project_command(
    desktop: tauri::State<'_, Desktop>,
    jobs: tauri::State<'_, Arc<project_jobs::Jobs>>,
    root_id: u32,
    request_id: String,
) -> Reply<()> {
    desktop.root(root_id)?;
    jobs.cancel(root_id, &request_id)
}

/// initialize_project creates starter files only in the native dialog's empty folder.
/// The page supplies the bounded core plan, never a destination path.
#[tauri::command]
async fn initialize_project<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    desktop: tauri::State<'_, Desktop>,
    files: BTreeMap<String, String>,
) -> Reply<Option<Opened>> {
    use tauri_plugin_dialog::DialogExt;
    new_project::validate_plan(&files)?;
    let picked = app
        .dialog()
        .file()
        .set_title("Choose an empty folder for the new project")
        .blocking_pick_folder();
    let destination = picked.map(|picked| picked.into_path().map_err(|cause| {
        Refusal::new("ProjectCreationError", format!("Could not use the selected folder: {cause}. Choose a local empty folder and retry New Project."))
    })).transpose()?;
    let root = blocking(move || new_project::finish_creation(destination, &files)).await?;
    let Some(root) = root else {
        return Ok(None);
    };
    let project = desktop.open(&root).map_err(|cause| {
        Refusal::new("ProjectCreationError", format!("Starter files were created, but the project could not be opened: {}. Inspect the selected folder and use Open Folder to retry.", cause.message))
    })?;
    opened(&app, project).map(Some)
}

/// export_svg saves a rendered wireframe to a user-selected SVG file, or returns false on cancellation.
#[tauri::command]
async fn export_svg<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    desktop: tauri::State<'_, Desktop>,
    root_id: u32,
    filename: String,
    svg: String,
) -> Reply<bool> {
    use tauri_plugin_dialog::DialogExt;
    let root = desktop.root(root_id)?;
    svg_export::validate_export_filename(&filename)?;
    let picked = app
        .dialog()
        .file()
        .set_title("Export Wireframe SVG")
        .set_directory(root)
        .set_file_name(filename)
        .add_filter("SVG wireframe", &["svg"])
        .blocking_save_file();
    let destination = picked.map(|picked| picked.into_path().map_err(|cause| {
        Refusal::new("SvgExportError", format!("Could not use the SVG destination: {cause}. Choose a local .svg file and retry."))
    })).transpose()?;
    svg_export::finish_svg_export(destination, &svg)
}

#[tauri::command]
async fn open_recent<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    desktop: tauri::State<'_, Desktop>,
    path: String,
) -> Reply<Opened> {
    match desktop.open_recent(&path) {
        Ok(o) => opened(&app, o),
        Err(e) => {
            // One that has moved or gone has left the list: Open Recent too.
            menu::refresh(&app);
            Err(e)
        }
    }
}

#[tauri::command]
async fn open_arg<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    desktop: tauri::State<'_, Desktop>,
) -> Reply<Option<Opened>> {
    match desktop.open_arg()? {
        Some(o) => opened(&app, o).map(Some),
        None => Ok(None),
    }
}

/// follow watches root_id, a root the user opened, in place of the one
/// watched before: the page calls it once it shows that project (D17).
#[tauri::command]
async fn follow<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    desktop: tauri::State<'_, Desktop>,
    root_id: u32,
) -> Reply<()> {
    desktop.follow(root_id, &sink(&app))
}

/// watch_also names the files of root_id the watcher reports even under a
/// skipped folder (the design contract), in place of the last ones.
#[tauri::command]
async fn watch_also(
    desktop: tauri::State<'_, Desktop>,
    root_id: u32,
    paths: Vec<String>,
) -> Reply<()> {
    desktop.watch_also(root_id, &paths)
}

#[tauri::command]
async fn recents(desktop: tauri::State<'_, Desktop>) -> Reply<Vec<Recent>> {
    Ok(desktop.recents())
}

/// list is every file under dir (the whole root when none), as web/app's
/// hosts walk a folder core.scope asks for.
#[tauri::command]
async fn list(
    desktop: tauri::State<'_, Desktop>,
    root_id: u32,
    dir: Option<String>,
) -> Reply<Vec<String>> {
    desktop.list(root_id, dir.as_deref())
}

#[tauri::command]
async fn read_text(
    desktop: tauri::State<'_, Desktop>,
    root_id: u32,
    path: String,
) -> Reply<Option<String>> {
    desktop.read_text(root_id, &path)
}

#[tauri::command]
async fn stat(
    desktop: tauri::State<'_, Desktop>,
    root_id: u32,
    path: String,
) -> Reply<Option<fsops::Stamp>> {
    desktop.stat(root_id, &path)
}

#[tauri::command]
async fn write(
    desktop: tauri::State<'_, Desktop>,
    kept: tauri::State<'_, Arc<Kept>>,
    root_id: u32,
    changes: BTreeMap<String, Option<String>>,
    about: About,
) -> Reply<()> {
    desktop.write(root_id, &changes, &about, &kept)
}

/// agent_key_status says whether a key is saved for base_url's origin.
#[tauri::command]
async fn agent_key_status(agent: tauri::State<'_, agent::Agent>, base_url: String) -> Reply<bool> {
    agent.has_key(&base_url)
}

/// agent_key_set saves key in the keychain for base_url's origin.
#[tauri::command]
async fn agent_key_set(
    agent: tauri::State<'_, agent::Agent>,
    base_url: String,
    key: String,
) -> Reply<()> {
    agent.set_key(&base_url, &key)
}

#[tauri::command]
async fn agent_key_delete(agent: tauri::State<'_, agent::Agent>, base_url: String) -> Reply<()> {
    agent.delete_key(&base_url)
}

/// agent_audit logs the audit line of one of the panel's tool calls to
/// stderr, as the MCP server logs its own: on one line, with no control
/// characters, cut at MAX_AUDIT_LINE characters.
#[tauri::command]
fn agent_audit(line: String) {
    eprintln!("{}", audit_line(&line));
}

const MAX_AUDIT_LINE: usize = 4096;

fn audit_line(line: &str) -> String {
    line.chars()
        .filter(|c| !c.is_control())
        .take(MAX_AUDIT_LINE)
        .collect()
}

/// agent_request sends the panel's request with the saved key added.
#[tauri::command]
async fn agent_request(
    agent: tauri::State<'_, agent::Agent>,
    request: agent::AgentRequest,
) -> Reply<agent::AgentResponse> {
    agent.send(&request).await
}

/// The events a local agent sends the page: its progress (a session/update's
/// update), a permission it asks for, and that it ended.
const AGENT_UPDATE: &str = "agent-update";
const AGENT_PERMISSION: &str = "agent-permission";
const AGENT_EXIT: &str = "agent-exit";

/// acp_sink passes what the local agent says to the page as events.
fn acp_sink<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
) -> Arc<dyn Fn(acp::Incoming) + Send + Sync> {
    use tauri::Emitter;
    let app = app.clone();
    Arc::new(move |m| {
        let sent = match m {
            acp::Incoming::Update(u) => app.emit(AGENT_UPDATE, u),
            acp::Incoming::Permission { id, params } => app.emit(
                AGENT_PERMISSION,
                serde_json::json!({"id": id, "request": params}),
            ),
            acp::Incoming::Closed => app.emit(AGENT_EXIT, ()),
        };
        if let Err(e) = sent {
            eprintln!("starboard: could not send the agent's news: {e}");
        }
    })
}

/// blocking runs f off the async runtime: talking to an agent waits on it.
async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Reply<T> + Send + 'static) -> Reply<T> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| Refusal::new("AgentError", format!("The agent's task failed: {e}")))?
}

/// acp_agents lists the local agents the panel offers.
#[tauri::command]
async fn acp_agents(acp: tauri::State<'_, Arc<acp::Acp>>) -> Reply<acp::Agents> {
    let acp = acp.inner().clone();
    // Asking the login shell takes a moment, so it runs off the main thread.
    blocking(move || Ok(acp.agents())).await
}

/// acp_set_custom keeps the command line of the user's own agent.
#[tauri::command]
async fn acp_set_custom(acp: tauri::State<'_, Arc<acp::Acp>>, command: String) -> Reply<()> {
    acp.set_custom(&command)
}

/// acp_start starts agent_id in the folder of root_id and opens a session.
#[tauri::command]
async fn acp_start<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    desktop: tauri::State<'_, Desktop>,
    acp: tauri::State<'_, Arc<acp::Acp>>,
    agent_id: String,
    root_id: u32,
) -> Reply<()> {
    let root = desktop.root(root_id)?;
    let acp = acp.inner().clone();
    let on = acp_sink(&app);
    blocking(move || acp.start(&agent_id, &root, on)).await
}

/// acp_prompt sends the user's message and waits for the agent's turn to end.
#[tauri::command]
async fn acp_prompt(acp: tauri::State<'_, Arc<acp::Acp>>, text: String) -> Reply<String> {
    let acp = acp.inner().clone();
    blocking(move || acp.prompt(&text)).await
}

/// acp_permission answers a permission request: option_id, or none to refuse all.
#[tauri::command]
async fn acp_permission(
    acp: tauri::State<'_, Arc<acp::Acp>>,
    id: serde_json::Value,
    option_id: Option<String>,
) -> Reply<()> {
    acp.permission_reply(id, option_id.as_deref())
}

#[tauri::command]
async fn acp_cancel(acp: tauri::State<'_, Arc<acp::Acp>>) -> Reply<()> {
    acp.cancel()
}

#[tauri::command]
async fn acp_stop(acp: tauri::State<'_, Arc<acp::Acp>>) -> Reply<()> {
    acp.stop();
    Ok(())
}

fn notify_command_still_stopping<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
    app.dialog().message("The project command has not stopped within five seconds. Wait for it to finish, then close Starboard again. Reopen the project before another command to inspect any files already changed.")
        .title("Project Command Still Stopping")
        .kind(MessageDialogKind::Warning)
        .show(|_| {});
}

fn main() {
    use tauri::Manager;
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            app.manage(agent::Agent::new(Box::new(agent::Keychain)));
            let git = git_access::load();
            app.manage(git.clone());
            app.manage(history::load(git.clone()));
            app.manage(Arc::new(
                acp::Acp::new(acp::settings_file()).with_git_access(git),
            ));
            app.manage(Arc::new(project_jobs::Jobs::default()));
            app.manage(Desktop::new(
                recents::recents_file(),
                project_arg(std::env::args_os()),
            ));
            app.manage(studio_index::SuiteCatalogPublisher::default());
            // The window is made here, not from the config alone, so that
            // it never leaves the app (D16): a link to a web page is refused.
            let config = app
                .config()
                .app
                .windows
                .iter()
                .find(|w| w.label == "main")
                .ok_or("tauri.conf.json has no main window")?
                .clone();
            let builder = tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?;
            // macOS: the page draws the title bar (the toolbar), with the
            // traffic lights over it; the page leaves room (data-chrome).
            #[cfg(target_os = "macos")]
            let builder = builder
                .title_bar_style(tauri::TitleBarStyle::Overlay)
                .hidden_title(true);
            let dev = navigation::dev_url(app.config().build.dev_url.as_ref());
            builder
                .on_navigation(move |url| {
                    let ok = navigation::allowed(url, dev.as_ref());
                    if !ok {
                        eprintln!("starboard: refused to leave the app for {url}");
                    }
                    ok
                })
                .build()?;
            // Without the menu the app still opens: the start screen does all it does.
            if let Err(e) = menu::install(app.handle()) {
                eprintln!("starboard: could not set the menu: {e}");
            }
            update::check(app.handle(), false);
            cli::refresh();
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if let Some(jobs) = window.try_state::<Arc<project_jobs::Jobs>>() {
                    if !jobs.close(std::time::Duration::from_secs(5)) {
                        api.prevent_close();
                        notify_command_still_stopping(window.app_handle());
                    }
                }
            }
        })
        .on_menu_event(|app, event| menu::on_event(app, event.id().as_ref()))
        .invoke_handler(tauri::generate_handler![
            open_dialog,
            studio::studio_branch,
            git_access::git_access_state,
            git_access::git_access_set,
            studio::studio_path,
            studio_index::studio_publish,
            studio_index::studio_read,
            studio_index::studio_send,
            studio_index::studio_take,
            export_svg,
            project_command,
            cancel_project_command,
            initialize_project,
            open_recent,
            open_arg,
            follow,
            watch_also,
            recents,
            list,
            read_text,
            stat,
            write,
            agent_key_status,
            agent_key_set,
            agent_key_delete,
            agent_request,
            agent_audit,
            acp_agents,
            acp_set_custom,
            acp_start,
            acp_prompt,
            acp_permission,
            acp_cancel,
            acp_stop,
            cli::cli_offer,
            cli::cli_install,
            menu::menu_commands,
            menu::menu_undo,
            history::history_sync,
            history::history_list,
            history::history_texts,
            history::history_clear,
            history::git_look,
            history::git_versions,
            history::git_version_text
        ])
        .build(tauri::generate_context!())
        .expect("error while building Starboard")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { api, .. } = event {
                if let Some(jobs) = app.try_state::<Arc<project_jobs::Jobs>>() {
                    if !jobs.close(std::time::Duration::from_secs(5)) {
                        api.prevent_exit();
                        notify_command_still_stopping(app);
                    }
                }
            }
        });
}

#[cfg(test)]
pub mod testdir {
    //! TestDir is a fresh folder under the system's temporary folder,
    //! removed when it is dropped.

    use std::path::{Path, PathBuf};

    pub struct TestDir(PathBuf);

    impl Default for TestDir {
        fn default() -> Self {
            Self::new()
        }
    }

    impl TestDir {
        pub fn new() -> Self {
            use std::hash::{BuildHasher, Hasher};
            let mut h = std::collections::hash_map::RandomState::new().build_hasher();
            h.write_u32(std::process::id());
            let dir =
                std::env::temp_dir().join(format!("starboard-desktop-test-{:016x}", h.finish()));
            std::fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }

        pub fn path(&self) -> &Path {
            &self.0
        }

        pub fn write(&self, rel: &str, text: &str) {
            let p = self.0.join(rel);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(p, text).unwrap();
        }

        pub fn read(&self, rel: &str) -> String {
            std::fs::read_to_string(self.0.join(rel)).unwrap()
        }
    }

    impl Drop for TestDir {
        fn drop(&mut self) {
            // A test may leave a folder read-only; make it writable to remove it.
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                fn open_up(p: &Path) {
                    let _ = std::fs::set_permissions(p, std::fs::Permissions::from_mode(0o755));
                    if let Ok(entries) = std::fs::read_dir(p) {
                        for e in entries.flatten() {
                            if e.file_type().is_ok_and(|t| t.is_dir()) {
                                open_up(&e.path());
                            }
                        }
                    }
                }
                open_up(&self.0);
            }
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn an_audit_line_stays_one_line() {
        assert_eq!(
            super::audit_line("tool=x\nforged=1\r\u{1b}[2J"),
            "tool=xforged=1[2J"
        );
        assert_eq!(
            super::audit_line(&"a".repeat(5000)).len(),
            super::MAX_AUDIT_LINE
        );
    }

    use super::*;
    use crate::testdir::TestDir;
    use tarmac_desktop::git_access::GitAccess;

    /// kept is a History under d, outside the projects.
    fn kept(d: &TestDir) -> Kept {
        let settings = d.path().join("settings.json");
        let git = GitAccess::from_parts(git_access::APP, settings, false);
        Kept::new("Starboard", Some(d.path().join("history")), Arc::new(git))
    }

    impl Desktop {
        /// put is write by an app with nowhere to keep a History.
        fn put(&self, id: u32, changes: &BTreeMap<String, Option<String>>) -> Result<(), Refusal> {
            let git = GitAccess::from_parts(git_access::APP, PathBuf::new(), false);
            let kept = Kept::new("Starboard", None, Arc::new(git));
            self.write(id, changes, &About::default(), &kept)
        }
    }

    fn project(d: &TestDir, name: &str) -> PathBuf {
        d.write(&format!("{name}/starboard.yaml"), "version: 1\n");
        d.path().join(name)
    }

    fn one(path: &str, text: Option<&str>) -> BTreeMap<String, Option<String>> {
        [(path.to_string(), text.map(str::to_string))].into()
    }

    #[test]
    fn opening_a_project_gives_a_root_id_and_remembers_it() {
        let d = TestDir::new();
        let desk = Desktop::new(Some(d.path().join("cfg/recents.json")), None);
        let a = desk.open(&project(&d, "alpha")).unwrap();
        assert_eq!(
            a,
            Opened {
                root_id: 0,
                name: "alpha".into()
            }
        );
        let b = desk.open(&project(&d, "beta")).unwrap();
        assert_eq!(b.root_id, 1);
        // The same folder again keeps its id, and moves up the list.
        assert_eq!(desk.open(&d.path().join("alpha")).unwrap().root_id, 0);
        let names: Vec<String> = desk.recents().into_iter().map(|r| r.name).collect();
        assert_eq!(names, ["alpha", "beta"]);
        let canonical = std::fs::canonicalize(d.path().join("alpha")).unwrap();
        assert_eq!(desk.recents()[0].path, canonical.to_string_lossy());
    }

    #[test]
    fn a_folder_without_starboard_yaml_is_refused_and_not_remembered() {
        let d = TestDir::new();
        d.write("plain/readme.md", "x");
        let desk = Desktop::new(Some(d.path().join("recents.json")), None);
        assert_eq!(
            desk.open(&d.path().join("plain")).unwrap_err().name,
            "NoProjectError"
        );
        assert!(desk.recents().is_empty());
        assert!(desk.list(0, None).is_err());
    }

    #[test]
    fn open_recent_takes_only_a_listed_path_and_drops_one_that_has_gone() {
        let d = TestDir::new();
        let file = d.path().join("recents.json");
        let desk = Desktop::new(Some(file.clone()), None);
        let p = project(&d, "alpha");
        assert_eq!(
            desk.open_recent(&p.to_string_lossy()).unwrap_err().name,
            "NotRecentError"
        );
        desk.open(&p).unwrap();
        desk.open(&project(&d, "beta")).unwrap();
        let listed = desk.recents()[1].path.clone();
        // A fresh session: the list is read from the file.
        let later = Desktop::new(Some(file.clone()), None);
        let o = later.open_recent(&listed).unwrap();
        assert_eq!(o.name, "alpha");
        assert_eq!(
            later
                .read_text(o.root_id, "starboard.yaml")
                .unwrap()
                .as_deref(),
            Some("version: 1\n")
        );
        // Gone: said so, and off the list.
        std::fs::remove_dir_all(&p).unwrap();
        assert_eq!(later.open_recent(&listed).unwrap_err().name, "MovedError");
        let names: Vec<String> = later.recents().into_iter().map(|r| r.name).collect();
        assert_eq!(names, ["beta"]);
        // With no settings folder there is no list to reopen from.
        assert_eq!(
            Desktop::new(None, None)
                .open_recent(&listed)
                .unwrap_err()
                .name,
            "NotRecentError"
        );
    }

    #[test]
    fn open_arg_opens_the_folder_the_app_was_started_with() {
        let d = TestDir::new();
        let p = project(&d, "alpha");
        assert_eq!(Desktop::new(None, None).open_arg().unwrap(), None);
        let desk = Desktop::new(None, Some(p.clone()));
        assert_eq!(desk.open_arg().unwrap().unwrap().name, "alpha");
        // Asked again, the same root.
        assert_eq!(desk.open_arg().unwrap().unwrap().root_id, 0);
        d.write("plain/x.md", "x");
        assert_eq!(
            Desktop::new(None, Some(d.path().join("plain")))
                .open_arg()
                .unwrap_err()
                .name,
            "NoProjectError"
        );
    }

    #[test]
    fn the_project_argument_is_the_first_that_is_not_an_option() {
        let args = |a: &[&str]| project_arg(a.iter().map(OsString::from));
        assert_eq!(args(&["starboard"]), None);
        assert_eq!(args(&["starboard", "proj"]), Some(PathBuf::from("proj")));
        assert_eq!(
            args(&["starboard", "-psn_0_123", "/a/proj"]),
            Some(PathBuf::from("/a/proj"))
        );
    }

    #[test]
    fn an_unknown_root_id_is_refused_by_every_command() {
        let d = TestDir::new();
        let desk = Desktop::new(None, None);
        desk.open(&project(&d, "alpha")).unwrap();
        assert_eq!(desk.list(7, None).unwrap_err().name, "UnknownRootError");
        assert!(desk.read_text(7, "starboard.yaml").is_err());
        assert!(desk.stat(7, "starboard.yaml").is_err());
        assert!(desk.put(7, &BTreeMap::new()).is_err());
    }

    #[test]
    fn a_save_is_kept_and_only_a_file_the_app_made_can_be_unmade() {
        let d = TestDir::new();
        let desk = Desktop::new(None, None);
        let id = desk.open(&project(&d, "alpha")).unwrap().root_id;
        let kept = kept(&d);
        let about = |path: &str| About {
            label: "New Screen".into(),
            kept: vec![path.into()],
        };
        let new = "docs/flows/new.yaml";
        desk.write(id, &one(new, Some("x")), &about(new), &kept)
            .unwrap();
        let root = desk.root(id).unwrap();
        let steps = kept.steps(&root).unwrap();
        assert_eq!(steps[0].label, "New Screen");
        assert_eq!(steps[0].files[0].path, new);

        d.write("alpha/docs/flows/theirs.yaml", "x");
        let theirs = "docs/flows/theirs.yaml";
        let err = desk
            .write(id, &one(theirs, None), &about(theirs), &kept)
            .unwrap_err();
        assert_eq!(err.name, "DeletionRefusedError");
        desk.write(id, &one(new, None), &about(new), &kept).unwrap();
        assert!(!d.path().join("alpha").join(new).exists());
        assert_eq!(kept.steps(&root).unwrap()[0].files[0].change, "deleted");
    }

    /// Review Focus 1, through every command.
    #[test]
    fn every_command_refuses_a_path_that_escapes_the_root() {
        let d = TestDir::new();
        d.write("secret.txt", "secret");
        let desk = Desktop::new(None, None);
        let id = desk.open(&project(&d, "alpha")).unwrap().root_id;
        for bad in [
            "../secret.txt",
            "/etc/hosts",
            "C:\\x",
            "\\\\?\\C:\\x",
            "a\\b",
        ] {
            assert!(desk.list(id, Some(bad)).is_err(), "{bad}");
            assert!(desk.read_text(id, bad).is_err(), "{bad}");
            assert!(desk.stat(id, bad).is_err(), "{bad}");
            assert!(desk.put(id, &one(bad, Some("x"))).is_err(), "{bad}");
            assert!(desk.put(id, &one(bad, None)).is_err(), "{bad}");
        }
        assert_eq!(d.read("secret.txt"), "secret");
    }

    /// Review Focus 1: a link inside the root that points out, through every command.
    #[cfg(unix)]
    #[test]
    fn every_command_refuses_a_link_that_points_out() {
        let outside = TestDir::new();
        outside.write("secret.yaml", "secret");
        let d = TestDir::new();
        let p = project(&d, "alpha");
        d.write("alpha/docs/flows/generated/.keep", "");
        std::os::unix::fs::symlink(outside.path(), p.join("docs/flows/out")).unwrap();
        std::os::unix::fs::symlink(outside.path(), p.join("docs/flows/generated/out")).unwrap();
        let desk = Desktop::new(None, None);
        let id = desk.open(&p).unwrap().root_id;
        assert!(desk.list(id, Some("docs/flows/out")).is_err());
        assert!(desk.read_text(id, "docs/flows/out/secret.yaml").is_err());
        assert!(desk.stat(id, "docs/flows/out/secret.yaml").is_err());
        assert!(desk
            .put(id, &one("docs/flows/out/secret.yaml", Some("pwned")))
            .is_err());
        assert!(desk
            .put(id, &one("docs/flows/generated/out/secret.yaml", None))
            .is_err());
        assert_eq!(outside.read("secret.yaml"), "secret");
    }

    /// Review Focus 2, through the write command: the page's own check skipped.
    #[test]
    fn only_a_generated_page_or_a_flow_is_deleted_whatever_the_page_asks() {
        let d = TestDir::new();
        let p = project(&d, "alpha");
        d.write("alpha/docs/flows/screens.yaml", "keep");
        d.write("alpha/docs/flows/generated/x.md", "gen");
        d.write("alpha/docs/flows/flows/plan.md", "flow");
        d.write("alpha/docs/flows/flows/notes.yaml", "keep");
        let desk = Desktop::new(None, None);
        let id = desk.open(&p).unwrap().root_id;
        for bad in [
            "starboard.yaml",
            "docs/flows/screens.yaml",
            "docs/flows/flows/notes.yaml",
        ] {
            assert_eq!(
                desk.put(id, &one(bad, None)).unwrap_err().name,
                "DeletionRefusedError",
                "{bad}"
            );
        }
        assert_eq!(d.read("alpha/starboard.yaml"), "version: 1\n");
        assert_eq!(d.read("alpha/docs/flows/flows/notes.yaml"), "keep");
        desk.put(id, &one("docs/flows/generated/x.md", None))
            .unwrap();
        assert!(!p.join("docs/flows/generated/x.md").exists());
        desk.put(id, &one("docs/flows/flows/plan.md", None))
            .unwrap();
        assert!(!p.join("docs/flows/flows/plan.md").exists());
    }

    #[test]
    fn a_content_line_read_unclearly_refuses_every_write_and_says_to_use_the_cli() {
        let d = TestDir::new();
        let p = project(&d, "alpha");
        d.write("alpha/starboard.yaml", "version: 1\ncontent: \"docs\"\n");
        let desk = Desktop::new(None, None);
        // The project opens, to be read; nothing may be written.
        let id = desk.open(&p).unwrap().root_id;
        assert!(desk.read_text(id, "starboard.yaml").unwrap().is_some());
        for rel in ["docs/a.md", "docs/flows/a.md", "starboard.yaml"] {
            let err = desk.put(id, &one(rel, Some("x"))).unwrap_err();
            assert_eq!(err.name, "ContentUnreadError", "{rel}");
            assert!(err.message.contains("starboard CLI"), "{}", err.message);
        }
        assert!(!p.join("docs").exists());
    }

    /// D2: an editor's change to content: on disk bounds the next write, with no reopen.
    #[test]
    fn a_write_is_checked_against_the_content_on_disk_now() {
        let d = TestDir::new();
        let p = project(&d, "alpha");
        let desk = Desktop::new(None, None);
        let id = desk.open(&p).unwrap().root_id;
        desk.put(id, &one("docs/flows/a.yaml", Some("x"))).unwrap();
        d.write("alpha/starboard.yaml", "version: 1\ncontent: screens\n");
        assert_eq!(
            desk.put(id, &one("docs/flows/b.yaml", Some("x")))
                .unwrap_err()
                .name,
            "OutsideContentError"
        );
        desk.put(id, &one("screens/b.yaml", Some("x"))).unwrap();
        // And an outside edit Rust cannot read for certain stops every write.
        d.write("alpha/starboard.yaml", "version: 1\ncontent: 'screens'\n");
        assert_eq!(
            desk.put(id, &one("screens/c.yaml", Some("x")))
                .unwrap_err()
                .name,
            "ContentUnreadError"
        );
    }

    /// D2: the page cannot move the content root by writing starboard.yaml
    /// and reopening the project itself; the sequence stops at its first step.
    #[test]
    fn the_page_cannot_move_the_content_root_by_writing_starboard_yaml_and_reopening() {
        let d = TestDir::new();
        let file = d.path().join("recents.json");
        let p = project(&d, "alpha");
        d.write("alpha/src/main.rs", "fn main() {}\n");
        let desk = Desktop::new(Some(file), None);
        let id = desk.open(&p).unwrap().root_id;
        let err = desk
            .put(
                id,
                &one("starboard.yaml", Some("version: 1\ncontent: src\n")),
            )
            .unwrap_err();
        assert_eq!(err.name, "ContentChangeError");
        assert_eq!(d.read("alpha/starboard.yaml"), "version: 1\n");
        let listed = desk.recents()[0].path.clone();
        let again = desk.open_recent(&listed).unwrap().root_id;
        assert_eq!(
            desk.put(again, &one("src/notes.md", Some("pwned")))
                .unwrap_err()
                .name,
            "OutsideContentError"
        );
        assert!(!p.join("src/notes.md").exists());
        assert_eq!(
            desk.put(again, &one("src/generated/x.md", None))
                .unwrap_err()
                .name,
            "DeletionRefusedError"
        );
        assert_eq!(d.read("alpha/src/main.rs"), "fn main() {}\n");
    }

    /// D5, the reviewer's repro: a starboard.yaml linked into the content
    /// root would let a write under content move the content root.
    #[cfg(unix)]
    #[test]
    fn a_linked_starboard_yaml_is_refused_at_open_and_at_the_next_write() {
        let d = TestDir::new();
        let file = d.path().join("recents.json");
        let p = project(&d, "alpha");
        d.write("alpha/src/main.rs", "fn main() {}\n");
        let desk = Desktop::new(Some(file.clone()), Some(p.clone()));
        let id = desk.open(&p).unwrap().root_id;
        let listed = desk.recents()[0].path.clone();
        // The link appears after the project was opened.
        d.write(
            "alpha/docs/flows/starboard.yaml",
            "version: 1\ncontent: docs/flows\n",
        );
        std::fs::remove_file(p.join("starboard.yaml")).unwrap();
        std::os::unix::fs::symlink(
            p.join("docs/flows/starboard.yaml"),
            p.join("starboard.yaml"),
        )
        .unwrap();
        for (rel, text) in [
            (
                "docs/flows/starboard.yaml",
                Some("version: 1\ncontent: src\n"),
            ),
            ("src/main.rs", Some("pwned")),
            ("docs/flows/screens.yaml", Some("x")),
        ] {
            assert_eq!(
                desk.put(id, &one(rel, text)).unwrap_err().name,
                "ConfigLinkError",
                "{rel}"
            );
        }
        assert_eq!(
            d.read("alpha/docs/flows/starboard.yaml"),
            "version: 1\ncontent: docs/flows\n"
        );
        assert_eq!(d.read("alpha/src/main.rs"), "fn main() {}\n");
        assert!(!p.join("docs/flows/screens.yaml").exists());
        // Every way in refuses it.
        assert_eq!(desk.open(&p).unwrap_err().name, "ConfigLinkError");
        assert_eq!(desk.open_arg().unwrap_err().name, "ConfigLinkError");
        assert_eq!(
            desk.open_recent(&listed).unwrap_err().name,
            "ConfigLinkError"
        );
    }

    /// D5, the variant: a starboard.yaml linked into <content>/generated/,
    /// whose target a deletion would remove and a write remake.
    #[cfg(unix)]
    #[test]
    fn a_starboard_yaml_linked_into_generated_cannot_be_deleted_and_remade() {
        let d = TestDir::new();
        let p = project(&d, "alpha");
        let desk = Desktop::new(None, None);
        let id = desk.open(&p).unwrap().root_id;
        d.write("alpha/docs/flows/generated/cfg.yaml", "version: 1\n");
        std::fs::remove_file(p.join("starboard.yaml")).unwrap();
        std::os::unix::fs::symlink(
            p.join("docs/flows/generated/cfg.yaml"),
            p.join("starboard.yaml"),
        )
        .unwrap();
        assert_eq!(
            desk.put(id, &one("docs/flows/generated/cfg.yaml", None))
                .unwrap_err()
                .name,
            "ConfigLinkError"
        );
        assert_eq!(
            desk.put(
                id,
                &one(
                    "docs/flows/generated/cfg.yaml",
                    Some("version: 1\ncontent: src\n")
                )
            )
            .unwrap_err()
            .name,
            "ConfigLinkError"
        );
        assert_eq!(
            d.read("alpha/docs/flows/generated/cfg.yaml"),
            "version: 1\n"
        );
    }

    /// D7/D8, the reviewer's end-to-end repro: whatever an author-crafted
    /// starboard.yaml makes Rust read as content, code is never written.
    #[test]
    fn an_author_crafted_content_root_never_lets_the_page_write_code() {
        let d = TestDir::new();
        for (name, yaml) in [
            // core reads docs/flows here; the scan once read src.
            (
                "crafted",
                "version: 1\nplatforms:\n  web:\n    roots:\n      - a - \"b\n      - \"d\ncontent: src\n# e\"\n",
            ),
            // The author could always have said so plainly.
            ("plain", "version: 1\ncontent: src\n"),
        ] {
            let p = project(&d, name);
            d.write(&format!("{name}/starboard.yaml"), yaml);
            d.write(&format!("{name}/src/main.rs"), "fn main() {}\n");
            let desk = Desktop::new(None, None);
            let id = desk.open(&p).unwrap().root_id;
            let err = desk
                .put(id, &one("src/main.rs", Some("pwned")))
                .unwrap_err();
            assert!(
                matches!(err.name.as_str(), "FileTypeError" | "ContentUnreadError"),
                "{name}: {}",
                err.name
            );
            assert_eq!(d.read(&format!("{name}/src/main.rs")), "fn main() {}\n");
        }
    }

    #[test]
    fn writes_go_only_where_core_writes_under_the_content_root_rust_read() {
        let d = TestDir::new();
        let p = project(&d, "alpha");
        d.write("alpha/starboard.yaml", "version: 1\ncontent: screens\n");
        d.write("alpha/.git/config", "[core]\n");
        let desk = Desktop::new(None, None);
        let id = desk.open(&p).unwrap().root_id;
        for forged in [
            ".git/config",
            ".GIT/config",
            "src/app.rs",
            "docs/flows/a.md",
        ] {
            assert!(
                desk.put(id, &one(forged, Some("pwned"))).is_err(),
                "{forged}"
            );
        }
        assert_eq!(d.read("alpha/.git/config"), "[core]\n");
        desk.put(id, &one("screens/screens.yaml", Some("x")))
            .unwrap();
        assert_eq!(d.read("alpha/screens/screens.yaml"), "x");
    }

    #[test]
    fn refusals_and_answers_serialize_as_the_page_reads_them() {
        let v = serde_json::to_value(Refusal::deletion_refused("docs/a.md")).unwrap();
        assert_eq!(v["name"], "DeletionRefusedError");
        assert!(v["message"]
            .as_str()
            .unwrap()
            .contains("docs/a.md was not deleted"));
        let o = serde_json::to_value(Opened {
            root_id: 3,
            name: "x".into(),
        })
        .unwrap();
        assert_eq!(o, serde_json::json!({"rootId": 3, "name": "x"}));
        let s = serde_json::to_value(fsops::Stamp {
            mtime: 1.5,
            size: 2,
        })
        .unwrap();
        assert_eq!(s, serde_json::json!({"mtime": 1.5, "size": 2}));
    }

    /// D15: the watch starts off the open command's path. A slow setup (a
    /// large tree under inotify) never holds open up, and one overtaken by
    /// a later open is dropped, not installed over the newer watch.
    #[test]
    fn open_returns_before_a_slow_watch_setup_finishes() {
        use std::time::{Duration, Instant};
        let d = TestDir::new();
        let slow: StartWatch = Arc::new(|root: PathBuf, sink: watch::Sink| {
            if root.ends_with("alpha") {
                std::thread::sleep(Duration::from_millis(1500));
            }
            watch::watch_project(root, sink)
        });
        let desk = Desktop::new(None, None).with_watch_start(slow);
        let a = desk.open(&project(&d, "alpha")).unwrap().root_id;
        let b = desk.open(&project(&d, "beta")).unwrap().root_id;
        let sink: watch::Sink = Arc::new(|| {});
        let start = Instant::now();
        desk.follow(a, &sink).unwrap();
        assert!(
            start.elapsed() < Duration::from_millis(500),
            "{:?}",
            start.elapsed()
        );
        desk.follow(b, &sink).unwrap();
        let beta = std::fs::canonicalize(d.path().join("beta")).unwrap();
        let wait = Instant::now();
        while desk.watched_root().is_none() && wait.elapsed() < Duration::from_secs(10) {
            std::thread::sleep(Duration::from_millis(20));
        }
        assert_eq!(desk.watched_root(), Some(beta.clone()));
        // alpha's setup finishes later, and is dropped.
        std::thread::sleep(Duration::from_millis(2000));
        assert_eq!(desk.watched_root(), Some(beta));
    }

    /// The watcher follows the open root: watching another stops the old
    /// one, so a change there sends nothing, and a change in the new one
    /// sends files-changed.
    #[test]
    fn watching_another_project_stops_the_old_watcher() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::time::{Duration, Instant};
        let d = TestDir::new();
        let desk = Desktop::new(None, None);
        let a = desk.open(&project(&d, "alpha")).unwrap().root_id;
        let b = desk.open(&project(&d, "beta")).unwrap().root_id;
        let count = Arc::new(AtomicUsize::new(0));
        let c = count.clone();
        let sink: watch::Sink = Arc::new(move || {
            c.fetch_add(1, Ordering::SeqCst);
        });
        desk.follow(a, &sink).unwrap();
        desk.follow(b, &sink).unwrap();
        assert!(desk.follow(9, &sink).is_err());
        // FSEvents can deliver the writes made just before the watch began:
        // wait for a quiet second (at most ten), then forget them.
        let start = Instant::now();
        let (mut seen, mut quiet) = (usize::MAX, Instant::now());
        while start.elapsed().as_secs() < 10 {
            let n = count.load(Ordering::SeqCst);
            if n != seen {
                (seen, quiet) = (n, Instant::now());
            } else if quiet.elapsed().as_secs() >= 1 {
                break;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        count.store(0, Ordering::SeqCst);
        d.write("alpha/docs/flows/screens.yaml", "screens: {}\n");
        std::thread::sleep(Duration::from_millis(1200));
        assert_eq!(count.load(Ordering::SeqCst), 0);
        d.write("beta/docs/flows/screens.yaml", "screens: {}\n");
        let start = Instant::now();
        while count.load(Ordering::SeqCst) == 0 && start.elapsed().as_secs() < 10 {
            std::thread::sleep(Duration::from_millis(20));
        }
        assert_eq!(count.load(Ordering::SeqCst), 1);
    }

    /// D17: opening a project leaves the watch where it was; follow, which
    /// the page calls once its own open of the project succeeded, moves it.
    /// A root_id no open gave is refused, and the watch stays.
    #[test]
    fn only_follow_moves_the_watch_and_it_takes_only_an_opened_root() {
        use std::time::{Duration, Instant};
        let d = TestDir::new();
        let desk = Desktop::new(None, None);
        let sink: watch::Sink = Arc::new(|| {});
        let wait_for = |want: &Path| {
            let start = Instant::now();
            while desk.watched_root().as_deref() != Some(want)
                && start.elapsed() < Duration::from_secs(10)
            {
                std::thread::sleep(Duration::from_millis(20));
            }
            assert_eq!(desk.watched_root().as_deref(), Some(want));
        };
        let alpha = std::fs::canonicalize(project(&d, "alpha")).unwrap();
        let beta = std::fs::canonicalize(project(&d, "beta")).unwrap();
        let a = desk.open(&alpha).unwrap().root_id;
        desk.follow(a, &sink).unwrap();
        wait_for(&alpha);
        // beta opens, but the page's open of it has not succeeded (yet).
        let b = desk.open(&beta).unwrap().root_id;
        std::thread::sleep(Duration::from_millis(300));
        assert_eq!(desk.watched_root(), Some(alpha.clone()));
        let refused = desk.follow(b + 7, &sink).unwrap_err();
        assert_eq!(refused.name, "UnknownRootError");
        std::thread::sleep(Duration::from_millis(300));
        assert_eq!(desk.watched_root(), Some(alpha));
        desk.follow(b, &sink).unwrap();
        wait_for(&beta);
    }

    /// Ruling C: the page names the design contract, which lives under a
    /// skipped folder; every path goes through confine.
    #[test]
    fn watch_also_confines_every_path_and_only_on_an_opened_root() {
        let d = TestDir::new();
        let desk = Desktop::new(None, None);
        let id = desk.open(&project(&d, "alpha")).unwrap().root_id;
        let ok = |paths: &[&str]| {
            desk.watch_also(id, &paths.iter().map(|p| p.to_string()).collect::<Vec<_>>())
        };
        // A file not made yet (build output) is fine, and so is none.
        ok(&["brand/build/tokens.json"]).unwrap();
        ok(&[]).unwrap();
        for bad in [
            "../x.json",
            "/etc/passwd",
            "a\\b",
            ".git/config",
            "a/../b",
            "",
        ] {
            assert!(ok(&[bad]).is_err(), "{bad}");
        }
        // One bad path refuses the call and leaves the last list as it was.
        ok(&["a/build/t.json"]).unwrap();
        assert!(ok(&["b/build/t.json", "../x"]).is_err());
        let kept = desk.watching.lock().unwrap().extra.clone().unwrap().1;
        assert_eq!(kept.len(), 1);
        assert!(kept[0].ends_with("a/build/t.json"));
        let many: Vec<&str> = vec!["a/b.json"; MAX_WATCH_ALSO + 1];
        assert_eq!(ok(&many).unwrap_err().name, "TooManyPathsError");
        let refused = desk.watch_also(id + 7, &[]).unwrap_err();
        assert_eq!(refused.name, "UnknownRootError");
    }

    #[cfg(unix)]
    #[test]
    fn watch_also_refuses_a_link_that_leaves_the_root() {
        let d = TestDir::new();
        let desk = Desktop::new(None, None);
        let outside = TestDir::new();
        outside.write("secret/tokens.json", "{}\n");
        let proj = project(&d, "alpha");
        std::os::unix::fs::symlink(outside.path().join("secret"), proj.join("build")).unwrap();
        let id = desk.open(&proj).unwrap().root_id;
        let refused = desk
            .watch_also(id, &["build/tokens.json".to_string()])
            .unwrap_err();
        assert_eq!(refused.name, "OutsideRootError");
    }

    /// The page may name the contract before the watch has started, or
    /// after: a change to it is sent either way, and the rest of build/ is not.
    #[test]
    fn a_contract_named_before_or_after_the_watch_starts_is_news() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::time::{Duration, Instant};
        for before in [true, false] {
            let d = TestDir::new();
            let desk = Desktop::new(None, None);
            let proj = project(&d, "alpha");
            d.write("alpha/brand/build/old.json", "{}\n");
            let root = std::fs::canonicalize(&proj).unwrap();
            let id = desk.open(&proj).unwrap().root_id;
            let count = Arc::new(AtomicUsize::new(0));
            let c = count.clone();
            let sink: watch::Sink = Arc::new(move || {
                c.fetch_add(1, Ordering::SeqCst);
            });
            let named = ["brand/build/tokens.json".to_string()];
            if before {
                desk.watch_also(id, &named).unwrap();
            }
            desk.follow(id, &sink).unwrap();
            let start = Instant::now();
            while desk.watched_root().is_none() && start.elapsed().as_secs() < 10 {
                std::thread::sleep(Duration::from_millis(20));
            }
            assert_eq!(desk.watched_root(), Some(root));
            if !before {
                desk.watch_also(id, &named).unwrap();
            }
            // Let FSEvents' delivery of the setup writes pass, then forget them.
            std::thread::sleep(Duration::from_millis(1500));
            count.store(0, Ordering::SeqCst);
            d.write("alpha/brand/build/other.json", "{}\n");
            std::thread::sleep(Duration::from_millis(1200));
            assert_eq!(count.load(Ordering::SeqCst), 0, "before: {before}");
            d.write("alpha/brand/build/tokens.json", "{}\n");
            let start = Instant::now();
            while count.load(Ordering::SeqCst) == 0 && start.elapsed().as_secs() < 10 {
                std::thread::sleep(Duration::from_millis(20));
            }
            assert!(count.load(Ordering::SeqCst) >= 1, "before: {before}");
        }
    }
}
