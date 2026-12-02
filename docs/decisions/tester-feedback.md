# Tester feedback, first reading (2 Dec 2026)

Status: DECIDED and BUILT. **Andreas chose A on 2 Dec 2026** (the banner
only). It is built and committed on local `main` (not pushed; it goes
live with the next page push), see "Built, 2 Dec" at the end.
Everything in the reading below was read on 2 Dec 2026, 09:55–10:05 UTC,
with SELECT and by reading logs. Nothing was changed, published or sent.

## Short version

- **There is no tester feedback.** The feedback inbox on live is empty.
- **No tester has signed up.** Testers were told on 29 Nov (the short
  Discord post). Since then: no new account, not even an attempt.
- **One outside person ever played**, on 23 Nov, for 10 minutes. They
  skipped the tutorial, hired nobody, never saw a guest served, and left.
- **Disk is fine**: 216 MB of 8 GB (3%), the same as on 28 Nov. The
  nightly job removed old log pieces for the first time on 30 Nov.
- So the tweaks below rest on one real player, not on tester opinions.
  For the command bar and the manual litter there is no evidence at all,
  and no change is proposed there.

## What was read

### Feedback
`feedback` (the table behind Dev tools → 💬 FEEDBACK INBOX): **0 rows**.
Also empty: guestbook, restaurant reviews, visits to other restaurants,
friendships. Chat is empty too, but chat messages are cleaned up by a
timer, so that says little.

### Accounts and play
| Account | Signed up (UTC) | What they did |
|---|---|---|
| `dunnin` (Andreas, admin) | 22 Nov 21:43 | Four short visits: 22 Nov (setup), 27 Nov 16:52–16:58, 29 Nov 14:23–14:29, 30 Nov 22:33. Game day 21, $5,830. |
| `11111111111` (not known who) | 23 Nov 09:50 | Played 09:51–10:01, never came back. Details below. |

No other account exists. The server log holds every sign-up and every
failed login: the last sign-up line is 23 Nov, and since 29 Nov there is
no sign-up attempt and no failed login by anyone.

**The one outside player, step by step** (restaurant 4097):
1. First username was refused ("Username must be 3-20 characters"), the
   second try `11111111111` worked.
2. The tutorial is marked finished, but they own 4 pieces of furniture,
   no staff and an empty menu. A full tutorial run needs at least 11
   pieces, 3 hires and 5 dishes. So they pressed **Skip**.
3. They spent $360 in three purchases, and wrote one chat message (it
   has expired, so it cannot be read).
4. Nine minutes with $9,640 untouched and **0 guests served**. The last
   save is 10:01:03. They did not return.

Why nothing happened for them: since the staffing rules, a restaurant
with no waiter takes no orders and one with no chef cooks nothing. That
is intended. But the only place the game says so is inside the Staff
panel ("Nobody hired yet — guests will sit and wait forever"). On the
main screen nothing explains the empty room. The top warning banner
covers "no clean plates" and "ingredient ran out", not "no waiter", "no
chef" or "empty menu" (`v2/src/ui/ServiceAlertBanner.ts`).

**Visitors without an account.** Every browser that opens the page gets
a row, account or not. Live has 30 such rows: one is the admin tool on
the PC, three are Andreas's browsers, one is the outside player. The
other 25 never made an account. They include Claude's own checks and
most likely Andreas's other devices; they cannot be told apart. From
29 Nov, the day of the Discord post, there were 7 (29 Nov 08:46 and
13:45, 30 Nov 16:38 and 19:49, 1 Dec 05:29 and 09:29, 2 Dec 07:32).
None pressed Sign up.

What a returning tester sees: a card that says "Welcome back, Chef —
log in to start cooking", opened on the **Log in** tab. Nothing on it
says that old accounts are gone (`v2/src/ui/LoginModal.ts`).

### Disk, 2 Dec 09:57 UTC
- Data space: **216 MB used of 7,964 MB (3%)**. On 28 Nov: 217 MB.
- **First real trim**: the nightly job of 30 Nov says "removed 4 old log
  piece(s)" (staging's database). The database was up again 2 s later
  and every night since has a backup (25–29 MB, 7 kept, newest 2 Dec).
- Live's log: 86 MB in 9.5 days, about **9 MB a day**. That is 0.4–0.5 MB
  for every hour the database is awake. With one visitor connected and
  nobody playing it wrote about 0.1 MB an hour (a 2-minute sample).
