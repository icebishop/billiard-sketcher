# Implementation Plan: Sketcher 2D Simulation

## Overview

This plan builds the simulation in small steps. First, a spike proves that the vendored OpenBilliards kernel loads in a Vite 8 module Web Worker. Then the pure logic modules are written in `src/simulation/`, each with its property tests. After that come the kernel test in Node, the worker and client, the React hook, and the UI. The extras (replay, convert to line, movie export, save and load) come last. All code is JavaScript (the project uses React and Vite, and the design uses JavaScript modules). All user-facing text is in Spanish. Code comments are in English.

## Tasks

- [x] 1. Spike: vendor the kernel, set up tests, and prove the worker and wasm loading
  - [x] 1.1 Vendor the OpenBilliards artifacts
    - Copy `pool_wasm.js`, `pool_wasm_bg.wasm`, and the compiled SDK files into `src/vendor/openbilliards/` (`pool-wasm/` and `pool-sdk/`)
    - Copy `LICENSE`, `NOTICE`, and `THIRD_PARTY_NOTICES.md` next to them
    - Write `VENDOR.md` with the source URL, the pinned commit SHA, the kernel version string, the wasm SHA-256, the copy date, and the license summary
    - Write `manifest.js` that exports `PINNED_KERNEL_VERSION` (`'0.1.0+snapshot'`), `KERNEL_BUILD` (first 12 hex characters of the wasm SHA-256), and `COMMIT`
    - Add `ignorePatterns` for `src/vendor/**` to `.oxlintrc.json` and check that `npm run lint` still passes
    - _Requirements: 2.1, 2.2, 2.3, 1.6, 13.5_

  - [x] 1.2 Add Vitest and fast-check
    - Install `vitest` (a version that supports Vite 8) and `fast-check` as dev dependencies
    - Add the npm script `"test": "vitest run"` and a Vitest config that uses the Node environment and finds `src/**/*.test.js`
    - Add one small smoke test to prove that the runner works
    - _Requirements: 13.1, 13.2_

  - [x] 1.3 Prove the module Web Worker and wasm loading in the Vite build
    - Set `worker.format = 'es'` in `vite.config.js`
    - Create a minimal `src/simulation/kernelWorker.js` that initializes the vendored kernel with the SDK `init(glue)` and posts back `{ type: 'ready', version }`
    - Create the worker with `new Worker(new URL('./kernelWorker.js', import.meta.url), { type: 'module' })` from a temporary call in the app, only after a user action
    - Run `npm run build` and `npm run preview`, and check that the wasm is a hashed asset on the same origin, that it loads only after the first action, and that the version string is correct
    - If the wasm does not load, use the design's fallback: import the wasm with `?url` and pass the URL to `init`
    - Write the result (which way works) in `VENDOR.md`
    - _Requirements: 1.1, 1.2, 1.6, 2.5_

