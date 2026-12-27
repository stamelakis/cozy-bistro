//! Tests for the login / log out / sign up rules (login_rules.rs).
//! Run: `npm run test:server` in v2/.
//!
//! The first part asks the rules directly. The second part plays whole
//! stories on a small stand-in for the server: accounts, and restaurants,
//! plots and saved games that belong to a KEY, as in the real tables. Its
//! `login`, `logout` and `sign_up` read the same facts as the reducers in
//! reducers/auth.rs and do what the rules answer.

use super::*;
use std::collections::BTreeMap;

type Key = u32;

fn keys(open_on: Option<Key>, left_on: Option<Key>) -> AccountKeys<Key> {
    AccountKeys { open_on, left_on }
}

/// A login with the right password and nothing in its way.
fn facts(sender: Key, account: AccountKeys<Key>) -> LoginFacts<Key> {
    LoginFacts {
        sender,
        account: Some(account),
        password_ok: true,
        banned: false,
        sender_is_another_account: false,
        sender_holds_another_accounts_things: false,
        old_key_is_another_account: false,
    }
}

// ── The rules, asked directly ───────────────────────────────────────────

#[test]
fn log_out_remembers_the_key_the_account_was_open_on() {
    assert_eq!(after_logout(keys(Some(7), None)), keys(None, Some(7)));
}

#[test]
fn a_second_log_out_does_not_forget_the_key() {
    let once = after_logout(keys(Some(7), None));
    assert_eq!(after_logout(once), keys(None, Some(7)));
}

#[test]
fn login_after_a_log_out_moves_from_the_remembered_key() {
    let got = decide_login(facts(9, keys(None, Some(7))));
    assert_eq!(got, Login::Open { keys: keys(Some(9), None), move_from: Some(7) });
}

#[test]
fn login_from_another_browser_without_a_log_out_moves_from_the_open_key() {
    let got = decide_login(facts(9, keys(Some(7), None)));
    assert_eq!(got, Login::Open { keys: keys(Some(9), None), move_from: Some(7) });
}

#[test]
fn login_on_the_very_key_it_logged_out_on_has_nothing_to_move() {
    let got = decide_login(facts(7, keys(None, Some(7))));
    assert_eq!(got, Login::Open { keys: keys(Some(7), None), move_from: None });
}

#[test]
fn an_account_that_never_had_a_key_moves_nothing() {
    // Also: an account that logged out before the server remembered keys.
    let got = decide_login(facts(9, keys(None, None)));
    assert_eq!(got, Login::Open { keys: keys(Some(9), None), move_from: None });
}

#[test]
fn login_where_the_account_is_already_open_writes_nothing() {
    assert_eq!(decide_login(facts(7, keys(Some(7), None))), Login::AlreadyHere);
}

#[test]
fn no_account_is_refused() {
    let f = LoginFacts { account: None, ..facts(9, keys(None, None)) };
    assert_eq!(decide_login(f), Login::Refuse(Refusal::NoAccount));
}

#[test]
fn a_wrong_password_is_refused_whatever_else_is_true() {
    for account in [keys(Some(7), None), keys(None, Some(7)), keys(None, None), keys(Some(9), None)] {
        let f = LoginFacts { password_ok: false, ..facts(9, account) };
        assert_eq!(decide_login(f), Login::Refuse(Refusal::WrongPassword));
    }
}

#[test]
fn a_banned_account_is_refused_even_with_the_right_password() {
    for account in [keys(Some(7), None), keys(None, Some(7)), keys(Some(9), None)] {
        let f = LoginFacts { banned: true, ..facts(9, account) };
        assert_eq!(decide_login(f), Login::Refuse(Refusal::Banned));
    }
}

#[test]
fn a_key_open_as_another_account_cannot_log_in_as_this_one() {
    let f = LoginFacts { sender_is_another_account: true, ..facts(9, keys(None, Some(7))) };
    assert_eq!(decide_login(f), Login::Refuse(Refusal::SenderIsAnotherAccount));
}

#[test]
fn a_key_holding_a_logged_out_accounts_things_cannot_log_in_as_someone_else() {
    let f = LoginFacts { sender_holds_another_accounts_things: true, ..facts(9, keys(Some(3), None)) };
    assert_eq!(decide_login(f), Login::Refuse(Refusal::SenderHoldsAnotherAccountsThings));
}

#[test]
fn things_on_a_key_that_is_now_another_account_stay_there() {
    for account in [keys(None, Some(7)), keys(Some(7), None)] {
        let f = LoginFacts { old_key_is_another_account: true, ..facts(9, account) };
        assert_eq!(decide_login(f), Login::Open { keys: keys(Some(9), None), move_from: None });
    }
}

