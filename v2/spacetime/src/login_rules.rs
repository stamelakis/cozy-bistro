//! Login, log out, sign up — whose key an account's things move from.
//! THE RULES, with no database in them.
//!
//! Background (found 2026-12-03, docs/decisions/two-accounts-one-browser.md,
//! choice 1A): the server knows each browser by a key (its Identity). A
//! restaurant, a plot and a saved game belong to a KEY, and the account
//! (`auth_record`) says which key it is open on. A login from another
//! browser arrives with a new key, and the server moves the account's
//! things from the old key to the new one.
//!
//! "Log out" used to blank the account's key. The page throws its own key
//! away at a log out, so the next login came with a new key and the server
//! had no old key to move from: the player got a brand-new empty
//! restaurant, and the real one stayed on the server, owned by a key no
//! browser holds.
//!
//! The rules:
//! - A log out REMEMBERS the key the account was open on
//!   (`auth_record.logged_out_identity`).
//! - A login moves the account's things from the key they sit on: the key
//!   the account is open on, or else the key it logged out on.
//! - Only the account's OWN login (right password, not banned) moves its
//!   things. While an account is logged out, no other account may log in
//!   or sign up on the key its things sit on: that key still owns the
//!   restaurant, so whoever became the account on it would have it.
//!
//! Pure functions of plain values (no ReducerContext, no tables), so
//! `cargo test` can check them on a PC (`npm run test:server` in v2/).
//! KEEP IT THAT WAY: no `spacetimedb` import here. `K` is the key type:
//! `Identity` in reducers/auth.rs, a plain number in the tests. The
//! server's "no key" value (the zero Identity) is `None` here.

/// The two keys the server keeps for one account.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AccountKeys<K> {
    /// `auth_record.identity`: the key the account is open on. `None`
    /// while it is logged out.
    pub open_on: Option<K>,
    /// `auth_record.logged_out_identity`: the key the account was open on
    /// when it logged out. `None` while it is open, and for an account
    /// that logged out before this column existed.
    pub left_on: Option<K>,
}

/// The key this account's restaurant, plot and saved game sit on.
pub fn things_sit_on<K: Copy>(keys: AccountKeys<K>) -> Option<K> {
    keys.open_on.or(keys.left_on)
}

/// What a log out writes: the account is open nowhere, and the key it was
/// open on is remembered. Its things are not touched; they wait on that key.
pub fn after_logout<K: Copy>(keys: AccountKeys<K>) -> AccountKeys<K> {
    AccountKeys { open_on: None, left_on: things_sit_on(keys) }
}

/// Why a login or a sign-up is turned away. Nothing is written.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refusal {
    NoAccount,
    WrongPassword,
    Banned,
    UsernameTaken,
    /// The sender's key is already open as a different account.
    SenderIsAnotherAccount,
    /// A different account logged out on the sender's key and its things
    /// still sit there.
    SenderHoldsAnotherAccountsThings,
}

/// Everything `login` has read before it decides. The reducer may leave
/// the last three `false` when the password is wrong or the account is
/// banned: the answer is a refusal either way.
#[derive(Clone, Copy, Debug)]
pub struct LoginFacts<K> {
    /// The key the login came from.
    pub sender: K,
    /// The account with that username; `None` when there is none.
    pub account: Option<AccountKeys<K>>,
    pub password_ok: bool,
    pub banned: bool,
    /// The sender's key is open as a DIFFERENT account.
    pub sender_is_another_account: bool,
    /// A DIFFERENT, logged-out account's things sit on the sender's key.
    pub sender_holds_another_accounts_things: bool,
    /// The key this account's things sit on (`things_sit_on`) is, right
    /// now, the key a DIFFERENT account is open on. The other rules keep
    /// this from happening; if it ever does, that key's things are the
    /// other account's and must stay.
    pub old_key_is_another_account: bool,
}

/// What `login` does.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Login<K> {
    /// Turn it away; write nothing, move nothing.
    Refuse(Refusal),
    /// The account is already open on the sender's key; write nothing.
    AlreadyHere,
    /// Write `keys` to the account, then move the restaurant, plot, saved
    /// game and achievements from `move_from` to the sender's key
    /// (`None`: there is nothing to move).
    Open { keys: AccountKeys<K>, move_from: Option<K> },
}

pub fn decide_login<K: Copy + PartialEq>(f: LoginFacts<K>) -> Login<K> {
    let Some(keys) = f.account else { return Login::Refuse(Refusal::NoAccount) };
    if !f.password_ok { return Login::Refuse(Refusal::WrongPassword); }
    if f.banned { return Login::Refuse(Refusal::Banned); }
    if keys.open_on == Some(f.sender) { return Login::AlreadyHere; }
    if f.sender_is_another_account {
        return Login::Refuse(Refusal::SenderIsAnotherAccount);
    }
    if f.sender_holds_another_accounts_things {
        return Login::Refuse(Refusal::SenderHoldsAnotherAccountsThings);
    }
    let move_from = match things_sit_on(keys) {
        // Logging back in on the very key it left: the things are here.
        Some(old) if old == f.sender => None,
        Some(_) if f.old_key_is_another_account => None,
        other => other,
    };
    Login::Open {
        keys: AccountKeys { open_on: Some(f.sender), left_on: None },
        move_from,
    }
}

/// May a NEW account be made on the sender's key? `None` = yes.
pub fn decide_sign_up(
    username_taken: bool,
    sender_is_an_account: bool,
    sender_holds_another_accounts_things: bool,
) -> Option<Refusal> {
    if username_taken { return Some(Refusal::UsernameTaken); }
    if sender_is_an_account { return Some(Refusal::SenderIsAnotherAccount); }
    if sender_holds_another_accounts_things {
        return Some(Refusal::SenderHoldsAnotherAccountsThings);
    }
    None
}

// ---- Where the scrambled passwords are (choice A of
// docs/decisions/public-passwords.md, 2026-12-27) ----
//
// The account list (`auth_record`) is public: anyone can ask the server for
// it. The scrambled passwords therefore live in `auth_secret`, a list only
// the server reads. `auth_record.password_hash` stays, because a column
// cannot be taken out of a list with rows, and it must stay EMPTY. The two
// functions below are for accounts made before the move.

/// The scrambled password a login is checked against: the one in the
/// server-only list, or else the one an account from before the move still
/// has in the public list. `None` = this account has none, and no password
/// opens it. An empty text is never a password.
pub fn hash_that_counts<'a>(secret: Option<&'a str>, public_field: &'a str) -> Option<&'a str> {
    secret.filter(|h| !h.is_empty())
        .or(Some(public_field).filter(|h| !h.is_empty()))
}

/// What the one-time move does with one account.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HashMove {
    /// The public field is empty already: nothing to do.
    Done,
    /// Copy the public field to the server-only list, then empty it.
    CopyThenBlank,
    /// The server-only list has this account's password already (set after
    /// the publish, so it is the newer one): only empty the public field.
    BlankOnly,
}

pub fn plan_hash_move(secret: Option<&str>, public_field: &str) -> HashMove {
    if public_field.is_empty() { return HashMove::Done; }
    match secret {
        Some(h) if !h.is_empty() => HashMove::BlankOnly,
        _ => HashMove::CopyThenBlank,
    }
}

#[cfg(test)]
#[path = "login_rules_tests.rs"]
mod tests;
