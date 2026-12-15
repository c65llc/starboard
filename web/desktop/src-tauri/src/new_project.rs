// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

//! New Project writes a bounded core plan only into a user-selected empty folder.

use std::collections::BTreeMap;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

use crate::{confine, Refusal};

fn refused(message: impl std::fmt::Display) -> Refusal {
    Refusal::new("ProjectCreationError", format!("{message}. Inspect the selected folder for files already created, then retry New Project in an empty folder."))
}

/// Validate all starter paths and the complete UTF-8 byte budget before the picker.
/// Only the scaffold's reference files are allowed, never source, agent or git files.
pub fn validate_plan(files: &BTreeMap<String, String>) -> Result<(), Refusal> {
    const FILES: &[&str] = &[
        ".gitattributes",
        "starboard.yaml",
        "docs/flows/README.md",
        "docs/flows/screens.yaml",
        "docs/flows/flows/example.md",
        "docs/flows/generated/app-map.md",
        "docs/flows/generated/screens.md",
    ];
    let valid = |path: &str| {
        if FILES.contains(&path) {
            return true;
        }
        let Some(name) = path.strip_prefix("docs/flows/generated/wireframes/") else {
            return false;
        };
        let Some(name) = name.strip_suffix(".svg") else {
            return false;
        };
        name == "home.main"
            || name.strip_prefix("home.main.").is_some_and(|factor| {
                !factor.is_empty()
                    && factor.bytes().all(|byte| {
                        byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-'
                    })
            })
    };
    let bytes: usize = files.values().map(String::len).sum();
    if files.is_empty()
        || files.len() > 64
        || bytes > 2_000_000
        || !files.contains_key("starboard.yaml")
        || files.keys().any(|path| path.len() > 240 || !valid(path))
    {
        return Err(refused("The starter plan has invalid files or exceeds the creation limit. Use a current app version"));
    }
    Ok(())
}

/// Finish native folder selection. None is cancellation and creates nothing.
/// Existing entries, including hidden files/directories, are refused before writes.
/// Config is created last and every file uses exclusive create-new semantics.
pub fn finish_creation(
    destination: Option<PathBuf>,
    files: &BTreeMap<String, String>,
) -> Result<Option<PathBuf>, Refusal> {
    let Some(destination) = destination else {
        return Ok(None);
    };
    validate_plan(files)?;
    let root = confine::canonical_root(&destination).map_err(|cause| refused(cause.message))?;
    if root
        .components()
        .any(|part| confine::is_git(&part.as_os_str().to_string_lossy()))
    {
        return Err(refused(
            "Git metadata cannot hold a new project. Choose an empty project folder",
        ));
    }
    let mut entries = fs::read_dir(&root)
        .map_err(|cause| refused(format!("Could not inspect the selected folder: {cause}")))?;
    if let Some(entry) = entries.next() {
        entry
            .map_err(|cause| refused(format!("Could not inspect the selected folder: {cause}")))?;
        return Err(refused(
            "The selected folder contains files or folders. Choose an empty folder",
        ));
    }
    for (path, text) in files
        .iter()
        .filter(|(path, _)| path.as_str() != "starboard.yaml")
    {
        create_starter_file(&root, path, text)?;
    }
    create_starter_file(&root, "starboard.yaml", &files["starboard.yaml"])?;
    Ok(Some(root))
}

