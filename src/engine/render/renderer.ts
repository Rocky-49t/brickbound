import * as THREE from 'three'
import { tile } from '../../content/blocks'
import { paintTiles, TS } from '../../content/textures'
import { CS, GROUND, NCHUNK, WX, WZ, chunkPos } from '../world'
import * as S from './shaders'

export interface Quality {
  clouds: 0 | 1 | 2
  shadows: 0 | 1 | 3 | 4
  sway: boolean
  bloom: boolean
  ssao: boolean
  aa: 'off' | 'fxaa' | 'msaa'
  viewDistance: number // blocks
  scale: number
  brightness: number
}
export const PRESETS: Record<'low' | 'medium' | 'high' | 'ultra', Quality> = {
  low: { clouds: 1, shadows: 0, sway: false, bloom: false, ssao: false, aa: 'off', viewDistance: 192, scale: 0.85, brightness: 0.5 },
  medium: { clouds: 1, shadows: 1, sway: true, bloom: true, ssao: false, aa: 'fxaa', viewDistance: 256, scale: 1, brightness: 0.5 },
  high: { clouds: 2, shadows: 3, sway: true, bloom: true, ssao: true, aa: 'fxaa', viewDistance: 384, scale: 1, brightness: 0.5 },
  ultra: { clouds: 2, shadows: 4, sway: true, bloom: true, ssao: true, aa: 'msaa', viewDistance: 512, scale: 1, brightness: 0.5 },
}
export type Weather = 'clear' | 'rain' | 'snow'

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const col = (h: number) => { const c = new THREE.Color(h); return v3(c.r, c.g, c.b) }
interface ChunkView { mesh: THREE.Group; solid?: THREE.Mesh; cut?: THREE.Mesh; blend?: THREE.Mesh; center: THREE.Vector3; min: number; max: number }

let sharedIndex: THREE.BufferAttribute | null = null
function quadIndex(quads: number) {
  if (!sharedIndex || sharedIndex.count < quads * 6) {
    const n = Math.max(quads, sharedIndex ? (sharedIndex.count / 6) * 2 : 16384), a = new Uint32Array(n * 6)
    for (let q = 0; q < n; q++) a.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6)
    sharedIndex = new THREE.BufferAttribute(a, 1)
  }
  return sharedIndex
}
export function quadGeometry(data: Uint32Array) {
  const g = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(data, 2)
  g.setAttribute('data', at)
  g.setIndex(quadIndex(data.length / 8))
  g.setDrawRange(0, (data.length / 8) * 6)
  g.boundingSphere = new THREE.Sphere(v3(16, 16, 16), 30)
  return g
}

export class Renderer {
  gl: THREE.WebGLRenderer
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(75, 1, 0.08, 1400)
  q: Quality = { ...PRESETS.medium }
  chunks: (ChunkView | undefined)[] = new Array(NCHUNK)
  models = new THREE.Group() // things that cast shadows
  weather: Weather = 'clear'
  private wet = 0
  underwater = false
  stats = { calls: 0, tris: 0, chunks: 0 }
  tiles: THREE.DataArrayTexture

