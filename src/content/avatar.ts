// Avatar parts. Shapes are boxes in "pixels"; a figure is 32 pixels tall.
export type Slot = 'hair' | 'hat' | 'face' | 'shirt' | 'pants' | 'shoes' | 'back'
export const SLOTS_A: Slot[] = ['hair', 'hat', 'face', 'shirt', 'pants', 'shoes', 'back']
/** x0,y0,z0,x1,y1,z1,colour. Colours: #hex, c1, c2, skin, or !#hex for glowing. Front is +z. */
export type ABox = [number, number, number, number, number, number, string, number?]
/** What a box is made of: decides how its pixels vary. 0 is plain. */
export const MAT = { skin: 1, cloth: 2, hair: 3, metal: 4, leather: 5, gem: 6, ember: 7, knit: 8 } as const
export type Limb = 'head' | 'torso' | 'armU' | 'armL' | 'legU' | 'legL'
export interface Part {
  id: string; slot: Slot; name: string; price: number
  boxes?: Partial<Record<Limb, ABox[]>>
  /** Whole-limb recolour applied before boxes. */
  tint?: Partial<Record<Limb, string>>
  face?: string[] // 9 wide pixel rows, top first
}
export interface Avatar { skin: string; parts: Partial<Record<Slot, string>>; colors: Partial<Record<Slot, [string, string]>> }

export const SKINS = ['#ffe0c7', '#f6c9a3', '#e5ac7c', '#c98a58', '#a66a3e', '#7c4a2b', '#563321', '#8fc27a', '#7fb4e0', '#c99be0', '#c9ced6', '#f2d24a']

const cap: ABox[] = [[-4.8, 6.4, -4.8, 4.8, 9.6, 4.8, 'c1']]
const P: Part[] = []
const p = (slot: Slot, id: string, name: string, price: number, o: Omit<Part, 'id' | 'slot' | 'name' | 'price'> = {}) => P.push({ id, slot, name, price, ...o })

