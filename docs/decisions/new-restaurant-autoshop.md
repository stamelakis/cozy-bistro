# A new restaurant cooks nothing until Auto-shop is on (2 Dec 2026)

Status: DECIDED, not built. **Andreas chose A on 2 Dec 2026, with the
doors closed while the tutorial is building** (both as recommended),
and approved the "done when" line under "Chosen: A, doors closed" the
same day. Live needs his separate OK.
This was a look, not a fix. No game code was changed, nothing was
published or pushed. Live and staging were only read (SELECT). The runs
below were on a throwaway local server on this PC, 2 Dec 2026,
11:18–11:43 UTC, with the page from local `main`.

## Short version

- **Yes, it is real, and live does the same.** A brand-new restaurant
  cannot cook a single dish until the player switches Auto-shop on in
  the Pantry. Nothing on screen says so.
- **There is no way to buy ingredients by hand.** The Pantry has Sell
  buttons only. "Auto-shop OFF — restock manually" (sidebar) and "every
  restock is a manual chore" (tutorial) describe something that does not
  exist. So "Auto-shop off" is not a play style, it is a kitchen that
  cannot work.
- **A player who follows the tutorial** is told "THERE! A customer! Your
  crew takes it from here" while every guest so far has walked out
  unserved and the rating has dropped from 3.0 to 1.0. The tutorial
  reaches the Auto-shop switch at step 42 of 50, about two and a half
  minutes after the menu is set, even when clicking through fast. Guests
  walk out after two minutes.
- **A player who skips the tutorial** and hires a chef, a waiter and an
  errand helper sees guests sit, wait two minutes and leave, forever.
  The warning banner stays silent. The game hands out the "First Plate —
  Serve your first customer" award (+$20) although nothing was cooked.
- Switching Auto-shop on fixes it in about 3 seconds, both times.

## What a new player sees: three cases

Each case: a fresh account on an empty local server, PC window
1280x800, tier 1, one table with 4 chairs, stove, counter, fridge, sink,
one chef, one waiter, one errand helper. The server was recorded every
10 seconds (Auto-shop flag, cash, pantry rows, guests, kitchen tickets).

### Case 1: the tutorial followed to the end

