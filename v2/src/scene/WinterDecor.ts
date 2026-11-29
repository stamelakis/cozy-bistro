/**
 * Holiday event (Christmas 2026) — everything the street wears while the
 * event is on: snow caps on roofs, trees, lamps and the garden fence,
 * snow mounds, string lights on the restaurant and the lamp posts, a
 * decorated tree, wreaths and a snowman. WorldScene.setWinterLook()
 * switches it; rules and dates are in spacetime/src/holiday_rules.rs.
 *
 * Cost rules (each one is here for a reason):
 *  - Nothing is built until the event is first switched on, so the rest
 *    of the year pays nothing.
 *  - NO lights are added. The scene already has dozens; one more changes
 *    the light count and makes the graphics card rebuild every shader
 *    (a multi-second freeze). The bulbs are unlit bright dots instead,
 *    which is what makes them glow at night.
 *  - Repeated things (bulbs, caps, mounds) are InstancedMesh: one draw
 *    call per kind, however many there are.
 */

import * as THREE from "three";

export interface WinterDecorSpec {
  /** Street lamp posts, worldRoot space. */
  lamps: { x: number; z: number }[];
  /** Scenery house roofs, worldRoot space. topY = top of the roof body. */
  roofs: { x: number; z: number; size: number; rotY: number; topY: number }[];
  /** Lawn trees, scene space. baseY = bottom of the canopy cone. */
  trees: { x: number; z: number; baseY: number; r: number; h: number }[];
}

type Bulb = { x: number; y: number; z: number; color: number };

const BULB_COLORS = [0xff3b30, 0xffc93c, 0x34c759, 0x3ea6ff, 0xfff1c9];
const PINE = 0x1f6b35;

// The player's building and the garden beside it (WorldScene.addBuilding,
// GARDEN_BOUNDS). Fixed numbers there, so fixed here.
const HOUSE = { minX: -4.5, maxX: 5.5, minZ: -4.5, maxZ: 5.5, wallTop: 3.0 };
const GARDEN = { minX: 6.5, maxX: 14.5, minZ: -4.5, maxZ: 5.5 };
// The tree stands in the garden's street-side corner, next to the
// restaurant. NOT on the pavement: guests and passers-by walk there and
// litter lands there (TrashSpawner), and both would end up inside it.
const TREE_SPOT = { x: 7.65, z: 4.35 };

export class WinterDecor {
  private built = false;
  private on = false;
  private clock = 0;
  /** City-wide pieces (lamps, roofs): child of worldRoot. */
  private readonly worldGroup = new THREE.Group();
  /** Pieces around the player's own plot: child of the scene. */
  private readonly localGroup = new THREE.Group();
  /** Two materials per group so half the bulbs dim while the other half
   * brighten: a slow twinkle for two colour changes a second. */
  private readonly bulbMats: THREE.MeshBasicMaterial[] = [];
  private readonly snowMat = new THREE.MeshStandardMaterial({
    // Deliberately a shade under white: the page has no tone mapping,
    // so pure white burns out in the sun and every snow shape turns
    // into the same flat patch. The blue self-light is for the night:
    // without it snow goes black after dark instead of moonlit.
    color: 0xd3dce6, roughness: 0.95, metalness: 0, emissive: 0x1c2432,
  });

  constructor(
    worldRoot: THREE.Object3D,
    scene: THREE.Object3D,
    private readonly spec: () => WinterDecorSpec,
  ) {
    this.worldGroup.visible = false;
    this.localGroup.visible = false;
    worldRoot.add(this.worldGroup);
    scene.add(this.localGroup);
  }

  setOn(on: boolean): void {
    if (this.on === on) return;
    this.on = on;
    if (on && !this.built) {
      this.built = true;
      this.build();
    }
    this.worldGroup.visible = on;
    this.localGroup.visible = on;
  }

