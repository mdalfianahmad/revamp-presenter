//! US-050 · Tablet server.

use super::support::*;
use crate::remote::bundle::{BundleSource, DirBundle};
use crate::remote::net::{Addresses, SystemAddresses};
use crate::remote::policy::{NOSNIFF, TABLET_PAGE_CSP};
use crate::remote::status::REMOTE_PORT;
use crate::remote::view::Published;
use serde_json::json;
use std::collections::HashMap;
use std::io::{ErrorKind, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::sync::Arc;
use std::time::{Duration, Instant};

fn refused(port: u16) -> bool {
    match TcpStream::connect_timeout(&(Ipv4Addr::LOCALHOST, port).into(), Duration::from_secs(1)) {
        Ok(_) => false,
        Err(e) => e.kind() == ErrorKind::ConnectionRefused,
    }
}

// US-050-AC1
#[test]
fn us_050_ac1_with_tablet_displays_off_by_default_a_connection_to_the_port_is_refused() {
    let mut h = controller(Ipv4Addr::UNSPECIFIED, fixed_addresses());
    let port = free_port();
    // Never applied (the default): nothing listens, the status says so.
    assert!(!h.controller.status().running);
    assert!(refused(port), "nothing listens on {port} before tablet displays are turned on");
    // Applied off: still nothing.
    let s = h.controller.apply(false, port as u32, "revamp").unwrap();
    assert!(!s.running);
    assert!(refused(port));
    // On, then off again: the socket is gone.
    assert!(h.controller.apply(true, port as u32, "revamp").unwrap().running);
    assert!(!refused(port));
    h.controller.apply(false, port as u32, "revamp").unwrap();
    assert!(refused(port), "turned off: the port is closed");
    // Publishing while off opens nothing.
    h.controller.publisher().publish(Published { state: Some(json!({"audience": "idle"})), stage: None });
    assert!(refused(port));
}

// US-050-AC2
#[test]
fn us_050_ac2_on_listens_on_every_ipv4_interface_within_2s_and_off_closes_the_socket_and_every_stream_within_2s() {
    let mut h = controller(Ipv4Addr::UNSPECIFIED, Arc::new(SystemAddresses));
    let port = free_port();
    let t = Instant::now();
    let s = h.controller.apply(true, port as u32, "revamp").unwrap();
    assert!(s.running && s.port == port, "{s:?}");
    assert!(t.elapsed() < Duration::from_secs(2), "started in {:?}", t.elapsed());
    // Every IPv4 interface: loopback and each of the machine's own addresses answer the page.
    let mut addresses = SystemAddresses.ipv4();
    addresses.push(Ipv4Addr::LOCALHOST);
    for ip in &addresses {
        let mut c = TcpStream::connect_timeout(&(*ip, port).into(), Duration::from_secs(2)).unwrap_or_else(|e| panic!("{ip}: {e}"));
        c.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        c.write_all(b"GET / HTTP/1.1\r\nHost: t\r\n\r\n").unwrap();
        let mut raw = Vec::new();
        let _ = c.read_to_end(&mut raw);
        assert_eq!(parse_response(&raw).map(|r| r.status), Some(200), "page on {ip}");
    }
    let mut streams = vec![Sse::connect(port), Sse::connect(port)];
    for s in streams.iter_mut() {
        assert!(s.next_event(Duration::from_secs(1)).is_some());
    }
    let t = Instant::now();
    let s = h.controller.apply(false, port as u32, "revamp").unwrap();
    assert!(!s.running);
    for s in streams.iter_mut() {
        assert!(closed_within(&mut s.stream, Duration::from_secs(2)), "stream closed");
    }
    assert!(refused(port), "socket closed");
    assert!(t.elapsed() < Duration::from_secs(2), "off took {:?}", t.elapsed());
}

// US-050-AC3
#[test]
fn us_050_ac3_get_root_returns_the_tablet_page_and_the_bundle_files_it_loads() {
    let h = start_server(Published::default());
    let page = get(h.port(), "/");
    assert_eq!(page.status, 200);
    assert_eq!(page.body, PAGE);
    assert_eq!(page.header("Content-Type"), Some("text/html; charset=utf-8"));
    let script = get(h.port(), "/assets/remote-abc.js");
    assert_eq!((script.status, script.body.as_slice()), (200, SCRIPT));
    assert_eq!(script.header("Content-Type"), Some("text/javascript; charset=utf-8"));
    for (path, mime) in [("remote-abc.css", "text/css; charset=utf-8"), ("font-x.woff2", "font/woff2"), ("revamp-y.png", "image/png")] {
        let r = get(h.port(), &format!("/assets/{path}"));
        assert_eq!(r.status, 200, "{path}");
        assert_eq!(r.body, std::fs::read(h.bundle.root.join("assets").join(path)).unwrap(), "{path} byte for byte");
        assert_eq!(r.header("Content-Type"), Some(mime), "{path}");
    }
    // A query string changes nothing.
    assert_eq!(get(h.port(), "/?from=bookmark").body, PAGE);
}

// US-050-AC4
#[test]
fn us_050_ac4_only_get_and_head_are_answered_and_no_request_changes_anything() {
    let image = data_url("image/png", PNG_BYTES);
    let state = json!({"audience": "live", "live": {"kind": "image", "payload": {"png": image}, "title": "T"}, "keyboard": "on", "idleScreen": "revamp"});
    let h = start_server(Published { state: Some(state), stage: None });
    let id = sha256_hex(PNG_BYTES);
    let before_files = folder_snapshot(&h.bundle.dir);
    let before_event = Sse::connect(h.port()).next_event(Duration::from_secs(1)).unwrap();
    let routes = ["/", "/stream", &format!("/asset/{id}"), "/assets/remote-abc.js", "/nope", "/index.html"];
    let body = r#"{"audience":"idle","live":null,"keyboard":"off"}"#;
    for route in routes {
        for method in ["POST", "PUT", "DELETE", "PATCH", "OPTIONS", "TRACE", "CONNECT", "PROPFIND"] {
            let raw = format!("{method} {route} HTTP/1.1\r\nHost: t\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}", body.len());
            let r = request(h.port(), raw.as_bytes());
            assert_eq!(r.status, 405, "{method} {route}");
            assert_eq!(r.header("Allow"), Some("GET, HEAD"), "{method} {route}");
        }
    }
    // HEAD is answered like GET, without a body.
    let head = request(h.port(), b"HEAD / HTTP/1.1\r\nHost: t\r\n\r\n");
    assert_eq!(head.status, 200);
    assert!(head.body.is_empty());
    assert_eq!(head.header("Content-Length"), Some(PAGE.len().to_string().as_str()));
    // Nothing changed: the stream's current view, the image, every file.
    assert_eq!(Sse::connect(h.port()).next_event(Duration::from_secs(1)).unwrap(), before_event);
    assert_eq!(get(h.port(), &format!("/asset/{id}")).body, PNG_BYTES);
    assert_eq!(folder_snapshot(&h.bundle.dir), before_files);
}

// US-050-AC5
#[test]
fn us_050_ac5_unknown_and_unsafe_paths_are_404_and_never_a_file_from_outside_the_bundle() {
    let h = start_server(Published::default());
    let secret_abs = h.bundle.secret.to_string_lossy().replace('\\', "/");
    let paths = vec![
        "/nope".to_string(),
        "/assets/missing.js".into(),
        "/assets/".into(),
        "/assets".into(),
        "/asset/".into(),
        "/../secret.txt".into(),
        "/assets/../index.html".into(),
        "/assets/../../secret.txt".into(),
        "/%2e%2e/secret.txt".into(),
        "/%2E%2E/secret.txt".into(),
        "/assets/%2e%2e/index.html".into(),
        "/assets/%2e%2e%2f%2e%2e%2fsecret.txt".into(),
        "/assets/..%2f..%2fsecret.txt".into(),
        "/assets\\..\\..\\secret.txt".into(),
        "/assets/..\\index.html".into(),
        "/\\secret.txt".into(),
        "/etc/passwd".into(),
        "//etc/passwd".into(),
        "/assets//etc/passwd".into(),
        "/C:/Windows/win.ini".into(),
        "/C:\\Windows\\win.ini".into(),
        format!("/{secret_abs}"),
        secret_abs.clone(),
        format!("/assets/{secret_abs}"),
        "/index.html".into(),
        "/audience.html".into(),
        "/remote.html".into(),
        "/data/quran.csv".into(),
        "/assets/.".into(),
        "/assets/..".into(),
    ];
    for path in &paths {
        let r = get(h.port(), path);
        assert_eq!(r.status, 404, "{path}");
        let body = String::from_utf8_lossy(&r.body);
        for leaked in [SECRET, "HOST PAGE", "AUDIENCE PAGE", "DATA FILE"] {
            assert!(!body.contains(leaked), "{path} leaked {leaked}");
        }
    }
    // The folder source itself never leaves its root, whatever it is asked.
    let source = DirBundle::new(&h.bundle.root);
    for bad in ["../secret.txt", "assets/../../secret.txt", &secret_abs, "/etc/passwd", "assets\\..\\..\\secret.txt", ""] {
        assert!(source.file(bad).is_none(), "{bad}");
    }
}

fn directives(policy: &str) -> HashMap<String, Vec<String>> {
    policy
        .split(';')
        .filter_map(|p| {
            let mut words = p.split_whitespace();
            Some((words.next()?.to_string(), words.map(String::from).collect()))
        })
        .collect()
}

// US-050-AC6
#[test]
fn us_050_ac6_every_response_carries_nosniff_and_the_page_carries_the_policy() {
    let image = data_url("image/png", PNG_BYTES);
    let h = start_server(Published { state: Some(json!({"img": image})), stage: None });
    let id = sha256_hex(PNG_BYTES);
    let mut answers = vec![
        ("GET /", get(h.port(), "/")),
        ("HEAD /", request(h.port(), b"HEAD / HTTP/1.1\r\n\r\n")),
        ("GET asset", get(h.port(), &format!("/asset/{id}"))),
        ("GET bundle file", get(h.port(), "/assets/remote-abc.js")),
        ("404", get(h.port(), "/nope")),
        ("404 asset", get(h.port(), &format!("/asset/{}", "0".repeat(64)))),
        ("405", request(h.port(), b"POST / HTTP/1.1\r\nContent-Length: 0\r\n\r\n")),
        ("400", request(h.port(), b"NONSENSE\r\n\r\n")),
        ("HEAD /stream", request(h.port(), b"HEAD /stream HTTP/1.1\r\n\r\n")),
    ];
    let stream = Sse::connect(h.port());
    answers.push(("GET /stream", Response { body: vec![], ..stream.response }));
    let mut open: Vec<Sse> = (0..15).map(|_| Sse::connect(h.port())).collect();
    answers.push(("503", Sse::try_connect(h.port()).err().expect("17th stream refused")));
    for (what, r) in &answers {
        assert_eq!(r.header(NOSNIFF.0), Some(NOSNIFF.1), "{what}: {r:?}");
    }
    assert_eq!(answers[7].1.status, 400);
    let policy = answers[0].1.header("Content-Security-Policy").expect("page has a policy");
    assert_eq!(policy, TABLET_PAGE_CSP);
    let d = directives(policy);
    for own in ["script-src", "style-src", "font-src", "connect-src"] {
        assert_eq!(d[own], vec!["'self'"], "{own}");
    }
    assert_eq!(d["img-src"], vec!["'self'", "data:", "blob:"]);
    assert_eq!(d["default-src"], vec!["'none'"], "anything not named is refused");
    assert_eq!(answers[1].1.header("Content-Security-Policy"), Some(TABLET_PAGE_CSP), "HEAD of the page too");
    open.clear();
}

// US-050-AC6
#[test]
fn us_050_ac6_the_policy_text_lives_in_one_module() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
    let mut found = Vec::new();
    fn walk(p: &std::path::Path, found: &mut Vec<String>) {
        for e in std::fs::read_dir(p).unwrap() {
            let path = e.unwrap().path();
            if path.is_dir() {
                walk(&path, found);
            } else if path.extension().is_some_and(|x| x == "rs") && std::fs::read_to_string(&path).unwrap().contains(TABLET_PAGE_CSP.split(';').nth(1).unwrap()) {
                found.push(path.to_string_lossy().replace('\\', "/"));
            }
        }
    }
    for dir in ["src", "examples", "../src"] {
        let d = root.join(dir);
        if d.exists() {
            walk(&d, &mut found);
        }
    }
    assert_eq!(found.len(), 1, "{found:?}");
    assert!(found[0].ends_with("core/src/remote/policy.rs"), "{found:?}");
}