#[test]
fn sign_up_is_refused_on_a_taken_name_a_used_key_or_a_key_holding_things() {
    assert_eq!(decide_sign_up(false, false, false), None);
    assert_eq!(decide_sign_up(true, false, false), Some(Refusal::UsernameTaken));
    assert_eq!(decide_sign_up(false, true, false), Some(Refusal::SenderIsAnotherAccount));
    assert_eq!(decide_sign_up(false, false, true), Some(Refusal::SenderHoldsAnotherAccountsThings));
}

// ── Whole stories on a stand-in server ──────────────────────────────────

struct Account {
    password: &'static str,
    keys: AccountKeys<Key>,
    banned: bool,
}

/// What a key owns: restaurant ids, plot ids, and its saved game.
#[derive(Debug, PartialEq, Eq, Default, Clone)]
struct Things {
    restaurants: Vec<u32>,
    plots: Vec<u32>,
    saved_game: Option<&'static str>,
}

#[derive(Default)]
struct Server {
    accounts: BTreeMap<&'static str, Account>,
    restaurant_owner: BTreeMap<u32, Key>,
    /// Staff belong to a restaurant, not to a key.
    restaurant_staff: BTreeMap<u32, Vec<&'static str>>,
    plot_owner: BTreeMap<u32, Key>,
    saved_game_of: BTreeMap<Key, &'static str>,
    next_id: u32,
}

impl Server {
    fn other_account_open_on(&self, key: Key, me: &str) -> bool {
        self.accounts.iter().any(|(n, a)| *n != me && a.keys.open_on == Some(key))
    }
    fn other_logged_out_account_left_on(&self, key: Key, me: &str) -> bool {
        self.accounts.iter().any(|(n, a)| *n != me && a.keys.open_on.is_none() && a.keys.left_on == Some(key))
    }

    fn sign_up(&mut self, name: &'static str, password: &'static str, sender: Key) -> Option<Refusal> {
        let refusal = decide_sign_up(
            self.accounts.contains_key(name),
            self.other_account_open_on(sender, ""),
            self.other_logged_out_account_left_on(sender, ""),
        );
        if refusal.is_none() {
            self.accounts.insert(name, Account { password, keys: keys(Some(sender), None), banned: false });
        }
        refusal
    }

    fn login(&mut self, name: &'static str, password: &'static str, sender: Key) -> Login<Key> {
        let account = self.accounts.get(name);
        let account_keys = account.map(|a| a.keys);
        let old = account_keys.and_then(things_sit_on);
        let decision = decide_login(LoginFacts {
            sender,
            account: account_keys,
            password_ok: account.is_some_and(|a| a.password == password),
            banned: account.is_some_and(|a| a.banned),
            sender_is_another_account: self.other_account_open_on(sender, name),
            sender_holds_another_accounts_things: self.other_logged_out_account_left_on(sender, name),
            old_key_is_another_account: old.is_some_and(|k| self.other_account_open_on(k, name)),
        });
        if let Login::Open { keys, move_from } = decision {
            self.accounts.get_mut(name).unwrap().keys = keys;
            if let Some(old) = move_from { self.move_things(old, sender); }
        }
        decision
    }

    fn logout(&mut self, sender: Key) {
        if let Some(a) = self.accounts.values_mut().find(|a| a.keys.open_on == Some(sender)) {
            a.keys = after_logout(a.keys);
        }
    }

    fn move_things(&mut self, old: Key, new: Key) {
        for owner in self.restaurant_owner.values_mut() { if *owner == old { *owner = new; } }
        for owner in self.plot_owner.values_mut() { if *owner == old { *owner = new; } }
        if let Some(save) = self.saved_game_of.remove(&old) { self.saved_game_of.insert(new, save); }
    }

    /// A player on `key` builds something: a restaurant on a plot, a
    /// chef, a saved game.
    fn play(&mut self, key: Key, saved_game: &'static str) -> u32 {
        self.next_id += 1;
        let id = self.next_id;
        self.restaurant_owner.insert(id, key);
        self.restaurant_staff.insert(id, vec!["chef"]);
        self.plot_owner.insert(id, key);
        self.saved_game_of.insert(key, saved_game);
        id
    }

    fn things_of(&self, key: Key) -> Things {
        let owned = |m: &BTreeMap<u32, Key>| m.iter().filter(|(_, k)| **k == key).map(|(id, _)| *id).collect();
        Things {
            restaurants: owned(&self.restaurant_owner),
            plots: owned(&self.plot_owner),
            saved_game: self.saved_game_of.get(&key).copied(),
        }
    }
}

