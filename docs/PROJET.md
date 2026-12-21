# PLAN DE GESTION DE PROJET V2 — SBG Ops / LEM

> Plan historique V2. Voir désormais le [cahier des charges](CAHIER_DES_CHARGES.md) et le [pilotage courant](PILOTAGE.md).

> **Statut** : Référentiel projet **V2 (28/11/2026)** — Remplace le constat de démarrage du 11–13/11/2026 en intégrant :
> 1. Le déverrouillage de la bibliothèque **`.books/`** et la spécification physique certifiée **`docs/SPEC_PHYSIQUE_V2.md`** ;
> 2. L'audit forensique des jeux **CLASH**, **ONNX vs analogues empiriques**, et **31 fichiers Copernicus `.nc`** dans **`docs/AUDIT_DATASETS_V2.md`** ;
> 3. La chirurgie logicielle et l'**Établi d'Étude Option A** (`docs/ARCHITECTURE_V2.md`) ;
> 4. Les portes d'audit obligatoires par étape **`docs/AUDIT_GATES.md` (`AG-01..AG-08`)**.
>
> | Cadre | Ce qu'il apporte | Référence |
> | --- | --- | --- |
> | **ISO/IEC/IEEE 15288:2023** | Cycle de vie système : Vérification vs Validation distincts | `iso.org/standard/81702.html` |
> | **ASME V&V 10 / VVUQ** | Hiérarchie à 6 niveaux (SQA $\to$ Solution $\to$ Validation $\to$ UQ) | `asme.org/.../verification-validation-uncertainty` |
> | **ISO 23247-2:2021** | Architecture de jumeau numérique | `iso.org/standard/78743.html` |
> | **Williams et al. 2017** | Séparation calibration / validation & bonnes pratiques côtières | DOI `10.1155/2017/5251902` |
>
> **Convention de provenance (`crates/domain/src/provenance.rs`)** :
> `[V]` vérifié · `[L]` lu dans un ouvrage primaire · `[C]` calculé / calibré · `[F]` loi analytique / Froude · `[NV]` non vérifié (bloquant à l'export `R-04`).

---

# PARTIE 0 — Bilan de Transition V1 $\to$ V2 (État au 28/11/2026)

Le projet n'est plus à l'étape de démarrage sans spécification : un socle Rust solide (`crates/physics`, `crates/domain`, `crates/scene`, `crates/engine`), une suite WebGL2/Three.js (`apps/web`), une chaîne CAO GLB (`cad/*.py`) et un agent d'acquisition Ekinox (`apps/agent` + **24 sessions réelles** dans `apps/agent/sessions/`) existent.

En revanche, l'audit Vague 1 (28/11/2026) a mis au jour quatre écarts structurels que le **Plan V2** résout :

1. **Dispersion des interfaces** : deux UI Rust `egui` (`crates/app` et `crates/scene --features gui`) doublonnent l'application Web (`apps/web`), elle-même éclatée entre bassin, navire porte-conteneurs (`?view=ekinox`) et page autonome (`validation.html`). **Décision V2** : un **établi web unique Option A** à bassin fixe + tiroir optionnel Ekinox, alimenté par une unique source de vérité Rust.
2. **Contournement du domaine par le serveur** : `crates/engine/src/routes.rs` n'expose encore ni `lem_domain::cas::Cas`, ni `hudson`, `morison`, `barrage`, `export`, ni le plan de sondes dynamique `3..N` ou l'obliquité $\beta$.
3. **Lacunes physiques V1 identifiées dans `.books/`** : absence de Stream Function de Dean, d'un transfert large $\to$ pied d'ouvrage (`Snell`, `Shuto`, `Goda 2010 CEJ`, `Battjes-Janssen`, `Battjes-Groenendijk`), des caissons Goda–Takahashi / Tanimoto oblique, du facteur $\gamma_\beta$ carapace (`Eq 6.9`), des blocs béton (`Antifer`, `Accropode`), de `Morison` haut-$Re$/rugueux Sarpkaya et de l'affouillement `Sumer & Fredsøe` — causes directes du score **4/9** sur Djen Djen.
4. **Impasse du modèle neuronal `clash_residual.onnx` & lacune `larhat`** : `clash_residual.onnx` (`b2 = +0.667414`) obtient `R² = -0.3193` hors-échantillon par `Reference` ; et les fichiers `larhat_*.nc` pointent à terre (`0/20` points mer) suite à une erreur de latitude dans `_dl_waves_2sites.ps1`. **Décision V2** : retrait d'`ONNX`/`tract-onnx` au profit d'EurOtop 2018 Ch.5/Ch.7 + **Appariement d'analogues empiriques CLASH** (`LORO R² = +0.4454` pour `k15`), et verrou `[NV]` strict sur `larhat` jusqu'au re-téléchargement corrigé.

---

# PARTIE 1 — SÉQUENCE DE DÉVELOPPEMENT V2 (VAGUES 1 À 5)

En cohérence avec `ISO/IEC/IEEE 15288:2023` et `docs/ARCHITECTURE_V2.md` §3 :

```
VAGUE 1  SPEC & CHIRURGIE     → AUDIT_GATES, ARCHITECTURE_V2, SPEC_PHYSIQUE_V2, AUDIT_DATASETS_V2, PROJET, PLAN_VV [ACCOMPLI]
VAGUE 2  PURGE & SOCLE RUST   → Retrait ONNX/dead-code + implémentation SPEC_PHYSIQUE_V2 + analogues CLASH dans physics/domain
VAGUE 3  BASSIN & ENGINE V2   → PlanCapteurs 3..N (Zelt-Skjelbreia), obliquité β, exposition complète Cas/Export dans lem-engine
VAGUE 4  ÉTABLI WEB OPTION A  → Unification apps/web sur bassin LEM fixe + N sondes + tiroir Ekinox optionnel + CAD/E2E
VAGUE 5  RETRAIT EGUI & V&V   → Parité vérifiée -> archivage/retrait lem-app, campagne VVUQ Niveaux 2–6, réindexation GitNexus
```

La séparation normative `ISO 15288` entre **Vérification** (*le code implémente exactement `SPEC_PHYSIQUE_V2` et les portes `AG-01..AG-08`*) et **Validation** (*le modèle confronté à CLASH, Djen Djen et au bassin LEM reproduit la réalité dans sa marge d'incertitude*) gouverne chaque fin de vague.

---

# PARTIE 2 — ÉTAT DES LIVRABLES `.books/` & HIÉRARCHIE VVUQ

## 2.1 Couverture réelle de la bibliothèque `.books/` (Audit `SPEC_PHYSIQUE_V2 §0.1`)

| Répertoire `.books/` | État sur disque | Apport V2 certifié |
|---|---|---|
| `01_Goda_Random_Seas_and_Design_of_Maritime_Structures` | 2nd éd. (2000) + `Goda_2010_CEJ_52-1.pdf` (3rd éd. 2010 absente) | Shoaling Shuto `3.17–3.21`, surf `3.25–3.26`, révision `c_s = 15 -> 11`, caisson `4.2–4.21`, 2-sondes `10.106–116` |
| `02_CIRIA_C683_The_Rock_Manual` | Complet (`Ch. 01..10`, éd. 2007) | `B&G Box 4.4`, réfraction `4.94–4.97`, blocs béton `Eqs 5.150–162 / Tables 5.33–35`, berme Tanimoto `5.189` / Madrigal `5.190` |
| `03_Sarpkaya_Wave_Forces_on_Offshore_Structures_2010` | Complet (Cambridge 2010) | `§3.9` paramètres $KC, Re, \beta_S, Re_k$, crise inertielle / rugosité en complément des abaques `CEM VI-5` |
| `04_Sarpkaya_Isaacson_1981` | **Absent** sur disque | Compensé par `03_Sarpkaya_2010` + `CEM VI-5 pp.VI-5-301..308` |
| `05_PROVERBS` | PDF principal = TOC 11 p. uniquement ; compléments complets (`SR443`, `SR465`, `Takahashi_2002`, `Burcharth`, `PIANC_WG28`) | Extension impulsive de Takahashi (`delta1 = 20 delta11`), rotation `-15°`, effet longueur caisson `Battjes 1982` / mise en garde `Franco` |
| `06_Sumer_Fredsoe` | **Tome 2002 absent** ; compensé par `CEM VI-5`, `CEM III-6`, `DTU_Pipeline_Seabed_Interaction.pdf`, `Deltares_Handbook` | Affouillement pieux (`267–269`), conduites (`272–274`, `DTU Eq 7`), musoir/digue (`253–263`), critère Shields–Swart |
| `07_USACE_Coastal_Engineering_Manual` | Complet (`Parts II, III, VI`) | Stream Function `II-1-99..113`, Miche `II-1-72`, Fenton `II-1-104..105`, diffraction `II-7`, `Battjes-Janssen II-4`, `Morison VI-5-307` |
| `08_Ouvrages_de_reference_complementaires` | `EurOtop_2018.pdf` complet (320 p., décalage PDF `+16` vs manuel) | Obliquité $\gamma_\beta$ lisse `5.28–5.31`, carapace **`6.9` (`0.0063`)**, vertical impulsif `max{}` `7.18–7.19`, `Table 6.2` blocs |

## 2.2 Hiérarchie ASME V&V 10 — Cible V2 (Niveaux 1 à 6)

| Niveau | Nom | État fin V1 | Cible V2 (`docs/PLAN_VV.md`) |
|---|---|---|---|
| **1** | SQA logiciel | Actif (suites Rust/Vitest/E2E) | Maintenu + zéro régression + `check:timing` + `verify:provenance` + `GitNexus` |
| **2** | Vérification de code | Partiel (`verification_codage.rs` Airy/V2-01..05) | Résidus `< 1e-10` sur Dean SF (`Benchmark 1A`), Miche `II-1-72`, Snell/Shuto/Goda, Zelt–Skjelbreia, Goda–Takahashi, Tanimoto, Morison, Affouillement |
| **3** | Vérification de solution | Ponctuel | Convergence d'ordre $N$ (Dean), raffinement spectral $m_0$ (`< 1e-4`), conditionnement sondes $\det(\mathbf{M})/(\sum W_p)^2 \ge 10^{-3}$ |
| **4** | Calibration sans fuite | Compromis par `clash_residual.onnx` & `tp_power_law_s` (`r² ≈ 0.19`) | Split par `Reference` (`SEED=20261112` & **158-fold LORO**), analogue CLASH `k10/k15`, distributions conditionnelles `Tp | Hm0` Copernicus, calibration Froude `±3%` |
| **5** | Validation physique | Djen Djen `4/9`, CLASH neural négatif | EurOtop vs Analogue CLASH (`LORO R²=+0.4454`), Djen Djen révisé (`-13m/ZH` + Antifer + caisson), campagne bassin multi-échelles LEM |
| **6** | Quantification UQ totale | Absente / partielle | `Plage` [min; central; max] + `IC95` couplant Copernicus, données `None` (`R-01`), dispersion CLASH `[q10, q90]` & bruit bassin EurOtop §4.9.3 |

---

# PARTIE 3 — EXIGENCES SYSTÈME V2 (TRAÇABLES CODE $\leftrightarrow$ TESTS)

## 3.1 Exigences fonctionnelles (`F-01` à `F-12`)

| ID | Exigence | Source physique | Cible code V2 & Preuve |
|---|---|---|---|
| **F-01** | Cinématique de houle exacte ($u, w, a_x, a_z, p$) en toute profondeur | `REFERENCE.md` ; `SPEC_PHYSIQUE_V2 §1` | `lem-physics::cinematique` (Airy + Dean SF `N=8..20`, résidu `< 1e-10`) |
| **F-02** | Sélection automatique de théorie ($U_R$, Fenton–McKee `II-1-104`) + rejet hors domaine / déferlement Miche `II-1-72` & Fenton `II-1-105` | `SPEC_PHYSIQUE_V2 §1.1, 1.3` | `lem-physics::houle` + tests négatifs `ErreurDomaine` |
| **F-03** | Franchissement `q` EurOtop 2018 unifié Ch.5/Ch.6/Ch.7 (sans double-comptage $\gamma_b$ sur `cotaincl`, avec $\gamma_\beta$ Eq `6.9`/`5.29`/`7.18–7.19`) | `SPEC_PHYSIQUE_V2 §3.2` ; `AUDIT_DATASETS_V2 §2.2` | `lem-physics::eurotop` + tests exemples manuels & benchmark `8 864` lignes |
| **F-04** | Charge hydrodynamique de Morison étendue (garde $D/L < 0.2$, loi `CEM VI-5-307` haut-$Re$, tables rugueuses Sarpkaya $k/D$) | `SPEC_PHYSIQUE_V2 §5.1` | `lem-physics::morison` + fixture `Re=5.726e6` |
| **F-05** | Stabilité des carapaces enrochement et blocs béton (`VdM`, `Hudson Table 5.34`, `Eq 5.152` corrigée, `Accropode`/`Tétrapode`) | `SPEC_PHYSIQUE_V2 §4.3` | `lem-physics::stabilite` + fixture Antifer Djen Djen |
| **F-06** | Verdict global structure (`Tient / Limite / Cède`) multi-ouvrages avec plage, biais, sensibilité et confrontation Djen Djen | `SPEC_PHYSIQUE_V2 §2–4` | `lem-domain::cas` & `calcul.rs` (levant la limite `Protection` seule) |
| **F-07** | Import audité des états de mer Copernicus (`VHM0`, `VTPK`, `VMDR`, gestion des variables absentes `VTM02/VTM10` & masque terre `larhat [NV]`) | `AUDIT_DATASETS_V2 §4` | `lem-engine::netcdf` + `MetoceanSiteStatus` (`0/20` pts mer $\to$ bloqué `[NV]`) |
| **F-08** | Niveaux de retour POT & distributions conditionnelles conjointes (`Tp | Hm0`, secteurs `VMDR`) remplaçant `tp_power_law_s` | `AUDIT_DATASETS_V2 §4.3–4.4` | Réconciliation `< 1e-6 m` sur `extremes_results.json` (Bou-Ismail `6.269 m`, etc.) |
| **F-09** | Transfert hydrodynamique large $\to$ pied d'ouvrage (`Snell Kr`, `Shuto Ks`, `Goda 2010 CEJ c_s=11`, `Battjes–Janssen Qb`, `Battjes–Groenendijk H2%`) | `SPEC_PHYSIQUE_V2 §2` | Nouveau module `lem-physics::propagation` + fixture `Goda Ex 3.7` & pipeline V2 |
| **F-10** | Bassin fixe Option A, clapotis partiel oblique, diffraction musoir (`3.14`) et décomposition $3..N$ sondes (`Zelt & Skjelbreia`, seuil `sin²(k_x Δx)`) | `SPEC_PHYSIQUE_V2 §3` ; `ARCHITECTURE_V2 §2` | `lem-scene::jumeau` + `PlanCapteurs` dynamique + `GraduatedBasinTank` / `WaveProbeArray3D` |
| **F-11** | Stabilité des caissons (`Goda–Takahashi`, `delta1=20 delta11`, rotation `-15°`, `SF >= 1.2`) et butée de berme oblique (`Tanimoto 5.189`, `Madrigal 5.190`) | `SPEC_PHYSIQUE_V2 §4.1–4.2` | `lem-physics::caisson` / `stabilite` + `Goda Ex 4.1`, `Ex 4.3`, Tanimoto `60°` |
| **F-12** | Appariement d'analogues empiriques CLASH (`15` traits adimensionnels, noyau gaussien `WF > 0`, enveloppe `d_mean`) | `AUDIT_DATASETS_V2 §3` | `lem-physics` / `lem-domain` + `ClashAnalogueVerdictDto` (remplace `clash_residual.onnx`) |

## 3.2 Exigences de fiabilité (`R-01` à `R-05`) — Renforcées par `AUDIT_GATES.md`

| ID | Exigence | Mise en œuvre V2 |
|---|---|---|
| **R-01** | **Donnée manquante $\ne$ zéro** (`AG-04`) | `Option<f64>` / `null` bout en bout ; blocage explicite (`larhat [NV]`, `VTM02` absent) sans fallback `0.0` ni calcul client factice |
| **R-02** | **Provenance universelle** (`AG-05`) | Balises `[V]/[L]/[C]/[F]/[NV]` obligatoires dans `lem-domain`, `lem-engine`, `cad/check_provenance.py` et UI Option A |
| **R-03** | **Biais & effets d'échelle visibles** | Affichage permanent des biais de modèle (bassin Froude `Re_a`, capillarité, perméabilité, biais oblique EurOtop, écart `IC95` / `[q10, q90]`) |
| **R-04** | **Blocage d'export sur `[NV]`** (`AG-05`) | `lem-domain::export::est_presentable()` + `/api/study/export` interdisent l'émission d'un rapport certifié si un verdict ou paramètre clé est `[NV]` / `OutOfDomain` |
| **R-05** | **Traçabilité des entrées** | Chaque résultat embarque ses paramètres effectifs, l'ordre de théorie, le jeu de référence et les analogues CLASH cités (`Reference`, `reference_citation`) |

## 3.3 Exigences non-fonctionnelles (`N-01` à `N-06`)

| ID | Exigence | Critère V2 |
|---|---|---|
| **N-01** | Exécution hors-ligne au LEM | `lem-engine` (`48733`) + `apps/web` + corpus JSON CLASH (`~2.3 Mo`) + NetCDF locaux sans dépendance cloud à l'exécution |
| **N-02** | Temps de réponse interactif | Évaluation d'étude + requête analogues CLASH `< 50 ms` côté Rust (budget UI `< 2 s`) ; zéro blocage du thread de rendu WebGL2 |
| **N-03** | Interface unifiée en français technique cohérent | Unification `apps/web` Option A en français d'ingénierie maritime (suppression du mélange FR/EN hérité des multiples routes) |
| **N-04** | Portabilité matérielle LEM (Intel HD / WebGL2) | Profils WebGL2 adaptatifs (`renderProfile.ts`), zéro pas `60 fps` codé en dur (`AG-07`, `check:timing`) ; retrait progressif de `crates/app` (`wgpu` déjà mort) |
| **N-05** | Socle commun multi-ouvrages | Un même `Cas` + `Site` + `Houle(β)` pilote `Talus`, `Caisson`, `Pieu`, `Barrage`, `Port` |
| **N-06** | Extensibilité sans casser le noyau | Ajout d'un type d'ouvrage ou d'un jeu de capteurs via catalogue/trait sans duplication des équations |

## 3.4 État révisé du périmètre élargi (`P-01` à `P-06`)

| ID | Domaine | Statut fin V1 | Statut cible V2 & Couverture |
|---|---|---|---|
| **P-01** | **Port** | Partiel (scène portuaire / amarrage `-Z`) | **Actif V2** — Diffraction musoir/passe (`Goda 3.14`), clapotis partiel oblique, agitation ; amarrage/caténaire Ekinox accessible dans le tiroir optionnel |
| **P-02** | **Sablette / Affouillement** | Formulaire absent, reporté vague 7 | **DÉBLOQUÉ V2** — Équations Sumer & Fredsøe (`CEM Eqs VI-5-253..274`), critère de Shields–Swart (`CEM III-6`, Soulsby & Whitehouse), échelle temporelle `DTU Eq 7` |
| **P-03** | **Barrage** | `barrage.rs` écrit, non branché | **À BRANCHER V2** — Raccordement complet `crates/physics/src/barrage.rs` $\to$ `lem-domain::calcul` $\to$ `lem-engine` $\to$ UI Option A |
| **P-04** | **Dessalement** | Formulaire absent, reporté vague 7 | **Hors V2** (maintenu en vague ultérieure sauf fourniture d'une spec dédiée plume/rejet de saumure `[L]/[V]`) |
| **P-05** | **Tenue de navire** | Jumeau Ekinox concurrent (`/?view=ekinox`) | **Recadré (Tiroir Optionnel)** — `apps/agent` (`48732`), rejeu des 24 sessions (`apps/agent/sessions/`), vue 6-DOF/amarrage et qualification 6 axes conservés dans le tiroir `Banc Ekinox` |
| **P-06** | **Protection côtière** | Digues à talus partielles, Djen Djen 4/9 | **Cœur V2** — Digues enrochement & blocs béton, musoirs, caissons Goda–Takahashi, propagation large $\to$ pied, franchissement EurOtop + analogues CLASH |

---

# PARTIE 4 — DÉCISIONS D'ARCHITECTURE & REGISTRE DES RISQUES V2

## 4.1 Arbitrages techniques V2 (Succédant aux décisions V1)

1. **Client & Périmètre (confirmation du 11/11/2026 étendue en V2)** : outil interne d'ingénierie et de laboratoire pour le LEM, couvrant en V2 `P-01`, `P-02` (affouillement), `P-03` (barrage), `P-06` (protection côtière) et `P-05` en tiroir expérimental optionnel.
2. **Décision UI / Moteur V2 (remplace la note `egui`-seule `meta/astryx` du 12/11/2026)** :
   - En novembre 2026, `meta/astryx` avait été écarté parce que l'interface principale était alors `egui` (`crates/app`). Depuis, le projet a validé l'interface WebGL2 (`apps/web`) qui surclasse `egui` pour l'hydrodynamique 3D, le clip de coupe et l'instrumentation bassin.
   - **Règle V2** : **`apps/web` (Option A)** devient l'unique interface utilisateur cible ; **`crates/app` (`lem-app`) et `lem-scene --features gui` sont gelés puis retirés en Vague 5** après parité ; **`crates/` (Rust) demeure l'unique détenteur des calculs physiques et de la logique métier** (zéro solveur physique autonome en TypeScript).
3. **Décision Modèle CLASH** : suppression définitive de `clash_residual.onnx` / `tract-onnx` (`residu.rs`) au profit du moteur analytique EurOtop 2018 unifié + **Appariement d'analogues empiriques CLASH** (`docs/AUDIT_DATASETS_V2.md §3`).

## 4.2 Registre des Risques V2 (`R1` à `R10`)

| # | Risque | Statut V2 | Mitigation normative |
|---|---|---|---|
| **R1** | Distorsion échelle/rigidité & perméabilité en modèle réduit | Actif | `BilanSimilitude` + seuils `Re_a < 3e4`, $T_m < 0.35\text{ s}$, $H_{m0,m} < 0.02\text{ m}$ (`AG-06`) |
| **R2** | Biais EurOtop rugueux & oblique (`11.25x` à `21.98x` sur `oblique_rubble`) | Quantifié | Utiliser `Eq (6.9)` (`0.0063`) au lieu de `Eq (5.29)`, afficher le biais + intervalle empirique `[q10, q90]` des analogues CLASH |
| **R3** | Absence de bouées algériennes en accès libre | Résolu (`5/6` sites) ; **`larhat [NV]`** | Corriger bbox `larhat` (`36.50..36.75N, 1.70..1.95E`), ajouter `T23:00:00` + `VTM02/VTM10` ; garder `larhat` bloqué `[NV]` tant que non téléchargé |
| **R4** | `Tp` mal modélisé par `tp_power_law_s` ($r² \approx 0.19$) | Résolu par audit | Remplacer par distributions conditionnelles `Tp | Hm0` et stats directionnelles `VMDR` (`AUDIT_DATASETS_V2 §4.4`) |
| **R5** | Formules dispersées hors des livres | **Résolu** | Spécification unifiée `docs/SPEC_PHYSIQUE_V2.md` issue de `.books/` (`01..08`) |
| **R6** | Client / Usage final flou | **Résolu** | Bureau d'études & bancs d'essai internes du LEM, workflow centré sur `Cas` |
| **R7** | Confusion Vérification vs Validation | Actif (gouverné) | Séparation stricte dans `docs/PLAN_VV.md` + verrou par étape `docs/AUDIT_GATES.md` |
| **R8** | Contradictions de seuils et erreurs de formules (`Goda 15->11`, `VdM 5.152`, `Box 5.22`, `0.1684`) | **Documenté** | Registre d'errata `SPEC_PHYSIQUE_V2 §0.3` + tests unitaires négatifs obligatoires (`AG-03`) |
| **R9** | Base d'essais hétérogène (`Database_20050101.xls` sans labos explicites sur 86/163 préfixes ; `D:\TENUE DE NAVIRE\` hors digues) | **Maîtrisé** | Corpus CLASH audité (`8 864` / `8 195 WF>0`, `7 716` citations `.xls` conservées), `TENUE DE NAVIRE` cantonné au tiroir Ekinox |
| **R10** | Bassin & capteurs figés (4 sondes fixes / $\beta = 0$) | **Résolu en architecture** | `PlanCapteurs` dynamique (`3..N` sondes, détection `k·Δx`, pression caisson, bac) + bassins LEM `N°01 Musoir`, `N°02`, `Canal 2D` (`ARCHITECTURE_V2`) |
