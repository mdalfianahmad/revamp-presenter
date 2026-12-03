//! Spike (d): put the audience window fullscreen on a chosen monitor.
//! Mechanism: list monitors (`available_monitors`), pick by name (config `display.target`) or the
//! first non-primary one, create the window hidden and undecorated, move it onto that monitor,
//! then `set_fullscreen_on_monitor` (Windows/Linux) or `set_simple_fullscreen` (macOS: no new
//! Space, hides menu bar and dock), then show it.
//! Run: `xvfb-run -a sh -c 'openbox & sleep 1; cargo run -q'` (Linux) or `cargo run` (macOS / Windows).
//! Optional: SPIKE_MONITOR=<name> picks a monitor by name.

use tauri::{Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder};

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let monitors = app.available_monitors()?;
            for m in &monitors {
                println!("monitor name={:?} position={:?} size={:?} scale={}", m.name(), m.position(), m.size(), m.scale_factor());
            }
            let primary = app.primary_monitor()?;
            let wanted = std::env::var("SPIKE_MONITOR").ok();
            let target = monitors
                .iter()
                .find(|m| wanted.is_some() && m.name() == wanted.as_ref())
                .or_else(|| monitors.iter().find(|m| Some(m.name()) != primary.as_ref().map(|p| p.name())))
                .or(monitors.first())
                .cloned()
                .expect("at least one monitor");
            println!("target monitor: {:?}", target.name());
            let pos = target.position();
            let audience = WebviewWindowBuilder::new(app, "audience", WebviewUrl::App("index.html".into()))
                .title("spike-d audience")
                .decorations(false)
                .visible(false)
                .build()?;
            audience.set_position(PhysicalPosition::new(pos.x, pos.y))?;
            #[cfg(target_os = "macos")]
            audience.set_simple_fullscreen(true)?;
            #[cfg(not(target_os = "macos"))]
            audience.set_fullscreen_on_monitor(PhysicalPosition::new(pos.x as f64, pos.y as f64))?;
            audience.show()?;
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(2));
                let w = handle.get_webview_window("audience").unwrap();
                println!("audience fullscreen={:?} outer_position={:?} outer_size={:?} monitor={:?}",
                    w.is_fullscreen(), w.outer_position(), w.outer_size(), w.current_monitor().map(|m| m.map(|m| m.name().cloned())));
                handle.exit(0);
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("spike d failed to run");
}
