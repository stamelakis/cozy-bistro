# Why the game opens slowly, and what to do about it

Prep for STATUS "Make the game open faster". Measured 2 Dec 2026.
No game code was changed, nothing was published or pushed, and nothing
was written to the live or staging database (the pages were only opened
as a visitor who is not logged in).

**Chosen by Andreas on 2 Dec 2026: B, with A first.** The same reply
approved the "done when" line at the end of "Recommendation". Two
steps in STATUS "Next": step A (quick fixes, new players start on
Medium), then step B (loading screen, graphics built in the
background). **Step A is built (2 Dec 2026, page only, on local `main`,
not pushed): see "Step A, built and measured".** **Step B is built
too (same day, same state): see "Step B, built and measured".**
C is not chosen.

The question was: Faster opening: A, B or C? (the options are at the
end; recommended: **B**, done in two steps with A first.)

## The short answer

The download is not the problem and the database is not the problem.
**The time goes to the graphics card.** Before the game can draw its
first picture it has to build about 20 small programs for the graphics
card (one per kind of surface: walls, floor, furniture, people…). In
the game's default quality, **High**, every one of these programs
calculates **65 lamp lights at once**, which makes each program huge
(114,000 characters) and slow to build: **2 to 4 seconds each** on this
PC. They are built one after the other, and while that happens the page
is completely frozen on the plain line "Loading Cozy Bistro 3D…".

- **First visit in a browser** (or the first visit after the browser
  threw its graphics memory away): **24 to 37 seconds frozen**.
- **Later visits**: the browser remembers the built programs, and the
  same step takes **about 3 seconds**.

On top of that, the page has three fixed waits written into its code
(8 s, 6 s and 6 s). They are safety pauses from earlier bug fixes, and
they add up to 15 seconds of looking at nothing.

This fits what Andreas saw on staging ("it stuck quite a while until it
opened"). Which of the two cases he hit cannot be known afterwards; see
"What is not known".

## How it was measured

- **Browser:** the real Microsoft Edge on Andreas's PC (the same PC and
  browser he used), opened by a script with an empty throwaway profile,
  full-screen window (1912 x 956). Graphics card: NVIDIA GTX 1050 Ti.
  The built-in test browser was not used for timing: it runs pages in
  the background and its times are not reliable.
- **Live and staging:** opened as a visitor who is not logged in. The
  end point is "the login form is on screen".
- **After login:** live and staging cannot be logged into from a test
  browser, so this part was timed on a **local copy**: a throwaway
  server on this PC (in memory, deleted afterwards) and a copy of the
  page built from local `main`, with a fresh test account. Local times
  have no internet in them; everything else is the same code.
- "First visit" = empty browser profile. "Reload" = the same page
  loaded again in the same browser.
- The scripts are in `ops/loadtime/` (see "Measuring again").

## The numbers

Times are seconds from pressing Enter on the address.

### 1. Visitor, not logged in (live and staging, real internet)

| Step | Live, first visit | Staging, first visit | Live, reload | Staging, reload |
|---|---|---|---|---|
| Page arrives (2.7 KB) | 0.8 | 0.8 | 0.4 | 0.03 |
| Script arrives (0.5 MB sent, 1.9 MB unpacked) | 1.6 | about 1.6 | from memory | from memory |
| **Frozen on "Loading Cozy Bistro 3D…"** | **1.1 → 26.2** (25 s) | **1.2 → 30.4** (29 s) | 0.5 → 4.3 (3.8 s) | 0.2 → 3.3 (3.1 s) |
| 3D scene ready | 26.2 | 30.5 | 4.4 | 3.4 |
| Database: connected / first data | 26.4 / 26.6 (50 KB) | 31.2 / 31.4 (46 KB) | 5.1 / 5.3 | 4.4 / 4.6 |
| **Login form on screen** | **26.4** | **31.2** | **8.8** | **8.4** |
| A second freeze right after | 27.6 → 29.9 (2.3 s) | 35.5 → 38.5 (2.9 s) | 5.7 → 8.7 (3.0 s) | 0.5 s |

- A second first visit to live gave the same picture (frozen from 2 s
  until 28.4 s).
- The profiler shows where the 25 seconds go: 26.2 s inside one
  function of the 3D library, the one that waits for the graphics card
  to finish building a program.
- Staging: 20 programs built, 30.5 s of waiting in total; 16 of them
  before the first picture, 4 more just after the login form appears
  (the people models), which is the second freeze. While that second
  freeze runs the visitor cannot type in the login form.
- **On a reload the login form waits for a clock, not for the page:**
  the page is ready at 3.4–4.4 s and the server has answered by 5.3 s,
  but the form only appears at 8.4–8.8 s, because the code shows it 8
  seconds after start, no matter what.
- The database is quick: connecting takes 0.2 s and the first data
  another 0.2 s. It is not part of the problem.

### 2. What is downloaded on a first visit (live)