// US-050-AC7
#[test]
fn us_050_ac7_when_the_port_cannot_be_opened_the_server_does_not_start_and_reports_remote_port() {
    let blocker = TcpListener::bind((Ipv4Addr::UNSPECIFIED, 0)).unwrap();
    let port = blocker.local_addr().unwrap().port();
    let mut h = controller(Ipv4Addr::UNSPECIFIED, fixed_addresses());
    let s = h.controller.apply(true, port as u32, "revamp").expect("refusal is a status, not an error");
    assert!(!s.running, "{s:?}");
    assert_eq!(s.error, Some(REMOTE_PORT));
    assert_eq!(s.clients, 0);
    assert_eq!(h.controller.status().error, Some(REMOTE_PORT));
    assert_eq!(h.statuses.lock().unwrap().last().map(|s| (s.running, s.error)), Some((false, Some(REMOTE_PORT))), "the host is told");
    assert!(h.announcer.log.lock().unwrap().iter().all(|a| !matches!(a, crate::remote::announce::Announcement::Announce { .. })), "nothing announced");
    // Publishing works as before and the other program keeps its port.
    h.controller.publisher().publish(Published { state: Some(json!({"audience": "idle"})), stage: None });
    let _c = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
    blocker.set_nonblocking(false).unwrap();
    assert!(blocker.accept().is_ok(), "the connection went to the other program");
    // Once the port is free, turning on again starts.
    drop(blocker);
    let s = h.controller.apply(true, port as u32, "revamp").unwrap();
    assert!(s.running && s.error.is_none(), "{s:?}");
    h.controller.apply(false, port as u32, "revamp").unwrap();
}

