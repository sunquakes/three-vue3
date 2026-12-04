# Strict Reference Demo Parity

## Summary

Make every mounted documentation demo match `sunquakes/react-three-lite` at pinned commit `df3a974a712e034fc9ee8706736e97176e929d91` in scene content, camera, rendering, animation, interaction, and cleanup. Match behavior rather than React syntax.

Confirmed scope:

- Use **full scene parity**, including the Water/WaterPool public API and rendering changes required by the demos.
- **Keep Vue extras**: retain `FitCameraDemo`, `ParameterBusDemo`, the global WebGPU/WebGL switch, and renderer-keyed remounting. Do not reproduce Docusaurus renderer tabs or remove Vue-only demos.
- Preserve harmless local lifecycle/disposal improvements and unrelated user edits.

The audit covered the local demo inventory and all live reference demo modules. Four reference demos are missing locally; the remaining required changes are targeted rather than a wholesale rewrite of already aligned demos.

## Current State Analysis

### Missing demos

The local documentation has no mounted equivalents for:

1. Reference rain collision/terrain demo.
2. Reference shaped-water demo.
3. Reference irregular-bathtub WaterPool demo.
4. Reference GeoReference demo; the local `geo-reference.md` currently mounts the GeoObject example instead.

### Water and WaterPool

Verified directly against the pinned reference:

- Water defaults are `captureResolution=512`, `segments=240`, and `size=420`. The local defaults already match.
- Local Water always creates a square plane and lacks `shape` and `position`; it also needs reference-compatible `globalParameterBus` sun-direction behavior and position-adjusted underwater sampling.
- Local WaterPool is a different extended scene: a fixed 14-point organic outline, separate basin/deck, three draggable boxes, procedural sky, and local box/sky/sun props.
- Reference WaterPool defaults are `resolution=128`, `segments=160`, `position=[0,0,0]`, `scale=1`, and `shape=WATER_POOL_IRREGULAR_CUBE_OUTLINE`.
- Reference built-in outlines are:
  - box: `[-1,-1], [1,-1], [1,1], [-1,1]`
  - irregular cube: `[-0.95,-0.55], [0.85,-0.92], [0.68,0.9], [-0.9,0.62]`
- Reference shaped geometry samples each convex-hull edge with `max(1, round(segments / outline.length))` subdivisions, excludes duplicate edge endpoints, and builds `max(8, round(segments / 4))` concentric rings around the origin.
- Both `water-tub.glb` and `bathtub.glb` are absent from local docs assets.

### Shared documentation composition

- `docs/docs/.vuepress/components/Scene.vue` drops default-slot children.
- `IndexAnimation.vue` uses a fixed `225px` height instead of reference sizing.
- `DemoScene.vue` has a large local information/credits treatment and different caption/hint placement from the reference full-screen shell.
- The global renderer switch and keyed layout remounting are intentional Vue additions and must remain.

### Targeted demo differences

The audit identified concrete differences in WaterPool, Water, SweepLight, TextFireworks, TileLayer, TrafficLight, Callout, IndexAnimation, MartianDemo, and DemoScene. Details appear below.

The following audited scenes require no scene changes unless final runtime comparison exposes a new discrepancy: Rain, Snow, SkyDome, HeightFog, Bloom, NebulaGalaxy, LightGradient, LightPillar, RadarSweep, SignalWave, ForceShield, Fireworks, GlowSprite, both FlowLineMesh demos, both WaveCircleMesh demos, SceneBgColor, SceneBgImage, all GLTF/FBX/OBJ loader demos, GeoObject, GeoJsonLayer, Animation, ModelRotator, Picker, SkyBox, MovableElement, SandyBeach, DownlinkMonitor, and SpecimenLoupe.

### Existing work to preserve

Do not overwrite or revert unrelated changes in Snow source/tests/demos/docs or the CRLF fix in `docs/scripts/pack-skill.js`. Do not fold unrelated effect-audit findings into this demo-parity task.

## Proposed Changes

### 1. Align shared demo composition and the full-screen shell

- **`docs/docs/.vuepress/components/Scene.vue`**
  - Forward the default slot inside `<tv-scene>` so nested reference-equivalent composition renders instead of being discarded.
  - Keep the existing camera and scene sizing.

- **`docs/docs/.vuepress/components/IndexAnimation.vue`**
  - Replace the fixed `225px` height and bottom-margin layout with the reference full-height sizing and top margin.
  - Retain the existing Draco model, animation playback, and cleanup.

