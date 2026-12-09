//! Tests for the rules of private messages, "forgot password" notes and
//! the feedback inbox (message_rules.rs). Run: `npm run test:server` in v2/.
//!
//! The first part asks the rules directly. The second part plays whole
//! stories on a small stand-in for the server: the three server-only
//! lists, and `view_*` functions that do what the views in views.rs do
//! (read the rows through the caller's key, then ask the rules).

use super::*;

type Key = u32;

const ALICE: Key = 1;
const BOB: Key = 2;
const CAROL: Key = 3;
/// A connection that never logged in (the server still gives it a key).
const VISITOR: Key = 9;

const SECOND: i64 = 1_000_000;
const MINUTE: i64 = 60 * SECOND;
const HOUR: i64 = 60 * MINUTE;
const DAY: i64 = 24 * HOUR;

fn sender(logged_in: bool, banned: bool, recent_messages: usize) -> ChatSender {
    ChatSender { logged_in, banned, recent_messages }
}

/// A logged-in sender with nothing in the way.
fn ok_sender() -> ChatSender {
    sender(true, false, 0)
}

// ── Who may see a private message ───────────────────────────────────────────

#[test]
fn sender_and_addressee_see_the_private_message() {
    assert!(may_see_private_message(&ALICE, true, &ALICE, &BOB));
    assert!(may_see_private_message(&BOB, true, &ALICE, &BOB));
}

#[test]
fn a_third_player_does_not_see_it() {
    // The hole found on 9 Dec 2026: Carol's page received (and showed)
    // what Alice wrote to Bob.
    assert!(!may_see_private_message(&CAROL, true, &ALICE, &BOB));
}

#[test]
fn a_caller_without_login_sees_nothing_even_on_the_right_key() {
    assert!(!may_see_private_message(&VISITOR, false, &ALICE, &BOB));
    // A page that logged out keeps its key until it reloads: it gets
    // nothing any more, not even what was written to that key.
    assert!(!may_see_private_message(&BOB, false, &ALICE, &BOB));
    assert!(!may_see_private_message(&ALICE, false, &ALICE, &BOB));
}

// ── Who may see notes and feedback ──────────────────────────────────────────

#[test]
fn only_the_admin_sees_notes_and_feedback() {
    assert!(may_see_admin_inbox(Some(true)));
    assert!(!may_see_admin_inbox(Some(false)), "a logged-in player who is not the admin");
    assert!(!may_see_admin_inbox(None), "a caller without login");
}

// ── Chat only for logged-in players ─────────────────────────────────────────

#[test]
fn a_logged_in_player_may_chat() {
    assert_eq!(may_send_chat(ok_sender()), Ok(()));
    assert_eq!(may_send_private(&ALICE, &BOB, true, ok_sender()), Ok(()));
}

#[test]
fn a_caller_without_login_may_not_chat() {
    // Before 9 Dec 2026 a visitor who never signed up could send public
    // and private chat by asking the server directly.
    assert_eq!(may_send_chat(sender(false, false, 0)), Err(ChatRefusal::NotLoggedIn));
    assert_eq!(
        may_send_private(&VISITOR, &BOB, true, sender(false, false, 0)),
        Err(ChatRefusal::NotLoggedIn),
    );
}

#[test]
fn a_banned_player_may_not_chat() {
    assert_eq!(may_send_chat(sender(true, true, 0)), Err(ChatRefusal::Banned));
    assert_eq!(may_send_private(&ALICE, &BOB, true, sender(true, true, 0)), Err(ChatRefusal::Banned));
}

#[test]
fn the_rate_limit_counts_public_and_private_together() {
    assert_eq!(may_send_chat(sender(true, false, CHAT_RATE_COUNT - 1)), Ok(()));
    assert_eq!(may_send_chat(sender(true, false, CHAT_RATE_COUNT)), Err(ChatRefusal::TooFast));
    assert_eq!(
        may_send_private(&ALICE, &BOB, true, sender(true, false, CHAT_RATE_COUNT)),
        Err(ChatRefusal::TooFast),
    );
}

