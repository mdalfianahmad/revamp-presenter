//! US-051 · Live stream and images.

use super::support::*;
use crate::remote::limits::{KEEPALIVE_AFTER, MAX_STREAMS, STALLED_CLIENT_DROP};
use crate::remote::net::FixedAddresses;
use crate::remote::policy::ASSET_CACHE_CONTROL;
use crate::remote::view::{stage_from_physical, Published, Stage};
use serde_json::{json, Value};
use std::net::{Ipv4Addr, TcpStream};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

const MS250: Duration = Duration::from_millis(250);

fn publish(h: &Harness, state: Value) {
    h.server().publish(Published { state: Some(state), stage: None });
}

fn repo(path: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..").join(path)
}

// US-051-AC1
#[test]
fn us_051_ac1_the_stream_is_text_event_stream_and_its_first_event_is_the_current_view_sent_on_connect() {
    let h = start_server(Published::default());
    let mut a = Sse::connect(h.port());
    assert_eq!(a.response.status, 200);
    assert_eq!(a.response.header("Content-Type"), Some("text/event-stream"));
    // Nothing published yet: view null, sent without waiting for a change.
    let first = a.next_json(Duration::from_millis(500)).expect("first event on connect");
    assert_eq!(first, json!({"view": null, "stage": null, "build": BUILD}));
    // After a publish, a tablet that joins gets that view first.
    let state = json!({"audience": "live", "live": {"kind": "text", "payload": {"html": "<p>x</p>", "zoom": 160, "scroll": 0}, "title": "T"}, "keyboard": "on", "idleScreen": "revamp"});
    h.server().publish(Published { state: Some(state.clone()), stage: Some(Stage { width: 1280.0, height: 720.0 }) });
    assert_eq!(a.next_json(MS250).unwrap()["view"], state);
    let mut b = Sse::connect(h.port());
    let first = b.next_json(Duration::from_millis(500)).expect("first event on connect");
    assert_eq!(first, json!({"view": state, "stage": {"width": 1280, "height": 720}, "build": BUILD}));
}

// US-051-AC2
#[test]
fn us_051_ac2_every_published_state_reaches_every_client_in_order_within_250ms() {
    let h = start_server(Published::default());
    let mut clients: Vec<Sse> = (0..3).map(|_| Sse::connect(h.port())).collect();
    for c in clients.iter_mut() {
        c.next_event(Duration::from_secs(1)).unwrap();
    }
    for n in 0..40 {
        publish(&h, json!({"n": n}));
    }
    for c in clients.iter_mut() {
        for n in 0..40 {
            assert_eq!(c.next_json(Duration::from_secs(2)).expect("every state")["view"], json!({"n": n}), "in order");
        }
    }
    for n in 100..110 {
        let t = Instant::now();
        publish(&h, json!({"n": n}));
        for c in clients.iter_mut() {
            let e = c.next_json(MS250).expect("within 250 ms");
            assert_eq!(e["view"], json!({"n": n}));
        }
        assert!(t.elapsed() < MS250, "publish {n} reached all three in {:?}", t.elapsed());
    }
}

/// A JPEG's first bytes, and an SVG as text.
const JPEG: &[u8] = &[0xff, 0xd8, 0xff, 0xe0, 0, 16, b'J', b'F', b'I', b'F', 0, 1, 2, 3, 0xff, 0xd9];
const SVG: &str = "<svg xmlns='http://www.w3.org/2000/svg' width='1' height='1'/>";

