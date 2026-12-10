# Iron Foundry v0 greybox: game-feel research

Accessed: all sources below on 2026-12-10.
Legend: [S] = sourced fact (URL given). [I] = my inference or derivation (not stated by the source). [U] = could not verify from a primary source.

Assumptions [I]: Axel is 1.8 m tall, collider 0.7 x 1.8 x 0.7 m, +Y up, 1 world unit = 1 m, fixed step dt = 1/60 s (16.667 ms per frame).

---------------------------------------------------------------------
## 0. What I could and could not verify

- Celeste `Player.cs` is public and I read it. [S] https://github.com/NoelFB/Celeste/blob/master/Source/Player/Player.cs (raw: https://raw.githubusercontent.com/NoelFB/Celeste/master/Source/Player/Player.cs)
- Fiedler, Maddy Thorson's two articles, three.js source/docs, Xbox Accessibility Guidelines and Game Accessibility Guidelines: read directly.
- Pittman's GDC 2016 slides/video are members-only on GDC Vault. [U] I only got the abstract (https://gdcvault.com/play/1023559/Math-for-Game-Programmers-Building). The formulas in section 1 are standard kinematics that I derived [I]; they match the abstract's description (designer inputs of height/distance -> derived gravity and velocity; variable height; faster fall after the peak) but I could not check them against his slides.
- Celeste's jump-buffer time is NOT in the public repo (the repo contains only `Source/Player/` and `Source/PICO-8/`; `Input.cs` returns 404). [U] The code calls `Input.Jump.ConsumeBuffer()` but the window length is not visible. Do not quote a Celeste buffer value.
- No primary source for Mario 64 / Odyssey numbers was retrieved, so none are used.

---------------------------------------------------------------------
## 1. Jump design

### 1.1 Source facts
- Pittman, GDC 2016, "Math for Game Programmers: Building a Better Jump": abstract says it covers natural-feeling jump trajectories for 2D and 3D platformers "from designer-friendly inputs like desired height and distance", plus "variable height based on player input and falling quickly after the peak". [S] https://gdcvault.com/play/1023559/Math-for-Game-Programmers-Building
- Celeste constants (units: pixels, seconds; the game is 320x180). [S] Player.cs:
  - `JumpSpeed = -105`, `Gravity = 900`, `MaxFall = 160`, `FastMaxFall = 240`, `HalfGravThreshold = 40`, `VarJumpTime = .2f`.
  - Half gravity at the apex: `float mult = (Math.Abs(Speed.Y) < HalfGravThreshold && (Input.Jump.Check || AutoJump)) ? .5f : 1f; Speed.Y = Calc.Approach(Speed.Y, max, Gravity * mult * Engine.DeltaTime);`
  - Variable jump: `varJumpTimer = VarJumpTime` on jump. While the timer runs and jump is held, `Speed.Y = Math.Min(Speed.Y, varJumpSpeed)` (upward speed held at the launch speed); if jump is released, `varJumpTimer = 0` and gravity takes over.
  - `AutoJump` exists as a field in the same expressions (an assist hook; I did not trace where it is set).
- Maddy Thorson lists "Halved-gravity jump peak" as a forgiveness feature: holding jump gives half gravity at the top, "more time to adjust for landing". [S] https://maddymakesgames.com/articles/celeste_and_forgiveness/

### 1.2 Formulas [I: standard constant-acceleration kinematics]
Expose height and time, derive velocity and gravity:

```
h  = jumpHeight                 (m)
tA = timeToApex                 (s)
v0 = 2h / tA                    (initial upward speed)
gUp = 2h / tA^2                 (gravity while rising)
gDown = gUp * fallMultiplier    (fallMultiplier >= 1)
tFall = sqrt(2h / gDown)        (time from apex back to launch height)
airtime = tA + tFall
```
Per fixed step (semi-implicit, but use the exact-average form so height is frame-rate independent of dt):
```
g   = (vy > 0 and jumpHeld) ? gUp : (vy > 0 ? gUp * releaseMult : gDown)
vy' = max(vy - g*dt, -terminalVelocity)
y'  = y + (vy + vy')/2 * dt        // trapezoid: exact for constant g
```
Variable height on early release (pick one, expose a toggle):
- Cut: on release while `vy > 0`, `vy *= cutFactor` (0.5 gives a min height of about h/4 if released instantly). [I]
- Heavier gravity while rising and not held (`releaseMult` about 2 to 3). [I]
- Celeste-style: hold vy at v0 for `VarJumpTime` while held, then gravity. [S] Player.cs (see 1.1).

