// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

use super::{branch_from_head, studio_bundle_id};

#[test]
fn every_suite_app_uses_a_fixed_bundle_identifier() {
    assert_eq!(studio_bundle_id("starboard"), Some("com.c65llc.starboard"));
    assert_eq!(studio_bundle_id("gantry"), Some("com.c65llc.gantry"));
    assert_eq!(studio_bundle_id("airframe"), Some("com.c65llc.airframe"));
    assert_eq!(studio_bundle_id("--help"), None);
    assert_eq!(studio_bundle_id("/Applications/example.app"), None);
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
