//! Authentication reducers — sign up, log in, and password-reset
//! support flow. Wraps the existing per-Identity Player row with a
//! username + password layer so a player can move between browsers
//! while keeping their account.
//!
//! Stored in a SEPARATE `auth_record` table keyed by username, with
//! a `identity` field pointing to the Player that currently "owns"
//! the account on this server. Logging in from a new browser
//! updates `auth_record.identity` to the new sender; the old
//! Identity loses its claim. A log out blanks it and remembers the
//! key in `auth_record.logged_out_identity`, so the next login still
//! knows where the account's restaurant is. WHO may log in or sign up
//! where, and which key a login moves things from, is decided in
//! `login_rules.rs` (pure, tested: `npm run test:server` in v2/);
//! the reducers here read the rows, ask it, and write the answer.
//!
//! Password hashing: per-user 16-byte salt → SHA-256 of (salt ||
//! password) → stored as "{salt_hex}${hash_hex}" in `auth_secret`, a
//! server-only table; `auth_record` is public and its `password_hash`
//! stays empty. Verification uses constant-time comparison via `subtle`.
//!
//! Admin bootstrap: the FIRST player to sign up with username
//! "Dunnin" (case-insensitive) is marked `is_admin = true`.
//! Subsequent attempts to take that username fail.

use spacetimedb::{reducer, ReducerContext, Table};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;
use rand::RngCore;
use crate::login_rules::{self, AccountKeys, HashMove, Login, LoginFacts, Refusal};
use crate::message_rules::{self, NoteRefusal};
use crate::tables::{
    auth_record, auth_secret, ban_record, building, reset_note, player_save,
    restaurant, save_snapshot, co_owner, leaderboard_entry, achievement_unlock,
    hired_staff_member, placed_furniture, account_save, game_reset,
    AuthRecord, AuthSecret, BanRecord, ResetNote,
    Building, Restaurant, PlayerSave, AchievementUnlock, GameReset,
};

const ADMIN_USERNAME: &str = "dunnin"; // lowercased — usernames are stored lowercased

const USERNAME_MIN_LEN: usize = 3;
const USERNAME_MAX_LEN: usize = 20;
const PASSWORD_MIN_LEN: usize = 6;
const PASSWORD_MAX_LEN: usize = 64;
const RESET_MESSAGE_MAX_LEN: usize = 500;

/// Shown when a login or sign-up comes from a key that still owns the
/// restaurant of a DIFFERENT account that logged out on it. The page
/// throws its key away at a log out, so a reload gets a clean one.
const KEY_HOLDS_ANOTHER_ACCOUNT_MSG: &str =
    "Another account logged out in this browser tab. Reload the page, then try again.";

/// The zero Identity is the server's "no key": `None` for the rules.
fn key_or_none(id: spacetimedb::Identity) -> Option<spacetimedb::Identity> {
    (id != spacetimedb::Identity::ZERO).then_some(id)
}

/// Does the restaurant of a logged-out account OTHER than `me` still sit
/// on `key`? (`me` = "" asks about every account.) A scan of the account
/// table; `login` only asks after the password was right.
fn holds_another_accounts_things(ctx: &ReducerContext, key: spacetimedb::Identity, me: &str) -> bool {
    let zero = spacetimedb::Identity::ZERO;
    if key == zero { return false; }
    ctx.db.auth_record().iter()
        .any(|a| a.username != me && a.identity == zero && a.logged_out_identity == key)
}

/// Sign up a new account. Validates inputs, ensures the username is
/// unique (case-insensitive), hashes the password, and creates an
/// `auth_record` row pointing at the current sender Identity.
///
/// Rejects when the sender's identity is already linked to a
/// different account (call logout/re-login flow instead).
///
/// First-account admin bootstrap: the first successful sign_up
/// with username "Dunnin" gets `is_admin = true`.
#[reducer]
pub fn sign_up(ctx: &ReducerContext, username: String, password: String) -> Result<(), String> {
    let identity = ctx.sender;
    let username_lc = validate_username(&username)?;
    validate_password(&password)?;

    // Don't let an identity claim multiple accounts, and don't let a new
    // account be made on a key that still owns a logged-out account's
    // restaurant (login_rules.rs).
    let username_taken = ctx.db.auth_record().username().find(&username_lc).is_some();
    let already_here = ctx.db.auth_record().identity().filter(identity).next();
    let holds_things = holds_another_accounts_things(ctx, identity, "");
    match login_rules::decide_sign_up(username_taken, already_here.is_some(), holds_things) {
        None => {}
        Some(Refusal::UsernameTaken) => return Err("Username already taken".into()),
        Some(Refusal::SenderHoldsAnotherAccountsThings) => return Err(KEY_HOLDS_ANOTHER_ACCOUNT_MSG.into()),
        Some(_) => return Err(format!(
            "This session is already signed in as '{}' — log out first",
            already_here.map(|a| a.display_name).unwrap_or_default(),
        )),
    }

    store_password(ctx, &username_lc, &password);
    let is_admin = username_lc == ADMIN_USERNAME;

    ctx.db.auth_record().insert(AuthRecord {
        username: username_lc.clone(),
        identity,
        display_name: username.trim().to_string(),
        password_hash: String::new(), // public list: the hash is in auth_secret
        is_admin,
        created_at: ctx.timestamp,
        // A brand-new account starts CURRENT on the season generation —
        // it has nothing to wipe, and must never inherit a pending one.
        season_gen_done: ctx.db.game_reset().id().find(1)
            .map(|g| g.generation as i64).unwrap_or(0),
        logged_out_identity: spacetimedb::Identity::ZERO,
    });
    if is_admin {
        log::info!("Admin account bootstrapped: {}", username.trim());
    } else {
        log::info!("Sign up: {}", username.trim());
    }
    Ok(())
}

