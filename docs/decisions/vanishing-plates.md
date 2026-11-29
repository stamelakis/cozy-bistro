# Plates vanish after use (found 29 Nov 2026, not fixed)

Found while fixing the leftover-guest bug (`christmas-event.md`,
"Counter question"). Same cause, a different column, and it hits EVERY
guest, not only leftover ones.

**Decision, 29 Nov: Andreas chose A (fix it).** It is STATUS Next #5,
to run after the event is live; he approved its "done when" line the
same day ("Yes, as written"), so the item is tagged [auto].

## What happens

- When the kitchen starts a dish, the server takes one clean plate (or
  glass) and notes it on the guest's row (`reserved_dish_tiers`). When
  the guest leaves, that note is what turns the plate into a dirty plate
  on the table, to be washed and used again.
- The note is lost in the same second it is written: `tick_guest_state`
  writes the guest row back from its older copy (`..g`), exactly as it
  did with the order. So the plate is taken and never comes back.

## What was seen

- Staging, 29 Nov (read-only): plates counted down 3 → 2 → 1 → 0 between
  15:53 and 15:54 UTC ("apply_pool_delta reserve ... row now empty,
  deleted"); only 40 glasses are left. 32 paid visits since 09:18 UTC,
  0 "settle_guest_dishes" lines in the log, 0 dirty piles, and all 8
  guests on the floor have an empty plate note, also guest 4396 on his
  third dish.
- Local server: the same. A guest's second dish took a plate (12 → 11)
  and the note on his row stayed empty; 14 visits, 0 settle lines.
- Not looked at: LIVE (same code, so expected the same), and since
  when. By the code, since plates are reserved on the server (commit
  `61b0728`, August 2026).
- Not understood yet: the page also changes the plate counts by itself
  (locally the count went 11 → 16 → 0 without anyone buying). A fix has
  to look at that side too.

## What it means in the game

- Plates a player buys are used up, one per dish, and are gone.
- No dirty dishes appear, so nothing is ever washed: the sink and the
  washing work of the staff do nothing.
- With no plates left, guests are still served and still pay. They only
  miss the small rating bonus for better plates.
- The rating rule "more than 8 dirty dishes costs a star" never fires.

## Options

- **A. Fix it** (recommended, as its own item after the event is live):
  the plate note survives the write-back, with a test, like the order.
  Plates come back dirty, washing matters again, better plates lift the
  rating. It changes how the game feels for every player (they need a
  sink and someone to wash, or run out of clean plates), so it wants a
  proper try on staging, and a look at the page side first. Can be
  undone by publishing the old code.
- **B. Leave it** for now. Nothing changes for players; nobody has
  reported it. Plates stay a one-way cost and washing stays dead.
