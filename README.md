# SBG Ops — LEM · Jumeau numérique d'ouvrages côtiers

Station scientifique pour un laboratoire d'études maritimes : acquisition de
télémétrie inertielle SBG, visualisation 3D, diagnostic de liaison, et **prédiction
du comportement d'une structure côtière sous un état de mer donné**.

---

## Commencer ici

> **[`docs/REFERENCE.md`](docs/REFERENCE.md) est la source de vérité du projet.**
>
> Il contient : le but, les trois biais du bassin modèle réduit, les cinq modules
> physiques avec leurs formules et leurs sources, les données de houle disponibles,
> les critères de validation, l'architecture, la liste des ouvrages à acheter, et le
> plan d'exécution en quatre vagues.
>
> Convention de preuve utilisée dans tout le dépôt :
> `[V]` vérifié en ligne · `[L]` lu dans un ouvrage · `[C]` calculé et testé ·
> `[NV]` **non vérifié, ne doit jamais être affiché comme un résultat**.

**Ce projet ne construit pas un tableau de bord de capteurs. Il construit un banc de
réponse** : on pose une question sur une structure, l'écran répond avec le chiffre,
sa plage d'incertitude, sa provenance et ses biais connus.

---

## Documentation

| Dossier | Contenu |
| --- | --- |
| `docs/REFERENCE.md` | **La référence du projet** — commencer ici |
| `docs/recherche/` | 15 documents de recherche sourcés (1,1 Mo) |
| `docs/archive/` | Changelogs et rapports des versions précédentes |
| `docs/AUDIT_JUMEAU_NUMERIQUE.md` | Audit de l'état du jumeau numérique |
| `FIELD_RELEASE_CHECKLIST.md` | Checklist de mise en service terrain |

### Ce qui a été retiré du dépôt

Le projet a changé de sujet : il ne porte plus sur le navire mais sur la **structure
côtière**. Les documents de recherche qui traitent uniquement du navire restent dans
`docs/recherche/` parce qu'un cas navire peut apparaître, mais ils ne sont plus le
cœur du projet.

---

## Le contrat scientifique (inchangé)

Tout mouvement dans l'application utilise une seule convention canonique SBG :

- `+X` avant / étrave
- `+Y` tribord
- `+Z` bas
- pilonnement positif vers le **BAS**

Les signes propres aux protocoles sont normalisés à la frontière du parseur. La
conversion Three.js reste centralisée dans
`apps/web/src/ship3d/sbg/SbgOrientationAdapter.ts`.

---

## Construction et lancement

```bash
npm install
npm run build
```

Puis, sur un poste déjà configuré, lancer le raccourci **SBG Ops 3D** ou :

```bat
start-sbg-dashboard.bat          :: bundle construit (vite preview)
start-sbg-dashboard.bat --dev    :: serveur de développement avec rechargement
```

## Vérifications

```bash
npm run typecheck
npm test
npm run verify:provenance
npm run verify:cad-hull
npm run verify:mooring-scale
```

---

## Historique du contrat V3.4 TimeSync

V3.4 sépare le **temps de mesure capteur** du **temps de réception transport**. C'est
nécessaire avant d'aligner le mouvement SBG avec les voies d'effort/DAQ indépendantes.
Les guides de cette version sont dans `docs/archive/`.

## Scientific contract

All motion inside the application uses one canonical SBG vessel/body convention:

- `+X` forward / bow
- `+Y` starboard
- `+Z` down
- heave positive **DOWN**

Protocol-specific signs are normalized at the parser boundary. Three.js conversion remains centralized in `apps/web/src/ship3d/sbg/SbgOrientationAdapter.ts`.

## V3.4 TimeSync contract

V3.4 separates **sensor measurement time** from **transport receive time**. This is required before aligning SBG motion with independent force/DAQ channels.

