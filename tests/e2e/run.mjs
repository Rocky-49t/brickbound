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
for (let i = 0; i < 60; i++) { if (await fetch(URL).then((r) => r.ok).catch(() => false)) break; await new Promise((r) => setTimeout(r, 250)) }

const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-features=WebRtcHideLocalIpsWithMdns']
let bad = 0, n = 0
const ok = (v, m) => { if (!v) throw new Error('Expected: ' + m) }
const until = async (p, f, arg, m, t = 25000) => { try { await p.waitForFunction(f, arg, { timeout: t, polling: 100 }) } catch { throw new Error('Timed out: ' + m) } }

async function scenario(name, f) {
  if (only.length && !only.includes(name)) return
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args }), errors = [], pages = [], t0 = Date.now()
  const user = async (q = '') => {
    const c = await b.newContext({ viewport: { width: 1100, height: 700 } }), p = await c.newPage().then((p) => (p.setDefaultTimeout(12000), p)), who = `${name.slice(0, 6)}${++n}_${Date.now() % 1e5}`
    p.on('pageerror', (e) => errors.push(`${who}: ${e.stack?.slice(0, 400)}`))
    await p.goto(URL + q); await p.getByRole('tab', { name: 'Sign up' }).click()
    await p.fill('[name=username]', who); await p.fill('[name=password]', 'correct horse'); await p.fill('[name=again]', 'correct horse')
    await p.getByRole('button', { name: 'Create account' }).click(); await p.waitForSelector('nav')
    p.who = who; pages.push(p); p.log = []; p.on('console', (m) => { if (m.type() === 'warning' && !/GPU stall|\[svelte\]/.test(m.text())) p.log.push(m.text().slice(0, 200)) })
    p.rpc = (fn, a) => p.evaluate(async ([fn, a]) => (await import('/brickbound/src/backend/index.ts')).rpc(fn, a), [fn, a])
    p.play = async (id) => { await p.evaluate((id) => { location.hash = '#/play/' + id }, id); await p.waitForSelector('text=Click to play', { timeout: 45000 }); await p.click('.go') }
    p.at = (x, y, z) => p.evaluate(([x, y, z]) => __game.session.world.get(x, y, z), [x, y, z])
    p.put = (x, y, z, s) => p.evaluate(async ([x, y, z, s]) => { const w = await import('/brickbound/src/engine/world.ts'), b = new w.BatchBuilder(); b.set(x, y, z, s); return __game.commit(b.build(__game.session.world), 'test') }, [x, y, z, s])
    p.see = (x, y, z, s, m) => until(p, ([x, y, z, s]) => __game.session.world.get(x, y, z) === s, [x, y, z, s], m)
    return p
  }
  try { await f(user); if (errors.length) throw new Error('Page errors:\n' + errors.join('\n')); console.log(`ok    ${name} (${((Date.now() - t0) / 1000).toFixed(0)}s)`) } catch (e) { bad++; console.log(`FAIL  ${name}: ${e.message.slice(0, 1500)}`, errors.join('\n').slice(0, 1200))
    for (const p of pages) console.log('      ', p.who, await p.evaluate(() => { const s = window.__game?.session, k = s?.conn ?? [...(s?.remotes.values() ?? [])][0]?.conn; return s ? JSON.stringify({ state: s.state, hosting: s.hosting, role: s.role, pid: s.pid, players: [...s.players.keys()], relayed: s.relayed, conn: k && { closed: k.closed, heard: Math.round(performance.now() - k.heard), out: k.out?.size, want: k.want, next: k.next, id: k.id }, edits: __game.history.past.length, cover: document.querySelector('.cover h2')?.textContent, chat: document.querySelector('.lines')?.textContent }) : 'not in a game' }).catch((x) => x.message.slice(0, 80)), p.log.join(' | ').slice(0, 500))
  }
  await b.close()
}
const make = (p, extra = {}) => p.rpc('bb_create_game', { p: { name: 'Test world', visibility: 'public', build: 'everyone', ...extra } }).then((g) => g.id)
const S = 64 * 5 // any full block

async function together(user, q) {
  const a = await user(q), id = await make(a); await a.play(id)
  const b = await user(q); await b.play(id)
  await until(a, () => __game.session.players.size === 2, 0, 'the host sees the guest'); await until(b, () => __game.session.players.size === 2, 0, 'the guest sees the host')
  ok(await a.evaluate(() => __game.session.hosting) && !(await b.evaluate(() => __game.session.hosting)), 'only the first player runs the room')
  await a.put(250, 66, 250, S); await b.see(250, 66, 250, S, 'guest sees the host build')
  await b.put(251, 66, 250, S); await a.see(251, 66, 250, S, 'host sees the guest build')
  await a.evaluate(() => { __game.body.x = 270 }); await until(b, () => [...__game.session.players.values()].some((p) => Math.abs(p.x - 270) < 1), 0, 'guest sees the host move')
  await b.evaluate(() => __game.say('hello there')); await until(a, () => document.body.textContent.includes('hello there'), 0, 'chat arrives')
  return { a, b, id }
}

