# PLAN DE VÉRIFICATION ET VALIDATION V2 (`PLAN_VV`)

> **Portée** : Preuve quantitative de conformité pour chaque exigence de `docs/PROJET.md`, selon `ISO/IEC/IEEE 15288:2023`, `ASME V&V 10 / VVUQ` (Niveaux 1 à 6) et les portes bloquantes **`docs/AUDIT_GATES.md` (`AG-01..AG-08`)**.
>
> **Documents associés** :
> - Spécification physique & fixtures certifiées : [`docs/SPEC_PHYSIQUE_V2.md`](SPEC_PHYSIQUE_V2.md)
> - Audit datasets CLASH, analogues & Copernicus : [`docs/AUDIT_DATASETS_V2.md`](AUDIT_DATASETS_V2.md)
> - Plan de chirurgie & architecture Option A : [`docs/ARCHITECTURE_V2.md`](ARCHITECTURE_V2.md)
>
> **Légende de provenance** : `[V]` vérifié · `[L]` source bibliographique `.books/` · `[C]` calculé/calibré sans fuite · `[F]` loi analytique / Froude · `[NV]` non vérifié / bloquant (`R-04`).

---

# PARTIE 1 — PRINCIPES & HIÉRARCHIE VVUQ V2

1. **Vérification $\ne$ Validation** (`ISO 15288`) : la vérification contrôle que `crates/physics`, `crates/domain`, `crates/scene` et `crates/engine` résolvent exactement les équations de `SPEC_PHYSIQUE_V2.md` ; la validation confronte les sorties aux données physiques indépendantes (CLASH sans fuite, Djen Djen, mesures LEM).
2. **Interdiction de masquer un échec** (`AG-03`, `AG-04`, `AG-07`) : zéro `.clamp()` silencieux dans une loi physique, zéro fallback `0.0` sur un champ `Option<f64>`, et retrait définitif de `clash_residual.onnx` (`R² = -0.3193`, `b2 = +0.667414`) au profit de modèles transparents et inspectables.

| Niveau ASME V&V 10 | Activité V2 | Critère d'acceptation chiffré | Emplacement des preuves |
|---|---|---|---|
| **1 — SQA Logiciel** | Compilation sans warning, `check:timing`, `verify:provenance`, tests DTO/UI/WS, `GitNexus` | 0 erreur `tsc`/Cargo, 0 `60 fps` figé, 0 régression | `cargo test --workspace`, `npm test`, `tests/e2e/` |
| **2 — Vérification de Code** | Solutions manufacturées, invariants algébriques, tests négatifs `ErreurDomaine` | Résidus dispersion & cinématique **`< 1e-10`** (`Dean` `1.98e-15`), repro exacte fixtures `.books/` | `crates/physics/tests/*.rs` |
| **3 — Vérification de Solution** | Convergence d'ordre $N$, quadrature spectrale, conditionnement matriciel | Convergence `Dean` ($N=8..20$), erreur $m_0$ **`< 1e-4`**, garde $\det(\mathbf{M})/(\sum W_p)^2 \ge 10^{-3}$ | `crates/physics/tests/`, `crates/scene/src/jumeau.rs` |
| **4 — Calibration Sans Fuite** | Split par `Reference` (`SEED=20261112` & **158-fold LORO**), `Tp \| Hm0`, Froude `±3%` | Zéro fuite inter-essais ; calibration bassin $|\Delta H_{m0}|, |\Delta T_p| \le 3\,\%$, `RMSE < 5 mm` | `scripts/analysis/v2_*.py`, `lem-scene::jumeau` |
| **5 — Validation Physique** | Confrontation `CLASH`, `Djen Djen` (cible `9/9`), campagne multi-échelles LEM | Amélioration prouvée EurOtop/Analogue (`LORO R² = +0.4454`), critères RMAE van Rijn & bruit §4.9.3 | `crates/domain/examples/`, `AUDIT_DATASETS_V2.md` |
| **6 — Quantification UQ Totale** | Propagation `Plage`, `IC95`, `[q10, q90]`, `Option<f64>` absents, effets d'échelle | Couverture `[q10, q90]` vérifiée (`~61–71%` LORO), alerte `Re_a < 3e4` et blocage `[NV]` (`R-04`) | `lem-domain::resultat`, `export.rs`, UI Option A |

