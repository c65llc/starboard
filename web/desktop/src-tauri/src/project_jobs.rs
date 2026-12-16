// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

//! Registered-project command authorization and a single cancellation-aware job slot.

use std::collections::VecDeque;
use std::io::Read;
use std::path::Path;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Condvar, Mutex, MutexGuard,
};
use std::time::Duration;
#[cfg(test)]
use std::time::Instant;

use crate::{project_commands::Action, roots, Refusal};

#[derive(Clone, Debug, PartialEq, Eq)]
struct Key {
    root: u32,
    request: String,
}

#[derive(Debug)]
struct Active {
    key: Key,
    cancel: Arc<AtomicBool>,
    running: bool,
}

#[derive(Default, Debug)]
struct State {
    active: Option<Active>,
    recent: VecDeque<Key>,
    closing: bool,
}

/// One native project operation, including its pending confirmation.
#[derive(Default, Debug)]
pub struct Jobs {
    state: Mutex<State>,
    finished: Condvar,
}

fn refused(name: &str, message: &str) -> Refusal {
    Refusal::new(name, message.to_string())
}

fn key(root: u32, request: &str) -> Result<Key, Refusal> {
    if request.len() != 36
        || !request.bytes().enumerate().all(|(index, byte)| {
            if [8, 13, 18, 23].contains(&index) {
                byte == b'-'
            } else {
                byte.is_ascii_hexdigit()
            }
        })
    {
        return Err(refused(
            "ProjectCommandRequestError",
            "The command request ID is invalid. Reopen the command dialog and retry.",
        ));
    }
    Ok(Key {
        root,
        request: request.to_string(),
    })
}

fn remember(state: &mut State, key: Key) {
    state.recent.retain(|existing| existing != &key);
    state.recent.push_back(key);
    while state.recent.len() > 64 {
        state.recent.pop_front();
    }
}

impl Jobs {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|cause| cause.into_inner())
    }

    /// Reserve before asynchronous authorization/dialog work. None means retired
    /// or cancelled before registration; a different active job is never replaced.
    pub fn begin(self: &Arc<Self>, root: u32, request: &str) -> Result<Option<Ticket>, Refusal> {
        let key = key(root, request)?;
        let mut state = self.lock();
        if state.closing {
            return Err(refused(
                "ProjectCommandClosedError",
                "Starboard is closing. Reopen Starboard before running another project command.",
            ));
        }
        if state.recent.contains(&key) {
            return Ok(None);
        }
        if state.active.is_some() {
            return Err(refused("ProjectCommandBusyError", "Another project command is still running or stopping. Wait for it to finish, then retry."));
        }
        let cancel = Arc::new(AtomicBool::new(false));
        state.active = Some(Active {
            key: key.clone(),
            cancel: cancel.clone(),
            running: false,
        });
        Ok(Some(Ticket {
            jobs: self.clone(),
            key,
            cancel,
        }))
    }

    /// Cancel exactly one root/request pair. Remember pre-start cancellations so
    /// IPC delivery order cannot accidentally launch an already cancelled command.
    pub fn cancel(&self, root: u32, request: &str) -> Result<(), Refusal> {
        let key = key(root, request)?;
        let mut state = self.lock();
        if let Some(active) = &state.active {
            if active.key == key {
                active.cancel.store(true, Ordering::SeqCst);
            }
        }
        remember(&mut state, key);
        Ok(())
    }

    /// Stop accepting jobs and wait for running CLI cleanup. Pending native
    /// dialogs cannot start after this, so they need no process-cleanup wait.
    pub fn close(&self, timeout: Duration) -> bool {
        let mut state = self.lock();
        state.closing = true;
        if let Some(active) = &state.active {
            active.cancel.store(true, Ordering::SeqCst);
        }
        let (state, _) = self
            .finished
            .wait_timeout_while(state, timeout, |state| {
                state.active.as_ref().is_some_and(|active| active.running)
            })
            .unwrap_or_else(|cause| cause.into_inner());
        !state.active.as_ref().is_some_and(|active| active.running)
    }
}

