// Drives several real browsers against the real database code (run in-process by tools/dev-backend.ts).
// npm run e2e            every scenario
// npm run e2e -- relay   only the named ones
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')

// Set E2E_URL to use a dev server that is already running (npm run dev:local).
const PORT = 5180, URL = process.env.E2E_URL || `http://localhost:${PORT}/brickbound/`, only = process.argv.slice(2).filter((a) => !a.startsWith('-'))
const server = process.env.E2E_URL ? null : spawn('npx', ['vite', '--mode', 'offline', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', detached: true })
const stop = () => { try { if (server) process.kill(-server.pid) } catch { /* already gone */ } }
process.on('exit', stop)
let up = false
for (let i = 0; i < 80 && !up; i++) { up = await fetch(URL).then((r) => r.ok).catch(() => false); if (!up) await new Promise((r) => setTimeout(r, 250)) }
if (!up) { console.log(`Nothing answers at ${URL}. If a dev server is already running for this project, stop it or name it with E2E_URL.`); process.exit(1) }

const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-features=WebRtcHideLocalIpsWithMdns']
let bad = 0, n = 0
const ok = (v, m) => { if (!v) throw new Error('Expected: ' + m) }
const until = async (p, f, arg, m, t = 25000) => { try { await p.waitForFunction(f, arg, { timeout: t, polling: 100 }) } catch (e) { throw new Error((/Timeout/.test(e.message) ? 'Timed out: ' : e.message.split('\n')[0] + ': ') + m) } }

async function scenario(name, f) {
  if (only.length && !only.includes(name)) return
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args }), errors = [], pages = [], t0 = Date.now()
  const user = async (q = '') => {
    const c = await b.newContext({ viewport: { width: 1100, height: 700 } }), p = await c.newPage().then((p) => (p.setDefaultTimeout(12000), p)), who = `${name.slice(0, 6)}${++n}_${Date.now() % 1e5}`
    p.on('pageerror', (e) => errors.push(`${who}: ${e.stack?.slice(0, 400)}`))
    await p.addInitScript(() => { if (!localStorage.getItem('bb-settings')) localStorage.setItem('bb-settings', JSON.stringify({ v: 2, preset: 'low', dynamic: false })) }) // software rendering is slow enough as it is
    await p.goto(URL + q); await p.getByRole('tab', { name: 'Sign up' }).click()
    await p.fill('[name=username]', who); await p.fill('[name=password]', 'correct horse'); await p.fill('[name=again]', 'correct horse')
    await p.getByRole('button', { name: 'Create account' }).click(); await p.waitForSelector('nav')
    p.who = who; pages.push(p); p.log = []; p.on('console', (m) => { if (m.type() === 'warning' && !/GPU stall|\[svelte\]/.test(m.text())) p.log.push(m.text().slice(0, 200)) })
    p.rpc = (fn, a) => p.evaluate(async ([fn, a]) => (await import('/brickbound/src/backend/index.ts')).rpc(fn, a), [fn, a])
    p.play = async (id) => { await p.evaluate((id) => { location.hash = '#/play/' + id }, id); await p.ready() }
    p.ready = async () => { await p.waitForSelector('text=Click to play', { timeout: 90000 }); await p.mouse.click(550, 300); await p.waitForTimeout(250) }
    // The browser refuses to capture the mouse again for a moment after Escape.
    p.grab = async () => { for (let i = 0; i < 12 && !(await p.evaluate(() => !!document.pointerLockElement)); i++) { await p.mouse.click(550, 300); await p.waitForTimeout(400) } }
    p.at = (x, y, z) => p.evaluate(([x, y, z]) => __game.session.world.get(x, y, z), [x, y, z])
    p.put = (x, y, z, s) => p.evaluate(async ([x, y, z, s]) => { const w = await import('/brickbound/src/engine/world.ts'), b = new w.BatchBuilder(); b.set(x, y, z, s); return __game.commit(b.build(__game.session.world), 'test') }, [x, y, z, s])
    p.see = (x, y, z, s, m) => until(p, ([x, y, z, s]) => __game.session.world.get(x, y, z) === s, [x, y, z, s], m)
    return p
  }
  try { await f(user); if (errors.length) throw new Error('Page errors:\n' + errors.join('\n')); console.log(`ok    ${name} (${((Date.now() - t0) / 1000).toFixed(0)}s)`) } catch (e) { bad++; console.log(`FAIL  ${name}: ${e.message.slice(0, 1500)}`, errors.join('\n').slice(0, 1200))
    for (const p of pages) console.log('      ', p.who, await p.evaluate(() => { const s = window.__game?.session, k = s?.conn ?? [...(s?.remotes.values() ?? [])][0]?.conn; return s ? JSON.stringify({ trail: s.trail, state: s.state, hosting: s.hosting, role: s.role, pid: s.pid, players: [...s.players.keys()], relayed: s.relayed, conn: k && { closed: k.closed, heard: Math.round(performance.now() - k.heard), out: k.out?.size, want: k.want, next: k.next, id: k.id }, at: ['x', 'y', 'z'].map((k) => +window.__game.body[k].toFixed(1)), mouse: !!document.pointerLockElement, screen: window.__hud?.screen, hand: window.__game.inv.slots[window.__game.inv.sel ?? 0], lying: [...s.drops.values()].slice(0, 3).map((d) => [d.id, d.n, d.by]), seen: [...window.__game.session.loose.v.values()].slice(0, 3).map((d) => [d.rest, +d.t.toFixed(1), ...[d.d.x, d.d.y, d.d.z].map((q) => +q.toFixed(1))]), edits: __game.history.past.map((e) => e.label).join() + ' | undone ' + __game.history.future.map((e) => e.label).join(), cover: document.querySelector('.cover h2')?.textContent, chat: document.querySelector('.lines')?.textContent }) : 'not in a game' }).catch((x) => x.message.slice(0, 80)), p.log.join(' | ').slice(0, 500))
  }
  await b.close()
}
const FLAT = { type: 'flat', scale: 1, size: 0, seed: 1 }, LAND = { type: 'standard', scale: 1, size: 0, seed: 11 }
const make = (p, { rules, ...extra } = {}) => p.rpc('bb_create_game', { p: { name: 'Test world', visibility: 'public', build: 'everyone', rules: { world: FLAT, ...rules }, ...extra } }).then((g) => g.id)
const S = 64 * 5 // any full block

