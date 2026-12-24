//! Tablet displays on and off (US-050-AC1, AC2, AC7; US-056-AC1, AC2): the server, the name
//! announcement and the remote status. Starts only through `apply`, never by itself.

use super::announce::Announcer;
use super::bundle::BundleSource;
use super::clock::Clock;
use super::images::ImageFetcher;
use super::net::Addresses;
use super::rules::{valid_name, valid_port, DEFAULT_PORT};
use super::server::{ClientsListener, Message, RemoteServer, ServerConfig, StartError};
use super::status::{RemoteStatus, REMOTE_NAME, REMOTE_NO_NETWORK, REMOTE_PORT, REMOTE_START};
use super::view::{Published, Stage, Step};
use crate::presenting::fill_by_copying;
use serde_json::Value;
use std::net::Ipv4Addr;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};

/// Told the remote status whenever it changes (on, off, a stream joining or leaving).
pub type StatusListener = Arc<dyn Fn(RemoteStatus) + Send + Sync>;

/// Everything the controller is given.
pub struct ControllerParts {
    pub bundle: Arc<dyn BundleSource>,
    pub clock: Arc<dyn Clock>,
    pub addresses: Arc<dyn Addresses>,
    pub announcer: Box<dyn Announcer>,
    pub build: String,
    /// Every IPv4 interface in the app (`0.0.0.0`).
    pub bind: Ipv4Addr,
    pub on_status: StatusListener,
}

struct Slot {
    /// The last whole state, and the last step after it, if any: together the latest state.
    latest: Arc<Published>,
    step: Option<Arc<Step>>,
    server: Option<mpsc::Sender<Message>>,
}

impl Slot {
    /// The latest state, whole (a copy).
    fn whole(&self) -> Published {
        match &self.step {
            None => self.latest.as_ref().clone(),
            Some(step) => {
                let mut state = step.state.clone();
                if let Some(before) = &self.latest.state {
                    fill_by_copying(before, &mut state, &step.kept);
                }
                Published { state: Some(state), stage: step.stage }
            }
        }
    }
}

/// Hands published states to the server, if it runs, and keeps the last one for when it starts.
/// Cheap to clone; publishing takes one short lock and never waits for a tablet. The state is
/// handed over, never copied: its time does not grow with the state's size or the number of
/// tablets (S29-freeze).
#[derive(Clone)]
pub struct Publisher(Arc<Mutex<Slot>>);

impl Publisher {
    pub fn publish(&self, published: Published) {
        let published = Arc::new(published);
        let old = match self.0.lock() {
            Ok(mut slot) => {
                if let Some(server) = &slot.server {
                    let _ = server.send(Message::Whole(published.clone()));
                }
                slot.step = None;
                std::mem::replace(&mut slot.latest, published)
            }
            Err(_) => return,
        };
        // The previous state is let go after the lock (freeing it may take a moment).
        drop(old);
    }
    /// As `publish`, for a state that keeps what the one before it had (`presenting.rs`): its time
    /// does not grow with what is kept (S33-lag).
    pub fn publish_step(&self, state: Value, kept: Vec<String>, stage: Option<Stage>) {
        let step = Arc::new(Step { state, kept, stage });
        if let Ok(mut slot) = self.0.lock() {
            if let Some(server) = &slot.server {
                let _ = server.send(Message::Step(step.clone()));
            }
            // A step that keeps a value the last step brought (not the last whole state) needs both.
            if slot.step.as_ref().is_some_and(|last| step.kept.iter().any(|k| !last.kept.contains(k))) {
                slot.latest = Arc::new(slot.whole());
            }
            slot.step = Some(step);
        }
    }
    pub fn latest(&self) -> Published {
        self.0.lock().map(|s| s.whole()).unwrap_or_default()
    }
    /// True while the tablet server runs (the app's publish hook does no tablet work otherwise).
    pub fn running(&self) -> bool {
        self.0.lock().map(|s| s.server.is_some()).unwrap_or(false)
    }
    /// Set the stage of the kept state while the server is stopped (the app gives the audience
    /// window's size when tablet displays are turned on, as the hook skips the lookup while off).
    pub fn set_stage_if_stopped(&self, stage: Option<Stage>) {
        if let Ok(mut slot) = self.0.lock() {
            if slot.server.is_none() {
                let state = slot.whole().state;
                slot.step = None;
                slot.latest = Arc::new(Published { state, stage });
            }
        }
    }
}

pub struct RemoteController {
    parts: ControllerParts,
    publisher: Publisher,
    server: Option<RemoteServer>,
    /// The port last applied (reported while off, and with `REMOTE-PORT`).
    port: u16,
    start_error: Option<&'static str>,
    /// The name and port announced now, if any.
    announced: Option<(String, u16)>,
    name_failed: bool,
    /// Which server a stream count belongs to; counts from a server already stopped are ignored.
    generation: Arc<AtomicU64>,
    /// The status last told, kept so a stream joining or leaving can be told at once.
    told: Arc<Mutex<RemoteStatus>>,
    /// Fetches slide images from the web for tablets while the server runs (S29-slides).
    fetcher: Option<Arc<dyn ImageFetcher>>,
}

