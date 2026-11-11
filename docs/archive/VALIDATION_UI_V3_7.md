# UI V3.7 Validation Notes

## Changed production source files
- `apps/web/src/components/AppShell.tsx`
- `apps/web/src/components/TelemetryGraphs.tsx`
- `apps/web/src/styles.css`

## Static validation completed
- TypeScript parser/transpile syntax check on both changed TSX files: **0 syntax errors**.
- CSS brace balance: **PASS**.
- Diff audit: production changes are limited to the three frontend files above.
- Core SBG orientation/motion files remain unchanged.
- Agent and protocol source remain unchanged.

## Full build/test limitation in this sandbox
The uploaded ZIP contains only a partial `node_modules` cache. A full `npm run build` cannot resolve React/Three/type packages here. `npm ci --offline` also cannot complete because the required package tarballs are not present in the npm cache.

Therefore this release does **not** claim a new full npm build/test pass in the sandbox.

## Local acceptance gate
Run from the project root on the validated Windows workstation:

```powershell
npm install
npm run build
npm test
npm run dev
```

Then visually verify at 1366x768 and at the normal field-monitor resolution:
1. Live page shows header + 3D + graphs + bottom summaries without page scrolling.
2. Right rail normally fits without scrolling when preflight is ready.
3. Start/Stop recording remain immediately visible.
4. Signals resize handle still changes only graph height.
5. Signal Focus / Expand 3D / Fullscreen still behave independently.
6. I/O & Setup, Diagnostics and Sessions remain readable in the new light theme.
7. Canvas graph data and values are unchanged; only rendering colors changed.
