# Design Document: Sketcher 2D Simulation

## Overview

This feature adds a "Simular" action to Billiard Sketcher. The user sets the cue ball, speed, aim, and the existing Toma/Efecto values. The sketcher then asks the OpenBilliards kernel to simulate the shot, draws the path of each ball on the existing canvas, and judges the three-cushion carom.

Main design decisions:

1. **The kernel runs in a Web Worker and loads lazily.** The worker module is created only when the user first presses "Simular". The kernel files are vendored in the repository and served from the sketcher's own origin by Vite.
2. **Pure logic is separated from the kernel and from React.** Mapping, aim, spin, judgement, sampling, playback, simplification, frame timing, and JSON serialization are small pure modules in `src/simulation/`. They are covered by property-based tests.
3. **The canvas change is small.** `TableCanvas` gets one optional `simulation` prop and one overlay draw call. The same overlay function is used by the HD renderer, so the movie shows the same drawing as the screen.
4. **Playback time lives in a small external store**, not in React state of `App`. Only the canvas and the timeline slider re-render at animation speed.
5. **The diagram file stays at `version: '1.0'`.** The `simulation` section is optional and additive (see Data Models).

### Facts verified against the kernel

These facts were checked by running the vendored kernel (`pool_wasm`, version string `0.1.0+snapshot`) in Node.

| Fact | Value |
| --- | --- |
| Equipment ids for carom | `table_id: umb_carom_284`, `cloth_id: carom_worsted_heated`, `ballset_id: carom`, `cue_id: carom_conical`, `cushion_model_id: han2005_default` |
| Table size | `width = 1.42` (kernel x), `length = 2.84` (kernel y). The long axis is kernel **y**. |
| Table origin | Table center. The four cushion segments run through `x = ±0.71` and `y = ±1.42`. They have no pockets and no circular cushions. |
| Ball radius | `0.03075 m` for every ball (30.75 mm). This equals the sketcher radius. |
| Template balls | `caromStart` gives ids 0, 1, 2 (breaker, and two fixed balls). Id 0 is the cue ball. |
| Cue | `options.cue` already holds the `carom_conical` cue (tip radius 10.6 mm). |
| Event names | `Strike`, `BallBall{b1,b2}`, `BallLinearCushion{ball,seg}`, `Transition`, `Rest`. |
| Version string | `0.1.0+snapshot`. This string does **not** identify a commit, so the repository also records the commit SHA and a wasm hash (see Components). |

The kernel's `phi` is measured counter-clockwise from kernel +x, and kernel +y is the long axis. The sketcher draws the long axis horizontally. The mapper therefore uses a **rotation by +90°** (not a mirror), so spin direction (left or right english) keeps its meaning.

### Requirement conflict found and fixed

Requirement 10.6 asked for the converted line to enter "the undo history". The sketcher has no undo history (no `undo` code exists in `TableCanvas.jsx` or `App.jsx`). The requirement was changed in `requirements.md` to: add the line through the same state update as the line tool, and select it, so the user can delete it with the existing delete action. No other requirement was changed.

## Architecture

```mermaid
flowchart LR
  subgraph Main["Main thread (React)"]
    App["App.jsx"]
    Panel["SimulationPanel.jsx"]
    Hook["useSimulation hook"]
    Store["playbackStore"]
    TC["TableCanvas.jsx<br/>+ drawSimulationOverlay"]
    Movie["MoviePanel + movieExport"]
    HD["hdRender.js<br/>+ drawSimulationOverlay"]
    Pure["Pure modules<br/>mapping, aim, spin, judge,<br/>sampling, simplify, serialize"]
  end
  subgraph Worker["Kernel_Worker"]
    KW["kernelWorker.js"]
    KR["kernelRunner.js"]
    SDK["vendored SDK + pool_wasm"]
  end
  App --> Panel --> Hook
  Hook --> Pure
  Hook -- "simulate(input)" --> KW
  KW --> KR --> SDK
  KW -- "events + samples" --> Hook
  Hook --> Store --> TC
  Hook --> Movie --> HD
  Panel --> Store
```

### Simulate flow

```mermaid
sequenceDiagram
  participant U as User
  participant P as SimulationPanel
  participant H as useSimulation
  participant C as kernelClient
  participant W as kernelWorker
  U->>P: press "Simular"
  P->>H: simulate()
  H->>H: buildSetup, validateBalls
  alt invalid balls
    H-->>P: Spanish problem message
  else valid
    H->>C: run(kernelInput)
    C->>W: create worker (first time) and post message
    W->>W: init kernel, check version, build scenario, simulate, sample
    W-->>C: events + samples (or error)
    C-->>H: raw result
    H->>H: normalize events, judge, convert samples to Ball_Paths
    H-->>P: Shot_Result (status ready)
    H->>H: playbackStore.play from time 0
  end
```

Timeout: `kernelClient` starts a 10 s timer for each request. When it fires, the client terminates the worker, rejects with a `timeout` error, and creates a new worker on the next request.

### File layout

```
src/
  vendor/openbilliards/
    pool-wasm/pool_wasm.js, pool_wasm_bg.wasm
    pool-sdk/*.js, *.d.ts
    LICENSE, NOTICE, THIRD_PARTY_NOTICES.md
    VENDOR.md            source repo, commit SHA, kernel version, wasm SHA-256, date
    manifest.js          PINNED_KERNEL_VERSION, KERNEL_BUILD (wasm SHA-256 prefix), COMMIT
  simulation/
    constants.js         table size, ball radius, speed range, limits, fps, seed
    mapping.js           Coordinate_Mapper
    ballsCheck.js        validateBalls
    aim.js               deriveAim, aimToPhi
    spin.js              spinToTip, speedToV0
    setup.js             buildSetup, setupKey, assignBalls, buildKernelInput
    kernelRunner.js      buildScenario(engine, input), runShot(engine, input)  (no DOM)
    kernelWorker.js      Web Worker entry
    kernelClient.js      worker lifecycle, 10 s timeout, version check
    events.js            normalizeEvents
    judge.js             judgeShot
    sampling.js          sampleTimes, buildResult, positionAt, pathPrefix
    playback.js          reducer + external store
    simplify.js          simplifyPath, pathToLine
    serialize.js         toSimulationSection, parseSimulationSection, withSimulation
    movieFrames.js       simulationFrameTimes
    drawOverlay.js       drawSimulationOverlay (canvas and HD)
    messages.js          all Spanish strings
    panelModel.js        pure status-to-UI selectors
    useSimulation.js     React hook
  components/SimulationPanel.jsx
```

### Technology choices

| Topic | Choice | Reason |
| --- | --- | --- |
| Kernel loading | `new Worker(new URL('./kernelWorker.js', import.meta.url), { type: 'module' })`, created on first use | Vite emits a separate worker chunk and a hashed wasm asset on the same origin. Nothing loads at startup. `vite.config.js` sets `worker.format = 'es'`. |
| Kernel init | SDK `init(glueModule)` in the worker. The glue fetches its sibling `.wasm`. In Node tests, `init(glue, wasmBytes)` is used with bytes from disk. | Same code path in the browser and in Node. |
| Scenario | `engine.caromStart(true, SIM_SEED, CAROM_EQUIPMENT)` is the template. `ScenarioBuilder(template.system.table)` places balls 0, 1, 2 with the template ball params, then `.equipment(template.system.equipment)`, `.options(template.options)`, `.shot(...)`. | The template gives the correct table, ball params, cloth, cue, and cushion model. We only override positions and the shot. |
| Test tools | Vitest (Node environment) and fast-check as dev dependencies. Script `npm test` runs `vitest run`. | No jsdom needed because all tested logic is pure or Node-only. A Vitest version that supports Vite 8 is chosen at install time. |
| Lint | `.oxlintrc.json` gets `ignorePatterns` for `src/vendor/**`. | The vendored files must not break `npm run lint`. |