---

# PARTIE 2 — NIVEAU 2 & 3 : VÉRIFICATION NUMÉRIQUE CERTIFIÉE

## 2.1 Socle Dispersion & Airy (`V2-01` à `V2-05` — Maintenu & Durci)

Conservé et exécuté dans **`crates/physics/tests/verification_codage.rs`** (remplaçant les noms de fichiers `.test.ts` obsolètes du plan V1) :

| Test | Objet | Critère dur |
|---|---|---|
| **V2-01** | Dispersion $\omega^2 = gk\tanh(kd)$ sur 7 200+ couples ($kd \in [10^{-3}, 10^3]$) + alignement `crates/scene/src/houle.rs:649` | Résidu **`< 1e-10`** partout (alignement `houle.rs` de `1e-6·ω²` $\to$ `< 1e-10`) |
| **V2-02** | Asymptotes $kd \to \infty$ ($c = g/\omega$) et $kd \to 0$ ($c = \sqrt{gd}$) | Écart $< 0.1\,\%$ à $kd=5$, $< 2\,\%$ à $kd=0.3$ |
| **V2-03** | Conservation de débit sous crête $\int_{-d}^{\eta} u\,dz$ | Résidu $< 10^{-8}$ |
| **V2-04** | Pression hydrostatique/dynamique exacte à $z = -d$ | Écart $< 10^{-8}$ |
| **V2-05** | Ordre de convergence numérique & homogénéité de Froude | Ordre mesuré $\ge p_{\text{th}} - 0.2$ ; invariance des adimensionnels sous $L \to 2L, T \to \sqrt{2}T$ |

## 2.2 Nouvelles Matrices de Vérification V2 (`SPEC_PHYSIQUE_V2.md`, `g = 9.80665, rho_w = 1025`)

