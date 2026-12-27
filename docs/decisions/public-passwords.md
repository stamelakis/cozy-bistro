# Every page can read the scrambled passwords. What to do?

**Andreas chose A on 27 Dec 2026. LIVE since 27 Dec 2026, 16:12 UTC, on
staging and live: see "Built and tried locally" at the end. The text
below describes how it was before.**

Prep for STATUS Next #6 (the choice), written 8 Dec 2026. No product code was
changed for this page. Nothing was sent to live or staging; the facts
below come from reading the code and SpacetimeDB's documentation.

## The short answer

**Recommended: A.** Move the scrambled passwords to a place on the
server that no page can read. Server only, about one session, players
notice nothing, and it can ride the same publish as Next #2. After it
is live you change the `dunnin` password once, because the old
scrambled form may already have been copied.

## What is true today

- The server keeps one list of accounts (`auth_record`,
  `v2/spacetime/src/tables.rs:36`). It is marked `public`. A public
  list is sent whole to whoever asks: all rows, all fields.
- The game page asks for every public list as soon as it opens
  (`subscribeToAllTables`, `v2/src/cloud/SpacetimeClient.ts:5068`). So
  every visitor's browser holds every account's row. The game is not
  even needed: SpacetimeDB answers a direct question from anyone on
  the internet about any public list, without a login.
- Each row holds: the account name, the name shown, the key of the
  browser it is open on, the key it logged out on, whether it is the
  admin, when it was made, and the **scrambled password**.
- The real passwords are not stored anywhere. But the scrambling is one
  pass of SHA-256 with a salt (`hash_password`,
  `v2/spacetime/src/reducers/auth.rs:789`). That is fast by design: one
  gaming graphics card tries billions of guesses a second. Someone who
  has the scrambled form can try guesses at home, with no trace on our
  server. A short or common password (the minimum is 6 characters)
  falls in seconds to minutes. A long random one holds.
- **What a found password gives.** For a player: their restaurant, and
  the same password wherever else they use it. For `dunnin`: the admin
  panel, which can ban players, delete restaurants, set anyone's
  password and start a wipe of everybody's restaurant.
- **How many are exposed:** live has 2 accounts (`dunnin` and one
  unknown player), staging has `dunnin`. Live has been up since
  23 Nov. Whether anyone copied the list cannot be known: reading it
  leaves no mark.
- The nightly backups are encrypted (key only in Bitwarden), so the
  list is not readable from a backup file.

## The options

### A. Move the scrambled passwords out of reach (recommended)

**What it is.** A new list on the server that is NOT public, holding
only "account name → scrambled password". Login, sign-up and the
admin's password reset use it. A one-time step after the publish copies
the existing scrambled passwords over and empties the old field. The
old field stays in the account list, empty: SpacetimeDB cannot remove a
field from a list that has rows.

**For players.** Nothing to see. Same names, same passwords. One
disconnect at the publish, as with every server update.

**Cost.** About one session. Server only; the page reads no password
field, so it does not change. It is a login change, so it gets the full
evidence: rules with tests, a trial on a local server on top of a
database that has accounts from before, and `/security-review`.

**Risk.** A mistake in the copy step would lock accounts out. Guarded
by: the login looks in the new list first and in the old field second,
so it works before and after the copy; tests; a backup before the
publish. What A cannot do: call back copies already taken. Hence the
password change for `dunnin` afterwards.

**Can it be undone?** Yes. The old field is still there; the copy can
be run the other way.

**What stays as it is.** Names, the admin flag and the browser keys
stay readable (see "Left alone on purpose"). The scrambling stays fast,
but nobody outside can get at it any more. The login still answers as
fast as it is asked (see B).

### B. A, plus guessing made hard

**What it is.** A, and two more things. (1) Slow scrambling: each guess
costs real computer time instead of a billionth of a second. Existing
passwords change over at each account's next login, because only then
does the server see the real password. (2) A pause after several wrong
tries on one account, so nobody can hammer the login.