fn create_starter_file(root: &Path, relative: &str, text: &str) -> Result<(), Refusal> {
    let write = || -> Result<(), Refusal> {
        let path = confine::confine(root, relative)?;
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)
                .map_err(|cause| refused(format!("Could not create {relative}: {cause}")))?;
        }
        // Re-resolve after creating parents, following the existing confine policy.
        // create_new refuses an existing final entry, including a symbolic link.
        let path = confine::confine(root, relative)?;
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(path)
            .map_err(|cause| refused(format!("Could not create {relative}: {cause}")))?;
        file.write_all(text.as_bytes())
            .and_then(|()| file.sync_all())
            .map_err(|cause| refused(format!("Could not finish {relative}: {cause}")))
    };
    write().map_err(|cause| {
        if cause.name == "ProjectCreationError" {
            cause
        } else {
            refused(cause.message)
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testdir::TestDir;
    use std::fs;

    fn plan() -> BTreeMap<String, String> {
        BTreeMap::from([
            ("starboard.yaml".into(), "version: 1\n".into()),
            (".gitattributes".into(), "*.yaml text eol=lf\n".into()),
            ("docs/flows/screens.yaml".into(), "screens: {}\n".into()),
            (
                "docs/flows/generated/wireframes/home.main.phone.svg".into(),
                "<svg>雪</svg>\n".into(),
            ),
        ])
    }

    #[test]
    fn should_create_exact_starter_bytes_only_in_an_empty_selected_folder() {
        let directory = TestDir::new();
        let files = plan();
        let created = finish_creation(Some(directory.path().to_path_buf()), &files)
            .unwrap()
            .unwrap();
        assert_eq!(created, fs::canonicalize(directory.path()).unwrap());
        for (path, text) in files {
            assert_eq!(directory.read(&path), text);
        }
        assert!(finish_creation(None, &plan()).unwrap().is_none());
    }

    #[test]
    fn should_refuse_all_existing_entries_including_hidden_and_empty_directories() {
        for name in ["starboard.yaml", ".hidden", ".git"] {
            let directory = TestDir::new();
            directory.write(name, "keep");
            let error = finish_creation(Some(directory.path().to_path_buf()), &plan()).unwrap_err();
            assert!(error.message.contains("empty folder"));
            assert_eq!(directory.read(name), "keep");
            assert_eq!(fs::read_dir(directory.path()).unwrap().count(), 1);
        }
        let directory = TestDir::new();
        fs::create_dir(directory.path().join("empty")).unwrap();
        assert!(finish_creation(Some(directory.path().to_path_buf()), &plan()).is_err());
        assert_eq!(fs::read_dir(directory.path()).unwrap().count(), 1);
    }

    #[test]
    fn should_validate_the_entire_bounded_plan_before_writing_anything() {
        for path in [
            "../outside",
            ".git/config",
            "docs/.GIT/config",
            "AGENTS.md",
            "docs/flows/generated/not-a-starter",
            "/absolute",
            "C:/escape",
            "docs\\flows\\screens.yaml",
        ] {
            let directory = TestDir::new();
            let mut files = plan();
            files.insert(path.into(), "unsafe".into());
            let error = finish_creation(Some(directory.path().to_path_buf()), &files).unwrap_err();
            assert!(error.message.contains("starter plan"));
            assert_eq!(fs::read_dir(directory.path()).unwrap().count(), 0);
        }
        for files in [
            BTreeMap::new(),
            BTreeMap::from([("starboard.yaml".into(), "x".repeat(2_000_001))]),
        ] {
            let directory = TestDir::new();
            assert!(finish_creation(Some(directory.path().to_path_buf()), &files).is_err());
            assert_eq!(fs::read_dir(directory.path()).unwrap().count(), 0);
        }
    }

    #[test]
    fn should_refuse_git_metadata_even_when_the_selected_folder_is_empty() {
        let directory = TestDir::new();
        let git = directory.path().join(".GIT.");
        fs::create_dir(&git).unwrap();
        let error = finish_creation(Some(git.clone()), &plan()).unwrap_err();
        assert!(error.message.contains("Git"));
        assert_eq!(fs::read_dir(git).unwrap().count(), 0);
    }

    #[test]
    fn should_never_replace_an_existing_destination_when_creating_a_file() {
        let directory = TestDir::new();
        directory.write("starboard.yaml", "external writer");
        let error = create_starter_file(
            &fs::canonicalize(directory.path()).unwrap(),
            "starboard.yaml",
            "replace",
        )
        .unwrap_err();
        assert!(error.message.contains("Inspect"));
        assert_eq!(directory.read("starboard.yaml"), "external writer");
    }

    #[test]
    fn should_report_the_original_io_failure_with_partial_creation_recovery() {
        let directory = TestDir::new();
        directory.write("docs", "blocks directory creation");
        let error = create_starter_file(
            &fs::canonicalize(directory.path()).unwrap(),
            "docs/flows/screens.yaml",
            "x",
        )
        .unwrap_err();
        assert!(error.message.contains("docs/flows/screens.yaml"));
        assert!(error.message.contains("Inspect"));
        assert!(error.message.contains("retry"));
        assert_eq!(directory.read("docs"), "blocks directory creation");
    }

    #[test]
    fn should_allow_initialization_only_in_the_local_main_window_compiled_acl() {
        use tauri::ipc::Origin;
        use tauri::utils::acl::{capability::Capability, manifest::Manifest, resolved::Resolved};
        use tauri::utils::platform::Target;
        let manifests: BTreeMap<String, Manifest> =
            serde_json::from_str(include_str!("../gen/schemas/acl-manifests.json")).unwrap();
        let capabilities: BTreeMap<String, Capability> =
            serde_json::from_str(include_str!("../gen/schemas/capabilities.json")).unwrap();
        let resolved = Resolved::resolve(&manifests, capabilities, Target::current()).unwrap();
        let authority = tauri::runtime_authority!(manifests, resolved);
        assert!(authority
            .resolve_access("initialize_project", "main", "main", &Origin::Local)
            .is_some());
        assert!(authority
            .resolve_access("initialize_project", "other", "other", &Origin::Local)
            .is_none());
        assert!(authority
            .resolve_access(
                "initialize_project",
                "main",
                "main",
                &Origin::Remote {
                    url: "https://example.invalid".parse().unwrap()
                }
            )
            .is_none());
    }
}
