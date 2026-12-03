//! Session 8: the window capture and the clipboard for the screenshot flow (US-039).
//!
//! `screenshot_capture` captures the host window as the person sees it, the Sunnah surface
//! included, and answers raw bytes: one line of JSON (`scale`, `image`, `outer`, `inner`, all
//! physical pixels; see `WindowCapture` in `src/platform/bridge.ts`), a newline, then the PNG.
//! The page crops (`src/screenshot/crop.ts`).
//!
//! - macOS and Windows: `xcap` captures the window found by our process id and its title
//!   (SPIKES.md (c)). On macOS this needs the Screen Recording permission. If `xcap` fails, the
//!   fallback of spike (c) captures the Sunnah surface alone with the native webview snapshot
//!   (WKWebView `takeSnapshot`, WebView2 `CapturePreview`), placed on a page-sized image; only if
//!   that fails too does the host show `SHOT-CAPTURE` (PRD 8.4, `capture_with_fallback`).
//! - Linux: WebKitGTK snapshots of the host page and of the Sunnah surface, composed at the
//!   surface's place. This is spike (c)'s fallback (the native webview snapshot), used on Linux
//!   because `xcap` needs PipeWire there, which the CI image does not have.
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
use tauri::{Runtime, State, Webview, Window};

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

/// Set (to any value) in the environment of the app on macOS or Windows, the window capture is
/// treated as failed, so the fallback runs. Only for the manual check of the fallback
/// (`docs/MANUAL-CHECKS.md`, capture fallback steps); nothing in the app sets it.
#[cfg_attr(target_os = "linux", allow(dead_code))]
pub const FALLBACK_ONLY_ENV: &str = "REVAMP_CAPTURE_FALLBACK_ONLY";

/// Pixels of one image, 8-bit RGBA, with its size.
pub struct Pixels {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}

/// Copy `top` into `base` with its top left at (`x`, `y`), clipped to `base`.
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

/// Spike (c)'s decision: the window capture; if it fails, the snapshot of the Sunnah surface alone;
/// if that fails too, an error naming both (the command answers it as `SHOT-CAPTURE`, US-039-AC7).
/// The fallback is started only after the primary failed. Both capturers are injected, so this runs
/// in tests on every OS; on macOS and Windows they are `xcap` and the native webview snapshot.
pub async fn capture_with_fallback<P, PF, F, FF>(primary: P, fallback: F) -> Result<Shot, String>
where
    P: FnOnce() -> PF,
    PF: std::future::Future<Output = Result<Shot, String>>,
    F: FnOnce() -> FF,
    FF: std::future::Future<Output = Result<Shot, String>>,
{
    match primary().await {
        Ok(shot) => Ok(shot),
        Err(first) => fallback().await.map_err(|second| format!("{first}; fallback: {second}")),
    }
}

