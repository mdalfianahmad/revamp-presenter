//! Session 16: the wheel intent the audience window may forward to the host (PRD US-001-AC3, its
//! one exception, approved by Alfian on 4 December 2026). Only a vertical wheel delta and its unit
//! pass; anything else is refused, so the audience window cannot send the host other input.

use serde_json::{json, Value};

/// `WheelEvent.deltaMode`: pixels, lines, pages.
const DELTA_MODES: [u64; 3] = [0, 1, 2];
/// A larger single delta is not a wheel (a page-mode delta is at most a few pages).
const MAX_ABS_DELTA: f64 = 100_000.0;

/// The intent as the host receives it, `{deltaY, deltaMode}`, or `None` when it is not one.
pub fn parse_intent(value: &Value) -> Option<Value> {
    let obj = value.as_object()?;
    if obj.keys().any(|k| k != "deltaY" && k != "deltaMode") {
        return None;
    }
    let delta_y = obj.get("deltaY")?.as_f64()?;
    let delta_mode = obj.get("deltaMode")?.as_u64()?;
    if !delta_y.is_finite() || delta_y.abs() > MAX_ABS_DELTA || !DELTA_MODES.contains(&delta_mode) {
        return None;
    }
    Some(json!({ "deltaY": delta_y, "deltaMode": delta_mode }))
}

#[cfg(test)]
mod tests {
    use super::*;

    // US-001-AC3
    #[test]
    fn us_001_ac3_a_wheel_intent_passes_unchanged() {
        assert_eq!(parse_intent(&json!({"deltaY": 120.0, "deltaMode": 0})), Some(json!({"deltaY": 120.0, "deltaMode": 0})));
        assert_eq!(parse_intent(&json!({"deltaY": -3, "deltaMode": 1})), Some(json!({"deltaY": -3.0, "deltaMode": 1})));
    }

    // US-001-AC3
    #[test]
    fn us_001_ac3_anything_but_a_wheel_intent_is_refused() {
        for bad in [
            json!(null),
            json!("wheel"),
            json!({"deltaY": 1}),
            json!({"deltaMode": 0}),
            json!({"deltaY": "1", "deltaMode": 0}),
            json!({"deltaY": 1, "deltaMode": 3}),
            json!({"deltaY": 1, "deltaMode": -1}),
            json!({"deltaY": 1e9, "deltaMode": 0}),
            json!({"deltaY": 1, "deltaMode": 0, "state": {"audience": "idle"}}),
            json!({"type": "stop"}),
        ] {
            assert_eq!(parse_intent(&bad), None, "{bad}");
        }
    }
}