// Hair ----------------------------------------------------------------------
p('hair', 'hair_none', 'No Hair', 0)
p('hair', 'hair_short', 'Neat Crop', 0, { boxes: { head: [...cap, [-4.8, 3, -4.9, 4.8, 7, -3, 'c1'], [-4.9, 4.5, -4, -4.3, 7, 1.5, 'c1'], [4.3, 4.5, -4, 4.9, 7, 1.5, 'c1'], [-4.8, 6.6, 4, 2, 8, 5.1, 'c1']] } })
p('hair', 'hair_bob', 'Bob', 0, { boxes: { head: [...cap, [-5, 1, -5, 5, 7, -2, 'c1'], [-5.1, 1, -3, -4.2, 7, 3, 'c1'], [4.2, 1, -3, 5.1, 7, 3, 'c1'], [-4.8, 6.4, 4, 4.8, 8, 5.1, 'c1']] } })
p('hair', 'hair_long', 'Long & Straight', 0, { boxes: { head: [...cap, [-5, -5, -5.4, 5, 7, -3.4, 'c1'], [-5.1, -1, -4, -4.2, 7, 2.5, 'c1'], [4.2, -1, -4, 5.1, 7, 2.5, 'c1'], [-1, 6.6, 4, 4.8, 8.4, 5.1, 'c1']] } })
p('hair', 'hair_spiky', 'Spikes', 0, { boxes: { head: [...cap, [-4.8, 3.5, -4.9, 4.8, 7, -3, 'c1'], [-4, 9, -3, -2, 11.5, -1, 'c1'], [-1, 9, -1, 1, 12.4, 1, 'c1'], [2, 9, -3, 4, 11.2, -1, 'c1'], [-3.6, 9, 1.5, -1.8, 11, 3.5, 'c1'], [1.6, 9, 1.5, 3.6, 11.4, 3.5, 'c1'], [-1, 9, -4.6, 1, 11.6, -3, 'c1']] } })
p('hair', 'hair_curly', 'Curls', 0, { boxes: { head: [[-5.4, 6, -5.4, 5.4, 10.6, 4.6, 'c1'], [-6, 3, -4.6, -4.3, 8.4, 2.6, 'c1'], [4.3, 3, -4.6, 6, 8.4, 2.6, 'c1'], [-4.6, 2, -6, 4.6, 8.6, -4, 'c1'], [-3.6, 7, 4, 3.6, 9.6, 5.6, 'c1'], [-3, 10, -3, 3, 11.4, 2.6, 'c1']] } })
p('hair', 'hair_tail', 'Ponytail', 0, { boxes: { head: [...cap, [-4.8, 4.5, -4.9, 4.8, 7, -3.5, 'c1'], [-1.4, 5, -7, 1.4, 8, -4.5, 'c2'], [-1.6, -2.5, -8, 1.6, 6.5, -5.6, 'c1'], [-4.8, 6.8, 4, 1, 8.4, 5.1, 'c1']] } })
p('hair', 'hair_bun', 'Top Bun', 0, { boxes: { head: [...cap, [-4.8, 4, -4.9, 4.8, 7, -3.5, 'c1'], [-2.4, 9.4, -3.4, 2.4, 12.6, 1.4, 'c1'], [-1.8, 9.2, -2.8, 1.8, 9.9, 0.8, 'c2']] } })
p('hair', 'hair_mohawk', 'Mohawk', 60, { boxes: { head: [[-1.2, 8.8, -5, 1.2, 12.8, 4.8, 'c1'], [-1.2, 3, -6, 1.2, 9, -4.4, 'c1'], [-1.2, 11.6, -3, 1.2, 14, 3, 'c2']] } })
p('hair', 'hair_braids', 'Twin Braids', 80, { boxes: { head: [...cap, [-4.8, 3, -4.9, 4.8, 7, -3, 'c1'], [-6, -3, -1.6, -4.3, 5, 0.6, 'c1'], [4.3, -3, -1.6, 6, 5, 0.6, 'c1'], [-6.2, -4, -1.8, -4.1, -2.6, 0.8, 'c2'], [4.1, -4, -1.8, 6.2, -2.6, 0.8, 'c2'], [-4.8, 6.6, 4, 4.8, 8, 5.1, 'c1']] } })
p('hair', 'hair_flame', 'Living Flame', 400, { boxes: { head: [[-4.8, 7, -4.8, 4.8, 9.6, 4.8, '!#ff7a24'], [-3.6, 9.4, -3.6, 3.6, 11.6, 3.2, '!#ff9d2e'], [-2, 11.4, -2.4, 2.4, 13.6, 1.6, '!#ffc545'], [-0.6, 13.4, -1.4, 1.2, 15.4, 0.4, '!#ffe89a'], [-4.8, 3.6, -5, 4.8, 7.4, -4, '!#ff7a24']] } })
// Hats ----------------------------------------------------------------------
p('hat', 'hat_none', 'No Hat', 0)
p('hat', 'hat_cap', 'Ball Cap', 0, { boxes: { head: [[-5, 7, -5, 5, 10.2, 5, 'c1'], [-4.4, 7, 4.8, 4.4, 7.7, 8.6, 'c2'], [-0.6, 10.1, -0.6, 0.6, 10.7, 0.6, 'c2']] } })
p('hat', 'hat_beanie', 'Beanie', 0, { boxes: { head: [[-5.1, 6.4, -5.1, 5.1, 8.4, 5.1, 'c2'], [-4.9, 8.2, -4.9, 4.9, 11, 4.9, 'c1'], [-1.3, 10.9, -1.3, 1.3, 13, 1.3, 'c2']] } })
p('hat', 'hat_hard', 'Hard Hat', 0, { boxes: { head: [[-5.2, 7.2, -5.2, 5.2, 10.4, 5.2, '#f2c12e'], [-5.6, 7, -5.6, 5.6, 7.7, 7, '#e3b022'], [-1, 10.2, -5, 1, 11.2, 5, '#ffd65a']] } })
p('hat', 'hat_bucket', 'Bucket Hat', 40, { boxes: { head: [[-4.9, 7.4, -4.9, 4.9, 10.6, 4.9, 'c1'], [-6.6, 6.6, -6.6, 6.6, 7.6, 6.6, 'c1'], [-5, 7.6, -5, 5, 8.4, 5, 'c2']] } })
p('hat', 'hat_party', 'Party Cone', 50, { boxes: { head: [[-3.2, 9, -3.2, 3.2, 10.8, 3.2, 'c1'], [-2.4, 10.8, -2.4, 2.4, 12.6, 2.4, 'c2'], [-1.6, 12.6, -1.6, 1.6, 14.4, 1.6, 'c1'], [-1.1, 14.4, -1.1, 1.1, 16.2, 1.1, '#fff4c4']] } })
p('hat', 'hat_phones', 'Headphones', 90, { boxes: { head: [[-5.6, 2.6, -1.8, -4.4, 6.6, 1.8, 'c1'], [4.4, 2.6, -1.8, 5.6, 6.6, 1.8, 'c1'], [-6.2, 3.2, -1.2, -5.5, 6, 1.2, 'c2'], [5.5, 3.2, -1.2, 6.2, 6, 1.2, 'c2'], [-5.6, 6.4, -0.8, -4.9, 10.4, 0.8, '#2b2e35'], [4.9, 6.4, -0.8, 5.6, 10.4, 0.8, '#2b2e35'], [-5.6, 10, -0.8, 5.6, 10.9, 0.8, '#2b2e35']] } })
p('hat', 'hat_ears', 'Cat Ears', 100, { boxes: { head: [[-4.6, 9, -0.8, -1.8, 11, 0.8, 'c1'], [-4.2, 11, -0.8, -2.6, 12.4, 0.8, 'c1'], [1.8, 9, -0.8, 4.6, 11, 0.8, 'c1'], [2.6, 11, -0.8, 4.2, 12.4, 0.8, 'c1'], [-3.9, 9.4, 0.7, -2.5, 11, 1, 'c2'], [2.5, 9.4, 0.7, 3.9, 11, 1, 'c2']] } })
p('hat', 'hat_chef', 'Chef Hat', 100, { boxes: { head: [[-4.8, 8, -4.8, 4.8, 10.6, 4.8, '#f7f6f2'], [-5.6, 10.6, -5.6, 5.6, 14, 5.6, '#ffffff'], [-4, 14, -4, 4, 15, 4, '#f3f2ee']] } })
p('hat', 'hat_flower', 'Flower Crown', 120, { boxes: { head: [[-5.1, 7.6, -5.1, 5.1, 8.6, 5.1, '#4f8c46'], ...([[-4, 5, '#ef6b62'], [0, 5.3, '#f7f3ea'], [4, 5, '#f0c13b'], [-5.2, 0, '#8aa2f0'], [5.2, 0, '#ef8fbd'], [-3, -5.2, '#f0c13b'], [3, -5.2, '#ef6b62']] as [number, number, string][]).map(([x, z, c]) => [x - 1.1, 7.3, z - 0.8, x + 1.1, 9.3, z + 0.8, c] as ABox)] } })
p('hat', 'hat_top', 'Top Hat', 150, { boxes: { head: [[-6.4, 8.4, -6.4, 6.4, 9.2, 6.4, '#23252c'], [-4.4, 9.2, -4.4, 4.4, 16, 4.4, '#2b2e36'], [-4.5, 9.2, -4.5, 4.5, 10.8, 4.5, 'c1']] } })
p('hat', 'hat_prop', 'Propeller Cap', 180, { boxes: { head: [[-5, 7, -5, 0, 10.2, 5, '#d8453c'], [0, 7, -5, 5, 10.2, 5, '#3f7fd6'], [-4, 7, 4.8, 4, 7.6, 7.6, '#f1c232'], [-0.4, 10, -0.4, 0.4, 12, 0.4, '#8a9097'], [-4.4, 11.6, -0.7, 4.4, 12.1, 0.7, '#f1c232']] } })
p('hat', 'hat_wizard', 'Star Mage Hat', 220, { boxes: { head: [[-7, 7.6, -7, 7, 8.5, 7, 'c1'], [-4.6, 8.4, -4.6, 4.6, 11.4, 4.6, 'c1'], [-4.7, 8.5, -4.7, 4.7, 9.6, 4.7, 'c2'], [-3.2, 11.4, -3.4, 3.2, 14.4, 2.6, 'c1'], [-1.8, 14.4, -3.4, 1.8, 17, 0.6, 'c1'], [-1, 16.6, -4.6, 1, 18.4, -1.4, 'c1'], [-0.9, 11.8, 2.4, 0.9, 13.6, 3, '!#ffe27a']] } })
p('hat', 'hat_horns', 'Ember Horns', 260, { boxes: { head: [[-6.2, 7, -1.2, -4.2, 9.4, 1.2, '#4a2d2a'], [-7.4, 8.8, -1, -5.6, 12, 1, '#6e3b33'], [-7, 11.8, -0.7, -5.6, 14, 0.7, '!#ff8a3a'], [4.2, 7, -1.2, 6.2, 9.4, 1.2, '#4a2d2a'], [5.6, 8.8, -1, 7.4, 12, 1, '#6e3b33'], [5.6, 11.8, -0.7, 7, 14, 0.7, '!#ff8a3a']] } })
p('hat', 'hat_halo', 'Halo', 350, { boxes: { head: [[-4.6, 12, -4.6, 4.6, 12.9, -3.2, '!#ffe89a'], [-4.6, 12, 3.2, 4.6, 12.9, 4.6, '!#ffe89a'], [-4.6, 12, -3.2, -3.2, 12.9, 3.2, '!#ffe89a'], [3.2, 12, -3.2, 4.6, 12.9, 3.2, '!#ffe89a']] } })
p('hat', 'hat_crown', 'Brick Crown', 500, { boxes: { head: [[-5.1, 8, -5.1, 5.1, 10, 5.1, '#edbd3c'], ...([[-4.4, 4.4], [0, 4.6], [4.4, 4.4], [-4.4, -4.4], [4.4, -4.4], [0, -4.6], [-4.6, 0], [4.6, 0]] as [number, number][]).map(([x, z]) => [x - 0.9, 10, z - 0.7, x + 0.9, 12.4, z + 0.7, '#f7d267'] as ABox), [-0.9, 8.4, 5, 0.9, 9.7, 5.5, '!#ff5a6e'], [-4, 8.5, 5, -2.8, 9.5, 5.4, '!#58c7f0'], [2.8, 8.5, 5, 4, 9.5, 5.4, '!#58c7f0']] } })
p('hat', 'hat_space', 'Astro Helmet', 450, { boxes: { head: [[-6, -0.6, -6, 6, 10.6, 3, '#eef1f5'], [-6, 9, 3, 6, 10.6, 6, '#eef1f5'], [-6, -0.6, 3, 6, 1, 6, '#eef1f5'], [-6, 1, 3, -5, 9, 6, '#cfd6df'], [5, 1, 3, 6, 9, 6, '#cfd6df'], [5.8, 3, -1.6, 6.8, 6.4, 1.6, 'c1'], [-6.8, 3, -1.6, -5.8, 6.4, 1.6, 'c1']] } })
// Faces: . skin, # dark, w white, m mouth, b blush, g glow, s shades, r red, k grey --------------------
p('face', 'face_smile', 'Smile', 0, { face: ['.........', '.........', '.........', '..#...#..', '..#...#..', '.........', '..#...#..', '...###...', '.........'] })
p('face', 'face_grin', 'Big Grin', 0, { face: ['.........', '.........', '..#...#..', '..#...#..', '.........', '..#####..', '..wwwww..', '...mmm...', '.........'] })
p('face', 'face_calm', 'Calm', 0, { face: ['.........', '.........', '.........', '.w#...#w.', '.w#...#w.', '.........', '.........', '...###...', '.........'] })
p('face', 'face_blush', 'Rosy', 0, { face: ['.........', '.........', '.........', '..#...#..', '..#...#..', '.b.....b.', '.b.#.#.b.', '....#....', '.........'] })
p('face', 'face_wink', 'Wink', 0, { face: ['.........', '.........', '.........', '..#......', '..#..###.', '.........', '..#...#..', '...###...', '.........'] })
p('face', 'face_freckle', 'Freckles', 0, { face: ['.........', '.........', '.........', '..#...#..', '..#...#..', '.k.k.k.k.', '..k...k..', '..#####..', '.........'] })
p('face', 'face_sleepy', 'Sleepy', 30, { face: ['.........', '.........', '.........', '.........', '.###.###.', '.........', '....#....', '...#.#...', '....#....'] })
p('face', 'face_shock', 'Astonished', 30, { face: ['.........', '..#...#..', '.w#w.w#w.', '.www.www.', '.........', '....#....', '...###...', '...###...', '....#....'] })
p('face', 'face_shades', 'Cool Shades', 120, { face: ['.........', '.........', 'sssssssss', '.sws.sws.', '.sss.sss.', '.........', '.........', '...####..', '.........'] })
p('face', 'face_cat', 'Whiskers', 120, { face: ['.........', '.........', '..#...#..', '..#...#..', '.........', '##..b..##', '...#.#...', '##.#.#.##', '.........'] })
p('face', 'face_villain', 'Mischief', 150, { face: ['.........', '.#.....#.', '..#...#..', '..r...r..', '.........', '.#.....#.', '.w#w#w#w.', '..#####..', '.........'] })
p('face', 'face_robot', 'Robot Visor', 300, { face: ['#########', '#########', '#gg###gg#', '#gg###gg#', '#########', '#########', '#g#g#g#g#', '#########', '#########'] })
// Shirts --------------------------------------------------------------------
const sleeves = (c: string) => ({ torso: c, armU: c })
p('shirt', 'shirt_tee', 'T-Shirt', 0, { tint: sleeves('c1') })
p('shirt', 'shirt_long', 'Long Sleeve', 0, { tint: { torso: 'c1', armU: 'c1', armL: 'c1' } })
p('shirt', 'shirt_stripe', 'Stripes', 0, { tint: sleeves('c1'), boxes: { torso: [2, 5.4, 8.8].map((y) => [-4.6, y, -2.6, 4.6, y + 1.6, 2.6, 'c2'] as ABox), armU: [[-2.1, -4, -2.1, 2.1, -2.4, 2.1, 'c2']] } })
p('shirt', 'shirt_hoodie', 'Hoodie', 0, { tint: { torso: 'c1', armU: 'c1', armL: 'c1' }, boxes: { torso: [[-3, 1.4, 2.4, 3, 4.6, 3, 'c1'], [-3.8, 9.6, -4.4, 3.8, 12, -2, 'c1'], [-1.4, 7, 2.5, -0.8, 10.6, 2.9, 'c2'], [0.8, 7, 2.5, 1.4, 10.6, 2.9, 'c2']] } })
p('shirt', 'shirt_vest', 'Work Vest', 0, { tint: { torso: 'c1', armU: '#e9e6de', armL: '#e9e6de' }, boxes: { torso: [[-4.7, 3, -2.7, 4.7, 4.4, 2.7, '!#ffe27a'], [-3.4, 4.4, 2.4, -2.2, 11, 2.8, '!#ffe27a'], [2.2, 4.4, 2.4, 3.4, 11, 2.8, '!#ffe27a']] } })
p('shirt', 'shirt_flannel', 'Flannel', 40, { tint: { torso: 'c1', armU: 'c1', armL: 'c1' }, boxes: { torso: [[-4.6, 2, -2.6, 4.6, 3, 2.6, 'c2'], [-4.6, 6, -2.6, 4.6, 7, 2.6, 'c2'], [-3, 0, -2.65, -2, 11, 2.65, 'c2'], [2, 0, -2.65, 3, 11, 2.65, 'c2'], [-0.3, 0, 2.6, 0.3, 11, 2.8, '#f4f1e8']] } })
p('shirt', 'shirt_overall', 'Overalls Top', 60, { tint: { torso: 'c2', armU: 'c2' }, boxes: { torso: [[-3.4, 0, 2.4, 3.4, 7, 2.9, 'c1'], [-4.7, 0, -2.7, 4.7, 3, 2.7, 'c1'], [-3.4, 7, -2.7, -2, 11.2, 2.8, 'c1'], [2, 7, -2.7, 3.4, 11.2, 2.8, 'c1'], [-3.2, 6, 2.8, -2.2, 7, 3.1, '#f0c13b'], [2.2, 6, 2.8, 3.2, 7, 3.1, '#f0c13b']] } })
p('shirt', 'shirt_heart', 'Heart Sweater', 80, { tint: { torso: 'c1', armU: 'c1', armL: 'c1' }, boxes: { torso: [[-2.4, 5.6, 2.4, -0.4, 7.6, 2.8, 'c2'], [0.4, 5.6, 2.4, 2.4, 7.6, 2.8, 'c2'], [-2.4, 4.6, 2.4, 2.4, 6.6, 2.8, 'c2'], [-1.4, 3.6, 2.4, 1.4, 4.7, 2.8, 'c2'], [-0.6, 2.8, 2.4, 0.6, 3.7, 2.8, 'c2']] } })
p('shirt', 'shirt_jersey', 'Team Jersey', 80, { tint: sleeves('c1'), boxes: { torso: [[-0.6, 3, 2.4, 0.8, 8.4, 2.8, 'c2'], [-1.6, 7, 2.4, -0.6, 8, 2.8, 'c2'], [-4.7, 0, -2.7, -3.7, 11, 2.7, 'c2'], [3.7, 0, -2.7, 4.7, 11, 2.7, 'c2']] } })
p('shirt', 'shirt_tux', 'Tuxedo', 200, { tint: { torso: '#24262d', armU: '#24262d', armL: '#24262d' }, boxes: { torso: [[-1.8, 2, 2.4, 1.8, 11, 2.75, '#f5f4ef'], [-1.4, 9.4, 2.6, 1.4, 10.8, 3.2, 'c1'], [-0.3, 7, 2.7, 0.3, 7.6, 3, '#24262d'], [-0.3, 5, 2.7, 0.3, 5.6, 3, '#24262d']] } })
p('shirt', 'shirt_armor', 'Plate Armour', 320, { tint: { torso: '#aab4bf', armU: '#8a949f', armL: '#aab4bf' }, boxes: { torso: [[-4.9, 5, -2.9, 4.9, 11, 3.1, '#bcc6d0'], [-0.5, 1, 2.6, 0.5, 11, 3.4, 'c1']], armU: [[-2.7, -2.6, -2.7, 2.7, 0.6, 2.7, '#ccd5de']] } })
p('shirt', 'shirt_astro', 'Astro Suit', 380, { tint: { torso: '#eef1f5', armU: '#eef1f5', armL: '#dfe4ea' }, boxes: { torso: [[-2.6, 4, 2.4, 2.6, 8, 3.4, '#c3cbd5'], [-2, 6.6, 3.3, -1, 7.4, 3.7, '!#ff6a5a'], [-0.4, 6.6, 3.3, 0.6, 7.4, 3.7, '!#6be08a'], [1.2, 6.6, 3.3, 2, 7.4, 3.7, '!#6fc3ff']], armU: [[-2.2, -4, -2.2, 2.2, -3, 2.2, 'c1']] } })
// Pants ---------------------------------------------------------------------
p('pants', 'pants_plain', 'Trousers', 0, { tint: { legU: 'c1', legL: 'c1' } })
p('pants', 'pants_shorts', 'Shorts', 0, { tint: { legU: 'c1' } })
p('pants', 'pants_jeans', 'Jeans', 0, { tint: { legU: '#3f5f93', legL: '#3f5f93' }, boxes: { legL: [[-2.3, -5.2, -2.3, 2.3, -4.2, 2.3, '#6f8fc0']] } })
p('pants', 'pants_stripe', 'Track Pants', 40, { tint: { legU: 'c1', legL: 'c1' }, boxes: { legU: [[-2.3, -5.6, -0.6, 2.3, 0, 0.6, 'c2']], legL: [[-2.3, -5.2, -0.6, 2.3, 0, 0.6, 'c2']] } })
p('pants', 'pants_cargo', 'Cargo Pants', 50, { tint: { legU: 'c1', legL: 'c1' }, boxes: { legU: [[-2.8, -5, -1.4, 2.8, -2, 1.4, 'c1']] } })
p('pants', 'pants_skirt', 'Pleated Skirt', 50, { boxes: { legU: [[-2.7, -4, -3.1, 2.7, 0.6, 3.1, 'c1'], [-2.75, -4, -3.15, 2.75, -3, 3.15, 'c2']] } })
p('pants', 'pants_armor', 'Plate Greaves', 260, { tint: { legU: '#8a949f', legL: '#aab4bf' }, boxes: { legL: [[-2.6, -1.4, 1.6, 2.6, 1, 2.9, '#ccd5de']] } })
// Shoes ---------------------------------------------------------------------
p('shoes', 'shoes_none', 'Barefoot', 0)
p('shoes', 'shoes_sneak', 'Sneakers', 0, { boxes: { legL: [[-2.4, -5.5, -2.4, 2.4, -3.6, 3.4, 'c1'], [-2.45, -5.5, -2.45, 2.45, -4.9, 3.5, 'c2']] } })
p('shoes', 'shoes_boots', 'Work Boots', 0, { boxes: { legL: [[-2.5, -5.5, -2.5, 2.5, -1.6, 2.5, 'c1'], [-2.5, -5.5, 2.4, 2.5, -3.4, 3.6, 'c1'], [-2.6, -5.5, -2.6, 2.6, -4.8, 3.7, 'c2']] } })
p('shoes', 'shoes_roller', 'Roller Skates', 160, { boxes: { legL: [[-2.4, -4.8, -2.4, 2.4, -1.8, 3.2, 'c1'], [-1.8, -5.5, -2, -0.6, -4.7, -0.6, 'c2'], [0.6, -5.5, -2, 1.8, -4.7, -0.6, 'c2'], [-1.8, -5.5, 1.4, -0.6, -4.7, 2.8, 'c2'], [0.6, -5.5, 1.4, 1.8, -4.7, 2.8, 'c2']] } })
p('shoes', 'shoes_glow', 'Light-Ups', 240, { boxes: { legL: [[-2.4, -5, -2.4, 2.4, -3.4, 3.4, '#f4f3ee'], [-2.5, -5.5, -2.5, 2.5, -4.9, 3.5, '!#5fe6ff']] } })
// Back ----------------------------------------------------------------------
p('back', 'back_none', 'Nothing', 0)
p('back', 'back_pack', 'Backpack', 0, { boxes: { torso: [[-3.4, 1, -6, 3.4, 9.6, -2.5, 'c1'], [-2.4, 1.6, -7, 2.4, 5, -5.9, 'c2'], [-3.3, 2.6, 2.4, -2.1, 11.3, 3.3, 'c2'], [2.1, 2.6, 2.4, 3.3, 11.3, 3.3, 'c2'], [-3.3, 10.9, -3, -2.1, 11.6, 3.3, 'c2'], [2.1, 10.9, -3, 3.3, 11.6, 3.3, 'c2'], [-2.2, 7.4, 2.9, 2.2, 8.3, 3.4, 'c2']] } })
p('back', 'back_cape', 'Cape', 140, { boxes: { torso: [[-4.6, -8, -3.6, 4.6, 11, -2.8, 'c1'], [-4.9, 9.8, -3.4, 4.9, 11.5, 3.3, 'c2'], [-4.6, -8, -3.7, 4.6, -6.6, -2.7, 'c2']] } })
p('back', 'back_guitar', 'Guitar', 180, { boxes: { torso: [[-3.6, 0, -4.4, 2.4, 5.6, -2.7, 'c1'], [-1.6, 5, -4.2, 3, 8.4, -2.8, 'c1'], [1.4, 8, -4, 3.2, 17, -3, '#4c3226'], [1, 16, -4, 3.8, 18.4, -3, '#33221a'], [-1.4, 2, -4.6, 0.4, 3.8, -4.3, '#2a1b14']] } })
p('back', 'back_balloon', 'Balloon', 200, { boxes: { torso: [[-0.2, 9, -4, 0.2, 21, -3.6, '#dcdfe3'], [-3, 21, -6.8, 3, 28, -0.8, 'c1'], [-2, 20, -5.8, 2, 21, -1.8, 'c1'], [-2, 28, -5.8, 2, 29, -1.8, 'c1']] } })
p('back', 'back_jet', 'Jetpack', 420, { boxes: { torso: [[-3.8, 1, -6, -0.4, 10, -2.6, '#9aa4ae'], [0.4, 1, -6, 3.8, 10, -2.6, '#9aa4ae'], [-3.4, 10, -5.6, -0.8, 11.4, -3, 'c1'], [0.8, 10, -5.6, 3.4, 11.4, -3, 'c1'], [-3, -1, -5.2, -1.2, 1, -3.4, '!#ffa03a'], [1.2, -1, -5.2, 3, 1, -3.4, '!#ffa03a']] } })
p('back', 'back_wings', 'Paper Wings', 600, { boxes: { torso: [[-6, 6, -3.6, -1, 11, -2.8, '#ffffff'], [1, 6, -3.6, 6, 11, -2.8, '#ffffff'], [-10, 5, -3.9, -5.6, 13, -3.2, '#f2f5fa'], [5.6, 5, -3.9, 10, 13, -3.2, '#f2f5fa'], [-13, 1, -4.2, -9.4, 11.4, -3.5, '#dfe7f2'], [9.4, 1, -4.2, 13, 11.4, -3.5, '#dfe7f2']] } })

