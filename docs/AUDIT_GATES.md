# Règles d'Audit Physique & Mathématique par Étape (`AUDIT_GATES`)

> **Statut** : Normatif — Obligatoire pour toute étape d'implémentation **V2 (Vague 2 et suivantes)**.
> **Portée** : `crates/{physics,domain,scene,engine}`, `apps/web/`, `packages/`, `cad/`, `scripts/`.
> **Principe fondamental** : Aucun agent ne peut poster `[done]` sans avoir vérifié et consigné l'ensemble des portes applicables ci-dessous. Une porte non vérifiée vaut rejet immédiat par `@verifier-phys`.

---

## Synthèse des Portes Bloquantes

| ID | Porte | Seuil / Règle dure | Couches concernées |
|---|---|---|---|
| **AG-01** | Parité SI & Échelle Modèle | Calculs internes strictement SI (`m`, `s`, `rad`, `kg`, `m³/s/m`, `N`, `Pa`) ; grandeurs bassin suffixées `_modele` / `_m` ; ratio $\rho_p / \rho_m$ explicite | `physics`, `domain`, `scene`, `engine`, `web` |
| **AG-02** | Solutions manufacturées & Résidus | Résidu analytique / dispersion `< 1e-10` ; conservation d'énergie spectrale `< 1e-4` ; symétrie $\beta \leftrightarrow -\beta$ et homogénéité Froude | `physics`, `scene`, `engine` |
| **AG-03** | Domaines de validité & `ErreurDomaine` | Zéro `.clamp()` silencieux dans les équations ; tests négatifs obligatoires sur toutes les bornes physiques (`Err(ErreurDomaine)`) | `physics`, `domain`, `engine` |
| **AG-04** | Zéro par défaut (`Option<f64>`, `R-01`) | Une donnée manquante reste `None` / `null` ; jamais `.unwrap_or(0.0)`, `|| 0`, `?? 0`, ni constante magique muette | `domain`, `engine`, `web`, `packages` |
| **AG-05** | Verrou de provenance & Export (`R-04`) | Chaque scalaire / table / géométrie porte `[V]`, `[L]`, `[C]`, `[F]` ou `[NV]` ; `[NV]` bloquant interdit l'export final (`est_presentable()`) | `domain`, `engine`, `cad`, `web` |
| **AG-06** | Invariants de Froude & Effets d'échelle | Lois $L \propto \lambda$, $T \propto \lambda^{1/2}$, $q \propto \lambda^{3/2}$, $F \propto \lambda^3 \frac{\rho_p}{\rho_m}$ ; gardes capillarité ($T_m, L_m$), $Re_a$ et 1:1 WebGL2/CAD | `physics`, `scene`, `cad`, `web` |
| **AG-07** | Zéro simulation factice UI/Client | Interdiction stricte de `60 fps` codé en dur, fallback `0` hors-ligne, miroir TS autonome ou régression faible ($r^2 < 0.3$) présentée comme mesure | `web`, `engine`, `scripts` |
| **AG-08** | Protocole de vérification avant `[done]` | `gitnexus_impact` + `gitnexus_detect_changes`, suites Cargo/Vitest/Typecheck/Timing/Provenance vertes sans `#[ignore]` ni assertions affaiblies | Tous agents |

---

## Détail Normatif des Portes

### AG-01 — Parité stricte des unités SI et séparation Prototype / Modèle

1. **Cœur de calcul (`lem-physics`, `lem-domain`)** : toutes les entrées, variables intermédiaires et sorties sont exprimées en **unités SI strictes** (`m`, `s`, `rad`, `m/s`, `kg/m³`, `N`, `Pa`, `m³/s/m`).
2. **Conversions explicites uniquement aux frontières** :
   - Les angles d'obliquité $\beta$ ou talus $\cot\alpha$ reçus en degrés dans une API/UI sont convertis en `rad` à la frontière DTO (`crates/engine/src/dto.rs`) avec un champ nommé explicitement (`beta_deg` vs `beta_rad`).
   - Les formules issues d'ouvrages en unités impériales (ex. déversoirs `barrage.rs` avec facteur USACE $\to$ SI `1.811309`) doivent documenter le facteur exact, sa source bibliographique et être vérifiées par test unitaire.
   - L'affichage utilisateur (`apps/web/src/lib/units.ts`, ex. $\text{L/s/m}$ vs $\text{m}^3\text{/s/m}$) reste purement cosmétique dans la vue React ; aucun payload REST/WS n'envoie de grandeurs converties sans suffixe explicite.