| What | Files | Size sent | When |
|---|---|---|---|
| Page + script | 2 (+4 small) | 0.5 MB | first 1.6 s |
| Login background picture (PNG) | 1 | 2.8 MB | from the start |
| Music (day and night) | 2 | 4.7 MB | after the freeze |
| People models | 11 | 10.6 MB | after the freeze, 3–7 s |
| Dish pictures | 2 | 0.5 MB | after the freeze |
| **Total** | | **about 19.5 MB** | |

On this PC's line all of it arrives within 3–7 seconds and most of it
after the login form is already there, so downloads are **not** what
Andreas waited for. On a slow line (say 10 Mbit) the 19.5 MB would take
about 16 seconds, mostly while the visitor is typing a name and
password.

### 3. After login (local copy, no internet in these times)

| Case | What happens | Time |
|---|---|---|
| **New player, first visit** | Frozen until the scene is ready | 0.5 → 32.4 |
| | Login form on screen | 32.5 |
| | Presses "Create account" (the script did this at 37.1) | |
| | **The empty room shows, nothing happens** | 8.7 s |
| | **"Setting up your restaurant…"** | 6.2 s |
| | Restaurant playable | 52.1, that is **15 s after the button** |
| **Same player reloads** (restaurant, no staff yet) | Scene ready | 3.1 and 3.5 |
| | "Setting up your restaurant…" stays until | **12.8 and 15.6** |
| **Same player, browser's graphics memory emptied** (what a browser or driver update does) | Frozen until | 24.6 |
| | **The login form shows for 3.4 s although he is logged in** | 24.7 → 28.1 |
| | "Setting up your restaurant…" | 28.1 → 34.3 |
| **Close Edge, open it again** (visitor) | Scene ready | 5.3 and 4.3 (graphics memory survived) |

First visits on the local copy, five runs: scene ready at 24.6, 26.5,
32.4, 34.0 and 37.4 s. The freeze is the same with and without the
internet, which confirms it is the PC's graphics work.

The three fixed waits, as written in the code (`v2/src/game/Engine.ts`):

