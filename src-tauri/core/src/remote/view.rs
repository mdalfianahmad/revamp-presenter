//! The remote view (PRD "Shared contracts", Tablet displays): the JSON every stream event carries,
//! `{view, stage, build}`, made from the last published state. The state passes through untouched
//! except for one thing: a whole string value that is an image URL becomes `/asset/<id>`
//! (US-051-AC3, AC5): a `data:image/` URL anywhere, `<id>` the lowercase hex SHA-256 of the image
//! bytes; and (S29-slides, US-051-AC3 amended 13 December 2026) an http or https slide image
//! address in a `slides` view (`live.payload.images` and `live.payload.sources`), `<id>` the
//! lowercase hex SHA-256 of the address, the image fetched by the laptop (`images.rs`).

use crate::presenting::fill_by_copying;
use base64::alphabet;
use base64::engine::general_purpose::{GeneralPurpose, GeneralPurposeConfig};
use base64::engine::DecodePaddingMode;
use base64::Engine;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::sync::Arc;

/// The path prefix of an image of the latest state.
pub const ASSET_PREFIX: &str = "/asset/";

/// The audience window's inner size in CSS pixels at a publish (US-051-AC7).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stage {
    pub width: f64,
    pub height: f64,
}

/// What the host last published, and the audience window's size then.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Published {
    /// The presenting state as given to the audience window; None when nothing was published.
    pub state: Option<Value>,
    pub stage: Option<Stage>,
}

/// A published state that keeps some of what the one before it had (`presenting.rs`, S33-lag).
#[derive(Clone, Debug, PartialEq)]
pub struct Step {
    /// The state without the `live.payload` values named in `kept`.
    pub state: Value,
    pub kept: Vec<String>,
    pub stage: Option<Stage>,
}

/// The large text values, by content kind, an event leaves out (and names in `kept`) when the event
/// before it carried the same value (S33-lag). Image paths are always sent (US-051-AC4).
const STREAM_KEPT: [(&str, &str); 2] = [("text", "html"), ("quran", "verses")];

/// An image of the latest state: its media type and exact bytes.
#[derive(Clone, Debug)]
pub struct Asset {
    pub mime: String,
    pub bytes: Arc<Vec<u8>>,
}

/// A remote view ready to send: the event's JSON text and the images it names, by id.
pub struct RemoteView {
    pub json: String,
    /// The same event for a stream that already has the view before this one: without the large text
    /// that did not change, named in `kept`. None when there is nothing to leave out.
    pub step_json: Option<String>,
    pub assets: HashMap<String, Asset>,
    /// The view as sent (images as `/asset/<id>`), kept so the next publish can reuse its ids.
    pub view: Value,
    /// How many image URLs were decoded and hashed to make this view (S29-freeze: each distinct
    /// image once; a page turn decodes none).
    pub decoded: usize,
    /// Slide images from the web this view names: `<id>` to address (S29-slides).
    pub web: HashMap<String, String>,
    /// The web addresses of the slides drawn (a slide with a saved copy draws that instead), the
    /// current slide first, then outwards: what the laptop fetches, in that order.
    pub fetch_order: Vec<String>,
}

/// The stage from a window's inner size in physical pixels and its scale factor.
pub fn stage_from_physical(width: u32, height: u32, scale: f64) -> Option<Stage> {
    if !(scale.is_finite() && scale > 0.0) {
        return None;
    }
    Some(Stage { width: width as f64 / scale, height: height as f64 / scale })
}

/// A size as JSON: a whole number when it is one, else the number as it is.
fn size_json(v: f64) -> Value {
    if v.fract() == 0.0 && v.is_finite() && v.abs() < 9_007_199_254_740_992.0 {
        Value::from(v as i64)
    } else {
        serde_json::Number::from_f64(v).map(Value::Number).unwrap_or(Value::Null)
    }
}

/// Make the remote view of `published` for an app of version `build`.
pub fn remote_view(published: &Published, build: &str) -> RemoteView {
    remote_view_after(published, build, None)
}

/// As `remote_view`, reusing the work of the previous publish (S29-freeze): a `data:image/` URL
/// equal, character for character, to the one at the same place in the previous state keeps that
/// state's `/asset/<id>` and bytes without being decoded or hashed again. The result is the same as
/// `remote_view` (same JSON, same ids, same bytes); only images the new state names are kept
/// (US-051-AC6).
pub fn remote_view_after(published: &Published, build: &str, prev: Option<(&Published, &RemoteView)>) -> RemoteView {
    let mut work = Work { assets: HashMap::new(), decoded: 0, prev_assets: prev.map(|(_, v)| &v.assets) };
    let mut view = match &published.state {
        Some(state) => {
            let before = prev.and_then(|(p, v)| p.state.as_ref().map(|s| (s, &v.view)));
            work.convert(state, before)
        }
        None => Value::Null,
    };
    let (web, fetch_order) = web_slides(&mut view, None);
    let (json, step_json) = events(&mut view, published.stage, build, prev.map(|(_, v)| &v.view));
    RemoteView { json, step_json, assets: work.assets, view, decoded: work.decoded, web, fetch_order }
}

