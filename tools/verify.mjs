// verify.mjs — EMBERVALE headless verification (Node 22, stdlib only).
// Minimal CDP driver over Node's built-in WebSocket: launches the Hatch
// Chromium build (which needs its measured WebGL domain policy flags),
// opens the game from file:// (loopback HTTP is blocked by Local Network
// Access in this Chromium build — the game is file://-safe, all refs
// relative), runs the scripted self-test (gameplay + effects checks) via
// window.__ember, takes the 4 screenshots, and reports console errors +
// any non-local network request.
//   node tools/verify.mjs
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('..', import.meta.url));
const CHROME = '/opt/meta-chromium/chrome';
const POLICY_FILE = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
const POLICY_SHA256 = '8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6';
const CDP_PORT = 9334;
const BASE = 'file://' + join(here, 'game');
const shots = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8'));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launchChrome(url) {
  const args = [
    '--headless=new', `--remote-debugging-port=${CDP_PORT}`, '--no-sandbox',
    '--disable-dev-shm-usage',
    `--hatch-webgl-allowed-domains-file=${POLICY_FILE}`,
    `--hatch-webgl-allowed-domains-sha256=${POLICY_SHA256}`,
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--allow-file-access-from-files',
    '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--window-size=1280,720', '--hide-scrollbars', url,
  ];
  const proc = spawn(CHROME, args, { stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`);
      if (r.ok) return proc;
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error('chrome did not start CDP');
}

async function connectPage(url) {
  const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
  const pages = list.filter((t) => t.type === 'page');
  const target = pages.find((t) => t.url === url)
    || pages.find((t) => !t.url.startsWith('chrome://') && t.url !== 'about:blank')
    || pages[0];
  if (!target) throw new Error('no page target');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws error')); });
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
    else if (d.method) events.push(d);
  };
  const send = (method, params = {}) => new Promise((res) => {
    const mid = ++id;
    pending.set(mid, res);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Log.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  const hereUrl = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
  if (hereUrl.result?.result?.value !== url) await send('Page.navigate', { url });
  return {
    send, events,
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 600));
      return r.result?.result?.value;
    },
    async shotJpeg() {
      const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
      return Buffer.from(r.result.data, 'base64');
    },
    close() { try { ws.close(); } catch { /* ignore */ } },
  };
}

function pageProblems(page) {
  const problems = [];
  const netReqs = [];
  for (const e of page.events) {
    if (e.method === 'Runtime.exceptionThrown') {
      problems.push('exception: ' + (e.params.exceptionDetails?.exception?.description || e.params.exceptionDetails?.text || 'unknown').slice(0, 300));
    } else if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') {
      problems.push('console.error: ' + e.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
    } else if (e.method === 'Log.entryAdded' && e.params.entry.level === 'error') {
      problems.push('log.error: ' + e.params.entry.text + ' ' + (e.params.entry.url || ''));
    } else if (e.method === 'Network.requestWillBeSent') {
      netReqs.push(e.params.request.url);
    }
  }
  const external = netReqs.filter((u) => !u.startsWith('file://') && !u.startsWith('data:') && u !== 'about:blank');
  return { problems, netReqs, external };
}

async function waitFor(page, expr, timeoutMs, label) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    let v = false;
    try { v = await page.eval(expr); } catch { /* keep waiting */ }
    if (v) return true;
    await sleep(500);
  }
  throw new Error('timeout waiting for ' + label);
}

// The self-test: runs in-page against window.__ember, using the game's own
// build / gather / fight / survive paths. Returns [{name, pass, info}].
const SELFTEST_FN = `(() => {
  const E = window.__ember;
  const out = [];
  function check(name, fn) {
    try {
      const r = fn();
      out.push({ name, pass: r === true, info: r === true ? '' : String(r) });
    } catch (e) {
      out.push({ name, pass: false, info: 'THREW: ' + (e && e.message ? e.message : String(e)) });
    }
  }
  const G = E.G;
  const p = G.player;
  function nearNode(kind, maxD) {
    const n = E.world.nearestNode(kind, p.pos.x, p.pos.z, maxD);
    return n;
  }
  function faceAt(x, z, dist) {
    const dx = x - p.pos.x, dz = z - p.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    p.pos.x = x - (dx / d) * dist;
    p.pos.z = z - (dz / d) * dist;
    p.pos.y = E.world.groundHeight(p.pos.x, p.pos.z);
    p.yaw = Math.atan2(dx, dz);
    E.player.mesh.position.copy(p.pos);
    E.player.mesh.rotation.y = p.yaw;
  }
  function stepN(n, dt) { for (let i = 0; i < n; i++) E.game.step(dt || 1 / 60); }
  // Find a living node whose attack spot (2.5 m away) makes doAttack hit
  // exactly this node: it must be the nearest node of its kind to the spot,
  // and nearer than any node of the other kind.
  function attackable(kind, otherKind) {
    const list = kind === 'tree' ? E.world.trees : E.world.rocks;
    for (const n of list) {
      if (!n.alive) continue;
      const dx = p.pos.x - n.x, dz = p.pos.z - n.z;
      const d = Math.hypot(dx, dz) || 1;
      const ax = n.x + (dx / d) * 2.5, az = n.z + (dz / d) * 2.5;
      const nearestSame = E.world.nearestNode(kind, ax, az, 3.4);
      if (nearestSame !== n) continue;
      const other = E.world.nearestNode(otherKind, ax, az, 3.4);
      const dOther = other ? Math.hypot(other.x - ax, other.z - az) : Infinity;
      if (dOther > 2.5) return { node: n, ax, az };
    }
    return null;
  }
  function standAt(ax, az, tx, tz) {
    p.pos.x = ax; p.pos.z = az;
    p.pos.y = E.world.groundHeight(ax, az);
    p.yaw = Math.atan2(tx - ax, tz - az);
    E.player.mesh.position.copy(p.pos);
    E.player.mesh.rotation.y = p.yaw;
  }

  check('boot', () => E && E.fx && E.render.scene.children.length > 50 ? true : 'scene too small');
  check('fx-quality-default-high', () => E.fx.quality === 'high' ? true : E.fx.quality);
  check('fx-post-enabled', () => E.fx.post && E.fx.post.enabled === true ? true : 'post missing/disabled');
  check('fx-modules-loaded', () => {
    const N = window.NeonViceEffects || {};
    const need = ['createRain', 'createGodRays', 'createWetStreaks', 'createCausticsTexture', 'createFlag', 'createSplash', 'ragdollFall'];
    const missing = need.filter((k) => typeof N[k] !== 'function');
    if (missing.length) return 'missing: ' + missing.join(',');
    if (!window.NeonVicePost) return 'NeonVicePost missing';
    return true;
  });
  check('fx-quality-toggle', () => {
    if (E.fx.setQuality('medium') !== 'medium') return 'medium failed';
    if (E.fx.cycleQuality() !== 'off') return 'off failed';
    if (E.fx.cycleQuality() !== 'veryhigh') return 'veryhigh failed';
    if (E.fx.setQuality('high') !== 'high') return 'high failed';
    const btn = document.getElementById('qualitybtn');
    if (!btn || !btn.textContent.includes('TINGGI')) return 'button label wrong: ' + (btn && btn.textContent);
    return true;
  });
  check('run-start', () => {
    E.game.startRun();
    return G.screen === 'play' && p.hp === 100 ? true : 'screen=' + G.screen + ' hp=' + p.hp;
  });
  check('step-advances-time', () => {
    const t0 = G.time;
    stepN(60);
    return G.time >= t0 + 0.9 ? true : 'time=' + G.time;
  });
  check('chop-tree-fells', () => {
    const pick = attackable('tree', 'rock');
    if (!pick) return 'no clean tree found';
    const tree = pick.node;
    standAt(pick.ax, pick.az, tree.x, tree.z);
    const w0 = p.inv.wood;
    for (let i = 0; i < 3; i++) { p.attackT = 0; E.game._test.doAttack(); }
    if (tree.alive) return 'tree still alive, hp=' + tree.hp;
    if (p.inv.wood < w0 + 5) return 'wood=' + p.inv.wood + ' expected +5';
    return true;
  });
  check('fx-debris-on-fell', () => {
    const d = E.fx.debug();
    return d.debris > 0 ? true : 'no debris active: ' + JSON.stringify(d);
  });
  check('mine-rock', () => {
    const pick = attackable('rock', 'tree');
    if (!pick) return 'no clean rock found';
    const rock = pick.node;
    standAt(pick.ax, pick.az, rock.x, rock.z);
    const s0 = p.inv.stone;
    for (let i = 0; i < 3; i++) { p.attackT = 0; E.game._test.doAttack(); }
    if (rock.alive) return 'rock still alive, hp=' + rock.hp;
    return p.inv.stone >= s0 + 5 ? true : 'stone=' + p.inv.stone;
  });
  check('pick-berries', () => {
    const bush = nearNode('bush', 60);
    if (!bush) return 'no bush found';
    faceAt(bush.x, bush.z, 2.5);
    const b0 = p.inv.berry;
    E.game._test.doInteract();
    return p.inv.berry >= b0 + 2 ? true : 'berry=' + p.inv.berry;
  });
  check('drink-lake', () => {
    const lake = E.world.lakePos;
    let ok = false;
    for (let a = 0; a < 8 && !ok; a++) {
      const ang = (a / 8) * Math.PI * 2;
      const x = lake.x + Math.cos(ang) * (lake.r + 1.5);
      const z = lake.z + Math.sin(ang) * (lake.r + 1.5);
      const bush = E.world.nearestNode('bush', x, z, 3.4);
      if (bush) continue;
      p.pos.x = x; p.pos.z = z;
      p.pos.y = E.world.groundHeight(x, z);
      p.thirst = 50;
      E.game._test.doInteract();
      ok = p.thirst > 50;
    }
    return ok ? true : 'thirst did not rise';
  });
  check('craft-campfire', () => {
    p.inv.wood = 20; p.inv.stone = 10; p.inv.fiber = 8;
    const b = E.crafting.build(G, 'campfire');
    return b && G.stats.firesBuilt === 1 && E.crafting.fires.length === 1 ? true : 'fire not built';
  });
  check('fx-fire-particles', () => {
    for (let i = 0; i < 40; i++) E.fx.update(0.05, G);
    const d = E.fx.debug();
    return d.smoke > 0 && d.sparks > 0 ? true : 'smoke/sparks missing: ' + JSON.stringify(d);
  });
  check('craft-all-recipes', () => {
    p.inv.wood = 30; p.inv.stone = 10; p.inv.fiber = 10;
    p.hp = 50;
    const s = E.crafting.build(G, 'shelter');
    const w = E.crafting.build(G, 'wall');
    const t = E.crafting.build(G, 'torch');
    const sp = E.crafting.build(G, 'spear');
    const band = E.crafting.build(G, 'bandage');
    if (!s || G.stats.sheltersBuilt !== 1) return 'shelter failed';
    if (!w || G.stats.wallsBuilt !== 1) return 'wall failed';
    if (!t || !p.hasTorch) return 'torch failed';
    if (!sp || !p.hasSpear) return 'spear failed';
    if (!band || p.hp !== 75) return 'bandage failed, hp=' + p.hp;
    return true;
  });
  check('cook-at-fire', () => {
    p.inv.meat = 1;
    const ok = E.crafting.cookAtFire(G);
    return ok && p.inv.cooked === 1 ? true : 'cook failed';
  });
  check('eat-berry', () => {
    p.inv.berry = 1; p.hunger = 50;
    E.game._test.eat('berry');
    return p.hunger === 65 ? true : 'hunger=' + p.hunger;
  });
  check('wolf-spawn-kill-ragdoll', () => {
    const w = E.wolves.spawn(p.pos.x + 3, p.pos.z, E.world.groundHeight(p.pos.x + 3, p.pos.z));
    const m0 = p.inv.meat;
    E.wolves.damage(w, 70, G);
    if (w.alive) return 'wolf survived 70 dmg';
    if (G.stats.wolvesSlain !== 1) return 'wolvesSlain=' + G.stats.wolvesSlain;
    if (p.inv.meat !== m0 + 2) return 'meat=' + p.inv.meat;
    if (w.deathT !== 0) return 'deathT=' + w.deathT;
    if (!w.mesh.visible) return 'corpse hidden instantly (no ragdoll)';
    stepN(180); // 3 s: corpse ragdolls, then clears
    if (E.wolves.list.includes(w)) return 'corpse never cleared';
    return true;
  });
  check('wolf-hurts-player', () => {
    p.hp = 100;
    const w = E.wolves.spawn(p.pos.x + 1.5, p.pos.z, E.world.groundHeight(p.pos.x + 1.5, p.pos.z));
    stepN(5);
    return p.hp < 100 ? true : 'hp still 100, wolf state=' + w.state;
  });
  check('quest-gather-completes', () => {
    G.stats.gatheredWood = 10;
    stepN(2);
    return G.quests[0].done ? true : 'gather quest not done';
  });
  check('nightfall-spawns-wolves', () => {
    G.dayTime = 0.5499;
    const n0 = E.wolves.list.length;
    E.game.step(1);
    return E.wolves.list.length >= n0 + 2 ? true : 'wolves=' + E.wolves.list.length;
  });
  check('storm-rain-and-wet', () => {
    G.weather = 'storm'; G.weatherTimer = 90;
    for (let i = 0; i < 40; i++) E.render.update(0.05, G.time, G);
    if (E.render.rainLevel < 0.5) return 'rainLevel=' + E.render.rainLevel;
    for (let i = 0; i < 30; i++) E.fx.update(0.05, G);
    if (E.fx.getWet() < 0.05) return 'wet=' + E.fx.getWet();
    return true;
  });
  check('lightning-flash', () => {
    E.render.strikeLightning();
    if (E.render.lightning <= 0) return 'render.lightning=0';
    E.fx.update(0.05, G);
    if (E.fx.debug().flash <= 0) return 'fx flash=0';
    return true;
  });
  check('fx-stage-all-shots', () => {
    for (const n of ['day', 'craft', 'night', 'storm']) E.fx.stageForShot(n, G);
    return E.fx.quality === 'veryhigh' ? true : 'quality=' + E.fx.quality;
  });
  check('fx-update-all-times', () => {
    for (const dt2 of [0.1, 0.32, 0.52, 0.78]) {
      for (const w of ['clear', 'rain', 'storm']) {
        G.dayTime = dt2; G.weather = w;
        E.fx.update(0.05, G);
        E.render.update(0.05, G.time, G);
      }
    }
    return true;
  });
  check('hud-reads-state', () => {
    E.hud.update(G);
    const clock = document.getElementById('clock').textContent;
    const hp = document.getElementById('numHp').textContent;
    return clock.includes('DAY') && hp.length > 0 ? true : 'clock=' + clock + ' hp=' + hp;
  });
  check('win-path', () => {
    E.game.resetRun();
    E.game.startRun();
    G.day = 5; G.dayTime = 0.999;
    E.game.step(1);
    return G.won && G.screen === 'over' ? true : 'won=' + G.won + ' screen=' + G.screen + ' day=' + G.day;
  });
  check('reset-run', () => {
    E.game.resetRun();
    return p.hp === 100 && p.inv.wood === 0 && G.day === 1 && G.stats.gatheredWood === 0
      && E.wolves.list.length === 0 && E.crafting.buildings.length === 0
      ? true : 'hp=' + p.hp + ' wood=' + p.inv.wood + ' day=' + G.day;
  });
  check('determinism-seed', () => {
    const a = E.world.groundHeight(10, -20);
    const b = E.world.groundHeight(10, -20);
    return a === b && E.world.seed === 1 ? true : 'h=' + a + '/' + b + ' seed=' + E.world.seed;
  });
  return out;
})()`;

const results = { selftest: null, shots: [], problems: [] };

// ---- 1. self-test run ----
const selftestUrl = `${BASE}/index.html?seed=1`;
{
  const proc = await launchChrome(selftestUrl);
  const page = await connectPage(selftestUrl);
  try {
    await waitFor(page, '!!window.__ember', 30000, 'game boot');
    await waitFor(page, '(window.__frames||0) > 5', 180000, '5 frames');
    await sleep(1000);
    const checks = await page.eval(SELFTEST_FN);
    const passed = checks.filter((c) => c.pass).length;
    const { problems, netReqs, external } = pageProblems(page);
    results.selftest = { checks, passed, total: checks.length, problems, netRequests: netReqs.length, external };
    console.log('--- SELFTEST ---');
    for (const c of checks) console.log((c.pass ? 'PASS' : 'FAIL') + ' ' + c.name + (c.info ? ' — ' + c.info : ''));
    console.log(`SELFTEST ${passed}/${checks.length} ${passed === checks.length ? 'ALL PASS' : 'FAILURES'}`);
    console.log('console problems:', problems.length ? problems : 'none');
    console.log('network requests:', netReqs.length, 'external:', external.length ? external : 'none');
  } finally {
    page.close();
    proc.kill();
    await sleep(500);
  }
}

// ---- 2. screenshots ----
mkdirSync(join(here, 'screenshots'), { recursive: true });
for (const old of ['1-day.jpg', '2-craft.jpg', '3-night.jpg', '4-storm.jpg']) {
  try { rmSync(join(here, 'screenshots', old)); } catch { /* already gone */ }
}
{
  const firstUrl = `${BASE}/index.html${shots[0].query}`;
  const proc = await launchChrome(firstUrl);
  try {
    for (const shot of shots) {
      const url = `${BASE}/index.html${shot.query}`;
      const page = await connectPage(url);
      try {
        await waitFor(page, '!!window.__ember', 30000, 'game boot');
        await waitFor(page, '!!window.__shotReady', 180000, 'shot ready');
        await sleep(1500);
        const buf = await page.shotJpeg();
        const out = join(here, 'screenshots', shot.name);
        writeFileSync(out, buf);
        const st = statSync(out);
        const { problems } = pageProblems(page);
        const snap = await page.eval('({day: window.__ember.G.day, weather: window.__ember.G.weather, wolves: window.__ember.wolves.list.length, quality: window.__ember.fx.quality})').catch(() => null);
        console.log('SHOT', shot.name, st.size + ' B', st.size <= 262144 ? 'OK-size' : 'OVER-256KiB', 'problems:', problems.length ? problems : 'none', 'state:', JSON.stringify(snap));
        results.shots.push({ name: shot.name, bytes: st.size, problems, snap });
      } finally {
        page.close();
        await sleep(400);
      }
    }
  } finally {
    proc.kill();
    await sleep(500);
  }
}

console.log('--- DONE ---');
console.log(JSON.stringify(results, null, 2));