/// Retained inside the blocking execution task until child cleanup finishes.
#[derive(Debug)]
pub struct Ticket {
    jobs: Arc<Jobs>,
    key: Key,
    cancel: Arc<AtomicBool>,
}

impl Ticket {
    pub fn cancellation(&self) -> Arc<AtomicBool> {
        self.cancel.clone()
    }

    /// Enter execution only if confirmation/authorization was not cancelled.
    pub fn start(&self) -> bool {
        let mut state = self.jobs.lock();
        if state.closing || self.cancel.load(Ordering::SeqCst) {
            return false;
        }
        if let Some(active) = &mut state.active {
            if active.key == self.key {
                active.running = true;
                return true;
            }
        }
        false
    }
}

impl Drop for Ticket {
    fn drop(&mut self) {
        let mut state = self.jobs.lock();
        if state
            .active
            .as_ref()
            .is_some_and(|active| active.key == self.key)
        {
            state.active = None;
            remember(&mut state, self.key.clone());
            self.jobs.finished.notify_all();
        }
    }
}

/// Check a bounded regular config at its registered canonical root, immediately
/// before confirmation and again before execution. Do not log its contents.
pub fn check_config(root: &Path, expected: &str) -> Result<(), Refusal> {
    const LIMIT: usize = 2_000_000;
    if expected.len() > LIMIT {
        return Err(refused("ProjectCommandConfigError", "starboard.yaml exceeds the command size limit. Reduce it and reload the project before retrying."));
    }
    let opened = roots::open_project(root).map_err(|cause| {
        refused(
            "ProjectCommandConfigError",
            &format!(
                "Could not verify starboard.yaml: {}. Reopen the project and retry.",
                cause.message
            ),
        )
    })?;
    if opened.path != root {
        return Err(refused(
            "ProjectCommandRootError",
            "The registered project folder changed location. Reopen the project and retry.",
        ));
    }
    let mut actual = Vec::new();
    std::fs::File::open(root.join(roots::CONFIG_FILE))
        .and_then(|file| file.take((LIMIT + 1) as u64).read_to_end(&mut actual))
        .map_err(|cause| {
            refused(
                "ProjectCommandConfigError",
                &format!("Could not read starboard.yaml: {cause}. Reopen the project and retry."),
            )
        })?;
    if actual != expected.as_bytes() {
        return Err(refused("ProjectCommandConfigChangedError", "starboard.yaml changed since the project was read. Reload the project, preview the command again and retry."));
    }
    Ok(())
}