/// Account "ann" on key 1 with a restaurant, a plot, a chef and a saved game.
fn server_with_ann() -> (Server, u32, Things) {
    let mut s = Server::default();
    assert_eq!(s.sign_up("ann", "ann-pass", 1), None);
    let restaurant = s.play(1, "ann's game");
    let things = s.things_of(1);
    assert_eq!(things, Things { restaurants: vec![restaurant], plots: vec![restaurant], saved_game: Some("ann's game") });
    (s, restaurant, things)
}

#[test]
fn log_out_then_log_in_gets_the_same_restaurant_plot_staff_and_saved_game() {
    // The page throws its key away at a log out, so the login that
    // follows comes with a new key, on the same browser or another one.
    let (mut s, restaurant, things) = server_with_ann();
    s.logout(1);
    assert!(matches!(s.login("ann", "ann-pass", 2), Login::Open { .. }));
    assert_eq!(s.things_of(2), things);
    assert_eq!(s.things_of(1), Things::default());
    assert_eq!(s.restaurant_staff[&restaurant], vec!["chef"]);
    assert_eq!(s.restaurant_owner.len(), 1, "no second restaurant");

    // And again, from a third key.
    s.logout(2);
    assert!(matches!(s.login("ann", "ann-pass", 3), Login::Open { .. }));
    assert_eq!(s.things_of(3), things);
    assert_eq!(s.restaurant_staff[&restaurant], vec!["chef"]);
}

#[test]
fn login_from_another_browser_without_a_log_out_still_moves_everything() {
    let (mut s, restaurant, things) = server_with_ann();
    assert!(matches!(s.login("ann", "ann-pass", 2), Login::Open { .. }));
    assert_eq!(s.things_of(2), things);
    assert_eq!(s.things_of(1), Things::default());
    assert_eq!(s.restaurant_staff[&restaurant], vec!["chef"]);
    // The first browser logs in again: everything comes back to it.
    assert!(matches!(s.login("ann", "ann-pass", 1), Login::Open { .. }));
    assert_eq!(s.things_of(1), things);
}

#[test]
fn an_accounts_first_login_moves_nothing() {
    let mut s = Server::default();
    assert_eq!(s.sign_up("ann", "ann-pass", 1), None);
    // Somebody else's things, on another key.
    assert_eq!(s.sign_up("bob", "bob-pass", 5), None);
    s.play(5, "bob's game");
    let bobs = s.things_of(5);

    assert_eq!(s.login("ann", "ann-pass", 1), Login::AlreadyHere);
    assert_eq!(s.things_of(1), Things::default());
    // Before she built anything, from another browser too.
    assert!(matches!(s.login("ann", "ann-pass", 2), Login::Open { move_from: Some(1), .. }));
    assert_eq!(s.things_of(2), Things::default());
    assert_eq!(s.things_of(5), bobs);
}

#[test]
fn a_wrong_password_moves_nothing() {
    let (mut s, _, things) = server_with_ann();
    assert_eq!(s.login("ann", "guess", 2), Login::Refuse(Refusal::WrongPassword));
    assert_eq!(s.things_of(1), things);
    assert_eq!(s.accounts["ann"].keys, keys(Some(1), None));

    s.logout(1);
    assert_eq!(s.login("ann", "guess", 2), Login::Refuse(Refusal::WrongPassword));
    assert_eq!(s.things_of(1), things);
    assert_eq!(s.things_of(2), Things::default());
    assert_eq!(s.accounts["ann"].keys, keys(None, Some(1)), "the remembered key is still there");

    // The right password afterwards still gets everything.
    assert!(matches!(s.login("ann", "ann-pass", 2), Login::Open { .. }));
    assert_eq!(s.things_of(2), things);
}

#[test]
fn a_banned_account_moves_nothing() {
    let (mut s, _, things) = server_with_ann();
    s.logout(1);
    s.accounts.get_mut("ann").unwrap().banned = true;
    assert_eq!(s.login("ann", "ann-pass", 2), Login::Refuse(Refusal::Banned));
    assert_eq!(s.things_of(1), things);
    assert_eq!(s.things_of(2), Things::default());
}

