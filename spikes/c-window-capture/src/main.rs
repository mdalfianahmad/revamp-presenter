//! Spike (c): can the app capture its OWN window, including a child webview (the Sunnah surface)?
//! Mechanism under test: `xcap::Window::all()` -> find our window by process id and title ->
//! `capture_image()`. Run: `xvfb-run -a cargo run` (Linux X11) or `cargo run` (macOS / Windows).
//! macOS asks for Screen Recording permission the first time (PRD 8.4).

use tauri::{LogicalPosition, LogicalSize, WebviewBuilder, WebviewUrl, WebviewWindowBuilder};

const TITLE: &str = "spike-c capture target";

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let host = WebviewWindowBuilder::new(app, "host", WebviewUrl::App("index.html".into()))
                .title(TITLE)
                .inner_size(800.0, 500.0)
                .build()?;
            // Child webview standing in for the Sunnah surface: a white box at the top right.
            host.as_ref().window().add_child(
                WebviewBuilder::new("child", WebviewUrl::App("child.html".into())),
                LogicalPosition::new(500.0, 0.0),
                LogicalSize::new(300.0, 150.0),
            )?;
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(4));
                let pid = std::process::id();
                match xcap::Window::all() {
                    Err(e) => println!("xcap Window::all: FAILED {e}"),
                    Ok(windows) => {
                        let mine: Vec<_> = windows
                            .into_iter()
                            .filter(|w| w.pid().ok() == Some(pid) && w.title().map(|t| t == TITLE).unwrap_or(false))
                            .collect();
                        println!("own windows found by pid+title: {}", mine.len());
                        if let Some(w) = mine.first() {
                            match w.capture_image() {
                                Err(e) => println!("capture_image: FAILED {e}"),
                                Ok(img) => {
                                    let (cw, ch) = (img.width(), img.height());
                                    let px = |x: u32, y: u32| img.get_pixel(x.min(cw - 1), y.min(ch - 1)).0;
                                    println!("capture_image: OK {cw}x{ch}");
                                    println!("pixel app page (40,40) = {:?}", px(40, 40));
                                    println!("pixel child webview (top right) = {:?}", px(cw - 40, 40));
                                    let _ = img.save("capture.png");
                                }
                            }
                        }
                    }
                }
                handle.exit(0);
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("spike c failed to run");
}
