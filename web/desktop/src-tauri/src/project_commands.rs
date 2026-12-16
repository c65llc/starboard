// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

//! Fixed desktop project actions executed by the bundled CLI. This internal
//! boundary receives an already authorized root; it exposes no webview program
//! path or shell string and never logs project command output.

use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use std::time::{Duration, Instant};

use crate::Refusal;
use serde::{Deserialize, Serialize};

const OUTPUT_LIMIT: usize = 256 * 1024;

/// A closed command vocabulary; all variant fields are data, never shell text.
#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", deny_unknown_fields)]
pub enum Action {
    Capture {},
    BaseStatus {},
    BaseFetch {},
    BaseVendor {},
    BaseUpdate { commit: String, preview: bool },
    Skills { agents: Vec<String>, preview: bool },
}

impl Action {
    /// needs_git names the action, as a refusal says it, when it cannot run
    /// without git (fetching, vendoring or moving the base); None when it
    /// can, with UIJIG_DENY_GIT telling the CLI what it may not do.
    pub fn needs_git(&self) -> Option<&'static str> {
        match self {
            Self::BaseFetch {} => Some("Fetch base"),
            Self::BaseVendor {} => Some("Vendor base"),
            Self::BaseUpdate { .. } => Some("Update base"),
            Self::Capture {} | Self::BaseStatus {} | Self::Skills { .. } => None,
        }
    }

    /// Build a fixed argument array, rejecting unknown agents and mutable refs.
    pub fn arguments(&self) -> Result<Vec<String>, Refusal> {
        let args: Vec<&str> = match self {
            Self::Capture {} => vec!["capture"],
            Self::BaseStatus {} => vec!["extends", "status"],
            Self::BaseFetch {} => vec!["extends", "fetch"],
            Self::BaseVendor {} => vec!["extends", "vendor"],
            Self::BaseUpdate { commit, preview } => {
                if commit.len() != 40 || !commit.bytes().all(|byte| byte.is_ascii_hexdigit()) {
                    return Err(failed(
                        "Choose a full 40-digit base commit hash and retry Preview update",
                    ));
                }
                let mut args = vec!["extends", "update", "--to", commit];
                if *preview {
                    args.push("--dry-run");
                }
                args
            }
            Self::Skills { agents, preview } => {
                const AGENTS: &[&str] = &[
                    "claude-code",
                    "cursor",
                    "copilot",
                    "codex",
                    "gemini",
                    "aider",
                ];
                if agents.len() > AGENTS.len()
                    || agents.iter().any(|agent| !AGENTS.contains(&agent.as_str()))
                {
                    return Err(failed("Choose supported agent names or automatic detection and retry Preview skills"));
                }
                let mut args = vec!["skills", "install"];
                for agent in agents {
                    args.extend(["--agent", agent.as_str()]);
                }
                if *preview {
                    args.push("--dry-run");
                }
                args
            }
        };
        Ok(args.into_iter().map(str::to_owned).collect())
    }
}

/// Escaped by the UI, never logged; truncation applies only to retained output.
#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandOutput {
    pub success: bool,
    pub code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
    pub truncated: bool,
    pub cancelled: bool,
    pub timed_out: bool,
}

impl CommandOutput {
    /// A cancelled or retired request starts no CLI and changes no files.
    pub fn cancelled() -> Self {
        Self {
            cancelled: true,
            ..Self::default()
        }
    }
}

/// Resolve only the CLI shipped beside the running app, independent of PATH.
pub fn bundled_cli() -> Result<PathBuf, Refusal> {
    let executable = std::env::current_exe().map_err(|cause| {
        failed(&format!(
            "Could not locate the bundled CLI: {cause}. Restart or reinstall Starboard and retry"
        ))
    })?;
    let parent = executable
        .parent()
        .ok_or_else(|| failed("Could not locate the app folder. Reinstall Starboard and retry"))?;
    Ok(parent.join(crate::cli::exe_name(std::env::consts::OS)))
}

