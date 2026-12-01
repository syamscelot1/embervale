// fx.js — EMBERVALE: AAA effects integration (graphics remake).
// Wires the reusable effects in game/effects/ (copies of the Neon Vice
// modules — HDR bloom post pipeline, rain, god rays, wet streaks, cloth,
// caustics, splash, ragdoll) into this survival game, plus survival-specific
// effects built here: campfire smoke + embers, falling leaves, dust motes,
// lake Gerstner waves + rain ripples, blob contact shadows, wolf ragdoll
// deaths, leaf/skin translucency at dusk (SSS fake), env-map reflections,
// lens flare, volumetric mist, lightning flash light, time-of-day grading.
//
// HONESTY: nothing here is true path-traced RT, true Lumen GI, a true fluid
// sim or a true cloth sim. See BUILD-NOTES.md for the REAL vs FAKED list.
// Every effect is a Three.js primitive + runtime canvas texture, zero
// network, file:// safe. Visuals only: no gameplay numbers change.
import * as THREE from 'three';
import { COLORS } from './config.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

function radialTex(inner, outer, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

function glowSprite(tex, color, scale, opacity) {
  const m = new THREE.SpriteMaterial({
    map: tex, color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  const s = new THREE.Sprite(m);
  s.scale.set(scale, scale, 1);
  return s;
}

export function createFX(deps) {
  const { render, world, wolves, crafting, player } = deps;
  const { renderer, scene, camera } = render;
  const E = window.NeonViceEffects || {};
  const fx = { quality: 'high', time: 0, lightning: 0, frozenFlash: 0, sunsetBoost: 1, eyeBoost: 1 };
  let wet = 0; // 0..1 ground wetness: rises in rain, dries slowly after
  let caSpike = 0; // chromatic-aberration spike on a wolf hit
  let prevHurtT = 0;
  let smokeTimer = 0;
  let sparkTimer = 0;
  let rippleTimer = 0;
  let splashTimer = 0;
  let leafTimer = 0;
  let envScanT = 0;
  let flag = null;
  let godrayGroup = null;
  let godrayFx = null;
  let godrayFireCount = -1;

  // ---- 1. Post pipeline: HDR bloom + fake DoF + ACES + vignette/grain/CA
  let post = null;
  try {
    if (window.NeonVicePost) {
      post = window.NeonVicePost.createPost(renderer, { enabled: true, exposure: 1.12 });
      post.setQuality('high');
    }
  } catch (e) { post = null; }
  fx.post = post;

  // ---- 2. Environment map (RT stand-in): gradient cube, painted once.
  let envTex = null;
  try {
    const faces = [];
    const faceCols = ['#ffd9a0', '#ffd9a0', '#7ec8e3', '#1a4a2e', '#e88a4f', '#ff9e57'];
    for (let fi = 0; fi < 6; fi++) {
      const fc = document.createElement('canvas');
      fc.width = fc.height = 64;
      const fg = fc.getContext('2d');
      const grd = fg.createLinearGradient(0, 0, 0, 64);
      grd.addColorStop(0, faceCols[fi]);
      grd.addColorStop(1, fi === 2 ? '#cfeef5' : '#0e2a1a');
      fg.fillStyle = grd;
      fg.fillRect(0, 0, 64, 64);
      faces.push(fc);
    }
    envTex = new THREE.CubeTexture(faces);
    envTex.needsUpdate = true;
  } catch (e) { envTex = null; }
  function applyEnv(root) {
    if (!envTex || !root) return;
    root.traverse((o) => {
      if (o.isMesh && o.material && o.material.isMeshStandardMaterial && !o.material._evEnv) {
        o.material._evEnv = true;
        o.material.envMap = envTex;
        o.material.envMapIntensity = 0.45;
        o.material.needsUpdate = true;
      }
    });
  }
  applyEnv(scene);

  // ---- 3. Lights: moon (night) + forest-floor bounce fill (GI stand-in)
  const moonLight = new THREE.DirectionalLight(0x8fb4ff, 0.0);
  scene.add(moonLight);
  scene.add(moonLight.target);
  const bounce = new THREE.DirectionalLight(0x7fae72, 0.25);
  scene.add(bounce);
  scene.add(bounce.target);
  const flashLight = new THREE.DirectionalLight(0xdfe9ff, 0);
  scene.add(flashLight);
  scene.add(flashLight.target);

  // ---- 4. Lens flare sprites: sun, moon, campfire
  const flareTex = radialTex('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
  const sunFlare = glowSprite(flareTex, 0xffd27d, 60, 0.0);
  scene.add(sunFlare);
  const moonFlare = glowSprite(flareTex, 0xbfd4ff, 40, 0.0);
  scene.add(moonFlare);
  const fireFlare = glowSprite(flareTex, 0xff9a2e, 9, 0.0);
  scene.add(fireFlare);

  // ---- 5. God rays: sun shaft through the canopy + shafts over campfires
  let sunShaft = null;
  try {
    const shaftGeo = new THREE.ConeGeometry(11, 55, 12, 1, true);
    const shaftMat = new THREE.MeshBasicMaterial({
      color: 0xffd9a0, transparent: true, opacity: 0.03,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false,
    });
    sunShaft = new THREE.Mesh(shaftGeo, shaftMat);
    sunShaft.renderOrder = 5;
    scene.add(sunShaft);
  } catch (e) { sunShaft = null; }
  const canopyShafts = [];
  for (let i = 0; i < 2; i++) {
    const m = new THREE.Mesh(
      new THREE.ConeGeometry(3.2, 18, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffe9b0, transparent: true, opacity: 0.0,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    m.renderOrder = 5;
    scene.add(m);
    canopyShafts.push(m);
  }
  function rebuildGodrays() {
    if (godrayGroup) { scene.remove(godrayGroup); godrayGroup = null; godrayFx = null; }
    const fires = crafting.fires;
    godrayFireCount = fires.length;
    if (!E.createGodRays || fires.length === 0) return;
    try {
      godrayFx = E.createGodRays(
        scene, fires.map((f) => ({ x: f.x, y: f.y + 2.6, z: f.z })),
      );
      godrayGroup = godrayFx.group;
    } catch (e) { godrayGroup = null; godrayFx = null; }
  }

  // ---- 6. Volumetric fog / mist: drifting soft billboards
  const mistTex = radialTex('rgba(200,220,235,0.55)', 'rgba(200,220,235,0)');
  const mists = [];
  for (let mi = 0; mi < 12; mi++) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({
      map: mistTex, transparent: true, opacity: 0.0, depthWrite: false,
    }));
    const ms = 26 + Math.random() * 30;
    m.scale.set(ms, ms * 0.32, 1);
    m.position.set(
      (Math.random() - 0.5) * 90, 2 + Math.random() * 4, (Math.random() - 0.5) * 90,
    );
    m.userData.drift = 0.4 + Math.random() * 0.9;
    m.userData.base = 0.10 + Math.random() * 0.12;
    scene.add(m);
    mists.push(m);
  }

  // ---- 7. Rain (storm) + wet streaks + lake splash
  let rain = null;
  try { if (E.createRain) rain = E.createRain(scene, 1200); } catch (e) { rain = null; }
  let wetStreaks = null;
  let fireStreaks = [];
  try {
    if (E.createWetStreaks) {
      wetStreaks = E.createWetStreaks(scene);
      // The module ships 4 default streaks: move them off the city grid and
      // onto the lake shore (water glint) and the camp (fire glint).
      const lake = world.lakePos;
      const defaults = wetStreaks.group.children.slice(0, 4);
      const spots = [
        { x: lake.x + lake.r * 0.9, z: lake.z - 2, c: 0x9fd8ff },
        { x: lake.x - lake.r * 0.7, z: lake.z + lake.r * 0.6, c: 0x9fd8ff },
        { x: 6, z: 8, c: 0xffb050 },
        { x: 6, z: 8, c: 0xffb050 },
      ];
      defaults.forEach((m, i) => {
        const s = spots[i];
        m.position.set(s.x, world.groundHeight(s.x, s.z) + 0.06, s.z);
        m.material.color.setHex(s.c);
        if (i >= 2) fireStreaks.push(m);
      });
    }
  } catch (e) { wetStreaks = null; }
  let splash = null;
  try { if (E.createSplash) splash = E.createSplash(scene); } catch (e) { splash = null; }

  // ---- 8. Caustics overlay on the lake (animated light pattern)
  let causticsTex = null;
  let causticsMesh = null;
  try {
    if (E.createCausticsTexture) {
      causticsTex = E.createCausticsTexture();
      causticsTex.repeat.set(3, 3);
      const lake = world.lakePos;
      causticsMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(lake.r * 2 + 6, lake.r * 2 + 6),
        new THREE.MeshBasicMaterial({
          map: causticsTex, transparent: true, opacity: 0.10,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }),
      );
      causticsMesh.rotation.x = -Math.PI / 2;
      causticsMesh.position.set(lake.x, lake.y + 0.08, lake.z);
      causticsMesh.renderOrder = 1;
      scene.add(causticsMesh);
    }
  } catch (e) { causticsTex = null; }

  // ---- 9. Lake Gerstner waves (fluid, fake): a displaced grid over the flat lake
  let waveMesh = null;
  let waveBase = null;
  let waveNormals = null;
  try {
    const lake = world.lakePos;
    const flatLake = world.group.getObjectByName('lake');
    if (flatLake) flatLake.position.y -= 0.12; // troughs stay above the flat disc
    const geo = new THREE.PlaneGeometry(lake.r * 2, lake.r * 2, 20, 20);
    geo.rotateX(-Math.PI / 2);
    waveBase = new Float32Array(geo.attributes.position.array);
    waveNormals = geo.attributes.normal.array;
    // Circular alpha mask so the square grid reads as a round lake.
    const mc = document.createElement('canvas');
    mc.width = mc.height = 128;
    const mg = mc.getContext('2d');
    mg.fillStyle = '#000';
    mg.fillRect(0, 0, 128, 128);
    mg.fillStyle = '#fff';
    mg.beginPath();
    mg.arc(64, 64, 62, 0, Math.PI * 2);
    mg.fill();
    const maskTex = new THREE.CanvasTexture(mc);
    waveMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: COLORS.water, transparent: true, opacity: 0.92,
      roughness: 0.08, metalness: 0.15, alphaMap: maskTex,
    }));
    waveMesh.position.set(lake.x, lake.y + 0.03, lake.z);
    waveMesh.receiveShadow = true;
    scene.add(waveMesh);
  } catch (e) { waveMesh = null; }

  // Rain ripples on the lake: expanding rings.
  const ripples = [];
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.5, 20),
      new THREE.MeshBasicMaterial({
        color: 0xbfe8ff, transparent: true, opacity: 0, depthWrite: false,
      }),
    );
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 2;
    scene.add(m);
    ripples.push({ mesh: m, life: 0 });
  }

  // ---- 10. Contact shadows (SSAO stand-in): one instanced blob per prop
  const blobTex = radialTex('rgba(0,0,0,0.85)', 'rgba(0,0,0,0)');
  const BLOB_MAX = 160;
  let blobMesh = null;
  const blobDummy = new THREE.Object3D();
  const blobBase = []; // {x, y, z, s} static props
  try {
    blobMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: 0.32, depthWrite: false }),
      BLOB_MAX,
    );
    blobMesh.renderOrder = 1;
    blobMesh.frustumCulled = false;
    scene.add(blobMesh);
    for (const t of world.trees) blobBase.push({ x: t.x, y: t.y, z: t.z, s: 2.4 * (t.mesh.scale.x || 1) });
    for (const r of world.rocks) blobBase.push({ x: r.x, y: r.y, z: r.z, s: 2.6 * (r.mesh.scale.x || 1) });
    for (let i = 0; i < blobBase.length; i++) {
      const b = blobBase[i];
      blobDummy.position.set(b.x, b.y + 0.06, b.z);
      blobDummy.rotation.set(-Math.PI / 2, 0, 0);
      blobDummy.scale.set(b.s, b.s, 1);
      blobDummy.updateMatrix();
      blobMesh.setMatrixAt(i, blobDummy.matrix);
    }
    blobMesh.count = blobBase.length + 7; // + player + up to 6 wolves
    blobMesh.instanceMatrix.needsUpdate = true;
  } catch (e) { blobMesh = null; }

  // ---- 11. Particles: campfire smoke (sprites) + embers/leaves/dust (points)
  const smokeTex = radialTex('rgba(255,255,255,0.8)', 'rgba(255,255,255,0)', 64);
  const smokes = [];
  for (let i = 0; i < 24; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, color: 0x9a9a9a, transparent: true, opacity: 0, depthWrite: false,
    }));
    s.visible = false;
    scene.add(s);
    smokes.push({ sprite: s, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0 });
  }
  function makePointsPool(max, size, color, additive) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(max * 3);
    const col = new Float32Array(max * 3);
    for (let i = 0; i < max; i++) pos[i * 3 + 1] = -100;
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size, map: smokeTex, vertexColors: true, transparent: true, opacity: 0.95,
      color, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      sizeAttenuation: true,
    });
    const mesh = new THREE.Points(geo, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    const parts = [];
    for (let i = 0; i < max; i++) parts.push({ life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1 });
    return { mesh, geo, pos, col, parts, max };
  }
  const sparks = makePointsPool(90, 0.32, 0xffffff, true); // campfire embers
  const leaves = makePointsPool(70, 0.3, 0xffffff, false); // falling leaves
  const dust = makePointsPool(40, 0.16, 0xffffff, true); // dust motes
  function spawnIn(pool, x, y, z, vx, vy, vz, life, r, g, b) {
    for (let i = 0; i < pool.max; i++) {
      const p = pool.parts[i];
      if (p.life > 0) continue;
      p.life = life; p.maxLife = life;
      p.vx = vx; p.vy = vy; p.vz = vz;
      p.r = r; p.g = g; p.b = b;
      pool.pos[i * 3] = x; pool.pos[i * 3 + 1] = y; pool.pos[i * 3 + 2] = z;
      return true;
    }
    return false;
  }
  function updatePool(pool, dt, gravity, drag) {
    let active = 0;
    for (let i = 0; i < pool.max; i++) {
      const p = pool.parts[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { pool.pos[i * 3 + 1] = -100; pool.col[i * 3] = 0; pool.col[i * 3 + 1] = 0; pool.col[i * 3 + 2] = 0; continue; }
      active++;
      p.vy -= gravity * dt;
      p.vx *= drag; p.vz *= drag;
      pool.pos[i * 3] += p.vx * dt;
      pool.pos[i * 3 + 1] += p.vy * dt;
      pool.pos[i * 3 + 2] += p.vz * dt;
      const k = p.life / p.maxLife;
      pool.col[i * 3] = p.r * k; pool.col[i * 3 + 1] = p.g * k; pool.col[i * 3 + 2] = p.b * k;
    }
    pool.geo.attributes.position.needsUpdate = true;
    pool.geo.attributes.color.needsUpdate = true;
    return active;
  }

  // ---- 12. Debris pool (destruction / fracture, fake): wood + stone shards
  const debris = [];
  for (let di = 0; di < 24; di++) {
    const dm = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5 + Math.random() * 0.5, 0.3 + Math.random() * 0.3),
      new THREE.MeshBasicMaterial({ color: 0x6b4a2a, side: THREE.DoubleSide, transparent: true, opacity: 0 }),
    );
    dm.visible = false;
    scene.add(dm);
    debris.push({ mesh: dm, life: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0 });
  }
  function spawnDebris(x, y, z, n, color) {
    let made = 0;
    for (let k = 0; k < debris.length && made < n; k++) {
      const d = debris[k];
      if (d.life > 0) continue;
      made++;
      d.life = 2.2;
      d.mesh.visible = true;
      d.mesh.material.opacity = 0.95;
      d.mesh.material.color.setHex(color || 0x6b4a2a);
      d.mesh.position.set(x + (Math.random() - 0.5) * 1.5, y + 0.5 + Math.random() * 1.5, z + (Math.random() - 0.5) * 1.5);
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 4;
      d.vx = Math.cos(a) * sp; d.vz = Math.sin(a) * sp; d.vy = 2.5 + Math.random() * 4;
      d.rx = (Math.random() - 0.5) * 9; d.rz = (Math.random() - 0.5) * 9;
    }
  }
  fx.spawnDebris = (x, y, z, n) => spawnDebris(x, y, z, n || 10, 0x6b4a2a);
  fx.woodBurst = (x, y, z) => {
    spawnDebris(x, y, z, 10, 0x8a5a2e);
    for (let i = 0; i < 8; i++) {
      spawnIn(leaves, x + (Math.random() - 0.5) * 2, y + 2 + Math.random(), z + (Math.random() - 0.5) * 2,
        (Math.random() - 0.5) * 1.5, -0.4 - Math.random() * 0.6, (Math.random() - 0.5) * 1.5,
        2.5 + Math.random(), 0.45, 0.7, 0.25);
    }
  };
  fx.stoneBurst = (x, y, z) => spawnDebris(x, y, z, 8, 0x8d8d94);
  fx.splashBurst = (x, z) => { if (splash) splash.burst(x, z); };

  // ---- 13. Sun glint on the lake (SSR fake) + wet ground darkening
  const glint = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 7),
    new THREE.MeshBasicMaterial({
      map: blobTex, color: 0xffd27d, transparent: true, opacity: 0.0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  glint.rotation.x = -Math.PI / 2;
  glint.renderOrder = 1;
  scene.add(glint);
  const terrainMat = world.group.getObjectByName('terrain')?.material || null;
  const lakeMat = world.group.getObjectByName('lake')?.material || null;

  // ---- 14. SSS fake: leaves + skin glow warm at dusk
  const sssMats = [];
  scene.traverse((o) => {
    if (!o.isMesh || !o.material || !o.material.isMeshStandardMaterial) return;
    const hex = o.material.color ? o.material.color.getHex() : 0;
    if (hex === 0x4e8f3a || hex === 0xd07f2e) {
      if (!sssMats.includes(o.material)) {
        o.material.emissive = new THREE.Color(0xff7722);
        o.material.emissiveIntensity = 0;
        sssMats.push(o.material);
      }
    }
  });
  const skinMats = [];
  player.mesh.traverse((o) => {
    if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0xd9a077) {
      o.material.emissive = new THREE.Color(0xff8844);
      o.material.emissiveIntensity = 0;
      skinMats.push(o.material);
    }
  });

  // ---- 15. Shelter cloth waves (fake cloth) — collected lazily
  const clothRoofs = [];
  const clothSeenGeo = new Set();
  function collectCloth() {
    for (const b of crafting.buildings) {
      if (b.type !== 'shelter' || b.mesh.userData._evCloth) continue;
      b.mesh.userData._evCloth = true;
      b.mesh.traverse((o) => {
        // The two roof planes share one geometry: wave it once.
        if (o.isMesh && o.geometry && o.geometry.type === 'PlaneGeometry' && !clothSeenGeo.has(o.geometry)) {
          clothSeenGeo.add(o.geometry);
          const pos = o.geometry.attributes.position;
          clothRoofs.push({ mesh: o, base: new Float32Array(pos.array), phase: Math.random() * Math.PI * 2 });
        }
      });
    }
  }

  // ---- quality -----------------------------------------------------------
  const ORDER = ['veryhigh', 'high', 'medium', 'off'];
  const baseDof = { veryhigh: 0.5, high: 0.42, medium: 0.3 };
  function setQuality(q) {
    if (!ORDER.includes(q)) q = 'high';
    fx.quality = q;
    if (post) {
      post.enabled = q !== 'off';
      if (q !== 'off') post.setQuality(q);
    }
    if (rain) rain.setCount(q === 'veryhigh' ? 1600 : q === 'high' ? 1200 : q === 'medium' ? 700 : 0);
    const btn = document.getElementById('qualitybtn');
    if (btn) {
      btn.textContent = '✨ Grafis: ' + (q === 'veryhigh' ? 'SANGAT TINGGI' : q === 'high' ? 'TINGGI' : q === 'medium' ? 'SEDANG' : 'MATI') + ' (G)';
    }
    return q;
  }
  fx.setQuality = setQuality;
  fx.cycleQuality = function () {
    const i = ORDER.indexOf(fx.quality);
    return setQuality(ORDER[(i + 1) % ORDER.length]);
  };

  // ---- per-shot staging ---------------------------------------------------
  fx.stageForShot = function (name, G) {
    setQuality('veryhigh');
    fx.sunsetBoost = name === 'craft' ? 1.3 : 1;
    fx.frozenFlash = name === 'storm' ? 0.25 : 0;
    fx.eyeBoost = name === 'night' ? 1.8 : 1;
    for (let i = 0; i < 8; i++) fx.update(0.4, G);
  };

  // ---- per-frame update ----------------------------------------------------
  fx.update = function (dt, G) {
    dt = clamp(dt || 0.016, 0, 0.1);
    fx.time += dt;
    const t = fx.time;
    const dayK = clamp(Math.sin(G.dayTime * Math.PI * 2) * 2 + 0.4, 0.12, 1);
    const nightK = clamp(-Math.sin(G.dayTime * Math.PI * 2), 0, 1);
    const duskK = clamp(1 - Math.abs(Math.sin(G.dayTime * Math.PI * 2)), 0, 1);
    const stormK = G.weather === 'storm' ? 1 : G.weather === 'rain' ? 0.55 : 0;
    const sunAngle = G.dayTime * Math.PI * 2 - Math.PI / 2;
    const sunDir = new THREE.Vector3(Math.cos(sunAngle), Math.sin(sunAngle), 0.35).normalize();
    const px = G.player.pos.x;
    const pz = G.player.pos.z;
    const py = G.player.pos.y;

    // Lightning: the game's own strikes, plus a frozen flash for the storm shot.
    const rl = render.lightning || 0;
    fx.lightning = Math.max(rl, fx.frozenFlash);
    flashLight.intensity = fx.lightning * 3.2;
    flashLight.position.set(px + 50, 80, pz - 40);
    flashLight.target.position.set(px, 0, pz);
    flashLight.target.updateMatrixWorld();
    if (fx.frozenFlash > 0) render.sun.intensity += fx.frozenFlash * 3;

    // Moon + bounce follow the player.
    moonLight.position.set(px - 40, 60, pz + 30);
    moonLight.target.position.set(px, 0, pz);
    moonLight.target.updateMatrixWorld();
    moonLight.intensity = nightK * 0.6;
    bounce.position.set(px + 20, 10, pz - 30);
    bounce.target.position.set(px, 0, pz);
    bounce.target.updateMatrixWorld();
    bounce.intensity = (0.22 + stormK * 0.15) * (1 - nightK * 0.45);

    // Lens flare follows the sun / moon / nearest fire.
    sunFlare.position.copy(G.player.pos).addScaledVector(sunDir, 180);
    sunFlare.material.opacity = clamp(sunDir.y * 3 + 0.4, 0, 1) * (G.weather === 'clear' ? 0.55 : 0.18);
    const sf = 30 * (1 + duskK * 1.1) * fx.sunsetBoost;
    sunFlare.scale.set(sf, sf, 1);
    moonFlare.position.copy(G.player.pos).addScaledVector(sunDir, -180);
    moonFlare.material.opacity = clamp(-sunDir.y * 3, 0, 0.95) * 0.4;
    let nearestFire = null;
    let nearestD = Infinity;
    for (const f of crafting.fires) {
      const d = Math.hypot(f.x - px, f.z - pz);
      if (d < nearestD) { nearestD = d; nearestFire = f; }
    }
    if (nearestFire) {
      fireFlare.position.set(nearestFire.x, nearestFire.y + 1.2, nearestFire.z);
      fireFlare.material.opacity = (0.35 + 0.15 * Math.sin(t * 7 + nearestFire.id)) * (1 - nightK * 0.7);
      const fs = 8 * (1.15 + 0.15 * Math.sin(t * 3)) * (1 - nightK * 0.35);
      fireFlare.scale.set(fs, fs, 1);
    } else {
      fireFlare.material.opacity = 0;
    }

    // God rays: sun shaft + canopy shafts + campfire shafts (rebuilt on change).
    if (crafting.fires.length !== godrayFireCount) rebuildGodrays();
    if (godrayFx) {
      // Night: campfire shafts nearly vanish (base opacity ~0.01 at full
      // night) so they stop reading as a pale pyramid over the fire;
      // daylight keeps the 0.05 base. Also runs the module's gentle pulse.
      godrayFx.setIntensity(1 - nightK * 0.8);
      godrayFx.update(dt);
    }
    if (sunShaft) {
      // Shaft slants along the sun's direction (apex toward the sun), so it
      // reads as light through the canopy instead of a vertical pillar.
      sunShaft.position.set(px + sunDir.x * 18, py + 20, pz + sunDir.z * 18);
      sunShaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sunDir);
      sunShaft.material.opacity = (0.01 + duskK * 0.035 + dayK * 0.01) * (1 - nightK * 0.9);
    }
    canopyShafts.forEach((m, i) => {
      const ox = i === 0 ? 9 : -11;
      const oz = i === 0 ? -7 : 10;
      m.position.set(px + ox, py + 9, pz + oz);
      m.material.opacity = (dayK * 0.03 + duskK * 0.05) * (fx.quality === 'off' ? 0 : 1);
    });

    // Mist: thicker at night + in storms, drifting slowly — but the night
    // mist stays dark blue-grey, so it reads as night fog, not daylight haze.
    const mistK = (0.3 + nightK * 0.12 + stormK * 0.9) * (fx.quality === 'off' ? 0 : 1);
    const mistTint = 1 - nightK * 0.6;
    for (const m of mists) {
      m.material.opacity = clamp(m.userData.base * mistK, 0, 0.5);
      m.material.color.setRGB(mistTint, mistTint * 0.95, Math.min(1, mistTint * 1.1 + 0.08));
      m.position.x += m.userData.drift * dt;
      if (m.position.x > 60) m.position.x = -60;
      if (m.position.x < -60) m.position.x = 60;
    }

    // Rain follows the camera; wetness rises in rain and dries slowly after.
    if (rain) {
      rain.mesh.position.set(camera.position.x, camera.position.y - 12, camera.position.z);
      rain.update(dt, render.rainLevel || 0);
    }
    const wantWet = (render.rainLevel || 0) > 0.05 ? 1 : 0;
    wet += (wantWet - wet) * Math.min(1, dt * 0.25);
    if (wetStreaks) wetStreaks.setWet(wet);
    if (terrainMat) terrainMat.roughness = 0.95 - wet * 0.4;
    if (lakeMat) lakeMat.roughness = 0.15 - wet * 0.1;
    for (const m of fireStreaks) {
      if (!nearestFire) continue;
      m.position.set(nearestFire.x + 1.5, nearestFire.y + 0.06, nearestFire.z + 0.5);
    }
    if (splash) splash.update(dt);

    // Caustics shimmer on the lake, brightest in daylight.
    if (causticsTex) causticsTex.update(t);
    if (causticsMesh) {
      causticsMesh.material.opacity = (0.03 + dayK * 0.07) * (fx.quality === 'off' ? 0 : 1);
    }

    // Gerstner lake waves (two waves, CPU vertex displacement).
    if (waveMesh) {
      const arr = waveMesh.geometry.attributes.position.array;
      const w1 = { dx: 0.96, dz: 0.28, k: (Math.PI * 2) / 6, amp: 0.09, speed: 1.3, q: 0.5 };
      const w2 = { dx: -0.51, dz: 0.86, k: (Math.PI * 2) / 3.2, amp: 0.05, speed: 2.1, q: 0.5 };
      for (let i = 0; i < arr.length; i += 3) {
        const bx = waveBase[i];
        const bz = waveBase[i + 2];
        const p1 = (bx * w1.dx + bz * w1.dz) * w1.k + t * w1.speed;
        const p2 = (bx * w2.dx + bz * w2.dz) * w2.k + t * w2.speed;
        const c1 = Math.cos(p1);
        const c2 = Math.cos(p2);
        arr[i] = bx - w1.dx * w1.q * w1.amp * c1 - w2.dx * w2.q * w2.amp * c2;
        arr[i + 1] = w1.amp * Math.sin(p1) + w2.amp * Math.sin(p2);
        arr[i + 2] = bz - w1.dz * w1.q * w1.amp * c1 - w2.dz * w2.q * w2.amp * c2;
      }
      waveMesh.geometry.attributes.position.needsUpdate = true;
      waveMesh.geometry.computeVertexNormals();
      void waveNormals;
    }

    // Rain ripples on the lake + ground splashes near the player.
    rippleTimer -= dt;
    if (rippleTimer <= 0 && (render.rainLevel || 0) > 0.15) {
      rippleTimer = 0.28;
      const lake = world.lakePos;
      const a = Math.random() * Math.PI * 2;
      const rr = Math.random() * lake.r * 0.8;
      const rx = lake.x + Math.cos(a) * rr;
      const rz = lake.z + Math.sin(a) * rr;
      for (const r of ripples) {
        if (r.life > 0) continue;
        r.life = 1.1;
        r.mesh.position.set(rx, lake.y + 0.12, rz);
        break;
      }
    }
    for (const r of ripples) {
      if (r.life <= 0) continue;
      r.life -= dt;
      const k = 1 - Math.max(0, r.life) / 1.1;
      r.mesh.scale.setScalar(1 + k * 7);
      r.mesh.material.opacity = 0.5 * (1 - k);
      if (r.life <= 0) r.mesh.material.opacity = 0;
    }
    splashTimer -= dt;
    if (splash && splashTimer <= 0 && (render.rainLevel || 0) > 0.2) {
      splashTimer = 0.4;
      splash.burst(px + (Math.random() - 0.5) * 12, pz + (Math.random() - 0.5) * 12);
    }

    // Campfire: bigger flame + pulsing light + smoke + embers.
    smokeTimer -= dt;
    sparkTimer -= dt;
    for (const f of crafting.fires) {
      const flicker = 0.85 + Math.sin(f.t * 11) * 0.1 + Math.sin(f.t * 23) * 0.06;
      f.flame.scale.set(flicker * 1.3, (0.9 + Math.sin(f.t * 9) * 0.14) * 1.3, flicker * 1.3);
      f.light.intensity = 30 * flicker * 1.35 * (1 - nightK * 0.35);
      f.glow.scale.setScalar(4.5 * (1.15 + 0.15 * Math.sin(t * 3 + f.id)) * (1 - nightK * 0.25));
      f.glow.material.opacity = (0.55 + Math.sin(f.t * 7) * 0.12) * (1 - nightK * 0.55);
      if (smokeTimer <= 0) {
        for (const s of smokes) {
          if (s.life > 0) continue;
          s.life = s.maxLife = 2.2 + Math.random() * 0.8;
          s.sprite.visible = true;
          s.sprite.position.set(f.x + (Math.random() - 0.5) * 0.5, f.y + 1.2, f.z + (Math.random() - 0.5) * 0.5);
          s.vx = (Math.random() - 0.5) * 0.3; s.vy = 1.1 + Math.random() * 0.5; s.vz = (Math.random() - 0.5) * 0.3;
          break;
        }
      }
      if (sparkTimer <= 0) {
        for (let k = 0; k < 2; k++) {
          spawnIn(sparks, f.x + (Math.random() - 0.5) * 0.6, f.y + 0.9, f.z + (Math.random() - 0.5) * 0.6,
            (Math.random() - 0.5) * 0.8, 1.6 + Math.random() * 1.6, (Math.random() - 0.5) * 0.8,
            0.8 + Math.random() * 0.7, 1.0, 0.55, 0.12);
        }
      }
    }
    if (smokeTimer <= 0) smokeTimer = 0.28;
    if (sparkTimer <= 0) sparkTimer = 0.07;
    for (const s of smokes) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) { s.sprite.visible = false; s.sprite.material.opacity = 0; continue; }
      const k = 1 - s.life / s.maxLife;
      s.sprite.position.x += s.vx * dt;
      s.sprite.position.y += s.vy * dt;
      s.sprite.position.z += s.vz * dt;
      const sc = 1 + k * 2.6;
      s.sprite.scale.set(sc, sc, 1);
      s.sprite.material.opacity = 0.28 * Math.sin(Math.min(1, k * 3) * Math.PI * 0.5) * (1 - k * 0.7);
    }
    updatePool(sparks, dt, -0.4, 0.995); // embers rise: negative gravity
    // Falling leaves drift around the camera, faster in a storm.
    leafTimer -= dt;
    if (leafTimer <= 0) {
      leafTimer = 0.5;
      const cols = [[0.45, 0.7, 0.25], [0.85, 0.6, 0.2], [0.6, 0.5, 0.2]];
      const c = cols[Math.floor(Math.random() * cols.length)];
      spawnIn(leaves,
        camera.position.x + (Math.random() - 0.5) * 40,
        camera.position.y + 3 + Math.random() * 4,
        camera.position.z + (Math.random() - 0.5) * 40,
        (Math.random() - 0.5) * (1 + stormK * 3), -0.5 - Math.random() * 0.5, (Math.random() - 0.5) * (1 + stormK * 3),
        6 + Math.random() * 3, c[0], c[1], c[2]);
    }
    updatePool(leaves, dt, -0.05, 0.998);
    // Dust motes near the player.
    if (Math.random() < 0.3) {
      spawnIn(dust, px + (Math.random() - 0.5) * 8, py + 0.5 + Math.random() * 2, pz + (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 0.2, 0.05 + Math.random() * 0.1, (Math.random() - 0.5) * 0.2,
        4 + Math.random() * 2, 0.5, 0.45, 0.35);
    }
    updatePool(dust, dt, 0, 0.999);

    // Debris: gravity + spin + fade.
    for (const d of debris) {
      if (d.life <= 0) continue;
      d.life -= dt;
      d.vy -= 12 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      const gy = world.groundHeight(d.mesh.position.x, d.mesh.position.z) + 0.1;
      if (d.mesh.position.y < gy) { d.mesh.position.y = gy; d.vy = 0; d.vx *= 0.9; d.vz *= 0.9; }
      d.mesh.rotation.x += d.rx * dt;
      d.mesh.rotation.z += d.rz * dt;
      d.mesh.material.opacity = Math.max(0, 0.95 * (d.life / 2.2));
      if (d.life <= 0) d.mesh.visible = false;
    }

    // Contact shadows: player + wolves follow; sun glint on the lake at dusk.
    if (blobMesh) {
      let idx = blobBase.length;
      blobDummy.position.set(px, py + 0.06, pz);
      blobDummy.rotation.set(-Math.PI / 2, 0, 0);
      blobDummy.scale.set(1.7, 1.7, 1);
      blobDummy.updateMatrix();
      blobMesh.setMatrixAt(idx++, blobDummy.matrix);
      for (const w of wolves.list) {
        if (idx >= BLOB_MAX) break;
        blobDummy.position.set(w.x, w.y + 0.06, w.z);
        blobDummy.rotation.set(-Math.PI / 2, 0, 0);
        blobDummy.scale.set(2.3, 2.3, 1);
        blobDummy.updateMatrix();
        blobMesh.setMatrixAt(idx++, blobDummy.matrix);
      }
      blobMesh.count = idx;
      blobMesh.instanceMatrix.needsUpdate = true;
    }
    const lake = world.lakePos;
    glint.material.opacity = duskK * dayK * 0.30 * fx.sunsetBoost;
    glint.position.set(lake.x + Math.sin(0.6) * 8, lake.y + 0.14, lake.z + Math.cos(0.6) * 8);
    glint.rotation.z = 0.6;

    // Wolf ragdoll deaths + glowing eyes at night (drama).
    for (const w of wolves.list) {
      if (w.alive) continue;
      if (w.deathT === undefined || w.deathT >= 2.5) continue;
      if (E.ragdollFall) E.ragdollFall(w.mesh, Math.min(1, w.deathT * 1.4));
      const hpSprite = w.mesh.userData.hpSprite;
      if (hpSprite) hpSprite.material.opacity = 0;
    }
    for (const w of wolves.list) {
      if (!w.alive) continue;
      // A red glow at the head, so the eyes read as burning in the dark.
      if (!w.mesh.userData._eyeGlow) {
        const g = glowSprite(flareTex, 0xff2a1a, 0.7, 0);
        g.position.set(0.95, 0.92, 0);
        w.mesh.add(g);
        w.mesh.userData._eyeGlow = g;
      }
      w.mesh.userData._eyeGlow.material.opacity = nightK * 0.75 * fx.eyeBoost;
      w.mesh.traverse((o) => {
        if (o.isMesh && o.material && o.material.emissive && o.material.emissive.getHex() === 0xff0000) {
          o.material.emissiveIntensity = (2 + nightK * 4) * fx.eyeBoost;
        }
      });
    }

    // SSS fake: leaves + skin glow warm at dusk.
    for (const m of sssMats) m.emissiveIntensity = duskK * 0.35;
    for (const m of skinMats) m.emissiveIntensity = duskK * 0.22;

    // Shelter cloth: vertex waves (fake cloth).
    collectCloth();
    const windAmp = 0.06 + stormK * 0.12;
    for (const c of clothRoofs) {
      const pos = c.mesh.geometry.attributes.position;
      const arr = pos.array;
      for (let vi = 0; vi < pos.count; vi++) {
        const bx = c.base[vi * 3];
        const by = c.base[vi * 3 + 1];
        const edge = Math.abs(bx) / 1.3;
        arr[vi * 3 + 2] = c.base[vi * 3 + 2]
          + Math.sin(bx * 1.4 + t * 3.1 + c.phase) * windAmp * (0.3 + edge)
          + Math.sin(by * 1.1 + t * 2.2 + c.phase * 2) * windAmp * 0.25;
      }
      pos.needsUpdate = true;
    }
    // Marker flag by the first campfire (cloth verlet module).
    if (!flag && crafting.fires.length > 0 && E.createFlag) {
      try {
        const f0 = crafting.fires[0];
        flag = E.createFlag(scene, f0.x + 2.2, f0.y + 3.2, f0.z + 1.2);
        flag.mesh.material.color.setHex(0x9c7a33);
      } catch (e) { flag = null; }
    }
    if (flag) flag.update(dt);

    // Fog: thicker at night (drama), thicker still in storms — after render.update.
    if (scene.fog) {
      if (G.weather === 'storm') { scene.fog.near = 10; scene.fog.far = 44; }
      else if (nightK > 0.5) { scene.fog.near = 16; scene.fog.far = 70; }
    }

    // Env-map refresh for newly built things (campfires, shelters, walls).
    envScanT += dt;
    if (envScanT > 2) { envScanT = 0; applyEnv(scene); }

    // Post: time-of-day grade + lightning bloom + motion-blur DoF + wolf-hit CA.
    if (post && post.enabled) {
      const speedK = clamp(G.player.moving || 0, 0, 1);
      const targetDof = Math.min(0.85, (baseDof[fx.quality] || 0.5) + speedK * 0.2 + stormK * 0.15);
      post.setDofStrength(lerp(post.getDofStrength(), targetDof, 0.1));
      const baseBloom = fx.quality === 'veryhigh' ? 0.9 : fx.quality === 'high' ? 0.7 : 0.5;
      post.setBloomStrength((baseBloom + fx.lightning * 0.7) * (1 - nightK * 0.35));
      // Storms run darker: a lower base exposure under the flash.
      // Nights run darker too: exposure drops with nightK so the frame
      // reads as night (moon + firelight only), not washed-out day.
      post.setExposure((stormK > 0.5 ? 0.88 : 1.12 - nightK * 0.30) + fx.lightning * 0.4 + duskK * 0.06);
      // Grade: cold blue night, warm gold dusk, neutral day, desaturated storm.
      let tr = 1.04, tg = 1.0, tb = 0.96, sat = 1.06;
      if (nightK > 0.5) { tr = 0.82; tg = 0.90; tb = 1.18; sat = 0.88; }
      else if (duskK > 0.5) { tr = 1.12; tg = 1.0; tb = 0.86; sat = 1.10; }
      if (stormK > 0.5) { tr = 0.88; tg = 0.92; tb = 1.05; sat = 0.9; }
      post.setGrade(tr, tg, tb, sat);
      if (G.player.hurtT > prevHurtT + 0.05) caSpike = 1;
      prevHurtT = G.player.hurtT;
      caSpike = Math.max(0, caSpike - dt * 1.8);
      post.setAberration(0.0015 + caSpike * 0.012);
    }
  };

  fx.render = function () {
    if (post && post.enabled) post.render(scene, camera, G_playerPos());
    else renderer.render(scene, camera);
  };
  function G_playerPos() {
    return player.mesh.position;
  }
  fx.resize = function () { if (post) post.resize(); };
  fx.debug = function () {
    let debrisActive = 0;
    for (const d of debris) if (d.life > 0) debrisActive++;
    let smokeActive = 0;
    for (const s of smokes) if (s.life > 0) smokeActive++;
    let sparksActive = 0;
    for (const p of sparks.parts) if (p.life > 0) sparksActive++;
    return {
      quality: fx.quality, wet, flash: fx.lightning,
      debris: debrisActive, smoke: smokeActive, sparks: sparksActive,
      postEnabled: !!(post && post.enabled),
      rainCount: rain ? 'ok' : 'missing',
      godrays: godrayFireCount, flag: !!flag,
    };
  };
  fx.getWet = () => wet;

  setQuality('high');
  return fx;
}
