// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

use std::path::{Path, PathBuf};

use crate::{fsops, Refusal};

/// validate_export_filename checks the suggested SVG basename before a dialog opens.
/// It accepts no directory or drive syntax and reports how to correct invalid input.
pub fn validate_export_filename(filename: &str) -> Result<(), Refusal> {
    let extension = Path::new(filename)
        .extension()
        .and_then(|value| value.to_str());
    if filename.starts_with('.')
        || filename
            .chars()
            .any(|value| value.is_control() || matches!(value, '/' | '\\' | ':'))
        || !extension.is_some_and(|value| value.eq_ignore_ascii_case("svg"))
    {
        return Err(Refusal::new(
            "InvalidExportNameError",
            "Could not name the SVG export. Choose a visible .svg basename without directories or control characters and retry.".to_string(),
        ));
    }
    Ok(())
}

/// finish_svg_export saves exact UTF-8 bytes only to the native dialog's chosen path.
/// None is cancellation and writes nothing. Non-SVG paths are refused; filesystem
/// errors retain their original description and a recovery step. Writes use the
/// existing atomic file boundary so a failed save never leaves partial SVG bytes.
pub fn finish_svg_export(destination: Option<PathBuf>, svg: &str) -> Result<bool, Refusal> {
    let Some(path) = destination else {
        return Ok(false);
    };
    let filename = path
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| {
            Refusal::new(
                "InvalidExportNameError",
                "Could not name the SVG export. Choose a local .svg basename and retry."
                    .to_string(),
            )
        })?;
    validate_export_filename(filename)?;
    fsops::atomic_write(&path, svg.as_bytes()).map_err(|cause| {
        Refusal::new("SvgExportError", format!("Could not save the wireframe SVG: {cause}. Choose a writable destination and retry Export Wireframe SVG."))
    })?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testdir::TestDir;
    use std::fs;

    #[test]
    fn should_validate_only_visible_svg_basename_suggestions() {
        for name in ["demo.phone.svg", "雪.widget.SVG"] {
            assert!(validate_export_filename(name).is_ok());
        }
        for name in [
            "",
            ".",
            "../demo.svg",
            "a/b.svg",
            "a\\b.svg",
            "C:demo.svg",
            "demo.yaml",
            ".hidden.svg",
            "broken\n.svg",
        ] {
            let error = validate_export_filename(name).unwrap_err();
            assert_eq!(error.name, "InvalidExportNameError");
            assert!(error.message.contains("basename"));
            assert!(error.message.contains("retry"));
        }
    }

    #[test]
    fn should_write_nothing_when_the_save_dialog_is_cancelled() {
        let directory = TestDir::new();
        assert!(!finish_svg_export(None, "<svg/>").unwrap());
        assert_eq!(fs::read_dir(directory.path()).unwrap().count(), 0);
    }

    #[test]
    fn should_save_exact_utf8_svg_bytes_atomically_to_the_chosen_path() {
        let directory = TestDir::new();
        let path = directory.path().join("demo.svg");
        fs::write(&path, "old").unwrap();
        let svg = "<?xml version=\"1.0\"?>\n<svg>雪</svg>\n";
        assert!(finish_svg_export(Some(path.clone()), svg).unwrap());
        assert_eq!(fs::read(&path).unwrap(), svg.as_bytes());
        assert_eq!(fs::read_dir(directory.path()).unwrap().count(), 1);
    }

    #[test]
    fn should_refuse_a_non_svg_destination_without_overwriting_it() {
        let directory = TestDir::new();
        let path = directory.path().join("starboard.yaml");
        fs::write(&path, "original").unwrap();
        let error = finish_svg_export(Some(path.clone()), "<svg/>").unwrap_err();
        assert_eq!(error.name, "InvalidExportNameError");
        assert_eq!(fs::read_to_string(path).unwrap(), "original");
    }

    #[test]
    fn should_keep_the_original_io_failure_and_recovery_step() {
        let directory = TestDir::new();
        let blocked = directory.path().join("blocked");
        fs::write(&blocked, "not a directory").unwrap();
        let original = fs::create_dir_all(&blocked).unwrap_err().to_string();
        let error = finish_svg_export(Some(blocked.join("demo.svg")), "<svg/>").unwrap_err();
        assert_eq!(error.name, "SvgExportError");
        assert!(error.message.contains(&original));
        assert!(error.message.contains("retry"));
        assert_eq!(fs::read_to_string(blocked).unwrap(), "not a directory");
    }
    #[test]
    fn should_refuse_a_destination_without_a_filename() {
        let error = finish_svg_export(Some(PathBuf::new()), "<svg/>").unwrap_err();
        assert_eq!(error.name, "InvalidExportNameError");
        assert!(error.message.contains("retry"));
    }

    #[test]
    fn should_clean_up_a_failed_atomic_replacement_without_changing_the_directory() {
        let directory = TestDir::new();
        let path = directory.path().join("folder.svg");
        fs::create_dir(&path).unwrap();
        let error = finish_svg_export(Some(path.clone()), "<svg/>").unwrap_err();
        assert_eq!(error.name, "SvgExportError");
        assert!(error.message.contains("retry"));
        assert!(path.is_dir());
        assert_eq!(fs::read_dir(path).unwrap().count(), 0);
        assert_eq!(fs::read_dir(directory.path()).unwrap().count(), 1);
    }
    #[test]
    fn should_allow_svg_export_only_for_the_local_main_window_in_the_compiled_acl() {
        use std::collections::BTreeMap;
        use tauri::ipc::Origin;
        use tauri::utils::acl::{capability::Capability, manifest::Manifest, resolved::Resolved};
        use tauri::utils::platform::Target;

        // Resolve the generated build artifacts with Tauri's actual IPC authority;
        // mocked bridges and direct helper calls cannot establish ACL reachability.
        let manifests: BTreeMap<String, Manifest> =
            serde_json::from_str(include_str!("../gen/schemas/acl-manifests.json")).unwrap();
        let capabilities: BTreeMap<String, Capability> =
            serde_json::from_str(include_str!("../gen/schemas/capabilities.json")).unwrap();
        let resolved = Resolved::resolve(&manifests, capabilities, Target::current()).unwrap();
        let authority = tauri::runtime_authority!(manifests, resolved);
        assert!(
            authority
                .resolve_access("export_svg", "main", "main", &Origin::Local)
                .is_some(),
            "the compiled main-window ACL must authorize the SVG save command"
        );
        assert!(authority
            .resolve_access("export_svg", "other", "other", &Origin::Local)
            .is_none());
        let remote = Origin::Remote {
            url: "https://example.invalid".parse().unwrap(),
        };
        assert!(authority
            .resolve_access("export_svg", "main", "main", &remote)
            .is_none());
    }
}
