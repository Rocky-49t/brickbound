import * as THREE from 'three'

/** What a shader is made from. */
export interface Recipe { vs: string; fs: string; defines: Record<string, unknown> }

/**
 * Has shaders built before anything is drawn with them. The first picture with a new shader otherwise waits for it,
 * which can take a good part of a second. three.js shares shaders between materials that are made from the same
 * source, for as long as one of them exists: the spare ones here never go away, so whatever appears later finds its own.
 */
export class Ahead {
  private spare = new Map<string, THREE.Mesh>()
  private empty = new THREE.BufferGeometry()
  private names = new Map<string, number>()
  constructor(private gl: THREE.WebGLRenderer, private cam: THREE.Camera) {}
  private name(s: string) { let n = this.names.get(s); if (n === undefined) this.names.set(s, (n = this.names.size)); return n }
  /** Resolves once all of these can be drawn with. */
  async build(list: Recipe[]): Promise<void> {
    const scene = new THREE.Scene(); scene.matrixWorldAutoUpdate = false
    for (const r of list) {
      const key = `${this.name(r.vs)}|${this.name(r.fs)}|${Object.entries(r.defines).map((e) => e.join('=')).sort().join()}`
      if (this.spare.has(key)) continue
      const m = new THREE.Mesh(this.empty, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: r.vs, fragmentShader: r.fs, defines: r.defines }))
      this.spare.set(key, m); scene.add(m)
    }
    if (scene.children.length) await this.gl.compileAsync(scene, this.cam)
  }
}