3. **Séparation bassin (`lem-scene`)** : aucune fonction ne peut accepter indifféremment une côte prototype et une côte modèle réduit. Conformément à `bassin.rs:102` et `jumeau.rs:28`, le facteur d'échelle de Froude est défini par $\lambda = L_m / L_p < 1$ (ex. `1/60`, versus dénominateur d'échelle $e = L_p / L_m > 1$, ex. `60`). Les structures `lem-scene` portent explicitement les suffixes `_modele` ou `_m`.

---

### AG-02 — Vérification par solutions manufacturées et conservation (`< 1e-10`)

Tout nouveau solveur ou refactorisation numérique doit comporter dans ses tests Rust/Python une vérification quantitative contre une solution analytique ou manufacturée :

1. **Relation de dispersion linéaire ($\omega^2 = gk\tanh(kd)$)** et solveurs non-linéaires (Dean Stream Function, Stokes, Cnoïdale) : résidu maximal exigé **`< 1e-10`** (aligné sur `crates/scene/src/bassin.rs` et `crates/physics/tests/verification_codage.rs` ; le seuil relâché `1e-6 * omega^2` observé dans `crates/scene/src/houle.rs:649` doit être ramené à `< 1e-10` lors du refactor).
2. **Conservation d'énergie spectrale & Propagation large $\to$ pied (`SPEC_PHYSIQUE_V2 §2`)** : pour tout spectre directionnel ou unidirectionnel $S(f)$ / $S(f, \theta)$, l'intégrale discrète $m_0 = \sum_i \sum_j S(f_i, \theta_j)\,\Delta f_i\,\Delta\theta_j$ sur grille de résolution nominale doit reproduire $(H_{m0}/4)^2$ à **`< 1e-4`** relatif, et converger sous raffinement $\Delta f \to 0$. Le solveur Stream Function de Dean (Gauss–Newton) doit converger à résidu normalisé **`< 1e-10`** (`Benchmark 1A`: `1.98e-15` à $N=16$), et le transfert large $\to$ pied doit reproduire `Goda Ex 3.7` et la fixture pipeline Wave 2 (`Snell` + `Shuto` + `Goda 2010 CEJ c_s=11` + `Battjes-Janssen` + `Battjes-Groenendijk`).
3. **Solveurs de séparation d'ondes (`jumeau.rs`, Zelt & Skjelbreia `3..N` sondes)** : un champ synthétique exact $\eta(x,z,t) = a_I \cos(\dots) + a_R \cos(\dots)$ avec bruit nul et espacements non singuliers doit restituer $|A_I|$, $|A_R|$ et $R$ à **`< 1e-10`** relatif hors zones singulières (et détecter $\det(\mathbf{M})/(\sum W_p)^2 < 10^{-3}$ sur `[0, L/2]`).
4. **Invariances physiques obligatoires** :
   - Symétrie géométrique : $q(\beta) = q(-\beta)$, forces de caisson $F(\beta) = F(-\beta)$ pour un ouvrage symétrique ;
   - Homogénéité de Froude : doubler toutes les longueurs et multiplier les périodes par $\sqrt{2}$ préserve exactement les nombres adimensionnels ($\xi_{m-1,0}$, $H/d$, $k d$, $N_s$, $K_R$).

---

### AG-03 — Tests aux bornes de régime et `ErreurDomaine` obligatoire

