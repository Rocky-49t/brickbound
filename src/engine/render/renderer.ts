import * as THREE from 'three'
import { GREEN_SIDES, tileData, TS } from '../../content/textures'
import { tiles as TILES } from '../../content/blocks'
import type { Level } from '../../content/squeeze'
import type { Pack } from './pack'
import { chunkKey, chunkPos, CS, CY, WY, yardCol, type Bounds } from '../world'
import { ALL_VIS, PAIR } from '../mesher'
import type { MeshMsg } from '../worker'
import { seenAlong, seenFrom } from '../facing'
import { Bearer, Land, Probe, type Job, type Probed, type Slab } from './land'
import { PRESETS, type Quality } from './quality'
import { Ahead, type Recipe } from './ahead'
import { Bodies, BODY_KINDS } from './bodies'
import { CLOUD_FS } from '../../game/nukefx'
import * as S from './shaders'

export { PRESETS, type Quality } from './quality'
export type Weather = 'clear' | 'rain' | 'snow'

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const col = (h: number) => { const c = new THREE.Color(h); return v3(c.r, c.g, c.b) }
type Part = THREE.Mesh<THREE.BufferGeometry, THREE.Material>
/** `slabs` are solid, cut-out, –, small plants, and small blocks solid and cut-out; `parts` are what can be seen through, at 2 and 6. */
interface ChunkView extends Probed { k: number; slabs: (Slab | undefined)[]; parts: (Part | undefined)[]; sky: boolean }
const NO_ARRAY = new Uint32Array(0), NO_BYTES = new Uint8Array(0)
/** What looks different with the realistic pack. */
const FINE_FS = new Set([S.CHUNK_FS, S.MODEL_FS, S.SKY_FS, S.POINT_FS, S.TRAIL_FS, S.DISK_FS, CLOUD_FS])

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
  at.onUpload(function (this: THREE.BufferAttribute) { this.array = NO_ARRAY }) // the graphics card has it now
  g.setAttribute('data', at)
  g.setIndex(quadIndex(data.length / 8))
  g.setDrawRange(0, (data.length / 8) * 6)
  g.boundingSphere = new THREE.Sphere(v3(16, 16, 16), 30)
  return g
}

/** The same for small blocks, whose vertices are twice as long. */
export function fineGeometry(data: Uint32Array) {
  const g = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(data, 4)
  at.onUpload(function (this: THREE.BufferAttribute) { this.array = NO_ARRAY })
  g.setAttribute('fine', at)
  g.setIndex(quadIndex(data.length / 16))
  g.setDrawRange(0, (data.length / 16) * 6)
  g.boundingSphere = new THREE.Sphere(v3(16, 16, 16), 30)
  return g
}

export class Renderer {
  gl: THREE.WebGLRenderer
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(75, 1, 0.08, 1400)
  q: Quality = { ...PRESETS.medium }
  /** Everything in the world hangs off this group, which moves so that numbers near the camera stay small. */
  root = new THREE.Group()
  origin = { x: 0, z: 0 }
  chunks = new Map<number, ChunkView>()
  private vis = new Map<number, number>()
  private visStale = true
  private open: ChunkView[] = []
  private from = -1
  private chunkRoot = new THREE.Group()
  private land!: Land
  private bearers: Bearer[] = []
  private probe!: Probe
  /** Comes after everything solid and before water, when what hides what is known. */
  private asker!: Bearer
  private view: ChunkView[] = []
  private viewVP = new THREE.Matrix4()
  models = new THREE.Group() // things that cast shadows
  bodies = new Bodies(this)
  /** Name tags and bubbles, drawn over the finished picture. */
  overlay = new THREE.Group()
  private over = new THREE.Scene()
  weather: Weather = 'clear'
  private wet = 0
  /** Colour and thickness of the fluid around the camera, or null. */
  medium: [number, number, number, number] | null = null
  /** The dry hull the eye is in while water stands outside: how it is turned, where it ends and how far up the surface is, all seen from the eye. */
  hull: { q: number[]; a: number[]; b: number[]; up: number } | null = null
  /** Lights that move with their owners: x, y, z in the world and strength 0–1. */
  lamps: [number, number, number, number][] = []
  /** Headlights: place, strength, direction and reach. */
  spots: number[][] = []
  /** 0 outdoors, 1 deep underground. */
  deep = 0
  day = 0
  private frame = 0
  private tint: THREE.DataArrayTexture
  private border: THREE.Mesh | null = null
  stats = { calls: 0, tris: 0, chunks: 0 }
  tiles: THREE.DataArrayTexture

  u = {
    uCam: { value: v3() }, uTime: { value: 0 }, uSunDir: { value: v3(0, 1, 0) }, uSunCol: { value: v3(1, 1, 1) }, uRealSun: { value: v3(0, 1, 0) },
    uZenith: { value: v3() }, uHorizon: { value: v3() }, uGlow: { value: v3() }, uAmb: { value: v3(1, 1, 1) }, uNight: { value: 0 }, uRain: { value: 0 },
    uFog: { value: new THREE.Vector2(100, 256) }, uTiles: { value: null as THREE.Texture | null }, uBumps: { value: null as THREE.Texture | null }, uRelief: { value: null as THREE.Texture | null },
    uShadow: { value: null as THREE.Texture | null }, uShadowMat: { value: [0, 1, 2, 3].map(() => new THREE.Matrix4()) }, uCascade: { value: new THREE.Vector4() },
    uCascades: { value: 0 }, uShadowTexel: { value: 1 / 2048 }, uBright: { value: 0.03 }, uLamps: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, uLampCount: { value: 0 }, uSpotAt: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, uSpotTo: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, uSpotCount: { value: 0 }, uAlpha: { value: 1 }, uHeldLight: { value: new THREE.Vector2(1, 0) },
    uTint: { value: null as THREE.Texture | null }, uOrigin: { value: v3() }, uMedium: { value: new THREE.Vector4() }, uHullQ: { value: new THREE.Vector4(0, 0, 0, 1) }, uHullA: { value: new THREE.Vector4() }, uHullB: { value: new THREE.Vector4() }, uDeep: { value: 0 }, uDry: { value: null as THREE.Texture | null }, uDryN: { value: 0 }, uDryM: { value: [0, 1, 2].map(() => new THREE.Matrix4()) }, uDryB: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, uPhase: { value: 0 }, uCloudH: { value: 230 }, uInvVP: { value: new THREE.Matrix4() }, uClouds: { value: 1 }, uScale: { value: 500 }, uSnow: { value: 0 }, uRoof: { value: null as THREE.Texture | null }, uSceneDepth: { value: null as THREE.Texture | null }, uRes: { value: new THREE.Vector2(1, 1) },
  }
  mat!: Record<'solid' | 'cut' | 'blend' | 'dSolid' | 'dCut' | 'fSolid' | 'fCut' | 'fBlend' | 'dFine', THREE.RawShaderMaterial>
  private sky: THREE.Mesh
  private rain: THREE.Mesh
  private splash: THREE.Points
  private rt!: THREE.WebGLRenderTarget
  private ldr!: THREE.WebGLRenderTarget
  private ao!: THREE.WebGLRenderTarget
  private ao2!: THREE.WebGLRenderTarget
  private shaft!: THREE.WebGLRenderTarget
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
    this.land = new Land(this.gl.getContext() as WebGL2RenderingContext); this.probe = new Probe(this.gl)
    const data = tileData(false), t = (this.tiles = new THREE.DataArrayTexture(data, TS, TS, data.length / (TS * TS * 4)))
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true
    t.anisotropy = Math.min(8, this.gl.capabilities.getMaxAnisotropy()); t.needsUpdate = true
    this.u.uTiles.value = t
    const td = new Uint8Array(256 * 256 * 3 * 4).fill(64)
    this.tint = new THREE.DataArrayTexture(td, 256, 256, 3); this.tint.wrapS = this.tint.wrapT = THREE.RepeatWrapping
    this.tint.magFilter = this.tint.minFilter = THREE.LinearFilter; this.tint.needsUpdate = true
    this.u.uTint.value = this.tint
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true
    this.modelDepth = new THREE.MeshBasicMaterial()
    this.makeMaterials(); this.ahead = new Ahead(this.gl, this.camera)

