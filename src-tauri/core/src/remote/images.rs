//! Slide images from the web for tablets (S29-slides, owner report 13 December 2026: online slides
//! showed on the audience screen but not on the tablets until "Prepare for offline" was run).
//!
//! The audience window loads a slide that is not saved offline straight from its web address; a
//! tablet cannot (its page allows images from the laptop only, and a venue may have no internet).
//! So the laptop fetches each such image once, in the background after the publish that names it,
//! and serves it at `/asset/<id>` like any other image of the latest state.
//!
//! - Only the publish (the host) says what to fetch: `want` is called by the server's publish
//!   thread with the slide addresses of the latest state. A tablet's request only reads what is
//!   held or being fetched; it never starts a fetch, so no tablet can make the laptop fetch an
//!   address it chose.
//! - Saved copy first: the app's fetcher reads the offline cache (US-043) before the network and
//!   stores what it fetched there (`CachedFetcher`), so each image is fetched once.
//! - Only the latest state's images are kept (US-051-AC6); an image no longer wanted is let go,
//!   and a fetch that ends after its image stopped being wanted is not kept.
//! - Fetches run on their own threads: a slow or failed fetch delays no publish and no stream.

use super::limits::{IMAGE_FETCH_WORKERS, POLL};
use super::view::Asset;
use crate::cache::Cache;
use std::collections::HashMap;
use std::sync::{Arc, Condvar, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

/// Fetches one image the host's published state names (http or https).
pub trait ImageFetcher: Send + Sync {
    /// The image's content type (as the server answered it) and its bytes.
    fn fetch(&self, url: &str) -> Result<(String, Vec<u8>), String>;
}

/// The offline cache first, then `network`; what the network gives is stored in the cache.
pub struct CachedFetcher<N: Fn(&str) -> Result<(String, Vec<u8>), String> + Send + Sync> {
    pub cache: Cache,
    pub network: N,
}

impl<N: Fn(&str) -> Result<(String, Vec<u8>), String> + Send + Sync> ImageFetcher for CachedFetcher<N> {
    fn fetch(&self, url: &str) -> Result<(String, Vec<u8>), String> {
        if let Ok(Some(saved)) = self.cache.get_image(url) {
            return Ok((saved.content_type, saved.bytes));
        }
        let (content_type, bytes) = (self.network)(url)?;
        // A copy that cannot be stored is still served; the next fetch tries the network again.
        let _ = self.cache.put_image(url, &content_type, &bytes);
        Ok((content_type, bytes))
    }
}

/// The media type an image is served with: a plain `image/<name>`, else `application/octet-stream`
/// (the same rule as data URLs, `view::decode_data_image`).
pub fn served_mime(content_type: &str) -> String {
    let mime = content_type.split(';').next().unwrap_or("").trim().to_ascii_lowercase();
    let plain = mime.strip_prefix("image/").is_some_and(|t| !t.is_empty() && t.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'+' | b'-')));
    if plain {
        mime
    } else {
        "application/octet-stream".to_string()
    }
}

enum Slot {
    Waiting,
    Fetching,
    Done(Asset),
    Failed,
}

struct Inner {
    /// The wanted addresses, most needed first (the current slide, then outwards).
    order: Vec<String>,
    slots: HashMap<String, Slot>,
    stop: bool,
}

struct Shared {
    inner: Mutex<Inner>,
    changed: Condvar,
    fetcher: Arc<dyn ImageFetcher>,
}

/// The web images of the latest state: what is held, being fetched or waiting.
pub struct WebImages {
    shared: Arc<Shared>,
    /// The fetch threads end by themselves once stopped (a fetch in progress ends by its own time
    /// limit); they are not waited for.
    #[allow(dead_code)]
    workers: Vec<JoinHandle<()>>,
}

impl WebImages {
    pub fn start(fetcher: Arc<dyn ImageFetcher>) -> Self {
        let shared = Arc::new(Shared { inner: Mutex::new(Inner { order: Vec::new(), slots: HashMap::new(), stop: false }), changed: Condvar::new(), fetcher });
        let workers = (0..IMAGE_FETCH_WORKERS)
            .filter_map(|_| {
                let s = shared.clone();
                std::thread::Builder::new().name("remote-image-fetch".into()).spawn(move || work(&s)).ok()
            })
            .collect();
        WebImages { shared, workers }
    }

    /// The latest state names these addresses (most needed first). Images it no longer names are let
    /// go; a failed one that is named again is tried again. Called by the publish thread only.
    pub fn want(&self, urls: &[String]) {
        let Ok(mut inner) = self.shared.inner.lock() else { return };
        let mut slots = HashMap::new();
        for url in urls {
            if slots.contains_key(url) {
                continue;
            }
            let slot = match inner.slots.remove(url) {
                Some(Slot::Failed) | None => Slot::Waiting,
                Some(kept) => kept,
            };
            slots.insert(url.clone(), slot);
        }
        inner.slots = slots;
        inner.order = urls.to_vec();
        self.shared.changed.notify_all();
    }

    /// The image of `url` if the latest state names it: at once when held, else once its fetch
    /// ends, waiting at most `wait`. None when it is not named, failed, or did not arrive in time.
    /// Never starts a fetch.
    pub fn get(&self, url: &str, wait: Duration) -> Option<Asset> {
        let deadline = Instant::now() + wait;
        let mut inner = self.shared.inner.lock().ok()?;
        loop {
            match inner.slots.get(url)? {
                Slot::Done(a) => return Some(a.clone()),
                Slot::Failed => return None,
                Slot::Waiting | Slot::Fetching => {}
            }
            let left = deadline.checked_duration_since(Instant::now())?;
            if inner.stop {
                return None;
            }
            inner = self.shared.changed.wait_timeout(inner, left.min(POLL * 5)).ok()?.0;
        }
    }

    /// Stop fetching; images waited for are answered None.
    pub fn stop(&self) {
        if let Ok(mut inner) = self.shared.inner.lock() {
            inner.stop = true;
        }
        self.shared.changed.notify_all();
    }
}

impl Drop for WebImages {
    fn drop(&mut self) {
        self.stop();
    }
}

fn work(shared: &Shared) {
    loop {
        let url = {
            let Ok(mut inner) = shared.inner.lock() else { return };
            loop {
                if inner.stop {
                    return;
                }
                let next = inner.order.iter().find(|u| matches!(inner.slots.get(*u), Some(Slot::Waiting))).cloned();
                if let Some(url) = next {
                    inner.slots.insert(url.clone(), Slot::Fetching);
                    break url;
                }
                inner = match shared.changed.wait_timeout(inner, POLL * 5) {
                    Ok((g, _)) => g,
                    Err(_) => return,
                };
            }
        };
        let result = shared.fetcher.fetch(&url);
        let Ok(mut inner) = shared.inner.lock() else { return };
        // Kept only if the latest state still wants it (and nothing replaced the slot meanwhile).
        if matches!(inner.slots.get(&url), Some(Slot::Fetching)) {
            let slot = match result {
                Ok((content_type, bytes)) => Slot::Done(Asset { mime: served_mime(&content_type), bytes: Arc::new(bytes) }),
                Err(_) => Slot::Failed,
            };
            inner.slots.insert(url, slot);
        }
        shared.changed.notify_all();
    }
}