#[test]
fn no_private_message_to_oneself() {
    // It would sit in the sender's view twice (as sender and as
    // addressee), and a view with the same row twice fails.
    assert_eq!(may_send_private(&ALICE, &ALICE, true, ok_sender()), Err(ChatRefusal::ToSelf));
}

#[test]
fn no_private_message_to_a_key_without_login() {
    assert_eq!(
        may_send_private(&ALICE, &VISITOR, false, ok_sender()),
        Err(ChatRefusal::RecipientNotLoggedIn),
    );
}

// ── Limits on "forgot password" notes ───────────────────────────────────────

#[test]
fn a_first_note_is_accepted() {
    assert_eq!(may_file_note(true, false, 0), Ok(()));
}

#[test]
fn a_note_needs_a_name_that_has_an_account() {
    assert_eq!(may_file_note(false, false, 0), Err(NoteRefusal::NoSuchAccount));
    // Whatever else is true of the name.
    assert_eq!(may_file_note(false, true, 0), Err(NoteRefusal::NoSuchAccount));
}

#[test]
fn one_open_note_per_account_name() {
    assert_eq!(may_file_note(true, true, 0), Err(NoteRefusal::NameHasOpenNote));
}

#[test]
fn at_most_three_notes_an_hour_from_one_visitor() {
    assert_eq!(may_file_note(true, false, NOTES_PER_VISITOR - 1), Ok(()));
    assert_eq!(may_file_note(true, false, NOTES_PER_VISITOR), Err(NoteRefusal::VisitorOverLimit));
    assert_eq!(NOTES_PER_VISITOR, 3);
}

#[test]
fn a_note_stops_counting_after_an_hour() {
    let filed = 5 * HOUR;
    assert!(note_counts_against_visitor(filed, filed));
    assert!(note_counts_against_visitor(filed, filed + HOUR - 1));
    assert!(!note_counts_against_visitor(filed, filed + HOUR));
    assert_eq!(NOTE_WINDOW_MICROS, HOUR);
}

// ── Kept 30 days after it was resolved ──────────────────────────────────────

#[test]
fn an_open_note_is_never_deleted_however_old() {
    assert!(!resolved_is_expired(None, 1000 * DAY));
}

#[test]
fn a_resolved_one_goes_30_days_after_it_was_resolved() {
    let resolved = 10 * DAY;
    assert!(!resolved_is_expired(Some(resolved), resolved));
    assert!(!resolved_is_expired(Some(resolved), resolved + 30 * DAY - 1));
    assert!(resolved_is_expired(Some(resolved), resolved + 30 * DAY));
    assert_eq!(RESOLVED_KEEP_MICROS, 30 * DAY);
}

// ═══════════════════════════════════════════════════════════════════════════
// Whole stories on a stand-in for the server
// ═══════════════════════════════════════════════════════════════════════════

#[derive(Clone, Debug, PartialEq)]
struct Message {
    sender: Key,
    recipient: Key,
    text: &'static str,
    at: i64,
}

#[derive(Clone, Debug, PartialEq)]
struct Note {
    name: &'static str,
    by: Key,
    filed: i64,
    resolved: Option<i64>,
}