- **`docs/docs/.vuepress/components/demo/DemoScene.vue`**
  - Port the reference shell layout: compact Home link, reference offsets, hint text/placement, caption wrapping, caption opacity transition, and final caption opacity.
  - Remove the local-only large information/credits presentation where it conflicts with the reference.
  - Preserve the Vue WebGPU/WebGL switch, `rendererType` state, keyed remounting, Martian scene, and DownlinkMonitor integration.

### 2. Port reference-compatible shaped Water

- **Add `src/utils/WaterSurfaceGeometry.ts`**
  - Port the pinned reference helper rather than re-creating approximate geometry.
  - Normalize flat tuples/`Vector2`-like outlines and `BufferGeometry` vertices projected onto XZ.
  - Reduce inputs to a convex hull, remove collinear points, validate at least three non-collinear points, and require the outline to contain `[0,0]`.
  - Generate the reference outline sampling, concentric rings, indices/winding, UVs, bounds, and centering behavior.
  - Share this helper between Water and WaterPool so both produce identical boundaries.

- **`src/components/Water.ts`**
  - Preserve defaults `captureResolution=512`, `segments=240`, `size=420`.
  - Add `shape?: WaterPoolOutline | THREE.BufferGeometry` and `position?: THREE.Vector3 | [number,number,number]` with default `[0,0,0]`; do not add a Water scale prop.
  - Without `shape`, retain the current `size × size`, per-axis segmented plane. With `shape`, ignore `size` and treat `segments` as the total boundary budget.
  - Place the mesh and reflection plane at the supplied position.
  - Replace the local-only explicit sun-direction prop path with reference `globalParameterBus` initialization and subscription; unsubscribe during teardown.
  - Sample ocean height using camera coordinates relative to the water position so underwater detection remains correct for positioned patches.
  - Include shape/position in reactive rebuild inputs and dispose replaced geometry, materials, textures, capture targets, observers, and animation callbacks.

- **`src/utils/WaterPoolShape.ts`**
  - Replace the fixed organic-outline API with the reference types and built-ins: `WaterPoolOutline`, `WaterPoolShape`, `WaterPoolEdge`, `WATER_POOL_BOX_OUTLINE`, and `WATER_POOL_IRREGULAR_CUBE_OUTLINE`.
  - Support `'box'`, custom outlines, and `BufferGeometry`; expose reference-compatible outline resolution, bounds, edge, containment, clamping, and sampling helpers.
  - Ensure shader edges and CPU interaction use the same resolved outline rather than static module-level edges.

### 3. Replace the divergent WaterPool renderer with reference behavior

- **`src/components/WaterPool.ts`**
  - Use reference defaults `resolution=128`, `segments=160`, `shape=WATER_POOL_IRREGULAR_CUBE_OUTLINE`, `position=[0,0,0]`, and `scale=1`.
  - Add `shape: 'box' | WaterPoolOutline | THREE.BufferGeometry`, `position`, and uniform numeric `scale` props.
  - Remove the local extended public box/sky/explicit-sun API and the separate basin, deck, box, and procedural-sky scene objects. Do not add a legacy/mode flag.
  - Render the reference single water surface with analytical basin/sky shading. Use global sun-direction initialization/subscription like the reference.
  - Apply position and uniform scale to both the footprint and pool depth; keep the local surface at `y=0` and the analytical floor at local `y=-1`.
  - Convert pointer rays and hit points into pool-local coordinates before containment tests/drop creation, then preserve reference orbit-control handoff and pointer capture behavior.
  - Rebuild on shape/transform/simulation-option changes, dispose all replaced resources and listeners, and preserve safe cleanup on renderer switches/navigation.

- **`src/utils/WaterPoolMaterials.ts`**
  - Port the pinned reference water material and analytical floor/sky tracing semantics as TSL.
  - Supply resolved dynamic outline edges plus pool center/scale and pool-space camera/world-position uniforms.
  - Keep height/caustic textures only where required by the reference shader; remove separate local basin/box/sky material outputs and local-only visual extensions.

- **`src/utils/WaterPoolSimulation.ts`**
  - Retain the already aligned height-field propagation, damping, drops, normals, fixed-step behavior, and texture synchronization.
  - Change only items required by the pinned reference material/API port; do not rewrite the simulation independently.

- **`src/index.ts`**
  - Export the reference-compatible Water/WaterPool prop and outline/shape types.
  - Remove obsolete `WaterPoolBoxConfig` exports when the extended API is removed.

### 4. Add the four missing demos and required model assets

- **Add `docs/docs/.vuepress/components/effects/RainCollisionDemo.vue`**
  - Port the pinned reference demo: deterministic `256 × 256` value-noise terrain, displaced terrain mesh, height-map rain collision, ripples, exact camera/background, animation, and cleanup.
  - Use the existing Vue scene/frame/loader conventions and TSL/dual-renderer support rather than creating another renderer or raw GLSL path.

