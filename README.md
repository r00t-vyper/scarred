<div align="center">

<img src="./public/assets/scarred-logo.png" alt="SCARRED Logo" width="760" />

### **SURVIVE THE FALL. BUILD TO ENDURE. OUTLAST THE HORDE.**

**A gritty 3D open-world voxel survival sandbox set across the ruined American frontier.**

![Version](https://img.shields.io/badge/version-1.0.0-c95a2e?style=for-the-badge)
![Platform](https://img.shields.io/badge/platform-Windows%20x64-1f1916?style=for-the-badge&logo=windows&logoColor=ebe2d3)
![Graphics](https://img.shields.io/badge/DirectX%2011%20%7C%20Vulkan%20%7C%20OpenGL-FSR%203%20%26%20DLSS%204-6f8c4f?style=for-the-badge)
![Multiplayer](https://img.shields.io/badge/Co--op-Built--In%20Encrypted%20Rooms-d15a2d?style=for-the-badge)

</div>

---

## Welcome to Scarred Valley

**SCARRED** drops you into a shattered, high-altitude Wyoming wilderness where every bullet counts, every shelter can collapse, and every night tests how well you prepared during the day.

Built on a custom **0.5 m³ half-voxel world engine**, SCARRED combines the brutal tension of hard-edged frontier survival with total sandbox freedom—mine through mountain ridges, reinforce abandoned towns, tune custom firearms, hunt wildlife across alpine valleys, and fight through blood-moon infected hordes solo or alongside friends.

---

## Key Features

### Systemic 0.5 m³ Voxel World & Physics
- **True structural collapse physics** — undermine supports and entire roofs, bridges, and buildings tumble down under their own weight.
- **Seamless open biomes** — conifer forests, sage plains, river meadows, red badlands, alpine ridges, scorched timber burns, alkali salt flats, peat bogs, and flooded quarries.
- **Dynamic weather & day-night cycle** — clear afternoons, timber fog, dry gales, rain squalls, ridge blizzards, starlit predator nights, and full-moon surges.
- **Distant terrain & multi-ring LOD** — sweeping sightlines across the valley with fast chunk streaming and smooth frame pacing.

### Tactical Gunplay, Melee & Ballistics
- **Deep firearm arsenal & customizer** — pistols, revolvers, lever-actions, shotguns, SMGs, rifles, and optical scopes (Red Dot, Holo, 2× Prism, 4× ACOG, 8× Sniper, Night Vision).
- **Ballistic hit zones & gore** — precision damage modeling, armor penetration, tracers, material-specific impacts, and tactile melee combat.
- **Full controller & keyboard/mouse support** — hot-swap between keyboard/mouse and gamepad with built-in button glyphs and remappable bindings.

### Deep Survival & Frontier Crafting
- **Coupled biometrics** — track health, hunger, thirst, stamina, temperature, bleeding, and clothing insulation across shifting seasons and storms.
- **Base building & fortification** — place structural blocks, reinforced doors, traps, workbenches, and storage across the ruins of American frontier towns.
- **Cooking, scavenging & progression** — loot abandoned vehicles and vaults, harvest hunted game and crops, cook hot meals before they spoil, and complete jobs for town survivors.
- **Frontier vehicles** — traverse lakes and rivers by kayak or outrun danger on scavenged bicycles.

### Living World & Relentless Threats
- **Varied infected archetypes** — crawlers, brisk joggers, heavy breachers that smash through wooden doors, and nocturnal hordes empowered by the full moon.
- **Rival raiders** — armed scavenging squads that patrol, take cover, flank, communicate, and contest airdrops.
- **Reactive frontier towns** — shopkeepers, quest-givers, and patrolling townsfolk who defend their perimeters.
- **Wilderness ecosystem** — wolves, coyotes, foxes, deer, elk, pronghorn, bighorn sheep, pasture cattle, rabbits, squirrels, rattlesnakes, and soaring birds.

### Out-of-the-Box Encrypted Multiplayer
- **Zero setup required** — host or join straight from the main menu using a simple **4-word room code** (like `pine-ridge-iron-wolf`). No port forwarding, no IP sharing, no external server installs.
- **Built-in standalone host server** — everything ships directly inside `Scarred.exe`.
- **End-to-end encrypted rooms** — AES-256-GCM encrypted peer-to-peer traffic with optional salted room passwords.

### Modern PC Graphics & Upscaling (v1.0)
- **AMD FSR 3 Temporal Super Resolution & Frame Generation** — runs out of the box on NVIDIA, AMD, and Intel GPUs with zero external DLLs:
  - Sub-pixel Halton(2,3) jitter, half-float HDR motion vectors, Catmull-Rom temporal reconstruction, YCoCg variance clipping, ACES Filmic tone mapping, and RCAS sharpening.
  - **Frame Generation options:** `None`, `2×`, and `3×` optical-flow frame interpolation.
- **NVIDIA DLSS 4 Ready** — automatic RTX tier detection (`RTX 20 / 30 / 40 / 50`) with Streamline/NGX drop-in support for Transformer Super Resolution and Multi-Frame Generation.
- **Quality Presets Drop-Down (FSR 3 & DLSS 4):**
  - `Ultra Performance` (50%)
  - `Performance` (59%)
  - `Balanced` (67%)
  - `Quality` (77%)
  - `Native (DLAA)` (100%)
- **Flexible Renderer APIs** — switch between **DirectX 11**, **Vulkan**, and **OpenGL** directly in Settings (with automatic driver crash fallback and discrete GPU selection on hybrid laptops).
- **15 Color Grading (LUT) Presets**, customizable shadows, reflections, clouds, foliage density, texture filtering up to Anisotropic 16×, FOV, VSync, frame rate caps up to 240 FPS, and low-latency mode.

---

## Controls Quick Reference

| Action | Key / Input |
| :--- | :--- |
| Move | `W` `A` `S` `D` |
| Sprint / Crouch | `Shift` / `C` |
| Jump | `Space` |
| Fire / Mine | `Left Click` |
| Aim / Scope | `Right Click` |
| Interact / Loot / Talk | `F` |
| Reload | `R` |
| Toggle Flashlight / Rail Light | `L` |
| Inventory & Equipment | `Tab` / `I` |
| World Map | `M` |
| Quest Notepad | `J` |
| Fullscreen Toggle | `F11` |
| Pause / Menu | `Esc` |

---

## Windows Standalone Build & Quick Start

Players running the packaged Windows release need **zero dependencies**—just run `Scarred.exe`.

### Play from Release
1. Download and extract the latest **Scarred v1.0** release (or run the NSIS installer).
2. Launch **`Scarred.exe`** (or use one of the included launchers in `resources/launchers/` for DirectX 11, Vulkan, or OpenGL).
3. To enable optional official vendor binaries for **DLSS 4** or native **FSR 3 DX12**, run `resources/upscaling/INSTALL_FSR3_DLSS4_DLLS.bat` or drag an extracted official SDK folder onto it.

### Build from Source (Developers)
```bash
# 1. Install dependencies
npm install --legacy-peer-deps

# 2. Run in development mode
npm run dev

# 3. Run typecheck and tests
npm run lint
npx tsx --test src/sim/settingsConfig.test.ts src/sim/electronGpuFlags.test.ts src/sim/roomCode.test.ts src/engine/meshBatcher.test.ts

# 4. Build standalone Windows x64 installer + portable EXE
BUILD_WINDOWS_EXE.bat
```
*(Or via npm scripts: `npm run electron:build:win`)*

### Hosting Dedicated LAN / Web Server
```bash
npm run start:prod
```

---

## Project Architecture

```text
scarred/
├── src/
│   ├── engine/       # Three.js renderer, FSR 3 pipeline, meshing, audio, P2P & MP client
│   ├── sim/          # World gen, voxel physics, ballistics, survival, crafting, pathfinding
│   └── components/   # Title screen, HUD, settings, map, equipment & crafting modals
├── server/           # Authoritative multiplayer server (bundled into EXE for zero-setup hosting)
├── electron/         # Desktop shell, ANGLE GPU switches, launchers & upscaling integration
│   └── upscaling/    # FSR 3 GLSL shaders/config, DLSS 4 manifest/header & runtime scanner
└── BUILD_WINDOWS_EXE.bat
```

---

## Requirements

- **OS:** Windows 10 / 11 (64-bit)
- **GPU:** Any DirectX 11, Vulkan, or OpenGL capable GPU (NVIDIA, AMD, or Intel)
- **DLSS 4 (optional):** NVIDIA GeForce RTX 20 / 30 / 40 / 50 series + official SDK DLLs
- **FSR 3 (built-in):** Works on all modern GPUs out of the box

---

<div align="center">

**SCARRED v1.0** — *Carved from ash, rust, and iron.*

</div>
