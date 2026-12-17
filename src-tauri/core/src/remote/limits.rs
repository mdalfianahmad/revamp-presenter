//! Every limit of the tablet server, defined once (PRD "Shared contracts", Tablet displays).
//! Nothing else in the server writes one of these numbers.

use std::time::Duration;

/// Streams open at once; the next one is answered 503 (US-051-AC9).
pub const MAX_STREAMS: usize = 16;

/// A keep-alive line after this long with nothing to send, so again about every second while a
/// stream is open (US-051-AC8, amended 13 December 2026, Alfian: was 15 s). The small, steady
/// traffic keeps a tablet's Wi-Fi from going into power save between page turns (S29-freeze).
pub const KEEPALIVE_AFTER: Duration = Duration::from_secs(1);

/// A stream client that accepts no data for this long is dropped (US-051-AC8).
pub const STALLED_CLIENT_DROP: Duration = Duration::from_secs(10);

/// How long a tablet waits before reconnecting, sent to it as the stream's `retry:` field, so the
/// tablet page's retry interval lives here too (PRD: "a retry every 2 seconds on the tablet").
pub const TABLET_RETRY: Duration = Duration::from_secs(2);

/// A request line longer than this is closed (US-050-AC9).
pub const MAX_REQUEST_LINE: usize = 8 * 1024;

/// A request whose headers are not finished within this long is closed (US-050-AC9).
pub const HEADER_DEADLINE: Duration = Duration::from_secs(5);

/// The whole request head (request line and headers) may not be longer than this; a longer one
/// is closed like a long request line (no memory grows without bound while a head is read).
pub const MAX_REQUEST_HEAD: usize = 32 * 1024;

/// How often waiting threads look at the clock, the stop flag and their queue. Small against the
/// 250 ms and 2 s promises (US-050-AC2, US-051-AC2, US-051-AC10).
pub const POLL: Duration = Duration::from_millis(20);

/// How long `stop` waits for open connections to close (US-050-AC2: within 2 seconds).
pub const STOP_WAIT: Duration = Duration::from_millis(1500);

/// After answering a request, the connection is shut for writing and up to this many bytes the
/// client still sends (for example the body of a refused POST) are discarded unread, for up to
/// `LINGER_TIME`, so closing never resets the connection before the client has read the answer.
pub const LINGER_BYTES: usize = 64 * 1024;
pub const LINGER_TIME: Duration = Duration::from_millis(500);

/// A write to a page or image client that makes no progress for this long ends that connection.
pub const RESPONSE_WRITE_TIMEOUT: Duration = Duration::from_secs(10);

/// How many slide images from the web the laptop fetches at once for tablets (S29-slides).
pub const IMAGE_FETCH_WORKERS: usize = 4;

/// How long a tablet's request for a slide image from the web waits for the laptop's fetch of it
/// to end before it is answered 404 (the tablet then shows the slide's placeholder, as the audience
/// window does for an image that fails). Longer than the app's own fetch time limit (15 s).
pub const ASSET_FETCH_WAIT: Duration = Duration::from_secs(20);

/// A slide image from the web whose fetch failed is fetched again by the laptop on its own, while
/// the latest state names it: first after `IMAGE_RETRY_FIRST`, then after twice the last wait, at
/// most `IMAGE_RETRY_MAX` (S32-retry, owner report 17 December 2026: a slide that failed once
/// stayed missing on the tablets until it was sent again).
pub const IMAGE_RETRY_FIRST: Duration = Duration::from_secs(2);
pub const IMAGE_RETRY_MAX: Duration = Duration::from_secs(30);
