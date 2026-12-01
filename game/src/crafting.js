// Crafting and building: recipes turn gathered wood, stone and fiber into the things
// that answer the night — fire, shelter, walls, a spear. One job: check costs, spend
// them, and place a real, working building in the world.
import * as THREE from 'three';
import { RECIPES } from './config.js';

function mat(color, rough = 0.9, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra });
}

export function canAfford(inv, cost) {
  return Object.entries(cost).every(([k, v]) => (inv[k] || 0) >= v);
}
export function spend(inv, cost) {
  for (const [k, v] of Object.entries(cost)) inv[k] -= v;
}

export function createCrafting(scene) {
  const buildings = []; // {type, mesh, x, z, light?, flame?, t}
  const fireLights = [];
  let fireId = 0;

  function makeCampfire(x, z, y) {
    const g = new THREE.Group();
    const stoneGeo = new THREE.DodecahedronGeometry(0.22, 0);
    const stoneMat = mat(0x8d8d94, 0.95, { flatShading: true });
    for (let i = 0; i < 7; i += 1) {
      const s = new THREE.Mesh(stoneGeo, stoneMat);
      const a = (i / 7) * Math.PI * 2;
      s.position.set(Math.cos(a) * 0.75, 0.12, Math.sin(a) * 0.75);
      s.castShadow = true;
      g.add(s);
    }
    const logGeo = new THREE.CylinderGeometry(0.09, 0.11, 1.1, 5);
    const logMat = mat(0x6b4423);
    for (let i = 0; i < 4; i += 1) {
      const log = new THREE.Mesh(logGeo, logMat);
      const a = (i / 4) * Math.PI;
      log.position.y = 0.22;
      log.rotation.z = Math.PI / 2.4;
      log.rotation.y = a;
      log.castShadow = true;
      g.add(log);
    }
    const flameMat = new THREE.MeshStandardMaterial({
      color: 0xff9a2e, emissive: 0xff7a00, emissiveIntensity: 1.65, transparent: true, opacity: 0.95,
    });
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.1, 7), flameMat);
    flame.position.y = 0.75;
    g.add(flame);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlow(), color: 0xff9a2e, transparent: true, opacity: 0.7,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.scale.setScalar(4.5);
    glow.position.y = 0.9;
    g.add(glow);
    const light = new THREE.PointLight(0xff8a2e, 30, 14, 1.7);
    light.position.y = 1.4;
    light.castShadow = true;
    light.shadow.mapSize.set(512, 512);
    g.add(light);
    g.position.set(x, y, z);
    scene.add(g);
    const b = { type: 'campfire', mesh: g, x, z, y, flame, glow, light, t: Math.random() * 10, id: fireId++ };
    buildings.push(b);
    fireLights.push(b);
    return b;
  }

  function makeGlow() {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function makeShelter(x, z, y) {
    const g = new THREE.Group();
    const cloth = mat(0xb59a68, 1, { side: THREE.DoubleSide });
    const poleMat = mat(0x6b4423);
    // A-frame tent: two slanted cloth planes + ridge pole + bedroll.
    const roofGeo = new THREE.PlaneGeometry(2.6, 2.2);
    const left = new THREE.Mesh(roofGeo, cloth);
    left.position.set(0, 0.85, -0.55);
    left.rotation.x = -0.72;
    left.castShadow = true;
    const right = new THREE.Mesh(roofGeo, cloth);
    right.position.set(0, 0.85, 0.55);
    right.rotation.x = 0.72;
    right.castShadow = true;
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.8, 6), poleMat);
    ridge.rotation.x = Math.PI / 2;
    ridge.position.y = 1.55;
    const bed = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 1.9), mat(0x4a5a3a));
    bed.position.y = 0.1;
    g.add(left, right, ridge, bed);
    g.position.set(x, y, z);
    g.rotation.y = Math.random() * Math.PI;
    scene.add(g);
    const b = { type: 'shelter', mesh: g, x, z, y, t: 0 };
    buildings.push(b);
    return b;
  }

  function makeWall(x, z, y, yaw) {
    const g = new THREE.Group();
    const plankMat = mat(0x7a5230);
    for (let i = 0; i < 5; i += 1) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.34, 0.14), plankMat);
      plank.position.y = 0.25 + i * 0.36;
      plank.castShadow = true;
      g.add(plank);
    }
    for (const px of [-1.4, 1.4]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.1, 0.22), mat(0x5a3a20));
      post.position.set(px, 1.0, 0);
      post.castShadow = true;
      g.add(post);
    }
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    scene.add(g);
    const b = { type: 'wall', mesh: g, x, z, y, t: 0 };
    buildings.push(b);
    return b;
  }

  return {
    buildings,
    get fires() { return fireLights; },
    /** Build `recipeId` in front of the player. Returns the building or null. */
    build(G, recipeId, yawOverride = null) {
      const recipe = RECIPES[recipeId];
      if (!recipe) return null;
      if (recipeId === 'bandage') {
        if (!canAfford(G.player.inv, recipe.cost)) { G.toast('Not enough Fiber for a bandage.'); return null; }
        spend(G.player.inv, recipe.cost);
        G.player.hp = Math.min(G.player.maxHp, G.player.hp + 25);
        G.audio.craft();
        G.toast('Bandage used: +25 Health.');
        return { type: 'bandage' };
      }
      if (recipeId === 'spear') {
        if (G.player.hasSpear) { G.toast('You already carry a spear.'); return null; }
        if (!canAfford(G.player.inv, recipe.cost)) { G.toast('Need 3 Wood + 2 Stone for a spear.'); return null; }
        spend(G.player.inv, recipe.cost);
        G.player.hasSpear = true;
        G.player.tool = 'spear';
        G.audio.craft();
        G.toast('Wooden Spear crafted! Press 2 to wield it.');
        return { type: 'spear' };
      }
      if (recipeId === 'torch') {
        if (G.player.hasTorch) { G.toast('You already carry a torch.'); return null; }
        if (!canAfford(G.player.inv, recipe.cost)) { G.toast('Need 2 Wood + 1 Fiber for a torch.'); return null; }
        spend(G.player.inv, recipe.cost);
        G.player.hasTorch = true;
        G.player.tool = 'torch';
        G.audio.craft();
        G.toast('Torch crafted! Press 3 to hold it — wolves hate the flame.');
        return { type: 'torch' };
      }
      if (!canAfford(G.player.inv, recipe.cost)) {
        const missing = Object.entries(recipe.cost).filter(([k, v]) => (G.player.inv[k] || 0) < v)
          .map(([k, v]) => `${v - (G.player.inv[k] || 0)} more ${k}`).join(', ');
        G.toast(`Need ${missing} for a ${recipe.name}.`);
        return null;
      }
      const yaw = yawOverride ?? G.player.yaw;
      const fx = G.player.pos.x + Math.sin(yaw) * 3;
      const fz = G.player.pos.z + Math.cos(yaw) * 3;
      const fy = G.world.groundHeight(fx, fz);
      spend(G.player.inv, recipe.cost);
      let b = null;
      if (recipeId === 'campfire') { b = makeCampfire(fx, fz, fy); G.stats.firesBuilt += 1; }
      else if (recipeId === 'shelter') { b = makeShelter(fx, fz, fy); G.stats.sheltersBuilt += 1; }
      else if (recipeId === 'wall') { b = makeWall(fx, fz, fy, yaw); G.stats.wallsBuilt += 1; }
      if (b) {
        G.audio.build();
        G.toast(`${recipe.name} built! ${recipe.desc}`);
      }
      return b;
    },
    /** Cook raw meat at the nearest campfire within 4 m. Returns true when cooked. */
    cookAtFire(G) {
      const fire = fireLights.find((f) => Math.hypot(f.x - G.player.pos.x, f.z - G.player.pos.z) < 4.5);
      if (!fire) { G.toast('Stand near a campfire to cook.'); return false; }
      if ((G.player.inv.meat || 0) < 1) { G.toast('No Raw Meat to cook — slay a wolf first.'); return false; }
      G.player.inv.meat -= 1;
      G.player.inv.cooked = (G.player.inv.cooked || 0) + 1;
      G.audio.craft();
      G.toast('Cooked Meat ready! Press 5 to eat — restores 40 Hunger.');
      return true;
    },
    /** Animate flames and firelight; returns the nearest fire distance for warmth/audio. */
    update(dt, time, px, pz) {
      let nearest = Infinity;
      for (const f of fireLights) {
        f.t += dt;
        const flicker = 0.85 + Math.sin(f.t * 11) * 0.1 + Math.sin(f.t * 23) * 0.06;
        f.flame.scale.set(flicker, 0.9 + Math.sin(f.t * 9) * 0.14, flicker);
        f.flame.rotation.y += dt * 2;
        f.light.intensity = 30 * flicker;
        f.glow.material.opacity = 0.55 + Math.sin(f.t * 7) * 0.12;
        const d = Math.hypot(f.x - px, f.z - pz);
        if (d < nearest) nearest = d;
      }
      return nearest;
    },
  };
}
