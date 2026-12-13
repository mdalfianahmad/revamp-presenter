//! S29-freeze: the measurement harness (not a criterion test; `#[ignore]`d, run by hand):
//!
//!     cargo test --release -p core s29_freeze_measure -- --ignored --nocapture
//!
//! The real server on 127.0.0.1 with the system clock, three stream clients reading on their own
//! threads, and a realistic sequence published at presenter speed (a cached slide deck of large data
//! URLs, a 20-page PDF, Quran pages with a juz of verses, then a fast burst), through the same
//! `Publisher` the app's publish hook uses (the state cloned as the hook clones it). Recorded per
//! publish: the publish call's own time, and the time from the call to the whole event having
//! arrived at each client. Printed as p50/p95/max with the event sizes. NOTES.md (S29) holds the
//! numbers before and after.

use super::support::*;
use crate::remote::clock::SystemClock;
use crate::remote::controller::{ControllerParts, RemoteController};
use crate::remote::announce::FakeAnnouncer;
use crate::remote::bundle::DirBundle;
use crate::remote::view::Published;
use serde_json::{json, Value};
use std::io::Read;
use std::net::Ipv4Addr;
use std::sync::mpsc;
use std::sync::Arc;
use std::time::{Duration, Instant};

/// Pseudo-random bytes (no `rand` dependency): incompressible like a real JPEG or PNG.
fn noise(seed: u64, len: usize) -> Vec<u8> {
    let mut x = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
    (0..len)
        .map(|_| {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            x as u8
        })
        .collect()
}

pub fn slides_state(images: usize, bytes: usize, index: usize) -> Value {
    let urls: Vec<String> = (0..images).map(|i| format!("https://images.example/slide-{i}.jpg?format=1500w")).collect();
    let sources: Vec<String> = (0..images).map(|i| data_url("image/jpeg", &noise(i as u64 + 1, bytes))).collect();
    json!({"audience": "live", "live": {"kind": "slides", "payload": {"images": urls, "sources": sources, "index": index}, "title": "Slides"}, "keyboard": "on", "idleScreen": "revamp"})
}

pub fn pdf_state(pages: usize, bytes: usize, page: usize) -> Value {
    let images: Vec<String> = (0..pages).map(|i| data_url("image/jpeg", &noise(100 + i as u64, bytes))).collect();
    json!({"audience": "live", "live": {"kind": "pdf", "payload": {"slot": "remind", "pageCount": pages, "page": page, "pages": images}, "title": "PDF"}, "keyboard": "on", "idleScreen": "revamp"})
}

pub fn quran_state(verses: usize, page: usize) -> Value {
    let arabic = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ".repeat(6);
    let translation = "In the name of Allah, the Entirely Merciful, the Especially Merciful. ".repeat(5);
    let list: Vec<Value> = (0..verses).map(|i| json!({"surah": 2, "ayah": i + 1, "arabic": arabic, "translation": translation})).collect();
    json!({"audience": "live", "live": {"kind": "quran", "payload": {"verses": list, "textMode": "ar+tr", "scale": 100, "page": page, "pageCount": 40}, "title": "Juz 1"}, "keyboard": "on", "idleScreen": "revamp"})
}

fn pct(sorted: &[f64], p: f64) -> f64 {
    if sorted.is_empty() {
        return f64::NAN;
    }
    let i = ((sorted.len() as f64 - 1.0) * p).round() as usize;
    sorted[i]
}

fn summary(name: &str, mut v: Vec<f64>) -> String {
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    format!("{name}: n={} p50={:.2}ms p95={:.2}ms max={:.2}ms", v.len(), pct(&v, 0.5), pct(&v, 0.95), v.last().copied().unwrap_or(f64::NAN))
}

/// A stream client on its own thread: sends (arrival time, event length) of each `data:` event.
fn reader(port: u16, out: mpsc::Sender<(Instant, usize)>) {
    let mut sse = Sse::connect(port);
    sse.stream.set_read_timeout(Some(Duration::from_millis(5))).unwrap();
    let _ = sse.next_event(Duration::from_secs(2)); // the first (current) view
    let mut buf: Vec<u8> = Vec::new();
    let mut chunk = vec![0u8; 1 << 20];
    loop {
        match sse.stream.read(&mut chunk) {
            Ok(0) => return,
            Ok(n) => {
                buf.extend_from_slice(&chunk[..n]);
                while let Some(p) = buf.windows(2).position(|w| w == b"\n\n") {
                    let block: Vec<u8> = buf.drain(..p + 2).collect();
                    if block.starts_with(b"data: ") && out.send((Instant::now(), block.len())).is_err() {
                        return;
                    }
                }
            }
            Err(_) => {}
        }
    }
}