1. **8 s before the login form shows** (`installAuthGate`, "8s patience
   window"). The code waits 8 seconds to see whether the visitor turns
   out to be logged in, even after the server has already answered.
2. **6 s before a new account gets its plot** (`afterAuth`, `GRACE_MS =
   6000`). The code waits in case this is an old player whose
   restaurant is still arriving. A brand-new account always pays it.
3. **Up to 6 s on "Setting up your restaurant…"** (`revealWhenHydrated`).
   The code waits for the staff to arrive from the server so they are
   not seen walking in from the door. A restaurant with no staff (every
   new player) always waits the full 6 seconds. A restaurant with staff
   (Andreas's) waits less; how much was not measured.

There is also a short one: up to 1.8 s checking for a season reset
after login (`maybeSeasonReset`).

### 4. The same page in the three quality settings (local copy)

The quality setting decides how many lamp lights every graphics program
has to calculate. A new player starts on **High**.

| Quality | Lamp lights | Size of one program | First visit: scene ready | Reload: scene ready |
|---|---|---|---|---|
| **High** (today's start setting) | 65 | 114,000 characters | **24.6 – 37.4 s** | 3.1 – 3.5 s |
| **Medium** | 37 | 95,000 | **11.6 s** | 1.7 s |
| **Low** | 5 | 74,000 | **3.5 s** | 0.9 s |

Building one of the big programs: High 1.6–4.1 s (0.25–0.37 s when
remembered), Medium 0.65–1.2 s (0.10–0.15 s), Low 0.11–0.36 s (0.03 s).

The code already says so itself (`v2/src/game/GraphicsQuality.ts`):
"HIGH IS HEAVY… froze weak GPUs (the GTX 1050 Ti) for minutes… That's
the player's call", and a clean install starts on High. Phones are
already limited to 15 lights by the same file; PCs are not.

## What is not known

- **Which case Andreas hit on 2 Dec.** If his Edge had not built these
  programs before (first time in Edge, or Edge or the graphics driver
  had updated since, or the new winter look added programs), he waited
  25–35 s on the frozen line. If Edge remembered them, about 4 s plus
  the "Setting up" screen. Both fit "stuck quite a while"; the first
  fits better.
- **How often a browser forgets.** Browsers are documented to throw
  this memory away when they or the graphics driver update (Edge
  updates itself every few weeks). Here only two things were tested:
  closing and reopening Edge keeps it (4–5 s), deleting it brings the
  long freeze back.
- **Other PCs.** A stronger graphics card will be faster, an office
  laptop probably slower. Only this PC was measured. Phones were not
  measured (they use fewer lights).
- **Andreas's own staging restaurant** (bigger, with staff) could not
  be timed: the test browser cannot log in there.
- **The 10–20 s freeze of 29 Nov** when he switched the Christmas event
  on (never reproduced) is very likely the same thing: the snow and
  decorations need new programs, built once at 2–4 s each, then
  remembered. Not tested.
- Two stalls were seen once and not explained: 3.5 s on one logged-in
  reload, and 5 s on one Low reload.
- Background building (option B) is supported by this browser, but how
  much total time it saves was not measured: it needs the code change.

## The options

Each option includes the one before it, so the answer is one letter.

### A. Quick fixes (small: about one session)

**What it is.** Three small changes, no new screens:

1. **New players start on Medium instead of High.** High stays in the
   settings for anyone who wants it, and a player who already chose a
   quality keeps it.
2. **Remove the three fixed waits.** Show the login form as soon as
   the server says "not logged in" (not after 8 s). Give a new account
   its plot straight away (not after 6 s). Do not wait for staff in a
   restaurant that has none.
3. **Honest text on the first screen**, e.g. "Preparing the graphics,
   the first time takes a little longer", so a frozen page does not
   look broken.

**What the player gets.** First visit on a PC like this one: frozen
for about 11 s instead of 24–37 s. Later visits: the login form after
about 4 s instead of 8–9 s. A new account: in the restaurant about 2 s
after "Create account" instead of 15 s. Reload of a restaurant without
staff: about 6 s sooner.

**What it costs or risks.** On Medium at most 24 of your own lamps and
6 street lamps throw light at the same time, instead of 40 and 16; all
lamps still glow, the nearest ones light the room. On a normal PC
screen nothing else changes. This reverses an earlier choice (High as
the start setting), which is why it is Andreas's call. Players who
never touched the setting, Andreas included, also move to Medium until
they pick High. The waits were put there to fix real bugs (an old
player stranded on "pick a building", staff seen walking in from the
door), so each one is replaced by "wait until the server has answered"
rather than deleted, and those bugs are re-checked.
The page still freezes for about 11 s on a first visit.

**Can it be undone?** Yes. The start setting is one word in one file;
the waits are one commit.

### B. A plus "no more frozen page" (medium: one or two sessions more)

**What it is.** The graphics programs are built in the background
while a real loading screen is shown, with a moving bar, and the login
form is already usable on top of it. The 3D picture is shown when it
is ready. The game looks exactly the same afterwards.

**What the player gets.** The page never looks dead. A visitor can
type name and password while the graphics are prepared, so most of the
wait disappears into something they have to do anyway. The total time
until the 3D shows is probably shorter too, because the graphics card
can then build several programs at once, but that number is not known
until it is built and measured (first step of the work).

**What it costs or risks.** It changes the order in which the page
starts up, which is the part of the code that has broken most often
(the "Setting up" screen, the login gate). It needs testing on PC and
phone, logged in and logged out, new account and old account. No
visual change, no server change, no data change.

**Can it be undone?** Yes, one commit on the page; nothing on the
server.

### C. B plus lighter lamps (large: two to four sessions more)

**What it is.** Change how lamp light is calculated so that it no
longer makes every graphics program huge: fewer real lights even on
High, the rest drawn as a cheap glow.

**What the player gets.** High becomes about as quick to open as
Medium or Low today (3–12 s first visit on this PC), and the game also
runs smoother on weak PCs while playing.

**What it costs or risks.** The restaurant looks different at night;
this is a design change that needs Andreas's eye on screenshots before
and after. Most work, most risk of "it looked better before".

**Can it be undone?** Yes, but it is the most work to undo.

### Recommendation: B, in two steps

Do A first as its own step and measure again: it is small, it takes
the first visit from about half a minute to about 11 seconds and
removes 6–13 seconds of pure waiting for everyone. Then do the
background building from B, because 11 seconds on a frozen line is
still where a new tester gives up, and with B they are typing their
name during that time. C only if, after A and B, opening on weaker PCs
is still too slow; A already gives most of what C would.

If Andreas wants A **without** the Medium change, say so: the waits go
but the first visit stays at about half a minute until B is built.

"Done when" (approved by Andreas with his choice, 2 Dec 2026):
on the local copy in Edge with an empty profile, the same scripts show
(A) scene ready within 13 s on a first visit, login form within 5 s on
a reload, restaurant within 4 s after "Create account"; (B) no freeze
longer than 1 s before the login form, which is usable while the bar
moves; and a new account, an old account, a logged-out visitor and a
phone-size window all still get in, with the staff not seen walking in
from the door.

## Step A, built and measured (2 Dec 2026)

Page only (`v2/index.html`, `v2/src/game/GraphicsQuality.ts`,
`v2/src/game/Engine.ts`, new `v2/src/game/openingRules.ts`). No server
change. On local `main`, not pushed: it goes live with the next page
push (STATUS, the live publish).

**What changed**

1. A player who never chose a quality starts on **Medium**
   (`START_QUALITY`). A saved choice (Low, Medium or High) is kept.
2. The three fixed waits now wait for **the server's answer**, which is
   the moment the first full copy of the database has arrived
   (`SpacetimeClient.isReady()`):
   - login form: shown as soon as that copy says "this browser is not
     logged in"; a logged-in player goes straight in and never sees the
     form;
   - a new account's plot: given as soon as that copy shows the account
     has no restaurant;
   - staff: the "Setting up" screen lifts when the page has built its
     own staff figures and put them at the server's places, or at once
     when the server says the restaurant has no staff.
   The old 8 s, 6 s and 6 s are still there, only as the way out when
   the server never answers. They are counted in running time, so a
   frozen page does not use them up. The rules are small functions with
   12 tests (`v2/tests/openingRules.test.mjs`, in `npm run test:page`).
3. The first screen says "Loading Cozy Bistro 3D…" and under it
   "Preparing the graphics. The first time takes a little longer."
4. Not in the plan, same kind: the check for a pending season reset
   waited up to 1.8 s at every login for a row that is usually not
   there. It now also stops when the server's first copy is in.

**Measured** (local copy, real Edge, empty profile, this PC with the
GTX 1050 Ti; before = the numbers further up)

| | Before | Now |
|---|---|---|
| First visit, scene ready | 24–37 s | 9.1–15.3 s over 9 runs, 7 of them within 13 s (13.9 and 15.3 s were the other two) |
| First visit, login form | 8–9 s after the scene | 0.2–0.9 s after the scene |
| Reload, login form | 8.4–8.8 s | 1.8–3.8 s over 8 runs |
| "Create account" → in the restaurant | 15 s | 0.3–1.1 s over 7 sign-ups |
| Logged-in player, reload | 12.8 and 15.6 s | 2.6–3.2 s |
| Logged-in player, graphics memory emptied | 3.4 s of login form flashing by | no login form; in at 11.0–14.3 s |

The first visit is not always within the 13 s of the "done when" line:
the time is the graphics card building its programs, and it grows when
the PC is busy (during the 15.3 s run other programs held the processor
at about 80%; each graphics program took 1.2–1.6 s instead of
0.8–1.3 s). Step B is what takes this wait off the screen.

**The four ways in** (`node ways-in.mjs`, 15 checks, all passed in the
last two runs; the first run failed on mistakes in the script itself)

- New account: in the restaurant, own plot, no "pick a building".
- Old account, same browser: after two reloads and after a reopen with
  the graphics memory emptied, the same restaurant and the same three
  staff, no login form, no "pick a building". At the moment the
  "Setting up" screen lifted, every staff member stood at the server's
  place and moved 0 in the next 3 s (positions read every 50 ms).
- Old account, brand-new browser: logs in to its own restaurant, no
  second plot is claimed. **But its staff are missing on that visit**
  (3 runs): they are in the Staff list, yet no figure stands in the
  restaurant and the server has no staff any more, still so 20 s
  later. **The page from before step A does the same** (one run, an
  account with one waiter: no figure and no server row 20 s after the
  login), so this is older than step A and not part of it. The cause,
  read from the code: right after such a login the page still holds an
  empty game, removes the server's staff as "not in my list" (once per
  visit, `Engine.ts`, "purging ghost staff_actor"), and only then
  loads the saved game, without building the figures. A reload on that
  browser should bring them back (the saved game is then in the
  browser); not checked. Listed in STATUS as its own item. **Fixed
  later the same day: see "Staff after a login from another browser".**
- Phone-size window (390×844, touch): login form shown, new account in
  the restaurant, no errors.
- Logged-out visitor: the timings above.

**Not checked:** a real phone, another PC, a slow internet line (the
local copy has none), a restaurant with a barman or an errand helper,
a server that never answers (the fallback clocks are covered by tests
only), live.

## Step B, built and measured (2 Dec 2026)

Page only (`v2/index.html`, `v2/src/main.ts`, `v2/src/game/Engine.ts`,
new `v2/src/scene/ProgramGate.ts`, `v2/src/ui/LoadingCover.ts`,
`v2/src/game/graphicsWarmupRules.ts`). No server change. On local
`main`, not pushed: it goes live with the next page push (STATUS, the
live publish).

**What changed**

1. The page no longer waits, frozen, for the graphics card. Right
   before every picture it asks "is everything on screen ready?"
   (`ProgramGate.mayDraw`). If not, it skips the 3D picture for that
   frame; everything else keeps running (loading bar, login form, the
   connection to the server). The graphics card builds its programs in
   the background.
2. The programs are handed over **2 at a time** (1 on a small
   processor, never more than 3). All at once was tried first and still
   stopped the page for about 3 s: the browser builds them on the same
   few workers it needs to draw the page itself.
3. Three smaller jobs that used to happen inside the first picture are
   spread over the frames before it: measuring the people models
   (0.6 s for 11 models), sending textures to the graphics card, and
   asking each finished program for its inputs.
4. The first picture itself is drawn in about twenty slices, one kind
   of object per frame. In one go, the graphics driver stopped the
   browser's drawing for 0.6–0.8 s, in some runs 3–4 s.
5. A real loading screen: the title, a bar that follows the programs
   built and never moves back, and the line "Preparing the graphics.
   The first time takes a little longer." When the login form (or the
   "pick a building" screen) is up, the loading screen shrinks to a
   slim strip at the bottom that lets clicks through. It goes when the
   first picture is on screen.
6. The way out: if no program finishes for 30 s of running time (a
   driver that hangs), the page draws the old way and writes a warning
   to the console. The rules are small functions with 22 tests
   (`v2/tests/graphicsWarmupRules.test.mjs`; `npm run test:page`: 66
   pass).

**Measured** (local copy, real Edge, empty profile, this PC with the
GTX 1050 Ti, 6 runs of the final build; "step A" = the table above)

| | Step A | Now |
|---|---|---|
| First visit, longest stretch without a new frame | 9–15 s (the whole wait) | 0.48–0.70 s |
| First visit, time the page waited for the graphics card | 9–15 s | 0.02–0.22 s in total |
| First visit, login form | 9.3–16 s | 1.1–2.4 s |
| First visit, 3D picture behind the form | 9.1–15.3 s | 8.2–8.7 s |
| Reload, login form | 1.8–3.8 s | 0.40–0.58 s |
| Reload, 3D picture | 3–4 s (measured before step A) | 2.25–2.39 s |
| Logged-in player, reload, restaurant shown | 2.6–3.2 s | 2.5 s (2 reloads) |
| Logged-in player, graphics memory emptied | 11.0–14.3 s | 6.5 s (1 run) |

Typing into the login form while the bar moved: 6 keys arrived in
24 ms at PC size and 63 ms at phone size (real key events, pictures
taken of both).

**The "done when" line.** "No freeze longer than 1 s before the login
form, which is usable while the bar moves": met in all 6 runs of the
final build (longest 0.70 s). The margin is not large. What is left is
one piece of script, building the 3D scene, 0.5–0.7 s here; in an
earlier series of 5 runs, with the PC busier, it took 1.05 s once.
Cutting it into pieces means restructuring how the game starts
(`Engine`'s constructor); not done.

**The four ways in** (`node ways-in.mjs`, 15 checks, all passed on the
final build): new account in its own restaurant; two reloads and a
reopen with the graphics memory emptied (same restaurant, same three
staff at the server's places when the screen lifts, moved 0 in the
next 3 s, no login form); the old account from a brand-new browser
gets its own restaurant; phone-size visitor sees the form and a new
phone-size account gets in; the first screen says what is happening.
The staff missing after a login from a new browser is unchanged (its
own item in STATUS; the script reports it as INFO). Fixed later the
same day: see "Staff after a login from another browser".

**Tried and rejected, both measured**

- three.js's own `compileAsync` once at start (or one `compile` of the
  whole scene): every program in flight at the same time, about 3 s
  without a new frame; and the people models and furniture arrive
  seconds later and froze the page again in the middle of typing.
- Drawing the first picture in one frame once everything is built:
  0.6–0.8 s stop in the graphics process (browser trace), in 3 of
  about 14 runs 3–4 s. With slices: 0 of 11 runs. The long stops were
  never caught in a trace, so their cause is an inference.

**Not checked:** a real phone; another PC or graphics card; a browser
that cannot build programs in the background (the gate then changes
nothing: the page waits as before step B); live. Some of the gaps
right after the page starts come from the test browser's empty profile
(trace: the browser's own first-run work), so a normal browser may do
better; not measured.

**Known and left as it is**

- Big arrivals after the first picture (the restaurant's furniture
  after a login) are held back until built, then drawn in one frame,
  not in slices.
- A change that makes three.js rebuild every lit program (zooming far
  out switches the shadows; a different number of lamps) is held back
  like any other, with the old picture standing still meanwhile; not
  measured.
- `WorldScene.precompileShaders` (hidden floors, after entering the
  game) still uses `compileAsync`. With the gate it usually finds
  everything built.
- The first big texture costs about 0.34 s of script time when it is
  sent to the graphics card (three.js converts its colours).

## Staff after a login from another browser (fixed 2 Dec 2026)

Page only, on local `main`, not pushed. The item: a player logs in
from another browser or PC; the restaurant opens, but no staff figure
stands in it and the server has no staff any more.

**What happened, measured on the page from before the fix** (local
server, real Edge, an account with a chef and two waiters, times after
pressing "Log in"):

- 0.2 s: the page knows its restaurant. It still holds an EMPTY game.
- 0.3 s: the server's staff places are applied, to nobody ("3 cloud
  rows skipped — local actor not found"), and that step never runs
  again.
- 0.6 s: the clean-up of leftover staff compares the server's three
  staff with the page's empty list and removes all three from the
  server ("purging ghost staff_actor", three times).
- 5.4 s: the account's saved game arrives and is put into the running
  page. The Staff list fills. Nobody builds the figures.
- 20 s later: three names in the Staff list, no figure, no staff on
  the server. A reload on that browser brought all three back (figures
  and server rows): the saved game is then in the browser from the
  start. So the damage lasted until the next reload.

The 5 s are a wait in the page: it prefers the save stored under the
account's name, and an account that only ever signed up has none (see
"Seen on the way"), so it takes the other save after 5 s.

**The fix** (`v2/src/game/staffRosterRules.ts`, 19 tests in
`v2/tests/staffRosterRules.test.mjs`): one idea, "the server has staff
and the page's list is empty" means the page does not hold the
account's game yet.

1. The clean-up removes nobody while that is so, and runs once the
   list has someone on it. Real leftovers are still removed.
2. When the saved game is put into the running page, the page builds
   the figures for its staff list and puts them at the server's
   places (`Engine.buildStaffFiguresForLoadedGame`).
3. The "Setting up your restaurant…" screen waits for those figures:
   up to 14 s instead of 6 s, and only while a saved game is really on
   its way after a login.

**Rejected:** deciding by "this browser had no saved game when the
page started". A logged-out page saves its empty game when it is
closed, so a browser that has shown the login page before does not
count as new.

**Checked** (local server, real Edge, `de82ccf`)

- `npm run test:page`: 85 pass (19 new), type check clean.
- `node ways-in.mjs`: now 17 checks, all passed. The other-browser
  case is two real checks instead of a note:
  - staff in place when the screen lifts: chef and both waiters stood
    at the server's places and moved 0 in the next 3 s. Saved game in
    6.1 s after "Log in", figures 0.1 s later, screen lifted 6.4 s
    after "Log in". A second run outside the script: saved game at
    6.7 s, screen lifted at 7.2 s, same three staff on the server 20 s
    later and after a reload. Picture:
    `loading-shots/staff-after-login-new-browser.jpg`.
  - the server still has the staff: the same three rows at once and
    20 s later, nobody removed.
  - new account, two reloads, the reopen with the graphics memory
    emptied, phone size and the first screen pass as before.
- The first run of the fix failed one check: the screen lifted 0.25 s
  BEFORE the first figure stood (the 6 s limit ran out; the staff were
  safe on the server and appeared right after). That is why point 3
  exists.

**What the fix does NOT cover: a browser that has shown the login
page before** (one run, same build, an account with a chef and two
waiters). Open the game logged out, reload or close it, come back and
log in:

- The logged-out page saved its EMPTY game into the browser when it
  was left (4,237 characters, no staff). So the page that logs in does
  not count as new, and for a young restaurant (before day 10, tier 1)
  the account's saved game is then **never loaded**: empty Staff list,
  no figures, "Wages/day $0", also after a reload. The "Setting up"
  screen stayed 14 s. Picture:
  `loading-shots/no-staff-browser-that-showed-login-before.jpg`.
- Within two minutes the empty game was saved to the server over the
  account's saved game (both copies, `account_save` and `player_save`:
  no staff in them any more).
