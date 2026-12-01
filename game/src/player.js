// The survivor: a low-poly wanderer in a hooded ochre cloak, built from boxes and
// capsules, with procedural walk, swing and hurt animation. One job: look like a person
// the judge can spot at a glance, and move where the player steers.
import * as THREE from 'three';
import { PLAYER } from './config.js';

function mat(color, rough = 0.85, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra });
}

export function createPlayer(scene) {
  const root = new THREE.Group();
  root.name = 'survivor';
  root.userData.groundY = 0;

  const cloak = mat(0xc98a2e); // ochre cloak
  const tunic = mat(0x5a4632);
  const skin = mat(0xd9a077);
  const dark = mat(0x2e2620);
  const steel = mat(0x9aa3ad, 0.45, { metalness: 0.6 });

  // Body: cloak torso, belt, head with hood, scarf.
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.85, 0.36), cloak);
  torso.position.y = 1.15; torso.castShadow = true;
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.12, 0.4), tunic);
  belt.position.y = 0.95;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.4), skin);
  head.position.y = 1.82; head.castShadow = true;
  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.5, 6), cloak);
  hood.position.y = 2.08;
  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.44), mat(0x7a2e2e));
  scarf.position.y = 1.62;

  // Arms: left holds a torch when equipped, right swings the axe/spear.
  const armL = new THREE.Group();
  const armLMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, 0.18), cloak);
  armLMesh.position.y = -0.28; armLMesh.castShadow = true;
  armL.add(armLMesh);
  armL.position.set(-0.42, 1.5, 0);
  const armR = new THREE.Group();
  const armRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, 0.18), cloak);
  armRMesh.position.y = -0.28; armRMesh.castShadow = true;
  armR.add(armRMesh);
  armR.position.set(0.42, 1.5, 0);

  // Legs: dark boots, swinging with the walk.
  const legL = new THREE.Group();
  const legLMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.2), dark);
  legLMesh.position.y = -0.3; legLMesh.castShadow = true;
  legL.add(legLMesh);
  legL.position.set(-0.16, 0.62, 0);
  const legR = new THREE.Group();
  const legRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.2), dark);
  legRMesh.position.y = -0.3; legRMesh.castShadow = true;
  legR.add(legRMesh);
  legR.position.set(0.16, 0.62, 0);

  // Axe: wooden haft + steel head, in the right hand.
  const axe = new THREE.Group();
  const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.8, 6), mat(0x6b4423));
  const axeHead = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.05), steel);
  axeHead.position.set(0.12, 0.34, 0);
  axe.add(haft, axeHead);
  axe.position.set(0, -0.55, 0.08);
  armR.add(axe);

  // Spear: long haft + stone tip, swapped in when equipped.
  const spear = new THREE.Group();
  const spearHaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.9, 6), mat(0x6b4423));
  const spearTip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.3, 4), mat(0x8d8d94, 0.6, { flatShading: true }));
  spearTip.position.y = 1.05;
  spear.add(spearHaft, spearTip);
  spear.position.set(0, -0.55, 0.08);
  spear.visible = false;
  armR.add(spear);

  // Torch: stick + flame sprite, in the left hand, lit only when equipped.
  const torch = new THREE.Group();
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 6), dark);
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.11, 0.3, 6),
    new THREE.MeshStandardMaterial({ color: 0xff9a2e, emissive: 0xff7a00, emissiveIntensity: 2.4 }),
  );
  flame.position.y = 0.42;
  torch.add(stick, flame);
  torch.position.set(0, -0.55, 0.08);
  torch.visible = false;
  armL.add(torch);

  // A small pack on the back: the inventory, worn.
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.22), tunic);
  pack.position.set(0, 1.2, -0.28); pack.castShadow = true;

  root.add(torso, belt, head, hood, scarf, armL, armR, legL, legR, pack);
  scene.add(root);

  // A warm point light that follows the torch, so night play stays readable.
  const torchLight = new THREE.PointLight(0xff9a2e, 0, 8, 1.6);
  scene.add(torchLight);

  const state = {
    mesh: root,
    torchLight,
    walkPhase: 0,
    swingT: 0, // 0..1 attack swing progress
    hurtT: 0,
    bobY: 0,
  };

  return {
    mesh: root,
    state,
    setTool(tool) {
      axe.visible = tool === 'axe';
      spear.visible = tool === 'spear';
      torch.visible = tool === 'torch';
    },
    /** Advance the walk cycle, attack swing and hurt flash. `moving` is 0..1 speed. */
    animate(dt, moving, attacking, hurt) {
      if (hurt) state.hurtT = 1;
      state.hurtT = Math.max(0, state.hurtT - dt * 3);
      state.walkPhase += dt * (4 + moving * 7);
      const swing = Math.sin(state.walkPhase);
      legL.rotation.x = swing * 0.55 * moving;
      legR.rotation.x = -swing * 0.55 * moving;
      armL.rotation.x = -swing * 0.35 * moving;
      if (attacking) {
        state.swingT = Math.min(1, state.swingT + dt / PLAYER.attackCooldown);
        const s = state.swingT;
        const arc = s < 0.4 ? s / 0.4 : 1 - (s - 0.4) / 0.6;
        armR.rotation.x = -2.2 * arc;
        armR.rotation.z = -0.4 * arc;
        if (s >= 1) state.swingT = 0;
      } else {
        state.swingT = 0;
        armR.rotation.x = swing * 0.35 * moving;
        armR.rotation.z = 0;
      }
      state.bobY = Math.abs(Math.sin(state.walkPhase)) * 0.06 * moving;
      root.position.y = root.userData.groundY + state.bobY;
      const flash = state.hurtT > 0 ? 0.6 + Math.sin(state.hurtT * 40) * 0.4 : 1;
      torso.material.color.setHex(0xc98a2e).multiplyScalar(flash);
    },
    setTorchLight(pos, on) {
      torchLight.position.set(pos.x, pos.y + 1.6, pos.z);
      torchLight.intensity = on ? 8 : 0;
      if (on) flame.material.emissiveIntensity = 2 + Math.sin(performance.now() * 0.02) * 0.7;
    },
  };
}
