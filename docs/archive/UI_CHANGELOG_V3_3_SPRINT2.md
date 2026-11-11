# SBG Ops Dashboard — Field UI Sprint 2

Date: 18 August 2026
Scope: Web/Three.js visualization only. Scientific acquisition core remains frozen.

## Operator rail

- Added a permanent `Hide controls / Show controls` action in the live hero.
- Collapsing the right operator rail gives its full width back to the 3D viewport, signal plots and lower scientific panels.
- The global header STOP button remains available while a run is recording, so collapsing the rail cannot hide the emergency/operator stop action.
- Expanded-3D and collapsed-rail modes can be combined.

## 3D stabilization

- Fixed the initial pose transition: the first received pose is now applied directly before visualization smoothing is enabled. This prevents the model from appearing at zero pose and then drifting/floating into the current measured pose.
- Added `STABILIZED VISUAL / DIRECT VISUAL` mode. Stabilization is visualization-only; raw/fused telemetry and recorded files are unchanged.
- Stable mode uses mild quaternion/translation interpolation in `SbgMotionController` (0.10 visual smoothing).
- Stable mode also makes the camera follow vessel translation only. Orbit angle and zoom are preserved; the water/reference plane stays in the world frame, so heave/surge/sway remain visually observable relative to the environment.
- Non-finite visual motion input is rejected to zero before entering Three.js as a UI robustness guard. This does not alter source telemetry.

## Camera / framing

- Replaced the bow-heavy fixed perspective with model-envelope-derived view presets.
- Default perspective is more broadside, making the container ship substantially larger and easier to inspect.
- Camera presets scale with configured model length and beam.
- Added `Fit model` to recover the current preset without changing the surrounding dashboard layout.
- `Expand 3D` still changes only panel geometry; it does not automatically zoom or alter camera pose.
- Stable-camera translation following prevents the model from walking out of frame when translational channels change.

## 3D visual quality and field performance

- Added an internally generated Three.js room environment for more readable metal/glass/hull materials without external HDR assets.
- Improved water material and added a dark basin floor beneath the transparent still-water plane.
- Increased the water/reference field dimensions relative to model size.
- Perspective camera FOV and orbit limits were retuned for vessel inspection.
- Reduced the main shadow map from 4096² to 2048² for better field-laptop GPU performance while retaining engineering readability.
- Renderer pixel ratio remains capped to protect real-time UI performance.

## Engineering transparency

- New badge explicitly states `STABILIZED VISUAL · RAW DATA UNCHANGED` when stabilization is enabled.
- `Visual zero` remains explicitly a visualization reference action only.
- CG/SBG/reference layers are not silently enabled when physical coordinates are not confirmed.