- With the fix the three staff stay on the server (before it, the
  clean-up removed them here too). The first browser still holds the
  real game and saves it again when it is opened.

This is a second fault with its own cause (which saved game wins after
a login) and it changes saved data, so it was not touched on 2 Dec.
**Andreas approved the fix on 3 Dec: see "The saved game after such a
login" below.**

### The saved game after such a login (fixed 3 Dec 2026)

Page only, on local `main`, not pushed.

**Measured once more on the page from before this fix** (local server,
real Edge, `node login-elsewhere.mjs before <address> shell`, an
account with a chef and two waiters):

- The logged-out page left its empty game in the browser: 4,237
  characters, no staff, game clock at 0 s.
- Right after the login: empty Staff list. The server's saved game
  still had the three staff.
- 185 s after the login: empty Staff list, and **both copies of the
  server's saved game without staff**. The empty game went to the
  server right after the opening dialogs were closed ("Skip" opens the
  doors, and opening the doors saves). By then the browser's copy had
  65 s on its clock, so it no longer looked like a game nobody played.
- After a reload: still empty.

**The cause**, three things together:

1. A logged-out page saved its empty game when it was left: into the
   browser, and to the server under the visitor's nameless identity.
2. "Is this browser new?" was answered by "there is no saved game in
   it", so point 1 made every browser that had shown the login page
   look used.