  /** Per frame; does nothing while the event is off. */
  update(dt: number): void {
    if (!this.on) return;
    this.clock += dt;
    // 0.55 … 1.0, the two halves half a cycle apart.
    const a = 0.775 + 0.225 * Math.sin(this.clock * 2.6);
    const b = 0.775 - 0.225 * Math.sin(this.clock * 2.6);
    for (let i = 0; i < this.bulbMats.length; i += 1) {
      this.bulbMats[i].color.setScalar(i % 2 === 0 ? a : b);
    }
  }

  // === Build ========================================================

  private build(): void {
    const s = this.spec();
    const localBulbs: Bulb[] = [];
    const worldBulbs: Bulb[] = [];

    this.buildRoofSnow(s.roofs);
    this.buildLampDress(s.lamps, worldBulbs);
    this.buildTreeSnow(s.trees);
    this.buildFenceSnow();
    this.buildMounds();
    this.buildHouseLights(localBulbs);
    this.buildChristmasTree(TREE_SPOT.x, TREE_SPOT.z, localBulbs);
    this.buildWreath(-1.2, 2.55, HOUSE.maxZ + 0.17, localBulbs);
    this.buildWreath(1.2, 2.55, HOUSE.maxZ + 0.17, localBulbs);
    this.buildSnowman(10.0, 3.3, Math.PI / 4);

    this.addBulbs(localBulbs, this.localGroup);
    this.addBulbs(worldBulbs, this.worldGroup);
  }