// US-051-AC3
#[test]
fn us_051_ac3_data_image_urls_become_asset_paths_named_by_sha256_and_the_asset_route_returns_those_bytes() {
    let h = start_server(Published::default());
    let mut c = Sse::connect(h.port());
    c.next_event(Duration::from_secs(1)).unwrap();
    let png = data_url("image/png", PNG_BYTES);
    let jpeg = data_url("image/jpeg", JPEG);
    let svg = "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20width='1'%20height='1'/%3E".to_string();
    publish(&h, json!({"live": {"kind": "slides", "payload": {"images": [png, jpeg, "https://images.squarespace-cdn.com/a.jpg", png], "index": 0}}, "nested": [{"deep": {"svg": svg}}]}));
    let e = c.next_json(MS250).unwrap();
    let (png_id, jpeg_id, svg_id) = (sha256_hex(PNG_BYTES), sha256_hex(JPEG), sha256_hex(SVG.as_bytes()));
    // US-051-AC3 amended 13 December 2026 (Alfian, S29): a slide image address in a `slides` view
    // also becomes `/asset/<id>`, the id the SHA-256 of the address (was: delivered unchanged).
    let web_id = sha256_hex(b"https://images.squarespace-cdn.com/a.jpg");
    assert_eq!(e["view"]["live"]["payload"]["images"], json!([format!("/asset/{png_id}"), format!("/asset/{jpeg_id}"), format!("/asset/{web_id}"), format!("/asset/{png_id}")]));
    assert_eq!(e["view"]["nested"][0]["deep"]["svg"], json!(format!("/asset/{svg_id}")));
    for (id, bytes, mime) in [(&png_id, PNG_BYTES, "image/png"), (&jpeg_id, JPEG, "image/jpeg"), (&svg_id, SVG.as_bytes(), "image/svg+xml")] {
        assert!(id.len() == 64 && id.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()), "lowercase hex sha-256");
        let r = get(h.port(), &format!("/asset/{id}"));
        assert_eq!(r.status, 200, "{mime}");
        assert_eq!(r.body, bytes, "{mime}: exactly the image bytes");
        assert_eq!(r.header("Content-Type"), Some(mime));
        assert_eq!(r.header("Cache-Control"), Some(ASSET_CACHE_CONTROL));
        assert_eq!(ASSET_CACHE_CONTROL, "public, max-age=31536000, immutable");
    }
    // Only a whole string value is an image URL: text that merely contains one, and keys, stay.
    let inside = format!("<img src=\"{png}\">");
    publish(&h, json!({"html": inside, png.clone(): "key"}));
    let e = c.next_json(MS250).unwrap();
    assert_eq!(e["view"]["html"], json!(inside));
    assert_eq!(e["view"][png.as_str()], json!("key"));
}

fn pdf_state(page: u32, pages: &[String]) -> Value {
    json!({
        "audience": "live",
        "live": {"kind": "pdf", "payload": {"slot": "remind", "pageCount": pages.len(), "page": page, "pages": pages}, "title": "REMIND"},
        "keyboard": "on",
        "idleScreen": "revamp"
    })
}

// US-051-AC4
#[test]
fn us_051_ac4_no_event_carries_image_bytes_and_turning_a_pdf_page_names_the_same_three_asset_paths() {
    let h = start_server(Published::default());
    let mut c = Sse::connect(h.port());
    c.next_event(Duration::from_secs(1)).unwrap();
    // Three page images as the PDF view renders them (JPEG data URLs), each different.
    let pages: Vec<String> = (0..3u8).map(|i| data_url("image/jpeg", &[JPEG, &[i; 4096]].concat())).collect();
    publish(&h, pdf_state(1, &pages));
    let first = c.next_event(MS250).unwrap();
    assert!(!first.contains("data:image/"), "no image bytes in the event");
    assert!(first.len() < 2048, "the event is small: {} bytes", first.len());
    publish(&h, pdf_state(2, &pages));
    let turned = c.next_event(MS250).unwrap();
    assert!(!turned.contains("data:image/"));
    let paths = |t: &str| serde_json::from_str::<Value>(t).unwrap()["view"]["live"]["payload"]["pages"].clone();
    let expected: Vec<String> = pages.iter().map(|p| format!("/asset/{}", sha256_hex(&decode(p)))).collect();
    assert_eq!(paths(&first), json!(expected));
    assert_eq!(paths(&turned), json!(expected), "the same three paths after the page turn");
    let page = |t: &str| serde_json::from_str::<Value>(t).unwrap()["view"]["live"]["payload"]["page"].clone();
    assert_eq!((page(&first), page(&turned)), (json!(1), json!(2)));
}

fn decode(url: &str) -> Vec<u8> {
    use base64::Engine;
    base64::engine::general_purpose::STANDARD.decode(url.split_once(',').unwrap().1).unwrap()
}

/// A minimal CSV reader for the Quran file: fields split on commas, a quoted field may hold
/// commas and doubled quotes. Only for reading the file in this test.
fn csv_fields(line: &str) -> Vec<String> {
    let mut out = vec![String::new()];
    let mut quoted = false;
    let mut chars = line.chars().peekable();
    while let Some(ch) = chars.next() {
        match (ch, quoted) {
            ('"', true) if chars.peek() == Some(&'"') => {
                out.last_mut().unwrap().push('"');
                chars.next();
            }
            ('"', _) => quoted = !quoted,
            (',', false) => out.push(String::new()),
            (c, _) => out.last_mut().unwrap().push(c),
        }
    }
    out
}

