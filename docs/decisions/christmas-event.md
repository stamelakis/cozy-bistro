# Christmas event (small version): the plan

Written 2026-11-29 as step 1 of STATUS Next #1, before any code.
**Status: approved by Andreas on 2026-11-29 with the recommended
choices 1a, 2a, 3a** (Christmas snow, serve 200 guests, Winter Lodge
theme). Going live still needs his OK on screen.

In the code the word "season" means the reset cycle, so this event is
called the **holiday event** everywhere in code and text (`holiday_*`).

## In one paragraph

From **15 December to 6 January** the whole street turns wintry: snowy
ground and trees outside, and a new **"Christmas snow"** weather that
looks like heavy snow but does not scare guests away. Every player gets
one goal: **serve 200 guests during the event**. Reaching it unlocks a
**"Winter Lodge" decor theme** (wall and floor colours) that the player
keeps for good, and that visitors see. The event switches itself on and
off by the calendar: nothing to start by hand, nothing left behind.

## What the facts in the code say (why the plan looks like this)

- **Snow costs guests today.** The existing "Snowy" weather makes guests
  come about half as often (1.9× slower) and "Cold Snap" 1.4× slower. Just
  making snow more frequent would make the event *poorer* than December
  without it. Hence a new weather kind.
- **Away time pays money, not guests.** When an owner is offline the
  restaurant is frozen and, on return, is paid its average earnings in one
  go; no guests are counted for that time. So "guests served" counts real
  play only, which is the point of an event (a reason to come back).
- **A starter restaurant serves roughly 6–10 guests per game day** (a game
  day is 12 real minutes), so 30–50 guests per hour of play. 200 guests is
  about 4–7 hours of play spread over 23 days. The number is one constant;
  I measure it on staging with a fresh restaurant and adjust before going
  live if it is clearly too hard or too easy.
- **Achievements are wiped by a reset** (`auth.rs`), so the keepsake cannot
  live there. It goes in its own small table keyed by the player's account,
  which no reset touches.
- **Decor themes are just wall + floor colours** (`v2/src/data/themes.ts`)
  and visitors already see them. A new theme is cheap and safe.

## Dates

- **Starts 15 Dec 2026, 00:00 UTC** (02:00 Greek time).
- **Ends 7 Jan 2027, 00:00 UTC**, i.e. it runs through all of 6 January.
- Both are fixed constants in one pure rule file, checked by tests.

## How it starts and ends by itself

- "Is the event on?" is a plain date check (now is between start and end).
  No scheduled job, so no bootstrap reducer to forget and nothing that can
  get stuck half-way.
- After the end: the counter stops, the progress chip and the winter look
  disappear, the weather table goes back to normal at the next weather
  change (at most 8 minutes later). **The keepsake stays.**
- **Test switch (admin only):** so we can try it on staging now, the admin
  can switch the event on for a few hours on one database. It is a time
  limit ("on until 18:00"), so it also switches itself off.

## What the player sees

1. **Winter look** (only page code): snow-white grass and ground, white
   tops on the street trees, warmer street lamps. Inside the restaurant
   nothing changes unless the player picks a theme.
2. **Christmas snow weather** ❄️🎄: heavy-snow picture, guests as on a
   normal day, tips +20%. During the event it replaces most of the
   ordinary snow and cold and some sunny turns (about 1 weather in 4).
   Older open pages that don't know it simply show sunny.
3. **A small progress chip** in the top bar: "🎄 142 / 200 guests". At 200
   a short celebration banner: "Winter Lodge theme unlocked – yours to keep".
