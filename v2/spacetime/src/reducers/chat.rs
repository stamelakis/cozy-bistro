//! P8 — global + private chat. Two send reducers + a periodic
//! cleanup tick that trims old rows.
//!
//! Public chat goes into the public list `chat_message`. A PRIVATE
//! message goes into the server-only list `private_message`, and only
//! its sender and addressee get it, through the view
//! `my_private_messages` (views.rs). Until 2026-12-09 private messages
//! sat in the public list and reached every page
//! (docs/decisions/private-messages.md).
//!
//! WHO may send is decided in message_rules.rs (pure, tested:
//! `npm run test:server` in v2/): logged-in players who are not banned,
//! at most 5 messages per 10 seconds (public and private together).
//!
//! Retention: messages older than a minute are dropped by the cleanup
//! tick, public and private alike. The same tick deletes resolved
//! "forgot password" notes and resolved feedback after 30 days.

use spacetimedb::{reducer, ReducerContext, Identity, ScheduleAt, Table, TimeDuration};
use crate::message_rules::{self, ChatRefusal, ChatSender};
use crate::tables::{
    auth_record, ban_record, chat_message, chat_cleanup_schedule,
    private_message, reset_note, feedback_note, password_reset_request, feedback,
    ChatMessage, ChatCleanupSchedule, PrivateMessage, ResetNote, FeedbackNote,
};

/// Max chars per message. Anything longer is server-truncated; the
/// client UI also limits the input field to the same number.
const MAX_TEXT_LEN: usize = 500;

/// Retention: drop messages older than this from any channel. Owner
/// asked for ephemeral chat (no server-side history), so this is
/// kept SHORT — just long enough for the SpacetimeDB pub/sub to
/// deliver the row to every live subscriber. Combined with the
/// 5-min cleanup tick that's enough to keep the chat_message table
/// effectively empty most of the time; the client also ignores any
/// rows older than its own session start, so even the worst-case
/// "5 min of replay on reload" produces an empty chat UI.
const RETENTION_MICROS: i64 = 60 * 1_000_000; // 60 s

/// Global-channel cap — backstop in case of a sudden burst. With
/// retention at 60 s + a 5-msg/10-s per-sender rate limit it's
/// almost impossible to reach, but it's free insurance.
const GLOBAL_KEEP: usize = 50;

/// Send a message to the global channel. Rejects callers who are not
/// logged in, banned accounts + rate-limited senders. Channel is
/// hard-coded so a client can't forge an admin announcement or a PM
/// into the global feed.
#[reducer]
pub fn send_chat_global(ctx: &ReducerContext, text: String) -> Result<(), String> {
    let trimmed = validate_text(&text)?;
    message_rules::may_send_chat(sender_facts(ctx)).map_err(refusal_text)?;
    ctx.db.chat_message().insert(ChatMessage {
        id: 0, // auto_inc
        sender: ctx.sender,
        channel: "global".to_string(),
        text: trimmed,
        sent_at: ctx.timestamp,
    });
    Ok(())
}

/// Send a private message to `recipient`. It is stored in the
/// server-only list `private_message`; the page gets it through the view
/// `my_private_messages` and names the conversation itself
/// ("pm:<hexA>|<hexB>", `pmChannelFor` in v2/src/game/chatRules.ts).
/// Self-PM is silently ignored (returns Ok so the client doesn't surface
/// a confusing error if the user accidentally targets themselves).
#[reducer]
pub fn send_chat_private(ctx: &ReducerContext, recipient: Identity, text: String) -> Result<(), String> {
    if recipient == Identity::ZERO {
        return Err("Invalid recipient".into());
    }
    let recipient_is_logged_in = is_logged_in(ctx, recipient);
    match message_rules::may_send_private(&ctx.sender, &recipient, recipient_is_logged_in, sender_facts(ctx)) {
        Ok(()) => {}
        Err(ChatRefusal::ToSelf) => return Ok(()),
        Err(why) => return Err(refusal_text(why)),
    }
    let trimmed = validate_text(&text)?;
    ctx.db.private_message().insert(PrivateMessage {
        id: 0, // auto_inc
        sender: ctx.sender,
        recipient,
        text: trimmed,
        sent_at: ctx.timestamp,
    });
    Ok(())
}