1. **Aucune saturation muette** : il est strictement **interdit** d'utiliser `.clamp(...)` pour masquer un dépassement de domaine de validité physique à l'intérieur d'un calcul (`eurotop.rs`, `stabilite.rs`, `morison.rs`, `barrage.rs`, `houle.rs`, `jumeau.rs`). Tout dépassement retourne `Err(ErreurDomaine::...)` ou émet un `StatutCalcul` bloquant explicite selon la spécification du module.
2. **Entrées non finies ou non physiques** : `NaN`, `±inf`, $H \le 0$, $T \le 0$, $d \le 0$, $\rho \le 0$, $g \le 0$, $\lambda \le 0$ $\implies$ `Err(ErreurDomaine)` immédiat.
3. **Bornes physiques par famille** (à couvrir systématiquement par paires de tests positif/négatif) :
   - **Cinématique & Déferlement (`houle.rs`, `cinematique.rs`, `SPEC_PHYSIQUE_V2 §1–2`)** : cambrure limite de Miche (`Eq II-1-72` : $H/L \le 0.142 \tanh(kd)$ — jamais le piège `0.1684` sur $L_0$), limite non-déferlée de Fenton (`Eq II-1-105`), critère de déferlement Goda 2010 CEJ (`c_s = 11`, pas `15`), diagramme de Le Méhauté et bascule Stream Function pour $U_R \ge 26$ (avertissement dès $U_R \ge 5$).
   - **Franchissement (`eurotop.rs`, `SPEC_PHYSIQUE_V2 §3.2`)** : $R_c / H_{m0}$, $\cot\alpha$, $\gamma_f$ (`Table 6.2`, Antifer `0.50`), $\gamma_\beta$ (**`Eq 6.9` `1 - 0.0063|β|`** pour enrochements/blocs vs `0.0033` lisse — interdiction absolue d'inverser les deux), transition `Eq 5.31` ($80^\circ\text{–}110^\circ$), opérateur `max{...}` (`Eqs 7.18–7.19`) pour mur impulsif, et non-double-comptage de $\gamma_b$ sur `cotaincl` (cf. `AUDIT_DATASETS_V2 §2.2`).
   - **Stabilité talus, caissons & affouillement (`stabilite.rs`, `SPEC_PHYSIQUE_V2 §4–5`)** : séparation stricte enrochement vs blocs béton (`Hudson Table 5.34` Antifer $K_D=7/8$, `VdM Eq 5.152` $N_{od}^{0.4}/N^{0.3} s_{om}^{-0.1}$ corrigé), Goda-Takahashi caissons (`delta1 = 20 delta11`, rotation `-15°`, `SF >= 1.2`, Tanimoto berme oblique `Eq 5.189`), et seuils $KC$ d'affouillement Sumer & Fredsøe (`CEM Eqs VI-5-253..274`).
   - **Cylindres & Forces (`morison.rs`, `SPEC_PHYSIQUE_V2 §5.1`)** : conserver la garde de diffraction **`D/L >= 0.2`** (`morison.rs:476`, lever son `[NV]` via Sarpkaya/CEM), intégrer `CEM Eq VI-5-307` haut-$Re$ ($C_D \to 0.7, C_M \to 1.5$) et tables Sarpkaya rugueuses $k/D$ (`Figs VI-5-139..143`).
   - **Déversoirs (`barrage.rs`)** : $H_e / P \le 1.25$, taux de noyage $h_d / H_e$, provenance conversion `1.811309`.
   - **Bassin & Sondes (`jumeau.rs`, `PlanCapteurs`)** : minimum 2 sondes (`0.05 <= Δl/L <= 0.45`, recommandé **$N \ge 3$** Zelt & Skjelbreia) ; rejet/exclusion fréquentielle lorsque $\det(\mathbf{M})/(\sum W_p)^2 < 10^{-3}$ ($\sin^2(k_x \Delta x_{pq})$ critique).

---

### AG-04 — Règle `R-01` : Donnée manquante $\ne$ zéro (`Option<f64>`)

1. **Aucune substitution silencieuse** : toute donnée optionnelle (profondeur au pied $h_{pied}$, perméabilité $P$, rugosité $\gamma_f$, masse volumique matériau $\rho_s$, spectre directionnel, angle $\beta$ mesuré, cohésion/frottement fondation caisson) doit être typée `Option<f64>` en Rust et `number | null` en TypeScript.
2. **Propagation explicite** :
   - Interdiction formelle de `.unwrap_or(0.0)`, `.unwrap_or_default()`, `?? 0`, `|| 0` sur une grandeur physique ou géotechnique.
   - Si une donnée obligatoire manque : le verdict passe en `DonneesManquantes` (`est_presentable() == false`) ou la plage d'incertitude (`Plage`) s'élargit explicitement avec justification listée dans `biais` / `manquants`.
3. **Vérification statique & unitaire** : chaque PR touchant `crates/domain`, `crates/engine` ou `apps/web` doit comporter un test injectant `None` / `null` sur les paramètres optionnels critiques et vérifiant l'absence de `0.0` silencieux et le blocage ou élargissement documenté du verdict.

---

### AG-05 — Verrou de provenance `[V]/[L]/[C]/[F]/[NV]` & Blocage d'export (`R-04`)

1. **Étiquetage exhaustif** (`crates/domain/src/provenance.rs`) : aucune constante physique, loi empirique, géométrie CAD/GLB ni série affichée dans l'UI Option A ne peut être dépourvue d'une balise de provenance :
   - `[V]` **Vérifié** : vérifié contre l'équation/table primaire d'un ouvrage de `.books/` ou mesuré par capteur LEM calibré (avec référence exacte : *Ouvrage, Chapitre/Éq./Page* ou *ID Essai LEM*).
   - `[L]` **Littérature** : issu d'une source bibliographique externe identifiée, en attente de confrontation locale.
   - `[C]` **Calibré / Analogues** : issu d'un jeu audité (`CLASH`, `Copernicus`, `LEM N°01`) avec identifiant du jeu et métriques $N$, biais, dispersion documentées.
   - `[F]` **Froude / Analytique** : dérivé mathématiquement de grandeurs `[V]` par opérateur vérifié.
   - `[NV]` **Non Vérifié** : hypothèse préliminaire, estimation experte sans justification primaire, ou calcul hors calibration.
2. **Verrou d'export (`R-04`)** : `crates/domain/src/export.rs` (et la future route `/api/study/export`) doit **refuser** de produire un rapport d'étude certifié dès qu'un résultat ou paramètre déterminant est marqué `[NV]` ou `ErreurDomaine`, sauf export explicitement estampillé *brouillon non certifié / non présentable*.
3. **Cohérence CAD/GLB** : `cad/check_provenance.py` (`npm run verify:provenance`) doit passer après toute modification géométrique.

---

### AG-06 — Invariants de Froude, Effets d'échelle & Parité 3D

1. **Masse volumique eau douce vs eau de mer** : toute projection prototype $\leftrightarrow$ modèle réduit ($\rho_p \approx 1025\text{ kg/m}^3$, $\rho_m \approx 1000\text{ kg/m}^3$) doit appliquer le facteur de densité $\rho_p / \rho_m$ dans les lois de masse/force/pression ($\propto \lambda^3 \frac{\rho_p}{\rho_m}$), en particulier pour la stabilité d'enrochement ($M_{50}$, $\Delta = \rho_s/\rho_w - 1$) et les efforts sur caissons.
2. **Détecteur automatique d'effets d'échelle en bassin** :
   - Tension superficielle / capillarité : alerte obligatoire si $T_m < 0.35\text{ s}$, $H_{m0,m} < 0.02\text{ m}$ (`jumeau.rs:72`), $L_m < 0.20\text{ m}$ ou hauteur d'eau modèle $d_m \le 0.02\text{ m}$.
   - Effet visqueux sur carapace : calcul et affichage de $Re_a = \frac{\sqrt{g H_{m0,m}}\, D_{n50,m}}{\nu}$ ; alerte obligatoire si $Re_a < 3 \times 10^4$ (CIRIA C683 / Rock Manual).
   - Effet de perméabilité de noyau : avertissement si le noyau modèle réduit n'est pas corrigé selon le gradient hydraulique (Burcharth / Jensen-Klinting).
3. **Parité physique WebGL2 / CAD** : dans l'établi Option A (`GraduatedBasinTank.ts`, `WaveProbeArray3D.ts`, `WavemakerDriver.ts`, `BasinWaterEngine.ts`), les coordonnées sondes $(x_i, z_i)$, la profondeur $d_m$, l'angle d'attaque $\beta$, l'amplitude crête-à-crête et la géométrie du bassin doivent refléter exactement l'état `lem-engine` à l'échelle 1:1 modèle sans gain artistique caché.

---

### AG-07 — Interdiction de `60 fps` codé en dur, fallback `0` et régressions non calibrées

1. **Temps réel & Animation (`check:timing`)** : interdiction totale de `dt = 1 / 60`, `fps = 60` ou pas de temps fixe supposé ; l'horloge de simulation s'appuie sur le pas de temps réel mesuré (`performance.now()`) borné proprement et sur le timestamp serveur/capteur (`scientificTime.ts`). `npm run check:timing` reste un garde bloquant.
2. **Aucun fallback numérique muet côté client** : si `lem-engine` (`48733`) ou `agent` (`48732`) est injoignable ou renvoie une erreur HTTP/WS, l'UI affiche un état bloqué explicite (*Serveur physique indisponible / Erreur domaine*) ; il est **interdit** de retourner `0`, de recycler silencieusement une vieille valeur sans drapeau `stale`, ou d'exécuter une copie TS non certifiée des solveurs EurOtop/Goda/VdM/Morison.
3. **Quarantaine de toute corrélation faible ou modèle désavoué** :
   - Le modèle ONNX `data/clash/clash_residual.onnx` (`crates/physics/src/residu.rs`, `b2 = +0.667414`, `R² = -0.3193`, battu en `within_x2` sur `SEED=20261112` par la formule seule `20.03 %` vs `27.06 %`) est **interdit en production** et supprimé/archivé en Vague 2 au profit d'EurOtop 2018 unifié Ch.5/Ch.7 et de l'appariement d'analogues empiriques CLASH (`ClashAnalogueVerdictDto` avec seuils sur `d_mean = mean(d_1..10)` : `InDomain <= 3.5142`, `Marginal <= 4.2723`, `Extrapolated <= 6.5771`, `OutOfDomain > 6.5771 -> [NV]`).
   - De même, tout site Copernicus à masque continental (`larhat`, `0/20` points mer) ou à variables absentes (`VTM02`, `VTM10`) reste `[NV]` (`MetoceanSiteStatus::LandMaskedUnavailable`) jusqu'à re-téléchargement corrigé.
   - Aucune régression dont $r^2 < 0.30$ ou non validée hors-échantillon (tel `tp_power_law_s`, $r^2 \approx 0.19$) ne peut apparaître comme estimation physique ; remplacer par les distributions conditionnelles `Tp | Hm0` et statistiques directionnelles conjointes `(Hm0, Tp, VMDR)`.

---

### AG-08 — Protocole de vérification obligatoire avant `[done]`

Avant de poster `[done]` sur le tableau du swarm, l'agent exécutant une étape V2+ doit :

1. **Analyse d'impact GitNexus** (`AGENTS.md`) : exécuter `gitnexus_impact` sur tout symbole Rust/TS modifié avant édition, puis `gitnexus_detect_changes()` avant clôture ; signaler immédiatement tout risque `HIGH` ou `CRITICAL`.
2. **Batterie de tests selon les couches modifiées** :
   - Rust (`physics`, `domain`, `scene`, `engine`) : `cargo test --workspace` (ou par crate touchée + `lem-engine` si API impactée) **sans** `#[ignore]` nouveau ni assertion assouplie, et `0` warning introduit dans les fichiers touchés.
   - TypeScript / Web (`apps/web`, `packages/*`) : `npm run typecheck`, `npm test`, `npm run check:timing`, `npm run verify:provenance`.
   - CAD / Python : `python cad/check_provenance.py`, `python cad/check_scale.py`, `python cad/verify_outputs.py`, et scripts d'audit associés.
3. **Relecture physique croisée** : pour toute modification touchant `crates/physics`, `crates/domain`, `crates/scene` ou `crates/engine`, mentionner explicitement dans le post `[done]` les numéros d'équations de `docs/SPEC_PHYSIQUE_V2.md`, les jeux audités de `docs/AUDIT_DATASETS_V2.md` et le passage des portes `AG-01..AG-08`.
