//! OS-specific: open a folder in the OS file manager. Listed in docs/PLATFORM.md.
//! `[manual]` on macOS and Windows (see docs/MANUAL-CHECKS.md).

use std::io;
use std::path::Path;
use std::process::Command;

/// The command that opens `dir` in the OS file manager.
pub fn command(dir: &Path) -> Command {
    #[cfg(target_os = "macos")]
    let program = "open";
    #[cfg(target_os = "windows")]
    let program = "explorer";
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let program = "xdg-open";
    let mut cmd = Command::new(program);
    cmd.arg(dir);
    cmd
}

pub fn open_in_file_manager(dir: &Path) -> io::Result<()> {
    command(dir).spawn().map(|_| ())
}
