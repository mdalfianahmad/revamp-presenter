//! The tablet server (PRD area K, US-050, US-051, US-056): a read-only HTTP/1.1 server on
//! `std::net` that serves the tablet page from the app's bundle, the live stream (Server-Sent
//! Events) and the images of the latest published state, and announces the laptop by name.
//! No `tauri` dependency: the app hands it a bundle source, a clock and an announcer.
//! `tiny_http` was tried first and failed its contract (NOTES.md, session 26).

pub mod announce;
pub mod bundle;
pub mod clock;
pub mod controller;
pub mod http;
pub mod images;
pub mod limits;
pub mod net;
pub mod policy;
pub mod rules;
pub mod server;
pub mod status;
pub mod view;

#[cfg(test)]
mod contract;
#[cfg(test)]
mod tests;