- At this rate the 8 GB space would last for years even without the
  trim. **Growth with real players is still not measured**, because
  nobody played: about 35 minutes of play in total in ten days.

**Correction to the 28 Nov note.** It said live "slept most of the
week". That was wrong: it had the two log folders swapped. Folder
`2000003` is live and `2000001` is staging (seen today: only `2000003`
is written while live is in use, and its log lines match
`spacetime logs dunnin`). Live is awake about 19 hours a day: any
browser that opens the page wakes it and it stays awake until the 03:32
restart. `STATUS.md` now says so.

### Found on the way
- **30 Nov 10:04 UTC: Docker on the shared box restarted** (the box
  itself has been up since 11 Oct). Every site was unreachable for about
  a minute. The game's check restarted the database at 10:05:01, it
  answered again at 10:05:21, and the mail "🟠 Cozy Bistro: η βάση έπεσε
  και επανήλθε" is logged as sent at 10:05:23. Nobody was connected.
  This is the first real proof of the uptime check and its mail. Why
  Docker restarted was not looked into (it is the box, not this game).
- Live has **no dishware rows at all** for Andreas's restaurant
  (`dishware_pool` is empty). That fits the known "plates vanish"
  problem (the fix is already on the list); not looked into further.
- The live log still shows "Recipe catalog changes are admin-only"
  errors from visitors' pages (24 since 29 Nov). Known, harmless, and
  fixed by the page that goes live with the Christmas event.

## The three options

### A — a banner that says why nothing is happening (recommended)
**What it is.** When your restaurant is open and it has no chef, no
waiter, or no dish on the menu, the warning banner at the top of the
screen says so in one line, with a button that opens the right panel:
"No waiter on shift: guests can't order. → Staff", "No chef: nothing
gets cooked. → Staff", "Your menu is empty. → Recipes". It is the same
banner that already warns about plates, it can be closed, and it stays
hidden while the tutorial is running.

**What it means for players.** A player who skips the tutorial, or who
fires or rests their only waiter, is told at once what is missing. Today
they watch an empty room. This is also the "is this a bug?" reaction
that `STATUS.md` already expects from testers about the staffing rules.

**Cost and risk.** Small: the page only, mostly one file, with a test of
the rule and a look on screen. No server change, nothing to migrate. It
would go live with the next page push (after the Christmas publish).
Risk: a banner that nags. That is why it gets the same short delay and
the same close button as the plates warning.

**Can it be undone?** Yes, by removing it. Nothing is stored.

### B — A, plus one line on the login card for returning testers
**What it is.** Everything in A. And on the login card one extra line:
"The game restarted from zero in November. Old accounts are gone: tap
Sign up, your old username is free." For a browser with no saved login
the card opens on **Sign up** instead of **Log in**.

**What it means for players.** A tester who comes back from Discord
with their old username in mind is told what to do before they try to
log in. New players land directly on the right tab.

**Cost and risk.** Also page only and small. The evidence is thinner
than for A: nobody was seen failing to log in, they simply did not try.
The line goes stale, so it should come out after a month or two (a
reminder would go into `STATUS.md`).

**Can it be undone?** Yes.

### C — change nothing now
**What it is.** No change. Read the inbox and the accounts again in a
week, and decide when real testers have spoken.

**What it means for players.** The next person who skips the tutorial
meets the same silent room. No risk of fixing the wrong thing.

**Cost and risk.** No work. The risk is that the first ten minutes
decide whether a tester stays, and those are exactly where the only
outside player was lost.

### Recommendation: A
It answers the one thing that was really seen, it is the smallest
change, and it also covers the staffing-rules confusion that was
expected anyway. B's extra line is cheap and can be added on your word,
but it is a guess. For the command bar and the litter: wait for a
tester to say something.

## Not a game tweak, but the real gap
The game cannot fix testers who do not open it. Three days after the
post nobody has signed up. A natural second call is the Christmas event
(planned live by 12 Dec, on from 15 Dec): "snow, a winter street, serve
200 guests and keep the Winter Lodge theme". Say the word and a short
text is drafted for you to post yourself. Nothing is sent without you.

## To read again
About a week after the next Discord post: the same three readings
(`feedback`, `auth_record` without the password column, and
`df -m /opt/cozy-bistro/data`). The live log folder is
`/opt/cozy-bistro/data/replicas/2000003`.