/// Log in with username + password. On success, the auth_record's
/// `identity` is updated to the current sender — transferring the
/// account to whatever browser the player is using now.
#[reducer]
pub fn login(ctx: &ReducerContext, username: String, password: String) -> Result<(), String> {
    let identity = ctx.sender;
    let username_lc = validate_username(&username)?;
    validate_password(&password)?;

    // Read the facts, ask the rules (login_rules.rs), do what they say.
    // The checks keep their old order: no account, wrong password, banned
    // (a banned player is told once, with the admin's reason, and nothing
    // moves), already open here, this key is another account.
    let account = ctx.db.auth_record().username().find(&username_lc);
    let keys = account.as_ref().map(|a| AccountKeys {
        open_on: key_or_none(a.identity),
        left_on: key_or_none(a.logged_out_identity),
    });
    let secret = ctx.db.auth_secret().username().find(&username_lc);
    let password_ok = account.as_ref()
        .and_then(|a| login_rules::hash_that_counts(
            secret.as_ref().map(|s| s.password_hash.as_str()), &a.password_hash))
        .is_some_and(|hash| verify_password(&password, hash));
    let ban = if password_ok { ctx.db.ban_record().username().find(&username_lc) } else { None };
    // The remaining facts only matter for a login that may go through;
    // a wrong password never gets to read them.
    let may_enter = password_ok && ban.is_none();
    let other_account_here = if may_enter {
        ctx.db.auth_record().identity().filter(identity).find(|e| e.username != username_lc)
    } else { None };
    let old_key = keys.and_then(login_rules::things_sit_on);
    let decision = login_rules::decide_login(LoginFacts {
        sender: identity,
        account: keys,
        password_ok,
        banned: ban.is_some(),
        sender_is_another_account: other_account_here.is_some(),
        sender_holds_another_accounts_things:
            may_enter && holds_another_accounts_things(ctx, identity, &username_lc),
        old_key_is_another_account: may_enter && old_key.is_some_and(|k|
            ctx.db.auth_record().identity().filter(k).any(|e| e.username != username_lc)),
    });
    let (new_keys, move_from) = match decision {
        Login::Refuse(why) => return Err(match why {
            Refusal::NoAccount | Refusal::UsernameTaken => "No account with that username".to_string(),
            Refusal::WrongPassword => "Wrong password".to_string(),
            Refusal::Banned => {
                let reason = ban.map(|b| b.reason).unwrap_or_default();
                let reason_part = if reason.is_empty() { String::new() }
                    else { format!(" — reason: {}", reason) };
                format!("This account has been banned{reason_part}")
            }
            Refusal::SenderIsAnotherAccount => format!(
                "This session is already signed in as '{}' — log out first",
                other_account_here.map(|a| a.display_name).unwrap_or_default(),
            ),
            Refusal::SenderHoldsAnotherAccountsThings => KEY_HOLDS_ANOTHER_ACCOUNT_MSG.to_string(),
        }),
        // Already logged in as the SAME account on this identity → no-op.
        Login::AlreadyHere => return Ok(()),
        Login::Open { keys, move_from } => (keys, move_from),
    };
    let Some(account) = account else {
        return Err("No account with that username".into());
    };

    // Move the identity claim onto the new sender.
    let zero = spacetimedb::Identity::ZERO;
    ctx.db.auth_record().username().update(AuthRecord {
        identity: new_keys.open_on.unwrap_or(zero),
        logged_out_identity: new_keys.left_on.unwrap_or(zero),
        ..account
    });

    // Phase I (H.85) — Cross-identity ownership transfer.
    //
    // Without this, a player who signs in on a NEW browser (any
    // browser other than the one they signed up on) ends up with
    // their auth_record pointing at the new identity, but
    // restaurant.owner / building.owner_identity / player_save.identity
    // still pointing at the old anonymous identity.  Every
    // owner-gated reducer (set_hired_staff_member, place_furniture,
    // etc.) then rejects with "Only the owner can …", the client
    // silently swallows the rejection, and the player sees their
    // restaurant become read-only forever.  We hit this with Dunnin
    // — restaurant 2 was owned by his prior browser's identity
    // (0xc200cf…), his new login moved auth to 0xc20043…, and the
    // client kept auto-creating fresh restaurants on each login.
    //
    // Transfer every entity that's keyed by the old identity:
    // `move_from` is the key the account's things sit on: the key it
    // was open on, or, after a "Log out", the key it logged out on.
    if let Some(old_identity) = move_from {
        transfer_identity_resources(ctx, old_identity, identity);
    }

    Ok(())
}