/// The fallback's capture: an image the size of the page (`page`, CSS px) at the snapshot's own
/// scale, opaque black (nothing captured there), with the Sunnah surface's snapshot (`png`) at the
/// surface's place (`surface`, CSS px). The page starts at the image's top left, as in the Linux
/// composition, so the page crops it the same way (`src/screenshot/crop.ts`).
pub fn fallback_shot(page: (f64, f64), surface: crate::sunnah::Bounds, png: &[u8]) -> Result<Shot, String> {
    let (width, height, rgba) = decode_png(png)?;
    if !(surface.width > 0.0) || width == 0 || height == 0 {
        return Err("the Sunnah surface has no size".into());
    }
    let scale = width as f64 / surface.width;
    let (pw, ph) = ((page.0 * scale).round() as u32, (page.1 * scale).round() as u32);
    let mut base = Pixels { width: pw, height: ph, rgba: [0, 0, 0, 255].repeat((pw as usize) * (ph as usize)) };
    let top = Pixels { width, height, rgba };
    place(&mut base, &top, (surface.x * scale).round() as i64, (surface.y * scale).round() as i64);
    let png = encode_png(base.width, base.height, &base.rgba)?;
    let geometry = Geometry { scale, image: (pw, ph), outer: (0, 0), inner: (0, 0, pw, ph) };
    Ok(Shot { geometry, png })
}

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
            if let Some(surface) = surface {
                let top = snapshot(&surface).await?;
                place(&mut base, &top, (b.x * scale).round() as i64, (b.y * scale).round() as i64);
            }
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
    //! macOS and Windows: `xcap` (SPIKES.md (c)). If it fails, spike (c)'s fallback: the native
    //! snapshot of the Sunnah surface alone (WKWebView `takeSnapshot` on macOS, WebView2
    //! `CapturePreview` on Windows), which covers the hadith case but not the whole window. Only
    //! when that fails too does the command answer `SHOT-CAPTURE` (`capture_with_fallback`).
    use super::{capture_with_fallback, encode_png, fallback_shot, Geometry, Shot};
    use crate::sunnah::{self, Mechanism, SunnahState, SUNNAH_FALLBACK_LABEL, SUNNAH_LABEL};
    use tauri::{Manager, Runtime, Window};

    async fn window_capture<R: Runtime>(window: &Window<R>) -> Result<Shot, String> {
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

    /// The fallback: the shown Sunnah surface's own snapshot, placed on a page-sized image.
    async fn surface_capture<R: Runtime>(window: &Window<R>) -> Result<Shot, String> {
        let app = window.app_handle();
        let (mechanism, bounds) = sunnah::shown(&app.state::<SunnahState>()).ok_or("no Sunnah surface is shown")?;
        let label = match mechanism {
            Mechanism::ChildWebview => SUNNAH_LABEL,
            Mechanism::OwnedWindow => SUNNAH_FALLBACK_LABEL,
        };
        let surface = app.get_webview(label).ok_or("the Sunnah surface is gone")?;
        let factor = window.scale_factor().map_err(|e| e.to_string())?;
        let inner = window.inner_size().map_err(|e| e.to_string())?;
        let png = snapshot::surface_png(&surface).await?;
        fallback_shot((inner.width as f64 / factor, inner.height as f64 / factor), bounds, &png)
    }

    pub async fn capture<R: Runtime>(window: &Window<R>) -> Result<Shot, String> {
        let primary = || async {
            if std::env::var_os(super::FALLBACK_ONLY_ENV).is_some() {
                return Err(format!("{} is set", super::FALLBACK_ONLY_ENV));
            }
            window_capture(window).await
        };
        capture_with_fallback(primary, || surface_capture(window)).await
    }

    #[cfg(target_os = "macos")]
    mod snapshot {
        //! WKWebView `takeSnapshotWithConfiguration:completionHandler:` (visible area, at the
        //! display's backing scale), as PNG bytes.
        use block2::RcBlock;
        use objc2_app_kit::{NSBitmapImageFileType, NSBitmapImageRep, NSImage};
        use objc2_foundation::{NSDictionary, NSError};
        use objc2_web_kit::WKWebView;
        use tauri::{Runtime, Webview};

        fn png_of(image: &NSImage) -> Result<Vec<u8>, String> {
            let tiff = image.TIFFRepresentation().ok_or("the snapshot has no bitmap")?;
            let rep = NSBitmapImageRep::imageRepWithData(&tiff).ok_or("the snapshot could not be read")?;
            // SAFETY: an empty properties dictionary is a valid argument.
            let png = unsafe { rep.representationUsingType_properties(NSBitmapImageFileType::PNG, &NSDictionary::new()) }
                .ok_or("the snapshot could not be encoded")?;
            Ok(png.to_vec())
        }

        pub async fn surface_png<R: Runtime>(webview: &Webview<R>) -> Result<Vec<u8>, String> {
            let (tx, mut rx) = tauri::async_runtime::channel::<Result<Vec<u8>, String>>(1);
            webview
                .with_webview(move |platform| {
                    // SAFETY: on macOS `inner()` is this webview's WKWebView; this runs on the main thread.
                    let view = unsafe { &*(platform.inner() as *const WKWebView) };
                    let handler = RcBlock::new(move |image: *mut NSImage, _error: *mut NSError| {
                        // SAFETY: WebKit passes a valid NSImage, or null on failure.
                        let result = unsafe { image.as_ref() }.ok_or_else(|| "takeSnapshot gave no image".to_string()).and_then(png_of);
                        let _ = tx.try_send(result);
                    });
                    // SAFETY: a nil configuration snapshots the visible area; the block is retained by WebKit.
                    unsafe { view.takeSnapshotWithConfiguration_completionHandler(None, &handler) };
                })
                .map_err(|e| e.to_string())?;
            rx.recv().await.ok_or_else(|| "the snapshot did not answer".to_string())?
        }
    }

    #[cfg(target_os = "windows")]
    mod snapshot {
        //! WebView2 `ICoreWebView2::CapturePreview` (visible area, PNG) into a memory stream.
        use tauri::{Runtime, Webview};
        use webview2_com::CapturePreviewCompletedHandler;
        use webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG;
        use windows::Win32::System::Com::{IStream, STREAM_SEEK_SET};
        use windows::Win32::UI::Shell::SHCreateMemStream;

        fn read_all(stream: &IStream) -> windows::core::Result<Vec<u8>> {
            // SAFETY: plain COM calls on a stream this module created.
            unsafe { stream.Seek(0, STREAM_SEEK_SET, None)? };
            let mut out = Vec::new();
            let mut buf = vec![0u8; 64 * 1024];
            loop {
                let mut read = 0u32;
                // SAFETY: `buf` is valid for `buf.len()` bytes; `read` receives the count.
                unsafe { stream.Read(buf.as_mut_ptr().cast(), buf.len() as u32, Some(&mut read)).ok()? };
                if read == 0 {
                    break;
                }
                out.extend_from_slice(&buf[..read as usize]);
            }
            Ok(out)
        }

        pub async fn surface_png<R: Runtime>(webview: &Webview<R>) -> Result<Vec<u8>, String> {
            let (tx, mut rx) = tauri::async_runtime::channel::<Result<Vec<u8>, String>>(1);
            webview
                .with_webview(move |platform| {
                    let reply = tx.clone();
                    let start = move || -> Result<(), String> {
                        // SAFETY: COM calls on the UI thread, which owns this controller.
                        let core = unsafe { platform.controller().CoreWebView2() }.map_err(|e| e.to_string())?;
                        // SAFETY: an empty memory stream.
                        let stream = unsafe { SHCreateMemStream(None) }.ok_or("no memory stream")?;
                        let kept = stream.clone();
                        let handler = CapturePreviewCompletedHandler::create(Box::new(move |result| {
                            let png = result.and_then(|()| read_all(&kept)).map_err(|e| e.to_string());
                            let _ = reply.try_send(png);
                            Ok(())
                        }));
                        // SAFETY: the stream and the handler live until the handler has run.
                        unsafe { core.CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG, &stream, &handler) }.map_err(|e| e.to_string())
                    };
                    if let Err(e) = start() {
                        let _ = tx.try_send(Err(e));
                    }
                })
                .map_err(|e| e.to_string())?;
            rx.recv().await.ok_or_else(|| "the snapshot did not answer".to_string())?
        }
    }
}

