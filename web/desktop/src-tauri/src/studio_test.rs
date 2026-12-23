// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

use super::{branch_from_head, read_index};
use crate::testdir::TestDir;

#[test]
fn the_index_is_read_from_a_repositorys_top_and_its_worktrees_only() {
    let d = TestDir::new();
    d.write("repo/.git/index", "DIRC");
    d.write("repo/sub/starboard.yaml", "version: 1\n");
    assert_eq!(read_index(&d.path().join("repo")).unwrap(), b"DIRC");
    // A folder inside a repository is not its top, and nothing above the project is read.
    assert_eq!(read_index(&d.path().join("repo/sub")), None);

    let at = d.path().join("repo/.git/worktrees/w");
    d.write("repo/.git/worktrees/w/index", "DIRCw");
    d.write("w/.git", &format!("gitdir: {}\n", at.to_string_lossy()));
    // Not until the repository names the worktree back.
    assert_eq!(read_index(&d.path().join("w")), None);
    d.write(
        "repo/.git/worktrees/w/gitdir",
        &format!("{}\n", d.path().join("w/.git").to_string_lossy()),
    );
    assert_eq!(read_index(&d.path().join("w")).unwrap(), b"DIRCw");
}

#[test]
#[cfg(unix)]
fn a_linked_index_is_not_followed() {
    let d = TestDir::new();
    d.write("secret", "s");
    d.write("repo/.git/HEAD", "ref: refs/heads/main\n");
    std::os::unix::fs::symlink(d.path().join("secret"), d.path().join("repo/.git/index")).unwrap();
    assert_eq!(read_index(&d.path().join("repo")), None);
}

#[test]
fn head_decodes_branches_and_detached_commits() {
    assert_eq!(
        branch_from_head("ref: refs/heads/main\n").as_deref(),
        Some("main")
    );
    assert_eq!(
        branch_from_head("ref: refs/heads/feature/work\n").as_deref(),
        Some("feature/work")
    );
    assert_eq!(
        branch_from_head("0".repeat(40).as_str()).as_deref(),
        Some("detached 0000000")
    );
    assert_eq!(branch_from_head("ref: refs/tags/v1"), None);
    assert_eq!(branch_from_head("ref: refs/heads/../private"), None);
}

#[test]
fn only_the_local_main_window_can_call_studio_commands() {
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
    let remote = Origin::Remote {
        url: "https://example.invalid".parse().unwrap(),
    };
    for command in [
        "git_access_state",
        "git_access_set",
        "studio_branch",
        "git_index",
        "studio_path",
        "studio_publish",
        "studio_read",
        "studio_send",
        "studio_take",
    ] {
        assert!(authority
            .resolve_access(command, "main", "main", &Origin::Local)
            .is_some());
        assert!(authority
            .resolve_access(command, "other", "other", &Origin::Local)
            .is_none());
        assert!(authority
            .resolve_access(command, "main", "main", &remote)
            .is_none());
    }
}