- Supported sbgECom motion logs preserve the SBG microsecond device timestamp.
- `UTC_TIME` provides the relationship between the SBG device clock and absolute UTC when the reference is fully initialized.
- When SBG UTC accuracy is confirmed, samples receive integer `scientificTimestampUs`, `timingBasis=sbg-device-utc` and `timingQuality=precise`.
- TSS1/NMEA ASCII does not carry the required SBG per-sample timestamp. V3.4 therefore records the truthful OS serial-chunk timing as `timingBasis=host-chunk`, `timingQuality=coarse`, plus host chunk sequence/index/count. **It does not invent/interpolate per-line measurement timestamps.**
- `SYNCHRONIZED TEST` recording is blocked until timing is `precise`; `DIAGNOSTIC CAPTURE` remains available for coarse-timed hardware/visual checks.
- A synchronized run is automatically interrupted on serial-link loss, SBG device-time discontinuity or loss of precise UTC timing.
- Start/Stop Recording use request-ID ACK/NACK semantics so the browser does not assume a critical command reached the agent.

After an important run, audit persisted timing with:

```bash
npm run check:timing -- apps/agent/sessions/<session-id>
```

For multi-card alignment, use the numerical `scientificTimestampUs` field only when the session timing audit reports `synchronizedAlignmentReady: true`. See `SCIENTIFIC_TIMING_GUIDE_V3_4.md` for the full multi-DAQ workflow.

## Experimental setup

The **I/O & recording → Model & basin setup** panel now lets the operator enter and persist the physical conditions of the reduced-scale run:

- scale ratio;
- model length and beam;
- target and measured model mass;
- **measured draft** and its named physical reference (keel/baseline/etc.);
- **basin water level**, relative to an explicitly named datum;
- water depth;
- water temperature;
- water density;
- model CG `(X,Y,Z)` in SBG body axes;
- physical SBG sensor point `(X,Y,Z)`;
- SBG ship-motion monitoring point `(X,Y,Z)`;
- explicit SHIP_MOTION monitoring mode (`Bare IMU`, other configured point, or not confirmed);
- monitoring-point label and operator setup note.

Unknown experimental values remain absent — the software does not fabricate them. “Complete” now requires the actual measured model mass, draft reference, basin water-level datum and an explicitly confirmed SBG monitoring mode in addition to the other tracked physical fields. The setup is persisted locally, server-validated, locked while recording, and copied immutably into each schema-V4 session.

### Draft vs water level

They are intentionally different fields. The measured model draft moves the still-water plane relative to the fixed procedural hull. Basin water level is a measurement relative to the operator's basin datum. It is stored as experimental metadata and does **not** deform the vessel geometry.

### Monitoring-point warning

SBG `SHIP_MOTION` heave / vertical velocity belongs to the SBG monitoring point selected in the device configuration. V3.4 records and displays the monitoring point but does **not** silently relocate heave to CG. It also suppresses Bare-IMU-only surge/sway/XY velocity/acceleration channels unless Bare IMU is explicitly confirmed. A monitoring-point→CG transformation must only be enabled after the physical references and transformation assumptions are validated.

## Corrected telemetry support

- TSS1 ASCII — strict `:XXAAAA...` structure validation, documented ±99.99° roll/pitch bounds, TSS1 `+UP` heave converted once to canonical `+DOWN`.
- TSS1 sway/vertical acceleration fields are preserved; +LEFT sway acceleration is normalized to canonical -Y and vertical acceleration remains +Z/down.
- Correct TSS1 `U/G/H/F` stable and lowercase unstable status interpretation.
- NMEA PRDID / HDT / PASHR.
- Explicit SBG-vs-WASSP PASHR heave profile.
- sbgECom CRC-valid streaming extraction across arbitrary serial chunks.
- sbgECom `EKF_EULER (06)` with validity flags.
- sbgECom `SHIP_MOTION (09)` with validity flags.
- Raw SBG device timestamp plus an **extended/unwrapped device timestamp** across the uint32 microsecond rollover.
- sbgECom `UTC_TIME (02)` mapping to absolute UTC, with device-time epochs across resets and the SBG UTC accuracy flag retained.
- Per-channel fused state with independent time/source/quality/staleness.
- Replay preserving original acquisition time and source.
- Legacy V1 TSS1 heave migration at read/replay time only; historical raw evidence is not rewritten.

