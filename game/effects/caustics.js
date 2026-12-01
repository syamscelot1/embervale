// caustics.js — tekstur caustics palsu (gambar), modul mandiri.
// Dependensi: hanya window.THREE (UMD) + file ini sendiri. Tanpa aset
// eksternal, tanpa jaringan, file:// safe.
//
// CanvasTexture pola caustics yang digambar sekali (jaring garis terang
// acak di atas latar gelap) — pola gambar untuk laut/pasir, bukan
// simulasi cahaya di air. update(t) menggeser offset supaya polanya
// bergerak pelan. Menempelkan createCausticsTexture ke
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

  // createCausticsTexture() -> THREE.CanvasTexture dengan .update(t)
  function createCausticsTexture() {
    var THREE = getTHREE();
    if (!THREE) throw new Error('createCausticsTexture: window.THREE belum dimuat');
    var c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    var g = c.getContext('2d');
    g.fillStyle = '#062a33';
    g.fillRect(0, 0, 256, 256);
    g.globalCompositeOperation = 'lighter';
    g.lineWidth = 2;
    var i, j;
    for (i = 0; i < 90; i++) {
      var cx = rand(0, 256), cy = rand(0, 256), r0 = rand(8, 42);
      g.strokeStyle = 'rgba(140,230,255,' + rand(0.12, 0.4).toFixed(2) + ')';
      g.shadowColor = 'rgba(120,220,255,0.8)';
      g.shadowBlur = 6;
      g.beginPath();
      for (j = 0; j <= 10; j++) {
        var a = (j / 10) * Math.PI * 2;
        var rr = r0 * (1 + 0.35 * Math.sin(a * 3 + i));
        var px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
        if (j === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath();
      g.stroke();
    }
    g.shadowBlur = 0;
    g.globalCompositeOperation = 'source-over';
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.update = function (t) {
      tex.offset.x = (t * 0.02) % 1;
      tex.offset.y = (t * 0.013) % 1;
    };
    return tex;
  }

  return { createCausticsTexture: createCausticsTexture };
});
