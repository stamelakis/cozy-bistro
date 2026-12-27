# STATUS — Cozy Bistro 3D

Updated: 2026-12-27

**Status:** ✅ LIVE. Updated 27 Dec 2026: scrambled passwords in a
server-only list (server only) and the gateway block. 26 Dec: the "LEAK 1" card fix (page)
and a 3 s wash at the sink (server `dunnin` and `dunnin-staging`; wash
seen on live by Andreas). The plates fix itself went live 17 Dec.
Before that, 12 Dec 2026,
14:58 UTC: server (`dunnin` and `dunnin-staging`) and page (`82ff67c`)
carried everything built since 23 Nov: the Christmas event (off until
15 Dec, UTC), the "Log out" fix, the shared-browser, saved-game and
staff fixes, the new-restaurant changes, the faster opening, the "why is
nothing happening" banner, and private messages, notes and feedback in
server-only lists. Checked without a login only; the checks behind a
login are Andreas's (below). The game runs on our own server since
23 Nov (SpacetimeDB 2.3.0, `wss://db.cozy-bistro.com`); runbook and test
results: `ops/backend/README.md`.

**Players on live:** 4 accounts (27 Dec): `matest1` (signed up 20 Dec,
not known whose), `dunnin` (admin), `11111111111`
(23 Nov, restaurant 4097), and **`arnehuo`, signed up 6 Dec**; a
non-admin page was open on live on 12 Dec at 13:50 UTC. Tester feedback
so far: none (`docs/decisions/tester-feedback.md`).

**In progress / unfinished:** nothing.

Leftover: the old folder `…\OneDrive\Documents\Restaurant Game` is
EMPTY; only Andreas can delete it (Explorer).

**Disk growth:**
- **12 Dec 14:57 UTC: 215 MB of 7.8 GB (3%)**; logs 95 MB live, 91 MB
  staging; a backup every night (28 MB), plus one by hand before the
  publish (`cozybistro-20261212-145722`). Growth with real players is
  NOT measured.
- **Which folder is which:** `/opt/cozy-bistro/data/replicas/2000003` is
  LIVE, `2000001` is STAGING. Live is awake about 19 h a day: any opened
  page wakes it until the 03:32 UTC restart.
- Next reading (a week after the next Discord post): `df -m
  /opt/cozy-bistro/data`, `du -sm /opt/cozy-bistro/data/replicas/*/clog`.

**Next:**
1. [you: 10 minutes on live, with logins] The checks of the 12 Dec
   publish that need a login: steps under "Waiting on Andreas".
2. [you: a look on live, 1 minute] While guests leave, the Dishware
   card should show no "LEAK 1" (`22a636f`). The 3 s sink wash
   (`8ab75c2`) is seen on live (Andreas, 26 Dec).
3. [you: a look now and on 7 Jan] The Christmas event has been on since
   15 Dec (UTC) and goes off after 6 Jan. This closes the "Done when"
   line in `docs/decisions/christmas-event.md`.
4. [you: try the Christmas event on staging] It went live without his
   second try (his call, 12 Dec). Still open from his first try on
   29 Nov: a 10–20 s freeze at the switch (not reproduced) and the winter
   look B (`84bca61`), which he has not seen. Steps under "Waiting on
   Andreas".
5. [you: approve the "done when" line] Drinks sell from day one
   (**Andreas chose B on 2 Dec**): with no bar, about half the table
   guests add a drink and the chef makes it; with a bar and a barman
   nothing changes. Server and page, a money rule. Plan and the
   proposed "done when" line: `docs/decisions/drinks-without-barman.md`,
   "Chosen: B". Not started. Live needs his separate OK.
