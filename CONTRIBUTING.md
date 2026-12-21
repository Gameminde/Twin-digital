# Contributing to LEM Studio (Twin-digital)

Thank you for your interest in contributing to **LEM Studio** — an open-source maritime digital twin and scientific pre-construction engineering environment.

This repository is released under the [Apache License 2.0](LICENSE). By submitting a contribution, you agree that it will be licensed under Apache-2.0 (see Section 5 of `LICENSE`).

---

## Core Engineering Rules

Before opening a pull request, please respect these non-negotiable project principles:

1. **Scientific honesty (`[V/L/C/F/NV]`).**
   - Every numerical output, equation, and dataset must carry an honest provenance tag (`[V]` verified, `[L]` literature, `[C]` computed with proof, `[F]` versioned file, `[NV]` unverified).
   - Never fake missing sensor data, substitute unavailable solver results with zeros or sine waves, or soften/bypass the `R-04` export lock.
   - Keep *visual preview*, *engine estimate*, *instrumented measurement*, and *demo signal* clearly separated.
2. **Canonical SBG coordinate convention.**
   - `+X` forward / bow, `+Y` starboard, `+Z` down, **heave positive DOWN**.
   - Protocol-specific signs are normalized at the parser boundary; Three.js conversion stays centralized in `apps/web/src/ship3d/sbg/SbgOrientationAdapter.ts`.
3. **One autonomous Rust scientific core.**
   - Physics and domain logic belong in `crates/physics` (pure SI `f64`, zero external runtime deps where possible), `crates/domain`, `crates/scene`, and `crates/engine`.
   - Do not introduce mandatory external runtime dependencies (e.g. cloud APIs, proprietary solvers, or OpenFOAM runtime requirements).
4. **Data & credential safety.**
   - **Never commit** API tokens, `.env` files, copyrighted books (`.books/`), or raw confidential laboratory sessions (`apps/agent/sessions/`).
   - Be careful with third-party datasets and model licenses before proposing additions to `data/`.

---

## Development Setup

### Prerequisites

- **Rust / Cargo** (edition 2024)
- **Node.js** + `npm`
- **Python** (for `cad/` tooling and analysis scripts)

### Install & Build

```bash
npm ci
npm run build
```

---

## Verification Checklist

The workspace tracks the root `Cargo.lock`. Use `--locked` for acceptance runs.
On the lab PC with a dedicated disk, set `$env:CARGO_TARGET_DIR = 'D:\cargo-target-lem'`
in the current PowerShell session to reuse that cache. Otherwise Cargo uses its
local default. Never commit a workstation-specific build path.

Run the checks relevant to your changes before opening a PR:

```bash
# Rust crates (scientific core + HTTP/WS engine + desktop shell)
cargo test --locked -p lem-physics -p lem-domain -p lem-scene -p lem-engine
cargo test --locked -p lem-desktop

# TypeScript strict checks & Vitest suite
npm run typecheck
npm test

# CAD provenance check (when touching cad/)
npm run verify:provenance

# Browser integrity E2E (when touching apps/web spatial or solver flows)
node tests/e2e/lem-integrity.mjs
```

---

## Pull Request Workflow

1. Fork the repository and create a focused branch from `master`.
2. Keep changes scoped and include tests (unit, integration, or physics verification) for any bug fix or new equation.
3. For physics/numerical changes, state:
   - the equation/source reference,
   - SI units and domain of validity,
   - how the result was verified (analytical case, benchmark, or experimental comparison),
   - any remaining limitations (`[NV]` where not yet validated).
4. Open a pull request describing *what* changed, *why*, and the exact verification commands you ran.

---

## Reporting Bugs & Scientific Issues

When opening an issue, please include:

- whether it is a **software bug**, a **physics/numerical issue**, a **3D visualization issue**, or a **feature proposal**;
- minimal steps and input parameters (study, terrain CSV if synthetic, wave conditions `Hm0`, `Tp`, direction, water level, grid size);
- expected vs. observed behavior (and exact engine/API error messages when relevant).

---

## Code & Third-Party Notices

- Do not copy GPL-licensed code (such as OpenFOAM source code) directly into this Apache-2.0 codebase without an explicit licensing review.
- Document citations and license terms whenever referencing external papers, datasets, or pretrained models.