## Built, 2 Dec (option A)

Page only: no server change, nothing published, nothing pushed.

**What the player sees.** A red banner under the top bar, about 2.5 s
after the problem starts:
- "No waiter on shift — guests can't order." → button **Open Staff**
  (the Waiter hire button pulses)
- "No chef on shift — nothing gets cooked." → **Open Staff** (Chef)
- "Your menu is empty — guests have nothing to order." → **Open Recipes**

One problem: the line, a one-line tip and its button. Several: a short
list, every line with its own button (before, the banner had one button
for all lines). ✕ hides it until the set of problems changes.

**When it stays away.** Before login, during the tutorial (also while
the first-visit guide is up), with the doors CLOSED (staffing and menu
lines only), and while Staff, Pantry or Recipes is open, so it never
covers the panel its own button opened.

**The rule** is `v2/src/ui/serviceAlertRules.ts`, a function with no
screen code, tested by `npm run test:page` in `v2/` (19 tests, plain
node). It follows the server's staffing rules (`has_active_role`): a
benched member does not count; a bar-only room run by a barman is not
told to hire a waiter; a drinks-only menu with a barman is not told to
hire a chef.

**Two things changed that were not in the plan**, both found on screen:
1. On PC the banner now sits just under the top bar. At its old fixed
   place it covered the bar's Recipes and Staff buttons. This moves the
   plates and ingredient warnings too. The phone layout is unchanged.
2. The banner steps aside while Staff, Pantry or Recipes is open.

**Checked on a local run** (throwaway database in memory, test account,
PC size 1600x900 and phone size; pictures in `banner-shots/`):
- Tutorial running, no staff, no menu: no banner.
- Tutorial skipped: all three lines 2.5 s later.
- Only the waiter missing / only the chef missing / only the menu empty:
  that one line; its button opened Staff / Staff / Recipes.
- Chef + waiter + 2 dishes: no banner, also after a reload (it never
  appeared in 30 s).
- ✕ hid it; firing the waiter brought it back with the new set.
- Phone: banner fits the width; Open Recipes brings the sheet up open.
- No errors in the browser console.

**Not checked on screen:** the bar cases (they need tier 2; tests only),
and the old plates / ingredient lines with their new per-line buttons
(tests only; their texts and targets are unchanged).

**Seen on the way, not changed:**
- An empty menu can only happen to a NEW restaurant: the game refuses to
  remove the last dish. So the menu line is for the player who skips the
  tutorial, exactly the case of 23 Nov.
- On a phone, the bottom bar's own Recipes button brings the sheet up as
  a bare title bar that must be tapped again (`ensureExpanded` in
  `MobileUI.ts` clicks the header, not the title). The banner's button
  opens it properly.
- At 1600x900 the Recipes dropdown jumps to the very top of the screen
  about half a second after opening and covers the top bar. Same from
  the bar's own Recipes button. It may be the test browser's size.
- Every drink is made "at the bar" on the page, so a tier-1 restaurant
  (no barman yet) may never serve the drink the tutorial asks the player
  to add. Not looked into.

## Andreas on staging, 2 Dec (PC, Edge)

He opened staging to try the Christmas event and reported three things
before reaching the event itself:

1. **The game took long to open** ("it stuck quite a while"). How long
   and on which screen is not known yet. Measured the same day: the
   page's one script is 1.9 MB, 0.5 MB as sent, and downloads in under a
   second, so the download is not the cause. Not looked into further;
   prep item in STATUS ("why the game opens slowly").
2. **The red plates line covered the Pantry's tabs** after he pressed
   its "Open Pantry" button, until it went away by itself. Already
   fixed in `c43df82` (the banner steps aside while Staff, Pantry or
   Recipes is open), but that commit is on local `main` only: staging
   and live still have the old banner until the page push in Next #2.
3. **Plates still leak:** he bought plates, and soon after the Dishware
   card read "37 clean, 0 dirty, 0 washing, 0 in use = 37 / 54
   (LEAK 17)". This is the known "plates vanish after use" (Next #3,
   `vanishing-plates.md`), not a new fault.

Seen in his picture, not looked into: the Pantry lists every ingredient
(Truffle, Caviar…) with stock 8 at stock size 5, "483 / 310", and
"Waiting for first auto-shop..." under an Auto-shop that is ON.
