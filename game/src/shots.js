// The screenshot scenes behind ?shot=day|craft|night|storm. Each one starts a real run,
// then stages a moment a real play session can reach — gathering by day, building at
// dusk, wolves at night, a storm fight — using the game's own build, spawn and gather
// paths, with a fixed seed, so the same seed always gives the same frame.
import * as THREE from 'three';
import { PLAYER } from './config.js';
import { daylightFactor } from './config.js';

function setQuestDone(G, count) {
  G.quests.forEach((q, i) => { q.done = i < count; });
}

function faceNearestTree(G, world) {
  const tree = world.nearestNode('tree', G.player.pos.x, G.player.pos.z, 30);
  if (!tree) return;
  const dx = tree.x - G.player.pos.x, dz = tree.z - G.player.pos.z;
  G.player.yaw = Math.atan2(dx, dz);
  G.player.pos.x = tree.x - Math.sin(G.player.yaw) * 3.2;
  G.player.pos.z = tree.z - Math.cos(G.player.yaw) * 3.2;
  G.player.pos.y = world.groundHeight(G.player.pos.x, G.player.pos.z);
}

function faceLakeTree(G, world) {
  // Pick the tree nearest the lake's north-east shore, then stand on the far
  // side of it: the tree is chopped in the foreground, the lake + caustics
  // + god rays read behind it.
  const lake = world.lakePos;
  let best = null; let bestD = Infinity;
  for (const t of world.trees) {
    if (!t.alive) continue;
    const d = Math.hypot(t.x - (lake.x + 16), t.z - (lake.z - 14));
    if (d < bestD) { bestD = d; best = t; }
  }
  if (!best) { faceNearestTree(G, world); return; }
  const dx = lake.x - best.x, dz = lake.z - best.z;
  const dl = Math.hypot(dx, dz) || 1;
  G.player.pos.x = best.x - (dx / dl) * 3.2;
  G.player.pos.z = best.z - (dz / dl) * 3.2;
  G.player.pos.y = world.groundHeight(G.player.pos.x, G.player.pos.z);
  G.player.yaw = Math.atan2(best.x - G.player.pos.x, best.z - G.player.pos.z);
}

function settle(G, systems, frames = 40) {
  const nightFactor = 1 - daylightFactor(G.dayTime);
  for (let i = 0; i < frames; i += 1) {
    systems.render.update(0.05, G.time, G);
    systems.crafting.update(0.05, G.time, G.player.pos.x, G.player.pos.z);
    systems.world.update(0.05, G.time, nightFactor);
  }
}

function syncPlayerMesh(G, player) {
  player.mesh.position.copy(G.player.pos);
  player.mesh.rotation.y = G.player.yaw;
  player.mesh.userData.groundY = G.player.pos.y;
}

