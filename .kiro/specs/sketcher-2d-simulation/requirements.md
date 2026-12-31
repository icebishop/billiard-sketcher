# Requirements Document

## Introduction

This feature adds a 2D shot simulation to Billiard Sketcher. The user sets up a three-cushion carom shot with the current ball positions, the existing Toma/Efecto controls, a new speed control, and an aim direction. The user presses "Simular". The balls then move on the 2D table, and the sketcher shows the path of each ball and whether the carom is valid.

The physics comes from the OpenBilliards kernel (https://github.com/facebookexperimental/openbilliards). The kernel is a WebAssembly build of an event-driven analytic physics engine. It is deterministic: the same input gives the same result. The sketcher vendors the committed kernel and the compiled TypeScript SDK, and loads them only when the user first uses the simulation. The sketcher draws everything on its own 2D canvas. It does not use the 3D renderer of OpenBilliards.

Besides the core simulation, this spec covers four extras: converting a simulated path into an editable sketcher line, adding the simulation to the "Película HD" movie export, saving and loading the shot in the diagram JSON file, and replay controls.

All user interface text is in Spanish. All documents and code comments are in English.

## Glossary

- **Sketcher**: The Billiard Sketcher web application (React, Vite).
- **Table_Canvas**: The single HTML canvas where the Sketcher draws the table, balls, lines, points, and texts.
- **Simulation_Panel**: The user interface area where the user sets the shot controls and starts the simulation.
- **Simulation_Engine**: The Sketcher module that prepares a shot, calls the Kernel, and returns a Shot_Result.
- **Kernel**: The vendored OpenBilliards WebAssembly physics module and its compiled TypeScript SDK.
- **Kernel_Loader**: The Sketcher module that loads the Kernel on demand.
- **Kernel_Worker**: A Web Worker that runs the Kernel so that the user interface stays responsive.
- **Coordinate_Mapper**: The Sketcher module that converts between Sketcher normalized coordinates and Kernel coordinates.
- **Normalized_Coordinates**: Ball positions from 0 to 1 over the playing cloth, which is 2840 mm by 1420 mm.
- **Kernel_Coordinates**: Positions in meters, with the table center as origin, as used by the Kernel.
- **Cue_Ball**: The ball that the player strikes. It is Kernel ball id 0. The default Cue_Ball is the white ball.
- **Target_Ball**: The first object ball that the Cue_Ball should hit. When the white ball is the Cue_Ball, the Target_Ball is the yellow ball. When the yellow ball is the Cue_Ball, the Target_Ball is the white ball.
- **Contact_Offset**: The existing `strike` value, from -1 to 1. A value of 0 means a full-ball hit on the Target_Ball. A value of -1 or 1 means the thinnest hit.
- **Spin_Offset**: The existing `spin` value, with x and y from -1 to 1, limited to a radius of 0.8. It sets where the cue tip touches the Cue_Ball.
- **Tip_Offset**: The Kernel parameters (a, b), as fractions of the ball radius, where a² + b² ≤ 0.25.
- **Speed**: The new control for the Cue_Ball launch speed. It is shown in meters per second and maps to the Kernel parameter v0.
- **Aim_Direction**: The angle of the Cue_Ball launch direction on the table. It maps to the Kernel parameter phi.
- **Shot_Setup**: The set of Cue_Ball choice, ball positions, Speed, Aim_Direction, Spin_Offset, and Contact_Offset.
- **Shot_Record**: The Kernel output: a list of events (Strike, BallBall, BallLinearCushion, BallCircularCushion, Transition, Rest) with times.
- **Shot_Result**: The Sketcher summary of a simulation: the ball paths, the carom judgement, the cushion count, the duration, and the Kernel version.
- **Ball_Path**: The list of 2D positions of one ball over time, in Normalized_Coordinates.
- **Valid_Carom**: A shot where the Cue_Ball hits both object balls and touches at least 3 cushions before the Cue_Ball hits the second object ball (UMB three-cushion rule).
- **Cushion_Count**: The number of cushion contacts of the Cue_Ball before the Cue_Ball hits the second object ball.
- **Playback**: The animated replay of a Shot_Result on the Table_Canvas.
- **Playback_Speed**: The replay rate: 0.25x, 0.5x, or 1x.
- **Stale_Result**: A Shot_Result that no longer matches the current Shot_Setup.
- **Diagram_File**: The JSON file made by `getDiagramData()` and read by `loadDiagramData()`.
- **Movie_Exporter**: The existing "Película HD" export (MoviePanel and movieExport).
- **Sketcher_Line**: An existing editable line object: `{ id, points, color, style, width, isArrow }`.

## Requirements

### Requirement 1: Load the Kernel on demand

**User Story:** As a user, I want normal sketching to stay fast, so that the physics code only loads when I use the simulation.

#### Acceptance Criteria

1. THE Sketcher SHALL start without downloading the Kernel files.
2. WHEN the user starts a simulation for the first time in a session, THE Kernel_Loader SHALL download and initialize the Kernel.
3. WHILE the Kernel_Loader is loading the Kernel, THE Simulation_Panel SHALL show a loading message in Spanish and disable the "Simular" button.
4. IF the Kernel fails to load, THEN THE Simulation_Panel SHALL show an error message in Spanish and enable a retry action.
5. WHEN the Kernel has loaded once, THE Kernel_Loader SHALL reuse the loaded Kernel for later simulations in the same session.
6. THE Kernel_Loader SHALL load the Kernel with the vendored files served from the Sketcher's own origin.

### Requirement 2: Vendor the Kernel with licenses and version

**User Story:** As the project owner, I want the vendored Kernel to be traceable and correctly licensed, so that I can meet the license terms and reproduce results.

#### Acceptance Criteria

1. THE Sketcher repository SHALL contain the Kernel files `pool_wasm.js` and `pool_wasm_bg.wasm` and the compiled SDK files from OpenBilliards.
2. THE Sketcher repository SHALL contain a record of the OpenBilliards source commit and the Kernel version.
3. THE Sketcher repository SHALL contain the MIT LICENSE, the NOTICE file, and the THIRD_PARTY_NOTICES.md file from OpenBilliards next to the vendored Kernel files.
4. THE Sketcher SHALL provide a way for the user to read the Kernel version in the Simulation_Panel.
5. WHEN the Kernel is initialized, THE Kernel_Loader SHALL compare the loaded Kernel version with the pinned version and report a mismatch as an error.

### Requirement 3: Map coordinates between the Sketcher and the Kernel

**User Story:** As a user, I want the balls in the simulation to start exactly where I drew them, so that the result matches my diagram.

#### Acceptance Criteria

1. THE Coordinate_Mapper SHALL convert a ball position from Normalized_Coordinates to Kernel_Coordinates using the playing cloth size of 2840 mm by 1420 mm and the table center as origin.
2. THE Coordinate_Mapper SHALL convert a Kernel_Coordinates position back to Normalized_Coordinates.
3. FOR ALL ball positions inside the playing cloth, converting to Kernel_Coordinates and back SHALL produce the original position within 1e-9 in Normalized_Coordinates (round-trip property).
4. THE Simulation_Engine SHALL select the carom table geometry through the Kernel equipment or carom scenario and SHALL NOT use the default WPA 9-foot pool table.
5. THE Simulation_Engine SHALL use a ball radius of 30.75 mm, the same as the Sketcher.
6. IF a ball position lies outside the playing cloth or two balls overlap, THEN THE Simulation_Engine SHALL reject the shot and THE Simulation_Panel SHALL show a message in Spanish that names the problem.

### Requirement 4: Set up the shot controls

**User Story:** As a coach, I want to set the cue ball, speed, aim, spin, and contact, so that I can describe the shot I want to test.

#### Acceptance Criteria

1. THE Simulation_Panel SHALL provide a Speed control with a range from 0.5 to 10 m/s in steps of 0.1 m/s and a default of 3 m/s.
2. THE Simulation_Panel SHALL show the current Speed value in m/s.
3. THE Simulation_Panel SHALL provide a Cue_Ball selector with the white ball and the yellow ball, with the white ball as the default.
4. THE Simulation_Panel SHALL use the existing Toma/Efecto widget values for the Contact_Offset and the Spin_Offset.
5. WHEN the Toma/Efecto widget is not visible, THE Simulation_Panel SHALL still use the stored Contact_Offset and Spin_Offset values.
6. THE Simulation_Engine SHALL derive the default Aim_Direction from the line between the Cue_Ball and the Target_Ball, rotated by the angle that gives the Contact_Offset on the Target_Ball.
7. WHERE the user enables manual aim, THE Simulation_Panel SHALL let the user set the Aim_Direction as an angle in degrees and THE Simulation_Engine SHALL use that angle instead of the derived direction.
8. THE Simulation_Engine SHALL convert the Spin_Offset to a Tip_Offset such that a² + b² ≤ 0.25 for every Spin_Offset value.
9. FOR ALL Spin_Offset values with x and y from -1 to 1, THE Simulation_Engine SHALL produce a Tip_Offset that satisfies a² + b² ≤ 0.25 (invariant property).
10. THE Simulation_Engine SHALL convert the Speed to a v0 value that is greater than 0 and not greater than 15 m/s.

### Requirement 5: Run the simulation

**User Story:** As a user, I want to press "Simular" and see the balls move, so that I can check whether my shot works.

#### Acceptance Criteria

1. WHEN the user presses "Simular" with a valid Shot_Setup, THE Simulation_Engine SHALL build a Kernel scenario from the Shot_Setup and request a Shot_Record from the Kernel.
2. THE Kernel_Worker SHALL run the Kernel call so that the Table_Canvas stays responsive to pointer input during the simulation.
3. WHILE a simulation is running, THE Simulation_Panel SHALL show a running state and disable the "Simular" button.
4. WHEN the Kernel returns a Shot_Record, THE Simulation_Engine SHALL sample the position of each ball over time and build a Shot_Result.
5. IF the Kernel returns an error for the scenario, THEN THE Simulation_Panel SHALL show the error message in Spanish and keep the previous Shot_Setup unchanged.
6. IF a simulation does not finish within 10 seconds, THEN THE Simulation_Panel SHALL stop waiting and show a timeout message in Spanish.
7. FOR ALL identical Shot_Setup values, THE Simulation_Engine SHALL produce identical Shot_Result values (determinism property).
8. WHEN a simulation finishes, THE Simulation_Engine SHALL leave the ball positions in the diagram unchanged.

### Requirement 6: Judge the carom and count cushions

**User Story:** As a coach, I want to see if the carom is valid and how many cushions the cue ball touched, so that I can learn from the shot.

#### Acceptance Criteria

1. WHEN a Shot_Record is available, THE Simulation_Engine SHALL count the cushion contacts of the Cue_Ball before the Cue_Ball hits the second object ball, using the BallLinearCushion and BallCircularCushion events.
2. WHEN a Shot_Record is available, THE Simulation_Engine SHALL decide that the carom is a Valid_Carom if the Cue_Ball hits both object balls and the Cushion_Count is at least 3.
3. IF the Cue_Ball does not hit both object balls, THEN THE Simulation_Engine SHALL decide that the carom is not valid.
4. IF the Cue_Ball hits the second object ball with fewer than 3 cushion contacts, THEN THE Simulation_Engine SHALL decide that the carom is not valid.
5. WHEN the Shot_Result is shown, THE Simulation_Panel SHALL show the carom judgement ("Válida" or "No válida"), the Cushion_Count, and the shot duration in seconds.
6. WHEN the carom is not valid, THE Simulation_Panel SHALL show the reason in Spanish, for example "No toca la segunda bola" or "Solo 2 bandas".
7. FOR ALL Shot_Record event lists, THE Simulation_Engine SHALL give the same carom judgement when events that happen after the second object ball hit are added or removed (metamorphic property).
8. FOR ALL Shot_Record event lists, THE Simulation_Engine SHALL report a Cushion_Count that does not decrease when a cushion event is added before the second object ball hit (metamorphic property).

### Requirement 7: Draw paths and animate the shot

**User Story:** As a user, I want to see the animated balls and the path of each ball on the table, so that I understand what happened.

#### Acceptance Criteria

1. WHEN a Shot_Result is available, THE Table_Canvas SHALL draw the Ball_Path of each ball in a color that matches the ball.
2. WHEN Playback runs, THE Table_Canvas SHALL draw each ball at its sampled position for the current Playback time.
3. WHILE Playback runs, THE Table_Canvas SHALL draw the part of each Ball_Path that the ball has already travelled.
4. WHEN Playback ends, THE Table_Canvas SHALL keep the final ball positions and the full Ball_Paths visible.
5. WHEN the user clears the simulation, THE Table_Canvas SHALL remove the Ball_Paths and draw the balls at their diagram positions.
6. THE Table_Canvas SHALL draw the simulation with pointer events and SHALL keep touch-action none so that the simulation works on phones and tablets.
7. WHERE the screen width is 600 px or less, THE Simulation_Panel SHALL fit the screen width and keep every control reachable by touch.

### Requirement 8: Mark results as stale

**User Story:** As a user, I want to know when a result is out of date, so that I do not trust a result that no longer matches my diagram.

#### Acceptance Criteria

1. WHEN the user moves a ball after a simulation, THE Simulation_Panel SHALL mark the Shot_Result as a Stale_Result.
2. WHEN the user changes the Speed, the Aim_Direction, the Cue_Ball, the Contact_Offset, or the Spin_Offset after a simulation, THE Simulation_Panel SHALL mark the Shot_Result as a Stale_Result.
3. WHILE the Shot_Result is a Stale_Result, THE Simulation_Panel SHALL show the label "Resultado desactualizado" and THE Table_Canvas SHALL draw the Ball_Paths in a faded style.
4. WHEN the user presses "Simular" again, THE Simulation_Engine SHALL replace the Stale_Result with a new Shot_Result.

### Requirement 9: Replay controls (Extra 4)

**User Story:** As a user, I want to pause, slow down, and scrub the replay, so that I can study each moment of the shot.

#### Acceptance Criteria

1. THE Simulation_Panel SHALL provide play and pause controls for Playback.
2. THE Simulation_Panel SHALL provide Playback_Speed choices of 0.25x, 0.5x, and 1x, with 1x as the default.
3. WHEN the user selects a Playback_Speed, THE Table_Canvas SHALL advance Playback at that rate relative to real shot time.
4. THE Simulation_Panel SHALL provide a timeline slider from time 0 to the shot duration.
5. WHEN the user moves the timeline slider, THE Table_Canvas SHALL draw the balls at the selected time.
6. WHEN Playback reaches the end of the shot, THE Simulation_Panel SHALL switch to the paused state at the end time.
7. WHEN the user presses play at the end time, THE Simulation_Panel SHALL restart Playback from time 0.
8. THE Simulation_Panel SHALL show the current time and the shot duration in seconds.
9. FOR ALL times t between 0 and the shot duration, the ball positions drawn for time t SHALL be the same whether reached by play or by the timeline slider (consistency property).

### Requirement 10: Convert a path into a sketcher line (Extra 1)

**User Story:** As a coach, I want to turn a simulated ball path into a normal line, so that I can edit, color, and keep it in my diagram.

#### Acceptance Criteria

1. WHEN a Shot_Result is available, THE Simulation_Panel SHALL let the user choose one ball and press a "Convertir en línea" action.
2. WHEN the user converts a Ball_Path, THE Sketcher SHALL add a Sketcher_Line whose points follow the Ball_Path in Normalized_Coordinates.
3. THE Simulation_Engine SHALL reduce the number of points of the converted Sketcher_Line so that the line deviates from the Ball_Path by at most 1 mm on the table.
4. THE Simulation_Engine SHALL keep the first and last points of the Ball_Path in the converted Sketcher_Line.
5. WHEN the Sketcher adds the converted Sketcher_Line, THE Sketcher SHALL assign the same default style, width, and color as other new lines, and the line SHALL be editable and deletable like any other Sketcher_Line.
6. WHEN the user converts a Ball_Path, THE Sketcher SHALL add the Sketcher_Line through the same state update that the line tool uses and SHALL select the new Sketcher_Line, so that the user can delete it with the existing delete action.
7. FOR ALL Ball_Paths, THE converted Sketcher_Line SHALL have at least 2 points.

### Requirement 11: Include the simulation in the movie export (Extra 2)

**User Story:** As a coach, I want the simulation in the "Película HD" movie, so that I can share an animated shot as a video.

#### Acceptance Criteria

1. WHERE a Shot_Result is available, THE Movie_Exporter SHALL offer an option to add the simulation animation to the movie.
2. WHEN the user exports a movie with the simulation option, THE Movie_Exporter SHALL render frames of the Playback with the same drawing as the Table_Canvas, using the existing HD render.
3. THE Movie_Exporter SHALL use a frame rate of 30 frames per second for the simulation frames.
4. THE Movie_Exporter SHALL use the selected Playback_Speed to set the duration of the simulation frames in the movie.
5. THE Movie_Exporter SHALL show the progress of rendering the simulation frames.
6. IF the simulation frames cannot be rendered, THEN THE Movie_Exporter SHALL show an error message in Spanish and keep the existing movie frames unchanged.
7. WHEN the simulation option is off, THE Movie_Exporter SHALL produce the same movie as before this feature.
8. THE Movie_Exporter SHALL export the simulation frames in the same MP4 and WebM formats as the existing movie export.

### Requirement 12: Save and load the shot (Extra 3)

**User Story:** As a user, I want to save my shot in the diagram file, so that I can open it later and see the same result.

#### Acceptance Criteria

1. WHEN the user exports a Diagram_File, THE Sketcher SHALL include a `simulation` section with the Cue_Ball, Speed, Aim_Direction mode and angle, Contact_Offset, Spin_Offset, the carom judgement, the Cushion_Count, the duration, and the Kernel version.
2. THE Sketcher SHALL keep the Diagram_File `version` value at '1.0' or raise it to a defined later value, and SHALL document the chosen value in the design.
3. WHEN the user loads a Diagram_File that has no `simulation` section, THE Sketcher SHALL load the diagram as before and show no simulation result.
4. WHEN the user loads a Diagram_File that has a `simulation` section, THE Sketcher SHALL restore the Shot_Setup controls and re-run the simulation with the Kernel to rebuild the Shot_Result.
5. IF the Kernel version in the Diagram_File differs from the loaded Kernel version, THEN THE Simulation_Panel SHALL show a warning in Spanish that the result may differ.
6. IF the `simulation` section is invalid, THEN THE Sketcher SHALL load the rest of the diagram, ignore the `simulation` section, and show a message in Spanish.
7. IF the Kernel cannot load while loading a Diagram_File, THEN THE Sketcher SHALL load the rest of the diagram and show the saved judgement and Cushion_Count as stored values without Ball_Paths.
8. FOR ALL valid Shot_Setup values, exporting the `simulation` section and then loading it SHALL produce an equivalent Shot_Setup (round-trip property).
9. FOR ALL Diagram_File values with version '1.0' that were made before this feature, loading SHALL succeed and SHALL produce the same diagram as before this feature (backward compatibility).

### Requirement 13: Test the pure logic

**User Story:** As a developer, I want automated tests for the mapping and judgement code, so that I can change it safely.

#### Acceptance Criteria

1. THE Sketcher repository SHALL provide a test runner and a property-based testing library as development dependencies.
2. THE Sketcher repository SHALL provide a single command that runs all automated tests once.
3. THE Sketcher repository SHALL include tests for the Coordinate_Mapper, the Tip_Offset conversion, the Aim_Direction derivation, the carom judgement, the path simplification, and the `simulation` section serialization.
4. THE Sketcher repository SHALL include a test that runs the vendored Kernel in Node.js and checks that a fixed Shot_Setup gives a fixed Shot_Result.
5. WHEN the continuous integration or the lint command runs, THE Sketcher repository SHALL keep the existing lint command passing.

### Requirement 14: Choose the target ball from a drawn line or arrow (Extra 5)

**User Story:** As a coach, I want to draw a line or arrow from the cue ball toward the ball I want to hit, and still use the contact slider, so that the simulation starts with the aim I sketched.

#### Acceptance Criteria

1. THE Simulation_Panel SHALL provide the option "Usar línea/flecha seleccionada" that is ON by default in new sessions. WHILE the option is on, THE Simulation_Engine SHALL use a line automatically: the selected line if its first point is within 2R (61.5 mm, measured in mm space) of the Cue_Ball center, otherwise the most recently added line of the diagram whose first point is within 2R of the Cue_Ball center. Diagram_Files saved without `aim.useLine` SHALL still restore with the option off (stored behavior is kept); unticking the option restores the automatic aim from the Contact_Offset toward the default target.
2. WHILE the option is on and the line chosen under Requirement 14.1 has at least 2 points, THE Simulation_Engine SHALL cast a ray from the center of the Cue_Ball in the direction of the first segment of the line. The ray stops at the first cushion, measured for the cue ball center (inset by the ball radius). THE Simulation_Engine SHALL choose as Target_Ball the first object ball along the ray whose center is at a perpendicular distance of at most 2R from the ray and ahead of the Cue_Ball. IF no object ball meets this rule, THEN there is no Target_Ball and the shot is a "cushion first" shot (Requirement 14.13).
3. THE Simulation_Engine SHALL use the Cue_Ball selected in the Simulation_Panel as the cue ball, and SHALL treat the two other balls as object balls. The Target_Ball is one of them, and the other one is the Other_Ball.
4. THE general rule SHALL be that the Aim_Direction follows the first segment of the line. WHEN a Target_Ball exists, THE Contact_Offset SHALL refine this trajectory: THE Simulation_Engine SHALL compute the Aim_Direction from the Cue_Ball to the Target_Ball with the existing Contact_Offset rule (Requirement 4.6) using the current Contact_Offset value.
5. THE Simulation_Panel SHALL keep the Toma/Efecto widget as the control that refines the contact point while the option is on and a Target_Ball exists (Requirements 14.18 and 14.19).
6. IF the option is on and no line qualifies under Requirement 14.1 (none starts within 2R of the Cue_Ball, or it has fewer than 2 points), THEN THE Simulation_Engine SHALL fall back to the automatic aim (Contact_Offset toward the default target) and THE Simulation_Panel SHALL keep "Simular" enabled and show a non-blocking Spanish note ("Sin línea desde la bola: puntería automática").
7. IF the first segment of the line has zero length, THEN THE Simulation_Engine SHALL treat the line as not usable and Requirement 14.6 SHALL apply.
8. WHEN the user moves or edits the selected line, or changes the option, after a simulation, THE Simulation_Panel SHALL mark the Shot_Result as a Stale_Result.
9. WHERE manual aim is enabled (Requirement 4.7), THE Simulation_Engine SHALL use the typed angle and SHALL ignore the line.
10. THE Simulation_Engine SHALL NOT change the drawn line, the ball positions, or the diagram while it chooses the Target_Ball.
11. WHEN the user exports a Diagram_File, THE Sketcher SHALL store the chosen Target_Ball and the option state in the `simulation` section, so that a loaded result reproduces without needing the line.
12. FOR ALL ball layouts and lines with at least 2 distinct points, THE chosen Target_Ball, when one exists, SHALL be an object ball (never the Cue_Ball), SHALL lie within 2R of the ray before its first cushion, and SHALL be the first such ball along the ray (selection property).
13. WHEN the option is on and no object ball meets the rule of Requirement 14.2 (the first segment aims at a cushion), THE Simulation_Engine SHALL use the direction of the first segment as the Aim_Direction, converted with the same mapping as the manual angle (Requirement 4.7), and SHALL NOT apply the Contact_Offset.
14. IN a cushion-first shot, THE Spin_Offset and the Speed SHALL still apply as usual.
15. IN a cushion-first shot, THE Simulation_Panel SHALL show a short Spanish note (for example "Primer toque: banda, sin bola objetivo") and SHALL NOT mark the result stale when only the Contact_Offset changes.
16. WHEN the user edits the line so that the Target_Ball appears or disappears, THE Simulation_Panel SHALL mark the result stale and SHALL switch between Requirement 14.4 and Requirement 14.13 without any other user action.
17. FOR ALL lines with at least 2 distinct points whose ray meets no object ball before its first cushion, THE launch angle SHALL equal the angle of the first segment (cushion-first property).
18. WHEN the line, or its Target_Ball, changes and a Target_Ball exists, THE Sketcher SHALL set the Contact_Offset to the value that the first segment already has on the Target_Ball (the signed perpendicular distance of the target center from the ray, divided by 2R, limited to ±0.98), so that the Aim_Direction equals the angle of the first segment.
19. AFTER the Contact_Offset is set from the line, WHEN the user changes the Contact_Offset in the Toma/Efecto widget, THE Simulation_Engine SHALL use the new value, and THE Simulation_Panel SHALL mark the result as a Stale_Result (refinement).
20. THE sign convention SHALL follow Requirement 4.6: a positive Contact_Offset means the aim line passes to the left of the Target_Ball center as seen from the Cue_Ball.
21. FOR ALL ball layouts and lines whose ray hits a Target_Ball with a signed offset of at most 0.98·2R, THE Aim_Direction computed from the Contact_Offset set by Requirement 14.18 SHALL equal the angle of the first segment within 1e-6 degrees (line-agreement property).

### Requirement 15: Show the chosen target ball in the Toma/Efecto widget (Extra 6)

**User Story:** As a coach, I want the contact slider to show the ball that my first trajectory segment points at, so that the widget matches my sketch (for example segment A from the white ball to the red ball "3", then B, C, D).

#### Acceptance Criteria

1. WHILE the option "Usar línea/flecha seleccionada" is on and the Target_Ball is chosen from the line (Requirement 14.2), THE Toma/Efecto widget SHALL show the Target_Ball as the object ball, with its own color and number (white "1", yellow "2", or red "3").
2. THE Toma/Efecto widget SHALL keep showing the cue ball chosen in the Simulation_Panel as the fixed reference ball, with its own color and number.
3. WHILE the option is off, or no usable line exists, THE Toma/Efecto widget SHALL look and behave as before this feature (yellow "2" as the object ball and white "1" as the reference ball).
4. THE Toma/Efecto widget SHALL keep its drag behavior when the shown ball changes. WHEN the line or its Target_Ball changes, THE widget SHALL show the Contact_Offset set from the line (Requirement 14.18), and the value SHALL be applied to the chosen Target_Ball by the Simulation_Engine (Requirement 14.4).
5. THE baked canvas copy of the widget (PNG, HD, and movie exports) SHALL show the same balls as the live widget.
6. WHEN the chosen Target_Ball changes (the line is moved to point at another ball), THE widget SHALL update without the user changing any other control.
7. THE Sketcher SHALL NOT change the drawn line or the ball positions when it updates the widget.
8. FOR ALL cue ball and target choices, THE ball shown as object ball, when there is one, SHALL differ from the ball shown as reference ball (distinct-balls property).
9. WHILE the option "Usar línea/flecha seleccionada" is on and the shot is cushion first (Requirement 14.13), THE Toma/Efecto widget SHALL show no object ball and no contact drag. It SHALL show only the cue ball with its spin marker, and the spin control SHALL keep working.
10. IN a cushion-first shot, THE Toma/Efecto widget SHALL keep the stored Contact_Offset value unchanged, so that it applies again when a Target_Ball appears.
11. THE baked canvas copy of the widget (PNG, HD, and movie exports) SHALL follow the same rule as the live widget in a cushion-first shot.

### Requirement 16: Compensate the aim for cue deflection (Extra 7)

**User Story:** As a coach, I want the cue ball to leave exactly along the direction I aimed (the first segment of my line, the derived aim, or the typed angle), even with side spin, so that cue deflection (squirt) does not spoil the planned trajectory.

#### Acceptance Criteria

1. THE Simulation_Panel SHALL provide the option "Compensar desviación del taco" that is on by default for new sessions.
2. WHILE the option is on, THE Simulation_Engine SHALL change the launch angle sent to the Kernel so that the Cue_Ball's initial direction of travel equals the Aim_Direction, within 0.05 degrees, for every Spin_Offset in the allowed range.
3. THE Simulation_Engine SHALL measure the squirt angle with the Kernel itself, using the same cue, Speed, and Tip_Offset as the shot, so that the compensation matches the Kernel's cue model.
4. THE Simulation_Engine SHALL keep using the current carom cue (`carom_conical`) and SHALL NOT change the Speed, the Tip_Offset, or the ball positions to compensate.
5. WHEN the Tip_Offset has no side component (a = 0), THE Simulation_Engine SHALL send the Aim_Direction unchanged.
6. THE Simulation_Panel SHALL show the compensated squirt angle in degrees with the result (for example "Desviación compensada: 0,8°").
7. THE Simulation_Engine SHALL NOT change the Aim_Direction shown in the panel, the line, the Contact_Offset, or the setup key because of the compensation. Turning the option on or off SHALL mark the result stale.
8. WHEN the user exports a Diagram_File, THE Sketcher SHALL store the option state in the `simulation` section. A Diagram_File without this field SHALL load with the option off, so older results reproduce.
9. FOR ALL Spin_Offset values, Speeds in the slider range, and Aim_Directions, WHILE the option is on, THE Cue_Ball's initial direction of travel SHALL equal the Aim_Direction within 0.05 degrees (compensation property).
10. FOR ALL identical inputs, THE compensated launch angle SHALL be identical (determinism property).

### Requirement 17: Choose the stroke type (golpe alargado or sostenido) (Extra 8)

**User Story:** As a three-cushion coach, I want to choose between a follow-through stroke (golpe alargado) and a restrained stroke (golpe sostenido), so that the speed control matches the kind of shot I am teaching: full distance and spin, or controlled speed on short shots.

Note: the Kernel's strike is an instantaneous impulse, so cue motion after contact does not change the ball. The stroke type therefore sets the Speed range used for the shot. It does not change the Kernel physics.

#### Acceptance Criteria

1. THE Simulation_Panel SHALL provide a "Golpe" selector with the choices "Alargado" (follow-through) and "Sostenido" (restrained), with "Alargado" as the default.
2. WHILE "Alargado" is selected, THE Speed control SHALL use the range 0.5 to 10 m/s with a default of 3 m/s (Requirement 4.1).
3. WHILE "Sostenido" is selected, THE Speed control SHALL use the range 0.5 to 3 m/s in steps of 0.1 m/s, with a default of 1.5 m/s.
4. WHEN the user switches from "Alargado" to "Sostenido" and the Speed is above 3 m/s, THE Simulation_Panel SHALL set the Speed to 3 m/s. WHEN the Speed is already inside the range, THE Simulation_Panel SHALL keep it.
5. WHEN the user switches from "Sostenido" to "Alargado", THE Simulation_Panel SHALL keep the current Speed.
6. THE Simulation_Panel SHALL show a short Spanish description of the selected stroke: "Alargado: el taco acompaña la bola; distancia y efecto en bandas" and "Sostenido: recorrido corto del taco; control de velocidad en tiros cortos".
7. THE stroke type SHALL NOT change the Kernel input other than through the Speed. A stroke change that leaves the Speed unchanged SHALL NOT mark the result stale. A stroke change that changes the Speed SHALL mark it stale (Requirement 8.2).
8. WHEN the user exports a Diagram_File, THE Sketcher SHALL store the stroke type in the `simulation` section. A Diagram_File without it SHALL load as "Alargado". A section whose Speed is outside the range of its stroke type SHALL be invalid (Requirement 12.6).
9. FOR ALL Speed values and stroke changes, THE resulting Speed SHALL lie inside the range of the selected stroke type, and a Speed already inside the range SHALL be unchanged (range property).

### Requirement 18: Save the simulation as an MP4 video from the Simulation_Panel (Extra 9)

**User Story:** As a coach, I want to save the simulated shot directly as an MP4 video from the Simulation_Panel, so that I can share it without building a movie in the "Película HD" panel.

#### Acceptance Criteria

1. WHEN a Shot_Result is available, THE Simulation_Panel SHALL show a "Guardar MP4" button next to the replay controls.
2. WHEN the user presses "Guardar MP4", THE Sketcher SHALL export only the simulation (no still frames) as an MP4 file at 30 fps, using the Playback_Speed selected in the replay controls, with the same drawing as the Table_Canvas and the HD render (Requirement 11.2).
3. THE exported file SHALL be named `billiard-simulacion-<timestamp>.mp4`.
4. WHILE the export runs, THE Simulation_Panel SHALL show a progress bar with the number of rendered frames, and SHALL disable "Guardar MP4" and "Simular".
5. IF the browser cannot encode MP4, THEN THE Sketcher SHALL save a WebM file instead and THE Simulation_Panel SHALL show the Spanish message "MP4 no disponible en este navegador; se guardó en WebM".
6. IF rendering fails, THEN THE Simulation_Panel SHALL show "No se pudo generar la animación" and SHALL leave the diagram, the result, and the movie frames unchanged.
7. WHILE the Shot_Result is a Stale_Result, THE "Guardar MP4" button SHALL be disabled with the Spanish hint "Simula de nuevo para guardar".
8. THE existing "Película HD" export with "Incluir simulación" SHALL keep working unchanged.
9. FOR ALL shot durations and Playback_Speeds, THE number of exported frames SHALL equal the count given by the movie frame times (Property 18).
