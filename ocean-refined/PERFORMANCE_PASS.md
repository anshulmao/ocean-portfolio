# Rendering performance pass

This pass leaves the objects, interaction distances, creatures, and scene composition in place.

- **Simulation:** Cache the immutable, exact triangle corners of the drawn seabed. Fish still sample the same floor at their nose, tail, and body. Use one spatial grid for movement, contact and sightlines instead of building two indexes.
- **Renderer:** A two-sided material shades the existing table-coral triangles on both sides instead of submitting a duplicate back face. A conservative animated bound lets the renderer skip channel-fish batches fully outside the viewport, without hiding distant fish in view. Shader warm-up uses a small staging scene with the actual lights and fog rather than temporarily exposing and recursively traversing the live world for every batch.
- **Loading:** Optimize PNG transport inside the generated skin GLBs without changing RGBA, rigs, geometry or animation bytes; inflate gzip from its stream. The reading path leaves below-the-fold project cards on native lazy loading. Generate the same underwater caustic pixels after the first surface draw. Restore exact prepared chart files as compact gzip assets, and fetch them after that draw. Save-Data, stale-source and failure cases still use live terrain.

## Measured on the production build

Before is `a0bdc6e`. Each cell is the median of three cold Chromium runs per build, on the same cloud CPU, using the emulated profile and the same render budget. These timings are not promises about native GPU frame rate or deployment latency.

| Measurement (before → after) | Phone | Tablet | Desktop |
| --- | ---: | ---: | ---: |
| First usable surface (s) | 3.09 → 2.67 | 2.11 → 1.66 | 1.67 → 1.56 |
| Frame-loop CPU work per draw (ms) | 62.5 → 53.8 | 56.5 → 29.3 | 41.0 → 16.6 |
| World update at a fixed 1/30 s (ms, draws bypassed) | 30.0 → 11.6 | 25.1 → 10.4 | 24.3 → 5.1 |
| Submitted triangles at the first dive viewpoint | 550k → 452k | 1,278k → 1,129k | 1,582k → 1,429k |
| Reading entry bytes delivered initially | 873k → 243k | 873k → 242k | 986k → 355k |

The underwater rows use the rendering-patch run immediately before the caustic generator was moved out of opening; generation produced the same 65,536 texture bytes. The first surface and reading rows use the final startup code. Reading-page first paint was roughly flat in this unthrottled local network test despite transferring 64–72% less up front. Across all 44 generated animal files, the model pack decreased from 7.55 MB to 7.09 MB gzip; decoded textures and non-image data are unchanged. The dive transfers roughly 0.24 MB less with its prepared charts included. Data saver still skips those charts.

**Phone tail check.** Short initial samples showed worse scene-draw p95 gaps (283 → 467 ms). A longer repeat used the final build, a fixed time of day, a five-second wait after enrichment, and moved the CPU-only stepping out of both timing windows. The two baseline runs bracketed the two candidate runs. Across the same 27 measured seconds per run, scene-draw throughput was 10.9/10.6 → 12.2/12.6 fps and p95 gaps were 150.1/183.3 → 150.0/133.4 ms. Frame-loop work was 61.3/65.5 → 42.2/40.7 ms per draw; no background build steps ran in those windows. The earlier tail regression did not reproduce in the longer test. These are browser callback gaps on a software renderer, not physical display frame times.

## Reproduce

Build main and the candidate separately and keep each checkout's `dist/` and adjacent `vercel.json`. Keep browser executable, load, output resolution and power state constant. Avoid running the browser passes simultaneously:

```sh
npm run build
node tools/perf-probe.mjs --dist /path/to/baseline/dist --label before --runs 3 --seconds 10
node tools/perf-probe.mjs --dist /path/to/candidate/dist --label after --runs 3 --seconds 10
node tools/perf-probe.mjs --dist /path/to/candidate/dist --label after-cold --runs 3 --startup-only
node tools/perf-probe.mjs --dist /path/to/candidate/dist --label after-reading --runs 3 --shell
```

The main probe enters the actual `/ocean.html` build, holds a clear-day surface, starts the normal dive, waits for enrichment, then times the same two underwater viewpoints with the time of day locked. Phone is 390×844 touch/4× CPU, tablet 768×1024 touch/2× CPU, and desktop 1440×900 normal CPU. Verify both detail levels and the resolution reported in the JSON. Distant-view coverage is unchanged by design; the existing route checks and the channel-fish bounds tests protect it. With `--shell`, the phone tests the root reading page, the other profiles test `/profile.html`. Use `--ocean-path /` to include the desktop home page redirect. The local server estimates compressed text wire bytes, and counts real compressed binary file lengths; it does not model a cellular RTT.

Default probe uses headless Chromium/SwiftShader with an artificial .25 drawing pixel ratio to reduce software fill and allow repeatable comparisons. `--real-fill` removes that override, but still is **not** a native GPU benchmark. Report CPU simulation time, scene-draw callback gaps and renderer work separately. Use `--only phone --seconds 30 --settle-ms 5000` and alternate branches to repeat a longer tail check without forcing CPU-only steps between views. Adaptive resolution and weather can materially change results; do not treat a fast component, a single noisy run, or a different render budget as an application-wide multiplier. Test on real mobile and desktop GPUs before setting production FPS targets.

Validation also includes `node --test tools/test-render-performance.mjs ocean-refined/newqa/reef-residents.mjs` and, with Chromium selected, `node ocean-refined/tools/prepare-charts.mjs --verify`.