export function stageShot(name, G, systems) {
  const { render, world, player, wolves, crafting, hud, game } = systems;
  game.startRun();
  G.screen = 'play';
  hud.hideOverlays();
  const p = G.player;

  if (name === 'craft') {
    // Dusk at the camp: a fire, a shelter and a palisade, crafting menu open.
    G.dayTime = 0.52;
    G.time = 150;
    p.inv = { wood: 20, stone: 10, fiber: 8, berry: 4, meat: 1, cooked: 1 };
    p.hp = 92; p.hunger = 71; p.thirst = 66; p.stamina = 88; p.warmth = 84;
    G.stats.gatheredWood = 20; G.stats.gatheredStone = 10; G.stats.berriesPicked = 4;
    setQuestDone(G, 3);
    p.pos.set(2, 0, 4);
    p.pos.y = world.groundHeight(2, 4);
    p.yaw = Math.PI * 0.85;
    p.pitch = 0.15;
    // Fan the camp out ahead of the player: fire centre, shelter left, wall right.
    crafting.build(G, 'campfire', p.yaw);
    crafting.build(G, 'shelter', p.yaw - 0.8);
    crafting.build(G, 'wall', p.yaw + 0.8);
    // Step back so the camp — fire, shelter, wall — sits in frame ahead of the player.
    p.pos.x -= Math.sin(p.yaw) * 2.2;
    p.pos.z -= Math.cos(p.yaw) * 2.2;
    p.pos.y = world.groundHeight(p.pos.x, p.pos.z);
    syncPlayerMesh(G, player);
    hud.clearToasts();
    G.craftOpen = true;
    hud.show('craft');
    hud.update(G);
    hud.setPrompt('');
    settle(G, systems, 30);
    return;
  }

  if (name === 'night') {
    // Deep night: three wolves closing in past the campfire's light.
    G.dayTime = 0.78;
    G.time = 320;
    p.inv = { wood: 8, stone: 5, fiber: 4, berry: 3, meat: 2, cooked: 1 };
    p.hp = 78; p.hunger = 54; p.thirst = 48; p.stamina = 76; p.warmth = 58;
    p.hasTorch = true; p.tool = 'torch';
    player.setTool('torch');
    G.stats.gatheredWood = 12; G.stats.firesBuilt = 1; G.stats.sheltersBuilt = 1; G.stats.mealsEaten = 1;
    setQuestDone(G, 4);
    p.pos.set(-4, 0, 10);
    p.pos.y = world.groundHeight(-4, 10);
    p.yaw = Math.PI * 1.02;
    p.pitch = 0.18;
    crafting.build(G, 'campfire');
    // Step back from the fire so the player, the firelight and the wolves all fit in frame.
    p.pos.x -= Math.sin(p.yaw) * 2.2;
    p.pos.z -= Math.cos(p.yaw) * 2.2;
    p.pos.y = world.groundHeight(p.pos.x, p.pos.z);
    syncPlayerMesh(G, player);
    player.setTorchLight(p.pos, true);
    // Wolves ahead, inside the firelight's edge, eyes glowing.
    const spots = [[9, -3], [12, 2], [8, 6]];
    for (const [dx, dz] of spots) {
      const x = p.pos.x + Math.sin(p.yaw) * dx + Math.cos(p.yaw) * dz;
      const z = p.pos.z + Math.cos(p.yaw) * dx - Math.sin(p.yaw) * dz;
      const w = wolves.spawn(x, z, world.groundHeight(x, z));
      w.state = 'chase';
    }
    // One wolf already bloodied, so its HP bar reads.
    const wounded = wolves.list[0];
    if (wounded) wolves.damage(wounded, 26, G);
    hud.update(G);
    hud.setPrompt('LMB — Attack the Wolf!');
    settle(G, systems, 30);
    return;
  }

  if (name === 'storm') {
    // A storm afternoon: rain, lightning, a wolf at spear's reach by the lake.
    G.dayTime = 0.42;
    G.time = 210;
    G.weather = 'storm';
    G.weatherTimer = 90;
    p.inv = { wood: 10, stone: 6, fiber: 5, berry: 2, meat: 1, cooked: 0 };
    p.hp = 64; p.hunger = 47; p.thirst = 72; p.stamina = 58; p.warmth = 41;
    p.hasSpear = true; p.tool = 'spear';
    player.setTool('spear');
    G.stats.gatheredWood = 18; G.stats.firesBuilt = 1; G.stats.wolvesSlain = 1;
    setQuestDone(G, 5);
    // Stand by the lake shore, facing a wolf that just lunged in.
    p.pos.set(-24, 0, 22);
    p.pos.y = world.groundHeight(-24, 22);
    p.yaw = Math.PI * 0.15;
    p.pitch = 0.15;
    // The wolf lunges in just ahead and to the right, so both it and the
    // spear read — far enough right that its HP bar clears the centre prompt.
    const wx = p.pos.x + Math.sin(p.yaw) * 2.4 + Math.cos(p.yaw) * 3.0;
    const wz = p.pos.z + Math.cos(p.yaw) * 2.4 - Math.sin(p.yaw) * 3.0;
    const w = wolves.spawn(wx, wz, world.groundHeight(wx, wz));
    w.state = 'attack';
    wolves.damage(w, 30, G);
    p.attacking = true;
    player.state.swingT = 0.45;
    player.animate(0, 0, true, false);
    syncPlayerMesh(G, player);
    hud.clearToasts();
    render.strikeLightning();
    hud.update(G);
    hud.setPrompt('LMB — Attack the Wolf!');
    settle(G, systems, 50);
    // No fresh lightning here: the storm reads darkest and rainiest without the flash wash.
    return;
  }

  // Default: day — the cover. Morning light, axe mid-swing on a tree by the
  // lake, the whole survival state on screen: full HUD, inventory, caustics
  // on the water and god rays through the trees behind.
  G.dayTime = 0.32;
  G.time = 90;
  p.inv = { wood: 6, stone: 4, fiber: 3, berry: 2, meat: 0, cooked: 0 };
  p.hp = 100; p.hunger = 82; p.thirst = 90; p.stamina = 94; p.warmth = 96;
  G.stats.gatheredWood = 10; G.stats.gatheredStone = 4; G.stats.berriesPicked = 2;
  setQuestDone(G, 1);
  p.pos.set(6, 0, 8);
  p.pos.y = world.groundHeight(6, 8);
  p.yaw = Math.PI * 0.9;
  p.pitch = 0.15;
  faceLakeTree(G, world);
  p.attacking = true;
  player.state.swingT = 0.4;
  player.animate(0, 0, true, false);
  syncPlayerMesh(G, player);
  hud.update(G);
  hud.setPrompt('LMB — Chop Tree');
  settle(G, systems, 20);
}
