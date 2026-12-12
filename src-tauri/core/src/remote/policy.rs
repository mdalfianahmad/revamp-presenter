//! The tablet page's Content-Security-Policy and the headers every response carries
//! (US-050-AC6). The policy text lives here and nowhere else.

/// Scripts, styles, fonts and connections from the page's own origin only; images from its own
/// origin, `data:` and `blob:`. Everything else is refused.
pub const TABLET_PAGE_CSP: &str = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self' data: blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/// On every response.
pub const NOSNIFF: (&str, &str) = ("X-Content-Type-Options", "nosniff");

/// On every image answered by `/asset/<id>` (US-051-AC3): the id is the hash of the bytes.
pub const ASSET_CACHE_CONTROL: &str = "public, max-age=31536000, immutable";
