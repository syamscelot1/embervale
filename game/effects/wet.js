// wet.js — pantulan neon palsu di jalan basah, modul mandiri.
// Dependensi: hanya window.THREE (UMD) + file ini sendiri. Tanpa aset
// eksternal, tanpa jaringan, file:// safe.
//
// Bidang-bidang additive datar di atas jalan, di bawah papan neon —
// tiruan pantulan cahaya neon di aspal basah (bukan pantulan yang
// dihitung dari cahaya). Opacity diatur lewat setWet. Modul ini membawa
// beberapa streak bawaan di jalan utama; panggil addStreak(x, z, w, l,
// color) untuk menambah streak di bawah tiap papan neon yang sebenarnya.
// Menempelkan createWetStreaks ke window.NeonViceEffects (dibuat bila
// belum ada).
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

  // createWetStreaks(scene) -> { group, addStreak(x,z,w,l,color), setWet(wet) }
  // setWet menerima boolean (true/false) atau angka 0..1.
  function createWetStreaks(scene) {
    var THREE = getTHREE();
    if (!THREE) throw new Error('createWetStreaks: window.THREE belum dimuat');
    var group = new THREE.Group();
    var mats = [];
    function addStreak(x, z, w, l, color) {
      var mat = new THREE.MeshBasicMaterial({
        color: color, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      var m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.03, z);
      m.renderOrder = 2;
      group.add(m);
      mats.push(mat);
      return m;
    }
    // Beberapa streak bawaan di jalan utama.
    addStreak(0, -45, 3, 14, 0xff2d78);
    addStreak(0, 45, 3, 14, 0x19e3ff);
    addStreak(-45, 0, 14, 3, 0xffb020);
    addStreak(45, 0, 14, 3, 0x7dff5e);
    scene.add(group);
    return {
      group: group,
      addStreak: addStreak,
      setWet: function (wet) {
        var level = (wet === true) ? 1 : (wet === false ? 0 : clamp(+wet || 0, 0, 1));
        for (var k = 0; k < mats.length; k++) mats[k].opacity = 0.32 * level;
      }
    };
  }

  return { createWetStreaks: createWetStreaks };
});
