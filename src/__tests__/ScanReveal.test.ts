import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import ScanReveal from '../utils/ScanReveal'
import { installFakeRaf } from './helpers/fakeRaf'

function createModel(): { model: THREE.Group; material: THREE.MeshStandardMaterial } {
  const model = new THREE.Group()
  const material = new THREE.MeshStandardMaterial({ color: 0xff0000 })
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 1), material)
  mesh.name = 'body'
  model.add(mesh)
  return { model, material }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('ScanReveal', () => {
  it('builds the solid, point, edge and plane layers with the defaults', () => {
    const { model } = createModel()
    const scan = new ScanReveal(model)

    expect(scan.scan).toBe(0.5)
    expect(scan.autoScan).toBe(true)
    expect(scan.pointCount).toBeGreaterThan(0)
    expect(scan.solid.children.length).toBe(1)
    expect(scan.children).toContain(scan.solid)
    expect(scan.children).toContain(scan.points)
    expect(scan.children).toContain(scan.edges)
    expect(scan.scanPlane).not.toBeNull()
    expect(scan.children).toContain(scan.scanPlane)

    scan.dispose()
  })

  it('samples quad billboards for the point cloud', () => {
    const { model } = createModel()
    const scan = new ScanReveal(model, { pointCount: 500 })

    const geometry = scan.points.geometry
    expect(geometry.getAttribute('position').count).toBe(scan.pointCount * 4)
    expect(geometry.getAttribute('aCenter').count).toBe(scan.pointCount * 4)
    expect(geometry.getIndex()?.count).toBe(scan.pointCount * 6)

    scan.dispose()
  })

  it('converts the model materials into clipped node materials', () => {
    const { model, material } = createModel()
    const scan = new ScanReveal(model)

    const solid = scan.solid.children[0] as THREE.Mesh
    const converted = solid.material as THREE.Material & {
      isNodeMaterial?: boolean
      maskNode?: unknown
      emissiveNode?: unknown
    }

    expect(converted).not.toBe(material)
    expect(converted.isNodeMaterial).toBe(true)
    expect(converted.maskNode).toBeDefined()
    expect(converted.emissiveNode).toBeDefined()

    scan.dispose()
  })

  it('clamps setScan and stops the automatic sweep', () => {
    const { model } = createModel()
    const scan = new ScanReveal(model)

    scan.setScan(2)
    expect(scan.scan).toBe(1)
    expect(scan.autoScan).toBe(false)

    scan.setScan(-1)
    expect(scan.scan).toBe(0)

    scan.setAutoScan(true)
    expect(scan.autoScan).toBe(true)

    scan.dispose()
  })

  it('moves the scan plane and the shared uniform with update', () => {
    const { model } = createModel()
    const scan = new ScanReveal(model, { smoothing: 1000 })

    scan.setScan(1)
    for (let i = 0; i < 20; i += 1) scan.update(0.05)

    const { min, max } = scan.scanRange
    expect(scan.scanX).toBeGreaterThan(min)
    expect(scan.scanX).toBeLessThanOrEqual(max)
    expect(scan.scanX).toBeCloseTo(max, 1)
    expect(scan.scanPlane?.position.x).toBeCloseTo(scan.scanX, 5)

    scan.dispose()
  })

  it('pre-corrects custom shader colors and reads the pixel ratio on WebGPU', () => {
    const raf = installFakeRaf()
    const { model } = createModel()
    const scan = new ScanReveal(model, { pointColor: 0x45d6ff })
    const scene = new THREE.Scene()
    scene.userData.renderer = { isWebGPURenderer: true, getPixelRatio: () => 2 }

    scene.add(scan)

    const internal = scan as unknown as {
      uPointColor: { value: THREE.Color }
      uPixelRatio: { value: number }
    }
    const source = new THREE.Color(0x45d6ff)
    expect(internal.uPixelRatio.value).toBe(2)
    expect(internal.uPointColor.value.r).toBeCloseTo(Math.pow(source.r, 2.2) * 0.86, 4)
    expect(raf.pending.size).toBe(1)

    scene.remove(scan)
    expect(raf.pending.size).toBe(0)

    scan.dispose()
  })

  it('disposes its own resources without touching the source model', () => {
    const { model, material } = createModel()
    const scan = new ScanReveal(model)
    const pointDispose = vi.spyOn(scan.points.geometry, 'dispose')
    const edgeDispose = vi.spyOn(scan.edges.geometry, 'dispose')

    scan.dispose()
    scan.dispose()

    expect(pointDispose).toHaveBeenCalledTimes(1)
    expect(edgeDispose).toHaveBeenCalledTimes(1)
    expect(scan.children.length).toBe(0)
    expect((model.children[0] as THREE.Mesh).material).toBe(material)
  })

  it('rejects a model without meshes', () => {
    expect(() => new ScanReveal(new THREE.Group())).toThrow(/at least one mesh/)
  })
})
