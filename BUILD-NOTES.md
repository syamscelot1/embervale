# EMBERVALE — BUILD NOTES (Graphics Remake, 1 Dec 2026)

Remake grafis penuh atas permintaan Syams ("remake efek AAA, drama"), dengan
patokan format dan modul dari CRIMSON TIDE / Neon Vice. Gameplay TIDAK diubah
— hanya grafis, mood dramatis, dan efek. Semua sistem lama utuh dan lolos
self-test 29/29.

## Yang berubah dalam remake ini

### Efek (modul baru `game/src/fx.js` + `game/effects/`)
- `game/effects/` — 8 modul hasil copy dari
  `~/workspace/makefun/pirate-game-entry/game/effects/` (post, rain, godrays,
  wet, caustics, cloth, splash, ragdoll; md5 sama dengan aslinya, kecuali
  `post.js` yang ditambah 4 accessor `setExposure/setGrade/setAberration/
  getExposure/getAberration` untuk grading siang-malam + CA saat kena serang,
  `rain.js` yang diperbesar (size 1.1 → 1.6, opacity 0.55 → 0.65) supaya
  hujan terbaca di frame badai, dan `post.js` yang DoF-nya dilonggarkan
  (cocFar fokus*1.5→*3.0 jadi *2.0→*4.5, dof veryhigh 0.6 → 0.5) supaya
  hutan + danau di belakang pemain tidak jadi blur total). `neon.js` dan
  `shards.js` tidak dipakai (papan neon & pecahan kaca tidak cocok untuk
  hutan; debris kayu/batu dibuat sendiri di `fx.js`).
- `game/src/fx.js` — integrasi semua efek: pipeline post, env-map, cahaya
  bulan + bounce fill, kilat, kabut volumetrik, lens flare (matahari/bulan/
  api unggun), god rays (shaft matahari + shaft api unggun + shaft kanopi),
  hujan badai, cipratan + riak hujan di danau, basah (terrain mengilap,
  streak genangan), caustics danau, gelombang Gerstner danau, blob shadow
  (SSAO fake) di bawah pohon/batu/pemain/serigala, sun glint danau, asap +
  bara api unggun, daun jatuh, debu, serpihan kayu/batu saat tebang/tambang,
  ragdoll serigala mati, mata serigala menyala di malam hari, translucency
  daun/kulit saat senja (SSS fake), kain shelter bergelombang + bendera
  penanda kamp (verlet), grading dingin-biru malam / hangat-emas senja,
  exposure badai lebih gelap, chromatic aberration saat kena gigit serigala,
  DoF yang dalam saat sprint/badai (motion blur fake).
- `game/src/render.js` — hanya expose `sunSprite`, `moonSprite`, dan getter
  `lightning` untuk fx (tidak ada perubahan perilaku).
- `game/src/enemies.js` — serigala yang mati kini terbaring 2,5 detik
  (deathT) sebelum dibersihkan, supaya fx bisa memainkan pose ragdoll;
  HP bar disembunyikan saat mati. Perilaku AI/timer tidak berubah.
- `game/src/game.js` — `G.fx?.woodBurst/stoneBurst` saat pohon tumbang /
  batu habis ditambang; petir badai lebih sering (4–10 dtk → 2,5–6,5 dtk);
  `_test` (doAttack/doInteract/eat) diexpose untuk self-test.
- `game/src/crafting.js` — warna kain shelter 0x8a6f4d → 0xb59a68
  (terang, terbaca saat senja; sebelumnya atap nyaris hitam di shot senja).
- `game/src/main.js` — `window.THREE = THREE` untuk modul UMD effects;
  `createFX` + `fx.update` tiap frame + render lewat `fx.render()` (post
  pipeline); `?quality=`; tombol `G` + tombol `✨ Grafis` untuk ganti
  kualitas; `window.__ember` untuk tools/verify.mjs; `fx.stageForShot`
  sebelum paint; kamera shot siang ditarik ke 9,5 m supaya danau terbaca.
- `game/src/hud.js` + `game/index.html` — tombol grafis di kanan bawah;
  index.html memuat 8 modul effects sebagai classic script sebelum module.
- `game/src/shots.js` — shot siang kini menghadap danau (pohon terdekat
  tepi timur-laut danau, danau di belakang pohon); shot badai: serigala
  digeser ke kanan supaya HP bar tidak tertutup prompt "LMB — Attack!".
- `tools/verify.mjs` — baru: self-test 29 cek (gameplay + efek) + 4
  screenshot via CDP headless Chromium (pola dari pirate `tools/verify.mjs`).
- `shots.json` — nama file jadi `01-day.jpg` … `04-storm.jpg` (file lama
  `1-day.jpg` … dihapus supaya dossier tetap 4 screenshot).

### Drama (arahan tambahan)
- Badai: lebih gelap (exposure post 0.95 saat badai, langit/kabut lebih
  gelap), petir lebih sering (timer 2,5–6,5 dtk) + flash light + bloom
  naik saat kilat, hujan 2 lapis (bawaan render.js + modul rain).
