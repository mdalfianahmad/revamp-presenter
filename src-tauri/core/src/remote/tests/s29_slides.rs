//! S29-slides (owner report, 13 December 2026: "i need to activate offline mode, before the
//! resources page that uses slides work" on the tablets). Slide images from the web reach the
//! tablets from the laptop; US-051-AC3 (amended 13 December 2026) names them `/asset/<id>`.

use super::support::*;
use crate::cache::Cache;
use crate::remote::images::{CachedFetcher, ImageFetcher};
use crate::remote::server::{RemoteServer, ServerConfig};
use crate::remote::view::{remote_view, Published};
use crate::remote::bundle::DirBundle;
use crate::remote::clock::ManualClock;
use serde_json::{json, Value};
use std::net::Ipv4Addr;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const MS250: Duration = Duration::from_millis(250);

fn web(i: usize) -> String {
    format!("https://images.squarespace-cdn.example/content/slide-{i}.png?format=1500w")
}

fn slides(urls: &[String], sources: Option<Vec<String>>, index: usize) -> Value {
    let mut payload = json!({"images": urls, "index": index});
    if let Some(s) = sources {
        payload["sources"] = json!(s);
    }
    json!({"audience": "live", "live": {"kind": "slides", "payload": payload, "title": "دعاء · Doa before studying"}, "keyboard": "on", "idleScreen": "revamp"})
}

/// A fetcher that answers from a table, records every address asked for, and can be slowed down.
#[derive(Default)]
struct FakeFetcher {
    asked: Mutex<Vec<String>>,
    delay: Mutex<Duration>,
    fail: Mutex<Vec<String>>,
}

impl FakeFetcher {
    fn bytes(url: &str) -> Vec<u8> {
        format!("PNG bytes of {url}").into_bytes()
    }
    fn asked(&self) -> Vec<String> {
        self.asked.lock().unwrap().clone()
    }
}

impl ImageFetcher for FakeFetcher {
    fn fetch(&self, url: &str) -> Result<(String, Vec<u8>), String> {
        self.asked.lock().unwrap().push(url.to_string());
        std::thread::sleep(*self.delay.lock().unwrap());
        if self.fail.lock().unwrap().iter().any(|u| u == url) {
            return Err("PAGE-OFFLINE: no network".into());
        }
        Ok(("image/png".into(), Self::bytes(url)))
    }
}

struct Web {
    server: Option<RemoteServer>,
    fetcher: Arc<FakeFetcher>,
    _bundle: BundleDir,
}

impl Web {
    fn port(&self) -> u16 {
        self.server.as_ref().unwrap().port()
    }
    fn publish(&self, state: Value) {
        self.server.as_ref().unwrap().publish(Published { state: Some(state), stage: None });
    }
}

impl Drop for Web {
    fn drop(&mut self) {
        if let Some(s) = self.server.take() {
            s.stop();
        }
    }
}

fn start(fetcher: Arc<FakeFetcher>) -> Web {
    let bundle = bundle_dir();
    let server = RemoteServer::start_with(
        ServerConfig { bind: Ipv4Addr::LOCALHOST, port: 0, build: BUILD.into() },
        Arc::new(DirBundle::new(&bundle.root)),
        Arc::new(ManualClock::new()),
        Published::default(),
        Arc::new(|_| {}),
        Some(fetcher.clone() as Arc<dyn ImageFetcher>),
    )
    .expect("server starts");
    Web { server: Some(server), fetcher, _bundle: bundle }
}

fn get(port: u16, path: &str) -> Response {
    request(port, format!("GET {path} HTTP/1.1\r\nHost: tablet\r\n\r\n").as_bytes())
}

// US-051-AC3 (amended 13 December 2026, Alfian): slide image addresses become /asset/<id>
#[test]
fn us_051_ac3_a_slides_views_web_image_addresses_become_asset_paths_and_nothing_else_changes() {
    let urls: Vec<String> = (0..3).map(web).collect();
    let state = slides(&urls, None, 1);
    let v = remote_view(&Published { state: Some(state.clone()), stage: None }, BUILD);
    let event: Value = serde_json::from_str(&v.json).unwrap();
    let images = event["view"]["live"]["payload"]["images"].as_array().unwrap();
    for (i, url) in urls.iter().enumerate() {
        let id = sha256_hex(url.as_bytes());
        assert_eq!(images[i], json!(format!("/asset/{id}")), "slide {i}");
        assert_eq!(v.web[&id], *url);
    }
    // Everything else is the published value, character for character (Text rule).
    let mut back = event["view"].clone();
    back["live"]["payload"]["images"] = json!(urls);
    assert_eq!(back, state);
    // The current slide is fetched first, then the ones next to it.
    assert_eq!(v.fetch_order, vec![web(1), web(2), web(0)]);
    // A slide drawn from its saved copy (a data URL) is not fetched; its address is still named.
    let saved = data_url("image/png", b"saved copy");
    let mixed = slides(&urls, Some(vec![saved.clone(), urls[1].clone(), saved.clone()]), 0);
    let v = remote_view(&Published { state: Some(mixed), stage: None }, BUILD);
    assert_eq!(v.fetch_order, vec![web(1)]);
    let event: Value = serde_json::from_str(&v.json).unwrap();
    let payload = &event["view"]["live"]["payload"];
    assert_eq!(payload["sources"][1], payload["images"][1], "a source equal to its image stays equal to it");
    assert_eq!(payload["sources"][0], json!(format!("/asset/{}", sha256_hex(b"saved copy"))), "data URLs as before");
}

