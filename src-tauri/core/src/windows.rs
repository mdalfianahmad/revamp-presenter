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

#[cfg(test)]
mod tests {
    use super::*;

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
