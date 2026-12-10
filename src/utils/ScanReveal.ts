import * as THREE from 'three'
import {
  MeshBasicNodeMaterial,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  NodeMaterial
} from 'three/webgpu'
import type { Node } from 'three/webgpu'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js'
import {
  Discard,
  Fn,
  If,
  abs,
  attribute,
  cameraProjectionMatrix,
  dot,
  exp,
  float,
  materialEmissive,
  max,
  min,
  modelViewMatrix,
  positionLocal,
  smoothstep,
  uniform,
  uv,
  varying,
  vec3,
  vec4,
  viewportSize
} from 'three/tsl'

export interface ScanRevealOptions {
  /** Number of surface points sampled from the model, default: 48000 */
  pointCount?: number
  /** Point sprite size in CSS pixels, default: 1.6 */
  pointSize?: number
  /** Surface point color, default: 0x45d6ff */
  pointColor?: number | string | THREE.Color
  /** Wireframe edge color, default: 0x7ff0ff */
  edgeColor?: number | string | THREE.Color
  /** Wireframe opacity, default: 0.16 */
  edgeOpacity?: number
  /** Edges whose faces differ by more than this angle are kept, default: 28 */
  edgeAngle?: number
  /** Color of the glowing scan band, default: 0x35e6ff */
  scanColor?: number | string | THREE.Color
  /** Emissive strength of the scan band, default: 1.8 */
  scanGlow?: number
  /** Width multiplier of the scan band, default: 1 */
  scanWidth?: number
  /** Initial scan progress in 0..1, default: 0.5 */
  scan?: number
  /** Sweep the scan plane back and forth automatically, default: true */
  autoScan?: boolean
  /** Auto sweep speed in progress units per second, default: 0.18 */
  autoScanSpeed?: number
  /** Smoothing speed of the scan plane, default: 14 */
  smoothing?: number
  /** Show the translucent scan plane, default: true */
  showScanPlane?: boolean
  /** Opacity of the scan plane, default: 0.1 */
  scanPlaneOpacity?: number
}

function createScalarUniform(value: number) {
  return uniform(value)
}

function createColorUniform(value: THREE.Color) {
  return uniform(value)
}

type ScalarUniformNode = ReturnType<typeof createScalarUniform>
type ColorUniformNode = ReturnType<typeof createColorUniform>

interface RendererInfo {
  isWebGPURenderer?: boolean
  getPixelRatio?: () => number
  domElement?: HTMLCanvasElement
}

interface BakedMesh {
  geometry: THREE.BufferGeometry
  material: THREE.Material
  triangles: number
  name: string
}

const QUAD_CORNERS: Array<[number, number]> = [
  [-0.5, -0.5],
  [0.5, -0.5],
  [-0.5, 0.5],
  [0.5, 0.5]
]
const QUAD_UVS: Array<[number, number]> = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1]
]

const POINT_ATTENUATION = 8

function clampNumber(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high)
}

