// The camera, the light and the sky: renderer setup, day-night lighting, weather fx.
// One job: make the Vale look like a place — warm sun, cold moon, rain, lightning, fog —
// and keep the camera behind the player so the danger is always in frame.
import * as THREE from 'three';
import { COLORS, WORLD_HALF } from './config.js';
import { daylightFactor } from './config.js';

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRender(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.skyDay);
  scene.fog = new THREE.Fog(COLORS.fogDay, 30, 130);

  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 400);
  camera.position.set(0, 6, 12);

  // Sun: the one shadow-casting light. Moonlight is the same light, dimmed and blue.
  const sun = new THREE.DirectionalLight(COLORS.sunDay, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -45; sun.shadow.camera.right = 45;
  sun.shadow.camera.top = 45; sun.shadow.camera.bottom = -45;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 160;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  scene.add(sun.target);

  const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x3d5a2e, 0.9);
  scene.add(hemi);

  // Sky dome pieces: sun disc, moon disc, stars, drifting clouds.
  const glowTex = makeGlowTexture();
  const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffe9a8, transparent: true, depthWrite: false, fog: false,
  }));
  sunSprite.scale.setScalar(26);
  scene.add(sunSprite);
  const moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xdfe8ff, transparent: true, depthWrite: false, fog: false, opacity: 0,
  }));
  moonSprite.scale.setScalar(16);
  scene.add(moonSprite);

  const starCount = 700;
  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const e = Math.random() * Math.PI * 0.48 + 0.03;
    const r = 190;
    starPos[i * 3] = Math.cos(a) * Math.cos(e) * r;
    starPos[i * 3 + 1] = Math.sin(e) * r;
    starPos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
    color: 0xffffff, size: 1.6, transparent: true, opacity: 0, sizeAttenuation: false, fog: false, depthWrite: false,
  }));
  scene.add(stars);

  // Clouds: soft white billboards drifting across the sky.
  const clouds = [];
  const cloudMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, fog: false });
  for (let i = 0; i < 14; i += 1) {
    const s = new THREE.Sprite(cloudMat.clone());
    s.position.set((Math.random() - 0.5) * 260, 55 + Math.random() * 30, (Math.random() - 0.5) * 260);
    s.scale.set(40 + Math.random() * 30, 10 + Math.random() * 8, 1);
    s.userData.speed = 0.6 + Math.random() * 0.8;
    clouds.push(s);
    scene.add(s);
  }

  // Rain: a curtain of short vertical streaks around the camera, recycled as they fall.
  const RAIN_COUNT = 900;
  const rainGeo = new THREE.BufferGeometry();
  const rainPos = new Float32Array(RAIN_COUNT * 2 * 3);
  const rainVel = new Float32Array(RAIN_COUNT);
  function resetDrop(i, randomY) {
    const x = camera.position.x + (Math.random() - 0.5) * 70;
    const y = randomY ? camera.position.y + Math.random() * 24 : camera.position.y + 18 + Math.random() * 10;
    const z = camera.position.z + (Math.random() - 0.5) * 70;
    rainPos[i * 6] = x; rainPos[i * 6 + 1] = y; rainPos[i * 6 + 2] = z;
    rainPos[i * 6 + 3] = x; rainPos[i * 6 + 4] = y - 0.7; rainPos[i * 6 + 5] = z;
    rainVel[i] = 24 + Math.random() * 10;
  }
  for (let i = 0; i < RAIN_COUNT; i += 1) resetDrop(i, true);
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({
    color: 0xa8c4e0, transparent: true, opacity: 0,
  }));
  scene.add(rain);

  const skyDay = new THREE.Color(COLORS.skyDay);
  const skyDusk = new THREE.Color(COLORS.skyDusk);
  const skyNight = new THREE.Color(COLORS.skyNight);
  const fogDay = new THREE.Color(COLORS.fogDay);
  const fogNight = new THREE.Color(COLORS.fogNight);
  const tmpColor = new THREE.Color();

  let lightning = 0; // 0..1 flash strength, decays each frame
  let rainLevel = 0; // 0..1 current rain intensity (smoothed)

  return {
    renderer, scene, camera, sun, hemi, sunSprite, moonSprite,
    resize(w, h) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
    strikeLightning() { lightning = 1; },
    get lightning() { return lightning; },
    get rainLevel() { return rainLevel; },
    /**
     * Third-person camera: behind the player at `yaw`/`pitch`, pulled in above the terrain.
     * `target` is the player's head position; `groundAt` samples terrain height.
     */
    followCamera(target, yaw, pitch, groundAt, dt, distance = 8.5) {
      const dist = distance;
      const cx = target.x - Math.sin(yaw) * Math.cos(pitch) * dist;
      const cz = target.z - Math.cos(yaw) * Math.cos(pitch) * dist;
      const cy = target.y + 2.2 + Math.sin(pitch) * dist;
      const minY = groundAt(cx, cz) + 1.2;
      const k = 1 - Math.exp(-dt * 14);
      camera.position.x += (cx - camera.position.x) * k;
      camera.position.y += (Math.max(cy, minY) - camera.position.y) * k;
      camera.position.z += (cz - camera.position.z) * k;
      camera.lookAt(target.x, target.y + 1.4, target.z);
    },
    update(dt, time, G) {
      const day = daylightFactor(G.dayTime);
      const night = 1 - day;
      const sunAngle = G.dayTime * Math.PI * 2 - Math.PI / 2; // 0 = dawn horizon
      const sunDir = new THREE.Vector3(Math.cos(sunAngle), Math.sin(sunAngle), 0.35).normalize();
      // Keep the shadow frustum centred on the player.
      sun.position.copy(G.player.pos).addScaledVector(sunDir, 70);
      sun.target.position.copy(G.player.pos);
      sun.target.updateMatrixWorld();
      const stormDim = G.weather === 'storm' ? 0.35 : G.weather === 'rain' ? 0.7 : 1;
      sun.intensity = (0.25 + day * 2.4) * stormDim + lightning * 3;
      sun.color.setHex(day > 0.5 ? 0xfff2cf : 0x8fa8ff);
      hemi.intensity = 0.25 + day * 0.65 + lightning * 0.4;

      // Sky + fog blend: day blue -> dusk orange -> night ink.
      const dusk = Math.exp(-Math.pow((Math.sin(G.dayTime * Math.PI * 2)) / 0.22, 2));
      tmpColor.copy(skyDay).lerp(skyNight, night);
      tmpColor.lerp(skyDusk, dusk * 0.55 * (1 - night * 0.5));
      if (G.weather === 'storm') tmpColor.multiplyScalar(0.38);
      else if (G.weather === 'rain') tmpColor.multiplyScalar(0.75);
      scene.background.copy(tmpColor);
      scene.fog.color.copy(fogDay).lerp(fogNight, night);
      if (G.weather === 'storm') scene.fog.color.multiplyScalar(0.45);
      scene.fog.near = G.weather === 'storm' ? 12 : 30 - night * 12;
      scene.fog.far = G.weather === 'storm' ? 55 : 165 - night * 50;
      renderer.toneMappingExposure = 1.15 + lightning * 0.5;

      // Sun and moon discs ride the same angle, opposite each other.
      sunSprite.position.copy(G.player.pos).addScaledVector(sunDir, 180);
      sunSprite.material.opacity = THREE.MathUtils.clamp(sunDir.y * 3 + 0.4, 0, 1) * (G.weather === 'clear' ? 1 : 0.25);
      moonSprite.position.copy(G.player.pos).addScaledVector(sunDir, -180);
      moonSprite.material.opacity = THREE.MathUtils.clamp(-sunDir.y * 3, 0, 1) * 0.9;
      stars.material.opacity = night * 0.95;
      stars.rotation.y += dt * 0.004;

      for (const c of clouds) {
        c.position.x += c.userData.speed * dt * (G.weather === 'storm' ? 3 : 1);
        if (c.position.x > 150) c.position.x = -150;
        c.material.opacity = (G.weather === 'storm' ? 0.85 : G.weather === 'rain' ? 0.7 : 0.5) * (1 - night * 0.55);
        c.material.color.setHex(G.weather === 'clear' ? 0xffffff : 0x5a5f6e);
      }

      // Rain follows the camera and the weather.
      const wantRain = G.weather === 'rain' ? 0.55 : G.weather === 'storm' ? 1 : 0;
      rainLevel += (wantRain - rainLevel) * Math.min(1, dt * 1.5);
      rain.material.opacity = rainLevel * 0.6;
      if (rainLevel > 0.02) {
        const arr = rainGeo.attributes.position.array;
        for (let i = 0; i < RAIN_COUNT; i += 1) {
          arr[i * 6 + 1] -= rainVel[i] * dt;
          arr[i * 6 + 4] -= rainVel[i] * dt;
          arr[i * 6] += dt * (G.weather === 'storm' ? 6 : 2); // wind slant
          arr[i * 6 + 3] += dt * (G.weather === 'storm' ? 6 : 2);
          if (arr[i * 6 + 1] < camera.position.y - 2) resetDrop(i, false);
        }
        rainGeo.attributes.position.needsUpdate = true;
      }
      lightning = Math.max(0, lightning - dt * 2.2);
    },
    render() { renderer.render(scene, camera); },
  };
}