- [x] 2. Implement the pure simulation modules
  - [x] 2.1 Create `constants.js` and `mapping.js`
    - Define the table size, ball radius, speed range, kernel limit, timeout, sample step, movie fps, seed, simplify tolerance, and the carom equipment ids
    - Implement `toKernel`, `toNorm`, `screenAngleToPhi`, `phiToScreenAngle`, and `normToMm` with the +90° rotation from the design
    - _Requirements: 3.1, 3.2, 3.4, 3.5_

  - [x] 2.2 Write property test for the mapping round trip
    - **Property 1: Mapping round trip**
    - **Validates: Requirements 3.2, 3.3**

  - [x] 2.3 Write property test for the rigid motion
    - **Property 2: Mapping is a rigid motion inside the table**
    - **Validates: Requirements 3.1**

  - [x] 2.4 Implement `ballsCheck.js`
    - Implement `validateBalls` for out-of-bounds and overlapping balls, with the tolerance from the design
    - Return the ball names so the Spanish message can name them
    - _Requirements: 3.6_

  - [x] 2.5 Write property test for ball validation
    - **Property 3: Ball validation matches the reference rule**
    - **Validates: Requirements 3.6**

  - [x] 2.6 Implement `aim.js` and `spin.js`
    - Implement `deriveAim` with the contact clamp of ±0.98
    - Implement `spinToTip` (radius limit 0.8, scale 0.5/0.8) and `speedToV0` (clamp to the kernel range, fallback for non-finite values)
    - _Requirements: 4.6, 4.7, 4.8, 4.9, 4.10_

  - [x] 2.7 Write property test for the derived aim
    - **Property 4: Derived aim passes at the offset distance**
    - **Validates: Requirements 4.6**

  - [x] 2.8 Write property test for the tip offset
    - **Property 5: Tip offset stays inside the miscue limit**
    - **Validates: Requirements 4.8, 4.9**

  - [x] 2.9 Write property test for the speed conversion
    - **Property 6: Speed conversion stays in the kernel range**
    - **Validates: Requirements 4.10**

  - [x] 2.10 Implement `setup.js`
    - Implement `buildSetup` (frozen copy), `setupKey`, `assignBalls`, and `buildKernelInput`
    - Use fixed kernel ids: cue 0, target 1, other 2
    - Do not mutate the input
    - _Requirements: 3.1, 4.3, 4.4, 4.5, 5.1, 5.8, 8.1, 8.2_

  - [x] 2.11 Write property test for the setup key
    - **Property 12: Setup key detects every change**
    - **Validates: Requirements 8.1, 8.2**

  - [x] 2.12 Implement `events.js` and `judge.js`
    - Implement `normalizeEvents` and `judgeShot` with the rules and reason codes from the design
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.6_

  - [x] 2.13 Write property test for the judgement
    - **Property 9: Judgement matches a reference model**
    - **Validates: Requirements 6.1, 6.2, 6.3, 6.4**

  - [x] 2.14 Write property test for events after the second hit
    - **Property 10: Events after the second hit do not change the judgement**
    - **Validates: Requirements 6.7**

  - [x] 2.15 Write property test for extra cushion events
    - **Property 11: Extra cushions before the second hit never lower the count**
    - **Validates: Requirements 6.8**

  - [x] 2.16 Implement `sampling.js`
    - Implement `sampleTimes`, `buildResult`, `positionAt`, and `pathPrefix`
    - Use linear interpolation, and include every event time in the samples
    - _Requirements: 5.4, 7.1, 7.2, 7.3_

  - [x] 2.17 Write property test for sampling and interpolation
    - **Property 7: Sample times are well formed and interpolation is exact at samples**
    - **Validates: Requirements 5.4**

  - [x] 2.18 Implement `playback.js`
    - Implement the pure `playbackReducer` (`play`, `pause`, `seek`, `setSpeed`, `tick`)
    - Implement `createPlaybackStore` with `requestAnimationFrame` running only while playing
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.6, 9.7_

  - [x] 2.19 Write property test for playback
    - **Property 13: Playback advances at the chosen rate and stops at the end**
    - **Validates: Requirements 9.3, 9.6**

  - [x] 2.20 Write property test for the travelled path
    - **Property 15: Travelled path is a growing prefix**
    - **Validates: Requirements 7.3**

  - [x] 2.21 Write property test for positions depending only on time
    - **Property 14: Ball positions depend only on time**
    - **Validates: Requirements 9.5, 9.9**

  - [x] 2.22 Implement `simplify.js`
    - Implement `simplifyPath` (Ramer–Douglas–Peucker in millimeter space, keeps the first and last points)
    - Implement `pathToLine` with the same defaults as `finishCurrentLine`
    - _Requirements: 10.2, 10.3, 10.4, 10.5, 10.7_

  - [x] 2.23 Write property test for simplification endpoints
    - **Property 16: Simplification keeps the endpoints and a subsequence of points**
    - **Validates: Requirements 10.2, 10.4, 10.7**

  - [x] 2.24 Write property test for the 1 mm tolerance
    - **Property 17: Simplified line stays within 1 mm of the path**
    - **Validates: Requirements 10.3**

  - [x] 2.25 Implement `serialize.js`
    - Implement `toSimulationSection`, `parseSimulationSection` (never throws), and `withSimulation`
    - Keep the diagram `version` at `'1.0'` and follow the field rules in the design
    - _Requirements: 12.1, 12.2, 12.3, 12.6, 12.8, 12.9_

  - [x] 2.26 Write property test for the section round trip
    - **Property 19: Simulation section round trip**
    - **Validates: Requirements 12.1, 12.8**

  - [x] 2.27 Write property test for invalid sections
    - **Property 20: Invalid sections are rejected without errors**
    - **Validates: Requirements 12.6**

  - [x] 2.28 Write property test for diagrams without a section
    - **Property 21: Diagrams without a simulation section are unaffected**
    - **Validates: Requirements 12.3, 12.9**

  - [x] 2.29 Implement `movieFrames.js`
    - Implement `simulationFrameTimes(duration, speed, fps = 30)`
    - _Requirements: 11.3, 11.4_

  - [x] 2.30 Write property test for movie frame times
    - **Property 18: Movie frame times follow 30 fps and the playback speed**
    - **Validates: Requirements 11.3, 11.4**

- [x] 3. Run the kernel in Node
  - [x] 3.1 Implement `kernelRunner.js`
    - Implement `buildScenario(engine, input)` and `runShot(engine, input)` without any DOM code
    - Use `caromStart` as the template, check the table size (error `wrongTable`), build the shot with `ShotBuilder`, simulate, sample the positions, and free the sampler
    - Reduce the raw events to `{ t, kind, ball, b1, b2 }` objects and return `times` and `positions` as `Float64Array` values
    - _Requirements: 3.4, 3.5, 5.1, 5.4_

  - [x] 3.2 Write the Node kernel test `kernel.node.test.js`
    - Read `pool_wasm_bg.wasm` from disk and call `init(glue, bytes)`
    - Check the wasm hash against `KERNEL_BUILD` and the version against `PINNED_KERNEL_VERSION`
    - Check the carom table (1.42 × 2.84, 4 linear cushions, no pockets, `umb_carom_284`) and the ball radius 0.03075
    - Record a known three-cushion shot and assert its event sequence, `valid = true`, cushion count, and duration (within 1e-6 s)
    - Check that the saved section round trip gives the same judgement after a new kernel run
    - This test is required (not optional) because requirement 13.4 asks for it
    - _Requirements: 13.3, 13.4, 2.5, 6.2, 12.8_

  - [x] 3.3 Write property test for determinism and no mutation
    - **Property 8: Determinism and no mutation**
    - Use a deep-frozen setup and 100 runs
    - **Validates: Requirements 5.7, 5.8**

