---
lang: en-US
title: Scan Reveal
---

::: tip type
Class
:::

`ScanReveal` turns a loaded static model into a sci-fi scan reveal. The model is baked into a solid layer that is clipped at a moving scan plane, a surface point cloud and a wireframe edge layer stay visible behind the plane, and an optional translucent plane marks the scan position.

All three layers share one `uScanX` uniform, so the solid, points, and edges always line up with the plane. The scan sweeps back and forth on its own, follows `setScan()` when the pointer drives it, and `prefers-reduced-motion` pauses the automatic sweep.

## Default Usage

<ScanRevealDemo />

::: details Click me to view the codes
```vue
<template>
  <div class="scan-reveal" @pointermove="onPointerMove" @pointerleave="onPointerLeave">
    <tv-scene class="scene" bg-color="rgb(40, 42, 54)" :camera="camera" @created="created"></tv-scene>
  </div>
</template>

<script lang="ts" setup>
import { onBeforeUnmount } from 'vue'
import * as THREE from 'three'
import { FitCamera, GLTFLoader, ScanReveal } from 'three-vue3'

const camera = new FitCamera(45, 1, 0.1, 2000)

let effect: ScanReveal | undefined
let disposed = false

const created = async (scene, { controls }) => {
  const model = await GLTFLoader('/models/perseverance-draco.glb', { draco: true })
  if (disposed) return

  model.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(model)
  const size = new THREE.Vector3()
  box.getSize(size)
  if (size.z > size.x) {
    model.rotation.y = Math.PI / 2
    model.updateMatrixWorld(true)
    box.setFromObject(model)
  }

  effect = new ScanReveal(model, {
    pointCount: 52000,
    pointSize: 1.4,
    autoScanSpeed: 0.16,
    scanGlow: 2.1
  })
  scene.add(effect)

  if (controls) camera.bind(controls)
  camera.fitToBox(box, {
    elevation: Math.PI / 7,
    azimuth: Math.PI / 4.6,
    padding: 1.35
  })
}

const onPointerMove = (event: PointerEvent) => {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  effect?.setScan((event.clientX - rect.left) / rect.width)
}

const onPointerLeave = () => {
  effect?.setAutoScan(true)
}

onBeforeUnmount(() => {
  disposed = true
  effect?.dispose()
  effect = undefined
})
</script>

<style>
.scan-reveal {
  margin-top: 10px;
  width: 100%;
  height: 300px;
}

.scene {
  width: 100%;
  height: 100%;
}
</style>
```
:::

## Options

| Name             | Type                     | Default    | Description                                                  |
| ---------------- | ------------------------ | ---------- | ------------------------------------------------------------ |
| pointCount       | number                   | `48000`    | `optional` Number of surface points sampled from the model.  |
| pointSize        | number                   | `1.6`      | `optional` Point sprite size in CSS pixels.                  |
| pointColor       | ColorRepresentation      | `0x45d6ff` | `optional` Surface point color.                              |
| edgeColor        | ColorRepresentation      | `0x7ff0ff` | `optional` Wireframe edge color.                             |
| edgeOpacity      | number                   | `0.16`     | `optional` Wireframe opacity.                                |
| edgeAngle        | number                   | `28`       | `optional` Edges whose faces differ by more than this angle are kept. |
| scanColor        | ColorRepresentation      | `0x35e6ff` | `optional` Color of the glowing scan band.                   |
| scanGlow         | number                   | `1.8`      | `optional` Emissive strength of the scan band.               |
| scanWidth        | number                   | `1`        | `optional` Width multiplier of the scan band.                |
| scan             | number                   | `0.5`      | `optional` Initial scan progress in `0..1`.                  |
| autoScan         | boolean                  | `true`     | `optional` Sweep the scan plane back and forth automatically. |
| autoScanSpeed    | number                   | `0.18`     | `optional` Auto sweep speed in progress units per second.    |
| smoothing        | number                   | `14`       | `optional` Smoothing speed of the scan plane.                |
| showScanPlane    | boolean                  | `true`     | `optional` Show the translucent scan plane.                  |
| scanPlaneOpacity | number                   | `0.1`      | `optional` Opacity of the scan plane.                        |

## Properties

| Name      | Type                     | Description                                          |
| --------- | ------------------------ | ---------------------------------------------------- |
| solid     | `THREE.Group`            | Clipped solid model meshes.                          |
| points    | `THREE.Mesh`             | Surface point cloud, visible behind the scan plane.  |
| edges     | `THREE.LineSegments`     | Wireframe edges, visible behind the scan plane.      |
| scanPlane | `THREE.Mesh \| null`     | Translucent plane that marks the scan position.      |

## Methods

| Method      | Parameters         | Returns | Description                                                     |
| ----------- | ------------------ | ------- | --------------------------------------------------------------- |
| setScan     | `progress: number` | `void`  | Move the scan to a progress value in `0..1` and stop auto scanning. |
| setAutoScan | `enabled: boolean` | `void`  | Resume or pause the automatic sweep.                            |
| update      | `deltaSeconds: number` | `void` | Advance the effect manually; the internal loop calls this per frame. |
| dispose     | —                  | `void`  | Release every baked geometry, material, and texture.            |

## Class usage

```ts
import { ScanReveal } from 'three-vue3'

// Call after the model has loaded and its world matrix is up to date.
const effect = new ScanReveal(model, {
  pointCount: 52000,
  scanGlow: 2.1
})
scene.add(effect)

// Drive the scan from the pointer, then hand control back to the sweep.
effect.setScan(0.35)
effect.setAutoScan(true)
```

::: tip
`ScanReveal` bakes the source model into its own geometries and node materials, so pass it a fully loaded static `Object3D`. Dispose the effect when the scene is torn down; the solid, points, edges, and scan plane are all released together.
:::
