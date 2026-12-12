import {
  BASE_DISH_CAPACITY,
  STARTER_GLASS_COUNT,
  STARTER_PLATE_COUNT,
  dishSatisfactionForTier,
  type DishKind,
  type DishwareSetDef,
} from "../data/dishwareCatalog";
import { isServerSim } from "../game/featureFlags";

/**
 * Owns the restaurant's plate + glass inventory.
 *
 * The data model is two per-tier pools, one for plates and one for
 * glasses. Each tier holds a CLEAN and a DIRTY count. A serve reserves
 * the highest-tier clean plate available; when the customer leaves it
 * becomes dirty in the same tier; the waiter wash loop converts it back
 * to clean.
 *
 * Capacity = base 48 + FurnitureDef.dishCapacity summed across every
 * placed non-fridge storage / cabinet. The total cap covers plates +
 * glasses combined (they share shelf space). buy() is rejected if the
 * purchase would exceed the cap.
 *
 * The "active rating tier" the player sees for plates / glasses is the
 * highest tier they currently own ANY clean stock of — that's also the
 * tier reservePlate() / reserveGlass() pick first, so newer / shinier
 * dishware shows up on tables as soon as the player buys it.
 */
/** Phase I (H.93) — Parse a comma-separated tier list (e.g. "5,5,3")
 * into [5, 5, 3]. `expectedLength` pads with tier 1 when the CSV is
 * shorter than expected (pre-H.93 batches with no tier info — the
 * count is authoritative, the tiers default to T1). Trims excess
 * entries beyond expected length. */
function parseTierCsv(csv: string | undefined, expectedLength: number): number[] {
  const raw = (csv ?? "").split(",")
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 5);
  while (raw.length < expectedLength) raw.push(1);
  raw.length = expectedLength;
  return raw;
}

/** Per-dishwasher background batch state. Plates / glasses get loaded
 * by the waiter on a "drop and walk away" trip (short dwell); the
 * cycle clock counts down independently and flushes everything in the
 * batch to the clean pool when it hits zero.
 *
 * Each loaded piece bumps the clock by washPerItem seconds (1.5 for a
 * regular dishwasher, 1.0 for the pro). Running totals are kept by
 * kind because the clean-pool calls split by plate / glass. */
interface DishwasherBatch {
  defId: string;
  plates: number;
  glasses: number;
  cycleTimeRemaining: number;
  /** H.93 — per-piece tier list, parallel to `plates` / `glasses`.
   * loadDishwasher pushes the tier; flushBatchPiece pops one. The
   * separate `plates` / `glasses` counts are kept for backwards
   * compat with widgets that just want a total, but the tiered
   * arrays are the source of truth. Length should always equal the
   * count field. */
  platesTiers: number[];
  glassesTiers: number[];
}

/** Per-kind capacity inside one dishwasher. Same for regular and pro
 * — the pro's edge is shorter cycle time, not a bigger drum. */
const DISHWASHER_CAPACITY = { plate: 10, glass: 5 } as const;

/** Seconds the dishwasher cycle adds per loaded piece — the user
 * called for "half the sink" (sink dwell = 3.0s). Pro shaves another
 * third off. */
function dishwasherWashPerItem(defId: string): number {
  return defId === "dishwasher-pro" ? 1.0 : 1.5;
}

export class DishwareSystem {
  /** plates[tier] = { clean, dirty }. Sparse — tiers with zero owned
   * are simply absent. */
  private plates: Map<number, { clean: number; dirty: number }> = new Map();
  private glasses: Map<number, { clean: number; dirty: number }> = new Map();

  /** uid → batch state. Auto-created on first load. */
  private dishwasherBatches: Map<string, DishwasherBatch> = new Map();

  /** Total pieces ever ADDED to the inventory — bumped by buy / starter
   * stock. Tracked PER KIND so a save can persist the "high-water" total
   * for plates and glasses independently. On hydrate the system tops
   * up the clean pool to match these totals — any pieces that leaked
   * during the previous session come back as clean plates / glasses,
   * preventing the slow inventory shrink the player kept seeing.
   *
   * SOURCE OF TRUTH: these are computed from STARTER + sum(purchaseLog).
   * The mutable fields shadow the running total so we don't recompute
   * on every read. They're INCREMENTED only by buySet (real purchases)
   * and RESET only by resetToStarter / hydrate-with-log. Hydrate never
   * does a Math.max re-baseline — that was the duping bug. */
  private lifetimeAddedPlate = 0;
  private lifetimeAddedGlass = 0;
  /** Append-only log of every dishware purchase the player has made
   * this lifetime — the source of truth for the lifetime totals.
   * Persisted in the save so the player can always reconcile back to
   * "starter stock plus the dishware they bought" if the in-game
   * counters ever drift. Each entry is one buySet call. */
  private purchaseLog: Array<{ kind: DishKind; tier: number; count: number; at: number }> = [];

  /** Optional dev-mode logger — every mutation calls this with a
   * one-line description before returning. Wired by Engine to the
   * DishwareLeakWatcher's ring buffer so the action history is captured
   * even when leaks happen during background ticks the player never
   * notices. Off by default; instrumentation overhead is one closure
   * call per mutation when on. */
  private logger?: (msg: string) => void;

  /** Phase E — Engine wires this so every pool / batch mutation
   * mirrors to the cloud's dishware_pool + dishwasher_batch tables
   * when isServerSim("dishware") is on. Null in tests / pre-cloud
   * boot. mirrorPool / mirrorBatch helpers below bail silently. */
  cloud?: import("../cloud/SpacetimeClient").SpacetimeClient;

  /** Wire (or unwire) the per-mutation logger. Pass undefined to mute. */
  setLogger(fn: ((msg: string) => void) | undefined): void {
    this.logger = fn;
  }

  // === Phase E — cloud mirror helpers ===

  /** Read the current (kind, tier) entry and push it to the cloud's
   * dishware_pool table. Called from every mutation site. Bails when
   * the flag is off OR the cloud isn't wired. Server upserts on
   * non-zero clean/dirty and deletes the row when both reach zero so
   * the pool table doesn't accumulate empties. */
  private mirrorPool(kind: DishKind, tier: number): void {
    if (this.suppressMirrorForReload) return;
    if (!isServerSim("dishware") || !this.cloud) return;
    const pool = this.poolFor(kind);
    const entry = pool.get(tier) ?? { clean: 0, dirty: 0 };
    this.cloud.updateDishwarePool(kind, tier, entry.clean, entry.dirty);
  }

  /** H.31 — Delta-based mirror for a single mutation. The four
   * mutators (reserveOne, markDirty, washOne, addClean) call this
   * instead of mirrorPool so the server's H.21 wash loader can also
   * contribute to the same row without absolute-write clobbering.
   * Bulk-sync paths still use mirrorPool / mirrorAllPools. */
  private mirrorBump(kind: DishKind, tier: number, cleanDelta: number, dirtyDelta: number): void {
    if (this.suppressMirrorForReload) return;
    if (!isServerSim("dishware") || !this.cloud) return;
    this.cloud.bumpDishwarePool(kind, tier, cleanDelta, dirtyDelta);
  }

  /** Sweep every (kind, tier) pool entry to the cloud. Used after
   * bulk operations (hydrate from save, adminWashAll) where we'd
   * otherwise have to fire mirrorPool inside the inner loops. */
  private mirrorAllPools(): void {
    if (this.suppressMirrorForReload) return;
    if (!isServerSim("dishware") || !this.cloud) return;
    for (const [tier] of this.plates) this.mirrorPool("plate", tier);
    for (const [tier] of this.glasses) this.mirrorPool("glass", tier);
  }

