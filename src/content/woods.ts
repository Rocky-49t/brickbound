/** The colors of every kind of wood, from the gaps between planks to where the light falls. */
export const TONES: Record<string, string[]> = {
  oak: ['#7d5a30', '#a47a45', '#b78a52', '#c59a60', '#d0a86e'], birch: ['#a08c62', '#cfba89', '#dcc99b', '#e5d5ab', '#eee0bb'], walnut: ['#34221a', '#4c3226', '#5a3c2d', '#684736', '#755240'],
  pine: ['#6a4a2c', '#8a6239', '#9a7043', '#a97e4d', '#b78c5a'], kapok: ['#6d4630', '#96644a', '#a87256', '#b88163', '#c69173'], acacia: ['#7a3a1f', '#a9552f', '#b9623a', '#c67046', '#d18055'], redwood: ['#4f2118', '#743226', '#85402f', '#964d39', '#a65b45'],
  maple: ['#8f5a34', '#bd8152', '#cb9161', '#d79f70', '#e1ae82'], cherry: ['#8c4a4c', '#c98382', '#d99795', '#e4aaa6', '#edbcb6'], palm: ['#8f7040', '#bd9a5f', '#cba96e', '#d8b87f', '#e3c691'],
}
/** A color made darker or lighter by a factor. */
export const shade = (c: string, k: number) => '#' + [1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(c.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('')