/// A quoted value of `key` in `src/quran/files.ts`, the one module that names the data files and
/// the CSV columns the app reads (US-019-AC6): this test takes the names from there.
fn quran_files_value(key: &str) -> String {
    let files = std::fs::read_to_string(repo("src/quran/files.ts")).unwrap();
    let at = files.find(&format!("{key}: \"")).unwrap_or_else(|| panic!("{key} in src/quran/files.ts")) + key.len() + 3;
    files[at..at + files[at..].find('"').unwrap()].to_string()
}

/// Real verses from data/ (read only): (surah, ayah, arabic, translation), exactly as stored.
fn real_verses(wanted: &[(u32, u32)]) -> Vec<(u32, u32, String, String)> {
    let csv = std::fs::read_to_string(repo(&quran_files_value("text"))).unwrap();
    let header = csv_fields(csv.lines().next().unwrap());
    let col = |n: &str| header.iter().position(|h| *h == n).unwrap();
    let (s, a, ar) = (col(&quran_files_value("surah")), col(&quran_files_value("ayah")), col(&quran_files_value("arabic")));
    let sahih = std::fs::read_to_string(repo(&quran_files_value("translation"))).unwrap();
    wanted
        .iter()
        .map(|&(surah, ayah)| {
            let row = csv.lines().skip(1).map(csv_fields).find(|f| f[s] == surah.to_string() && f[a] == ayah.to_string()).unwrap();
            let prefix = format!("{surah}|{ayah}|");
            let tr = sahih.lines().find_map(|l| l.strip_prefix(prefix.as_str())).unwrap().to_string();
            (surah, ayah, row[ar].clone(), tr)
        })
        .collect()
}

// US-051-AC5
#[test]
fn us_051_ac5_verse_strings_and_sanitised_html_arrive_character_for_character() {
    let h = start_server(Published::default());
    let mut c = Sse::connect(h.port());
    c.next_event(Duration::from_secs(1)).unwrap();
    let wanted: Vec<(u32, u32)> = (1..=7).map(|a| (1, a)).chain([(2, 255), (2, 282), (18, 10), (33, 56), (112, 1), (114, 6)]).collect();
    let verses = real_verses(&wanted);
    assert!(verses.iter().any(|v| v.3.contains('[')), "bracketed translations included");
    let verse_json: Vec<Value> = verses.iter().map(|(s, a, ar, tr)| json!({"surah": s, "ayah": a, "arabic": ar, "translation": tr})).collect();
    let quran = json!({"audience": "live", "live": {"kind": "quran", "payload": {"verses": verse_json, "textMode": "ar+tr", "scale": 100, "page": 0, "pageCount": 3}, "title": "Al-Fatihah"}, "keyboard": "on", "idleScreen": "revamp"});
    publish(&h, quran.clone());
    let got = c.next_json(MS250).unwrap();
    assert_eq!(got["view"], quran, "the whole state, unchanged");
    for (i, (_, _, ar, tr)) in verses.iter().enumerate() {
        let v = &got["view"]["live"]["payload"]["verses"][i];
        assert_eq!(v["arabic"].as_str().unwrap().as_bytes(), ar.as_bytes(), "arabic {i} byte for byte");
        assert_eq!(v["translation"].as_str().unwrap().as_bytes(), tr.as_bytes(), "translation {i} byte for byte");
    }
    for fixture in ["tests/fixtures/remote/sanitised-sayyidul-istighfar.html", "tests/fixtures/remote/sanitised-text.html"] {
        let html = std::fs::read_to_string(repo(fixture)).unwrap();
        let text = json!({"audience": "live", "live": {"kind": "text", "payload": {"html": html, "zoom": 160, "scroll": 0.25}, "title": "Sayyidul Istighfar"}, "keyboard": "on", "idleScreen": "revamp"});
        publish(&h, text.clone());
        let got = c.next_json(MS250).unwrap();
        assert_eq!(got["view"], text, "{fixture}");
        assert_eq!(got["view"]["live"]["payload"]["html"].as_str().unwrap().as_bytes(), html.as_bytes(), "{fixture} byte for byte");
    }
    // Numbers, booleans and nulls too.
    let misc = json!({"f": 0.1, "big": 9007199254740993u64, "neg": -3, "t": true, "n": null, "e": "", "s": " padded \t\r\n "});
    publish(&h, misc.clone());
    assert_eq!(c.next_json(MS250).unwrap()["view"], misc);
}

