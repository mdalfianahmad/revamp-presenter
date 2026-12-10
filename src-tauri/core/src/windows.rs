//! Startup window specification: which windows the app creates on start.
//! The Tauri shell (`src-tauri/src/lib.rs`) builds exactly these windows.

/// Window label of the host (private control) window.
pub const HOST_LABEL: &str = "host";
/// Window label of the audience (public display) window.
pub const AUDIENCE_LABEL: &str = "audience";
/// Product name, also the host window title (PRD US-001-AC1).
pub const APP_TITLE: &str = "Revamp Presenter";

/// One window the app creates on start.
#[derive(Debug, Clone, PartialEq)]
pub struct WindowSpec {
    pub label: &'static str,
    pub title: &'static str,
    /// Page inside the bundle the window loads.
    pub url: &'static str,
    pub width: f64,
    pub height: f64,
    pub visible: bool,
}

/// The windows created on start, in creation order: host first, then audience.
/// Placement of the audience window on a display is owned by area G (session 4).
pub fn startup_windows() -> Vec<WindowSpec> {
    vec![
        WindowSpec {
            label: HOST_LABEL,
            title: APP_TITLE,
            url: "index.html",
            width: 1280.0,
            height: 800.0,
            visible: true,
        },
        WindowSpec {
            label: AUDIENCE_LABEL,
            title: "Revamp Presenter Audience",
            url: "audience.html",
            width: 1280.0,
            height: 720.0,
            visible: true,
        },
    ]
}

/// A monitor's rectangle in the OS's own units (macOS: points), from its physical-pixel geometry
/// and its scale factor: `(x, y, width, height)`. `None` when the scale is not a positive number.
///
/// Why this exists (US-034-AC5): on macOS a window is moved and sized in points, and the window
/// library converts a physical position with the scale of the screen the window is on NOW, not
/// the screen it is going to. With two screens of different scale that lands the window on the
/// wrong place. Dividing by the TARGET monitor's scale here removes that dependency.
pub fn monitor_points(geometry: (i32, i32, u32, u32), scale: f64) -> Option<(f64, f64, f64, f64)> {
    if !scale.is_finite() || scale <= 0.0 {
        return None;
    }
    let (x, y, width, height) = geometry;
    Some((f64::from(x) / scale, f64::from(y) / scale, f64::from(width) / scale, f64::from(height) / scale))
}

#[cfg(test)]
mod tests {
    use super::*;

    // US-034-AC5
    #[test]
    fn us_034_ac5_monitor_rect_in_points_uses_the_target_monitors_own_scale() {
        // A 4K display shown as 1920 x 1080 (scale 2), right of a 1512-point-wide laptop screen.
        assert_eq!(monitor_points((3024, 0, 3840, 2160), 2.0), Some((1512.0, 0.0, 1920.0, 1080.0)));
        // A 1080p projector (scale 1) right of the same laptop screen: its numbers are points already.
        assert_eq!(monitor_points((1512, 0, 1920, 1080), 1.0), Some((1512.0, 0.0, 1920.0, 1080.0)));
        // Left of and above the main screen: negative positions keep their sign.
        assert_eq!(monitor_points((-3840, -400, 3840, 2160), 2.0), Some((-1920.0, -200.0, 1920.0, 1080.0)));
        // A fractional scale is not rounded.
        assert_eq!(monitor_points((0, 0, 2560, 1440), 1.25), Some((0.0, 0.0, 2048.0, 1152.0)));
    }

    // US-034-AC5
    #[test]
    fn us_034_ac5_monitor_rect_in_points_refuses_a_scale_that_is_not_a_positive_number() {
        for bad in [0.0, -2.0, f64::NAN, f64::INFINITY] {
            assert_eq!(monitor_points((0, 0, 1920, 1080), bad), None, "scale {bad}");
        }
    }

    // US-001-AC1
    #[test]
    fn us_001_ac1_start_creates_host_window_titled_revamp_presenter_showing_home() {
        let windows = startup_windows();
        let host = windows
            .iter()
            .find(|w| w.label == HOST_LABEL)
            .expect("a host window is created on start");
        assert_eq!(host.title, "Revamp Presenter");
        assert_eq!(host.url, "index.html", "the host page opens on Home");
        assert!(host.visible);
        assert_eq!(windows.first().map(|w| w.label), Some(HOST_LABEL), "host is created first");
    }

    // US-001-AC1 (edge): the audience window is separate and loads only the audience page.
    #[test]
    fn us_001_ac1_audience_window_is_separate_and_loads_audience_page() {
        let windows = startup_windows();
        assert_eq!(windows.len(), 2);
        let audience = windows.iter().find(|w| w.label == AUDIENCE_LABEL).expect("audience window");
        assert_eq!(audience.url, "audience.html");
        assert_ne!(audience.label, HOST_LABEL);
    }
}