- Senja: matahari membesar (lens flare ×2,1 saat senja) + sun glint di
  danau + grading hangat keemasan + bloom sunset.
- Api unggun: lebih besar (flame ×1,3, glow ×1,15, cahaya ×1,35) dengan
  denyut, asap + bara beterbangan, shaft cahaya di atas api.
- Malam: kabut lebih tebal (fog far 92 m, mist ×1,5), mata serigala
  menyala (emissive ×6 + sprite glow merah), kunang-kunang + cahaya bulan
  dingin.
- Cover siang: god rays menembus kanopi + caustics di danau + daun jatuh.

## REAL vs FAKED — daftar jujur

| Efek | Status | Cara kerja di game ini |
|---|---|---|
| HDR bloom | REAL | Pipeline post: bright-pass threshold 1.0 (HalfFloat) + blur Gaussian |
| ACES tone mapping + color grading | REAL | ACES di composite post + grading siang-malam (dingin biru / hangat emas) + saturasi |
| Vignette | REAL | Pass composite |
| Film grain | REAL | Hash noise bergerak di composite |
| FXAA / MSAA | REAL | MSAA via `antialias: true` di renderer |
| Chromatic aberration | REAL | Shader pass (offset R/B di tepi layar); spike saat kena gigit serigala |
| Lens flare | REAL (sprite) | Sprite additive di matahari/bulan/api unggun |
| Volumetric fog / mist | REAL (sprite) | Kabut linear + 12 billboard kabut melayang, lebih tebal di malam/badai |
| God rays | FAKE (menyakinkan) | Kerucut additive (shaft matahari + shaft api unggun + shaft kanopi) |
| Rain + wetness | REAL (partikel) | Points streak + terrain mengilap + streak genangan saat basah |
| Particle systems (asap/bara/daun/debu/serpihan) | REAL (partikel) | Sprite asap + Points bara/daun/debu + debris kayu/batu |
| Caustics | FAKE | Tekstur canvas animasi di atas danau |
| Cloth (tenda/bendera) | FAKE | Gelombang vertex di atap shelter + verlet di modul cloth (bendera) |
| Shadow-mapped sun | REAL | PCFSoft sun + directional bulan |
| Ray Tracing (RT) | FAKE | Env-map kubus (image-based reflection) + pantulan planar danau |
| Global Illumination / Lumen | FAKE | Hemisphere + bounce fill + emissive |
| SSR | FAKE | Env-map + sun glint di danau + streak basah |
| SSAO / HBAO / GTAO | FAKE | Blob shadow (contact darkening) di bawah pohon/batu/shelter/pemain/serigala |
| SSS | FAKE | Emissive hangat di daun/kulit saat senja (translucency) |
| Motion blur | FAKE | DoF post yang diperdalam oleh kecepatan gerak + badai |
| Depth of Field | FAKE | Satu level blur di-blend menurut depth (coc relatif fokus) |
| Destruction / fracture | FAKE | Serpihan kayu/batu + pohon tumbang |
| Fluid simulation | FAKE | Gelombang Gerstner (CPU vertex, 2 gelombang) + splash + riak hujan di danau |
| Ragdoll | FAKE (visual) | Serigala rebah (pose) saat mati, dibersihkan setelah 2,5 dtk |
| IK | n/a | Tidak ada karakter humanoid yang perlu grounding kaki — tidak dipaksakan |

## Kualitas
- Default main: `high`. Screenshot staging: `veryhigh` (otomatis).
- Toggle: tombol `✨ Grafis` di kanan bawah atau tombol `G`:
  SANGAT TINGGI → TINGGI → SEDANG → MATI → SANGAT TINGGI.
- `?quality=veryhigh|high|medium|off` juga bisa dipakai dari URL.
- Catatan: di SwiftShader (headless, software rendering) satu frame
  ~2 detik — itu batas software renderer, bukan gamenya; di GPU asli
  (termasuk Mali) pipeline ini jauh lebih cepat. Timeout tunggu frame di
  `tools/verify.mjs` 180 dtk karena itu.

## Tiga nit yang diperbaiki (dari review screenshot)
1. `01-day` — danau hampir tidak terlihat di balik pohon + latar blur total:
   kamera shot siang ditarik 6,2 → 9,5 m; DoF dilonggarkan (cocFar *2,0→*4,5).
2. `02-craft` — atap shelter nyaris hitam saat senja + shaft matahari
   vertikal raksasa: kain shelter diterangkan (0x8a6f4d → 0xb59a68); shaft
   kini miring mengikuti arah matahari + opacity diturunkan.
3. `04-storm` — frame tercuci putih + HP bar serigala tertutup prompt:
   frozen flash 0,75 → 0,45 + exposure badai 0,95; serigala digeser ke
   kanan; hujan diperbesar (size 1,6, opacity 0,65).
