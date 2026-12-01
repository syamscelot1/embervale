// splash.js — cipratan air (partikel palsu), modul mandiri bisa dipakai ulang.
// Dependensi: hanya window.THREE (UMD) + file ini sendiri. Tanpa aset
// eksternal, tanpa jaringan, file:// safe.
//
// Partikel Points palsu: burst(x, z) melontarkan ~24 tetes yang jatuh
// dengan gravitasi dan hilang setelah 1 detik. Bukan simulasi cairan —
// hanya titik-titik yang bergerak parabola. Menempelkan createSplash ke
// window.NeonViceEffects (dibuat bila belum ada).
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.NeonViceEffects = root.NeonViceEffects || {};
    for (var k in api) { if (Object.prototype.hasOwnProperty.call(api, k)) root.NeonViceEffects[k] = api[k]; }
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function getTHREE() {
    if (typeof window !== 'undefined' && window.THREE) return window.THREE;
    if (typeof self !== 'undefined' && self.THREE) return self.THREE;
    if (typeof globalThis !== 'undefined' && globalThis.THREE) return globalThis.THREE;
    return null;
  }
  function rand(a, b) { return a + Math.random() * (b - a); }

  // Titik bulat lembut, digambar sekali saat runtime.
  function makeDotTexture(THREE) {
    var c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    var g = c.getContext('2d');
    var grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.7)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  // createSplash(scene) -> { mesh, burst(x, z), update(dt) }
  function createSplash(scene) {
    var THREE = getTHREE();
    if (!THREE) throw new Error('createSplash: window.THREE belum dimuat');
    var MAX = 120;
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(MAX * 3);
    var i;
    for (i = 0; i < MAX; i++) { pos[i * 3 + 1] = -100; }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var mat = new THREE.PointsMaterial({
      size: 0.22, map: makeDotTexture(THREE), transparent: true, opacity: 0.9,
      color: 0xbfe8ff, depthWrite: false, sizeAttenuation: true
    });
    var mesh = new THREE.Points(geo, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    var parts = [];
    for (i = 0; i < MAX; i++) parts.push({ life: 0, vx: 0, vy: 0, vz: 0 });
    return {
      mesh: mesh,
      burst: function (x, z) {
        var n = 0;
        for (var k = 0; k < MAX && n < 24; k++) {
          if (parts[k].life > 0) continue;
          n++;
          var a = rand(0, Math.PI * 2), sp = rand(1, 3);
          parts[k].life = 1;
          parts[k].vx = Math.cos(a) * sp;
          parts[k].vy = rand(2, 5);
          parts[k].vz = Math.sin(a) * sp;
          pos[k * 3] = x; pos[k * 3 + 1] = 0.15; pos[k * 3 + 2] = z;
        }
        geo.attributes.position.needsUpdate = true;
      },
      update: function (dt) {
        for (var k = 0; k < MAX; k++) {
          var p = parts[k];
          if (p.life <= 0) continue;
          p.life -= dt;
          p.vy -= 14 * dt;
          pos[k * 3] += p.vx * dt;
          pos[k * 3 + 1] += p.vy * dt;
          pos[k * 3 + 2] += p.vz * dt;
          if (p.life <= 0 || pos[k * 3 + 1] < 0) {
            p.life = 0;
            pos[k * 3 + 1] = -100;
          }
        }
        geo.attributes.position.needsUpdate = true;
      }
    };
  }

  return { createSplash: createSplash };
});
