import type { Cfg } from '../net/codec'

/** What a logic block can do, in the groups its menu shows. The last word says which settings it has. */
export const LOGIC: Record<string, { name: string; group: 'Decide' | 'Time' | 'Remember' | 'Calculate'; sign: string; text: string; set?: ('n' | 't' | 'cmp')[] }> = {
  and: { name: 'And', group: 'Decide', sign: '&', text: 'On while everything that leads in is on.' },
  or: { name: 'Or', group: 'Decide', sign: '≥1', text: 'On while anything that leads in is on.' },
  not: { name: 'Not', group: 'Decide', sign: '!', text: 'On while nothing that leads in is on.' },
  xor: { name: 'Either-or', group: 'Decide', sign: '≠', text: 'On while just one of the things that lead in is on.' },
  compare: { name: 'Compare', group: 'Decide', sign: '?', text: 'On while the signal is more than, less than or equal to the second one, or to a number.', set: ['cmp', 'n'] },
  delay: { name: 'Delay', group: 'Time', sign: '…', text: 'Passes the signal on a little later.', set: ['t'] },
  pulse: { name: 'Pulse', group: 'Time', sign: '⎍', text: 'On for a moment whenever the signal comes on.', set: ['t'] },
  timer: { name: 'Timer', group: 'Time', sign: '↻', text: 'Goes on and off by itself while the signal is on, or always if nothing leads in.', set: ['t'] },
  stay: { name: 'Stay on', group: 'Time', sign: '⌛', text: 'Stays on for a while after the signal has gone.', set: ['t'] },
  toggle: { name: 'Switch', group: 'Remember', sign: '⇄', text: 'Changes between on and off each time the signal comes on.' },
  hold: { name: 'Hold', group: 'Remember', sign: '■', text: 'The signal switches it on. The second one switches it off.' },
  count: { name: 'Count', group: 'Remember', sign: '#', text: 'Counts how often the signal comes on. On once the number is reached; the second signal starts anew.', set: ['n'] },
  add: { name: 'Add', group: 'Calculate', sign: '+', text: 'The signal plus the second one, or plus a number.', set: ['n'] },
  sub: { name: 'Subtract', group: 'Calculate', sign: '−', text: 'The signal less the second one, or less a number.', set: ['n'] },
  scale: { name: 'Scale', group: 'Calculate', sign: '×', text: 'The signal times a number of percent.', set: ['n'] },
  limit: { name: 'Limit', group: 'Calculate', sign: '⊓', text: 'Never more than a number, up or down.', set: ['n'] },
  smooth: { name: 'Smooth', group: 'Calculate', sign: '~', text: 'Follows the signal slowly.', set: ['t'] },
}
export interface Mem { /** The answer. */ v: number; /** Whether the signal was on last time. */ was?: boolean; until?: number; line?: [number, number][]; n?: number; on?: boolean }
export const isOn = (v: number) => Math.abs(v) >= 0.5
const cap = (v: number) => Math.round(Math.max(-100, Math.min(100, v)) * 10) / 10

/**
 * Works out a logic block. `a` holds all signals that lead in, `b` the second one, if there is any. `now` is in seconds.
 * Gives the answer, and when to look again even if nothing changes.
 */
