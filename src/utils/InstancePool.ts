import * as THREE from 'three'
import { disposeModel } from './ModelLoader'

/**
 * A single state sample that drives one pooled instance.
 * The pool only knows about identity, template key and transform, so the same
 * tool works for cars, people, props or any other repeated entity.
 */
export interface InstanceState {
  /** Stable identity of the logical entity, reused across frames. */
  id: string
  /** Template key that decides which pooled model this entity renders with. */
  template: string
  /** World position of the instance. */
  position: THREE.Vector3 | [number, number, number]
  /** Horizontal rotation in radians, applied as `rotation.set(0, yaw, 0)`. */
  yaw?: number
  /** Uniform scale. Omitted values leave the instance scale untouched. */
  scale?: number
  /** Set to `false` to release the instance back to the pool. */
  visible?: boolean
}

/** A pooled clone borrowed from the pool. */
export interface Instance {
  /** The clone attached to the pool parent. Reused while the id stays active. */
  object: THREE.Object3D
  /** Template key the clone was created from. */
  template: string
  /** Source template object. Attach per-template metadata to `userData`. */
  source: THREE.Object3D
}

/**
 * Applies a custom transform to an instance. When passed to
 * {@link InstancePool.sync} it replaces the default position / yaw / scale
 * handling, which is useful for domain rules such as ground snapping.
 */
export type InstanceTransform = (
  object: THREE.Object3D,
  source: THREE.Object3D,
  state: InstanceState
) => void

export interface InstancePoolOptions {
  /** Releases a template on {@link InstancePool.dispose}. Defaults to `disposeModel`. */
  disposeTemplate?: (template: THREE.Object3D) => void
}

/**
 * Template-based instance pool with per-frame state sync.
 *
 * Register one or more templates per key, borrow a clone with `acquire`, and
 * drive the whole set from an external state list with `sync`. Released clones
 * are hidden and kept for reuse, so steady-state traffic does not allocate.
 * Clones share geometry and materials with their template; only templates are
 * disposed.
 */
export default class InstancePool {
  private parent: THREE.Object3D
  private templates = new Map<string, THREE.Object3D[]>()
  private cursor = new Map<string, number>()
  private active = new Map<string, Instance>()
  private idle = new Map<string, Instance[]>()
  private disposeTemplate: (template: THREE.Object3D) => void
  private disposed = false

  constructor(parent: THREE.Object3D, options: InstancePoolOptions = {}) {
    this.parent = parent
    this.disposeTemplate = options.disposeTemplate ?? disposeModel
  }

  /** Register a template under `key`. Templates stay detached from the parent. */
  addTemplate(key: string, template: THREE.Object3D): void {
    if (this.disposed) return
    const list = this.templates.get(key)
    if (list) list.push(template)
    else this.templates.set(key, [template])
  }

  /** Number of templates registered under `key`. */
  templateCount(key: string): number {
    return this.templates.get(key)?.length ?? 0
  }

  /** Whether `key` has at least one template. */
  hasTemplate(key: string): boolean {
    return this.templateCount(key) > 0
  }

  /** Number of instances currently in use. */
  get size(): number {
    return this.active.size
  }

  /** Return the active instance of `id`, if any. */
  get(id: string): Instance | undefined {
    return this.active.get(id)
  }

  /**
   * Borrow an instance for `id`.
   *
   * The existing instance is returned when the id is already active with the
   * same key; an idle clone is reused when available; otherwise a template is
   * cloned round-robin per key. Returns `null` when no template is registered.
   */
  acquire(id: string, key: string): Instance | null {
    if (this.disposed) return null

    const existing = this.active.get(id)
    if (existing) {
      if (existing.template === key) return existing
      this.release(id)
    }

    const templates = this.templates.get(key)
    if (!templates || templates.length === 0) return null

    const pooled = this.idle.get(key)
    let instance: Instance
    if (pooled && pooled.length > 0) {
      instance = pooled.pop() as Instance
      instance.object.visible = true
    } else {
      const index = (this.cursor.get(key) ?? 0) % templates.length
      this.cursor.set(key, index + 1)
      const source = templates[index]
      const object = source.clone(true)
      this.parent.add(object)
      instance = { object, template: key, source }
    }
    this.active.set(id, instance)
    return instance
  }

  /** Release `id` back to the pool. The clone is hidden but kept for reuse. */
  release(id: string): void {
    const instance = this.active.get(id)
    if (!instance) return
    this.active.delete(id)
    instance.object.visible = false
    const pooled = this.idle.get(instance.template)
    if (pooled) pooled.push(instance)
    else this.idle.set(instance.template, [instance])
  }

  /** Release every active instance whose id is not present in `ids`. */
  releaseMissing(ids: Iterable<string>): void {
    const keep = ids instanceof Set ? ids : new Set(ids)
    for (const id of [...this.active.keys()]) {
      if (!keep.has(id)) this.release(id)
    }
  }

  /** Release all active instances. */
  clear(): void {
    for (const id of [...this.active.keys()]) this.release(id)
  }

  /**
   * Drive the pool from a state list in one pass: recycle states flagged
   * `visible: false`, acquire or reuse instances, apply the transform, then
   * release entities that disappeared from `states`.
   *
   * Without `apply` the default transform writes `position` and, when present,
   * `yaw` (`rotation.set(0, yaw, 0)`) and `scale` (`scale.setScalar`).
   */
  sync(states: Iterable<InstanceState>, apply?: InstanceTransform): void {
    if (this.disposed) return
    const seen = new Set<string>()
    for (const state of states) {
      if (state.visible === false) {
        this.release(state.id)
        continue
      }
      const instance = this.acquire(state.id, state.template)
      if (!instance) continue
      seen.add(state.id)
      if (apply) apply(instance.object, instance.source, state)
      else this.applyDefaults(instance.object, state)
    }
    this.releaseMissing(seen)
  }

  private applyDefaults(object: THREE.Object3D, state: InstanceState) {
    const { position } = state
    if (Array.isArray(position)) object.position.set(position[0], position[1], position[2])
    else object.position.copy(position)
    if (state.yaw !== undefined) object.rotation.set(0, state.yaw, 0)
    if (state.scale !== undefined) object.scale.setScalar(state.scale)
  }

  /**
   * Drop every instance and template. Active and idle clones are detached from
   * the parent and templates are released through the configured disposer.
   */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const instance of this.active.values()) this.parent.remove(instance.object)
    this.active.clear()
    for (const pooled of this.idle.values()) {
      for (const instance of pooled) this.parent.remove(instance.object)
    }
    this.idle.clear()
    for (const list of this.templates.values()) {
      for (const template of list) this.disposeTemplate(template)
    }
    this.templates.clear()
    this.cursor.clear()
  }
}
