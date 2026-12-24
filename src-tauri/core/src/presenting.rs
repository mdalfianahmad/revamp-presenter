//! Steps of the presenting state (S33-lag). A publish that leaves large content as it was (the
//! pages of a PDF, a page's text, the verses) does not carry it again: the state comes without those
//! `live.payload` values and `kept` names them. They are taken from the state before it.
//! The host's half is `src/platform/step.ts`.

use serde_json::{Map, Value};

/// Why a step was refused: there is no state before it that has what it keeps. The host answers by
/// publishing the whole state.
pub const PRESENTING_BASE: &str = "PRESENTING-BASE";

fn payload(state: &Value) -> Option<&Map<String, Value>> {
    state.get("live")?.get("payload")?.as_object()
}

fn payload_mut(state: &mut Value) -> Option<&mut Map<String, Value>> {
    state.get_mut("live")?.get_mut("payload")?.as_object_mut()
}

/// True when `prev` holds everything `next` keeps, in content of the same kind.
pub fn can_fill(prev: &Value, next: &Value, kept: &[String]) -> bool {
    let kind = |s: &Value| s.get("live").and_then(|l| l.get("kind")).cloned();
    let (Some(before), Some(_)) = (payload(prev), payload(next)) else { return false };
    kind(prev) == kind(next) && kept.iter().all(|k| before.contains_key(k))
}

/// Move what `next` keeps out of `prev` (nothing is copied). False, with neither changed, when it cannot.
pub fn fill_by_moving(prev: &mut Value, next: &mut Value, kept: &[String]) -> bool {
    if !can_fill(prev, next, kept) {
        return false;
    }
    if let (Some(from), Some(to)) = (payload_mut(prev), payload_mut(next)) {
        for k in kept {
            if let Some(v) = from.remove(k) {
                to.insert(k.clone(), v);
            }
        }
    }
    true
}

/// As `fill_by_moving`, with copies, `prev` left whole.
pub fn fill_by_copying(prev: &Value, next: &mut Value, kept: &[String]) -> bool {
    if !can_fill(prev, next, kept) {
        return false;
    }
    if let (Some(from), Some(to)) = (payload(prev), payload_mut(next)) {
        for k in kept {
            if let Some(v) = from.get(k) {
                to.insert(k.clone(), v.clone());
            }
        }
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn s33_a_step_is_filled_from_the_state_before_it_or_refused_with_nothing_changed() {
        let whole = json!({"live": {"kind": "pdf", "payload": {"page": 1, "pages": ["a", "b"]}}});
        let step = json!({"live": {"kind": "pdf", "payload": {"page": 2}}});
        let kept = vec!["pages".to_string()];
        let want = json!({"live": {"kind": "pdf", "payload": {"page": 2, "pages": ["a", "b"]}}});
        let mut copied = step.clone();
        assert!(fill_by_copying(&whole, &mut copied, &kept));
        assert_eq!(copied, want);
        let (mut prev, mut moved) = (whole.clone(), step.clone());
        assert!(fill_by_moving(&mut prev, &mut moved, &kept));
        assert_eq!(moved, want);
        for bad in [json!(null), json!({"live": null}), json!({"live": {"kind": "image", "payload": {"pages": []}}}), json!({"live": {"kind": "pdf", "payload": {}}})] {
            let (mut prev, mut next) = (bad.clone(), step.clone());
            assert!(!fill_by_moving(&mut prev, &mut next, &kept));
            assert_eq!((prev, next), (bad, step.clone()));
        }
    }
}