- **Add `docs/docs/.vuepress/components/effects/WaterShapeDemo.vue`**
  - Use `bg-color="rgb(40, 42, 54)"`, disabled axes/grid helpers, camera `(0,6,15)`, target/look-at origin, and the standard `300px` demo sizing.
  - Mount `<tv-water :shape="LAKE_OUTLINE" :segments="160" />` with the exact reference outline:
    `[-8,-2.5], [-4.5,-5.5], [1.5,-6], [6.5,-3.5], [8,1], [4.5,5], [-1.5,5.5], [-6.5,3]`.

- **Replace `docs/docs/.vuepress/components/effects/WaterPoolDemo.vue`**
  - Load `/models/water-tub.glb` without Draco; set scale `[1.59,1.15,0.868]` and position `[0,-0.5195,0]`.
  - Use `WATER_SCALE=0.7` and the reference rectangular outline derived from:
    - `WATER_HALF_X=(0.33*1.59+0.02)/0.7`
    - `WATER_HALF_Z=(0.72*0.868+0.02)/0.7`
  - Mount the pool with that shape and `scale=0.7`; position remains the default origin.
  - Set camera `(1.75,2.2,2.0)`, target origin, background `rgb(40,42,54)`, and disable axes/grid helpers.
  - Set `globalParameterBus` sun direction to `[0.55,0.9,0.35]` before pool initialization.

- **Add `docs/docs/.vuepress/components/effects/WaterPoolIrregularDemo.vue`**
  - Load `/models/bathtub.glb` without Draco; set uniform model scale `1.7` and position `[-1.0115,0,0.476]`.
  - Copy the exact 24-point `TUB_OUTLINE` from pinned `docs/src/components/effects/WaterPoolIrregular.tsx`.
  - Mount the pool with `scale=0.9112` and `position=[0,0.561,0]`.
  - Set camera `(1.7,1.35,1.9)`, target `[0,0.3,0]`, background `rgb(40,42,54)`, and disable axes/grid helpers.
  - Set the same pool sun direction `[0.55,0.9,0.35]` before initialization.

- **Both WaterPool demos**
  - Add and dispose the reference `SkyDome` configuration: horizon `0x94c2f0`, lower sky `0x7fb4ec`, upper sky `0x3d7bd5`, zenith `0x296bc7`, glow `0xfff1d8`, sun `0xfff7e6`, intensity `2.2`, and sun size `5`; retain default radius `420` and `48` segments.
  - Dispose loaded models, dome, and demo-owned resources on unmount.

- **Add `docs/docs/.vuepress/components/gis/GeoReferenceDemo.vue`**
  - Port the distinct reference Beijing-origin scene with four colored spheres, the `1200/24` grid, and camera `(0,500,700)`; do not reuse `GeoObjectDemo`.

- **Assets**
  - Copy the pinned reference `docs/static/models/water-tub.glb` and `docs/static/models/bathtub.glb` into `docs/docs/.vuepress/public/models/` without renaming or transforming them.

### 5. Correct the remaining audited demo differences

- **`docs/docs/.vuepress/components/effects/WaterDemo.vue`**
  - Keep the current default Water scene, background, and camera `(0,1.5,3)`.
  - Set `globalParameterBus` `sunDirection` to `new THREE.Vector3(-0.58,0.1,-0.81)` before Water initialization, matching reference timing and normalized bus behavior.

- **`docs/docs/.vuepress/components/effects/SweepLightDemo.vue`**
  - Load `/models/perseverance-draco.glb` with the loader’s Draco option instead of `/models/perseverance.glb`.
  - Preserve the reference model transform, effect lifecycle, and cleanup.

- **`docs/docs/.vuepress/components/effects/TextFireworksDemo.vue`**
  - Remove local-only Enter-key launching; retain reference button-only launch behavior.

- **`docs/docs/.vuepress/components/gis/TileLayerDemo.vue`**
  - Replace OpenStreetMap/WGS84/zoom-15 setup with reference AMap style 8, GCJ02, zoom 17, subdomains 1–4, `maxZoom=19`, and the `1400/28` grid.

- **`docs/docs/.vuepress/components/TrafficLight.vue`**
  - Port the vertical reference layout, `2000ms` cycle, lamp-specific bright/dark colors, glow, and `0.3s` transitions.

- **`docs/docs/.vuepress/components/CalloutDemo.vue`**
  - Remove forced `bendAxis:'x'`, `bendRatio:2/3`, and `autoAnchor:true` so reference defaults `bendAxis:'auto'`, `bendRatio:0.45`, and `autoAnchor:false` apply.

