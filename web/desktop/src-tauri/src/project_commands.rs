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
#[derive(Debug, Serialize)]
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
pub fn run(
    root: &Path,
    action: &Action,
    cancel: Arc<AtomicBool>,
) -> Result<CommandOutput, Refusal> {
    run_program(
        &bundled_cli()?,
        root,
        &action.arguments()?,
        Duration::from_secs(300),
        cancel,
    )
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

fn retained(mut input: impl Read) -> std::io::Result<(Vec<u8>, bool)> {
    let mut output = Vec::new();
    let mut truncated = false;
    let mut buffer = [0; 8192];
    loop {
        let count = input.read(&mut buffer)?;
        if count == 0 {
            return Ok((output, truncated));
        }
        let keep = count.min(OUTPUT_LIMIT.saturating_sub(output.len()));
        output.extend_from_slice(&buffer[..keep]);
        truncated |= keep < count;
        // Continue draining after the cap so verbose commands cannot deadlock.
    }
}

fn run_program(
    program: &Path,
    root: &Path,
    args: &[String],
    deadline: Duration,
    cancel: Arc<AtomicBool>,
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
    let out_reader = std::thread::spawn(move || retained(stdout));
    let err_reader = std::thread::spawn(move || retained(stderr));
    let started = Instant::now();
    let status = loop {
        output.cancelled = cancel.load(Ordering::SeqCst);
        output.timed_out = started.elapsed() >= deadline;
        if output.cancelled || output.timed_out {
            break None;
        }
        match process.0.try_wait() {
            Ok(Some(status)) => break Some(status),
            Ok(None) => std::thread::sleep(Duration::from_millis(20)),
            Err(cause) => {
                return Err(failed(&format!(
                "Could not wait for the project command: {cause}. Inspect project files and retry"
            )))
            }
        }
    };
    // Close inherited pipes as well as the direct child before joining readers.
    drop(process);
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
    let (stdout, out_truncated) = join(out_reader)?;
    let (stderr, err_truncated) = join(err_reader)?;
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
                &action.arguments().unwrap(),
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
            &status.arguments().unwrap(),
            Duration::from_secs(10),
            Arc::default(),
        )
        .unwrap();
        assert!(!missing.success);
        assert!(missing.stderr.contains("no extends block"));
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
            &action.arguments().unwrap(),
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

    // A real subprocess uses its argument (not global environment mutation) to
    // select its behavior, keeping parallel tests independent.
    #[test]
    fn process_fixture() {
        let args: Vec<_> = std::env::args().collect();
        if !args.iter().any(|arg| arg == "--exact") {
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