**For players.** A login takes a moment longer. After about 5 wrong
passwords: "wait a minute".

**Cost.** 2–3 sessions, server AND page. Two things make it more than
it sounds:
- The server does one thing at a time. While it scrambles slowly, every
  restaurant waits. How slow is safe has to be measured on our own
  server; no published guidance was found.
- SpacetimeDB undoes everything a refused call wrote. "Wrong password"
  is a refusal today, so the count of wrong tries would be undone with
  it. The page would have to hear "wrong password" another way.

**Risk.** A wrong setting gives everyone a hitch at each login, and a
flood of login tries could then stall the game. The pause lets a
prankster keep a known name waiting (names are public). More login
code, more to get wrong.

**Can it be undone?** The code, yes. Passwords already changed to the
slow form stay in it; the login would keep reading both forms.

**What it adds over A.** Protection if the server itself is broken
into, and against guessing through the login. With 2 accounts and
encrypted backups that is little today. It becomes worth it with real
players, say past 20 accounts.

### C. No passwords with us at all

**What it is.** Sign-in handed to an outside sign-in service ("log in
with an email code" or "with Google"). This is what SpacetimeDB itself
recommends; it has its own service for it (SpacetimeAuth) and accepts
others. We would store no password in any form.

**For players.** A different login window. Existing accounts must be
tied to the new sign-in once. "Forgot password" solves itself; today
you reset it by hand.

**Cost.** Several sessions, server and page, plus an account of yours
at the service. Possibly money as the game grows (prices not looked
up). Players' e-mail addresses become personal data we are responsible
for. If the service is down, nobody logs in.

**Risk.** The largest change of the three, at the part of the game
(who owns which restaurant) that has lost restaurants before.

**Can it be undone?** Hardly, once players have switched.

**Not researched in depth.** If you lean to C, it gets its own prep
first: which service, what it costs, how the two existing accounts move.

### Rejected: leave it

The admin's scrambled password is readable by anyone, and the admin can
wipe every restaurant. The fix is small.

## Recommendation

**A now.** It closes the real hole (anyone can take the list home) for
one session of work, with no change for players and a way back. If you
answer before the live publish of Next #2, A is built first and goes
live in the same publish: one disconnect instead of two.

B is the right second step when there are real players; it can be put
on the list then. C is not worth its size now.

**Your part after A is live (about 2 minutes, steps given then):**
change the `dunnin` password on live and on staging, to a long one that
is used nowhere else. If the same password is used on other sites,
change it there too.

## Left alone on purpose

The security review named two more things. Neither is part of A, B or C:
- **Who is admin is readable.** The player list shows the admin's
  shield on purpose, and the admin name is fixed in the code.
  Hiding the flag would hide little.
- **The login says "No account with that username" or "Wrong
  password".** That tells an outsider which names exist. But the names
  are shown in the player list and the chat anyway.

## Seen on the way, same family

Two more public lists hold things players would expect to be private.
Not looked at beyond the list definitions in `tables.rs`:
- **Private chat messages** (`chat_message`, channels `pm:…`): the
  page shows each player only their own, but every page receives all of
  them.
- **"Forgot password" notes** (`password_reset_request`): the login
  window invites players to "tell us what you remember"; whatever they
  write (an e-mail address, a phone number) can be read by every page.

These are STATUS Next #7 (prep) and #8 (your choice).

## Not checked

- Nothing was asked of live or staging. That the list can be read from
  outside follows from the `public` mark and SpacetimeDB's
  documentation ("anonymous … will only have access to public
  tables"), not from a try.
- Whether today's page keeps working against a server with A, before
  the page is rebuilt. A adds a list and a one-time step; the account
  list's shape does not change. To be tried on the local server when A
  is built.
- How long slow scrambling takes inside our server (B).
- Prices and limits of sign-in services (C).

## For whoever builds A

- New private table, e.g. `auth_secret { username (primary key),
  password_hash }`: no `public` in `#[table(...)]`. Adding a table is
  an automatic migration; removing or changing a column is not
  (https://spacetimedb.com/docs/databases/automatic-migrations).
- `sign_up`, `login`, `admin_reset_password` (`reducers/auth.rs`):
  write the hash to `auth_secret`, write `""` to
  `auth_record.password_hash`. `login` reads `auth_secret` first and
  falls back to a non-empty `auth_record.password_hash`. Put the
  "which hash counts" choice in `login_rules.rs` with tests (an empty
  hash must never verify; `verify_password` already refuses a string
  without `$`).
- `init` runs once per database: the copy is a hand-called, idempotent
  bootstrap reducer (pattern: `bootstrap_season_stamps`). It copies
  every non-empty hash and blanks the public field. Unlike
  `bootstrap_season_stamps` it only moves data to a safer place, so it
  may stay gate-free; say so in its comment.
- Many reducers update `auth_record` with `..account`; they carry the
  (then empty) field along and need no change.
- Do NOT use SQL UPDATE for the copy (project gotcha).
- Row-level filters (`client_visibility_filter`) are no way out: in the
  library this module builds with (`spacetimedb` 1.12.0) they sit
  behind the `unstable` feature and are marked "not enforced", and
  they filter rows, not fields. Views exist in 1.12.0 (`#[view]`) and
  can return a cut-down row; A does not need them.
- Evidence: `npm run test:server`; local server: publish the OLD module,
  sign up two accounts, publish the new one on top, log in before the
  bootstrap and after it, then read `auth_record` as an outsider
  (`spacetime sql --server http://127.0.0.1:3000`, anonymous) and see
  empty hash fields and no access to `auth_secret`; `ways-in.mjs`;
  `/security-review`.

## Built and tried locally (A, 27 Dec 2026)

**What was built** (server only, the page is unchanged): the private
list `auth_secret`; `sign_up` and `admin_reset_password` write there;
`login` reads it first and the old public field second; the one-time
move `bootstrap_auth_secrets`. A password reset also empties the old
public field of that account at once. Which hash counts, and what the
move does, are rules in `login_rules.rs` with 5 new tests.

**Tried on a throwaway server** (2.3.0 in Docker): the old module with
three accounts, one of them logged out; an outsider read all three
hashes. Then the new module on top, with no data removed:
- before the move: login works, a wrong password is refused, an admin
  reset works and the old password stops working, a new account leaves
  no public hash;
- the move run twice by a stranger: every public field empty, the
  hashes moved unchanged;
- after it: all four accounts log in, wrong and old passwords are
  refused, a non-admin cannot reset, log out and login again works;
- the private list is refused to a request with no login, to a player
  and to the game's admin account. Only the database owner reads it.

`npm run test:server` 123 pass (clean build), `npm run test:page` 164.
`/security-review`: no findings in the change.
Real Edge on the same server with today's page: `ways-in.mjs` 21 of 21;
`two-accounts.mjs relogin`: same restaurant, chef and money after a log
out, on the same browser and on a second one. Not checked: staging,
live, a real phone.

**How it went live** (27 Dec 2026): a backup by hand; publish to
`dunnin-staging`, call `bootstrap_auth_secrets`, check that every
`auth_record.password_hash` is empty and that a login works; then the
same on `dunnin`. The hashes stay readable until the move is called.
The generated page code does not have to change for this publish.

## Found while testing: plain passwords on the old connection type

Closed on live and staging, 27 Dec 2026, 16:05 UTC. The server still
accepted SpacetimeDB's old v1 connections. On those it sends every
listener of a public list the call that changed it, WITH its arguments,
so each login and sign-up handed its plain password to anyone listening.
Seen on a throwaway local server, also through a gateway with live's
rules; not tried with real accounts. Whether anyone listened cannot be
known. The page was never affected (v3 connection, no password in what
it receives). Closed at the gateway: only v2 and v3 pass
(`ops/backend/caddy-block.txt`). Tried first locally with the same Caddy
(2.11.4), `ways-in.mjs` 21 of 21 through it. So every password used on
live before that moment should count as possibly seen, not only
`dunnin`'s.
