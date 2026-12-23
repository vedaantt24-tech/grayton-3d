# Grayton — photoreal 3D real-estate site

Blender (Cycles, free) renders the buildings photorealistically; the website shows those renders, plays short clips forward and backward between views, and keeps an invisible 3D layer (three.js) so hovering a tower highlights the exact floor.

## Run the website
```powershell
python grayton/serve.py
```
Then open http://localhost:5178. It needs a local server (not a double-clicked file) because it loads `renders/shots.json`.

## Folders
| Path | What it is |
|---|---|
| `index.html`, `css/`, `js/` | The website. `js/data.js` holds wings, floors, unit types, prices, availability rules, amenities and the 360° tour graph. |
| `renders/` | Output of Blender: stills `<shot>_<day|golden|night>.jpg`, 360° panoramas `pano_*.jpg`, clips `clip_*.mp4` (+ `_rev.mp4` for reverse), and `shots.json` (camera data for the floor-pick layer and pin positions). |
| `blender/scripts/` | The pipeline. `campus.py` = towers and site, `apartment.py` = sample flat, `build.py` = makes `grayton.blend`, `render.py` = shots, panoramas and clips, `render_all.sh` = the full batch. |
| `renders/orbit_<campus|cutaway>_<time>/` | Drag-to-spin frames (frame 000 = the hero / cutaway still). Cameras per frame are in `shots.json` so floor picking and room pins follow the spin. |
| `renders/raw/` | Untouched Cycles output; `renders/` holds the same images after the lens finish (`post.py`). |
| `plans/residence_s3.svg` | 2D plan drawn by `plan_svg.py` from `plan_data.py` — the same data `apartment.py` builds the 3D flat from. |
| `blender/live/` | Live bridge: with Blender opened via `live_bridge.py`, scripts dropped in `live/inbox/` run inside that window. |
| `blender/assets/` | Free CC0 assets from Poly Haven (HDRI skies, PBR textures, trees, furniture), fetched by `fetch_assets.py`. |
| `CLIENT_REQUIREMENTS_CHECKLIST.md` | What to collect from a client before a new project. |

## Rebuild after a design change
```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup -P grayton/blender/scripts/build.py
```
```powershell
bash grayton/blender/scripts/render_all.sh
```
One test shot, quickly (40% size, low samples):
```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b grayton/blender/grayton.blend -P grayton/blender/scripts/render.py -- --shots hero --times golden --scale 0.4 --samples 32 --out grayton/renders_test
```

## Realism stack (all free / open source)
Blender Cycles (path tracing, OptiX denoiser) · Poly Haven CC0 HDRI skies, PBR textures, trees, grass and furniture · Geometry Nodes grass scatter (~160k clumps) · bevelled slab edges · thin-glass and water shaders with shadow-ray tricks · aerial-perspective haze volume · cloth-simulated bedding, modelled cushions, procedural marble and oak boards · ffmpeg lens finish (bloom, vignette, grain).

## Keep these in sync
The tower geometry rules (petal shape, twist per floor, floor heights, wing angles) exist in both `blender/scripts/campus.py` and `js/picklayer.js` + `js/data.js`. Change both together, or the floor highlight will not line up with the render.

## Notes
- Renders on an RTX 4050 laptop: ~45 s per 1920×1080 still, a few minutes per 4096×2048 panorama, ~5 min per 3-second clip.
- The booking form only saves to the browser until a CRM or email service is connected.
- All prices, availability and unit data are placeholders generated in `js/data.js`.

## Publish
The site is at https://grayton.pages.dev (Cloudflare Pages, free). To publish changes, run this in the project folder:
```powershell
node deploy.mjs
```
On a new computer, run `npx wrangler@4 login` first. The old Vercel address only redirects here, so keep that project.
