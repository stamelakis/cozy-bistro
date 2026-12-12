//! Tests for the guest tick write-back rule (guest_tick_rules.rs).
//! Run: `npm run test:server` in v2/.

use super::*;

/// A two-course order as `build_server_order` saves it on the row.
fn two_courses() -> OrderCsvs {
    OrderCsvs {
        recipes: "tomato-soup,espresso".to_string(),
        appliances: Some("stove,bar".to_string()),
        cook_seconds: Some("9000,4000".to_string()),
        prices: Some("1200,500".to_string()),
        satisfactions: Some("800,400".to_string()),
    }
}

/// What the tick holds for a guest who sat down while the recipe list
/// was empty: no order at all.
fn no_order() -> OrderCsvs {
    OrderCsvs {
        recipes: String::new(),
        appliances: None,
        cook_seconds: None,
        prices: None,
        satisfactions: None,
    }
}

/// How many courses the visit roll-up would see (it skips the guest, so
/// no pay and no count, when this is 0). Same counting as
/// `accumulate_pending_visit_rollup`.
fn courses_the_rollup_sees(o: &OrderCsvs) -> usize {
    o.recipes.split(',').filter(|s| !s.trim().is_empty()).count()
}

// ── The bug of 29 Nov ───────────────────────────────────────────────────

#[test]
fn an_order_saved_during_the_tick_survives_the_write_back() {
    // The tick read the row with no order; auto_place_next_course then
    // built one and saved it. The write-back must leave it on the row.
    let written = order_to_write_back(no_order(), Some(two_courses()));
    assert_eq!(written, two_courses());
}

#[test]
fn the_leftover_guest_has_a_price_and_is_counted() {
    // With the order kept, the meal has its two prices and the roll-up
    // sees two courses. Before the fix both were empty: the guest ate
    // free and was missing from Served, the rating and the event card.
    let written = order_to_write_back(no_order(), Some(two_courses()));
    assert_eq!(written.prices.as_deref(), Some("1200,500"));
    assert_eq!(courses_the_rollup_sees(&written), 2);
}

#[test]
fn the_five_columns_come_from_one_source() {
    // A stale copy with leftovers in the side columns must not be mixed
    // with the saved recipes: course N's price belongs to course N's dish.
    let stale = OrderCsvs {
        recipes: " , ".to_string(),
        appliances: Some("oven".to_string()),
        cook_seconds: Some("1".to_string()),
        prices: Some("1".to_string()),
        satisfactions: Some("1".to_string()),
    };
    assert_eq!(order_to_write_back(stale, Some(two_courses())), two_courses());
}

// ── Everything else stays as it was ─────────────────────────────────────

#[test]
fn a_guest_who_already_had_an_order_keeps_the_ticks_copy() {
    // Normal guest: the tick's copy has the order; nothing to rescue.
    let other = OrderCsvs { recipes: "pancakes".to_string(), ..two_courses() };
    assert_eq!(order_to_write_back(two_courses(), Some(other)), two_courses());
    assert_eq!(order_to_write_back(two_courses(), Some(no_order())), two_courses());
}

#[test]
fn no_order_anywhere_stays_no_order() {
    // The server still cannot build an order (list still empty): nothing
    // is invented, the guest keeps waiting as before.
    assert_eq!(order_to_write_back(no_order(), Some(no_order())), no_order());
    assert_eq!(courses_the_rollup_sees(&order_to_write_back(no_order(), Some(no_order()))), 0);
}

#[test]
fn a_row_that_is_gone_changes_nothing() {
    assert_eq!(order_to_write_back(no_order(), None), no_order());
    assert_eq!(order_to_write_back(two_courses(), None), two_courses());
}

// ── "Is there an order?" ────────────────────────────────────────────────

#[test]
fn empty_and_blank_lists_are_no_order() {
    assert!(!has_order(""));
    assert!(!has_order(","));
    assert!(!has_order(" , "));
    assert!(has_order("tomato-soup"));
    assert!(has_order(",espresso"));
}

// ── Plates that vanished (same write-back, found 29 Nov) ─────────────────

#[test]
fn a_plate_note_saved_during_the_tick_survives_the_write_back() {
    // The tick read an empty note; reserve_course_dish then took a clean
    // plate and wrote it down. Losing the note loses the plate for good.
    assert_eq!(dish_note_to_write_back(String::new(), Some("1".to_string())), "1");
}

#[test]
fn a_later_courses_plate_is_added_not_overwritten() {
    // Second course: the tick still holds the one-entry note.
    assert_eq!(dish_note_to_write_back("1".to_string(), Some("1,2".to_string())), "1,2");
}

#[test]
fn a_note_cleared_during_the_tick_stays_cleared() {
    // Settled dishes must not be listed again, or they come back twice.
    assert_eq!(dish_note_to_write_back("1".to_string(), Some(String::new())), "");
}

#[test]
fn with_the_row_gone_the_note_is_the_ticks_copy() {
    assert_eq!(dish_note_to_write_back("1".to_string(), None), "1");
}

// ── Which courses were eaten (settle_guest_dishes: below = dirty) ────────

#[test]
fn the_last_course_counts_as_eaten_when_the_guest_leaves() {
    // One-course guest: without this the used plate went back to the
    // CLEAN stack and nothing was ever washed.
    assert_eq!(course_index_after_tick(0, "eating", "leaving"), 1);
    assert_eq!(course_index_after_tick(2, "eating", "leaving"), 3);
}

#[test]
fn a_course_followed_by_another_counts_once() {
    assert_eq!(course_index_after_tick(0, "eating", "waitingForFood"), 1);
}

#[test]
fn a_course_not_eaten_does_not_count() {
    // Gave up waiting, or still at the plate: that dish is unused.
    assert_eq!(course_index_after_tick(1, "waitingForFood", "leaving"), 1);
    assert_eq!(course_index_after_tick(0, "eating", "eating"), 0);
    assert_eq!(course_index_after_tick(0, "ordering", "waitingForFood"), 0);
    assert_eq!(course_index_after_tick(1, "leaving", "leaving"), 1);
}