4. **The keepsake:** "Winter Lodge" (cream-white walls, warm wood floor,
   tier 1, free to apply, no appeal bonus so it's looks only). Shown in the
   Decor list with a 🎄 mark; locked with "Holiday event keepsake" for
   anyone who didn't earn it.

No money prize: that keeps money rules untouched (no extra risk).

## Does it need a server change? Yes, a small one

- **One new table** `holiday_progress`: one row per account per event
  (`event_id` "winter-2026", guests counted, keepsake earned yes/no,
  when). A new table needs no column migration (the "append LAST with
  #[default]" rule only applies to existing tables). Ready for future
  events too.
- **One new table** `holiday_test`: the admin test switch (a single row
  with the "on until" time).
- **Counting:** where a served guest is added (`restaurant_sim.rs`, the
  `added_daily_served` line), +1 to the owner's row while the event is on.
  At 200 the keepsake flag is set in the same write.
- **Weather:** the 8-minute weather roll uses a holiday weight table during
  the event; the new kind's guest/tip numbers must match the page exactly
  (same rule as the other weather kinds).
- **Rules as pure functions** in a new `holiday_rules.rs` (dates, test
  switch, weight table, "count this guest?", "keepsake now?"), with tests
  in `rules-tests` (`npm run test:server`), like the guest wishes.
- **Order of publishing:** server first, then the regenerated page right
  after (CLAUDE.md gotcha). Staging first, live only with your OK.

## Timeline

- Your yes by **1 Dec**.
- Build: **2 sessions** (server + tests, then page + look).
- On staging with the test switch: about **5–8 Dec**; you try it there.
- Live publish (with your OK): **by 12 Dec**, switched off until 15 Dec.
- A check on 15 Dec that it switched on, and on 7 Jan that it ended.

## Done when

`npm run test:server` passes with tests for the dates, the test switch,
the counting and the keepsake; on staging with the test switch on, the
winter look and Christmas snow show, serving guests moves the chip, and
reaching the target unlocks Winter Lodge, which is still there after the
switch is off and the page is reloaded; then, with Andreas's OK, the
server and page are live by 12 Dec with the event still off, and on
15 Dec the event is seen switched on by itself on cozy-bistro.com.

## Choices for Andreas (recommended first)

1. **Weather:** (a) new Christmas snow that keeps guests normal
   [recommended]; (b) just make ordinary snow more frequent (simpler, but
   fewer guests in December); (c) no weather change.
2. **Goal:** (a) serve 200 guests during the event [recommended];
   (b) finish all three daily goals on 8 different game days (good for
   regular players, but the daily goals are already a "chore"); (c) a
   bigger target such as 400 for keen players only.
3. **Keepsake:** (a) Winter Lodge theme [recommended]; (b) a ❄️ badge next
   to the restaurant name on the street and leaderboard; (c) both, about
   half a session more; (d) a Christmas tree you can place: the nicest,
   but a new 3D model and the furniture price list, probably a third
   session and a date risk.

## Build log (29 Nov 2026)

Built in one session; nothing published or pushed yet. Commits on
`main`: `954d3bd` (server + 20 rule tests), `bb7a34d` (page), `abc2047`
(two fixes found in the local test).

**Server:** rules in `v2/spacetime/src/holiday_rules.rs` (tests in
`holiday_rules_tests.rs`), tables `holiday_progress` (by username, so
it follows the account across devices and survives resets) and
`holiday_test` (admin switch), reducers in `reducers/holiday.rs`
(`admin_holiday_test`, `admin_holiday_set_guests`, the latter only for
the admin's own row). Counting is one call at the end of a paid guest
visit in `restaurant_sim.rs`; the weather roll in `weather.rs` uses the
holiday table while the event is on.

**Page:** `HolidayEvent.ts` (dates, state), `HolidayWidget.ts` (sidebar
card + unlock banner), winter look in `WorldScene.setWinterLook`,
Christmas snow in `WeatherSystem`/`WeatherEffects`, Winter Lodge in
`themes.ts` (a `keepsake` theme, left out of the "all themes"
achievement and the guests' theme tastes), Decor shows it locked with
🔒🎄, Dev tools has "🎄 Xmas Snow" and a holiday block (event on 3 h /
off, my guests → 195 / → 0). The page reads the new tables "may be
missing", so `main` still builds with the old bindings and is safe to
push.

**Tested:**
- `npm run test:server`: 49 pass (20 holiday). tsc passes with the old
  AND the new bindings. `spacetime build` passes.
- Local server (Docker) + local page, with screenshots: switch on/off,
  card shows and hides, winter look on and the green lawn back after,
  Christmas snow in the weather tile, progress 0 → 195 → 200 with the
  banner, Winter Lodge free in Decor and saved on the server; after the
  switch is off and a reload, keepsake and theme are still there.
- NOT tested end to end: a really served guest moving the counter (the
  local test restaurant could not serve). Covered by the rule tests;
  check it on staging with a real restaurant.

**On staging, 29 Nov 09:18–09:21 UTC:**
- `npm run test:server` again before publishing: 49 pass.
- Published to `dunnin-staging`: the server log says "Creating table
  `holiday_progress`", "Creating table `holiday_test`", "Database
  updated"; `dunnin` is still there, both new tables are empty.
- Bindings regenerated (7 files, +117 lines) and committed ONLY to the
  staging branch as `bdfeef8` (parent: `main` at `4bbc610`), made with
  a temporary git index + `git commit-tree`, pushed with
  `git push origin bdfeef8:refs/heads/staging`. The regenerated files
  were then removed from the working folder; `main` is unchanged and
  not pushed.
- Deploy run 46246795129 passed. Staging now serves `index-BQ1Mq3U5.js`
  (was `index-D9U10v1T.js`), the same name as the PowerShell build on
  the PC, and it contains `holiday_progress` and `admin_holiday_test`.
  Live still serves `index-V96OYRGd.js`, without the holiday tables.
- In a browser: STAGING badge, login screen, "[SpacetimeDB] connected",
  no "Tried to read 65536" error. Only the known furniture-list errors.
- Staging has one restaurant with 3 staff, so guests can be served.
- NOT done here: logging in and switching the event on (needs
  `dunnin`'s login), so the on-screen flow on staging is Andreas's.

**Left to do:**
1. Andreas on staging: the 5 steps in STATUS.md "Waiting on Andreas".
   Afterwards check `spacetime logs --server cozybox dunnin-staging`
   and `SELECT * FROM holiday_progress` show his count.
2. Andreas's OK on screen, then live: publish `dunnin`, bring the
   bindings to `main` (`git merge --ff-only <staging tip, now 61e82d9>`, then one new
   commit on top: Pages deploys a commit only once), `git push origin
   main main:staging` in one go, check both `index-*.js` names. Event
   stays off until 15 Dec.

## Feedback, 29 Nov (Andreas's first try on staging, 14:24 UTC)

1. **"Event on 3 h" froze the screen 10–20 s.** NOT reproduced, cause
   unknown. Measured on a local server with a restaurant: the switch
   takes 6 ms, no long task, no new shader program. Staging log at
   14:24:22 shows only the switch; a new game day started at 14:24:29.
   Ruled out: the server, a shader rebuild of the snow ground (on the
   login scene and on a small restaurant). Not ruled out: his bigger
   restaurant (9 staff, furniture), the day change. Next: he presses it
   again on staging and says whether it repeats.
2. **The look is poor.** True: the street was a flat white sheet, and
   the weather was "festival" then "cloudy", so no snow fell at all
   (Christmas snow only comes when the weather roll picks it). Choices:
   - **A. Real snow look** (about half a session): shaded snow ground
     instead of flat white, snow on roofs, fences, lamps and trees,
     light snowfall the whole time the event is on. No new models.
   - **B. A + Christmas decorations** [recommended] (1 to 1.5
     sessions): string lights on the restaurant and street lamps that
     glow at night, a decorated tree by the door, a wreath, a snowman;
     built from simple shapes in code.
   - **C. Drop the street look**, keep snowfall and the card (an hour).
   - **He picked B.** Built the same day in `84bca61` (one commit, not
     the two I announced: lamp posts mix snow and garland, so a split
     would have been artificial). See "Winter look B" below.
3. **Staff idle.** Cause: `recipe_meta`, `ingredient_cost`,
   `furniture_cost`, `furniture_meta` were all empty on staging, so the
   server could not build an order ("ticketless 120s — kitchen can't
   serve" in the log). Not caused by the event. The page's catalog seed
   decided before the login was known and trusted one browser marker
   for every database. Fixed in `5b8b15e` (`Engine.tickCatalogSeed`),
   on staging as `350bc29` (page `index-DiIJ62Ba.js`). Local before:
   admin logged in, "reseed skipped", 0 rows. After: 73 / 62 / 140 /
   140 rows. Still to see on staging: tickets and served guests after
   his reload. This is also why the first local test "could not serve".

## Winter look B (29 Nov, `84bca61`, page only)

All in `v2/src/scene/WinterDecor.ts`, switched by
`WorldScene.setWinterLook`; the snowfall switch is
`WeatherEffects.setHolidayFlurry`.

- **Snow:** the ground swaps to a drifted-snow picture, pavements turn
  snow-grey, light snow falls the whole time the event is on (looks
  only: guests and tips still follow the real weather; it stands down
  when it rains or snows harder), snow caps on scenery roofs, street
  trees, lamp posts and the garden fence, snow heaps on the lawn.
- **Christmas:** pine garland with coloured bulbs along the
  restaurant's roofline, garland + bulbs + red bands on every lamp
  post, a decorated tree with presents and a snowman in the garden,
  two wreaths beside the sign. Bulbs twinkle slowly.
- **Rules that must stay** (each avoids a stall or a bad picture):
  no lights are added (a changed light count rebuilds every shader;
  the bulbs are unlit bright dots, which is why they glow at night);
  the ground swaps one picture for another, never to "no picture";
  nothing is built before the first switch-on; snow is a shade under
  white because the page has no tone mapping and pure white burns out
  in the sun; the blue self-light keeps snow moonlit instead of black
  at night; the tree stands in the garden, not on the pavement, where
  guests walk and litter lands.
- **Checked on a local server** (fresh restaurant, PC): day and night
  screenshots, close and zoomed out; switch on 68–71 ms (one new
  shader program, the bulbs), switch off no long task; off brings the
  green street back (grass picture, white colour, decorations and
  snowfall hidden). tsc passes with old and new bindings.
- **On staging** 29 Nov 15:12 UTC: staging-only commit `61e82d9`
  (parents `84bca61` and `350bc29`), run 46277005786 passed, staging
  serves `index-CsHZDlZE.js` (same name and size as the PowerShell
  build), connects with no console error. Live still
  `index-V96OYRGd.js`.
- **Not checked:** on a phone; on a restaurant with more than one
  floor (the roofline lights sit at the top of the ground floor); the
  player's own roof, seen only zoomed far out, gets no snow; Andreas's
  own eyes on staging.

## Counter question (29 Nov, about 15:48 UTC)

Andreas: "the counter doesn't go up after every customer I serve, I
only got 1 point but served several". Read-only look at staging:

- **The counter is right.** Since the switch-on the server finished 10
  paid visits (`accumulate_pending_visit_rollup` lines, 15:45–15:49
  UTC) and `holiday_progress.guests` is 10. A point comes when a guest
  LEAVES after the last dish, not per plate; guests here order 2
  dishes, so two plates are one point about a minute later. This is
  the first end-to-end sight of the counting.
- **But 7 guests were not counted anywhere**, and that is a real,
  older bug. Guests 4362–4368 were seated while the recipe list was
  still empty. When it arrived (15:44:20, his reload, fix `5b8b15e`
  seen working on staging) the server built their order and a ticket,
  they got one dish, then left: no payment, no Served, no rating, no
  event point. Cause in `restaurant_sim.rs`: `tick_guest_state` reads
  the guest row, `auto_place_next_course` saves the order on the row,
  and the tick then writes the row back from its older copy (`..g`),
  wiping the order. With no order the meal has no price and the visit
  roll-up skips the guest (`course_count == 0`). The log shows the
  order being rebuilt every tick ("built server-side order", 417 lines
  in 4 minutes).
- It only hits guests who sit down while the server cannot build an
  order, which on live needs an empty menu.
- **Fixed 29 Nov, commit `6b10c28`, on STAGING since 16:41:37 UTC**
  (Andreas's OK the same day; live waits for his separate OK and goes
  with the event's publish). The write-back now asks a small rule
  (`v2/spacetime/src/guest_tick_rules.rs`: never replace a saved order
  with an empty one). 7 new tests, 56 pass; 3 of them fail with the
  old behaviour.
  - Local server, old code: guests 1–3, seated before the menu was
    filled, ate one dish and left with no roll-up line; the normal
    guests 4 and 5 paid.
  - Local server, new code: recipe list emptied 16:10:51 UTC, guests
    12–14 sat down with no order, list refilled 16:12:10. Each kept
    "soup,pasta", ate both dishes, paid 2200 cents and has a roll-up
    line (16:13:54, 16:14:05, 16:14:32); Served went 3 → 8 with the
    normal guests. The order was built in that one second and not again.
  - Staging publish: empty migration plan, row counts the same before
    and after (1 account, 1 restaurant, 26 furniture, 73 recipes, event
    card 32). The staging restaurant was asleep (last tick 15:57 UTC,
    nobody connected), so the new code has not run a guest there yet;
    it does on Andreas's next visit.
- Found on the way, NOT fixed: the same write-back also wipes the list
  of plates a guest reserved. See `docs/decisions/vanishing-plates.md`.

## Live, 12 Dec 2026

Andreas chose "go live now" without a second try on staging. Server
published to `dunnin-staging` and `dunnin` at 14:57 UTC after a backup
by hand; page `82ff67c` on `main` and `staging`. `holiday_progress` and
`holiday_test` exist on live and are empty, so the event is off until
the dates switch it on (15 Dec, UTC). Still open: his try on staging
(the freeze, the winter look B), the look on 15 Dec that it switched on
by itself, and on 7 Jan that it ended. Record: STATUS.md, History,
2026-12-12.