  private std(color: number, roughness = 0.85): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
  }

  /** One InstancedMesh from a list of placements. */
  private instanced(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    count: number,
    place: (i: number, o: THREE.Object3D) => void,
    parent: THREE.Object3D,
  ): THREE.InstancedMesh | null {
    if (count === 0) return null;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const tmp = new THREE.Object3D();
    for (let i = 0; i < count; i += 1) {
      tmp.position.set(0, 0, 0);
      tmp.rotation.set(0, 0, 0);
      tmp.scale.set(1, 1, 1);
      place(i, tmp);
      tmp.updateMatrix();
      mesh.setMatrixAt(i, tmp.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = false;
    // The instances span the whole map; the shared bounding sphere of an
    // InstancedMesh is the base geometry's, so culling would hide them
    // whenever the first one leaves the view.
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  }

  /** Bright unlit dots, split in two halves for the twinkle. */
  private addBulbs(bulbs: Bulb[], parent: THREE.Object3D): void {
    if (bulbs.length === 0) return;
    const geo = new THREE.SphereGeometry(0.1, 8, 6);
    const color = new THREE.Color();
    for (let half = 0; half < 2; half += 1) {
      const mine = bulbs.filter((_, i) => i % 2 === half);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      this.bulbMats.push(mat);
      const mesh = this.instanced(geo, mat, mine.length, (i, o) => {
        o.position.set(mine[i].x, mine[i].y, mine[i].z);
      }, parent);
      if (!mesh) continue;
      for (let i = 0; i < mine.length; i += 1) mesh.setColorAt(i, color.setHex(mine[i].color));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  // --- A: snow -------------------------------------------------------

  /** A thick white slab on every scenery house roof. */
  private buildRoofSnow(roofs: WinterDecorSpec["roofs"]): void {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this.instanced(geo, this.snowMat, roofs.length, (i, o) => {
      const r = roofs[i];
      o.position.set(r.x, r.topY + 0.11, r.z);
      o.rotation.y = r.rotY;
      o.scale.set(r.size + 0.24, 0.22, r.size + 0.24);
    }, this.worldGroup);
  }

  /** Lamp posts: a snow cap on the lantern, a pine ring under it with
   * four bulbs, and two red bands on the pole. */
  private buildLampDress(lamps: WinterDecorSpec["lamps"], bulbs: Bulb[]): void {
    const n = lamps.length;
    const cap = new THREE.SphereGeometry(0.21, 10, 6);
    this.instanced(cap, this.snowMat, n, (i, o) => {
      o.position.set(lamps[i].x, 4.0, lamps[i].z);
      o.scale.set(1, 0.5, 1);
    }, this.worldGroup);

    const ring = new THREE.TorusGeometry(0.19, 0.065, 6, 14);
    ring.rotateX(Math.PI / 2);
    this.instanced(ring, this.std(PINE), n, (i, o) => {
      o.position.set(lamps[i].x, 3.3, lamps[i].z);
    }, this.worldGroup);

    const band = new THREE.CylinderGeometry(0.105, 0.115, 0.2, 8);
    const red = this.std(0xc62828, 0.6);
    this.instanced(band, red, n * 2, (i, o) => {
      const l = lamps[Math.floor(i / 2)];
      o.position.set(l.x, i % 2 === 0 ? 1.25 : 2.15, l.z);
    }, this.worldGroup);

    lamps.forEach((l, li) => {
      for (let k = 0; k < 4; k += 1) {
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        bulbs.push({
          x: l.x + Math.cos(a) * 0.26, y: 3.3, z: l.z + Math.sin(a) * 0.26,
          color: BULB_COLORS[(li + k) % BULB_COLORS.length],
        });
      }
    });
  }

  /** A white cone over the top half of every lawn tree. */
  private buildTreeSnow(trees: WinterDecorSpec["trees"]): void {
    const geo = new THREE.ConeGeometry(1, 1, 8);
    geo.translate(0, 0.5, 0); // base at y = 0, tip at y = 1
    const TOP = 0.56; // share of the canopy the snow covers
    this.instanced(geo, this.snowMat, trees.length, (i, o) => {
      const t = trees[i];
      o.position.set(t.x, t.baseY + t.h * (1 - TOP), t.z);
      o.scale.set(t.r * TOP * 1.14, t.h * TOP * 1.03, t.r * TOP * 1.14);
    }, this.localGroup);
  }

  /** Snow along the garden fence's top rail and on each post. */
  private buildFenceSnow(): void {
    const g = GARDEN;
    const railY = 0.78 + 0.03 + 0.03;
    const strip = (x: number, z: number, len: number, axis: "x" | "z"): void => {
      const geo = axis === "x"
        ? new THREE.BoxGeometry(len, 0.06, 0.12)
        : new THREE.BoxGeometry(0.12, 0.06, len);
      const m = new THREE.Mesh(geo, this.snowMat);
      m.position.set(x, railY, z);
      this.localGroup.add(m);
    };
    const w = g.maxX - g.minX;
    const d = g.maxZ - g.minZ;
    const cx = (g.minX + g.maxX) / 2;
    const cz = (g.minZ + g.maxZ) / 2;
    strip(cx, g.minZ, w, "x");
    strip(cx, g.maxZ, w, "x");
    strip(g.maxX, cz, d, "z");
    // West side has the gate gap in the middle (addGardenArea).
    const half = (d - 1.2) / 2;
    strip(g.minX, g.minZ + half / 2, half, "z");
    strip(g.minX, g.maxZ - half / 2, half, "z");

    const posts: { x: number; z: number }[] = [];
    for (let x = g.minX; x <= g.maxX; x += 1) {
      posts.push({ x, z: g.minZ }, { x, z: g.maxZ });
    }
    for (let z = g.minZ + 1; z < g.maxZ; z += 1) {
      posts.push({ x: g.minX, z }, { x: g.maxX, z });
    }
    const cap = new THREE.BoxGeometry(0.19, 0.08, 0.19);
    this.instanced(cap, this.snowMat, posts.length, (i, o) => {
      o.position.set(posts[i].x, 1.165, posts[i].z);
    }, this.localGroup);
  }

  /** Soft snow heaps on the lawn around the plot, so the white ground
   * has some shape near the camera. */
  private buildMounds(): void {
    const spots: [number, number, number][] = [
      [-5.4, -3.6, 0.75], [-5.6, 0.6, 0.55], [-5.3, 3.9, 0.6],
      [-2.2, -5.4, 0.7], [2.6, -5.5, 0.55], [5.9, -5.3, 0.6],
      [7.3, -3.7, 0.7], [13.6, -3.6, 0.85], [13.7, 4.6, 0.7],
      [12.4, 1.6, 0.5], [15.3, 0.4, 0.7],
      [-6.8, -6.4, 0.9], [9.8, -5.6, 0.65],
    ];
    const geo = new THREE.SphereGeometry(1, 12, 8);
    this.instanced(geo, this.snowMat, spots.length, (i, o) => {
      const [x, z, r] = spots[i];
      o.position.set(x, 0, z);
      o.scale.set(r, r * 0.38, r * 0.85);
      o.rotation.y = i * 1.3;
    }, this.localGroup);
  }

  // --- B: Christmas --------------------------------------------------

  /** A pine garland along the top of all four walls with a string of
   * bulbs on it, every second bulb hanging a little lower. The garland
   * is what makes it read in daylight, when bulbs alone are specks. */
  private buildHouseLights(bulbs: Bulb[]): void {
    const h = HOUSE;
    const OUT = 0.13;
    const STEP = 0.42;
    const pine = this.std(PINE);
    let n = 0;
    const run = (x0: number, z0: number, x1: number, z1: number): void => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
      const cord = new THREE.Mesh(
        alongX ? new THREE.BoxGeometry(len + 0.3, 0.13, 0.13) : new THREE.BoxGeometry(0.13, 0.13, len + 0.3),
        pine,
      );
      cord.position.set((x0 + x1) / 2, h.wallTop - 0.1, (z0 + z1) / 2);
      this.localGroup.add(cord);
      for (let d = STEP / 2; d < len; d += STEP) {
        const t = d / len;
        bulbs.push({
          x: x0 + (x1 - x0) * t,
          y: h.wallTop - 0.2 - (n % 2 === 0 ? 0 : 0.13),
          z: z0 + (z1 - z0) * t,
          color: BULB_COLORS[n % BULB_COLORS.length],
        });
        n += 1;
      }
    };
    run(h.minX, h.maxZ + OUT, h.maxX, h.maxZ + OUT); // south (street side)
    run(h.maxX + OUT, h.maxZ, h.maxX + OUT, h.minZ); // east
    run(h.maxX, h.minZ - OUT, h.minX, h.minZ - OUT); // north
    run(h.minX - OUT, h.minZ, h.minX - OUT, h.maxZ); // west
  }

  /** Decorated tree: three pine tiers, baubles that twinkle, a gold
   * star, snow on the tip and a few presents. */
  private buildChristmasTree(x: number, z: number, bulbs: Bulb[]): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.5, 8), this.std(0x5a3a22, 0.9));
    trunk.position.y = 0.25;
    g.add(trunk);
    const pine = this.std(PINE);
    const tiers: [number, number, number][] = [
      // radius, height, base y
      [1.05, 1.35, 0.4], [0.82, 1.15, 1.2], [0.58, 1.0, 1.95],
    ];
    tiers.forEach(([r, h, y0], ti) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 10), pine);
      cone.position.y = y0 + h / 2;
      cone.castShadow = true;
      g.add(cone);
      // Baubles sit on the cone's surface in a spiral.
      const count = 10 - ti * 2;
      for (let k = 0; k < count; k += 1) {
        const f = 0.12 + 0.6 * (k / count);
        const a = k * 2.4 + ti;
        const rr = r * (1 - f) + 0.03;
        bulbs.push({
          x: x + Math.cos(a) * rr, y: y0 + h * f, z: z + Math.sin(a) * rr,
          color: BULB_COLORS[(k + ti) % BULB_COLORS.length],
        });
      }
    });
    // Snow on the very top tier's tip.
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.5, 10), this.snowMat);
    tip.position.y = 1.95 + 1.0 - 0.24;
    tip.scale.setScalar(1.06);
    g.add(tip);
    const star = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2),
      new THREE.MeshBasicMaterial({ color: 0xffd54a }),
    );
    star.position.y = 3.1;
    star.scale.set(1, 1.35, 0.5);
    g.add(star);
    const presents: [number, number, number, number, number][] = [
      // x, z, size, height, colour
      [0.85, 0.3, 0.36, 0.3, 0xc62828], [0.25, 0.8, 0.3, 0.24, 0x2e7d32],
      [0.95, -0.35, 0.26, 0.26, 0x1565c0],
    ];
    for (const [px, pz, sz, ph, col] of presents) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(sz, ph, sz), this.std(col, 0.6));
      box.position.set(px, ph / 2, pz);
      box.rotation.y = px * 2;
      box.castShadow = true;
      g.add(box);
      const ribbon = new THREE.Mesh(new THREE.BoxGeometry(sz * 1.03, ph * 1.03, sz * 0.2), this.std(0xffd54a, 0.5));
      ribbon.position.copy(box.position);
      ribbon.rotation.y = box.rotation.y;
      g.add(ribbon);
    }
    this.localGroup.add(g);
  }

  /** Pine wreath with a red bow and gold bulbs, on the street wall
   * beside the rating sign. Faces +Z (the street). */
  private buildWreath(x: number, y: number, z: number, bulbs: Bulb[]): void {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.08, 8, 18), this.std(PINE));
    ring.position.set(x, y, z);
    this.localGroup.add(ring);
    const red = this.std(0xc62828, 0.6);
    for (const dx of [-0.09, 0.09]) {
      const loop = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), red);
      loop.position.set(x + dx, y - 0.25, z + 0.07);
      loop.scale.set(1.2, 0.8, 0.6);
      this.localGroup.add(loop);
    }
    for (let k = 0; k < 5; k += 1) {
      const a = Math.PI * (0.1 + 0.8 * (k / 4)); // across the top arc
      bulbs.push({
        x: x + Math.cos(a) * 0.25, y: y + Math.sin(a) * 0.25, z: z + 0.09,
        color: k % 2 === 0 ? 0xffc93c : 0xff3b30,
      });
    }
  }

  /** Snowman in the garden: three snowballs, carrot nose, coal eyes and
   * buttons, red scarf, top hat, stick arms. Faces the usual camera. */
  private buildSnowman(x: number, z: number, rotY: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const ball = (r: number, y: number): void => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), this.snowMat);
      m.position.y = y;
      m.castShadow = true;
      g.add(m);
    };
    ball(0.44, 0.4);
    ball(0.32, 1.0);
    ball(0.23, 1.45);
    const coal = this.std(0x1a1a1a, 0.7);
    const dot = (px: number, py: number, pz: number, r = 0.032): void => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 6, 5), coal);
      m.position.set(px, py, pz);
      g.add(m);
    };
    dot(-0.08, 1.52, 0.2);
    dot(0.08, 1.52, 0.2);
    dot(0, 1.12, 0.3, 0.036);
    dot(0, 0.98, 0.32, 0.036);
    dot(0, 0.84, 0.3, 0.036);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.22, 8), this.std(0xf57c00, 0.6));
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 1.45, 0.32);
    g.add(nose);
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.055, 6, 14), this.std(0xc62828, 0.7));
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.25;
    g.add(scarf);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.04), this.std(0xc62828, 0.7));
    tail.position.set(0.14, 1.1, 0.22);
    tail.rotation.z = -0.2;
    g.add(tail);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.035, 14), coal);
    brim.position.y = 1.65;
    g.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.26, 14), coal);
    crown.position.y = 1.79;
    g.add(crown);
    const stick = this.std(0x5a3a22, 0.9);
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.55, 5), stick);
      arm.position.set(side * 0.5, 1.12, 0);
      arm.rotation.z = side * -1.05;
      g.add(arm);
    }
    this.localGroup.add(g);
  }
}
