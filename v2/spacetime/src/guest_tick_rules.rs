//! Guest tick — what its final row write-back must NOT undo. THE RULE,
//! with no database in it.
//!
//! Background (found 2026-11-29, docs/decisions/christmas-event.md,
//! "Counter question"): `tick_guest_state` reads a guest row at its top and
//! writes it back at its bottom (`..g`). In between it may call
//! `auto_place_next_course`, which, for a guest with no order yet, BUILDS
//! the order and saves the five order columns on the row. The write-back
//! then put the tick's older copy (no order) over them. A guest who sat
//! down while the server could not build an order (empty recipe list or
//! empty menu) got one dish once it could, then left: the meal had no
//! price, and the visit roll-up skips a guest with no order, so no money,
//! no Served, no rating, no event point. The order was also rebuilt on
//! every tick.
//!
//! The rule: the write-back never replaces a saved order with an empty
//! one. The five columns travel together, always from one source.
//!
//! The same write-back lost the PLATE NOTE (docs/decisions/vanishing-plates.md):
//! each course takes a clean plate during the tick, the note of it was then
//! overwritten, and the plate never came back. And the last course was not
//! counted as eaten, so its plate would have gone back clean, never dirty.
//!
//! Pure functions of plain values (no ReducerContext, no tables), so
//! `cargo test` can check them on a PC (`npm run test:server` in v2/).
//! KEEP IT THAT WAY: no `spacetimedb` import here.

/// The five order columns of an `active_guest` row. They are parallel
/// lists (course N's recipe, appliance, cook time, price, satisfaction),
/// so they only make sense as a set.
#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct OrderCsvs {
    pub recipes: String,
    pub appliances: Option<String>,
    pub cook_seconds: Option<String>,
    pub prices: Option<String>,
    pub satisfactions: Option<String>,
}

/// Does this `order_recipes` value name at least one course? "" and
/// " , " are both "no order". `auto_place_next_course` uses the same
/// question to decide whether to build one.
pub fn has_order(recipes_csv: &str) -> bool {
    recipes_csv.split(',').any(|s| !s.trim().is_empty())
}

/// The order columns the tick's final write-back must put on the row.
///
/// `tick_copy` is what the tick read at its top; `row_now` is the row as
/// it is in the database at write-back time (None if it is gone).
/// If the tick's copy has no order and the row has one by now, the row's
/// order stays. In every other case the tick's copy is written, as before.
pub fn order_to_write_back(tick_copy: OrderCsvs, row_now: Option<OrderCsvs>) -> OrderCsvs {
    match row_now {
        Some(saved) if !has_order(&tick_copy.recipes) && has_order(&saved.recipes) => saved,
        _ => tick_copy,
    }
}

/// The plate note (`reserved_dish_tiers`: the clean plate or glass each
/// course took) the write-back must put on the row. The tick never edits
/// the note; `reserve_course_dish` does, on the row, while the tick runs.
/// So the row's note is written; the tick's copy only if the row is gone.
pub fn dish_note_to_write_back(tick_copy: String, row_now: Option<String>) -> String {
    row_now.unwrap_or(tick_copy)
}

/// Did the guest finish eating a course in this tick? Another course may
/// follow (`waitingForFood`) or this was the last one (`leaving`).
pub fn course_just_finished(before: &str, after: &str) -> bool {
    before == "eating" && (after == "waitingForFood" || after == "leaving")
}

/// The course counter after this tick: how many courses the guest has
/// eaten. `settle_guest_dishes` puts the dishes of the courses below it in
/// the dirty pile and gives the others back clean, so the last course has
/// to count too.
pub fn course_index_after_tick(index: u32, before: &str, after: &str) -> u32 {
    if course_just_finished(before, after) { index.saturating_add(1) } else { index }
}

// The tests live in their own file so this one stays the rule alone.
// Run them with `npm run test:server` in v2/.
#[cfg(test)]
#[path = "guest_tick_rules_tests.rs"]
mod tests;
