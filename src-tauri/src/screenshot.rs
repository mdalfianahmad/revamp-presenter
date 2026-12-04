//! Session 8: the window capture and the clipboard for the screenshot flow (US-039).
//!
//! `screenshot_capture` captures the host window as the person sees it, the Sunnah surface
//! included, and answers raw bytes: one line of JSON (`scale`, `image`, `outer`, `inner`, all
//! physical pixels; see `WindowCapture` in `src/platform/bridge.ts`), a newline, then the PNG.
//! The page crops (`src/screenshot/crop.ts`).
//!
//! - macOS and Windows: `xcap` captures the window found by our process id and its title
//!   (SPIKES.md (c)). On macOS this needs the Screen Recording permission.
//! - Linux: WebKitGTK snapshots of the host page and of the Sunnah surface, composed at the
//!   surface's place: the whole host window's content. Used on Linux because `xcap` needs
//!   PipeWire there, which the CI image does not have.
//!
//! Any failure of the window capture, a denied permission included, is `SHOT-CAPTURE` and no image
//! (US-039-AC7, `capture_answer`). Nothing is captured in its place: a snapshot of the Sunnah
//! surface alone is not the host window's content (US-039-AC1).
//!
//! `clipboard_write_png` puts a PNG on the system clipboard as an image (`arboard`); the clipboard
//! is kept for the app's life, because on X11 the owner must stay alive for others to paste.
//!
//! Both commands refuse any caller but the host page.

use presenter_core::windows::HOST_LABEL;
use serde_json::json;
use std::borrow::Cow;
use std::sync::Mutex;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{Manager, Runtime, State, Webview, Window};

/// Where the page sits in the captured image, and at what scale.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Geometry {
    pub scale: f64,
    pub image: (u32, u32),
    pub outer: (i32, i32),
    pub inner: (i32, i32, u32, u32),
}

/// A capture: the geometry and the PNG.
pub struct Shot {
    pub geometry: Geometry,
    pub png: Vec<u8>,
}

/// The raw answer of `screenshot_capture`: one line of JSON, a newline, the PNG bytes.
pub fn frame(shot: &Shot) -> Vec<u8> {
    let g = shot.geometry;
    let header = json!({
        "scale": g.scale,
        "image": { "width": g.image.0, "height": g.image.1 },
        "outer": { "x": g.outer.0, "y": g.outer.1 },
        "inner": { "x": g.inner.0, "y": g.inner.1, "width": g.inner.2, "height": g.inner.3 },
    });
    let mut out = header.to_string().into_bytes();
    out.push(b'\n');
    out.extend_from_slice(&shot.png);
    out
}

/// Encode 8-bit RGBA pixels as a PNG.
pub fn encode_png(width: u32, height: u32, rgba: &[u8]) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    {
        let mut enc = png::Encoder::new(&mut out, width, height);
        enc.set_color(png::ColorType::Rgba);
        enc.set_depth(png::BitDepth::Eight);
        let mut writer = enc.write_header().map_err(|e| e.to_string())?;
        writer.write_image_data(rgba).map_err(|e| e.to_string())?;
    }
    Ok(out)
}

/// Decode a PNG to 8-bit RGBA pixels: (width, height, pixels).
pub fn decode_png(bytes: &[u8]) -> Result<(u32, u32, Vec<u8>), String> {
    let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes));
    decoder.set_transformations(png::Transformations::normalize_to_color8() | png::Transformations::ALPHA);
    let mut reader = decoder.read_info().map_err(|e| e.to_string())?;
    let mut buf = vec![0; reader.output_buffer_size().ok_or("the image is too large")?];
    let info = reader.next_frame(&mut buf).map_err(|e| e.to_string())?;
    buf.truncate(info.buffer_size());
    let rgba = match info.color_type {
        png::ColorType::Rgba => buf,
        png::ColorType::GrayscaleAlpha => buf.chunks(2).flat_map(|p| [p[0], p[0], p[0], p[1]]).collect(),
        other => return Err(format!("unexpected colour type {other:?}")),
    };
    Ok((info.width, info.height, rgba))
}

