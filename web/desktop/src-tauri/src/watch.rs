// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

//! watch follows the project the window has open, on `notify`, and says
//! when it changed: files-changed, with no payload, once things have been
//! quiet for DEBOUNCE (or MAX_WAIT has passed on a project that never goes
//! quiet). The page then runs the web app's own external-change check
//! (state.ts checkDisk), whose stamps decide whether anything changed: the
//! app's own writes have already updated them, so they reload nothing, and
//! this module need not tell them apart.
//!
//! The SKIPPED_DIRS (`.git`, dependencies and build output) are never news,
//! in every mode. Where the OS watches a tree as one (FSEvents,
//! ReadDirectoryChangesW) their events are filtered; where it watches folder
//! by folder (inotify, kqueue) they are never registered at all, and a
//! folder made or moved in later is registered when that is seen
//! (WatchMode). A folder's own modification is not news either (Windows
//! reports one on a folder whenever an entry is added or removed): what
//! changed in it comes as its own event. A change under a skipped folder to
//! a file the app has read shows on the next window focus, except the files
//! the page names (ProjectWatch::watch_also): the design contract usually
//! lives in build/ or dist/, and those are news, while the rest of the
//! folder is not.

use std::borrow::Cow;
use std::path::{Component, Path, PathBuf};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use notify::event::ModifyKind;
use notify::{EventKind, RecursiveMode, Watcher};

use crate::confine::is_git;

/// How long the project must be quiet before files-changed is emitted.
pub const DEBOUNCE: Duration = Duration::from_millis(200);

/// The longest files-changed waits on a project that never goes quiet.
pub const MAX_WAIT: Duration = Duration::from_secs(2);

/// The event the page is sent when the project changed on disk.
pub const FILES_CHANGED: &str = "files-changed";

/// Where the watcher's news goes: main.rs emits files-changed; tests count.
pub type Sink = Arc<dyn Fn() + Send + Sync>;

/// The folders never watched, besides `.git`: dependencies and build
/// output, which can be large (each would cost an inotify watch per folder)
/// and are never the project's own files.
pub const SKIPPED_DIRS: [&str; 7] = [
    "node_modules",
    "target",
    "dist",
    "build",
    "out",
    ".venv",
    "coverage",
];

/// is_skipped_dir reports whether a folder of this name is never watched:
/// `.git` (in any case, as confine::is_git) and the SKIPPED_DIRS.
pub fn is_skipped_dir(name: &str) -> bool {
    is_git(name) || SKIPPED_DIRS.contains(&name)
}

/// relative is path under root as its names, or None when it is not under root.
fn relative(root: &Path, path: &Path) -> Option<Vec<String>> {
    let rest = path.strip_prefix(root).ok()?;
    let mut names = Vec::new();
    for c in rest.components() {
        match c {
            Component::Normal(s) => names.push(s.to_string_lossy().into_owned()),
            _ => return None,
        }
    }
    Some(names)
}

/// is_news reports whether a change at path is the page's business: under
/// root, not the root itself, and in no skipped folder. A path outside root
/// (a watcher may name one by another spelling, /private/var for /var)
/// counts, unless it passes through a skipped folder.
pub fn is_news(root: &Path, path: &Path) -> bool {
    match relative(root, path) {
        Some(names) => !names.is_empty() && !names.iter().any(|n| is_skipped_dir(n)),
        None => !path
            .components()
            .any(|c| matches!(c, Component::Normal(s) if is_skipped_dir(&s.to_string_lossy()))),
    }
}

/// is_news_change reports whether an event of kind at path is news: is_news,
/// unless it is a folder's own modification (is_dir says which paths are
/// folders). ReadDirectoryChangesW reports one on a folder whenever an
/// entry is added to it or removed, a skipped folder's included (a build
/// making app/target modifies app), and inotify one on a folder's own
/// attributes; whatever changed in the folder comes as its own event. A
/// folder made, removed or renamed is news.
pub fn is_news_change(
    root: &Path,
    kind: &EventKind,
    path: &Path,
    is_dir: impl Fn(&Path) -> bool,
) -> bool {
    let own_modification =
        matches!(kind, EventKind::Modify(k) if !matches!(k, ModifyKind::Name(_)));
    is_news(root, path) && !(own_modification && is_dir(path))
}

/// is_extra reports whether path is one of the files the page asked to be
/// watched even under a skipped folder (extra, as confine resolved them
/// under the canonical root). Both sides are compared in their plain
/// spelling: on Windows the confined paths are verbatim (`\\?\C:\…`, as
/// canonicalize gives them), and an event may name the file without the
/// prefix (#49).
pub fn is_extra(extra: &[PathBuf], path: &Path) -> bool {
    let path = plain(path);
    extra.iter().any(|e| plain(e) == path)
}

/// holds reports whether dir is one of the extra files or a folder above
/// one, in either spelling (is_extra).
fn holds(extra: &[PathBuf], dir: &Path) -> bool {
    let dir = plain(dir);
    extra.iter().any(|e| plain(e).starts_with(&dir))
}

/// plain_spelling is a path as text without Windows' verbatim prefix:
/// `\\?\C:\x` is `C:\x` and `\\?\UNC\server\share\x` is
/// `\\server\share\x`, and a drive letter is upper case. Anything else
/// (a unix path, a `\\?\Volume{…}` path) is left as it is. Plain string
/// work, the same on every OS, so it is tested everywhere; no dependency.
pub fn plain_spelling(s: &str) -> Cow<'_, str> {
    if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        return Cow::Owned(format!(r"\\{rest}"));
    }
    let bare = match s.strip_prefix(r"\\?\") {
        Some(rest) if has_drive(rest) => rest,
        Some(_) => return Cow::Borrowed(s),
        None => s,
    };
    if bare.starts_with(|c: char| c.is_ascii_lowercase()) && has_drive(bare) {
        Cow::Owned(bare[..1].to_ascii_uppercase() + &bare[1..])
    } else if bare.len() != s.len() {
        Cow::Owned(bare.to_string())
    } else {
        Cow::Borrowed(s)
    }
}

