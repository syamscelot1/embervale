// ragdoll.js — pose jatuh pejalan kaki (visual saja), modul mandiri.
// Dependensi: hanya window.THREE (UMD) + file ini sendiri — bahkan file
// ini tidak memakai THREE sama sekali, hanya memutar/menurunkan mesh yang
// diberikan. Tanpa aset eksternal, tanpa jaringan, file:// safe.
//
// ragdollFall(mesh, t): t = 0..1 progres jatuh. Badan direbahkan (rotasi
// x menuju -90 derajat) + tinggi pusat badan turun; bila mesh.userData
// menyimpan anggota gerak (armL/armR/legL/legR), anggota itu direntangkan.
// Ini pose tiruan, bukan simulasi fisik — logika jatuh (kapan jatuh,
// berapa lama) tetap di logika game, bukan di sini. Menempelkan
// ragdollFall ke window.NeonViceEffects (dibuat bila belum ada).
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.NeonViceEffects = root.NeonViceEffects || {};
    for (var k in api) { if (Object.prototype.hasOwnProperty.call(api, k)) root.NeonViceEffects[k] = api[k]; }
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  // ragdollFall(mesh, t) — t: 0..1, tanpa nilai balik.
  function ragdollFall(mesh, t) {
    if (!mesh) return;
    t = clamp(t || 0, 0, 1);
    var e = 1 - (1 - t) * (1 - t); // ease-out
    if (mesh.userData._fallBaseY === undefined) mesh.userData._fallBaseY = mesh.position.y;
    mesh.rotation.x = -(Math.PI / 2) * e;
    mesh.position.y = mesh.userData._fallBaseY - 0.6 * e;
    var u = mesh.userData;
    if (u.armL) u.armL.rotation.z = 0.9 * e;
    if (u.armR) u.armR.rotation.z = -0.9 * e;
    if (u.legL) u.legL.rotation.x = 0.5 * e;
    if (u.legR) u.legR.rotation.x = -0.4 * e;
  }

  return { ragdollFall: ragdollFall };
});
