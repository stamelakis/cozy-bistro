# Drinks without a barman (2 Dec 2026)

Status: DECIDED, not built. **Andreas chose B on 2 Dec 2026** (the chef
makes drinks until there is a bar; the recommendation was A). Waiting on
him: is the "done when" line under "Chosen: B" right, and should guests
also order side dishes (yes/no)?
This was a look, not a fix. No game code was changed, nothing was
published or pushed, and live and staging were not touched. Everything
below was seen on a throwaway local server on this PC, 2 Dec 2026,
10:55–11:10 UTC, and read in the code.

## Short version

- **No: a tier-1 restaurant never serves a drink.** The kitchen is not
  broken. The server simply never lets a guest ORDER a drink unless the
  floor has a bar counter AND a barman.
- A barman can be hired from **tier 2**. A bar counter can be bought from
  **tier 3**. So before tier 3 nobody sells a single drink. (The first
  Expand alone costs $30,000.)
- The game says otherwise in three places: tier 1 offers six drinks in
  Recipes, the tutorial makes the player add one ("the best margins in
  the house… your menu's complete"), and the iced-tea card says it only
  needs a Counter.
- **One real trap:** a menu with a drink but no main course. Then every
  guest orders the drink, nobody can make it, the guest waits two minutes
  and walks out without paying. The warning banner says nothing.
- The banner has no "no barman" line. Whether it needs one depends on the
  option chosen; in every option below it gets one.

## What was run

A local server with an empty database (same server image as the box),
the page from local `main`, a fresh test account. Its restaurant: tier 1,
one table with 4 chairs, stove, counter, toaster, fridge, sink; chef,
waiter and errand helper hired; no barman (the Staff panel does not
offer one at tier 1), no bar counter (locked, tier 3).

### Run 1: the tutorial's menu (salad, pasta, fries, fruit cup, iced tea)

Recorded every 2–3 seconds from the server for 9 minutes.

| What | Seen |
|---|---|
| Guests who came | 18 |
| Their orders | pasta ×11, salad + pasta ×3, salad + pasta + fruit cup ×4 |
| Orders with iced tea | **0** |
| Orders with fries | **0** |
| Dishes the kitchen made | pasta 11, salad 5, fruit cup 2; no drink |
| The words "iced tea", "bar" or "barman" in the server log | 0 times |

Five of the 18 left unserved in the first four minutes, for a reason
that has nothing to do with drinks: Auto-shop was off and the kitchen
could not cook at all ("Seen on the way" 1). Once it was on, 9 guests
ate and left in the normal way before the menu was changed for run 2.

Screenshot: `drinks-shots/2-autoshop-on-14-served-no-drink.jpg`
(the page counts 14 served; none of them got a drink).

### Run 2: the trap (same menu without the pasta)

The pasta (the only main course) was taken off the menu at 11:04:27 UTC.
Left on it: salad, fries, fruit cup, iced tea. Recorded for 4.5 minutes.

| What | Seen |
|---|---|
| Guests who came after the change | 8 |
| Their orders | iced tea ×6, iced tea + fruit cup ×2 |
| Where the server sent the iced tea | "bar" (there is no bar) |
| Iced teas made | **0**: the kitchen never got the order |
| What happened to the guests | the first four sat for two minutes and left with nothing; the next four were waiting the same way when the run ended |
| Warning banner | nothing about drinks or a barman |

Server log, twice: "guest 19 ticketless 120s — kitchen can't serve,
leaving" (also guest 21). Screenshot:
`drinks-shots/3-no-main-guests-wait-for-iced-tea.jpg` (guests at the
table with wait clocks at 124 s and 65 s, no banner).

Nobody would build this menu on purpose, but a new player picking four
dishes they like can land on it, and nothing tells them why the room
empties.

## Why it happens

The rule, in plain words (server, `v2/spacetime/src/reducers/restaurant_sim.rs`,
`build_server_order`):

1. Every drink is made "at the bar" by a barman, whatever the recipe card
   says (iced tea: Counter; coffee: Coffee machine).
2. A guest at a table gets a drink added to the order (about half of
   them) **only if that floor has bar service**: a bar counter on it and
   a barman working there.
3. A guest on a bar seat orders a drink only, again only with bar service.
4. Every order needs one "anchor" dish: a main course if the menu has
   one; **if not, a drink if the menu has one**, bar or no bar. That
   fallback is the trap of run 2.

The unlock tiers do not line up with this: barman from tier 2
(`Game.getRoleUnlockTier`), bar counter from tier 3
(`v2/src/data/furnitureCatalog.ts`), drinks on the menu from tier 1.

## Other things in the same family

- **A tier-2 barman has nothing to do.** He can be hired at tier 2 ($80
  plus a daily wage), but the bar counter he needs comes at tier 3.
- **Fries (side dishes) never sell either**, at any tier, while a main
  course is on the menu: the server only adds a starter (30%), the main
  and a dessert (30%) to an order, never a side. The tutorial says of
  sides "they pad every order". Seen in run 1: 18 orders, no fries.
- **The coffee table** (tier 1, described as a table for drinks) gets
  ordinary food orders.
- **The Help text is right** ("Barman ($80, Tier 2+)… a floor with bar
  service can offer table guests a drink course"), but nobody reads Help
  before the tutorial tells them to add a drink.

## Options

### A. Say it as it is, keep the rules (small)

Nothing about who makes drinks changes. The game stops promising drinks
before the player can serve them, and the trap is closed.

- Tutorial: the "add a drink" step goes (or becomes one line: "Drinks
  need a bar and a barman, that comes later").
- Recipes panel: a drink card shows "Needs a bar counter and a barman"
  until the restaurant has both.
- Staff panel: the barman's hire button says "needs a bar counter
  (tier 3)" until one is placed.
- Banner: a new line, "No barman: guests are waiting for drinks", for
  the cases that remain (bar seats with the barman benched or fired).
- Server: a guest never orders a drink that floor cannot make. With no
  main course on the menu the guest picks another dish instead of the
  drink. One small tested rule.

What it means for players: they earn exactly what they earn today, but
nothing on screen misleads them and no guest walks out over a drink.
Cost: about one session; page text plus one server rule with a test,
going live with a normal publish. Risk: low. Can be undone: yes, easily.

### B. Drinks sell from day one: the chef makes them until there is a bar (medium)

Without a bar, about half the table guests add a drink; the chef makes
it at the station on the recipe card (iced tea at the counter) and the
waiter carries it out. With a bar counter and a barman it works as
today, and the bar becomes an upgrade (bar seats, a faster drink, a
free chef) instead of the gate.

What it means for players: the tutorial's "best margins in the house"
becomes true. A new restaurant earns clearly more from the first day
(iced tea sells for $18 and about every second guest would add one),
the chef gets busier, and glasses are used and washed from day one.
Cost: this is a money rule on the server AND on the page, which must
match exactly; it needs tests for prices, for drinks whose station the
player does not own, and a look at the tier-1 balance. Two to three
sessions. The banner line of A is still needed. Risk: medium (income at
tier 1 goes up; the numbers would need a second look). Can be undone:
technically yes, but players would notice their income dropping.

### C. Bring the bar forward to tier 1 (small to medium)

The bar counter ($300) and the barman ($80 plus wage) become available
at tier 1, and the tutorial gets two or three more steps: place a bar,
hire a barman.

What it means for players: drinks from day one, made "properly". But
the start gets longer and dearer (a fourth employee before the first
guest), and tier 3 loses one of its rewards. The one outside player so
far left after skipping the tutorial; a longer one does not help.
Cost: little code (unlock tiers, tutorial steps), but the trap and the
banner line of A are still needed on top. Risk: the first ten minutes
get heavier. Can be undone: awkward once players own tier-1 bars.

### Recommendation: A

It is the smallest change, it removes every wrong promise and the one
real trap, and nothing in it is wasted if drinks are later made to sell
earlier: B can be built on top of A whenever the tier-1 economy gets a
proper look. With no testers playing yet, an honest screen is worth more
than a new income source nobody has asked for.

A side question for the same answer, yes or no: **should guests also
order side dishes** (for example 30% of orders, like starters and
desserts)? Today fries can be put on the menu and never sell. That is a
money rule too, so it would be its own small item with tests.

## Chosen: B (2 Dec 2026)

Nothing is built yet. This is the plan and the line that says when it
counts as done; building starts when Andreas says the line is right.

### What changes for a player

- **No bar on the floor:** about every second guest at a table adds a
  drink from the menu (the same share as on a floor with a bar today).
  The chef makes it, the waiter carries it out, it is served in a glass.
  Only drinks the kitchen can make are ordered: iced tea needs a
  counter, coffee a coffee machine.
- **Bar counter and barman on the floor:** exactly as today. The barman
  makes every drink, bar seats work, the chef is free for food.
- **Menu without a main course:** guests who order a drink get it (the
  chef makes it). If the kitchen cannot make any drink on the menu, the
  guest orders another dish instead. No more two-minute walk-outs.
- **Banner:** a new line "No barman" for the one case left: guests on
  bar seats while the barman is benched or gone.
- **Staff panel:** the barman's card says he needs a bar counter
  (tier 3), so nobody hires him at tier 2 for nothing.
- The tutorial's "add a drink" step stays; it is true now.

### What it does to the money (estimate, to be measured)

Today a tier-1 guest spends about $55 on average (pasta $44, sometimes a
salad or a fruit cup). With an $18 iced tea on every second order that
becomes roughly $64, about a sixth more, minus the tea and sugar. The
chef also gets one more thing to make for half the guests, so a busy
kitchen serves a little slower. The build measures both on a local run
and writes the numbers here before anything goes to staging.

### What the build must respect (for the session that builds it)

- Money rules are pure functions with tests (`CLAUDE.md`, Decisions):
  the order rule moves out of `build_server_order` into a rule file
  under `v2/spacetime/rules-tests/` and returns "what to order".
- "bar" on a ticket means three things today: the barman cooks it
  (`auto_place_next_course`, `place_order`, the ticket auto-claim), it
  uses a **glass** not a plate (dish reservation and the satisfaction
  bonus read `appliance == "bar"`), and the page mirrors it
  (`GuestSpawner.mirrorGuestOrder`). A chef-made drink must still count
  as a glass. Choose one way and say which: keep "bar" on the order and
  let the chef claim it on a floor without bar service, or stamp the
  recipe's own station and decide glass or plate from the recipe.
- Staffing gates stay (`CLAUDE.md`, Decisions): no chef, no drink.
- The page must build with bindings from before and after; no schema
  change is expected.
- Vanishing plates (Next #3) is not fixed yet, so glasses will vanish
  the same way plates do. B does not wait for it and does not fix it.
- Server changes go to `dunnin-staging` first; live needs Andreas's OK.

### Proposed "done when" line (waiting for Andreas's OK)

Done when:
1. `npm run test:server` has tests for the order rule that fail without
   the change: no bar → about half the table guests add a drink, only
   one the kitchen has the station for, made by the chef; bar and
   barman → the same orders as today; no main course → never an order
   nobody can make.
2. `npm run test:page` covers the banner's "No barman" line.
3. On a local server, a tier-1 restaurant with the tutorial menu takes
   20 guests: some get an iced tea made by the chef, in a glass, and
   pay for it; with the pasta off the menu guests are served instead of
   walking out; the money per guest before and after is written here.
4. On staging Andreas sees a guest get an iced tea in a restaurant
   with no bar.
Live is a separate step with his OK.

## Seen on the way (not part of this item, nothing fixed)

1. **A new restaurant's kitchen cooks nothing until Auto-shop is on.**
   The server creates a restaurant with Auto-shop ON; the page starts
   with it OFF and sends that to the server on first load
   (`Game.ts` line 182, `Engine.ts` line 3577). The server's pantry
   starts empty (0 rows), while the page shows "248 / 310" in stock.
   Result in the local run: chef, waiter and errand helper hired, four
   guests seated, nothing cooked, 3,261 "restock failed" lines in the
   server log, and each guest walked out after two minutes. The banner
   showed nothing. It started working the moment Auto-shop was switched
   on. The tutorial switches it on, but only in its last third (after
   the first guests); a player who skips the tutorial has to find the
   switch in the Pantry panel. Screenshot:
   `drinks-shots/1-no-autoshop-guests-wait.jpg`. This may matter more
   for new players than the drinks.
2. **The page counted guests as "served" who were never served.** With
   Auto-shop off and not one dish cooked, the page showed SERVED 4,
   LOST 4 and gave the "First Plate" award (+$20). Not looked into.
3. **The banner said "Hire an errand helper" while one was hired** and
   out shopping ("Out of Lettuce, Oil (none on the way)"). Visible in
   `drinks-shots/2-autoshop-on-14-served-no-drink.jpg`.
4. **Log out, then log in again on the same account, gave a NEW empty
   restaurant** with a fresh $10,000; the old one stayed on the server
   with its staff, owned by nobody. Seen once, in a test run that was
   tangled for another reason (see 5), so it needs its own clean check
   before anyone believes it.
5. **The browser's saved layout is shared by every account in that
   browser.** A second account opened in the same browser got the first
   account's furniture and menu; the server then refused the duplicate
   seats (a "duplicate unique column" error) and that restaurant had no
   seats at all.
6. The server counts a "bar end" piece as a bar; the page does not.