  /** Push the current state of one dishwasher's batch to the cloud.
   * Same delete-on-zero semantics — empty cycles drop the row.
   * H.93 — Includes per-piece tier CSVs so the server preserves
   * tier through the wash cycle. */
  private mirrorBatch(uid: string): void {
    if (this.suppressMirrorForReload) return;
    if (!isServerSim("dishware") || !this.cloud) return;
    const batch = this.dishwasherBatches.get(uid);
    if (!batch) {
      // Local batch was cleared (cycle finished) — push an empty
      // update so the server deletes its row too.
      this.cloud.updateDishwasherBatch(uid, "", 0, 0, BigInt(0), "", "");
      return;
    }
    this.cloud.updateDishwasherBatch(
      uid,
      batch.defId,
      batch.plates,
      batch.glasses,
      BigInt(Math.round(batch.cycleTimeRemaining * 1000)),
      batch.platesTiers.join(","),
      batch.glassesTiers.join(","),
    );
  }

  /** Latch set during restoreFromCloud / applyCloud* so the per-mutation
   * mirror doesn't bounce the cloud-driven update straight back to the
   * server. Same idea as FurnitureRegistry.suppressMirrorForReload. */
  private suppressMirrorForReload = false;

  /** Phase E read-side flip — adopt the cloud's pool + dishwasher
   * batch rows as the truth when a second device logs in. Wipes local
   * pools (set on cold boot to STARTER counts via hydrate) and replaces
   * them with whatever the cloud holds. Idempotent. */
  restoreFromCloud(): void {
    if (!isServerSim("dishware") || !this.cloud) return;
    const pools = this.cloud.listDishwarePools();
    const batches = this.cloud.listDishwasherBatches();
    if (pools.length === 0 && batches.length === 0) {
      this.log("restoreFromCloud → no cloud rows, keeping local hydrate state");
      return;
    }
    // Phase 9.3 — CLOUD WINS whenever it has rows. The old guard
    // here kept the LOCAL save when it had "gameplay state" and
    // mirrored it UP to the cloud — exactly backwards under Path B:
    // the server keeps washing + dirtying dishes 24/7 (guests use
    // plates, wash trips run, dishwasher batches flush) while the
    // local save is a snapshot from the moment the tab closed.
    // Keeping local on reload (a) silently discarded every dish-state
    // change the server made while away (the "my dirty dishes
    // vanished / changed after reload" bug) and (b) stomped the
    // cloud's correct per-tier clean/dirty distribution with the
    // stale one. The pools.length === 0 early-return above still
    // protects the genuinely-fresh-cloud case (new restaurant or
    // pre-mirror save) — local seeds the cloud exactly once via the
    // backfill path, then the cloud is canonical forever.
    this.suppressMirrorForReload = true;
    try {
      this.plates.clear();
      this.glasses.clear();
      for (const p of pools) {
        const target = p.kind === "plate" ? this.plates : this.glasses;
        target.set(p.tier, { clean: p.clean, dirty: p.dirty });
      }
      // Phase I (H.76) — DO NOT re-baseline lifetime from the loaded
      // pool here.  The old line `lifetimeAddedPlate = getOwned("plate")`
      // was one of two sources of the "534 plates and climbing" bug:
      // whenever cloud or pool had a transient bloated value (from
      // subscription replay, in-flight double-count, etc.), this
      // would lock the bloated count in as the new canonical
      // lifetime, which then propagated forward via save.
      //
      // Lifetime is now ALWAYS derived from STARTER + sum(purchaseLog)
      // via computeLifetimeFromLog().  hydrate() recomputes it on
      // every load.  Cloud restoreFromCloud only updates the pool
      // distribution (clean / dirty / tier breakdown) — never the
      // canonical owned count.
      this.dishwasherBatches.clear();
      for (const b of batches) {
        this.dishwasherBatches.set(b.furnitureUid, {
          defId: b.defId,
          plates: b.plates,
          glasses: b.glasses,
          cycleTimeRemaining: Number(b.cycleTimeRemainingMs) / 1000,
          platesTiers: parseTierCsv(b.platesTiers, b.plates),
          glassesTiers: parseTierCsv(b.glassesTiers, b.glasses),
        });
      }
    } finally {
      this.suppressMirrorForReload = false;
    }
    this.log(`restoreFromCloud → ${pools.length} pool entries, ${batches.length} batches`);
  }

  /** The server holds none of these kinds of dishes (dishStockRules.ts):
   * give it what the player owns of them, all of it in the pool. */
  sendStockToServer(kinds: readonly DishKind[]): void {
    if (!isServerSim("dishware") || !this.cloud || kinds.length === 0) return;
    // Local first, without the per-change bumps; then one absolute write.
    this.suppressMirrorForReload = true;
    try {
      this.reconcileToLifetime([], kinds);
    } finally {
      this.suppressMirrorForReload = false;
    }
    for (const kind of kinds) {
      for (const [tier] of this.poolFor(kind)) this.mirrorPool(kind, tier);
    }
  }

  /** Subscribe to live dishware row changes. Wired by Engine after
   * restoreFromCloud completes. Subsequent cloud-side updates (another
   * device's wash, a tick that flushed the batch) apply immediately so
   * the player sees the count change without a refresh. */
  subscribeToCloudChanges(): void {
    if (!isServerSim("dishware") || !this.cloud) return;
    this.cloud.subscribeDishwarePoolChanges({
      onInsert: (row) => this.applyPoolRow(row),
      onUpdate: (row) => this.applyPoolRow(row),
      onDelete: (kind, tier) => this.applyPoolDelete(kind, tier),
    });
    this.cloud.subscribeDishwasherBatchChanges({
      onInsert: (row) => this.applyBatchRow(row),
      onUpdate: (row) => this.applyBatchRow(row),
      onDelete: (uid) => this.applyBatchDelete(uid),
    });
  }

  /** Apply one (kind, tier) pool update from the cloud. Skips when the
   * local value already matches — own-write echo, no work to do. */
  private applyPoolRow(row: import("../cloud/SpacetimeClient").DishwarePoolRow): void {
    const pool = this.poolFor(row.kind);
    const cur = pool.get(row.tier);
    if (cur && cur.clean === row.clean && cur.dirty === row.dirty) return;

    // Phase I (H.83) — REMOVED the H.78 "reject + push back" path.
    // Per user demand "remove all of these mechanisms".  Cloud wins
    // outright: whatever the row says, the local pool takes.  If
    // the cloud sends a value past lifetime, the next hydrate trims
    // it via reconcilePoolToLifetime; we don't second-guess the
    // subscription mid-flight.  Lifetime stays canonical (STARTER +
    // sum(purchaseLog)) and the trim-only invariant in hydrate
    // corrects any drift on next reload.
    this.suppressMirrorForReload = true;
    try {
      pool.set(row.tier, { clean: row.clean, dirty: row.dirty });
    } finally {
      this.suppressMirrorForReload = false;
    }
  }

  /** Apply a dishware_pool delete (server compacted a zero-count row).
   * Local pool follows by clearing the (kind, tier) entry. */
  private applyPoolDelete(kind: "plate" | "glass", tier: number): void {
    const pool = this.poolFor(kind);
    if (!pool.has(tier)) return;
    this.suppressMirrorForReload = true;
    try {
      pool.delete(tier);
    } finally {
      this.suppressMirrorForReload = false;
    }
  }

  /** Apply one dishwasher_batch row from the cloud. Captures the
   * current cycle-remaining straight from the server — local cycle
   * decay in update() will continue from this snapshot. */
  private applyBatchRow(row: import("../cloud/SpacetimeClient").DishwasherBatchRow): void {
    const cur = this.dishwasherBatches.get(row.furnitureUid);
    const newRemaining = Number(row.cycleTimeRemainingMs) / 1000;
    if (cur && cur.plates === row.plates && cur.glasses === row.glasses
        && Math.abs(cur.cycleTimeRemaining - newRemaining) < 0.05
        && cur.defId === row.defId) {
      return;
    }
    this.suppressMirrorForReload = true;
    try {
      this.dishwasherBatches.set(row.furnitureUid, {
        defId: row.defId,
        plates: row.plates,
        glasses: row.glasses,
        cycleTimeRemaining: newRemaining,
        platesTiers: parseTierCsv(row.platesTiers, row.plates),
        glassesTiers: parseTierCsv(row.glassesTiers, row.glasses),
      });
    } finally {
      this.suppressMirrorForReload = false;
    }
  }