export function work(cfg: Cfg, m: Mem, a: number[], b: number | null, now: number): { v: number; again?: number } {
  const fn = String(cfg.fn ?? 'and'), t = Math.max(0.05, Math.min(3600, Number(cfg.t ?? 1) || 0.05)), n = Number(cfg.n ?? (fn === 'scale' ? 50 : fn === 'limit' ? 50 : fn === 'count' ? 3 : 0)) || 0
  let x = 0; for (const v of a) if (Math.abs(v) > Math.abs(x)) x = v
  const on = isOn(x), up = on && !m.was; m.was = on
  switch (fn) {
    case 'and': return { v: a.length && a.every(isOn) ? cap(a.reduce((p, q) => (Math.abs(q) < Math.abs(p) ? q : p), 100)) : 0 }
    case 'or': return { v: x }
    case 'not': return { v: on ? 0 : 100 }
    case 'xor': return { v: a.filter(isOn).length === 1 ? 100 : 0 }
    case 'compare': { const y = b ?? n, c = cfg.cmp ?? '>'; return { v: (c === '<' ? x < y : c === '=' ? Math.abs(x - y) < 0.5 : x > y) ? 100 : 0 } }
    case 'delay': {
      const l = (m.line ??= []); if (!l.length || l[l.length - 1][1] !== x) l.push([now + t, x])
      while (l.length > 1 && l[1][0] <= now) l.shift()
      const v = l[0][0] <= now ? l[0][1] : m.v, next = l.find((q) => q[0] > now); if (l.length > 400) l.splice(1, 1)
      return { v, again: next?.[0] }
    }
    case 'pulse': if (up) m.until = now + t; return m.until && now < m.until ? { v: 100, again: m.until } : { v: 0 }
    case 'timer': {
      if (a.length && !on) { m.until = undefined; return { v: 0 } }
      if (m.until === undefined) { m.until = now + t; m.on = true } else if (now >= m.until - 1e-6) { m.on = !m.on; m.until = now + t }
      return { v: m.on ? 100 : 0, again: m.until }
    }
    case 'stay': if (on) { m.on = true; return { v: x } } if (m.on) { m.on = false; m.until = now + t /* counted from when the signal goes, not from when it came */ } return m.until && now < m.until ? { v: m.v || 100, again: m.until } : { v: 0 }
    case 'toggle': if (up) m.on = !m.on; return { v: m.on ? 100 : 0 }
    case 'hold': if (b !== null && isOn(b)) m.on = false; else if (on) m.on = true; return { v: m.on ? 100 : 0 }
    case 'count': if (b !== null && isOn(b)) m.n = 0; else if (up) m.n = (m.n ?? 0) + 1; return { v: (m.n ?? 0) >= Math.max(1, n) ? 100 : 0 }
    case 'add': return { v: cap(b === null ? x + n : a.reduce((p, q) => p + q, 0) + b) }
    case 'sub': return { v: cap(x - (b ?? n)) }
    case 'scale': return { v: cap((x * n) / 100) }
    case 'limit': return { v: cap(Math.max(-Math.abs(n), Math.min(Math.abs(n), x))) }
    case 'smooth': { const d = x - m.v, step = (100 / t) * 0.05; return Math.abs(d) <= step ? { v: x } : { v: cap(m.v + Math.sign(d) * step), again: now + 0.05 } }
  }
  return { v: 0 }
}

/** What a sensor can watch. */
export const SENSES: Record<string, { name: string; text: string; range?: boolean; value: string; most?: number }> = {
  player: { name: 'Players', text: 'Players within its range.', range: true, value: 'how near the closest one is' },
  creature: { name: 'Creatures', text: 'Animals and monsters within its range.', range: true, value: 'how near the closest one is' },
  vehicle: { name: 'Vehicles', text: 'Vehicles within its range.', range: true, value: 'how near the closest one is' },
  item: { name: 'Items', text: 'Items lying within its range.', range: true, value: 'how many there are' },
  ahead: { name: 'Distance', text: 'The next surface in the direction it points.', range: true, value: 'how far away it is, in blocks' },
  block: { name: 'Block in front', text: 'Whether there is a block right in front of it.', value: 'the same' },
  light: { name: 'Light', text: 'How bright it is.', value: '0 dark to 100 bright' },
  dark: { name: 'Night', text: 'Whether it is dark outside.', value: 'the hour, 0 to 24' },
  weather: { name: 'Rain', text: 'Whether it rains or snows.', value: 'the same' },
  water: { name: 'Water', text: 'Whether it stands in water. Aboard: whether there is water in its room, or anywhere in the hull if it stands outside.', value: 'blocks of water aboard' },
  speed: { name: 'Speed', text: 'How fast the vehicle goes.', value: 'blocks a second' },
  height: { name: 'Height', text: 'How high above sea level it is.', value: 'blocks above the sea' },
  tilt: { name: 'Tilt', text: 'How far the vehicle leans.', value: 'degrees' },
  heading: { name: 'Heading', text: 'Which way the vehicle points.', value: 'percent of a full turn from north' },
  rays: { name: 'Radiation', text: 'How much fallout there is where it stands.', value: 'percent' },
  fill: { name: 'Contents', text: 'How full the chest, tank or battery behind it is.', value: 'percent' },
}
