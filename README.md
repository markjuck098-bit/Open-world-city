# Sunny Bay City — 3D Open-World Mobile Sandbox

A mobile-first, 60 FPS 3D open-world sandbox game built with **Vite**, **Three.js** (WebGL2), and **Rapier3D** physics (`@dimforge/rapier3d-compat`). Designed for portrait and landscape mobile touch screens, with desktop keyboard and mouse fallback.

## Project Structure

```text
├── .github/workflows/deploy.yml   # Automated GitHub Pages build & deploy
├── index.html                     # Mobile viewport, safe-area shell, inline favicon
├── vite.config.js                 # Relative base ('./') & vendor chunk splitting
└── src/
    ├── style.css                  # Responsive glassmorphic HUD & safe-area styling
    ├── city.js                    # 8×8 procedural city (InstancedMesh) + static colliders
    ├── player.js                  # Articulated 3D character, capsule physics & follow cam
    ├── ui.js                      # Multi-touch thumbstick, camera drag, Jump & Sprint
    └── main.js                    # Renderer, Rapier init, shadow follow & game loop
```

## Features

- **Procedural 8×8 City (`src/city.js`)**: 64 blocks (60 building blocks + 4 lush pocket parks with fountains), asphalt avenues, dashed yellow lane markings, zebra crosswalks, raised curbs, streetlights, low-poly trees, colorful low/mid/high-rise buildings with procedural window textures, rooftop parapets/AC units, and an iconic central landmark tower—all batched via `InstancedMesh` with exact matching Rapier static colliders.
- **Articulated 3D Character (`src/player.js`)**: Dynamic capsule rigid body (`lockRotations`), procedural walk/sprint/jump/idle limb animations, soft projected contact shadow, coyote-time jumping, and a raycast-clamped third-person follow camera that adapts FOV/distance between portrait and landscape.
- **Mobile Touch HUD (`src/ui.js`)**: Independent `pointerId` multi-touch controls featuring a virtual analog thumbstick (bottom-left), right-side touch-drag camera look zone, large **Jump** button, **tap-to-toggle Sprint** button (bottom-right), compact FPS/speed/heading pill, and instant reset button.
- **Desktop Controls**: `WASD` / Arrow keys to move, hold `Shift` to sprint, `Space` to jump, drag mouse to rotate camera, `R` to reset position.

## Local Development

```bash
npm install
npm run dev       # Dev server (accessible on LAN via --host)
npm run build     # Production bundle in ./dist with relative base './'
npm run preview   # Preview built bundle locally
```

## Deploy to GitHub Pages

1. Create a new GitHub repository and push this project to the `main` branch.
2. Open **Settings → Pages** in your repository.
3. Under **Build and deployment**, set **Source** to **GitHub Actions**.
4. The workflow in `.github/workflows/deploy.yml` builds `./dist` and deploys it automatically. Because `vite.config.js` uses `base: './'`, all assets resolve cleanly under any repository subpath.