6. [you: approve] Two small screen fixes seen on the way
   (`docs/decisions/tester-feedback.md`, "Seen on the way"): on a phone
   the bottom bar's Recipes button brings the sheet up as a bare title
   bar; on PC the Recipes dropdown jumps over the top bar half a second
   after opening (may be the test browser's size; check first). Done
   when: both open properly on a local run, phone and PC size.
7. [you: 3 minutes, a login] Change the `dunnin` password on live, then
   on staging: steps under "Waiting on Andreas". Passwords are in a
   server-only list on both since 27 Dec.
8. [you: approve] Tidy-up, page only: take out the "may be missing"
   casts now that server and page are both live (`ServerViews`,
   `adminDismissResetNote` and the holiday tables in
   `SpacetimeClient.ts`). Done when: `tsc`, `npm run test:page` and the
   build pass and the page still connects on a local run.

**Waiting on Andreas:**
- **Checks on live after the 12 Dec publish** (about 10 minutes, PC,
  https://cozy-bistro.com, press Ctrl+F5 first). "Log out" is safe
  again.
  1. Log in as `dunnin`. Expect: your restaurant and staff as you left
     them.
  2. Press "Log out", then log in again. Expect: the SAME restaurant
     (before the fix: a new empty one).
  3. Open a private window (Ctrl+Shift+N), sign up a test account.
     Expect: you pick a plot, the tutorial starts, a chef is there, the
     door is CLOSED until the tutorial's "first guest" step.
  4. In that private window: log the test account out and sign up a
     second test account. Expect: its own new restaurant and tutorial,
     not the first test account's game.
  5. In a test restaurant with no waiter: a red banner says why nothing
     happens; after its "Open Pantry" button the Pantry's tabs are not
     covered.
  6. Chat: from `dunnin` (normal window) send a private message to the
     test account (private window). Expect: both see it.
  Report: "όλα οκ", or the step number that looked wrong (a screenshot
  helps).
- **Christmas event (on since 15 Dec):** open cozy-bistro.com logged
  in. Expect a Christmas card and the winter street. Reply "φαίνεται"
  or "όχι".
- **Try the Christmas event on staging** (about 10 minutes, PC). While
  the real event is on (to 6 Jan) the street stays wintry, so the freeze
  at the switch and step 5 can only be tried after that:
  1. Open https://cozy-bistro.com/staging/cozy-bistro-3d/?env=staging
     and RELOAD it (Ctrl+F5), logged in as `dunnin`. Wait a minute:
     staff should start cooking.
  2. Dev tools → "⏹ Event test off", then "🎄 Event on 3 h". Does it
     freeze again? Expect: a Christmas card "0 / 200" and the winter
     street: drifted snow, light snow falling, snow on roofs, trees,
     lamps and fence, lights along your roofline and on the lamp posts,
     a decorated tree and a snowman in the garden, two wreaths by the
     sign. Look at it by day AND at night (a game day is 12 minutes).
     Good enough, or what is still poor?
  3. Let the restaurant serve a few guests. Expect: the number on the
     card goes up by one when a guest LEAVES after paying.
  4. Dev tools → "🔢 My guests → 195", serve 5 more. Expect: a banner,
     and Winter Lodge free to pick in Decor.
  5. Switch the event off in Dev tools and reload. Expect: normal
     street, Winter Lodge still yours.
  Report: "όλα οκ", or the step number that looked wrong.
- **Change the `dunnin` password** (live first, then the same on
  staging), to a long one used nowhere else:
  1. Private window, https://cozy-bistro.com: "Forgot?", username
     `dunnin`, any message, send.
  2. Normal window, logged in as `dunnin`: "Dev tools", the password
     request, type the new password, "Reset".
  3. "Log out", log in with the new one. Expect: the same restaurant.
  Change it too on any other site where the old one is used. The other
  accounts' passwords (`arnehuo`, `11111111111`, `matest1`) may have
  been seen before 27 Dec; nobody has told those players.
- **OK to edit the education project's copy of the gateway file?**
  (`Caddyfile`, only our `db.cozy-bistro.com` rule.) The live file has
  the 27 Dec block; until the copy has it, installing that copy would
  open the password leak again.
- **Drinks (B chosen): is the "done when" line right?** It is in
  `docs/decisions/drinks-without-barman.md`, "Chosen: B". Reply "ok"
  or what to change. And: should guests also order side dishes, so
  fries sell (yes/no)?
- Did the mail "🟠 Cozy Bistro: η βάση έπεσε και επανήλθε" arrive on
  30 Nov, about 12:05 Athens? (yes/no; the box logged it as sent.)
- Want a short second Discord call tied to the Christmas event? Say so
  and it is drafted for you to post.
- Other projects, his call: (a) the live `/opt/offsite-push.sh` is newer than
  its copies in the TakeaSeat repo (`server/offsite-push.sh`) and the
  education repo (`ops/offsite-push.sh`); neither copy has the webstudio and
  cozybistro lines, so installing a repo copy would drop them. (b) The
  education repo has three unpushed commits from the install (`fd35a37`
  Caddyfile + compose network, `b6d55e4` and `8c433c6` BOX.md); the live
  files already match them. (c) Docker on the shared box restarted on
  30 Nov 10:04 UTC; every site was away about a minute and came back by
  itself. Why was not looked into.
- Still open from earlier: the friend's iPhone black screen — next failed boot
  shows a real error screen; ask him to retry and screenshot it.

**Known problems:**
- A page open while the server is away for a few seconds (nightly backup
  03:30 UTC, a publish) can lose its saved key: one failed reconnect
  deletes it (`onConnectError` in `SpacetimeClient.ts`), so the player
  would have to log in again. Seen on staging 27 Dec on a logged-out
  page; for a logged-in one read in the code, not tried.
- Not checked on live since the publish: everything behind a login
  (Next #1). Checked there without a login: the page loads, connects
  and shows the login form.
- Not healed by the publish: an account that pressed "Log out" before
  it (it has a new empty restaurant), and a saved game the old page had
  already emptied and that was played on. None reported. Whether
  restaurant 4097 has its chef back is not checked.
- First visit on live, this PC, 12 Dec: login form after 4.4 s, longest
  pause 2.0 s (was 24–37 s); reload 1.5 s. Not checked on a phone or
  another PC.
- No drink is sold before tier 3, and a menu with a drink but no main
  course makes every guest wait 2 minutes and leave unpaid (found
  2 Dec, local run; Next #5). Side dishes never sell either.
- Plates: fixed and live (17 and 26 Dec). Not tried: glasses (needs a barman,
  tier 2), a restaurant bigger than 4 seats, a saved game that arrives
  more than 10 s after login (would get the starting stock).
- Event switch froze Andreas's screen 10–20 s on staging (29 Nov).
  Not reproduced locally (6 ms; 70 ms with the winter look). Open
  until he tries it again (Next #4).
- On PC the round tap badges (👋, 🥄, ♻, ⚡/🎂) draw over the top bar
  when a guest is under it (seen 23 Nov). Not fixed.
- Not tested: the nightly job's failure mail, and growth with real
  players. Nothing warns if the nightly backups stop (a skipped run
  sends no mail). Idea: a "newest backup is older than 36 h" alert.

## History
- 2026-12-27: Private password list LIVE (Andreas: "Publish it"). Before: clean `test:server` 123, `test:page` 164. `dunnin-staging`, then a backup by hand (`cozybistro-20261227-161230`, 43 MB), then `dunnin`, 16:12 UTC; only change in the plan: the new private table. `bootstrap_auth_secrets` on both: 2 and 4 moved, the private list equals the old hashes exactly, public fields empty, row counts unchanged, outsider refused, a wrong password refused. Both pages connect, login form shown. Tunnel on port 3120 (3100 was taken by prokirixeis-app). Not checked: a login with a right password on live.
- 2026-12-27: Gateway block LIVE (Andreas: "Put it live"), 16:05 UTC: `db.cozy-bistro.com` lets only v2/v3 connections through; on v1 the server handed plain login passwords to listeners. Tested first on this PC with the same Caddy 2.11.4 (leak shown with the old rules, gone with the new; 20 ways around it refused; `ways-in.mjs` 21 of 21 through it; the change and its undo rehearsed). After: v1 refused and v2/v3 accepted on `dunnin` and `dunnin-staging`, 14 addresses on the box answer as before, live and staging pages connect and show the login form. Not checked: a login on live. Undo: `/opt/edu-admin/Caddyfile.bak-20261227-160511`, then a reload. Why: `docs/decisions/public-passwords.md`, last section.
- 2026-12-27: Scrambled passwords moved to a server-only list (was Next #7, choice A; server only, NOT on staging or live). New private table `auth_secret`, one-time move `bootstrap_auth_secrets`, rules in `login_rules.rs` (5 new tests). `test:server` 123, `test:page` 164. Throwaway local server, old module with 3 accounts, new one on top: logins, reset, sign-up and log out work before and after the move; outsider, player and game admin cannot read the list. `/security-review`: no findings in the change. Real Edge: `ways-in.mjs` 21 of 21, `two-accounts.mjs relogin` keeps restaurant, chef and money. Not checked: staging, live, a real phone. Record: `docs/decisions/public-passwords.md`.
- 2026-12-26: Andreas sees the longer (3 s) washing on live.
- 2026-12-26: washing at a sink 1 s -> 3 s (`v2/spacetime/src/wash_rules.rs`, `test:server` 118; local server: one wash timed at 3.1 s, "washing up" shown). First staging publish refused (old login); after a fresh `spacetime login` published to `dunnin-staging` with no table changes. A wash was not watched on staging (test account logged out). LIVE the same day (his OK): backup by hand `cozybistro-20261226-143219` (47 MB), `dunnin` published with no table changes, no errors in its log.
- 2026-12-26: Andreas saw plates being washed on LIVE; also "LEAK 1" now and then (79 of 80). Cause: the page stopped counting a leaving guest's plate as "in use" before the server marked it dirty. Fix: "in use" is read from the server's guest rows (`game/dishStockRules.ts` `dishesHeldByGuests`, 2 new tests, `test:page` 164, `tsc`). Local server: total right in 172 of 172 samples; old counting wrong in 31 of them. Live the same day (`22a636f`, page only; live page loads, no console errors).
- 2026-12-17: PLATES FIX LIVE (Andreas: "Yes, go live", after Claude played staging itself: about 20 guests and 7 page refreshes on a throwaway account `plt_da4072`, total stayed 20, ended at 20/20 clean with 0 dirty, no console errors; the earlier local run was 22 visits). Server: clean rules-test build, `test:server` 115 pass, tunnel, `spacetime publish --server cozybox -p . dunnin --yes` (empty migration plan, data untouched; nightly backup runs on the box). Page: `git push origin main main:staging` with this commit. Commits `5590983`, `e41e65d`, `fe825d0`. Glasses not exercised.
- 2026-12-12: PLATES FIX built and put on STAGING (was Next #2; `5590983`, `e41e65d`, `fe825d0`). Five faults found and fixed; 22 guest visits on a local server with the total unchanged; `test:server` 115, `test:page` 162, `tsc`. Server published to `dunnin-staging` (empty migration plan), page by `git push origin main:staging` (deploy run 49017132098; staging `index-CQkZtLGt.js`, live still `index-CnIB_CfX.js`); the last commit, `fe825d0`, pushed to staging after it. Details: `docs/decisions/vanishing-plates.md`, "Built".
- 2026-12-12: LIVE PUBLISH (Andreas: "B, go live now", without his second staging try; was Next #1 and #2, and Next #7's publish). Before: `npm run test:server` 108 pass from a clean build (a stale test cache first showed 3 false failures), `npm run test:page` 153, tsc, `spacetime build`. Backup by hand on the box, `cozybistro-20261212-145722` (28 MB, 4 s down). Server to `dunnin-staging` first, then `dunnin`, 14:57 UTC: `auth_record` got `logged_out_identity`; new `holiday_progress`, `holiday_test`, `private_message`, `reset_note`, `feedback_note` and three views; live still has 3 accounts and 3 restaurants. `bootstrap_private_lists` run once on both: 0 moved, 0 deleted (the old lists were empty). Page: `61e82d9` merged into `main` (`43dfd16`), bindings regenerated (`82ff67c`), `git push origin main main:staging`; deploy run 48988711684 passed (the staging run was cancelled by it, as usual). Live serves `index-CnIB_CfX.js` (same name as the PowerShell build), staging `index-3jsPP0wI.js`; both contain `holiday_progress`, `my_private_messages`, `logged_out_identity`. In a browser on live, not logged in: connected, login form, no read error. `visitor.mjs` on live: login form at 4.4 s cold, 1.5 s warm. No error in the live server log after the publish. Not checked: anything behind a login; the event switching on (15 Dec). The push put 82 commits on the PUBLIC GitHub repository, among them the notes on the password weakness.
- 2026-12-09: "Forgot password" notes only for a name that has an account (Andreas: yes). Rule `NoteRefusal::NoSuchAccount` in `message_rules.rs`, 3 tests that fail without it; tried on a throwaway local server and on the real form ("No account with that name…"); the form no longer says "best guess". A player who forgot their NAME now reaches the admin by Discord or the feedback form. Not published, not pushed.
- 2026-12-09: Private messages (B, Next #7) built and tried on this PC (`2a35567` and the commit after): server-only lists `private_message`, `reset_note`, `feedback_note` with views; rules in `message_rules.rs` (27 tests) and `game/chatRules.ts` (15 tests), every rule shown to fail a test when taken out; trial on a throwaway local server (old module → new module → one-time step; five live connections; three browser windows and the admin panel on the real page); `/security-review`: no finding. Nothing published or pushed; bindings in the repo unchanged. Left: staging look, live.
- 2026-12-09: Andreas approved B's "done when" line for private messages, the limits on notes, and "chat only for logged-in players: yes" (Next #7, now `[auto]`). Nothing built yet.
- 2026-12-09: Private messages: Andreas chose B (server-only lists, each player gets only their own; Next #7). A proposed "done when" line, limits on notes and one yes/no (chat only for logged-in players) written into `docs/decisions/private-messages.md`, "Chosen: B"; they wait for his OK. Nothing built yet.
- 2026-12-09: Moved out of the live part to keep it short. The only live address is cozy-bistro.com. Fixed on STAGING, on LIVE with Next #2: leftover guests ate free (`6b10c28`; rare, needs an empty menu); visitors' pages try to fill the catalogs, "admin-only" console errors (`5b8b15e`). By design, tester-facing: litter no longer pays passively and unstaffed restaurants earn and spend nothing; expect "is this a bug?" feedback; the banner (`c43df82`) says why once it is live (Next #2).
- 2026-12-09: Prep done: options for "private messages and 'forgot password' notes are not private" (was Next #7; no product code, nothing sent to or asked of live or staging). Tried on a throwaway local server (2.3.0, removed afterwards): a private message and a "forgot password" note were read back in full by a request with no login; 40 notes in a row from one visitor were all accepted, and notes are never deleted. Tried with the real chat-window code: a third player gets a tab with someone else's private message (`ChatPanel.onIncoming` never checks the pair); the passwords page had said the page shows only one's own. The feedback inbox is a public list too. Three options in `docs/decisions/private-messages.md`; recommended B (server-only lists, each player gets only their own through a "view"). B's core was tried small: views work with our library 1.12.0 on host 2.3.0, a page listening with `subscribeToAllTables` gets its own message live and a third page gets nothing. Seen on the way: chat and notes need no account, so a logged-out banned player can still chat (read, not tried); 61 lists are public, three were looked at.
- 2026-12-08: Prep done: options for "every page can read the scrambled passwords" (was Next #6; no product code, nothing sent to live or staging). Read from the code: the account list is public, the page asks for every public list, one SHA-256 pass with a salt. Three options with cost, risk and undo in `docs/decisions/public-passwords.md`; recommended A (a server-only list for the scrambled passwords). Seen on the way: private chat messages and "forgot password" notes are public lists too (new Next #7, #8). Not checked: no try against live or staging.
- 2026-12-08: Moved out of "Known problems" to keep it short. Minor, by design: greet/stir/bus badges hide while visiting; the critic sweep averages about 1 an hour, so it is rarely seen live. Disk detail: 28 Nov 217 MB; live's log 86 MB in 9.5 days (0.4–0.5 MB per hour awake), about 35 minutes of play in ten days; the 28 Nov note had the live and staging folders swapped. Plates: Andreas saw on staging on 2 Dec plates bought, soon "37 / 54 (LEAK 17)". The event freeze is likely the same cause as the slow opening (not tested). Winter look, known limits: the player's own roof (seen only when zoomed far out) has no snow; the roofline lights sit at the top of the ground floor, also on taller restaurants (not looked at there). `cozybistro.gr` does not exist.
- 2026-12-03: The browser's saved game remembers whose it is (was Next #6, choice 2A; page only, `c63501a`, local `main`, NOT on staging or live). The page writes the account's name into the browser's copy of the saved game; at every way in, a game named for another account is dropped and the page loads anew once, then takes the account's own game from the server (a new account gets a plot and the tutorial). Meanwhile nothing is sent, written, mixed or removed. A game with no name goes to whoever logs in first. Tested: `npm run test:page` 138 pass (22 new; each guard taken out makes tests fail); local server and real Edge, `two-accounts.mjs`: Y sees its own chef, the chef stays on the server, Y's and X's saved games on the server stay, X logging in again gets its three staff, a new account gets the tutorial; `ways-in.mjs` 21 of 21. Not checked: live, staging, a phone, slots 2 and 3. Seen on the way, not looked into: the first account on a brand-new local database kept $10,000 after hiring a chef. Details: `docs/decisions/two-accounts-one-browser.md`, "2A, built and tried".
- 2026-12-03: "Log out" keeps the restaurant (was Next #6, choice 1A; server only, `b659ba1`, local `main`, NOT on staging or live). The account now keeps the key it logged out on, and a login moves the restaurant, plot, saved game and achievements from there. Rules in `v2/spacetime/src/login_rules.rs`, 22 new tests, `npm run test:server` 78 pass; with the remembered key taken out 6 fail. New refusal: while an account is logged out, no other account may log in or sign up on the key its restaurant sits on (a second tab; a reload fixes it). Local server, real Edge, `two-accounts.mjs relogin`: before, restaurant 1 → 2 → 3, chef gone, $10,000; after, restaurant 4 → 4 → 4 on the same browser and on a second one, chef and $9,920 kept, the server's saved game still has the chef. The new server published over the old database kept the existing account. `ways-in.mjs` 21 of 21. `/security-review`: no findings in the change; found on the way, there before: the public account table holds the scrambled passwords (new Next #7). Not checked: live, staging, a real second PC or phone; an account that logged out before the fix is not healed; the admin's delete and ban do not find a logged-out account's restaurant. Record: `docs/decisions/two-accounts-one-browser.md`, "1A, built and tried".
- 2026-12-03: Andreas approved the "done when" lines for 1A and 2A (Next #6 and #7, now `[auto]`). Nothing built yet.
- 2026-12-03: Andreas chose 1A and 2A for "Log out loses the restaurant" and "a second account in the same browser" (Next #6, #7). Proposed "done when" lines written into `docs/decisions/two-accounts-one-browser.md`; they wait for his OK. Nothing built yet.
- 2026-12-03: Leftovers of the saved-game fix done (was Next #6; page and test scripts only, `0c4255d`, not pushed). (a) Sign-up now keeps the account's name in the browser and the page asks the server first which account it is (`accountNameForSavedGame`, 4 new tests, `npm run test:page` 116 pass, type check clean): on a local server in real Edge the saved game was in the page 0.08 s after "Log in", and 0.01–0.02 s after the login reached the page in three `ways-in.mjs` runs (before 5–7 s). (c) `ways-in.mjs` waits for a loading screen that ended after the click and for the restaurant; 21 checks now; three runs in a row passed 21 of 21 with the PC at 33–43 %. Earlier runs the same night failed with the PC at 100 % from other work (a locked browser folder, a page standing still 6 s, a first picture that took over 60 s), none of them the old fault. (b) Tried with the new `two-accounts.mjs`, nothing changed: "Log out" followed by a login gives a new empty restaurant (server, since August), and a second account in the same browser gets the first one's staff and saved game; a new account in a used browser gets no tutorial. Two questions for Andreas: `docs/decisions/two-accounts-one-browser.md`. Not checked: live, a real second PC or phone. Record: `docs/decisions/loading-speed.md`, "The leftovers".
- 2026-12-03: Andreas approved the leftovers of the saved-game fix with their "done when" line (Next #6, now `[auto]`). Nothing built yet.
- 2026-12-03: The account's saved game is no longer overwritten by an empty one after a login (was Next #6; page only, `8a233fa`, not pushed). Measured first on the old page: a browser that had shown the login page held an empty game, the young account's saved game was never loaded, and 185 s after the login both copies on the server had no staff. Now, as rules in `v2/src/game/savedGameRules.ts` (27 tests): a logged-out page saves nothing, an empty game nobody played is not a saved game, and a page that holds only its empty start takes the account's saved game and never sends its own over it. Checked in real Edge on a local server: chef and both waiters shown, the server's saved game whole 185 s later and after a reload; `npm run test:page` 112 pass; `ways-in.mjs` (now 20 checks) passed 20 of 20 on its second run, the first run failed at its first step on a slow PC. Details: `docs/decisions/loading-speed.md`, "The saved game after such a login".
- 2026-12-03: Andreas approved the fix for "saved game overwritten by an empty one after a login" with its "done when" line (Next #6, now `[auto]`). Nothing built yet.
- 2026-12-02: Staff stay after a login from another browser or PC (was Next #6; page only, not pushed). Measured first on the old page: such a page holds an empty game until the account's saved game arrives 5.4 s after "Log in"; 0.6 s after the login its clean-up of leftover staff removed all three staff from the server, and when the saved game came nobody built the figures. A reload brought them back. Now a small rule (`v2/src/game/staffRosterRules.ts`, 19 new tests, 85 pass, type check clean): the clean-up waits while the page's list is empty and the server has staff; the saved game's figures are built and put at the server's places; the "Setting up" screen waits for them (up to 14 s, only while a saved game is on its way). `node ways-in.mjs`, now 17 checks, all pass on a local server with real Edge: after such a login chef and both waiters stand in place when the screen lifts (6.4 s after "Log in") and the server keeps all three, also 20 s later; new account, two reloads, reopen, phone size pass. NOT covered, found on the way and bigger: on a browser that has shown the login page before, a young account's saved game is never loaded and is overwritten by an empty one (new Next #6, waits for Andreas). Not checked: a real second PC or phone, a barman or errand helper, live. Record: `docs/decisions/loading-speed.md`, "Staff after a login from another browser". de82ccf
- 2026-12-02: Faster opening, step B built (was Next #6; page only, not pushed). The page no longer waits, frozen, for the graphics card: before each picture it checks that everything on screen is ready and otherwise skips the 3D picture for that frame (`v2/src/scene/ProgramGate.ts`); the programs are handed over 2 at a time, the people-model measuring and texture sending are spread over frames, the first picture is drawn in about twenty slices. A real loading screen with a bar; with the login form up it shrinks to a strip at the bottom (`v2/src/ui/LoadingCover.ts`). Rules in `v2/src/game/graphicsWarmupRules.ts`, 22 new tests, 66 pass, type check clean. Local copy, real Edge, empty profile, 6 runs: longest stretch without a new frame on a first visit 0.48–0.70 s (step A: 9–15 s), login form at 1.1–2.4 s, the 3D picture behind it at 8.2–8.7 s; reload: form 0.4–0.6 s, picture 2.3–2.4 s. Typing in the form while the bar moves works at PC and phone size (pictures taken). `node ways-in.mjs`: 15 checks pass. The "1 s" line is met in 6 of 6 runs, with a small margin: building the scene is one piece of script of 0.5–0.7 s, once 1.05 s on a busier PC. Rejected after measuring: all programs at once (3 s stop), the first picture in one frame (0.6–0.8 s, sometimes 3–4 s). Not checked: a real phone, another PC or graphics card, a browser without background building, live. New script `ops/loadtime/trace.mjs`. Record: `docs/decisions/loading-speed.md`, "Step B, built and measured". 5f35015
- 2026-12-02: Andreas approved the fix for "staff missing after a login from another browser or PC" with its "done when" line (Next #7, now `[auto]`). Nothing built yet.
- 2026-12-02: Faster opening, step A built (Next #6; page only, not pushed). New players start on Medium (a saved choice is kept); the login form, a new account's plot and the staff reveal wait for the server's first answer instead of 8, 6 and 6 s (the old clocks stay as the way out; rules in `v2/src/game/openingRules.ts`, 12 new tests, 45 pass, type check clean); the season-reset check lost a wait of up to 1.8 s (not in the plan, same kind); the first screen says the graphics are being prepared. Local copy, real Edge, empty profile: first visit, scene ready 9.1–15.3 s over 9 runs (before 24–37 s), login form on a reload 1.8–3.8 s (before 8.4–8.8), restaurant 0.3–1.1 s after "Create account" (before 15 s), logged-in reload 2.6–3.2 s (before 13–16 s), and a logged-in player no longer sees the login form flash by. New script `ops/loadtime/ways-in.mjs`, 15 checks pass: new account, two reloads and a reopen with the graphics memory emptied (every staff member at the server's place when the screen lifts, moved 0 in the next 3 s), old account from a new browser, phone size, first screen. NOT met as written: "within 13 s" held in 7 of 9 first visits (13.9 and 15.3 s in the other two, the PC was busy with other programs). Found on the way: staff missing after a login from another browser, on the old page too (Next #7). Not checked: a real phone, another PC, a slow line, a server that never answers (tests only), live. Record: `docs/decisions/loading-speed.md`, "Step A, built and measured". 6a34e4f
- 2026-12-02: Faster opening: Andreas chose "B, with A first" and approved the "done when" line. Now two approved steps, Next #6 (A) and #7 (B); recorded at the top of `docs/decisions/loading-speed.md`. Nothing built yet.
- 2026-12-02: Measured why the game opens slowly (Next #6 prep, no game code changed, nothing published or pushed). Real Edge on this PC (GTX 1050 Ti) against live, staging and a throwaway local server: a first visit sits frozen on "Loading…" for 24–37 s while the graphics card builds about 20 programs (the start quality High puts 65 lamp lights into each), and the page's code adds fixed waits of 8, 6 and 6 s; the downloads (19.5 MB) and the database (0.4 s) are not the cause. A reload shows the scene in 3–4 s; first visit on Medium 11.6 s, on Low 3.5 s. Not known: which case Andreas hit, other PCs, his own staging restaurant. Options A/B/C with B recommended (A first): `docs/decisions/loading-speed.md`; scripts to measure again: `ops/loadtime/`. 2a7a57a
- 2026-12-02: The chef comes back after any reload of an unfinished tutorial (Next #6, last piece; Andreas said yes the same day). Before, only while the doors were still closed, so a reload after the "first guest" step lost him for good and kept the warning banner silent. The choice on entering the restaurant (guide, chef or nothing) is now a small rule, `v2/src/game/tutorialEntryRules.ts`, with 5 new tests (33 pass), type check clean. Local in-memory server, three fresh accounts, PC size: unfinished with doors opened by hand = the chef back at step 3 of 50 after the reload, doors still open; skipped = no chef; finished = no chef. Not checked: phone size, a full play-through (the chef was moved to step 49 by script), a reload during a step that waits for a floor click, live. Page only, not pushed. Record and two pictures: `docs/decisions/new-restaurant-autoshop.md`, second question. 0c0d7f9
- 2026-12-02: New restaurants can cook from the start (Next #6, option A with doors closed), built in the page only. A new restaurant starts with Auto-shop ON and the doors CLOSED; the tutorial's "first guest" step opens them, Skip before it too; the Auto-shop step explains the switch with a Next button; the banner has two new lines ("Auto-shop is off", "No errand helper on shift") as a rule with 9 new tests (28 pass, 5 failed before the change); the award "Set It and Forget It" needs a helper; the false texts are gone. Also: the page sends its own door switch (it sent "open" at sign-up), and the chef comes back after a reload while the doors are still closed. Local server, three fresh accounts: tutorial followed = no guest in 94 server readings before the door step, first guest paid 89 s after the door opened, 8 served and 0 lost at the end; Skip = door open in the same second, a dish sold with the Pantry never opened; banner lines and both buttons seen at PC and phone size. Not checked: the whole tutorial at phone size, live. One clause of the "done when" line is not met as written (the chef's line comes before the payment) and waits on Andreas. Record and pictures: `docs/decisions/new-restaurant-autoshop.md`, "Built and checked". 2aabbed
- 2026-12-02: Looked into "a new restaurant cooks nothing until Auto-shop is on" (Next #6, no game code changed). Three fresh accounts on a throwaway local server: tutorial followed (Auto-shop is step 42 of 50; every guest before it walks out, rating ends at 1.2), tutorial skipped with chef, waiter and helper (guests leave after 2 minutes, banner silent, "First Plate" awarded anyway), and buying by hand (does not exist: the Pantry only sells). Live read-only: the one outside restaurant (4097) has Auto-shop off and an empty pantry. Options A/B/C in `docs/decisions/new-restaurant-autoshop.md`, A recommended.
- 2026-12-02: Drinks at tier 1: Andreas chose B (the chef makes drinks until there is a bar), not the recommended A. Plan and a proposed "done when" line written into `docs/decisions/drinks-without-barman.md` ("Chosen: B"); nothing built. He also started the Auto-shop look (Next #6) from its card.
- 2026-12-02: Looked into drinks without a barman (Next #4, no game code changed). On a throwaway local server a tier-1 restaurant with the tutorial menu took 18 guests: pasta, salad and fruit cup only, not one iced tea, not one fries. Reason: the server lets a guest order a drink only on a floor with a bar counter (tier 3) and a barman (tier 2). With the pasta taken off the menu every guest ordered iced tea "at the bar", was never served: 8 guests, no drink made, the first four gone after two minutes, banner silent. Three options and a list of six things seen on the way (the biggest: a new restaurant cooks nothing until Auto-shop is on) are in `docs/decisions/drinks-without-barman.md`; screenshots in `docs/decisions/drinks-shots/`.
- 2026-12-02: "Why is nothing happening" banner built (option A). The warning banner now also says "No waiter on shift", "No chef on shift" and "Your menu is empty", each line with its own button (Staff, Staff, Recipes); never before login or during the tutorial. The rule is a function with 19 tests (`npm run test:page`, new), build passes. Local run with a throwaway database: no banner in the tutorial, all three lines 2.5 s after Skip, each single line and its button, no banner when staffed with a menu, ✕ and phone size. Two unplanned changes: on PC the banner sits under the top bar, and it hides while Staff, Pantry or Recipes is open. Page only, NOT pushed: goes live with the next page push. Record: `docs/decisions/tester-feedback.md`, "Built, 2 Dec". c43df82
- 2026-12-02: First reading after the testers were told (read-only on live and the box). Feedback inbox empty, no new account since 23 Nov, no sign-up attempt since the 29 Nov post; the one outside player skipped the tutorial and left after 10 minutes without a guest. Disk 216 MB (3%), first real trim on 30 Nov. Corrected: the live log folder is `2000003`, live is awake about 19 h a day. Summary and options A/B/C: `docs/decisions/tester-feedback.md`.
- 2026-11-29: Leftover guests fixed (Next #2). A guest who sat down while the server could not build an order ate one dish, paid nothing and was not counted: the guest tick wrote its older copy of the row over the order saved a moment before. Now a small rule decides (`guest_tick_rules.rs`: never replace a saved order with an empty one). 7 new tests, 56 pass, 3 fail with the old behaviour. Local server: old code, 3 such guests left unpaid; new code, 3 such guests (recipe list emptied, then refilled) each ate both dishes, paid 2200 cents and were counted. Published to `dunnin-staging` 16:41:37 UTC with no data change; the staging restaurant was asleep, so no guest has run through it there yet. LIVE not touched. Found on the way: plates vanish (Known problems). 6b10c28
- 2026-11-29: Testers told the game is back. Andreas posted a SHORT Discord message himself (back at cozy-bistro.com, everyone starts from zero, sign up again, use 💬 Feedback), not the long draft; Patch 12/13 notes were not posted (he found the long version unimportant). The long draft stays in `docs/decisions/discord-back.md` for reference.
- 2026-11-29: Next #0 done. Box readings on 28 Nov: nightly backups 24–28 Nov all made, disk 3%; live database asleep between visits (see "Disk growth"). With Andreas's yes, the six install leftovers were deleted on 29 Nov; a listing shows them gone and the live fstab, offsite-push.sh and edu-admin Caddyfile/compose untouched, game container up. Old OneDrive folder: config lines removed, folder kept (Codex deny-delete rule).
- 2026-11-28: The PC's long PATH (9,295 characters, 67 dead build folders of "Humanity At War 2", which made `npm run build` fail with "'tsc' is not recognized") is solved: that project stopped .NET from adding folders (its `docs/SDK_PATH.md`), Windows' saved PATH is clean, and after Andreas restarted the Claude app a session's PATH is about 2,000 and cmd finds node and npm. Nothing in this project changed for it. 8726c25
- 2026-11-28: Guest wishes, tidy-up: the page reads the wish fields and the two reducers through the generated types (the "may be missing" types are gone). `tsc`, build and the 29 tests pass; pushed to both branches, both pages serve the new build and connect, no read error. Not seen: a wish in the live game after this change (needs a login). Found on the way: the "file names never match" note of 23 Nov was wrong, the cause was building in Git Bash (CLAUDE.md step 3 corrected again); and the PC's PATH problem (line above). 571386c
- 2026-11-27: Guest wishes CHECKED ON LIVE by Andreas (restaurant 1). A ⚡ wish that came by itself: tapped after 8 s, plate 22 s after the wish, +$10, "Guest wish ⚡🎂" in his Ledger screenshot. A 🎂 wish forced from Dev tools: tapped after 5 s, +$6 (server log and ledger table; it came after his screenshot). No error from the wish code in the module log. The feature is done.
- 2026-11-23: Backup key (moved here from "In progress" on 2 Dec). The first key was deleted before it was stored anywhere, so `cozybistro-20261122-215020` and `-20261123-063649` cannot be opened; they rotate out by themselves. New pair made, backup `-20261123-065155` restored on the PC with it (`dunnin`, restaurant 1, same signing keys). The private half is in Andreas's Bitwarden, entry `Cozy Bistro backup key (age)`; his stored copy was compared with the original before the PC file was deleted.
- 2026-11-23: Guest wishes PUBLISHED. Backup by the nightly job run by hand (2 s of downtime), server module to `dunnin-staging` then `dunnin` (four fields added with defaults, row counts of 13 tables the same before and after on both), bindings regenerated, page pushed to `main` + `staging` in one command one minute after the live publish, Pages run green. Both pages connect with the new build. Found on the way: the file name of the page built by GitHub does not match a local build's (CLAUDE.md deploy step 3 corrected); LIVE has a second account. Not done: a wish seen in the live game (Andreas). 98dd26f
- 2026-11-23: Guest wishes, the page: ⚡/🎂 badge with a countdown (one more `TapBadges` layer, hidden while visiting), "+$" pop, Ledger line, Help section, two admin buttons to force a wish. Build and 29 rule tests pass; on a local server both wishes paid on PC and phone size and one hurry promise was missed at 60 s. The page reads the new fields as "may be missing", so it is committed without the regenerated bindings. Not published, not pushed.
- 2026-11-23: Prep for the guest-requests build: the plan on one page (`docs/decisions/guest-requests.md`), with wishes, reward sizes taken from today's tip and goal numbers, limits, staffing rules and a "done when" line. No game code changed. Found on the way: the project has no automated tests at all; the hurry time limit could not be measured without a running local server. Andreas approved the plan the same day ("yes, as written").
- 2026-11-23: Prep for the next-feature pick: the four parked ideas compared on one page (`docs/decisions/next-feature.md`), recommendation C. No game code changed. The ideas' original wording was not on file; the page says so. Andreas picked C the same day.
- 2026-11-23: Drafted the Discord message "the game is back, from zero, and why" (`docs/decisions/discord-back.md`), nothing posted. Found on the way: the Patch 12 notes are over Discord's 2,000-character limit (post as two messages) and their "never reset / refund" line needs new wording after the restart.
- 2026-11-23: Staging is on the new server too: `dunnin` signed up there, `main` + `staging` pushed together, /staging/ seen connecting. Found on the way: Pages deploys a commit once, so `main` then `main:staging` at the same commit left staging on the old build (CLAUDE.md deploy step 5). e4d8b7e
- 2026-11-23: Backend INSTALLED on the shared Hetzner box and the site switched to it (`main` pushed 06:29 UTC, seen connecting in a browser). Image shipped, 8 GB capped data space (cap proven with a 64 MB test image), age backup key, Caddy block with four paths, both databases published, cron jobs, off-site line; the 12 other addresses on the box answered as before; security review found nothing. Found next morning: the scheduled nightly run lost its lock to the uptime check and skipped (fix f301d63, installed the same morning). 90b543b
- 2026-11-22: Andreas chose to self-host the backend (option A). Prepared and tested locally: `ops/backend/` (slim image, 8 GB capped data space, nightly prune + age backup, uptime check, Caddy block with 4 paths). The lab found and fixed two traps: signing keys outside the data folder, and pruning after a full-disk crash destroying the database.
- 2026-11-22: Moved out of OneDrive to `C:\Users\andre\Restaurant Game` (copy verified, builds + server compile + local start pass, pushed, old copy deleted). 4676c71, 44381f4
- 2026-11-22: State check — site up, backend DNS name gone (game down); recorded here, no code changed.
- 2026-08-12: Daily-goals click fix (persistent DOM, day-keyed claim latch, margin). 53850ce
- 2026-08-12: Top bar v3 per Andreas's spec (nav left stacked, labeled tile rows center, timers+bell right, floor tab below) + thinner. a31ec86, 57b7e6c
- 2026-08-12: Nothing floats on PC — Build/Recipes/Chat/Players are bar-anchored dropdowns; CommandDock tiles; mobile-boot race fixed. 3ea2879…a8bcb4c
- 2026-08-12: Unified TopStrip; bell/tray repositioning; RECIPE MENU rename + pulses + sidebar shortcuts. 1abf206…3d0a818
- 2026-08-12: Litter manual (+emoji decals) + staffing gates (no orders/cooking/shopping without the right staff; auto_shop_enabled server column). 0149af8
- 2026-08-12: Ledger "Recycling ♻" label (was "Furniture refund"). 24539a3
- 2026-08-12: Season-reset stamp ACCOUNT-scoped (silent multi-device wipes dead); all accounts backfilled at gen 8; dunnin's staff re-adopted 16398→16400. 773f317
- 2026-08-11: Beta hardening: 💬 feedback loop, admin event tests, Prep Counter, 🏆 champion plaque, server-side dish reservations. 61b0728
- 2026-08-11: Patches A–D: timer chips + 🔔 feed, greet/bus/stir taps, daily goals + regulars, critic sweep. 363cdc5
- 2026-08-11: Dishware leak audit fixes (6 root causes) + collect_clue exploit hardening. d009d81
- 2026-08-03 and earlier: demand model, cozy-bistro.com migration, wash escalation, clue hunt, OG image, boot watchdog — see git log.