impl RemoteController {
    pub fn new(parts: ControllerParts) -> Self {
        RemoteController {
            parts,
            publisher: Publisher(Arc::new(Mutex::new(Slot { latest: Arc::new(Published::default()), step: None, server: None }))),
            server: None,
            port: DEFAULT_PORT,
            start_error: None,
            announced: None,
            name_failed: false,
            generation: Arc::new(AtomicU64::new(0)),
            told: Arc::new(Mutex::new(RemoteStatus::default())),
            fetcher: None,
        }
    }

    /// The fetcher of slide images from the web, used by every server started after this
    /// (S29-slides). Nothing is fetched while tablet displays are off.
    pub fn set_image_fetcher(&mut self, fetcher: Arc<dyn ImageFetcher>) {
        self.fetcher = Some(fetcher);
    }

    pub fn publisher(&self) -> Publisher {
        self.publisher.clone()
    }

    /// Turn tablet displays on (on `port`, announced as `name`) or off. Err, with nothing
    /// changed, when the port or the name breaks the rules of "Shared contracts".
    pub fn apply(&mut self, enabled: bool, port: u32, name: &str) -> Result<RemoteStatus, String> {
        if !valid_port(port) {
            return Err(format!("{REMOTE_PORT}: the port must be a whole number from 1024 to 65535"));
        }
        if !valid_name(name) {
            return Err(format!("{REMOTE_NAME}: the name must be 1 to 32 lowercase letters, numbers or hyphens"));
        }
        let port = port as u16;
        self.port = port;
        if !enabled {
            self.stop_server();
            self.withdraw();
            self.start_error = None;
        } else {
            if self.server.as_ref().map(|s| s.port()) != Some(port) {
                self.stop_server();
                self.start_server(port);
            }
            if self.server.is_some() {
                if self.announced.as_ref() != Some(&(name.to_string(), port)) {
                    self.withdraw();
                    let addresses = self.parts.addresses.ipv4();
                    match self.parts.announcer.announce(name, port, &addresses) {
                        Ok(()) => {
                            self.announced = Some((name.to_string(), port));
                            self.name_failed = false;
                        }
                        Err(_) => self.name_failed = true,
                    }
                }
            } else {
                self.withdraw();
            }
        }
        let status = self.status();
        if let Ok(mut told) = self.told.lock() {
            *told = status.clone();
        }
        (self.parts.on_status)(status.clone());
        Ok(status)
    }

    pub fn status(&self) -> RemoteStatus {
        let running = self.server.is_some();
        let addresses = self.parts.addresses.ipv4();
        let error = if !running {
            self.start_error
        } else if addresses.is_empty() {
            Some(REMOTE_NO_NETWORK)
        } else if self.name_failed {
            Some(REMOTE_NAME)
        } else {
            None
        };
        RemoteStatus {
            running,
            port: self.server.as_ref().map(|s| s.port()).unwrap_or(self.port),
            addresses,
            clients: self.server.as_ref().map(|s| s.clients()).unwrap_or(0),
            name: if running { self.announced.as_ref().map(|(n, _)| n.clone()) } else { None },
            error,
        }
    }

    fn start_server(&mut self, port: u16) {
        let generation = self.generation.fetch_add(1, Ordering::SeqCst) + 1;
        let (gen_now, told, on_status) = (self.generation.clone(), self.told.clone(), self.parts.on_status.clone());
        let on_clients: ClientsListener = Arc::new(move |clients| {
            if gen_now.load(Ordering::SeqCst) != generation {
                return;
            }
            let status = match told.lock() {
                Ok(mut t) => {
                    t.clients = clients;
                    t.clone()
                }
                Err(_) => return,
            };
            on_status(status);
        });
        let Ok(mut slot) = self.publisher.0.lock() else { return };
        let config = ServerConfig { bind: self.parts.bind, port, build: self.parts.build.clone() };
        match RemoteServer::start_with(config, self.parts.bundle.clone(), self.parts.clock.clone(), slot.whole(), on_clients, self.fetcher.clone()) {
            Ok(server) => {
                slot.server = Some(server.publisher());
                self.server = Some(server);
                self.start_error = None;
            }
            Err(StartError::Port(_)) => self.start_error = Some(REMOTE_PORT),
            Err(StartError::Start(_)) => self.start_error = Some(REMOTE_START),
        }
    }

    fn stop_server(&mut self) {
        if let Ok(mut slot) = self.publisher.0.lock() {
            slot.server = None;
        }
        self.generation.fetch_add(1, Ordering::SeqCst);
        if let Some(server) = self.server.take() {
            server.stop();
        }
    }

    fn withdraw(&mut self) {
        if self.announced.take().is_some() {
            self.parts.announcer.withdraw();
        }
        self.name_failed = false;
    }
}

impl Drop for RemoteController {
    fn drop(&mut self) {
        self.stop_server();
        self.withdraw();
    }
}
