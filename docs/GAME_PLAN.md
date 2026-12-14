# Orbital Pursuit — Complete game plan

One browser game for keyboard, controllers and touchscreens. Deliver the full four-level campaign, training, responsive interface, global and private competitions, passkeys, verification and Azure infrastructure together. This is the design specification. See [README](../README.md) for local play and [Azure operations](AZURE.md) for deployment and cost.

## 1. Design and platform

Recreate the orbital inspection experience from the supplied Spacepower media. Player corrections take priority, followed by the close-ups, gameplay videos, other photographs, the Conference tab in console-studies.html and calibration assumptions. Keep the modern studies for comparison. Use original graphics, independently implemented physics and licensed sound effects. Keep conference photos, video, participant information, recorded conversations, analysis pages and prototypes out of public assets.

- Use TypeScript, Vite, Three.js, HTML, CSS Grid and Canvas telemetry. Keep rendering independent of the fixed-step physics. A common game state drives every projection, the tracking camera, charts, score preview and capture.
- Share deterministic simulation and scoring code between browser and Node.js/Fastify backend. Use Azure SQL for hosted players, credentials, challenges, sessions, verified campaigns, memberships and best scores.
- Support Chrome, Edge, Firefox and Safari on desktop and Safari iOS/iPadOS and Chrome Android. Support browser installation where available.

## 2. Start screen, practice and campaign

Offer Start Campaign, guest play, sign-in, personal best, leaderboard, competitions, settings, input prompts, help, privacy, sound and fullscreen where supported. Show connection status.

**☐ Skip tutorials** starts unchecked for a new campaign. Checking it skips all four tutorials. Allow changes between missions and manual advancement or skipping within each lesson. Start the mission clock and sun immediately on every attempt. Keep the player satellite at its initial position until the first player input. Record that wait for score verification and apply the first input on launch. A failed tutorial waits for an explicit **Retry tutorial** or **Skip tutorial** choice. Retrying starts at the first exercise. Training is the only practice mode. Highlight the current device controls, animate the progress bar and advance when the exercise succeeds. Repeat as needed. Restore the scored starting state when leaving training. No tutorial consumption, points or attempts affect a run.

| Level | Mission | Axes | Faces | Training and challenge |
|---|---|---:|---:|---|
| 1 | Initial Approach | 2 | 4 | Adjust the orbit, coast, approach, align with sunlight and photograph the target |
| 2 | Evasive Target | 2 | 4 | Observe one evasive maneuver on approach and compensate |
| 3 | Cross-Track Pursuit | 3 | 8 | Out of the Plane, It Swings Back, Close the Distance |
| 4 | Advanced Pursuit | 3 | 8 | Correct a one-time maneuver across planes and catch brief lighting opportunities |

Use one fixed difficulty with the same initial conditions for every ranked player. Each level gives three attempts.

## 3. Controls and lifecycle

Normalize all devices to the same hold-to-fire actions. The opening loop is circular. Hold Right to progressively stretch the forecast left or Left to stretch it right. Lateral thrust changes the horizontal drift of each successive orbit. Opposite thrust first closes the loop, then stretches it the other way. Up increases speed and enlarges the orbit. Down reduces speed and shrinks the orbit. Apply thrust along the current velocity and shift the loop center to keep the current position continuous. Only flight along the orbit changes position. Support simultaneous input and short taps. Stop thrust on release and continue along the projected orbit. No automatic braking, aiming or device-specific assistance.

| Action | Keyboard | Standard controller | Touch |
|---|---|---|---|
| Accelerate right | Left / A | Left on pad or stick | Left thruster |
| Accelerate left | Right / D | Right on pad or stick | Right thruster |
| Speed up along path | Up / W | Up on pad or stick | Up |
| Slow down along path | Down / S | Down on pad or stick | Down |
| Away / toward, levels 3–4 | Q / E | Left / right shoulder | Q / E |
| One exposure | Space | South face button | Capture |
| Toggle camera zoom | C | North face button | Zoom |
| Pause | Escape | Menu | Pause |
| Advance tutorial | Enter | View or select Next | Next |
| Fullscreen | F | On-screen control | On-screen control |

- Support Xbox, PlayStation, Switch Pro and compatible controllers through the Gamepad API. Use physical button positions, appropriate prompts and configurable mappings. Support menu navigation and input testing. Default stick dead zone 20%, then full-strength directional commands.
- Track independent pointers for touch. Support diagonal burns, cross-track thrust and shutter together, release canceled touches and prevent accidental scrolling in flight. Provide 48 CSS pixel minimum targets, adjustable size, opacity, position, left-handed controls and optional haptics.
- Clear held inputs on interruption. Pause safely on focus loss, backgrounding and active controller disconnect. Preserve state across rotation and rendering interruptions. Obscure the flight view while paused and require intentional resume. Offer resume, controls, settings, confirmed restart or exit. Paused time produces no simulation ticks.

