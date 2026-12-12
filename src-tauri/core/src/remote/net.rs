//! The laptop's network addresses (remote status `addresses`; the name announcement).

use std::net::{IpAddr, Ipv4Addr};

pub trait Addresses: Send + Sync {
    /// The laptop's non-loopback IPv4 addresses, sorted, without repeats.
    fn ipv4(&self) -> Vec<Ipv4Addr>;
}

/// The machine's interfaces, read each time (`if-addrs`).
pub struct SystemAddresses;

impl Addresses for SystemAddresses {
    fn ipv4(&self) -> Vec<Ipv4Addr> {
        let mut out: Vec<Ipv4Addr> = if_addrs::get_if_addrs()
            .unwrap_or_default()
            .into_iter()
            .filter(|i| !i.is_loopback())
            .filter_map(|i| match i.ip() {
                IpAddr::V4(v4) if !v4.is_loopback() && !v4.is_unspecified() => Some(v4),
                _ => None,
            })
            .collect();
        out.sort();
        out.dedup();
        out
    }
}

/// A fixed list (tests).
pub struct FixedAddresses(pub Vec<Ipv4Addr>);

impl Addresses for FixedAddresses {
    fn ipv4(&self) -> Vec<Ipv4Addr> {
        self.0.clone()
    }
}
