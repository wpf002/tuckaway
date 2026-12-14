# Tuckaway Town

A 3D toy-town driving game for small kids. Pick a vehicle, follow the yellow arrows to a job, earn a star. When a grown-up's play timer runs out, the sun sets, every car shuts its eyes, and the game locks.

No ads, no purchases, no accounts, no network calls. Everything runs in the browser and settings stay on the device.

## What's In It

| Vehicle | Job |
| --- | --- |
| Fire Engine | Spray out a smoking car or a bin fire |
| Tow Truck | Hook a broken-down car and tow it to Fix-It Garage |
| Ambulance | Collect a teddy with a tummy ache and drive it to Kind Care Clinic |
| Bin Truck | Lift three bins, then tip them at the Recycling Depot |
| Digger | Dig a rock pile off the road |
| Snowplow | Drive over six snow piles |
| Helicopter | Winch a kitten off a roof and fly it to Duck Pond Park |
| Patrol Car | Flash lights so ducks can cross, or take a lost puppy home |

**Grown-Ups panel** (behind a times-table question):

- Driver's name, shown in greetings and praise
- Play time: Off, 5, 10, 15, 20 or 30 minutes
- How long the town sleeps afterwards: 30 minutes, 1 hour, or until 6 in the morning
- Controls: **One Button** (hold Go and the vehicle steers itself along the arrows), **Tap To Drive**, or **Full Steering**
- Speed, button size, and which vehicles are in the garage
- Wake The Town, Reset Stars And Stickers

The lock survives a page reload. The last minute of play turns the sky to sunset as a warning.

**Sticker Book:** every finished job earns a sticker (10 to collect, one or two per vehicle). New stickers pop up with confetti; garage cards show how many jobs each vehicle has done.

**iPhone And iPad:** add it to the Home Screen from Safari's Share menu and it runs full screen, works offline, and keeps clear of the notch and home bar.

Keyboard: arrow keys or WASD to drive, Space for the action button. The keyboard always steers by hand, whatever control mode is set.

## Run It

```bash
pnpm install
pnpm dev            # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `pnpm dev` | Dev server with hot reload |
| `pnpm test` | Unit tests (road routing, sleep timer, saved settings) |
| `pnpm typecheck` | TypeScript, strict |
| `pnpm build` | Production build into `dist/` |
| `pnpm build:single` | One self-contained `dist-single/index.html` |
| `pnpm e2e` | Real-browser test: every vehicle finishes a job and earns a sticker, the sleep lock holds, the gate works. Needs Chrome and a prior `pnpm build` |
| `node scripts/icons.mjs` | Re-render the app icons in `public/icons` from `scripts/icon.svg`. Needs Chrome |
| `pnpm ios:sync` | Build the web app and copy it into the iOS project |
| `pnpm ios:open` | Open the iOS project in Xcode |
| `pnpm start` | Serve `dist/` on `$PORT` (used by Railway) |

`scripts/bootstrap.sh` rebuilds the empty scaffold (folders, `package.json`, configs, dependencies) from nothing.

## iPad And iPhone App

`ios/` is a Capacitor 9 project that wraps the same web build. Run `pnpm ios:sync`, then `pnpm ios:open` and press Run in Xcode, or build from the command line:

```
xcodebuild -project ios/App/App.xcodeproj -scheme App -sdk iphonesimulator -destination 'platform=iOS Simulator,name=iPad Pro 13-inch (M5)' build
```

- **Haptics** (`src/haptics.ts`): a tap when a job step is done, the success pattern when a job is done. Only the native app buzzes.
- **iCloud** (`src/cloud.ts`, plugin in `ios/App/App/CapacitorView.swift`): stars and stickers sync through iCloud key-value storage. Both devices keep the higher count; a newer reset wins. Timers and settings stay on each device. Signing needs an Apple team with the iCloud capability for `town.tuckaway.app`.
- **Battery Saver** (Grown-Ups, Graphics): pins the cheapest graphics (no blur, 1x resolution, smaller shadows) for older iPads.
- **Quality ladder** (`src/stage.ts`): after 2.5 s of frames slower than 50 fps, the game steps down from 2x to 1.5x to 1x resolution, then drops the blur. Menus stop at 1x with blur. Measured on an iPhone 15 Pro Max: driving settles at 1x with blur and holds 60 fps.
- **Team**: `2M6M82XKGT`. Xcode needs that Apple account signed in to create the `town.tuckaway.app` profile with iCloud.
- The app icon is `scripts/icon.svg` rendered at 1024 px with no alpha channel: `qlmanage -t -s 1024 -o <dir> scripts/icon.svg`, then a JPEG round trip with `sips` to drop alpha.

## Deploy To Railway

`railway.json` is already set up: build with `pnpm build`, serve with `pnpm start`. Create a Railway project from the GitHub repo and generate a domain. No environment variables are needed.

## How It's Built

TypeScript, Vite and three.js. No backend. This is a static site, so it skips the usual Next.js, Fastify and Prisma stack on purpose.

```
src/
  main.ts       game loop, driving, jobs, camera, day and night, sleep
  stage.ts      renderer, lights, post-processing and the quality ladder
  cloud.ts      iCloud sync of stars and stickers (merge is pure, unit tested)
  haptics.ts    native haptic feedback
  config.ts     palette, vehicle list, grid constants
  grid.ts       road lattice maths and routing (pure, unit tested)
  sleep.ts      play-timer phases (pure, unit tested)
  settings.ts   saved settings with strict validation (unit tested)
  town.ts       builds the town: roads, houses, towers, named places
  vehicles.ts   the eight vehicles and the little traffic cars
  props.ts      flames, rocks, bins, snow, teddy, kitten, puppy, ducks
  jobs.ts       one job recipe per vehicle, each naming the sticker it awards
  stickers.ts   sticker catalogue, awarding and counting (pure, unit tested)
  portraits.ts  renders vehicle cards and die-cut sticker art
  sky.ts        clouds, stars and moon
  minimap.ts    the round map in the corner
  traffic.ts    cars that potter round the grid
  fx.ts         route arrows, marker, stars, water spray, weather, tilt-shift blur
  controls.ts   keyboard and on-screen buttons
  audio.ts      synthesised sound, no audio files
  ui.ts         title screen, HUD, sleep screen, grown-ups panel
```

**Adding a vehicle** ("I want a tractor!"): add an entry to `VEHICLES` in `config.ts`, a `case` in `makeVehicle` in `vehicles.ts`, and a `case` in `createJob` in `jobs.ts`. A job is a list of steps; each step is "drive here and hold the button" or "drive over these spots".

## Safety And Privacy Notes

- No network requests to other hosts. Fonts are bundled. In production a service worker (`public/sw.js`) caches the game's own files so it plays offline.
- The only stored data is one `localStorage` key, `tuckaway-town.v1` (settings, stars, sticker counts). The iOS app also copies stars and sticker counts to the family's iCloud key-value store, nothing else. It is validated field by field on load; anything unexpected falls back to a default.
- The driver's name is stripped to letters, digits, spaces, hyphens and apostrophes, capped at 16 characters, and only ever written with `textContent`.
- The play-time lock is a parenting aid, not a security boundary. Clearing site data resets it.
- If you put this behind your own server, a strict Content-Security-Policy works: `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:`.

## Licence

Private. three.js is MIT. Baloo 2 and Nunito are SIL Open Font Licence.
