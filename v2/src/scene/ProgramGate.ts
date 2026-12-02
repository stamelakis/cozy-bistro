import * as THREE from "three";
import { maxProgramsInFlight, nextStalledMs, renderGateStep } from "../game/graphicsWarmupRules";

/**
 * Keeps the page from freezing while the graphics card builds its programs
 * (step B of docs/decisions/loading-speed.md; the rules and why:
 * game/graphicsWarmupRules.ts).
 *
 * Engine.tick asks `mayDraw()` right before every `renderer.render`:
 *
 *  1. Anything that became visible since the last look (the whole scene on
 *     the first frame, later a people model or a piece of furniture that
 *     finished loading) is put in a queue. From the queue, objects are handed
 *     to `renderer.compile` A FEW AT A TIME. That creates their programs and
 *     returns at once; the graphics card builds them in the background
 *     (KHR_parallel_shader_compile).
 *  2. While something visible still waits in the queue, or needs a program
 *     that is not built, the answer is "do not draw". The picture on screen
 *     stays as it is, the page stays responsive. Programs for hidden things
 *     (upper floors, the roof) never hold the picture back.
 *
 * Without step 2, three.js asks the graphics card for the program inside
 * `render` and the page waits for it, frozen (24-37 s on a first visit
 * before 2 Dec 2026).
 *
 * WHY A FEW AT A TIME. Handing over all ~20 programs in one go (one
 * `compile(scene)`, or three's own `compileAsync`) was tried first and still
 * froze the page for about 3 s (measured 2 Dec 2026, browser trace): the
 * browser builds programs on a small pool of worker threads that it also
 * needs to draw the PAGE (loading bar, login form). With every worker busy on
 * a 1-second program, drawing the page waited in the same line. Keeping the
 * number in flight low leaves workers free. Do not "simplify" this back.
 *
 * Do NOT replace this with one `compileAsync` at start for a second reason:
 * the people models and the furniture arrive seconds later and froze the
 * page again, right when a visitor is typing in the login form.
 *
 * A browser without background building reports every program as ready at
 * once, so this class then changes nothing (the page waits as before).
 *
 * THREE MORE THINGS three.js does inside the first `render`, all at once,
 * which froze the page for 0.6-1.6 s in the middle of the visitor typing.
 * Here they are done before the picture, a little per frame:
 *  - the outline of a people model (every corner of the model, moved by its
 *    bones; 11 models took 0.6 s): `measurePeopleModels`;
 *  - sending each texture to the graphics card: `uploadTextures`;
 *  - asking the graphics card for each finished program's inputs
 *    (`setUpReadyPrograms`).
 *
 * AND THE FIRST PICTURE ITSELF IS DRAWN IN SLICES (`drawFirstPictureInSlices`).
 * The first time a program is really used, the graphics driver prepares it
 * once more on its own side; with the whole scene in one frame that stopped
 * the browser's drawing for 0.6-0.8 s, in some runs 3-4 s (browser trace,
 * 2 Dec 2026: one long "SwapBuffers" in the graphics process). So the first
 * picture is built up over some twenty frames, one program's objects per
 * frame, behind the loading screen / the login form; then the real picture
 * is drawn. Only the very first picture: later arrivals are small.
 */

type GateProgram = { isReady(): boolean; getUniforms(): unknown; getAttributes(): unknown };
type Marked = THREE.Object3D & { __cbGate?: unknown; __cbGateV?: number };
type Drawable = THREE.Object3D & {
  material?: THREE.Material | THREE.Material[];
  geometry?: THREE.BufferGeometry;
};

/** Time one frame may spend handing objects over. Most hand-overs find the
 * program already there and cost a fraction of a millisecond. */
const HAND_OVER_BUDGET_MS = 5;

/** Time one frame may spend measuring people models. One is always measured
 * (about 50 ms for a big one), more only while there is time left. */
const MEASURE_BUDGET_MS = 8;

/** Time one frame may spend sending textures to the graphics card. One is
 * always sent, more only while there is time left. */
const TEXTURE_BUDGET_MS = 6;

/** The first picture is drawn in slices by giving the camera, the lights
 * and one slice of objects a layer of their own for one frame. The game uses
 * no other layers (if it ever does: pick a free one here). */
