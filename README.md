# Brickbound

Bound for bricks. A place to build block worlds with friends, in the browser: make a game, share the link, and build together with a full editor.

Play at <https://rocky-49t.github.io/brickbound/>.

## Set it up (once)

1. **Supabase.** In your project, open SQL Editor, paste all of [`supabase/setup.sql`](supabase/setup.sql) and press Run. It ends with "Brickbound is ready". You can run it again after an update; it keeps your data.
2. **Email confirmation** has to be off (Authentication → Sign In / Providers → Email), because accounts have only a username and a password.
3. **GitHub Pages.** In the repository, open Settings → Pages and set Source to "GitHub Actions". Every push to `main` then publishes the site.
4. **Your admin account.** Sign up on the site, then run this in the SQL Editor with your username:

   ```sql
   select bb.make_admin('YourName');
   ```

The project address and publishable key are in `src/backend/config.ts`. The publishable key is meant to be public. Never put a secret or `service_role` key in this repository.

## Work on it

```bash
npm install
npm run dev:local   # runs everything on your machine, with the real SQL and no Supabase
npm run dev         # uses the real Supabase project
npm test            # rules, engine, inventory, editor and database tests
npm run e2e         # drives several real browsers (needs Playwright)
npm run sql         # rebuilds supabase/setup.sql after changing schema.sql or the avatar shop
```

## How it fits together

- `src/engine`: the voxel world, light, meshing (in a worker), physics and the WebGL renderer. All textures are drawn by code.
- `src/net`: rooms. The first player in a game runs the room; the others connect to them directly (WebRTC), or through Supabase Realtime if their network blocks that. If that player leaves, someone else takes over within seconds.
- `src/game`: controls, inventory, commands and the editor.
- `src/ui`: the site and the in-game interface (Svelte).
- `supabase`: all data access goes through checked `bb_…` functions. The tables themselves cannot be reached from the browser.

More detail is in [`docs/PLAN.md`](docs/PLAN.md).
