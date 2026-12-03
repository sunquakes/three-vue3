<template>
  <tv-scene class="scene" bg-color="rgb(40, 42, 54)" @created="created">
    <tv-rain
      ref="rainRef"
      :count="3000"
      :speed="0.8"
      :color="0x87ceeb"
      :range="30"
      :height="20"
    />
  </tv-scene>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { RainHandle } from 'three-vue3'

const rainRef = ref<RainHandle | null>(null)
let timer = 0

// Loop the start/stop cycle so the build-up and thin-out are always visible:
// 2s fade-in, 2s of full rain, 2s fade-out, 2s of no rain, then repeat.
onMounted(() => {
  timer = window.setInterval(() => rainRef.value?.toggle(), 4000)
})

onBeforeUnmount(() => {
  window.clearInterval(timer)
  rainRef.value = null
})

const created = (_scene, { camera }) => {
  if (!camera) return
  camera.position.set(0, 0, 4)
  camera.lookAt(0, 0, 0)
}
</script>

<style>
.scene {
  margin-top: 10px;
  margin-bottom: 16px;
  width: 100%;
  height: 300px;
}
</style>