/// Phase I (H.85) — Move every owner-keyed resource from `old_id`
/// over to `new_id`.  Called from `login` after the auth_record
/// flip so the player's new browser session inherits everything
/// the old session owned.  Also wipes the empty "auto-created
/// placeholder" restaurant the connect flow may have made for the
/// new identity before login fired (no point keeping a second
/// restaurant the player will never see, and it'd confuse listings).
fn transfer_identity_resources(
    ctx: &ReducerContext,
    old_id: spacetimedb::Identity,
    new_id: spacetimedb::Identity,
) {
    if old_id == new_id { return; }
    let zero = spacetimedb::Identity::__dummy();
    if old_id == zero { return; } // no old key — nothing to move

    // --- restaurant.owner ---
    // Snapshot ids first; updating during iter() is unsafe.
    let mine_old: Vec<u64> = ctx.db.restaurant().iter()
        .filter(|r| r.owner == old_id)
        .map(|r| r.id)
        .collect();
    let mut moved_restaurants = 0usize;
    for rid in &mine_old {
        if let Some(r) = ctx.db.restaurant().id().find(*rid) {
            ctx.db.restaurant().id().update(Restaurant {
                owner: new_id,
                ..r
            });
            moved_restaurants += 1;
        }
    }

    // --- DELETE empty placeholder restaurants the new identity
    //     might have auto-created via createRestaurant on connect
    //     before login completed.  "Empty" = no hired_staff_member
    //     AND no placed_furniture rows.  Saves the player from
    //     ending up with two restaurants in the dropdown after
    //     every cross-browser login. ---
    let new_side: Vec<u64> = ctx.db.restaurant().iter()
        .filter(|r| r.owner == new_id)
        .map(|r| r.id)
        .collect();
    let mut placeholders_deleted = 0usize;
    for rid in &new_side {
        // Skip the ones we just transferred in.
        if mine_old.contains(rid) { continue; }
        let has_staff = ctx.db.hired_staff_member().restaurant_id().filter(*rid).next().is_some();
        let has_furniture = ctx.db.placed_furniture().restaurant_id().filter(*rid).next().is_some();
        if !has_staff && !has_furniture {
            // Safe to drop — newly auto-created, nothing of value.
            // Cascade-delete supporting rows so we don't strand
            // sim schedules pointing at a non-existent restaurant.
            crate::reducers::restaurants::delete_restaurant_cascade(ctx, *rid);
            placeholders_deleted += 1;
        }
    }

    // --- building.owner_identity ---
    let buildings: Vec<u64> = ctx.db.building().iter()
        .filter(|b| b.owner_identity == old_id)
        .map(|b| b.id)
        .collect();
    let mut moved_buildings = 0usize;
    for bid in &buildings {
        if let Some(b) = ctx.db.building().id().find(*bid) {
            ctx.db.building().id().update(Building {
                owner_identity: new_id,
                ..b
            });
            moved_buildings += 1;
        }
    }

    // --- player_save (PK = identity) ---
    // Move the player's save onto the new identity. CRITICAL: when BOTH
    // identities already have a save, keep the one with MORE progress.
    //
    // The old code skipped the move whenever new_id already had ANY save —
    // which stranded the REAL save under old_id when the new browser had
    // auto-created a day-1 "shell" player_save before login fired. That's
    // exactly how Dunnin's tier-5 / day-1494 save orphaned under a retired
    // identity while his login pointed at a fresh tier-1 shell (the restaurant
    // + money transferred, but the save didn't). Compare (day, tier, money)
    // and let the richer save win so a shell can never bury real progress.
    let old_save = ctx.db.player_save().identity().find(old_id);
    let new_save = ctx.db.player_save().identity().find(new_id);
    let mut moved_save = false;
    if let Some(os) = old_save {
        let take_old = match &new_save {
            None => true,
            Some(ns) => (os.day_number, os.luxury_tier, os.money)
                > (ns.day_number, ns.luxury_tier, ns.money),
        };
        if take_old {
            if new_save.is_some() {
                ctx.db.player_save().identity().delete(new_id);
            }
            ctx.db.player_save().identity().delete(old_id);
            ctx.db.player_save().insert(PlayerSave {
                identity: new_id,
                ..os
            });
            moved_save = true;
        }
        // else: new_id's save is newer/richer — keep it; the old one is left
        // for the orphan-cleanup path.
    }

    // --- achievement_unlock.player ---
    let achievement_ids: Vec<u64> = ctx.db.achievement_unlock().iter()
        .filter(|a| a.player == old_id)
        .map(|a| a.id)
        .collect();
    let mut moved_achievements = 0usize;
    for aid in &achievement_ids {
        if let Some(a) = ctx.db.achievement_unlock().id().find(*aid) {
            ctx.db.achievement_unlock().id().update(AchievementUnlock {
                player: new_id,
                ..a
            });
            moved_achievements += 1;
        }
    }

    log::info!(
        "transfer_identity_resources: old={} → new={}  moved {} restaurant(s), {} building(s), save={}, {} achievement(s), deleted {} placeholder restaurant(s)",
        old_id.to_hex(), new_id.to_hex(),
        moved_restaurants, moved_buildings, moved_save, moved_achievements, placeholders_deleted,
    );
}

