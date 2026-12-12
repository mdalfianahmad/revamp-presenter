//! Test-only fixture program (session 26): the real tablet server over a folder on disk (the
//! production web bundle, `dist/`), on 127.0.0.1, for the browser tests (playwright.config.ts).
//!
//!     cargo run -p core --example remote_fixture -- <bundle folder> <port> <control port>
//!
//! A second, loopback-only control port lets tests publish states as the app would:
//! `POST /publish` with `{"state": <presenting state>, "stage": {"width", "height"} | null}`, and
//! `GET /status` answers `{"clients": n}`. The control port exists in this program only, never in
//! the library or the app; it is the only place in the repo that reads a request body.

use presenter_core::remote::bundle::DirBundle;
use presenter_core::remote::clock::SystemClock;
use presenter_core::remote::server::{RemoteServer, ServerConfig};
use presenter_core::remote::view::{Published, Stage};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::sync::Arc;

/// The app version the fixture's events name (a fixture version, never the app's own).
const FIXTURE_BUILD: &str = "0.0.0-fixture";

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [dir, port, control] = &args[..] else {
        eprintln!("usage: remote_fixture <bundle folder> <port> <control port>");
        std::process::exit(2);
    };
    let (port, control): (u16, u16) = (port.parse().expect("port"), control.parse().expect("control port"));
    let server = Arc::new(
        RemoteServer::start(
            ServerConfig { bind: Ipv4Addr::LOCALHOST, port, build: FIXTURE_BUILD.into() },
            Arc::new(DirBundle::new(dir)),
            Arc::new(SystemClock::new()),
            Published::default(),
            Arc::new(|_| {}),
        )
        .unwrap_or_else(|e| panic!("tablet server did not start: {e:?}")),
    );
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, control)).expect("control port");
    eprintln!("remote_fixture: tablet server on 127.0.0.1:{port}, control on 127.0.0.1:{control}");
    for conn in listener.incoming().flatten() {
        let server = server.clone();
        std::thread::spawn(move || control_request(conn, &server));
    }
}

fn control_request(stream: TcpStream, server: &RemoteServer) {
    let mut reader = BufReader::new(stream.try_clone().expect("clone"));
    let mut line = String::new();
    if reader.read_line(&mut line).is_err() {
        return;
    }
    let mut length = 0usize;
    loop {
        let mut h = String::new();
        if reader.read_line(&mut h).is_err() || h.trim().is_empty() {
            break;
        }
        if let Some((k, v)) = h.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
                length = v.trim().parse().unwrap_or(0);
            }
        }
    }
    let mut body = vec![0u8; length];
    let _ = reader.read_exact(&mut body);
    let (status, answer) = match line.split_whitespace().take(2).collect::<Vec<_>>()[..] {
        ["GET", "/status"] => ("200 OK", json!({"clients": server.clients()})),
        ["POST", "/publish"] => match serde_json::from_slice::<Value>(&body) {
            Ok(v) => {
                let stage = v.get("stage").and_then(|s| Some(Stage { width: s.get("width")?.as_f64()?, height: s.get("height")?.as_f64()? }));
                server.publish(Published { state: v.get("state").cloned(), stage });
                ("200 OK", json!({"published": true}))
            }
            Err(e) => ("400 Bad Request", json!({"error": e.to_string()})),
        },
        _ => ("404 Not Found", json!({})),
    };
    let text = answer.to_string();
    let mut out = stream;
    let _ = write!(out, "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n{text}", text.len());
}