/// The server-only lists and the accounts that are open on a key.
#[derive(Default)]
struct World {
    /// (key, is_admin, banned) for every account open on a key.
    logged_in: Vec<(Key, bool, bool)>,
    /// Every account name there is, logged in or not.
    account_names: Vec<&'static str>,
    messages: Vec<Message>,
    public_chat: Vec<(Key, &'static str, i64)>,
    notes: Vec<Note>,
    feedback: Vec<(Key, &'static str, Option<i64>)>,
}

impl World {
    fn account(&self, key: Key) -> Option<(bool, bool)> {
        self.logged_in.iter().find(|a| a.0 == key).map(|a| (a.1, a.2))
    }

    fn chat_sender(&self, key: Key, now: i64) -> ChatSender {
        let recent = self.messages.iter().filter(|m| m.sender == key && now - m.at < CHAT_RATE_WINDOW_MICROS).count()
            + self.public_chat.iter().filter(|m| m.0 == key && now - m.2 < CHAT_RATE_WINDOW_MICROS).count();
        ChatSender {
            logged_in: self.account(key).is_some(),
            banned: self.account(key).map(|a| a.1).unwrap_or(false),
            recent_messages: recent,
        }
    }

    /// reducers/chat.rs `send_chat_global`.
    fn send_public(&mut self, from: Key, text: &'static str, now: i64) -> Result<(), ChatRefusal> {
        may_send_chat(self.chat_sender(from, now))?;
        self.public_chat.push((from, text, now));
        Ok(())
    }

    /// reducers/chat.rs `send_chat_private`.
    fn send_private(&mut self, from: Key, to: Key, text: &'static str, now: i64) -> Result<(), ChatRefusal> {
        may_send_private(&from, &to, self.account(to).is_some(), self.chat_sender(from, now))?;
        self.messages.push(Message { sender: from, recipient: to, text, at: now });
        Ok(())
    }

    /// views.rs `my_private_messages`: the rows the caller's key sent,
    /// then the rows written to it, each one asked of the rule.
    fn view_my_messages(&self, caller: Key) -> Vec<&'static str> {
        let logged_in = self.account(caller).is_some();
        let sent = self.messages.iter().filter(|m| m.sender == caller);
        let received = self.messages.iter().filter(|m| m.recipient == caller);
        sent.chain(received)
            .filter(|m| may_see_private_message(&caller, logged_in, &m.sender, &m.recipient))
            .map(|m| m.text)
            .collect()
    }

    /// views.rs `admin_reset_notes`.
    fn view_notes(&self, caller: Key) -> Vec<&'static str> {
        if !may_see_admin_inbox(self.account(caller).map(|a| a.0)) {
            return Vec::new();
        }
        self.notes.iter().map(|n| n.name).collect()
    }

    /// views.rs `admin_feedback`.
    fn view_feedback(&self, caller: Key) -> Vec<&'static str> {
        if !may_see_admin_inbox(self.account(caller).map(|a| a.0)) {
            return Vec::new();
        }
        self.feedback.iter().map(|f| f.1).collect()
    }

    /// reducers/auth.rs `request_password_reset`.
    fn file_note(&mut self, by: Key, name: &'static str, now: i64) -> Result<(), NoteRefusal> {
        let name_has_account = self.account_names.contains(&name);
        let name_has_open_note = self.notes.iter().any(|n| n.name == name && n.resolved.is_none());
        let recent = self.notes.iter()
            .filter(|n| n.by == by && note_counts_against_visitor(n.filed, now))
            .count();
        may_file_note(name_has_account, name_has_open_note, recent)?;
        self.notes.push(Note { name, by, filed: now, resolved: None });
        Ok(())
    }

    fn resolve_note(&mut self, name: &'static str, now: i64) {
        for n in self.notes.iter_mut().filter(|n| n.name == name && n.resolved.is_none()) {
            n.resolved = Some(now);
        }
    }

    /// The clean-up tick (reducers/chat.rs `chat_cleanup`).
    fn clean_up(&mut self, now: i64) {
        self.notes.retain(|n| !resolved_is_expired(n.resolved, now));
        self.feedback.retain(|f| !resolved_is_expired(f.2, now));
    }
}

/// Alice, Bob and Carol are logged in; `dunnin` (key 100) is the admin.
/// The one-letter names are accounts too, of players who are away.
const ADMIN: Key = 100;

fn world() -> World {
    World {
        logged_in: vec![(ALICE, false, false), (BOB, false, false), (CAROL, false, false), (ADMIN, true, false)],
        account_names: vec![
            "alice", "bob", "carol", "dunnin",
            "a", "b", "c", "d", "e", "f", "g", "h", "w", "x", "y", "z",
        ],
        ..World::default()
    }
}

#[test]
fn story_alice_writes_to_bob_and_only_the_two_of_them_get_it() {
    let mut w = world();
    w.send_private(ALICE, BOB, "bob, my phone is 69xxxxxxxx", 0).unwrap();

    assert_eq!(w.view_my_messages(ALICE), vec!["bob, my phone is 69xxxxxxxx"]);
    assert_eq!(w.view_my_messages(BOB), vec!["bob, my phone is 69xxxxxxxx"]);
    assert!(w.view_my_messages(CAROL).is_empty(), "a third player");
    assert!(w.view_my_messages(VISITOR).is_empty(), "a request without login");
    assert!(w.view_my_messages(ADMIN).is_empty(), "the admin's page gets no player's private chat either");
}

