//! Contract test for the OS API behind "Open log folder": the command that is
//! built names the OS file manager and the folder. It is not started here; that part is
//! `[manual]` on macOS and Windows (docs/MANUAL-CHECKS.md).
//! Names: `open_folder::command`, `open` / `explorer` / `xdg-open`.

use revamp_presenter_lib::open_folder::command;
use std::path::Path;

#[test]
fn open_folder_command_names_the_os_file_manager_and_the_folder() {
    // Command shape only. Opening the folder is [manual] and is never claimed here.
    let dir = Path::new("some/log/folder");
    let cmd = command(dir);
    let program = cmd.get_program().to_string_lossy().into_owned();
    #[cfg(target_os = "macos")]
    assert_eq!(program, "open");
    #[cfg(target_os = "windows")]
    assert_eq!(program, "explorer");
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    assert_eq!(program, "xdg-open");
    let args: Vec<_> = cmd.get_args().map(|a| a.to_string_lossy().into_owned()).collect();
    assert_eq!(args, vec!["some/log/folder".to_string()]);
}