/// Log out — releases the current identity's claim by setting the
/// auth_record back to a sentinel "unowned" identity, and REMEMBERS the
/// key in `logged_out_identity`: the restaurant, plot and saved game
/// stay on that key, and the next `login` moves them from it. The
/// account row itself is preserved; the player can log in again later.
#[reducer]
pub fn logout(ctx: &ReducerContext) -> Result<(), String> {
    let identity = ctx.sender;
    // Use the first non-zero auth_record this identity owns.
    let owned = ctx.db.auth_record().identity().filter(identity).next()
        .ok_or_else(|| "Not signed in on this session".to_string())?;
    // Set the account's identity field to the zero Identity. Future
    // logins will pick it up again with a valid password.
    let zero_identity = spacetimedb::Identity::ZERO;
    let after = login_rules::after_logout(AccountKeys {
        open_on: Some(identity),
        left_on: key_or_none(owned.logged_out_identity),
    });
    ctx.db.auth_record().username().update(AuthRecord {
        identity: after.open_on.unwrap_or(zero_identity),
        logged_out_identity: after.left_on.unwrap_or(zero_identity),
        ..owned
    });
    Ok(())
}

/// Create a password-reset request for the admin (Dunnin) to action.
/// Anyone can call this, authenticated or not — typical flow is a
/// "forgot password" link from the login modal.
///
/// The note goes into the server-only list `reset_note`; only the admin
/// gets it (view `admin_reset_notes`). Because the form is open to
/// everyone it has limits (message_rules.rs, tested): one open note per
/// account name, at most 3 an hour from one visitor.
#[reducer]
pub fn request_password_reset(ctx: &ReducerContext, username: String, message: String) -> Result<(), String> {
    let username_lc = username.trim().to_lowercase();
    if username_lc.is_empty() || username_lc.chars().count() > USERNAME_MAX_LEN {
        return Err(format!("Username must be 1-{} characters", USERNAME_MAX_LEN));
    }
    let truncated_msg: String = message.trim().chars().take(RESET_MESSAGE_MAX_LEN).collect();

    let now = ctx.timestamp.to_micros_since_unix_epoch();
    let name_has_account = ctx.db.auth_record().username().find(&username_lc).is_some();
    let name_has_open_note = ctx.db.reset_note().username().filter(&username_lc)
        .any(|n| n.status == message_rules::NOTE_PENDING);
    let visitor_recent_notes = ctx.db.reset_note().requester().filter(ctx.sender)
        .filter(|n| message_rules::note_counts_against_visitor(n.created_at.to_micros_since_unix_epoch(), now))
        .count();
    match message_rules::may_file_note(name_has_account, name_has_open_note, visitor_recent_notes) {
        Ok(()) => {}
        Err(NoteRefusal::NoSuchAccount) => return Err(
            "No account with that name. Check the spelling and try again.".into()),
        Err(NoteRefusal::NameHasOpenNote) => return Err(
            "A request for this account is already waiting for the admin. No need to send another.".into()),
        Err(NoteRefusal::VisitorOverLimit) => return Err(
            "Too many requests from this browser. Try again in an hour.".into()),
    }

    ctx.db.reset_note().insert(ResetNote {
        id: 0,
        username: username_lc,
        message: truncated_msg,
        status: message_rules::NOTE_PENDING.to_string(),
        created_at: ctx.timestamp,
        resolved_at: None,
        requester: ctx.sender,
    });
    log::info!("Password reset requested for: {}", username.trim());
    Ok(())
}

/// Admin-only — sets a new password hash for a target account. Used
/// by Dunnin to resolve a forgot-password ticket: pick a temporary
/// password, set it via this reducer, then tell the player.
#[reducer]
pub fn admin_reset_password(ctx: &ReducerContext, target_username: String, new_password: String, request_id: u64) -> Result<(), String> {
    let caller_is_admin = ctx.db.auth_record().identity().filter(ctx.sender)
        .any(|a| a.is_admin);
    if !caller_is_admin {
        return Err("Admin only".into());
    }
    let username_lc = target_username.trim().to_lowercase();
    if username_lc.is_empty() {
        return Err("Target username required".into());
    }
    validate_password(&new_password)?;

    let account = ctx.db.auth_record().username().find(&username_lc)
        .ok_or_else(|| "No account with that username".to_string())?;
    store_password(ctx, &username_lc, &new_password);
    if !account.password_hash.is_empty() {
        // An account from before the move: its old hash leaves the public list.
        ctx.db.auth_record().username().update(AuthRecord {
            password_hash: String::new(),
            ..account
        });
    }

    // Mark the reset request resolved (no-op if request_id = 0 or
    // not found — caller can pass 0 for ad-hoc resets).
    if request_id > 0 {
        close_reset_note(ctx, request_id, message_rules::NOTE_RESOLVED);
    }
    log::info!("Admin reset password for: {}", target_username.trim());
    Ok(())
}