/// The view after `step`: what it keeps is taken from the view before it as it was sent, so none of
/// it is looked at again; the work does not grow with the size of the images (S33-lag).
pub fn remote_view_step(step: &Step, build: &str, prev: &RemoteView) -> RemoteView {
    let mut work = Work { assets: HashMap::new(), decoded: 0, prev_assets: None };
    let mut view = work.convert(&step.state, None);
    fill_by_copying(&prev.view, &mut view, &step.kept);
    keep_named(&view, &prev.assets, &mut work.assets);
    let (web, fetch_order) = web_slides(&mut view, Some(&prev.web));
    let (json, step_json) = events(&mut view, step.stage, build, Some(&prev.view));
    RemoteView { json, step_json, assets: work.assets, view, decoded: work.decoded, web, fetch_order }
}

/// Keep of `from` every image that `view` names (US-051-AC6: and no other).
fn keep_named(view: &Value, from: &HashMap<String, Asset>, into: &mut HashMap<String, Asset>) {
    match view {
        Value::String(s) => {
            if let Some((id, asset)) = s.strip_prefix(ASSET_PREFIX).and_then(|id| from.get_key_value(id)) {
                into.entry(id.clone()).or_insert_with(|| asset.clone());
            }
        }
        Value::Array(items) => items.iter().for_each(|v| keep_named(v, from, into)),
        Value::Object(map) => map.values().for_each(|v| keep_named(v, from, into)),
        _ => {}
    }
}

/// The event's JSON, whole, and as a step after `prev` when that leaves something out.
fn events(view: &mut Value, stage: Option<Stage>, build: &str, prev: Option<&Value>) -> (String, Option<String>) {
    let stage = match stage {
        Some(s) => json!({ "width": size_json(s.width), "height": size_json(s.height) }),
        None => Value::Null,
    };
    let whole = json!({ "view": &*view, "stage": stage, "build": build }).to_string();
    let step = STREAM_KEPT.iter().find_map(|(kind, key)| {
        let (before, live) = (prev?.get("live")?, view.get_mut("live")?);
        if before.get("kind")?.as_str()? != *kind || live.get("kind")?.as_str()? != *kind {
            return None;
        }
        let payload = live.get_mut("payload")?.as_object_mut()?;
        if payload.get(*key)? != before.get("payload")?.get(*key)? {
            return None;
        }
        // Taken out while the event is written, then put back.
        let value = payload.remove(*key)?;
        let text = json!({ "view": &*view, "stage": stage, "build": build, "kept": [key] }).to_string();
        view["live"]["payload"][*key] = value;
        Some(text)
    });
    (whole, step)
}

/// An http or https address (scheme compared without regard to case).
pub fn is_web_url(s: &str) -> bool {
    let b = s.as_bytes();
    (b.len() > 7 && b[..7].eq_ignore_ascii_case(b"http://")) || (b.len() > 8 && b[..8].eq_ignore_ascii_case(b"https://"))
}

/// In a `slides` view, every whole string of `payload.images` and `payload.sources` that is an
/// http or https address becomes `/asset/<SHA-256 of the address>`. Nothing else is touched. Gives
/// the ids with their addresses, and the addresses of the slides drawn, current first, then outwards.
/// `known`: the addresses behind the paths a step kept from the view before it (S33-lag).
fn web_slides(view: &mut Value, known: Option<&HashMap<String, String>>) -> (HashMap<String, String>, Vec<String>) {
    let mut web = HashMap::new();
    let mut order = Vec::new();
    let Some(live) = view.get_mut("live").and_then(Value::as_object_mut) else { return (web, order) };
    if live.get("kind").and_then(Value::as_str) != Some("slides") {
        return (web, order);
    }
    let Some(payload) = live.get_mut("payload").and_then(Value::as_object_mut) else { return (web, order) };
    let count = payload.get("images").and_then(Value::as_array).map(Vec::len).unwrap_or(0);
    let index = payload.get("index").and_then(Value::as_u64).unwrap_or(0) as usize;
    // What each slide draws (its saved copy when it has one, else its address), before replacing.
    let drawn = |i: usize| -> Option<String> {
        let source = payload.get("sources").and_then(Value::as_array).and_then(|s| s.get(i)).and_then(Value::as_str);
        let image = payload.get("images").and_then(Value::as_array).and_then(|s| s.get(i)).and_then(Value::as_str);
        let shown = source.or(image)?;
        if is_web_url(shown) {
            return Some(shown.to_string());
        }
        known?.get(shown.strip_prefix(ASSET_PREFIX)?).cloned()
    };
    let mut seen = std::collections::HashSet::new();
    let mut add = |i: usize, order: &mut Vec<String>| {
        if let Some(url) = drawn(i) {
            if seen.insert(url.clone()) {
                order.push(url);
            }
        }
    };
    if index < count {
        add(index, &mut order);
    }
    for step in 1..count.max(1) {
        if index + step < count {
            add(index + step, &mut order);
        }
        if step <= index && index - step < count {
            add(index - step, &mut order);
        }
    }
    for key in ["images", "sources"] {
        if let Some(Value::Array(items)) = payload.get_mut(key) {
            for item in items.iter_mut() {
                if let Value::String(s) = item {
                    if is_web_url(s) {
                        let id = asset_id(s.as_bytes());
                        web.insert(id.clone(), std::mem::take(s));
                        *s = format!("{ASSET_PREFIX}{id}");
                    } else if let Some((id, url)) = s.strip_prefix(ASSET_PREFIX).and_then(|id| known?.get_key_value(id)) {
                        web.insert(id.clone(), url.clone());
                    }
                }
            }
        }
    }
    (web, order)
}

