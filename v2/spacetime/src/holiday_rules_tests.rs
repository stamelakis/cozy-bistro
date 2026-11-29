//! Tests for the holiday event rules (holiday_rules.rs).
//! Run: `npm run test:server` in v2/.

use super::*;

const S: i64 = 1_000_000; // one second, in micros
const H: i64 = 3_600 * S;
const DAY: i64 = 24 * H;

// ── Dates ───────────────────────────────────────────────────────────────

#[test]
fn dates_are_15_dec_to_end_of_6_jan_utc() {
    // 2026-12-15T00:00:00Z and 2027-01-07T00:00:00Z.
    assert_eq!(START_MICROS, 1_797_292_800 * S);
    assert_eq!(END_MICROS, 1_799_280_000 * S);
    assert_eq!(END_MICROS - START_MICROS, 23 * DAY);
}

#[test]
fn off_before_start_on_from_the_first_second() {
    assert!(!is_on(START_MICROS - 1, 0));
    assert!(is_on(START_MICROS, 0));
    assert!(is_on(START_MICROS + 10 * DAY, 0));
}

#[test]
fn on_all_of_6_jan_off_from_7_jan() {
    assert!(is_on(END_MICROS - 1, 0));
    assert!(!is_on(END_MICROS, 0));
    assert!(!is_on(END_MICROS + 365 * DAY, 0));
}

// ── Test switch ─────────────────────────────────────────────────────────

#[test]
fn test_switch_turns_it_on_early_and_off_by_itself() {
    let now = START_MICROS - 16 * DAY; // 29 Nov
    assert!(!is_on(now, 0));
    let until = test_until_for(now, 3);
    assert_eq!(until, now + 3 * H);
    assert!(is_on(now, until));
    assert!(is_on(now + 3 * H - 1, until));
    assert!(!is_on(now + 3 * H, until), "switches itself off");
}

#[test]
fn test_switch_zero_hours_is_off_and_hours_are_capped() {
    let now = START_MICROS - DAY;
    assert_eq!(test_until_for(now, 0), 0);
    assert_eq!(test_until_for(now, 1000), now + TEST_MAX_HOURS as i64 * H);
}

#[test]
fn an_old_test_switch_does_not_extend_the_event() {
    let set_on_28_nov = test_until_for(START_MICROS - 17 * DAY, 48);
    assert!(!is_on(END_MICROS, set_on_28_nov));
}

// ── Weather ─────────────────────────────────────────────────────────────

#[test]
fn both_weather_tables_sum_to_100() {
    assert_eq!(total_weight(NORMAL_WEATHER), 100);
    assert_eq!(total_weight(HOLIDAY_WEATHER), 100);
}

#[test]
fn christmas_snow_only_in_the_holiday_table() {
    assert!(!NORMAL_WEATHER.iter().any(|(k, _)| *k == HOLIDAY_SNOW));
    let w = HOLIDAY_WEATHER.iter().find(|(k, _)| *k == HOLIDAY_SNOW).unwrap().1;
    assert!((20..=30).contains(&w), "about 1 weather in 4, got {w}");
    assert_eq!(weather_table(false), NORMAL_WEATHER);
    assert_eq!(weather_table(true), HOLIDAY_WEATHER);
}

#[test]
fn holiday_table_has_less_guest_slowing_weather() {
    let slow = |t: &[(&str, u32)]| -> u32 {
        t.iter().filter(|(k, _)| matches!(*k, "rainy" | "heavy-rain" | "cold" | "snowy")).map(|(_, w)| *w).sum()
    };
    assert!(slow(HOLIDAY_WEATHER) < slow(NORMAL_WEATHER));
}

#[test]
fn christmas_snow_keeps_guests_normal_and_tips_up() {
    assert_eq!(HOLIDAY_SNOW_SPAWN_X100, 100);
    assert_eq!(HOLIDAY_SNOW_TIP_X100, 120);
}

#[test]
fn pick_covers_every_kind_by_weight() {
    for table in [NORMAL_WEATHER, HOLIDAY_WEATHER] {
        let mut counts = std::collections::HashMap::new();
        for roll in 0..total_weight(table) {
            *counts.entry(pick_weather(table, roll)).or_insert(0u32) += 1;
        }
        for (k, w) in table {
            assert_eq!(counts.get(k).copied().unwrap_or(0), *w, "{k}");
        }
    }
    assert_eq!(pick_weather(NORMAL_WEATHER, 100), "sunny"); // out of range
}

#[test]
fn known_weather_includes_christmas_snow_and_rejects_typos() {
    assert!(is_known_weather("holiday-snow"));
    assert!(is_known_weather("snowy"));
    assert!(!is_known_weather("snow"));
    assert!(!is_known_weather(""));
}

// ── Counting and keepsake ───────────────────────────────────────────────

const NOW: i64 = START_MICROS + 2 * DAY;

#[test]
fn a_paid_guest_counts_while_on() {
    let p = after_visit(true, 1_500, Progress::default(), NOW).unwrap();
    assert_eq!(p, Progress { guests: 1, keepsake: false, keepsake_at_micros: 0 });
}

#[test]
fn nothing_counts_while_off() {
    assert_eq!(after_visit(false, 1_500, Progress::default(), NOW), None);
}

#[test]
fn a_guest_who_paid_nothing_does_not_count() {
    assert_eq!(after_visit(true, 0, Progress::default(), NOW), None);
    assert_eq!(after_visit(true, -5, Progress::default(), NOW), None);
}

#[test]
fn the_200th_guest_earns_the_keepsake_in_the_same_write() {
    let p = with_guests(GOAL_GUESTS - 1, 0);
    assert!(!p.keepsake);
    let after = after_visit(true, 900, p, NOW).unwrap();
    assert_eq!(after.guests, GOAL_GUESTS);
    assert!(after.keepsake);
    assert_eq!(after.keepsake_at_micros, NOW);
}

#[test]
fn after_the_keepsake_the_row_stops_changing() {
    let done = with_guests(GOAL_GUESTS, NOW);
    assert_eq!(after_visit(true, 900, done, NOW + H), None);
}

#[test]
fn the_keepsake_stays_after_the_event() {
    // The rules never take it away: after the end nothing is written at all.
    let done = with_guests(GOAL_GUESTS, NOW);
    let later = END_MICROS + DAY;
    assert_eq!(after_visit(is_on(later, 0), 900, done, later), None);
    assert!(done.keepsake);
}

#[test]
fn counting_a_whole_event_from_zero() {
    let mut p = Progress::default();
    let mut writes = 0;
    for i in 0..500 {
        if let Some(next) = after_visit(true, 1_000, p, NOW + i * 60 * S) {
            p = next;
            writes += 1;
        }
    }
    assert_eq!(writes, GOAL_GUESTS, "one write per guest, then none");
    assert!(p.keepsake);
    assert_eq!(p.keepsake_at_micros, NOW + (GOAL_GUESTS as i64 - 1) * 60 * S);
}

#[test]
fn admin_set_progress_zero_clears_and_goal_grants() {
    assert_eq!(with_guests(0, NOW), Progress::default());
    assert!(with_guests(GOAL_GUESTS + 50, NOW).keepsake);
    assert!(!with_guests(GOAL_GUESTS - 1, NOW).keepsake);
}