struct Run {
    call_ms: Vec<f64>,
    deliver_ms: Vec<f64>,
    sizes: Vec<usize>,
}

fn run(publisher: &crate::remote::controller::Publisher, readers: &[mpsc::Receiver<(Instant, usize)>], states: &[Value], gap: Duration) -> Run {
    let mut r = Run { call_ms: Vec::new(), deliver_ms: Vec::new(), sizes: Vec::new() };
    let mut started = Vec::new();
    for s in states {
        // The app's hook owns the state it hands over (S29: it no longer copies it), so the copy is
        // made before the clock starts; `copy` below reports what the hook's copy used to cost.
        let owned = s.clone();
        let t0 = Instant::now();
        publisher.publish(Published { state: Some(owned), stage: None });
        r.call_ms.push(t0.elapsed().as_secs_f64() * 1000.0);
        started.push(t0);
        std::thread::sleep(gap);
    }
    // Each client receives every event in publish order (US-051-AC2).
    for rx in readers {
        for t0 in &started {
            match rx.recv_timeout(Duration::from_secs(30)) {
                Ok((at, len)) => {
                    r.deliver_ms.push(at.duration_since(*t0).as_secs_f64() * 1000.0);
                    r.sizes.push(len);
                }
                Err(_) => r.deliver_ms.push(f64::INFINITY),
            }
        }
    }
    r
}

#[test]
#[ignore = "measurement harness, run by hand (S29-freeze)"]
fn s29_freeze_measure() {
    let bundle = bundle_dir();
    let mut controller = RemoteController::new(ControllerParts {
        bundle: Arc::new(DirBundle::new(&bundle.root)),
        clock: Arc::new(SystemClock::new()),
        addresses: fixed_addresses(),
        announcer: Box::new(FakeAnnouncer::default()),
        build: BUILD.into(),
        bind: Ipv4Addr::LOCALHOST,
        on_status: Arc::new(|_| {}),
    });
    let publisher = controller.publisher();
    let deck: Vec<Value> = (0..12).map(|i| slides_state(12, 600 << 10, i)).collect();
    let pdf: Vec<Value> = (0..20).map(|p| pdf_state(20, 300 << 10, p + 1)).collect();
    let quran: Vec<Value> = (0..20).map(|p| quran_state(250, p)).collect();

    // One copy of each state: what the app's hook did on every publish before session 29 (and the
    // publisher a second time while tablet displays ran).
    let mut copies = Vec::new();
    for s in deck.iter().chain(&pdf).chain(&quran) {
        let t0 = Instant::now();
        let c = s.clone();
        copies.push(t0.elapsed().as_secs_f64() * 1000.0);
        drop(c);
    }
    println!("S29 measure · {}", summary("one copy of a state", copies));
    // Tablets off: the publish call alone.
    let mut off = Vec::new();
    for s in deck.iter().chain(&pdf).chain(&quran) {
        let owned = s.clone();
        let t0 = Instant::now();
        publisher.publish(Published { state: Some(owned), stage: None });
        off.push(t0.elapsed().as_secs_f64() * 1000.0);
    }
    println!("S29 measure · {}", summary("tablets off · publish call", off));

    let port = super::support::free_port();
    controller.apply(true, port as u32, "revamp").unwrap();
    let mut rxs = Vec::new();
    for _ in 0..3 {
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || reader(port, tx));
        rxs.push(rx);
    }
    std::thread::sleep(Duration::from_millis(300));
    for rx in &rxs {
        while rx.try_recv().is_ok() {}
    }
    for (name, states, gap) in [("slides 12x600KB cached", &deck, Duration::from_millis(300)), ("pdf 20x300KB", &pdf, Duration::from_millis(300)), ("quran 250 verses", &quran, Duration::from_millis(300)), ("pdf burst 50ms", &pdf, Duration::from_millis(50))] {
        let r = run(&publisher, &rxs, states, gap);
        let (min, max) = (r.sizes.iter().min().copied().unwrap_or(0), r.sizes.iter().max().copied().unwrap_or(0));
        println!("S29 measure · {name} · {} · {} · event bytes {min}..{max}", summary("publish call", r.call_ms), summary("publish to whole event at client", r.deliver_ms));
        std::thread::sleep(Duration::from_millis(300));
    }
    controller.apply(false, port as u32, "revamp").unwrap();
}
