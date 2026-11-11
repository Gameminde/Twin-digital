# SBG Ops Dashboard — Premium 3D Visual Integration V3.6

## Scope
This release integrates selected rendering ideas from the isolated maritime graphics donor module into the existing SBG Ops Dashboard while preserving the validated scientific motion/acquisition stack.

## Explicitly preserved
- `apps/agent/src` unchanged.
- `packages/types/src` unchanged.
- `packages/protocols/src` unchanged.
- `apps/web/src/ship3d/sbg` unchanged.
- `createTestVessel.ts` and `createStandaloneTestVessel.ts` unchanged.
- Existing CG/SBG/reference layer logic unchanged.
- Existing measured-draft rule preserved: measured draft moves the water relationship; it does not deform/rebuild the hull.
- Existing visual-zero logic remains visualization-only.
- Timestamp, recording, replay, raw evidence and session behavior unchanged by this graphics patch.

## Accepted from donor concept, then adapted
### Premium basin water
- Custom Three.js `ShaderMaterial`.
- Four procedural micro-surface layers plus restrained directional ripples.
- Schlick Fresnel with water F0 derived from IOR ≈ 1.333.
- Environment cubemap reflection.
- Reduced-resolution planar reflection.
- Subtle visual vertex displacement only (about millimetre-scale for the 4 m model).
- Angle-dependent transparency so the underwater hull/waterline can remain readable.

### Reflection correction
The donor multiplied `mesh.matrixWorld` into a texture matrix that was later applied to an already-world-space position. That double-transform risk has been removed. The reflection texture matrix is now:

`bias × projection × reflectedView`

because the shader input is already `vWorldPosition`.

### Basin
- Water dimensions are constrained to the inside of the basin.
- The engineering grid/detail is moved to the basin floor rather than drawn across the free surface.
- `experimentalSetup.waterDepthM`, when available, controls visual floor depth.
- If no physical water depth is supplied, a visual fallback is used only for scene context; the UI still reports the setup value as NOT SET.

### Environment and lighting
- Offline procedural reflection environment generated with a cube camera + PMREM.
- No downloadable HDR/PNG assets required.
- Controlled cool laboratory lighting with key/fill/rim/low-hull fill.
- 2048 shadow map on the primary light.

### Vessel appearance
The existing higher-resolution procedural ship remains in use. Only its visual surface treatment is upgraded:
- hull palette refined to dark marine navy / graphite boot top / oxide antifouling red;
- hull vertex colours remain authoritative, avoiding donor red×red multiplication;
- procedural paint roughness;
- textured deck with restrained surface grain;
- upgraded off-white superstructure;
- better glass response;
- steel and bronze response;
- improved muted container palette and procedural corrugation/roughness.

## Rejected donor parts
- Donor `PremiumVesselViewport` motion mapping: incompatible with the validated SBG→Three.js convention.
- Donor hull replacement: lower transverse resolution and unnecessary risk.
- Donor `setWaterline()` hull rebuild: physically incorrect for measured draft.
- Donor CG/SBG/monitoring positions: invented defaults are not admissible scientific metadata.
- Donor dashboard/demo UI: not used.

## Runtime quality
The live 3D viewport uses the HIGH visual profile:
- procedural environment cubemap: 256 px;
- water mesh: high subdivision profile;
- planar reflection: 512×512;
- planar reflection refreshed every third display frame;
- water shader animation still updates every display frame;
- renderer pixel ratio remains capped at 1.5.

This affects rendering only. It does not alter scientific sample rate, recorded files, or motion values.
