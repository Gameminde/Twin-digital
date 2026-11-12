# Point d'étape — 12 novembre 2026, 03:45

**Auteur :** Lead
**Pour :** LO

---

## 1. Ce qui existe et fonctionne

### La chaîne complète, de la mesure au chiffre

```text
data/houle/extremes_results.json   1 463 348 enregistrements · 41,73 ans · 4 sites
        ↓  donnees::Extremes  (round 50)
crates/domain                       4 sites cliquables dans l'écran
        ↓  calcul::calculer_depassement
crates/physics                      EurOtop 5.10/5.11 · Van der Meer · Hudson · Morison
        ↓
Resultat  { valeur · unité · plage · provenance · biais · manques }
        ↓  rendu::afficher
Écran                               chiffre 40 pt · plage · provenance · 4 biais · manques
```

**230 tests verts, 0 warning.**

### Le premier résultat d'ingénierie

`cargo run -p lem-domain --example cas_digue` — Bou-Ismail, retour 100 ans :

```text
Hm0 = 6,269 m  [5,50 ; 6,91]   POT 41,73 ans, 542 pics, dist_côte 5,07 km
Tm-1,0 = 7,68 s

DÉPASSEMENT  906,5 l/s/m  [906,46 ; 1128,65]   [L] EurOtop 2018 p.115-116
             verdict : NE TIENT PAS   (seuil 1 l/s/m)

STABILITÉ    Hs admissible 5,938 m   marge −0,331 m
             verdict : NE TIENT PAS
```

### Ce qui a été confronté au réel

**CLASH, 6 057 essais** (`cargo run -p lem-domain --example validation_clash`) :

```text
biais      = −0,021 décade  (×0,95)     ← le chiffre n'est PAS décalé
dispersion =  1,232 décade               ← la littérature dit 0,52
facteur 10 = 67,8 %                      ← la note J disait 90 %
```

**Lecture :** la formule n'est pas biaisée, mais elle est **2,4× plus dispersée que
publiée**. Ce n'est pas un bug — c'est une information, affichée à l'écran comme
4ᵉ biais connu.

---

## 2. Le niveau VVUQ, honnêtement

| Niveau | État | Ce qu'il faudrait |
| --- | --- | --- |
| **1 — SQA** | ✅ | Rien. |
| **2 — Vérification de code** | ✅ **complet avec réserves** | Réserves écrites dans `CLOTURE_VVUQ2.md`. |
| **3 — Vérification de solution** | ⚠️ **partiel** | Ce round a ajouté : refus des 6 entrées absurdes, **monotonie 4×** (exigée par le goal). Manque : couverture de mutation. |
| **4 — Calibration** | ❌ | **Rien à calibrer** : EurOtop est empirique, ses coefficients viennent du manuel. Calibrer reviendrait à trafiquer. |
| **5 — Validation** | ⏳ **première mesure** | Une seule source (CLASH), sans stratification par type d'ouvrage. |
| **6 — UQ** | ❌ | Il faudrait propager l'IC95 de `Hm0` **à travers** `q`. Aujourd'hui la plage ne contient que l'incertitude des coefficients. |

---

## 3. Ce qui reste faisable SANS toi

1. **UQ (niveau 6)** — propager `Hm0 ∈ [5,50 ; 6,91]` à travers EurOtop. **C'est du calcul pur, pas une décision.** Ça donnerait une plage qui contient *enfin* l'incertitude de la donnée d'entrée. Gros gain.
2. **Stratification CLASH** — séparer les 6 057 essais par type d'ouvrage (`cotad`, `B`, `hb`) pour voir si la dispersion baisse. Si oui, la plage peut être resserrée **avec une source**.
3. **Vague 7 — barrages et dessalement** : sources à chercher, aucune ne manque côté LEM.
4. **Sortie fichier** (R2 de la clôture vague 4) — un ingénieur ne peut pas emporter son résultat.

---

## 4. Ce qui attend TA décision

### B1 — Bassins et instrumentation

Le projet n'a **aucune** donnée expérimentale du LEM. La validation repose sur
CLASH (Pullen et al.), pas sur tes essais.

**Question :** y a-t-il des essais du LEM (bassin, canal à houle) qui existent et
que je peux confronter ? Si oui, sous quel format ?

### B2 — « Les 138 240 lignes sont-elles exploitables ? »

**J'ai mesuré** (round 51) : les données navire ne valident **aucun** module
côtier. Ce n'est pas une question, c'est un constat.

**Question reformulée :** veux-tu que le LEM traite aussi la **tenue de navire**
(Morison y répond partiellement) ? Aujourd'hui `Navire` est déclaré **non
calculable** parce qu'aucun module 6 DOF n'existe.

### B3 — Matériel cible

L'application tourne sur **ce poste** (Windows, 1366×768). Le goal mentionne un
« matériel du labo ».

**Question :** quel matériel ? Windows 10/11 ? une résolution supérieure ? Un
poste hors ligne (ce qui interdirait toute API) ?

### B4 — Délai et budget

**Question :** quelle échéance, et y a-t-il un budget pour une source payante
(EurOtop est gratuit, mais CIRIA C683 est payant — je l'ai lu via un PDF fourni).

### La question qui les englobe

**À qui cet outil sert-il en premier ?** Un ingénieur du LEM qui dimensionne une
digue, ou quelqu'un qui doit *prouver* un chiffre à un tiers ? L'interface est
aujourd'hui optimisée pour le second (provenance, biais, manques omniprésents).
Si c'est le premier, l'ordre des priorités change.

---

## 5. Ce que je ne ferai pas sans toi

- **Inventer une donnée d'ouvrage.** `cot α`, `Rc`, `Dn50`, `Δ` restent saisis à la
  main : je n'ai aucune source sur les ouvrages du LEM.
- **Élargir la plage** de `0,52` à `1,23` décade. Ce serait troquer un chiffre
  sourcé contre un autre, sans gain de justesse.
- **Prétendre que le VVUQ 5 est atteint.** Une source, pas de stratification, c'est
  une **mesure**, pas une validation.
- **Réactiver le rendu wgpu.** Trois échecs mesurés ; le défaut est dans
  `egui_wgpu`/`eframe` sur cette machine, pas dans notre code.