| Domaine / Module | Benchmark / Cas de contrôle | Valeurs cibles & Tolérance | Rejets `ErreurDomaine` obligatoires (`AG-03`) |
|---|---|---|---|
| **Stream Function de Dean** (`SPEC §1.4`) | **Benchmark 1A** ($d=10\text{ m}, H=4.5\text{ m}, T=10\text{ s}, N=16$) | $U_R = 38.3832$, résidu $< 10^{-10}$ (`1.98e-15`), $L_{SF} = 99.515934\text{ m}$, $\eta_c = 3.210890\text{ m}$, $u_{\text{crest}} = 3.840363\text{ m/s}$, $u_{\text{bed}} = 2.046028\text{ m/s}$, $Q = 97.293985$, $R = 148.228140$ | $H, T, d \le 0$ ; $H > H_{\max,\text{Fenton}}$ (`II-1-105`) ; avertissement dès $U_R \ge 5$ |
| **Déferlement Miche** (`SPEC §1.3`) | **Benchmark 1B** (`d=10, T=10`) | $H_{\max,\text{Miche}} = 7.760256\text{ m}$ (`< 1e-6`), test d'exclusion du piège `L0` (`8.469468 m` / `0.1684`) | $H/L > 0.142\tanh(kd)$ rejeté |
| **Transfert Large $\to$ Pied** (`SPEC §2.4`) | `Goda Ex 3.7` ($g=9.80$) & **Pipeline V2** ($d_0=50 \to d_{\text{toe}}=9\text{ m}, H_{m0}=6.2\text{ m}, T_p=12\text{ s}, \beta_0=30^\circ, s=1/30$) | `Ex 3.7`: $K_{s,\text{Shuto}} = 1.62788 \to H_{1/3} = 5.359\text{ m}$. **Pipeline**: $\beta_{\text{toe}} = 15.2887^\circ, K_r = 0.947523, H_0' = 6.358983\text{ m}, H_{\text{Shuto}} = 7.918524\text{ m}, H_{1/3,\text{Goda}} = \mathbf{6.162692\text{ m}}, H_b(c_s=11) = 7.267236\text{ m}, Q_b = 0.136628, H_{\text{tr}}\text{ (B\&G Eq 4.58)} = 4.890\text{ m}$ | Vérification explicite $c_s = 11$ (Goda 2010 CEJ) vs $15$ ; garde $h < 0.5 H_0'$ ; `H <= 0` rejeté |
| **Clapotis & Multi-Sondes `3..N`** (`SPEC §3.5`) | Clapotis oblique ($d=13, H_I=4, T=10, R=0.8, \beta=25^\circ$) + Signal synthétique ($f=0.1\text{ Hz}, R=0.6$) | Paroi $|u_y| = 1.088008\text{ m/s}$, 1er nœud $28.4169\text{ m}$ $|u_{\text{bed}}| = 2.336370\text{ m/s}$ ; 3 sondes `[0, 8.5, 21]` (`det=6.5631`) et 4 sondes (`det=14.1402`) $\implies R = 0.600000$ (`< 1e-10`) | 2 sondes singulières `[0, L/2]` $\implies \det = 0$ $\to$ `ErreurDomaine` ; $\det(\mathbf{M})/(\sum W_p)^2 < 10^{-3}$ |
| **EurOtop Oblique** (`SPEC §3.2, 3.5`) | Branches `Eq 5.29`, `Eq 6.9`, `Eq 5.31`, `Eqs 7.18–7.19` | Enrochements/blocs $\beta=60^\circ \implies \gamma_\beta = 0.6220$ (`Eq 6.9`, jamais `0.8020` de `5.29`) ; impulsif $k_{15^\circ} = 0.737018, k_{30^\circ} = 0.567954$ (`max{}`) | Non-double-comptage $\gamma_b$ sur `cotaincl` ; $|\beta| > 110^\circ \implies q=0$ |
| **Caissons & Blocs Béton** (`SPEC §4.4`) | `Goda Ex 4.1 & 4.3` + Cas Pulsant/Impulsif + Tanimoto `60°` + Antifer Djen Djen | `Ex 4.1`: $P=927.26\text{ kN/m}, U=489.34\text{ kN/m}$ ; `Ex 4.3`: $\alpha_I = 0.320415$ (`delta1 = 20 delta11`) ; Impulsif $\alpha_I=1.56099, P=1931.83\text{ kN/m}$ ; Tanimoto $M_{50}(60^\circ)=2.783\text{ t}$ (vs `0.405 t` à `0°`) ; Antifer `Hudson KD=8` $D_n=1.9229\text{ m}$, `VdM 5.152` $D_n=2.3921\text{ m}$ | Séparation stricte enrochement vs blocs béton ; $SF_{\text{slide}} < 1.2$ ou $SF_{\text{overturn}} < 1.2 \implies$ verdict rupture |
| **Morison, Affouillement & Shields** (`SPEC §5.3`) | Haut-$Re$ `Eq VI-5-307` + Pieux `267–269` + Tronc `253–255` + Shields–Swart | $Re=5.726\times 10^6 \implies f_D=6640.93, f_I=10753.00\text{ N/m}$ ; Pieux $KC=30$: $S/D = 0.66722 / 0.49597 / 0.80261$ ; Xie $1.9054\text{ m}$, H&F $0.5897\text{ m}$ ; Shields $\theta_{\text{cr}}=0.05200$, $\theta_w = 1.4828$ (mur) / $5.6133$ (nœud) | Blocage `D/L >= 0.2` (`morison.rs:476`, sans `[NV]`) ; seuils $KC < 6 / 11 / 3$ ; mention `[NV]` si loi courant+houle non tabulée dans `.books/` |

---

# PARTIE 3 — MATRICE EXIGENCES $\leftrightarrow$ PREUVES (`PROJET.md`)

## 3.1 Exigences Fonctionnelles (`F-01` à `F-12`)

