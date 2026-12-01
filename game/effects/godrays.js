// godrays.js — pilar cahaya palsu, modul mandiri bisa dipakai ulang.
// Dependensi: hanya window.THREE (UMD) + file ini sendiri. Tanpa aset
// eksternal, tanpa jaringan, file:// safe.
//
// Kerucut transparan additive di bawah tiap lampu (positions =
// [{x, y, z}]) — tiruan cahaya yang menembus udara malam. Bukan berkas
// cahaya yang dihitung dari sumber cahaya; hanya geometri transparan
// dengan denyut halus. Menempelkan createGodRays ke window.NeonViceEffects
// (dibuat bila belum ada).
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
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  // createGodRays(scene, positions) -> { group, update(dt), setIntensity(v) }
  function createGodRays(scene, positions) {
    var THREE = getTHREE();
    if (!THREE) throw new Error('createGodRays: window.THREE belum dimuat');
    positions = positions || [];
    var group = new THREE.Group();
    var shafts = [];
    var i, p;
    for (i = 0; i < positions.length; i++) {
      p = positions[i];
      var h = Math.max(1, p.y || 6);
      var geo = new THREE.ConeGeometry(2.2, h, 12, 1, true);
      var mat = new THREE.MeshBasicMaterial({
        color: 0xffd9a0, transparent: true, opacity: 0.05,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false
      });
      var cone = new THREE.Mesh(geo, mat);
      // Apex kerucut di atas (di lampu), melebar ke bawah menuju jalan.
      cone.position.set(p.x || 0, (p.y || 6) - h / 2, p.z || 0);
      cone.renderOrder = 5;
      group.add(cone);
      shafts.push({ mat: mat, base: 0.05, phase: i * 1.7 });
    }
    scene.add(group);
    var t = 0;
    return {
      group: group,
      update: function (dt) {
        t += dt;
        for (var k = 0; k < shafts.length; k++) {
          var s = shafts[k];
          s.mat.opacity = s.base * (0.85 + 0.15 * Math.sin(t * 0.7 + s.phase));
        }
      },
      setIntensity: function (v) {
        for (var k = 0; k < shafts.length; k++) shafts[k].base = 0.05 * clamp(v, 0, 2);
      }
    };
  }

  return { createGodRays: createGodRays };
});