struct Work<'a> {
    assets: HashMap<String, Asset>,
    decoded: usize,
    prev_assets: Option<&'a HashMap<String, Asset>>,
}

impl Work<'_> {
    /// A copy of `value` in which every string that is a whole `data:image/` URL is replaced by its
    /// `/asset/<id>` path, the image kept in `assets`. Every other value is copied as it is.
    /// `before` is the previous state and its view at the same place, when there is one.
    fn convert(&mut self, value: &Value, before: Option<(&Value, &Value)>) -> Value {
        match value {
            Value::String(s) if is_data_image(s) => {
                if let Some(reused) = self.reuse(s, before) {
                    return reused;
                }
                let (mime, bytes) = decode_data_image(s);
                self.decoded += 1;
                let id = asset_id(&bytes);
                self.assets.entry(id.clone()).or_insert_with(|| Asset { mime, bytes: Arc::new(bytes) });
                Value::String(format!("{ASSET_PREFIX}{id}"))
            }
            Value::Array(items) => {
                let prev = match before {
                    Some((Value::Array(a), Value::Array(b))) if a.len() == b.len() => Some((a, b)),
                    _ => None,
                };
                Value::Array(items.iter().enumerate().map(|(i, v)| self.convert(v, prev.and_then(|(a, b)| Some((a.get(i)?, b.get(i)?))))).collect())
            }
            Value::Object(map) => {
                let prev = match before {
                    Some((Value::Object(a), Value::Object(b))) => Some((a, b)),
                    _ => None,
                };
                Value::Object(map.iter().map(|(k, v)| (k.clone(), self.convert(v, prev.and_then(|(a, b)| Some((a.get(k)?, b.get(k)?)))))).collect())
            }
            other => other.clone(),
        }
    }

    /// The previous view's path for `s`, when the previous state had exactly `s` at this place.
    fn reuse(&mut self, s: &str, before: Option<(&Value, &Value)>) -> Option<Value> {
        let (Value::String(old), Value::String(path)) = before? else { return None };
        if old.len() != s.len() || old != s {
            return None;
        }
        let id = path.strip_prefix(ASSET_PREFIX)?;
        let asset = self.prev_assets?.get(id)?.clone();
        self.assets.entry(id.to_string()).or_insert(asset);
        Some(Value::String(path.clone()))
    }
}

/// A `data:image/` URL (the scheme and type compared without regard to case, as URLs are).
pub fn is_data_image(s: &str) -> bool {
    s.len() >= 11 && s.as_bytes()[..11].eq_ignore_ascii_case(b"data:image/") && s.contains(',')
}

/// The media type and bytes of a `data:image/...` URL: base64 when the URL says so, otherwise
/// percent-decoded. Base64 that does not decode is kept as the URL's raw text bytes, so the image
/// is still served from `/asset/<id>` and never sent inside an event. A media type outside the
/// plain `image/<name>` form is served as `application/octet-stream`.
pub fn decode_data_image(url: &str) -> (String, Vec<u8>) {
    let (meta, data) = url[5..].split_once(',').unwrap_or((&url[5..], ""));
    let mut params = meta.split(';');
    let mime = params.next().unwrap_or("").to_ascii_lowercase();
    let is_base64 = meta.split(';').skip(1).any(|p| p.eq_ignore_ascii_case("base64"));
    let plain = mime.strip_prefix("image/").is_some_and(|t| !t.is_empty() && t.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'+' | b'-')));
    let mime = if plain { mime } else { "application/octet-stream".to_string() };
    let bytes = if is_base64 {
        let engine = GeneralPurpose::new(&alphabet::STANDARD, GeneralPurposeConfig::new().with_decode_padding_mode(DecodePaddingMode::Indifferent));
        let compact: String = data.chars().filter(|c| !c.is_ascii_whitespace()).collect();
        engine.decode(compact.as_bytes()).unwrap_or_else(|_| data.as_bytes().to_vec())
    } else {
        percent_decode(data)
    };
    (mime, bytes)
}

fn percent_decode(s: &str) -> Vec<u8> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        let hex = |c: u8| (c as char).to_digit(16);
        if b[i] == b'%' && i + 2 < b.len() {
            if let (Some(h), Some(l)) = (hex(b[i + 1]), hex(b[i + 2])) {
                out.push((h * 16 + l) as u8);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    out
}

/// The lowercase hex SHA-256 of `bytes`.
pub fn asset_id(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}