- [x] 4. Checkpoint - Foundation
  - Ensure all tests pass, run `npm run lint`, and ask the user if questions arise.

- [x] 5. Build the worker and the client
  - [x] 5.1 Complete `kernelWorker.js`
    - Replace the spike code: initialize the kernel once, check the version, handle `simulate` messages with `runShot`, and post `ready`, `result`, or `error` (codes `load`, `version`, `kernel`, `wrongTable`)
    - Transfer the `Float64Array` buffers
    - _Requirements: 1.2, 2.5, 5.2, 5.5_

  - [x] 5.2 Implement `kernelClient.js`
    - Create the worker lazily on the first `run` and reuse it later
    - Expose `run`, `status` with subscribe (`idle | loading | running | error`), `retry`, and `dispose`
    - Check the version, apply the 10 s timeout, terminate the worker on timeout, and create a new worker on the next request
    - Dispose the worker after a load error so retry starts clean
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 2.5, 5.2, 5.3, 5.6_

  - [x] 5.3 Write mock-based tests for `kernelClient`
    - Use a fake worker and fake timers
    - Test first-use creation, reuse, load error then retry, the 10 s timeout with termination, and a kernel error passing through
    - _Requirements: 1.2, 1.4, 1.5, 5.5, 5.6_

- [x] 6. Build the hook and the state
  - [x] 6.1 Implement `useSimulation.js`
    - Own `cueBall`, `speed`, `aim`, `status`, `result`, `error`, `warning`, `selectedBall`, and the playback store
    - Implement `simulate()` (validate balls, build the kernel input, call the client, normalize events, judge, build the result, and start playback from time 0), `retry()`, and `clear()`
    - Compute `stale` from `result.key` and the current `setupKey`
    - Keep the previous setup and result when an error happens, and leave the diagram balls unchanged
    - _Requirements: 3.6, 5.1, 5.3, 5.4, 5.5, 5.8, 6.5, 7.5, 8.1, 8.2, 8.4_

  - [x] 6.2 Write example tests for the hook logic
    - Test the stale state after each control change, the replacement of a stale result by a new one, and that a failed run keeps the previous result
    - _Requirements: 5.5, 8.1, 8.2, 8.4_

- [x] 7. Build the user interface
  - [x] 7.1 Create `messages.js` and `panelModel.js`
    - Put all Spanish strings in `messages.js`
    - Implement the pure status-to-UI selectors in `panelModel.js` (button states, labels, result text, reason text, time text)
    - _Requirements: 1.3, 1.4, 4.1, 4.2, 4.3, 5.3, 6.5, 6.6, 8.3, 9.8_

  - [x] 7.2 Write example tests for `panelModel`
    - Test the labels and enabled buttons for idle, loading, running, and error
    - Test the defaults (speed 3, range 0.5 to 10, step 0.1, cue white, playback 1x) and the text for "Válida", "No válida", "Solo 2 bandas", and "Resultado desactualizado"
    - _Requirements: 1.3, 4.1, 4.3, 5.3, 6.5, 6.6, 8.3, 9.2_

  - [x] 7.3 Implement `drawOverlay.js`
    - Implement `drawSimulationOverlay` with the full paths, the travelled part, and the balls, in the draw order from the design
    - Use faded dashed paths when the result is stale
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 8.3_

  - [x] 7.4 Write mock-context tests for `drawSimulationOverlay`
    - Test the path colors, the faded style when stale, and the final positions at the end time
    - _Requirements: 7.1, 7.4, 8.3_

  - [x] 7.5 Update `TableCanvas.jsx`
    - Add the optional `simulation` prop and the `onBallsChange` callback
    - Call `drawSimulationOverlay` after the lines and before the strike widget, and skip the diagram balls while an up-to-date result is shown
    - Subscribe to the playback store with `useSyncExternalStore`
    - Add `addLine(line)` to the object sent through `onLineStateChange` (same state update as `finishCurrentLine`, and select the new line)
    - Keep `touch-action: none` and the existing pointer events
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 8.3_

  - [x] 7.6 Create `SimulationPanel.jsx` and connect it in `App.jsx`
    - Add the card after `MoviePanel` with the speed slider, the cue ball selector, the manual aim checkbox and angle input, the "Simular" button, the loading and running texts, the error text with "Reintentar", the result block, the kernel version line, "Resultado desactualizado", and "Limpiar"
    - In `App.jsx`, keep a `balls` mirror from `onBallsChange` and pass `balls`, `strike`, and `spin` to `useSimulation`
    - Pass the simulation state and playback store to `TableCanvas`
    - _Requirements: 1.3, 1.4, 2.4, 3.6, 4.1, 4.2, 4.3, 4.4, 4.5, 4.7, 5.3, 6.5, 6.6, 7.5, 8.3_

  - [x] 7.7 Make the panel work on phones and tablets
    - Make the card full width in the stacked layout and start it collapsed at 600 px or less
    - Give buttons and sliders at least 44 px touch height, and use `inputMode="decimal"` on number inputs
    - Check the layout at 600 px and 900 px
    - _Requirements: 7.6, 7.7_