Apex hang (optional): while `abs(vy) < apexThreshold` and jump held, `g *= 0.5`. Celeste's threshold of 40 is 38 percent of its launch speed 105 (40/105, derived). [S+I]

Sanity check of Celeste against this model [I: derived from the constants]: hold 0.2 s at 105 px/s (21 px), then rise at half gravity (450 px/s^2, 105/450 = 0.233 s) -> roughly 0.43 s to apex. That matches the 0.40 s starting value below.

Worked example for the starting table: h = 2.0 m, tA = 0.40 s -> v0 = 10.0 m/s, gUp = 25 m/s^2; fallMultiplier 1.6 -> gDown = 40 m/s^2, tFall = 0.316 s, airtime = 0.716 s. [I]

Tunneling guard [I]: terminal 20 m/s * 1/60 = 0.33 m per step, so platforms/floors must be at least 0.4 m thick or the sim must sub-step. Resolve per axis (Celeste moves one axis at a time, one pixel at a time per Thorson's article: https://www.mattmakesgames.com/articles/celeste_and_towerfall_physics/index.html [S]).

---------------------------------------------------------------------
## 2. Forgiveness mechanics

| Mechanic | Source value | At 60 Hz | Notes |
|---|---|---|---|
| Coyote time | Celeste `JumpGraceTime = 0.1f` s [S Player.cs]; timer reset to full while on ground, else `-= Engine.DeltaTime` | 0.1 s = 100 ms = 6 frames | Fan wiki says "5 frames" (community figure, not code) https://celestegame.fandom.com/wiki/File:Wave_hyper.gif [U for 5] |
| Jump buffer | Celeste calls `Input.Jump.ConsumeBuffer()` in `Jump()` [S]; window length not in public repo [U] | n/a | Generic guidance elsewhere is 100 to 150 ms (6 to 9 frames) but that is secondary, not Celeste |
| Upward corner correction | `UpwardCornerCorrection = 4` px; on a ceiling hit with `Speed.Y < 0`, loop `i = 1..4`, test the offset, nudge `Position += (-i, -1)` [S Player.cs `OnCollideV`] | 4 px | Also cancels the variable-jump timer afterward (`if varJumpTimer < VarJumpTime - CeilingVarJumpGrace` then 0) [S] |
| Dash corner correction | `DashCornerCorrection = 4` px [S] | 4 px | Not needed here (no dash) |
| Apex half gravity | see section 1 [S] | - | Maddy: "more time to adjust for landing" |
| Wall-jump window | wall jump from 2 px away [S forgiveness article] | - | Not applicable (no walls jumps) |
| Lift momentum storage | jumping off a moving platform adds its momentum; persists "a few frames" after it stops [S forgiveness article] | "a few frames" | Relevant to conveyors, section 4 |

Maddy's stated philosophy: techniques that fudge "everything a tiny bit in the player's favor". [S] https://maddymakesgames.com/articles/celeste_and_forgiveness/ (the article gives no numbers for coyote, buffer, or corner correction.)

Frame to ms at 60 Hz: 1 frame = 16.67 ms; 4 frames = 67 ms; 5 = 83; 6 = 100; 7 = 117; 8 = 133; 9 = 150; 12 = 200.

Recommendations for a 9-year-old [I]:
- Coyote 0.12 s (7 frames), range 0 to 0.25 s. Slightly above Celeste's 0.1 s.
- Buffer 0.12 s (7 frames), range 0 to 0.25 s. Consume the buffered press on landing.
- Corner correction 0.30 m horizontal nudge, range 0 to 0.5 m. Celeste's 4 px is about half of an 8 px tile (tile size not verified in this session [U]), so nudge about 0.4 of the collider half-width as a start. Implement as: when moving up and the AABB hits a ceiling, retry the move shifted by +/- up to the nudge amount along the free axis (try the smallest shift first).
- Ledge forgiveness (landing): when descending and the foot is within `ledgeGrab` (0.15 m) above a platform top and the horizontal overlap is under the AABB's width, snap onto the top. [I: common technique, no primary source retrieved]
- Dash-free, so no semi-solid pop.

---------------------------------------------------------------------
## 3. Third-person 3D specifics

### 3.1 Camera-relative keyboard movement (no mouse)
[I] Recommended default for a 9-year-old on keyboard only:
- Movement: WASD or arrows, interpreted relative to camera yaw projected on the ground: `moveDir = normalize(forward * z + right * x)` where `forward = (sin yaw, 0, cos yaw)` style vector from the camera. Face the hero toward `moveDir`, with a turn-rate cap (rad/s) as a tunable.
- Camera yaw: default fixed behind-the-room angle (no orbit) for v0, so W always goes "up-screen". Add Q/E (or Left/Right) orbit as an option, because XAG 107 requires keyboard-only operability and says to avoid mouse-only control. [S] https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/107
- A fixed-yaw camera avoids camera-relative reversals while jumping, and lets "run toward the screen" work.
- Diagonal input: normalize so diagonals are not faster (1.41x). [I]
- Keep jump + move on separate hands; allow both WASD and arrow keys. [S/I] XAG 107: "Avoid introducing mechanics where a player is required to press two buttons simultaneously" and "Players should be given the option to remap all of the controls". Jump + direction is inherent to platformers, so offer remap and the assists in section 6.

### 3.2 Camera follow / lag
- three.js ships a frame-rate-independent damp: `damp(x, y, lambda, dt) = lerp(x, y, 1 - Math.exp(-lambda * dt))`; "A higher lambda value will make the movement more sudden, and a lower value will make the movement more gradual." [S] https://github.com/mrdoob/three.js/blob/dev/src/math/MathUtils.js (raw: https://raw.githubusercontent.com/mrdoob/three.js/dev/src/math/MathUtils.js; it cites Rory Driscoll, http://www.rorydriscoll.com/2016/03/07/frame-rate-independent-damping-using-lerp/). Docs: https://threejs.org/docs/#api/en/math/MathUtils
- `Object3D.lookAt(x|Vector3, y, z)` "Rotates the object to face a point in world space." [S] https://threejs.org/docs/pages/Object3D.html
- Plan [I]: the camera is a view-only object driven by the interpolated hero position (section 5). Desired position = heroPos + (0, camHeight, camDistance back along the fixed yaw). Smooth horizontally with lambda about 6 (range 2 to 15); smooth vertically more strongly (lambda about 3) so jumps do not bob the screen; lookAt = heroPos + (0, 1.0, 0) with a small forward lead optional.
- Vertical follow rule [I]: only follow Y when the hero is grounded or falling below the camera's dead-zone (+/- 1.0 m). This keeps jump height readable.

### 3.3 Depth perception: blob shadow
- A drop shadow under the hero is the standard depth cue for 3D jumps. [I; no primary source retrieved for the claim itself]
- three.js has a contact-shadow example, `webgl_shadow_contact`: https://threejs.org/examples/webgl_shadow_contact.html (I verified only the page title, "contact shadows"; I did not read its code).
- Cheapest approach [I]: a flat dark circular-gradient plane (MeshBasicMaterial, transparent, depthWrite false, small polygonOffset) placed at the height of the surface under the hero. Get that height from the sim (a downward query against the AABB list in state), not from a renderer raycast, to stay consistent with the pure-state design. Scale the blob down and fade it as height above ground grows (for example scale = lerp(1.0, 0.5, clamp(heightAboveGround / 4, 0, 1))), so the player reads both position and height. Also useful: a ring or beam landing marker over lava (no touch) and a tinted rim on platform edges.
- Also render the blob on conveyors and moving platforms (use the surface under the feet).

### 3.4 Camera clipping in a single room
- three.js `Raycaster(origin, direction, near, far)`; `intersectObjects(objects, recursive)` "Intersections are returned sorted by distance, closest first." [S] https://threejs.org/docs/pages/Raycaster.html
- Options [I], easiest first:
  1. Design the room so the camera cannot leave it: clamp the camera position inside the room's inner AABB minus a 0.5 m margin. With a fixed yaw this is almost free.
  2. Raycast from the hero's head to the desired camera position against wall meshes only; if it hits at distance d, place the camera at `d - 0.3` along the ray (never closer than 1.5 m).
  3. Keep camera distance slider max below the room depth (min half-room). Show the clamp in the tuning panel so the kid understands why far values stop working.
- Catwalk or rafter geometry between hero and camera: make rafters dark but see-through (alpha 0.35) when between hero and camera, or put them outside the default camera frustum. [I]

---------------------------------------------------------------------
## 4. Moving surfaces in a kinematic AABB controller

### 4.1 Source facts
Maddy Thorson, "Celeste & TowerFall Physics" https://www.mattmakesgames.com/articles/celeste_and_towerfall_physics/index.html [S]:
- Actors have integer positions plus a float remainder; movement is applied one pixel at a time, stopping at the first Solid.
- Solids move after first collecting the actors that `IsRiding(this)`; the Solid temporarily disables its collision while moving so riders do not get stuck. "Carried Actors get the full platform movement speed with no collision callback."
- Actors that would overlap the Solid are pushed ("pushing takes priority over carrying"); a push that traps an actor calls its `Squish` callback.
- `IsRiding` is overridable per actor.
Forgiveness article: jumping off a moving platform adds its momentum to the jump, persisting a few frames after the platform stops. [S] https://maddymakesgames.com/articles/celeste_and_forgiveness/

### 4.2 Recommended order of operations in `step(state, input, dt)` [I: adapted from the above; not a source-stated algorithm]
1. Read input into intent (move vector, jumpPressed, jumpHeld, attackPressed). Update jump buffer and coyote timers.
2. Moving platforms: for each mover, compute `delta = newPos - oldPos`. BEFORE moving, collect riders (hero grounded with `groundId == platformId`). Move the platform, then move the rider by `delta` through the normal collision resolver (so a rider is stopped by walls). If the platform's move would overlap the hero from the side/below, push the hero (push beats carry, as in Celeste).
3. Horizontal velocity from input (accelerate toward `runSpeed`, with ground/air accel).
4. Surface velocity: if grounded on a conveyor, add `beltVelocity` to the hero's displacement for this step. Do NOT write it into the hero's own velocity; the hero's velocity stays "intent velocity". Displacement = `(vIntent + vBelt) * dt`. Result: standing still drifts with the belt, running against a backward belt nets `runSpeed - beltSpeed`. Keep `beltSpeed` below `runSpeed` (default 2 m/s vs 6 m/s run) so a belt can never trap the hero.
5. Vertical: apply jump (consume buffer if grounded or in coyote), gravity (section 1), clamp to terminal.
6. Move and resolve per axis (Y first, then X, then Z, each against all AABBs, with corner correction on upward hits).
7. Ground check: set `grounded`, `groundId`, `groundSurface` (static, conveyor, platform), reset coyote timer if grounded, start it otherwise.
8. On takeoff from a conveyor/platform: store `carryVelocity = surfaceVelocity` and decay it over `carryTime` (0.2 s default, range 0 to 0.5) so landing a jump from a backward belt does not feel like losing control (Celeste's "lift momentum" idea). [I]
9. Hazards and pickups: lava overlap sets `respawnRequested`; steam vent adds a push impulse; gear AABBs; sword swing hits crate AABBs.
10. Return new state. The renderer reads `prev` and `curr`.

Cached `groundId` from last step (step 7) is what step 2 uses; the one-frame lag is invisible at 60 Hz. [I]

---------------------------------------------------------------------
## 5. Fixed timestep with render interpolation

- Gaffer on Games, "Fix Your Timestep!": https://www.gafferongames.com/post/fix_your_timestep/ [S]
  - Frame time is clamped (0.25 s in the article) to avoid the spiral of death.
  - `accumulator += frameTime`; `while accumulator >= dt { previous = current; integrate(current, t, dt); t += dt; accumulator -= dt }`.
  - "This left over time is passed on to the next frame via the accumulator variable and is not thrown away."
  - Final touch: leftover time causes stutter; use `alpha = accumulator / dt` to blend `previous` and `current`; the article notes quaternions use slerp for orientation. The article's blend is `state = current * alpha + previous * (1 - alpha)` (my tool summary paraphrased it with arguments swapped; check the article's code when implementing). [S, verify]
- Applied to pure state [I]:
  - `step()` returns a new immutable state; the loop keeps `prev` and `curr`.
  - Renderer computes `renderPos = lerp(prev.pos, curr.pos, alpha)`, `renderYaw = lerpAngle(prev.yaw, curr.yaw, alpha)` (shortest arc). Animation phases interpolate similarly or advance by render dt.
  - Camera and blob shadow use the interpolated pose, so they stay in sync with the mesh.
  - Teleports (respawn, checkpoint) must not interpolate: carry a `teleportSeq` counter in state; if `prev.teleportSeq !== curr.teleportSeq`, render `curr` directly.
  - Moving platforms and the hero must be interpolated with the same alpha, or riders will jitter against their platform.
  - Run at dt = 1/60; clamp frameTime to 0.25 s; also cap steps per frame (for example 5) so a backgrounded tab does not run a burst. [I]
  - Time-scale assist (0.5x to 1x): scale `frameTime` before the accumulator, never change dt. [I] (XAG 107 suggests "Control game speed": https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/107 [S])

---------------------------------------------------------------------
## 6. Kid-friendliness: accessibility sources

Xbox Accessibility Guidelines (v3.2, archived on Microsoft Learn; latest on docs.xbox.com): https://learn.microsoft.com/en-us/gaming/accessibility/guidelines
- XAG 107 Input: https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/107 [S]
  - "Avoid introducing mechanics where a player is required to repeat or execute multiple keystrokes or button presses within a short period of time (like quick-time events (QTEs))."
  - "Avoid introducing mechanics where a key or button should be held down for an extended period before the input is registered."
  - "Avoid introducing mechanics where a player is required to press two buttons simultaneously to activate a function."
  - Remap all controls in-game; full keyboard-only operation; keep the time to hold under 3 seconds.
  - Background: consider "Toggles and 'auto' holds" for "repetitive jumping" (Minecraft auto-jump is the cited example), and "Control game speed".
- XAG 108 Difficulty options: https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/108 [S]
  - Goal: "ensure that game titles provide multiple difficulty options so that all players can enjoy and complete games". Impacted players include "young players, casual players".
  - "Provide players with the option to change difficulty at any time without losing game progress."
  - "Provide players the ability to regularly save game progress... so that players can continue after failure without significant loss of progress."
  - "Provide the ability for players to discretely adjust the difficulty of different mechanics" (assists).
  - "Provide an ultra-low difficulty mode".
  - "Single player... games should be pausable at any time".
  - Resource title it links: "Allow gameplay to be fine-tuned by exposing as many variables as possible" (title only; this matches the tuning-panel idea).
- Game Accessibility Guidelines full list: https://gameaccessibilityguidelines.com/full-list/ [S titles/tiers]
  - "Offer a wide choice of difficulty levels" (General, Basic)
  - "Ensure controls are as simple as possible, or provide a simpler alternative" (Motor, Basic)
  - "Allow controls to be remapped / reconfigured" (Motor, Basic)
  - "Avoid / provide alternatives to requiring buttons to be held down" (Motor, Intermediate) -> this directly conflicts with hold-to-jump-higher; provide a "fixed jump height" toggle.
  - "Avoid repeated inputs (button-mashing/quick time events)" (Motor, Intermediate) -> one-press sword swing, no combos.
  - "Do not make precise timing essential to gameplay" (Motor, Advanced) -> supports coyote and buffer windows, slow steam-vent timing.
  - "Provide an autosave feature" (General, Intermediate)
  - "Avoid any sudden unexpected movement or events" (Cognitive, Advanced) -> telegraph steam vents.
  - "If the game uses field of view (3D engine only), allow a means for it to be adjusted" (Vision, Intermediate) -> FOV slider.
  - "Ensure no essential information is conveyed by a fixed colour alone" (Vision, Basic) -> lava and conveyor direction need shape or motion cues (arrows), not only color.
- I did not find a source with a specific number for "ages 9" input demands; the two above are general accessibility guidance, and "young players" appears only as one impacted group in XAG 108. Everything below on defaults is my inference.

Concrete kid-friendly defaults [I]:
- Lava = respawn at the last checkpoint with a 0.4 s fade and a "whoops" animation; no lives, no timer, no collected-gear loss (or keep gears already banked). Checkpoints at least every room section; autosave on touch.
- Steam vents: 1.0 s visible windup (rising hiss/particles), push horizontal at most 4 m/s for 0.4 s; never push into lava from a safe-looking spot; fully disable via assist.
- Sword: single key, 0.25 s swing, hits in a front arc 1.5 m, no cooldown beyond the swing.
- Assist toggles: fixed jump height (no hold), slow-mo (0.5x to 1x), lava = bounce back (no respawn), bigger coyote/buffer.

---------------------------------------------------------------------
## 7. Deliverable: starting parameters and tunables

Assumptions: metres, seconds, 60 Hz sim, Axel 1.8 m tall, collider 0.7 x 1.8 x 0.7 m. All values are my starting points [I], derived from section 1 formulas and Celeste's scaled-down structure; none is a quoted number except where marked (Celeste value).

### 7.1 Starting table (slider = Min / Start / Max)

| Group | Tunable | Unit | Min | Start | Max | Note |
|---|---|---|---|---|---|---|
| Run | runSpeed | m/s | 3 | 6 | 12 | 6 m/s = 3.3 body heights per second |
| Run | groundAccelTime (0 to max) | s | 0.02 | 0.10 | 0.40 | Celeste: 90/1000 = 0.09 s [S+I] |
| Run | groundDecelTime (max to 0) | s | 0.02 | 0.08 | 0.40 | |
| Run | airControl (accel multiplier) | x | 0.2 | 0.8 | 1.0 | |
| Run | turnRate | rad/s | 6 | 18 | 40 | hero facing only |
| Jump | jumpHeight | m | 1.0 | 2.0 | 3.5 | derived readout of v0 |
| Jump | timeToApex | s | 0.25 | 0.40 | 0.60 | derived gUp = 2h/tA^2 |
| Jump | fallMultiplier | x | 1.0 | 1.6 | 3.0 | gDown = gUp * this |
| Jump | terminalVelocity | m/s | 10 | 20 | 35 | keep platform thickness >= 0.4 m |
| Jump | releaseCutFactor | x | 0.2 | 0.5 | 1.0 | 1.0 = no variable height |
| Jump | apexHang (gravity mult at apex) | x | 0.3 | 0.5 | 1.0 | Celeste 0.5 [S] |
| Jump | apexThreshold | m/s | 0 | 2.5 | 6 | Celeste 40/105 of launch speed = 38% [S+I] -> 3.8 at v0=10 |
| Forgiveness | coyoteTime | s | 0 | 0.12 | 0.25 | Celeste 0.10 [S] |
| Forgiveness | jumpBuffer | s | 0 | 0.12 | 0.25 | |
| Forgiveness | cornerNudge | m | 0 | 0.30 | 0.50 | Celeste 4 px [S] |
| Forgiveness | landingLedgeSnap | m | 0 | 0.15 | 0.30 | |
| Combat | swingDuration | s | 0.15 | 0.25 | 0.50 | |
| Combat | swingReach | m | 0.8 | 1.5 | 2.5 | |
| Surfaces | beltSpeed (per belt) | m/s | -5 | 2 (back: -2) | 5 | keep |beltSpeed| < runSpeed |
| Surfaces | carryTimeAfterJump | s | 0 | 0.2 | 0.5 | |
| Hazards | steamWindup | s | 0.5 | 1.0 | 2.0 | |
| Hazards | steamPush | m/s | 0 | 4 | 8 | |
| Hazards | respawnFade | s | 0.1 | 0.4 | 1.0 | |
| Camera | cameraDistance | m | 3 | 6 | 12 | clamp to room depth |
| Camera | cameraHeight | m | 1 | 3 | 8 | gives about 20 degree pitch at 6 m |
| Camera | cameraLambdaXZ | 1/s | 2 | 6 | 15 | MathUtils.damp lambda |
| Camera | cameraLambdaY | 1/s | 1 | 3 | 10 | |
| Camera | fov | deg | 45 | 60 | 80 | GAG: FOV adjustable |
| Camera | cameraYawDegrees | deg | 0 | fixed per room | 360 | Q/E orbit optional |
| Assists | slowMo (time scale) | x | 0.5 | 1.0 | 1.0 | scale the accumulator |
| Assists | fixedJumpHeight (no-hold) | bool | - | off | - | |
| Assists | lavaMode | enum | - | respawn | - | respawn or bounce |

### 7.2 Derived readouts to show live (read-only) [I]
- v0 = 2h/tA, gUp, gDown, airtime, apex time.
- maxJumpGap = runSpeed * airtime (start: 6 * 0.716 = 4.3 m). Design real gaps at 60 to 70 percent of this, and warn if the room's biggest gap or tallest step exceeds the current ability.
- minTapHeight at releaseCutFactor (start about 0.5 m).
- Level needs: tallest step in the room (for example 1.6 m catwalk) must stay at most 0.8 * jumpHeight. Lock the slider minimum to that so the room is never made unbeatable.

### 7.3 Tuning session design [I]
1. Presets "Floaty / Normal / Snappy" for A/B, each a set of the numbers above; a Reset button.
2. Change one group at a time, with a test lane in the greybox: a flat strip with marked gap lengths, step blocks at 0.5/1.0/1.5/2.0 m, a ledge for coyote practice, a low ceiling with a corner for nudge, a belt pair (forward/backward), a lava strip, and a vent.
3. Persist values in `localStorage` and in the URL hash; a "Copy numbers" button emits JSON that becomes the ticket output. Record every change with a timestamp to review later.
4. Live-edit while running; the sim reads parameters from a `config` object passed into `step()` (keeps `step` pure and testable).
5. Log a simple "fell in lava per minute" and "gears per minute" counter; if lava deaths per minute exceed about 2 for the kid, flag "too hard" and suggest raising coyote/buffer or widening platforms. [I]

---------------------------------------------------------------------
## 8. Sources list (all accessed 2026-12-10)
- https://github.com/NoelFB/Celeste (README states a few class files are published for learning; MIT licensed code only)
- https://raw.githubusercontent.com/NoelFB/Celeste/master/Source/Player/Player.cs
- https://maddymakesgames.com/articles/celeste_and_forgiveness/
- https://www.mattmakesgames.com/articles/celeste_and_towerfall_physics/index.html
- https://gdcvault.com/play/1023559/Math-for-Game-Programmers-Building (abstract only)
- https://www.gafferongames.com/post/fix_your_timestep/
- https://github.com/mrdoob/three.js/blob/dev/src/math/MathUtils.js (raw copy fetched), https://threejs.org/docs/pages/Raycaster.html, https://threejs.org/docs/pages/Object3D.html, https://threejs.org/examples/webgl_shadow_contact.html (title only)
- https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/107 and .../108 (v3.2, archived; current: https://docs.xbox.com/build/game-principles/accessibility/xbox-accessibility-guidelines)
- https://gameaccessibilityguidelines.com/full-list/
- https://celestegame.fandom.com/wiki/File:Wave_hyper.gif (community, 5-frame coyote claim, unverified)