| ID | Niveau VVUQ | Méthode de preuve | Cible / Fichier réel |
|---|---|---|---|
| **F-01** | 2+3 | `V2-01..05` + `Benchmark 1A` (Dean SF + Airy) | `crates/physics/tests/verification_codage.rs`, `cinematique.rs` |
| **F-02** | 2 | Régimes $U_R$, Fenton–McKee `II-1-104`, rejets Miche/Fenton `ErreurDomaine` | `crates/physics/src/houle.rs`, `verification_documentaire.rs` |
| **F-03** | 2+5 | Exemples EurOtop + benchmark `8 864` lignes CLASH (`unified_ch5_ch7_clean`) | `crates/physics/src/eurotop.rs`, `verification_croisee.rs`, `v2_clash_audit_and_analogue.py` |
| **F-04** | 2+5 | `CEM VI-5-307`, cas Sarpkaya `k/D`, blocage diffraction `D/L >= 0.2` | `crates/physics/src/morison.rs`, `verification_croisee.rs` |
| **F-05** | 2+5 | `Van der Meer`, `Hudson Table 5.34`, `Eq 5.152` corrigée, cas blocs/enrochement | `crates/physics/src/stabilite.rs`, `verification_croisee.rs` |
| **F-06** | 5+6 | Synthèse multi-ouvrages `Cas` (`Protection`, `Caisson`, `Pieu`, `Barrage`) + Djen Djen `9/9` | `crates/domain/src/calcul.rs`, `crates/domain/examples/confrontation_djen.rs`, `crates/engine/tests/integration.rs` |
| **F-07** | 1+2 | Lecteur NetCDF `MEDWAM3i` (`bouismail_2024_01.nc` parité `0.0`), blocage `larhat [NV]` (`0/20` pts mer) | `crates/engine/src/netcdf.rs`, `tests/integration.rs`, `v2_metocean_audit.py` |
| **F-08** | 4+5 | Réconciliation `< 1e-6 m` `extremes_results.json` (`bouismail = 6.269 m`, etc.) + tables `Tp \| Hm0` & secteurs `VMDR` | `crates/domain/src/donnees.rs`, `crates/engine/src/dto.rs`, `AUDIT_DATASETS_V2.md §4` |
| **F-09** | 2 | Repro `Goda Ex 3.7` & fixture pipeline large $\to$ pied | Nouveau `crates/physics/src/propagation.rs` + tests unitaires |
| **F-10** | 2+3+5 | Décomposition `3..N` sondes `Zelt & Skjelbreia`, conditionnement `det(M)`, attaque oblique $\beta$ + scène Option A | `crates/scene/src/{bassin,jumeau}.rs`, `apps/web/src/twin3d/` + `tests/e2e/` |
| **F-11** | 2+5 | `Goda Ex 4.1/4.3`, cas pulsant/impulsif (`SF >= 1.2`), berme Tanimoto `Eq 5.189` / `Box 5.22` | `crates/physics/src/caisson.rs` (ou `stabilite.rs`), `crates/domain` |
| **F-12** | 4+5 | Reproduction exacte `v2_clash_audit_and_analogue.py` (`k10/k15`, `SEED=20261112` + 158-fold LORO, enveloppe `d_mean`) | `crates/physics` / `crates/domain`, `validation_clash.rs`, `ClashAnalogueVerdictDto` |

## 3.2 Exigences de Fiabilité, Non-Fonctionnelles & Périmètre (`R`, `N`, `P`)

| ID | Exigence | Méthode de preuve & Critère | Emplacement réel |
|---|---|---|---|
| **R-01** | Aucune donnée manquante $\to$ `0` (`Option<f64>`) | Tests injectant `None`/`null`, `larhat [NV]`, serveur hors-ligne UI (zéro calcul client fallback) | `crates/domain/src/donnees.rs`, `apps/web/src/lib/lemEngineClient.ts` |
| **R-02** | Provenance `[V]/[L]/[C]/[F]/[NV]` obligatoire | Vérification typée `Provenance` + script `verify:provenance` | `crates/domain/src/provenance.rs`, `cad/check_provenance.py` |
| **R-03** | Biais & effets d'échelle affichés | Présence des biais bassin (`Re_a`, capillarité), biais EurOtop oblique et quartiles `[q10, q90]` dans UI/export | `crates/domain/src/{biais,resultat}.rs`, `crates/scene/src/jumeau.rs` |
| **R-04** | Export bloqué sur `[NV]` | `est_presentable() == false` refuse export certifié (incl. `OutOfDomain d_mean > 6.5771` ou `larhat [NV]`) | `crates/domain/src/export.rs`, `POST /api/study/export` |
| **R-05** | Traçabilité complète des entrées | Chaque `Resultat` / `ClashAnalogueVerdictDto` liste ses entrées, `Reference`, `reference_citation`, et équation | `crates/domain/src/resultat.rs`, `crates/engine/src/dto.rs` |
| **N-01..N-06** | Hors-ligne, `< 50 ms` Rust / `< 2 s` UI, FR, WebGL2 adaptatif (`check:timing`), socle commun `Cas` | Chronométrage intégration, audit chaînes Option A, `npm run check:timing`, tests `Cas` 5 structures | `crates/engine/tests/integration.rs`, `apps/web/src/`, `package.json` |
| **P-01..P-06** | Port, Affouillement (`P-02`), Barrage (`P-03`), Tiroir Ekinox (`P-05`), Protection côtière (`P-06`) | Tests dédiés par structure dans `lem-physics`/`lem-domain`/`lem-engine` + E2E Option A + tiroir optionnel `sessions/` | `crates/physics/src/{barrage,morison,stabilite}.rs`, `apps/agent/`, `tests/e2e/` |

