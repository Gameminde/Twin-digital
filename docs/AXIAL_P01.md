# LEM | P01.2g · Distinguer retour physique et artefact numérique

**[C] Bassin numérique vide, fond plat de 10 m, raie isolée de 8 s à incidence normale.**
Aucun port, aucune observation de terrain. Le retour apparent dans ce cas ne
caractérise **aucun ouvrage**. Le protocole ne change ni le solveur de production,
ni le lecteur de houle, ni les seuils de [P01.2e](DIRECTION_P01.md).

## Ce qu'il faut conserver ou absorber

| Domaine | À conserver | À éviter |
| --- | --- | --- |
| Maquette | Retour de l'ouvrage étudié et interactions dans le bassin portuaire | Nouvelle réflexion de ce retour sur la palette, les murs artificiels et la plage terminale |
| Site réel 1:1 | Réflexion, diffusion et dissipation sur les fonds, côtes et ouvrages, y compris les réflexions multiples | Attribuer tout signal de sens opposé à une seule digue |
| Domaine numérique 1:1 | Entrées physiques du large et retours créés à l'intérieur | Retour depuis une frontière ouverte artificielle, modes de grille et absorption qui déborde sur la zone d'intérêt |

L'échelle géométrique ne détermine pas si une frontière est physique.
Sur un site réel, une onde sortie du domaine peut aussi rencontrer une côte
extérieure et revenir : inclure cet obstacle ou représenter le forçage extérieur.
Ne pas absorber à la passe du port, qui appartient à la physique étudiée.

- **Batteur.** Les essais d'[Aalborg](https://vbn.aau.dk/ws/portalfiles/portal/293581110/Active_Absorption_of_Nonlinear_Irregular_Waves.pdf)
  distinguent le retour vers la palette de sa re-réflexion. Une sonde proche,
  la réponse attendue à la commande, le délai, la distance à la palette et un
  filtre causal peuvent servir à corriger le mouvement. Une élévation isolée,
  sans référence ni modèle, ne sépare pas à elle seule deux ondes inconnues.