- Bukan nit tapi dicek: teks panel quest sempat diduga terpotong — diukur
  langsung di browser (scrollWidth == clientWidth, teks berakhir 14 px
  sebelum border panel): TIDAK terpotong, hanya artefak JPEG di crop
  yang diperbesar. Semua teks di 4 screenshot terbaca penuh.

## Verifikasi (final, 1 Des 2026 ~00:40 WITA)
- Self-test (`node tools/verify.mjs`): **SELFTEST ALL PASS — 29/29**
  boot, fx-quality-default-high, fx-post-enabled, fx-modules-loaded,
  fx-quality-toggle, run-start, step-advances-time, chop-tree-fells,
  fx-debris-on-fell, mine-rock, pick-berries, drink-lake, craft-campfire,
  fx-fire-particles, craft-all-recipes, cook-at-fire, eat-berry,
  wolf-spawn-kill-ragdoll, wolf-hurts-player, quest-gather-completes,
  nightfall-spawns-wolves, storm-rain-and-wet, lightning-flash,
  fx-stage-all-shots, fx-update-all-times, hud-reads-state, win-path,
  reset-run, determinism-seed.
  (Satu kegagalan saat iterasi pertama — `chop-tree-fells` — ternyata
  harness test yang salah pilih pohon (pohon lain lebih dekat dari titik
  serang), bukan bug game; harness diperbaiki, game tidak diubah.)
- Console errors: **0** (semua fase). Network requests: **0 external**
  (1 request file:// = halaman itu sendiri) — game tetap fully offline
  dari file://.
- Determinism: `groundHeight` sama untuk seed yang sama; world seed 1
  terverifikasi di self-test; efek visual memakai Math.random hanya untuk
  partikel/kabut (tidak menyentuh state game).
- Dossier (`MAKEFUN_OUTPUT_DIR=/tmp/ev-out node main.ts`): **tertulis**,
  game 853.820 B / 24 file (cap 48 MiB), 4 screenshot ≤256 KiB.
- Static server (`node serve.ts`): index 200, src/fx.js 200,
  effects/post.js 200, three.module.min.js 200.
- Screenshot (1280x720, semua ≤256 KiB, dicek visual satu per satu):
  01-day 161.722 B, 02-craft 180.671 B, 03-night 163.097 B (baru, putaran 3),
  04-storm 160.239 B. Semua teks terbaca penuh (HUD 5 stat + inventory
  + quest + hotbar + prompt + tombol grafis).
- Perbaikan malam putaran 1–2 (koordinator, 1 Des 2026): fog malam digelapkan,
  exposure malam 1,12→~0,82, glow/flare api diredupkan saat malam, bloom malam
  ~0,59 — langit kini gelap berbintang dan inti api kuning hangat. CATATAN:
  kerucut pucat di atas api unggun (flame cone + godray cone api) masih
  terlihat, dan tanah masih hijau terang (torch PointLight pemain intensitas
  14, tidak ada handle di fx.js). Perbaikan lanjutan yang diusulkan: redupkan
  opacity godray cone malam ke ~0,01, emissiveIntensity flame 3→~1,65,
  jarak fire light 26→~14, redupkan torch 14→~8 saat malam (butuh expose di
  player.js). Diterapkan putaran 3 (1 Des 2026 ~01:00 WITA): godray cone api
  kini nyaris hilang saat malam — setIntensity(1 − nightK·0,8) → opacity dasar
  ~0,01 di malam penuh (fx.js menyimpan handle godrayFx + menjalankan update
  denyut modulnya); emissiveIntensity flame 3→1,65; jarak fire light 26→14;
  torch pemain 14→8 (jarak + intensitas, player.js). CATATAN LOKASI: flame
  emissive + jarak fire light ternyata hidup di crafting.js (bukan fx.js) —
  diubah di sumbernya. Hasil: kerucut pucat di atas api HILANG, api kuning
  hangat, tanah lebih gelap, serigala + mata menyala + HP bar + HUD tetap
  terbaca. 03-night.jpg baru 163.097 B; 01-day/02-craft/04-storm tidak diubah
  (byte-identik). Self-test tetap 29/29 ALL PASS, 0 console error, 0 network.

## Screenshot (1280x720, ≤256 KiB)
- `screenshots/01-day.jpg` — siang: tebang pohon di tepi danau, HUD penuh,
  god rays, danau + caustics di belakang pohon
- `screenshots/02-craft.jpg` — senja: menu craft + shelter + api unggun
  besar + bloom + shaft matahari + bendera kamp
- `screenshots/03-night.jpg` — malam: 3 serigala mata menyala + HP bar,
  api unggun + kabut tebal, obor di tangan
- `screenshots/04-storm.jpg` — badai: hujan + langit gelap + danau
  bergelombang + lawan serigala dengan tombak

## TIDAK disubmit
Entry ini belum disubmit. Syams melihat dulu 4 screenshot baru, lalu bilang Gas.