  u = {
    uCam: { value: v3() }, uTime: { value: 0 }, uSunDir: { value: v3(0, 1, 0) }, uSunCol: { value: v3(1, 1, 1) }, uRealSun: { value: v3(0, 1, 0) },
    uZenith: { value: v3() }, uHorizon: { value: v3() }, uGlow: { value: v3() }, uAmb: { value: v3(1, 1, 1) }, uNight: { value: 0 }, uRain: { value: 0 },
    uFog: { value: new THREE.Vector2(100, 256) }, uTiles: { value: null as THREE.Texture | null },
    uShadow: { value: null as THREE.Texture | null }, uShadowMat: { value: [0, 1, 2, 3].map(() => new THREE.Matrix4()) }, uCascade: { value: new THREE.Vector4() },
    uCascades: { value: 0 }, uShadowTexel: { value: 1 / 2048 }, uBright: { value: 0.03 }, uAlpha: { value: 1 }, uHeldLight: { value: new THREE.Vector2(1, 0) },
    uGrass: { value: tile('grass_top') }, uInvVP: { value: new THREE.Matrix4() }, uClouds: { value: 1 }, uScale: { value: 500 }, uSnow: { value: 0 },
  }
  mat!: { solid: THREE.RawShaderMaterial; cut: THREE.RawShaderMaterial; blend: THREE.RawShaderMaterial; held: THREE.RawShaderMaterial; dSolid: THREE.RawShaderMaterial; dCut: THREE.RawShaderMaterial }
  private sky: THREE.Mesh
  private rain: THREE.LineSegments
  private ground: THREE.Mesh
  private rt!: THREE.WebGLRenderTarget
  private ldr!: THREE.WebGLRenderTarget
  private ao!: THREE.WebGLRenderTarget
  private ao2!: THREE.WebGLRenderTarget
  private bloom: THREE.WebGLRenderTarget[] = []
  private shadow: THREE.WebGLRenderTarget | null = null
  private quad: THREE.Mesh
  private qscene = new THREE.Scene()
  private qcam = new THREE.Camera()
  private pass: Record<string, THREE.RawShaderMaterial> = {}
  private black: THREE.DataTexture
  private w = 1
  private h = 1
  private frustum = new THREE.Frustum()
  private modelDepth: THREE.MeshBasicMaterial

