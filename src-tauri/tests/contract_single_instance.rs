//! Contract test for `tauri-plugin-single-instance` (US-004-AC6, docs/TARGETS.md), the guard
//! behind "one running app" (session 9). On Linux the plugin finds the first instance on the D-Bus
//! session bus, so this test runs on a private bus of its own (`dbus-run-session`) and never
//! meets a real app. Two processes of this binary build an app with the plugin: the second must
//! hand its arguments to the first and exit with code 0 during setup, before it could open a
//! window. `harness = false` because each role is a separate process.
//!
//! The app registers the plugin in `run` only (`src-tauri/src/lib.rs`), through
//! `lifecycle::single_instance`, whose callback shows and focuses the host window; the real
//! second start on macOS and Windows is a manual check (docs/MANUAL-CHECKS.md).

use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::test::{mock_builder, mock_context, noop_assets};

fn say(line: &str) {
    println!("{line}");
    let _ = std::io::stdout().flush();
}

/// A role: build the app with the plugin; the first instance reports what it is handed.
fn instance(role: &str) {
    let mut context = mock_context(noop_assets());
    // The bus name comes from the identifier; use the app's own form (the mock's is not a valid bus name).
    context.config_mut().identifier = "sg.revamp.presenter.contract".into();
    let _app = mock_builder()
        .plugin(tauri_plugin_single_instance::init(|_app, argv, _cwd| say(&format!("HANDED {}", argv[1..].join(" ")))))
        .build(context)
        .expect("app builds");
    say(&format!("SETUP_DONE {role}"));
    if role == "first" {
        loop {
            std::thread::sleep(Duration::from_millis(50));
        }
    }
}

fn spawn(role: &str, lines: &Arc<Mutex<Vec<String>>>) -> std::process::Child {
    let mut child = Command::new(std::env::current_exe().unwrap())
        .arg(format!("--role-{role}"))
        .env("SINGLE_INSTANCE_ROLE", role)
        .stdout(Stdio::piped())
        .spawn()
        .expect("start an instance");
    let out = child.stdout.take().unwrap();
    let lines = lines.clone();
    std::thread::spawn(move || {
        for line in BufReader::new(out).lines().map_while(Result::ok) {
            lines.lock().unwrap().push(line);
        }
    });
    child
}

fn wait_line(lines: &Arc<Mutex<Vec<String>>>, want: &str) -> bool {
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(20) {
        if lines.lock().unwrap().iter().any(|l| l == want) {
            return true;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    false
}

fn contract_a_second_instance_hands_over_and_exits() {
    let first_lines = Arc::new(Mutex::new(Vec::new()));
    let mut first = spawn("first", &first_lines);
    assert!(wait_line(&first_lines, "SETUP_DONE first"), "the first instance starts: {:?}", first_lines.lock().unwrap());

    let second_lines = Arc::new(Mutex::new(Vec::new()));
    let mut second = spawn("second", &second_lines);
    let start = Instant::now();
    let status = loop {
        if let Some(s) = second.try_wait().unwrap() {
            break s;
        }
        if start.elapsed() > Duration::from_secs(20) {
            second.kill().ok();
            first.kill().ok();
            panic!("the second instance did not exit");
        }
        std::thread::sleep(Duration::from_millis(20));
    };
    let handed = wait_line(&first_lines, "HANDED --role-second");
    first.kill().ok();
    first.wait().ok();
    assert!(status.success(), "the second instance exits with code 0: {status:?}");
    assert!(!second_lines.lock().unwrap().iter().any(|l| l.starts_with("SETUP_DONE")), "the second instance stopped during setup: {:?}", second_lines.lock().unwrap());
    assert!(handed, "the first instance was handed the second start's arguments: {:?}", first_lines.lock().unwrap());
}

fn main() {
    if let Ok(role) = std::env::var("SINGLE_INSTANCE_ROLE") {
        instance(&role);
        std::process::exit(0);
    }
    if std::env::var("SINGLE_INSTANCE_PRIVATE_BUS").is_err() {
        // Re-run this binary on a private session bus, so no real app or other test is reached.
        let status = Command::new("dbus-run-session")
            .arg("--")
            .arg(std::env::current_exe().unwrap())
            .env("SINGLE_INSTANCE_PRIVATE_BUS", "1")
            .status()
            .expect("dbus-run-session (package dbus) runs the test on a private session bus");
        std::process::exit(status.code().unwrap_or(1));
    }
    contract_a_second_instance_hands_over_and_exits();
    println!("test contract_a_second_instance_hands_over_and_exits ... ok");
    println!("test result: ok. 1 passed; 0 failed");
}