- [x] 8. Checkpoint - Core UI
  - Ensure all tests pass, run `npm run lint`, and ask the user if questions arise.

- [x] 9. Add the extras
  - [x] 9.1 Add the replay controls
    - Add the play and pause button, the 0.25x, 0.5x, and 1x speed buttons, the timeline slider, and the "t / duración" text to `SimulationPanel.jsx`
    - Use the playback store for all of them, so play and slider give the same positions
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9_

  - [x] 9.2 Add "Convertir en línea"
    - Add the ball choice (Blanca, Amarilla, Roja) and the "Convertir en línea" button
    - Call `simplifyPath` and `pathToLine`, then `addLine` from the canvas, so the new line is selected and can be deleted with the existing delete action
    - Disable the button when the ball moves less than 1 mm, and show a short Spanish hint
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7_

  - [x] 9.3 Write example tests for `pathToLine`
    - Test the default style, width, color, and `isArrow: false`
    - _Requirements: 10.5_

  - [x] 9.4 Add the simulation to the movie export
    - Add an optional `simulation` parameter to `drawDiagramHD` in `hdRender.js` that calls `drawSimulationOverlay`
    - Add the `kind: 'simulation'` item with `drawFrame` to `movieExport.js`, rendering frames on demand at 30 fps for MP4 and WebM, with an `onProgress(done, total)` callback
    - Keep the old code path unchanged for items without `kind`
    - Add the "Incluir simulación" checkbox, the playback speed choice, and the progress bar to `MoviePanel.jsx` (only when a result exists)
    - Show "No se pudo generar la animación" and keep the existing frames if rendering fails
    - Do not add the overlay to "Agregar fotograma" or to the PNG and HD screenshots
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8_

  - [x] 9.5 Write tests for the movie export changes
    - Test an exporter run with a throwing `drawFrame` (existing frames unchanged), a run with no simulation item (old path), and that the canvas and `hdRender` use the same overlay calls
    - _Requirements: 11.2, 11.6, 11.7_

  - [x] 9.6 Add save and load of the simulation
    - Use `withSimulation(fn.getDiagramData(), simulation.toSection())` in `handleSaveJSON`
    - After `fn.loadDiagramData(data)`, call `simulation.restore(data.simulation, data.balls)` so the saved controls (including the saved strike and spin) are applied and the simulation re-runs
    - Show the Spanish message when the section is invalid, the saved judgement and cushion count when the kernel cannot load, and the warning when the kernel version or build differs
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.9_

  - [x] 9.7 Write tests for the load flow
    - Test a failing client (stored values shown without paths), an invalid section (diagram still loads), a version or build mismatch warning, and a stored pre-feature diagram file (backward compatibility)
    - _Requirements: 12.3, 12.5, 12.6, 12.7, 12.9_

- [x] 10. Final checkpoint - Lint, tests, and build
  - Run `npm run lint`, `npm test`, and `npm run build`
  - Check that no `.wasm` request happens before the first "Simular", and that the main bundle does not contain the kernel
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Choose the target ball from a drawn line or arrow
  - [x] 11.1 Implement `pickTargetFromLine` and extend `setup.js`
    - Add `pickTargetFromLine(points, balls, cue)` to `aim.js` as in the design addendum
    - Extend `assignBalls` with an optional target override, add `aim.lineTarget` to `buildSetup`, and include it in `setupKey` and `buildKernelInput` (manual mode ignores it)
    - _Requirements: 14.2, 14.3, 14.4, 14.7, 14.9_

  - [x] 11.2 Write property test for the line target selection
    - **Property 22: Line picks the nearest object ball**
    - File `src/simulation/pickTarget.test.js`, with a reference model written independently
    - **Validates: Requirements 14.2, 14.3, 14.7, 14.12**

  - [x] 11.3 Extend the controller, the panel, and `App.jsx`
    - Add `useLine` and `setSelectedLine` to `simulationController.js`; block `simulate()` with `noLine` when the option is on and no usable line exists
    - Pass the selected line points from `TableCanvas` through `onLineStateChange` to the controller
    - Add the checkbox and the Spanish hint to `SimulationPanel.jsx` and `messages.js`
    - Mark the result stale when the line or the option changes
    - _Requirements: 14.1, 14.5, 14.6, 14.8, 14.10_

  - [x] 11.4 Extend `serialize.js` for save and load
    - Add optional `useLine` and `lineTarget` to the `simulation.aim` object; old files parse as `useLine: false`
    - Update the round trip and invalid-section tests for the new fields
    - _Requirements: 14.11, 12.1, 12.3_

  - [x] 11.5 Write example tests for the controller line flow
    - Cover: no line selected disables "Simular", a one-point line, a zero-length line, moving the line marks the result stale, and manual aim ignores the line
    - _Requirements: 14.6, 14.7, 14.8, 14.9_

