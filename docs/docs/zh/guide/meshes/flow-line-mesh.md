---
lang: zh-CN
title: 流动线网格
---

::: tip type
Class
:::

## 默认用法

<FlowLineMesh />

::: details 点击查看代码

```vue
<template>
  <tv-scene class="flow-line" @created="created"></tv-scene>
</template>

<script lang="ts" setup>
import { FlowLineMesh, AxisType } from 'three-vue3'
import * as THREE from 'three'

const points = [
  new THREE.Vector3(-2, 0, 0),
  new THREE.Vector3(-1.5, 0.3, 0),
  new THREE.Vector3(-1, 0.5, 0),
  new THREE.Vector3(-0.5, 0.6, 0),
  new THREE.Vector3(0, 0.6, 0),
  new THREE.Vector3(0.5, 0.6, 0),
  new THREE.Vector3(1, 0.5, 0),
  new THREE.Vector3(1.5, 0.3, 0),
  new THREE.Vector3(2, 0, 0)
]
const mesh = new FlowLineMesh({ 
  points,
  width: 0.3,
  axis: AxisType.Z,
  textureRepeat: 8,
  speed: 16,
  color: [0.0, 1.0, 1.0, 1]
})
const created = (scene, { camera }) => {
  camera.position.set(0, 0, 3)
  camera.lookAt(0, 0, 0)

  // 添加网格到场景
  scene.add(mesh)
}
</script>

<style>
.flow-line {
  margin-top: 10px;
  width: 100%;
  height: 300px;
}
</style>
```

:::

## 自定义选项

<FlowLineMeshOptions />

::: details 点击查看代码

```vue
<template>
  <tv-scene class="flow-line" @created="created"></tv-scene>
</template>

<script lang="ts" setup>
import { FlowLineMesh } from 'three-vue3'
import * as THREE from 'three'

const points = [
  new THREE.Vector3(-2, 0, 0),
  new THREE.Vector3(2, 0, 0)
]
const mesh = new FlowLineMesh({
  points,
  color: [0.0, 1.0, 1.0, 1],
  speed: 16,
  width: 0.4,
  axis: AxisType.Z,
  textureRepeat: 10
})
const created = (scene, { camera }) => {
  camera.position.set(0, 0, 3)
  camera.lookAt(0, 0, 0)

  // 添加网格到场景
  scene.add(mesh)
}
</script>

<style>
.flow-line {
  margin-top: 10px;
  width: 100%;
  height: 300px;
}
</style>
```

:::

## 构造函数参数

| 参数    | 属性   | 类型                | 默认值                                       | 描述                                                                            |
| ------- | ------ | ------------------- | -------------------------------------------- | ------------------------------------------------------------------------------- |
| options | points | THREE.Vector3[]     | `[-1,0,0], [0,0.5,0], [1,0,0]`              | `可选` 定义线路径的所有 3D 坐标点数组。                                         |
|         | color  | [number, number, number, number] | [0.6, 0.96, 0.98, 1] | `可选` 流动线的颜色（RGBA）。                                                   |
|         | speed  | number              | 1                                            | `可选` 流动动画的速度。                                                         |
|         | width  | number              | 0.05                                         | `可选` 线的宽度。                                                               |
|         | axis   | AxisType            | AxisType.Z                                   | `可选` 线的朝向轴。`X`、`Y` 或 `Z`。                                            |
|         | textureRepeat | number        | 20                                           | `可选` 箭头纹理沿线的重复次数。                                                 |

## 方法

| 方法     | 参数                                                                  | 返回值  | 描述                                                                                                                                                                                                                |
| -------- | --------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| setColor | `color: [number, number, number, number?]`, `arrowColor?: [number, number, number]`, `duration?: number` | `this`  | 运行时重新着色，无需重建几何体或材质。省略 alpha 时保留原值，`arrowColor` 默认取线条 RGB，WebGPU 的 sRGB 预校正由内部在两种后端上统一处理。`duration`（秒，默认 `0`）会从当前颜色缓动到新颜色；补间由网格自身的帧循环驱动，可被下一次调用打断。 |

```ts
// 保留当前 alpha，箭头跟随线条颜色
mesh.setColor([1, 0, 0, 0.85])

// 0.6 秒内渐变到绿色
mesh.setColor([0, 1, 0, 0.85], [0, 1, 0], 0.6)
```