---

# PARTIE 4 — NIVEAUX 4, 5 & 6 : CALIBRATION, VALIDATION & UQ

## 4.1 Métriques figées (`REFERENCE.md §12`)

Les métriques restent inchangées et calculées en espace physique et $\log_{10}$ (pour les débits de franchissement $q$) :

```
Biais (dec ou SI)  = (1/N) Σ (Y - X)
RMSE               = √[(1/N) Σ (Y - X)²]        (jamais sans le biais !)
Scatter Index SI   = RMSE / X̄
R² (log10 ou lin)  = 1 - Σ(Y - X)² / Σ(X - X̄)²
Facteur médian     = median(10^(Y - X))  et  Within x2 / x5
Couverture IC      = fraction de X dans [q10, q90] (ou IC95)
RMAE (houle)       = |Y - X| / |X - X_ref|       (Grille van Rijn : <0.05 Exc, 0.05-0.1 Bon, 0.1-0.2 Rais, 0.2-0.3 Pauvre, >0.3 Mauvais)
```

## 4.2 Vérité de Base CLASH (`AUDIT_DATASETS_V2 §2–3`) — Zéro Fuite

Toute validation sur `data/clash/clash_clean.csv` (`8 864` essais, `158` `Reference` IDs, dont `8 195` `WF > 0` et `1 062` obliques $\beta > 0^\circ$) doit respecter **un découpage strict par `Reference`** (jamais par ligne) :

| Modèle / Méthode | Jeu / Protocole | `R² (log10)` | `RMSE` | `Bias` | `Within x2` | `Cov [q10..q90]` / Statut |
|---|---|---:|---:|---:|---:|---|
| ~~`clash_residual.onnx`~~ *(retiré V2)* | `SEED=20261112` (`n=2 376`) | `-0.3193` | `1.3511` | `+0.5145` | `20.03%` | **Rejeté (`b2 = +0.667414`)** — remplacé en Vague 2 |
| `EurOtop 2018` (`unified_ch5_ch7_clean`) | Tout propre (`n=8 864`) | `+0.0823` | `1.1162` | `+0.1143` | `34.4%` | Référence analytique (`smooth +0.3690`, `oblique_rubble -1.3454` = biais `11.25x`) |
| `Analogue CLASH` (`k10_gauss_wfpool`) | 158-fold **LORO** (`n=8 864`) | **`+0.4370`** | `0.8742` | `+0.1262` | `35.1%` | **`61.5%`** (`oblique_b>0: +0.1899, cov 70.9%`, `rubble +0.2245`, `vertical +0.3419`) |
| `Analogue CLASH` (`k15_gauss_wfpool`) | 158-fold **LORO** (`n=8 864`) | **`+0.4454`** | `0.8677` | `+0.1414` | `35.7%` | **`64.1%`** (généralisation maximale sans poids appris) |

**Seuils d'enveloppe obligatoires sur `d_mean = mean(d_1..10)` (`allpool`)** :
- `InDomain` : `d_mean <= 3.5142` (`[V]`) ;
- `Marginal` : `3.5142 < d_mean <= 4.2723` (`[V]` + avertissement élargi) ;
- `Extrapolated` : `4.2723 < d_mean <= 6.5771` (`[C]` + prudence forte) ;
- `OutOfDomain` : `d_mean > 6.5771` $\implies$ **suppression du point d'estimation analogue (`[NV]`)**, repli transparent vers bornes EurOtop + blocage `R-04`.

