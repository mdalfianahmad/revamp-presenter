//! US-056 · Find the laptop by name (AC1 and AC2; the rest is session 28's).

use super::support::*;
use crate::remote::announce::{Announcement, Announcer, MdnsAnnouncer, SERVICE_TYPE};
use crate::remote::net::{Addresses, SystemAddresses};
use crate::remote::rules::{valid_name, valid_port};
use crate::remote::status::REMOTE_NAME;
use std::net::{IpAddr, Ipv4Addr};
use std::time::{Duration, Instant};

fn log(h: &ControllerHarness) -> Vec<Announcement> {
    h.announcer.log.lock().unwrap().clone()
}

fn announce(name: &str, port: u16) -> Announcement {
    Announcement::Announce { name: name.into(), port, addresses: vec![Ipv4Addr::new(192, 168, 1, 10)] }
}

// US-056-AC1
#[test]
fn us_056_ac1_while_running_the_name_is_announced_and_off_name_or_port_changes_withdraw_it_and_announce_anew_within_2s() {
    let mut h = controller(Ipv4Addr::LOCALHOST, fixed_addresses());
    let (p1, p2) = (free_port(), free_port());
    // Off: nothing is announced.
    h.controller.apply(false, p1 as u32, "revamp").unwrap();
    assert!(log(&h).iter().all(|a| *a == Announcement::Withdraw), "{:?}", log(&h));
    h.announcer.log.lock().unwrap().clear();

    let t = Instant::now();
    let s = h.controller.apply(true, p1 as u32, "revamp").unwrap();
    assert_eq!(s.name.as_deref(), Some("revamp"));
    assert!(s.error.is_none(), "{s:?}");
    assert_eq!(log(&h), vec![announce("revamp", p1)], "the name, the laptop's IPv4 addresses and the port");
    // Applying the same settings again changes nothing.
    h.controller.apply(true, p1 as u32, "revamp").unwrap();
    assert_eq!(log(&h).len(), 1);

    let s = h.controller.apply(true, p1 as u32, "hall-2").unwrap();
    assert_eq!(s.name.as_deref(), Some("hall-2"));
    assert_eq!(log(&h)[1..], [Announcement::Withdraw, announce("hall-2", p1)], "old withdrawn, new made");

    let s = h.controller.apply(true, p2 as u32, "hall-2").unwrap();
    assert!(s.running && s.port == p2);
    assert_eq!(log(&h)[3..], [Announcement::Withdraw, announce("hall-2", p2)], "port change re-announces");

    let s = h.controller.apply(false, p2 as u32, "hall-2").unwrap();
    assert_eq!(s.name, None);
    assert_eq!(log(&h)[5..], [Announcement::Withdraw], "off withdraws");
    assert!(t.elapsed() < Duration::from_secs(2));
}

// US-056-AC1
#[test]
fn us_056_ac1_an_invalid_name_or_port_is_refused_natively_never_announced_and_nothing_changes() {
    let mut h = controller(Ipv4Addr::LOCALHOST, fixed_addresses());
    let port = free_port();
    for bad in ["", "My Laptop", "-a", "a-", &"a".repeat(33), "Revamp", "revamp.local", "rév", "a_b", "a b"] {
        let e = h.controller.apply(true, port as u32, bad).expect_err(bad);
        assert!(e.starts_with("REMOTE-NAME"), "{bad}: {e}");
        assert!(!valid_name(bad), "{bad}");
    }
    for bad_port in [0u32, 80, 1023, 65536, 70000] {
        let e = h.controller.apply(true, bad_port, "revamp").expect_err("port");
        assert!(e.starts_with("REMOTE-PORT"), "{bad_port}: {e}");
        assert!(!valid_port(bad_port));
    }
    assert!(log(&h).is_empty(), "nothing announced: {:?}", log(&h));
    assert!(!h.controller.status().running, "nothing started");
    assert!(h.statuses.lock().unwrap().is_empty(), "nothing to tell the host");
    for good in ["revamp", "a", "0", "hall-2", "a-b-c", &"a".repeat(32), "9lives"] {
        assert!(valid_name(good), "{good}");
    }
    for good_port in [1024u32, 8317, 65535] {
        assert!(valid_port(good_port), "{good_port}");
    }
    // Running with a good name, an invalid one leaves the announcement and the server as they are.
    h.controller.apply(true, port as u32, "revamp").unwrap();
    let before = log(&h);
    assert!(h.controller.apply(true, port as u32, "Bad Name").is_err());
    assert_eq!(log(&h), before);
    let s = h.controller.status();
    assert!(s.running && s.name.as_deref() == Some("revamp"));
    h.controller.apply(false, port as u32, "revamp").unwrap();
}

