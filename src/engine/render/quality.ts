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
