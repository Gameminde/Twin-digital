# SBG Ops Dashboard — UI Audit & Lab Light Redesign V3.7

## Scope
Frontend-only sprint based on `sbg-ops-dashboard(9).zip`.

No intentional changes were made to:
- agent acquisition logic;
- protocol parsers;
- scientific coordinate transforms;
- SBG motion controller/orientation adapter;
- recording/session storage;
- timestamp logic;
- replay logic;
- premium 3D vessel/water physics/geometry code.

## Visual audit findings

### 1. Theme too dark for a scientific laboratory workstation
The previous dark cockpit theme gives good contrast in low light, but it makes the application visually heavy for a lab/engineering environment. Most panels had similar dark tones, so hierarchy depended mainly on borders rather than structure.

### 2. Too much duplicate live status
The same information appeared in the header, 3D badges, Acquisition Status, Data Health and Diagnostics summary. This consumed vertical space without adding operator value.

### 3. Right rail was vertically overloaded
Recording status, acquisition status, session form, capture explanation, preflight, save formats and data health were all stacked. On common laptop/field heights, the rail became scroll-dependent.

### 4. Bottom cards contained too much detail
The bottom strip duplicated diagnostics/setup information that already exists in dedicated workspaces. This forced large row heights and reduced the 3D area.

### 5. Graphs visually belonged to the old dark theme
Even if the surrounding UI were lightened, the canvas itself remained hard-coded dark. The plotting layer therefore needed a real light scientific-paper palette, not only CSS changes.

### 6. CSS accumulated multiple sprint override layers
The application has several historical override blocks. This sprint deliberately adds one final deterministic theme layer rather than refactoring the whole stylesheet during a field-sensitive change. A later cleanup can consolidate the stylesheet after visual acceptance.

## V3.7 design direction

### Lab Light palette
- workspace: cool very-light grey;
- panels: white;
- borders: low-contrast blue-grey;
- primary text: dark navy;
- secondary text: neutral slate;
- action/status colors: restrained scientific blue / green / amber / red.

The 3D scene itself stays visually rich/darker because it is the simulation viewport; the application chrome around it becomes light.

### Information hierarchy
1. Header = navigation + 3 global health states.
2. 3D = primary live visual.
3. Right rail = system state + recording controls + save location.
4. Graphs = four immediately visible scientific traces.
5. Bottom strip = only short event / diagnostics / setup summaries.
6. Full detail remains in I/O & Setup, Diagnostics and Sessions.

## Layout target
The normal desktop layout is calibrated for a 1366x768-class screen:
- header: 56 px;
- footer: 24 px;
- compact 8 px workspace gaps;
- graph row: ~150 px by default and still manually resizable;
- bottom summary: ~104 px;
- remaining height goes to the 3D hero;
- right rail target width: 300 px.

## UI simplifications implemented
- Combined Acquisition Status + Data Health into one **System Status** card.
- Removed the duplicate Data Health card.
- Shortened capture profile option labels while preserving the same recording modes.
- Compact preflight: when ready, only the ready state is shown; when blocked, only the first blocking failures are surfaced.
- Live save card hides the six file-format chips; full files remain available in Sessions.
- Recent event summary reduced from 7 to 3 events.
- Diagnostics summary reduced to four decision-level metrics.
- Setup summary reduced to Draft / Depth / Mass / Density + completion state.
- All detailed setup values remain available in I/O & Setup.
- Graph canvas changed to a light paper-style plotting surface with restrained grid lines.
- Responsive breakpoints keep the full desktop grid down to ~900 px before switching to a stacked layout.

## Scientific boundary
This redesign does **not** change telemetry values or scientific semantics. The graph color/background changes are canvas rendering only. The motion data, raw samples and storage pipeline are untouched.