- **`docs/docs/.vuepress/components/demo/MartianDemo.vue`**
  - Replace smoothstep segment easing with reference linear `Movable` progression.
  - Replace `CatmullRomCurve3` routing with the reference flat `CurvePath` of line segments.
  - Restore camera FOV `75` and far plane `1000` instead of local `50/1200`.
  - Preserve the already aligned models, terrain, stops, timeline content, downlink monitor, specimen loupe, and disposal safeguards.

### 6. Register demos and update EN/Chinese documentation

- **`docs/docs/.vuepress/client.js`**
  - Import/register `RainCollisionDemo`, `WaterShapeDemo`, `WaterPoolIrregularDemo`, and `GeoReferenceDemo` using the existing global-registration pattern.
  - Preserve renderer switching and layout keying unchanged.

- **Update both language versions of the relevant pages**
  - `docs/docs/guide/effects/rain.md` and `docs/docs/zh/guide/effects/rain.md`: mount the live collision demo and align example text/API with the reference.
  - `docs/docs/guide/effects/water.md` and `docs/docs/zh/guide/effects/water.md`: mount WaterShapeDemo and document `shape`, `position`, geometry rules, and unchanged defaults.
  - `docs/docs/guide/effects/water-pool.md` and `docs/docs/zh/guide/effects/water-pool.md`: mount both pool demos and document `shape`, `position`, `scale`, built-in outlines, interactions, and the removal of local extended props.
  - `docs/docs/guide/gis/geo-reference.md` and `docs/docs/zh/guide/gis/geo-reference.md`: mount the new distinct GeoReferenceDemo.
  - Update Water/WaterPool API tables and examples in both languages; do not overwrite pre-existing Snow documentation edits.
  - Update `.agents/skills/three-vue3/SKILL.md` only if the public guidance itself changes; keep the CRLF packaging fix intact.

### 7. Update focused tests

- **`src/__tests__/Water.test.ts`**
  - Add shaped-geometry tests for hull reduction, origin validation, segment distribution, boundary/ring counts, winding, UVs, and positioned reflection/underwater calculations where practically unit-testable.
  - Retain all currently aligned spectrum, noise, material, and reflection tests.

- **`src/__tests__/WaterPool.test.ts`**
  - Replace fixed-organic-outline/box/sky material assertions with reference built-in shape, custom geometry, dynamic edge, position/scale, and water-material assertions.
  - Retain simulation propagation/drop/normal/texture tests and add transformed pool-local interaction coverage where practical.
  - Verify positive uniform scale, geometry reuse/replacement, subscription cleanup, and disposal without introducing renderer-specific test-only behavior.

## Assumptions & Decisions

- The pinned commit above is the sole source of truth for numeric values and behavior; conflicting secondary audit values are discarded.
- Strict parity means equivalent visible/behavioral results in the Vue architecture, not identical React source or Docusaurus markup.
- WaterPool’s divergent renderer is replaced rather than preserved behind a second mode.
- Existing Vue-only demos and the global renderer switch remain, even though they are not in the reference.
- Already aligned demos are not edited for style or refactoring.
- Unrelated effect defects and pre-existing Snow work are outside this task unless final side-by-side testing proves a mounted demo still differs.
- Preserve the single existing `three` dependency and author all shader changes as TSL for both WebGPU and WebGL.

## Verification

1. Run `npm run test:unit`; all existing and new tests must pass.
2. Run `npm run build-only`; `vue-tsc` and the library build must pass.
3. Rebuild the library before docs runtime checks because docs resolves `three-vue3` from `file:../`.
4. Run `npm run docs:build`; skill packaging and VuePress build must succeed.
5. Start the docs server and verify all changed/new pages mount the intended demos in English and Chinese; confirm both GLBs and the Draco rover load without 404/loader errors.
6. Perform a side-by-side checklist against the pinned reference for every mounted reference-backed demo, on both WebGPU and WebGL. Check scene contents, camera/target, background, helpers, geometry, colors, animation timing, controls, and interactions; do not limit runtime verification to edited files.
7. Exercise Water/WaterPool shaped surfaces, positioned water, pool dragging/orbit handoff, automatic ripples, underwater transitions, and global sun-direction updates on both renderers.
8. Exercise `/demo`: model/terrain loading, linear route/timeline, captions, downlink monitor, orbit/zoom hints, Home navigation, and renderer switching.
9. Navigate away/back and toggle renderers repeatedly on representative demos, especially WaterPool, RainCollision, Martian, and model demos. Confirm no duplicate RAF loops/listeners, stale async additions, console errors, or undisposed demo-owned resources.