function pingPong(value: number): number {
  const wrapped = ((value % 2) + 2) % 2
  return wrapped <= 1 ? wrapped : 2 - wrapped
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function findScene(object: THREE.Object3D): THREE.Scene | null {
  let node: THREE.Object3D | null = object
  while (node) {
    if ((node as THREE.Scene).isScene) return node as THREE.Scene
    node = node.parent
  }
  return null
}

function triangleCount(geometry: THREE.BufferGeometry): number {
  if (!geometry.getAttribute('position')) return 0
  const index = geometry.getIndex()
  return index ? Math.floor(index.count / 3) : Math.floor(geometry.getAttribute('position').count / 3)
}

function createConvertedMaterial(source: THREE.Material): THREE.Material {
  if ((source as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
    const material = new MeshPhysicalNodeMaterial()
    material.copy(source as unknown as NodeMaterial)
    return material
  }

  if ((source as THREE.MeshBasicMaterial).isMeshBasicMaterial) {
    const material = new MeshBasicNodeMaterial()
    material.copy(source as unknown as NodeMaterial)
    return material
  }

  const material = new MeshStandardNodeMaterial()
  material.copy(source as unknown as NodeMaterial)
  return material
}

/**
 * A "scan reveal" effect for a loaded static model. The model is baked into a
 * solid layer that is clipped at a moving plane, a surface point cloud and a
 * wireframe edge layer that stay behind the plane, plus an optional translucent
 * scan plane. Everything is driven by one `uScanX` uniform so the three layers
 * always line up, and the scan either sweeps back and forth on its own or
 * follows `setScan()`.
 */
export default class ScanReveal extends THREE.Group {
  /** Clipped solid model meshes */
  readonly solid = new THREE.Group()
  /** Surface point cloud, visible behind the scan plane */
  readonly points: THREE.Mesh
  /** Wireframe edges, visible behind the scan plane */
  readonly edges: THREE.LineSegments
  /** Translucent plane that marks the scan position */
  readonly scanPlane: THREE.Mesh | null

  private readonly pointGeometry: THREE.BufferGeometry
  private readonly edgeGeometry: THREE.BufferGeometry
  private readonly pointMaterial: NodeMaterial
  private readonly edgeMaterial: NodeMaterial
  private readonly planeGeometry: THREE.BufferGeometry | null
  private readonly planeMaterial: NodeMaterial | null
  private readonly solidMaterials: THREE.Material[] = []
  private readonly bakedGeometries: THREE.BufferGeometry[] = []
  private readonly materialCache = new Map<THREE.Material, THREE.Material>()

  private readonly uScanX: ScalarUniformNode
  private readonly uScanColor: ColorUniformNode
  private readonly uScanColorFx: ColorUniformNode
  private readonly uPointColor: ColorUniformNode
  private readonly uEdgeColor: ColorUniformNode
  private readonly uPixelRatio: ScalarUniformNode
  private readonly uEdgeOpacity: ScalarUniformNode

  private readonly scanColor: THREE.Color
  private readonly pointColor: THREE.Color
  private readonly edgeColor: THREE.Color
  private readonly bandWidth: number
  private readonly scanGlow: number
  private readonly smoothing: number
  private readonly autoScanSpeed: number

  private readonly scanMin: number
  private readonly scanMax: number
  private readonly bounds: THREE.Box3

  private pointTotal = 0
  private requestedScan: number
  private currentScan: number
  private autoTime = 0
  private autoScanValue: boolean
  private animationId: number | null = null
  private lastTime = 0
  private isWebGPU = false
  private disposed = false

  constructor(model: THREE.Object3D, options: ScanRevealOptions = {}) {
    super()

    this.name = 'ScanReveal'

    if (typeof window !== 'undefined' && prefersReducedMotion() && options.autoScan === undefined) {
      this.autoScanValue = false
    } else {
      this.autoScanValue = options.autoScan ?? true
    }

    this.scanGlow = Math.max(0, options.scanGlow ?? 1.8)
    this.bandWidth = 22 / Math.max(0.05, options.scanWidth ?? 1)
    this.smoothing = Math.max(0.0001, options.smoothing ?? 14)
    this.autoScanSpeed = Math.max(0, options.autoScanSpeed ?? 0.18)

    this.scanColor = new THREE.Color(options.scanColor ?? 0x35e6ff)
    this.pointColor = new THREE.Color(options.pointColor ?? 0x45d6ff)
    this.edgeColor = new THREE.Color(options.edgeColor ?? 0x7ff0ff)

    const baked = this.bakeModel(model)
    this.bounds = new THREE.Box3()
    baked.meshes.forEach((mesh) => {
      mesh.geometry.computeBoundingBox()
      if (mesh.geometry.boundingBox) this.bounds.union(mesh.geometry.boundingBox)
    })
    if (this.bounds.isEmpty()) {
      this.bounds.set(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1))
    }

    const margin = Math.max(0.001, (this.bounds.max.x - this.bounds.min.x) * 0.06)
    this.scanMin = this.bounds.min.x - margin
    this.scanMax = this.bounds.max.x + margin

    const initialScan = clampNumber(options.scan ?? 0.5, 0, 1)
    this.requestedScan = initialScan
    this.currentScan = initialScan
    this.autoTime = initialScan

    this.uScanX = createScalarUniform(this.scanMin + (this.scanMax - this.scanMin) * initialScan)
    this.uScanColor = createColorUniform(this.scanColor.clone())
    this.uScanColorFx = createColorUniform(this.scanColor.clone())
    this.uPointColor = createColorUniform(this.pointColor.clone())
    this.uEdgeColor = createColorUniform(this.edgeColor.clone())
    this.uPixelRatio = createScalarUniform(1)
    this.uEdgeOpacity = createScalarUniform(clampNumber(options.edgeOpacity ?? 0.16, 0, 1))

    // One converted material per source material, shared across meshes, so the
    // model still compiles into a small number of programs on both renderers.
    baked.meshes.forEach((mesh) => {
      let material = this.materialCache.get(mesh.material)
      if (!material) {
        material = this.decorateSolidMaterial(createConvertedMaterial(mesh.material))
        this.materialCache.set(mesh.material, material)
        this.solidMaterials.push(material)
      }

      const solidMesh = new THREE.Mesh(mesh.geometry, material)
      solidMesh.name = mesh.name
      this.solid.add(solidMesh)
    })

    this.pointGeometry = this.buildPointGeometry(baked.meshes, Math.max(0, Math.round(options.pointCount ?? 48000)))
    this.pointMaterial = this.createPointMaterial(options.pointSize ?? 1.6)
    this.points = new THREE.Mesh(this.pointGeometry, this.pointMaterial)
    this.points.name = 'ScanRevealPoints'
    this.points.frustumCulled = false
    this.points.renderOrder = 2

    this.edgeGeometry = this.buildEdgeGeometry(baked.meshes, options.edgeAngle ?? 28)
    this.edgeMaterial = this.createEdgeMaterial()
    this.edges = new THREE.LineSegments(this.edgeGeometry, this.edgeMaterial)
    this.edges.name = 'ScanRevealEdges'
    this.edges.frustumCulled = false
    this.edges.renderOrder = 3

    this.add(this.solid, this.points, this.edges)

    if (options.showScanPlane ?? true) {
      this.planeGeometry = new THREE.PlaneGeometry(2, 2)
      this.planeMaterial = this.createPlaneMaterial(clampNumber(options.scanPlaneOpacity ?? 0.1, 0, 1))
      this.scanPlane = new THREE.Mesh(this.planeGeometry, this.planeMaterial)
      this.scanPlane.name = 'ScanRevealPlane'
      this.scanPlane.rotation.y = Math.PI / 2
      this.scanPlane.scale.set(
        Math.max(0.01, this.bounds.max.z - this.bounds.min.z) * 1.06,
        Math.max(0.01, this.bounds.max.y - this.bounds.min.y) * 1.06,
        1
      )
      this.scanPlane.position.set(
        this.uScanX.value,
        (this.bounds.min.y + this.bounds.max.y) / 2,
        (this.bounds.min.z + this.bounds.max.z) / 2
      )
      this.scanPlane.frustumCulled = false
      this.scanPlane.renderOrder = 1
      this.add(this.scanPlane)
    } else {
      this.planeGeometry = null
      this.planeMaterial = null
      this.scanPlane = null
    }

    this.addEventListener('added', this.handleAdded)
    this.addEventListener('removed', this.handleRemoved)
  }

  /** Requested scan progress in 0..1 */
  get scan(): number {
    return this.requestedScan
  }

  /** World-space X the scan plane is currently at */
  get scanX(): number {
    return this.uScanX.value
  }

  /** World-space X range the scan sweeps over */
  get scanRange(): { min: number; max: number } {
    return { min: this.scanMin, max: this.scanMax }
  }

  /** Whether the scan sweeps on its own */
  get autoScan(): boolean {
    return this.autoScanValue
  }

  /** Number of sampled surface points */
  get pointCount(): number {
    return this.pointTotal
  }

  /** Move the scan to a progress value in 0..1 and stop auto scanning */
  setScan(progress: number): void {
    if (this.disposed || !Number.isFinite(progress)) return

    this.requestedScan = clampNumber(progress, 0, 1)
    this.autoTime = this.requestedScan
    this.autoScanValue = false
  }

  /** Resume or pause the automatic sweep */
  setAutoScan(enabled: boolean): void {
    if (this.disposed) return

    this.autoScanValue = enabled
    if (enabled) this.autoTime = this.requestedScan
  }

  /** Advance the effect manually, the internal loop calls this per frame */
  update(deltaSeconds: number): void {
    if (this.disposed || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return

    if (this.autoScanValue) {
      this.autoTime += deltaSeconds * this.autoScanSpeed
      this.requestedScan = pingPong(this.autoTime)
    }

    const follow = 1 - Math.exp(-this.smoothing * Math.min(deltaSeconds, 0.1))
    this.currentScan += (this.requestedScan - this.currentScan) * follow

    const x = this.scanMin + (this.scanMax - this.scanMin) * this.currentScan
    this.uScanX.value = x
    if (this.scanPlane) this.scanPlane.position.x = x
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true

    this.stopLoop()
    this.removeEventListener('added', this.handleAdded)
    this.removeEventListener('removed', this.handleRemoved)

    this.bakedGeometries.forEach((geometry) => geometry.dispose())
    this.bakedGeometries.length = 0
    this.solidMaterials.forEach((material) => material.dispose())
    this.solidMaterials.length = 0
    this.materialCache.clear()

    this.pointGeometry.dispose()
    this.pointMaterial.dispose()
    this.edgeGeometry.dispose()
    this.edgeMaterial.dispose()
    this.planeGeometry?.dispose()
    this.planeMaterial?.dispose()

    this.removeFromParent()
    this.clear()
  }

  private bakeModel(model: THREE.Object3D): { meshes: BakedMesh[] } {
    model.updateMatrixWorld(true)

    const meshes: BakedMesh[] = []
    model.traverse((child) => {
      const mesh = child as THREE.Mesh
      if (!mesh.isMesh || !mesh.geometry || !mesh.geometry.getAttribute('position')) return

      const sourceMaterial = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
      if (!sourceMaterial) return

      const geometry = mesh.geometry.clone()
      geometry.applyMatrix4(mesh.matrixWorld)
      this.bakedGeometries.push(geometry)

      meshes.push({
        geometry,
        material: sourceMaterial,
        triangles: triangleCount(geometry),
        name: mesh.name || 'ScanRevealSolid'
      })
    })

    if (meshes.length === 0) {
      throw new Error('ScanReveal requires a model that contains at least one mesh with a position attribute')
    }

    return { meshes }
  }

  private decorateSolidMaterial(material: THREE.Material): THREE.Material {
    const nodeMaterial = material as THREE.Material & {
      maskNode?: unknown
      emissiveNode?: unknown
    }

    // Keep the fragments on the untouched side of the plane: the solid model
    // only exists where the scan has already passed.
    nodeMaterial.maskNode = positionLocal.x.greaterThanEqual(this.uScanX)

    if ((material as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
      // A bright band hugs the cut line, fading away from the plane.
      nodeMaterial.emissiveNode = (materialEmissive as unknown as Node<'vec3'>).add(
        this.uScanColor.mul(exp(abs(positionLocal.x.sub(this.uScanX)).mul(-this.bandWidth)).mul(this.scanGlow))
      )
    }

    return material
  }

  private buildPointGeometry(meshes: BakedMesh[], requestedCount: number): THREE.BufferGeometry {
    const totalTriangles = meshes.reduce((sum, mesh) => sum + mesh.triangles, 0)
    const samples: number[] = []

    meshes.forEach((mesh) => {
      if (mesh.triangles === 0) return

      const share = totalTriangles > 0 ? mesh.triangles / totalTriangles : 1 / meshes.length
      const count = Math.max(0, Math.round(requestedCount * share))
      if (count === 0) return

      const source = mesh.geometry.getIndex() ? mesh.geometry.toNonIndexed() : mesh.geometry
      const sampler = new MeshSurfaceSampler(new THREE.Mesh(source)).build()
      const target = new THREE.Vector3()

      for (let i = 0; i < count; i += 1) {
        sampler.sample(target)
        samples.push(target.x, target.y, target.z)
      }

      if (source !== mesh.geometry) source.dispose()
    })

    const count = samples.length / 3
    this.pointTotal = count

    const vertexCount = count * 4
    const positions = new Float32Array(vertexCount * 3)
    const uvs = new Float32Array(vertexCount * 2)
    const centers = new Float32Array(vertexCount * 3)
    const seeds = new Float32Array(vertexCount)
    const indices = new Uint32Array(count * 6)

    for (let i = 0; i < count; i += 1) {
      const seed = Math.random()

      for (let corner = 0; corner < 4; corner += 1) {
        const vertex = i * 4 + corner

        positions[vertex * 3] = QUAD_CORNERS[corner][0]
        positions[vertex * 3 + 1] = QUAD_CORNERS[corner][1]
        positions[vertex * 3 + 2] = 0

        uvs[vertex * 2] = QUAD_UVS[corner][0]
        uvs[vertex * 2 + 1] = QUAD_UVS[corner][1]

        centers[vertex * 3] = samples[i * 3]
        centers[vertex * 3 + 1] = samples[i * 3 + 1]
        centers[vertex * 3 + 2] = samples[i * 3 + 2]

        seeds[vertex] = seed
      }

      const index = i * 6
      const base = i * 4
      indices[index] = base
      indices[index + 1] = base + 1
      indices[index + 2] = base + 2
      indices[index + 3] = base + 1
      indices[index + 4] = base + 3
      indices[index + 5] = base + 2
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    geometry.setAttribute('aCenter', new THREE.BufferAttribute(centers, 3))
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
    geometry.setIndex(new THREE.BufferAttribute(indices, 1))

    return geometry
  }

  private buildEdgeGeometry(meshes: BakedMesh[], thresholdAngle: number): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []

    meshes.forEach((mesh) => {
      const edges = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle)
      if (edges.getAttribute('position')) parts.push(edges)
    })

    if (parts.length === 0) {
      const empty = new THREE.BufferGeometry()
      empty.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3))
      return empty
    }

    if (parts.length === 1) return parts[0]

    const merged = mergeGeometries(parts, false)
    if (!merged) {
      parts.slice(1).forEach((part) => part.dispose())
      return parts[0]
    }

    parts.forEach((part) => part.dispose())
    return merged
  }

  private createPointMaterial(pointSize: number): NodeMaterial {
    const material = new NodeMaterial()
    const vCenter = varying(vec3(0))
    const vSeed = varying(float(0))

    material.transparent = true
    material.depthWrite = false
    material.blending = THREE.AdditiveBlending
    material.fog = false

    material.vertexNode = Fn(() => {
      const center = attribute<'vec3'>('aCenter', 'vec3')
      const seed = attribute<'float'>('aSeed', 'float')

      vCenter.assign(center)
      vSeed.assign(seed)

      const centerView = modelViewMatrix.mul(vec4(center, 1))
      const depth = max(centerView.z.negate(), 0.1)
      const attenuation = min(float(POINT_ATTENUATION).div(depth), 1)
      const pixelSize = max(
        float(pointSize).mul(float(0.7).add(seed.mul(0.6))).mul(attenuation).mul(this.uPixelRatio),
        1
      )

      const centerClip = cameraProjectionMatrix.mul(centerView)
      const offsetX = positionLocal.x.mul(pixelSize.div(viewportSize.x.mul(0.5))).mul(centerClip.w)
      const offsetY = positionLocal.y.mul(pixelSize.div(viewportSize.y.mul(0.5))).mul(centerClip.w)

      return vec4(centerClip.x.add(offsetX), centerClip.y.add(offsetY), centerClip.z, centerClip.w)
    })()

    material.fragmentNode = Fn(() => {
      // Custom fragment nodes bypass `maskNode`, so the back-side test has to
      // live in the shader itself.
      If(vCenter.x.greaterThan(this.uScanX), () => {
        Discard()
      })

      const p = uv().sub(0.5).mul(2)
      const falloff = float(1).sub(smoothstep(0.35, 1, dot(p, p)))

      const band = exp(abs(vCenter.x.sub(this.uScanX)).mul(-this.bandWidth * 0.6))
      const brightness = float(0.55).add(vSeed.mul(0.55)).add(band.mul(this.scanGlow * 0.6))
      const color = this.uPointColor.mul(brightness).add(this.uScanColorFx.mul(band.mul(0.35)))

      return vec4(color, falloff.mul(0.85))
    })()

    return material
  }

  private createEdgeMaterial(): NodeMaterial {
    const material = new NodeMaterial()
    const vLocal = varying(vec3(0))

    material.transparent = true
    material.depthWrite = false
    material.blending = THREE.AdditiveBlending
    material.fog = false

    material.vertexNode = Fn(() => {
      vLocal.assign(positionLocal)
      return cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(positionLocal, 1))
    })()

    material.fragmentNode = Fn(() => {
      If(vLocal.x.greaterThan(this.uScanX), () => {
        Discard()
      })

      const band = exp(abs(vLocal.x.sub(this.uScanX)).mul(-this.bandWidth * 0.8))
      const alpha = this.uEdgeOpacity.mul(float(0.45).add(band.mul(2.2))).min(1)
      const color = this.uEdgeColor.mul(float(0.75).add(band.mul(this.scanGlow)))

      return vec4(color, alpha)
    })()

    return material
  }

  private createPlaneMaterial(opacity: number): NodeMaterial {
    const material = new NodeMaterial()
    const uOpacity = createScalarUniform(opacity)

    material.transparent = true
    material.depthWrite = false
    material.blending = THREE.AdditiveBlending
    material.side = THREE.DoubleSide
    material.fog = false

    material.fragmentNode = Fn(() => {
      const p = uv().mul(2).sub(1)
      const edgeX = float(1).sub(smoothstep(0.82, 1, abs(p.x)))
      const edgeY = float(1).sub(smoothstep(0.9, 1, abs(p.y)))
      const gradient = float(1).sub(abs(p.x).mul(0.35))
      const alpha = edgeX.mul(edgeY).mul(gradient).mul(uOpacity)

      return vec4(this.uScanColorFx, alpha)
    })()

    return material
  }

  private writeUniformColors(): void {
    this.writeColor(this.uPointColor.value, this.pointColor)
    this.writeColor(this.uEdgeColor.value, this.edgeColor)
    // `uScanColor` feeds the built-in solid material, which already handles
    // color space, so only the custom-shader copy is pre-corrected.
    this.writeColor(this.uScanColorFx.value, this.scanColor)
  }

  private writeColor(target: THREE.Color, color: THREE.Color): void {
    if (this.isWebGPU) {
      target.setRGB(
        Math.pow(color.r, 2.2) * 0.86,
        Math.pow(color.g, 2.2) * 0.86,
        Math.pow(color.b, 2.2) * 0.86
      )
    } else {
      target.copy(color)
    }
  }

  private handleAdded = (): void => {
    const renderer = findScene(this)?.userData?.renderer as RendererInfo | undefined

    this.isWebGPU = renderer?.isWebGPURenderer === true
    this.uPixelRatio.value = renderer?.getPixelRatio?.() ?? 1
    // The solid layer is a built-in node material and handles color space on
    // its own; only the custom point/edge/plane colors need correcting.
    this.writeUniformColors()

    this.startLoop()
  }

  private handleRemoved = (): void => {
    this.stopLoop()
  }

  private startLoop(): void {
    if (this.disposed || this.animationId !== null) return

    this.lastTime = performance.now()
    this.animationId = requestAnimationFrame(this.tick)
  }

  private stopLoop(): void {
    if (this.animationId === null) return

    cancelAnimationFrame(this.animationId)
    this.animationId = null
  }

  private tick = (): void => {
    this.animationId = null
    if (this.disposed) return

    const now = performance.now()
    const delta = this.lastTime > 0 ? Math.min((now - this.lastTime) / 1000, 0.1) : 1 / 60
    this.lastTime = now
    this.update(delta)

    if (!this.disposed && this.parent) {
      this.animationId = requestAnimationFrame(this.tick)
    }
  }
}
