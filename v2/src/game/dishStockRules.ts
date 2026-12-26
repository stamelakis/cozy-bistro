// Which of the player's dishes does the server not have at all?
//
// The server keeps the plate and glass pool, and guests can only take what
// is in it. It can hold none of a kind: a new restaurant's starting stock
// was never sent up, and restaurants from before the plate fix lost theirs
// (docs/decisions/vanishing-plates.md). Then the page sends it, once.
//
// Pure rule, tested by tests/dishStockRules.test.mjs.

export type StockKind = "plate" | "glass";

/** One guest row of this restaurant, as far as its dishes go. */
export interface GuestDishes {
  /** One tier per course, "" or "0,2": 0 = no dish for that course. */
  reservedDishTiers: string;
  /** Where each course is made, in the same order: "bar" = a glass. */
  orderAppliances: string;
  dishesSettled: boolean;
}

/** The dishes out of the pool in guests' hands. A guest keeps them until the
 * server settles the row (when the guest is gone), also while eating is over
 * and they are on the way out. Read from the server's rows, so it changes in
 * the same step as the pool counts. */
export function dishesHeldByGuests(
  guests: ReadonlyArray<GuestDishes>,
): Array<{ kind: StockKind; tier: number; count: number }> {
  const held = new Map<string, { kind: StockKind; tier: number; count: number }>();
  for (const guest of guests) {
    if (guest.dishesSettled) continue;
    const appliances = guest.orderAppliances.split(",");
    guest.reservedDishTiers.split(",").forEach((csv, course) => {
      const tier = Number(csv);
      if (!(tier > 0)) return;
      const kind: StockKind = appliances[course] === "bar" ? "glass" : "plate";
      const entry = held.get(`${kind}-${tier}`);
      if (entry) entry.count += 1;
      else held.set(`${kind}-${tier}`, { kind, tier, count: 1 });
    });
  }
  return [...held.values()];
}

export function kindsTheServerLacks(server: {
  /** The `kind` of every dishware_pool row of this restaurant. */
  poolKinds: readonly string[];
  /** Every dishwasher load of this restaurant. */
  washLoads: ReadonlyArray<{ plates: number; glasses: number }>;
  /** Every guest of this restaurant. */
  guests: ReadonlyArray<GuestDishes>;
}): StockKind[] | null {
  const lacks = (kind: StockKind): boolean =>
    !server.poolKinds.includes(kind)
    && !server.washLoads.some((load) => (kind === "plate" ? load.plates : load.glasses) > 0);
  const missing = (["plate", "glass"] as const).filter(lacks);
  // A dish in a guest's hands is away from the pool but not lost. Only the
  // missing kind matters: some guest of a busy restaurant always holds one.
  const held = dishesHeldByGuests(server.guests);
  // No answer yet; ask again when those dishes are back.
  if (held.some((dish) => missing.includes(dish.kind))) return null;
  return missing;
}
