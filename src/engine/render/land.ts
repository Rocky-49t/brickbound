import * as THREE from 'three'
import { runs } from '../facing'

/** The faces of one chunk and one kind of material on the graphics card. */
export interface Slab { vao: WebGLVertexArrayObject; buf: WebGLBuffer; quads: number; cut: number[]; wide: boolean }
/** Something to draw: where it is, seen from the origin, and which of its faces. */
export interface Job { s: Slab; x: number; y: number; z: number; mask: number }

/** Keeps the faces of all chunks and draws them without going through the scene, which costs far less time for each. */
export class Land {
  private short: WebGLBuffer | null = null
  private long: WebGLBuffer | null = null
  private longQuads = 0
  constructor(private gl: WebGL2RenderingContext) {}

  private index(quads: number, wide: boolean) {
    const gl = this.gl, fill = <T extends Uint16Array | Uint32Array>(a: T) => { for (let q = 0, i = 0; i < a.length; q += 4) { a[i++] = q; a[i++] = q + 1; a[i++] = q + 2; a[i++] = q; a[i++] = q + 2; a[i++] = q + 3 } return a }
    if (!wide) {
      if (this.short) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.short)
      else { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, (this.short = gl.createBuffer())); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, fill(new Uint16Array(NARROW * 6)), gl.STATIC_DRAW) }
    } else if (this.long && this.longQuads >= quads) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.long)
    else { this.longQuads = Math.max(quads, this.longQuads * 2, 32768); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, (this.long = gl.createBuffer())); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, fill(new Uint32Array(this.longQuads * 6)), gl.STATIC_DRAW) }
  }
  make(data: Uint32Array, per: 2 | 4, cut: number[]): Slab {
    const gl = this.gl, quads = data.length / (per * 4), wide = quads > NARROW, was = gl.getParameter(gl.VERTEX_ARRAY_BINDING), vao = gl.createVertexArray()!, buf = gl.createBuffer()!
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0); gl.vertexAttribIPointer(0, per, gl.UNSIGNED_INT, 0, 0)
    this.index(quads, wide)
    gl.bindVertexArray(was); gl.bindBuffer(gl.ARRAY_BUFFER, null)
    return { vao, buf, quads, cut, wide }
  }
  free(s: Slab) { this.gl.deleteVertexArray(s.vao); this.gl.deleteBuffer(s.buf) }
  dispose() { this.gl.deleteBuffer(this.short); this.gl.deleteBuffer(this.long); this.short = this.long = null }
}
const NARROW = 16383 // more faces than this need larger numbers for their corners

/**
 * Stands in the scene for all chunks that share a material. It draws nothing to speak of itself, but by then
 * the material is set up, and the chunks follow with the same one.
 */
export class Bearer extends THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  jobs: Job[] = []
  constructor(attribute: 'data' | 'fine', material: THREE.Material, order: number) {
    const g = new THREE.BufferGeometry(), per = attribute === 'data' ? 2 : 4
    g.setAttribute(attribute, new THREE.BufferAttribute(new Uint32Array(per * 3), per)); g.boundingSphere = new THREE.Sphere()
    super(g, material)
    this.renderOrder = order; this.frustumCulled = false; this.matrixAutoUpdate = this.matrixWorldAutoUpdate = false
  }
  override onAfterRender = (r: THREE.WebGLRenderer, _s: THREE.Scene, _c: THREE.Camera, _g: THREE.BufferGeometry, material: THREE.Material) => {
    if (!this.jobs.length) return
    const gl = r.getContext() as WebGL2RenderingContext, at = (r.properties.get(material) as { currentProgram: { getUniforms(): { map: Record<string, { addr: WebGLUniformLocation }> } } }).currentProgram.getUniforms().map.modelMatrix.addr
    const was = gl.getParameter(gl.VERTEX_ARRAY_BINDING), info = r.info.render, M = MAT
    for (const j of this.jobs) {
      runs(j.s.cut, j.mask, RUNS)
      if (!RUNS.length) continue
      M[12] = j.x; M[13] = j.y; M[14] = j.z
      gl.uniformMatrix4fv(at, false, M); gl.bindVertexArray(j.s.vao)
      for (let i = 0; i < RUNS.length; i += 2) { gl.drawElements(gl.TRIANGLES, RUNS[i + 1] * 6, j.s.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, RUNS[i] * (j.s.wide ? 24 : 12)); info.calls++; info.triangles += RUNS[i + 1] * 2 }
    }
    // Everything is put back the way the scene believes it to be.
    gl.uniformMatrix4fv(at, false, this.matrixWorld.elements); gl.bindVertexArray(was)
  }
}