#[test]
fn another_accounts_login_cannot_take_a_logged_out_restaurant() {
    let (mut s, _, things) = server_with_ann();
    assert_eq!(s.sign_up("bob", "bob-pass", 5), None);
    s.play(5, "bob's game");
    let bobs = s.things_of(5);
    s.logout(1);

    // Bob logs in from a fresh key: he gets his own things, never Ann's.
    assert!(matches!(s.login("bob", "bob-pass", 6), Login::Open { .. }));
    assert_eq!(s.things_of(6), bobs);
    assert_eq!(s.things_of(1), things);

    // Bob logs in on the key Ann left (a browser that kept it): refused.
    assert_eq!(s.login("bob", "bob-pass", 1), Login::Refuse(Refusal::SenderHoldsAnotherAccountsThings));
    assert_eq!(s.accounts["bob"].keys, keys(Some(6), None));
    // Bob's password with Ann's name: refused.
    assert_eq!(s.login("ann", "bob-pass", 6), Login::Refuse(Refusal::WrongPassword));
    // A new account on the key Ann left: refused, no account made.
    assert_eq!(s.sign_up("eve", "eve-pass", 1), Some(Refusal::SenderHoldsAnotherAccountsThings));
    assert!(!s.accounts.contains_key("eve"));

    assert_eq!(s.things_of(1), things);
    assert_eq!(s.things_of(6), bobs);

    // Ann logs in again and has everything; Bob still has his.
    assert!(matches!(s.login("ann", "ann-pass", 2), Login::Open { .. }));
    assert_eq!(s.things_of(2), things);
    assert_eq!(s.things_of(6), bobs);

    // Once Ann's things have left key 1, that key is free for anyone.
    s.logout(6);
    assert!(matches!(s.login("bob", "bob-pass", 1), Login::Open { .. }));
    assert_eq!(s.things_of(1), bobs);
    assert_eq!(s.things_of(2), things);
}

#[test]
fn logging_back_in_on_the_same_key_keeps_everything_where_it_is() {
    // A browser that kept its key through the log out (a second tab).
    let (mut s, _, things) = server_with_ann();
    s.logout(1);
    assert_eq!(s.login("ann", "ann-pass", 1), Login::Open { keys: keys(Some(1), None), move_from: None });
    assert_eq!(s.things_of(1), things);
}

#[test]
fn two_accounts_take_turns_on_one_browser_and_each_keeps_its_own() {
    // The page gets a new key at every log out, so the keys never repeat.
    let (mut s, _, anns) = server_with_ann();
    assert_eq!(s.sign_up("bob", "bob-pass", 5), None);
    s.play(5, "bob's game");
    let bobs = s.things_of(5);

    s.logout(1);
    assert!(matches!(s.login("bob", "bob-pass", 2), Login::Open { .. })); // Bob was open on 5
    assert_eq!(s.things_of(2), bobs);
    s.logout(2);
    assert!(matches!(s.login("ann", "ann-pass", 3), Login::Open { .. }));
    assert_eq!(s.things_of(3), anns);
    s.logout(3);
    assert!(matches!(s.login("bob", "bob-pass", 4), Login::Open { .. }));
    assert_eq!(s.things_of(4), bobs);
    assert_eq!(s.restaurant_owner.len(), 2);
}

// ---- Where the scrambled passwords are ----

#[test]
fn an_account_from_before_the_move_logs_in_with_the_public_field() {
    assert_eq!(hash_that_counts(None, "aa$old"), Some("aa$old"));
    assert_eq!(hash_that_counts(Some(""), "aa$old"), Some("aa$old"));
}

#[test]
fn the_server_only_password_wins_over_the_public_field() {
    // The admin set a new password before the move ran: the old one, still
    // in the public field, must not open the account any more.
    assert_eq!(hash_that_counts(Some("bb$new"), "aa$old"), Some("bb$new"));
    assert_eq!(hash_that_counts(Some("bb$new"), ""), Some("bb$new"));
}

#[test]
fn an_empty_text_is_never_a_password() {
    assert_eq!(hash_that_counts(None, ""), None);
    assert_eq!(hash_that_counts(Some(""), ""), None);
}

#[test]
fn the_move_copies_once_and_never_overwrites_a_newer_password() {
    assert_eq!(plan_hash_move(None, "aa$old"), HashMove::CopyThenBlank);
    assert_eq!(plan_hash_move(Some(""), "aa$old"), HashMove::CopyThenBlank);
    assert_eq!(plan_hash_move(Some("bb$new"), "aa$old"), HashMove::BlankOnly);
    assert_eq!(plan_hash_move(Some("bb$new"), ""), HashMove::Done);
    assert_eq!(plan_hash_move(None, ""), HashMove::Done);
}

#[test]
fn the_same_password_opens_the_account_before_and_after_the_move() {
    for start in [(None, "aa$old"), (Some("bb$new"), "aa$old"), (Some("bb$new"), ""), (None, "")] {
        let (mut secret, mut public): (Option<&str>, &str) = start;
        let before = hash_that_counts(secret, public);
        for _run in 0..2 { // running the move twice changes nothing more
            match plan_hash_move(secret, public) {
                HashMove::Done => {}
                HashMove::CopyThenBlank => { secret = Some(public); public = ""; }
                HashMove::BlankOnly => { public = ""; }
            }
            assert_eq!(hash_that_counts(secret, public), before, "start {start:?}");
            assert_eq!(public, "", "start {start:?}");
        }
    }
}