/// has_drive reports whether s starts with a drive letter (`C:`).
fn has_drive(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() >= 2 && b[0].is_ascii_alphabetic() && b[1] == b':'
}

/// plain is path in its plain_spelling; a path that is not UTF-8 is
/// compared as it is.
fn plain(path: &Path) -> Cow<'_, Path> {
    match path.to_str().map(plain_spelling) {
        Some(Cow::Owned(s)) => Cow::Owned(PathBuf::from(s)),
        _ => Cow::Borrowed(path),
    }
}

/// is_folder reports whether path is a folder on disk, not following a link.
fn is_folder(path: &Path) -> bool {
    std::fs::symlink_metadata(path).is_ok_and(|m| m.is_dir())
}

/// is_confined_folder reports whether dir is a folder to watch: a folder
/// itself (not a link to one) whose real path, every link above it
/// resolved, is under root. Checked on every registration, the first and
/// each one after a create or rename event: a link made later (or a
/// folder above dir swapped for one since the event named it) must not
/// lead a watch out of the project (#44). root is canonical.
fn is_confined_folder(root: &Path, dir: &Path) -> bool {
    is_folder(dir)
        && std::fs::canonicalize(dir).is_ok_and(|real| plain(&real).starts_with(plain(root)))
}

/// watch_confined watches dir, without recursion, if it is_confined_folder,
/// and checks again once it is watched (the OS resolves the path itself,
/// so a link swapped in between is caught here and let go). It reports
/// whether dir is watched.
fn watch_confined(watcher: &mut notify::RecommendedWatcher, root: &Path, dir: &Path) -> bool {
    if !is_confined_folder(root, dir) {
        return false;
    }
    if let Err(e) = watcher.watch(dir, RecursiveMode::NonRecursive) {
        eprintln!("starboard: could not watch {}: {e}", dir.display());
        return false;
    }
    if !is_confined_folder(root, dir) {
        let _ = watcher.unwatch(dir);
        return false;
    }
    true
}

/// Debounce is the trailing debounce of the project's news: it fires once
/// DEBOUNCE has passed since the last news, or MAX_WAIT since the first
/// news it has not fired for, and not again without more.
#[derive(Debug, Default)]
pub struct Debounce {
    first: Option<Instant>,
    last: Option<Instant>,
}

impl Debounce {
    pub fn news(&mut self, now: Instant) {
        self.first.get_or_insert(now);
        self.last = Some(now);
    }

    /// wait is how long until it may fire, or None when nothing is pending.
    pub fn wait(&self, now: Instant) -> Option<Duration> {
        let (first, last) = (self.first?, self.last?);
        let quiet = DEBOUNCE.saturating_sub(now.saturating_duration_since(last));
        let most = MAX_WAIT.saturating_sub(now.saturating_duration_since(first));
        Some(quiet.min(most))
    }

    /// fire reports whether the quiet spell (or the longest wait) is over, and clears it if so.
    pub fn fire(&mut self, now: Instant) -> bool {
        if self.wait(now) == Some(Duration::ZERO) {
            *self = Self::default();
            return true;
        }
        false
    }
}

/// How the watcher registers the root.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WatchMode {
    /// One recursive watch, where the OS watches a tree as one (FSEvents,
    /// ReadDirectoryChangesW): the skipped folders' events are filtered.
    Recursive,
    /// A watch per folder, where the OS watches folder by folder (inotify,
    /// kqueue): the skipped folders are never registered, and a folder
    /// made later is registered when its creation is seen.
    PerFolder,
}

impl WatchMode {
    /// The mode for this OS.
    pub fn native() -> Self {
        if cfg!(any(target_os = "macos", windows)) {
            Self::Recursive
        } else {
            Self::PerFolder
        }
    }
}

/// watch_tree registers dir and every folder under it but the skipped
/// ones, each without recursion. A link is not followed, and no folder
/// whose real path is outside root is registered (watch_confined): confine
/// keeps every command inside the root, and a linked folder's changes show
/// on the next window focus.
fn watch_tree(watcher: &mut notify::RecommendedWatcher, root: &Path, dir: &Path) {
    if !watch_confined(watcher, root, dir) {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let is_dir = entry.file_type().is_ok_and(|t| t.is_dir());
        if is_dir && !is_skipped_dir(&entry.file_name().to_string_lossy()) {
            watch_tree(watcher, root, &entry.path());
        }
    }
}

/// register_new_folders watches each folder among paths made or moved in under root,
/// and those under it, unless it is (or is in) a skipped folder.
fn register_new_folders(
    watcher: &Mutex<notify::RecommendedWatcher>,
    root: &Path,
    paths: &[PathBuf],
) {
    for path in paths {
        let in_skipped =
            relative(root, path).is_none_or(|names| names.iter().any(|n| is_skipped_dir(n)));
        if !in_skipped {
            watch_tree(
                &mut watcher.lock().unwrap_or_else(|e| e.into_inner()),
                root,
                path,
            );
        }
    }
}

/// ProjectWatch watches an opened root until it is dropped. Dropping it
/// stops the watch: once drop returns, nothing more is sent, not even a
/// change that was still being debounced.
pub struct ProjectWatch {
    /// Set when the watch stops; the thread sends only while holding it unset.
    stopped: Arc<Mutex<bool>>,
    _watcher: Arc<Mutex<notify::RecommendedWatcher>>,
    /// The files named to be news under a skipped folder (watch_also).
    extra: Arc<Mutex<Extra>>,
    root: PathBuf,
    mode: WatchMode,
}