- [x] 12. Final checkpoint - Lint, tests, and build for the line feature
  - Run `npm run lint`, `npm test`, and `npm run build`, and fix real failures
  - Ensure all tests pass, ask the user if questions arise.

- [x] 13. Show the chosen target ball in the Toma/Efecto widget
  - [x] 13.1 Implement `widgetBalls.js` and the shared ball styles
    - Create `src/simulation/widgetBalls.js` with `widgetBalls({ cueBall, lineTarget, useLine, lineUsable })` and the `BALL_STYLE` table, as in the design addendums. `object` is `null` in a cushion-first shot (option on, line usable, no target)
    - _Requirements: 15.1, 15.2, 15.3, 15.8_

  - [x] 13.2 Write property test for the widget balls
    - **Property 23: Widget balls are distinct and follow the target**
    - File `src/simulation/widgetBalls.test.js`
    - **Validates: Requirements 15.1, 15.2, 15.3, 15.8**

  - [x] 13.3 Use the chosen balls in `StrikePanel.jsx`, the canvas widget, and the HD render
    - Replace the hardcoded yellow "2" and white "1" with the `widgetBalls` prop (default as before) in `StrikePanel.jsx`, in step 8 of `TableCanvas.jsx`, and in `hdRender.js`
    - Compute `widgetBalls` in `App.jsx` from the simulation snapshot and pass it down, so the widget updates when the line target changes
    - When `object` is `null`, draw only the cue ball and its spin marker, with no object ball and no toma drag; spin drag keeps working and the stored strike value is not changed
    - Keep the strike value, drag behavior, and layout unchanged otherwise
    - _Requirements: 15.1, 15.2, 15.4, 15.5, 15.6, 15.7, 15.9, 15.10, 15.11_

  - [x] 13.4 Write example tests for the widget default and for a red target
    - Test the default (option off) gives yellow "2" and white "1", a red target gives red "3", and a yellow cue gives the right pair
    - _Requirements: 15.1, 15.3_

- [x] 14. Final checkpoint - Lint, tests, and build for the widget change
  - Run `npm run lint`, `npm test`, and `npm run build`, and fix real failures
  - Ensure all tests pass, ask the user if questions arise.

- [x] 15. Support cushion-first lines (no target ball)
  - [x] 15.1 Rewrite `pickTargetFromLine` with the ray and cushion rule
    - Return `{ usable, target, aimDeg }` using the ray from the cue ball center, the first cushion hit, and the 2R hit rule from the design addendum
    - Remove the old nearest-ball rule and update the existing tests that depend on it
    - _Requirements: 14.2, 14.7, 14.12, 14.13_

  - [x] 15.2 Write property tests for the ray rule
    - **Property 24: Cushion-first lines launch along the first segment**
    - **Property 25: First ball along the ray is the target**
    - Replace `src/simulation/pickTarget.test.js` (old Property 22) with an independent reference model
    - **Validates: Requirements 14.2, 14.12, 14.13, 14.17**

  - [x] 15.3 Extend `setup.js` and the controller for cushion-first shots
    - Add `aim.lineAimDeg` to `buildSetup` and `setupKey`; normalize `strike` to 0 in the key when the line is used with no target
    - In `buildKernelInput`, use `lineAimDeg` and ignore the contact when `lineTarget` is null; manual aim still wins
    - In `simulationController.js`, store `lineUsable`, `lineTarget`, `lineAimDeg`, expose `cushionFirst`, and switch modes when the line changes (stale when the target appears or disappears)
    - Show the note "Primer toque: banda, sin bola objetivo" in `SimulationPanel.jsx` and `messages.js`
    - _Requirements: 14.4, 14.13, 14.14, 14.15, 14.16_

  - [x] 15.4 Write property test for the contact value in cushion-first mode
    - **Property 26: Contact value is ignored when there is no target**
    - File `src/simulation/cushionFirst.test.js`
    - **Validates: Requirements 14.13, 14.15**

  - [x] 15.5 Extend save and load, and the controller line tests
    - Add optional `lineAimDeg` to `simulation.aim` in `serialize.js` (old files still parse) and update the serialize tests
    - Update `lineFlow.test.js` and `loadFlow.test.js` for the new rule, and add the image case (first segment to a cushion, yellow and red away from the ray)
    - _Requirements: 14.11, 14.13, 14.16_

  - [x] 15.6 Connect the widget to the cushion-first case
    - Pass `lineUsable` and `cushionFirst` from the controller snapshot through `App.jsx` to `widgetBalls`, and check that `object` is `null` in the image case
    - _Requirements: 15.8, 15.9, 15.10, 15.11_

- [x] 16. Final checkpoint - Lint, tests, and build for the cushion-first change
  - Run `npm run lint`, `npm test`, and `npm run build`, and fix real failures
  - Ensure all tests pass, ask the user if questions arise.