async function together(user, q) {
  const a = await user(q), id = await make(a); await a.play(id)
  const b = await user(q); await b.play(id)
  await until(a, () => __game.session.players.size === 2, 0, 'the host sees the guest'); await until(b, () => __game.session.players.size === 2, 0, 'the guest sees the host')
  ok(await a.evaluate(() => __game.session.hosting) && !(await b.evaluate(() => __game.session.hosting)), 'only the first player runs the room')
  await a.put(3, 66, -4, S); await b.see(3, 66, -4, S, 'guest sees the host build')
  await b.put(4, 66, -4, S); await a.see(4, 66, -4, S, 'host sees the guest build')
  await a.evaluate(() => { __game.body.x = 14 }); await until(b, () => [...__game.session.players.values()].some((p) => Math.abs(p.x - 14) < 1), 0, 'guest sees the host move')
  await b.evaluate(() => __game.say('hello there')); await until(a, () => document.body.textContent.includes('hello there'), 0, 'chat arrives')
  return { a, b, id }
}

/** Puts a vehicle from the library on a road, and gives a page the means to look at it, sit in it and drive. */
const wheels = async (p) => p.evaluate(async () => {
  const W = await import('/brickbound/src/engine/world.ts'), g = __game, R = () => [...g.session.rigs].filter((r) => !r.parent)[0]
  window.car = { R, count: () => { const r = R(); return r ? g.session.rigs.family(r).reduce((n, q) => n + q.count, 0) : 0 }, spot: () => { const r = R(); return r ? { x: r.P[0], y: r.P[1], z: r.P[2], v: Math.hypot(...r.v), own: r.owner, n: car.count() } : null },
    seat: (role) => { const r = R(), c = g.session.rigs.of(r), i = c.list('seat').find((j) => (g.session.meta.get(W.posKey(...c.pos(j)))?.cfg?.role === 'driver') === (role === 'driver')); return c.pos(i) },
    near: (role) => { const at = car.seat(role), q = R().real(at[0] + 0.5, at[1] + 1.2, at[2] + 0.5); g.p.flying = false; g.p.put(...q) }, sit: (role) => g.pilot.sit(...car.seat(role)),
    keys: (...l) => { __hud.screen = 'none'; for (const k of ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space']) if (l.includes(k)) g.keys.add(k); else g.keys.delete(k) } }
  setInterval(() => { if (g.pilot.at) { __hud.screen = 'none'; __hud.locked = true } }, 60)
})
const park = (p, id) => p.evaluate(async (id) => {
  const W = await import('/brickbound/src/engine/world.ts'), C = await import('/brickbound/src/content/blocks.ts'), g = __game, w = g.session.world, e = g.editor, d = __ed; let y = 200; while (y > 1 && !w.get(0, y, 20)) y--; y++
  const b = new W.BatchBuilder(w); for (let x = -7; x <= 7; x++) for (let z = -150; z <= 12; z++) b.set(x, y - 1, z, C.S('asphalt')); g.commit(b.build(w), 'road')
  g.p.flying = true; g.p.put(6, y + 2, 6); e.toggle(); d.vary = d.spin = false; d.ready = d.goes = true; d.tool = d.phase = 'stamp'; e.asset = { id, seed: 0, turns: 0 }; e.clip = e.build(id, 0, 0); e.hit = { dir: 2, x: 0, y: y - 1, z: 0, dist: 5 }; e.at = [0, y, 0]; e.stamp(); e.toggle(); __hud.screen = 'none'
}, id)
/** The means to aim, to fire, and to see what is left of a wall. */
const marks = async (p) => p.evaluate(async () => {
  const W = await import('/brickbound/src/engine/world.ts'), C = await import('/brickbound/src/content/blocks.ts'), g = __game; let at = null, kind = null
  window.mark = { build: (l) => { const b = new W.BatchBuilder(g.session.world); for (const q of l) b.set(...q); return g.commit(b.build(g.session.world), 'wall') }, left: (y) => { let n = 0; for (let x = -4; x <= 4; x++) for (let j = 0; j < 5; j++) n += g.session.world.get(x, y + j, -45) === C.B.oak_planks; return n },
    aim: (...q) => { at = q.length ? q : null; kind = null }, hunt: (k) => { kind = k }, fire: (on) => { __hud.screen = 'none'; __hud.locked = true; if (on) g.press(0); g.mouse[0] = on },
    stored: (key) => { let n = 0; for (const [k, m] of g.session.meta) if (m.items && C.defOf(g.session.world.get(...W.keyPos(k))).key === key) for (const i of m.items) n += i ? i[1] ?? i.n ?? 0 : 0; return n } }
  setInterval(() => {
    if (kind) { const m = [...g.cast.mobs.values()].find((m) => m.c.def.key === kind); at = m ? [m.x, m.y + 0.7, m.z] : null; g.mouse[0] = !!m && (performance.now() & 512) > 0 } if (!at) return
    const c = g.r.camera.position, d = [at[0] - c.x, at[1] - c.y, at[2] - c.z], n = Math.hypot(...d), v = g.r.camera.getWorldDirection(g.r.camera.position.clone()), turn = Math.atan2(-d[0], -d[2]) - Math.atan2(-v.x, -v.z); g.p.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * 0.6; g.p.pitch += (Math.asin(d[1] / n) - Math.asin(v.y)) * 0.6
  }, 50)
})
const nearly = (a, b, d = 0.6) => a && b && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < d
const same = async (a, b, m, t = 40) => { let u, v; for (let i = 0; i < t; i++) { [u, v] = await Promise.all([a.evaluate(() => car.spot()), b.evaluate(() => car.spot())]); if (nearly(u, v) && u.n === v.n) return u; await a.waitForTimeout(150) } throw new Error(`${m}: ${JSON.stringify(u)} and ${JSON.stringify(v)}`) }

const all = [
  () => scenario('vehicles', async (user) => {
    const { a, b, id } = await together(user, ''); await wheels(a); await wheels(b); await park(a, 'roadster')
    await until(a, () => car.count() > 60, 0, 'the car is set going'); await until(b, () => car.count() > 60, 0, 'the guest sees the car'); await same(a, b, 'it stands in the same place for both')
    // The guest drives and the host rides along.
    await b.evaluate(() => car.near('driver')); await b.waitForTimeout(700); await b.evaluate(() => car.sit('driver')); await until(b, () => car.spot().own === __game.session.pid, 0, 'the guest has the wheel')
    await a.evaluate(() => car.near('rider')); await a.waitForTimeout(500); await a.evaluate(() => car.sit('rider')); await until(a, () => !!__game.pilot.at && __game.pilot.at !== 0, 0, 'the host sits beside the driver')
    await b.evaluate(() => car.keys('KeyW')); await until(a, () => car.spot().z < -25, 0, 'the host sees the car drive off'); const far = await Promise.all([a.evaluate(() => { const s = car.spot(), q = __game.p.body; return Math.hypot(q.x - s.x, q.z - s.z) }), b.evaluate(() => { const s = car.spot(), o = [...__game.session.players.values()].find((p) => p.pid !== __game.session.pid); return Math.hypot(o.x - s.x, o.z - s.z) })])
    ok(far[0] < 4, `the host moves along with the car, ${far[0]}`); ok(far[1] < 7, `the guest sees the host aboard, ${far[1]}`)
    await b.evaluate(() => car.keys('Space')); await until(b, () => car.spot().v < 0.1, 0, 'the car brakes'); const there = await same(a, b, 'it stops in the same place for both')
    // Someone builds on it.
    await a.evaluate(async () => { const W = await import('/brickbound/src/engine/world.ts'), g = __game, w = g.session.world, c = g.session.rigs.of(car.R()); for (let i = 0; i < c.n; i++) { const p = c.pos(i); if (!w.get(p[0], p[1] + 1, p[2]) && !w.get(p[0], p[1] + 2, p[2])) { const q = new W.BatchBuilder(w); q.set(p[0], p[1] + 1, p[2], 320); g.commit(q.build(w), 'more'); break } } })
    await until(b, (n) => car.count() === n + 1, there.n, 'the driver sees the new block on the car'); await b.evaluate(() => car.keys('KeyW')); await until(a, (z) => car.spot().z < z - 12, there.z, 'the car still drives')
    // The driver's connection is lost at speed.
    await b.context().close(); await until(a, () => car.spot().own === 0, 0, 'the host takes the car back', 40000); await until(a, () => car.spot().v < 0.3, 0, 'the car comes to a stop by itself')
    const c = await user(); await c.play(id); await wheels(c); await until(c, (n) => car.count() === n, there.n + 1, 'a newcomer gets the car with its new block'); await same(a, c, 'a newcomer sees it where it is')
    // The host vanishes while the newcomer drives.
    await c.evaluate(() => car.near('driver')); await c.waitForTimeout(700); await c.evaluate(() => car.sit('driver')); await until(c, () => car.spot().own === __game.session.pid, 0, 'the newcomer has the wheel'); await c.evaluate(() => car.keys('KeyS')); await c.waitForTimeout(1500); await a.context().close()
    await until(c, () => __game.session.hosting, 0, 'the newcomer takes over the room', 40000); const z = (await c.evaluate(() => car.spot())).z; await c.evaluate(() => car.keys('KeyW')); await until(c, (z) => Math.abs(car.spot().z - z) > 8, z, 'the car drives on in the new room'); ok((await c.evaluate(() => car.count())) === there.n + 1, 'no block was lost')
  }),
  () => scenario('weapons', async (user) => {
    const { a, b } = await together(user, ''); for (const p of [a, b]) { await wheels(p); await marks(p) } await park(a, 'tank')
    await until(a, () => car.count() > 200, 0, 'the tank is set going'); await until(b, () => car.count() > 200, 0, 'the guest sees the tank'); const t = await same(a, b, 'it stands in the same place for both')
    // The guest aims at a wall and fires.
    await a.evaluate(async (y) => { const { B } = await import('/brickbound/src/content/blocks.ts'), g = __game, l = []; for (let x = -4; x <= 4; x++) for (let j = 0; j < 5; j++) l.push([x, y + j, -45, B.oak_planks]); await mark.build(l) }, Math.floor(t.y) - 1)
    const y = await a.evaluate(() => { const w = __game.session.world; let y = 200; while (y > 1 && !w.get(3, y, -45)) y--; return y - 4 }); await until(b, (y) => mark.left(y) === 45, y, 'the guest sees the wall')
    await b.evaluate(() => car.near('driver')); await b.waitForTimeout(700); await b.evaluate(() => car.sit('driver')); await until(b, () => __game.pilot.at > 0, 0, 'the guest sits in the tank'); await b.evaluate((y) => mark.aim(0.5, y + 2.5, -44.5), y); await b.waitForTimeout(3500); await b.evaluate(() => mark.fire(true))
    await until(a, (y) => mark.left(y) < 42, y, 'the shell breaks the wall'); await b.evaluate(() => mark.fire(false)); await b.waitForTimeout(2500); const [m, n] = await Promise.all([a, b].map((p) => p.evaluate((y) => [mark.left(y), car.count()], y))); ok(m[0] === n[0] && m[1] === n[1], `both see the same damage, ${m} and ${n}`)
    // A gun in the hand: everybody sees it, and it hits.
    await b.evaluate(() => { mark.aim(); __game.pilot.leave() }); await a.evaluate(() => { const g = __game; g.p.flying = false; const c = (window.cow = g.session.sim.mobs.add('cow', 30.5, g.body.y, 10.5)), y = c.y; setInterval(() => { c.x = 30.5; c.y = y; c.z = 10.5 }, 50) /* it would run away, and these browsers draw too slowly to follow it */ }); await b.evaluate(() => { const g = __game; g.p.flying = false; g.p.put(30.5, g.body.y, 17); g.inv.slots[0] = { id: 'gun:cmubpnw', n: 1 }; g.select(0); g.inv.changed() })
    await until(a, () => [...__game.session.players.values()].some((p) => p.pid !== __game.session.pid && String(p.held).startsWith('gun:')), 0, 'the host sees the gun in the hand of the guest')
    await b.evaluate(() => { __hud.screen = 'none'; __hud.locked = true; mark.hunt('cow') }); await until(a, () => !__game.session.sim.mobs.list.has(window.cow.id), 0, 'the guest hits what they aim at'); await b.evaluate(() => { mark.fire(false); mark.aim() })
    // A belt carries the same things for everybody, and they arrive.
    await a.evaluate(async () => { const g = __game, d = __ed, e = g.editor; g.p.flying = true; g.p.put(30, g.body.y + 2, 20); await new Promise((r) => setTimeout(r, 300)); let y = 200; while (y > 1 && !g.session.world.get(30, y, 0)) y--; y++; e.toggle(); d.vary = d.spin = d.goes = false; d.ready = true; d.tool = d.phase = 'stamp'; e.asset = { id: 'ex_belt', seed: 0, turns: 0 }; e.clip = e.build('ex_belt', 0, 0); e.hit = { dir: 2, x: 30, y: y - 1, z: 0, dist: 5 }; e.at = [30, y, 0]; e.stamp(); e.toggle(); __hud.screen = 'none' })
    for (const p of [a, b]) await until(p, () => mark.stored('barrel') > 3, 0, 'the belt fills the barrel')
  }),
  () => scenario('nuclear', async (user) => {
    const a = await user(''), id = await make(a, { rules: { nukes: 'on', mode: 'creative' } }); await a.play(id); const b = await user(''); await b.play(id); await until(a, () => __game.session.players.size === 2, 0, 'the guest is there')
    // The bench builds one, and the guest finds it armed and starts it.
    await a.evaluate(() => __game.open('bombs')); await a.getByRole('button', { name: 'Tactical Bomb' }).click(); await a.getByRole('button', { name: 'Build it' }).click(); ok(await a.evaluate(() => __game.inv.slots.some((s) => s?.id === 'nuke:t.g')), 'the bench gives a bomb'); await a.evaluate(() => __game.resume())
    await a.evaluate(async () => { const W = await import('/brickbound/src/engine/world.ts'), C = await import('/brickbound/src/content/blocks.ts'), g = __game, b = new W.BatchBuilder(), k = W.posKey(0, 65, 0); b.set(0, 65, 0, C.S('nuke')); return g.commit(b.build(g.session.world), 'test', [[k, { shell: 'nuke:t.t5', text: '' }]]) })
    await until(b, async () => { const W = await import('/brickbound/src/engine/world.ts'); return __game.session.meta.get(W.posKey(0, 65, 0))?.shell === 'nuke:t.t5' }, 0, 'the guest sees the bomb'); await b.evaluate(async () => { const W = await import('/brickbound/src/engine/world.ts'); __game.p.put(3, 65, 3); setTimeout(() => __game.nukeAt(W.posKey(0, 65, 0)), 800) })
    const hold = async (name) => { const q = await b.getByRole('button', { name }).boundingBox(); await b.mouse.move(q.x + 20, q.y + 10); await b.mouse.down(); await b.waitForTimeout(2200); await b.mouse.up() }
    await b.waitForSelector('text=Hold to arm it'); await hold('Hold to arm it'); await b.waitForSelector('text=Hold to set it off in 5 seconds'); await hold('Hold to set it off in 5 seconds')
    await until(a, () => !!__hud.alarm, 0, 'the host is warned'); await Promise.all([a, b].map((p) => p.evaluate(() => { __game.p.flying = true; __game.p.put(0, 80, 110) })))
    for (const p of [a, b]) await until(p, () => __game.session.world.get(0, 62, 0) === 0 && __game.session.dust.length === 1, 0, 'the crater and the dust are there for everyone')
    await until(a, () => !__game.session.works.nukes.busy, 0, 'the wave has passed'); await a.waitForTimeout(1500); const land = (p) => p.evaluate(() => { let h = 7; for (let x = -40; x < 40; x += 1) for (let z = -40; z < 40; z += 1) for (let y = 45; y < 72; y++) h = (Math.imul(h, 31) + __game.session.world.get(x, y, z)) | 0; return h }); ok((await land(a)) === (await land(b)), 'both have the same land')
    // With the rule off, one that is armed does nothing, and an owner can switch it with a command.
    await a.evaluate(() => __game.say('/gamerule nukes off')); await until(b, () => __game.rules.nukes === 'off', 0, 'the rule reaches the guest'); await b.evaluate(() => __game.open('bombs')); await b.waitForSelector('text=Nuclear bombs are switched off in this world')
  }),
  () => scenario('direct', async (user) => {
    const { a, b, id } = await together(user, '')
    ok(!(await b.evaluate(() => __game.session.relayed)), 'players connect directly')
    // The host vanishes without saying goodbye.
    await a.context().close()
    await until(b, () => __game.session.hosting, 0, 'the guest takes over', 40000)
    ok((await b.at(3, 66, -4)) === S && (await b.at(4, 66, -4)) === S, 'the world survives the handover')
    await b.put(5, 66, -4, S)
    const c = await user(); await c.play(id); await c.see(5, 66, -4, S, 'a newcomer gets the current world')
    // An orderly exit saves, and the room moves on.
    await b.evaluate(() => __game.leave()); await until(c, () => __game.session.hosting, 0, 'the room moves after an orderly exit', 40000)
    ok((await c.at(5, 66, -4)) === S, 'nothing is lost on an orderly exit')
  }),
  () => scenario('relay', async (user) => {
    const { a, b } = await together(user, '?relay'); ok(await b.evaluate(() => __game.session.relayed), 'the relay is in use')
    // The guest drives a car, and the host sees it go and stop.
    await wheels(a); await wheels(b); await park(a, 'roadster'); await until(b, () => car.count() > 60, 0, 'the guest sees the car')
    await b.evaluate(() => car.near('driver')); await b.waitForTimeout(700); await b.evaluate(() => car.sit('driver')); await until(b, () => car.spot().own === __game.session.pid, 0, 'the guest has the wheel over the relay')
    await b.evaluate(() => car.keys('KeyW')); await until(a, () => car.spot().z < -15, 0, 'the host sees the car drive off'); await b.evaluate(() => car.keys('Space')); await until(b, () => car.spot().v < 0.1, 0, 'the car brakes'); await same(a, b, 'it stops in the same place for both')
  }),
  () => scenario('saving', async (user) => {
    const a = await user(), id = await make(a); await a.play(id); await a.put(-8, 70, -8, S)
    await a.reload(); await a.ready(); await a.see(-8, 70, -8, S, 'edits survive an immediate reload')
    await a.put(-7, 70, -8, S); await a.evaluate(() => __game.leave()); await a.waitForSelector('text=Total plays')
    ok((await a.rpc('bb_versions', { p_game: id })).length >= 1, 'a version is stored')
    await a.play(id); ok((await a.at(-7, 70, -8)) === S, 'edits survive leaving')
    await a.evaluate(() => __game.undo()); ok((await a.at(-7, 70, -8)) === S, 'undo history does not cross sessions')
    // Games from the first version have no description of their land. They keep their half-size blocks and corner.
    const old = (await a.rpc('bb_create_game', { p: { name: 'Old world', visibility: 'public', build: 'everyone' } })).id; await a.play(old)
    ok(await a.evaluate(() => __game.session.world.def.legacy && __game.body.h === 3.6 && Math.abs(__game.body.x - 256.5) < 2), 'worlds of the first version open as they were'); ok(await a.put(250, 66, 250, S), 'and can still be built in')
  }),
  () => scenario('rights', async (user) => {
    const a = await user(), id = await make(a, { build: 'invited' }); await a.play(id)
    const b = await user(); await b.play(id); await until(b, () => __game.session.players.size === 2, 0, 'joined')
    ok(!(await b.put(3, 66, -4, S)), 'visitors cannot build')
    // A tampered client that skips its own checks is still refused by the host.
    await b.evaluate(async (s) => { const w = await import('/brickbound/src/engine/world.ts'), q = new w.BatchBuilder(); q.set(3, 66, -4, s); Object.defineProperty(__game.session, 'can', { value: true }); __game.session.edit(q.build(__game.session.world)) }, S)
    ok((await b.at(3, 66, -4)) === S, 'the cheat shows on their own screen first'); await b.see(3, 66, -4, 0, 'the cheat is rolled back'); ok((await a.at(3, 66, -4)) === 0, 'the host refuses it')
    await a.evaluate((w) => __game.say(`/role ${w} builder`), b.who); await until(b, () => __game.session.role === 'builder', 0, 'promotion arrives')
    await a.evaluate((w) => __game.say(`/kick ${w}`), b.who); await b.waitForSelector('text=/kicked|removed/i', { timeout: 15000 })
    await a.evaluate((w) => __game.say(`/ban ${w}`), b.who); await a.waitForTimeout(800); await b.getByRole('button', { name: 'Try again' }).click(); await until(b, () => /banned/i.test(document.querySelector('.cover h2')?.textContent ?? ''), 0, 'a banned player is kept out').catch(async (e) => { throw new Error(e.message + ' / ' + (await b.locator('.play').innerText())) })
  }),
  () => scenario('controls', async (user) => {
    const a = await user(), id = await make(a, { rules: { time: 10 } }); await a.play(id); await until(a, () => !!document.pointerLockElement, 0, 'the mouse is captured')
    const g = (f, x) => a.evaluate(f, x)
    // walk, jump, place, break
    ok(await g(() => __game.inv.slots.every((s) => !s)), 'nobody starts with blocks in creative')
    await g(() => { const s = __game.inv.slots; s[0] = { id: 'stone_brick', n: 64 }; __game.inv.changed(); __game.select(0) })
    const z0 = await g(() => __game.body.z); await a.keyboard.down('w'); await until(a, (z) => __game.body.z < z - 1, z0, 'W walks forward'); await a.keyboard.up('w')
    // sprinting works whichever key comes first
    const key = await g(() => __game.settings.keys.sprint); await a.keyboard.down(key); await a.keyboard.down('w'); await until(a, () => __game.p.sprint, 0, 'the sprint key first, then W'); await a.keyboard.up('w'); await a.keyboard.up(key); await g((z) => { __game.body.z = z }, z0)
    await g(() => { __game.pitch = -0.6 }); await a.waitForTimeout(300); const before = await g(() => __game.history.past.length)
    await a.mouse.click(550, 350, { button: 'right' }); await until(a, (n) => __game.history.past.length === n + 1, before, 'right-click places')
    await a.waitForTimeout(300); await a.mouse.click(550, 350); await until(a, (n) => __game.history.past.length === n + 2, before, 'left-click breaks')
    await a.keyboard.press('Control+z'); await until(a, () => __game.history.future.length === 1, 0, 'Ctrl+Z undoes')
    // inventory window
    await a.keyboard.press('e'); const slot = (i) => a.locator(`[data-slot="${i}"]`), inv = () => g(() => __game.inv.slots.map((s) => s && [s.id, s.n]))
    await a.locator('[data-item="oak_planks"]').click({ modifiers: ['Shift'] }); await slot(0).click({ modifiers: ['Shift'] })
    let s = await inv(); ok(!s[0] && s.slice(9).some((x) => x?.[0] === 'stone_brick'), 'shift-click moves a stack to the backpack')
    const from = s.findIndex((x, i) => i > 8 && x?.[0] === 'stone_brick'); await slot(from).click({ button: 'right' }); await slot(20).click()
    s = await inv(); ok(s[from][1] === 32 && s[20][1] === 32, 'right-click splits a stack')
    await slot(20).click(); await a.waitForTimeout(350); await slot(21).hover(); await a.mouse.down(); for (const i of [22, 23, 24]) await slot(i).hover(); await a.mouse.up()
    s = await inv(); ok([21, 22, 23, 24].every((i) => s[i]?.[1] === 8), 'dragging spreads a stack evenly: ' + JSON.stringify(s.slice(20, 26)))
    await slot(21).hover(); await a.keyboard.press('3'); s = await inv(); ok(s[2]?.[0] === 'stone_brick' && s[2][1] === 8, 'number keys swap with the hotbar')
    await a.getByLabel('Search items').fill('blue enamel'); ok((await a.locator('[data-item]').count()) >= 1, 'search finds blocks'); await a.keyboard.press('Escape')
    await until(a, () => !document.querySelector('[aria-label="Inventory"]'), 0, 'Escape closes the inventory')
    // editor: an exact 20×20×20 cube and a drawn box
    await a.grab()
    await g(() => { __game.p.yaw += Math.PI; __game.p.pitch = -0.6 }) // away from the block placed above, whose side would be built on
    await a.waitForTimeout(300); await a.keyboard.press('x'); await a.waitForSelector('[role=toolbar]')
    await a.keyboard.press('2'); await a.getByText('Exact size').click(); await a.mouse.move(500, 420); await a.waitForTimeout(500); await a.mouse.click(500, 420)
    await until(a, () => __game.history.past.at(-1)?.label.length && [...__game.history.past.at(-1).after.values()].length > 0, 0, 'the cube is built')
    const [count, where] = await g(() => { let n = 0; const w = __game.session.world, m = [99, 99, 99, -99, -99, -99]; for (let y = 64; y < 90; y++) for (let z = -60; z < 60; z++) for (let x = -60; x < 60; x++) if (w.get(x, y, z)) { n++;[x, y, z].forEach((v, i) => { m[i] = Math.min(m[i], v); m[i + 3] = Math.max(m[i + 3], v) }) } return [n, m.join() + ' from ' + [__game.body.x, __game.body.y, __game.body.z].map(Math.round)] }); ok(count >= 8000 && count < 8010, `an exact 20×20×20 cube has 8,000 blocks, got ${count} at ${where}`)
    await a.keyboard.press('Control+z'); await a.getByText('Exact size').click()
    const c2 = await g(() => __game.history.past.length); await a.mouse.move(420, 480); await a.mouse.down(); await a.mouse.move(520, 520, { steps: 6 }); await a.mouse.up(); await a.mouse.move(520, 430, { steps: 6 }); await a.waitForTimeout(400); await a.mouse.click(520, 430)
    await until(a, (n) => __game.history.past.length === n + 1, c2, 'drag then raise builds a box')
    await a.getByRole('button', { name: 'Close editor' }).click(); await until(a, () => !document.querySelector('[role=toolbar]'), 0, 'the editor closes')
    // chat and pause
    await a.grab()
    await a.waitForTimeout(300); await a.keyboard.press('/'); await a.keyboard.type('tim'); await a.keyboard.press('Tab'); ok((await a.getByLabel('Chat message').inputValue()) === '/time ', 'commands complete with Tab')
    await a.keyboard.type('night'); await a.keyboard.press('Enter'); await until(a, () => __game.hour() === 22, 0, '/time night works')
    await a.keyboard.down('Tab'); await a.waitForSelector('.roster'); await a.keyboard.up('Tab'); await until(a, () => !document.querySelector('.roster'), 0, 'the quick list goes away')
    await a.keyboard.press('p'); await a.waitForSelector('[aria-label="Players"]')
  }),
  () => scenario('site', async (user) => {
    const a = await user(), b = await user(), id = await make(a, { name: 'Lantern Bay', tags: ['city'] })
    await b.rpc('bb_enter', { p_game: id }).catch(() => {}); await b.goto(URL + '#/games'); await b.getByRole('link', { name: 'About Lantern Bay' }).first().click()
    await b.getByRole('button', { name: 'Favorite', exact: true }).click(); await b.waitForSelector('text=Favorited')
    await b.getByRole('radio', { name: '4 stars' }).click(); await b.getByLabel('Review').fill('Lovely lamps'); await b.getByRole('button', { name: 'Post review' }).click(); await b.waitForSelector('p:text("Lovely lamps")')
    await b.getByRole('button', { name: 'Edit your review' }).click(); await b.getByRole('radio', { name: '5 stars' }).click(); await b.getByRole('button', { name: 'Update review' }).click(); await b.waitForSelector('text=5.0 from 1 review')
    await a.rpc('bb_enter', { p_game: id }).catch(() => {}); await a.goto(URL + '#/game/' + id); await a.getByRole('radio', { name: '1 star', exact: true }).click(); await a.getByRole('button', { name: 'Post review' }).click(); await a.waitForSelector('text=Creator'); await a.waitForSelector('text=5.0 from 1 review')
    await a.goto(URL + '#/players'); await a.getByLabel('Search', { exact: false }).last().fill(b.who); await a.getByRole('link', { name: b.who }).first().click(); await until(a, () => location.hash.startsWith('#/u/'), 0, 'a player opens from the list')
    await b.getByRole('button', { name: 'Remix' }).click(); await b.waitForSelector('text=Save changes'); const mine = await b.rpc('bb_games', { p_only: 'mine' }); ok(mine[0].remix.id === id, 'a remix credits the original')
    // friends and messages
    await b.goto(URL + '#/friends'); await b.getByLabel('Find a player').fill(a.who); await b.getByRole('button', { name: 'Find' }).click(); await b.getByRole('button', { name: 'Add friend' }).click()
    await a.goto(URL + '#/friends'); await a.getByRole('button', { name: 'Accept' }).click(); await a.waitForSelector('text=Your friends')
    await a.goto(URL + '#/friends/' + b.who); await a.getByLabel('Message', { exact: true }).fill('hi friend'); await a.keyboard.press('Enter')
    await b.goto(URL + '#/friends/' + a.who); await b.waitForSelector('text=hi friend')
    await a.getByLabel('Message', { exact: true }).fill('second'); await a.keyboard.press('Enter'); await b.waitForSelector('text=second', { timeout: 5000 })
    // the changelog, which only the admin can rewrite
    await a.goto(URL + '#/changelog'); await a.waitForSelector('summary h2'); ok(!(await a.getByRole('button', { name: 'New entry' }).count()), 'players cannot edit the changelog')
    await a.evaluate((w) => fetch('/__dev/sql', { method: 'POST', body: JSON.stringify({ sql: `select bb.make_admin('${w}')` }) }), a.who); await a.reload(); await a.getByRole('button', { name: 'Edit' }).first().click()
    await a.locator('[data-p="0-0"]').fill('Rewritten on the site'); await a.locator('[data-p="0-0"]').press('Enter'); await a.keyboard.type('And one more'); await a.getByRole('button', { name: 'Save', exact: true }).click()
    await b.goto(URL + '#/changelog'); await b.waitForSelector('li:text("Rewritten on the site")'); await b.waitForSelector('li:text("And one more")')
    // avatar, profile, lobby, settings, password
    await a.goto(URL + '#/avatar'); await a.getByRole('button', { name: 'Hats' }).click(); await a.locator('.items button').nth(1).click(); await a.locator('.save .btn').first().click(); await a.waitForTimeout(500)
    await a.goto(URL + '#/u/' + b.who); await a.waitForSelector('text=Unfriend'); await a.goto(URL + '#/lobby'); await a.getByLabel('Message', { exact: true }).fill('hello lobby'); await a.keyboard.press('Enter'); await a.waitForSelector('text=hello lobby')
    await a.goto(URL + '#/settings'); await a.getByRole('tab', { name: 'Look' }).click(); await a.getByRole('button', { name: 'Light' }).click(); ok((await a.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'the light theme applies')
    await a.getByRole('tab', { name: 'Profile' }).click(); await a.getByRole('button', { name: 'Log out' }).click(); await a.fill('[name=username]', a.who); await a.fill('[name=password]', 'wrong password'); await a.locator('form .main').click(); await a.waitForSelector('[role=alert]')
    await a.fill('[name=password]', 'correct horse'); await a.locator('form .main').click(); await a.waitForSelector('nav')
  }),
  () => scenario('survival', async (user) => {
    const rules = { mode: 'survival', world: LAND, difficulty: 2, mobs: false }, a = await user(), id = await make(a, { rules }); await a.play(id); const b = await user(); await b.play(id)
    await until(a, () => __game.session.players.size === 2, 0, 'both are in'); const g = (p, f, x) => p.evaluate(f, x)
    for (const x of [-20, 5, 40]) ok((await g(a, (x) => { let h = 7; for (let y = 1; y < 200; y++) h = (h * 31 + __game.session.world.get(x, y, 9)) | 0; return h }, x)) === (await g(b, (x) => { let h = 7; for (let y = 1; y < 200; y++) h = (h * 31 + __game.session.world.get(x, y, 9)) | 0; return h }, x)), 'both computers make the same land')
    // crafting through the window
    await g(a, () => { __game.inv.slots[0] = { id: 'oak_log', n: 3 }; __game.inv.changed() }); await a.keyboard.press('e'); await a.locator('[data-slot="0"]').click(); await a.locator('[data-slot="41"]').click(); await a.locator('[data-slot="50"]').click({ modifiers: ['Shift'] })
    ok((await g(a, () => __game.inv.slots.reduce((n, s) => n + (s?.id === 'oak_planks' ? s.n : 0), 0))) === 12, 'three logs make twelve planks'); await a.keyboard.press('Escape')
    // Something one player drops, the other can pick up.
    const at = await g(a, () => [__game.body.x, __game.body.y, __game.body.z]); await g(b, ([x, y, z]) => { __game.teleport(x + 1.5, y + 0.5, z) }, at)
    await g(a, () => { const i = __game.inv.slots.findIndex((s) => s?.id === 'oak_planks'); [__game.inv.slots[0], __game.inv.slots[i]] = [__game.inv.slots[i], __game.inv.slots[0]]; __game.select(0); __game.inv.changed() }); await a.waitForTimeout(300)
    await a.grab()
    await a.waitForTimeout(400); await g(a, () => { __game.p.yaw = -Math.PI / 2; __game.p.pitch = 0 }); await a.keyboard.press('q'); await until(b, () => { const d = [...__game.session.loose.v.values()][0]; if (d?.rest) __game.teleport(d.d.x, d.d.y, d.d.z); return __game.inv.slots.some((s) => s?.id === 'oak_planks') }, 0, 'a dropped item reaches the other player')
    // A chest shows both of them the same things.
    const c = await g(a, async () => { const w = await import('/brickbound/src/engine/world.ts'), { S } = await import('/brickbound/src/content/blocks.ts'), b = new w.BatchBuilder(), p = [Math.floor(__game.body.x), Math.floor(__game.body.y) + 3, Math.floor(__game.body.z)]; b.set(...p, S('chest', 0)); __game.session.worldEdit(b.build(__game.session.world)); return p })
    const box = () => { const [x, y, z] = window.chest; __game.session.send({ t: 'open', x, y, z }) }; for (const p of [a, b]) await g(p, (c) => { window.chest = c }, c)
    await g(b, ([x, y, z]) => __game.teleport(x + 0.5, y - 3, z + 2.5), c); await b.waitForTimeout(1200)
    await g(a, box); await a.waitForSelector('[data-slot="60"]'); await g(a, () => { __game.inv.slots[60] = { id: 'diamond', n: 3 }; __game.inv.changed(); __game.inv.boxed() }); await a.waitForTimeout(900); await a.keyboard.press('Escape')
    await g(b, box); await until(b, () => __game.inv.slots[60]?.id === 'diamond' && __game.inv.slots[60].n === 3, 0, 'the other player finds what was put in the chest'); await b.keyboard.press('Escape')
    // Damage, death and coming back with nothing.
    await g(b, () => __game.survive.hurt(100, 'fall')); await b.waitForSelector('text=You died'); await b.getByRole('button', { name: 'Respawn' }).click(); await until(b, () => __hud.hp === 20 && !__game.survive.dead, 0, 'a fresh start'); ok(!(await g(b, () => __game.inv.slots.some(Boolean))), 'belongings stay where they fell')
    // What someone carries is saved with the world.
    await a.waitForTimeout(6000); await g(a, () => __game.leave()); await a.waitForSelector('text=Total plays'); await until(b, () => __game.session.hosting, 0, 'the room moves on', 40000)
    await a.play(id); ok((await g(a, () => __game.inv.slots.reduce((n, s) => n + (s?.id === 'oak_planks' ? s.n : 0), 0))) === 11, 'the inventory is still there')
  }),
  () => scenario('creatures', async (user) => {
    const a = await user(), id = await make(a, { rules: { mode: 'survival', world: LAND, difficulty: 2, time: 10 } }); await a.play(id); const b = await user(); await b.play(id)
    await a.evaluate(() => { const g = __game, m = g.session.sim.mobs; window.cow = m.add('cow', g.body.x + 2, g.body.y + 1, g.body.z) }); await until(b, () => [...__game.cast.mobs.values()].some((m) => m.c.def.key === 'cow'), 0, 'the guest sees the animal')
    await until(a, () => { const g = __game; for (const [id, m] of g.cast.mobs) if (m.c.def.key === 'cow' && Math.hypot(m.x - g.body.x, m.z - g.body.z) < 12) { g.body.x = m.x - 1.5; g.body.z = m.z; g.session.send({ t: 'hit', mob: id, n: 4, kx: 1, kz: 0, kb: 0.4 }) } return !g.session.sim.mobs.list.has(window.cow.id) }, 0, 'an animal can be killed', 40000).catch(async (e) => { throw new Error(e.message + ' ' + JSON.stringify(await a.evaluate(() => [window.cow?.id, window.cow?.hp]))) })
  }),
]
// One at a time: software rendering keeps every core busy.
for (const run of all) await run()
stop()
console.log(bad ? `${bad} failed` : 'All passed'); process.exit(bad ? 1 : 0)