const FIRST_DRAW_LAYER = 31;
/** At most this many objects in one slice. */
const FIRST_DRAW_SLICE = 150;

/** The first frames do nothing at all. Building the scene has just kept the
 * page busy for 0.6-1 s; the first look at it costs another 0.4 s (queueing
 * everything, the first big texture). Back to back that was one freeze of
 * 1.2-1.5 s; with a frame in between the browser draws the page once. */
const FRAMES_TO_BREATHE = 2;

type PeopleModel = THREE.SkinnedMesh;

function isDrawable(o: THREE.Object3D): o is Drawable {
  const d = o as unknown as { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
  return d.isMesh === true || d.isPoints === true || d.isLine === true || d.isSprite === true;
}

/** What "already looked at" means for one object: its material at that
 * moment (a swapped material is new work), or `true` for a plain group... */
function markOf(o: THREE.Object3D): unknown {
  return isDrawable(o) ? (o.material ?? true) : true;
}

/** ...and that material's version: `material.needsUpdate = true` (a wall
 * turned see-through, say) makes three.js pick a program again. */
function versionOf(o: THREE.Object3D): number {
  if (!isDrawable(o)) return 0;
  const m = o.material;
  if (!m) return 0;
  if (!Array.isArray(m)) return m.version;
  let v = 0;
  for (let i = 0; i < m.length; i++) v += m[i]?.version ?? 0;
  return v;
}

/** A kind of program is waiting in the hidden queue only / is in the visible
 * queue or was handed over. */
const QUEUED_HIDDEN = 1;
const QUEUED_VISIBLE = 2;

const geometrySigs = new WeakMap<THREE.BufferGeometry, string>();

/** Everything about a geometry that changes which program three.js picks
 * (WebGLPrograms.getParameters): which attributes exist, a 4-part colour,
 * morph targets. */
function geometrySig(g: THREE.BufferGeometry): string {
  let sig = geometrySigs.get(g);
  if (sig !== undefined) return sig;
  const attrs = g.attributes ?? {};
  const morph = g.morphAttributes ?? {};
  const colour = attrs.color ? (attrs.color as THREE.BufferAttribute).itemSize : 0;
  const morphPart = Object.keys(morph).sort().map((k) => `${k}${morph[k]?.length ?? 0}`).join(",");
  sig = `${Object.keys(attrs).sort().join(",")}/${colour}/${morphPart}`;
  geometrySigs.set(g, sig);
  return sig;
}

/** Everything about the object itself that changes the program. */
function kindSig(o: THREE.Object3D): string {
  const k = o as unknown as {
    isSkinnedMesh?: boolean; isInstancedMesh?: boolean; isBatchedMesh?: boolean;
    isPoints?: boolean; isLine?: boolean; isSprite?: boolean;
    instanceColor?: unknown; morphTexture?: unknown; _colorsTexture?: unknown;
  };
  return (k.isSkinnedMesh ? "s" : "") + (k.isInstancedMesh ? "i" : "") + (k.isBatchedMesh ? "b" : "")
    + (k.isPoints ? "p" : "") + (k.isLine ? "l" : "") + (k.isSprite ? "t" : "")
    + (k.instanceColor ? "c" : "") + (k.morphTexture ? "m" : "") + (k._colorsTexture ? "C" : "");
}

export class ProgramGate {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly maxInFlight: number;
  private readonly fresh: THREE.Object3D[] = [];
  /** Objects whose program has to exist before the picture may be drawn. */
  private readonly visibleQueue: Drawable[] = [];
  private visibleAt = 0;
  /** Hidden objects (upper floors, the roof): handed over when nothing
   * visible waits. They never hold the picture back. */
  private readonly hiddenQueue: Drawable[] = [];
  private hiddenAt = 0;
  /** "material + kind of geometry + kind of object" already queued: a second
   * object with the same three gets the same program, so one is enough.
   * EXCEPT when the first one was hidden and this one is visible: the hidden
   * queue is served last, so the visible one is queued as well. (Missing
   * this let the first picture be drawn with a wall material whose program
   * did not exist yet: a 1.3 s freeze, seen 2 Dec 2026.) */
  private readonly queuedKeys = new Map<string, number>();
  /** One pass over the whole scene is owed once the queues are empty (after
   * the first frame, or when an object could not be handed over alone). It
   * finds what the keys above may have missed. */
  private wholePassDue = false;
  /** Something VISIBLE waits for that pass, so the picture waits too. */
  private holdForWholePass = false;
  /** A queued object was taken out of the scene before its turn (the game
   * rebuilds parts of the scene while it loads). Other objects with the same
   * material were NOT queued because that one was, so everything is looked at
   * once more. (Missing this froze the first picture for 0.8-1.3 s in two
   * runs out of three, 2 Dec 2026.) */
  private rescanDue = false;
  /** Visible objects queued / handed over since the queue was last empty:
   * what the loading bar shows. */
  private barTotal = 0;
  private barDone = 0;
  /** People models whose outline three.js would measure inside `render`. */
  private readonly toMeasure: PeopleModel[] = [];
  /** Textures of visible objects that `render` would send to the graphics
   * card, and the ones already queued (by id and version). */
  private readonly toUpload: THREE.Texture[] = [];
  private readonly queuedTextures = new Set<string>();
  /** Programs whose inputs have been asked for. */
  private readonly setUp = new WeakSet<object>();
  /** The slices of the first picture still to draw (null = not cut yet). */
  private firstDraw: Drawable[][] | null = null;
  private firstDrawDone = false;
  /** Frames seen so far (counted up to FRAMES_TO_BREATHE). */
  private framesSeen = 0;
  private stalledMs = 0;
  private lastCheckAt = 0;
  private workBefore = 0;
  private holding = false;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.maxInFlight = maxProgramsInFlight(navigator.hardwareConcurrency ?? 0);
  }

  /** True while the picture is being held back for a program. */
  isHolding(): boolean {
    return this.holding;
  }

  /** For the loading bar: of `total` kinds of visible object, `ready` have
   * their program built. Programs still being built count as not done. */
  progress(): { ready: number; total: number } {
    return { ready: Math.max(0, this.barDone - this.countPending()), total: this.barTotal };
  }

  /** May `renderer.render(scene, camera)` run now without waiting for the
   * graphics card? Call once per frame, right before the render. */
  mayDraw(scene: THREE.Scene, camera: THREE.Camera): boolean {
    if (this.framesSeen < FRAMES_TO_BREATHE) {
      this.framesSeen++;
      this.holding = true;
      return false;
    }
    this.queueNewObjects(scene);
    this.handOver(scene, camera);
    // After the first picture a program that is built but not set up no
    // longer holds the picture: `render` sets it up on first use.
    const leftToSetUp = this.setUpReadyPrograms(this.countPending() === 0);
    const notSetUp = this.firstDrawDone ? 0 : leftToSetUp;
    this.uploadTextures();
    this.measurePeopleModels(scene);

    const pending = this.countPending();
    // The usual frame: nothing queued, everything built. No second look at
    // the scene.
    const neededPending = this.visibleLeft() + this.toMeasure.length + this.toUpload.length + notSetUp
      + (this.holdForWholePass ? 1 : 0) + (this.rescanDue ? 1 : 0)
      + (pending === 0 ? 0 : this.countNeededPending(scene));
    const work = pending + this.visibleLeft() + this.hiddenLeft() + this.toMeasure.length
      + this.toUpload.length + notSetUp;

    const now = performance.now();
    this.stalledMs = nextStalledMs({
      stalledMs: this.stalledMs,
      sinceLastCheckMs: now - this.lastCheckAt,
      workBefore: this.workBefore,
      workNow: work,
      wasHolding: this.holding,
    });
    this.lastCheckAt = now;
    this.workBefore = work;

    const step = renderGateStep({ neededPending, stalledMs: this.stalledMs });
    if (step === "draw" && neededPending > 0) {
      // The way out (a driver that hangs): stop queueing, draw the old way.
      console.warn(`[ProgramGate] ${neededPending} program(s) not ready after a long wait; drawing anyway`);
      this.clearQueues();
    }
    this.holding = step === "hold" || this.drawFirstPictureInSlices(scene, camera);
    return !this.holding;
  }

  private programs(): GateProgram[] {
    return (this.renderer.info.programs ?? []) as unknown as GateProgram[];
  }

  private countPending(): number {
    let pending = 0;
    for (const p of this.programs()) if (!p.isReady()) pending++;
    return pending;
  }

  private visibleLeft(): number { return this.visibleQueue.length - this.visibleAt; }
  private hiddenLeft(): number { return this.hiddenQueue.length - this.hiddenAt; }

  private clearQueues(): void {
    this.visibleQueue.length = 0; this.visibleAt = 0;
    this.hiddenQueue.length = 0; this.hiddenAt = 0;
    this.wholePassDue = false;
    this.holdForWholePass = false;
    this.rescanDue = false;
    this.toMeasure.length = 0;
    this.toUpload.length = 0;
  }

  /** Step 1a: find what became visible since the last look and queue one
   * object per kind of program. */
  private queueNewObjects(scene: THREE.Scene): void {
    if (this.rescanDue) {
      this.rescanDue = false;
      this.queueSubtree(scene, true);
    }
    this.fresh.length = 0;
    this.collectFresh(scene);
    if (this.fresh.length === 0) return;
    if (this.fresh[0] === scene) this.wholePassDue = true;
    for (const root of this.fresh) this.queueSubtree(root, true);
    this.fresh.length = 0;
  }

  /** Visible objects not looked at yet (new, shown for the first time, or
   * with a changed material). */
  private collectFresh(o: Marked): void {
    if (!o.visible) return;
    if (o.__cbGate !== markOf(o) || o.__cbGateV !== versionOf(o)) {
      this.fresh.push(o);
      return;
    }
    const kids = o.children;
    for (let i = 0; i < kids.length; i++) this.collectFresh(kids[i]);
  }

  /** Queues a new object and everything under it. Only what is visible is
   * marked as looked at: a hidden part is queued for later, and looked at
   * again the day it is shown. */
  private queueSubtree(o: Marked, parentVisible: boolean): void {
    const visible = parentVisible && o.visible;
    if (visible) { o.__cbGate = markOf(o); o.__cbGateV = versionOf(o); }
    const person = o as unknown as PeopleModel;
    if (visible && person.isSkinnedMesh && person.frustumCulled && person.boundingSphere === null && person.skeleton) {
      this.toMeasure.push(person);
    }
    const d = o as Drawable;
    if (isDrawable(o) && d.material) {
      const g = d.geometry ? geometrySig(d.geometry) : "";
      const kind = kindSig(o);
      const mats = Array.isArray(d.material) ? d.material : [d.material];
      const want = visible ? QUEUED_VISIBLE : QUEUED_HIDDEN;
      let isNew = false;
      for (const m of mats) {
        if (!m) continue;
        const key = `${m.id}@${m.version}|${g}|${kind}`;
        if ((this.queuedKeys.get(key) ?? 0) >= want) continue;
        this.queuedKeys.set(key, want);
        isNew = true;
        if (visible) this.queueTextures(m);
      }
      if (isNew) {
        if (visible) { this.visibleQueue.push(d); this.barTotal++; }
        else this.hiddenQueue.push(d);
      }
    }
    const kids = o.children;
    for (let i = 0; i < kids.length; i++) this.queueSubtree(kids[i], visible);
  }

  /** Step 1b: hand queued objects to the graphics card, never more than
   * `maxInFlight` programs being built at the same time. */
  private handOver(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.visibleLeft() === 0 && this.hiddenLeft() === 0 && !this.wholePassDue) return;
    const startedAt = performance.now();
    try {
      // Hidden things wait until the first picture is on screen: they would
      // only make it later.
      const hiddenToo = this.firstDrawDone || this.holdForWholePass;
      while (this.visibleLeft() > 0 || (hiddenToo && this.hiddenLeft() > 0)) {
        if (this.countPending() >= this.maxInFlight) return;
        if (performance.now() - startedAt > HAND_OVER_BUDGET_MS) return;
        const fromVisible = this.visibleLeft() > 0;
        const o = fromVisible ? this.visibleQueue[this.visibleAt++] : this.hiddenQueue[this.hiddenAt++];
        if (fromVisible) this.barDone++;
        if (!isUnder(o, scene)) {
          // Taken out of the scene while it waited. If it comes back it is
          // new again.
          (o as Marked).__cbGate = undefined;
          this.forgetKeys(o);
          this.rescanDue = true;
          continue;
        }
        if (hasVisibleLight(o)) {
          // `compile(part, camera, scene)` counts the lights inside `part`
          // on top of the scene's own, which already has them. A different
          // number of lights is a different (wrong, and huge) program, so
          // such an object waits for the whole-scene pass.
          this.wholePassDue = true;
          if (fromVisible) this.holdForWholePass = true;
          continue;
        }
        this.renderer.compile(o, camera, scene);
      }
      if (this.hiddenLeft() > 0) return;
      this.visibleQueue.length = 0; this.visibleAt = 0;
      this.hiddenQueue.length = 0; this.hiddenAt = 0;
      if (this.wholePassDue && this.countPending() < this.maxInFlight) {
        this.wholePassDue = false;
        this.holdForWholePass = false;
        this.renderer.compile(scene, camera);
      }
    } catch (e) {
      // Not fatal: `render` builds whatever is missing, the old way.
      console.warn("[ProgramGate] handing programs to the graphics card failed:", e);
      this.clearQueues();
    }
  }

  /** Every texture a material uses (colour, normal, roughness...). */
  private queueTextures(m: THREE.Material): void {
    const slots = m as unknown as Record<string, unknown>;
    for (const name in slots) {
      const t = slots[name] as THREE.Texture | null;
      if (!t || typeof t !== "object" || t.isTexture !== true) continue;
      if ((t as unknown as { isRenderTargetTexture?: boolean }).isRenderTargetTexture) continue;
      const key = `${t.id}@${t.version}`;
      if (this.queuedTextures.has(key)) continue;
      this.queuedTextures.add(key);
      // Version 0 = the picture has not arrived yet: nothing to send.
      if (t.version > 0) this.toUpload.push(t);
    }
  }

  /** `initTexture` is what `render` does on first use of a texture. */
  private uploadTextures(): void {
    if (this.toUpload.length === 0) return;
    const startedAt = performance.now();
    try {
      do {
        this.renderer.initTexture(this.toUpload.pop() as THREE.Texture);
      } while (this.toUpload.length > 0 && performance.now() - startedAt < TEXTURE_BUDGET_MS);
    } catch (e) {
      // Not fatal: `render` sends whatever is left.
      console.warn("[ProgramGate] sending a texture to the graphics card failed:", e);
      this.toUpload.length = 0;
    }
  }

  /** Asks the graphics card for the inputs of ONE finished program per frame
   * (three.js does it on first use; each is a question-and-answer with the
   * graphics process, 5-20 ms). Returns how many are still to do.
   * Only while the graphics process is `quiet` (no program being built): a
   * question waits behind everything it was handed before, and asked right
   * at the start it kept the page waiting 0.35-0.5 s (measured). */
  private setUpReadyPrograms(quiet: boolean): number {
    let left = 0;
    let done = !quiet;
    for (const p of this.programs()) {
      if (this.setUp.has(p) || !p.isReady()) continue;
      if (done) { left++; continue; }
      done = true;
      this.setUp.add(p);
      try { p.getUniforms(); p.getAttributes(); } catch { /* `render` reports it */ }
    }
    return left;
  }

  /** Draws one slice of the first picture. True while slices are left (the
   * real picture has to wait). */
  private drawFirstPictureInSlices(scene: THREE.Scene, camera: THREE.Camera): boolean {
    if (this.firstDrawDone) return false;
    const lights: THREE.Object3D[] = [];
    scene.traverse((o) => { if ((o as THREE.Light).isLight) lights.push(o); });
    try {
      if (this.firstDraw === null) this.firstDraw = this.sliceVisibleScene(scene);
      const slice = this.firstDraw.pop();
      if (!slice) {
        this.firstDrawDone = true;
        this.firstDraw = null;
        for (const l of lights) l.layers.disable(FIRST_DRAW_LAYER);
        return false;
      }
      // The lights must be in the slice's layer too: fewer lights would be a
      // different (new) program for every material.
      for (const l of lights) l.layers.enable(FIRST_DRAW_LAYER);
      const cameraLayers = camera.layers.mask;
      for (const o of slice) o.layers.enable(FIRST_DRAW_LAYER);
      camera.layers.set(FIRST_DRAW_LAYER);
      try {
        this.renderer.render(scene, camera);
      } finally {
        camera.layers.mask = cameraLayers;
        for (const o of slice) o.layers.disable(FIRST_DRAW_LAYER);
      }
      return true;
    } catch (e) {
      // Not fatal: the real picture is drawn in one go, the old way.
      console.warn("[ProgramGate] drawing the first picture in slices failed:", e);
      this.firstDrawDone = true;
      this.firstDraw = null;
      for (const l of lights) l.layers.disable(FIRST_DRAW_LAYER);
      return false;
    }
  }

  /** Everything visible, cut into slices: the objects of one program
   * together, so a frame meets at most one new program. Drawn from the end. */
  private sliceVisibleScene(scene: THREE.Scene): Drawable[][] {
    const props = this.renderer.properties as unknown as {
      get(m: THREE.Material): { currentProgram?: object };
    };
    const byProgram = new Map<object | null, Drawable[]>();
    scene.traverseVisible((o) => {
      if (!isDrawable(o) || !o.material) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      const program = (m ? props.get(m).currentProgram : null) ?? null;
      let list = byProgram.get(program);
      if (!list) byProgram.set(program, list = []);
      list.push(o);
    });
    const slices: Drawable[][] = [];
    for (const list of byProgram.values()) {
      for (let i = 0; i < list.length; i += FIRST_DRAW_SLICE) slices.push(list.slice(i, i + FIRST_DRAW_SLICE));
    }
    return slices;
  }

  private forgetKeys(o: Drawable): void {
    if (!o.material) return;
    const g = o.geometry ? geometrySig(o.geometry) : "";
    const kind = kindSig(o);
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) if (m) this.queuedKeys.delete(`${m.id}@${m.version}|${g}|${kind}`);
  }

  /** Does what three.js would do inside `render` the first time it meets a
   * people model (Frustum.intersectsObject -> computeBoundingSphere), in the
   * same order: positions, then bones, then the outline. */
  private measurePeopleModels(scene: THREE.Scene): void {
    if (this.toMeasure.length === 0) return;
    const startedAt = performance.now();
    try {
      scene.updateMatrixWorld();
      do {
        const person = this.toMeasure.pop() as PeopleModel;
        if (person.boundingSphere !== null || !isUnder(person, scene)) continue;
        person.skeleton.update();
        person.computeBoundingSphere();
      } while (this.toMeasure.length > 0 && performance.now() - startedAt < MEASURE_BUDGET_MS);
    } catch (e) {
      // Not fatal: `render` measures whatever is left.
      console.warn("[ProgramGate] measuring a people model failed:", e);
      this.toMeasure.length = 0;
    }
  }

  /** Step 2: programs that a visible object needs and that are not built.
   * Only runs while at least one program is being built. */
  private countNeededPending(scene: THREE.Scene): number {
    const props = this.renderer.properties as unknown as {
      get(m: THREE.Material): { programs?: Map<string, GateProgram> };
    };
    let needed = 0;
    const look = (m: THREE.Material | undefined): void => {
      if (!m) return;
      const built = props.get(m).programs;
      if (!built) return;
      for (const p of built.values()) if (!p.isReady()) needed++;
    };
    scene.traverseVisible((o) => {
      if (!isDrawable(o)) return;
      const m = o.material;
      if (Array.isArray(m)) for (const one of m) look(one);
      else look(m);
    });
    return needed;
  }
}

function isUnder(o: THREE.Object3D, scene: THREE.Scene): boolean {
  for (let cur: THREE.Object3D | null = o; cur; cur = cur.parent) if (cur === scene) return true;
  return false;
}

function hasVisibleLight(root: THREE.Object3D): boolean {
  let found = false;
  root.traverseVisible((o) => { if ((o as THREE.Light).isLight) found = true; });
  return found;
}