#[test]
fn story_a_conversation_shows_each_message_once_to_each_side() {
    let mut w = world();
    w.send_private(ALICE, BOB, "hi", 0).unwrap();
    w.send_private(BOB, ALICE, "hello", SECOND).unwrap();
    w.send_private(CAROL, ALICE, "psst", 2 * SECOND).unwrap();

    // No row may come back twice: a view with a repeated row fails.
    let mut alice = w.view_my_messages(ALICE);
    alice.sort();
    assert_eq!(alice, vec!["hello", "hi", "psst"]);
    let mut bob = w.view_my_messages(BOB);
    bob.sort();
    assert_eq!(bob, vec!["hello", "hi"]);
    assert_eq!(w.view_my_messages(CAROL), vec!["psst"]);
}

#[test]
fn story_after_a_log_out_the_page_gets_nothing_more() {
    let mut w = world();
    w.send_private(ALICE, BOB, "the new password is…", 0).unwrap();
    // Bob logs out; his page still holds the key until it reloads.
    w.logged_in.retain(|a| a.0 != BOB);
    assert!(w.view_my_messages(BOB).is_empty());
    // And nobody can write to him while he is out.
    assert_eq!(w.send_private(ALICE, BOB, "still there?", SECOND), Err(ChatRefusal::RecipientNotLoggedIn));
}

#[test]
fn story_a_visitor_without_account_cannot_chat_at_all() {
    let mut w = world();
    assert_eq!(w.send_public(VISITOR, "buy gold", 0), Err(ChatRefusal::NotLoggedIn));
    assert_eq!(w.send_private(VISITOR, ALICE, "hi alice", 0), Err(ChatRefusal::NotLoggedIn));
    assert!(w.public_chat.is_empty());
    assert!(w.messages.is_empty());
}

#[test]
fn story_a_banned_player_with_an_open_page_cannot_chat() {
    let mut w = world();
    w.logged_in.iter_mut().find(|a| a.0 == CAROL).unwrap().2 = true;
    assert_eq!(w.send_public(CAROL, "…", 0), Err(ChatRefusal::Banned));
    assert_eq!(w.send_private(CAROL, ALICE, "…", 0), Err(ChatRefusal::Banned));
}

#[test]
fn story_private_messages_count_against_the_same_rate_limit() {
    let mut w = world();
    for i in 0..3 {
        w.send_private(ALICE, BOB, "a", i).unwrap();
    }
    for i in 3..5 {
        w.send_public(ALICE, "b", i).unwrap();
    }
    assert_eq!(w.send_private(ALICE, BOB, "sixth", 6), Err(ChatRefusal::TooFast));
    assert_eq!(w.send_public(ALICE, "sixth", 6), Err(ChatRefusal::TooFast));
    // The window passes.
    assert_eq!(w.send_public(ALICE, "later", CHAT_RATE_WINDOW_MICROS + 5), Ok(()));
}

#[test]
fn story_notes_and_feedback_reach_only_the_admin() {
    let mut w = world();
    w.file_note(VISITOR, "alice", 0).unwrap();
    w.feedback.push((BOB, "the oven smokes", None));

    assert_eq!(w.view_notes(ADMIN), vec!["alice"]);
    assert_eq!(w.view_feedback(ADMIN), vec!["the oven smokes"]);
    for other in [ALICE, BOB, CAROL, VISITOR] {
        assert!(w.view_notes(other).is_empty(), "notes for key {other}");
        assert!(w.view_feedback(other).is_empty(), "feedback for key {other}");
    }
}

#[test]
fn story_forty_notes_in_a_row_no_longer_get_in() {
    // Tried on 9 Dec 2026 against the old server: 40 notes in a row from
    // one visitor, all 40 accepted.
    let mut w = world();
    let names = ["a", "b", "c", "d", "e", "f", "g", "h"];
    let mut accepted = 0;
    for i in 0..40 {
        if w.file_note(VISITOR, names[i % names.len()], i as i64 * SECOND).is_ok() {
            accepted += 1;
        }
    }
    assert_eq!(accepted, 3);
    assert_eq!(w.notes.len(), 3);
}

