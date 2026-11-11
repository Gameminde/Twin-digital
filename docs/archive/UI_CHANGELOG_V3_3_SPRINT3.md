# SBG Ops Dashboard — Field UI Sprint 3

Date: 2026-08-18
Scope: Web / Three.js visualization only
Baseline: user-built Sprint 2 archive (`sbg-ops-dashboard(5).zip`)

## Operator-visible changes

- New broadside three-quarter field camera as the default `Perspective` preset.
- `Fit model` returns to the active engineering preset; if the operator manually orbits the camera, it returns to the safe field perspective.
- Manual OrbitControls interaction is explicitly treated as a custom camera state so preset highlighting is no longer misleading.
- Darker basin/water/lighting treatment improves hull silhouette and reduces the washed-out viewport seen in the Sprint 2 field screenshot.
- Existing stabilized visualization remains visualization-only. Recorded telemetry remains untouched.
- Added `Signals focus` layout mode. It expands synchronized plots vertically and hides the lower summary row while active.
- Added explicit graph scale selector: `AUTO` / `FIXED`.
- AUTO scaling is symmetric around zero for roll, pitch and heave, with conservative minimum spans; it does not modify data.
- Heading remains in the real 0–360° navigation domain.
- Missing heading now shows `NO HEADING SOURCE`; when the visible stream is TSS1, the plot explains that TSS1 does not carry yaw/heading.
- Live console row sizing was reduced so common 1366×768 field displays do not silently clip the lower evidence/setup cards.

## CSV-informed tuning

The user-supplied session used to review the plots contained 1,631 samples over ~40.7 s, with a 25 ms median positive sample interval (~40 Hz). Observed extrema included:

- Roll: -14.31° to +9.51°
- Pitch: -1.79° to +4.87°
- Heave: 0.00 m to +0.03 m
- Heading/yaw: absent in this TSS1 capture

The fixed graph spans were visibly compressing smaller recent pitch/heave motion. AUTO scale was added to make those live traces readable while preserving a visible zero reference.

## Frozen scientific core

No changes were made under:

- `apps/agent/src`
- `packages/types/src`
- `packages/protocols/src`

This Sprint therefore does not alter protocol decoding, timestamps, fusion, recording, replay, raw evidence, or session lifecycle.