3. A used browser takes the account's saved game only when that is big
   (day 10 or tier 2). For a young restaurant the page's own game wins
   and is sent to the server.

**The fix** (`v2/src/game/savedGameRules.ts`, 27 tests in
`v2/tests/savedGameRules.test.mjs`):

1. **A logged-out page saves nothing**, neither into the browser nor to
   the server. Nothing is lost: the game clock does not run while the
   login page is up.
2. **An empty game nobody played does not count as a saved game**:
   clock at 0, day 1, no extension, no staff, guide not started, no
   ratings, no history. This also covers browsers in which the old
   page already left its empty game (one test reads the real file such
   a page wrote, `v2/tests/fixtures/logged-out-page-save.json`).
3. **A page that still holds only its empty start** takes the
   account's saved game whatever its size. Until it has, it writes
   nothing into the browser, and when it is asked to save to the
   server it takes the account's saved game instead of sending its
   own. Before the server's first answer it sends nothing. When the
   account has no saved game (a new account), the page's game is the
   account's first one and is sent as before.
4. A browser with a real game keeps it, by the old rule (it gives way
   only when it is a day-1 game and the account's is day 10 or tier 2).

**Rejected:** keeping "no saved game in the browser = new browser"
(the cause). Checking only at the moment of sending whether the game
looks empty: a minute after the login its clock has run (the 65 s
above), so the page remembers instead that it started empty and has
neither taken a saved game nor sent its own. A guard on the server:
this item is page only; the server's own guard protects big saved
games only.

**Checked** (local server, real Edge, the fixed build)

- `npm run test:page`: 112 pass (27 new), type check clean. The tests
  cover the fault itself, a browser with a real game, a new account, a
  reload, a logged-out page, a server that has not answered yet and a
  saved game on the server that cannot be read.
- `node login-elsewhere.mjs after-old <address> shell
  ../../v2/tests/fixtures/logged-out-page-save.json`: the logged-out
  page left **nothing** in the browser; the old page's empty game was
  then put in by hand. After the login: chef and both waiters on the
  Staff list and standing (saved game taken 7.9 s after "Log in",
  screen lifted at 8.3 s). 20 s later, 185 s after the login (dialogs
  closed with "Skip", as in the failing run) and after a reload: three
  staff on the page, three on the server, and **the server's saved
  game has the same three in both copies**. Picture:
  `loading-shots/staff-browser-that-showed-login-before-fixed.jpg`.
- `node login-elsewhere.mjs after-new <address>` (a browser that never
  opened the game, as on 2 Dec): saved game taken 7.0 s after "Log
  in", all three staff on the page and the server, saved game whole.
- `node ways-in.mjs`: now 20 checks, three of them new ("B2": a
  logged-out page leaves nothing in the browser; a login on a browser
  that holds the old page's empty game shows the three staff standing;
  the server's saved game still has them after the page saved).
  **Two runs: the first failed 10 of 20, the second passed all 20.**
  - Second run: new account in 4.7 s, other browser's screen lifted
    6.7 s after "Log in", the B2 browser's 5.6 s after, phone 6.7 s.
  - First run: its very first step looked for the new restaurant
    before it existed (the script waits for "the last loading screen
    ended more than 4 s ago", and here the FIRST screen had ended 5.3 s
    before the click on "Create account"). So the chef was hired into
    nothing, the account had two staff instead of three, and every
    check that counts three failed. The checks that do not count them
    passed. The page was right even then: both waiters stood in the
    other browser and in the B2 browser, nobody was removed, and the
    saved game held both in both copies. In that run the page's own
    5 s wait for the saved game took 15.7 s (its quarter-second timers
    ran three times slower), which points at a busy PC, not at the
    rule. Why the PC was slow is not known. The script's first wait is
    left as it is (listed as a follow-up).

**Not covered**

- A browser the old page damaged further: an empty game whose clock
  has run (someone logged in there on the old page and saw the empty
  restaurant) counts as a real game and stays. The same for an account
  whose saved game on the server was already replaced by an empty one.
  Nobody has reported this; on live only two accounts exist.
- If taking the account's saved game fails halfway, the page saves
  nothing to the server for that visit (the safe side). Not seen.
- Logging out and into a DIFFERENT account in the same browser: tried
  on 3 Dec, it goes wrong, and so does "Log out" by itself
  (`two-accounts-one-browser.md`). Not changed, waits on Andreas.
- Live: the fix is on local `main` and goes live with the next push
  (STATUS, Next #2).

**Seen on the way** (the first is fixed, see "The leftovers" below)

- Signing up never stored the account's name in the browser; only
  "Log in" did. An account that never logged in by hand therefore had
  no save under its name on the server, and a first login elsewhere
  waited 5 s for the other save. That is the 5–6 s between "Log in" and
  the restaurant above.
- Not looked at: a saved game that replaces a staff list that is not
  empty.

**Not checked:** a real second PC or phone (two Edge profiles on this
PC stood in for it), a restaurant with a barman or an errand helper,
staff in the middle of a job at the moment of the login, a slow line,
live.

### The leftovers (3 Dec 2026)

Page and test scripts only, on local `main`, not pushed.

**(a) The 5 s wait after a first login elsewhere is gone.**

- Cause: the page looks up and sends the account's saved game under
  the name it kept in the browser, and only "Log in" kept it. A browser
  that only ever signed up sent the saved game under its key alone, so
  the next browser waited the full 5 s for the copy under the name
  before it took the other one.
- Change: sign-up keeps the name too, and the page asks the server
  first which account this browser is logged in to; the name in the
  browser is the second choice (`accountNameForSavedGame` in
  `v2/src/game/savedGameRules.ts`, 4 new tests). So a browser that
  signed up on the old page also starts sending the saved game under
  the name the next time it saves.
- Measured (local server, real Edge): the saved game was in the page
  **0.08 s after "Log in"** (`login-elsewhere.mjs`, with the PC at
  100 %). In three `ways-in.mjs` runs: 0.01, 0.01 and 0.02 s after the
  login reached the page; 0.55, 0.51 and 0.18 s after the click.
  Before: 5–7 s. The "Setting up" screen lifted 4.1, 3.5 and 3.5 s
  after the click (before 6.4–8.3 s); in the browser that had shown
  the login page before, 2.0, 2.5 and 2.3 s. The server holds the
  three staff in both copies of the saved game.
- `npm run test:page`: 116 pass, type check clean.
- Not covered: an account made on the old page whose first browser has
  not opened the game since still has no copy under its name, so its
  first login elsewhere waits 5 s once more.

**(c) `ways-in.mjs` no longer looks for the new restaurant too early.**

- Its wait after "Create account" now asks for a loading screen that
  ended AFTER the click and for the page to know its restaurant (the
  old wait was true at once when the first screen had ended more than
  4 s before the click). `login-elsewhere.mjs` got the same wait.
- New check, 21 in all: the saved game is in the page within 2 s of
  the login. It counts from the moment the login reaches the page;
  the time from the click is printed next to it.
- A browser folder that Edge still holds when a script ends is tried
  again at the very end instead of stopping the run; a missing page no
  longer crashes the report.
- **Three runs in a row passed 21 of 21** (PC at 33–43 %; new account
  in 9.7, 3.8 and 3.7 s).
- Earlier the same night, with the PC at 100 % from other work, runs
  failed for other reasons, in this order: one run stopped at the
  locked browser folder (then fixed); then pass, fail, pass (the fail:
  the page stood still for 6 s between the click and the login, the
  saved game came 12 ms after the login; the check then counted from
  the click, now from the login); then pass, fail, pass (the fail:
  the first picture had not come 60 s after "Create account"). None of
  them was the old "looked too early" fault. A PC that busy still
  fails the script; the page stands still for seconds there.

**(b) Two accounts in one browser: tried, goes wrong, not changed.**
See `two-accounts-one-browser.md`. In short: "Log out" followed by a
login gives the account a new empty restaurant (a server fault since
August), and a second account that logs in on the same browser gets
the first account's staff and saved game. Both wait on Andreas.

## Not in any option (small, for later)

- The login background is a 2.8 MB PNG; as a JPG or WebP it would be
  about a tenth. Matters only on slow lines.
- The music (4.7 MB) and all 11 people models (10.6 MB) are fetched at
  start. They could wait until they are needed.
- The page asks the server for every table of every player. Today that
  is 50 KB; it grows with the number of players. A visitor on staging
  who is not logged in also receives about 11 KB every second of other
  restaurants' movements.
- A logged-in player can see the login form for a few seconds when the
  page start is slow (case 3 above). Option A's first change fixes it.

## Measuring again

Scripts in `ops/loadtime/` (Node, no installs; they open Edge with a
throwaway profile in `ops/loadtime/edge-profile-*`, deleted at the end,
and write to `ops/loadtime/out/`, which is not in git):

- `node visitor.mjs <label> <address> [seconds]`: visitor, first visit
  then reload. Safe on live and staging (read-only).
- `node restart.mjs <label> <address>`: first visit, then close and
  reopen Edge twice.
- `node quality.mjs <low|medium|high> <address>`: first visit and
  reload with that quality.
- `node player.mjs <label> <address>`: sign-up, reload, and reload with
  the graphics memory emptied. **Local copy only**: it creates a test
  account.
- `node profile.mjs <label> <address> <seconds>`: one load with the
  profiler on.
- `node ways-in.mjs <label> <test address> <address>`: the four ways
  in and the staff check (new account with three staff, two reloads,
  reopen with the graphics memory emptied, the same account from a new
  browser with its staff in place and still on the server 20 s later,
  the same from a browser that showed the login page before, with the
  server's saved game still whole after the page saved, the saved game
  in the page within 2 s of the login, a phone-size
  sign-up, a picture of the first screen). Prints
  PASS/FAIL per check, 21 in all. **Local copy only**: it creates two test
  accounts. The test address must serve a build that exposes the game
  to the script: the same build command with
  `$env:NODE_ENV='development'` and `--mode development`, in a second
  temp folder on a second port (e.g. 5191).
- `node login-elsewhere.mjs <label> <test address> [shell [saved-game
  file]]`: one account with three staff, then a login from a second
  browser; prints how long after "Log in" the saved game was in the
  page, and the staff on the page, on the server and in the
  server's saved game at once, 20 s later and after a reload. With
  `shell` the second browser shows the login page first and the saved
  game is read again 3 minutes after the login (about 6 minutes in
  all). **Local copy only**, same test address as `ways-in.mjs`.
- `node two-accounts.mjs <label> <test address> [relogin]`: one
  browser used by two accounts one after the other, a new account made
  in that browser, and one account that logs out and in again (with
  `relogin` only that last part). Prints the facts at every step and
  judges nothing (`two-accounts-one-browser.md`). **Local copy only**:
  it creates up to four test accounts; same test address.
- `node trace.mjs <label> <address> <seconds> [min ms]`: one load with
  the browser's own trace on. Lists every piece of work longer than
  the minimum (300 ms) with its process and thread: for a stop that
  the profiler only shows as "(program)", such as the graphics process.
- `node summary.mjs out/<file>.json …`: prints the times.
- One Edge script at a time (they share one control port). On a PC
  that is already at 100 % the scripts fail on their own time limits.
- Local copy: start the throwaway server and publish as in
  `new-restaurant-autoshop.md` ("Test notes for the next local run"),
  build the page from PowerShell with `$env:CB_BASE='/'`,
  `$env:CB_HOST='ws://127.0.0.1:3000'` and
  `npx vite build --outDir <a temp folder>`, then
  `node serve.mjs <that folder> 5190`.