#[test]
fn story_made_up_names_never_reach_the_admins_list() {
    // Before 9 Dec 2026 a script could file notes for names nobody has,
    // three an hour from every new key, without end.
    let mut w = world();
    let made_up = ["nobody1", "nobody2", "nobody3", "alise", "b0b"];
    for (i, name) in made_up.into_iter().enumerate() {
        // A new key every time: the per-visitor limit never bites.
        assert_eq!(w.file_note(1000 + i as Key, name, i as i64 * SECOND), Err(NoteRefusal::NoSuchAccount));
    }
    assert!(w.notes.is_empty());
    assert!(w.view_notes(ADMIN).is_empty());

    // A refused name does not use up the visitor's hour: after the typo,
    // the real name goes through.
    assert_eq!(w.file_note(VISITOR, "alise", MINUTE), Err(NoteRefusal::NoSuchAccount));
    assert_eq!(w.file_note(VISITOR, "alice", MINUTE + SECOND), Ok(()));
    assert_eq!(w.view_notes(ADMIN), vec!["alice"]);
}

#[test]
fn story_open_notes_never_outnumber_the_accounts() {
    let mut w = world();
    let mut names = w.account_names.clone();
    names.extend(["ghost", "nobody", "zzz"]);
    // Every name, real or not, asked for three times, each from a new key.
    let mut key: Key = 2000;
    for round in 0..3 {
        for name in &names {
            key += 1;
            let _ = w.file_note(key, *name, round * MINUTE);
        }
    }
    assert_eq!(w.notes.len(), w.account_names.len());
}

#[test]
fn story_a_second_note_for_the_same_name_waits_for_the_admin() {
    let mut w = world();
    w.file_note(VISITOR, "alice", 0).unwrap();
    // Somebody else, same account name.
    assert_eq!(w.file_note(CAROL, "alice", MINUTE), Err(NoteRefusal::NameHasOpenNote));
    // Another name is fine.
    assert_eq!(w.file_note(CAROL, "bob", MINUTE), Ok(()));
    // The admin answers; a new note for alice may come in.
    w.resolve_note("alice", 2 * MINUTE);
    assert_eq!(w.file_note(CAROL, "alice", 3 * MINUTE), Ok(()));
}

#[test]
fn story_a_refused_note_does_not_use_up_the_visitors_hour() {
    let mut w = world();
    w.file_note(ALICE, "alice", 0).unwrap();
    for i in 1..10 {
        assert_eq!(w.file_note(VISITOR, "alice", i * SECOND), Err(NoteRefusal::NameHasOpenNote));
    }
    // The visitor's own three are still free.
    for (i, name) in ["x", "y", "z"].into_iter().enumerate() {
        assert_eq!(w.file_note(VISITOR, name, MINUTE + i as i64), Ok(()));
    }
    assert_eq!(w.file_note(VISITOR, "w", 2 * MINUTE), Err(NoteRefusal::VisitorOverLimit));
    // An hour after the first of the three, one more fits.
    assert_eq!(w.file_note(VISITOR, "w", MINUTE + HOUR), Ok(()));
}

#[test]
fn story_resolved_notes_and_feedback_go_after_30_days_open_ones_stay() {
    let mut w = world();
    w.file_note(VISITOR, "alice", 0).unwrap();
    w.file_note(VISITOR, "bob", SECOND).unwrap();
    w.resolve_note("alice", DAY);
    w.feedback.push((BOB, "handled", Some(DAY)));
    w.feedback.push((BOB, "still open", None));

    w.clean_up(DAY + 30 * DAY - 1);
    assert_eq!(w.notes.len(), 2);
    assert_eq!(w.feedback.len(), 2);

    w.clean_up(DAY + 30 * DAY);
    assert_eq!(w.notes.iter().map(|n| n.name).collect::<Vec<_>>(), vec!["bob"]);
    assert_eq!(w.feedback.iter().map(|f| f.1).collect::<Vec<_>>(), vec!["still open"]);

    // An open one is never cleaned away, however long it waits.
    w.clean_up(1000 * DAY);
    assert_eq!(w.notes.len(), 1);
    assert_eq!(w.feedback.len(), 1);
}
