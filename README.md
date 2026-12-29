# NightBand

NightBand is a shortwave radio you can play in a browser. Switch it on at 8.80 MHz and leave the dial alone for half a minute. The drones drift in and out, and the top end softens as the signal fades. Turn the tuning knob slowly and you'll hear the next station through the static.

![NightBand on a wooden desk, tuned to Ghost Drones at 8.80 MHz](./docs/screenshots/hero.png)

## Controls and shortcuts

| Control | What it does |
| --- | --- |
| Power or Space | Turns the radio on or off. The first press enables browser audio. |
| Knobs | Drag up or right to increase a setting. Release the tuning knob while it's moving and it coasts. Scroll over any knob for smaller changes. |
| Dial | Click or tap to jump to a frequency. Use ← and → to move by 0.01 MHz. |
| Cabinet | Switches between stereo and a narrow, resonant mono speaker. |
| Drift | Lets the receiver wander slightly around the selected frequency. |
| Camera | Drag the case to orbit. Choose Desk Hero, Dial Close-up, or VU Meter to reset the view. |
| Sleep | Select 15, 30, or 60 minutes. Audio fades over the last ten seconds, then the radio switches off. Choose Off to cancel. |
| Share | Copies a URL with the frequency, volume, tone, and switches in its hash. The sleep timer stays local. |
| Record | Saves up to 60 seconds of stereo WebM/Opus audio. Press again to finish early. Requires a browser that can record WebM. |

Tab reaches the hardware controls. When a form control has focus, its usual keyboard behavior takes priority.

## How it works

The [Blender script](./blender/build_nightband.py) uses `bpy` to build the cabinet, bake the surface textures, and export a Draco-compressed GLB. Each knob rotates around its own shaft. The toggle pivots sit at the bases of the handles.

Three.js loads the model and raycasts against the controls. Drag speed sets the flywheel's angular velocity, which decays after release. The printed scale stays fixed while the tuning needle slides over it. Only the waveform strip updates its `CanvasTexture`, at most 30 times a second. The VU needle follows the measured audio level.

On touchscreens the renderer caps the pixel ratio at 1.5. Switch tabs and the radio keeps playing while the 3D scene stops drawing.

![Detail of the backlit scale, station markers, and live waveform](./docs/screenshots/dial-closeup.png)

## Zero-MP3 audio architecture

The [Web Audio engine](./src/audio/dspEngine.ts) synthesizes the whole band locally. Each station has a gain curve centered on its frequency. The curves overlap, so you can hear two signals at once. Fast tuning adds a short whistle and a little mechanical friction.

| MHz | Station | Sound source |
| ---: | --- | --- |
| 4.20 | Rain & Wind | Pink and brown noise through moving filters, with high white noise for the rain. |
| 6.35 | Night Train | Low rumble with pairs of pulses for the wheels crossing rail joints. |
| 8.80 | Ghost Drones | Slightly detuned sine and triangle waves with a stereo reverb made from decaying noise. |
| 11.20 | Vinyl Crackle | Sparse impulses over filtered hiss and a faint motor tone. |
| 13.75 | Phantom Broadcasts | A keyed Morse beacon and noise shaped by moving vocal formants, filtered from 300 to 3,000 Hz. |
| 16.60 | Shortwave Static | Bandpass white noise and a wandering sine tone. |

Two more signals are tucked between the printed marks. Try fine-tuning with Drift off.

Ghost and Phantom simulate shortwave fading (QSB). Two slow oscillators per station vary signal strength and treble together over different periods. Cabinet rolls off bass and treble, boosts 860 Hz, and folds the channels to mono. A soft waveshaper adds tube saturation. A quiet 50 Hz hum and its first overtone sit underneath.

## Tech stack and skills used

The app uses TypeScript, Vite, Three.js, Tailwind CSS, and the browser's Web Audio and MediaRecorder APIs. It runs without a backend or account.

The [skills folder](./skills/) contains the guides used to build and [profile the radio](./skills/threejs-debug-profiler/SKILL.md). Start with [Blender setup](./skills/blender-core/SKILL.md), [glTF loading](./skills/threejs-gltf-loading/SKILL.md), or [UI polish](./skills/impeccable/SKILL.md). Keep the accompanying scripts and references with each guide.

## Local setup

Use Node.js 22.12 or newer and a browser with WebGL 2. The generated model is included.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. To test the production build under the Pages path, run

```sh
npm run build
npm run preview -- --base /nightband/
```

## Regenerate the Blender asset

From the repo root, run the following with Blender's glTF exporter and Draco support installed.

```sh
blender --background --python blender/build_nightband.py
```

This replaces [the Blender scene](./blender/nightband_scene.blend) and [the GLB](./public/models/nightband.glb). Reload the app and evaluate `document.querySelector('#radio').dataset.model` in DevTools. The exported model returns `"glb"`. If the model or decoder fails to load, the procedural version returns `"fallback"`.

## GitHub Pages

Commit the GLB directly to Git without LFS. The [workflow](./.github/workflows/deploy.yml) builds and publishes `dist/` on pushes to `main` or a manual run. Blender only runs locally.

After the first push, set **Settings → Pages → Source: GitHub Actions**.<br>
If the first run finished before you changed the setting, run **Deploy NightBand to Pages** again from Actions.