  /** Apply a dishwasher_batch delete (cycle finished server-side or
   * dishwasher was sold). */
  private applyBatchDelete(uid: string): void {
    if (!this.dishwasherBatches.has(uid)) return;
    this.suppressMirrorForReload = true;
    try {
      this.dishwasherBatches.delete(uid);
    } finally {
      this.suppressMirrorForReload = false;
    }
  }

  /** Internal logging helper — keeps the log() callsites tidy and
   * lets us add a global toggle later without touching every emit. */
  private log(msg: string): void {
    this.logger?.(msg);
  }

  /** Total dishware ever added to the inventory. The watcher diffs
   * this against current (clean + dirty + in-flight) to detect leaks. */
  getLifetimeAdded(): number {
    return this.lifetimeAddedPlate + this.lifetimeAddedGlass;
  }
  /** Per-kind lifetime totals for the save snapshot. Restored on
   * hydrate to recover any pieces that leaked during the previous
   * session. */
  getLifetimeAddedByKind(): { plate: number; glass: number } {
    return { plate: this.lifetimeAddedPlate, glass: this.lifetimeAddedGlass };
  }
  private bumpLifetime(kind: DishKind, n: number): void {
    if (n <= 0) return;
    if (kind === "plate") this.lifetimeAddedPlate += n;
    else this.lifetimeAddedGlass += n;
  }

  // washClock removed — Phase 3 replaced the abstract timer-driven
  // wash with explicit waiter trips. Kept the field name in comments
  // for save-file archaeology.

  /** Engine-provided callback that sums FurnitureDef.dishCapacity
   * across every placed non-fridge storage / counter. When absent
   * (early boot, tests) the system falls back to BASE_DISH_CAPACITY
   * only. */
  getStorageBonus?: () => number;

  /** Engine-provided callback returning how many sinks / dishwashers
   * are placed. Dishwashers wash twice as fast as sinks; if no wash
   * station is placed the loop pauses (dirty plates pile up). */
  countWashStations?: () => { sinks: number; dishwashers: number; dishwasherPro: number };

  /** Engine-provided callback fired AFTER a successful wash. GuestSpawner
   * wires this so the matching dirty-plate mesh disappears from the
   * world the same tick the inventory counter ticks up. */
  onDishWashed?: (kind: DishKind, tier: number) => void;

  constructor() {
    this.plates.set(1, { clean: STARTER_PLATE_COUNT, dirty: 0 });
    this.glasses.set(1, { clean: STARTER_GLASS_COUNT, dirty: 0 });
    this.lifetimeAddedPlate = STARTER_PLATE_COUNT;
    this.lifetimeAddedGlass = STARTER_GLASS_COUNT;
  }

  // === Counts ===

  /** Total clean count across all tiers for the given kind. */
  getClean(kind: DishKind): number {
    return sumPool(this.poolFor(kind), "clean");
  }

  /** Total dirty count across all tiers. */
  getDirty(kind: DishKind): number {
    return sumPool(this.poolFor(kind), "dirty");
  }

  /** Total owned (clean + dirty) of all tiers. */
  getOwned(kind: DishKind): number {
    return this.getClean(kind) + this.getDirty(kind);
  }

  /** Total owned plates AND glasses combined — shares the storage cap. */
  getTotalOwned(): number {
    return this.getOwned("plate") + this.getOwned("glass");
  }

  /** Storage cap = base + sum of dishCapacity across placed cabinets. */
  getCapacity(): number {
    const bonus = this.getStorageBonus?.() ?? 0;
    return BASE_DISH_CAPACITY + Math.max(0, bonus);
  }

  /** How much more dishware the player can buy before hitting the cap. */
  getFreeCapacity(): number {
    return Math.max(0, this.getCapacity() - this.getTotalOwned());
  }

  /** Per-tier snapshot for the UI: returns clean + dirty + total for
   * every tier with non-zero stock. Sorted from highest tier down so
   * the prestige tiers list first. */
  getTierBreakdown(kind: DishKind): Array<{ tier: number; clean: number; dirty: number }> {
    const out: Array<{ tier: number; clean: number; dirty: number }> = [];
    for (const [tier, entry] of this.poolFor(kind)) {
      if (entry.clean + entry.dirty <= 0) continue;
      out.push({ tier, clean: entry.clean, dirty: entry.dirty });
    }
    out.sort((a, b) => b.tier - a.tier);
    return out;
  }

  /** Highest tier with at least one clean piece, or null if everything
   * is dirty. Used to derive the "active rating tier" surfaced in UI
   * and for picking which plate to serve next. */
  getActiveTier(kind: DishKind): number | null {
    let best: number | null = null;
    for (const [tier, entry] of this.poolFor(kind)) {
      if (entry.clean <= 0) continue;
      if (best === null || tier > best) best = tier;
    }
    return best;
  }

  // === Mutations ===
  //
  // Phase I (H.91) — All pool writes go through `applyPoolDelta`.
  // Before this refactor, six different functions (reserveOne,
  // markDirty, washOne, addClean, loadDishwasher, flushBatchPiece,
  // plus the reconcile / adminWashAll paths) each manipulated the
  // pool directly AND called mirrorBump separately. Easy to forget
  // one or the other; the H.88 server bug was exactly that — load
  // and flush both decremented dirty because the symmetry wasn't
  // enforced in one place. Now every clean/dirty delta passes
  // through a single function that handles: bounds checking, empty-
  // row pruning, cloud mirror, logging. Any future bug lives in one
  // file, in one function — easy to find, easy to fix.

  /** SOLE pool mutator. Every clean/dirty change in the dishware
   * system goes through here. Apply a (cleanDelta, dirtyDelta)
   * change to the (kind, tier) entry, clamping negative results to
   * zero (with a warning) and deleting the entry when both fields
   * reach zero. Mirrors the delta to the cloud and emits a log line
   * tagged with `source` so the audit trail names what called us.
   *
   * Bulk-reload paths (restoreFromCloud, applyPoolRow, hydrate)
   * still write the pool directly — they're SETS not deltas, and
   * they already suppress the mirror via suppressMirrorForReload. */
  private applyPoolDelta(
    kind: DishKind,
    tier: number,
    cleanDelta: number,
    dirtyDelta: number,
    source: string,
  ): void {
    if (cleanDelta === 0 && dirtyDelta === 0) return;
    const pool = this.poolFor(kind);
    const entry = pool.get(tier) ?? { clean: 0, dirty: 0 };
    const newClean = entry.clean + cleanDelta;
    const newDirty = entry.dirty + dirtyDelta;
    if (newClean < 0 || newDirty < 0) {
      console.warn(
        `[Dishware] negative pool from ${source}: ${kind} t${tier} ` +
        `clean ${entry.clean}${cleanDelta >= 0 ? "+" : ""}${cleanDelta}=${newClean}, ` +
        `dirty ${entry.dirty}${dirtyDelta >= 0 ? "+" : ""}${dirtyDelta}=${newDirty}. ` +
        `Clamping. This is a real bug — please report.`,
      );
    }
    entry.clean = Math.max(0, newClean);
    entry.dirty = Math.max(0, newDirty);
    if (entry.clean === 0 && entry.dirty === 0) {
      pool.delete(tier);
    } else {
      pool.set(tier, entry);
    }
    this.log(
      `[${source}] ${kind} t${tier} ` +
      `clean ${cleanDelta >= 0 ? "+" : ""}${cleanDelta}, ` +
      `dirty ${dirtyDelta >= 0 ? "+" : ""}${dirtyDelta} → ` +
      `clean ${this.getClean(kind)}, dirty ${this.getDirty(kind)}`,
    );
    this.mirrorBump(kind, tier, cleanDelta, dirtyDelta);
  }