/// Pixels of one image, 8-bit RGBA, with its size (the Linux composition).
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub struct Pixels {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}

/// Copy `top` into `base` with its top left at (`x`, `y`), clipped to `base` (the Linux composition).
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn place(base: &mut Pixels, top: &Pixels, x: i64, y: i64) {
    for row in 0..top.height as i64 {
        let by = y + row;
        if by < 0 || by >= base.height as i64 {
            continue;
        }
        for col in 0..top.width as i64 {
            let bx = x + col;
            if bx < 0 || bx >= base.width as i64 {
                continue;
            }
            let s = ((row * top.width as i64 + col) * 4) as usize;
            let d = ((by * base.width as i64 + bx) * 4) as usize;
            base.rgba[d..d + 4].copy_from_slice(&top.rgba[s..s + 4]);
        }
    }
}

/// The answer of `screenshot_capture`: the window capture, run once, as one frame; any failure
/// (permission denied or any other) is `SHOT-CAPTURE` with the detail, and no image (US-039-AC7).
/// The capturer is injected so this runs in tests on every OS.
pub async fn capture_answer<C, CF>(window_capture: C) -> Result<Vec<u8>, String>
where
    C: FnOnce() -> CF,
    CF: std::future::Future<Output = Result<Shot, String>>,
{
    let shot = window_capture().await.map_err(|e| format!("SHOT-CAPTURE: {e}"))?;
    Ok(frame(&shot))
}

/// Test seam for the real-window test (`src-tauri/tests/us_039_capture.rs`): when a test manages
/// this state and puts an error in it, the window capture fails with that error instead of
/// running. The app never manages it, so in the app the capture always runs.
#[derive(Default)]
pub struct CaptureFault(pub Mutex<Option<String>>);

fn host_page<R: Runtime>(caller: &Webview<R>) -> Result<Window<R>, String> {
    if caller.label() != HOST_LABEL {
        return Err("SHOT-DENIED: only the host page may capture the window or use the clipboard".into());
    }
    Ok(caller.window())
}

#[cfg(target_os = "linux")]
mod capture {
    //! Linux: WebKitGTK snapshots, composed (see the module comment above).
    use super::{encode_png, place, Geometry, Pixels, Shot};
    use crate::sunnah::{self, Mechanism, SunnahState, SUNNAH_FALLBACK_LABEL, SUNNAH_LABEL};
    use presenter_core::windows::HOST_LABEL;
    use tauri::{Manager, Runtime, Webview, Window};
    use webkit2gtk::{SnapshotOptions, SnapshotRegion, WebViewExt};

    fn surface_pixels(surface: cairo::Surface) -> Result<Pixels, String> {
        let mut image = cairo::ImageSurface::try_from(surface).map_err(|_| "the snapshot is not an image surface".to_string())?;
        if image.format() != cairo::Format::ARgb32 && image.format() != cairo::Format::Rgb24 {
            return Err(format!("unexpected snapshot format {:?}", image.format()));
        }
        let (width, height, stride) = (image.width() as u32, image.height() as u32, image.stride() as usize);
        let opaque = image.format() == cairo::Format::Rgb24;
        let data = image.data().map_err(|e| e.to_string())?;
        let mut rgba = Vec::with_capacity((width * height * 4) as usize);
        for y in 0..height as usize {
            for x in 0..width as usize {
                // Cairo ARGB32 is a native-endian u32, premultiplied.
                let i = y * stride + x * 4;
                let px = u32::from_ne_bytes([data[i], data[i + 1], data[i + 2], data[i + 3]]);
                let a = if opaque { 255 } else { (px >> 24) & 0xff };
                let un = |c: u32| (c * 255 + a / 2).checked_div(a).map_or(0, |v| v.min(255) as u8);
                rgba.extend_from_slice(&[un((px >> 16) & 0xff), un((px >> 8) & 0xff), un(px & 0xff), a as u8]);
            }
        }
        Ok(Pixels { width, height, rgba })
    }

