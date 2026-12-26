//! How long a waiter stands at a wash station.
//!
//! Pure rule, tested in wash_rules_tests.rs.

/// Loading a dishwasher is quick.
const DISHWASHER_DWELL_MS: i64 = 1_000;
/// Washing by hand at a sink, long enough for the player to see it
/// (Andreas, 26 Dec 2026: 1 s was barely noticeable).
const SINK_DWELL_MS: i64 = 3_000;

/// The stay at the station of this furniture kind ("sink", "dishwasher", ...).
pub fn wash_drop_dwell_ms(station_def_id: &str) -> i64 {
    if station_def_id.starts_with("dishwasher") {
        DISHWASHER_DWELL_MS
    } else {
        SINK_DWELL_MS
    }
}

#[cfg(test)]
#[path = "wash_rules_tests.rs"]
mod tests;
