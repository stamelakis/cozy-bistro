//! Holiday event (Christmas 2026) — the database side. THE RULES ARE IN
//! holiday_rules.rs; this file only reads rows, asks the rules, and
//! writes the answer. Plan: docs/decisions/christmas-event.md.
//! ("season" in this code base means the reset cycle — not this.)

use spacetimedb::{reducer, Identity, ReducerContext, Table};
use crate::holiday_rules::{self, Progress};
use crate::tables::{auth_record, holiday_progress, holiday_test, HolidayProgress, HolidayTest};

/// The admin test switch's "on until" moment (0 = off / no row).
fn test_until(ctx: &ReducerContext) -> i64 {
    ctx.db.holiday_test().id().find(1u32).map(|t| t.on_until_micros).unwrap_or(0)
}

/// Is the holiday event on right now (dates or test switch)?
pub fn holiday_on(ctx: &ReducerContext) -> bool {
    holiday_rules::is_on(ctx.timestamp.to_micros_since_unix_epoch(), test_until(ctx))
}

fn username_of(ctx: &ReducerContext, who: Identity) -> Option<String> {
    ctx.db.auth_record().identity().filter(who).next().map(|a| a.username)
}

fn find_row(ctx: &ReducerContext, username: &str) -> Option<HolidayProgress> {
    ctx.db.holiday_progress().username().filter(username)
        .find(|p| p.event_id == holiday_rules::EVENT_ID)
}

fn write_row(ctx: &ReducerContext, username: String, existing: Option<HolidayProgress>, p: Progress) {
    match existing {
        Some(row) => {
            ctx.db.holiday_progress().id().update(HolidayProgress {
                guests: p.guests,
                keepsake: p.keepsake,
                keepsake_at_micros: p.keepsake_at_micros,
                ..row
            });
        }
        None => {
            ctx.db.holiday_progress().insert(HolidayProgress {
                id: 0,
                username,
                event_id: holiday_rules::EVENT_ID.to_string(),
                guests: p.guests,
                keepsake: p.keepsake,
                keepsake_at_micros: p.keepsake_at_micros,
            });
        }
    }
}

/// Called at the guest-visit choke point (accumulate_pending_visit_rollup)
/// for every finished visit. Cheap no-op while the event is off.
pub fn count_holiday_visit(ctx: &ReducerContext, owner: Identity, paid_cents: i64) {
    if paid_cents <= 0 || !holiday_on(ctx) { return; }
    let Some(username) = username_of(ctx, owner) else { return; }; // no account
    let existing = find_row(ctx, &username);
    let current = existing.as_ref().map(|r| Progress {
        guests: r.guests,
        keepsake: r.keepsake,
        keepsake_at_micros: r.keepsake_at_micros,
    }).unwrap_or_default();
    let now = ctx.timestamp.to_micros_since_unix_epoch();
    if let Some(next) = holiday_rules::after_visit(true, paid_cents, current, now) {
        if next.keepsake && !current.keepsake {
            log::info!("holiday: {} earned the {} keepsake", username, holiday_rules::EVENT_ID);
        }
        write_row(ctx, username, existing, next);
    }
}

fn require_admin(ctx: &ReducerContext) -> Result<String, String> {
    ctx.db.auth_record().identity().filter(ctx.sender)
        .find(|a| a.is_admin)
        .map(|a| a.username)
        .ok_or_else(|| "Admin only".to_string())
}

/// Admin test switch: turn the event on for `hours` (max 48) on THIS
/// database, on top of its dates; 0 = off. Switches itself off.
#[reducer]
pub fn admin_holiday_test(ctx: &ReducerContext, hours: u32) -> Result<(), String> {
    require_admin(ctx)?;
    let until = holiday_rules::test_until_for(ctx.timestamp.to_micros_since_unix_epoch(), hours);
    if ctx.db.holiday_test().id().find(1u32).is_some() {
        ctx.db.holiday_test().id().update(HolidayTest { id: 1, on_until_micros: until });
    } else {
        ctx.db.holiday_test().insert(HolidayTest { id: 1, on_until_micros: until });
    }
    log::info!("admin_holiday_test: {} h → on until {}", hours, until);
    Ok(())
}

/// Admin test tool: set the ADMIN'S OWN progress to `guests` (0 clears it,
/// 200+ earns the keepsake), to try the chip and the keepsake without
/// serving 200 guests. Touches no other account.
#[reducer]
pub fn admin_holiday_set_guests(ctx: &ReducerContext, guests: u32) -> Result<(), String> {
    let username = require_admin(ctx)?;
    let existing = find_row(ctx, &username);
    let p = holiday_rules::with_guests(guests, ctx.timestamp.to_micros_since_unix_epoch());
    write_row(ctx, username, existing, p);
    Ok(())
}
