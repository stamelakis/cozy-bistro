# "Log out", and a second account in the same browser

Tried on 3 Dec 2026 (STATUS Next #6, part b). **Nothing was changed.**
Two faults were found; both lose a player's restaurant, and fixing
either one is a choice for Andreas. The two questions are below, each
with its options.

**Chosen by Andreas on 3 Dec 2026: 1A and 2A** (the server fix for
"Log out"; the browser's saved game remembers whose it is). He approved
the two "done when" lines under "Chosen: 1A and 2A" the same day.
**Both are built and tried on a local server (3 Dec; "1A, built and
tried" and "2A, built and tried" at the end). Neither is on staging
or live:** they are on local `main` and go out with STATUS Next #2.

## The short answer

1. **Whoever presses "Log out" loses their restaurant.** At the next
   login the account gets a brand-new empty restaurant with $10,000.
   The old one stays on the server, owned by nobody. This is in the
   server and has been there since August; no second account is needed.
2. **A second account that logs in on the same browser gets the first
   account's game mixed into its own**: the other player's staff list,
   its own staff removed from the server, and its saved game replaced.
3. Small: a brand-new account made in a browser somebody played in
   gets no tutorial.

Players who never press "Log out" and never share a browser are not
touched by any of this. A login from a second PC or phone works (that
is the path fixed on 2 and 3 Dec).

## How it was tried

Throwaway local server, real Edge, the page as it is on local `main`.
Script: `node ops/loadtime/two-accounts.mjs <label> <test address>`
(it prints the facts at every step and judges nothing).

- Account Y: made in its own browser, one chef, $9,920. Browser closed.
- Account X: made in browser P, a chef and two waiters, $9,770.
- In P: "→ Log out" (the button under "👤 ACCOUNT"), then log in as
  Y; later log out and log in as X again; later log out and sign up a
  new account Z.
- Account W, alone in its own browser, one chef: "Log out", then log
  in again as W. This is the clean check of fault 1.

## What happened

### 1. Log out, log in again: a new empty restaurant

Account W before: restaurant 24, one chef, $9,920, saved on the server.
After "Log out" and a login with the same name and password, same
browser: **restaurant 25, no staff, $10,000**. Twenty seconds later the
account's saved game on the server was the empty one too. Picture:
`loading-shots/log-out-and-in-again-new-empty-restaurant.jpg`.
The button's own question says the opposite: "Your restaurant and
progress stay on the server — you can log back in with the same
username + password anytime."
The same happened to X (restaurant 21 → 22). Read on the local server
afterwards: restaurant 21 still exists with its staff, its owner is a
key no browser holds any more.

**Why.** The server knows each browser by a key. "Log out" makes the
server forget which key the account had, and the page throws its key
away. A login then arrives with a new key. Normally the server moves
the restaurant, the plot and the saved game from the old key to the
new one; after a logout it has no old key to move from
(`v2/spacetime/src/reducers/auth.rs`: `logout` blanks the key,
`transfer_identity_resources` stops when the old key is blank). The
page sees an account without a restaurant and makes a new one.

By the code it makes no difference whether the next login is on the
same browser or another one; only the same browser was tried. This
code has not changed since 11 Aug 2026 (`773f317`), so live has it.
**Not tried on live.** It was seen once before, on 2 Dec, in a tangled
run (`drinks-without-barman.md`, "Seen on the way", point 4).

### 2. Another account logs in on the same browser

Y logged in on browser P, where X had played:

- Y was in its own restaurant (20) with its own money ($9,920). Right.
- The Staff list and the room showed **X's chef and two waiters**.
  Picture: `loading-shots/other-account-same-browser-wrong-staff.jpg`.
- **Y's own chef was removed from the server** in the first seconds
  (the page's clean-up took him for a leftover: he is not on the list
  the page holds). From then on nobody worked in Y's restaurant on the
  server: three figures on screen, no staff behind them.
- After the page saved, **Y's saved game on the server was X's game**
  (X's three staff, tutorial marked as finished). A reload showed the
  same.
- X's own saved game was not touched by this step.

**Why.** The browser keeps one saved game, and it does not say whose
it is. The rule from 3 Dec is "a browser with a real game keeps it"
(`savedGameRules.takeAccountsSavedGame`); the page cannot tell that the
real game belongs to somebody else. Money and the restaurant itself
are kept by the server per account, so those stayed right. The 2 Dec
note (point 5 in the same list) saw the furniture and menu carried
over the same way.

### 3. A new account in a used browser

Z, signed up in browser P after the others: a clean empty restaurant,
$10,000, no staff. But the page kept "tutorial finished" and the game
clock from the game that was in the browser, so Z got no tutorial.

## Question 1: "Log out" loses the restaurant. What to do?

**A. Fix it in the server (recommended).**
- What it is: at "Log out" the server keeps a note of the key the
  account had. At the next login it moves the restaurant, plot, staff
  and saved game from that key, exactly as it already does for a login
  from another PC.
- For players: "Log out" becomes safe, on every browser and also for
  anyone still on an old copy of the page.
- Cost and risk: about one session. It changes the server (one new
  field on the account, added the safe way, and the login step), so it
  needs tests and goes live with a server publish, like Next #2.
  A login is the most sensitive step there is, so it gets the full
  set of tests and a run on a local server first.
- Undo: yes, publish the old login step again; the new field stays
  and does no harm.
- Does not bring back a restaurant already lost this way. On live only
  two accounts exist; whether either has logged out can be read from
  the database without changing anything (not done: it needs the
  tunnel to the live server).

**B. Change only the page.**
- What it is: "Log out" throws the browser's key away and does NOT
  tell the server. The next login is then, for the server, a login
  from another browser, which moves everything (the path checked by
  `ways-in.mjs`).
- For players: the same result as A on the new page.
- Cost and risk: under one session, no server change, goes live with
  the next page push. The server still believes the account is open
  on the thrown-away key; nobody holds that key, but it is a weaker
  log out than today's. A player on an old copy of the page, or one
  who already logged out, still loses the restaurant. **Not tried.**
- Undo: yes, one commit on the page.

**C. Leave it, or hide the "Log out" button until it is fixed.**
- Hiding costs minutes and can be undone at once, but a player on a
  shared PC can no longer log out. Leaving it means the next tester
  who presses "Log out" loses everything they built.

Recommended: **A**, built and tested before the live publish of
Next #2 so both go out together. B only if you want it without
touching the server.

## Question 2: another account's game from the same browser. What to do?

**A. The browser's saved game remembers whose it is (recommended).**
- What it is: the page writes the account's name into the saved game
  it keeps in the browser. At a login, a game with another account's
  name counts as "not mine": the page takes the account's own saved
  game from the server, as a new browser does. A saved game from
  before this change has no name; it goes to whoever logs in first,
  as today.
- For players: two people can share one PC or phone without spoiling
  each other's restaurant. It also gives a new account its tutorial
  (point 3).
- Cost and risk: about one session, page only, as rules with tests
  next to the ones from 3 Dec. It changes which saved game wins in
  one case, which is why it is your call. When the second account
  logs in, the first account's copy in the browser is dropped; its
  game on the server stays, so at most the last minute or so of play
  that had not reached the server is lost.
- Undo: yes, one commit on the page.

**B. "Log out" empties the browser's saved game.**
- What it is: pressing "Log out" also deletes the game kept in the
  browser.
- For players: covers the usual case (log out, then somebody else logs
  in). Does not cover a browser where the first player never pressed
  "Log out" (the login page also comes up when the account was opened
  somewhere else).
- Cost and risk: about half a session, page only. The same "last
  minute" can be lost.
- Undo: yes.

**C. Leave it.**
- It only happens when two accounts use one browser. Today that is
  mostly you, when you test with a second account next to `dunnin`:
  use a private window or another browser for the second account
  until this is fixed.

Recommended: **A**. If question 1 is fixed with A or B first, this one
is the smaller of the two.

## Not checked

- Live and staging (local server only).
- Fault 1 with the next login on a DIFFERENT browser (same by the
  code).
- A restaurant with furniture bought, a menu changed, a barman or an
  errand helper; phone size.
- Whether the account that owns nothing after fault 1 can be given its
  old restaurant back by hand.

## Chosen: 1A and 2A (3 Dec 2026)

Two separate pieces of work, 1A first. The "done when" lines,
**approved by Andreas on 3 Dec**:

**1A, "Log out" keeps the restaurant (server).** Done when:
- `npm run test:server` has tests of the hand-over rule that fail
  without the fix: log out then log in gets the same restaurant, plot,
  staff and saved game; a login from another browser without a log out
  still moves everything, as today; an account's first login moves
  nothing; a wrong password moves nothing; nobody else's login can
  take the restaurant.
- On a local server, `two-accounts.mjs <label> <address> relogin`
  shows the same restaurant number, the chef and the money after
  "Log out" and a login, on the same browser and on a second one, and
  the account's saved game on the server still has the chef.
- `ways-in.mjs` passes 21 of 21, and `/security-review` has been run
  (it is the login).
- Live and staging need Andreas's separate OK; it goes out with the
  publish of STATUS Next #2.

**2A, the browser's saved game remembers whose it is (page).** Done
when:
- `npm run test:page` has tests of the rule that fail without the fix:
  another account's game in the browser counts as no game; the
  account's own game is kept as today; a saved game from before the
  change (no name in it) goes to whoever logs in first.
- On a local server, `two-accounts.mjs`: Y logs in on the browser X
  played in and sees its own chef; the chef is still on the server;
  Y's saved game on the server is unchanged after the page saved and
  after a reload; X's saved game is unchanged; X logging in again
  there gets its own three staff (needs 1A); a new account made in
  that browser gets the tutorial.
- `ways-in.mjs` passes 21 of 21.

## For whoever builds it

- 1A changes the account table, so the page's generated files change
  with it. They must not reach `main` before the server is published
  (CLAUDE.md, Gotchas): build and test 1A on a local server, and let
  the publish of Next #2 carry it.

- Server: `auth_record` would get the last key as a new column,
  appended LAST with `#[default(...)]` (CLAUDE.md, Gotchas);
  `logout` keeps it, `login` hands it to
  `transfer_identity_resources`. Rules and tests in
  `v2/spacetime/rules-tests/`.
- Page: `v2/src/game/savedGameRules.ts` already has the account's
  name for the saved game (`accountNameForSavedGame`, server's word
  first). Do not undo `takeAccountsSavedGame` or `staffRosterRules.ts`;
  add the "whose game is this" fact to them.
- Run `two-accounts.mjs` before and after; add `relogin` as the third
  argument for the log-out check alone.

## 1A, built and tried (3 Dec 2026)

**On local `main` only** (`b659ba1`, not pushed). Not on staging, not
on live: that needs Andreas's OK and goes with the publish of STATUS
Next #2.

**What was built.**
- The account keeps one more field, the key it logged out on
  (`auth_record.logged_out_identity`, added last, empty by default).
  "Log out" writes the key there. A login moves the restaurant, plot,
  saved game and achievements from the key the account is open on, or
  else from the key it logged out on. Staff go with the restaurant.
- Who may log in or sign up where is now decided in one small rule
  file, `v2/spacetime/src/login_rules.rs`, with 22 tests. The login's
  answers to the player are word for word the old ones.
- **One new refusal.** While an account is logged out, its restaurant
  still sits on the key it left. If another account could log in or
  sign up on that same key, it would own that restaurant. So the
  server says no: "Another account logged out in this browser tab.
  Reload the page, then try again." The page throws its key away at
  every log out, so a player only meets this in a second tab that was
  open during the log out; a reload gets a fresh key.

**The tests.** `npm run test:server`: 78 pass (22 new). They cover the
five cases of the "done when" line and more (a banned account moves
nothing; two accounts taking turns on one browser each keep their
own). Checked that they bite: with the remembered key taken out, 6
fail; with the new refusal taken out, 2 fail.

**On a local server, real Edge**
(`two-accounts.mjs <label> <address> relogin`, which now also logs in
on a second browser):

| | Start | After "Log out" + login, same browser | After "Log out" + login, second browser |
|---|---|---|---|
| Before the fix | restaurant 1, chef, $9,920 | restaurant 2, no staff, $10,000 | restaurant 3, no staff, $10,000 |
| After the fix | restaurant 4, chef, $9,920 | restaurant 4, chef, $9,920 | restaurant 4, chef, $9,920 |

After the fix the chef was on the page, as a figure in the room, on
the server and in the account's saved game on the server at every
step, also 20 s later. The plot stayed the restaurant's.

**The upgrade.** The new server was published on top of the old one's
database on the local server: the account that existed kept its row,
the new field came out empty. The publish warns "All clients will be
disconnected due to breaking schema changes", as every such change
does.

**Asked the server directly (9 calls, no page).** A log out stores the
key. A new account on that key: refused. Another account's login on
that key: refused. A wrong password: refused, nothing changed. The
right password from a fresh key: the restaurant moves and the stored
key is cleared. After that the old key is free for a new account.

**`ways-in.mjs`: 21 of 21 pass. `/security-review` of `b659ba1`: no
findings in this change.** It named three things that were there
before and are not part of this work:
1. **The account table can be read by every page, and it holds the
   scrambled passwords** (a salt and one SHA-256 pass). Anyone can
   download them and try guesses offline. The real passwords are not
   in it, but weak ones can be found this way. Needs a decision: it
   is a change to the login and the data.
2. Who is admin is readable too, and the admin is whoever first signed
   up as `dunnin` on a database (done on live and staging).
3. The login says "No account with that username" or "Wrong password":
   that tells an outsider which names exist. Small.

**Not checked, and limits.**
- Live and staging. A real second PC or phone (two Edge profiles on
  one PC stood in).
- An account that logged out BEFORE this is live is not healed: the
  server never kept its key. Its old restaurant is still on the
  server, owned by a key nobody holds.
- The admin's "delete restaurant" and "ban" look only at the key an
  account is open on, so they do not find a logged-out account's
  restaurant. That was so before as well.
- The second-tab refusal was tried through direct calls, not in two
  real tabs.

**Going live (with Next #2).** Publish the server, then make the
page's generated files anew and push the page right after it; the
generated files are NOT in `b659ba1` and must not reach `main`
earlier. Afterwards, on live: one test account, "Log out", log in,
same restaurant.

## 2A, built and tried (3 Dec 2026)

**On local `main` only** (`c63501a`, not pushed). Page only, no server
change. Not on staging, not on live: it goes with the page push of
STATUS Next #2.

**What was built.**
- The page writes the account's name into the saved game it keeps in
  the browser. The copy on the server gets no name (the server already
  keeps it per account).
- At every way in (a typed login, a sign-up, and the silent login of a
  browser that is still logged in) the page asks one question: is the
  game in this browser named for another account? If yes, it deletes
  that copy and loads itself anew, once. The new page starts empty,
  is still logged in, and does what a new browser does: it takes the
  account's own saved game from the server, or, for a new account,
  gets a plot and the tutorial.
- For the second or so in between, while the page still holds the
  other account's game: nothing is sent to the server, nothing is
  written to the browser, the two games are not mixed, and no staff
  are removed from the server.
- A saved game with no name in it (from before this change) goes to
  whoever logs in first, as before. An account's own game is kept, as
  before. An empty game nobody played has no owner.
- The rules are in `v2/src/game/savedGameRules.ts`
  (`isAnotherAccountsGame`, `browserGameAtLogin`, `ownerNameToWrite`,
  `withOwnerName`, and one more fact in the take, send and write
  rules) and `v2/src/game/staffRosterRules.ts`.

**Why the page loads anew, and does not swap the game in place.** The
figures, the furniture and the tutorial on the page were all built
from the other account's game. For a new account there is no "back to
an empty start" on a running page. Loading anew uses the one path
that is already tested, the new browser's. The price: the second
account sees the loading screen a second time.

**The tests.** `npm run test:page`: 138 pass, 0 fail (22 new; 116
before). They cover the three cases of the "done when" line. Checked
that they bite, one guard taken out at a time: "is it another
account's" always no, 3 fail; sending allowed, 2 fail; the staff
clean-up allowed, 3 fail; writing and taking allowed, 3 fail; a game
with no name counted as another's, 3 fail.

**On a local server, real Edge** (`two-accounts.mjs`; accounts X with
a chef and two waiters, Y with a chef, in one browser):

| | Before (this morning) | After the fix |
|---|---|---|
| Y logs in where X played: staff on the page | X's chef and two waiters | Y's own chef, one figure in the room |
| Y's chef on the server | removed in the first seconds | there at once, 20 s later, after the page saved, after a reload |
| Y's saved game on the server | replaced by X's game | Y's own, with its chef |
| X's saved game on the server | untouched | untouched (chef, two waiters, $9,770) |
| X logs in again there | a new empty restaurant (fault 1) | its own restaurant, chef and two waiters, $9,770 |
| A new account Z made there | no tutorial | empty restaurant, $10,000, the tutorial's first step with its chef on screen |

The browser's copy carried the name of the account that was logged
in at each step; the copies on the server carried none. Account W,
alone in its own browser, logged out and in again: the page did NOT
load anew, same restaurant, chef, $9,920; the same on a second
browser.

**`ways-in.mjs`: 21 of 21 pass.**

**Not checked, and limits.**
- Live and staging. A phone. A real second PC. Saved-game slots 2
  and 3 (the rule is the same; only slot 1 was tried).
- The silent login while the browser holds another account's game was
  not produced in Edge; it goes through the same check as the typed
  login.
- What the first account played in the last minute or so, if it had
  not reached the server, is lost when the second one logs in (known
  when 2A was chosen).
- A page from before this change, still open in a tab or cached,
  writes the game without a name. Such a game goes to whoever logs in
  first, as before.
- Other small notes the browser keeps are still per browser, not per
  account: "guide seen", the clock of the starter grant, the layout
  of the panels.

**Seen on the way, not looked into.** In this run account Y, the
first account made on a brand-new database, still had $10,000 after
hiring its chef; in the morning run it had $9,920, and W had $9,920
in this run too. This change does not touch money.

**Going live (with Next #2).** Nothing extra to publish: it is in the
page. Afterwards, on live: log a second test account in on a browser
the first one played in; it must see its own restaurant and staff.