  /** Try to reserve one clean piece — picks the highest tier first so
   * the player's nicest plates lead. Returns the tier that was reserved
   * or null when nothing is clean. The serve loop calls this before
   * sending a ticket; if null, the order can't go through. */
  reserveOne(kind: DishKind): number | null {
    const tier = this.getActiveTier(kind);
    if (tier === null) {
      this.log(`reserveOne(${kind}) → null (no clean stock)`);
      return null;
    }
    this.applyPoolDelta(kind, tier, -1, 0, "reserveOne");
    return tier;
  }

  /** Move one piece of the given tier into the dirty pool. Called when
   * a guest finishes their course. */
  markDirty(kind: DishKind, tier: number): void {
    this.applyPoolDelta(kind, tier, 0, +1, "markDirty");
  }

  /** Phase I (H.88 + H.93) — Cycle-complete clean credit. Called
   * once per loaded piece when a dishwasher batch finishes.
   * Increments clean at the SPECIFIC tier the piece was loaded
   * with (via H.93's batch tier tracking) — preserves T5 → T5
   * across a wash cycle instead of degrading to T1.
   *
   * `tierHint`: the tier the piece had when it was loaded. Pass
   * undefined ONLY when the batch is from a pre-H.93 row (no tier
   * info preserved); we fall back to "highest existing tier in
   * pool" which is the legacy degradation behaviour. */
  flushBatchPiece(kind: DishKind, tierHint?: number): void {
    let tier: number;
    if (tierHint !== undefined && tierHint >= 1 && tierHint <= 5) {
      tier = tierHint;
    } else {
      const pool = this.poolFor(kind);
      let bestTier: number | null = null;
      for (const [t] of pool) {
        if (bestTier === null || t > bestTier) bestTier = t;
      }
      tier = bestTier ?? 1;
    }
    this.applyPoolDelta(kind, tier, +1, 0, "flushBatchPiece");
  }

  /** Wash one dirty piece (any tier — picks the highest-tier dirty so
   * VIP plates come back online first). Returns the tier that was
   * washed, or null when there's nothing dirty. */
  washOne(kind: DishKind): number | null {
    const pool = this.poolFor(kind);
    let best: number | null = null;
    for (const [tier, entry] of pool) {
      if (entry.dirty <= 0) continue;
      if (best === null || tier > best) best = tier;
    }
    if (best === null) {
      this.log(`washOne(${kind}) → null (nothing dirty)`);
      return null;
    }
    this.applyPoolDelta(kind, best, +1, -1, "washOne");
    this.onDishWashed?.(kind, best);
    return best;
  }

  /** Add `count` clean pieces of a given tier to the pool. By default
   * caps at the current storage capacity — returns the count actually
   * added so callers can refund the unused portion or show a "no room"
   * warning. Pass `force: true` to bypass the cap; that's used when
   * RESTORING an existing reservation (settleGuestDishes returning an
   * unstarted course's plate) because the dish is already counted in
   * lifetime — dropping it would create a leak. Cap-check is only
   * meaningful for genuinely NEW dishes (buySet). */
  addClean(kind: DishKind, tier: number, count: number, force: boolean = false): number {
    if (count <= 0) return 0;
    let take = count;
    if (!force) {
      const free = this.getFreeCapacity();
      if (free <= 0) {
        this.log(`addClean(${kind}, t${tier}, +${count}) → 0 (capacity full)`);
        return 0;
      }
      take = Math.min(count, free);
    }
    // NOTE: lifetimeAdded is NOT bumped here. addClean is the shared
    // "move into the clean pool" path, used both by buySet (genuinely
    // new dishware) and by GuestSpawner.settleGuestDishes (returning a
    // reservation that was already counted in lifetimeAdded). buySet
    // bumps lifetimeAdded itself so only real purchases inflate the
    // expected total.
    this.applyPoolDelta(kind, tier, +take, 0, force ? "addClean(forced)" : "addClean");
    return take;
  }

  /** Buy ONE set of the given catalog entry. Returns the number of
   * pieces actually added (0 when capacity blocks, setSize on success).
   * Caller is responsible for charging the cost. */
  buySet(set: DishwareSetDef): number {
    const taken = this.addClean(set.kind, set.tier, set.setSize);
    // Only the buy path inflates lifetime totals — settleGuestDishes
    // also calls addClean to return reservations, and those plates were
    // already part of the lifetime when bought.
    this.bumpLifetime(set.kind, taken);
    if (taken > 0) {
      // Append to the immutable purchase log — this is the audit
      // trail the player can use to reconcile their inventory if
      // the in-game pool ever drifts. Combined with STARTER counts
      // it's the ground-truth lifetime.
      this.purchaseLog.push({ kind: set.kind, tier: set.tier, count: taken, at: Date.now() });
    }
    this.log(`buySet(${set.id ?? set.kind}, t${set.tier}, +${taken}) → lifetime ${this.getLifetimeAdded()}`);
    return taken;
  }

  /** Read-only view of the purchase log for debug / admin UI. */
  getPurchaseLog(): readonly { kind: DishKind; tier: number; count: number; at: number }[] {
    return this.purchaseLog;
  }

  /** Phase I (H.94) — Player-invokable single-piece delete. Removes
   * ONE clean (or, if no clean, one dirty) piece of the given
   * (kind, tier), AND decrements lifetime / appends a negative
   * purchase-log entry so the canonical "you should have N" total
   * stays consistent. Use case the user asked for: clear out
   * lower-tier dishware they've outgrown so the storage cap
   * (and the per-tier list) only shows what they actually use.
   *
   * Returns true if a piece was deleted, false if nothing at that
   * tier was available (caller can re-render and the button
   * disappears alongside the now-empty row). */
  deleteOne(kind: DishKind, tier: number): boolean {
    const pool = this.poolFor(kind);
    const entry = pool.get(tier);
    if (!entry) return false;
    if (entry.clean > 0) {
      this.applyPoolDelta(kind, tier, -1, 0, "deleteOne(clean)");
    } else if (entry.dirty > 0) {
      this.applyPoolDelta(kind, tier, 0, -1, "deleteOne(dirty)");
    } else {
      return false;
    }
    // Lifetime tracks "how many should I have"; deleting a piece
    // physically takes one away, so lifetime -- too. purchaseLog
    // mirrors with a negative entry so computeLifetimeFromLog
    // stays consistent (STARTER + sum(log) == lifetime).
    if (kind === "plate") {
      this.lifetimeAddedPlate = Math.max(0, this.lifetimeAddedPlate - 1);
    } else {
      this.lifetimeAddedGlass = Math.max(0, this.lifetimeAddedGlass - 1);
    }
    this.purchaseLog.push({ kind, tier, count: -1, at: Date.now() });
    return true;
  }

  /** SELL-BACK — Record the sale of `count` pieces in the lifetime
   * accounting WITHOUT touching the pool. The pool decrement arrives
   * through the dishware_pool subscription when the server's
   * sell_dishware reducer applies it — mutating the pool here would
   * auto-mirror a SECOND decrement up via bumpDishwarePool (every
   * applyPoolDelta call mirrors), double-deducting server-side.
   *
   * Lifetime drops by `count` and the purchase log gains a negative
   * entry so computeLifetimeFromLog stays consistent (STARTER +
   * sum(log) == lifetime) and the widget's LEAK detector doesn't
   * count sold dishes as leaked. Same accounting deleteOne (H.94)
   * uses, minus the pool write. */
  recordSale(kind: DishKind, tier: number, count: number): void {
    if (count <= 0) return;
    if (kind === "plate") {
      this.lifetimeAddedPlate = Math.max(0, this.lifetimeAddedPlate - count);
    } else {
      this.lifetimeAddedGlass = Math.max(0, this.lifetimeAddedGlass - count);
    }
    this.purchaseLog.push({ kind, tier, count: -count, at: Date.now() });
    this.log(`recordSale(${kind}, t${tier}, -${count}) → lifetime ${this.getLifetimeAdded()} (pool decrement arrives via subscription)`);
  }

