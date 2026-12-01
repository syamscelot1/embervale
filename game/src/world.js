// The Vale itself: terrain, lake, trees, rocks, berry bushes and grass tufts.
// One job: build the world once from a seed, answer ground height anywhere, and own the
// resource nodes (trees to chop, rocks to mine, bushes to pick) with their hit points.
import * as THREE from 'three';
import { COLORS, RESOURCES, WORLD_HALF } from './config.js';
import { createRandom, fbm2 } from './random.js';

const LAKE = { x: -34, z: 30, r: 17 }; // the drinking-water lake, south-west

export function groundHeight(x, z, seed) {
  const d = Math.hypot(x - LAKE.x, z - LAKE.z);
  const lakeDip = -2.6 * Math.max(0, 1 - d / (LAKE.r + 10));
  const hills = fbm2(x * 0.02 + 7, z * 0.02 + 3, seed, 3) * 3.2;
  const bumps = fbm2(x * 0.09, z * 0.09, seed + 55, 2) * 0.55;
  const edge = Math.max(0, (Math.max(Math.abs(x), Math.abs(z)) - 48) / 12);
  return hills + bumps + lakeDip + edge * edge * 2.2;
}

function scatterPos(rng, seed, minR = 6) {
  for (let tries = 0; tries < 40; tries += 1) {
    const x = rng.range(-WORLD_HALF + 5, WORLD_HALF - 5);
    const z = rng.range(-WORLD_HALF + 5, WORLD_HALF - 5);
    const d = Math.hypot(x - LAKE.x, z - LAKE.z);
    if (d < LAKE.r + 2) continue;
    if (Math.hypot(x, z) < minR) continue;
    return { x, z, y: groundHeight(x, z, seed) };
  }
  return { x: 0, z: 0, y: groundHeight(0, 0, seed) };
}