/// Public bootstrap — install the cleanup schedule row if missing.
/// init runs only once per database lifetime; this exists so the
/// schedule can be added after the initial init has already fired.
#[reducer]
pub fn bootstrap_chat_schedule(ctx: &ReducerContext) -> Result<(), String> {
    if ctx.db.chat_cleanup_schedule().iter().next().is_some() {
        log::info!("Chat cleanup schedule already installed — skipping");
        return Ok(());
    }
    ctx.db.chat_cleanup_schedule().insert(ChatCleanupSchedule {
        id: 0,
        scheduled_at: ScheduleAt::Interval(TimeDuration::from_micros(5 * 60 * 1_000_000)),
    });
    log::info!("Chat cleanup schedule installed via bootstrap (every 5 min)");
    Ok(())
}

/// The one-time step after the publish that brought the server-only
/// lists (2026-12-09): empties the three old PUBLIC lists of what must
/// not be public. Old "forgot password" notes and feedback texts move
/// into `reset_note` / `feedback_note` (the admin keeps them); private
/// messages still sitting in `chat_message` are deleted (they would have
/// been gone within minutes anyway).
///
/// Called by hand: `spacetime call <db> bootstrap_private_lists`.
/// Safe to call again, by anyone: nothing writes to the old lists any
/// more, so a second call finds nothing to move, and all it can ever do
/// is take rows OUT of public view.
#[reducer]
pub fn bootstrap_private_lists(ctx: &ReducerContext) -> Result<(), String> {
    let mut notes = 0u32;
    let old_notes: Vec<_> = ctx.db.password_reset_request().iter().collect();
    for old in old_notes {
        let pending = old.status == message_rules::NOTE_PENDING;
        ctx.db.reset_note().insert(ResetNote {
            id: 0,
            username: old.username.clone(),
            message: old.message.clone(),
            // Whatever the old list called a closed note, the admin's view
            // reads by the known names only.
            status: if pending { message_rules::NOTE_PENDING } else { message_rules::NOTE_RESOLVED }.to_string(),
            created_at: old.created_at,
            // A closed note with no date is counted from today: it gets its
            // 30 days from the move.
            resolved_at: if pending { None } else { Some(old.resolved_at.unwrap_or(ctx.timestamp)) },
            requester: Identity::ZERO,
        });
        ctx.db.password_reset_request().id().delete(old.id);
        notes += 1;
    }

    let mut texts = 0u32;
    let old_feedback: Vec<_> = ctx.db.feedback().iter().collect();
    for old in old_feedback {
        ctx.db.feedback_note().insert(FeedbackNote {
            id: 0,
            identity: old.identity,
            username: old.username.clone(),
            category: old.category.clone(),
            message: old.message.clone(),
            created_at: old.created_at,
            status: if old.resolved { message_rules::FEEDBACK_RESOLVED } else { message_rules::FEEDBACK_OPEN }.to_string(),
            // The old list kept no date: its 30 days count from the move.
            resolved_at: old.resolved.then_some(ctx.timestamp),
        });
        ctx.db.feedback().id().delete(old.id);
        texts += 1;
    }

    let old_private: Vec<u64> = ctx.db.chat_message().iter()
        .filter(|m| m.channel != "global")
        .map(|m| m.id)
        .collect();
    let messages = old_private.len();
    for id in old_private { ctx.db.chat_message().id().delete(id); }

    log::info!(
        "bootstrap_private_lists: moved {} note(s) and {} feedback text(s) to the server-only lists, deleted {} old private message(s)",
        notes, texts, messages,
    );
    Ok(())
}