  /** Recompute the "expected" lifetime totals straight from STARTER
   * + sum(purchaseLog). This is the canonical formula — if the
   * mutable lifetime counters ever disagree, this is the value
   * they should be reset to. */
  computeLifetimeFromLog(): { plate: number; glass: number } {
    let plate = STARTER_PLATE_COUNT;
    let glass = STARTER_GLASS_COUNT;
    for (const p of this.purchaseLog) {
      if (p.kind === "plate") plate += p.count;
      else glass += p.count;
    }
    // SELL-BACK — sells/deletes append negative counts; clamp at 0 so
    // a pathological log can never drive lifetime below zero (matches
    // the Math.max(0, …) the mutable counters use).
    return { plate: Math.max(0, plate), glass: Math.max(0, glass) };
  }

  /** Phase I (H.83) — Reconcile a kind's pool to canonical lifetime.
   *
   * STRICT TRIM-ONLY policy.  User's words: "remove all of these
   * mechanisms".  The previous H.76 path had two branches — trim
   * when over, TOP UP when under.  The top-up path was the last
   * "restore" mechanism left and it was creating OVER counts
   * (clean + dirty + washing + in_use > lifetime) whenever hydrate
   * fired before the in-flight bucket was reconstructed: it added
   * dishes assuming nothing was in-flight, then the in_use count
   * loaded separately on top of that.
   *
   * The "owned" used for the comparison now includes EVERY state
   * bucket — pool clean + dirty + dishwasher batches' contents +
   * caller-passed in-flight count — so the trim is fair and the
   * top-up is unnecessary.  If owned < lifetime after hydrate, that
   * just means some dishes are in transit and will return through
   * the normal wash cycle.  We DO NOT add anything to the pool to
   * compensate.
   *
   * Only trims if owned strictly > lifetime.  Trim order: highest-
   * tier clean → highest-tier dirty → walk down. */
  private reconcilePoolToLifetime(
    kind: DishKind,
    inFlightForKind: number,
    inFlightByTier?: Map<number, number>,
  ): void {
    const target = kind === "plate" ? this.lifetimeAddedPlate : this.lifetimeAddedGlass;
    const inWash = this.getDishwasherInFlight(kind);
    const owned = this.getOwned(kind) + inWash + inFlightForKind;
    if (owned <= target) return; // nothing to do — DO NOT restore
    const map = kind === "plate" ? this.plates : this.glasses;
    let excess = owned - target;
    // 2026-08 audit — the old trim was TIER-BLIND and walked DOWN from the
    // top tier, so phantom excess minted at T1 (double-settles etc.) was paid
    // for by deleting real T5 pieces: the player's prestige stock eroded while
    // the phantoms survived ("T5 slowly replaced by T1"). Now:
    //   Pass 1 — trim each tier only down to ITS canonical count (starter +
    //     purchaseLog @tier, minus what's legitimately out at that tier), so
    //     the excess is removed exactly where it was minted.
    //   Pass 2 — only if the kind total is somehow still over (tier data
    //     unknown / legacy log), trim LOWEST tier first to protect prestige.
    const canonical = this.canonicalByTier(kind);
    const wash = this.washByTier(kind);
    const trimAtTier = (tier: number, want: number): number => {
      let left = want;
      const e = map.get(tier);
      if (!e) return 0;
      const trimClean = Math.min(left, e.clean);
      if (trimClean > 0) { this.applyPoolDelta(kind, tier, -trimClean, 0, "hydrate-trim"); left -= trimClean; }
      const e2 = map.get(tier);
      if (left > 0 && e2) {
        const trimDirty = Math.min(left, e2.dirty);
        if (trimDirty > 0) { this.applyPoolDelta(kind, tier, 0, -trimDirty, "hydrate-trim"); left -= trimDirty; }
      }
      return want - left;
    };
    for (const tier of Array.from(map.keys()).sort((a, b) => b - a)) {
      if (excess <= 0) break;
      const e = map.get(tier);
      if (!e) continue;
      const out = (wash.get(tier) ?? 0) + (inFlightByTier?.get(tier) ?? 0);
      const desiredPool = Math.max(0, (canonical.get(tier) ?? 0) - out);
      const surplus = e.clean + e.dirty - desiredPool;
      if (surplus > 0) excess -= trimAtTier(tier, Math.min(surplus, excess));
    }
    // Pass 2 — lowest tier first, never the prestige stock.
    for (const tier of Array.from(map.keys()).sort((a, b) => a - b)) {
      if (excess <= 0) break;
      excess -= trimAtTier(tier, excess);
    }
    this.log(`hydrate: trimmed ${owned - target - excess} excess ${kind}(s) → canonical ${target} (was ${owned}: pool+wash+inFlight)`);
  }

  /** Admin: reset both pool and lifetime counters to STARTER +
   * sum(purchaseLog). Sole purpose is undoing the accumulated
   * over-compensation from the pre-fix hydrate bug. Players who
   * sat on that bug for many sessions ended up with hundreds of
   * phantom dishes; this rewinds them to "what you actually
   * bought" without losing the purchase history. */
  reconcileToPurchaseLog(): void {
    const target = this.computeLifetimeFromLog();
    this.plates = new Map();
    this.glasses = new Map();
    this.plates.set(1, { clean: target.plate, dirty: 0 });
    this.glasses.set(1, { clean: target.glass, dirty: 0 });
    this.lifetimeAddedPlate = target.plate;
    this.lifetimeAddedGlass = target.glass;
    this.log(`reconcileToPurchaseLog → ${target.plate} plates, ${target.glass} glasses (starter + ${this.purchaseLog.length} purchases)`);
  }

  /** LEAK / TIER RECOVERY — per-tier, canonical-aware. Used by the
   * manual "Restore missing dishes" button AND the gated auto-restore.
   *
   * The OLD version restored every missing piece as TIER 1, so a leaked
   * T5 came back a T1 — repeated presses bled a high-tier collection down
   * to T1 (the exact bug the user hit: 100 T5 slowly replaced by T1).
   * This version reconciles EACH TIER to its canonical count — starter
   * stock plus the tier recorded in `purchaseLog` for every buy — so a
   * leaked T5 comes back a T5.
   *
   * Per (kind, tier):
   *   canonical[tier]   = starter (tier 1) + Σ purchaseLog buys/sells @tier
   *   out[tier]         = dishes physically away = dishwasher batch @tier
   *                       + in-flight (guest-held) @tier — BOTH carry their
   *                       real tier, so a dish merely out on a table is
   *                       never double-restored
   *   desiredPool[tier] = max(0, canonical - out)   // what the pool should hold
   * Then bring pool[tier] to desiredPool: add clean when short (a leak),
   * trim clean→dirty when long (a wrongly-added / degraded tier).
   *
   * Net effect is TOTAL-PRESERVING toward canonical — it never invents or
   * destroys OWNED dishes, it just puts each back at the tier the purchase
   * log says it belongs. `purchaseLog` + lifetime are never rewritten.
   * Returns { restored, trimmed } for logging. */
  reconcileToLifetime(
    inFlight: ReadonlyArray<{ kind: string; tier: number; count: number }>,
    kinds: readonly DishKind[] = ["plate", "glass"],
  ): { restored: number; trimmed: number } {
    let restored = 0, trimmed = 0;
    for (const kind of kinds) {
      const inFlightByTier = new Map<number, number>();
      for (const e of inFlight) {
        if (e.kind !== kind || e.tier < 1 || e.tier > 5) continue;
        inFlightByTier.set(e.tier, (inFlightByTier.get(e.tier) ?? 0) + e.count);
      }
      const canonical = this.canonicalByTier(kind);
      const wash = this.washByTier(kind);
      const pool = this.poolFor(kind);
      const tiers = new Set<number>([
        ...canonical.keys(), ...pool.keys(), ...inFlightByTier.keys(), ...wash.keys(),
      ]);
      for (const tier of tiers) {
        const out = (inFlightByTier.get(tier) ?? 0) + (wash.get(tier) ?? 0);
        const desiredPool = Math.max(0, (canonical.get(tier) ?? 0) - out);
        const e = pool.get(tier) ?? { clean: 0, dirty: 0 };
        const cur = e.clean + e.dirty;
        if (cur < desiredPool) {
          this.addClean(kind, tier, desiredPool - cur, true); // restore at the RIGHT tier
          restored += desiredPool - cur;
        } else if (cur > desiredPool) {
          let excess = cur - desiredPool;
          const trimClean = Math.min(excess, e.clean);
          if (trimClean > 0) { this.applyPoolDelta(kind, tier, -trimClean, 0, "reconcile-tier"); excess -= trimClean; }
          if (excess > 0) {
            const e2 = pool.get(tier);
            const trimDirty = Math.min(excess, e2?.dirty ?? 0);
            if (trimDirty > 0) this.applyPoolDelta(kind, tier, 0, -trimDirty, "reconcile-tier");
          }
          trimmed += cur - desiredPool;
        }
      }
    }
    this.log(`reconcileToLifetime(per-tier) → restored ${restored}, trimmed ${trimmed}`);
    return { restored, trimmed };
  }