/// Mutating commands need native confirmation; status and previews cannot change
/// project files. Base previews can still fetch into Git's cache.
pub fn confirmation(action: &Action, root: &Path) -> Option<String> {
    let effect = match action {
        Action::Capture {} => "Run capture.command? This executes code from this project and may change files. Continue only if you trust the project.".to_string(),
        Action::BaseFetch {} => "Fetch the configured base? This runs Git using the project's configuration and may download repository objects into the cache.".to_string(),
        Action::BaseVendor {} => "Vendor the configured base? This updates the project's .starboard/base files and lock.".to_string(),
        Action::BaseUpdate { commit, preview: false } => format!("Update the base to {commit}? This changes starboard.yaml and refreshes an existing vendored copy. Review the preview before applying."),
        Action::Skills { agents, preview: false } => format!("Install Starboard skills for {}? Edited files are preserved or staged for review by the managed skills installer.", if agents.is_empty() { "automatically detected agents".to_string() } else { agents.join(", ") }),
        _ => return None,
    };
    Some(format!("{effect}\n\nProject: {}", root.display()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testdir::TestDir;

    fn id(number: u32) -> String {
        format!("00000000-0000-4000-8000-{number:012x}")
    }

    #[test]
    fn should_serialize_jobs_and_keep_the_slot_until_cancelled_execution_finishes() {
        let jobs = Arc::new(Jobs::default());
        let ticket = jobs.begin(7, &id(1)).unwrap().unwrap();
        assert!(ticket.start());
        assert!(jobs.begin(7, &id(2)).is_err());
        jobs.cancel(7, &id(1)).unwrap();
        assert!(ticket.cancellation().load(Ordering::SeqCst));
        assert!(jobs.begin(7, &id(2)).is_err());
        drop(ticket);
        assert!(jobs.begin(7, &id(2)).unwrap().is_some());
    }

    #[test]
    fn should_handle_cancellation_before_registration_and_ignore_a_different_request() {
        let jobs = Arc::new(Jobs::default());
        jobs.cancel(3, &id(1)).unwrap();
        assert!(jobs.begin(3, &id(1)).unwrap().is_none());
        let ticket = jobs.begin(3, &id(2)).unwrap().unwrap();
        jobs.cancel(3, &id(9)).unwrap();
        jobs.cancel(4, &id(2)).unwrap();
        assert!(!ticket.cancellation().load(Ordering::SeqCst));
        drop(ticket);
        assert!(jobs.begin(3, &id(2)).unwrap().is_none());
    }

    #[test]
    fn should_refuse_invalid_request_ids_and_bound_retired_request_memory() {
        let jobs = Arc::new(Jobs::default());
        for invalid in [
            "",
            "../outside",
            "a".repeat(36).as_str(),
            "00000000-0000-4000-8000-not-a-uuid!!",
        ] {
            assert!(jobs.begin(1, invalid).is_err());
            assert!(jobs.cancel(1, invalid).is_err());
        }
        for number in 0..1000 {
            jobs.cancel(1, &id(number)).unwrap();
        }
        assert!(jobs.lock().recent.len() <= 64);
    }

    #[test]
    fn should_cancel_running_jobs_and_wait_for_cleanup_when_the_window_exits() {
        let jobs = Arc::new(Jobs::default());
        let ticket = jobs.begin(1, &id(1)).unwrap().unwrap();
        assert!(ticket.start());
        let token = ticket.cancellation();
        let cleanup = std::thread::spawn(move || {
            let started = Instant::now();
            while !token.load(Ordering::SeqCst) && started.elapsed() < Duration::from_secs(5) {
                std::thread::sleep(Duration::from_millis(1));
            }
            assert!(token.load(Ordering::SeqCst));
            drop(ticket);
        });
        assert!(jobs.close(Duration::from_secs(5)));
        cleanup.join().unwrap();
        assert!(jobs.lock().active.is_none());
        let error = jobs.begin(1, &id(2)).unwrap_err();
        assert!(error.message.contains("Reopen"));
    }

    #[test]
    fn should_keep_shutdown_pending_until_a_started_job_releases_its_ticket() {
        let jobs = Arc::new(Jobs::default());
        let ticket = jobs.begin(1, &id(1)).unwrap().unwrap();
        assert!(ticket.start());
        assert!(!jobs.close(Duration::ZERO));
        drop(ticket);
        assert!(jobs.close(Duration::ZERO));
    }

    #[test]
    fn should_cancel_a_pending_dialog_without_starting_its_command_on_close() {
        let jobs = Arc::new(Jobs::default());
        let ticket = jobs.begin(1, &id(1)).unwrap().unwrap();
        assert!(jobs.close(Duration::from_secs(1)));
        assert!(!ticket.start());
        assert!(ticket.cancellation().load(Ordering::SeqCst));
    }

    #[test]
    fn should_authorize_only_registered_roots_with_the_current_regular_config() {
        let directory = TestDir::new();
        directory.write("starboard.yaml", "version: 1\n");
        let desktop = crate::Desktop::new(None, None);
        assert_eq!(
            desktop
                .project_command_root(123, "version: 1\n")
                .unwrap_err()
                .name,
            "UnknownRootError"
        );
        let opened = desktop.open(directory.path()).unwrap();
        assert_eq!(
            desktop
                .project_command_root(opened.root_id, "version: 1\n")
                .unwrap(),
            std::fs::canonicalize(directory.path()).unwrap()
        );
        directory.write("starboard.yaml", "version: 1\nareas: [new]\n");
        let error = desktop
            .project_command_root(opened.root_id, "version: 1\n")
            .unwrap_err();
        assert!(error.message.contains("changed"));
        assert!(error.message.contains("Reload"));
        assert!(check_config(directory.path(), &"x".repeat(2_000_001)).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn should_refuse_config_links_and_retargeted_registered_roots() {
        use std::os::unix::fs::symlink;
        let container = TestDir::new();
        let project = container.path().join("project");
        std::fs::create_dir(&project).unwrap();
        std::fs::write(project.join("starboard.yaml"), "version: 1\n").unwrap();
        let outside = TestDir::new();
        outside.write("starboard.yaml", "version: 1\n");
        let desktop = crate::Desktop::new(None, None);
        let opened = desktop.open(&project).unwrap();
        std::fs::remove_file(project.join("starboard.yaml")).unwrap();
        symlink(
            outside.path().join("starboard.yaml"),
            project.join("starboard.yaml"),
        )
        .unwrap();
        let error = desktop
            .project_command_root(opened.root_id, "version: 1\n")
            .unwrap_err();
        assert!(error.message.contains("link"));
        std::fs::remove_file(project.join("starboard.yaml")).unwrap();
        std::fs::write(project.join("starboard.yaml"), "version: 1\n").unwrap();
        std::fs::rename(&project, container.path().join("saved")).unwrap();
        symlink(outside.path(), &project).unwrap();
        let error = desktop
            .project_command_root(opened.root_id, "version: 1\n")
            .unwrap_err();
        assert!(error.message.contains("changed location"));
        assert_eq!(outside.read("starboard.yaml"), "version: 1\n");
    }

    #[test]
    fn should_require_native_confirmation_for_project_code_and_mutating_actions() {
        use crate::project_commands::Action;
        let root = Path::new("/project");
        let capture = confirmation(&Action::Capture {}, root).unwrap();
        assert!(capture.contains("capture.command"));
        assert!(capture.contains("code"));
        assert!(capture.contains("/project"));
        for action in [
            Action::BaseFetch {},
            Action::BaseVendor {},
            Action::BaseUpdate {
                commit: "a".repeat(40),
                preview: false,
            },
            Action::Skills {
                agents: vec![],
                preview: false,
            },
        ] {
            assert!(confirmation(&action, root).is_some());
        }
        for action in [
            Action::BaseStatus {},
            Action::BaseUpdate {
                commit: "a".repeat(40),
                preview: true,
            },
            Action::Skills {
                agents: vec![],
                preview: true,
            },
        ] {
            assert!(confirmation(&action, root).is_none());
        }
    }

    #[test]
    fn should_authorize_both_job_commands_only_in_the_local_main_window() {
        use std::collections::BTreeMap;
        use tauri::ipc::Origin;
        use tauri::utils::acl::{capability::Capability, manifest::Manifest, resolved::Resolved};
        use tauri::utils::platform::Target;
        let manifests: BTreeMap<String, Manifest> =
            serde_json::from_str(include_str!("../gen/schemas/acl-manifests.json")).unwrap();
        let capabilities: BTreeMap<String, Capability> =
            serde_json::from_str(include_str!("../gen/schemas/capabilities.json")).unwrap();
        let resolved = Resolved::resolve(&manifests, capabilities, Target::current()).unwrap();
        let authority = tauri::runtime_authority!(manifests, resolved);
        for command in ["project_command", "cancel_project_command"] {
            assert!(authority
                .resolve_access(command, "main", "main", &Origin::Local)
                .is_some());
            assert!(authority
                .resolve_access(command, "other", "other", &Origin::Local)
                .is_none());
            assert!(authority
                .resolve_access(
                    command,
                    "main",
                    "main",
                    &Origin::Remote {
                        url: "https://example.invalid".parse().unwrap()
                    }
                )
                .is_none());
        }
    }
}
