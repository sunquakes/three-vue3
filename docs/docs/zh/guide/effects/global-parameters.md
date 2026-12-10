---
lang: zh-CN
title: 全局参数总线
---

::: tip 类型
类，并带有进程级的 `globalParameterBus` 实例。
:::

`SkyDome`、`Water`、`WaterPool` 与 `HeightFog` 共用同一个太阳。无需给每个组件传入 `sunDirection`，只需在全局参数总线上设置一次。效果组件订阅该键并响应变化，因此一次更新就能同时驱动天空穹顶、水面、水池反射与雾效。

## 用法

<ParameterBusDemo />

::: details 点击我查看代码

```vue
<template>
  <div>
    <tv-scene class="scene" @created="created"></tv-scene>
    <label class="control">
      太阳高度角
      <input v-model.number="elevation" type="range" min="-5" max="70" step="1" />
    </label>
  </div>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import * as THREE from 'three'
import { SkyDome, globalParameterBus } from 'three-vue3'

const elevation = ref(18)

let dome: SkyDome | undefined

const sunDirection = (degrees: number) => {
  const phi = THREE.MathUtils.degToRad(degrees)
  return new THREE.Vector3(Math.cos(phi), Math.sin(phi), 0.6).normalize()
}

const created = (scene, { camera }) => {
  camera.position.set(0, 2, 8)

  // 未传入 sunDirection，穹顶会跟随全局参数总线。
  dome = new SkyDome({ radius: 60 })
  scene.add(dome)

  globalParameterBus.set('sunDirection', sunDirection(elevation.value))
}

watch(elevation, (value) => {
  globalParameterBus.set('sunDirection', sunDirection(value))
})

onBeforeUnmount(() => {
  dome?.dispose()
  globalParameterBus.reset()
})
</script>

<style>
.scene {
  margin-top: 10px;
  width: 100%;
  height: 300px;
}

.control {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  font-size: 14px;
}
</style>
```

:::

## 参数

| 名称         | 类型          | 默认值                          | 描述                 |
| ------------ | ------------- | ------------------------------- | -------------------- |
| sunDirection | THREE.Vector3 | 归一化后的 `(-0.78, 0.2, -0.6)` | 天空共享的太阳方向。 |

## 方法

| 名称      | 参数                                                 | 描述                       |
| --------- | ---------------------------------------------------- | -------------------------- |
| get       | `<K>(key: K) => GlobalParameters[K]`                 | 返回当前值。               |
| set       | `<K>(key: K, value: GlobalParameters[K]) => void`    | 写入值并通知订阅者。       |
| subscribe | `<K>(key: K, listener: (value) => void) => () => void` | 订阅变化，返回取消订阅函数。 |
| reset     | `() => void`                                         | 恢复默认值。               |

## 使用方

- [渐变天空穹顶](../sky-dome) - 日轮位置
- [海洋水面](./water) - 太阳高光
- [互动水池](./water-pool) - 反射与折射光
- [高度雾](./height-fog) - 方向散射

## 说明

- 参数总线是进程级的，页面上的每个 `tv-scene` 都使用同一个太阳，按页面或应用设置一次即可。
- 效果在创建时读取当前值并持续订阅，因此可以随时改变太阳方向。

## 自定义实例

```ts
import { ParameterBus } from 'three-vue3'

const bus = new ParameterBus()
const unsubscribe = bus.subscribe('sunDirection', (direction) => {
  console.log(direction)
})
```