## Components and Interfaces

All coordinates named `norm` are Normalized_Coordinates `{x, y}` in 0..1 with y down (canvas). `kernel` coordinates are meters.

### constants.js

```js
export const CLOTH_MM = { w: 2840, h: 1420 };
export const BALL_RADIUS_M = 0.03075;
export const SPEED = { min: 0.5, max: 10, step: 0.1, default: 3 };
export const KERNEL_V0_MAX = 15;
export const TIMEOUT_MS = 10_000;
export const SAMPLE_DT = 1 / 120;      // uniform sample step, seconds
export const MOVIE_FPS = 30;
export const SIM_SEED = 1;
export const SIMPLIFY_EPSILON_MM = 1;
export const EPS_KISS = 1e-6;          // kernel overlap tolerance, meters
export const CAROM_EQUIPMENT = { /* the five ids from the table above */ };
```

### mapping.js (Coordinate_Mapper)

The sketcher frame is `(u, v)` in meters with the center as origin, `u` to the right and `v` up: `u = (nx − 0.5)·2.84`, `v = (0.5 − ny)·1.42`. The kernel frame is a +90° rotation of it: `kx = −v`, `ky = u`.

```js
toKernel({ x, y })   // norm -> { x: (ny − 0.5)·1.42, y: (nx − 0.5)·2.84 }
toNorm({ x, y })     // kernel -> { x: y/2.84 + 0.5, y: x/1.42 + 0.5 }
screenAngleToPhi(deg)  // phi = deg·π/180 + π/2
phiToScreenAngle(phi)  // inverse, in degrees
normToMm({ x, y })     // { x: x·2840, y: y·1420 }, used for distances
```

Screen angle is in degrees, counter-clockwise from the right side of the screen. The UI shows and stores this angle.

### ballsCheck.js

```js
validateBalls(balls) // -> { ok: true } | { ok: false, code: 'outOfBounds'|'overlap', balls: [names] }
```

A ball is in bounds when its center is inside the cloth shrunk by the ball radius (in meters, with a tolerance of `EPS_KISS`). Two balls overlap when the center distance is less than `2R − EPS_KISS`. The Spanish message names the balls ("La bola blanca está fuera de la mesa", "Las bolas blanca y roja se superponen").

### aim.js

```js
deriveAim({ cue, target, contact })  // -> screen angle in degrees
```

Let `L` be the distance between cue and target centers (mm, from `normToMm`), `R = 30.75 mm`, `c = clamp(contact, −0.98, 0.98)`, and `θ0` the screen angle of the vector from cue to target. The toma widget shows lateral overlap, so the aim line must pass at a perpendicular distance `|c|·2R` from the target center. The derived angle is

`aim = θ0 + degrees(asin(c·2R / L))`

A positive contact value rotates the aim counter-clockwise (the aim line passes to the left of the target center as seen from the cue ball). The clamp at 0.98 keeps a real contact for the "thinnest hit" values ±1. Because `L ≥ 2R` for any valid shot (overlap is rejected first), the `asin` argument is at most 0.98.

### spin.js

```js
spinToTip({ x, y })  // -> { a, b }
speedToV0(speed)     // -> v0 in (0, 15]
```

`spinToTip` first limits the radius of `(x, y)` to 0.8 (the widget limit), then scales by `0.5 / 0.8`. So `a = x'·0.625` and `b = y'·0.625`, and `a² + b² ≤ 0.25` for every input. `x` is right english and `y` is follow (top spin), as in `StrikePanel` (`y` is stored as `−screenY`). The kernel miscue check (`ShotBuilder.build(cue)`) is given `options.cue` geometry, so the kernel's own rule is also satisfied: the commanded radius is at most 0.5 R, which is below the cap for a 10.6 mm tip.

`speedToV0` returns the input when it is finite and within the kernel limit. Values at or below 0 become `SPEED.min`, values above 15 become 15, and a non-finite value becomes `SPEED.default`.

### setup.js

```js
buildSetup({ cueBall, balls, speed, aim, strike, spin }) // -> ShotSetup (a plain frozen copy)
setupKey(setup)                // canonical string used for staleness
assignBalls(cueBall)           // white cue -> { cue:'white', target:'yellow', other:'red' }; yellow cue -> { cue:'yellow', target:'white', other:'red' }
buildKernelInput(setup)        // -> { balls:[{id,x,y}×3], v0, phi, a, b }
```

Kernel ids are fixed: cue = 0, target = 1, other (red) = 2. `buildKernelInput` computes the aim angle (`deriveAim` in auto mode, the typed angle in manual mode), converts it with `screenAngleToPhi`, and maps the ball centers with `toKernel`. It never mutates its input.

### kernelRunner.js (shared by the worker and the Node test)

```js
runShot(engine, input) // -> { version, duration, events, times, positions }
```

Steps: build the template with `caromStart`; check `table.width ≈ 1.42` and `table.length ≈ 2.84` (±5 mm, else error `wrongTable`); build the scenario with the three balls at the input positions, using `params` of the template ball 0; build the shot with `ShotBuilder` (`v0`, `phi`, `theta = 0`, `tip(a, b)`, `seed = SIM_SEED`) validated with `template.options.cue`; call `engine.simulate`; create a sampler from the record JSON; read positions for the sample times; call `sampler.free()`. `events` are the raw kernel events reduced to `{ t, kind, ball, b1, b2 }` objects (see `events.js`). `times` is a `Float64Array`. `positions` is an array of three `Float64Array` (kernel `x, y` interleaved, one per ball id).

### kernelWorker.js and kernelClient.js

Worker messages:

```
main -> worker   { type: 'simulate', id, input }
worker -> main   { type: 'ready', version }                    // after init
                 { type: 'result', id, ...runShot output }
                 { type: 'error', id, code, message }          // codes: load, version, kernel, wrongTable
```

`kernelClient` exposes `run(input)` (returns a promise), `status` (`idle | loading | running | error`) with a subscribe function, and `dispose()`. It creates the worker on the first `run`, reuses it later, checks `version === PINNED_KERNEL_VERSION` (error `version` if not), applies the 10 s timeout, and offers `retry()` after a load error. `Float64Array` buffers are transferred, not copied.

### events.js and judge.js

```js
normalizeEvents(rawEvents) // -> [{ t, type: 'ballBall'|'cushion'|'rest'|'other', ball?, a?, b? }]
judgeShot(events, { cue = 0, objects = [1, 2] })
// -> { valid, hitFirst, hitSecond, cushionCount, secondHitIndex, reason }
```

`normalizeEvents` maps `BallBall` to `ballBall {a: b1, b: b2}`, `BallLinearCushion` and `BallCircularCushion` to `cushion {ball}`, `Rest` to `rest`, and every other kind to `other`.

`judgeShot` walks the events in order (array order is the tie-breaker for equal times):