## 4. Relative motion

Start with a clockwise circular loop centered 88 km to the right of the target. Integrate lateral thrust into the loop’s drift. Use the Hill–Clohessy–Wiltshire solution for deviations from that moving reference, including depth and target maneuvers. X is along-track right, Y radial up and Z cross-track away. Update at 60 input ticks per real second with a 256× simulation clock. One 12-hour mission takes 168.75 real seconds. The sun and relative orbit turn clockwise on the radial map. Hide the forecast until the first effective thrust of each attempt. Start the dotted forecast at the current player position every frame and look ahead up to 2¾ orbits or the mission deadline. Trace closed loops once. On evasion, show the target traveling along its own pink dashed path from the maneuver point. Keep the photography ring, hard deck, shadow and face indicators attached to it. Keep the two paths visible through player corrections. The spacecraft follows the established curve after release. Do not predict the unannounced target maneuver. Show corkscrew motion when cross-track thrust is active.

| Calibration setting | Starting value |
|---|---|
| Starting position | (106, −6, 0) km |
| Starting velocity | (−6.57, −19.72, 0) m/s |
| Orbital period | 5,734.4 simulated seconds (22.4 real seconds) |
| Lateral acceleration | 3 km per real second squared, adding 67.2 km of drift per revolution per second held |
| Orbit resizing | Tangential acceleration of 18% of current speed per real second, capped at 1.2 km per real second squared |
| Cross-track velocity change | 18 m/s per real second per thruster |
| Fuel consumption | 9 m/s of budget per real second per thruster |
| Mission fuel | 300 m/s per level with carryover disabled |
| Photography radius | 50 km |
| Hard deck | 10 km |
| Evasive maneuver | First approach to 40 km on levels 2 and 4 only |
| Camera | 10 exposures |

Keep all adjustable mission values in the simulation package. Compare fuel readings only within a verified continuous session. The source photos span different days.

### Timing measurements from IMG_4163

At 30 fps the clock drops one displayed minute about every seven frames. Fitting the 43 minute changes over the clip gives about 256 game seconds per real second. The shadow rotates about 0.28 radians per real second, consistent with a 22.4-second cycle. This is an estimate from a partial orbit. The path can drift between cycles.

Using the 50 km ring for scale and the target as the origin, the player travels about 100 km in the first ten seconds. The fitted speed varies from roughly 6.5 to 15.6 km per real second. Use the measured pass as a coast regression test. The campaign starts farther away and preserves its approach geometry with the new rate and direction. Fuel stays at 230 m/s throughout, so this clip cannot establish a burn rate.

Captures at approximately 2.67, 3.20, 4.07, 8.13 and 8.53 seconds show a tapered flash from the player toward the target for about 0.43 seconds. Float the actual point gain above the moving player for one second, allowing successive gains to overlap in time. Provide static feedback when motion or effects are disabled.

## 5. Desktop instruments

Preserve the navy conference dashboard with fine blue panels, cyan accents, compact technical labels and bright readouts. Support desktop widths from 1366×768 to 3840×2160 and fullscreen.

- Levels 1–2 use a large orbital view on the left. Levels 3–4 add a perspective Earth horizon and two synchronized radial/in-track and in-track/cross-track projections. Place the camera at upper right, objectives and thumbnails below it, and rankings, historical range, CATS chart and control hints along the bottom.
- Use cyan player and pink target satellite silhouettes with lateral components, the player's range readout, fine labeled axes, a blue circular boundary labeled **Photography Maximum Range · 50 km** and a translucent pink/red hard deck. In perspective show the sphere.
- Draw a bright yellow-white sun with a wide luminous halo, fading 80° tail with no full solar ring, alignment line and feathered shadow extending away from the sun. Fill the target circle uniformly to give the shadow a rounded end. This visual treatment has no effect on lighting scores. Reserve 18.8% of the short viewport dimension between the 50 km ring and solar arc at close range, four times the former 4.7% gap. Add a solid cyan tracking line between satellites in every view. Compute the Chaser–Target–Sun angle continuously. A player between the target and sun has the best illumination. Show range and CATS histories with 10/50 km and 60° thresholds.
- Draw a thin pink hard-deck circle in each planar view. Show only scoring faces on an inner ring at 48% of its radius, with fixed gain labels just beyond each arc. Keep the glowing sphere in perspective. **Green means optimal, yellow means valid, red means invalid.** Apply the same convention to the camera banner and saved photo quality. Supplement color with words or optional symbols.
- Each indicator shows the additional points for taking a photo now. Compute max(0, current value − previous best) per face. A value of 85 over a saved 40 displays +45. A worse photo displays zero without losing the current quality color. The preview and actual points must match.
- Show four outlined face blocks in levels 1–2 and eight in levels 3–4, plus ten smaller exposure blocks. One shot can fill multiple face blocks. Retakes and invalid shots consume only one exposure block. Keep fuel and time as continuous gauges with remaining values and consumption percentages. Show score, attempts and Reset Level. Enable Finish mission above Reset Level and in the pause menu once all required faces are captured. Players can bank the current score immediately or keep shooting.
- Display one crossed empty frame per face, then replace it with the best image, its achieved and maximum points and a vertical quality strip. Allow larger inspection and preserve better thumbnails on worse retakes.

