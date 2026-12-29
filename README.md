# NightBand

A shortwave receiver with six synthesized soundscapes. Three.js renders the hardware. Web Audio generates every sound locally. No audio files, account, or server API are needed.

## Run

Use Node.js 22.12+ and a browser with WebGL 2.

```sh
npm ci
npm run dev
```

Open the local URL. Select **Power on**, then drag a knob up or right, use the wheel over it, or tap the dial. The cabinet and drift switches change the speaker response and tuning. Drag the case to orbit. Tab reaches keyboard controls. **Share** copies the current tuning and switch settings. A shared powered preset needs one click to enable audio.

**Record** captures 60 seconds of stereo WebM/Opus in supported browsers. Press again to save early.

## Rebuild and verify the radio

The bundled model runs as-is. To regenerate it, use a Blender installation with the glTF exporter and Draco support. From the repository root run

```sh
blender --background --python blender/build_nightband.py
```

The script writes `blender/nightband_scene.blend` and `public/models/nightband.glb`. Reload the app and check that `document.querySelector('#radio').dataset.model` returns `"glb"` in DevTools. A missing model or decoder selects `"fallback"`. Switch to **Dial Close-up** and **VU Meter** with power on to verify the trace and needle.

## Production

```sh
npm run build
npm run preview -- --base /nightband/
```

Open the preview URL ending in `/nightband/`. The workflow builds `dist/` on pushes to `main` or manual dispatch. Commit the generated GLB directly to Git without LFS. CI does not run Blender.

After the first push, open **Settings → Pages → Source** and choose **GitHub Actions**.<br>
Run **Deploy NightBand to Pages** from Actions if the first run preceded that setting.
