//! The name announcement (US-056): `<remote.name>.local` with the laptop's IPv4 addresses and an
//! `_http._tcp` service on the port, by mDNS. Behind a small interface so the controller is tested
//! with a fake and no network (US-056-AC1, AC2).

use std::net::{IpAddr, Ipv4Addr};
use std::time::Duration;
use std::sync::{Arc, Mutex};

/// The mDNS service type announced.
pub const SERVICE_TYPE: &str = "_http._tcp.local.";

pub trait Announcer: Send {
    /// Announce `name` (`<name>.local`) with `addresses` and the service on `port`, replacing any
    /// earlier announcement. Err with the reason when it cannot.
    fn announce(&mut self, name: &str, port: u16, addresses: &[Ipv4Addr]) -> Result<(), String>;
    /// Withdraw the announcement, if any.
    fn withdraw(&mut self);
}

/// The real announcer on `mdns-sd`: one daemon per announcement, shut when withdrawn, so
/// nothing answers on the network while tablet displays are off. It answers only for the
/// records it was given: the service and the host name `<name>.local`.
#[derive(Default)]
pub struct MdnsAnnouncer {
    current: Option<(mdns_sd::ServiceDaemon, String)>,
}

impl Announcer for MdnsAnnouncer {
    fn announce(&mut self, name: &str, port: u16, addresses: &[Ipv4Addr]) -> Result<(), String> {
        self.withdraw();
        let daemon = mdns_sd::ServiceDaemon::new().map_err(|e| e.to_string())?;
        // IPv4 only (PRD "Shared contracts": the laptop's IPv4 addresses): no IPv6 answers.
        if let Err(e) = daemon.disable_interface(mdns_sd::IfKind::IPv6) {
            let _ = daemon.shutdown();
            return Err(e.to_string());
        }
        let ips: Vec<IpAddr> = addresses.iter().map(|a| IpAddr::V4(*a)).collect();
        let info = mdns_sd::ServiceInfo::new(SERVICE_TYPE, name, &format!("{name}.local."), &ips[..], port, None::<std::collections::HashMap<String, String>>)
            .map_err(|e| e.to_string())?
            // Follow the laptop's addresses when it joins or leaves a network while running.
            .enable_addr_auto();
        let fullname = info.get_fullname().to_string();
        if let Err(e) = daemon.register(info) {
            let _ = daemon.shutdown();
            return Err(e.to_string());
        }
        self.current = Some((daemon, fullname));
        Ok(())
    }

    fn withdraw(&mut self) {
        if let Some((daemon, fullname)) = self.current.take() {
            // Sends the goodbye packets, then stops answering.
            if let Ok(done) = daemon.unregister(&fullname) {
                let _ = done.recv_timeout(Duration::from_secs(1));
            }
            let _ = daemon.shutdown();
        }
    }
}

impl Drop for MdnsAnnouncer {
    fn drop(&mut self) {
        self.withdraw();
    }
}

/// What a fake announcer was asked to do, in order.
#[derive(Clone, Debug, PartialEq)]
pub enum Announcement {
    Announce { name: String, port: u16, addresses: Vec<Ipv4Addr> },
    Withdraw,
}

/// A fake announcer for tests: records every call; fails while `failing` is set.
#[derive(Clone, Default)]
pub struct FakeAnnouncer {
    pub log: Arc<Mutex<Vec<Announcement>>>,
    pub failing: Arc<Mutex<bool>>,
}

impl Announcer for FakeAnnouncer {
    fn announce(&mut self, name: &str, port: u16, addresses: &[Ipv4Addr]) -> Result<(), String> {
        if *self.failing.lock().unwrap() {
            return Err("announcing is failing (test)".into());
        }
        self.log.lock().unwrap().push(Announcement::Announce { name: name.into(), port, addresses: addresses.to_vec() });
        Ok(())
    }
    fn withdraw(&mut self) {
        self.log.lock().unwrap().push(Announcement::Withdraw);
    }
}