## 6. Mobile and tablet layouts

Keep all controls and objectives accessible without a hardware input device. Support portrait, landscape, device safe areas and resizing. Use a reduced conference grid on landscape tablets, stacked panels in portrait and a wide flight view with compact camera, instruments and two thumb zones on landscape phones. Portrait phones stack flight view, camera and essential telemetry above controls.

Keep range, trajectory, target, shot quality, point gains, fuel, clock, score, face and exposure counts in view. Move detailed graphs, camera readouts, full gallery and rankings into accessible secondary panels. Allow switching among all three 3D views on small screens. Automatically adapt touch controls when switching devices.

## 7. Camera, coverage and scoring

Create an original detailed satellite with gold insulation, blue photovoltaic cells, structural framing, antennas and distinct surfaces. Use dynamic illumination, self-shadowing and distance-dependent clarity. Use stepped map scales with a close view inside 62.5 km and a return to the wider view beyond 75 km. Recenter only for edge clearance. Use five automatic camera zoom bands with separate approach and departure thresholds. Provide automatic and fixed zoom, continuous tracking, magnification, range, field of view, sensor resolution, target scale and brief shot-quality explanations.

- Evaluate the precise simulation state seen by the player when the shutter activates. Consume exactly one exposure per press even outside 50 km. Record a local image and update each improved face independently. Keep the strongest contribution for each face. Photographing every face never ends the attempt early.
- In 2D, score visible faces using the fit below. In 3D, give equal weight to normalized proximity and positive sun alignment, with square-root response curves scaled by visible and illuminated area. Show red if no points qualify, green for optimal views, and yellow for other scoring views. Use the same geometry for every projection and scoring.
- Allocate 62.5 points per face in 3D. Near Left and Near Right each earn an extra 25 points at full illumination with visibility above 0.78 and quality above 0.65. Normalize their base score for the best possible near-side sun alignment. Show 500 possible points per level and only base points in each face maximum and progress gauge. Show earned bonuses separately and include them in the overall score. Track each face’s best base photo and its one-time bonus independently so neither can displace the other. Keep half points until rounding the final campaign total for rankings.
- Estimate a ceiling of 2,200 with 500 base points per level, 50 bonus photography points on each 3D level and 100 campaign fuel points. At campaign end calculate the fuel award from unused fuel on successful attempts divided by the full four-level allocation. Exclude failed retries and unplayed levels. There is no time bonus.

### 2D scoring fit from IMG_4163

The recording shows five exposures. The orbit fit supplies the estimated distances and angles at the first frame of each flash. View is the acute angle from the horizontal axis through the target. CATS is the angle between the player and the sun as seen from the target. The two optimal windows start around 2.77 and 7.77 seconds and end around 4.00 and 8.93 seconds. Both line up with the viewing angle crossing the 30° or 60° boundary.

| Clip time | Player position | Range | View | CATS | Gains by face | Total |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| 2.67 s | Lower left | 22.6 km | 62.8° | 48.9° | Left +47, bottom +94 | 141 |
| 3.20 s | Lower left | 23.0 km | 47.9° | 42.5° | Left +30, bottom +60 | 231 |
| 4.07 s | Lower left | 24.7 km | 28.3° | 36.9° | Neither improved | 231 |
| 8.13 s | Upper left | 19.9 km | 38.6° | 35.4° | Left +8, top +85 | 324 |
| 8.53 s | Upper left | 18.6 km | 48.6° | 31.7° | Left +4, top +4 | 332 |

