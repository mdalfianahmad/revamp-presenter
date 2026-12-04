//! Area J pure logic (session 9): what closing the host window does, whether the app carries an
//! updater public key, and the update check's error codes. No `tauri` dependency.

use std::time::Duration;

/// US-045-AC4: the update check gives up after this long.
pub const UPDATE_CHECK_TIMEOUT: Duration = Duration::from_secs(10);

/// What closing the host window does (US-047-AC1, AC2).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HostClose {
    /// Idle (or nothing published yet): the app quits and the audience window closes with it.
    Quit,
    /// Live or black: the window stays open and the host page asks first.
    Confirm,
}

/// `audience` is the `audience` field of the last published presenting state.
pub fn host_close(audience: Option<&str>) -> HostClose {
    match audience {
        Some("live") | Some("black") => HostClose::Confirm,
        _ => HostClose::Quit,
    }
}

/// Whether presenting is on (live or black): no update is installed then (US-046-AC1).
pub fn presenting(audience: Option<&str>) -> bool {
    host_close(audience) == HostClose::Confirm
}

/// Base64 of "untrusted comment:", the start of every minisign public key file. Tauri's
/// `plugins.updater.pubkey` is that file in base64 (`tauri signer generate`).
const MINISIGN_PUBKEY_B64_START: &str = "dW50cnVzdGVkIGNvbW1lbnQ6";

/// Whether `pubkey` looks like a real updater public key, not the documented placeholder or
/// nothing (docs/RELEASE.md). The updater itself checks the key when it verifies a file.
pub fn pubkey_configured(pubkey: &str) -> bool {
    let key = pubkey.trim();
    key.len() > MINISIGN_PUBKEY_B64_START.len() + 40
        && key.starts_with(MINISIGN_PUBKEY_B64_START)
        && key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'+' || b == b'/' || b == b'=')
}

/// The update check's error for a failed feed request (`fetch` errors start with their code).
pub fn feed_fetch_error(fetch_error: &str) -> String {
    let code = if fetch_error.starts_with("PAGE-FETCH-TIMEOUT") {
        "UPDATE-TIMEOUT"
    } else if fetch_error.starts_with("PAGE-URL-SCHEME") {
        "UPDATE-NOT-CONFIGURED"
    } else {
        "UPDATE-OFFLINE"
    };
    let what = fetch_error.split_once(": ").map(|(_, w)| w).unwrap_or(fetch_error);
    format!("{code}: {what}")
}

/// The update check's error for an HTTP status, or `None` for a success (2xx).
pub fn feed_status_error(status: u16) -> Option<String> {
    (!(200..300).contains(&status)).then(|| format!("UPDATE-HTTP: status {status}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn us_047_ac1_closing_the_host_while_idle_quits() {
        // US-047-AC1
        assert_eq!(host_close(Some("idle")), HostClose::Quit);
        assert_eq!(host_close(None), HostClose::Quit);
        assert_eq!(host_close(Some("")), HostClose::Quit);
    }

    #[test]
    fn us_047_ac2_closing_the_host_while_live_or_black_asks_first() {
        // US-047-AC2
        assert_eq!(host_close(Some("live")), HostClose::Confirm);
        assert_eq!(host_close(Some("black")), HostClose::Confirm);
        assert!(presenting(Some("live")) && presenting(Some("black")) && !presenting(Some("idle")) && !presenting(None));
    }

    #[test]
    fn us_045_ac4_feed_failures_have_update_codes_and_the_placeholder_key_is_not_configured() {
        // US-045-AC4
        assert_eq!(UPDATE_CHECK_TIMEOUT, Duration::from_secs(10));
        assert_eq!(feed_fetch_error("PAGE-FETCH-TIMEOUT: no complete answer"), "UPDATE-TIMEOUT: no complete answer");
        assert_eq!(feed_fetch_error("PAGE-OFFLINE: dns error"), "UPDATE-OFFLINE: dns error");
        assert_eq!(feed_fetch_error("PAGE-URL-SCHEME: only http"), "UPDATE-NOT-CONFIGURED: only http");
        assert_eq!(feed_status_error(200), None);
        assert_eq!(feed_status_error(404).as_deref(), Some("UPDATE-HTTP: status 404"));
        assert_eq!(feed_status_error(500).as_deref(), Some("UPDATE-HTTP: status 500"));
        assert_eq!(feed_status_error(302).as_deref(), Some("UPDATE-HTTP: status 302"));
        // The placeholder in tauri.conf.json and an empty key are "not configured".
        assert!(!pubkey_configured("CONTENT FROM PUBLICKEY.PEM"));
        assert!(!pubkey_configured(""));
        assert!(!pubkey_configured("dW50cnVzdGVkIGNvbW1lbnQ6"));
        assert!(!pubkey_configured("dW50cnVzdGVkIGNvbW1lbnQ6 not base64 at all, has spaces and more text"));
        // The tauri-plugin-updater project's published test public key (base64 of a minisign key file).
        let upstream_test_key = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEE0OUVGNDc0NkZBNkU2RDcKUldUWDVxWnZkUFNlcERHV2cyYno4bjZBclFuQk13Z1FLMWdlVm9zb3JjYkx6Y3VuRCtLSitjWWUK";
        assert!(pubkey_configured(upstream_test_key));
    }
}
