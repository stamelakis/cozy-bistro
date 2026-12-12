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
  /** `reserved_dish_tiers` of every guest ("" or "0,2": 0 = no dish). */
  guestNotes: readonly string[];
}): StockKind[] | null {
  // A guest is holding a dish: it is away from the pool but not lost, and
  // the note does not say which kind. No answer yet; ask again later.
  const guestHoldsOne = server.guestNotes.some(
    (note) => note.split(",").some((tier) => Number(tier) > 0),
  );
  if (guestHoldsOne) return null;
  const lacks = (kind: StockKind): boolean =>
    !server.poolKinds.includes(kind)
    && !server.washLoads.some((load) => (kind === "plate" ? load.plates : load.glasses) > 0);
  return (["plate", "glass"] as const).filter(lacks);
}