/** A chunk as the probe sees it. `hidden` is what the last answer said. */
export interface Probed { x: number; y: number; z: number; d: number; hidden: boolean; viewed: number; asked: WebGLQuery | null; turn: number }

/**
 * Asks the graphics card which chunks lie behind others, by drawing their outlines unseen against what is there already.
 * Answers come a few frames later. Until then a chunk counts as visible, and near ones always do.
 */
export class Probe {
  private program: WebGLProgram | null = null
  private at: WebGLUniformLocation | null = null
  private vp: WebGLUniformLocation | null = null
  private vao: WebGLVertexArrayObject | null = null
  private free: WebGLQuery[] = []
  private open: Probed[] = []
  frame = 0
  constructor(private r: THREE.WebGLRenderer) {}
  private setup(gl: WebGL2RenderingContext) {
    const p = gl.createProgram()!, add = (t: number, s: string) => { const h = gl.createShader(t)!; gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h) }
    add(gl.VERTEX_SHADER, `#version 300 es
uniform mat4 uVP; uniform vec3 uAt;
const int C[36] = int[36](0,1,3,0,3,2,4,6,7,4,7,5,0,4,5,0,5,1,2,3,7,2,7,6,0,2,6,0,6,4,1,5,7,1,7,3);
void main() { int c = C[gl_VertexID]; gl_Position = uVP * vec4(uAt - 1.5 + 35.0 * vec3(float(c & 1), float((c >> 1) & 1), float(c >> 2)), 1.0); }`)
    add(gl.FRAGMENT_SHADER, `#version 300 es
precision lowp float; out vec4 o; void main() { o = vec4(1.0); }`)
    gl.linkProgram(p); this.program = p; this.at = gl.getUniformLocation(p, 'uAt'); this.vp = gl.getUniformLocation(p, 'uVP'); this.vao = gl.createVertexArray()
  }
  /** Takes in the answers that have arrived. */
  listen() {
    this.frame++
    const gl = this.r.getContext() as WebGL2RenderingContext
    let n = 0
    for (const c of this.open) {
      if (!c.asked) continue
      if (gl.getQueryParameter(c.asked, gl.QUERY_RESULT_AVAILABLE)) { c.hidden = !gl.getQueryParameter(c.asked, gl.QUERY_RESULT); this.free.push(c.asked); c.asked = null } else this.open[n++] = c
    }
    this.open.length = n
  }
  /** Notes that a chunk is in the field of view, and says whether to draw it. */
  shows(c: Probed) {
    if (c.viewed < this.frame - 1 || c.d < NEAR) { c.hidden = false; c.turn = 0 }
    c.viewed = this.frame
    return !c.hidden
  }
  /** Asks again about some of the chunks in view; hidden ones each time, so that they come back at once. */
  ask(list: Probed[], vp: THREE.Matrix4, ox: number, oz: number) {
    const gl = this.r.getContext() as WebGL2RenderingContext, st = this.r.state, was = gl.getParameter(gl.VERTEX_ARRAY_BINDING)
    if (!this.program) this.setup(gl)
    st.useProgram(this.program!); st.setBlending(THREE.NoBlending); st.buffers.color.setMask(false); st.buffers.depth.setMask(false); st.buffers.depth.setTest(true); st.buffers.depth.setFunc(THREE.LessEqualDepth); st.disable(gl.CULL_FACE)
    gl.bindVertexArray(this.vao); gl.uniformMatrix4fv(this.vp, false, vp.elements)
    for (const c of list) {
      if (c.d < NEAR || c.asked || (!c.hidden && c.turn-- > 0)) continue
      c.turn = 9 + (c.x >> 5 ^ c.z >> 5) % 4
      const q = this.free.pop() ?? gl.createQuery()!
      gl.uniform3f(this.at, c.x - ox, c.y, c.z - oz)
      gl.beginQuery(gl.ANY_SAMPLES_PASSED, q); gl.drawArrays(gl.TRIANGLES, 0, 36); gl.endQuery(gl.ANY_SAMPLES_PASSED)
      c.asked = q; this.open.push(c)
    }
    gl.bindVertexArray(was); st.buffers.color.setMask(true); st.buffers.depth.setMask(true); st.enable(gl.CULL_FACE)
  }
  dispose() { const gl = this.r.getContext() as WebGL2RenderingContext; for (const q of this.free) gl.deleteQuery(q); for (const c of this.open) if (c.asked) gl.deleteQuery(c.asked); this.free = []; this.open = []; if (this.program) gl.deleteProgram(this.program); this.program = null }
}
const NEAR = 52
const RUNS: number[] = [], MAT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