/// Send `raw` on a fresh connection and report whether the server closed it without answering.
fn closed_without_answer(port: u16, raw: &[u8]) -> bool {
    let mut c = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
    let _ = c.write_all(raw);
    c.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
    let mut out = Vec::new();
    let mut buf = [0u8; 4096];
    loop {
        match c.read(&mut buf) {
            Ok(0) => return out.is_empty(),
            Ok(n) => out.extend_from_slice(&buf[..n]),
            Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) => return false,
            Err(_) => return out.is_empty(),
        }
    }
}

// US-050-AC9
#[test]
fn us_050_ac9_a_request_line_longer_than_8kb_is_closed_while_other_tablets_keep_receiving() {
    let h = start_server(Published::default());
    let mut tablet = Sse::connect(h.port());
    tablet.next_event(Duration::from_secs(1)).unwrap();
    let long_path = format!("/{}", "a".repeat(9000));
    assert!(closed_without_answer(h.port(), format!("GET {long_path} HTTP/1.1\r\nHost: t\r\n\r\n").as_bytes()));
    // No line end at all: closed once past 8 KB, without waiting for more.
    let mut c = TcpStream::connect((Ipv4Addr::LOCALHOST, h.port())).unwrap();
    c.write_all(format!("GET /{}", "b".repeat(8300)).as_bytes()).unwrap();
    assert!(closed_within(&mut c, Duration::from_secs(1)));
    // The tablet still gets a publish in time.
    let t = Instant::now();
    h.server().publish(Published { state: Some(json!({"n": 1})), stage: None });
    let e = tablet.next_json(Duration::from_millis(250)).expect("tablet still receives");
    assert_eq!(e["view"], json!({"n": 1}));
    assert!(t.elapsed() < Duration::from_millis(250));
    // A request line of exactly 8 KB is still answered.
    let path = format!("/{}", "c".repeat(8 * 1024 - "GET / HTTP/1.1".len()));
    let line = format!("GET {path} HTTP/1.1");
    assert_eq!(line.len(), 8 * 1024);
    assert_eq!(request(h.port(), format!("{line}\r\nHost: t\r\n\r\n").as_bytes()).status, 404);
}