- [x] 17. Make the first line segment the base aim and the slider a refinement
  - [x] 17.1 Add `lineContact` to `pickTargetFromLine`
    - Return `lineContact` (signed offset divided by 2R, limited to ±0.98) when a target exists, and `null` otherwise, with the sign convention that makes `deriveAim` reproduce the line angle
    - _Requirements: 14.18, 14.20_

  - [x] 17.2 Write property test for the line contact
    - **Property 27: The line contact reproduces the line angle**
    - File `src/simulation/lineContact.test.js`, including the idempotence check
    - **Validates: Requirements 14.18, 14.20, 14.21**

  - [x] 17.3 Sync the slider from the line and keep refinement
    - In `simulationController.js` and `App.jsx`, call `setStrike(lineContact)` only when the line or its target changes; later widget drags set `strike` normally and mark the result stale
    - Update the widget so it shows the synced value, and keep cushion-first behavior unchanged
    - _Requirements: 14.18, 14.19, 15.4_

  - [x] 17.4 Write example tests for sync and refinement
    - Test: drawing a line to the red ball sets the slider so the launch angle equals the line angle; a slider drag changes the angle and marks the result stale; moving the line resets the slider; cushion-first ignores the slider; the first image case (white to red, then B, C, D) and the second image case (white to cushion)
    - _Requirements: 14.18, 14.19, 14.13_

- [x] 18. Final checkpoint - Lint, tests, and build for the line and slider rule
  - Run `npm run lint`, `npm test`, and `npm run build`, and fix real failures
  - Ensure all tests pass, ask the user if questions arise.

- [x] 19. Fix: the simulation ignores the first segment and aims at the yellow ball
  - [x] 19.1 Reproduce the bug in the running app and find the root cause
    - Report: with the diagram of the first user image (white ball 1, yellow 2, red 3, an arrow or polyline whose first segment A goes from the white ball to the red ball, then B, C, D), the simulation aims at the yellow ball and ignores segment A
    - Reproduce with Playwright against `vite dev` or `vite preview`: draw or load that diagram, select the line, tick "Usar línea/flecha seleccionada" (also test with the option off), press "Simular", and read the actual launch angle (for example from the kernel input or the first ball path points)
    - Check these likely causes and report which one is real: (a) the option is off by default and the line is never used, so the default pairing aims at the yellow ball; (b) the selected line is not passed to the controller (`setSelectedLine` receives null or points in another format or order, for example when a line is drawn with the polyline tool and not selected, or when `selectedLine` is only set while the Arrow tool is active); (c) `pickTargetFromLine` gets the cue ball key wrong or gets stale `balls`; (d) the controller keeps a restored or old `lineTarget`/`lineAimDeg`; (e) `buildKernelInput` ignores `lineTarget`/`lineAimDeg` in auto mode when `useLine` is on; (f) the slider sync (`onContactFromLine`) writes a wrong `strike`
    - Write the root cause and the evidence in a short comment at the top of the new regression test (19.2)
    - _Requirements: 14.1, 14.2, 14.4, 14.18_

  - [x] 19.2 Write a failing regression test, then fix the cause
    - Write a test that reproduces the bug at the level where it happens (controller plus hook wiring if needed), using the real image layout
    - Fix the root cause with the smallest change. If the cause is that the option is off by default, change the design so that a drawn line/arrow that starts at the cue ball is used automatically, and record the decision in `requirements.md` (Requirement 14.1) and in the design
    - Check that the earlier cases still pass: first segment to the red ball (target red, angle equals the line), first segment to a cushion (cushion first), option off (old behavior)
    - _Requirements: 14.1, 14.2, 14.4, 14.13, 14.18_

  - [x] 19.3 Check the fix in the running app
    - With Playwright, repeat the reproduction and check that the first ball path of the white ball starts toward the red ball (angle of the first sampled path segment equals the line angle within 0.5°), that the widget shows red "3", and that a line to a cushion shows only the cue ball
    - Run `npm run lint`, `npm test`, and `npm run build`
    - _Requirements: 14.2, 14.4, 15.1, 15.9_

- [x] 20. Compensate the aim for cue deflection (squirt)
  - [x] 20.1 Implement `measureSquirt` and the compensation in `kernelRunner.js`
    - Add `measureSquirt(engine, { v0, a, b })` and apply `phi − squirt` in `runShot` when `input.compensateSquirt` is true, with the residual check from the design
    - Return `squirtDeg` in the result and carry it through `buildResult` and the worker message
    - _Requirements: 16.2, 16.3, 16.4, 16.5, 16.10_

  - [x] 20.2 Write property tests for the compensation in Node
    - **Property 28: The cue ball leaves along the aim**
    - **Property 29: No side spin means no correction**
    - File `src/simulation/squirt.node.test.js`, loading the vendored kernel as in `kernel.node.test.js`
    - **Validates: Requirements 16.2, 16.5, 16.9**

  - [x] 20.3 Add the option to the setup, controller, panel, and save file
    - Add `compensateSquirt` to `buildSetup`, `setupKey`, and `buildKernelInput`; add the control (default true) and `setCompensateSquirt` to the controller and hook
    - Add the checkbox and the result line to `SimulationPanel.jsx` and `messages.js`
    - Add the optional field to `serialize.js` (missing parses as false) and update the serialize, load, and controller tests
    - _Requirements: 16.1, 16.6, 16.7, 16.8_

  - [x] 20.4 Check in the running app and run the checks
    - With side spin set in the Toma/Efecto widget and a line to the red ball, check with Playwright that the cue ball's first path segment matches the line angle within 0.1°, and that it does not when the option is off
    - Run `npm run lint`, `npm test`, and `npm run build`
    - _Requirements: 16.2, 16.6_