1. The first `ballBall` that involves the cue ball and an object ball is the first hit. The first `ballBall` that involves the cue ball and the *other* object ball is the second hit.
2. `cushionCount` is the number of `cushion` events of the cue ball before the second hit. When there is no second hit, it is the number of cue-ball cushion events in the whole shot (this is only a display value).
3. `valid = hitFirst && hitSecond && cushionCount >= 3`.
4. `reason` is `null` when valid. Otherwise it is `'noObjectBall'` (no object ball touched), `'noSecondBall'`, or `'fewCushions'`.

Collisions between the two object balls do not count as hits.

### sampling.js

```js
sampleTimes(eventTimes, duration, dt = SAMPLE_DT) // -> strictly increasing Float64Array
buildResult({ setup, kernel, version, build })    // -> ShotResult
positionAt(result, t)    // -> { white, yellow, red } in norm coordinates (linear interpolation)
pathPrefix(result, ball, t) // -> norm points from the first sample up to positionAt(t)
```

`sampleTimes` returns every multiple of `dt` below the duration, every event time, `0`, and the duration, sorted and de-duplicated. Including the event times puts a sample exactly on every cushion or ball contact, so linear interpolation keeps the sharp corners. Between samples, the largest curve error (a sliding ball under friction) is about 20 µm with `dt = 1/120 s`.

`buildResult` converts kernel positions to normalized positions with `toNorm` and maps kernel ids back to the ball names with `assignBalls`. `ShotResult`:

```js
{
  key: setupKey(setup),         // for staleness
  setup,                        // the frozen setup that was simulated
  duration,                     // seconds
  times: Float64Array,
  paths: { white: Float64Array, yellow: Float64Array, red: Float64Array }, // x,y interleaved, norm
  judgement: { valid, cushionCount, reason },
  kernelVersion, kernelBuild,
}
```

A `Ball_Path` is the sampled polyline `paths[ball]`.

### playback.js

A pure reducer plus a small store.

```js
// state: { time, duration, speed, playing }
playbackReducer(state, action)
// actions: { type:'play' } { type:'pause' } { type:'seek', time }
//          { type:'setSpeed', speed } { type:'tick', dt }   // dt = wall-clock seconds
createPlaybackStore({ now, raf })  // -> { getState, subscribe, dispatch, load(duration), clear() }
```

Rules:

- `tick` adds `speed · dt` to `time`, clamped to `duration`. When `time` reaches `duration`, `playing` becomes `false`.
- `play` when `time ≥ duration` sets `time = 0` first.
- `seek` clamps to `[0, duration]` and does not change `playing`.
- Speed is one of `0.25 | 0.5 | 1` (default `1`).

The store runs `requestAnimationFrame` only while `playing` is true, and passes the real elapsed seconds as `tick.dt`. `TableCanvas` reads the time with `useSyncExternalStore`. The slider reads the same store. `positionAt(result, state.time)` is the only source of ball positions, for both play and the slider.

### simplify.js

```js
simplifyPath(points, epsilonMm = 1)  // Ramer–Douglas–Peucker, run in mm space (x·2840, y·1420)
pathToLine(path, { id })            // -> Sketcher_Line
```

`simplifyPath` always keeps the first and last point and returns a subsequence of the input points in the original order. Every input point lies within `epsilonMm` of the output polyline. The distance test uses millimeters so the x and y scales are equal. `pathToLine` builds `{ id: 'line-<Date.now()>-<ball>', points, color: '#06b6d4', style: 'solid', width: 2, isArrow: false }`, the same defaults as `finishCurrentLine`. The "Convertir en línea" action is disabled when a ball does not move (path length below 1 mm), with a short Spanish hint.

### serialize.js

```js
toSimulationSection(setup, result)   // -> plain JSON-safe object
parseSimulationSection(value)        // -> { kind:'none' } | { kind:'ok', setup, saved } | { kind:'invalid', reason }
withSimulation(diagram, section)     // -> new object: all keys of diagram + simulation (when section is not null)
```

`parseSimulationSection` never throws. It checks every field type and range (see Data Models) and rejects unknown `schema` values. `withSimulation` only adds the `simulation` key and leaves every other key of the diagram unchanged.

### movieFrames.js and movie export changes

```js
simulationFrameTimes(duration, speed, fps = 30)
// K = ceil(duration · fps / speed); times[k] = min(k · speed / fps, duration), k = 0..K
```

`movieExport.js` accepts a new item kind next to the existing still frames:

```js
{ id, kind: 'simulation', fps: 30, frameCount, duration, speed, width, height,
  drawFrame: async (ctx, index) => {} }   // draws the HD frame for time times[index]
```

For a simulation item the exporter calls `drawFrame` for each output frame and passes the canvas to the encoder (MP4 with WebCodecs, or the WebM recorder loop). Frames are rendered on demand, so memory stays constant even for a 40-second movie at 0.25x. It calls an `onProgress(done, total)` callback. Items without `kind` use the old code path unchanged. `MoviePanel` shows a checkbox "Incluir simulación" (only when a result exists), the playback speed choice, and a progress bar. The exporter's current minimum duration of 0.1 s per still frame does not apply to simulation items.

`drawFrame` calls `drawDiagramHD` with an optional `simulation: { result, time, stale: false }` parameter. `hdRender.js` passes it to `drawSimulationOverlay` after drawing the balls and lines. The static "Agregar fotograma" capture and the PNG/HD screenshot do not include the overlay (out of scope).

### drawOverlay.js

```js
drawSimulationOverlay(ctx, { toPx, result, time, stale, ballRadiusPx, colors })
```

It draws, in this order: the full Ball_Path of each ball (faded and dashed when `stale`), then the travelled part up to `time` with a stronger stroke, then the three balls at `positionAt(result, time)`. Colors follow the ball: white `#f8fafc` with a dark outline, yellow `#facc15`, red `#ef4444`. When a result is stale the overlay draws only the faded paths, and the canvas draws the diagram balls as usual. `TableCanvas` and `hdRender` pass their own `toPx` and radius.

### TableCanvas changes (minimal)

1. New optional props: `simulation` (`{ result, stale, store }`) and `onBallsChange`.
2. In `drawCanvas`, after lines and before the strike widget, call `drawSimulationOverlay` when `simulation?.result` exists. When the result is not stale, the diagram balls are skipped for that draw so the animated balls replace them.
3. `useSyncExternalStore(store.subscribe, store.getState)` re-renders the canvas on time changes.
4. A `useEffect` calls `onBallsChange(balls)` so the hook can build the setup and detect moved balls.
5. The object reported through `onLineStateChange` gets one more function, `addLine(line)`, that runs the same `setLines(prev => [...prev, line])` and `setSelectedLineId(line.id)` as `finishCurrentLine`.

The canvas keeps `touch-action: none` and its pointer events. The simulation adds no new pointer input on the canvas.

### useSimulation.js and SimulationPanel.jsx

`useSimulation({ balls, strike, spin })` owns: `cueBall`, `speed`, `aim { mode, angleDeg }`, the kernel `status`, the `result`, `error`, `warning`, `selectedBall`, and the playback store. It exposes `simulate()`, `retry()`, `clear()`, `convert(ball)`, `toSection()` (for saving), and `restore(section, balls)` (for loading). `stale` is computed as `result && result.key !== setupKey(currentSetup)`.

`SimulationPanel` is a card in the right sidebar (after `MoviePanel`). All strings are Spanish and come from `messages.js`:

- Title "Simulación"; speed slider 0.5–10 m/s with the value shown as "3,0 m/s" style text; cue ball choice "Blanca" / "Amarilla"; "Apuntar manualmente" checkbox with an angle input in degrees; the derived angle is shown read-only in auto mode.
- "Simular" button; "Cargando motor de física…" while loading; "Simulando…" while running; error text with "Reintentar".
- Result block: "Válida" or "No válida", "Bandas: N", "Duración: X,X s", the reason text, the kernel version line, and "Resultado desactualizado" when stale.
- Replay row: play/pause button, speed buttons 0.25x, 0.5x, 1x, a time slider, and "t / duración" text.
- "Convertir en línea" with a ball choice (Blanca, Amarilla, Roja), and "Limpiar".

Phone and touch rules: the panel is full width in the stacked layout. Buttons and the slider have at least 44 px touch height. Inputs use `type="range"` and `type="number"` with `inputMode="decimal"`. The card starts collapsed at 600 px or less, like Toma/Efecto. `panelModel.js` holds the pure rules (button enabled states, labels per status) so they can be tested without a DOM.

### App integration

- `App` keeps a `balls` mirror from `onBallsChange` and passes `balls`, `strike`, `spin` to `useSimulation`.
- Saving: `handleSaveJSON` uses `withSimulation(fn.getDiagramData(), simulation.toSection())`.
- Loading: after `fn.loadDiagramData(data)`, `App` calls `simulation.restore(data.simulation, data.balls)`. This applies the saved controls (the saved `strike` and `spin` in the `simulation` section win over the diagram `strike` section), and re-runs the simulation.

## Data Models

### ShotSetup

```js
{
  cueBall: 'white' | 'yellow',
  balls: { white: {x, y}, yellow: {x, y}, red: {x, y} },  // norm
  speed: number,                                           // m/s, 0.5..10
  aim: { mode: 'auto' | 'manual', angleDeg: number },      // angleDeg used when manual
  strike: number,                                          // Contact_Offset, -1..1
  spin: { x: number, y: number },                          // Spin_Offset, radius <= 0.8
}
```

The ball positions are saved by the diagram's existing `balls` key, so the `simulation` section does not repeat them.

### Diagram file: `simulation` section

The file `version` stays `'1.0'`. The new section is optional. Old versions of the sketcher ignore unknown keys when loading, and new versions treat a missing key as "no simulation". No version bump is needed, and this documents the choice required by requirement 12.2.

```json
{
  "version": "1.0",
  "...existing keys...": "unchanged",
  "simulation": {
    "schema": 1,
    "cueBall": "white",
    "speed": 3,
    "aim": { "mode": "auto", "angleDeg": 12.5 },
    "strike": -0.5,
    "spin": { "x": 0, "y": 0 },
    "result": { "valid": true, "cushionCount": 3, "duration": 6.42, "reason": null },
    "kernelVersion": "0.1.0+snapshot",
    "kernelBuild": "<first 12 hex chars of the wasm SHA-256>"
  }
}
```

Field rules for `parseSimulationSection`: `schema` is `1`; `cueBall` is `white` or `yellow`; `speed` is a finite number in 0.5..10; `aim.mode` is `auto` or `manual`; `aim.angleDeg` is a finite number in −360..360; `strike` is in −1..1; `spin.x`, `spin.y` are in −1..1 with radius ≤ 0.8 (plus a 1e-9 tolerance); `result.valid` is a boolean; `result.cushionCount` is an integer ≥ 0; `result.duration` is a finite number ≥ 0; `result.reason` is `null` or one of the three reason codes; `kernelVersion` and `kernelBuild` are strings. In auto mode, `angleDeg` stores the derived angle at save time for display only.

Load flow:

```mermaid
flowchart TD
  A[Load file] --> B{simulation key?}
  B -- no --> C[Load diagram as before, no result]
  B -- yes --> D{parse ok?}
  D -- invalid --> E[Load diagram, ignore section, Spanish message]
  D -- ok --> F[Restore controls]
  F --> G{Kernel loads?}
  G -- no --> H[Show saved judgement and cushion count, no paths]
  G -- yes --> I[Re-run simulation]
  I --> J{version or build differs?}
  J -- yes --> K[Show Spanish warning]
  J -- no --> L[Show result]
  K --> L
```

### Vendored kernel manifest

`manifest.js` exports `PINNED_KERNEL_VERSION` (`'0.1.0+snapshot'`), `KERNEL_BUILD` (wasm SHA-256 prefix), and `COMMIT` (OpenBilliards commit SHA, recorded when the files are copied). `VENDOR.md` records the same values, the source URL, the copy date, and the license summary (MIT for the repository; Apache-2.0 parts of the kernel as described in `NOTICE` and `THIRD_PARTY_NOTICES.md`). Because the version string alone does not identify a build, the saved file stores `kernelBuild` too, and a mismatch in either value shows the warning.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Redundancy check: requirements 4.8 and 4.9 state the same invariant, so one property covers both. One reference-model property covers requirements 6.1 to 6.4. Requirements 8.1 and 8.2 share one property, as do 10.2, 10.4, and 10.7, as do 9.5 and 9.9, and as do 11.3 and 11.4.

### Property 1: Mapping round trip

*For any* normalized position with x and y in [0, 1], converting it to kernel coordinates and back SHALL return the original position within 1e-9.

**Validates: Requirements 3.2, 3.3**

### Property 2: Mapping is a rigid motion inside the table

*For any* two normalized positions in [0, 1]², the kernel positions SHALL lie inside the rectangle |x| ≤ 0.71, |y| ≤ 1.42, the distance between them in meters SHALL equal their distance computed in millimeters on the cloth divided by 1000 (within 1e-9), and *for any* screen angle the converted `phi` SHALL equal the direction angle of the mapped vector for a unit step in that screen direction.

**Validates: Requirements 3.1**

### Property 3: Ball validation matches the reference rule

*For any* three ball positions, `validateBalls` SHALL accept them if and only if every ball center is inside the cloth shrunk by the ball radius and every pair of centers is at least `2R − 1e-6` m apart; otherwise it SHALL return `outOfBounds` or `overlap` and name the balls involved.

**Validates: Requirements 3.6**

### Property 4: Derived aim passes at the offset distance

*For any* cue and target positions at least 2R apart and *for any* contact offset c in [−1, 1], the perpendicular distance from the target center to the derived aim line SHALL equal `|clamp(c, ±0.98)|·2R` within 1e-6 mm, the aim line SHALL pass the target center on the left side when c is positive and on the right side when c is negative, and when c is 0 the aim line SHALL pass through the target center.

**Validates: Requirements 4.6**

### Property 5: Tip offset stays inside the miscue limit

*For any* spin x and y in [−1, 1], `spinToTip` SHALL return `(a, b)` with `a² + b² ≤ 0.25`, SHALL keep the sign of x in a and the sign of y in b, and SHALL return `(0, 0)` for `(0, 0)`.

**Validates: Requirements 4.8, 4.9**

### Property 6: Speed conversion stays in the kernel range

*For any* number (including 0, negative, very large, NaN, and infinite values), `speedToV0` SHALL return a value `v0` with `0 < v0 ≤ 15`, and *for any* speed inside the slider range 0.5..10, `v0` SHALL equal the speed.

**Validates: Requirements 4.10**

