// cloth.js — bendera kain verlet sederhana, modul mandiri bisa dipakai ulang.
// Dependensi: hanya window.THREE (UMD) + file ini sendiri. Tanpa aset
// eksternal, tanpa jaringan, file:// safe.
//
// Kain tiruan: grid 6x4 segmen (7x5 titik), kolom tiang dijepit, ujung
// bebas. Integrasi verlet + constraint jarak antar tetangga, angin sinus.
// Bukan simulasi kain yang akurat — hanya cukup untuk terlihat berkibar.
// Menempelkan createFlag ke window.NeonViceEffects (dibuat bila belum ada).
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

  // createFlag(scene, x, y, z) -> { mesh, group, update(dt) }
  // x,y,z = posisi ujung atas tiang (tepi atas kain menempel di tiang).
  function createFlag(scene, x, y, z) {
    var THREE = getTHREE();
    if (!THREE) throw new Error('createFlag: window.THREE belum dimuat');
    var COLS = 6, ROWS = 4, W = 1.8, H = 1.1;
    var nx = COLS + 1, ny = ROWS + 1;
    var pts = [];
    var r, c;
    for (r = 0; r < ny; r++) {
      for (c = 0; c < nx; c++) {
        var px = x + (c / COLS) * W;
        var py = y - (r / ROWS) * H;
        pts.push({ x: px, y: py, z: z, px: px, py: py, pz: z, pinned: c === 0 });
      }
    }
    function idx(cc, rr) { return rr * nx + cc; }
    var cons = [];
    for (r = 0; r < ny; r++) {
      for (c = 0; c < nx; c++) {
        if (c < COLS) cons.push([idx(c, r), idx(c + 1, r), W / COLS]);
        if (r < ROWS) cons.push([idx(c, r), idx(c, r + 1), H / ROWS]);
      }
    }
    var geo = new THREE.PlaneGeometry(W, H, COLS, ROWS);
    var mat = new THREE.MeshBasicMaterial({ color: 0xff2d78, side: THREE.DoubleSide });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    // PlaneGeometry berpusat di tengah; geser supaya tepi kiri di tiang.
    mesh.position.set(x + W / 2, y - H / 2, z);
    var group = new THREE.Group();
    var pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 3.2, 8),
      new THREE.MeshBasicMaterial({ color: 0x8a8f98 })
    );
    pole.position.set(x, y - 1.6, z);
    group.add(pole);
    group.add(mesh);
    scene.add(group);

    var t = 0;
    function update(dt) {
      t += dt;
      dt = Math.min(dt, 1 / 30);
      var k, p, tmp;
      for (k = 0; k < pts.length; k++) {
        p = pts[k];
        if (p.pinned) continue;
        var wind = Math.sin(t * 2.5 + p.y * 1.3 + p.x * 0.8) * 0.55;
        var vx = (p.x - p.px) * 0.98 + wind * dt * dt * 8;
        var vy = (p.y - p.py) * 0.98 - 0.35 * dt * dt * 8;
        var vz = (p.z - p.pz) * 0.98 + Math.cos(t * 1.9 + p.x * 1.1) * dt * dt * 5;
        tmp = p.x; p.x += vx; p.px = tmp;
        tmp = p.y; p.y += vy; p.py = tmp;
        tmp = p.z; p.z += vz; p.pz = tmp;
      }
      for (var it = 0; it < 3; it++) {
        for (k = 0; k < cons.length; k++) {
          var a = pts[cons[k][0]], b = pts[cons[k][1]], rest = cons[k][2];
          var dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
          var d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.0001;
          var diff = (d - rest) / d;
          var wa = a.pinned ? 0 : 0.5, wb = b.pinned ? 0 : 0.5;
          var sum = wa + wb || 1;
          a.x += dx * diff * (wa / sum); a.y += dy * diff * (wa / sum); a.z += dz * diff * (wa / sum);
          b.x -= dx * diff * (wb / sum); b.y -= dy * diff * (wb / sum); b.z -= dz * diff * (wb / sum);
        }
      }
      var arr = geo.attributes.position.array;
      for (r = 0; r < ny; r++) {
        for (c = 0; c < nx; c++) {
          p = pts[idx(c, r)];
          var vi = (r * nx + c) * 3;
          // Koordinat lokal mesh: x dari -W/2..W/2, y dari H/2..-H/2,
          // dan PlaneGeometry disusun baris atas dulu.
          arr[vi] = p.x - (x + W / 2);
          arr[vi + 1] = p.y - (y - H / 2);
          arr[vi + 2] = p.z - z;
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
    }
    return { mesh: mesh, group: group, update: update };
  }

  return { createFlag: createFlag };
});
