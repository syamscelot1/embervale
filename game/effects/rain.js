// rain.js — hujan Points (streak palsu), modul mandiri bisa dipakai ulang.
// Dependensi: hanya window.THREE (UMD) + file ini sendiri. Tanpa aset
// eksternal, tanpa jaringan, file:// safe.
//
// Hujan dari Points dengan tekstur garis vertikal (streak palsu, bukan
// simulasi tetesan). Tetes jatuh di dalam kotak 120 x 25 x 120 yang
// berpusat di mesh — pindahkan mesh mengikuti pemain/kamera supaya hujan
// selalu ada di sekitar kamera. Intensitas ikut rainLevel (0..1).
// Menempelkan createRain ke window.NeonViceEffects (dibuat bila belum ada).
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
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  // Garis vertikal tipis — satu butir hujan digambar sebagai streak palsu.
  function makeStreakTexture(THREE) {
    var c = document.createElement('canvas');
    c.width = 16; c.height = 64;
    var g = c.getContext('2d');
    var grad = g.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.9)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(6, 0, 4, 64);
    return new THREE.CanvasTexture(c);
  }

  // createRain(scene, count) -> { mesh, update(dt, rainLevel), setCount(n) }
  function createRain(scene, count) {
    var THREE = getTHREE();
    if (!THREE) throw new Error('createRain: window.THREE belum dimuat');
    count = Math.max(0, count | 0 || 0);
    var BOX = 60, TOP = 25;
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(Math.max(count, 1) * 3);
    var drops = [];
    var i;
    for (i = 0; i < count; i++) {
      drops.push({ x: rand(-BOX, BOX), y: rand(0, TOP), z: rand(-BOX, BOX), speed: rand(22, 32) });
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var mat = new THREE.PointsMaterial({
      size: 1.6, map: makeStreakTexture(THREE), transparent: true, opacity: 0,
      color: 0x9ab0d8, depthWrite: false, sizeAttenuation: true
    });
    var mesh = new THREE.Points(geo, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);

    function rebuild(n) {
      count = Math.max(0, n | 0 || 0);
      drops = [];
      for (var j = 0; j < count; j++) {
        drops.push({ x: rand(-BOX, BOX), y: rand(0, TOP), z: rand(-BOX, BOX), speed: rand(22, 32) });
      }
      geo.dispose();
      pos = new Float32Array(Math.max(count, 1) * 3);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    }

    return {
      mesh: mesh,
      update: function (dt, rainLevel) {
        var level = clamp(rainLevel || 0, 0, 1);
        mat.opacity = 0.65 * level;
        mesh.visible = level > 0.02;
        if (!mesh.visible) return;
        for (var k = 0; k < count; k++) {
          var d = drops[k];
          d.y -= d.speed * dt * (0.7 + 0.3 * level);
          if (d.y < 0) {
            d.y = rand(20, TOP);
            d.x = rand(-BOX, BOX);
            d.z = rand(-BOX, BOX);
          }
          pos[k * 3] = d.x;
          pos[k * 3 + 1] = d.y;
          pos[k * 3 + 2] = d.z;
        }
        geo.attributes.position.needsUpdate = true;
      },
      setCount: function (n) { rebuild(n); }
    };
  }

  return { createRain: createRain };
});