### Property 7: Sample times are well formed and interpolation is exact at samples

*For any* sorted list of event times inside `[0, duration]` with `duration > 0`, `sampleTimes` SHALL return a strictly increasing list that starts at 0, ends at `duration`, contains every event time, and has no gap larger than `SAMPLE_DT`; and *for any* result, `positionAt` at a sample time SHALL return exactly the stored sample, and at any time between two samples SHALL return a point inside the bounding box of those two samples.

**Validates: Requirements 5.4**

### Property 8: Determinism and no mutation

*For any* valid shot setup, building the kernel input and running the vendored kernel twice SHALL produce deep-equal shot results, and the setup and the diagram ball positions passed in SHALL be unchanged afterwards (checked with a deep-frozen input).

**Validates: Requirements 5.7, 5.8**

### Property 9: Judgement matches a reference model

*For any* list of normalized events, `judgeShot` SHALL report `valid = true` if and only if the cue ball touches both object balls and the cue ball has at least 3 cushion events before the second object-ball contact; `cushionCount` SHALL equal the number of cue-ball cushion events before the second contact (or in the whole shot when there is no second contact); and `reason` SHALL be `null` when valid, `noObjectBall` when the cue ball touches no object ball, `noSecondBall` when it touches only one, and `fewCushions` otherwise.

**Validates: Requirements 6.1, 6.2, 6.3, 6.4**

### Property 10: Events after the second hit do not change the judgement

*For any* list of normalized events in which the cue ball contacts the second object ball, appending any events after that contact, or removing events after it, SHALL leave `valid`, `cushionCount`, and `reason` unchanged.

**Validates: Requirements 6.7**

### Property 11: Extra cushions before the second hit never lower the count

*For any* list of normalized events and *for any* position before the second object-ball contact, inserting a cue-ball cushion event there SHALL give a `cushionCount` that is not smaller than before.

**Validates: Requirements 6.8**

### Property 12: Setup key detects every change

*For any* shot setup, `setupKey` SHALL be equal for two deep copies, and *for any* single change to a ball position, the cue ball, the speed, the aim mode or angle, the contact offset, or the spin, `setupKey` SHALL differ from the original key.

**Validates: Requirements 8.1, 8.2**

### Property 13: Playback advances at the chosen rate and stops at the end

*For any* duration > 0, *for any* speed in {0.25, 0.5, 1}, and *for any* list of non-negative wall-clock steps applied with `tick` while playing, the time SHALL equal `min(duration, speed · sum(steps))` (within 1e-9), the time SHALL never decrease and never exceed the duration, and `playing` SHALL be `false` whenever the time equals the duration.

**Validates: Requirements 9.3, 9.6**

### Property 14: Ball positions depend only on time

*For any* shot result and *for any* list of steps, the ball positions drawn after playing through the steps SHALL equal the ball positions drawn after a `seek` to the same time.

**Validates: Requirements 9.5, 9.9**

### Property 15: Travelled path is a growing prefix

*For any* shot result, ball, and times `t1 ≤ t2` in `[0, duration]`, `pathPrefix(t1)` SHALL start at the first path point, SHALL end at `positionAt(t1)`, and SHALL be a prefix of `pathPrefix(t2)` apart from its final point.

**Validates: Requirements 7.3**

### Property 16: Simplification keeps the endpoints and a subsequence of points

*For any* path of at least 2 points, `simplifyPath` SHALL return at least 2 points, SHALL keep the first and last input points, and SHALL return only input points in their original order.

**Validates: Requirements 10.2, 10.4, 10.7**

### Property 17: Simplified line stays within 1 mm of the path

*For any* path in normalized coordinates, every input point SHALL lie within 1 mm (plus 1e-9) of the simplified polyline, with distances measured in millimeters on the cloth.

**Validates: Requirements 10.3**

### Property 18: Movie frame times follow 30 fps and the playback speed

*For any* duration in (0, 10] and *for any* speed in {0.25, 0.5, 1}, `simulationFrameTimes` SHALL return a list that starts at 0, ends at the duration, is strictly increasing, steps by `speed/30` between all frames except the last one, and has a movie length `(count − 1)/30` s that is at least `duration/speed` and less than `duration/speed + 1/30`.

**Validates: Requirements 11.3, 11.4**

### Property 19: Simulation section round trip

*For any* valid shot setup (without ball positions) and result summary, `parseSimulationSection(JSON.parse(JSON.stringify(toSimulationSection(setup, result))))` SHALL return `ok` with an equivalent setup and the same saved summary.

**Validates: Requirements 12.1, 12.8**

### Property 20: Invalid sections are rejected without errors

*For any* value that is not a valid section (wrong types, out-of-range numbers, missing fields, unknown `schema`, spin radius above 0.8), `parseSimulationSection` SHALL return `invalid` with a reason and SHALL NOT throw.

**Validates: Requirements 12.6**

### Property 21: Diagrams without a simulation section are unaffected

*For any* JSON object that has no `simulation` key, `parseSimulationSection` SHALL return `none`, and `withSimulation(diagram, null)` SHALL return an object deep-equal to the input.

**Validates: Requirements 12.3, 12.9**

## Error Handling

All user messages are Spanish and live in `messages.js`.

| Situation | Behavior |
| --- | --- |
| Kernel files fail to load (network, wasm error) | Status `error`, message "No se pudo cargar el motor de física", button "Reintentar". The worker is disposed so retry starts clean. |
| Loaded version differs from `PINNED_KERNEL_VERSION` | Error code `version`, message names both versions. The simulation is not run. |
| Ball out of bounds or balls overlap | Not sent to the kernel. Message names the problem and the balls. Setup and result stay unchanged. |
| Kernel rejects the scenario (`EngineError`, `ValidationError`) | Status `error` with "El motor rechazó el disparo" and the kernel text. Previous setup and result stay unchanged. |
| Table geometry differs from 1.42 × 2.84 m (±5 mm) | Error `wrongTable`. This protects against a wrong equipment id. |
| No result after 10 s | The client terminates the worker, shows "La simulación tardó más de 10 segundos", and creates a new worker on the next try. |
| Cue and target balls too close for `asin` | Not possible after overlap validation (`L ≥ 2R`), and `c` is clamped to 0.98. |
| Saved section invalid | Diagram loads, section ignored, message "La simulación guardada no es válida y se ignoró". |
| Saved section valid, kernel cannot load | Diagram loads. The saved judgement and cushion count are shown as stored values, with no paths and a note that they come from the file. |
| Kernel version or build differs from the saved one | Warning "El resultado puede ser distinto: el archivo se guardó con otra versión del motor". The new result is shown. |
| Movie frame render throws | The exporter stops, shows "No se pudo generar la animación", and leaves the existing frame list unchanged. |
| Stale result | Label "Resultado desactualizado" and faded paths. The diagram balls are drawn. |
| Ball does not move | "Convertir en línea" is disabled for that ball. |

A new simulation request while one is running is ignored, because the button is disabled. `clear()` cancels playback and drops the result.

## Testing Strategy

### Property-based tests

The feature has pure logic with large input spaces (geometry, event lists, serialization), so property-based testing applies to those modules. It does not apply to the canvas drawing, the React panel layout, the worker lifecycle, or the build setup. Those use example tests, mock-based tests, or manual checks.

