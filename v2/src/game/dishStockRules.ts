// Which of the player's dishes does the server not have at all?
//
// The server keeps the plate and glass pool, and guests can only take what
// is in it. It can hold none of a kind: a new restaurant's starting stock
// was never sent up, and restaurants from before the plate fix lost theirs
// (docs/decisions/vanishing-plates.md). Then the page sends it, once.
//
// Pure rule, tested by tests/dishStockRules.test.mjs.

export type StockKind = "plate" | "glass";

export function kindsTheServerLacks(server: {
  /** The `kind` of every dishware_pool row of this restaurant. */
  poolKinds: readonly string[];
  /** Every dishwasher load of this restaurant. */
  washLoads: ReadonlyArray<{ plates: number; glasses: number }>;
  /** Every guest of this restaurant. */
  guests: ReadonlyArray<{
    /** One tier per course, "" or "0,2": 0 = no dish for that course. */
    reservedDishTiers: string;
    /** Where each course is made, in the same order: "bar" = a glass. */
    orderAppliances: string;
    dishesSettled: boolean;
  }>;
}): StockKind[] | null {
  const lacks = (kind: StockKind): boolean =>
    !server.poolKinds.includes(kind)
    && !server.washLoads.some((load) => (kind === "plate" ? load.plates : load.glasses) > 0);
  const missing = (["plate", "glass"] as const).filter(lacks);
  // A dish in a guest's hands is away from the pool but not lost. Only the
  // missing kind matters: some guest of a busy restaurant always holds one.
  const held = new Set<StockKind>();
  for (const guest of server.guests) {
    if (guest.dishesSettled) continue;
    const appliances = guest.orderAppliances.split(",");
    guest.reservedDishTiers.split(",").forEach((tier, course) => {
      if (Number(tier) > 0) held.add(appliances[course] === "bar" ? "glass" : "plate");
    });
  }
  // No answer yet; ask again when those dishes are back.
  if (missing.some((kind) => held.has(kind))) return null;
  return missing;
}