/// Run an authorized fixed action with bounded diagnostics and a five-minute cap.
/// Cancellation cannot undo project writes; callers must reload the same session.
/// Returns original I/O causes with recovery advice; nonzero CLI exits are output.
/// The CLI is told whether Settings turns git off (UIJIG_DENY_GIT).
pub fn run(
    root: &Path,
    action: &Action,
    cancel: Arc<AtomicBool>,
    git: &tarmac_desktop::git_access::GitAccess,
) -> Result<CommandOutput, Refusal> {
    run_program_with(
        &bundled_cli()?,
        root,
        &pinned_arguments(action)?,
        Duration::from_secs(300),
        cancel,
        &|command| git.apply(command),
    )
}

fn pinned_arguments(action: &Action) -> Result<Vec<String>, Refusal> {
    let mut arguments = vec!["--exact-root".to_string()];
    arguments.extend(action.arguments()?);
    Ok(arguments)
}

fn failed(message: &str) -> Refusal {
    Refusal::new("ProjectCommandError", message.to_string())
}

struct Process(Child);
impl Drop for Process {
    fn drop(&mut self) {
        end_tree(self.0.id());
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn end_tree(pid: u32) {
    #[cfg(unix)]
    let mut command = {
        let mut command = Command::new("/bin/kill");
        command.args(["-KILL", "--", &format!("-{pid}")]);
        command
    };
    #[cfg(windows)]
    let mut command = {
        use std::os::windows::process::CommandExt;
        let system = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
        let mut command = Command::new(PathBuf::from(system).join("System32/taskkill.exe"));
        command
            .args(["/T", "/F", "/PID", &pid.to_string()])
            .creation_flags(0x0800_0000);
        command
    };
    let _ = command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

#[cfg(unix)]
trait Pipe: Read + std::os::fd::AsRawFd {}
#[cfg(unix)]
impl<T: Read + std::os::fd::AsRawFd> Pipe for T {}
#[cfg(windows)]
trait Pipe: Read + std::os::windows::io::AsRawHandle {}
#[cfg(windows)]
impl<T: Read + std::os::windows::io::AsRawHandle> Pipe for T {}

enum Ready {
    Waiting,
    Bytes(usize),
    Closed,
}

#[cfg(unix)]
fn ready(pipe: &impl Pipe) -> std::io::Result<Ready> {
    #[repr(C)]
    struct PollFd {
        fd: i32,
        events: i16,
        revents: i16,
    }
    #[cfg(target_os = "macos")]
    type Count = u32;
    #[cfg(not(target_os = "macos"))]
    type Count = usize;
    unsafe extern "C" {
        fn poll(fds: *mut PollFd, count: Count, timeout: i32) -> i32;
    }
    let mut descriptor = PollFd {
        fd: pipe.as_raw_fd(),
        events: 1,
        revents: 0,
    };
    // SAFETY: one live owned descriptor, correctly sized C pollfd and nfds_t.
    // This thread is its sole reader; no other reader can consume readiness.
    match unsafe { poll(&mut descriptor, 1, 10) } {
        -1 => Err(std::io::Error::last_os_error()),
        0 => Ok(Ready::Waiting),
        _ if descriptor.revents & 1 == 0 && descriptor.revents & 16 != 0 => Ok(Ready::Closed),
        _ => Ok(Ready::Bytes(8192)),
    }
}

#[cfg(windows)]
fn ready(pipe: &impl Pipe) -> std::io::Result<Ready> {
    #[link(name = "kernel32")]
    unsafe extern "system" {
        #[link_name = "PeekNamedPipe"]
        fn peek_named_pipe(
            pipe: *mut std::ffi::c_void,
            buffer: *mut std::ffi::c_void,
            size: u32,
            read: *mut u32,
            available: *mut u32,
            left: *mut u32,
        ) -> i32;
    }
    let mut available = 0;
    // SAFETY: this thread owns the live read handle and has no overlapping I/O.
    // PeekNamedPipe supports anonymous pipes; optional output pointers are null.
    // https://learn.microsoft.com/windows/win32/api/namedpipeapi/nf-namedpipeapi-peeknamedpipe
    let success = unsafe {
        peek_named_pipe(
            pipe.as_raw_handle(),
            std::ptr::null_mut(),
            0,
            std::ptr::null_mut(),
            &mut available,
            std::ptr::null_mut(),
        )
    };
    if success == 0 {
        let cause = std::io::Error::last_os_error();
        return if cause.raw_os_error() == Some(109) {
            Ok(Ready::Closed)
        } else {
            Err(cause)
        };
    }
    if available == 0 {
        std::thread::sleep(Duration::from_millis(10));
        Ok(Ready::Waiting)
    } else {
        Ok(Ready::Bytes(available as usize))
    }
}

fn retained(mut input: impl Pipe, stop: Arc<AtomicBool>) -> std::io::Result<(Vec<u8>, bool)> {
    let mut output = Vec::new();
    let mut truncated = false;
    let mut buffer = [0; 8192];
    let mut drain_started = None;
    loop {
        if stop.load(Ordering::SeqCst) {
            let started = drain_started.get_or_insert_with(Instant::now);
            if started.elapsed() >= Duration::from_millis(50) {
                return Ok((output, true));
            }
        }
        let available = match ready(&input) {
            Ok(Ready::Waiting) if stop.load(Ordering::SeqCst) => return Ok((output, true)),
            Ok(Ready::Waiting) => continue,
            Ok(Ready::Closed) => return Ok((output, truncated)),
            Ok(Ready::Bytes(bytes)) => bytes.min(buffer.len()),
            Err(cause) if cause.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(cause) => return Err(cause),
        };
        let count = match input.read(&mut buffer[..available]) {
            Ok(count) => count,
            Err(cause) if cause.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(cause) => return Err(cause),
        };
        if count == 0 {
            return Ok((output, truncated));
        }
        let keep = count.min(OUTPUT_LIMIT.saturating_sub(output.len()));
        output.extend_from_slice(&buffer[..keep]);
        truncated |= keep < count;
        // Keep draining while the CLI lives. After exit, finish even when a
        // detached daemon retains its pipe, and label incomplete diagnostics.
    }
}

#[cfg(test)]
fn run_program(
    program: &Path,
    root: &Path,
    args: &[String],
    deadline: Duration,
    cancel: Arc<AtomicBool>,
) -> Result<CommandOutput, Refusal> {
    run_program_with(program, root, args, deadline, cancel, &|_| {})
}

/// run_program_with is run_program, with configure given the command
/// before it starts (the environment Settings decides).
fn run_program_with(
    program: &Path,
    root: &Path,
    args: &[String],
    deadline: Duration,
    cancel: Arc<AtomicBool>,
    configure: &dyn Fn(&mut Command),
) -> Result<CommandOutput, Refusal> {
    let mut output = CommandOutput {
        success: false,
        code: None,
        stdout: String::new(),
        stderr: String::new(),
        truncated: false,
        cancelled: cancel.load(Ordering::SeqCst),
        timed_out: false,
    };
    if output.cancelled {
        return Ok(output);
    }
    let mut command = Command::new(program);
    command
        .args(args)
        .current_dir(root)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GCM_INTERACTIVE", "never");
    configure(&mut command);
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    let mut process = Process(command.spawn().map_err(|cause| {
        failed(&format!(
            "Could not start the bundled CLI: {cause}. Restart or reinstall Starboard and retry"
        ))
    })?);
    let stdout = process.0.stdout.take().expect("piped stdout");
    let stderr = process.0.stderr.take().expect("piped stderr");
    let stop = Arc::new(AtomicBool::new(false));
    let out_stop = stop.clone();
    let err_stop = stop.clone();
    let out_reader = std::thread::spawn(move || retained(stdout, out_stop));
    let err_reader = std::thread::spawn(move || retained(stderr, err_stop));
    let started = Instant::now();
    let status = loop {
        output.cancelled = cancel.load(Ordering::SeqCst);
        output.timed_out = started.elapsed() >= deadline;
        if output.cancelled || output.timed_out {
            break Ok(None);
        }
        match process.0.try_wait() {
            Ok(Some(status)) => break Ok(Some(status)),
            Ok(None) => std::thread::sleep(Duration::from_millis(20)),
            Err(cause) => {
                break Err(failed(&format!(
                "Could not wait for the project command: {cause}. Inspect project files and retry"
            )))
            }
        }
    };
    // Close inherited pipes as well as the direct child before joining readers.
    drop(process);
    stop.store(true, Ordering::SeqCst);
    let join = |reader: std::thread::JoinHandle<std::io::Result<(Vec<u8>, bool)>>| {
        reader
            .join()
            .map_err(|_| {
                failed("Could not collect command diagnostics. Inspect project files and retry")
            })?
            .map_err(|cause| {
                failed(&format!(
                    "Could not read command diagnostics: {cause}. Inspect project files and retry"
                ))
            })
    };
    let stdout = join(out_reader);
    let stderr = join(err_reader);
    let status = status?;
    let (stdout, out_truncated) = stdout?;
    let (stderr, err_truncated) = stderr?;
    output.stdout = String::from_utf8_lossy(&stdout).into_owned();
    output.stderr = String::from_utf8_lossy(&stderr).into_owned();
    output.truncated = out_truncated || err_truncated;
    output.success = status.is_some_and(|status| status.success());
    output.code = status.and_then(|status| status.code());
    Ok(output)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testdir::TestDir;

    #[test]
    fn should_accept_only_fixed_actions_and_validated_data_arguments() {
        let cases = [
            (r#"{"kind":"capture"}"#, vec!["capture"]),
            (r#"{"kind":"base-status"}"#, vec!["extends", "status"]),
            (r#"{"kind":"base-fetch"}"#, vec!["extends", "fetch"]),
            (r#"{"kind":"base-vendor"}"#, vec!["extends", "vendor"]),
            (
                r#"{"kind":"skills","agents":["codex","cursor"],"preview":true}"#,
                vec![
                    "skills",
                    "install",
                    "--agent",
                    "codex",
                    "--agent",
                    "cursor",
                    "--dry-run",
                ],
            ),
        ];
        for (json, expected) in cases {
            let action: Action = serde_json::from_str(json).unwrap();
            assert_eq!(action.arguments().unwrap(), expected);
        }
        let commit = "a".repeat(40);
        let action = Action::BaseUpdate {
            commit: commit.clone(),
            preview: false,
        };
        assert_eq!(
            action.arguments().unwrap(),
            ["extends", "update", "--to", &commit]
        );
        let action = Action::BaseUpdate {
            commit: commit.clone(),
            preview: true,
        };
        assert_eq!(
            action.arguments().unwrap(),
            ["extends", "update", "--to", &commit, "--dry-run"]
        );
        for json in [
            r#"{"kind":"shell","command":"pwd"}"#,
            r#"{"kind":"capture","command":"pwd"}"#,
        ] {
            assert!(serde_json::from_str::<Action>(json).is_err());
        }
        for commit in ["HEAD", "--help", "a;pwd", "", &"z".repeat(40)] {
            assert!(Action::BaseUpdate {
                commit: commit.to_string(),
                preview: false
            }
            .arguments()
            .is_err());
        }
        for agents in [
            vec!["unknown".into()],
            vec!["--help".into()],
            vec!["codex".into(); 7],
        ] {
            assert!(Action::Skills {
                agents,
                preview: false
            }
            .arguments()
            .is_err());
        }
    }

    #[test]
    fn should_bound_retained_output_and_preserve_failure_diagnostics() {
        let root = TestDir::new();
        let output = run_fixture(
            root.path(),
            "output",
            Duration::from_secs(10),
            Arc::default(),
        )
        .unwrap();
        assert!(output.success);
        assert!(output.truncated);
        assert!(output.stdout.len() <= OUTPUT_LIMIT);
        assert!(output.stderr.len() <= OUTPUT_LIMIT);
        let output = run_fixture(
            root.path(),
            "failure",
            Duration::from_secs(10),
            Arc::default(),
        )
        .unwrap();
        assert!(!output.success);
        assert_eq!(output.code, Some(7));
        assert!(output.stderr.contains("original failure"));
    }

    #[test]
    fn should_cancel_and_time_out_a_real_child_without_hanging() {
        let root = TestDir::new();
        for cancel in [true, false] {
            let stopped = Arc::new(AtomicBool::new(false));
            let token = stopped.clone();
            let thread = std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(100));
                if cancel {
                    token.store(true, Ordering::SeqCst);
                }
            });
            let output =
                run_fixture(root.path(), "wait", Duration::from_millis(400), stopped).unwrap();
            thread.join().unwrap();
            assert!(!output.success);
            assert_eq!(output.cancelled, cancel);
            assert_eq!(output.timed_out, !cancel);
        }
        let token = Arc::new(AtomicBool::new(true));
        let output = run_fixture(root.path(), "wait", Duration::from_secs(10), token).unwrap();
        assert!(output.cancelled);
    }

    #[test]
    fn should_report_a_spawn_failure_with_the_original_cause_and_next_step() {
        let root = TestDir::new();
        let error = run_program(
            &root.path().join("missing"),
            root.path(),
            &[],
            Duration::from_secs(1),
            Arc::default(),
        )
        .unwrap_err();
        assert_eq!(error.name, "ProjectCommandError");
        assert!(error.message.contains("Could not start"));
        assert!(error.message.contains("reinstall"));
    }

    fn run_fixture(
        root: &Path,
        mode: &str,
        deadline: Duration,
        cancel: Arc<AtomicBool>,
    ) -> Result<CommandOutput, Refusal> {
        run_program(
            &std::env::current_exe().unwrap(),
            root,
            &[
                "--exact".into(),
                "project_commands::tests::process_fixture".into(),
                "--nocapture".into(),
                format!(
                    "--test-threads={}",
                    if mode == "wait" {
                        3
                    } else if mode == "failure" {
                        2
                    } else {
                        1
                    }
                ),
            ],
            deadline,
            cancel,
        )
    }

    fn test_cli() -> PathBuf {
        let os = match std::env::consts::OS {
            "macos" => "apple-darwin",
            "windows" => "pc-windows-msvc",
            "linux" => "unknown-linux-gnu",
            other => panic!("unsupported desktop test OS: {other}"),
        };
        let extension = if cfg!(windows) { ".exe" } else { "" };
        Path::new(env!("CARGO_MANIFEST_DIR")).join(format!(
            "binaries/starboard-{}-{os}{extension}",
            std::env::consts::ARCH
        ))
    }

    #[test]
    fn should_execute_real_bundled_cli_skills_preview_and_install_in_the_project() {
        let root = TestDir::new();
        let binary = test_cli();
        let init = Command::new(&binary)
            .arg("init")
            .current_dir(root.path())
            .output()
            .unwrap();
        assert!(
            init.status.success(),
            "{}",
            String::from_utf8_lossy(&init.stderr)
        );
        root.write("AGENTS.md", "# User instructions\n");
        let execute = |preview| {
            let action = Action::Skills {
                agents: vec!["codex".into()],
                preview,
            };
            run_program(
                &binary,
                root.path(),
                &pinned_arguments(&action).unwrap(),
                Duration::from_secs(10),
                Arc::default(),
            )
            .unwrap()
        };
        let preview = execute(true);
        assert!(preview.success, "{}", preview.stderr);
        assert_eq!(root.read("AGENTS.md"), "# User instructions\n");
        assert!(!root.path().join(".starboard/skills.lock.json").exists());
        let installed = execute(false);
        assert!(installed.success, "{}", installed.stderr);
        assert!(root.read("AGENTS.md").starts_with("# User instructions\n"));
        assert!(root.path().join(".starboard/skills.lock.json").is_file());
        let status = Action::BaseStatus {};
        let missing = run_program(
            &binary,
            root.path(),
            &pinned_arguments(&status).unwrap(),
            Duration::from_secs(10),
            Arc::default(),
        )
        .unwrap();
        assert!(!missing.success);
        assert!(missing.stderr.contains("no extends block"));
    }

    #[test]
    fn should_name_only_the_base_actions_that_need_git() {
        assert_eq!(Action::BaseFetch {}.needs_git(), Some("Fetch base"));
        assert_eq!(Action::BaseVendor {}.needs_git(), Some("Vendor base"));
        let update = Action::BaseUpdate {
            commit: "a".repeat(40),
            preview: true,
        };
        assert_eq!(update.needs_git(), Some("Update base"));
        assert_eq!(Action::BaseStatus {}.needs_git(), None);
        assert_eq!(Action::Capture {}.needs_git(), None);
        let skills = Action::Skills {
            agents: vec![],
            preview: true,
        };
        assert_eq!(skills.needs_git(), None);
    }

    #[test]
    fn should_tell_the_real_bundled_cli_when_git_access_is_off() {
        let root = TestDir::new();
        root.write(
            "starboard.yaml",
            &format!(
                "version: 1\nplatforms:\n  ios:\n    formFactors: [phone]\nareas: [home]\nextends:\n  name: shell\n  repo: https://example.invalid/base.git\n  commit: {}\n",
                "a".repeat(40)
            ),
        );
        let settings = TestDir::new();
        let app = tarmac_desktop::git_access::App {
            name: "Starboard",
            env: "UIJIG_DENY_GIT",
        };
        let git = tarmac_desktop::git_access::GitAccess::from_parts(
            app,
            settings.path().join("settings.json"),
            false,
        );
        git.set(true).unwrap();
        let output = run_program_with(
            &test_cli(),
            root.path(),
            &pinned_arguments(&Action::BaseStatus {}).unwrap(),
            Duration::from_secs(10),
            Arc::default(),
            &|command| git.apply(command),
        )
        .unwrap();
        assert!(output.success, "{}", output.stderr);
        assert!(
            output
                .stdout
                .contains("cached: unknown (git access is turned off"),
            "{}",
            output.stdout
        );
    }

    #[test]
    fn should_refuse_parent_fallback_when_selected_config_disappears() {
        let root = TestDir::new();
        root.write("starboard.yaml", "version: 1\n");
        root.write("AGENTS.md", "parent instructions\n");
        root.write("child/README.md", "selected folder\n");
        let action = Action::Skills {
            agents: vec!["codex".into()],
            preview: false,
        };
        let output = run_program(
            &test_cli(),
            &root.path().join("child"),
            &pinned_arguments(&action).unwrap(),
            Duration::from_secs(10),
            Arc::default(),
        )
        .unwrap();
        assert!(!output.success);
        assert!(output.stderr.contains("Reopen the selected project"));
        assert_eq!(root.read("AGENTS.md"), "parent instructions\n");
        assert!(!root.path().join(".starboard/skills.lock.json").exists());
    }

    #[cfg(unix)]
    #[test]
    fn should_execute_the_real_project_capture_command_and_preserve_its_failure() {
        let root = TestDir::new();
        root.write("starboard.yaml", "version: 1\nplatforms:\n  web:\n    formFactors: [phone]\nareas: [home]\ncapture:\n  command: 'printf ran > capture-proof; exit 9'\n");
        root.write(
            "docs/flows/screens.yaml",
            "screens:\n  home.main:\n    title: Home\n    area: home\n    presentation: root\n",
        );
        let action = Action::Capture {};
        let output = run_program(
            &test_cli(),
            root.path(),
            &pinned_arguments(&action).unwrap(),
            Duration::from_secs(10),
            Arc::default(),
        )
        .unwrap();
        assert_eq!(root.read("capture-proof"), "ran");
        assert!(!output.success);
        assert!(output
            .stderr
            .contains("capture.command failed: exit status 9"));
        assert!(root.path().join(".starboard/captures/plan.json").is_file());
    }

    #[cfg(unix)]
    #[test]
    fn should_end_inherited_process_group_children_when_the_cli_exits() {
        let root = TestDir::new();
        let output = run_program(
            &std::env::current_exe().unwrap(),
            root.path(),
            &[
                "--exact".into(),
                "project_commands::tests::process_fixture".into(),
                "--nocapture".into(),
                "--test-threads=4".into(),
            ],
            Duration::from_secs(2),
            Arc::default(),
        )
        .unwrap();
        assert!(output.success);
        std::thread::sleep(Duration::from_millis(600));
        assert!(!root.path().join("orphan-proof").exists());
    }

    #[test]
    fn should_not_wait_for_a_detached_child_to_close_inherited_output_pipes() {
        let root = TestDir::new();
        let path = root.path().to_path_buf();
        let (send, receive) = std::sync::mpsc::channel();
        let worker = std::thread::spawn(move || {
            let output = run_program(
                &std::env::current_exe().unwrap(),
                &path,
                &[
                    "--exact".into(),
                    "project_commands::tests::process_fixture".into(),
                    "--nocapture".into(),
                    "--test-threads=6".into(),
                ],
                Duration::from_secs(10),
                Arc::default(),
            );
            send.send(output).unwrap();
        });
        let started = Instant::now();
        while !root.path().join("writer-ready").exists()
            && started.elapsed() < Duration::from_secs(5)
        {
            std::thread::sleep(Duration::from_millis(5));
        }
        let ready = root.path().join("writer-ready").exists();
        let timely = receive.recv_timeout(Duration::from_secs(1));
        let completed = timely.is_ok();
        // Release the cooperative fixture even on failure, so a failing regression
        // leaves no detached child or blocked test thread behind.
        root.write("release-reader", "stop");
        let released = Instant::now();
        while !root.path().join("writer-finished").exists()
            && released.elapsed() < Duration::from_secs(5)
        {
            std::thread::sleep(Duration::from_millis(5));
        }
        let finished = root.path().join("writer-finished").exists();
        let output = timely
            .unwrap_or_else(|_| receive.recv_timeout(Duration::from_secs(5)).unwrap())
            .unwrap();
        worker.join().unwrap();
        assert!(ready, "detached fixture must report readiness");
        assert!(
            finished,
            "detached fixture must confirm cleanup before its folder is removed"
        );
        assert!(
            completed,
            "output collection exceeded the command deadline after the CLI exited"
        );
        assert!(output.success);
    }

    // A real subprocess uses its argument (not global environment mutation) to
    // select its behavior, keeping parallel tests independent.
    #[test]
    fn process_fixture() {
        let args: Vec<_> = std::env::args().collect();
        if !args.iter().any(|arg| arg == "--exact") {
            return;
        }
        if args.iter().any(|arg| arg == "--test-threads=6") {
            let mut command = Command::new(std::env::current_exe().unwrap());
            command.args([
                "--exact",
                "project_commands::tests::process_fixture",
                "--nocapture",
                "--test-threads=7",
            ]);
            #[cfg(unix)]
            {
                use std::os::unix::process::CommandExt;
                command.process_group(0);
            }
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                command.creation_flags(0x0800_0200);
            }
            let child = command.spawn().unwrap();
            let started = Instant::now();
            while !Path::new("writer-ready").exists() && started.elapsed() < Duration::from_secs(5)
            {
                std::thread::sleep(Duration::from_millis(5));
            }
            drop(child);
            return;
        }
        if args.iter().any(|arg| arg == "--test-threads=7") {
            std::fs::write("writer-ready", "ready").unwrap();
            let started = Instant::now();
            while !Path::new("release-reader").exists()
                && started.elapsed() < Duration::from_secs(5)
            {
                std::thread::sleep(Duration::from_millis(5));
            }
            std::fs::write("writer-finished", "done").unwrap();
            return;
        }
        if args.iter().any(|arg| arg == "--test-threads=4") {
            let child = Command::new(std::env::current_exe().unwrap())
                .args([
                    "--exact",
                    "project_commands::tests::process_fixture",
                    "--nocapture",
                    "--test-threads=5",
                ])
                .spawn()
                .unwrap();
            drop(child);
            return;
        }
        if args.iter().any(|arg| arg == "--test-threads=5") {
            std::thread::sleep(Duration::from_millis(400));
            std::fs::write("orphan-proof", "child survived").unwrap();
            return;
        }
        if args.iter().any(|arg| arg == "--test-threads=3") {
            std::thread::sleep(Duration::from_secs(30));
        } else if args.iter().any(|arg| arg == "--test-threads=2") {
            eprintln!("original failure");
            std::process::exit(7);
        } else {
            print!("{}", "x".repeat(OUTPUT_LIMIT * 3));
            eprint!("{}", "y".repeat(OUTPUT_LIMIT * 3));
        }
    }
}
