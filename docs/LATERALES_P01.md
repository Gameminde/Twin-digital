# LEM | P01.2f · Effet des zones amortissantes latérales

**[C] Essais sur la grille synthétique P01.2e.** À 8 s et incidence normale,
retirer la composante latérale de l'amortissement rétablit l'uniformité
transversale aux sondes. La prédiction sur les cinq points réservés reste en
échec : **65,00 % d'erreur** pour un seuil de 5 %. Cela ne justifie ni de
désactiver les éponges du moteur ni de publier un coefficient de réflexion.

## Protocole apparié

Reprendre le [banc directionnel](DIRECTION_P01.md), la même grille de 73 × 73,
le même fond, les mêmes 17 sondes, les mêmes fenêtres et les mêmes contrôles
d'intégrité. Comparer trois raies libres isolées, sans composantes liées :
16 (8 s, 0°), 15 (128/15 s, +6,5°), 17 (128/17 s, −3,5°). Ce ne sont **pas**
trois angles à fréquence constante. Une paire ne modifie que les deux champs
d'amortissement, pas la géométrie, les parois, l'amplitude, la phase ou la
fréquence de la source.

- **Avec** : configuration strictement identique à chaque raie de P01.2e.
- **Sans** : [copier la valeur centrale](../crates/physics/src/solveur_celeris/bilan/direction.rs)
  de chaque ligne sur sa largeur pour le coefficient linéaire et la viscosité
  d'éponge. Conserver les extrémités amont et aval même dans les coins. Il
  reste deux parois latérales imperméables. Ce n'est pas un bassin infini.

Le script compare les signaux de référence, recalcule le diagnostic à deux
ondes par quadratures réelles et contrôle les gardes. Il mesure aussi :

1. **Écart transversal** : maximum du module de la différence entre un point
   excentré et celui de l'axe au même Z, après retrait de la phase kx X. Cinq
   sections de trois points ; deux points réservés isolés ne sont pas utilisés
   pour cette mesure. À 0° sans amortissement latéral, le script exige de plus
   l'égalité à 10⁻¹² m près sur chaque échantillon des dix paires.
2. **Défaut axial** : pour les amplitudes complexes C de S13, S14 et S15,
   le module de C13 + C15 − 2 cos(kz ΔZ) C14, avec ΔZ = 44,444… m.
   En substituant chaque exponentielle exp(±i kz Z), les deux voisines
   donnent exactement 2 cos(kz ΔZ) fois la valeur centrale. Cette identité
   ne nécessite pas d'ajuster A+ et A−. Sa violation exclut cette paire
   d'ondes au nombre d'onde prescrit ; sa satisfaction seule ne la prouve pas.
   Un contrôle analytique vérifie le zéro et l'effet d'une perturbation de 1 mm.

## Résultats du dernier cycle

Écarts transversaux et axiaux en mm. Résidu, erreur prédite sur les cinq
sondes réservées et variation intercycles en %. Les deux dernières colonnes
donnent l'amplitude et la phase au centre S14 (projection temporelle avec
exponentielle négative, phase en degrés). Ce ne sont pas des hauteurs Hm0.

| Cas | Transv. | Axial | Résidu | Prédiction | Variation | S14 (mm) | Phase (°) |
|---|---:|---:|---:|---:|---:|---:|---:|
| avec_16 | 15,377 | 29,115 | 23,827 | 82,189 | 0,032 | 23,976 | 34,978 |
| sans_16 | 0,000 | 15,210 | 14,826 | 64,998 | 0,039 | 31,412 | 32,591 |
| avec_15 | 11,511 | 18,819 | 21,339 | 39,862 | 0,021 | 27,037 | -95,901 |
| sans_15 | 5,933 | 17,776 | 12,385 | 37,295 | 1,817 | 26,645 | -98,562 |
| avec_17 | 17,254 | 13,483 | 31,986 | 31,335 | 0,031 | 32,813 | -143,046 |
| sans_17 | 4,159 | 7,478 | 22,966 | 27,208 | 0,390 | 34,742 | -152,189 |

**Six refus** : résidu et prédiction dépassent 5 % dans les six cas. À 0°
sans amortissement latéral, les amplitudes des trois points à Z = 0 sont
identiques (31,412 mm, phase 32,591°). Aucun écart transverse sur les
cinq sections à cette fréquence. Pourtant l'identité axiale échoue et
la prédiction reste mauvaise. Le problème ne peut donc pas se réduire à la
seule dissymétrie du champ en largeur. L'origine de l'écart axial n'est
pas encore établie. Aux deux incidences obliques, les écarts transversaux
diminuent sans s'annuler. La variation entre cycles augmente, notamment à
+6,5°. Il serait prématuré de recommander cette frontière en production.

## Reproduire

Créer d'abord les dossiers `temoin` et `direction` de [P01.2e](DIRECTION_P01.md).
Puis, depuis la racine du dépôt :

```sh
cargo test --locked --release -p lem-physics --example generation_p01
cargo run --locked --release -p lem-physics --example generation_p01 -- --laterales laterales
node scripts/analysis/check-direction.mjs direction temoin --laterales laterales
```

Sept tests de l'exemple passent. Le test à 100 pas exige une onde non nulle
et un champ uniforme sur les lignes physiques sans amortissement latéral.
Le vérificateur retrouve les mêmes paramètres et les mêmes 104 448 mesures
(3 × 17 × 2 048) pour les cas avec amortissement que dans P01.2e. Il vérifie
les 20 480 différences transversales du cas normal sans cet amortissement,
publie les phases après retrait du terme tangentiel et contrôle les six
diagnostics. Les deux fichiers du lecteur régénérés avec le mode standard
sont identiques à ceux du dépôt. Le site du laboratoire n'intervient pas.

**Suite :** instrumenter le profil axial complexe sur toute la zone libre,
distinguer composante de grille et erreur de phase, puis comparer pas et
résolution à faces fixes. En oblique, séparer l'influence des parois de la
forme de la source. Pas de recalage empirique de la hauteur sur S14.