// US-050-AC9
#[test]
fn us_050_ac9_a_request_whose_headers_are_not_finished_within_5s_is_closed_while_other_tablets_keep_receiving() {
    let h = start_server(Published::default());
    let mut tablet = Sse::connect(h.port());
    tablet.next_event(Duration::from_secs(1)).unwrap();
    let mut slow = TcpStream::connect((Ipv4Addr::LOCALHOST, h.port())).unwrap();
    slow.write_all(b"GET / HTTP/1.1\r\nHost: t\r\n").unwrap();
    std::thread::sleep(Duration::from_millis(100));
    h.clock.advance(Duration::from_millis(4900));
    assert!(!closed_within(&mut slow, Duration::from_millis(300)), "still open before 5 s");
    let t = Instant::now();
    h.server().publish(Published { state: Some(json!({"n": 2})), stage: None });
    assert_eq!(tablet.next_json(Duration::from_millis(250)).expect("tablet receives meanwhile")["view"], json!({"n": 2}));
    assert!(t.elapsed() < Duration::from_millis(250));
    h.clock.advance(Duration::from_millis(100));
    assert!(closed_within(&mut slow, Duration::from_secs(1)), "closed at 5 s");
    // The tablet's stream was never subject to that deadline.
    h.clock.advance(Duration::from_secs(1));
    h.server().publish(Published { state: Some(json!({"n": 3})), stage: None });
    assert_eq!(tablet.next_json(Duration::from_millis(250)).unwrap()["view"], json!({"n": 3}));
}
