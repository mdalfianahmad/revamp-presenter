//! Pure logic for Revamp Presenter. No `tauri` dependency.
//!
//! Later sessions append one module per concern (for example `config_store`, `log`,
//! `pdf_store`, `cache`). Append a `pub mod` line; do not restructure existing modules.

pub mod windows;
pub mod config_store;
pub mod log;
pub mod pdf_store;
pub mod cache;
pub mod lifecycle;
pub mod wheel;
pub mod remote;
// Session 33: presenting states that name what they leave unchanged.
pub mod presenting;