/// Extra is the files named to be news under a skipped folder, and (where
/// the OS watches folder by folder) the folders registered for them.
#[derive(Default)]
struct Extra {
    paths: Vec<PathBuf>,
    dirs: Vec<PathBuf>,
}

/// register_extra_dirs watches, for each path, every folder from the first
/// skipped one under root down to the nearest that exists, without
/// recursion: a folder deleted and made again (rm -rf build/brand, then a
/// build) is seen from the folder above it, which the tree's own watches do
/// not cover when that folder is itself skipped (build). Folders the tree
/// watches (outside every skipped folder) are left to it, and the walk
/// stays inside root and stops at a link, or at a folder whose real path
/// is not under root (is_confined_folder). It returns the folders it watches.
fn register_extra_dirs(
    watcher: &mut notify::RecommendedWatcher,
    root: &Path,
    paths: &[PathBuf],
) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    for path in paths {
        let mut above: Vec<&Path> = path
            .ancestors()
            .skip(1)
            .take_while(|a| a.starts_with(root) && *a != root)
            .collect();
        // From the one under root down; the root itself is always watched.
        above.reverse();
        for dir in above {
            // A link (or a folder whose real path has left the root) ends
            // the walk, checked again on every re-registration (#44).
            if !is_confined_folder(root, dir) {
                break;
            }
            let skipped =
                relative(root, dir).is_none_or(|names| names.iter().any(|n| is_skipped_dir(n)));
            if !skipped || dirs.iter().any(|d| d == dir) {
                continue;
            }
            if watch_confined(watcher, root, dir) {
                dirs.push(dir.to_path_buf());
            } else {
                break;
            }
        }
    }
    dirs
}

impl ProjectWatch {
    /// watch_also names the files whose changes are news even under a
    /// skipped folder (the design contract in build/), replacing the last
    /// list. Where the OS watches folder by folder, each file's folder is
    /// registered, without recursion, with each skipped folder above it, down
    /// to the nearest that exists; the watch thread registers the next one
    /// down as each is made.
    /// The paths are the ones `confine` gave: inside the root.
    pub fn watch_also(&self, paths: Vec<PathBuf>) {
        let mut extra = self.extra.lock().unwrap_or_else(|e| e.into_inner());
        if self.mode == WatchMode::PerFolder {
            let mut watcher = self._watcher.lock().unwrap_or_else(|e| e.into_inner());
            let dirs = register_extra_dirs(&mut watcher, &self.root, &paths);
            // Folders of the last list that the new one does not need, and
            // that the tree's own watches do not cover (inside a skipped
            // folder), are let go.
            for old in &extra.dirs {
                let skipped = relative(&self.root, old)
                    .is_none_or(|names| names.iter().any(|n| is_skipped_dir(n)));
                if skipped && !dirs.contains(old) {
                    let _ = watcher.unwatch(old);
                }
            }
            extra.dirs = dirs;
        }
        extra.paths = paths;
    }
}

impl Drop for ProjectWatch {
    fn drop(&mut self) {
        // Waits for a send in progress, so none starts after this.
        *self.stopped.lock().unwrap_or_else(|e| e.into_inner()) = true;
        // The watcher drops with self, which drops the channel's sender
        // and ends the thread.
    }
}

/// watch_project watches root, in the OS's own mode, sending to sink once
/// a change other than one in a skipped folder has been followed by
/// DEBOUNCE of quiet (or MAX_WAIT has passed).
pub fn watch_project(root: PathBuf, sink: Sink) -> notify::Result<ProjectWatch> {
    watch_project_in(WatchMode::native(), root, sink)
}

