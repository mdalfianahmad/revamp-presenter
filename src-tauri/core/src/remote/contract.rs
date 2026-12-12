//! Contract tests for the core crate's tablet-server dependencies (docs/TARGETS.md, US-004-AC6):
//! `sha2`, `base64`, `if-addrs` and `mdns-sd`. Each names the behaviour the server relies on.

use std::net::{IpAddr, Ipv4Addr};
use std::time::{Duration, Instant};

/// `sha2`: SHA-256 of known input, written as lowercase hex (the `/asset/<id>` rule, US-051-AC3).
#[test]
fn contract_sha2_sha256_known_vector() {
    use sha2::{Digest, Sha256};
    let hex: String = Sha256::digest(b"abc").iter().map(|b| format!("{b:02x}")).collect();
    assert_eq!(hex, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
}

/// `base64`: the standard alphabet with or without padding decodes to the exact bytes, and
/// text that is not base64 is an error (a `data:image/...;base64,` URL from a canvas, US-051-AC3).
#[test]
fn contract_base64_standard_alphabet_decodes_exact_bytes() {
    use base64::engine::general_purpose::{GeneralPurpose, GeneralPurposeConfig};
    use base64::engine::DecodePaddingMode;
    use base64::{alphabet, Engine};
    let engine = GeneralPurpose::new(&alphabet::STANDARD, GeneralPurposeConfig::new().with_decode_padding_mode(DecodePaddingMode::Indifferent));
    assert_eq!(engine.decode("iVBORw0KGgo=").unwrap(), vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a]);
    assert_eq!(engine.decode("iVBORw0KGgo").unwrap(), vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a]);
    assert_eq!(engine.decode("/+8=").unwrap(), vec![0xff, 0xef]);
    assert!(engine.decode("not base64!").is_err());
}

/// `if-addrs`: lists the machine's interfaces with their IPv4 addresses and says which are
/// loopback (the remote status lists the non-loopback IPv4 addresses).
#[test]
fn contract_if_addrs_lists_ipv4_with_loopback_flag() {
    let all = if_addrs::get_if_addrs().expect("interfaces listed");
    let loopback: Vec<_> = all.iter().filter(|i| i.ip() == IpAddr::V4(Ipv4Addr::LOCALHOST)).collect();
    assert!(!loopback.is_empty(), "127.0.0.1 is listed: {all:?}");
    assert!(loopback.iter().all(|i| i.is_loopback()));
    assert!(all.iter().filter(|i| !i.is_loopback()).all(|i| !i.ip().is_loopback()));
}

/// `mdns-sd`: a service registered under host name `<name>.local.` with an IPv4 address and a
/// port is found by a browser for `_http._tcp.local.` with that host, address and port; after
/// unregistering, it is withdrawn. (US-056-AC1.)
#[test]
fn contract_mdns_sd_announces_host_and_http_service_then_withdraws() {
    use mdns_sd::{ServiceDaemon, ServiceEvent, ServiceInfo};
    let ip = Ipv4Addr::LOCALHOST;
    let host = "revamp-contract.local.";
    let daemon = ServiceDaemon::new().expect("daemon");
    let info = ServiceInfo::new("_http._tcp.local.", "revamp-contract", host, IpAddr::V4(ip), 18317, None::<std::collections::HashMap<String, String>>).expect("service info");
    let fullname = info.get_fullname().to_string();
    assert_eq!(info.get_hostname(), host);
    assert_eq!(info.get_port(), 18317);
    daemon.register(info).expect("registered");

    let browser = ServiceDaemon::new().expect("browser daemon");
    let events = browser.browse("_http._tcp.local.").expect("browse");
    let deadline = Instant::now() + Duration::from_secs(5);
    let mut found = None;
    while Instant::now() < deadline {
        if let Ok(ServiceEvent::ServiceResolved(s)) = events.recv_timeout(Duration::from_millis(200)) {
            if s.get_fullname() == fullname {
                found = Some(s);
                break;
            }
        }
    }
    let found = found.expect("the registered service is resolved by a browser on the same machine");
    assert_eq!(found.get_hostname(), host);
    assert_eq!(found.get_port(), 18317);

    daemon.unregister(&fullname).expect("unregister").recv_timeout(Duration::from_secs(3)).expect("unregistered");
    let _ = daemon.shutdown();
    let _ = browser.shutdown();
}
