//! Private messages, "forgot password" notes and the feedback inbox:
//! who may read them, who may write them, and how long they are kept.
//! THE RULES, with no database in them.
//!
//! Background (found 2026-12-09, docs/decisions/private-messages.md,
//! choice B): all three used to sit in PUBLIC lists, so every open page
//! received every private message, every note and every feedback text,
//! and anyone could read them without a login. They now sit in lists no
//! page can read (`private_message`, `reset_note`, `feedback_note`), and
//! the server hands out rows through views (views.rs):
//!
//! - A private message goes to its sender and its addressee, while they
//!   are logged in. Nobody else.
//! - Notes and feedback go to the admin. Nobody else.
//! - Chat, public and private, is for logged-in players who are not
//!   banned. A private message needs an addressee who is logged in.
//! - "Forgot password" notes are open to everyone (they must be), so they
//!   have limits: one open note per account name, at most 3 an hour from
//!   one visitor.
//! - A resolved note and a resolved feedback text are deleted 30 days
//!   after they were resolved.
//!
//! Pure functions of plain values (no ReducerContext, no tables), so
//! `cargo test` can check them on a PC (`npm run test:server` in v2/).
//! KEEP IT THAT WAY: no `spacetimedb` import here. `K` is the key type:
//! `Identity` in the reducers and views, a plain number in the tests.

// ── Who may read ────────────────────────────────────────────────────────────

/// May `viewer` read the private message `sender` wrote to `recipient`?
/// Only the two of them, and only while logged in: a page that logged out
/// (or never logged in) gets nothing, whatever key it holds.
pub fn may_see_private_message<K: PartialEq>(
    viewer: &K,
    viewer_is_logged_in: bool,
    sender: &K,
    recipient: &K,
) -> bool {
    viewer_is_logged_in && (viewer == sender || viewer == recipient)
}

/// May the caller read the admin's inbox ("forgot password" notes and
/// feedback)? `callers_account_is_admin` is `None` for a caller with no
/// account open on its key.
pub fn may_see_admin_inbox(callers_account_is_admin: Option<bool>) -> bool {
    callers_account_is_admin == Some(true)
}

// ── Who may write chat ──────────────────────────────────────────────────────

/// A sender is allowed this many messages (public and private together)
/// inside `CHAT_RATE_WINDOW_MICROS`.
pub const CHAT_RATE_COUNT: usize = 5;
pub const CHAT_RATE_WINDOW_MICROS: i64 = 10_000_000; // 10 s

/// Why a chat message is turned away. Nothing is stored.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ChatRefusal {
    /// The sender has no account open on its key: a visitor who never
    /// signed up, or a player who logged out.
    NotLoggedIn,
    Banned,
    TooFast,
    /// A private message to oneself. (It would also show up twice in the
    /// sender's own view: once as sender, once as addressee.)
    ToSelf,
    /// The addressee has no account open on its key, so nobody could
    /// ever read the message.
    RecipientNotLoggedIn,
}

/// What the reducer looked up about the sender.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ChatSender {
    pub logged_in: bool,
    pub banned: bool,
    /// The sender's messages (public and private) in the rate window.
    pub recent_messages: usize,
}

/// May this sender write to the public channel?
pub fn may_send_chat(sender: ChatSender) -> Result<(), ChatRefusal> {
    if !sender.logged_in {
        return Err(ChatRefusal::NotLoggedIn);
    }
    if sender.banned {
        return Err(ChatRefusal::Banned);
    }
    if sender.recent_messages >= CHAT_RATE_COUNT {
        return Err(ChatRefusal::TooFast);
    }
    Ok(())
}

/// May this sender write a private message to `recipient`?
pub fn may_send_private<K: PartialEq>(
    sender_key: &K,
    recipient_key: &K,
    recipient_is_logged_in: bool,
    sender: ChatSender,
) -> Result<(), ChatRefusal> {
    if sender_key == recipient_key {
        return Err(ChatRefusal::ToSelf);
    }
    may_send_chat(sender)?;
    if !recipient_is_logged_in {
        return Err(ChatRefusal::RecipientNotLoggedIn);
    }
    Ok(())
}

// ── "Forgot password" notes ─────────────────────────────────────────────────

/// `reset_note.status`. The views read notes BY these values (a view
/// reads only through an index), so a status written under any other
/// name would never reach the admin: use the constants.
pub const NOTE_PENDING: &str = "pending";
pub const NOTE_RESOLVED: &str = "resolved";
pub const NOTE_DENIED: &str = "denied";
pub const NOTE_STATUSES: [&str; 3] = [NOTE_PENDING, NOTE_RESOLVED, NOTE_DENIED];

/// `feedback_note.status`, same remark.
pub const FEEDBACK_OPEN: &str = "open";
pub const FEEDBACK_RESOLVED: &str = "resolved";
pub const FEEDBACK_STATUSES: [&str; 2] = [FEEDBACK_OPEN, FEEDBACK_RESOLVED];

/// One visitor (one key) may file this many notes inside
/// `NOTE_WINDOW_MICROS`.
pub const NOTES_PER_VISITOR: usize = 3;
pub const NOTE_WINDOW_MICROS: i64 = 60 * 60 * 1_000_000; // 1 hour

/// A resolved note, and a resolved feedback text, is deleted this long
/// after it was resolved.
pub const RESOLVED_KEEP_MICROS: i64 = 30 * 24 * 60 * 60 * 1_000_000; // 30 days

/// Why a "forgot password" note is turned away. Nothing is stored.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NoteRefusal {
    /// Nobody has an account under this name (Andreas's call, 9 Dec 2026:
    /// made-up names must not fill the admin's list).
    NoSuchAccount,
    /// The admin has not answered the note this account name already has.
    NameHasOpenNote,
    /// This visitor filed `NOTES_PER_VISITOR` notes within the last hour.
    VisitorOverLimit,
}

/// Does a note filed at `filed_micros` still count against its visitor's
/// hourly limit at `now_micros`?
pub fn note_counts_against_visitor(filed_micros: i64, now_micros: i64) -> bool {
    now_micros - filed_micros < NOTE_WINDOW_MICROS
}

/// May a new note be filed? `name_has_account`: an account with this name
/// exists. `name_has_open_note`: an unanswered note for the same account
/// name exists. `visitor_recent_notes`: how many notes of this visitor
/// still count (`note_counts_against_visitor`).
///
/// With the first two together, the admin's list never holds more open
/// notes than there are accounts.
pub fn may_file_note(
    name_has_account: bool,
    name_has_open_note: bool,
    visitor_recent_notes: usize,
) -> Result<(), NoteRefusal> {
    if visitor_recent_notes >= NOTES_PER_VISITOR {
        return Err(NoteRefusal::VisitorOverLimit);
    }
    if !name_has_account {
        return Err(NoteRefusal::NoSuchAccount);
    }
    if name_has_open_note {
        return Err(NoteRefusal::NameHasOpenNote);
    }
    Ok(())
}

/// Is a note or feedback text due for deletion? Only a RESOLVED one ever
/// is (`resolved_micros` is `None` while it is open): an open one waits
/// for the admin however old it gets.
pub fn resolved_is_expired(resolved_micros: Option<i64>, now_micros: i64) -> bool {
    match resolved_micros {
        Some(at) => now_micros - at >= RESOLVED_KEEP_MICROS,
        None => false,
    }
}

#[cfg(test)]
#[path = "message_rules_tests.rs"]
mod tests;
