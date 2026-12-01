# EMBERVALE — Survive the Ashen Wilds

[![Competition](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/c/best-survival-game-20261130-2200)
[![Rank](https://make.fun/badge/best-survival-game-20261130-2200/syamscelot1/embervale/rank.svg)](https://make.fun/c/best-survival-game-20261130-2200)
[![Reward](https://make.fun/badge/best-survival-game-20261130-2200/syamscelot1/embervale/reward.svg)](https://make.fun/c/best-survival-game-20261130-2200)

An original 3D survival game that runs offline in a desktop browser from its
own static files. You are a lone survivor in the Ashen Wilds: gather, craft,
build, and live through five days and five nights while wolves hunt in the
dark and storms roll in off the lake.

## The game

- **A living world** — terrain, pine forest, rocks and a lake, with a full
  day/night cycle: bright midday, golden dusk, starry night, and storms with
  rain, lightning and fog.
- **Five survival stats** — Health, Hunger, Thirst, Stamina and Warmth. Eat
  berries, drink from the lake, cook meat at a campfire, and stay warm or the
  cold takes you.
- **Gather and craft** — chop trees for wood, mine stone, pick berries and
  gather fiber. Craft a campfire, a shelter, a palisade wall, a torch, a
  wooden spear and fiber bandages. Cooked meat restores far more than raw.
- **A real threat** — wolves prowl at night with glowing eyes. Drive them off
  with a torch or slay them with a spear or axe; a kill drops meat.
- **Quests** — seven objectives carry you from your first axe swing to
  surviving day five. Survive all five days to win.
- **Weather and drama** — rain wets the ground, storms darken the sky and
  strike lightning, campfire smoke and embers rise, leaves fall, and the
  sunset sets the lake alight.

## Controls

WASD move · Mouse look · LMB chop / attack · E gather · B craft · Q eat ·
F drink · C cook at a fire · P pause · G graphics quality

## Graphics

Very-high effects built as reusable modules under `game/effects/`:
HDR bloom, ACES tone mapping and color grading, vignette, film grain,
MSAA, chromatic aberration, lens flare, volumetric fog and god rays,
rain with wet surfaces, particles (smoke, embers, leaves, dust, debris),
lake caustics and Gerstner waves, shadow-mapped sun and moon.
Ray tracing, global illumination and screen-space reflections are
approximated, not simulated — see `BUILD-NOTES.md` for the honest
REAL vs FAKED list.

## Play it

Serve `game/` with any static HTTP server (for example `node serve.ts`)
and open it in desktop Chrome. No network requests, no build step.

## License

MIT — see `LICENSE`.