/// Admin-only — close a "forgot password" note WITHOUT touching the
/// account (a junk note, or one answered another way). Needed since
/// 2026-12-09: with one open note per account name, a note nobody can
/// close would keep that player's real one out. Kept 30 days like a
/// resolved one, then deleted.
#[reducer]
pub fn admin_dismiss_reset_note(ctx: &ReducerContext, request_id: u64) -> Result<(), String> {
    let caller_is_admin = ctx.db.auth_record().identity().filter(ctx.sender)
        .any(|a| a.is_admin);
    if !caller_is_admin {
        return Err("Admin only".into());
    }
    close_reset_note(ctx, request_id, message_rules::NOTE_DENIED);
    Ok(())
}

/// Close a pending note as `status` (resolved or denied) and stamp the
/// time its 30 days count from. A note that is already closed keeps its
/// first date.
fn close_reset_note(ctx: &ReducerContext, id: u64, status: &str) {
    if let Some(note) = ctx.db.reset_note().id().find(id) {
        if note.status != message_rules::NOTE_PENDING {
            return;
        }
        ctx.db.reset_note().id().update(ResetNote {
            status: status.to_string(),
            resolved_at: Some(ctx.timestamp),
            ..note
        });
    }
}

// ============================================================================
//                              ADMIN ACTIONS
// ============================================================================

/// Admin-only — ban a player by username. Inserts a `ban_record` row;
/// `login` consults this table and rejects banned accounts with a
/// reason-bearing error. Also drops the banned account's claim on
/// any building (so the plot returns to the unowned pool and another
/// player can take it) — that's safer than leaving a "haunted" plot
/// behind that nobody can use.
///
/// Does NOT delete the auth_record (so unban is non-destructive) and
/// does NOT delete the player_save (so the admin can review what was
/// there before deciding to wipe via `admin_delete_restaurant`).
///
/// `reason` is shown to the player on login + listed in the admin
/// panel. Empty string is fine; the login message just omits the
/// " — reason: ..." tail.
#[reducer]
pub fn admin_ban_player(ctx: &ReducerContext, target_username: String, reason: String) -> Result<(), String> {
    let caller_is_admin = ctx.db.auth_record().identity().filter(ctx.sender)
        .any(|a| a.is_admin);
    if !caller_is_admin {
        return Err("Admin only".into());
    }
    let username_lc = target_username.trim().to_lowercase();
    if username_lc.is_empty() {
        return Err("Target username required".into());
    }
    let account = ctx.db.auth_record().username().find(&username_lc)
        .ok_or_else(|| "No account with that username".to_string())?;
    if account.is_admin {
        return Err("Cannot ban an admin account".into());
    }
    let trimmed_reason = reason.trim();
    let reason_str = if trimmed_reason.len() > 500 {
        trimmed_reason[..500].to_string()
    } else {
        trimmed_reason.to_string()
    };

    // Upsert — banning a second time updates the reason.
    if let Some(existing) = ctx.db.ban_record().username().find(&username_lc) {
        ctx.db.ban_record().username().update(BanRecord {
            reason: reason_str,
            banned_at: ctx.timestamp,
            banned_by: ctx.sender,
            ..existing
        });
    } else {
        ctx.db.ban_record().insert(BanRecord {
            username: username_lc.clone(),
            reason: reason_str,
            banned_at: ctx.timestamp,
            banned_by: ctx.sender,
        });
    }

    // Release any building the banned player owned so the plot goes
    // back to the unowned pool. We can't easily evict their current
    // session (SpacetimeDB doesn't expose a force-disconnect), but
    // by clearing the building claim we ensure they can't continue
    // playing on their plot — and the next login attempt will be
    // rejected by the ban_record check anyway.
    let owner_id = account.identity;
    let zero = spacetimedb::Identity::__dummy();
    if owner_id != zero {
        for b in ctx.db.building().owner_identity().filter(owner_id) {
            ctx.db.building().id().update(crate::tables::Building {
                owner_identity: zero,
                claimed_at: None,
                ..b
            });
        }
    }

    log::info!("Admin banned: {} (reason: {})", target_username.trim(),
        if reason.trim().is_empty() { "<none>" } else { reason.trim() });
    Ok(())
}