// US-051-AC3 (amended): only slide image addresses; no other string is rewritten
#[test]
fn us_051_ac3_web_addresses_outside_a_slides_image_list_are_delivered_unchanged() {
    let html = format!("<p>See <a href=\"{0}\">{0}</a></p><img src=\"{0}\">", web(9));
    let cases = [
        json!({"audience": "live", "live": {"kind": "text", "payload": {"html": html, "zoom": 160, "scroll": 0}, "title": web(1)}, "keyboard": "on", "idleScreen": "revamp"}),
        json!({"audience": "live", "live": {"kind": "quran", "payload": {"verses": [{"surah": 1, "ayah": 1, "arabic": "بِسْمِ ٱللَّهِ", "translation": web(2)}], "textMode": "ar+tr", "scale": 100, "page": 0, "pageCount": 1}, "title": "Q"}, "keyboard": "on", "idleScreen": "revamp"}),
        json!({"audience": "live", "live": {"kind": "slides", "payload": {"images": [web(3)], "index": 0, "note": web(4)}, "title": web(5)}, "keyboard": "on", "idleScreen": "revamp", "extra": [web(6)]}),
    ];
    for (n, state) in cases.iter().enumerate() {
        let v = remote_view(&Published { state: Some(state.clone()), stage: None }, BUILD);
        let event: Value = serde_json::from_str(&v.json).unwrap();
        let mut expected = state.clone();
        if n == 2 {
            expected["live"]["payload"]["images"][0] = json!(format!("/asset/{}", sha256_hex(web(3).as_bytes())));
        }
        assert_eq!(event["view"], expected, "case {n}");
    }
}

#[test]
fn s29_slides_the_laptop_fetches_each_web_slide_image_once_and_serves_it_with_its_media_type() {
    let w = start(Arc::new(FakeFetcher::default()));
    let mut c = Sse::connect(w.port());
    c.next_event(Duration::from_secs(1)).unwrap();
    let urls: Vec<String> = (0..4).map(web).collect();
    for index in [0, 1, 2, 3, 2, 1] {
        w.publish(slides(&urls, None, index));
        let event = c.next_json(MS250).expect("the page turn is not held up by the fetches");
        let path = event["view"]["live"]["payload"]["images"][index].as_str().unwrap().to_string();
        let r = get(w.port(), &path);
        assert_eq!(r.status, 200, "{path}");
        assert_eq!(r.body, FakeFetcher::bytes(&urls[index]));
        assert_eq!(r.header("Content-Type"), Some("image/png"));
        assert_eq!(r.header("Cache-Control"), Some(crate::remote::policy::ASSET_CACHE_CONTROL));
    }
    let mut asked = w.fetcher.asked();
    asked.sort();
    assert_eq!(asked, urls, "each address fetched once, and only the addresses the state names");
}

#[test]
fn s29_slides_a_tablet_never_starts_a_fetch_and_only_the_latest_states_web_images_are_served() {
    let w = start(Arc::new(FakeFetcher::default()));
    // An id of an address no state named: 404, nothing fetched.
    let never = sha256_hex(b"https://attacker.example/x.png");
    assert_eq!(get(w.port(), &format!("/asset/{never}")).status, 404);
    // Deck A, then deck B: A's images are no longer served (US-051-AC6) and asking does not fetch.
    let a: Vec<String> = (0..2).map(web).collect();
    let b: Vec<String> = (10..12).map(web).collect();
    w.publish(slides(&a, None, 0));
    let a0 = format!("/asset/{}", sha256_hex(a[0].as_bytes()));
    assert_eq!(get(w.port(), &a0).status, 200);
    w.publish(slides(&b, None, 0));
    assert!(eventually(Duration::from_secs(2), || get(w.port(), &format!("/asset/{}", sha256_hex(b[0].as_bytes()))).status == 200));
    let before = w.fetcher.asked().len();
    for path in [a0.clone(), format!("/asset/{}", sha256_hex(a[1].as_bytes())), format!("/asset/{never}")] {
        assert_eq!(get(w.port(), &path).status, 404, "{path}");
    }
    std::thread::sleep(Duration::from_millis(200));
    assert_eq!(w.fetcher.asked().len(), before, "a tablet's requests fetched nothing");
    assert!(w.fetcher.asked().iter().all(|u| a.contains(u) || b.contains(u)));
}