| Time (UTC) | What happened |
|---|---|
| 11:19:43 | Restaurant created. The server's Auto-shop is ON for a moment, then the page switches it OFF. Server pantry: 0 rows. Page shows "Pantry stock 248 / 310". |
| 11:22–11:24 | Building, as the chef says. Guests already come in: guests 1 and 2 sit, nobody takes their order, they leave. |
| 11:25:50 | Menu set (the tutorial's five dishes). Guests 3–6 get their orders and leave within 13 seconds: "kitchen can't serve". Rating 3.0 → 1.0. |
| right after | The chef: "THERE! A customer!… they cook, serve and clean on their own." The screen: SERVED 4, LOST 4, rating 1.0. `autoshop-shots/1-…jpg` |
| 11:26–11:28 | The chef tours Manage, Weather, Economy, Upgrades, Pantry. Guests 7–10 sit with 73–138 second clocks, the kitchen is idle, the banner is silent (it never talks during the tutorial). `2-…jpg`, `3-…jpg` |
| 11:28:18 | Step 42 of 50: "See AUTO-SHOP: OFF? Tap it ON." Done. |
| 11:28:21 | First dish cooking, 3 seconds later. Guests 7–10 had waited 100–117 seconds: they were 3 to 20 seconds from walking out. All four ate and paid $23. `4-…jpg` |
| 11:31:43 | Tutorial finished. SERVED 11, LOST 4, **rating 1.2 of 5**, cash $8,221. |

So a careful new player, doing exactly what the chef says, ends the
tutorial with a rating of 1.2. I clicked "Next" about every 6 seconds;
someone who reads the chef's lines loses guests 7–10 as well.

One slip of mine, for honesty: my helper script hired 4 chefs, 4
waiters and 4 errand helpers by mistake; I fired 3 of each before the
menu was set (server checked: one of each, all active). It changes the
cash figure by the hire costs, nothing else.

### Case 2: the tutorial skipped, staff hired

| Time (UTC) | What happened |
|---|---|
| 11:34:49 | Restaurant created; the server's Auto-shop is OFF within the same second. |
| 11:35:23 | "Skip" pressed. The new banner shows its three lines at once: no waiter, no chef, empty menu. Good. `6-…jpg` |
| 11:38:03–17 | Errand helper, waiter, chef hired, once each. The helper's hire card says: "Shops for groceries when the pantry runs low, so recipes never stall." |
| 11:38:44 | Menu: grilled cheese, fruit cup. From here on the banner says **nothing**. |
| 11:40:04–24 | Guests 24–27 leave unserved after two minutes. `7-…jpg` |
| 11:41:01 | Screen: SERVED 4, LOST 4, rating 1.0, daily goal "Serve guests 4/7", and the award "First Plate — Serve your first customer. +$20". `8-…jpg` Server: no dish was ever made, cash from sales $0, pantry 0 rows. |

Over both runs the server wrote "restock failed" 4,172 times and sent
12 guests away with "kitchen can't serve" or "timed out".

Screenshots are in `docs/decisions/autoshop-shots/`, named by number.

### Case 3: buying ingredients by hand with Auto-shop off

It cannot be done. The Pantry lists 62 ingredients, each "4 in stock",
with one button per row: Sell. No Buy, no Restock, on either tab
(Dishware has Buy, for plates and glasses only). `9-…jpg`

- The "4 in stock" and "Inventory value: $1,424" are numbers the page
  made up for itself; the server has none of it.
- Pressing "Sell 4 · +$60" on Truffle: the row drops to 0, the
  inventory value falls to $1,304, the cash does not move (page and
  server). The player "sells" stock for nothing.
- 11:42:06 Auto-shop switched on in the same panel → cooking within
  seconds; 3 of the 4 waiting guests were fed. Then at SERVED 7 the
  daily goal "Serve guests" completed (+$40 ready to claim), 4 of the 7
  being guests who had walked out.

## Why it happens

1. The server creates a restaurant with Auto-shop ON
   (`restaurants.rs:76`). The page starts a new restaurant with it OFF
   (`Game.ts:182`) and sends its own value to the server on first load
   (`Engine.ts`, the one-time sync). So the server's flag is OFF a
   second after sign-up. The page default was turned OFF on 17 Jul 2026
   (commit `b4fcfeb`, "no free awards"), so the tutorial could teach
   the switch and the "Enable Auto-shop" award would not be free.
2. The server's pantry starts empty, and it only buys when Auto-shop is
   on AND an errand helper is on shift (the staffing gate, on purpose).
3. The page gives itself 4 of every ingredient (`seedPantryIfEmpty`) and
   never tells the server; that is the "248 / 310".
4. The banner's only ingredient line looks at the page's made-up stock,
   so it stays quiet. It has no line for "Auto-shop is off".
5. No ticket for 120 seconds → the server sends the guest home, rating 1.

## Is live the same? Yes

Read-only on 2 Dec, 11:33 UTC, through the tunnel (SELECT only):

| Database | Restaurant | Auto-shop | Pantry rows |
|---|---|---|---|
| LIVE | 1 (dunnin) | on | 62 |
| LIVE | **4097 (the one outside player, 23 Nov)** | **off** | **0** |
| STAGING | 1 (dunnin) | on | 62 |

Restaurant 4097 is in exactly the state of my test accounts. That
player made three purchases in the first 90 seconds ($220, $110, $30),
hired nobody, set no menu, and never came back, so they left before
this wall could hit them. The live page has the same three pieces of
code (`origin/main`), so every new account gets this.

## Options

In every option the banner gets the missing line, because existing
accounts can have Auto-shop off too (4097 does): when the kitchen
cannot get ingredients it says so, with a button to the Pantry
("Auto-shop is off — nobody buys ingredients, nothing can be cooked",
or "No errand helper on shift…"). And the two false texts ("restock
manually", "manual chore") are corrected.

### A. Auto-shop starts ON for a new restaurant (recommended)

- **What it is:** the page starts with the same value as the server: ON.
  The tutorial's step changes from "tap it ON" to "this is Auto-shop;
  it is on, your helper buys what runs low; you can switch it off
  here". The "Enable Auto-shop" award is earned when an errand helper
  is hired with Auto-shop on, so it is still not free at sign-up.
- **For the player:** hire a chef, a waiter and a helper, set a menu,
  and the first guest eats. No hidden switch. Without a helper the
  kitchen still stands still (the staffing gate stays), but the banner
  now says why.
- **Cost:** small, page only: one default, one tutorial line, one award
  rule, the banner line with its tests. No server publish, no database
  change.
- **Risk:** low. The helper spends the player's cash on its own from the
  first minute (about $110 in the first minute in my run), which is
  what every existing restaurant already does. Existing accounts keep
  whatever they have saved.
- **Undo:** easy, it is one default.

### B. Auto-shop stays OFF, the tutorial teaches it earlier

- **What it is:** the tutorial's Pantry steps move up, to right after
  "hire an errand helper" and before the menu and the first guest. The
  player still flips the switch and gets the award for doing it.
- **For the player:** tutorial followers are fine. Anyone who skips still
  starts with a kitchen that cannot cook, and depends on reading the
  banner.
- **Cost:** medium. The tutorial is 50 steps that depend on each other
  and remember where the player stopped; moving a block of three is
  fiddly and needs a full run-through on PC and phone.
- **Risk:** medium: a tutorial that jams is worse than today. And "off"
  remains a state with no use, since nothing can be bought by hand.
- **Undo:** easy (page only).

### C. Make "by hand" real: a Buy button in the Pantry

- **What it is:** each ingredient gets a Buy button (and one "buy what
  my menu needs"), paid from the cash, done by the server. Then
  "Auto-shop OFF — restock manually" becomes true.
- **For the player:** a real choice: shop by hand and save the helper's
  wage, or automate. But a new player still has to find the Pantry and
  buy before the first guest, so it needs A or B on top.
- **Cost:** large. A new money rule on the server (with tests), a
  publish, new bindings, new page. Several sessions.
- **Risk:** it is money logic; and 62 ingredients bought by hand is the
  chore nobody enjoys.
- **Undo:** harder (server and page).

Rejected without asking: giving every new restaurant real starter stock.
It only moves the wall a few minutes later, and with the Sell buttons
it is about $700 of free cash.

### Recommendation: A

"Off" cannot work in this game as it is, so nobody should start there.
A removes the trap for both kinds of new player with the smallest
change, needs no server publish, and matches what the server and every
existing restaurant already do. C can still come later as its own
feature if you want hand-shopping.

Proposed "done when" for A: `npm run test:page` has tests for the new
banner lines (Auto-shop off, no helper, both fine) that fail without
the change; on a local server a fresh account that follows the tutorial
serves its first guest before the chef says "THERE! A customer!", and a
fresh account that skips and hires three staff serves a guest without
opening the Pantry; with Auto-shop switched off by hand the banner says
so. Live needs your separate OK (it rides with the next page push).

### Second question (yes/no): doors closed while building?

Even with A, guests walk in the moment four chairs stand, while the
tutorial is still on "place a stove" and nobody is hired; in case 1
that cost two guests and half the rating before the menu existed.
"Yes" = a new restaurant starts CLOSED and the tutorial (or pressing
Skip) opens it at the "first guest" step. Small, page only; I would
check first that closed doors really stop the server's guests. My
recommendation: yes.

## Chosen: A, doors closed (2 Dec 2026)

Checked in the code after the choice: closed doors do stop the server.
It lets no new guest in while the restaurant is closed
(`restaurant_sim.rs`, the spawn step returns when `restaurant_open` is
false) and reads that switch from the player's save, which the page
sends as soon as it changes. A restaurant with no save yet counts as
open, so the page must send "closed" right at sign-up, before any
chair stands. Page only, as hoped; no server publish.

The plan, all in the page:

1. A new restaurant starts with Auto-shop ON (`Game.ts`), the same as
   the server. Saved restaurants keep what they have.
2. The tutorial's Auto-shop step explains the switch instead of waiting
   for a tap. The "Enable Auto-shop" award needs an errand helper hired
   as well, so it is not free at sign-up.
3. The banner gets two lines, as a tested rule in
   `serviceAlertRules.ts`: "Auto-shop is off" (button: Open Pantry) and
   "No errand helper on shift" (button: Open Staff), shown when there
   is a menu and a chef but nobody will buy the ingredients.
4. The false texts go: "restock manually" in the sidebar and "every
   restock is a manual chore" in the tutorial.
5. A new restaurant starts CLOSED. The tutorial opens it at the "first
   guest" step; pressing Skip opens it at once. Restaurants that
   already exist are not touched.

**"Done when" (approved by Andreas, 2 Dec 2026):** `npm run test:page` has tests for the two
new banner lines (Auto-shop off, no helper, both fine, tutorial still
running) that fail without the change. On a throwaway local server:
(1) a fresh account that follows the tutorial gets no guest before the
"first guest" step, its first guest is served and pays before the chef
says "THERE! A customer!", and the tutorial ends with nobody lost; (2) a
fresh account that presses Skip, builds, hires a chef, a waiter and a
helper and sets a menu serves a guest without ever opening the Pantry;
(3) with Auto-shop switched off by hand the banner says so and its
button opens the Pantry; with the helper fired it says that instead.
Checked on screen at PC and phone size. Live needs your separate OK
(it rides with the next page push, Next #2).

Not in this item: the seven things under "Seen on the way" (the
"served" count for walk-outs is a server change and gets its own
item).

## Seen on the way (not fixed, not part of the choice)

1. **A guest who walks out unserved is counted as "served" AND "lost"**
   by the server (`restaurant_sim.rs`, the visit roll-up adds 1 to
   served for every departure). That is why the screen shows SERVED 4
   with nothing cooked, why "First Plate" is awarded (+$20, real money),
   and why the daily goal "Serve guests" can be completed by walk-outs
   (+$40). Small money, wrong numbers. This answers the 2 Dec note.
2. **"Hire an errand helper" while one is hired:** the banner's
   out-of-ingredients line always carries that hint. After Auto-shop
   went on it flashed twice for a few seconds ("Out of Bread, Butter
   (none on the way)") while the helper was hired and the server had
   bread again 15 seconds later. `5-…jpg`
3. **The banner covers the back wall.** At 1280x800 the three-line
   banner lies over the spot where the kitchen goes; clicks to place the
   stove there did nothing until I closed it with ✕.
4. The page's Pantry numbers and "Inventory value" are made up until
   the server has stock (case 3).
5. On PC the chef gives no pointer for the Staff, Menu, Upgrades and
   Pantry buttons, and says the menu is at the "bottom of the screen"
   (it is in the top bar).
6. Award popups pile up over the tutorial and over the room; one of
   them swallowed my clicks while placing furniture.
7. The hire card says "Hire a Errand Helper?".
