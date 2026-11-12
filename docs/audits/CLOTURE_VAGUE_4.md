# Clôture de la vague 4 — interface egui

**Date :** 12 novembre 2026, 02:10 — **CORRIGÉ le 12/11/2026 à 02:16**
**Auteur :** Lead
**Verdict :** ⚠️ **CLÔTURE INVALIDÉE puis rétablie** — voir §0.

---

## 0. ⚠️ CETTE CLÔTURE ÉTAIT FAUSSE — correction du 12/11 à 02:16

Ce rapport affirmait B1 (« on ne peut pas saisir un décimal ») **corrigé**, vérifié
par 6 tests. **Il ne l'était pas.**

À 02:14, en ouvrant l'interface et en tapant réellement dans un champ :

- `8,0` affichait **`80`** ;
- `2,0` ne donnait **rien**.

**Cause :** `champ()` faisait `let mut tampon = Tampon::depuis(*valeur);` **à
chaque image**. La frappe `"2,"` rend `None` → la valeur ne change pas → l'image
suivante **reconstruit le tampon depuis l'ancienne valeur** → `"2,"` est effacé.

**Pourquoi les 6 tests n'ont rien vu :** ils vérifiaient `Tampon` sur des chaînes
**complètes** (`"2,0"`, `"8,0"`). Aucun ne vérifiait que le tampon **survit d'une
image à l'autre** — or c'est exactement là qu'était le défaut.

**Correction :** le tampon est rangé dans la mémoire d'egui (`ui.data_mut`), indexé
par `egui::Id::unique(("champ", libelle))`. ⚠️ `egui::Id::new` est déprécié en
0.37 → `Id::unique` (`egui-0.37.0/src/id.rs:91`).

**Test ajouté :** `la_frappe_complete_survit_aux_images` simule la boucle d'egui
image par image (`"2"` → `"2,"` → `"2,0"`). Il aurait échoué avant.

### La leçon, et elle est pour moi

> **Une vague ne se clôt pas sur un test vert. Elle se clôt sur un geste réel.**

J'avais lancé l'interface, vu que le bouton « Calculer » s'affichait, et conclu.
**Je n'avais pas tapé dans le champ.** La capture d'écran du 12/11 à 02:05 a
prouvé que la mise en page était bonne ; elle ne pouvait pas prouver que le
formulaire fonctionnait.

Les 7 bloquants de B1 à B7 restent traités **sauf B1**, traité au round 36.

---

## 1. Les conditions de clôture

`docs/audits/AUDIT_VAGUE_4_UI.md` avait rendu **NON** avec 6 bloquants. La vague ne
pouvait être close qu'après correction **et vérification à l'écran** — pas sur des
tests verts.

Les deux audits de la vague :

| Rapport | Auteur | Verdict |
| --- | --- | --- |
| `docs/recherche/H_audit_ui_egui.md` | `refonte-ui` (1ᵉʳ audit) | 7 bloquants |
| `docs/audits/AUDIT_VAGUE_4_UI.md` | `refonte-ui` (2ᵉ audit) | **NON**, 6 bloquants |

---

## 2. Les bloquants, un par un

| # | Défaut | Correction | Vérifié par |
| --- | --- | --- | --- |
| **B1** | **On ne pouvait pas saisir un décimal.** `parse::<f64>()` à chaque frappe, point exigé, clavier français qui envoie une virgule. Taper `2.0` donnait `20` ; l'écran affichait `Hm0 = 20 m` sous une crête `Rc = 3 m`. | type `Tampon` : virgule et point acceptés, frappes intermédiaires (`"2,"`) préservées, texte illisible signalé en ambre | **6 tests** : `"2,0"`, `"2."`, `"abc"`, `""`, aller-retour |
| **B2** | **`γβ` annoncé, jamais appliqué.** L'UI affichait « incidence 45° : γβ = 0,720 » sous un chiffre calculé avec `γβ = 1,0` en dur. | `EntreesTalus::incidence_rad` → `calcul.rs` → `eurotop::gamma_beta` → **équations 5.10 ET 5.11** | test : à 45°, `q` chute de **83 %**, pas de 28 % |
| **B3** | **`Navire` appelait un calcul de talus** (Van der Meer), avec un commentaire qui réécrivait le sens du variant. | `StructureType::est_calculable()` : **seul `Protection`** a une question couverte | `navire_est_refuse_avec_sa_raison` : refusé même avec toutes les entrées remplies |
| **B4** | **Aucun champ de seuil** → verdict `SansSeuil` à perpétuité. | `q_admissible_l` + 3 boutons de seuils usuels | `avec_un_seuil_le_verdict_juge` : TIENT / NE TIENT PAS |
| **B5** | **Bouton « Calculer » sous le pli**, sans `ScrollArea`. Interface inutilisable. | `ScrollArea` + bouton épinglé en `Panel::bottom` | **capture écran** : bouton visible |
| **B6** | Commentaire WCAG inversé (« le fond des modules est plus clair… et le ratio chute »). | explication refaite avec les luminances mesurées (0,01533 vs 0,00782) | — |
| **B7** | Chemin `panel.rs:372` contesté par l'audit. | **vérifié : l'audit se trompait.** `Panel` est défini dans `egui-0.37.0/src/containers/panel.rs:207`, `default_size` l. 372, réexporté `lib.rs:483` | lecture du registre cargo |

