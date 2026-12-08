//! Views: what the server hands each caller out of the server-only lists
//! (`private_message`, `reset_note`, `feedback_note`; tables.rs).
//!
//! A view is worked out separately for every connected caller, from that
//! caller's key (`ctx.sender`), and the page receives it like a list of
//! its own: `my_private_messages`, `admin_reset_notes`, `admin_feedback`.
//! The lists themselves cannot be read by any page.
//!
//! WHO gets a row is decided in message_rules.rs (pure, tested:
//! `npm run test:server` in v2/). The code here reads rows through the
//! caller's key and asks the rules; do not put a decision here.
//!
//! Two limits of views to keep in mind (SpacetimeDB 1.12 / host 2.3):
//! - a view reads only through indexes, never a whole list;
//! - the same row twice in one answer fails the transaction. So
//!   `send_chat_private` refuses a message to oneself, and
//!   `my_private_messages` skips such a row in its second half anyway.

use spacetimedb::{view, Identity, ViewContext};
use crate::message_rules;
use crate::tables::*;

/// The account open on the caller's key: `Some(is_admin)`, or `None` for
/// a caller that is not logged in. (The zero Identity is "no key": every
/// logged-out account has it, so it never counts as a login.)
fn callers_account_is_admin(ctx: &ViewContext) -> Option<bool> {
    if ctx.sender == Identity::ZERO {
        return None;
    }
    ctx.db.auth_record().identity().filter(ctx.sender).next().map(|a| a.is_admin)
}

/// The caller's private messages: what it sent and what was written to it.
#[view(name = my_private_messages, public)]
fn my_private_messages(ctx: &ViewContext) -> Vec<PrivateMessage> {
    let me = ctx.sender;
    let logged_in = callers_account_is_admin(ctx).is_some();
    let may_see = |m: &PrivateMessage| {
        message_rules::may_see_private_message(&me, logged_in, &m.sender, &m.recipient)
    };
    let mut out: Vec<PrivateMessage> = ctx.db.private_message().sender().filter(me)
        .filter(|m| may_see(m))
        .collect();
    out.extend(
        ctx.db.private_message().recipient().filter(me)
            // Already in the first half (a message to oneself).
            .filter(|m| m.sender != me)
            .filter(|m| may_see(m)),
    );
    out
}

/// The "forgot password" notes, for the admin only.
#[view(name = admin_reset_notes, public)]
fn admin_reset_notes(ctx: &ViewContext) -> Vec<ResetNote> {
    if !message_rules::may_see_admin_inbox(callers_account_is_admin(ctx)) {
        return Vec::new();
    }
    let mut out = Vec::new();
    for status in message_rules::NOTE_STATUSES {
        out.extend(ctx.db.reset_note().status().filter(status));
    }
    out
}

/// The feedback inbox, for the admin only.
#[view(name = admin_feedback, public)]
fn admin_feedback(ctx: &ViewContext) -> Vec<FeedbackNote> {
    if !message_rules::may_see_admin_inbox(callers_account_is_admin(ctx)) {
        return Vec::new();
    }
    let mut out = Vec::new();
    for status in message_rules::FEEDBACK_STATUSES {
        out.extend(ctx.db.feedback_note().status().filter(status));
    }
    out
}