  /** Canonical count PER TIER for a kind = starter stock (tier 1) plus
   * the tier-tagged buys / sells in purchaseLog. The ground truth the
   * reconcile restores toward. Non-positive tiers (fully sold) drop. */
  private canonicalByTier(kind: DishKind): Map<number, number> {
    const m = new Map<number, number>();
    m.set(1, kind === "plate" ? STARTER_PLATE_COUNT : STARTER_GLASS_COUNT);
    for (const p of this.purchaseLog) {
      if (p.kind !== kind) continue;
      m.set(p.tier, (m.get(p.tier) ?? 0) + p.count);
    }
    for (const [t, c] of Array.from(m)) if (c <= 0) m.delete(t);
    return m;
  }

  /** Pieces of a kind currently mid-wash, bucketed by their real tier
   * (dishwasher batches carry per-piece tiers via H.93). Per-tier split
   * of getDishwasherInFlight, for the reconcile's `out` term. */
  private washByTier(kind: DishKind): Map<number, number> {
    const m = new Map<number, number>();
    for (const b of this.dishwasherBatches.values()) {
      const tiers = kind === "plate" ? b.platesTiers : b.glassesTiers;
      for (const t of tiers) m.set(t, (m.get(t) ?? 0) + 1);
    }
    return m;
  }

  // === Wash loop (v1 — timer-driven, replaced by waiter trips later) ===

  /** Wash interval in seconds. Each placed sink shaves 0.6s, each
   * dishwasher 1.5s, each pro dishwasher 2.5s. Floors at 0.5s so
   * even a max-buff kitchen still has visible wash latency. With
   * zero wash stations the interval is Infinity — dirty piles up. */
  getWashInterval(): number {
    const stats = this.countWashStations?.() ?? { sinks: 0, dishwashers: 0, dishwasherPro: 0 };
    const total = stats.sinks + stats.dishwashers + stats.dishwasherPro;
    if (total === 0) return Infinity;
    const base = 4.0;
    const speedup = stats.sinks * 0.6 + stats.dishwashers * 1.5 + stats.dishwasherPro * 2.5;
    return Math.max(0.5, base - speedup);
  }

  /** Tick the background dishwasher cycles. Waiters dropping a piece
   * at a dishwasher add it to that station's batch and walk away; the
   * cycle clock counts down here and flushes every loaded piece to
   * the clean pool when it hits zero. Sink washes happen synchronously
   * via washOne() the moment the waiter finishes scrubbing — those
   * never touch this tick. */
  update(dt: number): void {
    // Phase H cutover — when isServerSim("dishware") is on, the server
    // owns the cycle countdown (H.4 added tick_dishwasher_batch to
    // restaurant_tick). Skip the local countdown entirely so the
    // cloud row's cycle_time_remaining_ms is the only source of truth.
    // The subscription's applyBatchRow updates our local dishwasherBatches
    // map to match each server tick, including the auto-flush on
    // expiry — so the UI / sound effects driven off
    // getDishwasherBatch keep working without local arithmetic.
    if (isServerSim("dishware")) return;
    // Throttle the per-tick batch-time stream to ~1 Hz. Pool updates
    // already fire on every washOne call below, but the batch's
    // cycle_time_remaining_ms otherwise wouldn't update server-side
    // until the cycle completed — leaving subscribers reading a
    // stale "8.4 s remaining" for the entire wash.
    this.batchStreamAccum += dt;
    const streamDue = this.batchStreamAccum >= 1.0;
    if (streamDue) this.batchStreamAccum = 0;
    for (const [uid, batch] of this.dishwasherBatches) {
      const loaded = batch.plates + batch.glasses;
      if (loaded === 0) continue;
      batch.cycleTimeRemaining -= dt;
      if (batch.cycleTimeRemaining > 0) {
        if (streamDue) this.mirrorBatch(uid);
        continue;
      }
      // Cycle complete — all loaded pieces become clean simultaneously.
      // H.93 — flush each piece at the specific tier it was loaded
      // with (taken from the batch's parallel tier arrays). Without
      // this, a T5 plate could come out as T1.
      for (let i = 0; i < batch.plates; i += 1) {
        this.flushBatchPiece("plate", batch.platesTiers[i]);
      }
      for (let i = 0; i < batch.glasses; i += 1) {
        this.flushBatchPiece("glass", batch.glassesTiers[i]);
      }
      batch.plates = 0;
      batch.glasses = 0;
      batch.platesTiers = [];
      batch.glassesTiers = [];
      batch.cycleTimeRemaining = 0;
      this.mirrorBatch(uid); // empty → server deletes the row
    }
  }

  /** Accumulator for the ~1 Hz dishwasher cycle-clock stream. */
  private batchStreamAccum = 0;

  // === Dishwasher batch API (called by the waiter wash trip) ===

  /** Can the named dishwasher accept one more piece of `kind`? Returns
   * false when this dishwasher's batch is already at capacity for
   * that kind. The waiter trip system reads this before claiming a
   * station so a full dishwasher doesn't lock out other waiters. */
  canDishwasherLoad(uid: string, kind: DishKind): boolean {
    return this.canDishwasherLoadN(uid, kind, 1) > 0;
  }

  /** H.95 — Returns how many MORE pieces of `kind` the named
   * dishwasher can accept right now, capped at `max`. Used by the
   * batch-pickup planner to decide how many extras to claim. */
  canDishwasherLoadN(uid: string, kind: DishKind, max: number): number {
    if (max <= 0) return 0;
    const batch = this.dishwasherBatches.get(uid);
    if (!batch) return Math.min(max, DISHWASHER_CAPACITY[kind]);
    const current = kind === "plate" ? batch.plates : batch.glasses;
    const remaining = DISHWASHER_CAPACITY[kind] - current;
    return Math.max(0, Math.min(max, remaining));
  }

