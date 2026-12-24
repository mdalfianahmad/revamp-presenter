//! S33-lag (owner report, 24 December 2026: five tablets, a 438-page PDF, "lagging crazily"): what
//! did not change since the last publish is neither published nor streamed again. No criterion
//! covers the sizes; that every state still arrives, in order, is US-051-AC2.

use super::support::*;
use crate::remote::view::Published;
use serde_json::{json, Value};
use std::time::Duration;

const WAIT: Duration = Duration::from_secs(5);

fn state(kind: &str, payload: Value) -> Value {
    json!({"audience": "live", "live": {"kind": kind, "payload": payload, "title": "T"}, "keyboard": "on", "idleScreen": "revamp"})
}
fn full(state: Value) -> Published {
    Published { state: Some(state), stage: None }
}
fn kept(names: &[&str]) -> Vec<String> {
    names.iter().map(|s| s.to_string()).collect()
}

#[test]
fn s33_scrolling_a_text_page_streams_the_text_once_and_every_scroll_step_in_order() {
    let html = "<p>نص</p>".repeat(4000);
    let h = start_server(Published::default());
    let mut c = Sse::connect(h.port());
    c.next_event(WAIT).unwrap();
    h.server().publish(full(state("text", json!({"html": html, "zoom": 160, "scroll": 0.0}))));
    assert_eq!(c.next_json(WAIT).unwrap()["view"]["live"]["payload"]["html"], json!(html));
    for n in 1..=60 {
        h.server().publish(full(state("text", json!({"html": html, "zoom": 160, "scroll": n as f64 / 100.0}))));
    }
    for n in 1..=60 {
        let text = c.next_event(WAIT).expect("every step (US-051-AC2)");
        assert!(text.len() < 512, "a scroll step is {} bytes", text.len());
        let e: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(e["kept"], json!(["html"]));
        assert!(e["view"]["live"]["payload"].get("html").is_none());
        assert_eq!(e["view"]["live"]["payload"]["scroll"], json!(n as f64 / 100.0), "in order");
    }
    // A tablet that joins now gets everything.
    let first = Sse::connect(h.port()).next_json(WAIT).unwrap();
    assert_eq!(first["view"]["live"]["payload"]["html"], json!(html));
    assert_eq!(first["view"]["live"]["payload"]["scroll"], json!(0.6));
    assert!(first.get("kept").is_none());
}

#[test]
fn s33_a_quran_page_turn_streams_no_verses_and_a_changed_verse_streams_them_all() {
    let verses = |n: usize| -> Vec<Value> { (1..=n).map(|a| json!({"surah": 2, "ayah": a, "arabic": "بِسْمِ ٱللَّهِ", "translation": "In the name"})).collect() };
    let quran = |v: &[Value], page: usize| state("quran", json!({"verses": v, "textMode": "ar+tr", "scale": 100, "page": page, "pageCount": 40}));
    let h = start_server(full(quran(&verses(200), 0)));
    let mut c = Sse::connect(h.port());
    c.next_event(WAIT).unwrap();
    h.server().publish(full(quran(&verses(200), 1)));
    let turn = c.next_json(WAIT).unwrap();
    assert_eq!(turn["kept"], json!(["verses"]));
    assert_eq!(turn["view"]["live"]["payload"]["page"], json!(1));
    h.server().publish(full(quran(&verses(199), 1)));
    let new = c.next_json(WAIT).unwrap();
    assert!(new.get("kept").is_none());
    assert_eq!(new["view"]["live"]["payload"]["verses"], json!(verses(199)));
}

#[test]
fn s33_a_pdf_page_step_names_the_same_images_without_the_pages_being_published_again() {
    let mut h = controller(std::net::Ipv4Addr::LOCALHOST, fixed_addresses());
    let publisher = h.controller.publisher();
    let images: Vec<Vec<u8>> = (0..3u8).map(|n| vec![n; 50]).collect();
    let pages: Vec<String> = images.iter().map(|b| data_url("image/jpeg", b)).collect();
    publisher.publish(full(state("pdf", json!({"slot": "remind", "pageCount": 3, "page": 1, "pages": pages}))));
    let step = |page: usize| state("pdf", json!({"slot": "remind", "pageCount": 3, "page": page}));
    // While tablets are off, too: the state kept for later is whole.
    publisher.publish_step(step(2), kept(&["pages"]), None);
    assert_eq!(publisher.latest().state.unwrap()["live"]["payload"], json!({"slot": "remind", "pageCount": 3, "page": 2, "pages": pages}));
    let port = free_port();
    h.controller.apply(true, port as u32, "revamp").unwrap();
    let mut c = Sse::connect(port);
    let first = c.next_json(WAIT).unwrap();
    assert_eq!(first["view"]["live"]["payload"]["page"], json!(2));
    publisher.publish_step(step(3), kept(&["pages"]), None);
    let turned = c.next_json(WAIT).unwrap();
    assert_eq!(turned["view"]["live"]["payload"]["page"], json!(3));
    assert_eq!(turned["view"]["live"]["payload"]["pages"], first["view"]["live"]["payload"]["pages"]);
    for (i, bytes) in images.iter().enumerate() {
        let path = turned["view"]["live"]["payload"]["pages"][i].as_str().unwrap();
        assert_eq!(&get(port, path).body, bytes);
    }
    // The next Send replaces them (US-051-AC6).
    let old = turned["view"]["live"]["payload"]["pages"][0].as_str().unwrap().to_string();
    publisher.publish(full(json!({"audience": "idle", "live": null})));
    c.next_event(WAIT).unwrap();
    assert_eq!(get(port, &old).status, 404);
}

