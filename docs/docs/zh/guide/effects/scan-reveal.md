---
lang: zh-CN
title: 扫描揭示
---

::: tip 类型
类
:::

`ScanReveal` 把已加载的静态模型变成科幻风格的扫描揭示效果。模型会被烘焙成实体层，在移动的扫描平面处被裁剪；平面后方保留表面点云和线框边缘层，另有一个可选的半透明扫描平面标示当前位置。

三层共用同一个 `uScanX` uniform，实体、点云和线框始终与扫描平面对齐。扫描可以自动往返，也可以由 `setScan()` 跟随指针；`prefers-reduced-motion` 开启时会暂停自动扫描。

## 默认用法

<ScanRevealDemo />

::: details 点击我查看代码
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

## 参数

| 名称             | 类型                     | 默认值     | 描述                                              |
| ---------------- | ------------------------ | ---------- | ------------------------------------------------- |
| pointCount       | number                   | `48000`    | `可选` 从模型表面采样的点数。                     |
| pointSize        | number                   | `1.6`      | `可选` 点精灵的尺寸（CSS 像素）。                 |
| pointColor       | ColorRepresentation      | `0x45d6ff` | `可选` 表面点云颜色。                             |
| edgeColor        | ColorRepresentation      | `0x7ff0ff` | `可选` 线框边缘颜色。                             |
| edgeOpacity      | number                   | `0.16`     | `可选` 线框透明度。                               |
| edgeAngle        | number                   | `28`       | `可选` 相邻面夹角大于该值的边会被保留。           |
| scanColor        | ColorRepresentation      | `0x35e6ff` | `可选` 扫描光带的颜色。                           |
| scanGlow         | number                   | `1.8`      | `可选` 扫描光带的自发光强度。                     |
| scanWidth        | number                   | `1`        | `可选` 扫描光带的宽度倍数。                       |
| scan             | number                   | `0.5`      | `可选` 初始扫描进度，范围 `0..1`。                |
| autoScan         | boolean                  | `true`     | `可选` 扫描平面是否自动往返。                     |
| autoScanSpeed    | number                   | `0.18`     | `可选` 自动扫描速度（每秒进度）。                 |
| smoothing        | number                   | `14`       | `可选` 扫描平面的平滑速度。                       |
| showScanPlane    | boolean                  | `true`     | `可选` 是否显示半透明扫描平面。                   |
| scanPlaneOpacity | number                   | `0.1`      | `可选` 扫描平面透明度。                           |

## 属性

| 名称      | 类型                     | 描述                             |
| --------- | ------------------------ | -------------------------------- |
| solid     | `THREE.Group`            | 被裁剪的实体模型网格。           |
| points    | `THREE.Mesh`             | 扫描平面后方的表面点云。         |
| edges     | `THREE.LineSegments`     | 扫描平面后方的线框边缘。         |
| scanPlane | `THREE.Mesh \| null`     | 标示扫描位置的半透明平面。       |

## 方法

| 方法        | 参数               | 返回值  | 描述                                                       |
| ----------- | ------------------ | ------- | ---------------------------------------------------------- |
| setScan     | `progress: number` | `void`  | 把扫描移动到 `0..1` 的进度并停止自动扫描。                 |
| setAutoScan | `enabled: boolean` | `void`  | 恢复或暂停自动扫描。                                       |
| update      | `deltaSeconds: number` | `void` | 手动推进效果；内部循环会在每帧调用。                       |
| dispose     | —                  | `void`  | 释放所有烘焙几何体、材质和纹理。                           |

## 类用法

```ts
import { ScanReveal } from 'three-vue3'

// 模型加载完成、世界矩阵更新之后再创建。
const effect = new ScanReveal(model, {
  pointCount: 52000,
  scanGlow: 2.1
})
scene.add(effect)

// 用指针驱动扫描，再交还给自动扫描。
effect.setScan(0.35)
effect.setAutoScan(true)
```

::: tip
`ScanReveal` 会把源模型烘焙成自己的几何体和节点材质，因此请传入已完全加载的静态 `Object3D`。场景销毁时调用 `dispose()`，实体、点云、线框和扫描平面会一并释放。
:::
