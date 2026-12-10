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