- **Mer.** À Monterey, [Collins et al. (2024)](https://agupubs.onlinelibrary.wiley.com/doi/10.1029/2023JC020177)
  ont observé des moyennes de réflexion énergétique de 0,03 à 0,22 selon les
  rivages, sur la bande de mer du vent et de houle. Ce n'est ni un rapport
  d'amplitudes ni une valeur de projet à transposer. Voir également les
  [mesures sur la digue perméable de Chabahar](https://www.sciencedirect.com/science/article/pii/S0141118721002522).
- **Numérique.** [SWASH, BTYPE WEAK et SPONGELAYER](https://swash.sourceforge.io/online_doc/swashuse/swashuse.html)
  distingue frontière faiblement réfléchissante et couche d'absorption
  ajoutée au domaine. [Higuera](https://arxiv.org/abs/1810.03492) étend
  l'absorption active à profondeur finie en RANS. Ce n'est pas directement
  une condition pour notre débit intégré sur la profondeur.
  [Génération interne en modèles de Boussinesq](https://www.sciencedirect.com/science/article/pii/S0378383905001481) :
  la forme de la source et le schéma de discrétisation importent.

### Dans LEM

Le [code](../crates/physics/src/solveur_celeris.rs) additionne une source gaussienne
à l'équation de continuité. Pas de palette physique. Les extrémités associent
amortissement linéaire, diffusion et une condition de radiation sur cellules
fantômes avec q = ±√(gh) η. Ici √(gh) ≈ 9,90 m/s, contre ω/k ≈ 8,86 m/s
pour cette fréquence. Cet écart motive un essai, mais ne donne pas le
coefficient de réflexion de la frontière complète. On ne remplace pas √(gh)
par une constante unique pour toute une mer irrégulière.

## Protocole reproductible

À la racine, choisir des destinations inexistantes. Réutiliser le répertoire
de [P01.2f](LATERALES_P01.md) s'il est disponible.

```sh
cargo test --locked --release -p lem-physics --example generation_p01
cargo run --locked --release -p lem-physics --example generation_p01 -- --laterales laterales
cargo run --locked --release -p lem-physics --example generation_p01 -- --axial axial
node scripts/analysis/check-axial.mjs axial laterales
```

1. Reprendre **sans_16**, amortissement latéral retiré et parois X conservées.
   Contrôler les 17 sondes × 2 048 instants à 8 Hz par identité des fichiers.
   Demi-pas : seule la durée du pas varie (0,107713 à 0,053857 s).
2. À demi-pas commun, passer de 71 à 107 puis 139 centres physiques par axe.
   Les faces sont à ±157,778 m, et non sur les centres fantômes à ±160 m
   du cas initial. Les coordonnées des sondes, le centre de la source
   (−102,222 m), son gain, sa phase, son enveloppe et les profils amortissants
   restent définis en mètres. La discrétisation de ces profils change.
3. **Éloigné** : ajouter 12 mailles à chaque extrémité Z de la grille grossière.
   **Extension** : en ajouter 18 à chaque extrémité de la grille intermédiaire.
   Déplacer les absorbeurs avec les extrémités. **Éponges** : même géométrie
   qu'Extension mais élargir les deux absorbeurs vers l'extérieur en gardant le
   début de chaque couche à sa position avant extension.
4. **Source** : repartir d'Éloigné, doubler la largeur gaussienne et conserver
   la somme discrète des poids. Le facteur de phase du forçage s'annule en
   projection sur +k ; ni la projection sur −k ni le contenu de courte longueur
   d'onde ne sont imposés. Pas de recalage sur les sondes.

Le [banc Rust](../crates/physics/examples/generation_p01/axial.rs) vérifie à chaque
pas l'uniformité en X de η et qz, rejette subdivisions, corrections de rive,
écrêtages ou défaut volumique brut supérieur à 0,01 m³. Les fichiers
`*_axe.csv` contiennent toutes les colonnes physiques suivant Z, en m et m²/s,
avec temps en s ; `*_grille.csv` donne les positions et profils effectivement
appliqués. Interpolation temporelle linéaire puis spatiale pour les sondes
hors nœud. Projection complexe exp(−iωt), blocs [128,256[ et [256,384[ s.

### Contrôles indépendants de l'ajustement

- Le [contre-calcul Node](../scripts/analysis/check-axial.mjs) relit chaque série.
  Sur S01 à S12, ajuster C(z) = A exp(−ikz) + B exp(ikz), k prescrit par
  la source. Il n'y a que **quatre** positions Z distinctes dans cet ajustement.
  Prédire S13 à S17, **trois** Z distincts, sans réajuster. Conserver les
  seuils précédents ; Kr apparent = |B/A| seulement en cas de succès.
- Pour tout k réel, S = C13 + C15 et M = (C14 + C16 + C17)/3 doivent vérifier
  S = 2 cos(k ΔZ) M. Sur les données, la distance de S à la droite engendrée
  par M est au plus √(10/3) fois la norme des cinq erreurs (Cauchy-Schwarz).
  Cette borne interdit même un simple recalage de k lorsque la borne relative
  dépasse 5 %. Elle ne mesure pas l'erreur globale du solveur.
- Sur [−70,70] m, hors source et éponges, prédire le débit par continuité
  linéaire Q = (ω/k) [A exp(−ikz) − B exp(ikz)]. Comparer au débit brut
  projeté sans l'utiliser pour ajuster A ou B. Contrôle de cohérence interne,
  pas une seconde expérience ni un nouveau critère de publication.
- Sur cette même zone, caractériser le champ complet par une fenêtre de Hann.
  Balayer +[0,7k ; 1,3k] pour le pic long puis, après retrait d'un ajustement
  séparé à k sur le profil, 2 à 4 mailles dans les deux sens pour le pic court.
  Le retard apparent est (k_pic − k) × 100 en radians, converti en degrés.
  Fenêtre de moins de deux longueurs d'onde : indicateur sensible au retour,
  pas une célérité exacte. Aucun profil filtré ne remplace les mesures.
- Diagnostic théorique simplifié : sur fond constant, dérivée première centrée
  D = sin(κ Δ)/Δ, opposé du laplacien L = 4 sin²(κ Δ/2)/Δ². Pour le noyau
  dispersif centré, ω² = gh D² (1 + h² L/15)/(1 + 0,4 h² L).
  Deux racines positives sont recherchées de part et d'autre de π/(2Δ).
  Ce modèle exclut notamment le limiteur, le supplément de pente, la diffusion,
  les bords et l'intégration temporelle. Un pic proche de la seconde racine est
  un indice de mode de grille ; son signe ne suffit pas à identifier le sens
  de transport de l'énergie.

## Résultats du banc

Écarts relatifs de prédiction de la cote et du débit en %. Pic court en mm,
longueur en mailles ; retard apparent en degrés pour 100 m. Kr en % d'amplitude,
pas d'énergie. Sondes et profils toujours bruts.

| Essai | Δz (m) | Cote | Débit | Pic court | Mailles | Retard | Kr apparent |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Témoin | 4,444 | 65,00 | 51,87 | 7,325 | 2,619 | +13,97 | refus |
| Demi-pas | 4,444 | 65,18 | 51,89 | 7,348 | 2,619 | +13,97 | refus |
| Intermédiaire | 2,949 | 2,85 | 2,75 | 0,254 | 2,409 | +1,27 | 13,74 |
| Fin | 2,270 | 1,91 | 1,90 | 0,060 | 2,312 | −1,78 | 14,58 |
| Éloigné | 4,444 | 53,40 | 47,04 | 7,288 | 2,619 | +12,95 | refus |
| Extension | 2,949 | 2,78 | 2,74 | 0,275 | 2,409 | +0,76 | 13,10 |
| Éponges | 2,949 | 2,67 | 2,65 | 0,256 | 2,409 | +1,02 | 1,73 |
| Source | 4,444 | 10,21 | 11,68 | 0,574 | 2,619 | +10,16 | refus |

**Maillage.** La borne relative du témoin vaut 10,76 %. La seconde racine du
schéma simplifié prédit 2,621, 2,408 et 2,310 mailles. La concordance avec les
pics observés et la sensibilité à la largeur du générateur sont compatibles avec
l'excitation d'un mode numérique. Doubler la largeur ne suffit pas à rendre
la grille grossière interprétable. Pas de convergence démontrée : le retard
change de signe et le résidu sur l'axe remonte de 1,24 à 1,39 %.

**Bords.** À emprise identique, Extension → Éponges fait passer le retour de
4,965 à 0,618 mm et l'incident de 37,905 à 35,774 mm. La cible de cette seule
raie, déduite du gain D par inversion de la loi du générateur
A = D √(π/β) exp(−k²/(4β))/(2 cg), est de 34,172 mm. Ce n'est pas la
consigne Hm0 de l'ensemble des raies. Écart incident : +10,92 à +4,69 %.
Les deux extrémités changent ensemble : on ne peut pas attribuer séparément
le retour à l'amont ou à l'aval. Aucun essai de boucle active dans ce lot.

**Recette.** 194 tests de bibliothèque Rust et les exemples passent, dont
9 tests de generation_p01. Le contre-calcul contrôle 278 528 valeurs de sonde
et la référence P01.2f, ainsi que des ondes exactes, deux sens de parasite
et une inversion de débit. Défaut volumique brut maximal < 0,0012 m³.

**P01.2h.** Isoler les deux bords, vérifier le réglage élargi sur plusieurs
grilles et périodes. Sur le même domaine, exiger un faible retour à vide et
conserver le retour d'une paroi réfléchissante connue. Mesurer amplitude,
phase, débit, volume et sensibilité au déplacement de la frontière. Tester
une condition active dispersive seulement avec ces témoins ; pas d'absorption
à l'intérieur de la zone utile. Les cas obliques et la diffraction restent distincts.
