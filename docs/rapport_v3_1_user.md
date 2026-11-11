# SBG Ops Dashboard V3.1 — Rapport de Déploiement & Corrections

> **Date** : 18 août 2026  
> **Version** : 3.1.0  
> **Statut** : ✅ Opérationnel (COM4 en auto-reconnect — USB non branché)

---

## 1. Architecture du Projet

```mermaid
graph TD
    subgraph Hardware
        SBG["SBG Ekinox-A G4A2"]
        USB["FTDI USB-RS232<br/>COM4 @ 38400 8N1"]
        ETH["Ethernet link-local<br/>169.254.92.68"]
    end

    subgraph Agent["@sbg-ops/agent (Node.js)"]
        SR["SerialReader"]
        PD["ProtocolDetector"]
        TN["TelemetryNormalizer"]
        MFE["MotionFusionEngine"]
        SE["SessionStore"]
        RE["ReplayEngine"]
        DE["DiagnosticsEngine"]
        ES["ExperimentalSetup"]
        WS["RealtimeServer<br/>:48732 HTTP+WS"]
    end

    subgraph Web["@sbg-ops/web (React + Vite)"]
        RC["RealtimeClient"]
        AS["AppShell"]
        VMV["VesselMotionViewport<br/>Three.js 3D"]
        TG["TelemetryGraphs<br/>Canvas 2D"]
        CP["ConnectionPanel"]
        DP["DiagnosticPanel"]
        ESP["ExperimentalSetupPanel"]
        RPC["ReplayControls"]
    end

    subgraph Packages
        PROTO["@sbg-ops/protocols<br/>TSS1 · NMEA · sbgECom"]
        TYPES["@sbg-ops/types<br/>Shared type definitions"]
    end

    SBG --> USB --> SR
    SBG --> ETH
    SR --> PD --> TN
    TN --> MFE --> WS
    TN --> SE
    WS --> RC --> AS
    AS --> VMV
    AS --> TG
    AS --> CP
    AS --> DP
    AS --> ESP
    AS --> RPC
    PROTO -.-> TN
    PROTO -.-> PD
    TYPES -.-> Agent
    TYPES -.-> Web
```

### Monorepo npm Workspaces