    const tri = new THREE.BufferGeometry()
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    this.quad = new THREE.Mesh(tri); this.quad.frustumCulled = false; this.qscene.add(this.quad)
    this.sky = new THREE.Mesh(tri, this.raw(S.FULL_VS, S.SKY_FS, { depthWrite: false, depthFunc: THREE.LessEqualDepth }))
    this.sky.frustumCulled = false; this.sky.renderOrder = 5
    this.chunkRoot.updateMatrixWorld = () => {} // chunk matrices are set by hand
    this.scene.add(this.sky, this.root); this.root.add(this.chunkRoot, this.models); this.over.add(this.overlay)

    const N = 2600, rp = new Float32Array(N * 16)
    for (let i = 0; i < N; i++) { const a = [Math.random(), Math.random(), Math.random()]; for (let c = 0; c < 4; c++) rp.set([...a, c], i * 16 + c * 4) }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 4)); rg.setIndex(Array.from({ length: N * 6 }, (_, i) => Math.floor(i / 6) * 4 + [0, 1, 3, 0, 3, 2][i % 6]))
    this.rain = new THREE.Mesh(rg, this.raw(S.RAIN_VS, S.RAIN_FS, { transparent: true, depthWrite: false, side: THREE.DoubleSide }))
    this.rain.frustumCulled = false; this.rain.renderOrder = 20; this.rain.visible = false
    this.scene.add(this.rain)
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(700 * 3).map(() => Math.random()), 3))
    this.splash = new THREE.Points(sg, this.raw(S.SPLASH_VS, S.RAIN_FS, { transparent: true, depthWrite: false })); this.splash.frustumCulled = false; this.splash.renderOrder = 20; this.splash.visible = false
    this.scene.add(this.splash)
    const rt = (this.roof = new THREE.DataTexture(new Float32Array(64 * 64), 64, 64, THREE.RedFormat, THREE.FloatType)); rt.needsUpdate = true; this.u.uRoof.value = rt
    for (const [k, fs] of Object.entries({ ssao: S.SSAO_FS, blur: S.BLUR_FS, shaft: S.SHAFT_FS, down: S.DOWN_FS, up: S.UP_FS, final: S.FINAL_FS, fxaa: S.FXAA_FS })) {
      this.pass[k] = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3, vertexShader: S.FULL_VS, fragmentShader: fs, depthTest: false, depthWrite: false,
        uniforms: { uTex: { value: null }, uDepth: { value: null }, uBloom: { value: null }, uWide: { value: 0 }, uAo: { value: null }, uPx: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2() }, uInvP: { value: new THREE.Matrix4() }, uP: { value: new THREE.Matrix4() }, uFirst: { value: 0 }, uBloomK: { value: 0 }, uAoOn: { value: 0 }, uExposure: { value: 1 }, uSat: { value: 1.15 }, uShaft: { value: null }, uShaftCol: { value: v3() }, uSun: { value: new THREE.Vector2() }, uK: { value: 1 } },
      })
    }
    this.pass.up.blending = THREE.AdditiveBlending
    this.pass.up.transparent = true
  }

  private green = false
  /** Grass down the sides of grass blocks instead of soil. */
  greenSides(on: boolean) {
    if (on === this.green) return
    this.green = on; (this.tiles.image.data as Uint8Array).set(tileData(on)); this.tiles.needsUpdate = true
    if (this.sides.length) this.dyeSides()
  }
  /** The realistic texture pack while it is in use. */
  pack: Pack | null = null
  /** Its colours, slopes, and height with shine. */
  private hd: THREE.Texture[] = []
  /** Both looks of the ground blocks' sides, by where they belong among the tiles. */
  private sides: { at: number; own: Level[]; green: Level[] }[] = []
  /** Can this graphics card read compressed pictures? They take less than half the memory and are quicker to look things up in. */
  get packs() { const e = this.gl.extensions; return e.has('EXT_texture_compression_bptc') && e.has('EXT_texture_compression_rgtc') }
  private packN = 0
  /** Changes over to a pack, or back with null, once everything for it is ready. Says whether it is still the one wanted by then. */
  async setPack(p: Pack | null): Promise<boolean> {
    const n = ++this.packN, t = p?.levels ? await this.pour(p, () => n !== this.packN) : []
    await this.ahead.build(this.recipes(!!p, this.q))
    if (n !== this.packN || (p && !t.length)) { for (const x of t) x.dispose(); return false }
    for (const x of this.hd) x.dispose()
    this.hd = t; this.pack = p; this.sharpness()
    if (p) { const w = TILES.length; this.sides = GREEN_SIDES.map(([side], i) => { const cut = (from: number) => p.levels!.map((l) => { const c = (d: Uint8Array) => { const z = d.length / (w + GREEN_SIDES.length); return d.slice(from * z, from * z + z) }; return { w: l.w, color: c(l.color), slope: c(l.slope), relief: c(l.relief) } }); return { at: TILES.indexOf(side), own: cut(TILES.indexOf(side)), green: cut(w + i) } }); if (this.green) this.dyeSides(); p.levels = null } else this.sides = []
    this.u.uTiles.value = t[0] ?? this.tiles; this.u.uBumps.value = t[1] ?? null; this.u.uRelief.value = t[2] ?? null; this.u.uClouds.value = this.q.clouds && p ? 3 : this.q.clouds
    this.dress(); return true
  }
  private dyeSides() { for (const s of this.sides) (this.green ? s.green : s.own).forEach((l, k) => this.layers(this.pack!.packed, this.hd, k, l, s.at, 1)) }
  /** Puts `n` tiles of one size on the graphics card, from `at` on. */
  private layers(packed: boolean, T: THREE.Texture[], level: number, l: Level, at: number, n: number) {
    const gl = this.gl.getContext() as WebGL2RenderingContext, A = gl.TEXTURE_2D_ARRAY
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    ;[l.color, l.slope, l.relief].forEach((d, i) => {
      this.bind(T[i])
      if (packed) gl.compressedTexSubImage3D(A, level, 0, 0, at, l.w, l.w, n, i ? 0x8dbd : 0x8e8d, d) // BC5 and BC7
      else gl.texSubImage3D(A, level, 0, 0, at, l.w, l.w, n, i ? gl.RG : gl.RGBA, gl.UNSIGNED_BYTE, d)
    })
    this.gl.state.unbindTexture()
  }
  /** Brings a pack to the graphics card bit by bit, so that no picture has to wait for it. */
  private async pour(p: Pack, off: () => boolean): Promise<THREE.Texture[]> {
    const n = TILES.length, L = p.levels!, T = [0, 1, 2].map((i) => {
      const o = { width: p.full, height: p.full, depth: n }, t: THREE.Texture = p.packed
        ? new THREE.CompressedArrayTexture(L.map((l) => ({ data: NO_BYTES, width: l.w, height: l.w })) as unknown as THREE.CompressedTextureMipmap[], p.full, p.full, n, (i ? THREE.RED_GREEN_RGTC2_Format : THREE.RGBA_BPTC_Format) as THREE.CompressedPixelFormat)
        : new THREE.DataArrayTexture(null, o.width, o.height, o.depth)
      if (!p.packed && i) t.format = THREE.RGFormat
      if (!i) t.colorSpace = THREE.SRGBColorSpace
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = !p.packed; t.source.dataReady = false; t.needsUpdate = true
      this.gl.initTexture(t); return t
    })
    let sent = 0
    for (let k = 0; k < L.length; k++) {
      const l = L[k], a = l.color.length / (n + GREEN_SIDES.length), b = l.slope.length / (n + GREEN_SIDES.length), step = Math.max(1, Math.floor(2.5e6 / (a + b * 2)))
      for (let at = 0; at < n; at += step) {
        const m = Math.min(step, n - at)
        this.layers(p.packed, T, k, { w: l.w, color: l.color.subarray(at * a, (at + m) * a), slope: l.slope.subarray(at * b, (at + m) * b), relief: l.relief.subarray(at * b, (at + m) * b) }, at, m)
        if ((sent += m * (a + b * 2)) > 2.4e6) { sent = 0; await new Promise<void>((r) => (document.hidden ? setTimeout(r, 4) : requestAnimationFrame(() => r()))); if (off()) { for (const t of T) t.dispose(); return [] } }
      }
    }
    return T
  }
  /** How well ground seen at a flat angle keeps its detail. It costs a slow graphics card a lot. */
  private sharpness() {
    const a = Math.min(this.gl.capabilities.getMaxAnisotropy(), this.q.shadows > 1 ? 8 : 2), gl = this.gl.getContext() as WebGL2RenderingContext
    if (!this.hd.length || a < 2) return // told to the card directly: three.js would make the whole texture anew
    this.bind(this.hd[0]); gl.texParameterf(gl.TEXTURE_2D_ARRAY, 0x84fe, a); this.gl.state.unbindTexture()
  }
  private bind(t: THREE.Texture) { this.gl.state.bindTexture((this.gl.getContext() as WebGL2RenderingContext).TEXTURE_2D_ARRAY, (this.gl.properties.get(t) as { __webglTexture: WebGLTexture }).__webglTexture) }

  /** Everything drawn with a shader of the game's own. */
  private raws = new Set<THREE.RawShaderMaterial>()
  private ahead!: Ahead
  raw(vs: string, fs: string, o: Partial<THREE.ShaderMaterialParameters> = {}, extra: Record<string, THREE.IUniform> = {}, land = false) {
    const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: { ...this.u, ...extra }, ...o })
    m.userData.land = land; m.defines = this.suit(m, !!this.pack, this.q); this.raws.add(m); m.addEventListener('dispose', () => this.raws.delete(m))
    return m
  }
  /** What a shader is told about the look in use: the realistic pack, and for land, plants that sway and soft shadows. */
  private suit(m: { fragmentShader: string; defines?: Record<string, unknown>; userData: Record<string, unknown> }, hd: boolean, q: Quality) {
    const { HD, SWAY, SOFT, ...d } = (m.defines ?? {}) as Record<string, unknown>
    if (hd && FINE_FS.has(m.fragmentShader)) d.HD = 1
    if (m.userData.land) { if (q.sway) d.SWAY = 1; if (q.shadows > 1) d.SOFT = 1 }
    return d
  }
  private recipes(hd: boolean, q: Quality): Recipe[] {
    const l = [...this.raws].map((m): Recipe => ({ vs: m.vertexShader, fs: m.fragmentShader, defines: this.suit(m, hd, q) }))
    for (const d of BODY_KINDS) l.push({ vs: S.CHUNK_VS, fs: S.CHUNK_FS, defines: this.suit({ fragmentShader: S.CHUNK_FS, defines: d, userData: { land: true } }, hd, q) })
    return l
  }
  /** Has everything drawn with the shaders that suit the look in use. */
  private dress() { for (const m of this.raws) { const d = this.suit(m, !!this.pack, this.q); if (Object.keys(d).sort().join() !== Object.keys(m.defines).sort().join()) { m.defines = d; m.needsUpdate = true } } }
  modelMaterial(held = false, many = false) {
    return this.raw(S.MODEL_VS, S.MODEL_FS, { defines: { ...(held ? { HELD: 1 } : {}), ...(many ? { MANY: 1 } : {}) } as Record<string, unknown>, side: THREE.DoubleSide }, { uLight: { value: new THREE.Vector2(1, 0) }, uFlash: { value: 0 }, uGrain: { value: 0 } })
  }
  boneDepth(bones: THREE.Matrix4[], n: number) { return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.BONE_DEPTH_VS, fragmentShader: S.BONE_DEPTH_FS, defines: { BONES: n }, uniforms: { uBones: { value: bones } }, side: THREE.DoubleSide }) }
  /** Loose blocks: in a hand, dropped, or as a ghost. */
  itemMaterial(held = false, ghost = false, fresh = false, fine = false, many = false) {
    const m = this.raw(S.CHUNK_VS, S.CHUNK_FS, { defines: { ITEM: 1, ...(fine ? { FINE: 1 } : {}), ...(held ? { HELD: 1 } : {}), ...(fresh ? { FRESH: 1 } : {}), ...(many ? { MANY: 1 } : {}), ...(ghost ? {} : { CUT: 1 }) } as Record<string, unknown>, transparent: ghost }, { uHeldLight: { value: new THREE.Vector2(1, 0) }, uAlpha: { value: ghost ? 0.6 : 1 } })
    // The same for blocks made of small pieces, sharing the light.
    if (!fine) m.userData.twin = () => { const f = this.itemMaterial(held, ghost, fresh, true, many); f.uniforms = m.uniforms; return f }
    return m
  }
  private makeMaterials() {
    const land = (vs: string, fs: string, defines: Record<string, unknown>, o: Partial<THREE.ShaderMaterialParameters> = {}) => this.raw(vs, fs, { ...o, defines }, {}, true)
    this.mat = {
      solid: land(S.CHUNK_VS, S.CHUNK_FS, {}),
      cut: land(S.CHUNK_VS, S.CHUNK_FS, { CUT: 1 }),
      blend: land(S.CHUNK_VS, S.CHUNK_FS, { BLEND: 1 }, { transparent: true, depthWrite: true }),
      dSolid: this.raw(S.DEPTH_VS, S.DEPTH_FS, { side: THREE.DoubleSide, colorWrite: false }),
      dCut: land(S.DEPTH_VS, S.DEPTH_FS, { CUT: 1 }, { side: THREE.DoubleSide, colorWrite: false }),
      fSolid: land(S.CHUNK_VS, S.CHUNK_FS, { FINE: 1 }),
      fCut: land(S.CHUNK_VS, S.CHUNK_FS, { FINE: 1, CUT: 1 }),
      fBlend: land(S.CHUNK_VS, S.CHUNK_FS, { FINE: 1, BLEND: 1 }, { transparent: true, depthWrite: true }),
      dFine: land(S.DEPTH_VS, S.DEPTH_FS, { FINE: 1, CUT: 1 }, { side: THREE.DoubleSide, colorWrite: false }),
    }
    if (!this.bearers.length) this.bearers = [new Bearer('data', this.mat.solid, 0.1), new Bearer('data', this.mat.cut, 1), new Bearer('data', this.mat.cut, 1.5), new Bearer('fine', this.mat.fSolid, 0.5), new Bearer('fine', this.mat.fCut, 1.2)]
    this.wear(false)
    if (!this.asker) { this.asker = new Bearer('data', this.mat.dSolid, 7); this.asker.onAfterRender = () => this.probe.ask(this.view, this.viewVP, this.origin.x, this.origin.z) }
    this.asker.material = this.mat.dSolid
  }
  /** Gives the bearers of the land what they draw with: how it looks, or only how deep it lies. */
  private wear(depth: boolean) { const m = this.mat, M = depth ? [m.dSolid, m.dCut, m.dCut, m.dFine, m.dFine] : [m.solid, m.cut, m.cut, m.fSolid, m.fCut]; this.bearers.forEach((b, i) => { b.material = M[i] }) }
  private paint(c: ChunkView) { const m = this.mat; if (c.parts[2]) c.parts[2].material = m.blend; if (c.parts[6]) c.parts[6].material = m.fBlend }

  private suits = 0
  setQuality(q: Quality) {
    const sway = q.sway !== this.q.sway || q.shadows > 1 !== this.q.shadows > 1
    this.q = { ...q }; this.gpuMs = 0
    if (sway) { const n = ++this.suits; void this.ahead.build(this.recipes(!!this.pack, q)).then(() => { if (n === this.suits) this.dress() }) }
    this.sharpness()
    this.u.uClouds.value = q.clouds && this.pack ? 3 : q.clouds
    this.u.uBright.value = 0.006 + q.brightness * q.brightness * 0.15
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
    this.frame = 0
    this.visStale = true
    if (this.rt) this.refit = true; else this.resize(this.w, this.h, true)
  }
  /** The picture has to be made anew at another size. Doing so empties it, so it waits until the next one is about to be drawn. */
  private refit = false

  resize(w: number, h: number, force = false) {
    if (!force && !this.refit && w === this.w && h === this.h) return
    this.refit = false
    this.w = w; this.h = h
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * this.q.scale
    this.gl.setPixelRatio(1)
    const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr))
    this.gl.setSize(W, H, false)
    for (const t of [this.rt, this.ldr, this.ao, this.ao2, this.shaft, ...this.bloom]) t?.dispose()
    // 32 bits per pixel instead of 64: half the memory traffic, which is what integrated graphics lack.
    const small = { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type } as const, wide = { type: THREE.HalfFloatType } as const, f = this.q.aa === 'msaa' ? wide : small
    const hdr = { ...f, generateMipmaps: false, depthBuffer: false } as const
    const depth = new THREE.DepthTexture(W, H, THREE.UnsignedIntType)
    this.rt = new THREE.WebGLRenderTarget(W, H, { ...f, depthTexture: depth, samples: this.q.aa === 'msaa' ? 4 : 0, generateMipmaps: false })
    this.ldr = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, generateMipmaps: false })
    this.ao = new THREE.WebGLRenderTarget(W >> 1, H >> 1, { depthBuffer: false, generateMipmaps: false })
    this.ao2 = this.ao.clone()
    this.shaft = new THREE.WebGLRenderTarget(W >> 1, H >> 1, { depthBuffer: false, generateMipmaps: false })
    // The glow is soft anyway: the lighter presets begin it at a quarter of the size, which takes a third of the work.
    this.bloom = (this.q.shadows > 1 ? [1, 2, 3, 4, 5] : [2, 3, 4, 5]).map((i) => new THREE.WebGLRenderTarget(Math.max(1, W >> i), Math.max(1, H >> i), hdr))
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  setChunk(m: MeshMsg) {
    if (yardCol(chunkPos(m.k)[0])) return this.bodies.set(m)
    if (m.vis === ALL_VIS ? this.vis.delete(m.k) : this.vis.get(m.k) !== m.vis) { if (m.vis !== ALL_VIS) this.vis.set(m.k, m.vis); this.visStale = true }
    let c = this.chunks.get(m.k)
    if (!m.passes.some((p) => p.length)) { if (c) this.dropChunk(c); return }
    if (!c) { const [x, y, z] = chunkPos(m.k); this.chunks.set(m.k, (c = { k: m.k, slabs: [], parts: [], x: x * CS, y: y * CS, z: z * CS, sky: true, d: 0, hidden: false, viewed: -9, asked: null, turn: 0 })); this.visStale = true }
    c.sky = m.sky
    m.passes.forEach((d, i) => {
      if (i !== 2 && i !== 6) { const was = c.slabs[i]; if (was) this.land.free(was); c.slabs[i] = d.length ? this.land.make(d, i > 3 ? 4 : 2, m.cuts[i]) : undefined; return }
      const old = c.parts[i]
      old?.geometry.dispose()
      if (!d.length) { c.parts[i] = undefined; return }
      const g = i > 3 ? fineGeometry(d) : quadGeometry(d)
      if (old) { old.geometry = g; return }
      const n = (c.parts[i] = new THREE.Mesh(g)) as Part
      n.frustumCulled = false; n.matrixAutoUpdate = n.matrixWorldAutoUpdate = false; n.renderOrder = 10
      n.matrixWorld.makeTranslation(c.x - this.origin.x, c.y, c.z - this.origin.z)
    })
    this.paint(c)
  }
  private dropChunk(c: ChunkView) { for (const s of c.slabs) if (s) this.land.free(s); for (const p of c.parts) p?.geometry.dispose(); this.chunks.delete(c.k); this.visStale = true }
  dropColumn(cx: number, cz: number) { if (yardCol(cx)) return this.bodies.dropColumn(cx, cz); for (let cy = 0; cy < CY; cy++) { const k = chunkKey(cx, cy, cz), c = this.chunks.get(k); this.vis.delete(k); if (c) this.dropChunk(c) } }
  clearChunks() { this.bodies.clear(); for (const c of [...this.chunks.values()]) this.dropChunk(c); this.vis.clear(); this.open = []; this.chunkRoot.children = [] }

  /** Climate colours for one column: 8×8 samples of grass, foliage and water, three bytes each, 64 = unchanged. */
  setTint(cx: number, cz: number, t: Uint8Array | null) {
    const d = this.tint.image.data as Uint8Array
    for (let l = 0; l < 3; l++) for (let z = 0; z < 8; z++) for (let x = 0; x < 8; x++) {
      const o = ((l * 256 + ((cz * 8 + z) & 255)) * 256 + ((cx * 8 + x) & 255)) * 4, i = (l * 64 + z * 8 + x) * 3
      for (let q = 0; q < 3; q++) d[o + q] = t ? t[i + q] : 64
    }
    this.tint.needsUpdate = true
  }
  /** Draws the edge of a limited world. */
  setBorder(b: Bounds | null) {
    if (this.border) { this.root.remove(this.border); this.border.geometry.dispose(); this.border = null }
    if (!b) return
    const p: number[] = [], wall = (x0: number, z0: number, x1: number, z1: number) => p.push(x0, 0, z0, x1, 0, z1, x1, WY + 64, z1, x0, 0, z0, x1, WY + 64, z1, x0, WY + 64, z0)
    wall(b.x0, b.z0, b.x1, b.z0); wall(b.x1, b.z0, b.x1, b.z1); wall(b.x1, b.z1, b.x0, b.z1); wall(b.x0, b.z1, b.x0, b.z0)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3))
    this.border = new THREE.Mesh(g, this.raw(S.BORDER_VS, S.BORDER_FS, { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }))
    this.border.frustumCulled = false; this.border.renderOrder = 15; this.border.userData.noShadow = true
    this.root.add(this.border)
  }
  private recenter() {
    const p = this.camera.position, o = this.origin
    if (Math.abs(p.x - o.x) < 1100 && Math.abs(p.z - o.z) < 1100) return
    o.x = Math.round(p.x / 1024) * 1024; o.z = Math.round(p.z / 1024) * 1024
    this.root.position.set(-o.x, 0, -o.z); this.overlay.position.copy(this.root.position); this.u.uOrigin.value.set(o.x, 0, o.z); this.frame = 0
    for (const c of this.chunks.values()) for (const m of c.parts) m?.matrixWorld.makeTranslation(c.x - o.x, c.y, c.z - o.z)
  }
  /**
   * Chunks that could be seen from the camera's chunk, found by walking from chunk to chunk through open space.
   * Caves nobody can look into are never drawn.
   */
  private findOpen() {
    const p = this.at, cx = Math.floor(p.x) >> 5, cz = Math.floor(p.z) >> 5, cy = Math.max(0, Math.min(CY - 1, Math.floor(p.y) >> 5)), here = chunkKey(cx, cy, cz)
    if (here === this.from && !this.visStale) return
    this.from = here; this.visStale = false
    const R = Math.ceil(this.q.viewDistance / CS) + 1, W = R * 2 + 1, seen = new Uint8Array(W * W * CY), q: number[] = []
    const D = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
    this.open = []
    const visit = (x: number, y: number, z: number, enter: number, went: number) => {
      const i = (y * W + z + R) * W + x + R, bit = enter < 0 ? 63 : 1 << enter
      if ((seen[i] & bit) === bit) return
      if (!seen[i]) { const c = this.chunks.get(chunkKey(cx + x, y, cz + z)); if (c) this.open.push(c) }
      seen[i] |= bit; q.push(x, y, z, enter, went)
    }
    visit(0, cy, 0, -1, 0)
    for (let h = 0; h < q.length; h += 5) {
      const x = q[h], y = q[h + 1], z = q[h + 2], enter = q[h + 3], went = q[h + 4], v = this.vis.get(chunkKey(cx + x, y, cz + z)) ?? ALL_VIS
      for (let d = 0; d < 6; d++) {
        if (went & (1 << (d ^ 1))) continue // sight never doubles back
        if (enter >= 0 && !(v & PAIR[enter][d])) continue
        const nx = x + D[d][0], ny = y + D[d][1], nz = z + D[d][2]
        if (ny < 0 || ny >= CY || nx < -R || nx > R || nz < -R || nz > R) continue
        visit(nx, ny, nz, d ^ 1, went | (1 << d))
      }
    }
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
    U.uPhase.value = ((this.day % 8) + 8) % 8 / 8
    const strength = moon ? THREE.MathUtils.smoothstep(-y, 0.05, 0.25) * (0.09 + 0.11 * (0.5 + 0.5 * Math.cos(U.uPhase.value * 6.2832))) : THREE.MathUtils.smoothstep(y, -0.02, 0.2) * 1.42
    U.uSunCol.value.copy(moon ? v3(0.55, 0.7, 1) : v3(1, 0.92, 0.77).lerp(v3(1, 0.5, 0.22), dusk * 0.85)).multiplyScalar(strength * (1 - R * 0.86))
    const gray = v3(0.34, 0.38, 0.43).multiplyScalar(0.12 + day * 0.9)
    U.uZenith.value.copy(col(0x04060f)).lerp(col(0x3f88ea).multiplyScalar(1.12), day).lerp(col(0x3b4a86), dusk * 0.45).lerp(gray, R * 0.9)
    U.uHorizon.value.copy(col(0x0e1626)).lerp(col(0xb7dcfa).multiplyScalar(1.12), day).lerp(col(0xe7a283), dusk * 0.5 * day).lerp(gray, R * 0.9)
    U.uGlow.value.copy(col(0xff7a35)).multiplyScalar(dusk * 0.95 * (1 - R))
    U.uAmb.value.copy(v3(0.085, 0.11, 0.2)).lerp(v3(0.45, 0.53, 0.66), day).lerp(v3(0.5, 0.4, 0.43), dusk * 0.4 * day).multiplyScalar(1 - R * 0.25)
    U.uNight.value = 1 - THREE.MathUtils.smoothstep(y, -0.2, 0.02)
    U.uRain.value = R
    this.rain.visible = R > 0.05; this.splash.visible = R > 0.05 && this.weather !== 'snow'
    U.uSnow.value = this.weather === 'snow' ? 1 : this.weather === 'rain' ? 0 : U.uSnow.value
  }

  /** How high the topmost thing that stops rain reaches at a place, or less than 0 while that is not known. Set by the game. */
  roofAt: ((x: number, z: number) => number) | null = null
  private roof!: THREE.DataTexture
  private roofOf = new Float64Array(64 * 64).fill(NaN)
  private roofNext = 0
  /** Keeps the heights around the camera at which rain and snow end. A few are looked at again each time, as people build. */
  private shelter() {
    if (!this.roofAt || !this.rain.visible) return
    const d = this.roof.image.data as unknown as Float32Array, X = Math.floor(this.at.x), Z = Math.floor(this.at.z), look = (x: number, z: number) => {
      const i = ((z & 63) << 6) | (x & 63), h = this.roofAt!(x, z)
      this.roofOf[i] = h < 0 ? NaN : x * 1e7 + z
      if (d[i] !== h) { d[i] = h; this.roof.needsUpdate = true }
    }
    for (let z = Z - 26; z <= Z + 26; z++) for (let x = X - 26; x <= X + 26; x++) if (this.roofOf[((z & 63) << 6) | (x & 63)] !== x * 1e7 + z) look(x, z)
    for (let n = 0; n < 90; n++) { const i = (this.roofNext = (this.roofNext + 1) % 2809); look(X - 26 + (i % 53), Z - 26 + Math.floor(i / 53)) }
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
    this.gl.setRenderTarget(this.shadow); this.gl.clear(false, true, false)
    const L = new THREE.OrthographicCamera(), look = new THREE.Matrix4().lookAt(U.uSunDir.value, v3(), v3(0, 1, 0)), inv = look.clone().invert()
    const vis: THREE.Object3D[] = []
    for (const o of [...this.scene.children, ...this.root.children]) if (o !== this.models && o !== this.root && o !== this.chunkRoot && o.visible && o !== (this.camera as THREE.Object3D)) { vis.push(o); o.visible = false }
    const armVis = cam.children.map((c) => c.visible); for (const c of cam.children) c.visible = false
    const eye = v3().copy(cam.position)
    const swap: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []
    this.models.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { swap.push([m, m.material]); m.material = m.userData.noShadow ? m.material : m.userData.depth ? m.userData.depth : this.isData(m) ? this.mat.dCut : m.geometry.getAttribute('fine') ? this.mat.dFine : this.modelDepth; if (m.userData.noShadow) { m.layers.disable(0); m.layers.enable(3) } } })
    for (let i = 0; i < n; i++) {
      const r = splits[i] * 1.08, c = eye.clone().applyMatrix4(inv), step = (2 * r) / ts
      c.x = Math.round(c.x / step) * step; c.y = Math.round(c.y / step) * step; c.applyMatrix4(look)
      L.left = -r; L.right = r; L.top = r; L.bottom = -r; L.near = 1; L.far = 700
      L.position.copy(c).addScaledVector(U.uSunDir.value, 350); L.quaternion.setFromRotationMatrix(look); L.updateMatrixWorld(); L.updateProjectionMatrix()
      const vp = new THREE.Matrix4().multiplyMatrices(L.projectionMatrix, L.matrixWorldInverse)
      this.frustum.setFromProjectionMatrix(vp)
      const ox = n === 1 ? 0 : (i & 1) * 0.5, oy = n === 1 ? 0 : (i >> 1) * 0.5, k = n === 1 ? 0.5 : 0.25
      U.uShadowMat.value[i].set(k, 0, 0, k + ox, 0, k, 0, k + oy, 0, 0, 0.5, 0.5 - 0.0006 * (1 + i), 0, 0, 0, 1).multiply(vp)
      this.shadow.viewport.set(ox * size, oy * size, ts, ts); this.shadow.scissor.set(ox * size, oy * size, ts, ts); this.shadow.scissorTest = true
      for (const b of this.bearers) b.jobs = []
      const [A, B, G, E, H] = this.bearers, sun = U.uSunDir.value, mask = seenAlong(sun.x, sun.y, sun.z)
      for (const ch of this.chunks.values()) {
        if (!ch.sky) continue
        const x = ch.x - this.origin.x, z = ch.z - this.origin.z
        if (!this.inView(x, ch.y, z)) continue
        const [a, b, , g, e, h] = ch.slabs
        if (a) A.jobs.push({ s: a, x, y: ch.y, z, mask })
        if (b && (i < 2 || n === 1)) B.jobs.push({ s: b, x, y: ch.y, z, mask })
        if (g && i === 0 && n > 1) G.jobs.push({ s: g, x, y: ch.y, z, mask })
        if (e) E.jobs.push({ s: e, x, y: ch.y, z, mask })
        if (h) H.jobs.push({ s: h, x, y: ch.y, z, mask })
      }
      this.wear(true)
      this.chunkRoot.children = this.bearers.filter((b) => b.jobs.length)
      this.gl.setRenderTarget(this.shadow)
      this.gl.render(this.scene, L)
      this.wear(false)
    }
    this.shadow.viewport.set(0, 0, size, size); this.shadow.scissorTest = false
    for (const [m, x] of swap) { m.material = x; if (m.userData.noShadow) { m.layers.enable(0); m.layers.disable(3) } }
    for (const o of vis) o.visible = true
    cam.children.forEach((c, i) => (c.visible = armVis[i]))
  }
  private cube = new THREE.Box3()
  private inView(x: number, y: number, z: number) { this.cube.min.set(x - 0.5, y - 0.5, z - 0.5); this.cube.max.set(x + CS + 0.5, y + CS + 0.5, z + CS + 0.5); return this.frustum.intersectsBox(this.cube) }
  private isData = (m: THREE.Mesh) => !!m.geometry.getAttribute('data')

  render(time: number) {
    // Everything is drawn relative to a nearby origin, the camera too, then the camera goes back to where it is.
    this.recenter()
    const p = this.camera.position, x = p.x, z = p.z
    this.at.copy(p); p.x -= this.origin.x; p.z -= this.origin.z; this.camera.updateMatrixWorld()
    this.shelter()
    const timed = this.clock()
    this.draw(time)
    if (timed) (this.gl.getContext() as WebGL2RenderingContext).endQuery(timed)
    p.x = x; p.z = z; this.camera.updateMatrixWorld()
  }
  private at = v3()
  /** Has the shaders built while something else is being waited for. */
  warm() {
    void this.ahead.build(this.recipes(!!this.pack, this.q))
    const was = this.chunkRoot.children; this.chunkRoot.children = [...this.bearers, this.asker]
    for (const depth of [true, false]) { this.wear(depth); this.gl.compile(this.scene, this.camera) }
    this.chunkRoot.children = was
    for (const m of Object.values(this.pass)) { this.quad.material = m; this.gl.compile(this.qscene, this.qcam) }
  }
  /** Resolves once the graphics card has finished what it was given. */
  async settled(limit = 4000) {
    const gl = this.gl.getContext() as WebGL2RenderingContext, s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), t = performance.now()
    gl.flush(); if (!s) return
    while (performance.now() - t < limit) { await new Promise((r) => setTimeout(r, 12)); const a = gl.clientWaitSync(s, 0, 0); if (a === gl.ALREADY_SIGNALED || a === gl.CONDITION_SATISFIED) break }
    gl.deleteSync(s)
  }
  /** Mist that hides where land is still missing, as a distance in blocks. */
  haze = Infinity
  /** How long the graphics card takes for a picture, in milliseconds; 0 where the browser does not tell. */
  gpuMs = 0
  private timer: { ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null; q: WebGLQuery | null; busy: boolean; n: number } | null = null
  private clock() {
    const gl = this.gl.getContext() as WebGL2RenderingContext, t = (this.timer ??= { ext: gl.getExtension('EXT_disjoint_timer_query_webgl2'), q: null, busy: false, n: 0 })
    if (!t.ext || this.shooting) return 0
    if (t.busy) {
      if (!gl.getQueryParameter(t.q!, gl.QUERY_RESULT_AVAILABLE)) return 0
      const ms = gl.getQueryParameter(t.q!, gl.QUERY_RESULT) / 1e6; t.busy = false
      if (!gl.getParameter(t.ext.GPU_DISJOINT_EXT) && ms < 2000) this.gpuMs = this.gpuMs ? this.gpuMs * 0.8 + ms * 0.2 : ms
    }
    if (++t.n % 7) return 0
    gl.beginQuery(t.ext.TIME_ELAPSED_EXT, (t.q ??= gl.createQuery()!)); t.busy = true
    return t.ext.TIME_ELAPSED_EXT
  }
  private draw(time: number) {
    const { gl, camera: cam, u: U, q } = this
    gl.info.reset()
    U.uTime.value = time
    this.root.updateMatrixWorld()
    const eye = U.uCam.value.copy(cam.position)
    if (this.medium) U.uMedium.value.fromArray(this.medium); else U.uMedium.value.set(0, 0, 0, 0)
    { const h = this.medium && this.hull; if (h) { U.uHullQ.value.fromArray(h.q); U.uHullA.value.set(h.a[0], h.a[1], h.a[2], 1); U.uHullB.value.set(h.b[0], h.b[1], h.b[2], h.up) } else U.uHullA.value.w = 0 }
    U.uDeep.value = this.deep
    U.uLampCount.value = Math.min(6, this.lamps.length); U.uSpotCount.value = Math.min(4, this.spots.length)
    for (let i = 0; i < U.uSpotCount.value; i++) { const s = this.spots[i]; U.uSpotAt.value[i].set(s[0] - this.origin.x, s[1], s[2] - this.origin.z, s[3]); U.uSpotTo.value[i].set(s[4], s[5], s[6], s[7]) }
    for (let i = 0; i < U.uLampCount.value; i++) { const l = this.lamps[i]; U.uLamps.value[i].set(l[0] - this.origin.x, l[1], l[2] - this.origin.z, l[3]) }
    const seeing = Math.min(q.viewDistance, this.haze); U.uFog.value.set(seeing * 0.62, seeing * 0.98)
    U.uScale.value = this.rt.height * cam.projectionMatrix.elements[5] * 0.5
    // The single cascade of the lighter presets is redrawn every other frame.
    if (!this.lens && (q.shadows > 1 || this.frame++ % 2 === 0)) { if (this.deep < 0.99) this.shadowPass() }
    const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    U.uInvVP.value.copy(vp).invert()
    this.frustum.setFromProjectionMatrix(vp)
    if (this.lens) this.open = [...this.chunks.values()]; else this.findOpen()
    const list: THREE.Object3D[] = [], far = this.medium ? Math.min(seeing, 4 / this.medium[3]) : seeing
    let seen = 0
    const herbs = Math.max(56, q.viewDistance * 0.5)
    const view: ChunkView[] = (this.view = []), all = this.shooting; this.viewVP.copy(vp)
    if (!all) this.probe.listen()
    const [solid, cut, herb, tiny, tinyCut] = this.bearers
    for (const c of this.open) {
      const x = c.x - this.origin.x, z = c.z - this.origin.z
      if (Math.hypot(x + 16 - eye.x, z + 16 - eye.z) > far + 24 || !this.inView(x, c.y, z)) continue
      c.d = Math.hypot(x + 16 - eye.x, c.y + 16 - eye.y, z + 16 - eye.z); view.push(c)
    }
    view.sort((p, q) => p.d - q.d) // front to back
    for (const b of this.bearers) b.jobs = []
    for (const c of view) {
      if (!all && !this.probe.shows(c)) continue
      seen++
      const x = c.x - this.origin.x, y = c.y, z = c.z - this.origin.z, [a, b, , g, e, h] = c.slabs, w = c.parts[2], k = c.parts[6], mask = seenFrom(eye.x - x, eye.y - y, eye.z - z), put = (to: Job[], s: Slab) => to.push({ s, x, y, z, mask })
      if (a) put(solid.jobs, a)
      if (b) put(cut.jobs, b)
      if (g && Math.hypot(x + 16 - eye.x, z + 16 - eye.z) < herbs) put(herb.jobs, g)
      if (e) put(tiny.jobs, e)
      if (h) put(tinyCut.jobs, h)
      for (const m of [w, k]) if (m) { m.renderOrder = 10 + (1 - Math.min(1, c.d / 1000)); list.push(m) }
    }
    for (const b of this.bearers) if (b.jobs.length) list.push(b)
    if (!all) list.push(this.asker)
    this.chunkRoot.children = list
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
      this.bloom.forEach((b, i) => { const d = P.down.uniforms; d.uTex.value = src.texture; d.uPx.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i ? 0 : 1; d.uWide.value = i || this.bloom.length > 4 ? 0 : 1; this.drawPass(P.down, b); src = b })
      for (let i = this.bloom.length - 1; i > 0; i--) { const d = P.up.uniforms, b = this.bloom[i]; d.uTex.value = b.texture; d.uPx.value.set(1 / b.width, 1 / b.height); this.drawPass(P.up, this.bloom[i - 1]) }
    }
    const f = P.final.uniforms, sun = v3().copy(eye).addScaledVector(U.uRealSun.value, 500).project(this.flat(vp))
    const shaft = q.shafts && U.uRealSun.value.y > -0.05 && !this.medium && sun.z < 1 && Math.abs(sun.x) < 1.6 && Math.abs(sun.y) < 1.6 ? (1 - U.uRain.value) * (1 - this.deep) * 0.34 : 0
    f.uShaftCol.value.copy(U.uSunCol.value).multiplyScalar(shaft)
    if (shaft > 0) { const h = P.shaft.uniforms; h.uDepth.value = this.rt.depthTexture; h.uSun.value.set(sun.x * 0.5 + 0.5, sun.y * 0.5 + 0.5); this.drawPass(P.shaft, this.shaft); f.uShaft.value = this.shaft.texture } else f.uShaft.value = this.black
    f.uSat.value = q.saturation
    f.uTex.value = this.rt.texture; f.uBloom.value = q.bloom ? this.bloom[0].texture : this.black; f.uBloomK.value = this.bloom.length > 4 ? 0.16 : 0.2; f.uAoOn.value = q.ssao ? 1 : 0; f.uAo.value = q.ssao ? this.ao2.texture : this.black
    f.uExposure.value = 0.74 + U.uNight.value * 0.45
    if (q.aa === 'fxaa') {
      this.drawPass(P.final, this.ldr)
      P.fxaa.uniforms.uTex.value = this.ldr.texture; P.fxaa.uniforms.uPx.value.set(1 / W, 1 / H)
      this.drawPass(P.fxaa, null)
    } else this.drawPass(P.final, this.lens?.to ?? null)
    if (!this.shooting && this.overlay.children.length) { U.uSceneDepth.value = this.rt.depthTexture; U.uRes.value.set(W, H); gl.setRenderTarget(null); gl.render(this.over, cam) }
  }
  private shooting = false
  /** While a camera takes its picture: into what, and how far it sees. */
  private lens: { to: THREE.WebGLRenderTarget; far: number } | null = null
  private eyeRt: THREE.WebGLRenderTarget | null = null
  /** The picture a camera somewhere else has right now. Shadows stay as they are, and glow, haze of light and the like are left out. */
  peek(o: { p: number[]; q: number[]; fov: number; to: THREE.WebGLRenderTarget; far: number; medium: Renderer['medium']; deep: number; hide: THREE.Object3D[] }, time: number) {
    const cam = this.camera, U = this.u, W = o.to.width, H = o.to.height, was = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, a: cam.aspect, near: cam.near, rt: this.rt, quality: this.q, view: this.view, medium: this.medium, hull: this.hull, deep: this.deep, haze: this.haze, open: this.open, stats: this.stats, vp: this.viewVP.clone(), on: U.uScale.value }
    if (!this.eyeRt || this.eyeRt.width !== W || this.eyeRt.height !== H) { this.eyeRt?.depthTexture?.dispose(); this.eyeRt?.dispose(); this.eyeRt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType), generateMipmaps: false }) }
    const off = [...o.hide, ...cam.children].map((m) => [m, m.visible] as const); for (const [m] of off) m.visible = false
    cam.position.set(o.p[0] - this.origin.x, o.p[1], o.p[2] - this.origin.z); cam.quaternion.set(o.q[0], o.q[1], o.q[2], o.q[3]); cam.fov = o.fov; cam.aspect = W / H; cam.near = 0.12; cam.updateProjectionMatrix(); cam.updateMatrixWorld()
    this.rt = this.eyeRt; this.medium = o.medium; this.hull = null; this.deep = o.deep; this.q = { ...this.q, ssao: false, bloom: false, shafts: false, aa: 'off', viewDistance: Math.min(o.far, this.q.viewDistance) }
    this.lens = { to: o.to, far: o.far }; this.shooting = true
    try { this.draw(time) } finally {
      this.lens = null; this.shooting = false; this.rt = was.rt; this.q = was.quality; this.medium = was.medium; this.hull = was.hull; this.deep = was.deep; this.haze = was.haze; this.view = was.view; this.open = was.open; this.stats = was.stats; this.viewVP.copy(was.vp)
      for (const [m, v] of off) m.visible = v
      cam.position.copy(was.p); cam.quaternion.copy(was.q); cam.fov = was.fov; cam.aspect = was.a; cam.near = was.near; cam.updateProjectionMatrix(); cam.updateMatrixWorld()
    }
  }
  labelMaterial(map: THREE.Texture) {
    return this.raw(S.LABEL_VS, S.LABEL_FS, { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }, { uMap: { value: map }, uOpacity: { value: 1 } })
  }

  private flat(vp: THREE.Matrix4) { const c = new THREE.Camera(); c.projectionMatrix.copy(vp); return c }
  /** Direction from the camera through a point of the screen, −1 to 1 each way. */
  ray(x: number, y: number) { const c = this.camera; return v3(x, y, 0.5).applyMatrix4(c.projectionMatrixInverse).normalize().applyQuaternion(c.quaternion) }

  /** A JPEG of the current view at a fixed size. */
  capture(w: number, h: number, time: number, quality = 0.82): string {
    const { w: ow, h: oh } = this, scale = this.q.scale, fov = this.camera.fov
    this.q.scale = 1 / Math.min(window.devicePixelRatio || 1, 2)
    this.camera.fov = 70
    this.resize(w, h, true)
    this.shooting = true; this.render(time); this.shooting = false
    const c = document.createElement('canvas'); c.width = w; c.height = h
    c.getContext('2d')!.drawImage(this.canvas, 0, 0, w, h)
    this.q.scale = scale; this.camera.fov = fov
    this.resize(ow, oh, true); this.render(time)
    return c.toDataURL('image/jpeg', quality)
  }
  dispose() {
    this.clearChunks(); this.land.dispose(); this.probe.dispose()
    for (const t of [this.rt, this.ldr, this.ao, this.ao2, this.shaft, this.shadow, ...this.bloom]) t?.dispose()
    this.tiles.dispose(); this.tint.dispose(); this.roof.dispose(); this.gl.dispose(); this.gl.forceContextLoss()
  }
}