// US-051-AC6
#[test]
fn us_051_ac6_the_server_keeps_the_images_of_the_latest_published_state_only() {
    let h = start_server(Published::default());
    let mut c = Sse::connect(h.port());
    c.next_event(Duration::from_secs(1)).unwrap();
    let (one, two, three) = (b"one-image".to_vec(), b"two-image".to_vec(), b"three-image".to_vec());
    publish(&h, json!({"a": data_url("image/png", &one), "b": data_url("image/png", &two)}));
    c.next_event(MS250).unwrap();
    assert_eq!(get(h.port(), &format!("/asset/{}", sha256_hex(&one))).status, 200);
    publish(&h, json!({"b": data_url("image/png", &two), "c": data_url("image/png", &three)}));
    c.next_event(MS250).unwrap();
    assert_eq!(get(h.port(), &format!("/asset/{}", sha256_hex(&one))).status, 404, "only in an earlier state");
    assert_eq!(get(h.port(), &format!("/asset/{}", sha256_hex(&two))).body, two);
    assert_eq!(get(h.port(), &format!("/asset/{}", sha256_hex(&three))).body, three);
    for never in [sha256_hex(b"never published"), "0".repeat(64), sha256_hex(&two).to_uppercase(), sha256_hex(&two)[..63].to_string(), format!("{}0", sha256_hex(&two))] {
        assert_eq!(get(h.port(), &format!("/asset/{never}")).status, 404, "{never}");
    }
    publish(&h, json!({"audience": "idle"}));
    c.next_event(MS250).unwrap();
    assert_eq!(get(h.port(), &format!("/asset/{}", sha256_hex(&two))).status, 404, "nothing kept once no image is live");
}

// US-051-AC7
#[test]
fn us_051_ac7_every_event_carries_the_stage_at_that_publish_or_null() {
    let h = start_server(Published::default());
    let mut c = Sse::connect(h.port());
    assert_eq!(c.next_json(Duration::from_secs(1)).unwrap()["stage"], Value::Null);
    h.server().publish(Published { state: Some(json!({"n": 1})), stage: Some(Stage { width: 1920.0, height: 1080.0 }) });
    assert_eq!(c.next_json(MS250).unwrap()["stage"], json!({"width": 1920, "height": 1080}));
    h.server().publish(Published { state: Some(json!({"n": 2})), stage: Some(Stage { width: 1366.5, height: 768.0 }) });
    assert_eq!(c.next_json(MS250).unwrap()["stage"], json!({"width": 1366.5, "height": 768}));
    h.server().publish(Published { state: Some(json!({"n": 3})), stage: None });
    let e = c.next_json(MS250).unwrap();
    assert_eq!(e["stage"], Value::Null, "no audience window");
    assert_eq!(e["build"], json!(BUILD));
    // The audience window's inner size in CSS pixels: physical pixels over the scale factor.
    assert_eq!(stage_from_physical(3840, 2160, 2.0), Some(Stage { width: 1920.0, height: 1080.0 }));
    assert_eq!(stage_from_physical(1920, 1080, 1.25), Some(Stage { width: 1536.0, height: 864.0 }));
    assert_eq!(stage_from_physical(1280, 720, 0.0), None);
    assert_eq!(stage_from_physical(1280, 720, f64::NAN), None);
}

// US-051-AC8 (amended 13 December 2026, Alfian: a keep-alive about every second, not after 15 s)
#[test]
fn us_051_ac8_a_keep_alive_line_after_1s_with_nothing_to_send_and_again_every_second_while_the_stream_is_open() {
    assert_eq!(KEEPALIVE_AFTER, Duration::from_secs(1), "PRD US-051-AC8 (amended): after 1 second with nothing to send");
    let h = start_server(Published::default());
    let mut c = Sse::connect(h.port());
    c.next_event(Duration::from_secs(1)).unwrap();
    // The server notes the time just after its write; let it, before the manual clock moves.
    let settle = || std::thread::sleep(Duration::from_millis(100));
    settle();
    h.clock.advance(KEEPALIVE_AFTER - Duration::from_millis(100));
    assert_eq!(c.next_block(Duration::from_millis(300)), None, "nothing before 1 s");
    h.clock.advance(Duration::from_millis(100));
    assert_eq!(c.next_block(Duration::from_millis(500)).as_deref(), Some(": keep-alive"));
    // Again every second while nothing else is sent (keeps the tablet's Wi-Fi awake).
    for _ in 0..3 {
        settle();
        h.clock.advance(KEEPALIVE_AFTER - Duration::from_millis(100));
        assert_eq!(c.next_block(Duration::from_millis(300)), None, "not before the next second");
        h.clock.advance(Duration::from_millis(100));
        assert_eq!(c.next_block(Duration::from_millis(500)).as_deref(), Some(": keep-alive"));
    }
    // A publish restarts the wait.
    publish(&h, json!({"n": 1}));
    c.next_event(MS250).unwrap();
    settle();
    h.clock.advance(KEEPALIVE_AFTER - Duration::from_millis(100));
    assert_eq!(c.next_block(Duration::from_millis(300)), None);
    h.clock.advance(Duration::from_millis(100));
    assert_eq!(c.next_block(Duration::from_millis(500)).as_deref(), Some(": keep-alive"));
}