/// watch_project_in is watch_project in the mode given.
pub fn watch_project_in(
    mode: WatchMode,
    root: PathBuf,
    sink: Sink,
) -> notify::Result<ProjectWatch> {
    let (tx, rx) = mpsc::channel::<notify::Result<notify::Event>>();
    let mut watcher = notify::recommended_watcher(move |res| {
        // The receiver is gone only once the watch has stopped.
        let _ = tx.send(res);
    })?;
    match mode {
        WatchMode::Recursive => watcher.watch(&root, RecursiveMode::Recursive)?,
        WatchMode::PerFolder => {
            watcher.watch(&root, RecursiveMode::NonRecursive)?;
            watch_tree(&mut watcher, &root, &root);
        }
    }
    let watcher = Arc::new(Mutex::new(watcher));
    // The thread holds the watcher only weakly (to register new folders),
    // so dropping the ProjectWatch drops it.
    let weak = Arc::downgrade(&watcher);
    let stopped = Arc::new(Mutex::new(false));
    let thread_stopped = stopped.clone();
    let extra: Arc<Mutex<Extra>> = Arc::default();
    let root_for_struct = root.clone();
    let thread_extra = extra.clone();
    std::thread::Builder::new()
        .name("starboard-watch".into())
        .spawn(move || {
            let mut debounce = Debounce::default();
            loop {
                let wait = debounce
                    .wait(Instant::now())
                    .unwrap_or(Duration::from_secs(3600));
                match rx.recv_timeout(wait) {
                    Ok(Ok(event)) => {
                        if matches!(event.kind, EventKind::Access(_)) {
                            continue;
                        }
                        let named = thread_extra
                            .lock()
                            .unwrap_or_else(|e| e.into_inner())
                            .paths
                            .clone();
                        if event.paths.iter().any(|p| {
                            is_news_change(&root, &event.kind, p, is_folder) || is_extra(&named, p)
                        }) {
                            debounce.news(Instant::now());
                        }
                        // A folder made, or moved in (a rename's new name),
                        // is registered; a rename's old name is gone, and
                        // register_new_folders passes over it.
                        if mode == WatchMode::PerFolder
                            && matches!(
                                event.kind,
                                EventKind::Create(_) | EventKind::Modify(ModifyKind::Name(_))
                            )
                        {
                            if let Some(w) = weak.upgrade() {
                                register_new_folders(&w, &root, &event.paths);
                            }
                        }
                        // A folder above a named file made again: watch the
                        // next one down, and say so if the file is already there.
                        // (or renamed into place: a staged folder moved over it).
                        // A folder above it renamed or removed away takes the
                        // file with it: that is news too.
                        if mode == WatchMode::PerFolder
                            && matches!(
                                event.kind,
                                EventKind::Create(_)
                                    | EventKind::Remove(_)
                                    | EventKind::Modify(ModifyKind::Name(_))
                            )
                        {
                            if let Some(w) = weak.upgrade() {
                                let mut extra =
                                    thread_extra.lock().unwrap_or_else(|e| e.into_inner());
                                let made = event.paths.iter().any(|p| holds(&extra.paths, p));
                                if made {
                                    let mut watcher = w.lock().unwrap_or_else(|e| e.into_inner());
                                    let dirs =
                                        register_extra_dirs(&mut watcher, &root, &extra.paths);
                                    // A folder renamed away keeps its watch
                                    // under the new name: let it go.
                                    for old in &extra.dirs {
                                        if !dirs.contains(old) {
                                            let _ = watcher.unwatch(old);
                                        }
                                    }
                                    extra.dirs = dirs;
                                    let gone = !matches!(event.kind, EventKind::Create(_))
                                        && event.paths.iter().any(|p| {
                                            extra.paths.iter().any(|e| {
                                                holds(std::slice::from_ref(e), p) && !e.exists()
                                            })
                                        });
                                    if gone || extra.paths.iter().any(|e| e.exists()) {
                                        debounce.news(Instant::now());
                                    }
                                }
                            }
                        }
                    }
                    Ok(Err(e)) => eprintln!("starboard: the project's watcher failed: {e}"),
                    Err(RecvTimeoutError::Timeout) => {}
                    Err(RecvTimeoutError::Disconnected) => return,
                }
                if debounce.fire(Instant::now()) {
                    let stopped = thread_stopped.lock().unwrap_or_else(|e| e.into_inner());
                    if *stopped {
                        return;
                    }
                    sink();
                }
            }
        })
        .map_err(notify::Error::io)?;
    Ok(ProjectWatch {
        stopped,
        _watcher: watcher,
        extra,
        root: root_for_struct,
        mode,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testdir::TestDir;
    use std::sync::atomic::{AtomicUsize, Ordering};

    #[test]
    fn git_build_output_and_dependency_folders_are_skipped_in_any_case_git_is_written() {
        for skipped in [
            ".git",
            ".GIT",
            ".git.",
            "node_modules",
            "target",
            "dist",
            "build",
            "out",
            ".venv",
            "coverage",
        ] {
            assert!(is_skipped_dir(skipped), "{skipped}");
        }
        for kept in [
            ".github",
            "git",
            "docs",
            "node_modules_old",
            "Node_Modules",
            "targets",
            "output",
            "venv",
        ] {
            assert!(!is_skipped_dir(kept), "{kept}");
        }
    }

    #[test]
    fn news_is_any_change_but_one_in_a_skipped_folder() {
        let root = Path::new("/p/proj");
        let news = |p: &str| is_news(root, Path::new(p));
        assert!(news("/p/proj/docs/flows/screens.yaml"));
        assert!(news("/p/proj/starboard.yaml"));
        assert!(news("/p/proj/docs/flows/screens.yaml.starboard-tmp-0123"));
        // A path the OS spells another way (/private/var for /var) counts.
        assert!(news("/elsewhere/proj/docs/x.md"));
        assert!(!news("/p/proj/.git/index"));
        assert!(!news("/p/proj/.GIT/HEAD"));
        assert!(!news("/p/proj/node_modules/x/package.json"));
        assert!(!news("/p/proj/app/node_modules/kit/Card.tsx"));
        assert!(!news("/p/proj/target/debug/build.log"));
        assert!(!news("/p/proj/web/dist/index.js"));
        assert!(!news("/other/.git/x"));
        // The root itself (its own metadata) is not.
        assert!(!news("/p/proj"));
    }

    /// What ReadDirectoryChangesW reports when a skipped folder is made in a
    /// kept one (app/target, by a build): the new folder, and a
    /// modification of its parent, app, whose last-write time moved. Only
    /// the second is under no skipped folder, and it is no news either.
    #[test]
    fn a_folders_own_modification_is_not_news_but_its_entries_are() {
        let root = Path::new("/p/proj");
        let dirs = [root.join("app"), root.join("docs/flows")];
        let is_dir = |p: &Path| dirs.iter().any(|d| d == p);
        let modify = EventKind::Modify(ModifyKind::Any);
        let news = |kind: &EventKind, p: &str| is_news_change(root, kind, Path::new(p), is_dir);
        assert!(!news(
            &EventKind::Create(notify::event::CreateKind::Any),
            "/p/proj/app/target"
        ));
        assert!(!news(&modify, "/p/proj/app"));
        assert!(!news(
            &EventKind::Modify(ModifyKind::Metadata(notify::event::MetadataKind::Any)),
            "/p/proj/docs/flows"
        ));
        // A file's modification is, and so is a folder made, removed or renamed.
        assert!(news(&modify, "/p/proj/docs/flows/screens.yaml"));
        assert!(news(
            &EventKind::Create(notify::event::CreateKind::Any),
            "/p/proj/app"
        ));
        assert!(news(
            &EventKind::Remove(notify::event::RemoveKind::Any),
            "/p/proj/app"
        ));
        assert!(news(
            &EventKind::Modify(ModifyKind::Name(notify::event::RenameMode::To)),
            "/p/proj/app"
        ));
    }

    /// The same, as Windows spells the paths: the watched root canonical
    /// (`\\?\C:\…`), the event's path that root joined with the relative
    /// name ReadDirectoryChangesW gives, written with `\`; and a path
    /// spelled without the verbatim prefix still finds its skipped folder.
    #[cfg(windows)]
    #[test]
    fn windows_paths_are_matched_by_their_components() {
        let root = Path::new(r"\\?\C:\Users\runner\AppData\Local\Temp\t\proj");
        let is_dir = |p: &Path| p == root.join("app");
        let modify = EventKind::Modify(ModifyKind::Any);
        let news = |p: &Path| is_news_change(root, &modify, p, is_dir);
        assert!(!news(&root.join(r"app")));
        assert!(!news(&root.join(r"app\target\new")));
        assert!(!news(&root.join(r".git\index")));
        assert!(!news(&root.join(r"node_modules\kit\Card.tsx")));
        assert!(!news(Path::new(
            r"C:\Users\runner\AppData\Local\Temp\t\proj\.git\HEAD"
        )));
        assert!(news(&root.join(r"docs\flows\screens.yaml")));
        assert!(news(Path::new(
            r"C:\Users\runner\AppData\Local\Temp\t\proj\docs\x.md"
        )));
    }

    /// Ruling C: the design contract sits under build/ (a skipped folder),
    /// and the page names it, so a change to that one file is news while the
    /// rest of build/ is not.
    #[test]
    fn a_named_file_under_a_skipped_folder_is_news_and_its_neighbours_are_not() {
        let root = Path::new("/p/proj");
        let extra = vec![root.join("brand/build/tokens.json")];
        let news = |p: &str| is_extra(&extra, Path::new(p));
        assert!(news("/p/proj/brand/build/tokens.json"));
        assert!(!news("/p/proj/brand/build/other.json"));
        assert!(!news("/p/proj/brand/build/tokens.json.tmp"));
        assert!(!news("/p/proj/brand/build/deep/tokens.json"));
        assert!(!news("/p/proj/tokens.json"));
        assert!(!is_extra(&[], Path::new("/p/proj/brand/build/tokens.json")));
        // Naming a file never makes the rest of the skipped folder news.
        assert!(!is_news(root, Path::new("/p/proj/brand/build/other.json")));
    }

    /// Windows' verbatim spelling (`\\?\C:\…`, what canonicalize gives
    /// there) and the plain one name one path, as do the two cases of a
    /// drive letter; nothing else is respelled. Plain strings, so this runs
    /// on every OS.
    #[test]
    fn a_verbatim_windows_path_is_respelled_plain() {
        for (given, want) in [
            (r"\\?\C:\p\build\tokens.json", r"C:\p\build\tokens.json"),
            (r"\\?\c:\p", r"C:\p"),
            (r"c:\p\build", r"C:\p\build"),
            (r"C:\p\build", r"C:\p\build"),
            (r"\\?\UNC\server\share\p\t.json", r"\\server\share\p\t.json"),
            // Not a drive or UNC path under the prefix: left as it is.
            (r"\\?\Volume{0b1}\p", r"\\?\Volume{0b1}\p"),
            (r"\\server\share\p", r"\\server\share\p"),
            ("/p/proj/build/tokens.json", "/p/proj/build/tokens.json"),
            ("", ""),
        ] {
            assert_eq!(plain_spelling(given), want, "{given}");
        }
    }

    /// #49: ReadDirectoryChangesW may name the contract with or without the
    /// verbatim prefix the confined path carries; either way it is the
    /// named file, and its neighbours are still not.
    #[test]
    fn a_named_file_is_matched_in_either_windows_spelling() {
        let verbatim = vec![PathBuf::from(r"\\?\C:\p\proj\build\tokens.json")];
        let plain = vec![PathBuf::from(r"C:\p\proj\build\tokens.json")];
        assert!(is_extra(
            &verbatim,
            Path::new(r"C:\p\proj\build\tokens.json")
        ));
        assert!(is_extra(
            &verbatim,
            Path::new(r"c:\p\proj\build\tokens.json")
        ));
        assert!(is_extra(
            &plain,
            Path::new(r"\\?\C:\p\proj\build\tokens.json")
        ));
        assert!(is_extra(
            &verbatim,
            Path::new(r"\\?\C:\p\proj\build\tokens.json")
        ));
        assert!(!is_extra(
            &verbatim,
            Path::new(r"C:\p\proj\build\other.json")
        ));
        assert!(!is_extra(
            &plain,
            Path::new(r"\\?\C:\p\proj\build\tokens.json.tmp")
        ));
    }

    /// The same on Windows itself, with the spellings the OS gives: the
    /// confined path from canonicalize (verbatim), and the plain one.
    #[cfg(windows)]
    #[test]
    fn on_windows_a_canonical_named_file_matches_its_plain_spelling() {
        let d = TestDir::new();
        d.write("proj/build/tokens.json", "{}\n");
        let canonical = std::fs::canonicalize(d.path().join("proj/build/tokens.json")).unwrap();
        let shown = canonical.to_string_lossy().into_owned();
        assert!(shown.starts_with(r"\\?\"), "{shown}");
        let plain = PathBuf::from(shown.trim_start_matches(r"\\?\"));
        assert!(is_extra(std::slice::from_ref(&canonical), &plain));
        assert!(is_extra(std::slice::from_ref(&plain), &canonical));
        // A folder above the named file, in the other spelling, holds it.
        assert!(holds(
            std::slice::from_ref(&canonical),
            plain.parent().unwrap()
        ));
        assert!(holds(
            std::slice::from_ref(&plain),
            canonical.parent().unwrap()
        ));
        assert!(!holds(&[plain], &d.path().join("proj/dist")));
    }

    #[test]
    fn debounce_fires_once_after_a_quiet_spell() {
        let t0 = Instant::now();
        let ms = Duration::from_millis;
        let mut d = Debounce::default();
        assert_eq!(d.wait(t0), None);
        assert!(!d.fire(t0));
        d.news(t0);
        d.news(t0 + ms(150));
        // DEBOUNCE after the first, but not after the last: not yet.
        assert!(!d.fire(t0 + ms(200)));
        assert_eq!(d.wait(t0 + ms(200)), Some(ms(150)));
        assert!(d.fire(t0 + ms(350)));
        // Once, and not again without more news.
        assert!(!d.fire(t0 + ms(900)));
        assert_eq!(d.wait(t0 + ms(900)), None);
    }

    /// A burst as the watch thread sees it, on a clock of its own: twenty
    /// news within 100 ms, a fire check after each (the thread checks after
    /// every event), then the waits it would sleep until nothing is pending.
    #[test]
    fn a_burst_of_twenty_news_within_100_ms_fires_once_debounce_after_the_last() {
        let t0 = Instant::now();
        let ms = Duration::from_millis;
        let mut d = Debounce::default();
        let mut fired = 0;
        for i in 0..20 {
            let t = t0 + ms(5 * i);
            d.news(t);
            fired += usize::from(d.fire(t));
        }
        let last = t0 + ms(95);
        let mut t = last;
        while let Some(wait) = d.wait(t) {
            t += wait;
            fired += usize::from(d.fire(t));
        }
        assert_eq!(fired, 1);
        assert_eq!(t, last + DEBOUNCE);
    }

    #[test]
    fn debounce_fires_by_max_wait_when_the_project_never_goes_quiet() {
        let t0 = Instant::now();
        let mut d = Debounce::default();
        let mut t = t0;
        while t < t0 + MAX_WAIT {
            d.news(t);
            assert!(!d.fire(t));
            t += Duration::from_millis(100);
        }
        d.news(t0 + MAX_WAIT);
        assert!(d.fire(t0 + MAX_WAIT));
    }

    #[test]
    fn each_os_watches_in_its_own_mode() {
        let want = if cfg!(any(target_os = "macos", windows)) {
            WatchMode::Recursive
        } else {
            WatchMode::PerFolder
        };
        assert_eq!(WatchMode::native(), want);
    }

    // The watcher on disk. Each test runs the mode of the OS it runs on
    // (WatchMode::native): a mode's events are the OS's own, so another
    // OS's say nothing of it, and CI runs these on macOS, Linux and Windows.
    // How many files-changed a change sends depends on when the OS delivers
    // its events, which a loaded machine spreads out, so these assert only
    // what no timing can break: at least one, at most one per write, none
    // for what is never news. The debounce's own counts are the unit tests'
    // above, on a clock of their own.

    struct Watched {
        _dir: TestDir,
        root: PathBuf,
        count: Arc<AtomicUsize>,
        sent: Arc<Mutex<Vec<Instant>>>,
        watch: Option<ProjectWatch>,
    }

    /// watched is a project (with .git and node_modules) under watch, once
    /// the writes that set it up have been forgotten: FSEvents can deliver
    /// them after the watch began. It waits for a quiet second (at most
    /// ten), then clears the count.
    fn watched() -> Watched {
        watched_in(WatchMode::native())
    }

    fn watched_in(mode: WatchMode) -> Watched {
        let d = TestDir::new();
        d.write("proj/starboard.yaml", "version: 1\n");
        d.write("proj/docs/flows/screens.yaml", "screens: {}\n");
        d.write("proj/.git/HEAD", "ref: refs/heads/main\n");
        d.write("proj/app/node_modules/kit/Card.tsx", "export {}\n");
        for dir in ["target", "dist", "build", "out", ".venv", "coverage"] {
            d.write(&format!("proj/{dir}/old.txt"), "x\n");
        }
        let root = std::fs::canonicalize(d.path().join("proj")).unwrap();
        let count = Arc::new(AtomicUsize::new(0));
        let sent = Arc::new(Mutex::new(Vec::new()));
        let (c, s) = (count.clone(), sent.clone());
        let sink: Sink = Arc::new(move || {
            s.lock().unwrap().push(Instant::now());
            c.fetch_add(1, Ordering::SeqCst);
        });
        let watch = watch_project_in(mode, root.clone(), sink).unwrap();
        let start = Instant::now();
        let (mut seen, mut quiet) = (usize::MAX, Instant::now());
        while start.elapsed() < Duration::from_secs(10) {
            let n = count.load(Ordering::SeqCst);
            if n != seen {
                (seen, quiet) = (n, Instant::now());
            } else if quiet.elapsed() >= Duration::from_secs(1) {
                break;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        count.store(0, Ordering::SeqCst);
        sent.lock().unwrap().clear();
        Watched {
            _dir: d,
            root,
            count,
            sent,
            watch: Some(watch),
        }
    }

    impl Watched {
        fn write(&self, rel: &str, text: &str) {
            let p = self.root.join(rel);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(p, text).unwrap();
        }

        fn count(&self) -> usize {
            self.count.load(Ordering::SeqCst)
        }

        /// wait_for waits (at most ten seconds) until n have been sent, then
        /// a further second, so a second event would have come.
        fn wait_for(&self, n: usize) -> usize {
            let start = Instant::now();
            while self.count() < n && start.elapsed() < Duration::from_secs(10) {
                std::thread::sleep(Duration::from_millis(20));
            }
            std::thread::sleep(Duration::from_secs(1));
            self.count()
        }
    }

    #[test]
    fn one_write_sends_files_changed_after_the_debounce() {
        let w = watched();
        let wrote = Instant::now();
        w.write("docs/flows/screens.yaml", "screens: {home: {}}\n");
        assert!(w.wait_for(1) >= 1);
        let sent = w.sent.lock().unwrap()[0];
        assert!(
            sent.duration_since(wrote) >= DEBOUNCE,
            "{:?}",
            sent.duration_since(wrote)
        );
    }

    #[test]
    fn a_burst_of_twenty_writes_sends_at_least_one_and_at_most_one_each() {
        let w = watched();
        for i in 0..20 {
            w.write(&format!("docs/flows/flows/f{i}.md"), "# F\n");
            std::thread::sleep(Duration::from_millis(4));
        }
        let n = w.wait_for(1);
        assert!((1..=20).contains(&n), "{n}");
    }

    #[test]
    fn changes_in_the_skipped_folders_send_none() {
        let w = watched();
        w.write(".git/HEAD", "ref: refs/heads/other\n");
        w.write(".git/refs/heads/new", "0000\n");
        w.write("app/node_modules/kit/Card.tsx", "export const x = 1\n");
        w.write("node_modules/new/deep/a.js", "z\n");
        // The build output folders the project held when the watch began,
        // and ones made after.
        for dir in ["target", "dist", "build", "out", ".venv", "coverage"] {
            w.write(&format!("{dir}/old.txt"), "x\n");
            w.write(&format!("app/{dir}/new/deep/a.txt"), "x\n");
        }
        std::thread::sleep(Duration::from_millis(1200));
        assert_eq!(w.count(), 0);
        // A folder made after the watch began is followed (PerFolder
        // registers it when its creation is seen).
        w.write("docs/new/deeper/a.md", "# A\n");
        assert!(w.wait_for(1) >= 1);
    }

    #[test]
    fn a_named_file_under_a_skipped_folder_sends_and_the_rest_of_it_sends_none() {
        let w = watched();
        let named = w.root.join("build/tokens.json");
        w.watch.as_ref().unwrap().watch_also(vec![named]);
        w.write("build/other.txt", "x\n");
        w.write("build/deep/new/a.txt", "x\n");
        std::thread::sleep(Duration::from_millis(1200));
        assert_eq!(w.count(), 0);
        w.write("build/tokens.json", "{}\n");
        assert!(w.wait_for(1) >= 1);
        // Cleared, it is skipped again.
        w.watch.as_ref().unwrap().watch_also(Vec::new());
        w.count.store(0, Ordering::SeqCst);
        w.write("build/tokens.json", "{\"a\":1}\n");
        std::thread::sleep(Duration::from_millis(1200));
        assert_eq!(w.count(), 0);
    }

    /// rm -rf build and a rebuild: the folder holding the named file is made
    /// again, and the file written into it is still news.
    #[test]
    fn a_named_files_folder_deleted_and_made_again_is_followed() {
        let w = watched();
        w.watch
            .as_ref()
            .unwrap()
            .watch_also(vec![w.root.join("build/brand/tokens.json")]);
        std::fs::remove_dir_all(w.root.join("build")).unwrap();
        std::thread::sleep(Duration::from_millis(1200));
        w.write("build/brand/other.txt", "x\n");
        std::thread::sleep(Duration::from_millis(1200));
        w.count.store(0, Ordering::SeqCst);
        w.write("build/brand/tokens.json", "{}\n");
        assert!(w.wait_for(1) >= 1);
    }

    /// The contract's folder already exists when the page names the file
    /// (the usual case): build/brand is deleted and made again, and it is
    /// seen from build, which the tree does not watch. Run in PerFolder mode
    /// on every OS (the mode that needs the ancestor watches).
    #[test]
    fn an_existing_named_files_folder_deleted_and_made_again_is_followed() {
        let w = watched_in(WatchMode::PerFolder);
        w.write("build/brand/tokens.json", "{}\n");
        w.watch
            .as_ref()
            .unwrap()
            .watch_also(vec![w.root.join("build/brand/tokens.json")]);
        std::thread::sleep(Duration::from_millis(1200));
        std::fs::remove_dir_all(w.root.join("build/brand")).unwrap();
        std::thread::sleep(Duration::from_millis(1200));
        std::fs::create_dir(w.root.join("build/brand")).unwrap();
        std::thread::sleep(Duration::from_millis(1200));
        w.count.store(0, Ordering::SeqCst);
        w.write("build/brand/tokens.json", "{\"a\":1}\n");
        assert!(w.wait_for(1) >= 1);
    }

    /// A build tool stages the contract's folder and renames it into place:
    /// inotify reports a rename, not a create, and the contract is news.
    #[test]
    fn a_named_files_folder_renamed_into_place_is_followed() {
        let w = watched_in(WatchMode::PerFolder);
        w.write("build/brand-staged/tokens.json", "{}\n");
        w.watch
            .as_ref()
            .unwrap()
            .watch_also(vec![w.root.join("build/brand/tokens.json")]);
        std::thread::sleep(Duration::from_millis(1200));
        w.count.store(0, Ordering::SeqCst);
        std::fs::rename(
            w.root.join("build/brand-staged"),
            w.root.join("build/brand"),
        )
        .unwrap();
        assert!(w.wait_for(1) >= 1);
        std::thread::sleep(Duration::from_millis(1200));
        w.count.store(0, Ordering::SeqCst);
        w.write("build/brand/tokens.json", "{\"a\":1}\n");
        assert!(w.wait_for(1) >= 1);
    }

    /// The folder holding the contract is renamed away: the file is gone from
    /// where it was, and the app must reload to fall back to neutral.
    #[test]
    fn a_named_files_folder_renamed_away_is_news() {
        let w = watched_in(WatchMode::PerFolder);
        w.write("build/brand/tokens.json", "{}\n");
        w.watch
            .as_ref()
            .unwrap()
            .watch_also(vec![w.root.join("build/brand/tokens.json")]);
        std::thread::sleep(Duration::from_millis(1200));
        w.count.store(0, Ordering::SeqCst);
        std::fs::rename(w.root.join("build/brand"), w.root.join("build/brand-old")).unwrap();
        assert!(w.wait_for(1) >= 1);
    }

    /// A folder moved into the project from outside it is followed: PerFolder
    /// registers it on the rename, as it registers a folder made there.
    #[test]
    fn a_folder_moved_in_is_followed() {
        let w = watched();
        let outside = TestDir::new();
        outside.write("incoming/deep/a.md", "# A\n");
        std::fs::rename(
            outside.path().join("incoming"),
            w.root.join("docs/incoming"),
        )
        .unwrap();
        // The move itself is news; let it pass.
        w.wait_for(1);
        w.count.store(0, Ordering::SeqCst);
        w.write("docs/incoming/deep/a.md", "# A, changed\n");
        assert!(w.wait_for(1) >= 1);
    }

    /// #44: a folder an event named before a link took its parent's place
    /// (docs/link made a link to a folder outside the project after the
    /// watch began, the event's docs/link/new now inside that folder) is
    /// not registered: it is outside the root once the link is resolved.
    #[cfg(unix)]
    #[test]
    fn a_folder_reached_through_a_link_made_after_the_watch_began_is_not_watched() {
        let w = watched_in(WatchMode::PerFolder);
        let outside = TestDir::new();
        outside.write("elsewhere/new/a.md", "# A\n");
        let target = std::fs::canonicalize(outside.path().join("elsewhere")).unwrap();
        std::os::unix::fs::symlink(&target, w.root.join("docs/link")).unwrap();
        // The link's own creation is news; let it pass.
        std::thread::sleep(Duration::from_millis(1200));
        w.count.store(0, Ordering::SeqCst);
        // The watch thread registering a folder made (or moved in) there.
        let watcher = w.watch.as_ref().unwrap()._watcher.clone();
        register_new_folders(&watcher, &w.root, &[w.root.join("docs/link/new")]);
        std::fs::write(target.join("new/a.md"), "# A, changed\n").unwrap();
        std::fs::write(target.join("new/b.md"), "# B\n").unwrap();
        std::thread::sleep(Duration::from_millis(1200));
        assert_eq!(w.count(), 0);
    }

    /// #44: a link made later in a skipped folder the watch follows for a
    /// named file (build/brand, a link out of the project, in build) is not
    /// followed when the create event registers the folders again.
    #[cfg(unix)]
    #[test]
    fn a_link_made_later_in_a_watched_skipped_folder_is_not_followed() {
        let w = watched_in(WatchMode::PerFolder);
        w.watch
            .as_ref()
            .unwrap()
            .watch_also(vec![w.root.join("build/brand/tokens.json")]);
        let outside = TestDir::new();
        outside.write("brand/tokens.json", "{}\n");
        let target = std::fs::canonicalize(outside.path().join("brand")).unwrap();
        std::thread::sleep(Duration::from_millis(1200));
        std::os::unix::fs::symlink(&target, w.root.join("build/brand")).unwrap();
        // The link's own creation may be news; let it pass.
        std::thread::sleep(Duration::from_millis(1200));
        w.count.store(0, Ordering::SeqCst);
        std::fs::write(target.join("tokens.json"), "{\"a\":1}\n").unwrap();
        std::fs::write(target.join("other.json"), "{}\n").unwrap();
        std::thread::sleep(Duration::from_millis(1200));
        assert_eq!(w.count(), 0);
    }

    /// is_confined_folder: a folder inside the root, not one outside it,
    /// nor one reached through a link that leads out, nor a link itself.
    #[cfg(unix)]
    #[test]
    fn a_folder_is_confined_only_when_its_real_path_is_under_the_root() {
        let d = TestDir::new();
        d.write("proj/docs/a.md", "# A\n");
        d.write("outside/new/a.md", "# A\n");
        let root = std::fs::canonicalize(d.path().join("proj")).unwrap();
        let outside = std::fs::canonicalize(d.path().join("outside")).unwrap();
        std::os::unix::fs::symlink(&outside, root.join("docs/out")).unwrap();
        std::os::unix::fs::symlink(root.join("docs"), root.join("in")).unwrap();
        assert!(is_confined_folder(&root, &root));
        assert!(is_confined_folder(&root, &root.join("docs")));
        assert!(!is_confined_folder(&root, &outside));
        assert!(!is_confined_folder(&root, &root.join("docs/out")));
        assert!(!is_confined_folder(&root, &root.join("docs/out/new")));
        // A link is never a folder to watch, even one that stays inside.
        assert!(!is_confined_folder(&root, &root.join("in")));
        assert!(!is_confined_folder(&root, &root.join("docs/a.md")));
        assert!(!is_confined_folder(&root, &root.join("missing")));
    }

    #[test]
    fn once_stopped_nothing_more_is_sent() {
        let mut w = watched();
        // A change still being debounced when the watch stops is dropped too.
        w.write("docs/flows/screens.yaml", "screens: {a: {}}\n");
        w.watch = None;
        w.write("docs/flows/screens.yaml", "screens: {b: {}}\n");
        std::thread::sleep(Duration::from_millis(1200));
        assert_eq!(w.count(), 0);
    }
}