- Library: **fast-check** with **Vitest** (`npm test` runs `vitest run`, Node environment).
- Each correctness property above is implemented by a **single** property test with at least **100 iterations** (`numRuns: 100`; Property 8 uses 100 runs because each kernel run takes a few milliseconds).
- Each test has a tag comment in this format: `// Feature: sketcher-2d-simulation, Property N: <property title>`.
- Generators: positions in [0, 1]² (with edge values 0 and 1), event lists built from arrays of `{type, ball, a, b}` records with random order, valid and invalid section objects built from the field rules, and random JSON objects for Property 21.

Test files sit next to the modules (`mapping.test.js`, `aim.test.js`, `judge.test.js`, `sampling.test.js`, `playback.test.js`, `simplify.test.js`, `serialize.test.js`, `movieFrames.test.js`, `setup.test.js`, `ballsCheck.test.js`).

### Kernel test in Node (requirement 13.4)

`kernel.node.test.js` reads `pool_wasm_bg.wasm` from disk, calls `init(glue, bytes)`, and checks:

1. The wasm SHA-256 prefix equals `KERNEL_BUILD`, and `engine.version()` equals `PINNED_KERNEL_VERSION`.
2. The carom scenario has table `1.42 × 2.84`, 4 linear cushions, no pockets, `table_id = umb_carom_284`, and ball radius `0.03075` for all balls.
3. A fixed three-cushion shot (positions, speed, aim, spin fixed in the test) gives a fixed result: the exact event kind sequence for the cue ball, `valid = true`, `cushionCount = 3` (or the value found when the golden shot is recorded), and a duration within 1e-6 s of the recorded value.
4. Property 8 (determinism and no mutation).
5. Round trip of the saved section: parse, rebuild the setup, run the kernel, and compare the judgement with the saved one.

The golden shot is created during implementation by running the kernel on a known three-cushion setup and recording the output in the test.

### Example and mock-based tests

- `panelModel`: labels and enabled buttons for each status (idle, loading, running, error), default speed 3, range 0.5..10 step 0.1, default cue white, playback speed default 1x, text builders for "Válida/No válida", "Solo 2 bandas", "Resultado desactualizado", and time text.
- `kernelClient` with a fake worker and fake timers: first-use creation, reuse, load error then retry, 10 s timeout with worker termination, kernel error passes through.
- `makeLineFromPath`: default style, width, color, `isArrow: false`.
- Load flow with a failing client (stored values shown) and a stored pre-feature diagram JSON (backward compatibility, requirement 12.9).
- `drawSimulationOverlay` with a mock 2D context: path colors, faded style when stale, the same call sequence from the canvas and from `hdRender`.
- Movie exporter with a throwing `drawFrame` (existing frames unchanged) and with no simulation item (old code path).

### Manual and smoke checks

- `npm run build`: the Kernel files appear only in the worker chunk and as a hashed asset on the same origin; the main bundle size does not grow by the kernel size.
- Browser check that no `.wasm` request happens before the first "Simular".
- Phone and touch check in device emulation at 600 px and 900 px: the panel fits, sliders and buttons are reachable, the canvas still handles touch.
- Export a movie with and without the simulation option in MP4 and WebM.
- `npm run lint` and `npm test` both pass; `npm run build` succeeds.

### Risks

- **Vite 8 worker and wasm handling.** The glue file refers to the wasm with `new URL(..., import.meta.url)`. The first implementation task builds a minimal worker and confirms that `vite build` and `vite dev` both serve the wasm. If this fails, the fallback is to import the wasm with `?url` and pass it to `init`.
- **Kernel version string is weak.** Mitigated by the wasm hash and commit in the manifest and in the saved file.
- **Movie export runtime.** A 10 s shot at 0.25x makes about 1200 frames at HD size. Rendering on demand keeps memory flat, but the encode time can be long. The progress bar shows it.

## Addendum: Target ball from a drawn line (Requirement 14)

### Decision

The line chooses the **target ball only**. The contact slider still decides the contact point, using the existing `deriveAim`. This keeps one source of truth for the aim angle and keeps the derived-aim property (Property 4) valid.

### Changes

- `aim.js`: add `pickTargetFromLine(points, balls, cue)` that returns `'white' | 'yellow' | 'red' | null`. It takes the first segment of `points`, builds the ray from its first point, and returns the object ball (not `cue`) with the smallest perpendicular distance to the ray, measured in millimeters. A ball behind the ray start is measured by its distance to the start point. It returns `null` when `points` has fewer than 2 points or the first segment has zero length.
- `setup.js`: `assignBalls(cueBall, targetOverride)` accepts an optional target. With a white cue the target is `yellow` or `red`, and the other object ball takes the remaining name. `buildSetup` stores `aim.mode` as `'auto' | 'manual'` and a new `aim.lineTarget` (a ball name or `null`). `setupKey` includes `aim.lineTarget`, so a change of the chosen ball marks the result stale.
- `buildKernelInput`: uses `assignBalls(cueBall, aim.lineTarget)` and ids cue 0, target 1, other 2 as before. Manual mode ignores `lineTarget`.
- `simulationController.js`: new `useLine` option and `setSelectedLine(points)`. On each change it recomputes `lineTarget` with `pickTargetFromLine`. When `useLine` is on and `lineTarget` is `null`, `simulate()` is blocked with the hint code `noLine`.
- `TableCanvas.jsx` and `App.jsx`: pass the selected line points (or `null`) to the controller through the existing `onLineStateChange` data.
- `SimulationPanel.jsx` and `messages.js`: checkbox "Usar línea/flecha seleccionada" and the Spanish hint "Selecciona una línea o flecha con al menos 2 puntos".
- `serialize.js`: the `simulation.aim` object gains optional `useLine` (boolean) and `lineTarget` (ball name or `null`). Files without them parse as `useLine: false`. Schema stays at 1 because the fields are optional.

### Correctness property

### Property 22: Line picks the nearest object ball

*For any* three ball positions and *for any* line with at least 2 distinct points, `pickTargetFromLine` SHALL return an object ball (never the cue ball) with the smallest distance to the ray of the first segment, and SHALL return `null` when the line has fewer than 2 points or a zero-length first segment.

**Validates: Requirements 14.2, 14.3, 14.7, 14.12**

## Addendum: Toma/Efecto widget shows the chosen target (Requirement 15)

Today `StrikePanel.jsx` (live HTML widget) and the baked widget in `TableCanvas.jsx` (step 8, `drawWidgetBall(..., '2', ...)`) draw a fixed yellow "2" object ball and a white "1" reference ball.

### Changes

- New pure module `src/simulation/widgetBalls.js` with `widgetBalls({ cueBall, lineTarget, useLine })`. It returns `{ object, reference }`, each one of `'white' | 'yellow' | 'red'`. Rules: `reference = cueBall`; `object = lineTarget` when `useLine` is on and `lineTarget` is a valid object ball; otherwise the previous default (`yellow` for a white cue, `white` for a yellow cue).
- `BALL_STYLE` table (fill, edge, shadow, label, text color) for the three balls, shared by `StrikePanel.jsx` and the canvas widget so both look the same. Values for white and yellow are copied from the current code, and red from the canvas ball colors.
- `StrikePanel.jsx` and `TableCanvas.jsx`: new optional prop `widgetBalls` (default `{ object: 'yellow', reference: 'white' }`), used instead of the hardcoded yellow and white. `hdRender.js` receives the same value through its existing options.
- `App.jsx`: computes `widgetBalls` from the simulation snapshot (`cueBall`, `useLine`, `lineTarget`) and passes it to `TableCanvas`.
- The strike value and drag behavior do not change. Only colors and labels change.