## 4.3 Campagne de Validation Djen Djen (`4/9` $\to$ `9/9` ciblé) & Bassin LEM

1. **Djen Djen (résolution des écarts documentés dans `CONFRONTATION_DJEN_DJEN.md` & `SPEC_PHYSIQUE_V2`)** :
   - Re-tester les 9 essais historiques avec le pipeline V2 complet : propagation large $\to$ pied + clapotis oblique sur la berme `-13 m/ZH` (`Eq 3.28` + `Shields theta_w`) + séparation correcte **blocs Antifer** (`Hudson Table 5.34 KD=7/8`, `VdM Eq 5.152` corrigée, `gf = 0.50`, `Eq 6.9` obliquité `0.0063`) vs enrochement + stabilité caisson `Goda–Takahashi`.
   - Critère V2 : explication mécaniste et reproduction cohérente de la tenue/ruine sur les **9 configurations** (zéro ajustement ad hoc par essai).
2. **Protocole Bassin LEM & Série d'Échelles** :
   - Étalonnage bassin (`calibrer_jumeau`) : $|\Delta H_{m0}| \le 3\,\%$, $|\Delta T_p| \le 3\,\%$, `RMSE(η) < 5 mm` modèle, singularité sonde vérifiée sur `PlanCapteurs`.
   - Répétabilité & bruit minimal irréductible (`EurOtop §4.9.3`) : $\sigma' \approx 3\,\%$ (houle), $10\text{–}13\,\%$ (canal), jusqu'à $20\,\%$ (nombre de vagues / position bac) — aucune validation ne prétend battre le bruit expérimental intrinsèque.
   - **Série multi-échelles** : tout essai de validation physique au LEM compare $\ge 3$ facteurs d'échelle $\lambda$, en surveillant $Re_a \ge 3\times 10^4$, $T_m \ge 0.35\text{ s}$, $H_{m0,m} \ge 0.02\text{ m}$ et $B/D_n \ge 25$.

## 4.4 UQ Totale (Niveau 6)

Chaque verdict Option A agrège et restitue explicitement :
1. L'incertitude des données d'entrée (`IC` Copernicus POT + variance conditionnelle `Tp | Hm0`, plus élargissement explicite si champ `Option<f64>` manquant) ;
2. L'incertitude de forme du modèle (`EurOtop` `CoV` §1.5.4 ou intervalle `[q10, q90]` des analogues CLASH pondérés) ;
3. L'incertitude d'effet d'échelle / bassin (drapeaux `BilanSimilitude` et tolérance RMAE/bruit).

---

# PARTIE 5 — CRITÈRE DE CLÔTURE D'UNE VAGUE (ALIGNMENT `AUDIT_GATES`)

Aucune vague V2–V5 n'est close sans le passage vérifié de **`docs/AUDIT_GATES.md` (`AG-01..AG-08`)** :

1. **Analyse d'impact GitNexus** (`gitnexus_impact` sur tout symbole modifié + `gitnexus_detect_changes()` avant clôture).
2. **Suite Rust complète** : `cargo test --workspace` vert (zéro nouveau `#[ignore]`, zéro régression, zéro warning introduit).
3. **Suite Web & Outillage** : `npm run typecheck`, `npm test`, `npm run check:timing`, `npm run verify:provenance` (et `npm run verify:cad-hull` / `verify:mooring-scale` si CAO/tiroir Ekinox touchés) tous verts.
4. **Tests E2E Option A** (dès Vague 4) : `tests/e2e/specs/` passés sur l'établi unifié `/` et le tiroir optionnel `?bench=ekinox`.
5. **Relecture physique croisée** par `@verifier-phys` sur les fixtures `SPEC_PHYSIQUE_V2.md` et `AUDIT_DATASETS_V2.md`, et création/mise à jour du journal `docs/ETAT.md` (absent à ce stade en Vague 1, à tenir à partir de la clôture Vague 2).