/// Admin-only — lift a ban by deleting the ban_record row. The
/// player's auth_record + saved data is untouched, so they can log
/// back in with their old password. Their building is NOT
/// auto-reclaimed (it was released into the pool when they were
/// banned and may have been taken by someone else in the meantime);
/// they'll go through the building picker on next login.
#[reducer]
pub fn admin_unban_player(ctx: &ReducerContext, target_username: String) -> Result<(), String> {
    let caller_is_admin = ctx.db.auth_record().identity().filter(ctx.sender)
        .any(|a| a.is_admin);
    if !caller_is_admin {
        return Err("Admin only".into());
    }
    let username_lc = target_username.trim().to_lowercase();
    if ctx.db.ban_record().username().find(&username_lc).is_none() {
        return Err("Account is not banned".into());
    }
    ctx.db.ban_record().username().delete(&username_lc);
    log::info!("Admin unbanned: {}", target_username.trim());
    Ok(())
}

/// Admin-only — wipe a player's restaurant save and release their
/// building back to the unowned pool. Leaves the auth_record intact
/// so the player can log in again and re-pick a plot (start fresh)
/// — that's the difference between this and admin_ban_player.
///
/// Cascades: deletes the player_save row, releases any owned
/// building, and clears achievement_unlock + leaderboard_entry rows
/// for the player (so a wiped account doesn't keep ghost scores).
/// The friend_request / friendship rows are LEFT — friendships are
/// a social signal that should survive a restaurant reset.
#[reducer]
pub fn admin_delete_restaurant(ctx: &ReducerContext, target_username: String) -> Result<(), String> {
    let caller_is_admin = ctx.db.auth_record().identity().filter(ctx.sender)
        .any(|a| a.is_admin);
    if !caller_is_admin {
        return Err("Admin only".into());
    }
    let username_lc = target_username.trim().to_lowercase();
    let account = ctx.db.auth_record().username().find(&username_lc)
        .ok_or_else(|| "No account with that username".to_string())?;
    let owner_id = account.identity;
    let zero = spacetimedb::Identity::__dummy();
    if owner_id == zero {
        return Err("Account is not currently linked to an identity (nothing to delete)".into());
    }

    // Release any building they own.
    for b in ctx.db.building().owner_identity().filter(owner_id) {
        ctx.db.building().id().update(crate::tables::Building {
            owner_identity: zero,
            claimed_at: None,
            ..b
        });
    }
    // Wipe their player_save.
    if ctx.db.player_save().identity().find(owner_id).is_some() {
        ctx.db.player_save().identity().delete(owner_id);
    }
    // Cascade legacy restaurant rows (table predates player_save).
    let owned_restaurants: Vec<u64> = ctx.db.restaurant().owner().filter(owner_id)
        .map(|r| r.id).collect();
    for rid in &owned_restaurants {
        if ctx.db.save_snapshot().restaurant_id().find(*rid).is_some() {
            ctx.db.save_snapshot().restaurant_id().delete(*rid);
        }
        for c in ctx.db.co_owner().restaurant_id().filter(*rid) {
            ctx.db.co_owner().id().delete(c.id);
        }
        ctx.db.restaurant().id().delete(*rid);
    }
    // Clear leaderboard + achievement rows so the wiped account
    // doesn't keep ghost scores.
    let stale_lb: Vec<u64> = ctx.db.leaderboard_entry().player().filter(owner_id)
        .map(|e| e.id).collect();
    for id in stale_lb { ctx.db.leaderboard_entry().id().delete(id); }
    let stale_ach: Vec<u64> = ctx.db.achievement_unlock().player().filter(owner_id)
        .map(|a| a.id).collect();
    for id in stale_ach { ctx.db.achievement_unlock().id().delete(id); }

    log::info!("Admin deleted restaurant for: {} (released {} buildings, {} restaurants)",
        target_username.trim(), 0, owned_restaurants.len());
    Ok(())
}