  /** Drop one piece into the named dishwasher. Returns false when
   * the batch is full for that kind (callers should fall back to a
   * sink or another dishwasher). The cycle timer extends by
   * washPerItem so a steady drip of plates keeps the cycle running.
   *
   * Phase I (H.88) — Decrements pool[dirty] at load time. The plate
   * is now LOGICALLY inside the batch; pool[dirty] excludes it.
   * Mirrors the server's try_server_wash_load behaviour so both load
   * paths (foreground waiter trip + background server fallback)
   * agree on what pool[dirty] means. Without this, the foreground
   * path would leave pool[dirty] elevated while the batch ALSO
   * counted it — and the widget's account block would double-count
   * the in-batch plates, surfacing as a phantom "OVER N" or, after
   * cycle completion, "LEAK N" depending on flush timing.
   *
   * Returns false WITHOUT touching the pool when the batch is full —
   * caller (StaffRouter) falls back to sink wash, which DOES want
   * pool[dirty] decremented in its own washOne path. */
  loadDishwasher(uid: string, defId: string, kind: DishKind): boolean {
    let batch = this.dishwasherBatches.get(uid);
    if (!batch) {
      batch = {
        defId, plates: 0, glasses: 0, cycleTimeRemaining: 0,
        platesTiers: [], glassesTiers: [],
      };
      this.dishwasherBatches.set(uid, batch);
    } else {
      // If the same uid somehow gets a different def (move / replace),
      // refresh defId so the wash rate matches the placed unit.
      batch.defId = defId;
    }
    const current = kind === "plate" ? batch.plates : batch.glasses;
    if (current >= DISHWASHER_CAPACITY[kind]) return false;
    // Pull one dirty piece (any tier) into the batch via applyPoolDelta
    // — pool dirty -- before we increment batch so accounting is
    // monotonic.
    const pool = this.poolFor(kind);
    let pulledTier: number | null = null;
    let bestTier = -1;
    for (const [tier, entry] of pool) {
      if (entry.dirty <= 0) continue;
      if (tier > bestTier) { bestTier = tier; pulledTier = tier; }
    }
    if (pulledTier !== null) {
      this.applyPoolDelta(kind, pulledTier, 0, -1, "loadDishwasher");
    } else {
      // No matching dirty piece anywhere — load anyway (waiter
      // physically carries one). The flush at cycle end will create
      // a clean piece without a matching dirty source. We default
      // the tier to 1 in that case; flushBatchPiece will see the
      // tier hint and materialise a T1 clean.
      this.log(`loadDishwasher: no dirty ${kind} found in pool — loading anyway, flush will materialise a clean T1 piece`);
      pulledTier = 1;
    }
    if (kind === "plate") {
      batch.plates += 1;
      batch.platesTiers.push(pulledTier);
    } else {
      batch.glasses += 1;
      batch.glassesTiers.push(pulledTier);
    }
    batch.cycleTimeRemaining += dishwasherWashPerItem(defId);
    this.mirrorBatch(uid);
    return true;
  }

  /** Per-uid snapshot — for the StockStatusWidget tooltip and any
   * future "open dishwasher" UI. Returns null when the uid hasn't
   * been loaded yet (empty dishwashers don't have a batch record). */
  getDishwasherBatch(uid: string): { plates: number; glasses: number; cycleTimeRemaining: number } | null {
    const batch = this.dishwasherBatches.get(uid);
    if (!batch) return null;
    return { plates: batch.plates, glasses: batch.glasses, cycleTimeRemaining: batch.cycleTimeRemaining };
  }

  /** Sum of pieces currently mid-wash across every dishwasher. UI
   * uses this to clarify "X dirty (Y in dishwashers)" so the player
   * isn't surprised by the wait between trip end and clean-count tick. */
  getDishwasherInFlight(kind: DishKind): number {
    let n = 0;
    for (const b of this.dishwasherBatches.values()) {
      n += kind === "plate" ? b.plates : b.glasses;
    }
    return n;
  }

  /** Capacity per kind in a single dishwasher. Exposed so UI / tooltips
   * can show "10 / 10 plates" without hardcoding the number. */
  static getDishwasherCapacity(kind: DishKind): number {
    return DISHWASHER_CAPACITY[kind];
  }

  /** Admin / dev-tool: the INVERSE of adminWashAll — soil every CLEAN
   * piece to dirty (pieces stay owned, just no longer clean). Drives clean
   * stock straight to 0 so you can test the "out of clean dishes" service
   * banner AND the server's wash-deadlock override (a waiter breaks off to
   * wash) without waiting for a real rush. Goes through the SOLE mutator so
   * the delta mirrors to the server pool too. */
  adminSoilAll(): void {
    for (const kind of ["plate", "glass"] as const) {
      const map = this.poolFor(kind);
      const tiers = Array.from(map.keys());
      for (const tier of tiers) {
        const e = map.get(tier);
        if (!e || e.clean === 0) continue;
        this.applyPoolDelta(kind, tier, -e.clean, +e.clean, "adminSoilAll");
      }
    }
  }

  /** Admin / dev-tool: move every dirty piece (in pools + dishwasher
   * batches) back into the clean pool. Useful for testing the
   * post-rush "everything is clean again" state without waiting for
   * the wash cycles. */
  adminWashAll(): void {
    // Move dirty → clean for every (kind, tier) via the central
    // mutator. Snapshot keys first because applyPoolDelta may
    // delete entries (when clean+dirty both reach zero) and mutating
    // the map during iteration is undefined.
    for (const kind of ["plate", "glass"] as const) {
      const map = this.poolFor(kind);
      const tiers = Array.from(map.keys());
      for (const tier of tiers) {
        const e = map.get(tier);
        if (!e || e.dirty === 0) continue;
        this.applyPoolDelta(kind, tier, +e.dirty, -e.dirty, "adminWashAll");
      }
    }
    // Drain dishwasher batches → clean pool through the same
    // flushBatchPiece path used at normal cycle completion,
    // preserving per-piece tier (H.93).
    for (const [uid, batch] of this.dishwasherBatches) {
      for (let i = 0; i < batch.plates; i += 1) {
        this.flushBatchPiece("plate", batch.platesTiers[i]);
      }
      for (let i = 0; i < batch.glasses; i += 1) {
        this.flushBatchPiece("glass", batch.glassesTiers[i]);
      }
      batch.plates = 0;
      batch.glasses = 0;
      batch.platesTiers = [];
      batch.glassesTiers = [];
      batch.cycleTimeRemaining = 0;
      this.mirrorBatch(uid);
    }
    this.log(`adminWashAll → clean p${this.getClean("plate")}/g${this.getClean("glass")}, dirty p${this.getDirty("plate")}/g${this.getDirty("glass")}`);
  }

  // === Save / load ===

  /** Compact serialisation for the save file: per-kind list of
   * { tier, clean, dirty } entries. Empty pools omit themselves so a
   * freshly-saved game stays small. */
  snapshot(): { plates: Array<[number, number, number]>; glasses: Array<[number, number, number]> } {
    return {
      plates: poolToTriples(this.plates),
      glasses: poolToTriples(this.glasses),
    };
  }