- [x] 21. Add the stroke type selector (golpe alargado / sostenido)
  - [x] 21.1 Implement `stroke.js` and the stroke ranges
    - Add `STROKES` to `constants.js` and create `src/simulation/stroke.js` with `strokeRange` and `applyStroke`, as in the design addendum
    - _Requirements: 17.2, 17.3, 17.4, 17.5_

  - [x] 21.2 Write property test for the stroke range
    - **Property 30: Stroke range keeps the speed inside**
    - File `src/simulation/stroke.test.js`
    - **Validates: Requirements 17.3, 17.4, 17.5, 17.9**

  - [x] 21.3 Add the stroke to the setup, controller, panel, and save file
    - Add `stroke` to `buildSetup` (not to `setupKey`), the control and `setStroke` to the controller and hook, the clamped `setSpeed`, and the slider range in `panelModel.js`
    - Add the "Golpe: Alargado / Sostenido" selector and the description to `SimulationPanel.jsx` and `messages.js`
    - Add the optional `stroke` field and the range check to `serialize.js`, and update the serialize, load, controller, and panel tests
    - _Requirements: 17.1, 17.6, 17.7, 17.8_

  - [x] 21.4 Check in the running app and run the checks
    - With Playwright, check that the slider max changes from 10 to 3 when "Sostenido" is chosen, that a speed of 6 m/s becomes 3 m/s, that switching back keeps 3 m/s, and that the kernel `v0` matches the slider
    - Run `npm run lint`, `npm test`, and `npm run build`
    - _Requirements: 17.1, 17.3, 17.4, 17.5_

- [x] 22. Save the simulation as MP4 from the Simulation panel
  - [x] 22.1 Extend `movieExport.js` with the file name and the format result
    - Add `options.filenameBase`, return `{ format }` from `exportMovieWebM`, and add `exportSimulationVideo(item, { onProgress })`
    - Keep the "Película HD" path unchanged
    - _Requirements: 18.2, 18.3, 18.5, 18.8_

  - [x] 22.2 Write tests for the direct export
    - In `src/utils/movieExport.test.js`, test the encoded frame count, the `billiard-simulacion-*.mp4` name, the WebM fallback with `format: 'webm'`, and a throwing `drawFrame`
    - _Requirements: 18.2, 18.3, 18.5, 18.6, 18.9_

  - [x] 22.3 Add the "Guardar MP4" button and wire it in `App.jsx`
    - Extract `buildSimulationItem(result, speed)` in `App.jsx` and use it for both exports; add `handleSaveSimulationVideo` and the export state
    - Add `saveVideoModel` to `panelModel.js`, and the button, progress bar, messages, and stale hint to `SimulationPanel.jsx` and `messages.js`; disable "Simular" while exporting
    - Add example tests for `saveVideoModel`
    - _Requirements: 18.1, 18.4, 18.5, 18.6, 18.7_

  - [x] 22.4 Check in the running app and run the checks
    - With Playwright in Chromium, simulate, press "Guardar MP4", wait for the download, and check the file name, that it is a valid MP4 (`ftyp` box), its frame count or duration, and the progress text; check the button is disabled when the result is stale
    - Run `npm run lint`, `npm test`, and `npm run build`
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.7_

  - [x] 22.5 Fix the H.264 codec choice so 1080p videos are saved as MP4
    - In `movieExport.js`, replace the hardcoded `avc1.42001f` (Baseline 3.1, too small for 1920×1066) in both MP4 paths with a helper `pickAvcCodec(width, height)` that tries, in order, High 4.0 `avc1.640028`, Main 4.0 `avc1.4d0028`, Baseline 4.0 `avc1.420028`, then Baseline 3.1 `avc1.42001f`, and returns the first one `VideoEncoder.isConfigSupported` accepts (or null)
    - Add tests with a fake `isConfigSupported` (1080p picks the first supported level; nothing supported falls back to WebM)
    - Repeat the 22.4 browser check: the file is `billiard-simulacion-<digits>.mp4`, starts with an `ftyp` box, and its duration (ffprobe) equals shot duration / playback speed within one frame; the "Película HD" export also saves MP4
    - Run `npm run lint`, `npm test`, and `npm run build`
    - _Requirements: 18.2, 18.3, 18.5, 18.8, 11.8_