Require at least one visible sunlit face. For each visible face outside the 10 km hard deck, use the full-precision range in km. Compute `proximity = clamp((50 − range) / 35, 0, 1)`. Multiply by 100 for a 30–60° view within 30 km or by 60 otherwise. Divide by three if the face points away from the sun or CATS exceeds 60°. Round down to whole points, then double the bottom face. Add only the amount above that face's saved best. A diagonal view in good light within 30 km is green.

This model reproduces all five totals. The right face was never saved, so its 100-point cap is inferred from the 500-point level maximum after allocating 100 to the left, 100 to the top and 200 to the bottom. The preview suggests reduced credit for poor light. Its exact cutoff, the one-third multiplier and the 15 km saturation point remain estimates. No exposure tests them directly.

## 8. Results and retries

End the attempt on hard-deck breach, zero fuel, time expiration or the tenth exposure. Evaluate the last photo before checking coverage. A breach or confirmed manual reset fails the attempt. At other endpoints, complete required coverage advances the player. Optional bonuses never block advancement. Reset attempt-specific resources and target maneuver availability on retry. Preserve successful level scores without a retry penalty. On the third failure end the run and include only that final attempt's photography points alongside earlier completed levels.

Show mission success or failure, the reason, thumbnails, points by face, fuel and time use, shots, attempts left and totals. Offer retry, advance, review or exit as appropriate. Campaign results show the per-level breakdown, bonus, final total, personal best, verification and rankings. Provide replay, leaderboard, sharing and home actions.

## 9. Audio and accessibility

Use the isolated shutter on capture, a synthesized thruster and separate CC0 cues for improvement, invalid exposure, tutorial advancement, hard-deck violation and mission completion. Loop the Distant Galaxy mix with bass and sonar every eight 1.2-second bars. See the asset license inventory for source details. Normalize cues, avoid stacking thrust loops and start audio only after interaction. Suspend audio when backgrounded.

Offer mute, master, music and effect levels, resolution, quality, shadows, effects, contrast, text scale, reduced motion, optional status symbols and input customization. Support keyboard focus, accessible menu labels and visual equivalents for audio. Save local settings, with selected profile preferences synchronized across devices.

## 10. Identity, rankings and privacy

- Guests play the full game locally without an account. Ranked users claim a case-insensitive unique callsign and register a WebAuthn passkey. Use HTTPS, verified challenges and secure sessions. Support several credentials per account, one-use hashed recovery codes with rotation, sign-out and deletion. Offer a clipboard copy and a local plain-text download for each newly issued recovery code. Do not request passwords, biometrics, real names or email addresses.
- Global Top 10 and Top 100 boards use one verified personal best per account. Keep ties at the same rank and order by earliest achievement. Include live updates, a fullscreen second-monitor route, player history and score breakdowns.
- Create private competitions, join via code or link, manage members and rotate or revoke invites. A verified run can count for global and joined private competitions. Restrict private results to members. Support native sharing where available.
- Start authenticated runs on the server. Replay tick-counted input masks against the same rules version and submit authoritative results transactionally. Prevent duplicate credit and retain pending submissions through transient disconnects. Keep photos local. Retain only necessary credentials, game records and operational data. Explain privacy and backup retention.

## 11. Azure delivery and validation

Use Azure Static Web Apps Free with managed HTTP Functions and an existing free Azure SQL database. Guest play stays in the browser. GitHub Actions verifies both database adapters and the game before manual publication. See [AZURE.md](AZURE.md) for cost controls and release steps.

## 12. Acceptance criteria

- Play all four missions end to end, with and without tutorials. Check six thrusters, input release, diagonal burns, predicted coasting, one-time evasion, fuel and frame-rate independence at 30, 60 and 120 FPS.
- Verify score previews at boundaries, multiple credited surfaces, improved retakes, invalid exposure consumption, final-shot success, retry isolation, campaign failure and fuel bonuses. Compare the 2/4 → 2/4 → 3/4 sequence in IMG_4163 and the interactive 3D exercise in IMG_4167. Treat the historical 2,121 score as an exceptional benchmark.
- Check desktop, portrait and landscape layouts down to 360×740 and 844×390. Validate touch cancellation, simultaneous actions, controller mapping, interrupted connections, remapping and focus changes. Supplement automated browser coverage with hardware tests for passkeys, graphics performance, controllers, haptics and mobile lifecycle.
- Validate account recovery and deletion, privacy, room isolation, duplicate callsign handling, best-score replacement, offline recovery, replay rejection, migration reapplication and deployment health. Record any unverified device or live-hosting checks separately from passing tests.

The exact orbital parameters, Q/E polarity, 3D face count, glint thresholds, percentage weights, fuel carryover, manual restart and incomplete-run scoring are calibration decisions. Keep them adjustable while protecting existing verified rankings through rules versioning.
