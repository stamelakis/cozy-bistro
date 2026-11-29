//! Holiday event (Christmas 2026, small version) — THE RULES, with no
//! database in them.
//!
//! Plan: docs/decisions/christmas-event.md (approved 2026-11-29, choices
//! 1a 2a 3a). NOTE: in this code base "season" means the RESET cycle, so
//! this event is called "holiday" everywhere. Do not mix the two.
//!
//! - The event is ON between START and END (UTC), or while the admin test
//!   switch is set to a moment still in the future. A plain date check:
//!   no scheduled job, nothing to bootstrap, nothing left half-way.
//! - While it is on, every PAID guest visit adds 1 to the owner's
//!   progress row. At GOAL_GUESTS the keepsake (the Winter Lodge decor
//!   theme) is earned in the same write and the row stops changing.
//! - While it is on, the weather roll uses HOLIDAY_WEATHER, which adds
//!   "holiday-snow": the heavy-snow picture with guests as on a normal day.
//!
//! Everything here is a pure function of plain values (no ReducerContext,
//! no tables): world_events / weather / restaurant_sim read the rows, ask
//! these functions, and write the answer. That is what lets `cargo test`
//! check the rules on a PC (`npm run test:server` in v2/). KEEP IT THAT
//! WAY: no `spacetimedb` import here.

const SECOND: i64 = 1_000_000; // micros
const HOUR: i64 = 3_600 * SECOND;

/// `holiday_progress.event_id` for this event. A future event gets a new id
/// and new dates; the old rows (and their keepsakes) stay.
pub const EVENT_ID: &str = "winter-2026";

/// 15 Dec 2026 00:00 UTC (02:00 Greek time).
pub const START_MICROS: i64 = 1_797_292_800 * SECOND;
/// 7 Jan 2027 00:00 UTC — the event runs through all of 6 January.
pub const END_MICROS: i64 = 1_799_280_000 * SECOND;

/// Paid guests to serve during the event for the keepsake. About 4–7 hours
/// of play for a starter restaurant (6–10 guests per 12-minute game day).
pub const GOAL_GUESTS: u32 = 200;

/// Longest the admin test switch may stay on in one go.
pub const TEST_MAX_HOURS: u32 = 48;

/// The new weather kind. Its guest / tip numbers below MUST match
/// HOLIDAY_SNOW in v2/src/game/WeatherSystem.ts.
pub const HOLIDAY_SNOW: &str = "holiday-snow";
/// Spawn interval multiplier ×100 (100 = guests as on a normal day).
pub const HOLIDAY_SNOW_SPAWN_X100: i64 = 100;
/// Tip multiplier ×100 (+20%).
pub const HOLIDAY_SNOW_TIP_X100: i64 = 120;

/// The normal weather table (kind, weight; sums to 100). Mirrors the
/// client's WEATHER_KINDS weights.
pub const NORMAL_WEATHER: &[(&str, u32)] = &[
    ("sunny",      35),
    ("cloudy",     25),
    ("rainy",      14),
    ("heavy-rain",  6),
    ("festival",    8),
    ("cold",        6),
    ("snowy",       6),
];

/// During the event: Christmas snow about 1 weather in 4, taken mostly from
/// ordinary snow / cold (which slow guests down) and some sunny turns.
/// Sums to 100.
pub const HOLIDAY_WEATHER: &[(&str, u32)] = &[
    ("sunny",        25),
    ("cloudy",       25),
    ("rainy",        10),
    ("heavy-rain",    4),
    ("festival",      8),
    ("cold",          3),
    ("snowy",         3),
    (HOLIDAY_SNOW,   22),
];

// ── When is it on ───────────────────────────────────────────────────────

/// Is the event on at `now`? `test_until_micros` is the admin test switch
/// (0 = off); it turns the event on until that moment, on top of the dates.
pub fn is_on(now_micros: i64, test_until_micros: i64) -> bool {
    (now_micros >= START_MICROS && now_micros < END_MICROS) || now_micros < test_until_micros
}

/// The "on until" moment for the admin test switch: `hours` from now,
/// capped at TEST_MAX_HOURS. 0 hours = switch off.
pub fn test_until_for(now_micros: i64, hours: u32) -> i64 {
    if hours == 0 {
        return 0;
    }
    now_micros + (hours.min(TEST_MAX_HOURS) as i64) * HOUR
}

// ── Weather ─────────────────────────────────────────────────────────────

/// The weather table the 8-minute roll uses right now.
pub fn weather_table(on: bool) -> &'static [(&'static str, u32)] {
    if on { HOLIDAY_WEATHER } else { NORMAL_WEATHER }
}

/// Is `kind` a weather the server knows (for the admin weather buttons)?
/// Christmas snow can be forced at any time, for previews.
pub fn is_known_weather(kind: &str) -> bool {
    kind == HOLIDAY_SNOW || NORMAL_WEATHER.iter().any(|(k, _)| *k == kind)
}

/// Pick from `table` with a roll in 0..total weight. Out-of-range rolls
/// fall back to "sunny".
pub fn pick_weather(table: &'static [(&'static str, u32)], mut roll: u32) -> &'static str {
    for (kind, w) in table {
        if roll < *w {
            return kind;
        }
        roll -= *w;
    }
    "sunny"
}

pub fn total_weight(table: &[(&str, u32)]) -> u32 {
    table.iter().map(|(_, w)| *w).sum()
}

// ── Progress ────────────────────────────────────────────────────────────

/// One owner's progress in this event, as stored in `holiday_progress`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub struct Progress {
    pub guests: u32,
    pub keepsake: bool,
    /// When the keepsake was earned (0 = not yet).
    pub keepsake_at_micros: i64,
}

/// A guest visit just ended. Returns the row to write, or None when
/// nothing changes: the event is off, the guest paid nothing (walked out
/// angry), or the keepsake is already earned (the row stops changing, so
/// a busy restaurant does not write it on every guest for weeks).
pub fn after_visit(on: bool, paid_cents: i64, current: Progress, now_micros: i64) -> Option<Progress> {
    if !on || paid_cents <= 0 || current.keepsake {
        return None;
    }
    let guests = current.guests.saturating_add(1);
    Some(with_guests(guests, now_micros))
}

/// The row for an owner with `guests` counted: the keepsake is earned
/// exactly when `guests` reaches GOAL_GUESTS. Also used by the admin
/// test tool that sets a progress number directly (0 clears it).
pub fn with_guests(guests: u32, now_micros: i64) -> Progress {
    let keepsake = guests >= GOAL_GUESTS;
    Progress {
        guests,
        keepsake,
        keepsake_at_micros: if keepsake { now_micros } else { 0 },
    }
}

// The tests live in their own file so this one stays the rules alone.
// Run them with `npm run test:server` in v2/.
#[cfg(test)]
#[path = "holiday_rules_tests.rs"]
mod tests;
