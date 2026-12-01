// Boot and the one loop for EMBERVALE. Input is read every frame, the world advances in
// fixed 1/60 s steps, and the renderer paints what is there. The game moves between four
// screens: title, play, paused and game over.
//
// ?seed=N fixes the world's shape. ?shot=day|craft|night|storm (with &seed=N) stages that
// scene instead of running the loop, paints it a few times and sets window.__shotReady
// for a screenshot — the same code renders it, with game state a real play session can reach.
// ?quality=veryhigh|high|medium|off picks the graphics preset (G cycles it in game).
import * as THREE from 'three';
import { createRender } from './render.js';
import { createWorld } from './world.js';
import { createPlayer } from './player.js';
import { createWolves } from './enemies.js';
import { createCrafting } from './crafting.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { createGame } from './game.js';
import { createFX } from './fx.js';
import { stageShot } from './shots.js';
import { DAY_LENGTH } from './config.js';

// The UMD effects modules (game/effects/*.js, loaded as classic scripts in
// index.html) look for window.THREE at create-time — hand them the module.
window.THREE = THREE;

const STEP = 1 / 60;
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 1337;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const render = createRender(canvas);
const world = createWorld(render.scene, seed);
const playerObj = createPlayer(render.scene);
const wolves = createWolves(render.scene);
const crafting = createCrafting(render.scene);
const audio = createAudio();
const hud = createHud(document);
const input = createInput(canvas);
const game = createGame({ render, world, player: playerObj, wolves, crafting, audio, hud, input });
const G = game.G;
const fx = createFX({ render, world, wolves, crafting, player: playerObj });
G.fx = fx;

// Test/verify hook: window.__ember exposes the live game for tools/verify.mjs.
window.__ember = { G, game, world, wolves, crafting, player: playerObj, render, fx, hud, input };
window.__frames = 0;

const qualityParam = params.get('quality');
if (qualityParam) fx.setQuality(qualityParam);
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyG') fx.cycleQuality();
});
document.getElementById('qualitybtn')?.addEventListener('click', () => fx.cycleQuality());

function resize() {
  render.resize(window.innerWidth, window.innerHeight);
  fx.resize();
}
window.addEventListener('resize', resize);
resize();

// The player starts on the ground, facing the morning sun over the Vale.
playerObj.mesh.position.copy(G.player.pos);
playerObj.mesh.userData.groundY = G.player.pos.y;
playerObj.mesh.rotation.y = G.player.yaw;

function announce(message) { status.textContent = message; }

function runShot(name) {
  stageShot(name, G, { render, world, player: playerObj, wolves, crafting, audio, hud, input, game });
  fx.stageForShot(name, G);
  // The day cover pulls the camera back so the lake reads behind the tree.
  const shotDist = name === 'day' ? 9.5 : 6.2;
  // Let the lights, rain and fire settle, then paint the staged frame.
  let painted = 0;
  function paint() {
    render.update(0.05, G.time, G);
    render.followCamera(
      new THREE.Vector3(G.player.pos.x, G.player.pos.y + 1.6, G.player.pos.z),
      G.player.yaw, G.player.pitch,
      (x, z) => world.groundHeight(x, z), 1, shotDist,
    );
    fx.update(0.05, G);
    fx.render();
    painted += 1;
    window.__frames = painted;
    if (painted < 4) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let accumulator = 0;
  let last = performance.now();
  hud.show('title');
  announce('Embervale. Click to play. Gather by day, build before dark, survive the wolves at night.');

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    if (G.screen === 'play' && !G.craftOpen) {
      while (accumulator >= STEP) {
        game.step(STEP);
        accumulator -= STEP;
        if (G.screen !== 'play') break;
      }
    } else {
      // Title / pause / game over / craft menu: keep the world breathing behind the overlay.
      game.step(0);
      accumulator = 0;
    }
    render.update(Math.min(0.05, accumulator + STEP), G.time, G);
    render.followCamera(
      new THREE.Vector3(G.player.pos.x, G.player.pos.y + 1.6, G.player.pos.z),
      G.player.yaw, G.player.pitch,
      (x, z) => world.groundHeight(x, z),
      Math.min(0.05, accumulator + STEP),
    );
    fx.update(Math.min(0.05, accumulator + STEP), G);
    fx.render();
    window.__frames += 1;
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && G.screen === 'play') {
      G.screen = 'pause';
      hud.show('pause');
    }
  });
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
