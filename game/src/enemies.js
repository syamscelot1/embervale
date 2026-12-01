// The night's threat: grey wolves with glowing red eyes, an HP bar over each head,
// and a simple hunt — roam by day, stalk and chase by night, flee from fire and pain.
// One job: make the dark dangerous, and make the danger readable before it arrives.
import * as THREE from 'three';
import { WOLF } from './config.js';
import { daylightFactor } from './config.js';

function wolfMaterial(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true, ...opts });
}

function makeHpSprite() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 10;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(1.6, 0.25, 1);
  sprite.userData.canvas = c;
  sprite.userData.tex = tex;
  return sprite;
}

function drawHp(sprite, frac) {
  const c = sprite.userData.canvas;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 10);
  g.fillStyle = 'rgba(10,10,14,0.85)';
  g.fillRect(0, 0, 64, 10);
  g.fillStyle = frac > 0.5 ? '#e33' : frac > 0.25 ? '#e80' : '#e33';
  g.fillStyle = '#d23b3b';
  g.fillRect(2, 2, 60 * Math.max(0, frac), 6);
  sprite.userData.tex.needsUpdate = true;
}

export function createWolves(scene) {
  const wolves = [];
  const bodyGeo = new THREE.BoxGeometry(1.25, 0.55, 0.5);
  const headGeo = new THREE.BoxGeometry(0.5, 0.42, 0.42);
  const snoutGeo = new THREE.BoxGeometry(0.28, 0.2, 0.24);
  const earGeo = new THREE.ConeGeometry(0.11, 0.26, 4);
  const legGeo = new THREE.BoxGeometry(0.13, 0.5, 0.13);
  const tailGeo = new THREE.BoxGeometry(0.5, 0.12, 0.12);
  const eyeGeo = new THREE.SphereGeometry(0.05, 6, 5);
  const grey = wolfMaterial(0x6f7076);
  const darkGrey = wolfMaterial(0x4a4b52);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff0000, emissiveIntensity: 3 });

  function buildMesh() {
    const root = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, grey);
    body.position.y = 0.62; body.castShadow = true;
    const head = new THREE.Mesh(headGeo, darkGrey);
    head.position.set(0.78, 0.85, 0); head.castShadow = true;
    const snout = new THREE.Mesh(snoutGeo, darkGrey);
    snout.position.set(1.08, 0.78, 0);
    const earL = new THREE.Mesh(earGeo, darkGrey);
    earL.position.set(0.68, 1.12, 0.14);
    const earR = new THREE.Mesh(earGeo, darkGrey);
    earR.position.set(0.68, 1.12, -0.14);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(0.95, 0.92, 0.16);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.95, 0.92, -0.16);
    const tail = new THREE.Mesh(tailGeo, darkGrey);
    tail.position.set(-0.8, 0.72, 0);
    tail.rotation.z = 0.5;
    root.add(body, head, snout, earL, earR, eyeL, eyeR, tail);
    const legs = [];
    for (const [lx, lz] of [[0.45, 0.18], [0.45, -0.18], [-0.45, 0.18], [-0.45, -0.18]]) {
      const leg = new THREE.Mesh(legGeo, darkGrey);
      leg.position.set(lx, 0.25, lz);
      root.add(leg);
      legs.push(leg);
    }
    const hp = makeHpSprite();
    hp.position.y = 1.55;
    drawHp(hp, 1);
    root.add(hp);
    root.userData.legs = legs;
    root.userData.hpSprite = hp;
    scene.add(root);
    return root;
  }

  return {
    list: wolves,
    spawn(x, z, y) {
      const mesh = buildMesh();
      mesh.position.set(x, y, z);
      const wolf = {
        mesh, x, z, y,
        hp: WOLF.maxHp, maxHp: WOLF.maxHp,
        state: 'stalk', // roam | stalk | chase | attack | flee | dead
        attackT: 0, growlT: 0, phase: Math.random() * 10,
        targetX: x, targetZ: z, retargetT: 0,
        alive: true,
      };
      wolves.push(wolf);
      return wolf;
    },
    removeDead() {
      for (let i = wolves.length - 1; i >= 0; i -= 1) {
        if (!wolves[i].alive && (wolves[i].deathT === undefined || wolves[i].deathT > 2.5)) {
          scene.remove(wolves[i].mesh);
          wolves.splice(i, 1);
        }
      }
    },
    /** One wolf's brain: pick a state from light, distance and fire, then move. */
    update(G, dt, world, fires) {
      const night = daylightFactor(G.dayTime) < 0.5;
      const px = G.player.pos.x, pz = G.player.pos.z;
      for (const w of wolves) {
        if (!w.alive) {
          // The fallen wolf lies for a while (fx.js ragdolls the pose) before
          // it is cleared away — deathT is advanced here, removal below.
          w.deathT = (w.deathT || 0) + dt;
          const hpSprite = w.mesh.userData.hpSprite;
          if (hpSprite) hpSprite.material.opacity = 0;
          continue;
        }
        w.attackT = Math.max(0, w.attackT - dt);
        w.growlT = Math.max(0, w.growlT - dt);
        w.phase += dt * 8;
        const dx = px - w.x, dz = pz - w.z;
        const dist = Math.hypot(dx, dz);
        let nearFire = false;
        for (const f of fires) {
          if (Math.hypot(f.x - w.x, f.z - w.z) < WOLF.fireFearRange) { nearFire = true; break; }
        }
        const aggro = night ? WOLF.aggroRange : WOLF.dayAggroRange;
        if (w.hp < WOLF.maxHp * 0.3) w.state = 'flee';
        else if (dist < WOLF.attackRange) w.state = 'attack';
        else if (dist < aggro && !nearFire) w.state = 'chase';
        else if (night && dist < aggro * 1.6) w.state = 'stalk';
        else w.state = 'roam';

        let speed = 0;
        let tx = w.x, tz = w.z;
        if (w.state === 'chase') { speed = WOLF.chaseSpeed; tx = px; tz = pz; }
        else if (w.state === 'stalk') { speed = WOLF.stalkSpeed; tx = px; tz = pz; }
        else if (w.state === 'flee') {
          speed = WOLF.chaseSpeed * 0.9;
          tx = w.x - dx; tz = w.z - dz;
          if (dist > 34) { w.alive = false; w.mesh.visible = false; }
        } else {
          speed = WOLF.roamSpeed;
          w.retargetT -= dt;
          if (w.retargetT <= 0) {
            w.retargetT = 3 + Math.random() * 4;
            w.targetX = w.x + (Math.random() - 0.5) * 24;
            w.targetZ = w.z + (Math.random() - 0.5) * 24;
          }
          tx = w.targetX; tz = w.targetZ;
        }
        if (w.state === 'attack') {
          if (w.attackT <= 0 && dist < WOLF.attackRange + 0.4) {
            w.attackT = WOLF.attackCooldown;
            G.hurtPlayer(WOLF.attackDamage, 'wolf');
          }
        } else if (speed > 0) {
          const mx = tx - w.x, mz = tz - w.z;
          const md = Math.hypot(mx, mz);
          if (md > 0.2) {
            w.x += (mx / md) * speed * dt;
            w.z += (mz / md) * speed * dt;
            w.mesh.rotation.y = Math.atan2(mx, mz) + Math.PI / 2;
          }
        }
        // Keep wolves on the ground and inside the Vale.
        w.x = THREE.MathUtils.clamp(w.x, -58, 58);
        w.z = THREE.MathUtils.clamp(w.z, -58, 58);
        w.y = world.groundHeight(w.x, w.z);
        w.mesh.position.set(w.x, w.y, w.z);
        const legs = w.mesh.userData.legs;
        const sw = Math.sin(w.phase) * (speed > 0 ? 0.5 : 0.05);
        legs[0].rotation.x = sw; legs[3].rotation.x = sw;
        legs[1].rotation.x = -sw; legs[2].rotation.x = -sw;
        w.mesh.userData.hpSprite.material.opacity = w.hp < w.maxHp ? 1 : 0.55;
        if (w.state === 'chase' && w.growlT <= 0) {
          w.growlT = 4 + Math.random() * 3;
          G.audio.growl();
        }
      }
      this.removeDead();
    },
    damage(wolf, amount, G) {
      wolf.hp -= amount;
      drawHp(wolf.mesh.userData.hpSprite, wolf.hp / wolf.maxHp);
      if (wolf.hp <= 0) {
        wolf.alive = false;
        wolf.deathT = 0; // fx.js ragdolls the fall; removeDead clears it after 2.5 s
        G.stats.wolvesSlain += 1;
        G.addItem('meat', WOLF.meatDrop);
        G.toast(`Wolf slain! +${WOLF.meatDrop} Raw Meat — cook it at a campfire.`);
        G.audio.wolfDie();
      } else {
        G.audio.wolfHit();
      }
    },
  };
}
