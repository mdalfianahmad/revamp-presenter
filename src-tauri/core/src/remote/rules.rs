//! The settings rules of "Shared contracts", Tablet displays, checked on the native side too.

/// `remote.port`: a whole number 1024..65535 (default 8317).
pub const PORT_MIN: u16 = 1024;
pub const DEFAULT_PORT: u16 = 8317;

/// `remote.name`: 1 to 32 lowercase letters, digits or hyphens, not starting or ending with a
/// hyphen (default `revamp`).
pub const NAME_MAX_LEN: usize = 32;
pub const DEFAULT_NAME: &str = "revamp";

pub fn valid_port(port: u32) -> bool {
    (PORT_MIN as u32..=u16::MAX as u32).contains(&port)
}

pub fn valid_name(name: &str) -> bool {
    let ok_char = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-';
    (1..=NAME_MAX_LEN).contains(&name.len()) && name.chars().all(ok_char) && !name.starts_with('-') && !name.ends_with('-')
}