// US-051-AC8
#[test]
fn us_051_ac8_a_stalled_client_delays_no_one_and_is_dropped_after_10s_without_accepting_data() {
    let h = start_server(Published::default());
    let stalled = Sse::connect(h.port()); // never reads again
    let mut healthy = Sse::connect(h.port());
    healthy.next_event(Duration::from_secs(1)).unwrap();
    assert!(eventually(Duration::from_secs(1), || h.server().clients() == 2));
    // More than the socket buffers hold, so the stalled client's connection fills up.
    let big = "x".repeat(24 << 20);
    publish(&h, json!({"big": big}));
    assert_eq!(healthy.next_json(Duration::from_secs(10)).unwrap()["view"]["big"].as_str().map(str::len), Some(24 << 20));
    std::thread::sleep(Duration::from_millis(300));
    for n in 0..5 {
        let t = Instant::now();
        publish(&h, json!({"n": n}));
        assert_eq!(healthy.next_json(MS250).expect("not delayed by the stalled client")["view"], json!({"n": n}));
        assert!(t.elapsed() < MS250);
    }
    assert_eq!(h.server().clients(), 2, "not dropped before 10 s");
    h.clock.advance(STALLED_CLIENT_DROP - Duration::from_millis(100));
    std::thread::sleep(Duration::from_millis(300));
    assert_eq!(h.server().clients(), 2, "not dropped at 9.9 s");
    h.clock.advance(Duration::from_millis(100));
    assert!(eventually(Duration::from_secs(1), || h.server().clients() == 1), "dropped at 10 s");
    let mut s = stalled.stream;
    assert!(super::support::closed_within(&mut s, Duration::from_secs(5)), "its connection is closed");
    publish(&h, json!({"after": true}));
    assert_eq!(healthy.next_json(MS250).unwrap()["view"], json!({"after": true}));
}

// US-051-AC9
#[test]
fn us_051_ac9_at_most_16_streams_the_next_is_503_and_after_one_closes_a_new_one_is_accepted() {
    assert_eq!(MAX_STREAMS, 16);
    let h = start_server(Published::default());
    let mut open: Vec<Sse> = (0..16).map(|_| Sse::connect(h.port())).collect();
    for s in open.iter_mut() {
        s.next_event(Duration::from_secs(1)).unwrap();
    }
    let refused = Sse::try_connect(h.port()).err().expect("17th refused");
    assert_eq!(refused.status, 503);
    assert_eq!(h.server().clients(), 16);
    open.pop().unwrap().close();
    assert!(eventually(Duration::from_secs(2), || h.server().clients() == 15));
    let mut again = Sse::try_connect(h.port()).ok().expect("accepted once one closed");
    assert!(again.next_event(Duration::from_secs(1)).is_some());
    assert_eq!(Sse::try_connect(h.port()).err().map(|r| r.status), Some(503), "full again");
}

// US-051-AC10
#[test]
fn us_051_ac10_the_status_clients_equals_open_streams_within_2s_of_a_tablet_joining_or_leaving() {
    let mut h = controller(Ipv4Addr::LOCALHOST, Arc::new(FixedAddresses(vec![Ipv4Addr::new(10, 0, 0, 2)])));
    let port = free_port();
    assert_eq!(h.controller.apply(true, port as u32, "revamp").unwrap().clients, 0);
    let told = |h: &ControllerHarness| h.statuses.lock().unwrap().last().map(|s| s.clients);
    let mut tablets = Vec::new();
    for n in 1..=3 {
        tablets.push(Sse::connect(port));
        assert!(eventually(Duration::from_secs(2), || h.controller.status().clients == n && told(&h) == Some(n)), "joined: {n}");
    }
    for n in (0..3).rev() {
        tablets.pop().unwrap().close();
        assert!(eventually(Duration::from_secs(2), || h.controller.status().clients == n && told(&h) == Some(n)), "left: {n}");
    }
    // A tablet that vanishes without closing cleanly (its socket dropped) also counts as gone.
    let t = Sse::connect(port);
    assert!(eventually(Duration::from_secs(2), || h.controller.status().clients == 1));
    drop(t);
    assert!(eventually(Duration::from_secs(2), || h.controller.status().clients == 0));
    h.controller.apply(false, port as u32, "revamp").unwrap();
    let _ = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).is_err();
}