### Correctness property

### Property 23: Widget balls are distinct and follow the target

*For any* cue ball (white or yellow), `useLine` flag, and `lineTarget` (null or any ball name), `widgetBalls` SHALL return an `object` that differs from `reference`; SHALL return `reference` equal to the cue ball; SHALL return `object` equal to `lineTarget` exactly when `useLine` is on and `lineTarget` is an object ball (not the cue); and otherwise SHALL return the default object ball.

**Validates: Requirements 15.1, 15.2, 15.3, 15.8**

## Addendum: Cushion-first line (Requirements 14.2, 14.4, 14.12 to 14.17, 15.8 to 15.11)

This addendum replaces the selection rule of the first addendum (nearest object ball) and extends the widget addendum.

### New selection rule

`pickTargetFromLine(points, balls, cue)` now returns `{ target, aimDeg }`:

1. If `points` has fewer than 2 points or a zero-length first segment, return `{ target: null, aimDeg: null, usable: false }`.
2. The ray starts at the cue ball center (not at the first point of the line) and follows the direction of the first segment. Work in millimeters.
3. Find the first cushion hit of the cue ball center. The cue ball center is limited to the cloth inset by the ball radius R. Let `tCushion` be the distance along the ray to that hit.
4. For each object ball, let `along` be the projection of the ball center on the ray and `perp` the perpendicular distance. The ball is hit when `0 < along ≤ tCushion + 2R` and `perp ≤ 2R`.
5. `target` is the hit ball with the smallest `along`. If none is hit, `target` is `null`.
6. `aimDeg` is always the screen angle of the first segment. It is used only when `target` is `null`.

Result: `{ usable: true, target, aimDeg }`.

### Setup and kernel input

- `buildSetup` stores `aim.lineTarget` (ball name or `null`) and `aim.lineAimDeg` (number or `null`). `setupKey` includes both. When `lineTarget` is `null` and the line is used, `strike` is normalized to `0` in the key, so a contact change does not mark the result stale (Requirement 14.15).
- `buildKernelInput`, in auto aim with the line option on:
  - `lineTarget` set: unchanged (`deriveAim` with the contact value).
  - `lineTarget` null and `lineAimDeg` set: the angle is `lineAimDeg`, the contact is ignored, `assignBalls` uses the default pairing for the other two balls (object ids 1 and 2 follow the default mapping).
- Manual aim still wins over the line.

### Controller and panel

- `simulationController.js` stores `lineUsable`, `lineTarget`, `lineAimDeg` from `pickTargetFromLine` and exposes `cushionFirst = useLine && lineUsable && lineTarget === null`.
- `SimulationPanel.jsx` shows the Spanish note "Primer toque: banda, sin bola objetivo" when `cushionFirst` is true.

### Widget

`widgetBalls({ cueBall, lineTarget, useLine, lineUsable })` returns `{ object, reference }` where `object` can now be `null`:
- `useLine && lineUsable && lineTarget` set: `object = lineTarget`.
- `useLine && lineUsable && lineTarget === null`: `object = null` (cushion first).
- Otherwise: the previous default (yellow for a white cue, white for a yellow cue).

`StrikePanel.jsx`, the baked widget in `TableCanvas.jsx`, and `hdRender.js` draw no object ball and no toma drag when `object` is `null`. They keep the cue ball and its spin marker, and the spin drag keeps working. The stored `strike` value is not touched.

### Correctness properties

### Property 24: Cushion-first lines launch along the first segment

*For any* ball layout and *for any* line with at least 2 distinct points whose ray hits no object ball before the first cushion (hit rule above), `pickTargetFromLine` SHALL return `target = null` and `aimDeg` equal to the angle of the first segment, and `buildKernelInput` SHALL use that angle and SHALL ignore the contact value.

**Validates: Requirements 14.13, 14.17**

### Property 25: First ball along the ray is the target

*For any* ball layout and *for any* line whose ray hits at least one object ball, `pickTargetFromLine` SHALL return the hit ball with the smallest distance along the ray, and that ball SHALL not be the cue ball.

**Validates: Requirements 14.2, 14.12**

### Property 26: Contact value is ignored when there is no target

*For any* setup in cushion-first mode and *for any* two contact values, `setupKey` and the launch angle SHALL be equal.

**Validates: Requirements 14.13, 14.15**

Property 22 is replaced by Properties 24 and 25. Property 23 is extended: `object` may be `null` exactly when the line option is on, the line is usable, and there is no target.

## Addendum: The line is the base aim, the slider refines (Requirements 14.4, 14.18 to 14.21)

This addendum extends the cushion-first addendum. The first segment of the line always gives the base trajectory.

### Contact from the line

`pickTargetFromLine` also returns `lineContact`:

- When `target` is not `null`, `lineContact = clamp(signedPerp / (2R), −0.98, 0.98)`. `signedPerp` is the signed perpendicular distance, in millimeters, of the target center from the ray (positive when the target center lies to the right of the ray as seen from the cue ball, so that the aim line passes to the left of the target center, as in Requirement 4.6). The sign must satisfy Property 4 of `deriveAim`: `deriveAim(cue, target, lineContact)` returns the angle of the first segment.
- When `target` is `null`, `lineContact` is `null`.

### Sync and refinement

- `simulationController.js` stores `contactFromLine` (the last value that came from the line). When `useLine` is on and the pair `(lineTarget, line direction)` changes and `lineContact` is not `null`, the controller calls `setStrike(lineContact)` through the `App` callback. The Toma/Efecto widget shows this value.
- A later user drag on the widget sets `strike` normally. Because `strike` is part of `setupKey`, the result becomes stale (refinement, Requirement 14.19).
- The sync happens only when the line or the target changes. It does not run again on each render, so it never overwrites a user refinement of the same line.
- Moving the line again resets the slider to the new line contact, which discards the earlier refinement. This is the intended behavior: the line is the base, and the slider refines it.
- Cushion-first shots (no target) keep the previous behavior: the angle is `lineAimDeg` and the slider is ignored.

### Summary of the aim rule

| Line option | Ball on the first segment | Aim |
|---|---|---|
| Off | any | As before (Requirement 4.6 or 4.7) |
| On | no (cushion first) | Angle of the first segment |
| On | yes | `deriveAim(cue, target, strike)`, with `strike` set from the line and refined by the user |

### Correctness property

### Property 27: The line contact reproduces the line angle

*For any* ball layout and *for any* line whose ray hits a Target_Ball with `|signedPerp| ≤ 0.98·2R`, `deriveAim(cue, target, lineContact)` SHALL equal the angle of the first segment within 1e-6 degrees, and a second pass (re-picking from the resulting angle) SHALL return the same target and the same `lineContact` (idempotence).

**Validates: Requirements 14.18, 14.20, 14.21**


## Addendum: Line used automatically (task 19)

Decision: the simulation follows the first arrow segment by default (Requirements 14.1 and 14.6).

