//! S29-freeze: the owner's report of tablets freezing for half a second to a couple of seconds and
//! then catching up (session 29, 13 December 2026). No criterion covers these; the keep-alive
//! period is US-051-AC8 (amended) in `us_051.rs`.

use super::support::*;
use crate::remote::controller::Publisher;
use crate::remote::view::{remote_view, remote_view_after, Published};
use serde_json::{json, Value};
use std::time::{Duration, Instant};

/// `n` distinct base64 image data URLs of `len` characters each (bytes need not be a real image).
fn data_urls(n: usize, len: usize) -> Vec<String> {
    (0..n).map(|i| format!("data:image/png;base64,{}", ["QUJD", "REVG", "R0hJ", "SktM", "TU5P", "UFFS", "U1RV", "VldY"][i % 8].repeat(len / 4 + i))).collect()
}

fn pdf(pages: &[String], page: usize) -> Value {
    json!({"audience": "live", "live": {"kind": "pdf", "payload": {"slot": "remind", "pageCount": pages.len(), "page": page, "pages": pages}, "title": "P"}, "keyboard": "on", "idleScreen": "revamp"})
}

fn median(mut v: Vec<Duration>) -> Duration {
    v.sort();
    v[v.len() / 2]
}

/// The publish call's own time for each of `states` (each handed over as the app's hook hands it).
fn publish_times(publisher: &Publisher, states: &[Value]) -> Vec<Duration> {
    states
        .iter()
        .map(|s| {
            let owned = s.clone(); // made before the clock starts: the hook owns the state it hands over
            let t = Instant::now();
            publisher.publish(Published { state: Some(owned), stage: None });
            t.elapsed()
        })
        .collect()
}

#[test]
fn s29_freeze_the_publish_call_does_not_grow_with_the_number_or_slowness_of_tablets_or_with_image_size() {
    let mut h = controller(std::net::Ipv4Addr::LOCALHOST, fixed_addresses());
    let publisher = h.controller.publisher();
    let port = free_port();
    h.controller.apply(true, port as u32, "revamp").unwrap();
    let small = data_urls(4, 64);
    let big = data_urls(4, 8 << 20); // 4 images of 8 MB of base64 each
    let smalls: Vec<Value> = (1..=5).map(|p| pdf(&small, p)).collect();
    let bigs: Vec<Value> = (1..=3).map(|p| pdf(&big, p)).collect();
    // The measured ceiling: copying the big state once, on this machine, now. A publish that copies
    // (or decodes, hashes or writes) the state takes at least this; handing it over takes far less.
    let copy = median((0..3).map(|_| {
        let t = Instant::now();
        let c = bigs[0].clone();
        let d = t.elapsed();
        drop(c);
        d
    }).collect());
    let ceiling = copy / 3;

    let no_tablets_small = median(publish_times(&publisher, &smalls));
    let no_tablets_big = median(publish_times(&publisher, &bigs));

    // 16 tablets, the most there can be: 8 read, 8 have stopped reading (stalled).
    let mut healthy: Vec<Sse> = (0..8).map(|_| Sse::connect(port)).collect();
    let stalled: Vec<Sse> = (0..8).map(|_| Sse::connect(port)).collect();
    for c in healthy.iter_mut() {
        c.next_event(Duration::from_secs(5)).unwrap();
    }
    assert!(eventually(Duration::from_secs(2), || h.controller.status().clients == 16));
    let tablets_small = median(publish_times(&publisher, &smalls));
    let tablets_big = median(publish_times(&publisher, &bigs));

    for (name, t) in [("no tablets, small images", no_tablets_small), ("no tablets, 32 MB of images", no_tablets_big), ("16 tablets (8 stalled), small images", tablets_small), ("16 tablets (8 stalled), 32 MB of images", tablets_big)] {
        assert!(t < ceiling, "{name}: the publish call took {t:?}, ceiling {ceiling:?} (a third of one copy of the state, {copy:?})");
    }
    drop(stalled);
    h.controller.apply(false, port as u32, "revamp").unwrap();
}

#[test]
fn s29_freeze_each_distinct_image_is_decoded_and_hashed_once_across_page_turns() {
    let pages = data_urls(5, 4096);
    let first = remote_view(&Published { state: Some(pdf(&pages, 1)), stage: None }, BUILD);
    assert_eq!(first.decoded, 5, "the first view decodes each image once");
    let mut prev = (Published { state: Some(pdf(&pages, 1)), stage: None }, first);
    for page in 2..=5 {
        let next = Published { state: Some(pdf(&pages, page)), stage: None };
        let view = remote_view_after(&next, BUILD, Some((&prev.0, &prev.1)));
        assert_eq!(view.decoded, 0, "page {page}: the same images are not decoded again");
        // Same ids and bytes as a view made from nothing (US-051-AC3), and the page number moved.
        let fresh = remote_view(&next, BUILD);
        assert_eq!(view.json, fresh.json);
        assert_eq!(view.assets.len(), 5);
        for (id, a) in &fresh.assets {
            assert_eq!(view.assets[id].bytes, a.bytes, "{id}");
            assert_eq!(view.assets[id].mime, a.mime, "{id}");
        }
        prev = (next, view);
    }
    // One page changed (a different PDF of the same length): only that image is decoded; the
    // images of the earlier state that are no longer named are not kept (US-051-AC6).
    let mut other = pages.clone();
    other[2] = data_urls(8, 4096)[7].clone();
    let next = Published { state: Some(pdf(&other, 3)), stage: None };
    let view = remote_view_after(&next, BUILD, Some((&prev.0, &prev.1)));
    assert_eq!(view.decoded, 1);
    assert_eq!(view.json, remote_view(&next, BUILD).json);
    assert_eq!(view.assets.len(), 5);
    let gone = sha256_hex(&crate::remote::view::decode_data_image(&pages[2]).1);
    assert!(!view.assets.contains_key(&gone), "the replaced image is no longer kept");
}
