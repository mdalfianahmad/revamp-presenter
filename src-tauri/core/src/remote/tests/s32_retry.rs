//! S32-retry (owner report, 17 December 2026: slides on the tablet showed "could not be loaded",
//! then appeared only after the same slides were sent again). A slide image from the web whose
//! fetch failed is fetched again by the laptop on its own, after `IMAGE_RETRY_FIRST`, then after
//! twice as long each time up to `IMAGE_RETRY_MAX`, for as long as the latest state names it. Time
//! is the server's clock (a `ManualClock` here).

use super::support::*;
use crate::remote::bundle::DirBundle;
use crate::remote::clock::ManualClock;
use crate::remote::images::ImageFetcher;
use crate::remote::limits::{IMAGE_RETRY_FIRST, IMAGE_RETRY_MAX};
use crate::remote::server::{RemoteServer, ServerConfig};
use crate::remote::view::Published;
use serde_json::{json, Value};
use std::net::Ipv4Addr;
use std::sync::{Arc, Mutex};
use std::time::Duration;

fn web(i: usize) -> String {
    format!("https://images.squarespace-cdn.example/content/s32-slide-{i}.png")
}

fn slides(urls: &[String], index: usize) -> Value {
    json!({"audience": "live", "live": {"kind": "slides", "payload": {"images": urls, "index": index}, "title": "Doa"}, "keyboard": "on", "idleScreen": "revamp"})
}

/// Fails the addresses in `fail`, answers the others; records every address asked for.
#[derive(Default)]
struct Flaky {
    asked: Mutex<Vec<String>>,
    fail: Mutex<Vec<String>>,
}

impl Flaky {
    fn times(&self, url: &str) -> usize {
        self.asked.lock().unwrap().iter().filter(|u| *u == url).count()
    }
}

impl ImageFetcher for Flaky {
    fn fetch(&self, url: &str) -> Result<(String, Vec<u8>), String> {
        self.asked.lock().unwrap().push(url.to_string());
        if self.fail.lock().unwrap().iter().any(|u| u == url) {
            return Err("PAGE-OFFLINE: no network".into());
        }
        Ok(("image/png".into(), format!("PNG of {url}").into_bytes()))
    }
}

struct Rig {
    server: Option<RemoteServer>,
    clock: Arc<ManualClock>,
    fetcher: Arc<Flaky>,
    _bundle: BundleDir,
}

impl Drop for Rig {
    fn drop(&mut self) {
        if let Some(s) = self.server.take() {
            s.stop();
        }
    }
}

impl Rig {
    fn start() -> Rig {
        let bundle = bundle_dir();
        let clock = Arc::new(ManualClock::new());
        let fetcher = Arc::new(Flaky::default());
        let server = RemoteServer::start_with(
            ServerConfig { bind: Ipv4Addr::LOCALHOST, port: 0, build: BUILD.into() },
            Arc::new(DirBundle::new(&bundle.root)),
            clock.clone(),
            Published::default(),
            Arc::new(|_| {}),
            Some(fetcher.clone() as Arc<dyn ImageFetcher>),
        )
        .expect("server starts");
        Rig { server: Some(server), clock, fetcher, _bundle: bundle }
    }
    fn publish(&self, state: Value) {
        self.server.as_ref().unwrap().publish(Published { state: Some(state), stage: None });
    }
    fn status(&self, url: &str) -> u16 {
        let path = format!("/asset/{}", sha256_hex(url.as_bytes()));
        request(self.server.as_ref().unwrap().port(), format!("GET {path} HTTP/1.1\r\nHost: tablet\r\n\r\n").as_bytes()).status
    }
    /// Let the fetch threads run (they look at the clock every 100 ms).
    fn settle(&self) {
        std::thread::sleep(Duration::from_millis(400));
    }
}

#[test]
fn s32_retry_a_failed_web_slide_image_is_fetched_again_without_a_new_publish() {
    let rig = Rig::start();
    rig.fetcher.fail.lock().unwrap().push(web(1));
    let urls: Vec<String> = (0..3).map(web).collect();
    rig.publish(slides(&urls, 1));
    assert!(eventually(Duration::from_secs(2), || rig.fetcher.times(&web(1)) == 1));
    assert_eq!(rig.status(&web(1)), 404, "failed: the tablet gets 404 at once");
    // Not before the retry time.
    rig.clock.advance(IMAGE_RETRY_FIRST - Duration::from_millis(1));
    rig.settle();
    assert_eq!(rig.fetcher.times(&web(1)), 1, "no retry before IMAGE_RETRY_FIRST");
    // The network is back; once the retry time has passed the laptop fetches it by itself.
    rig.fetcher.fail.lock().unwrap().clear();
    rig.clock.advance(Duration::from_millis(1));
    assert!(eventually(Duration::from_secs(2), || rig.status(&web(1)) == 200), "served after the laptop's own retry");
    assert_eq!(rig.fetcher.times(&web(1)), 2);
    // Held now: never fetched again.
    rig.clock.advance(IMAGE_RETRY_MAX * 4);
    rig.settle();
    assert_eq!(rig.fetcher.times(&web(1)), 2);
    for u in [web(0), web(2)] {
        assert_eq!(rig.fetcher.times(&u), 1, "{u}: the others were fetched once");
    }
}

#[test]
fn s32_retry_the_wait_doubles_after_each_failure_up_to_image_retry_max() {
    let rig = Rig::start();
    rig.fetcher.fail.lock().unwrap().push(web(0));
    rig.publish(slides(&[web(0)], 0));
    assert!(eventually(Duration::from_secs(2), || rig.fetcher.times(&web(0)) == 1));
    let mut wait = IMAGE_RETRY_FIRST;
    for n in 2..=8 {
        rig.clock.advance(wait - Duration::from_millis(1));
        rig.settle();
        assert_eq!(rig.fetcher.times(&web(0)), n - 1, "try {n} not before {wait:?}");
        rig.clock.advance(Duration::from_millis(1));
        assert!(eventually(Duration::from_secs(2), || rig.fetcher.times(&web(0)) == n), "try {n} after {wait:?}");
        wait = (wait * 2).min(IMAGE_RETRY_MAX);
    }
    assert_eq!(wait, IMAGE_RETRY_MAX, "the wait reached its ceiling within the loop");
}

#[test]
fn s32_retry_an_image_the_latest_state_no_longer_names_is_not_tried_again() {
    let rig = Rig::start();
    rig.fetcher.fail.lock().unwrap().push(web(0));
    rig.publish(slides(&[web(0)], 0));
    assert!(eventually(Duration::from_secs(2), || rig.fetcher.times(&web(0)) == 1));
    rig.publish(json!({"audience": "black", "live": null, "keyboard": "on", "idleScreen": "revamp"}));
    rig.settle();
    rig.clock.advance(IMAGE_RETRY_MAX * 2);
    rig.settle();
    assert_eq!(rig.fetcher.times(&web(0)), 1);
}

#[test]
fn s32_retry_limits_are_a_few_seconds_first_and_at_most_half_a_minute() {
    assert_eq!(IMAGE_RETRY_FIRST, Duration::from_secs(2));
    assert_eq!(IMAGE_RETRY_MAX, Duration::from_secs(30));
}