    /// The visible part of one webview, taken on the main thread.
    async fn snapshot<R: Runtime>(webview: &Webview<R>) -> Result<Pixels, String> {
        let (tx, mut rx) = tauri::async_runtime::channel::<Result<Pixels, String>>(1);
        webview
            .with_webview(move |platform| {
                let view = platform.inner();
                view.snapshot(SnapshotRegion::Visible, SnapshotOptions::NONE, None::<&webkit2gtk::gio::Cancellable>, move |result| {
                    let pixels = result.map_err(|e| e.to_string()).and_then(surface_pixels);
                    let _ = tx.try_send(pixels);
                });
            })
            .map_err(|e| e.to_string())?;
        rx.recv().await.ok_or_else(|| "the snapshot did not answer".to_string())?
    }

    pub async fn capture<R: Runtime>(window: &Window<R>) -> Result<Shot, String> {
        let app = window.app_handle();
        let host = app.get_webview(HOST_LABEL).ok_or("no host page")?;
        let factor = window.scale_factor().map_err(|e| e.to_string())?;
        let origin = window.inner_position().map_err(|e| e.to_string())?;
        let inner = window.inner_size().map_err(|e| e.to_string())?;
        let mut base = snapshot(&host).await?;
        // The snapshot's own pixels per CSS pixel (WebKitGTK gives device pixels).
        let scale = base.width as f64 / (inner.width as f64 / factor);
        if let Some((mechanism, b)) = sunnah::shown(&app.state::<SunnahState>()) {
            let surface = match mechanism {
                Mechanism::ChildWebview => app.get_webview(SUNNAH_LABEL),
                Mechanism::OwnedWindow => app.get_webview(SUNNAH_FALLBACK_LABEL),
            };
            // A shown surface that cannot be found is a failed capture, never an image without it.
            let surface = surface.ok_or("the Sunnah surface is gone")?;
            let top = snapshot(&surface).await?;
            place(&mut base, &top, (b.x * scale).round() as i64, (b.y * scale).round() as i64);
        }
        let png = encode_png(base.width, base.height, &base.rgba)?;
        let geometry = Geometry {
            scale,
            image: (base.width, base.height),
            outer: (origin.x, origin.y),
            inner: (origin.x, origin.y, base.width, base.height),
        };
        Ok(Shot { geometry, png })
    }
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
mod capture {
    //! macOS and Windows: `xcap` (SPIKES.md (c)). If it fails, the command answers `SHOT-CAPTURE`.
    use super::{encode_png, Geometry, Shot};
    use tauri::{Runtime, Window};