  constructor(public canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false })
    this.gl.autoClear = false
    this.gl.info.autoReset = false
    const px = paintTiles(), data = new Uint8Array(px.length * TS * TS * 4)
    px.forEach((d, i) => { for (let y = 0; y < TS; y++) data.set(d.subarray((TS - 1 - y) * TS * 4, (TS - y) * TS * 4), (i * TS + y) * TS * 4) })
    const t = (this.tiles = new THREE.DataArrayTexture(data, TS, TS, px.length))
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true
    t.anisotropy = Math.min(8, this.gl.capabilities.getMaxAnisotropy()); t.needsUpdate = true
    this.u.uTiles.value = t
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true
    this.modelDepth = new THREE.MeshBasicMaterial()
    this.makeMaterials()

    const tri = new THREE.BufferGeometry()
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    this.quad = new THREE.Mesh(tri); this.quad.frustumCulled = false; this.qscene.add(this.quad)
    this.sky = new THREE.Mesh(tri, this.raw(S.FULL_VS, S.SKY_FS, { depthWrite: false, depthFunc: THREE.LessEqualDepth }))
    this.sky.frustumCulled = false; this.sky.renderOrder = 5
    this.scene.add(this.sky, this.models)

    // Meadow ring around the playable square.
    const F = 3000, p: number[] = []
    const rect = (x0: number, z0: number, x1: number, z1: number) => p.push(x0, 0, z0, x0, 0, z1, x1, 0, z1, x0, 0, z0, x1, 0, z1, x1, 0, z0)
    rect(-F, -F, WX + F, 0); rect(-F, WZ, WX + F, WZ + F); rect(-F, 0, 0, WZ); rect(WX, 0, WX + F, WZ)
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3))
    this.ground = new THREE.Mesh(gg, this.raw(S.GROUND_VS, S.GROUND_FS)); this.ground.position.y = GROUND; this.ground.frustumCulled = false
    this.scene.add(this.ground)

    const N = 2600, rp = new Float32Array(N * 8)
    for (let i = 0; i < N; i++) { const a = [Math.random(), Math.random(), Math.random()]; rp.set([...a, 0, ...a, 1], i * 8) }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 4))
    this.rain = new THREE.LineSegments(rg, this.raw(S.RAIN_VS, S.RAIN_FS, { transparent: true, depthWrite: false }))
    this.rain.frustumCulled = false; this.rain.renderOrder = 20; this.rain.visible = false
    this.scene.add(this.rain)
    for (const [k, fs] of Object.entries({ ssao: S.SSAO_FS, blur: S.BLUR_FS, down: S.DOWN_FS, up: S.UP_FS, final: S.FINAL_FS, fxaa: S.FXAA_FS })) {
      this.pass[k] = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3, vertexShader: S.FULL_VS, fragmentShader: fs, depthTest: false, depthWrite: false,
        uniforms: { uTex: { value: null }, uDepth: { value: null }, uBloom: { value: null }, uAo: { value: null }, uPx: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2() }, uInvP: { value: new THREE.Matrix4() }, uP: { value: new THREE.Matrix4() }, uFirst: { value: 0 }, uBloomK: { value: 0 }, uAoOn: { value: 0 }, uExposure: { value: 1 }, uUnder: { value: 0 } },
      })
    }
    this.pass.up.blending = THREE.AdditiveBlending
    this.pass.up.transparent = true
  }

  raw(vs: string, fs: string, o: Partial<THREE.ShaderMaterialParameters> = {}, extra: Record<string, THREE.IUniform> = {}) {
    return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: { ...this.u, ...extra }, ...o })
  }
  modelMaterial(held = false) {
    return this.raw(S.MODEL_VS, S.MODEL_FS, { defines: held ? { HELD: 1 } : {}, side: THREE.DoubleSide }, { uLight: { value: new THREE.Vector2(1, 0) }, uFlash: { value: 0 } })
  }
  private makeMaterials() {
    const sw = this.q.sway ? { SWAY: 1 } : {}
    const old = this.mat
    this.mat = {
      solid: this.raw(S.CHUNK_VS, S.CHUNK_FS),
      cut: this.raw(S.CHUNK_VS, S.CHUNK_FS, { defines: { CUT: 1, ...sw } as Record<string, unknown> }),
      blend: this.raw(S.CHUNK_VS, S.CHUNK_FS, { defines: { BLEND: 1, ...sw } as Record<string, unknown>, transparent: true, depthWrite: true }),
      held: this.raw(S.CHUNK_VS, S.CHUNK_FS, { defines: { CUT: 1, HELD: 1 } as Record<string, unknown> }),
      dSolid: this.raw(S.DEPTH_VS, S.DEPTH_FS, { side: THREE.DoubleSide }),
      dCut: this.raw(S.DEPTH_VS, S.DEPTH_FS, { defines: { CUT: 1, ...sw } as Record<string, unknown>, side: THREE.DoubleSide }),
    }
    if (old) for (const c of this.chunks) if (c) {
      if (c.solid) c.solid.material = this.mat.solid
      if (c.cut) c.cut.material = this.mat.cut
      if (c.blend) c.blend.material = this.mat.blend
    }
  }

  setQuality(q: Quality) {
    const sway = q.sway !== this.q.sway
    this.q = { ...q }
    if (sway) this.makeMaterials()
    this.u.uClouds.value = q.clouds
    this.u.uBright.value = 0.004 + q.brightness * q.brightness * 0.1
    const want = q.shadows ? (q.shadows === 4 ? 4096 : 2048) : 0
    if (this.shadow && this.shadow.width !== want) { this.shadow.dispose(); this.shadow = null }
    if (want && !this.shadow) {
      const d = new THREE.DepthTexture(want, want, THREE.UnsignedIntType)
      d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter
      this.shadow = new THREE.WebGLRenderTarget(want, want, { depthTexture: d, generateMipmaps: false })
      this.u.uShadowTexel.value = 1 / want
    }
    this.u.uShadow.value = this.shadow?.depthTexture ?? null
    this.u.uCascades.value = q.shadows
    this.resize(this.w, this.h, true)
  }

  resize(w: number, h: number, force = false) {
    if (!force && w === this.w && h === this.h) return
    this.w = w; this.h = h
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * this.q.scale
    this.gl.setPixelRatio(1)
    const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr))
    this.gl.setSize(W, H, false)
    for (const t of [this.rt, this.ldr, this.ao, this.ao2, ...this.bloom]) t?.dispose()
    const hdr = { type: THREE.HalfFloatType, generateMipmaps: false, depthBuffer: false } as const
    const depth = new THREE.DepthTexture(W, H, THREE.UnsignedIntType)
    this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthTexture: depth, samples: this.q.aa === 'msaa' ? 4 : 0, generateMipmaps: false })
    this.ldr = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, generateMipmaps: false })
    this.ao = new THREE.WebGLRenderTarget(W >> 1, H >> 1, { depthBuffer: false, generateMipmaps: false })
    this.ao2 = this.ao.clone()
    this.bloom = [1, 2, 3, 4, 5].map((i) => new THREE.WebGLRenderTarget(Math.max(1, W >> i), Math.max(1, H >> i), hdr))
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  setChunk(ci: number, passes: Uint32Array[]) {
    let c = this.chunks[ci]
    const total = passes.reduce((n, p) => n + p.length, 0)
    if (!c) {
      if (!total) return
      const [x, y, z] = chunkPos(ci), mesh = new THREE.Group()
      mesh.position.set(x * CS, y * CS, z * CS); mesh.updateMatrixWorld(); mesh.matrixAutoUpdate = false
      c = this.chunks[ci] = { mesh, center: v3(x * CS + 16, y * CS + 16, z * CS + 16), min: 0, max: 0 }
      this.scene.add(mesh)
    }
    const put = (k: 'solid' | 'cut' | 'blend', d: Uint32Array) => {
      const m = c![k]
      if (m) m.geometry.dispose()
      if (!d.length) { if (m) { c!.mesh.remove(m); c![k] = undefined } return }
      const g = quadGeometry(d)
      if (m) m.geometry = g
      else {
        const n = new THREE.Mesh(g, this.mat[k]); n.frustumCulled = false; n.matrixAutoUpdate = false
        n.renderOrder = k === 'solid' ? 0 : k === 'cut' ? 1 : 10
        c!.mesh.add(n); n.updateMatrixWorld(true); c![k] = n
      }
    }
    put('solid', passes[0]); put('cut', passes[1]); put('blend', passes[2])
  }
  clearChunks() {
    for (let i = 0; i < NCHUNK; i++) { const c = this.chunks[i]; if (c) { this.scene.remove(c.mesh); for (const m of [c.solid, c.cut, c.blend]) m?.geometry.dispose(); this.chunks[i] = undefined } }
  }

  /** `t` is the time of day, 0–24. */
  setTime(t: number, dt: number) {
    const a = ((t - 6) / 24) * Math.PI * 2
    const sun = v3(Math.cos(a), Math.sin(a), Math.sin(a) * 0.38 + 0.12).normalize(), y = sun.y
    const day = THREE.MathUtils.smoothstep(y, -0.12, 0.22), dusk = Math.max(0, 1 - Math.abs(y - 0.02) / 0.26)
    this.wet += ((this.weather === 'clear' ? 0 : 1) - this.wet) * Math.min(1, dt * 0.7)
    const R = this.wet, U = this.u
    U.uRealSun.value.copy(sun)
    const moon = y < -0.05
    U.uSunDir.value.copy(sun).multiplyScalar(moon ? -1 : 1)
    if (Math.abs(U.uSunDir.value.y) < 0.05) U.uSunDir.value.y = 0.05
    U.uSunDir.value.normalize()
    const strength = moon ? THREE.MathUtils.smoothstep(-y, 0.05, 0.25) * 0.16 : THREE.MathUtils.smoothstep(y, -0.02, 0.2) * 2.35
    U.uSunCol.value.copy(moon ? v3(0.55, 0.7, 1) : v3(1, 0.93, 0.82).lerp(v3(1, 0.5, 0.22), dusk * 0.85)).multiplyScalar(strength * (1 - R * 0.86))
    const gray = v3(0.34, 0.38, 0.43).multiplyScalar(0.12 + day * 0.9)
    U.uZenith.value.copy(col(0x04060f)).lerp(col(0x2f74cf), day).lerp(col(0x3b4a86), dusk * 0.45).lerp(gray, R * 0.9)
    U.uHorizon.value.copy(col(0x0e1626)).lerp(col(0xb4d7f2), day).lerp(col(0xe7a283), dusk * 0.5 * day).lerp(gray, R * 0.9)
    U.uGlow.value.copy(col(0xff7a35)).multiplyScalar(dusk * 0.95 * (1 - R))
    U.uAmb.value.copy(v3(0.085, 0.11, 0.2)).lerp(v3(0.72, 0.84, 1.02), day).lerp(v3(0.72, 0.56, 0.6), dusk * 0.4 * day).multiplyScalar(1 - R * 0.25)
    U.uNight.value = 1 - THREE.MathUtils.smoothstep(y, -0.2, 0.02)
    U.uRain.value = R
    this.rain.visible = R > 0.05
    U.uSnow.value = this.weather === 'snow' ? 1 : this.weather === 'rain' ? 0 : U.uSnow.value
  }

  private drawPass(m: THREE.RawShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = m
    this.gl.setRenderTarget(target)
    this.gl.render(this.qscene, this.qcam)
  }

  private shadowPass() {
    const n = this.q.shadows
    if (!n || !this.shadow) return
    const cam = this.camera, U = this.u, reach = Math.min(this.q.viewDistance, n === 1 ? 72 : n === 3 ? 170 : 240)
    const splits = n === 1 ? [reach] : n === 3 ? [22, 66, reach] : [18, 48, 112, reach]
    U.uCascade.value.set(splits[0], splits[1] ?? 0, splits[2] ?? 0, splits[3] ?? 0)
    const size = this.shadow.width, ts = n === 1 ? size : size / 2
    this.gl.setRenderTarget(this.shadow); this.gl.clear(true, true, false)
    const L = new THREE.OrthographicCamera(), look = new THREE.Matrix4().lookAt(U.uSunDir.value, v3(), v3(0, 1, 0)), inv = look.clone().invert()
    const vis: THREE.Object3D[] = []
    for (const o of this.scene.children) if (o !== this.models && o.visible && !this.chunkSet.has(o)) { vis.push(o); o.visible = false }
    const swap: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []
    this.models.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { swap.push([m, m.material]); m.material = m.userData.noShadow ? m.material : this.isData(m) ? this.mat.dCut : this.modelDepth; if (m.userData.noShadow) { m.layers.disable(0); m.layers.enable(3) } } })
    for (let i = 0; i < n; i++) {
      const r = splits[i] * 1.08, c = cam.position.clone().applyMatrix4(inv), step = (2 * r) / ts
      c.x = Math.round(c.x / step) * step; c.y = Math.round(c.y / step) * step; c.applyMatrix4(look)
      L.left = -r; L.right = r; L.top = r; L.bottom = -r; L.near = 1; L.far = 700
      L.position.copy(c).addScaledVector(U.uSunDir.value, 350); L.quaternion.setFromRotationMatrix(look); L.updateMatrixWorld(); L.updateProjectionMatrix()
      const vp = new THREE.Matrix4().multiplyMatrices(L.projectionMatrix, L.matrixWorldInverse)
      this.frustum.setFromProjectionMatrix(vp)
      const ox = n === 1 ? 0 : (i & 1) * 0.5, oy = n === 1 ? 0 : (i >> 1) * 0.5, k = n === 1 ? 0.5 : 0.25
      U.uShadowMat.value[i].set(k, 0, 0, k + ox, 0, k, 0, k + oy, 0, 0, 0.5, 0.5 - 0.0006 * (1 + i), 0, 0, 0, 1).multiply(vp)
      this.shadow.viewport.set(ox * size, oy * size, ts, ts); this.shadow.scissor.set(ox * size, oy * size, ts, ts); this.shadow.scissorTest = true
      const s = new THREE.Sphere()
      for (const ch of this.chunks) if (ch) {
        s.center.copy(ch.center); s.radius = 28
        ch.mesh.visible = this.frustum.intersectsSphere(s)
        if (ch.solid) ch.solid.material = this.mat.dSolid
        if (ch.cut) ch.cut.material = this.mat.dCut
        if (ch.blend) ch.blend.visible = false
      }
      this.gl.setRenderTarget(this.shadow)
      this.gl.render(this.scene, L)
    }
    this.shadow.viewport.set(0, 0, size, size); this.shadow.scissorTest = false
    for (const ch of this.chunks) if (ch) { if (ch.solid) ch.solid.material = this.mat.solid; if (ch.cut) ch.cut.material = this.mat.cut; if (ch.blend) ch.blend.visible = true }
    for (const [m, x] of swap) { m.material = x; if (m.userData.noShadow) { m.layers.enable(0); m.layers.disable(3) } }
    for (const o of vis) o.visible = true
  }
  private isData = (m: THREE.Mesh) => !!m.geometry.getAttribute('data')
  private get chunkSet() { const s = new Set<THREE.Object3D>(); for (const c of this.chunks) if (c) s.add(c.mesh); return s }

  render(time: number) {
    const { gl, camera: cam, u: U, q } = this
    gl.info.reset()
    U.uTime.value = time
    cam.updateMatrixWorld()
    U.uCam.value.copy(cam.position)
    U.uFog.value.set(q.viewDistance * 0.62, q.viewDistance * 0.98)
    U.uScale.value = this.rt.height * cam.projectionMatrix.elements[5] * 0.5
    this.shadowPass()
    const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    U.uInvVP.value.copy(vp).invert()
    this.frustum.setFromProjectionMatrix(vp)
    const s = new THREE.Sphere(); let seen = 0
    for (const c of this.chunks) if (c) {
      s.center.copy(c.center); s.radius = 28
      const d = Math.hypot(c.center.x - cam.position.x, c.center.z - cam.position.z)
      c.mesh.visible = d < q.viewDistance + 24 && this.frustum.intersectsSphere(s)
      if (c.mesh.visible) seen++
      if (c.blend) c.blend.renderOrder = 10 + (1 - Math.min(1, c.center.distanceTo(cam.position) / 1000))
    }
    gl.setRenderTarget(this.rt); gl.clear(true, true, false)
    gl.render(this.scene, cam)
    this.stats = { calls: gl.info.render.calls, tris: gl.info.render.triangles, chunks: seen }

    const W = this.rt.width, H = this.rt.height, P = this.pass
    if (q.ssao) {
      const a = P.ssao.uniforms; a.uDepth.value = this.rt.depthTexture; a.uInvP.value.copy(cam.projectionMatrixInverse); a.uP.value.copy(cam.projectionMatrix); a.uSize.value.set(W, H)
      this.drawPass(P.ssao, this.ao)
      P.blur.uniforms.uTex.value = this.ao.texture; P.blur.uniforms.uPx.value.set(1 / this.ao.width, 1 / this.ao.height)
      this.drawPass(P.blur, this.ao2)
    }
    if (q.bloom) {
      let src: THREE.WebGLRenderTarget = this.rt
      this.bloom.forEach((b, i) => { const d = P.down.uniforms; d.uTex.value = src.texture; d.uPx.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i ? 0 : 1; this.drawPass(P.down, b); src = b })
      for (let i = this.bloom.length - 1; i > 0; i--) { const d = P.up.uniforms, b = this.bloom[i]; d.uTex.value = b.texture; d.uPx.value.set(1 / b.width, 1 / b.height); this.drawPass(P.up, this.bloom[i - 1]) }
    }
    const f = P.final.uniforms
    f.uTex.value = this.rt.texture; f.uBloom.value = q.bloom ? this.bloom[0].texture : this.black; f.uBloomK.value = 0.16; f.uAoOn.value = q.ssao ? 1 : 0; f.uAo.value = q.ssao ? this.ao2.texture : this.black
    f.uExposure.value = 0.78 + U.uNight.value * 0.5; f.uUnder.value = this.underwater ? 1 : 0
    if (q.aa === 'fxaa') {
      this.drawPass(P.final, this.ldr)
      P.fxaa.uniforms.uTex.value = this.ldr.texture; P.fxaa.uniforms.uPx.value.set(1 / W, 1 / H)
      this.drawPass(P.fxaa, null)
    } else this.drawPass(P.final, null)
  }

  /** A JPEG of the current view at a fixed size. */
  capture(w: number, h: number, time: number, quality = 0.82): string {
    const { w: ow, h: oh } = this, scale = this.q.scale, fov = this.camera.fov
    this.q.scale = 1 / Math.min(window.devicePixelRatio || 1, 2)
    this.camera.fov = 70
    this.resize(w, h, true)
    this.render(time)
    const c = document.createElement('canvas'); c.width = w; c.height = h
    c.getContext('2d')!.drawImage(this.canvas, 0, 0, w, h)
    this.q.scale = scale; this.camera.fov = fov
    this.resize(ow, oh, true)
    return c.toDataURL('image/jpeg', quality)
  }
  dispose() {
    this.clearChunks()
    for (const t of [this.rt, this.ldr, this.ao, this.ao2, this.shadow, ...this.bloom]) t?.dispose()
    this.tiles.dispose(); this.gl.dispose(); this.gl.forceContextLoss()
  }
}