| Package | Rôle |
|---|---|
| [`apps/agent`](file:///c:/Users/youcefcheriet/D/sbg-ops-dashboard/apps/agent) | Backend Node.js — lecture série, parsing, WebSocket, sessions, diagnostics |
| [`apps/web`](file:///c:/Users/youcefcheriet/D/sbg-ops-dashboard/apps/web) | Frontend React — dashboard 3D, graphes, panneaux de contrôle |
| [`packages/protocols`](file:///c:/Users/youcefcheriet/D/sbg-ops-dashboard/packages/protocols) | Parseurs TSS1, NMEA ($PRDID, $PASHR, $HEHDT), sbgECom binaire |
| [`packages/types`](file:///c:/Users/youcefcheriet/D/sbg-ops-dashboard/packages/types) | Types TypeScript partagés (AttitudeSample, ConnectionState, etc.) |

### Flux de données

```
RS232 bytes → SerialReader → ProtocolDetector (TSS1/NMEA/sbgECom)
    → TelemetryNormalizer (line buffer + parse + yaw fusion)
    → AttitudeSample → MotionFusionEngine (6-DOF, monitoring point)
    → RealtimeServer (WS broadcast) → Browser
    → VesselMotionViewport (Three.js, SBG→Three.js coord adapter)
    → TelemetryGraphs (Canvas 2D time series)
```

### Système de coordonnées

| Repère | Convention |
|---|---|
| SBG body | +X avant, +Y tribord, +Z bas |
| Three.js | +X avant, +Y haut, +Z tribord |
| Conversion | Rotation Rx(+π/2) via [`SbgOrientationAdapter`](file:///c:/Users/youcefcheriet/D/sbg-ops-dashboard/apps/web/src/ship3d/sbg/SbgOrientationAdapter.ts) |
| Heave TSS1 | +UP (natif) → inversé en +DOWN (convention SBG) |

---

## 2. Fonctionnalités V3.1

| Feature | Description |
|---|---|
| **Model & Basin Setup** | Panneau de configuration : masse modèle, tirant d'eau, niveau d'eau, datum bassin, positions CG/SBG, point de monitoring, ratio d'échelle |
| **SBG Monitoring Mode** | Gating `Bare IMU` / monitoring point / `Not confirmed` |
| **sbgECom binaire** | Support `UTC_TIME (02)`, `SHIP_MOTION`, `EKF_EULER` |
| **Motion Fusion Engine** | 6-DOF avec heave au monitoring point |
| **Sessions NDJSON** | Stockage append-only dans `apps/agent/sessions/` |
| **Setup persisté** | `experimental-setup.json` sauvegardé automatiquement |
| **Replay/Recording** | Guards de mutual exclusion |
| **Auto-reconnect série** | Backoff exponentiel (3s → 6s → 10s max) |
| **Modèle 3D porte-conteneurs** | Intégré directement (pas de fichier externe) |
| **Vue 3D scientifique** | CG marker, SBG marker, waterline, axes de référence, plans de référence |

---

## 3. Corrections Effectuées (Session Actuelle)

### 3.1 — Fix TypeScript `Uint8Array` (TS 5.7+ compatibilité)

**Fichier** : [`normalizer.ts`](file:///c:/Users/youcefcheriet/D/sbg-ops-dashboard/apps/agent/src/telemetry/normalizer.ts)  
**Ligne** : 96

**Problème** : TypeScript 5.7+ a rendu `Uint8Array` générique sur le type de buffer. `slice()` retourne `Uint8Array<ArrayBufferLike>` mais le champ `binaryBuffer` attend `Uint8Array<ArrayBuffer>`, causant une erreur de compilation.

```diff
- this.binaryBuffer = extraction.remainder.length > 8192 ? extraction.remainder.slice(-8192) : extraction.remainder;
+ this.binaryBuffer = new Uint8Array(extraction.remainder.length > 8192 ? extraction.remainder.slice(-8192) : extraction.remainder);
```

**Impact** : Build agent bloqué → résolu.

---

### 3.2 — Fix IEEE-754 négatif zéro dans la conversion heave

**Fichier** : [`tss1.ts`](file:///c:/Users/youcefcheriet/D/sbg-ops-dashboard/packages/protocols/src/tss1.ts)  
**Ligne** : 106

**Problème** : L'inversion `heaveM: -parsed.heaveM` produit `-0` quand le heave brut est `0`. `-0 === 0` en JavaScript, mais `toEqual` (deep equality) les distingue, causant un échec de test.

```diff
- heaveM: -parsed.heaveM,
+ heaveM: -parsed.heaveM || 0,
```

**Impact** : 1 test en échec (tss1ToAttitudeSample) → résolu. L'expression `(-0 || 0)` retourne `0`, tout autre nombre non-nul est inchangé par `||`.

---

### 3.3 — Extraction et Organisation du Projet

**Problème** : Le ZIP V3.1 contenait un sous-dossier `sbg-ops-dashboard-FINAL-V3.1/` avec le projet complet. L'extraction initiale via `xcopy` avait échoué partiellement — les dossiers `packages/` et `scripts/` n'avaient pas été copiés à cause de chemins trop longs dans `node_modules/`.

**Solution** :
1. Ré-extraction propre via `Expand-Archive` dans un dossier temporaire
2. Copie du contenu V3.1 à la racine du projet
3. Suppression de tous les artefacts temporaires (`_zip_extract/`, `_temp_extract/`, `suprimer/`, ZIP)
4. Fresh `npm install` (244 packages, 0 vulnérabilités)

---

## 4. Résultats de Validation

### Build

| Workspace | Statut |
|---|---|
| `@sbg-ops/agent` (tsc -b) | ✅ 0 erreurs |
| `@sbg-ops/web` (tsc + vite build) | ✅ 14.08s, 1843 modules |
| `@sbg-ops/protocols` (tsc -b) | ✅ 0 erreurs |
| `@sbg-ops/types` (tsc -b) | ✅ 0 erreurs |

### Tests (Vitest v3.2.7)

| Suite | Tests | Statut |
|---|---|---|
| `tss1.test.ts` | 18 | ✅ |
| `nmea.test.ts` | 12 | ✅ |
| `sbgEcomFrame.test.ts` | 8 | ✅ |
| `sbgEcomLogs.test.ts` | 7 | ✅ |
| `normalizer.test.ts` | 8 | ✅ |
| `realtimeServer.test.ts` | 3 | ✅ |
| `replayEngine.test.ts` | 5 | ✅ |
| `sessionStore.test.ts` | 5 | ✅ |
| `experimentalSetup.test.ts` | 6 | ✅ |
| `motionFusionEngine.test.ts` | 4 | ✅ |
| `diagnosticsEngine.test.ts` | 3 | ✅ |
| `protocolDetector.test.ts` | 2 | ✅ |
| `realtimeClient.test.ts` | 8 | ✅ |
| `units.test.ts` | 15 | ✅ |
| **Total** | **104** | **✅ 104/104** |

### Runtime

| Service | Endpoint | Statut |
|---|---|---|
| Agent backend | `localhost:48732` | ✅ Running |
| Vite dev server | `localhost:5173` | ✅ Running |
| WebSocket | `ws://localhost:48732` | ✅ Broadcasting |
| COM4 (SBG) | Auto-reconnect | ⚠️ USB non branché |

---

## 5. Structure Finale du Projet

```
sbg-ops-dashboard/
├── apps/
│   ├── agent/              # Backend Node.js
│   │   ├── src/
│   │   │   ├── config/     # defaultConfig.ts
│   │   │   ├── diagnostics/# diagnosticsEngine, sbgCenterCompatibility
│   │   │   ├── ethernet/   # ekinoxHttpClient, windowsNetworkDiagnostics
│   │   │   ├── serial/     # serialReader, portScanner, protocolDetector
│   │   │   ├── telemetry/  # normalizer, sessionStore, replayEngine,
│   │   │   │               # experimentalSetup, motionFusionEngine
│   │   │   ├── ws/         # realtimeServer, clientMessageValidation
│   │   │   └── index.ts    # Entry point
│   │   ├── tests/          # 8 test suites
│   │   ├── dist/           # Compiled JS (gitignored)
│   │   └── sessions/       # Session recordings (gitignored)
│   └── web/                # Frontend React
│       └── src/
│           ├── components/  # AppShell, ConnectionPanel, DiagnosticPanel,
│           │                # ExperimentalSetupPanel, ReplayControls,
│           │                # TelemetryGraphs, VesselMotionViewport, ...
│           ├── lib/         # realtimeClient, units
│           └── ship3d/      # 3D vessel model, SBG adapter, engineering markers
├── packages/
│   ├── protocols/          # TSS1, NMEA, sbgECom parsers + tests
│   └── types/              # Shared TypeScript types
├── docs/                   # Documentation
├── scripts/                # Utility scripts
├── package.json            # Root workspace config
├── tsconfig.json           # Root TS config
├── tsconfig.base.json      # Shared TS settings
└── .gitignore              # Clean exclusions
```

---

## 6. Notes Opérationnelles

> [!TIP]
> **Lancer l'app** : `npm run dev` depuis la racine du projet. Ouvre [http://localhost:5173](http://localhost:5173) dans le navigateur.

> [!IMPORTANT]
> **Connexion SBG** : Brancher l'adaptateur USB-RS232 FTDI sur COM4. L'agent se reconnecte automatiquement avec backoff exponentiel.

> [!NOTE]
> **Sessions** : Les enregistrements sont stockés dans `apps/agent/sessions/` au format NDJSON. Le setup expérimental est persisté dans `experimental-setup.json`.