/// Capture the host window (US-039-AC1). Fails with `SHOT-CAPTURE` (US-039-AC7).
#[tauri::command]
pub async fn screenshot_capture<R: Runtime>(webview: Webview<R>) -> Result<Response, String> {
    let window = host_page(&webview)?;
    let shot = capture::capture(&window).await.map_err(|e| format!("SHOT-CAPTURE: {e}"))?;
    Ok(Response::new(frame(&shot)))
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

    // The decision "primary failed → fallback → error" (spike (c)), with injected capturers: the
    // real ones (`xcap`, the native webview snapshot) only run on macOS and Windows.
    fn ok_shot(tag: u32) -> Shot {
        Shot { geometry: Geometry { scale: 1.0, image: (tag, 1), outer: (0, 0), inner: (0, 0, tag, 1) }, png: vec![tag as u8] }
    }

    #[test]
    fn us_039_ac1_a_primary_capture_that_works_is_used_and_the_fallback_is_not_tried() {
        // US-039-AC1
        let tried = std::cell::Cell::new(0);
        let shot = tauri::async_runtime::block_on(capture_with_fallback(
            || async { Ok(ok_shot(1)) },
            || {
                tried.set(tried.get() + 1);
                async { Ok(ok_shot(2)) }
            },
        ))
        .unwrap();
        assert_eq!(shot.png, vec![1], "the primary capture is the answer");
        assert_eq!(tried.get(), 0, "the fallback is never started when the primary works");
    }

    #[test]
    fn us_039_ac1_when_the_window_capture_fails_the_surface_snapshot_is_used() {
        // US-039-AC1
        let tried = std::cell::Cell::new(0);
        let shot = tauri::async_runtime::block_on(capture_with_fallback(
            || async { Err::<Shot, String>("xcap: permission denied".into()) },
            || {
                tried.set(tried.get() + 1);
                async { Ok(ok_shot(2)) }
            },
        ))
        .unwrap();
        assert_eq!(shot.png, vec![2], "the fallback's capture is the answer");
        assert_eq!(tried.get(), 1, "the fallback is tried exactly once");
    }

    #[test]
    fn us_039_ac7_when_both_captures_fail_the_capture_fails_naming_both() {
        // US-039-AC7: the command turns this error into SHOT-CAPTURE.
        let err = tauri::async_runtime::block_on(capture_with_fallback(
            || async { Err::<Shot, String>("xcap: permission denied".into()) },
            || async { Err::<Shot, String>("no Sunnah surface to snapshot".into()) },
        ))
        .err()
        .expect("both failed, so the capture fails");
        assert!(err.contains("xcap: permission denied") && err.contains("no Sunnah surface to snapshot"), "{err}");
    }

    fn solid(w: u32, h: u32, px: [u8; 4]) -> Vec<u8> {
        encode_png(w, h, &px.repeat((w * h) as usize)).unwrap()
    }

    fn pixel(rgba: &[u8], width: u32, x: u32, y: u32) -> [u8; 4] {
        let i = ((y * width + x) * 4) as usize;
        [rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]]
    }

    #[test]
    fn us_039_ac1_the_fallback_image_is_the_page_with_the_surface_snapshot_at_its_place() {
        // US-039-AC1: page 100x50 CSS px, surface at (20,10) 40x20 CSS px, snapshot taken at 2x.
        let red = [122, 20, 22, 255];
        let surface = crate::sunnah::Bounds { x: 20.0, y: 10.0, width: 40.0, height: 20.0 };
        let shot = fallback_shot((100.0, 50.0), surface, &solid(80, 40, red)).unwrap();
        assert_eq!(shot.geometry, Geometry { scale: 2.0, image: (200, 100), outer: (0, 0), inner: (0, 0, 200, 100) });
        let (w, h, rgba) = decode_png(&shot.png).unwrap();
        assert_eq!((w, h), (200, 100));
        for (x, y) in [(40, 20), (119, 59), (80, 40)] {
            assert_eq!(pixel(&rgba, w, x, y), red, "inside the surface at {x},{y}");
        }
        for (x, y) in [(39, 20), (120, 59), (40, 19), (40, 60), (0, 0), (199, 99)] {
            assert_eq!(pixel(&rgba, w, x, y), [0, 0, 0, 255], "outside the surface at {x},{y}: opaque black, nothing captured");
        }
    }

    #[test]
    fn us_039_ac3_the_fallback_image_at_a_scale_that_is_not_whole_rounds_to_whole_pixels() {
        // US-039-AC3: 1.25 (a 125 % Windows display), sizes that do not multiply to whole pixels.
        let surface = crate::sunnah::Bounds { x: 10.0, y: 6.0, width: 80.0, height: 40.0 };
        let shot = fallback_shot((101.0, 51.0), surface, &solid(100, 50, [1, 2, 3, 255])).unwrap();
        assert_eq!(shot.geometry.scale, 1.25);
        assert_eq!(shot.geometry.image, (126, 64), "101 x 1.25 = 126.25 and 51 x 1.25 = 63.75 round to 126 x 64");
        let (w, _, rgba) = decode_png(&shot.png).unwrap();
        assert_eq!(pixel(&rgba, w, 13, 8), [1, 2, 3, 255], "the surface starts at round(10 x 1.25), round(6 x 1.25)");
        assert_eq!(pixel(&rgba, w, 12, 8), [0, 0, 0, 255]);
    }

    #[test]
    fn us_039_ac7_a_fallback_snapshot_that_is_not_a_png_or_has_no_size_fails() {
        // US-039-AC7: a bad snapshot is a failed capture, never a wrong image.
        let surface = crate::sunnah::Bounds { x: 0.0, y: 0.0, width: 40.0, height: 20.0 };
        assert!(fallback_shot((100.0, 50.0), surface, b"not a png").is_err());
        let empty = crate::sunnah::Bounds { x: 0.0, y: 0.0, width: 0.0, height: 20.0 };
        assert!(fallback_shot((100.0, 50.0), empty, &solid(1, 1, [0, 0, 0, 255])).is_err(), "a surface with no width");
    }

    #[test]
    fn us_039_ac1_a_surface_partly_outside_the_page_is_clipped_to_the_page() {
        // US-039-AC1: the surface may extend past the page while the window shrinks.
        let surface = crate::sunnah::Bounds { x: 80.0, y: 40.0, width: 40.0, height: 20.0 };
        let shot = fallback_shot((100.0, 50.0), surface, &solid(40, 20, [9, 9, 9, 255])).unwrap();
        let (w, h, rgba) = decode_png(&shot.png).unwrap();
        assert_eq!((w, h), (100, 50));
        assert_eq!(pixel(&rgba, w, 99, 49), [9, 9, 9, 255]);
        assert_eq!(pixel(&rgba, w, 79, 39), [0, 0, 0, 255]);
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
