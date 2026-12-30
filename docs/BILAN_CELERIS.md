# P01.2a | Où passe l'eau ?

**Historique des chiffres.** Les tableaux et les exemples chiffrés de cette
page décrivent la version `3883e77`, avant correction des parois latérales.
Les commandes exécutent le code de la révision courante. Voir le
[rejeu après correction et les mesures de retour apparent](ONDE_NORMALE_P01.md#rejeu-des-cas-précédents).

**Décision : contrôle numérique en eau libre, pas de qualification d'un port.**
La même impulsion laisse 5 604 J dans la cuve fermée et 153 J dans le cas ouvert
après environ 35 s. Le fond est identique et il n'y a aucune digue. On ne peut
donc pas déduire la protection d'un ouvrage de la seule baisse d'agitation.
L'énergie considérée ici est hydrostatique ; la réflexion reste à mesurer.

## Reproduire

Depuis la racine du dépôt, en conservant l'identifiant Git de l'exécution :

```sh
git rev-parse HEAD
cargo test --locked --release -p lem-physics --lib solveur_celeris::bilan
cargo test --locked --release -p lem-physics --example bilan_celeris
cargo run --locked --release -p lem-physics --example bilan_celeris -- essai-p012a
```

Le dernier argument désigne un **nouveau** dossier. Sans lui, seule la synthèse
est imprimée. On obtient une synthèse de cinq lignes et une chronologie par cas
(état initial puis 320 pas nominaux). Séparateur point-virgule, point décimal,
temps de simulation en secondes. Les valeurs sont cumulées depuis t = 0 sauf
stocks, énergies instantanées, temps et maxima. La colonne `sous_pas` inclut
les subdivisions de stabilité ; les maxima sont actualisés à chaque sous-pas.
Deux lignes de même numéro ne sont pas forcément au même temps physique.

## Essais synthétiques [C]

Grille 72 × 72 sur 320 × 320 m, niveau 0 m ZH, période de pic de configuration
8 s, direction 0°. Fond horizontal à −10 m ou plage analytique du solveur.
Le [protocole exécutable](../crates/physics/examples/bilan_celeris.rs) précise
les champs initiaux. L'[instrumentation](../crates/physics/src/solveur_celeris/bilan.rs)
utilise le pas du [solveur temps réel](../crates/physics/src/solveur_celeris.rs)
avec champs en f32 et comptabilité en f64, sans reconstruction depuis les images.

| Cas | t final (s) | Sous-pas | Max. écart brut (m³) | Énergie initiale → finale (J) |
| --- | ---: | ---: | ---: | ---: |
| Plage au repos, fermée | 34,644 | 320 | 0 | 0 → 0 |
| Impulsion fermée | 34,954 | 320 | 5,32 × 10⁻⁶ | 5 684,17 → 5 603,50 |
| Impulsion ouverte | 34,954 | 320 | 1,71 × 10⁻⁶ | 5 684,17 → 153,20 |
| Génération depuis le repos | 34,954 | 320 | 1,53 × 10⁻⁵ | 0 → 1 015 239 |
| Jet de rive, fermé | 34,644 | 379 | 5,31 × 10⁻⁴ | 1,14044 × 10⁹ → 4,92362 × 10⁸ |

L'impulsion est une surélévation gaussienne centrale de 2 cm, écart-type 30 m,
sans débit initial. Le jet de rive est une forte perturbation artificielle vers
la plage. Ce cas exerce la subdivision du pas, pas une comparaison de remontée
à une mesure. La génération demande Hm0 = 0,20 m ; **ce n'est pas le Hm0 obtenu**.
Le banc n'amorce ni vagues, ni écume, ni variance spectrale initiale. La session
historique garde son amorçage pour le prototype ; il ne peut servir de preuve
d'arrivée d'une onde. L'essai court inclut la rampe et moins d'un cycle complet
de répétition du spectre.

Aucun des cinq cas n'a déclenché l'écrêtage de surface ou la redistribution :
les maxima bruts et résiduels coïncident ici. Les [tests spécifiques](../crates/physics/src/solveur_celeris/bilan/tests.rs)
forcent ces mécanismes séparément. Les seuils de non-régression de l'exemple
(0,01 m³ sur chaque maximum, aucune surface écrêtée, niveaux d'énergie distincts
en ouvert et fermé) contrôlent ces cas seulement. Ils ne constituent ni norme
de projet, ni limite d'incertitude sur un site réel.

## Lire les volumes

Les cellules extrêmes servent aux conditions aux limites. Le volume dynamique
ne porte que sur les cellules intérieures de continuité : 70 × 70 surfaces de
(320/71)² m². Sur fond plat, le stock au repos vaut 995 358,06 m³, pas les
1 024 000 m³ de la géométrie entière. Ne pas comparer directement au bilan
statique de l'atelier. La future grille de site devra raccorder les **faces**
aux limites physiques pour ne pas modifier silencieusement l'emprise.

- Stock V = Σ h Δx Δz, h = h₀ + η. Le banc exclut ouvrages, navire et barrage.
- Sur les bords −Z et +Z, les débits sortants sont respectivement −Σ F_sud Δx
  et +Σ F_nord Δx. Ce sont les flux de face réellement appliqués, pas des
  vitesses prises à une sonde. Les côtés X ont un flux de masse nul.
- La source est Σ S Δx Δz avec rampe et composantes liées. Les débits de bord
  et de source sont intégrés avec les poids AB1, AB2 ou AB3 et le pas effectif.
  L'éponge de surface ajoute Σ (η_après − η_avant) Δx Δz, signé.
- Défaut brut = V − V₀ + sorties − générateur − éponge. Le résidu retranche
  encore les variations liées à la redistribution, à l'effacement local de
  l'historique et à l'écrêtage. **Toujours examiner les deux** : expliquer une
  création d'eau ne la rend pas acceptable.

Exemple ouvert : le volume baisse de 101,684 m³. Les deux frontières évacuent
11,165 et 13,803 m³ ; l'éponge retire 76,716 m³. Dans l'essai de génération,
la source oscillante présente un cumul signé de −295,884 m³ sur cette fenêtre.
Un bilan fermé ne prouve donc pas l'absence de biais de niveau. Contrôler le
niveau moyen après la rampe sur des périodes complètes.

## Énergie et limites

Référence hydrostatique : [Fjordholm, Mishra et Tadmor, §1.1 et §4](https://math.umd.edu/~tadmor/references/files/Fjordholm_Mishra_Tadmor_SW%2Btopography_revised.pdf).
Pour un fond fixe, on retranche la référence de niveau et l'état de repos.
Avec ρ = 1 025 kg/m³, g = 9,80665 m/s², p = h u et b la cote du fond :

```text
Ep = ρ g Σ [η²/2 + max(b − niveau, 0) h] Δx Δz
Ec = ρ Σ [(px² + pz²)/(2h)] Δx Δz       si h > 0
```

Une cellule sèche ne porte pas de débit. L'énergie potentielle inclut la levée
au-dessus du niveau de repos sur les terres mouillées. Le banc isole la variation
cinétique du frottement de fond, celle de l'amortissement linéaire du débit et la
variation potentielle de l'amortissement de surface. Les pertes sont positives.
La variation non attribuée est Δ(Ep + Ec) plus ces trois pertes. Elle comprend
notamment travail du générateur, flux de bord, dispersion, variation cinétique
liée au changement de hauteur, viscosité, déferlement et effets numériques.

**Le bilan énergétique n'est pas fermé.** En cuve fermée, ΔE = −80,67 J
dont 1,24 J de perte par frottement isolée et −79,43 J non attribués.
Ne pas appeler ce reste « dissipation physique », ni déduire un coefficient
de réflexion du rapport des énergies finales. Les gains éventuels, la
convergence spatio-temporelle et la précision mixte restent à instruire.

## P01.2b | Houle locale après la rampe [C]

**Constat : la consigne de 20 cm ne représente pas la hauteur locale.**
Rejouer le [contrôle de génération](../crates/physics/examples/generation_p01.rs)
avec un nouveau dossier :

```sh
cargo test --locked --release -p lem-physics --example generation_p01
cargo run --locked --release -p lem-physics --example generation_p01 -- generation-p012b
```

Cas ouvert sur fond horizontal à 10 m, sans ouvrage, 320 × 320 m. Le passage à
73 × 73 nœuds met le centre sur une maille ; ne pas confondre cette grille avec
celle du bilan court. Les deux axes sont centrés sur le site. La ligne source
est à z ≈ −102,22 m ; les sondes sont hors source et hors éponge. La session
part du repos. Les 15 fréquences cibles sont les harmoniques 10 à 24 du cycle
nominal de 16 Tp = 128 s. Les directions diffèrent par fréquence. Les termes
liés de basse fréquence ne font pas partie de cette bande.

On écarte le premier cycle, rampe de 12 s comprise. Les deux cycles suivants
sont interpolés linéairement sur 1 024 points chacun (8 Hz). Pas de doublon
aux extrémités. Pour chaque signal de surface libre, on retire la moyenne et
on projette sur les 15 raies. La variance d'une raie positive vaut 2 |DFT/N|²,
la densité associée est cette variance divisée par Δf = 1/128 Hz.
Hm0 = 4 √m₀, avec m₀ la somme des variances dans la bande
([convention spectrale NOAA NDBC](https://www.ndbc.noaa.gov/faq/algorithm.shtml)).
La variance temporelle totale, y compris hors bande, est publiée séparément.
La période de pic correspond au maximum de la bande discrète, pas à un
ajustement continu. Le pas régulier et les fenêtres sont propres à cet essai.

| Sonde (x ; z) en m | Hm0 bande 128 à 256 s (cm) | 256 à 384 s (cm) | Écart à la consigne, dernier cycle | Pic (Hz) |
| --- | ---: | ---: | ---: | ---: |
| Amont (0 ; −44,44) | 25,941 | 25,944 | +29,72 % | 0,125 |
| Centre (0 ; 0) | 21,548 | 21,544 | +7,72 % | 0,1328125 |
| Aval (0 ; 44,44) | 24,955 | 24,949 | +24,74 % | 0,125 |
| Gauche (−44,44 ; 0) | 23,184 | 23,223 | +16,12 % | 0,125 |
| Droite (44,44 ; 0) | 23,866 | 23,864 | +19,32 % | 0,1328125 |

Les différences entre cycles restent sous 0,4 mm de Hm0 en bande.
Sur le dernier cycle, les niveaux moyens s'étendent de −0,245 à −0,155 mm.
La répétabilité n'est pas une preuve de justesse. Sont mélangées houle
incidente, réflexion, propagation oblique et réponse du schéma numérique.
Ne pas corriger la consigne par un multiplicateur ajusté sur le centre.

**Pièces** : `sondes_brutes.csv` aux 3 567 instants du solveur (état initial
compris), `sondes_8hz.csv` aux 2 048 instants analysés, `spectre.csv` avec
150 lignes et `synthese.csv` avec dix résultats. La variation intercycle
est vide pour le premier cycle. Les tests utilisent un signal analytique
à deux raies, une onde hors bande et un décalage constant, puis vérifient
le silence, les données invalides et les bornes d'interpolation.

## Suite

1. Expliquer l'écart à la consigne par des essais séparés, à commencer par
   une seule composante normale et une référence de propagation indépendante.
2. Isoler en propagation normale les contributions de la frontière et de
   l'éponge ; contrôler l'identifiabilité par bande avant de publier un Kr.
3. Tester plusieurs grilles et pas, comparer à une référence indépendante,
   séparer les termes d'énergie et qualifier la diffraction avant R/A/B.
4. Lier l'exécution à l'emprise et au repère de l'atelier, puis aux campagnes
   synchronisées. Aucun classement d'ouvrage à partir de ces cinq cas.