// US-056-AC2
#[test]
fn us_056_ac2_when_the_name_cannot_be_announced_the_server_still_runs_with_name_none_and_remote_name() {
    let mut h = controller(Ipv4Addr::LOCALHOST, fixed_addresses());
    *h.announcer.failing.lock().unwrap() = true;
    let port = free_port();
    let s = h.controller.apply(true, port as u32, "revamp").unwrap();
    assert!(s.running, "{s:?}");
    assert_eq!(s.name, None);
    assert_eq!(s.error, Some(REMOTE_NAME));
    assert_eq!(h.controller.status().error, Some(REMOTE_NAME));
    assert_eq!(h.statuses.lock().unwrap().last().map(|s| (s.running, s.name.clone(), s.error)), Some((true, None, Some(REMOTE_NAME))));
    // The server answers.
    assert_eq!(get(port, "/").status, 200);
    let mut tablet = Sse::connect(port);
    assert!(tablet.next_event(Duration::from_secs(1)).is_some());
    // Once announcing works again, a new apply announces and clears the code.
    *h.announcer.failing.lock().unwrap() = false;
    let s = h.controller.apply(true, port as u32, "hall").unwrap();
    assert_eq!((s.name.as_deref(), s.error), (Some("hall"), None));
    h.controller.apply(false, port as u32, "hall").unwrap();
}

// US-056-AC1
#[test]
fn us_056_ac1_mdns_announces_name_local_and_the_http_service_and_answers_for_no_other_name() {
    use mdns_sd::{HostnameResolutionEvent, ServiceDaemon, ServiceEvent};
    let name = format!("revamp-s26-{}", std::process::id());
    let port = free_port();
    // The laptop's own IPv4 addresses, as the controller passes them.
    let own = SystemAddresses.ipv4();
    assert!(!own.is_empty(), "this machine has a non-loopback IPv4 address");
    let mut announcer = MdnsAnnouncer::default();
    announcer.announce(&name, port, &own).expect("announced");

    let browser = ServiceDaemon::new().unwrap();
    let events = browser.browse(SERVICE_TYPE).unwrap();
    let deadline = Instant::now() + Duration::from_secs(2);
    let mut found = None;
    while Instant::now() < deadline && found.is_none() {
        if let Ok(ServiceEvent::ServiceResolved(s)) = events.recv_timeout(Duration::from_millis(100)) {
            if s.get_hostname() == format!("{name}.local.") {
                found = Some(s);
            }
        }
    }
    let found = found.expect("service found within 2 s");
    assert_eq!(found.get_port(), port);
    assert!(found.get_addresses().iter().all(|a| a.is_ipv4()), "IPv4 only: {:?}", found.get_addresses());
    let announced: Vec<Ipv4Addr> = found.get_addresses_v4().into_iter().collect();
    // Each interface answers with its own address (a browser on this machine may hear the
    // loopback answer); never an address that is not this machine's.
    assert!(!announced.is_empty() && announced.iter().all(|a| own.contains(a) || a.is_loopback()), "announced {announced:?}, own {own:?}");

    // The host name resolves; another name gets no answer.
    let resolve = |host: &str| -> Vec<IpAddr> {
        let rx = browser.resolve_hostname(host, Some(1500)).unwrap();
        let mut out = Vec::new();
        while let Ok(e) = rx.recv_timeout(Duration::from_millis(1600)) {
            match e {
                HostnameResolutionEvent::AddressesFound(_, addrs) => out.extend(addrs.iter().map(|a| a.to_ip_addr())),
                HostnameResolutionEvent::SearchStopped(_) | HostnameResolutionEvent::SearchTimeout(_) => break,
                _ => {}
            }
        }
        out
    };
    let resolved = resolve(&format!("{name}.local."));
    assert!(!resolved.is_empty() && resolved.iter().all(|a| matches!(a, IpAddr::V4(v4) if own.contains(v4) || v4.is_loopback())), "{resolved:?}");
    assert!(resolve(&format!("{name}-other.local.")).is_empty(), "no answer for another name");

    // Withdrawn: the browser sees it go.
    let t = Instant::now();
    announcer.withdraw();
    let mut removed = false;
    while t.elapsed() < Duration::from_secs(2) && !removed {
        if let Ok(ServiceEvent::ServiceRemoved(_, full)) = events.recv_timeout(Duration::from_millis(100)) {
            removed = full.starts_with(&name);
        }
    }
    assert!(removed, "withdrawn within 2 s");
    let _ = browser.shutdown();
}