export const PARTS = P
export const PART = new Map(P.map((x) => [x.id, x]))

const COLORS = ['#cf3a33', '#ec8330', '#f1c232', '#4fa548', '#2f9e98', '#3f7fd6', '#7d51b8', '#ef8fbd', '#4a4f57', '#f4f3ee']
const HAIRC = ['#2a1d17', '#4b2f22', '#7a4c2c', '#b0763f', '#e3bd6a', '#c25a2b', '#8a9097']
export function randomAvatar(r: () => number = Math.random): Avatar {
  const one = <T,>(a: T[]) => a[Math.floor(r() * a.length)]
  const free = (s: Slot) => one(P.filter((x) => x.slot === s && !x.price)).id
  return {
    skin: one(SKINS.slice(0, 7)),
    parts: { hair: free('hair'), hat: r() < 0.3 ? free('hat') : 'hat_none', face: free('face'), shirt: free('shirt'), pants: free('pants'), shoes: free('shoes'), back: r() < 0.25 ? 'back_pack' : 'back_none' },
    colors: { hair: [one(HAIRC), one(COLORS)], hat: [one(COLORS), one(COLORS)], shirt: [one(COLORS), one(COLORS)], pants: [one(['#4a4f57', '#28407f', '#7a4c2c', '#2b6b41', '#8a9097']), one(COLORS)], shoes: [one(COLORS), '#f4f3ee'], back: [one(COLORS), one(COLORS)] },
  }
}
export const DEFAULT_AVATAR: Avatar = { skin: '#e5ac7c', parts: { hair: 'hair_short', hat: 'hat_none', face: 'face_smile', shirt: 'shirt_hoodie', pants: 'pants_jeans', shoes: 'shoes_sneak', back: 'back_none' }, colors: { hair: ['#4b2f22', '#cf3a33'], shirt: ['#ec8330', '#f4f3ee'], shoes: ['#f4f3ee', '#cf3a33'] } }
/** Repairs anything that arrives from outside. */
export function cleanAvatar(a: unknown): Avatar {
  const x = (a ?? {}) as Partial<Avatar>, hex = (c: unknown, d: string) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : d)
  const out: Avatar = { skin: hex(x.skin, DEFAULT_AVATAR.skin), parts: {}, colors: {} }
  for (const s of SLOTS_A) {
    const id = x.parts?.[s], d = DEFAULT_AVATAR.colors[s] ?? ['#cf3a33', '#f4f3ee']
    out.parts[s] = id && PART.get(id)?.slot === s ? id : DEFAULT_AVATAR.parts[s]
    out.colors[s] = [hex(x.colors?.[s]?.[0], d[0]), hex(x.colors?.[s]?.[1], d[1])]
  }
  return out
}