#[test]
fn s29_slides_a_failed_fetch_answers_404_and_holds_up_nothing_else() {
    let fetcher = Arc::new(FakeFetcher::default());
    fetcher.fail.lock().unwrap().push(web(1));
    let w = start(fetcher.clone());
    let mut c = Sse::connect(w.port());
    c.next_event(Duration::from_secs(1)).unwrap();
    let urls: Vec<String> = (0..3).map(web).collect();
    w.publish(slides(&urls, None, 1));
    c.next_json(MS250).unwrap();
    assert_eq!(get(w.port(), &format!("/asset/{}", sha256_hex(web(1).as_bytes()))).status, 404, "the failed image");
    assert_eq!(get(w.port(), &format!("/asset/{}", sha256_hex(web(0).as_bytes()))).status, 200, "the others");
    // Named again by the next publish: tried again (and now it works).
    fetcher.fail.lock().unwrap().clear();
    w.publish(slides(&urls, None, 2));
    c.next_json(MS250).unwrap();
    assert!(eventually(Duration::from_secs(2), || get(w.port(), &format!("/asset/{}", sha256_hex(web(1).as_bytes()))).status == 200));
}

#[test]
fn s29_slides_a_slow_fetch_delays_no_publish_and_a_tablet_waiting_for_it_gets_the_image_when_it_arrives() {
    let fetcher = Arc::new(FakeFetcher::default());
    *fetcher.delay.lock().unwrap() = Duration::from_millis(800);
    let w = start(fetcher.clone());
    let mut c = Sse::connect(w.port());
    c.next_event(Duration::from_secs(1)).unwrap();
    let urls: Vec<String> = (0..2).map(web).collect();
    let t = Instant::now();
    w.publish(slides(&urls, None, 0));
    c.next_json(MS250).expect("the event does not wait for the fetch");
    assert!(t.elapsed() < MS250);
    // Meanwhile other states still go through at once.
    w.publish(json!({"audience": "black", "live": null, "keyboard": "on", "idleScreen": "revamp"}));
    c.next_json(MS250).unwrap();
    w.publish(slides(&urls, None, 0));
    c.next_json(MS250).unwrap();
    let r = get(w.port(), &format!("/asset/{}", sha256_hex(web(0).as_bytes())));
    assert_eq!(r.status, 200);
    assert_eq!(r.body, FakeFetcher::bytes(&web(0)));
}

#[test]
fn s29_slides_with_tablet_displays_off_nothing_is_fetched() {
    let fetcher = Arc::new(FakeFetcher::default());
    let mut h = controller(Ipv4Addr::LOCALHOST, fixed_addresses());
    h.controller.set_image_fetcher(fetcher.clone());
    let urls: Vec<String> = (0..3).map(web).collect();
    for i in 0..3 {
        h.controller.publisher().publish(Published { state: Some(slides(&urls, None, i)), stage: None });
    }
    std::thread::sleep(Duration::from_millis(300));
    assert!(fetcher.asked().is_empty(), "off: no fetch");
    // On: the kept state's images are fetched by the laptop.
    let port = free_port();
    h.controller.apply(true, port as u32, "revamp").unwrap();
    assert!(eventually(Duration::from_secs(2), || fetcher.asked().len() == 3));
    h.controller.apply(false, port as u32, "revamp").unwrap();
}

#[test]
fn s29_slides_the_saved_copy_is_used_first_and_what_is_fetched_is_saved() {
    let dir = std::env::temp_dir().join(format!("s29-cache-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let calls = Arc::new(AtomicUsize::new(0));
    let seen = calls.clone();
    let online = Arc::new(Mutex::new(true));
    let up = online.clone();
    let fetcher = CachedFetcher {
        cache: Cache::new(dir.clone()),
        network: move |url: &str| {
            seen.fetch_add(1, Ordering::SeqCst);
            if *up.lock().unwrap() {
                Ok(("image/jpeg".to_string(), format!("bytes of {url}").into_bytes()))
            } else {
                Err("PAGE-OFFLINE: no network".to_string())
            }
        },
    };
    // Not saved: fetched from the network and saved.
    assert_eq!(fetcher.fetch(&web(1)).unwrap(), ("image/jpeg".to_string(), format!("bytes of {}", web(1)).into_bytes()));
    assert_eq!(calls.load(Ordering::SeqCst), 1);
    // Saved: no network needed.
    *online.lock().unwrap() = false;
    assert_eq!(fetcher.fetch(&web(1)).unwrap().1, format!("bytes of {}", web(1)).into_bytes());
    assert_eq!(calls.load(Ordering::SeqCst), 1, "the saved copy was used");
    // Not saved and no network: a failure.
    assert!(fetcher.fetch(&web(2)).unwrap_err().starts_with("PAGE-OFFLINE"));
    let _ = std::fs::remove_dir_all(&dir);
}