- [x] 23. Fix: the video shows the diagram balls under the simulation, and the moving red ball is dark
  - [x] 23.1 Find the causes and write failing tests
    - User video `billiard-simulacion-1798683446724.webm` (frames in `/tmp/vf/`): the static diagram balls (white "1", yellow "2", red "3") stay at their start positions while the simulated balls move, so each ball appears twice; the moving red ball is drawn dark navy instead of red
    - Check `renderDiagramToCanvas` in `hdRender.js` (it draws the diagram balls even when `simulation` is set) and the `colors` or ball keys it passes to `drawSimulationOverlay` (why red becomes dark); compare with the live `TableCanvas` step 7 (`showSimBalls`)
    - Write failing tests with a recording mock context: with a fresh simulation, `renderDiagramToCanvas` draws no diagram balls and draws the three moving balls with the white, yellow, and red fills from `drawOverlay` defaults
    - _Requirements: 7.1, 7.2, 11.2_

  - [x] 23.2 Fix the video renderer
    - Skip the diagram balls in `renderDiagramToCanvas` when a fresh simulation is drawn (same rule as the live canvas), and pass correct ball colors to the overlay
    - Keep the PNG and HD screenshots (no simulation) unchanged
    - _Requirements: 7.1, 7.2, 11.2_

  - [x] 23.3 Check the exported video
    - With Playwright, simulate, press "Guardar MP4", extract frames with ffmpeg at 0 s, the middle, and the end, and check each ball appears once and the red ball is red
    - Run `npm run lint`, `npm test`, and `npm run build`
    - _Requirements: 7.1, 7.2, 11.2, 18.2_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Task 3.2 is not optional because requirement 13.4 asks for a Node kernel test.
- Each task lists the requirements it covers, for traceability.
- Property tests use fast-check with at least 100 runs and a tag comment: `// Feature: sketcher-2d-simulation, Property N: <title>`.
- Checkpoints make sure the work is checked step by step.
- Manual checks (browser, phone emulation, MP4 and WebM export) are listed in the design's Testing Strategy and are not coding tasks.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["1.3"] },
    { "id": 2, "tasks": ["2.1"] },
    { "id": 3, "tasks": ["2.2", "2.3", "2.4", "2.6", "2.12", "2.22", "2.29"] },
    { "id": 4, "tasks": ["2.5", "2.7", "2.8", "2.9", "2.10", "2.13", "2.14", "2.15", "2.23", "2.24", "2.30", "3.1"] },
    { "id": 5, "tasks": ["2.11", "2.16", "2.18", "2.25"] },
    { "id": 6, "tasks": ["2.17", "2.19", "2.20", "2.21", "2.26", "2.27", "2.28"] },
    { "id": 7, "tasks": ["3.2"] },
    { "id": 8, "tasks": ["3.3"] },
    { "id": 9, "tasks": ["4"] },
    { "id": 10, "tasks": ["5.1", "7.1", "7.3"] },
    { "id": 11, "tasks": ["5.2", "7.2", "7.4", "7.5"] },
    { "id": 12, "tasks": ["5.3", "6.1"] },
    { "id": 13, "tasks": ["6.2", "7.6"] },
    { "id": 14, "tasks": ["7.7"] },
    { "id": 15, "tasks": ["8"] },
    { "id": 16, "tasks": ["9.1"] },
    { "id": 17, "tasks": ["9.2"] },
    { "id": 18, "tasks": ["9.3", "9.4"] },
    { "id": 19, "tasks": ["9.5", "9.6"] },
    { "id": 20, "tasks": ["9.7"] },
    { "id": 21, "tasks": ["10"] },
    { "id": 22, "tasks": ["11.1"] },
    { "id": 23, "tasks": ["11.2", "11.3", "11.4"] },
    { "id": 24, "tasks": ["11.5"] },
    { "id": 25, "tasks": ["12"] },
    { "id": 26, "tasks": ["13.1"] },
    { "id": 27, "tasks": ["13.2", "13.3"] },
    { "id": 28, "tasks": ["13.4"] },
    { "id": 29, "tasks": ["14"] },
    { "id": 30, "tasks": ["15.1"] },
    { "id": 31, "tasks": ["15.2", "15.3"] },
    { "id": 32, "tasks": ["15.4", "15.5"] },
    { "id": 33, "tasks": ["15.6"] },
    { "id": 34, "tasks": ["16"] },
    { "id": 35, "tasks": ["17.1"] },
    { "id": 36, "tasks": ["17.2", "17.3"] },
    { "id": 37, "tasks": ["17.4"] },
    { "id": 38, "tasks": ["18"] },
    { "id": 39, "tasks": ["19.1"] },
    { "id": 40, "tasks": ["19.2"] },
    { "id": 41, "tasks": ["19.3"] },
    { "id": 42, "tasks": ["20.1"] },
    { "id": 43, "tasks": ["20.2", "20.3"] },
    { "id": 44, "tasks": ["20.4"] },
    { "id": 45, "tasks": ["21.1"] },
    { "id": 46, "tasks": ["21.2", "21.3"] },
    { "id": 47, "tasks": ["21.4"] },
    { "id": 48, "tasks": ["22.1"] },
    { "id": 49, "tasks": ["22.2", "22.3"] },
    { "id": 50, "tasks": ["22.4"] },
    { "id": 51, "tasks": ["22.5"] },
    { "id": 52, "tasks": ["23.1"] },
    { "id": 53, "tasks": ["23.2"] },
    { "id": 54, "tasks": ["23.3"] }
  ]
}
```