/// Self-service character wipe — releases the caller's building,
/// nukes their player_save, and clears their leaderboard /
/// achievement rows. Same cascade as admin_delete_restaurant but
/// keyed to ctx.sender so any player can wipe their OWN account
/// without admin privileges. Surfaced in the HUD's "Reset save"
/// button (visible to all players). Auth_record is preserved so
/// the player can keep their username + password after the wipe;
/// they just go back through the plot picker fresh.
#[reducer]
pub fn wipe_my_restaurant(ctx: &ReducerContext) -> Result<(), String> {
    let owner_id = ctx.sender;
    let zero = spacetimedb::Identity::__dummy();
    if owner_id == zero {
        return Err("No identity to wipe".into());
    }
    // Release any building they own.
    for b in ctx.db.building().owner_identity().filter(owner_id) {
        ctx.db.building().id().update(crate::tables::Building {
            owner_identity: zero,
            claimed_at: None,
            ..b
        });
    }
    // Wipe their player_save AND account_save. account_save is keyed by
    // username and is the PREFERRED save blob loaded on login — leaving it (the
    // old bug) let a fresh-device login reload the old restaurant + tutorialDone,
    // so the reset never stuck. Delete both.
    if ctx.db.player_save().identity().find(owner_id).is_some() {
        ctx.db.player_save().identity().delete(owner_id);
    }
    if let Some(a) = ctx.db.auth_record().identity().filter(owner_id).next() {
        if ctx.db.account_save().username().find(&a.username).is_some() {
            ctx.db.account_save().username().delete(&a.username);
        }
    }
    // Cascade legacy restaurant rows — full cascade (drops the tick schedule too,
    // so a deleted restaurant's sim tick stops firing). The remaining per-
    // restaurant sim rows (furniture/staff/menu/…) orphan harmlessly: the re-
    // claimed restaurant gets a NEW auto_inc id and never reads them.
    let owned_restaurants: Vec<u64> = ctx.db.restaurant().owner().filter(owner_id)
        .map(|r| r.id).collect();
    for rid in &owned_restaurants {
        crate::reducers::restaurants::delete_restaurant_cascade(ctx, *rid);
    }
    // Clear leaderboard + achievement rows.
    let stale_lb: Vec<u64> = ctx.db.leaderboard_entry().player().filter(owner_id)
        .map(|e| e.id).collect();
    for id in stale_lb { ctx.db.leaderboard_entry().id().delete(id); }
    let stale_ach: Vec<u64> = ctx.db.achievement_unlock().player().filter(owner_id)
        .map(|a| a.id).collect();
    for id in stale_ach { ctx.db.achievement_unlock().id().delete(id); }
    // A manual wipe also satisfies any pending season generation — without
    // this stamp, a device with a stale local marker would wipe the freshly
    // re-claimed restaurant AGAIN at its next login.
    stamp_season_gen_done(ctx, owner_id);
    log::info!("Self-wipe by identity {}: released {} restaurants", owner_id, owned_restaurants.len());
    Ok(())
}

/// Mark the caller's ACCOUNT as having processed the current season-reset
/// generation. Account-keyed (auth_record) so it survives device changes,
/// identity transfers, and new domains — unlike the old per-browser
/// localStorage marker, which re-triggered the self-wipe from every
/// never-seen device and silently destroyed the player's CURRENT
/// restaurant (the 2026-08-09 incident).
fn stamp_season_gen_done(ctx: &ReducerContext, identity: spacetimedb::Identity) {
    let gen = ctx.db.game_reset().id().find(1).map(|g| g.generation as i64).unwrap_or(0);
    if gen == 0 { return; }
    if let Some(a) = ctx.db.auth_record().identity().filter(identity).next() {
        if a.season_gen_done < gen {
            let username = a.username.clone();
            ctx.db.auth_record().username().update(crate::tables::AuthRecord {
                season_gen_done: gen,
                ..a
            });
            log::info!("season_gen_done -> {} for @{}", gen, username);
        }
    }
}

/// One-shot migration backfill — stamp EVERY account as having processed the
/// current generation. Run once right after deploying the account-scoped
/// season stamp: without it, existing accounts (default stamp 0) would each
/// eat one more wipe from any stale device. Safe because at deploy time no
/// pre-generation restaurant exists anymore (every live restaurant was
/// created after the last bump). Idempotent; gate-free by design (it only
/// ever marks generations as done — it can never cause a wipe).
#[reducer]
pub fn bootstrap_season_stamps(ctx: &ReducerContext) -> Result<(), String> {
    let gen = ctx.db.game_reset().id().find(1).map(|g| g.generation as i64).unwrap_or(0);
    if gen == 0 { return Ok(()); }
    let stale: Vec<crate::tables::AuthRecord> = ctx.db.auth_record().iter()
        .filter(|a| a.season_gen_done < gen)
        .collect();
    let n = stale.len();
    for a in stale {
        ctx.db.auth_record().username().update(crate::tables::AuthRecord {
            season_gen_done: gen,
            ..a
        });
    }
    log::info!("bootstrap_season_stamps: stamped {} account(s) at gen {}", n, gen);
    Ok(())
}

/// One-shot move of the scrambled passwords out of the public account list
/// into `auth_secret` (docs/decisions/public-passwords.md, choice A). Run
/// once by hand right after the publish that adds the table; until then the
/// old hashes stay readable. `login` works before and after it. Idempotent.
/// Gate-free by design: it only moves data to a safer place, takes no input
/// and never changes which password opens an account.
#[reducer]
pub fn bootstrap_auth_secrets(ctx: &ReducerContext) -> Result<(), String> {
    let accounts: Vec<AuthRecord> = ctx.db.auth_record().iter()
        .filter(|a| !a.password_hash.is_empty())
        .collect();
    let (mut copied, mut blanked) = (0, 0);
    for a in accounts {
        let secret = ctx.db.auth_secret().username().find(&a.username);
        match login_rules::plan_hash_move(secret.as_ref().map(|s| s.password_hash.as_str()), &a.password_hash) {
            HashMove::Done => continue,
            HashMove::CopyThenBlank => {
                put_secret(ctx, &a.username, a.password_hash.clone());
                copied += 1;
            }
            HashMove::BlankOnly => {}
        }
        ctx.db.auth_record().username().update(AuthRecord { password_hash: String::new(), ..a });
        blanked += 1;
    }
    log::info!("bootstrap_auth_secrets: copied {copied}, emptied {blanked} public field(s)");
    Ok(())
}