#[test]
fn s33_an_image_changed_in_a_step_is_never_mistaken_for_the_one_before_it() {
    let h = start_server(Published::default());
    let p = h.server();
    let mut c = Sse::connect(h.port());
    c.next_event(WAIT).unwrap();
    let (a, b) = (data_url("image/png", b"aaaa"), data_url("image/png", b"bbbb"));
    p.publish(full(state("x", json!({"heavy": "h", "png": a}))));
    p.publish_step(state("x", json!({"png": b})), kept(&["heavy"]), None);
    p.publish(full(state("x", json!({"heavy": "h", "png": a}))));
    let path = |v: &Value| v["view"]["live"]["payload"]["png"].as_str().unwrap().to_string();
    let seen: Vec<Value> = (0..3).map(|_| c.next_json(WAIT).unwrap()).collect();
    assert_eq!(seen[1]["view"]["live"]["payload"]["heavy"], json!("h"));
    assert_eq!(path(&seen[0]), format!("/asset/{}", sha256_hex(b"aaaa")));
    assert_eq!(path(&seen[1]), format!("/asset/{}", sha256_hex(b"bbbb")));
    assert_eq!(path(&seen[2]), path(&seen[0]));
}

#[test]
fn s33_a_slide_step_still_serves_the_slides_the_laptop_fetches_from_the_web() {
    use crate::remote::view::{remote_view, remote_view_step, Step};
    let urls: Vec<String> = (0..4).map(|i| format!("https://img.example/{i}.jpg")).collect();
    let first = remote_view(&full(state("slides", json!({"images": urls, "index": 0}))), BUILD);
    let step = Step { state: state("slides", json!({"index": 2})), kept: kept(&["images"]), stage: None };
    let next = remote_view_step(&step, BUILD, &first);
    let whole = remote_view(&full(state("slides", json!({"images": urls, "index": 2}))), BUILD);
    assert_eq!((next.json, next.web, next.fetch_order), (whole.json, whole.web, whole.fetch_order));
    assert_eq!(next.decoded, 0);
}

/// The worst the app allows: a PDF far longer than the owner's 438 pages, 16 tablets, and one that
/// drops out and comes back in the middle.
#[test]
fn s33_sixteen_tablets_follow_200_fast_page_turns_of_a_1000_page_pdf_and_one_that_rejoins_is_current() {
    let pages: Vec<String> = (0..1000u32).map(|n| data_url("image/jpeg", &n.to_le_bytes().repeat(5000))).collect();
    let body = |page: usize| json!({"slot": "remind", "pageCount": 1000, "page": page});
    let mut whole = body(1);
    whole["pages"] = json!(pages);
    let h = start_server(full(state("pdf", whole)));
    let mut tablets: Vec<Sse> = (0..16).map(|_| Sse::connect(h.port())).collect();
    for t in &mut tablets {
        t.next_event(WAIT).unwrap();
    }
    let page_of = |v: &Value| v["view"]["live"]["payload"]["page"].as_u64().unwrap() as usize;
    for page in 2..=100 {
        h.server().publish_step(state("pdf", body(page)), kept(&["pages"]), None);
    }
    let mut gone = tablets.pop().unwrap();
    for page in 2..=100 {
        assert_eq!(page_of(&gone.next_json(WAIT).unwrap()), page);
    }
    gone.close();
    assert!(eventually(WAIT, || h.server().clients() == 15));
    for page in 101..=200 {
        h.server().publish_step(state("pdf", body(page)), kept(&["pages"]), None);
    }
    for t in &mut tablets {
        for page in 2..=200 {
            assert_eq!(page_of(&t.next_json(WAIT).expect("every turn, in order (US-051-AC2)")), page);
        }
    }
    let back = Sse::connect(h.port()).next_json(WAIT).unwrap();
    assert_eq!(page_of(&back), 200);
    assert_eq!(back["view"]["live"]["payload"]["pages"].as_array().unwrap().len(), 1000);
    let shown = back["view"]["live"]["payload"]["pages"][199].as_str().unwrap();
    assert_eq!(get(h.port(), shown).body, 199u32.to_le_bytes().repeat(5000));
}