const all = [
  () => scenario('direct', async (user) => {
    const { a, b, id } = await together(user, '')
    ok(!(await b.evaluate(() => __game.session.relayed)), 'players connect directly')
    // The host vanishes without saying goodbye.
    await a.context().close()
    await until(b, () => __game.session.hosting, 0, 'the guest takes over', 40000)
    ok((await b.at(250, 66, 250)) === S && (await b.at(251, 66, 250)) === S, 'the world survives the handover')
    await b.put(252, 66, 250, S)
    const c = await user(); await c.play(id); await c.see(252, 66, 250, S, 'a newcomer gets the current world')
    // An orderly exit saves, and the room moves on.
    await b.evaluate(() => __game.leave()); await until(c, () => __game.session.hosting, 0, 'the room moves after an orderly exit', 40000)
    ok((await c.at(252, 66, 250)) === S, 'nothing is lost on an orderly exit')
  }),
  () => scenario('relay', async (user) => { const { b } = await together(user, '?relay'); ok(await b.evaluate(() => __game.session.relayed), 'the relay is in use') }),
  () => scenario('saving', async (user) => {
    const a = await user(), id = await make(a); await a.play(id); await a.put(240, 70, 240, S)
    await a.reload(); await a.waitForSelector('text=Click to play', { timeout: 45000 }); await a.see(240, 70, 240, S, 'edits survive an immediate reload')
    await a.put(241, 70, 240, S); await a.evaluate(() => __game.leave()); await a.waitForSelector('[role=dialog]')
    ok((await a.rpc('bb_versions', { p_game: id })).length >= 1, 'a version is stored')
    await a.play(id); ok((await a.at(241, 70, 240)) === S, 'edits survive leaving')
    await a.evaluate(() => __game.undo()); ok((await a.at(241, 70, 240)) === S, 'undo history does not cross sessions')
  }),
  () => scenario('rights', async (user) => {
    const a = await user(), id = await make(a, { build: 'invited' }); await a.play(id)
    const b = await user(); await b.play(id); await until(b, () => __game.session.players.size === 2, 0, 'joined')
    ok(!(await b.put(250, 66, 250, S)), 'visitors cannot build')
    // A tampered client that skips its own checks is still refused by the host.
    await b.evaluate(async (s) => { const w = await import('/brickbound/src/engine/world.ts'), q = new w.BatchBuilder(); q.set(250, 66, 250, s); Object.defineProperty(__game.session, 'can', { value: true }); __game.session.edit(q.build(__game.session.world)) }, S)
    ok((await b.at(250, 66, 250)) === S, 'the cheat shows on their own screen first'); await b.see(250, 66, 250, 0, 'the cheat is rolled back'); ok((await a.at(250, 66, 250)) === 0, 'the host refuses it')
    await a.evaluate((w) => __game.say(`/role ${w} builder`), b.who); await until(b, () => __game.session.role === 'builder', 0, 'promotion arrives')
    await a.evaluate((w) => __game.say(`/kick ${w}`), b.who); await b.waitForSelector('text=/kicked|removed/i', { timeout: 15000 })
    await a.evaluate((w) => __game.say(`/ban ${w}`), b.who); await a.waitForTimeout(800); await b.getByRole('button', { name: 'Try again' }).click(); await until(b, () => /banned/i.test(document.querySelector('.cover h2')?.textContent ?? ''), 0, 'a banned player is kept out').catch(async (e) => { throw new Error(e.message + ' / ' + (await b.locator('.play').innerText())) })
  }),
  () => scenario('controls', async (user) => {
    const a = await user(), id = await make(a, { rules: { time: 10 } }); await a.play(id); await until(a, () => !!document.pointerLockElement, 0, 'the mouse is captured')
    const g = (f, x) => a.evaluate(f, x)
    // walk, jump, place, break
    const z0 = await g(() => __game.body.z); await a.keyboard.down('w'); await a.waitForTimeout(700); await a.keyboard.up('w'); ok((await g(() => __game.body.z)) < z0 - 1, 'W walks forward')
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
    if (await a.locator('.go').count()) await a.click('.go')
    await a.keyboard.press('Tab'); await a.waitForSelector('[role=toolbar]')
    await a.keyboard.press('2'); await a.getByText('Exact size').click(); await a.mouse.move(500, 420); await a.waitForTimeout(500); await a.mouse.click(500, 420)
    await until(a, () => __game.history.past.at(-1)?.label.length && [...__game.history.past.at(-1).after.values()].length > 0, 0, 'the cube is built')
    const count = await g(() => { let n = 0; const w = __game.session.world; for (let y = 64; y < 90; y++) for (let z = 200; z < 300; z++) for (let x = 200; x < 300; x++) if (w.get(x, y, z)) n++; return n }); ok(count >= 8000 && count < 8010, 'an exact 20×20×20 cube has 8,000 blocks, got ' + count)
    await a.keyboard.press('Control+z'); await a.getByText('Exact size').click()
    const c2 = await g(() => __game.history.past.length); await a.mouse.move(420, 480); await a.mouse.down(); await a.mouse.move(520, 520, { steps: 6 }); await a.mouse.up(); await a.mouse.move(520, 430, { steps: 6 }); await a.waitForTimeout(400); await a.mouse.click(520, 430)
    await until(a, (n) => __game.history.past.length === n + 1, c2, 'drag then raise builds a box')
    await a.getByRole('button', { name: 'Close editor' }).click(); await until(a, () => !document.querySelector('[role=toolbar]'), 0, 'the editor closes')
    // chat and pause
    if (await a.locator('.go').count()) await a.click('.go')
    await a.keyboard.press('/'); await a.keyboard.type('tim'); await a.keyboard.press('Tab'); ok((await a.getByLabel('Chat message').inputValue()) === '/time ', 'commands complete with Tab')
    await a.keyboard.type('night'); await a.keyboard.press('Enter'); await until(a, () => __game.hour() === 22, 0, '/time night works')
    await a.keyboard.press('p'); await a.waitForSelector('[aria-label="Players"]')
  }),
  () => scenario('site', async (user) => {
    const a = await user(), b = await user(), id = await make(a, { name: 'Lantern Bay', tags: ['city'] })
    await b.rpc('bb_enter', { p_game: id }).catch(() => {}); await b.goto(URL + '#/games'); await b.getByRole('link', { name: 'About Lantern Bay' }).first().click()
    await b.getByRole('dialog').getByRole('button', { name: 'Favorite' }).click(); await b.waitForSelector('text=Favorited')
    await b.getByRole('radio', { name: '4 stars' }).click(); await b.getByLabel('Review').fill('Lovely lamps'); await b.getByRole('button', { name: 'Post review' }).click(); await b.waitForSelector('p:text("Lovely lamps")')
    await b.getByRole('button', { name: 'Edit your review' }).click(); await b.getByRole('radio', { name: '5 stars' }).click(); await b.getByRole('button', { name: 'Update review' }).click(); await b.waitForSelector('text=5.0 from 1 review')
    await b.getByRole('button', { name: 'Remix' }).click(); await b.waitForSelector('text=Save changes'); const mine = await b.rpc('bb_games', { p_only: 'mine' }); ok(mine[0].remix.id === id, 'a remix credits the original')
    // friends and messages
    await b.goto(URL + '#/friends'); await b.getByLabel('Find a player').fill(a.who); await b.getByRole('button', { name: 'Find' }).click(); await b.getByRole('button', { name: 'Add friend' }).click()
    await a.goto(URL + '#/friends'); await a.getByRole('button', { name: 'Accept' }).click(); await a.waitForSelector('text=Your friends')
    await a.goto(URL + '#/friends/' + b.who); await a.getByLabel('Message', { exact: true }).fill('hi friend'); await a.keyboard.press('Enter')
    await b.goto(URL + '#/friends/' + a.who); await b.waitForSelector('text=hi friend')
    await a.getByLabel('Message', { exact: true }).fill('second'); await a.keyboard.press('Enter'); await b.waitForSelector('text=second', { timeout: 5000 })
    // avatar, profile, lobby, settings, password
    await a.goto(URL + '#/avatar'); await a.getByRole('button', { name: 'Hats' }).click(); await a.locator('.items button').nth(1).click(); await a.locator('.save .btn').first().click(); await a.waitForTimeout(500)
    await a.goto(URL + '#/u/' + b.who); await a.waitForSelector('text=Unfriend'); await a.goto(URL + '#/lobby'); await a.getByLabel('Message', { exact: true }).fill('hello lobby'); await a.keyboard.press('Enter'); await a.waitForSelector('text=hello lobby')
    await a.goto(URL + '#/settings'); await a.getByRole('tab', { name: 'Interface' }).click(); await a.getByRole('button', { name: 'Light' }).click(); ok((await a.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'the light theme applies')
    await a.getByRole('button', { name: 'Log out' }).click(); await a.fill('[name=username]', a.who); await a.fill('[name=password]', 'wrong password'); await a.locator('form .main').click(); await a.waitForSelector('[role=alert]')
    await a.fill('[name=password]', 'correct horse'); await a.locator('form .main').click(); await a.waitForSelector('nav')
  }),
]
// One at a time: software rendering keeps every core busy.
for (const run of all) await run()
stop()
console.log(bad ? `${bad} failed` : 'All passed'); process.exit(bad ? 1 : 0)
