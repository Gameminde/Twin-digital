# LEM | P01.2e · Houle directionnelle, séparation refusée

**[C] Calcul synthétique sur fond plat.** La houle locale totale est mesurable
sur les sondes. En revanche, **aucune des 15 raies du calcul complet ne
passe le contrôle à deux ondes planes**. Le rapport retour / incident et les
deux amplitudes séparées sont laissés vides, pas mis à zéro. Ce résultat
n'invalide pas une mesure de niveau ; il invalide son interprétation par
ce modèle de séparation sur ce banc. Aucun réglage du solveur de production
n'est modifié.

## Ce qui est comparé

Avant modification, rejouer [P01.2b](BILAN_CELERIS.md#p012b--houle-locale-après-la-rampe-c).
Les quatre exports sont identiques octet pour octet au témoin après P01.2c.
Le [banc](../crates/physics/examples/generation_p01/direction.rs) réutilise
la même initialisation à froid, le pas courant, la même grille de 73 × 73
dont 71 × 71 centres physiques, la profondeur de 10 m et les éponges latérales.
La grille s'étend sur 320 m entre centres fantômes, le premier centre physique
est à −155,56 m. Source centrée à Z = −102,22 m. Aucun ouvrage.

1. **Complet** : 15 raies libres et les 13 termes liés actifs de basse fréquence.
2. **Libres** : mêmes raies libres, termes liés retirés avant le premier pas.
3. **Isolées** : 15 calculs, chacun avec une seule raie libre, sans termes liés.
4. **Somme** : somme point par point des 15 réponses isolées, sans 18e simulation.

Aucun ajustement de la source pour compenser les autres raies supprimées.
Le fichier `sources.csv` consigne les paramètres effectifs de la source de
continuité (m/s, **pas** une amplitude de surface en m). Sa phase est celle
du sinus kx X + kz Z − ωt + φ. L'angle est celui de la propagation, depuis
+Z vers +X, pas une provenance nautique. Les fréquences effectives du code
en précision simple sont distinctes des harmoniques nominales h / 128 Hz.
Les 13 termes liés sont tous au même écart de fréquence de 1/128 Hz ;
ils ne sont pas traités comme 13 observations séparables.

## Test de l'hypothèse

Le générateur affecte une direction à chaque fréquence. Voir
[Iversen, Lykke Andersen et Frigaard, analyse des états de mer à sommation simple](https://journals.open.tudelft.nl/jchs/article/view/7574)
pour le contexte. Notre épreuve **ne met pas en œuvre leur méthode complète** :
elle impose kx et kz fournis par le générateur et un retour spéculaire au
bord aval, sans chercher un angle inconnu ni identifier la réflexion latérale.

- Deux fenêtres [128 ; 256[ puis [256 ; 384[ s, interpolation temporelle
  linéaire à 8 Hz. Projection C = (2/N) Σ η exp(−i 2π h n/N), N = 1 024.
- Pour chaque h de 10 à 24, hypothèse C(X,Z) = exp(−i kx X) ×
  [A+ exp(−i kz Z) + A− exp(i kz Z)]. Le [diagnostic](../crates/physics/src/solveur_celeris/bilan/direction.rs)
  enlève la phase transversale puis utilise la décomposition hermitienne
  [multi-sondes](../crates/physics/src/bassin.rs), sur la seconde fenêtre.
- Ajuster S01 à S12 : X = (−8, 0, 8) Δ, Z = (−11, −4, 3, 12) Δ,
  avec Δ = 320/72 m. **Prédire sans réajuster** S13 à S17, les cinq sondes
  historiques. Ce sont des points réservés du même calcul, pas des mesures
  de terrain indépendantes.
- Erreur relative : norme euclidienne complexe de l'écart divisée par celle
  des signaux de référence, plancher 1 µm. Seuil interne 5 % pour chacune :
  ajustement (12 points), prédiction (5 points), évolution intercycles
  (17 points). Refus aussi si |A+| < 1 µm ou déterminant normalisé < 0,2.
  Une géométrie singulière provoque une erreur explicite. Une séparation
  acceptée ne serait valable que sous les hypothèses ci-dessus.

## Résultats

Les 60 diagnostics échouent à la fois sur l'ajustement et la prédiction.
Déterminants de 0,226 à 0,955. Stabilité entre cycles < 0,81 %. Une simulation
répétable ne garantit donc pas une décomposition correcte.

| Série | Résidu sur les 12 (%) | Erreur sur les 5 (%) | Erreur à 8 s sur les 5 (%) |
| --- | ---: | ---: | ---: |
| Complet | 16,91 à 65,18 | 16,81 à 84,03 | 80,96 |
| Libres | 16,92 à 65,18 | 16,81 à 84,03 | 80,96 |
| Raies isolées | 16,33 à 64,89 | 16,66 à 82,66 | 82,19 |
| Somme | 16,34 à 64,90 | 16,66 à 82,73 | 82,19 |

Dernier cycle. Hm0 = 4 √(Σ |C|²/2) limité aux 15 raies, en cm. Les deux
dernières colonnes sont des écarts quadratiques moyens de séries temporelles
en mm, moyenne incluse, toutes fréquences comprises. Ce ne sont pas des
différences de Hm0. A = somme, B = libres, C = complet.

| Point | A (cm) | B (cm) | C (cm) | RMS B−A (mm) | RMS C−B (mm) |
| --- | ---: | ---: | ---: | ---: | ---: |
| S13 amont | 26,029 | 25,990 | 25,990 | 1,242 | 0,084 |
| S14 centre | 21,580 | 21,524 | 21,524 | 1,958 | 0,082 |
| S15 aval | 25,135 | 25,013 | 25,013 | 2,316 | 0,084 |
| S16 gauche | 23,318 | 23,287 | 23,287 | 1,317 | 0,090 |
| S17 droite | 23,925 | 23,899 | 23,899 | 1,767 | 0,072 |

**Cas discriminant.** Sur la raie 16 isolée (8 s, incidence normale), à Z = 0,
l'amplitude harmonique est de 23,976 mm au centre et de 35,605 mm à X = ±44,444 m.
Deux ondes planes sans variation en X ne reproduisent pas ces trois points.
Les interactions entre raies ne sont donc pas une explication suffisante.
Le rôle des éponges latérales reste à isoler, pas à présumer. Le test suivant
doit garder le gain, la grille et le pas de ce cas. Ne pas substituer le canal
de P01.2d, dont les dimensions et le générateur sont différents.

## Reproduction

Utiliser des répertoires inexistants et lancer depuis la racine :

```sh
cargo test --locked --release -p lem-physics --example generation_p01
cargo run --locked --release -p lem-physics --example generation_p01 -- temoin
cargo run --locked --release -p lem-physics --example generation_p01 -- --direction direction
node scripts/analysis/check-direction.mjs direction temoin temoins_direction
```

Le [contre-calcul Node](../scripts/analysis/check-direction.mjs) ajuste deux
quadratures réelles sur la base cos/sin, vérifie les refus, la synthèse,
les 10 240 valeurs historiques et 2 176 valeurs du champ. Il ne remplace pas
une validation du solveur. Les tests analytiques portent sur un clapotis à
−14°, 0° et 16°, une mauvaise direction, des espacements singuliers, le silence,
un point réservé incompatible et le filtrage des sources.

- `positions.csv`, `sources.csv` : géométrie et forçage.
- `complet.csv`, `libres.csv`, `raie_10.csv` à `raie_24.csv` : 17 signaux par
  calcul, 2 048 instants en secondes, élévation en mètres.
- `comparaison.csv`, `diagnostic.csv` : 34 lignes par point et fenêtre au total,
  puis 60 tests par fréquence et série au total.
- `surface.f32` : 128 instants [368 ; 384[ s, interpolation linéaire entre
  états Rust, en mètres, flottants 32 bits petit-boutistes par temps, Z, X.
  Ce sont les 5 041 cotes à chaque image, pas une coupe répétée. Les contrôles
  ponctuels comparent la même interpolation, arrondie en simple précision.
  Le dernier argument optionnel du script écrit les deux fichiers pour
  [l'atelier](../apps/web/atelier/temoins/direction). Comparer les empreintes.

**Atelier.** Voir [les choix 3D et d'interaction](ATELIER_3D_LEM.md).
Le bouton Bassin de houle ouvre la relecture du calcul complet. Le CSV du
point cliqué ne représente que les 16 dernières secondes. Les Hm0 affichés
sont ceux de la fenêtre de 128 s, et non des 16 secondes du lecteur. Pour
les tests navigateur, démarrer les deux services de [CAP_LEM](CAP_LEM.md#reprise).

```sh
node node_modules/typescript/bin/tsc -p apps/web/atelier/tsconfig.json
node node_modules/vite/bin/vite.js build apps/web/atelier
node tests/e2e/atelier-p01.mjs
node tests/e2e/canal-p01.mjs
node tests/e2e/houle-p01.mjs
```

Recette du jalon : 6 tests de l'exemple Rust, TypeScript, build et trois
parcours Playwright réussis en 1366 × 768 et 390 × 844. Le contrôle du bassin
inclut un clic hors des cinq sondes, les 128 valeurs CSV correspondantes,
les cinq lectures, un changement de gain et un fichier altéré. Le champ
de 2 580 992 octets est demandé à l'ouverture du bassin. Vite signale un
bloc JS principal de 775,70 ko avant compression, 215,85 ko compressé.
Les essais sur Chromium logiciel ne qualifient pas les performances GPU.