## Recording / evidence

Storage paths are deterministic and agent-relative: sessions always live under `apps/agent/sessions/`, and the persisted experimental setup under `apps/agent/experimental-setup.json`, regardless of the shell working directory used to launch the agent.

Each new V3.4 schema-4 session records:

- atomic `session.json` metadata manifest;
- append-only `telemetry.ndjson`;
- `telemetry.csv`;
- `diagnostics.csv`;
- exact `raw-rs232.bin` evidence;
- `raw-rs232-index.csv` containing raw sequence, reader chunk sequence, wall UTC time, monotonic host time, byte offset and length;
- per-sample time provenance (`scientificTimestampUs`, SBG device time/epoch, timing basis/quality, and host-chunk batching fields);
- immutable experimental-setup snapshot;
- immutable acquisition-configuration snapshot (port, baud, serial format, PASHR profile, staleness threshold, protocol detected at start).

Raw bytes are captured before decoder processing. A telemetry/raw storage failure stops the recording and raises an error instead of silently continuing with missing evidence.

V3.4 session manifests also carry an explicit lifecycle (`recording`, `complete`, `interrupted`) and end reason. SIGINT/SIGTERM during an active run and fatal Node process errors mark the run `interrupted`; an uncaught fatal error performs synchronous best-effort evidence finalization and then exits instead of resuming normal acquisition.

## Vessel model reference

Current project reference values:

- scale `1:100`;
- model length `4.000 m`;
- model beam `0.650 m`;
- reference vertical dimension `0.210 m`;
- target model mass `298.885 kg`.

The procedural hull remains a visualization geometry, not a validated hydrostatic lines plan. Measured draft is deliberately separated from the provisional geometry draft.

## Installation

Use the lockfile:

```bash
npm ci
```

Then build and test:

```bash
npm run build
npm test
```

## Simulated integration stream

```bash
npm run dev:sim
```

The built-in source is a **telemetry signal generator**, not a hydrodynamic vessel simulator.

Open `http://localhost:5173`.

## Hardware mode

```bash
npm run build
npm run dev
```

The control agent binds to `127.0.0.1:48732` by default. The web client also targets `127.0.0.1:48732`, avoiding accidental LAN exposure.

## Field release gate

Do not use a run for scientific interpretation until:

1. `npm ci`, `npm run build`, and `npm test` pass on the acquisition PC.
2. Serial/PASHR profile is confirmed against the actual sbgCenter output configuration.
3. Direction bench checks pass for roll, pitch, vertical motion and heading wrap.
4. Draft, water level/depth/temperature/density are entered for the run.
5. CG, physical SBG position and monitoring point are measured and entered.
6. The SBG monitoring-point configuration is independently verified.
7. For multi-card synchronized work, sbgECom `UTC_TIME` is accuracy-confirmed and `SYNCHRONIZED TEST` preflight is READY.
8. `npm run check:timing -- apps/agent/sessions/<session-id>` reports `synchronizedAlignmentReady: true` before the run is used for force/motion alignment.
9. Raw/CSV/META files are downloaded from one test session and checked.

## What V3.4 still does not claim

V3.4 is a **measurement-driven scientific workstation and rigid-body digital visualization**. It does not yet claim to be a predictive hydrodynamic simulator. Hydrostatic validation, point-relocation physics, delayed/high-performance heave decoding, shallow-water physics, RAOs and a validated 6-DOF model remain separate work items described in `CORRECTION_PLAN.md`.
