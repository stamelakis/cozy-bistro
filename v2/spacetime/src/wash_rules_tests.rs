//! Tests for the wash station rule (wash_rules.rs).
//! Run: `npm run test:server` in v2/.

use super::*;

/// The sink stay is what the player watches: 3 seconds.
#[test]
fn a_sink_takes_three_seconds() {
    assert_eq!(wash_drop_dwell_ms("sink"), 3_000);
    assert_eq!(wash_drop_dwell_ms("kitchen-sink"), 3_000);
}

#[test]
fn loading_a_dishwasher_stays_one_second() {
    assert_eq!(wash_drop_dwell_ms("dishwasher"), 1_000);
    assert_eq!(wash_drop_dwell_ms("dishwasher-pro"), 1_000);
}

/// The station can be sold while the waiter stands at it.
#[test]
fn a_station_that_is_gone_counts_as_a_sink() {
    assert_eq!(wash_drop_dwell_ms(""), 3_000);
}