- `controls.useLine` defaults to `true` in `simulationController.js`. The option stays a checkbox; unticking it restores the old automatic aim (yellow target, Contact_Offset).
- Line choice (`lineInUse`): the selected line if it has a usable first segment and its first point is within 2R (61.5 mm, mm space) of the cue ball center; otherwise the most recently added line with the same property. TableCanvas exposes `lines` through `onLineStateChange`; App.jsx forwards them with `setLines` (useSimulation, controller).
- No qualifying line: the aim falls back to the automatic one. `snapshot.noLine` stays as an informational flag for the note "Sin línea desde la bola: puntería automática". It no longer blocks `simulate()` and the `noLine` error code is removed.
- Manual aim still wins over the line.
- Compatibility: sections saved without `aim.useLine` still parse to `useLine: false` and restore that way. Only new sessions start with `true`; saved sections with `useLine` store and restore that value.
- Regression test: `src/simulation/lineAutoUse.regression.test.js`.

## Addendum: Squirt compensation (Requirement 16)

### Facts measured with the vendored kernel

The kernel models cue deflection with the TP A-31 end-mass squirt model (`CueParams.end_mass`). Measured initial deviation of the cue ball at v0 = 3 m/s, no top or back spin:

| Cue | end_mass | side a = 0.2 | side a = 0.4 |
|---|---|---|---|
| `carom_conical` (used) | 4.5 g | 0.42° | 0.81° |
| `carbon_ld` | 1.7 g | 0.17° | 0.32° |

The deviation grows almost linearly with `a`. The user chose to keep `carom_conical` and compensate the aim.

### Mechanism (`kernelRunner.js`, shared by the worker and Node)

- New pure helper `measureSquirt(engine, { v0, a, b })` builds a probe scenario with only the cue ball, at the table center, launched along kernel +y (`phi = π/2`) with the same `v0`, `a`, `b`, cue, cloth, and seed. It samples the cue ball at `t = 0` and at `t = 0.02 s` (before any contact, since the ball is alone and far from cushions) and returns `squirt = atan2(dy, dx) − π/2` in radians. When `a = 0` it returns `0` without simulating.
- `runShot(engine, input)` with `input.compensateSquirt === true` computes `s = measureSquirt(...)` and sends `phi − s` to the kernel. One correction step is enough when the squirt does not depend on `phi` (free table, theta = 0). A second probe at `phi − s` checks the residual. If the residual is above 0.01°, it applies one more step.
- The result includes `squirtDeg` (the compensated angle in degrees, 0 when off).
- `buildKernelInput` adds `compensateSquirt` from the setup. `setupKey` includes it.

### Controller, panel, save

- `simulationController.js`: new control `compensateSquirt` (default `true`) with `setCompensateSquirt`. It is part of the setup, so toggling it marks the result stale.
- `SimulationPanel.jsx` and `messages.js`: checkbox "Compensar desviación del taco" and the result line "Desviación compensada: X,X°" when `squirtDeg ≠ 0`.
- `serialize.js`: optional `compensateSquirt` boolean in the `simulation` section. When it is missing, it parses as `false` (older files reproduce). Schema stays 1.

### Correctness properties

### Property 28: The cue ball leaves along the aim

*For any* `v0` in [0.5, 10], *for any* spin inside the limit, and *for any* aim angle, with `compensateSquirt` on, the initial direction of the cue ball (from the first two samples before any contact) SHALL equal the aim angle within 0.05°.

**Validates: Requirements 16.2, 16.9**

### Property 29: No side spin means no correction

*For any* `v0` and *for any* `b`, with `a = 0`, `measureSquirt` SHALL return 0 and the kernel `phi` SHALL equal the uncompensated `phi`.

**Validates: Requirements 16.5**

## Addendum: Stroke type (Requirement 17)

### Decision

The kernel strike is an instantaneous impulse (free strike for cue elevation below 60°). The finite-dwell model (Amendment 024) is read only for massé strikes. Cue motion after contact therefore has no effect in the kernel. The user chose to model the stroke type as a Speed range, without inventing physics.

### Changes

- `constants.js`: `STROKES = { follow: { min: 0.5, max: 10, step: 0.1, default: 3 }, held: { min: 0.5, max: 3, step: 0.1, default: 1.5 } }`. `SPEED` stays as the `follow` range for compatibility.
- New pure module `src/simulation/stroke.js`:
  - `strokeRange(stroke)` returns the range for `'follow' | 'held'` (unknown values fall back to `follow`).
  - `applyStroke(speed, stroke)` returns the speed clamped to the range of `stroke` (a speed already inside is returned unchanged; a non-finite speed becomes the stroke default).
- `simulationController.js`: new control `stroke` (default `'follow'`) and `setStroke(stroke)`, which also sets `speed = applyStroke(speed, stroke)`. `setSpeed` clamps to the current stroke range.
- `setup.js`: `buildSetup` stores `stroke` (default `'follow'`). `setupKey` does NOT include `stroke` (speed already covers the physics), so a stroke change that keeps the speed does not mark the result stale. `buildKernelInput` is unchanged.
- `panelModel.js` and `PANEL_DEFAULTS`: the speed slider model reads `strokeRange(stroke)`.
- `SimulationPanel.jsx` and `messages.js`: two-button selector "Golpe: Alargado / Sostenido" (44 px touch targets, `aria-pressed`) above the speed slider, and the Spanish description line.
- `serialize.js`: optional `stroke` (`'follow' | 'held'`); missing parses as `'follow'`; any other value is invalid; a `speed` outside `strokeRange(stroke)` is invalid. Schema stays 1.

### Correctness property

### Property 30: Stroke range keeps the speed inside

*For any* number `speed` (including non-finite values) and *for any* stroke in `{follow, held}`, `applyStroke(speed, stroke)` SHALL lie inside `strokeRange(stroke)`, and when `speed` is already inside that range, it SHALL be returned unchanged.

**Validates: Requirements 17.3, 17.4, 17.5, 17.9**

## Addendum: Direct MP4 export of the simulation (Requirement 18)

### Changes

- `movieExport.js`:
  - `exportMovieWebM(items, options)` accepts `options.filenameBase` (default `billiard-movie`) and returns `{ format: 'mp4' | 'webm' | 'png' }` so the caller knows which format was saved. The download name becomes `<filenameBase>-<Date.now()>.<ext>`. Existing callers ignore the return value, so the "Película HD" path does not change.
  - New `exportSimulationVideo(item, { onProgress })` = `exportMovieWebM([item], { onProgress, filenameBase: 'billiard-simulacion' })`.
- `App.jsx`: extract the existing code that builds the `kind: 'simulation'` item (`duration`, `speed`, `width`, `height`, `drawFrame` with `captureFrame({ canvas, simulation: { result, time, stale: false } })`) into a helper `buildSimulationItem(result, speed)`, used by both the movie export and the new action. New state `simExport` (`{ running, done, total, message }`) and handler `handleSaveSimulationVideo`, passed to `SimulationPanel`.
- `SimulationPanel.jsx` and `messages.js`: "Guardar MP4" button (44 px) in the replay controls, progress bar and text "Fotograma X / Y", the WebM notice, the error message, and the stale hint. "Simular" is disabled while exporting.
- `panelModel.js`: `saveVideoModel({ result, stale, exporting })` returns `{ label, disabled, hint }`.

### Correctness property

Property 18 already covers the frame count. An example test checks that `exportSimulationVideo` produces exactly `simulationFrameTimes(duration, speed).length` encoded frames, names the file `billiard-simulacion-*.mp4`, and reports `format: 'webm'` when WebCodecs is missing.
