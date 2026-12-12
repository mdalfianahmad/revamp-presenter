//! The remote status the host is told (PRD "Shared contracts", Tablet displays).

use serde_json::{json, Value};
use std::net::Ipv4Addr;

/// The error codes of the catalogue (`src/log/errors.ts`) the server reports.
pub const REMOTE_PORT: &str = "REMOTE-PORT";
pub const REMOTE_NO_NETWORK: &str = "REMOTE-NO-NETWORK";
pub const REMOTE_START: &str = "REMOTE-START";
pub const REMOTE_NAME: &str = "REMOTE-NAME";

#[derive(Clone, Debug, PartialEq, Default)]
pub struct RemoteStatus {
    pub running: bool,
    pub port: u16,
    pub addresses: Vec<Ipv4Addr>,
    pub clients: usize,
    /// The announced name, or None when announcing failed (or the server is off).
    pub name: Option<String>,
    pub error: Option<&'static str>,
}

impl RemoteStatus {
    /// As the host bridge carries it: `{running, port, addresses, clients, name, error}`.
    pub fn to_json(&self) -> Value {
        json!({
            "running": self.running,
            "port": self.port,
            "addresses": self.addresses.iter().map(|a| a.to_string()).collect::<Vec<_>>(),
            "clients": self.clients,
            "name": self.name,
            "error": self.error,
        })
    }
}