    pub async fn capture<R: Runtime>(window: &Window<R>) -> Result<Shot, String> {
        let title = window.title().map_err(|e| e.to_string())?;
        let scale = window.scale_factor().map_err(|e| e.to_string())?;
        let outer = window.outer_position().map_err(|e| e.to_string())?;
        let origin = window.inner_position().map_err(|e| e.to_string())?;
        let inner = window.inner_size().map_err(|e| e.to_string())?;
        let pid = std::process::id();
        let image = tauri::async_runtime::spawn_blocking(move || -> Result<(u32, u32, Vec<u8>), String> {
            let windows = xcap::Window::all().map_err(|e| e.to_string())?;
            let own = windows
                .into_iter()
                .find(|w| w.pid().ok() == Some(pid) && w.title().ok().as_deref() == Some(title.as_str()))
                .ok_or("the app's window was not found")?;
            let img = own.capture_image().map_err(|e| e.to_string())?;
            Ok((img.width(), img.height(), img.into_raw()))
        })
        .await
        .map_err(|e| e.to_string())??;
        let png = encode_png(image.0, image.1, &image.2)?;
        let geometry = Geometry {
            scale,
            image: (image.0, image.1),
            outer: (outer.x, outer.y),
            inner: (origin.x, origin.y, inner.width, inner.height),
        };
        Ok(Shot { geometry, png })
    }
}

/// Capture the host window (US-039-AC1). Fails with `SHOT-CAPTURE` (US-039-AC7).
#[tauri::command]
pub async fn screenshot_capture<R: Runtime>(webview: Webview<R>) -> Result<Response, String> {
    let window = host_page(&webview)?;
    let fault = webview.try_state::<CaptureFault>().and_then(|f| f.0.lock().ok().and_then(|g| g.clone()));
    let answer = capture_answer(|| async {
        match fault {
            Some(error) => Err(error),
            None => capture::capture(&window).await,
        }
    })
    .await?;
    Ok(Response::new(answer))
}

/// The system clipboard, opened at first use and kept (see the module comment).
#[derive(Default)]
pub struct ClipboardState(Mutex<Option<arboard::Clipboard>>);

/// Put a PNG on the clipboard as an image.
pub fn write_png(state: &ClipboardState, png: &[u8]) -> Result<(), String> {
    let (width, height, rgba) = decode_png(png)?;
    let mut guard = state.0.lock().map_err(|e| e.to_string())?;
    if guard.is_none() {
        *guard = Some(arboard::Clipboard::new().map_err(|e| e.to_string())?);
    }
    let clipboard = guard.as_mut().ok_or("no clipboard")?;
    clipboard
        .set_image(arboard::ImageData { width: width as usize, height: height as usize, bytes: Cow::Owned(rgba) })
        .map_err(|e| e.to_string())
}

/// Copy (US-039-AC4): the PNG comes as the raw request body. Fails with `SHOT-COPY`.
#[tauri::command]
pub fn clipboard_write_png<R: Runtime>(webview: Webview<R>, state: State<'_, ClipboardState>, request: Request<'_>) -> Result<(), String> {
    host_page(&webview)?;
    let InvokeBody::Raw(png) = request.body() else {
        return Err("SHOT-COPY: expected the PNG as raw bytes".into());
    };
    write_png(&state, png).map_err(|e| format!("SHOT-COPY: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pattern(w: u32, h: u32) -> Vec<u8> {
        (0..h).flat_map(|y| (0..w).flat_map(move |x| [x as u8, y as u8, (x ^ y) as u8, 255])).collect()
    }

    #[test]
    fn us_039_ac3_the_capture_answer_is_one_json_line_then_the_png() {
        // US-039-AC3: the page reads the geometry it crops with from this header.
        let png = encode_png(3, 2, &pattern(3, 2)).unwrap();
        let shot = Shot { geometry: Geometry { scale: 1.25, image: (3, 2), outer: (10, -4), inner: (10, 31, 3, 2) }, png: png.clone() };
        let bytes = frame(&shot);
        let cut = bytes.iter().position(|b| *b == b'\n').unwrap();
        let header: serde_json::Value = serde_json::from_slice(&bytes[..cut]).unwrap();
        assert_eq!(
            header,
            json!({ "scale": 1.25, "image": { "width": 3, "height": 2 }, "outer": { "x": 10, "y": -4 }, "inner": { "x": 10, "y": 31, "width": 3, "height": 2 } })
        );
        assert_eq!(&bytes[cut + 1..], &png[..]);
    }

    #[test]
    fn us_039_ac4_png_encodes_and_decodes_pixel_for_pixel() {
        // US-039-AC4 (contract for `png`): what the clipboard gets is exactly the crop.
        let rgba = pattern(37, 19);
        let png = encode_png(37, 19, &rgba).unwrap();
        assert_eq!(&png[..8], b"\x89PNG\r\n\x1a\n");
        assert_eq!(decode_png(&png).unwrap(), (37, 19, rgba));
    }

    #[test]
    fn us_039_ac4_a_png_without_alpha_decodes_to_opaque_rgba() {
        // US-039-AC4: canvases may write RGB PNGs.
        let mut out = Vec::new();
        {
            let mut enc = png::Encoder::new(&mut out, 2, 1);
            enc.set_color(png::ColorType::Rgb);
            enc.set_depth(png::BitDepth::Eight);
            enc.write_header().unwrap().write_image_data(&[1, 2, 3, 4, 5, 6]).unwrap();
        }
        assert_eq!(decode_png(&out).unwrap(), (2, 1, vec![1, 2, 3, 255, 4, 5, 6, 255]));
    }

    #[test]
    fn us_039_ac4_bytes_that_are_not_a_png_are_refused_and_nothing_is_copied() {
        // US-039-AC4: a bad body never reaches the clipboard.
        let state = ClipboardState::default();
        assert!(write_png(&state, b"not a png").is_err());
        assert!(state.0.lock().unwrap().is_none(), "the clipboard was not even opened");
    }

    fn ok_shot(tag: u32) -> Shot {
        Shot { geometry: Geometry { scale: 1.0, image: (tag, 1), outer: (0, 0), inner: (0, 0, tag, 1) }, png: vec![tag as u8] }
    }

    #[test]
    fn us_039_ac1_a_window_capture_that_works_is_the_answer() {
        // US-039-AC1: the answer is the window capture itself, framed.
        let answer = tauri::async_runtime::block_on(capture_answer(|| async { Ok(ok_shot(1)) })).unwrap();
        assert_eq!(answer, frame(&ok_shot(1)));
    }

    #[test]
    fn us_039_ac7_when_the_window_capture_fails_the_command_answers_shot_capture_and_no_image() {
        // US-039-AC7: permission denied, or any other failure of the window capture, is SHOT-CAPTURE
        // with no image. Nothing else is captured in its place (no webview snapshot fallback).
        for error in ["xcap: permission denied", "the app's window was not found", "the snapshot did not answer"] {
            let tried = std::cell::Cell::new(0);
            let answer = tauri::async_runtime::block_on(capture_answer(|| {
                tried.set(tried.get() + 1);
                async move { Err::<Shot, String>(error.into()) }
            }));
            let err = answer.expect_err("a failed window capture gives no image");
            assert!(err.starts_with("SHOT-CAPTURE: "), "{err}");
            assert!(err.contains(error), "the technical detail is kept for the log: {err}");
            assert_eq!(tried.get(), 1, "the window capture is tried once and nothing replaces it");
        }
    }

    #[test]
    fn us_039_ac1_a_surface_partly_outside_the_page_is_clipped_to_the_page() {
        // US-039-AC1 (Linux composition): the surface may extend past the page while the window shrinks.
        let mut base = Pixels { width: 4, height: 3, rgba: [0, 0, 0, 255].repeat(12) };
        let top = Pixels { width: 3, height: 3, rgba: [9, 9, 9, 255].repeat(9) };
        place(&mut base, &top, 2, 1);
        let at = |x: usize, y: usize| base.rgba[(y * 4 + x) * 4..(y * 4 + x) * 4 + 4].to_vec();
        assert_eq!(at(3, 2), vec![9, 9, 9, 255]);
        assert_eq!(at(2, 1), vec![9, 9, 9, 255]);
        assert_eq!(at(1, 1), vec![0, 0, 0, 255]);
        assert_eq!(at(3, 0), vec![0, 0, 0, 255]);
    }

    #[test]
    fn us_039_ac4_the_clipboard_holds_the_png_as_an_image() {
        // US-039-AC4 (contract for `arboard`): needs a display; CI runs `cargo test` under xvfb-run.
        // Without one this test FAILS; it never skips.
        let rgba = pattern(23, 11);
        let state = ClipboardState::default();
        write_png(&state, &encode_png(23, 11, &rgba).unwrap()).expect("the clipboard takes the image");
        let mut guard = state.0.lock().unwrap();
        let back = guard.as_mut().unwrap().get_image().expect("the clipboard gives the image back");
        assert_eq!((back.width, back.height), (23, 11));
        assert_eq!(back.bytes.as_ref(), &rgba[..]);
    }
}
