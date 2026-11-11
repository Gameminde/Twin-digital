# Validation Report — V3.6 Premium 3D Integration

## Baseline
Source: user-provided `sbg-ops-dashboard(8).zip`.

## Scientific integrity comparison
The following source trees/files were SHA-256 compared before and after the graphics integration and are identical:

- `apps/agent/src`
- `packages/types/src`
- `packages/protocols/src`
- `apps/web/src/ship3d/sbg`
- `apps/web/src/ship3d/vessel/createTestVessel.ts`
- `apps/web/src/ship3d/vessel/createStandaloneTestVessel.ts`
- `apps/web/src/ship3d/engineering`

Historical session evidence:
- baseline files: 40
- integrated files: 40
- byte-for-byte identical: YES

## Web source changes
Modified:
- `apps/web/src/components/VesselMotionViewport.tsx`
- `apps/web/src/ship3d/scene/LightingManager.ts`
- `apps/web/src/ship3d/vessel/createHull.ts`
- `apps/web/src/ship3d/vessel/materials.ts`
- `apps/web/src/ship3d/vessel/textures.ts`
- `apps/web/src/styles.css`

Added:
- `apps/web/src/ship3d/scene/PremiumBasin.ts`
- `apps/web/src/ship3d/scene/PremiumEnvironment.ts`
- `apps/web/src/ship3d/water/PremiumBasinWater.ts`
- `apps/web/src/ship3d/water/waterShader.ts`

## Static validation performed in sandbox
- TypeScript/TSX source files parsed with TypeScript 5.8.3: 49
- syntax errors: 0
- new premium graphics modules import no telemetry/protocol/acquisition types
- Three.js runtime API availability checked against the uploaded app's cached Three 0.174 bundle:
  - `MeshPhysicalMaterial`: available
  - `WebGLCubeRenderTarget`: available
  - `PMREMGenerator`: available
  - `HalfFloatType`: available
  - `NoColorSpace`: available
  - `colorspace_fragment`: available
  - `tonemapping_fragment`: available

## Test inventory preserved
- test files present: 18
- declared tests: 128

The complete npm test/build suite was not executed in this sandbox because the uploaded archive does not contain the complete installed dependency tree and external npm installation is unavailable here. No claim of `128/128 PASS` is made by this report.

## Runtime visual rendering limitation in sandbox
A headless Chromium render was attempted, but the container has no functioning EGL/ANGLE display backend. Therefore final GPU/shader rendering must be validated on the field Windows PC.

## Required Windows gate
Run:

```powershell
npm install
npm run build
npm test
npm run dev
```

Expected regression gate: all existing 128 tests pass.

Then visually verify:
1. water visibly shows animated micro-ripples and angle-dependent reflection;
2. water remains calm, with no fake large waves;
3. underwater hull/waterline remain readable;
4. basin water stays inside basin walls;
5. measured draft moves water relationship, not hull geometry;
6. roll/pitch/yaw/heave signs remain exactly as before;
7. stable/direct view and visual zero behave exactly as before;
8. FPS remains acceptable during live acquisition.
