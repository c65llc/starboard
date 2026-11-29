// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

//! navigation keeps the window on the app (D16): the main webview may load
//! only the app's own pages, so a link that would take it to a web page
//! (the footer's Docs, say) is refused, and the project open in it stays.
//! The app's own origin is the custom protocol Tauri serves the page and
//! its IPC from: `tauri://localhost` and `ipc://localhost` on macOS and
//! Linux, `http://tauri.localhost` (`https://` when the app asks for it)
//! and `http://ipc.localhost` on Windows and Android. Nothing else is,
//! however it is spelled: no port, no other host, no other scheme.

use tauri::Url;

/// allowed is whether the main webview may navigate to url on this OS.
pub fn allowed(url: &Url) -> bool {
    is_app_url(url, cfg!(any(windows, target_os = "android")))
}

/// is_app_url is whether url is the app's own origin, where Tauri serves
/// it over http(s) (`windows_like`: Windows and Android) or over its own
/// schemes (macOS and Linux).
fn is_app_url(url: &Url, windows_like: bool) -> bool {
    if url.port().is_some() || !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    let host = url.host_str();
    match url.scheme() {
        "tauri" | "ipc" if !windows_like => host == Some("localhost"),
        "http" | "https" if windows_like => {
            host == Some("tauri.localhost")
                || (url.scheme() == "http" && host == Some("ipc.localhost"))
        }
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(s: &str) -> Url {
        Url::parse(s).unwrap()
    }

    #[test]
    fn the_apps_own_pages_and_ipc_are_allowed_on_macos_and_linux() {
        for s in [
            "tauri://localhost",
            "tauri://localhost/index.html",
            "tauri://localhost/index.html#/screens",
            "ipc://localhost/list",
        ] {
            assert!(is_app_url(&url(s), false), "{s}");
        }
    }

    #[test]
    fn the_apps_own_pages_and_ipc_are_allowed_on_windows_and_android() {
        for s in [
            "http://tauri.localhost",
            "http://tauri.localhost/index.html#/flows",
            "https://tauri.localhost/index.html",
            "http://ipc.localhost/list",
        ] {
            assert!(is_app_url(&url(s), true), "{s}");
        }
    }

    #[test]
    fn the_sites_and_every_other_origin_are_refused() {
        for windows_like in [false, true] {
            for s in [
                "https://starboard.uijig.com",
                "https://starboard.uijig.com/docs/",
                "https://github.com/c65llc/starboard",
                "http://localhost:1420/",
                "http://localhost/",
                "http://127.0.0.1/",
                "https://tauri.localhost.example.com/",
                "http://tauri.localhost:8080/",
                "http://user@tauri.localhost/",
                "https://ipc.localhost/list",
                "tauri://example.com/",
                "file:///etc/hosts",
                "data:text/html,hi",
                "javascript:alert(1)",
                "about:blank",
                "mailto:someone@example.com",
            ] {
                assert!(!is_app_url(&url(s), windows_like), "{s} ({windows_like})");
            }
        }
    }

    #[test]
    fn each_os_allows_only_its_own_scheme() {
        assert!(!is_app_url(&url("tauri://localhost/index.html"), true));
        assert!(!is_app_url(&url("ipc://localhost/list"), true));
        assert!(!is_app_url(
            &url("http://tauri.localhost/index.html"),
            false
        ));
        assert!(!is_app_url(&url("http://ipc.localhost/list"), false));
    }

    #[test]
    fn allowed_is_this_oss_rule() {
        let own = if cfg!(any(windows, target_os = "android")) {
            "http://tauri.localhost/index.html"
        } else {
            "tauri://localhost/index.html"
        };
        assert!(allowed(&url(own)));
        assert!(!allowed(&url("https://starboard.uijig.com")));
    }
}