  /** Re-hydrate from a saved snapshot. Unknown / corrupted entries are
   * silently dropped (we still want the player to be able to load).
   *
   * Dirty pieces in the save are auto-washed on load: we move them
   * back to the clean pool. The mesh positions aren't persisted, so
   * leaving the dirty count high would mean those plates are "stuck"
   * in inventory — no mesh on the table for the waiter to claim, so
   * the wash loop can never drain them. Mental model: while you were
   * away, someone cleaned up. */
  hydrate(
    save: { plates?: Array<[number, number, number]>; glasses?: Array<[number, number, number]> } | null | undefined,
    inFlight?: Array<{ kind: string; tier: number; count: number }>,
    lifetime?: { plate?: number; glass?: number },
    purchaseLog?: Array<{ kind: string; tier: number; count: number; at?: number }>,
  ): void {
    this.plates = new Map();
    this.glasses = new Map();
    if (save?.plates) triplesToPool(save.plates, this.plates);
    if (save?.glasses) triplesToPool(save.glasses, this.glasses);
    if (this.plates.size === 0) this.plates.set(1, { clean: STARTER_PLATE_COUNT, dirty: 0 });
    if (this.glasses.size === 0) this.glasses.set(1, { clean: STARTER_GLASS_COUNT, dirty: 0 });
    autoWashPool(this.plates);
    autoWashPool(this.glasses);
    // === Phase I (H.76) — Canonical accounting via purchaseLog ===
    //
    // Per Dunnin's specification ("started with X, bought Y, total
    // = X+Y"), lifetime is ALWAYS computed from STARTER +
    // sum(purchaseLog).  The save's `lifetime` field is no longer
    // trusted — it could be bloated from the legacy "subscription
    // bump" + "restoreFromCloud re-baseline" bugs that ratcheted
    // counts upward across sessions.  purchaseLog is the
    // immutable audit trail of what the player actually bought;
    // it can only grow via buySet (one append per purchase).

    // Step 1 — load the audit log.
    //
    // SELL-BACK — negative counts are VALID entries: deleteOne (H.94)
    // and recordSale append `count: -n` so sold / deleted pieces stay
    // subtracted from the canonical lifetime. The old `p.count > 0`
    // filter silently dropped them on reload, which resurrected every
    // sold dish as a phantom LEAK after the next hydrate. Only
    // zero-count rows are junk.
    const sawLogField = Array.isArray(purchaseLog);
    if (sawLogField) {
      this.purchaseLog = purchaseLog!
        .filter((p) => p && typeof p.tier === "number" && typeof p.count === "number"
          && p.tier >= 1 && p.tier <= 5 && p.count !== 0)
        .map((p) => ({
          kind: p.kind === "glass" ? "glass" : "plate" as DishKind,
          tier: Math.floor(p.tier),
          count: Math.floor(p.count),
          at: typeof p.at === "number" ? p.at : 0,
        }));
    } else {
      this.purchaseLog = [];
    }

    // Step 2 — if the save predates the purchaseLog field (legacy
    // user), synthesize a single retroactive entry from whatever
    // is in the pool right now MINUS the starter.  That preserves
    // their existing dishes as "things they bought back then" so
    // we don't zero them out.  Going forward, future buys append
    // normally.
    //
    // We ONLY synthesize for true legacy (sawLogField=false).  If
    // the save HAS a purchaseLog field but it's empty, treat that
    // as "user hasn't bought anything yet" — STARTER counts apply.
    if (!sawLogField) {
      const platesBeyondStarter = Math.max(0, this.getOwned("plate") - STARTER_PLATE_COUNT);
      const glassesBeyondStarter = Math.max(0, this.getOwned("glass") - STARTER_GLASS_COUNT);
      if (platesBeyondStarter > 0) {
        this.purchaseLog.push({ kind: "plate", tier: 1, count: platesBeyondStarter, at: 0 });
      }
      if (glassesBeyondStarter > 0) {
        this.purchaseLog.push({ kind: "glass", tier: 1, count: glassesBeyondStarter, at: 0 });
      }
      if (platesBeyondStarter > 0 || glassesBeyondStarter > 0) {
        this.log(`legacy save without purchaseLog — synthesized ${platesBeyondStarter} plate(s) + ${glassesBeyondStarter} glass(es) into the log`);
      }
    }

    // Step 3 — derive lifetime from the (possibly-just-synthesized) log.
    const target = this.computeLifetimeFromLog();
    this.lifetimeAddedPlate = target.plate;
    this.lifetimeAddedGlass = target.glass;

    // Step 4 — Phase I (H.83) — TRIM-ONLY reconcile.  The "top up
    // missing" branch is GONE per user demand "remove all of these
    // mechanisms".  We pass the saved in-flight count so trim
    // sees the full owned picture (pool + dishwasher + in-flight)
    // before deciding.  If owned <= lifetime: do nothing.  Pool
    // can be temporarily UNDER lifetime when dishes are out in
    // customer hands or mid-wash — that's normal flow, not a leak.
    let inFlightPlates = 0;
    let inFlightGlasses = 0;
    const inFlightPlateTiers = new Map<number, number>();
    const inFlightGlassTiers = new Map<number, number>();
    if (Array.isArray(inFlight)) {
      for (const e of inFlight) {
        if (e.kind === "plate") {
          inFlightPlates += e.count;
          inFlightPlateTiers.set(e.tier, (inFlightPlateTiers.get(e.tier) ?? 0) + e.count);
        } else if (e.kind === "glass") {
          inFlightGlasses += e.count;
          inFlightGlassTiers.set(e.tier, (inFlightGlassTiers.get(e.tier) ?? 0) + e.count);
        }
      }
    }
    // 2026-08 audit — when the CLOUD already has dishware rows, the server is
    // the pool's truth and this hydrate is just seeding a local snapshot that
    // restoreFromCloud/applyPoolRow will overwrite moments later. The old code
    // still pushed the save blob's counts up ABSOLUTELY (mirrorAllPools) and
    // mirrored the trim deltas — on a cross-device login that rewrote the live
    // server pool with hours-stale numbers, wiping every refund the server made
    // since the other device's last save (then "LEAK N" appeared). Suppress ALL
    // mirroring for this hydrate when cloud rows exist; the one legit absolute
    // push left is the FIRST-EVER backfill (no cloud rows yet).
    const cloudHasPools =
      isServerSim("dishware") && !!this.cloud && this.cloud.listDishwarePools().length > 0;
    const prevSuppress = this.suppressMirrorForReload;
    if (cloudHasPools) this.suppressMirrorForReload = true;
    try {
      this.reconcilePoolToLifetime("plate", inFlightPlates, inFlightPlateTiers);
      this.reconcilePoolToLifetime("glass", inFlightGlasses, inFlightGlassTiers);
    } finally {
      this.suppressMirrorForReload = prevSuppress;
    }

    void lifetime; // save's lifetime field is ignored — canonical is from log
    this.log(`hydrate → clean p${this.getClean("plate")}/g${this.getClean("glass")}, dirty p${this.getDirty("plate")}/g${this.getDirty("glass")}, lifetime p${this.lifetimeAddedPlate}/g${this.lifetimeAddedGlass} (canonical), log entries: ${this.purchaseLog.length}${cloudHasPools ? " · cloud has rows — hydrate mirror suppressed" : ""}`);
    // Phase E — push the post-hydrate pool snapshot to the cloud so
    // subscribers see the loaded restaurant's dish inventory without waiting
    // for the first per-action mutation. FIRST-EVER backfill only — when the
    // cloud already has rows they are the truth (see above), so a saved
    // game loaded late must not stay on screen over them.
    if (cloudHasPools) this.restoreFromCloud();
    else this.mirrorAllPools();
  }

  // === Rating bonus ===

  /** Satisfaction bonus contributed by serving one plate / glass of
   * the given tier. Used by GuestSpawner.finalizeVisit to bump the
   * customer's average per-course satisfaction in line with the tier
   * of dishware actually served. */
  satisfactionFor(kind: DishKind, tier: number): number {
    return dishSatisfactionForTier(kind, tier);
  }

  private poolFor(kind: DishKind): Map<number, { clean: number; dirty: number }> {
    return kind === "plate" ? this.plates : this.glasses;
  }
}

function sumPool(pool: Map<number, { clean: number; dirty: number }>, key: "clean" | "dirty"): number {
  let n = 0;
  for (const entry of pool.values()) n += entry[key];
  return n;
}

function poolToTriples(pool: Map<number, { clean: number; dirty: number }>): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  for (const [tier, entry] of pool) {
    if (entry.clean === 0 && entry.dirty === 0) continue;
    out.push([tier, entry.clean, entry.dirty]);
  }
  return out;
}

/** Move every dirty piece in the pool back to clean. Called from
 * hydrate so save / load doesn't strand inventory in a state where
 * dirty pieces exist but no mesh on a table backs them — the wash
 * loop would never find one to claim. */
function autoWashPool(pool: Map<number, { clean: number; dirty: number }>): void {
  for (const entry of pool.values()) {
    if (entry.dirty > 0) {
      entry.clean += entry.dirty;
      entry.dirty = 0;
    }
  }
}

function triplesToPool(triples: Array<[number, number, number]>, into: Map<number, { clean: number; dirty: number }>): void {
  for (const [tier, clean, dirty] of triples) {
    if (typeof tier !== "number" || tier < 1 || tier > 5) continue;
    const c = Math.max(0, Math.floor(typeof clean === "number" ? clean : 0));
    const d = Math.max(0, Math.floor(typeof dirty === "number" ? dirty : 0));
    if (c + d <= 0) continue;
    into.set(tier, { clean: c, dirty: d });
  }
}

/** Save format slice — exported so SaveSystem can declare the field. */
export interface DishwareSaveSlice {
  plates: Array<[number, number, number]>;
  glasses: Array<[number, number, number]>;
}
