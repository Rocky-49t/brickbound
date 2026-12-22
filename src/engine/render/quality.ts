export interface Quality {
  clouds: 0 | 1 | 2 | 3 // off, blocky, blocky with depth, soft
  shadows: 0 | 1 | 3 | 4
  sway: boolean
  bloom: boolean
  ssao: boolean
  shafts: boolean
  aa: 'off' | 'fxaa' | 'msaa'
  viewDistance: number // blocks
  scale: number
  brightness: number
  saturation: number
}
export const PRESETS: Record<'low' | 'medium' | 'high' | 'ultra', Quality> = {
  low: { clouds: 1, shadows: 0, sway: false, bloom: false, ssao: false, shafts: false, aa: 'off', viewDistance: 128, scale: 0.85, brightness: 0.5, saturation: 1.15 },
  medium: { clouds: 1, shadows: 1, sway: true, bloom: true, ssao: false, shafts: false, aa: 'fxaa', viewDistance: 192, scale: 1, brightness: 0.5, saturation: 1.15 },
  high: { clouds: 2, shadows: 3, sway: true, bloom: true, ssao: true, shafts: true, aa: 'fxaa', viewDistance: 320, scale: 1, brightness: 0.5, saturation: 1.15 },
  ultra: { clouds: 2, shadows: 4, sway: true, bloom: true, ssao: true, shafts: true, aa: 'msaa', viewDistance: 448, scale: 1, brightness: 0.5, saturation: 1.15 },
}
