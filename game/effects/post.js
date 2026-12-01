// post.js — post-processing mandiri, bisa dipakai ulang di game/bounty lain.
// Dependensi: hanya window.THREE (UMD) + file ini sendiri. Tanpa aset
// eksternal, tanpa jaringan, file:// safe.
//
// Post-processing: HDR bloom + FAKE depth of field + ACES filmic grade,
// vignette + film grain + chromatic aberration halus + warm sunset grade.
// Adaptasi dari turkey-escape-game-entry-v3/game/src/post.js (ES module)
// ke UMD global, tanpa import/export, pakai window.THREE. Zero network,
// file:// safe, tanpa URL.
//
// Pipeline (per frame):
//   1. scene -> sceneRT (HalfFloat + depth texture, linear HDR, TANPA tone
//      mapping di render scene — composite yang melakukan ACES sendiri,
//      supaya tidak ada tone mapping ganda)
//   2. bright pass: sceneRT -> buffer bloom quarter-res (threshold 1.0 di
//      linear HDR: hanya yang lebih terang dari putih yang bloom — neon,
//      lampu jalan, matahari terbenam)
//   3. blur Gaussian 9-tap separable, H lalu V, di quarter-res
//   4. buffer DoF: sceneRT di-downsample ke quarter-res, lalu di-blur sama
//   5. composite -> canvas: scene tajam di-blend ke gambar blur menurut
//      circle-of-confusion dari depth texture (fokus = pemain), bloom
//      ditambah, lalu ACES + sRGB + vignette + grain + chromatic aberration
//      + warm sunset grade (tint hangat + saturasi 1.08).
//
// DoF-nya FAKE, jujur: satu level blur yang sudah jadi, di-blend menurut
// depth — bukan blur per-piksel dengan radius variabel. Terlihat "dekat
// tajam, jauh lembut" di still maupun bergerak, dengan seperempat biaya
// DoF yang sesungguhnya.
//
// Biaya pipeline ini TIDAK tergantung jumlah objek di scene (pejalan kaki
// puluhan, mobil belasan, polisi — semuanya sama saja): semua pass bekerja
// pada buffer layar penuh / quarter-res, bukan per objek.
//
// resize() membaca ukuran drawing buffer apa adanya, jadi aspek landscape
// (lebar > tinggi, 16:9) maupun portrait sama-sama benar — tidak ada asumsi
// orientasi di mana pun.
//
// `createPost(renderer, opts)` -> { render(scene, camera, focusPoint),
// resize(), setQuality(q), enabled }. Pass { enabled: false } (atau
// ?nopost=1, ditangani game.js) untuk render langsung tanpa post.
// setQuality(q): 'veryhigh' | 'high' | 'medium' mengatur kekuatan bloom
// dan DoF. Fokus DoF = jarak kamera ke focusPoint (posisi pemain, dikirim
// game.js tiap frame); bila focusPoint tidak diberikan, pakai jarak 8.5 m.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.NeonVicePost = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function getTHREE() {
    if (typeof window !== 'undefined' && window.THREE) return window.THREE;
    if (typeof self !== 'undefined' && self.THREE) return self.THREE;
    if (typeof globalThis !== 'undefined' && globalThis.THREE) return globalThis.THREE;
    return null;
  }

  var VERT = [
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = uv;',
    '  gl_Position = vec4(position.xy, 0.0, 1.0);',
    '}'
  ].join('\n');

  // Bright pass: 4-tap box downsample (satu texel quarter-res mencakup 4x4
  // piksel full-res) dikurangi threshold — hanya bagian panas yang lolos.
  var BRIGHT_FRAG = [
    'uniform sampler2D tDiffuse;',
    'uniform vec2 uTexel;',
    'uniform float uThreshold;',
    'varying vec2 vUv;',
    'void main() {',
    '  vec3 c = texture2D(tDiffuse, vUv + vec2(-0.5, -0.5) * uTexel).rgb',
    '         + texture2D(tDiffuse, vUv + vec2( 0.5, -0.5) * uTexel).rgb',
    '         + texture2D(tDiffuse, vUv + vec2(-0.5,  0.5) * uTexel).rgb',
    '         + texture2D(tDiffuse, vUv + vec2( 0.5,  0.5) * uTexel).rgb;',
    '  c *= 0.25;',
    '  gl_FragColor = vec4(max(vec3(0.0), c - vec3(uThreshold)), 1.0);',
    '}'
  ].join('\n');

  // Downsample polos untuk buffer DoF (tanpa threshold).
  var DOWNSAMPLE_FRAG = [
    'uniform sampler2D tDiffuse;',
    'uniform vec2 uTexel;',
    'varying vec2 vUv;',
    'void main() {',
    '  vec3 c = texture2D(tDiffuse, vUv + vec2(-0.5, -0.5) * uTexel).rgb',
    '         + texture2D(tDiffuse, vUv + vec2( 0.5, -0.5) * uTexel).rgb',
    '         + texture2D(tDiffuse, vUv + vec2(-0.5,  0.5) * uTexel).rgb',
    '         + texture2D(tDiffuse, vUv + vec2( 0.5,  0.5) * uTexel).rgb;',
    '  gl_FragColor = vec4(c * 0.25, 1.0);',
    '}'
  ].join('\n');

  // Gaussian 9-tap, satu sumbu sekali jalan (uDirection = (1,0) atau (0,1)).
  var BLUR_FRAG = [
    'uniform sampler2D tDiffuse;',
    'uniform vec2 uTexel;',
    'uniform vec2 uDirection;',
    'varying vec2 vUv;',
    'void main() {',
    '  vec2 d = uDirection * uTexel;',
    '  vec3 c = texture2D(tDiffuse, vUv).rgb * 0.227027;',
    '  c += texture2D(tDiffuse, vUv + d * 1.384615).rgb * 0.316216;',
    '  c += texture2D(tDiffuse, vUv - d * 1.384615).rgb * 0.316216;',
    '  c += texture2D(tDiffuse, vUv + d * 3.230769).rgb * 0.070270;',
    '  c += texture2D(tDiffuse, vUv - d * 3.230769).rgb * 0.070270;',
    '  gl_FragColor = vec4(c, 1.0);',
    '}'
  ].join('\n');

  // Composite: blend DoF (berdasarkan depth) + tambah bloom + ACES + sRGB
  // + vignette + film grain (uTime) + chromatic aberration halus
  // (offset 0.0015) + warm sunset grade (tint hangat + saturasi 1.08).
  var COMPOSITE_FRAG = [
    'uniform sampler2D tScene;',
    'uniform sampler2D tBloom;',
    'uniform sampler2D tDof;',
    'uniform sampler2D tDepth;',
    'uniform float uNear;',
    'uniform float uFar;',
    'uniform float uFocus;', // meter dari kamera ke pemain (focusPoint)
    'uniform float uExposure;',
    'uniform float uBloomStrength;',
    'uniform float uDofStrength;',
    'uniform float uTime;',
    'uniform float uGrain;',
    'uniform float uAberration;',
    'uniform float uSaturation;',
    'uniform vec3 uWarmTint;',
    'varying vec2 vUv;',
    '',
    '// depth buffer -> view-space z (perspectiveDepthToViewZ ala three.js).',
    'float depthToViewZ(float depth) {',
    '  return (uNear * uFar) / ((uFar - uNear) * depth - uFar);',
    '}',
    'vec3 aces(vec3 x) {',
    '  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);',
    '}',
    'vec3 toSrgb(vec3 x) {',
    '  return mix(x * 12.92, 1.055 * pow(x, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, x));',
    '}',
    '// Hash acak murah untuk film grain (berubah tiap frame lewat uTime).',
    'float grainHash(vec2 p) {',
    '  p = fract(p * vec2(123.34, 456.21));',
    '  p += dot(p, p + 45.32);',
    '  return fract(p.x * p.y);',
    '}',
    'void main() {',
    '  // Chromatic aberration halus: kanal R/B digeser berlawanan arah.',
    '  vec2 ca = (vUv - 0.5) * uAberration;',
    '  vec3 sharp;',
    '  sharp.r = texture2D(tScene, vUv + ca).r;',
    '  sharp.g = texture2D(tScene, vUv).g;',
    '  sharp.b = texture2D(tScene, vUv - ca).b;',
    '  float depth = texture2D(tDepth, vUv).x;',
    '  float linearDepth = -depthToViewZ(depth);',
    '  // Jauh: mulai lembut setelah fokus*2.0, penuh setelah fokus*4.5.',
    '  // (skala mengikuti jarak fokus — kamera game ini ~9 m di belakang',
    '  // pemain, bukan 8,5 m — jarak absolut +12/+60 m membuat seluruh hutan',
    '  // di depan pemain jadi blur total).',
    '  // Dekat: mulai lembut sebelum fokus*0.9, penuh sebelum fokus*0.5.',
    '  float cocFar = smoothstep(uFocus * 2.0, uFocus * 4.5, linearDepth);',
    '  float cocNear = 1.0 - smoothstep(uFocus * 0.5, uFocus * 0.9, linearDepth);',
    '  float coc = clamp(max(cocFar, cocNear) * uDofStrength, 0.0, 1.0);',
    '  vec3 col = mix(sharp, texture2D(tDof, vUv).rgb, coc);',
    '  col += texture2D(tBloom, vUv).rgb * uBloomStrength;',
    '  col = aces(col * uExposure);',
    '  // Warm sunset grade: tint hangat lalu saturasi 1.08.',
    '  col *= uWarmTint;',
    '  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));',
    '  col = mix(vec3(lum), col, uSaturation);',
    '  col = toSrgb(col);',
    '  // Vignette: tepi layar digelapkan halus.',
    '  float vig = smoothstep(0.95, 0.35, length(vUv - 0.5) * 1.35);',
    '  col *= mix(0.62, 1.0, vig);',
    '  // Film grain: noise halus yang bergerak mengikuti waktu.',
    '  float g = grainHash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 61.7) - 0.5;',
    '  col += g * uGrain;',
    '  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);',
    '}'
  ].join('\n');

  // Kekuatan per kualitas (game.js memilih lewat setQuality).
  var QUALITY = {
    veryhigh: { bloom: 0.9, dof: 0.5, grain: 0.035 },
    high: { bloom: 0.7, dof: 0.42, grain: 0.03 },
    medium: { bloom: 0.5, dof: 0.3, grain: 0.025 }
  };

  function createPost(renderer, opts) {
    var THREE = getTHREE();
    if (!THREE) throw new Error('NeonVicePost: window.THREE belum dimuat');
    if (!renderer) throw new Error('NeonVicePost: renderer wajib diisi');
    opts = opts || {};

    var api = null; // diisi di bawah; render() membaca api.enabled secara live
    var qualityName = 'veryhigh';
    var q = QUALITY.veryhigh;
    if (typeof opts.bloomStrength === 'number') q = { bloom: opts.bloomStrength, dof: q.dof, grain: q.grain };
    if (typeof opts.dofStrength === 'number') q = { bloom: q.bloom, dof: opts.dofStrength, grain: q.grain };
    var exposure = (typeof opts.exposure === 'number') ? opts.exposure : 1.0;

    // HalfFloat menampung nilai HDR > 1 (inti dari threshold bloom).
    // Praktis hanya WebGL2; tanpanya fallback ke byte + threshold lebih
    // rendah supaya warna panas tetap bloom.
    var floatOK = !!(renderer.capabilities && renderer.capabilities.isWebGL2);
    var type = floatOK ? THREE.HalfFloatType : THREE.UnsignedByteType;
    var threshold = floatOK ? 1.0 : 0.85;

    function makeTarget(w, h, rtType) {
      return new THREE.WebGLRenderTarget(w, h, {
        type: rtType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        depthBuffer: true,
        stencilBuffer: false
      });
    }

    var sceneRT = makeTarget(2, 2, type);
    sceneRT.depthTexture = new THREE.DepthTexture(2, 2, THREE.UnsignedShortType);
    var bloomA = makeTarget(2, 2, type);
    var bloomB = makeTarget(2, 2, type);
    var dofA = makeTarget(2, 2, type);
    var dofB = makeTarget(2, 2, type);

    var quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    var quadScene = new THREE.Scene();
    var quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: DOWNSAMPLE_FRAG })
    );
    quad.frustumCulled = false;
    quadScene.add(quad);

    var brightMat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: BRIGHT_FRAG,
      uniforms: {
        tDiffuse: { value: null },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uThreshold: { value: threshold }
      }
    });
    var downMat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: DOWNSAMPLE_FRAG,
      uniforms: {
        tDiffuse: { value: null },
        uTexel: { value: new THREE.Vector2(1, 1) }
      }
    });
    var blurMat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: BLUR_FRAG,
      uniforms: {
        tDiffuse: { value: null },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uDirection: { value: new THREE.Vector2(1, 0) }
      }
    });
    var compMat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        tDof: { value: null },
        tDepth: { value: null },
        uNear: { value: 0.1 },
        uFar: { value: 400 },
        uFocus: { value: 8.5 },
        uExposure: { value: exposure },
        uBloomStrength: { value: q.bloom },
        uDofStrength: { value: q.dof },
        uTime: { value: 0 },
        uGrain: { value: q.grain },
        uAberration: { value: 0.0015 },
        uSaturation: { value: 1.08 },
        uWarmTint: { value: new THREE.Vector3(1.06, 1.0, 0.92) }
      }
    });

    var size = new THREE.Vector2();
    function pass(mat, target) {
      quad.material = mat;
      renderer.setRenderTarget(target);
      renderer.render(quadScene, quadCam);
    }

    // Membaca ukuran drawing buffer apa adanya: benar untuk landscape
    // 16:9 (lebar > tinggi) maupun portrait — tidak ada asumsi orientasi.
    function resize() {
      renderer.getDrawingBufferSize(size);
      var w = Math.max(2, size.x | 0);
      var h = Math.max(2, size.y | 0);
      var qw = Math.max(2, Math.ceil(w / 4));
      var qh = Math.max(2, Math.ceil(h / 4));
      sceneRT.setSize(w, h);
      bloomA.setSize(qw, qh);
      bloomB.setSize(qw, qh);
      dofA.setSize(qw, qh);
      dofB.setSize(qw, qh);
      brightMat.uniforms.uTexel.value.set(1 / w, 1 / h);
      downMat.uniforms.uTexel.value.set(1 / w, 1 / h);
      blurMat.uniforms.uTexel.value.set(1 / qw, 1 / qh);
    }
    resize();

    var focus = new THREE.Vector3();
    var timeAcc = 0;
    var prevToneMapping = null;
    function render(scene, camera, focusPoint) {
      if (!api.enabled) {
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
        return;
      }
      // 1. Scene ke target HDR (linear, TANPA tone mapping di sini —
      //    composite yang melakukan ACES, supaya tidak dobel).
      prevToneMapping = renderer.toneMapping;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(sceneRT);
      renderer.render(scene, camera);
      renderer.toneMapping = prevToneMapping;
      // 2. Bright pass di quarter-res.
      brightMat.uniforms.tDiffuse.value = sceneRT.texture;
      pass(brightMat, bloomA);
      // 3. Blur bloom, H lalu V, quarter-res.
      blurMat.uniforms.tDiffuse.value = bloomA.texture;
      blurMat.uniforms.uDirection.value.set(1, 0);
      pass(blurMat, bloomB);
      blurMat.uniforms.tDiffuse.value = bloomB.texture;
      blurMat.uniforms.uDirection.value.set(0, 1);
      pass(blurMat, bloomA);
      // 4. Buffer DoF (FAKE): downsample, lalu blur H+V yang sama.
      downMat.uniforms.tDiffuse.value = sceneRT.texture;
      pass(downMat, dofA);
      blurMat.uniforms.tDiffuse.value = dofA.texture;
      blurMat.uniforms.uDirection.value.set(1, 0);
      pass(blurMat, dofB);
      blurMat.uniforms.tDiffuse.value = dofB.texture;
      blurMat.uniforms.uDirection.value.set(0, 1);
      pass(blurMat, dofA);
      // 5. Composite ke canvas.
      if (focusPoint && typeof focusPoint.x === 'number') {
        focus.set(focusPoint.x, focusPoint.y || 0, focusPoint.z || 0);
      } else {
        focus.set(camera.position.x, camera.position.y, camera.position.z - 8.5);
      }
      timeAcc += 1 / 60;
      compMat.uniforms.tScene.value = sceneRT.texture;
      compMat.uniforms.tBloom.value = bloomA.texture;
      compMat.uniforms.tDof.value = dofA.texture;
      compMat.uniforms.tDepth.value = sceneRT.depthTexture;
      compMat.uniforms.uNear.value = camera.near;
      compMat.uniforms.uFar.value = camera.far;
      compMat.uniforms.uFocus.value = camera.position.distanceTo(focus);
      compMat.uniforms.uTime.value = timeAcc;
      pass(compMat, null);
    }

    function setQuality(name) {
      var key = String(name || '').toLowerCase().replace('-', '');
      if (!QUALITY[key]) return;
      qualityName = key;
      q = QUALITY[key];
      compMat.uniforms.uBloomStrength.value = q.bloom;
      compMat.uniforms.uDofStrength.value = q.dof;
      compMat.uniforms.uGrain.value = q.grain;
    }

    api = {
      render: render,
      resize: resize,
      setQuality: setQuality,
      // CRIMSON TIDE: live strength knobs so the game can drive a
      // velocity-based blur (motion blur, fake) and lightning bloom boosts.
      setDofStrength: function (v) { compMat.uniforms.uDofStrength.value = v; },
      setBloomStrength: function (v) { compMat.uniforms.uBloomStrength.value = v; },
      getDofStrength: function () { return compMat.uniforms.uDofStrength.value; },
      getBloomStrength: function () { return compMat.uniforms.uBloomStrength.value; },
      // EMBERVALE: live exposure + time-of-day grade (cold blue night,
      // warm gold dusk) + chromatic aberration spikes (wolf hits).
      setExposure: function (v) { compMat.uniforms.uExposure.value = v; },
      getExposure: function () { return compMat.uniforms.uExposure.value; },
      setGrade: function (r, g, b, sat) {
        compMat.uniforms.uWarmTint.value.set(r, g, b);
        if (typeof sat === 'number') compMat.uniforms.uSaturation.value = sat;
      },
      setAberration: function (v) { compMat.uniforms.uAberration.value = v; },
      getAberration: function () { return compMat.uniforms.uAberration.value; },
      enabled: opts.enabled !== false,
      floatOK: floatOK,
      getQuality: function () { return qualityName; }
    };
    return api;
  }

  return { createPost: createPost };
});
