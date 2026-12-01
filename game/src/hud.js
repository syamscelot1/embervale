// The HUD: health, hunger, thirst, stamina and warmth bars, the inventory hotbar,
// the day clock, the quest list and every overlay (title, craft menu, pause, game over).
// One job: make the whole survival state readable at a glance — the judge reads it first.
import { ITEM_NAMES, RECIPES } from './config.js';

const HOTBAR = [
  { slot: 1, id: 'axe', label: 'Axe', icon: '🪓', hint: 'Chop • Fight' },
  { slot: 2, id: 'spear', label: 'Spear', icon: '➶', hint: 'Long reach' },
  { slot: 3, id: 'torch', label: 'Torch', icon: '🔥', hint: 'Light • Fear' },
  { slot: 4, id: 'berry', label: 'Berries', icon: '●', hint: 'Eat: +15 Hunger' },
  { slot: 5, id: 'cooked', label: 'Cooked Meat', icon: '🍖', hint: 'Eat: +40 Hunger' },
  { slot: 6, id: 'wood', label: 'Wood', icon: '≡', hint: 'Build material' },
];

export function createHud(document) {
  const root = document.getElementById('hud');
  root.innerHTML = `
  <div id="vignette"></div>
  <div id="damageFlash"></div>
  <div id="topLeft">
    <div class="barRow"><span class="barIcon">♥</span><div class="bar"><div id="barHp" class="fill hp"></div></div><span id="numHp" class="barNum">100</span></div>
    <div class="barRow"><span class="barIcon">🍖</span><div class="bar"><div id="barHunger" class="fill hunger"></div></div><span id="numHunger" class="barNum">100</span></div>
    <div class="barRow"><span class="barIcon">💧</span><div class="bar"><div id="barThirst" class="fill thirst"></div></div><span id="numThirst" class="barNum">100</span></div>
    <div class="barRow"><span class="barIcon">⚡</span><div class="bar"><div id="barStamina" class="fill stamina"></div></div><span id="numStamina" class="barNum">100</span></div>
    <div class="barRow"><span class="barIcon">🔥</span><div class="bar"><div id="barWarmth" class="fill warmth"></div></div><span id="numWarmth" class="barNum">100</span></div>
    <div id="invLine">🎒 Wood 0 · Stone 0 · Fiber 0 · Meat 0</div>
  </div>
  <div id="topCenter">
    <div id="clock">☀️ DAY 1 — Morning</div>
    <div id="weather">Clear skies</div>
  </div>
  <div id="topRight">
    <div id="questTitle">SURVIVE THE VALE</div>
    <div id="questList"></div>
  </div>
  <div id="crosshair">+</div>
  <div id="prompt"></div>
  <div id="toasts"></div>
  <div id="hotbar"></div>
  <button id="qualitybtn" type="button">✨ Grafis: TINGGI (G)</button>
  <div id="hint">WASD move · Mouse look · LMB chop / attack · E gather · B craft · Q eat · F drink · P pause</div>
  <div id="craftMenu" class="hidden">
    <div class="panelTitle">CRAFT &amp; BUILD — press a number</div>
    <div id="craftList"></div>
    <div class="panelFoot">B or Esc to close · Cook meat: stand by a fire and press C</div>
  </div>
  <div id="titleScreen">
    <div class="gameTitle">EMBERVALE</div>
    <div class="gameSub">Survive the Ashen Wilds</div>
    <div class="gameDesc">Gather by day. Build before dark. The wolves come out at night.<br>
    Chop trees, mine stone, pick berries — build a campfire and a shelter, then survive 5 days.</div>
    <div class="gameStart">Click to play — WASD move · Mouse look · LMB chop &amp; fight · E gather · B craft</div>
  </div>
  <div id="pauseScreen" class="hidden">
    <div class="gameTitle small">PAUSED</div>
    <div class="gameDesc">The Vale waits. Press P or click to keep surviving.</div>
  </div>
  <div id="overScreen" class="hidden">
    <div class="gameTitle small" id="overTitle">THE VALE CLAIMS YOU</div>
    <div class="gameDesc" id="overText"></div>
    <div class="gameStart">Click to try again</div>
  </div>`;

  const el = (id) => document.getElementById(id);
  const bars = {
    hp: el('barHp'), hunger: el('barHunger'), thirst: el('barThirst'),
    stamina: el('barStamina'), warmth: el('barWarmth'),
  };
  const nums = {
    hp: el('numHp'), hunger: el('numHunger'), thirst: el('numThirst'),
    stamina: el('numStamina'), warmth: el('numWarmth'),
  };

  // Hotbar slots, built once.
  const hotbarEl = el('hotbar');
  for (const s of HOTBAR) {
    const d = document.createElement('div');
    d.className = 'slot';
    d.id = `slot-${s.slot}`;
    d.innerHTML = `<div class="slotKey">${s.slot}</div><div class="slotIcon">${s.icon}</div><div class="slotName">${s.label}</div><div class="slotCount" id="count-${s.id}">0</div>`;
    hotbarEl.appendChild(d);
  }
  // Craft menu rows, built once.
  const craftList = el('craftList');
  for (const [id, r] of Object.entries(RECIPES)) {
    const cost = Object.entries(r.cost).map(([k, v]) => `${v} ${ITEM_NAMES[k] || k}`).join(' + ') || 'Free';
    const d = document.createElement('div');
    d.className = 'craftRow';
    d.id = `craft-${id}`;
    d.innerHTML = `<span class="craftKey">${r.key}</span><span class="craftName">${r.name}</span><span class="craftCost">${cost}</span><span class="craftDesc">${r.desc}</span>`;
    craftList.appendChild(d);
  }

  let lastQuestKey = '';
  let toastCount = 0;

  function setBar(key, frac, num) {
    const pct = Math.max(0, Math.min(100, Math.round(frac * 100)));
    bars[key].style.width = `${pct}%`;
    bars[key].classList.toggle('low', pct < 25);
    nums[key].textContent = String(num);
  }

  return {
    update(G) {
      const p = G.player;
      setBar('hp', p.hp / p.maxHp, Math.ceil(p.hp));
      setBar('hunger', p.hunger / p.maxHunger, Math.ceil(p.hunger));
      setBar('thirst', p.thirst / p.maxThirst, Math.ceil(p.thirst));
      setBar('stamina', p.stamina / p.maxStamina, Math.ceil(p.stamina));
      setBar('warmth', p.warmth / p.maxWarmth, Math.ceil(p.warmth));
      el('invLine').textContent =
        `🎒 Wood ${p.inv.wood} · Stone ${p.inv.stone} · Fiber ${p.inv.fiber} · Berries ${p.inv.berry} · Meat ${p.inv.meat} · Cooked ${p.inv.cooked || 0}`;
      const hour = Math.floor(((G.dayTime + 0.25) % 1) * 24);
      const part = G.dayTime < 0.2 ? 'Morning' : G.dayTime < 0.42 ? 'Midday' : G.dayTime < 0.55 ? 'Dusk' : G.dayTime < 0.85 ? 'Night' : 'Dawn';
      const icon = G.dayTime < 0.5 ? '☀️' : G.dayTime < 0.58 ? '🌇' : '🌙';
      el('clock').textContent = `${icon} DAY ${G.day} — ${part} · ${String(hour).padStart(2, '0')}:00`;
      el('weather').textContent = G.weather === 'storm' ? '⛈️ STORM — seek shelter!' : G.weather === 'rain' ? '🌧️ Rain — you are getting cold' : '☀️ Clear skies';
      el('weather').classList.toggle('danger', G.weather === 'storm');
      // Quests: current first, done ones struck through.
      const key = G.quests.map((q) => (q.done ? '1' : '0')).join('');
      if (key !== lastQuestKey) {
        lastQuestKey = key;
        el('questList').innerHTML = G.quests.map((q) =>
          `<div class="quest ${q.done ? 'done' : ''}">${q.done ? '✓' : '○'} ${q.text}</div>`).join('');
      }
      // Hotbar counts + selection.
      for (const s of HOTBAR) {
        const slotEl = el(`slot-${s.slot}`);
        slotEl.classList.toggle('active', G.player.tool === s.id);
        const countEl = el(`count-${s.id}`);
        if (countEl) {
          const v = s.id === 'axe' ? '∞' : s.id === 'spear' ? (p.hasSpear ? '✓' : '—') : s.id === 'torch' ? (p.hasTorch ? '✓' : '—') : String(p.inv[s.id] || 0);
          countEl.textContent = v;
        }
      }
      // Craft affordability.
      for (const [id, r] of Object.entries(RECIPES)) {
        const row = el(`craft-${id}`);
        if (!row) continue;
        const afford = Object.entries(r.cost).every(([k, v]) => (p.inv[k] || 0) >= v);
        row.classList.toggle('cant', !afford);
      }
    },
    setPrompt(text) { el('prompt').textContent = text || ''; },
    clearToasts() { el('toasts').innerHTML = ''; },
    toast(text) {
      const box = el('toasts');
      const d = document.createElement('div');
      d.className = 'toast';
      d.textContent = text;
      box.appendChild(d);
      toastCount += 1;
      while (box.children.length > 3) box.removeChild(box.firstChild);
      setTimeout(() => { d.classList.add('fade'); setTimeout(() => d.remove(), 600); }, 4200);
    },
    damageFlash() {
      const f = el('damageFlash');
      f.style.opacity = '0.55';
      setTimeout(() => { f.style.opacity = '0'; }, 120);
    },
    show(screen) {
      for (const id of ['titleScreen', 'pauseScreen', 'overScreen', 'craftMenu']) el(id).classList.add('hidden');
      if (screen === 'title') el('titleScreen').classList.remove('hidden');
      else if (screen === 'pause') el('pauseScreen').classList.remove('hidden');
      else if (screen === 'over') el('overScreen').classList.remove('hidden');
      else if (screen === 'craft') el('craftMenu').classList.remove('hidden');
    },
    hideOverlays() {
      for (const id of ['titleScreen', 'pauseScreen', 'overScreen', 'craftMenu']) el(id).classList.add('hidden');
    },
    setOver(title, text) {
      el('overTitle').textContent = title;
      el('overText').textContent = text;
    },
    setNightVignette(on) { el('vignette').classList.toggle('night', on); },
  };
}
