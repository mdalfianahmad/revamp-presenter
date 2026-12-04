//! OS-specific: open an https link in the system browser (US-027-AC1, the Tanzil credit).
//! Listed in docs/PLATFORM.md. Host window only, https links only; the link is handed to the
//! OS opener as one argument, never through a shell.

use presenter_core::windows::HOST_LABEL;
use std::ffi::OsStr;
use std::io;
use std::process::Command;
use tauri::{Runtime, Webview};

/// The OS program that opens a link in the default browser.
pub fn opener() -> &'static str {
    #[cfg(target_os = "macos")]
    let program = "open";
    #[cfg(target_os = "windows")]
    let program = "explorer";
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let program = "xdg-open";
    program
}

/// True only for an absolute `https://` link with a host and no whitespace or control character.
pub fn is_https_link(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://") else {
        return false;
    };
    let host_end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let host = &rest[..host_end];
    !host.is_empty() && !host.starts_with(':') && !host.contains('@') && !url.chars().any(|c| c.is_whitespace() || c.is_control())
}

/// The command that opens `url` with `program` (the OS opener, or a stand-in in tests).
pub fn command(program: impl AsRef<OsStr>, url: &str) -> Command {
    let mut cmd = Command::new(program);
    cmd.arg(url);
    cmd
}

/// Starts `program` with the link; refuses anything but an https link.
pub fn open_with(program: impl AsRef<OsStr>, url: &str) -> io::Result<std::process::Child> {
    if !is_https_link(url) {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "only https links are opened"));
    }
    command(program, url).spawn()
}

#[tauri::command]
pub fn open_external<R: Runtime>(webview: Webview<R>, url: String) -> Result<(), String> {
    if webview.label() != HOST_LABEL || webview.window().label() != HOST_LABEL {
        return Err("DENIED: only the host window may use this command".into());
    }
    open_with(opener(), &url).map(|_| ()).map_err(|e| format!("OPEN-URL: {e}"))
}

#[cfg(test)]
mod tests {
    // Contract test for the OS API behind the Tanzil link: the OS opener is started as a child
    // process with the link as its only argument. A stand-in script records what it was given;
    // whether the real browser then shows the page is the OS's job. Names: `open_external::opener`,
    // `open` / `explorer` / `xdg-open`.

    use super::{command, is_https_link, open_with, opener};

    #[test]
    fn us_027_ac1_only_https_links_with_a_host_are_opened() {
        // US-027-AC1
        assert!(is_https_link("https://tanzil.net"));
        assert!(is_https_link("https://tanzil.net/docs/home"));
        for bad in ["http://tanzil.net", "javascript:alert(1)", "file:///etc/passwd", "https://", "https:///x", "https://a b", "https://tanzil.net\n", "ftp://tanzil.net", " https://tanzil.net", "https://user@evil"] {
            assert!(!is_https_link(bad), "{bad:?} must be refused");
            assert!(open_with("/bin/true", bad).is_err(), "{bad:?} must not start anything");
        }
    }

    #[test]
    fn us_027_ac1_the_link_goes_to_the_os_opener_as_one_argument() {
        // US-027-AC1
        let cmd = command(opener(), "https://tanzil.net");
        let program = cmd.get_program().to_string_lossy().into_owned();
        #[cfg(target_os = "macos")]
        assert_eq!(program, "open");
        #[cfg(target_os = "windows")]
        assert_eq!(program, "explorer");
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        assert_eq!(program, "xdg-open");
        let args: Vec<_> = cmd.get_args().map(|a| a.to_string_lossy().into_owned()).collect();
        assert_eq!(args, vec!["https://tanzil.net".to_string()]);
    }

    #[cfg(unix)]
    #[test]
    fn us_027_ac1_a_started_opener_receives_the_link() {
        // US-027-AC1: a stand-in opener (a shell script) is really started and records its argument.
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("open-external-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let out = dir.join("args.txt");
        let script = dir.join("opener.sh");
        std::fs::write(&script, format!("#!/bin/sh\nprintf '%s' \"$1\" > '{}'\n", out.display())).unwrap();
        std::fs::set_permissions(&script, std::fs::Permissions::from_mode(0o755)).unwrap();
        let status = open_with(&script, "https://tanzil.net").unwrap().wait().unwrap();
        assert!(status.success());
        assert_eq!(std::fs::read_to_string(&out).unwrap(), "https://tanzil.net");
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