/// Periodic cleanup. Drops messages past the retention window (public
/// and private), then caps the global channel at GLOBAL_KEEP rows by
/// dropping the oldest. Also deletes resolved "forgot password" notes
/// and resolved feedback 30 days after they were resolved
/// (message_rules::resolved_is_expired). Cheap — runs every 5 minutes
/// via the schedule row.
#[reducer]
pub fn chat_cleanup(ctx: &ReducerContext, _schedule: ChatCleanupSchedule) -> Result<(), String> {
    if ctx.sender != ctx.identity() {
        return Err("chat_cleanup is scheduler-only".into());
    }
    let now_micros = ctx.timestamp.to_micros_since_unix_epoch();
    let cutoff = now_micros - RETENTION_MICROS;

    // Pass 1 — drop anything older than the retention cutoff.
    let stale: Vec<u64> = ctx.db.chat_message().iter()
        .filter(|m| m.sent_at.to_micros_since_unix_epoch() < cutoff)
        .map(|m| m.id)
        .collect();
    for id in stale { ctx.db.chat_message().id().delete(id); }
    let stale_private: Vec<u64> = ctx.db.private_message().iter()
        .filter(|m| m.sent_at.to_micros_since_unix_epoch() < cutoff)
        .map(|m| m.id)
        .collect();
    for id in stale_private { ctx.db.private_message().id().delete(id); }

    // Pass 2 — cap the global channel at GLOBAL_KEEP rows. Sort
    // remaining by sent_at desc, drop the tail.
    let mut globals: Vec<(u64, i64)> = ctx.db.chat_message().iter()
        .filter(|m| m.channel == "global")
        .map(|m| (m.id, m.sent_at.to_micros_since_unix_epoch()))
        .collect();
    if globals.len() > GLOBAL_KEEP {
        globals.sort_by(|a, b| b.1.cmp(&a.1));
        for (id, _) in globals.iter().skip(GLOBAL_KEEP) {
            ctx.db.chat_message().id().delete(*id);
        }
    }

    // Pass 3 — resolved notes and resolved feedback, 30 days after they
    // were resolved. An open one is never deleted here.
    let micros = |t: Option<spacetimedb::Timestamp>| t.map(|t| t.to_micros_since_unix_epoch());
    let old_notes: Vec<u64> = ctx.db.reset_note().iter()
        .filter(|n| n.status != message_rules::NOTE_PENDING)
        .filter(|n| message_rules::resolved_is_expired(micros(n.resolved_at), now_micros))
        .map(|n| n.id)
        .collect();
    for id in old_notes { ctx.db.reset_note().id().delete(id); }
    let old_feedback: Vec<u64> = ctx.db.feedback_note().iter()
        .filter(|f| f.status != message_rules::FEEDBACK_OPEN)
        .filter(|f| message_rules::resolved_is_expired(micros(f.resolved_at), now_micros))
        .map(|f| f.id)
        .collect();
    for id in old_feedback { ctx.db.feedback_note().id().delete(id); }
    Ok(())
}

// ============================================================================
//                                 HELPERS
// ============================================================================

fn validate_text(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Message can't be empty".into());
    }
    let truncated: String = if trimmed.chars().count() > MAX_TEXT_LEN {
        trimmed.chars().take(MAX_TEXT_LEN).collect()
    } else {
        trimmed.to_string()
    };
    Ok(truncated)
}

/// Is an account open on this key? (The zero Identity is "no key":
/// every logged-out account has it, so it never counts as a login.)
fn is_logged_in(ctx: &ReducerContext, key: Identity) -> bool {
    key != Identity::ZERO && ctx.db.auth_record().identity().filter(key).next().is_some()
}

/// What the rules need to know about the caller: logged in, banned, and
/// how many messages (public and private together) it sent inside the
/// rate window. The banned check piggy-backs on the same table that
/// login consults, so a banned player whose tab is still open can't
/// keep spamming.
fn sender_facts(ctx: &ReducerContext) -> ChatSender {
    let sender = ctx.sender;
    let account = if sender == Identity::ZERO {
        None
    } else {
        ctx.db.auth_record().identity().filter(sender).next()
    };
    let banned = account.as_ref()
        .map(|a| ctx.db.ban_record().username().find(&a.username).is_some())
        .unwrap_or(false);
    let cutoff = ctx.timestamp.to_micros_since_unix_epoch() - message_rules::CHAT_RATE_WINDOW_MICROS;
    let recent_public = ctx.db.chat_message().sender().filter(sender)
        .filter(|m| m.sent_at.to_micros_since_unix_epoch() >= cutoff)
        .count();
    let recent_private = ctx.db.private_message().sender().filter(sender)
        .filter(|m| m.sent_at.to_micros_since_unix_epoch() >= cutoff)
        .count();
    ChatSender {
        logged_in: account.is_some(),
        banned,
        recent_messages: recent_public + recent_private,
    }
}

/// What the player is told when a message is turned away.
fn refusal_text(why: ChatRefusal) -> String {
    match why {
        ChatRefusal::NotLoggedIn => "Log in to use the chat",
        ChatRefusal::Banned => "This account has been banned",
        ChatRefusal::TooFast => "You're sending too fast — wait a moment",
        ChatRefusal::ToSelf => "Can't message yourself",
        ChatRefusal::RecipientNotLoggedIn => "That player is not logged in right now",
    }.to_string()
}