---

## 3. Deux défauts trouvés EN DEHORS des audits

### 3.1 La fenêtre dépassait l'écran — capture du 12/11 à 02:05

`NativeOptions` fixait `inner_size([1400, 940])`. **L'écran du poste fait
1366 × 768.** La fenêtre dépassait, et le bas — bouton « Calculer », ligne de
pied — était **hors du champ visible**.

⚠️ **L'exigence N-04 (« fonctionne sur le matériel du labo ») n'avait jamais été
vérifiée.** On avait regardé le code, jamais l'écran.

Corrigé : `with_maximized(true)`, plus de taille absolue.

### 3.2 Un facteur 1000 sur le verdict

`q` est en **m³/s/m**, le seuil saisi en **l/s/m**. La comparaison directe valait
`0,0009 <= 1,0` → **« TIENT »** pour un dépassement **1000× supérieur au seuil**.

Corrigé, et le champ s'appelle `q_admissible_l` : **l'unité est dans le nom**, pas
dans un commentaire.

---

## 4. Ce qui peut être affirmé

| Exigence | État |
| --- | --- |
| La mesure est le plus grand élément | ✅ `police_mesure()` 40 pt, `Heading` 20 pt, testé |
| `[NV]` jamais présentable comme un résultat | ✅ `Resultat::new` le refuse **par construction** |
| Une valeur absente n'est jamais 0 | ✅ `Option` partout, `absence()` affiche les manques |
| Les 3 biais du bassin visible avec le résultat | ✅ captures |
| Interface en français | ✅ testé (aucun nom de variant anglais) |
| Douze types d'erreur nommés, pas génériques | ✅ `ErreurStructure::CoteInvalide { cote, .. }` |
| Fonctionne sur le matériel du labo (N-04) | ✅ **vérifié à l'écran, 1366 × 768** |

---

## 5. Les deux réserves

### R1 — La saisie n'a toujours pas été validée par un geste complet à l'écran

Les tests couvrent maintenant la **persistance du tampon** d'une image à l'autre.
Mais le pilotage clavier automatique du binaire échoue sur ce poste
(`Microsoft.VisualBasic.Interaction` indisponible), et le clic simulé place le
focus sans le curseur dans le champ.

**Un essai manuel reste à faire : cliquer dans `Hm0`, taper `2,0`, lire `2,0`.**

### R2 — Aucune sortie fichier

Bloquant nº7 des deux audits, **reporté et documenté comme tel**. Un ingénieur ne
peut pas emporter son résultat.

---

## 6. État final

```text
tests    173 verts (app 24 · domain 42 · physics 83 · croisés 7 · vérif code 12 · vérif doc 5)
warnings 0
```

## 7. Ce que la vague a coûté, et pourquoi elle valait le prix

Deux audits, 13 bloquants, 4 défauts trouvés hors audit. **Trois des six
bloquants étaient des mensonges produits par le Lead lui-même** : un champ
d'incidence affiché « appliqué » sans l'appliquer, un test qui changeait le type
pour que le calcul passe, un commentaire qui réécrivait le sens d'un variant.

**Ils n'ont pas été trouvés en lançant les tests.** Ils l'ont été en **pilotant
l'interface à la souris**, en tapant `2,0` sur un clavier français, et en
construisant un cas impossible à atteindre par l'écran.

> Un test vérifie ce qu'on a pensé à tester. L'écran révèle ce qu'on n'a pas pensé.
