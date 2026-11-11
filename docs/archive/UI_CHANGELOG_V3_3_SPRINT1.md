# SBG Ops Dashboard — Field UI Sprint 1

**Acquisition core baseline:** V3.2.0 (frozen)  
**UI revision:** V3.3 Sprint 1  
**Goal:** make the live basin-test screen operator-safe, scientific, readable and fluid without changing the recorded scientific data path.

## Implemented

### Unified live field dashboard
- The Live screen is now the main operating console.
- Start Recording and Stop Recording are available directly on the Live screen.
- Recording state is explicit: `STANDBY`, `RECORDING`, `SAVING`, `SAVED`, `INTERRUPTED`.
- A global STOP button remains visible in the header while recording, even if another workspace is opened.

### Session evidence visibility
- The operator sees the actual absolute session storage root supplied by the local agent.
- The active/completed session directory is displayed and can be copied.
- The scientific files are explicitly listed:
  - `telemetry.ndjson`
  - `telemetry.csv`
  - `diagnostics.csv`
  - `raw-rs232.bin`
  - `raw-rs232-index.csv`
  - `session.json`
- The Session workspace remains available for downloading/replaying evidence files.

### Real 3D layout expansion
- `Expand 3D` changes the dashboard layout so the Three.js viewport receives substantially more screen area.
- The button does **not** change camera position, target, distance or focal length.
- The existing `ResizeObserver` only updates renderer dimensions and camera aspect ratio after the panel grows.
- `Fullscreen 3D` uses the browser Fullscreen API on the 3D panel itself.
- When recording in fullscreen, a large `STOP RECORDING` control remains visible.

### Live 3D overlays
- Acquisition `LIVE / WAITING / OFFLINE / REPLAY` state.
- Recording status and elapsed time.
- Surge, sway, heave, roll, pitch and yaw strip.
- Existing SBG engineering references and view controls remain available.

### Scientific bottom area
- Four synchronized motion plots are retained in a compact horizontal strip.
- Recent event/diagnostic information is visible without leaving the Live screen.
- Experimental setup summary includes draft, basin water level, depth, model mass, density, temperature, CG and SBG position.
- Missing physical setup fields are called out explicitly.

### UI fluidity
- Browser sample updates are batch-flushed at 10 Hz for plot/history rendering.
- Fused motion UI updates are coalesced to ~30 Hz.
- The local agent still records every incoming scientific sample independently; no acquisition sample is removed by the UI throttling.
- New pure helpers make browser buffering and operator-state derivation testable.

### Exact storage path from agent
- `ConnectionState.sessionStorageRoot` was added as an optional display field.
- `SessionStore.storageRoot` exposes the deterministic absolute storage directory.
- No session schema or telemetry measurement convention was changed.

## Deliberately not changed
- TSS1/PASHR/sbgECom parsing.
- Motion fusion and staleness rules.
- Raw serial capture order.
- Session scientific file formats.
- Replay scientific timing rules.
- Canonical SBG body frame.
- Hydrostatic/6-DOF physics work.