/// Season reset, done right: the SERVER decides whether this ACCOUNT still
/// owes the pending generation a wipe. Idempotent per account per
/// generation — the stamp is written in the same transaction as the wipe,
/// so a second device (or a race) is a guaranteed no-op instead of a
/// second wipe. Clients call this instead of wipe_my_restaurant when they
/// detect a pending generation; a client whose ACCOUNT is already stamped
/// only needs to clear its own stale local state.
#[reducer]
pub fn process_season_reset(ctx: &ReducerContext) -> Result<(), String> {
    let gen = ctx.db.game_reset().id().find(1).map(|g| g.generation as i64).unwrap_or(0);
    if gen == 0 { return Ok(()); }
    let Some(acct) = ctx.db.auth_record().identity().filter(ctx.sender).next() else {
        // Anonymous identity — no account scope; nothing durable to wipe.
        return Ok(());
    };
    if acct.season_gen_done >= gen {
        return Ok(()); // this account already paid this generation — NO second wipe
    }
    // Stamp FIRST (same transaction — atomic with the wipe below).
    let username = acct.username.clone();
    ctx.db.auth_record().username().update(crate::tables::AuthRecord {
        season_gen_done: gen,
        ..acct
    });
    log::info!("process_season_reset: gen {} wipe for @{}", gen, username);
    wipe_my_restaurant(ctx)
}

/// ADMIN — bump the global season-reset generation. Every client that logs in
/// with a lower stored generation self-wipes (cloud + local save) once and
/// reloads into a fresh restaurant + the tutorial. This is the server-side
/// trigger for a full player wipe: call it once and everyone re-onboards on
/// their next login, on any device. Idempotent per generation.
#[reducer]
pub fn admin_bump_reset_generation(ctx: &ReducerContext) -> Result<(), String> {
    let caller_is_admin = ctx.db.auth_record().identity().filter(ctx.sender)
        .any(|a| a.is_admin);
    if !caller_is_admin {
        return Err("Admin only".into());
    }
    let cur = ctx.db.game_reset().id().find(1).map(|g| g.generation).unwrap_or(0);
    let next = cur + 1;
    let row = GameReset { id: 1, generation: next };
    if ctx.db.game_reset().id().find(1).is_some() {
        ctx.db.game_reset().id().update(row);
    } else {
        ctx.db.game_reset().insert(row);
    }
    log::info!("admin_bump_reset_generation: {} -> {}", cur, next);
    Ok(())
}

// ============================================================================
//                                HELPERS
// ============================================================================

fn validate_username(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.len() < USERNAME_MIN_LEN || trimmed.len() > USERNAME_MAX_LEN {
        return Err(format!("Username must be {}-{} characters", USERNAME_MIN_LEN, USERNAME_MAX_LEN));
    }
    if !trimmed.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Err("Username can only contain letters, numbers, _ and -".into());
    }
    Ok(trimmed.to_lowercase())
}

fn validate_password(raw: &str) -> Result<(), String> {
    if raw.len() < PASSWORD_MIN_LEN || raw.len() > PASSWORD_MAX_LEN {
        return Err(format!("Password must be {}-{} characters", PASSWORD_MIN_LEN, PASSWORD_MAX_LEN));
    }
    Ok(())
}

/// Scramble a new password and keep it in the server-only list.
fn store_password(ctx: &ReducerContext, username_lc: &str, password: &str) {
    let hash = hash_password(ctx, password);
    put_secret(ctx, username_lc, hash);
}

fn put_secret(ctx: &ReducerContext, username_lc: &str, password_hash: String) {
    let row = AuthSecret { username: username_lc.to_string(), password_hash };
    if ctx.db.auth_secret().username().find(&row.username).is_some() {
        ctx.db.auth_secret().username().update(row);
    } else {
        ctx.db.auth_secret().insert(row);
    }
}

fn hash_password(ctx: &ReducerContext, password: &str) -> String {
    let mut salt = [0u8; 16];
    ctx.rng().fill_bytes(&mut salt);
    let mut hasher = Sha256::new();
    hasher.update(&salt);
    hasher.update(password.as_bytes());
    let digest = hasher.finalize();
    format!("{}${}", hex::encode(salt), hex::encode(digest))
}

fn verify_password(password: &str, stored: &str) -> bool {
    let mut parts = stored.split('$');
    let salt_hex = match parts.next() { Some(s) => s, None => return false };
    let expected_hex = match parts.next() { Some(s) => s, None => return false };
    if parts.next().is_some() { return false; }
    let salt = match hex::decode(salt_hex) { Ok(b) => b, Err(_) => return false };
    let mut hasher = Sha256::new();
    hasher.update(&salt);
    hasher.update(password.as_bytes());
    let computed_hex = hex::encode(hasher.finalize());
    // Constant-time compare so a timing attack can't extract the
    // expected hash character-by-character.
    computed_hex.as_bytes().ct_eq(expected_hex.as_bytes()).into()
}