export function createWorld(scene, seed) {
  const rng = createRandom(seed);
  const group = new THREE.Group();
  group.name = 'vale';
  scene.add(group);

  // --- terrain: a heightfield with painted vertex colours (grass, dry grass, sand, rock) ---
  const SEG = 96;
  const geo = new THREE.PlaneGeometry(WORLD_HALF * 2 + 24, WORLD_HALF * 2 + 24, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color(COLORS.grass);
  const cDry = new THREE.Color(COLORS.grassDry);
  const cSand = new THREE.Color(0xc2a878);
  const cRock = new THREE.Color(0x7d7d84);
  const cDirt = new THREE.Color(COLORS.dirt);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = groundHeight(x, z, seed);
    pos.setY(i, h);
    const n = fbm2(x * 0.05 + 11, z * 0.05 + 4, seed + 9, 2);
    tmp.copy(cGrass).lerp(cDry, THREE.MathUtils.clamp(n * 0.5 + 0.5, 0, 1) * 0.7);
    const dLake = Math.hypot(x - LAKE.x, z - LAKE.z);
    if (dLake < LAKE.r + 4) tmp.lerp(cSand, THREE.MathUtils.clamp(1 - (dLake - LAKE.r) / 4, 0, 1));
    if (h > 4.2) tmp.lerp(cRock, THREE.MathUtils.clamp((h - 4.2) / 2, 0, 1));
    if (Math.abs(n) < 0.08) tmp.lerp(cDirt, 0.35);
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  terrain.receiveShadow = true;
  terrain.name = 'terrain';
  group.add(terrain);

  // --- lake: a still, slightly transparent disc sunk into the dip ---
  const lakeY = groundHeight(LAKE.x, LAKE.z, seed) + 1.15;
  const lake = new THREE.Mesh(
    new THREE.CircleGeometry(LAKE.r, 40),
    new THREE.MeshStandardMaterial({ color: COLORS.water, transparent: true, opacity: 0.82, roughness: 0.15, metalness: 0.1 }),
  );
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(LAKE.x, lakeY, LAKE.z);
  lake.receiveShadow = true;
  lake.name = 'lake';
  group.add(lake);

  // Shared geometries / materials so 300+ props cost almost nothing.
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.38, 2.6, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: COLORS.wood, roughness: 1 });
  const leafGeo = new THREE.ConeGeometry(1.7, 3.4, 7);
  const leafMat = new THREE.MeshStandardMaterial({ color: COLORS.leaf, roughness: 0.9, flatShading: true });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: COLORS.leafAutumn, roughness: 0.9, flatShading: true });
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: COLORS.rock, roughness: 0.95, flatShading: true });
  const bushGeo = new THREE.SphereGeometry(0.9, 8, 6);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x3d7a2e, roughness: 1, flatShading: true });
  const berryGeo = new THREE.SphereGeometry(0.13, 6, 5);
  const berryMat = new THREE.MeshStandardMaterial({ color: COLORS.berry, roughness: 0.4, emissive: 0x40060d });
  const tuftGeo = new THREE.ConeGeometry(0.28, 0.9, 4);
  const tuftMat = new THREE.MeshStandardMaterial({ color: 0x6fae4e, roughness: 1, flatShading: true });

  const trees = [];
  const rocks = [];
  const bushes = [];
  const colliders = []; // {x, z, r} circles the player and wolves walk around

  function addTree(p, s) {
    const t = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 1.3; trunk.castShadow = true;
    const c1 = new THREE.Mesh(leafGeo, s > 1.05 ? leafMat2 : leafMat);
    c1.position.y = 3.6; c1.castShadow = true;
    const c2 = new THREE.Mesh(leafGeo, leafMat);
    c2.position.y = 5.0; c2.scale.setScalar(0.68); c2.castShadow = true;
    t.add(trunk, c1, c2);
    t.position.set(p.x, p.y, p.z);
    t.scale.setScalar(s);
    t.rotation.y = rng.range(0, Math.PI * 2);
    group.add(t);
    const node = { kind: 'tree', mesh: t, x: p.x, z: p.z, y: p.y, hp: RESOURCES.treeWood, maxHp: RESOURCES.treeWood, alive: true, sway: rng.range(0, Math.PI * 2) };
    trees.push(node);
    colliders.push({ x: p.x, z: p.z, r: 0.55 });
    return node;
  }
  for (let i = 0; i < RESOURCES.treeCount; i += 1) {
    addTree(scatterPos(rng, seed), rng.range(0.85, 1.35));
  }
  // A denser pine stand in the north, for the forest feel in screenshots.
  for (let i = 0; i < 22; i += 1) {
    const p = { x: rng.range(-46, 30), z: rng.range(-52, -30), y: 0 };
    p.y = groundHeight(p.x, p.z, seed);
    addTree(p, rng.range(1.0, 1.5));
  }

  function addRock(p, s) {
    const m = new THREE.Mesh(rockGeo, rockMat);
    m.position.set(p.x, p.y + 0.25 * s, p.z);
    m.scale.set(s, s * 0.75, s);
    m.rotation.y = rng.range(0, Math.PI * 2);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    const node = { kind: 'rock', mesh: m, x: p.x, z: p.z, y: p.y, hp: RESOURCES.rockStone, maxHp: RESOURCES.rockStone, alive: true };
    rocks.push(node);
    colliders.push({ x: p.x, z: p.z, r: 0.9 * s });
    return node;
  }
  for (let i = 0; i < RESOURCES.rockCount; i += 1) {
    addRock(scatterPos(rng, seed), rng.range(0.7, 1.6));
  }

  function addBush(p) {
    const b = new THREE.Group();
    const body = new THREE.Mesh(bushGeo, bushMat);
    body.position.y = 0.55; body.scale.y = 0.75; body.castShadow = true;
    b.add(body);
    const berries = [];
    for (let i = 0; i < 5; i += 1) {
      const dot = new THREE.Mesh(berryGeo, berryMat);
      dot.position.set(rng.range(-0.6, 0.6), rng.range(0.5, 1.1), rng.range(-0.6, 0.6));
      b.add(dot); berries.push(dot);
    }
    b.position.set(p.x, p.y, p.z);
    group.add(b);
    bushes.push({ kind: 'bush', mesh: b, berries, x: p.x, z: p.z, y: p.y, hp: RESOURCES.bushBerries, maxHp: RESOURCES.bushBerries, alive: true });
  }
  for (let i = 0; i < RESOURCES.bushCount; i += 1) addBush(scatterPos(rng, seed));

  // Grass tufts: cheap cones, no collision, scattered everywhere except the lake.
  const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, RESOURCES.tuftCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < RESOURCES.tuftCount; i += 1) {
    const p = scatterPos(rng, seed, 3);
    dummy.position.set(p.x, p.y + 0.35, p.z);
    dummy.rotation.y = rng.range(0, Math.PI * 2);
    dummy.scale.setScalar(rng.range(0.7, 1.6));
    dummy.updateMatrix();
    tuftMesh.setMatrixAt(i, dummy.matrix);
  }
  tuftMesh.receiveShadow = true;
  group.add(tuftMesh);

  // Fireflies for the night: tiny glowing points that drift over the grass.
  const fireflyCount = 90;
  const fireflyGeo = new THREE.BufferGeometry();
  const fireflyPos = new Float32Array(fireflyCount * 3);
  for (let i = 0; i < fireflyCount; i += 1) {
    const p = scatterPos(rng, seed, 4);
    fireflyPos[i * 3] = p.x; fireflyPos[i * 3 + 1] = p.y + rng.range(0.5, 2); fireflyPos[i * 3 + 2] = p.z;
  }
  fireflyGeo.setAttribute('position', new THREE.BufferAttribute(fireflyPos, 3));
  const dotCanvas = document.createElement('canvas');
  dotCanvas.width = 32; dotCanvas.height = 32;
  const dotCtx = dotCanvas.getContext('2d');
  const dotGrad = dotCtx.createRadialGradient(16, 16, 1, 16, 16, 16);
  dotGrad.addColorStop(0, 'rgba(255,255,255,1)');
  dotGrad.addColorStop(0.5, 'rgba(255,255,255,0.4)');
  dotGrad.addColorStop(1, 'rgba(255,255,255,0)');
  dotCtx.fillStyle = dotGrad;
  dotCtx.fillRect(0, 0, 32, 32);
  const dotTex = new THREE.CanvasTexture(dotCanvas);
  const fireflies = new THREE.Points(fireflyGeo, new THREE.PointsMaterial({
    color: 0xbfff7a, size: 0.5, map: dotTex, transparent: true, opacity: 0, sizeAttenuation: true,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  group.add(fireflies);

  return {
    group, trees, rocks, bushes, colliders, lakePos: { x: LAKE.x, z: LAKE.z, r: LAKE.r, y: lakeY },
    groundHeight: (x, z) => groundHeight(x, z, seed),
    seed,
    /** Nearest living node of `kind` within `maxDist` of (x, z), or null. */
    nearestNode(kind, x, z, maxDist) {
      const list = kind === 'tree' ? trees : kind === 'rock' ? rocks : bushes;
      let best = null; let bestD = maxDist;
      for (const n of list) {
        if (!n.alive) continue;
        const d = Math.hypot(n.x - x, n.z - z);
        if (d < bestD) { bestD = d; best = n; }
      }
      return best;
    },
    /** Push a circle (x, z, r) out of tree/rock colliders; returns corrected position. */
    resolveCollision(x, z, r) {
      for (const c of colliders) {
        const dx = x - c.x, dz = z - c.z;
        const d = Math.hypot(dx, dz);
        const min = c.r + r;
        if (d > 0.001 && d < min) {
          const push = (min - d) / d;
          x += dx * push; z += dz * push;
        }
      }
      return { x, z };
    },
    update(dt, time, nightFactor) {
      // Lake shimmer: a slow breathing of the water plane.
      lake.position.y = lakeY + Math.sin(time * 0.7) * 0.05;
      // Fireflies glow only when it is dark.
      fireflies.material.opacity = THREE.MathUtils.clamp(nightFactor * 0.9, 0, 0.9);
      const arr = fireflyGeo.attributes.position.array;
      for (let i = 0; i < fireflyCount; i += 1) {
        arr[i * 3 + 1] += Math.sin(time * 0.9 + i * 1.7) * 0.0016;
      }
      fireflyGeo.attributes.position.needsUpdate = true;
    },
  };
}
