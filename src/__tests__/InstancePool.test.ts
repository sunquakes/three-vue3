import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import InstancePool from '../utils/InstancePool'
import type { Instance } from '../utils/InstancePool'

function makeTemplate(marker: string) {
  const group = new THREE.Group()
  group.name = marker
  group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()))
  return group
}

function requireInstance(instance: Instance | null): Instance {
  if (!instance) throw new Error('expected the pool to return an instance')
  return instance
}

function active(pool: InstancePool, id: string): Instance {
  const instance = pool.get(id)
  if (!instance) throw new Error(`expected "${id}" to be active`)
  return instance
}

describe('InstancePool', () => {
  it('clones a template into the parent and keeps the template detached', () => {
    const scene = new THREE.Scene()
    const pool = new InstancePool(scene)
    const template = makeTemplate('source')
    pool.addTemplate('k', template)

    const instance = requireInstance(pool.acquire('a', 'k'))

    expect(instance.object).not.toBe(template)
    expect(instance.object.parent).toBe(scene)
    expect(instance.source).toBe(template)
    expect(template.parent).toBeNull()
    expect(instance.object.visible).toBe(true)

    const cloneMesh = instance.object.children[0] as THREE.Mesh
    const sourceMesh = template.children[0] as THREE.Mesh
    expect(cloneMesh.geometry).toBe(sourceMesh.geometry)
    expect(cloneMesh.material).toBe(sourceMesh.material)
  })

  it('returns the active instance for an id and picks templates round-robin', () => {
    const pool = new InstancePool(new THREE.Scene())
    const first = makeTemplate('first')
    const second = makeTemplate('second')
    pool.addTemplate('k', first)
    pool.addTemplate('k', second)

    const a = requireInstance(pool.acquire('a', 'k'))
    const b = requireInstance(pool.acquire('b', 'k'))
    const c = requireInstance(pool.acquire('c', 'k'))

    expect(a.source).toBe(first)
    expect(b.source).toBe(second)
    expect(c.source).toBe(first)
    expect(pool.acquire('a', 'k')).toBe(a)
    expect(pool.size).toBe(3)
  })

  it('returns null when no template is registered for the key', () => {
    const pool = new InstancePool(new THREE.Scene())

    expect(pool.hasTemplate('missing')).toBe(false)
    expect(pool.templateCount('missing')).toBe(0)
    expect(pool.acquire('a', 'missing')).toBeNull()
  })

  it('reuses released instances instead of cloning again', () => {
    const scene = new THREE.Scene()
    const pool = new InstancePool(scene)
    pool.addTemplate('k', makeTemplate('source'))

    const first = requireInstance(pool.acquire('a', 'k'))
    pool.release('a')

    expect(first.object.visible).toBe(false)
    expect(pool.size).toBe(0)
    expect(scene.children).toHaveLength(1)

    const second = requireInstance(pool.acquire('b', 'k'))

    expect(second).toBe(first)
    expect(second.object.visible).toBe(true)
    expect(scene.children).toHaveLength(1)
  })

  it('releases every active id that is missing from a keep set', () => {
    const pool = new InstancePool(new THREE.Scene())
    pool.addTemplate('k', makeTemplate('source'))
    const a = requireInstance(pool.acquire('a', 'k'))
    const b = requireInstance(pool.acquire('b', 'k'))

    pool.releaseMissing(['a'])

    expect(pool.size).toBe(1)
    expect(a.object.visible).toBe(true)
    expect(b.object.visible).toBe(false)
    expect(pool.get('b')).toBeUndefined()
  })

  it('applies position, yaw and scale from a state sample by default', () => {
    const pool = new InstancePool(new THREE.Scene())
    pool.addTemplate('k', makeTemplate('source'))

    pool.sync([
      { id: 'array', template: 'k', position: [1, 2, 3], yaw: Math.PI / 2, scale: 2 },
      { id: 'vector', template: 'k', position: new THREE.Vector3(4, 5, 6) }
    ])

    const array = active(pool, 'array').object
    expect(array.position.toArray()).toEqual([1, 2, 3])
    expect(array.rotation.y).toBeCloseTo(Math.PI / 2)
    expect(array.rotation.x).toBe(0)
    expect(array.scale.x).toBe(2)

    const vector = active(pool, 'vector').object
    expect(vector.position.toArray()).toEqual([4, 5, 6])
    expect(vector.rotation.y).toBe(0)
    expect(vector.scale.x).toBe(1)
  })

  it('recycles invisible states and releases entities that vanished from the list', () => {
    const scene = new THREE.Scene()
    const pool = new InstancePool(scene)
    pool.addTemplate('k', makeTemplate('source'))
    pool.sync([
      { id: 'a', template: 'k', position: [0, 0, 0] },
      { id: 'b', template: 'k', position: [1, 0, 0] }
    ])
    const a = active(pool, 'a').object
    const b = active(pool, 'b').object

    pool.sync([
      { id: 'a', template: 'k', position: [0, 0, 0], visible: false },
      { id: 'b', template: 'k', position: [2, 0, 0] }
    ])

    expect(a.visible).toBe(false)
    expect(pool.size).toBe(1)
    expect(b.visible).toBe(true)
    expect(b.position.x).toBe(2)

    // A recycled id becomes visible again and reuses its hidden clone.
    pool.sync([
      { id: 'b', template: 'k', position: [2, 0, 0] },
      { id: 'a', template: 'k', position: [3, 0, 0] }
    ])
    expect(pool.get('a')?.object).toBe(a)
    expect(a.visible).toBe(true)
    expect(scene.children).toHaveLength(2)
  })

  it('lets a custom transform replace the default placement', () => {
    const pool = new InstancePool(new THREE.Scene())
    pool.addTemplate('k', makeTemplate('source'))
    const apply = vi.fn((object: THREE.Object3D, source: THREE.Object3D) => {
      object.position.set(0, 10, 0)
      object.userData.from = source.name
    })

    pool.sync([{ id: 'a', template: 'k', position: [5, 5, 5], yaw: 1 }], apply)

    expect(apply).toHaveBeenCalledTimes(1)
    const object = active(pool, 'a').object
    expect(object.position.toArray()).toEqual([0, 10, 0])
    expect(object.rotation.y).toBe(0)
    expect(object.userData.from).toBe('source')
  })

  it('re-keys an active id when its template changes', () => {
    const pool = new InstancePool(new THREE.Scene())
    const firstTemplate = makeTemplate('first')
    const secondTemplate = makeTemplate('second')
    pool.addTemplate('first', firstTemplate)
    pool.addTemplate('second', secondTemplate)

    pool.sync([{ id: 'a', template: 'first', position: [0, 0, 0] }])
    const first = active(pool, 'a')

    pool.sync([{ id: 'a', template: 'second', position: [0, 0, 0] }])
    const second = active(pool, 'a')

    expect(second.source).toBe(secondTemplate)
    expect(second.object).not.toBe(first.object)
    expect(first.object.visible).toBe(false)
    expect(pool.size).toBe(1)
  })

  it('clears active instances without detaching them', () => {
    const scene = new THREE.Scene()
    const pool = new InstancePool(scene)
    pool.addTemplate('k', makeTemplate('source'))
    const instance = requireInstance(pool.acquire('a', 'k'))

    pool.clear()

    expect(pool.size).toBe(0)
    expect(instance.object.visible).toBe(false)
    expect(scene.children).toHaveLength(1)
  })

  it('disposes templates through the configured disposer and detaches clones', () => {
    const scene = new THREE.Scene()
    const disposed: string[] = []
    const pool = new InstancePool(scene, {
      disposeTemplate: (template) => disposed.push(template.name)
    })
    pool.addTemplate('k', makeTemplate('first'))
    pool.addTemplate('k', makeTemplate('second'))
    pool.acquire('a', 'k')
    pool.acquire('b', 'k')
    pool.release('b')
    pool.acquire('c', 'k')

    expect(scene.children).toHaveLength(2)

    pool.dispose()

    expect(disposed).toEqual(['first', 'second'])
    expect(scene.children).toHaveLength(0)
    expect(pool.acquire('a', 'k')).toBeNull()

    // Disposing twice must not call the disposer again.
    pool.dispose()
    expect(disposed).toEqual(['first', 'second'])
  })

  it('disposes template geometry with the default disposer', () => {
    const pool = new InstancePool(new THREE.Scene())
    const template = makeTemplate('source')
    const mesh = template.children[0] as THREE.Mesh
    const dispose = vi.spyOn(mesh.geometry, 'dispose')
    pool.addTemplate('k', template)
    pool.acquire('a', 'k')

    pool.dispose()

    expect(dispose).toHaveBeenCalledTimes(1)
  })
})
