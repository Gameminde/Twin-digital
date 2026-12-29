# LEM · Conception P01 · Le port avant les travaux

Dossier de conception, décembre 2026. Les sections 1 à 17 décrivent la cible,
pas une liste de fonctionnalités déjà livrées. La section 18 documente le banc réalisé.

## Rejouer P01.0

Depuis la racine, avec le fichier de verrouillage du projet :

```sh
cargo test --locked --release -p lem-physics --lib qualification_p01
cargo run --locked --release -p lem-physics --example qualification_p01 -- target/p01-canal-01
```

Utiliser un nouveau dossier à chaque exécution ; le parent doit exister.
Sans argument, seule la synthèse est envoyée vers la sortie standard.
Le code est dans [qualification_p01.rs](../crates/physics/src/qualification_p01.rs)
et [la commande d’export](../crates/physics/examples/qualification_p01.rs).

- `bilan.csv` : deux lignes par maille, une par réseau. La phase est commune aux deux lignes. Les tests, et non l’export, appliquent les critères de non-régression.
- `sondes_200cm.csv`, `sondes_100cm.csv`, `sondes_50cm.csv` : numéro local à partir de zéro, temps physique depuis le départ (s), élévations (m) aux positions x du nom de colonne. Séparateur point-virgule, point décimal. Ne pas aligner par numéro entre grilles.
- Repères : 128, 140, 158, 178 m puis 224, 236, 254, 274 m. Analyser la fenêtre ]144 ; 192] s. Le contrôle artificiel ajoute 30 % de réflexion et +5° de phase, ainsi qu’une harmonique et un décalage moyen.
- Contre-calcul possible : ajuster, sur les quatre sondes de chaque réseau, les colonnes cos(ωt−kx), sin(ωt−kx), cos(ωt+kx), sin(ωt+kx), en prenant x relatif à la première sonde du réseau. Pour les coefficients a, b, c, d, le phaseur incident est a−ib, le réfléchi c−id. Ajouter k × 96 m à l’écart de phase aval moins amont, puis ramener à la valeur principale.

## 01. La digue calme-t-elle le bon endroit ?

Avant de construire une maquette ou de retenir un tracé, vérifier ce qui change au poste à quai, dans la passe et sur la plage voisine.

### Une étude pilote, trois états du même port

**R** décrit l’existant. **A** prolonge le musoir. **B** laisse la passe inchangée et traite la réflexion au quai. Chaque variante reprend les mêmes conditions au large, les mêmes points de comparaison et les mêmes incertitudes communes.

**I · Science, § 2**   Qu’est-ce qui justifie une conclusion ?<br>**II · Calcul, § 9**   Comment exécuter et rejouer l’étude sur station dédiée ?<br>**III · Monde 3D, § 13**   Comment concevoir, inspecter et décider dans le site ?

> **Statut.** Spécification de travail pour le LEM. Les exemples chiffrés sont analytiques ou fictifs. Aucune variante réelle n’est approuvée par ce dossier.

Références : [Cas de Hilo · USACE](https://www.poh.usace.army.mil/Portals/10/docs/Civil%20Works/Planning%20Assistance%20to%20the%20States/Hilo%20Bay%20PAS/2016%20Hilo%20Harbor%20Navigation%20Improvements.pdf?ver=sGV2zpksxVaNvzhO6RjxUQ%3D%3D#page=94), [Tsuruga · MLIT](https://www.hrr.mlit.go.jp/library/happyoukai/R6/c/c-06.pdf#page=1), [Jingtang · NHRI](https://nsgs.nhri.cn/kyjz/art/2026/art_f3ad45f012c441aebd8ca1642397798e.html), [Modřany · TA ČR](https://starfos.tacr.cz/en/vysledky-vyzkumu/RIV%2F68407700%3A21110%2F23%3A00369479), [Jumeau maritime de Singapour](https://www.mpa.gov.sg/maritime-singapore/innovation-and-r-d/maritime-digital-twin).

## 02. Construire le site mesuré

Une carte situe le projet. Seuls les levés contrôlés et leurs transformations documentées définissent le domaine de calcul.

| Lot traité | Contrat d’entrée | Contrôle qui peut bloquer |
| --- | --- | --- |
| Sondeur et topo | XYZ, GeoTIFF ou nuage classé. Date, emprise, densité, incertitude, unités, CRS horizontal et zéro vertical. | Contrôler les points communs, les recouvrements et les trous. Pas de fond à zéro par défaut. |
| ADCP | Profil u, v, w par cellule, position, profondeur, horodatage, validité, référence du cap. | Exclure contamination près des limites et cellules invalides. Vérifier la rotation instrument vers terre. |
| Houle, vent et eau | Série η, spectre directionnel ou états de mer documentés, marée, surcote, lacunes et fenêtre. | Ne pas additionner une marée déjà comprise dans un niveau mesuré. Conserver la convention angulaire. |
| Ouvrage et sol | Axe, sections, crêtes, pieds, talus, porosité, matériau, granulométrie et historique des dragages. | Refuser les volumes impossibles. Une texture de roche ne définit ni frottement ni réflexion. |
| Navire et poste | Carène, tirant, masse, inertie, route, propulsion, amarres et défenses selon l’étude. | Sans données navire, publier l’agitation au poste, pas un mouvement de coque. |

### Un contrat commun, avant le premier calcul

Archiver le fichier traité tel que livré, y compris les exports HYPACK. Créer une dérivation traçable : empreinte, logiciel, opérateur, transformations, date et masque qualité. Localement, x est l’est, y le nord, z le haut, en mètres. Le fond z<sub>b</sub> et la surface η partagent le zéro du projet. H = max(η − z<sub>b</sub>, 0).

Temps absolu UTC si attesté, plus secondes depuis une origine explicitée. Une horloge relative seule ne synchronise pas deux appareils. Conserver les échantillons natifs et signaler toute interpolation.

> **Test cardinal.** Une houle venant du nord se propage au sud. Pour un azimut de provenance α compté dans le sens horaire depuis le nord vrai, la propagation horizontale vaut (−sin α, −cos α). Un courant « vers » le nord suit (0, +1).

Références : [OHI · S-44](https://iho.int/uploads/user/pubs/standards/s-44/S-44_Edition_6.2.0_adopted.pdf#page=6), [NOAA · QARTOD courants](https://cdn.ioos.noaa.gov/media/2017/12/qartod_currents_manual.pdf#page=14), [Copernicus · directions](https://help.marine.copernicus.eu/en/articles/5046685-direction-conventions-of-currents-wave-and-wind-in-copernicus-marine-products), [PROJ · topocentrique](https://proj.org/en/stable/operations/conversions/topocentric.html).

## 03. Du large au pied de la digue

Un seul moteur de projet peut orchestrer plusieurs régimes physiques. Le passage de l’un à l’autre doit être mesurable.

| Question | Modèle candidat | Ce qu’il ne prouve pas |
| --- | --- | --- |
| Que reçoit le site ? | Transport spectral de l’action. Vent, bathymétrie, marée, courants, frottement et déferlement. | Un spectre seul ne fournit pas la phase de chaque crête ni le clapotis exact devant un mur. |
| Quel courant traverse la passe ? | Saint-Venant 2DH si la moyenne verticale suffit. Modèle 3D si stratification ou cisaillement significatifs. | Le vecteur moyen n’est pas une vitesse à la quille. Vérifier les profils ADCP. |
| Quelle agitation au quai ? | Résolution de phase. Comparer Boussinesq dispersif à une référence non hydrostatique multicouche. | Domaine en kh, pentes, déferlement et réflexion à qualifier. Pas d’extrapolation aux impacts. |
| Quelle charge locale ? | Domaine réduit RANS avec surface libre VOF si nécessaire, après examen de méthodes empiriques applicables. | Résolution des blocs, turbulence, air entraîné et échelle du temps limitent les pressions extrêmes. |

### Interface entre deux domaines

Définir une ligne d’échange au large des réflexions dominantes. Exporter niveau moyen, courant, spectres par fréquence et direction avec leurs unités et leur heure. Reconstruire les composantes cohérentes le long de la frontière et enregistrer les phases tirées.

Mesurer dans le recouvrement la variance et le flux normal par bande. Séparer onde incidente et onde sortante. Écarter les doubles apports de niveau, de courant induit ou de dissipation. Commencer avec un transfert à sens unique, puis tester la sensibilité au déplacement de la frontière.

> **Décision.** OpenFOAM, SWAN et SWASH sont des références de comparaison possibles. Aucun n’est imposé à l’utilisateur à l’exécution. L’étude d’une méthode ne vaut ni reprise de code ni transfert de validation.

Références : [SWAN · limites](https://swanmodel.sourceforge.io/online_doc/swanuse/node4.html), [SWASH · capacités](https://swash.sourceforge.io/features/features.htm), [Delft3D FM](https://www.deltares.nl/en/software-and-data/products/delft3d-flexible-mesh-suite), [OpenFOAM · vagues](https://doc.openfoam.com/2306/tools/processing/models/wave/), [Licence](https://openfoam.org/licence/).

## 04. Ce que conserve chaque calcul

Ces équations définissent les quantités à contrôler. Les fermetures, les conditions aux limites et la discrétisation restent à qualifier séparément.

### 01   Action des vagues au large

N = E / σ<br>∂ₜN + ∇·[(c<sub>g</sub> + U) N] + ∂<sub>σ</sub>(c<sub>σ</sub> N) + ∂<sub>θ</sub>(c<sub>θ</sub> N) = S / σ

E désigne ici la densité spectrale de variance, σ la pulsation intrinsèque positive, U le courant et c<sub>g</sub> le vecteur vitesse de groupe relative. Les vitesses spectrales sont dσ/dt et dθ/dt. S regroupe les sources dans la même convention que E. Convertir les densités en Hz et radians avec leur jacobien.

### 02   Circulation intégrée sur la verticale

∂ₜH + ∇·(H u) = q<br>∂ₜ(H u) + ∇·(H u ⊗ u + ½ g H² I) = −g H ∇z<sub>b</sub> + F

Fond fixe, densité constante. u est la vitesse moyenne horizontale, q le débit surfacique en m/s. F est le bilan des sources de quantité de mouvement par masse volumique, en m²/s² : vent, fond, rotation, apport de débit et action des vagues si activés.

Volumes finis conservatifs. À η constante et u nul, pression et pente doivent se compenser. Suivre la positivité de H et quantifier tout volume modifié au mouillage ou à l’assèchement.

### 03   Dispersion et structure verticale

∇·v = 0   ;   p − p<sub>atm</sub> = ρ g (η − z) + p′

v est tridimensionnel. Dans une approche non hydrostatique incompressible, résoudre aussi le mouvement vertical et la correction p′ avec conditions au fond et à la surface. Mesurer le résidu de divergence et la sensibilité au nombre de couches. Cette décomposition seule ne ferme pas le système.

Références : [SWAN · transport](https://swanmodel.sourceforge.io/online_doc/swantech/node12.html), [USACE · équations 2D](https://www.hec.usace.army.mil/confluence/hecras/beta/technical-reference/hydraulic-equations/shallow-water-equations), [SWASH · formulation](https://swash.sourceforge.io/online_doc/swash.pdf).

## 05. Une crête en avance de 5,94 s

Même un maillage extrêmement fin ne répare pas une mauvaise hypothèse physique. Exemple linéaire, sans courant, fond uniforme de 10 m.

ω = 2π/T   ;   ω² = g k tanh(kh)   ;   L = 2π/k<br>c = ω/k   ;   c₀ = √(gh)   ;   erreur = 100 (c₀/c − 1)

Résolution de la racine positive avec g = 9,80665 m/s² et h = 10 m. La colonne de droite mesure l’excès de vitesse de phase si l’on remplace la dispersion d’Airy par la limite hydrostatique c₀ = 9,9029 m/s.

| Période T | Longueur L | Vitesse c | Temps sur 500 m | Erreur de c₀ |
| --- | --- | --- | --- | --- |
| 5 s | 36,58 m | 7,317 m/s | 68,34 s | +35,35 % |
| 8 s | 70,88 m | 8,860 m/s | 56,43 s | +11,76 % |
| 12 s | 113,28 m | 9,440 m/s | 52,97 s | +4,91 % |
| 20 s | 194,73 m | 9,736 m/s | 51,35 s | +1,71 % |
| 40 s | 394,45 m | 9,861 m/s | 50,70 s | +0,42 % |

À 8 s, une crête parcourt 500 m en 56,43 s contre 50,49 s selon la limite longue. Ce calcul suit une phase, pas l’arrivée d’un train de vagues : l’enveloppe se propage à la vitesse de groupe dω/dk. Une animation calée sur c₀ présenterait le même défaut, même à 120 images/s.

### Et dans un bassin fermé au fond ?

Pour une entrée idéalisée ouverte et un fond de bassin réfléchissant, un canal rectangulaire de longueur 600 m à profondeur constante donne un premier ordre de grandeur T₀ ≈ 4 × 600 / √(gh) = **242,35 s**. Le vrai port exige un balayage fréquentiel, une bathymétrie mesurée et la prise en compte des pertes.

> **Premier essai de logiciel.** Envoyer une onde de faible hauteur dans un canal plat. Mesurer indépendamment amplitude et phase aux sondes, répéter sur trois grilles et conserver les écarts signés. Une courbe théorique seule ne teste pas le solveur.

Références : [SWASH · propagation](https://swash.sourceforge.io/online_doc/swash.pdf), [Coastal Wiki · modes de seiche](https://www.coastalwiki.org/wiki/Seiche), [NASA · vérification](https://www.grc.nasa.gov/www/wind/valid/tutorial/verassess.html).

## 06. Vérifier ce qui entre et ce qui sort

Une baisse de hauteur peut venir de l’ouvrage, d’une éponge trop proche ou d’une dissipation numérique. Les distinguer avant toute comparaison.

### Forçage irrégulier reproductible

aᵢⱼ = √(2 Sᵢⱼ Δfᵢ Δθⱼ)   ;   m₀ = Σ Sᵢⱼ Δfᵢ Δθⱼ<br>η(x,t) = Σ aᵢⱼ cos(kᵢⱼ·x − ωᵢ t + φᵢⱼ)   ;   Hₘ₀ = 4√m₀

Approximation linéaire sans courant, S unilatéral en m²/Hz/rad. Enregistrer spectre, bornes de classes, phases, version du générateur, rampe et intervalle utile. Forcer des débits compatibles avec η. Hₘ₀ est spectral, pas la hauteur maximale d’une vague.

| Contrôle | Expérience minimale | Résultat à archiver |
| --- | --- | --- |
| Génération | Sans ouvrage, repérer l’arrivée du groupe puis exclure la rampe. Comparer les bandes visées et produites. | Spectre, Hₘ₀, période, direction et biais de niveau. |
| Absorption | Plusieurs jauges non équidistantes hors éponge. Inverser les composantes ±k si la propagation est 1D. | Kᵣ = √(m₀ réfléchi / m₀ incident), conditionnement par bande. Écarter les fréquences non identifiables. |
| Masse | V = ∫ H dA. Avec flux frontière Q sortant positif, calculer ΔV + ∫Qdt − ∫∫q dA dt. | Résidu en m³, dérive et bilan des corrections. Inclure les zones forcées. |
| Énergie | Suivre ΔE + sorties − entrées + pertes − travail extérieur pour le modèle choisi. | Tracer séparément dissipation physique, absorption imposée et résidu numérique. |

> **Piège.** Un écart de phase entre deux sondes n’isole pas l’onde incidente. En présence d’une réflexion, l’appeler « vitesse apparente ». En 2D oblique, utiliser un réseau adapté et une analyse directionnelle.

Références : [NOAA · spectres](https://www.ndbc.noaa.gov/wavemeas.pdf#page=14), [USACE · FUNWAVE](https://cirp.usace.army.mil/techtransfer/discussions/FY25/CIRP_TD_Funwave_Guidance_20250909.pdf#page=8), [SWASH · limites](https://swash.sourceforge.io/online_doc/swashuse/swashuse.html).

## 07. Un quai calme peut rester inutilisable

L’étude d’agitation alimente les autres métiers. Elle ne suffit ni pour garantir une manœuvre ni pour dimensionner des amarres.

### Entrée E1 : passage et manœuvre

Sur une route orientée, projeter U sur la tangente et sur sa normale. Calculer la garde géométrique verticale min(z<sub>coque</sub> − z<sub>fond</sub>) sous l’empreinte à chaque instant, dans le même référentiel. Inclure enfoncement dynamique, assiette et mouvements une fois seulement. Séparer les marges pour sondage et exploitation.

Une route prescrite teste un gabarit. Une trajectoire prédite requiert efforts hydrodynamiques, hélice, gouvernail, vent, effets de berge et commande, puis confrontation à des essais de manœuvrabilité.

### Postes P1 et P2 : six degrés de liberté

(M + A∞) ξ̈ + ∫₀ᵗ K(t − τ) ξ̇(τ) dτ + C ξ<br>= F<sub>exc</sub> + F<sub>visc</sub> + F<sub>vent,courant</sub> + F<sub>amarres,défenses</sub>

Forme à mémoire de radiation, autour d’un équilibre et à vitesse d’avance nulle. Fournir masse, inerties, raideur hydrostatique, excitation et coefficients hydrodynamiques compatibles. Définir axes, origine, radians, bras de levier et précontraintes. Pour la dérive lente, évaluer les efforts de second ordre.

Comparer mouvements au point de chargement, tensions et compressions aux critères du poste. Un capteur de roulis, tangage et pilonnement ne valide pas les six composantes.

### Plage et digue : horizons distincts

Pour un lit non cohésif et un flux solide volumique total q<sub>s</sub> sans source, (1 − n) ∂ₜz<sub>b</sub> + ∇·q<sub>s</sub> = 0. Avec n la porosité, confronter les volumes à des levés répétés. Traiter séparément le franchissement, la stabilité de la carapace et l’affouillement. Une scène de tempête ne démontre pas une évolution annuelle.

Références : [PIANC 121](https://www.pianc.org/publication/harbour-approach-channels-design-guidelines/), [PIANC 212](https://www.pianc.org/publication/criteria-for-acceptable-movement-of-ships-at-berths/), [AMSA · garde](https://www.amsa.gov.au/safety-navigation/navigating-coastal-waters/under-keel-clearance-management-coastal-pilots), [ITTC · manœuvre](https://www.ittc.info/media/11868/75-02-06-03.pdf), [Radiation](https://www.orcina.com/webhelp/OrcaFlex/Content/html/Vesseltheory%2CImpulseresponseandconvolution.htm), [MoorDyn](https://moordyn.readthedocs.io/en/latest/references.html), [USACE · Exner](https://www.hec.usace.army.mil/confluence/rasdocs/rassed1d/1d-sediment-transport-technical-reference-manual/sediment-continuity), [EurOtop](https://overtopping-manual.com/eurotop/downloads/).

## 08. Le droit de conclure

Chaque résultat garde son statut : analytique, vérifié numériquement, calibré, validé sur un domaine précis, ou hors domaine.

| Étape | Épreuve | Condition de passage |
| --- | --- | --- |
| V0 · unités | Cas cardinaux, transformation aller-retour, zéro, rotation d’un vecteur, horodatage irrégulier. | Écarts sous le budget du levé. Sinon isoler les données affectées. |
| V1 · code | Lac au repos, propagation sur fond plat, réflexion sur paroi, bassin résonant, mouillage et vidange. | Résidus, positivité, amplitude, phase, période propre. Seuils inscrits avant exécution. |
| V2 · solution | Trois mailles emboîtées, puis pas de temps varié séparément. Déplacer frontière et éponge. | Quantifier la sensibilité des indicateurs, pas celle des seules images. |
| V3 · terrain | Caler frottement et réflexion sur une partie des événements. Geler les paramètres. Comparer à des événements réservés. | Biais, erreur quadratique, déphasage, couverture d’incertitude par station et bande. |
| V4 · projet | Apparier R/A/B avec les mêmes phases, puis varier houle, niveaux, fond et matériaux. | Vérifier les critères de chaque métier et publier les événements qui inversent le classement. |

### Convergence et incertitude

Pour r constant, solutions grossière, moyenne et fine Q₁, Q₂, Q₃, p = ln |(Q₁−Q₂)/(Q₂−Q₃)| / ln r n’est interprétable qu’après examen du régime asymptotique. En cas d’oscillation ou de différences quasi nulles, montrer les valeurs brutes. Ne pas confondre précision numérique et erreur de modèle.

Évaluer Δ = Q<sub>variante</sub> − Q<sub>R</sub> par événement apparié. Donner distribution et sensibilité, sans convertir arbitrairement un ensemble de scénarios en probabilité annuelle. Des régimes absents des observations restent non validés.

> **Signature LEM.** Si une tolérance manque ou si l’incertitude englobe le seuil critique, le résultat reste indéterminé. Une maquette physique peut alors cibler précisément le mécanisme qui départage les variantes.

Références : [ITTC · vérification et validation](https://www.ittc.info/media/11950/75-03-01-01.pdf#page=12), [NASA · convergence](https://www.grc.nasa.gov/www/wind/valid/tutorial/verassess.html), [Modèles physiques · similitude](https://eprints.hrwallingford.com/id/eprint/821/1/HRPP509.pdf#page=21).

## 09. Un seul projet fait autorité

Le monde 3D est un instrument de conception et de lecture. Le calcul reste exécutable sans écran, et un résultat reste lisible après un changement de moteur graphique.

| Bloc | Responsabilité | Sortie contrôlable |
| --- | --- | --- |
| Catalogue local | Indexer sources immuables, dates, transformations, unités, droits et qualité. | Manifestes versionnés. Index SQLite local, fichiers volumineux séparés. |
| Site métrique | Transformer en repère de projet, conserver trous et ruptures, définir emprise et variantes. | Terrain physique et ouvrages paramétriques. Tuiles visuelles dérivées à part. |
| Noyau Rust | Vérifier les domaines, préparer la grille et les conditions, lancer les modules et contrôler les bilans. | Exécution sans interface, paramètres et version du code figés. |
| Exécuteur | Mettre en file, réserver mémoire et processeurs, arrêter proprement, reprendre si possible. | Journaux, progression physique, points de reprise, échec explicite. |
| Résultats | Échantillonner, agréger, calculer résidus, spectres et différences appariées. | Champs et sondes, qualité, rapport reproductible, empreintes. |
| Client 3D | Émettre des commandes en unités du projet et lire les mêmes résultats que le rapport. | Sélections, coupes, annotations et vues enregistrées. Aucun champ physique inventé. |

### Contrat d’une exécution

Une exécution référence le site, la variante, le maillage, les forçages et phases, les paramètres numériques, la précision, les versions, les sondes et les critères. Chaque modification scientifique crée une nouvelle identité. Une rotation de caméra ne déclenche aucun calcul.

> **Épreuve de cohérence.** Modifier la crête de A. Le résultat précédent reste consultable avec son ancienne géométrie, le nouveau est marqué « à recalculer ». R et B restent valables si leurs dépendances sont inchangées.

Références : [NetCDF · stockage](https://docs.unidata.ucar.edu/nug/current/file_structure_and_performance.html), [UGRID](https://ugrid-conventions.github.io/ugrid-conventions/), [OGC · 3D Tiles](https://www.ogc.org/standards/3DTiles/), [ParaView · Catalyst](https://docs.paraview.org/en/v5.13.2/Catalyst/).

## 10. Le coût d’une heure de mer

Estimation analytique sur un rectangle de 3 000 × 2 000 m entièrement mouillé. Il s’agit d’un budget de travail, pas d’un débit mesuré.

### Hypothèses, explicites et remplaçables

Grille carrée uniforme, h ≤ 15 m, |u| et |v| ≤ 2 m/s. Exemple de pas explicite hydrostatique 2D avec facteur prudent 0,5 sur la somme des vitesses caractéristiques par axe. Le solveur retenu devra fournir sa propre limite de stabilité.

N = 6 000 000 / Δx²   ;   Δt = 0,5 Δx / [2 (√(15g) + 2)]<br>Travail = N × ⌈3 600 / Δt⌉   ;   état = 20 × 8 N octets

| Δx | Cellules | Pas / heure | Cellules × pas | État (Gio) | Sortie (Gio) |
| --- | --- | --- | --- | --- | --- |
| 4 m | 375 000 | 50 863 | 1,91 × 10¹⁰ | 0,056 | 15,09 |
| 2 m | 1 500 000 | 101 725 | 1,53 × 10¹¹ | 0,224 | 60,35 |
| 1 m | 6 000 000 | 203 450 | 1,22 × 10¹² | 0,894 | 241,40 |
| 0,5 m | 24 000 000 | 406 900 | 9,77 × 10¹² | 3,576 | 965,60 |

_1 Gio = 2³⁰ octets. État indicatif de 20 scalaires double précision par cellule. Sortie : 3 champs simple précision, 3 600 images, sans compression ni métadonnées. Halos, historique, rendu, solveur de pression et couches verticales exclus._

### Ce que cela change pour le laboratoire

Diviser Δx par deux multiplie presque par huit le travail explicite. À 1 m, R/A/B et dix réalisations par état dépassent 7 Tio de champs bruts. Une sortie toutes les secondes ne suffit pas à toutes les analyses ; séparer fréquences d’archivage et d’affichage.

Conserver les sondes à leur cadence utile, filtrer avant décimation et stocker les champs par blocs temps-espace. Réserver les séries denses aux zones et aux événements critiques. Mesurer la perte de précision introduite par l’écriture en simple précision.

> **Choix de maillage.** Déduire Δx des longueurs d’onde, des détails d’ouvrage et des essais de convergence. Le zoom de la caméra et la mémoire disponible ne définissent pas la précision physique.

Références : [USACE · équations de base](https://www.hec.usace.army.mil/confluence/hecras/beta/technical-reference/hydraulic-equations/shallow-water-equations), [NetCDF · organisation](https://docs.unidata.ucar.edu/nug/current/file_structure_and_performance.html).

## 11. Deux configurations à mettre à l’essai

Les charges du projet déterminent les configurations candidates. Aucune marque, aucun achat et aucun temps de calcul ne sont engagés.

| Ressource | Station S · étude interactive | Station X · campagnes |
| --- | --- | --- |
| CPU et RAM | 32 cœurs physiques, 256 Gio ECC. Préparation et référence numérique. | 64 cœurs physiques, 512 Gio ECC. Plusieurs cas et analyses en parallèle. |
| GPU | Classe 48 Go de mémoire dédiée. Mesurer la concurrence calcul et rendu. | Classe 96 Go ECC. Tester un second GPU séparant rendu et calcul si nécessaire. |
| Disques | NVMe de travail 4 To, stockage de projet et sauvegarde distincts. | NVMe de travail 8 To ou plus selon rétention. Archivage redondant et sauvegarde testée. |
| Extension | Exécuteur local autonome. | File de calcul distante optionnelle pour ensembles, très haute mémoire ou FP64 soutenu. |

### Quels composants méritent une mesure ?

Exemples de banc, pas une nomenclature d’achat : AMD Threadripper PRO 9985WX pour la catégorie 64 cœurs, Radeon PRO W7900 ou RTX PRO 5000 selon variante pour la classe 48 Go, RTX PRO 6000 Blackwell Workstation Edition pour la classe 96 Go. Vérifier système, pilote, ECC, lignes PCIe, alimentation et refroidissement de la configuration exacte.

Deux GPU ne forment pas automatiquement un espace mémoire unique. Commencer par répartir des réalisations indépendantes. Ne décomposer un domaine entre GPU qu’après mesure des échanges aux interfaces, des synchronisations et des résidus.

> **Double précision.** Une grande mémoire graphique ne garantit pas un bon débit FP64. Garder une référence CPU en f64. Autoriser précision mixte ou autre accélérateur seulement si les bilans et les indicateurs métiers restent dans les tolérances définies avant essai.

Références : [AMD · 9985WX](https://www.amd.com/en/products/processors/workstations/ryzen-threadripper/9000-wx-series/amd-ryzen-threadripper-pro-9985wx.html), [W7900](https://www.amd.com/en/products/graphics/workstations/radeon-pro/w7900.html), [NVIDIA · 5000](https://www.nvidia.com/en-us/products/workstations/professional-desktop-gpus/rtx-pro-5000/), [6000](https://www.nvidia.com/en-us/products/workstations/professional-desktop-gpus/rtx-pro-6000/), [Multi-GPU](https://docs.nvidia.com/cuda/cuda-programming-guide/03-advanced/multi-gpu-systems.html), [Flottants](https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/index.html), [ROCm · compatibilité](https://rocm.docs.amd.com/projects/install-on-linux/en/develop/reference/system-requirements.html).

## 12. Comparer sur la même scène

Le moteur qui donne la plus belle image ne gagne pas si une sonde se déplace avec le zoom ou si le résultat ne se rejoue pas hors ligne.

| Candidat | Raison de l’essai | Point à démontrer |
| --- | --- | --- |
| Unreal Engine + Cesium | Vue immersive de la passerelle, matériaux, éclairage et monde géoréférencé. | Recalage métrique, tuiles locales, licence, coût d’intégration C++ avec le noyau Rust. |
| Three.js + WebGPU | Distribution légère et instrumentation dans un client web. | Grands jeux locaux, pertes de contexte et copie de champs. Un repli WebGL ne garantit pas les mêmes calculs. |
| Rust + wgpu et tuiles natives | Contrôle des tampons et partage de types avec le noyau. | Coût de production des outils de scène, du moteur de terrain et des interactions métier. |

### Recette reproductible avant arbitrage

**01 · Un lot figé.** Fournir terrain, trous, deux ouvrages, trajectoire caméra, instantanés de référence et sondes. Réseau coupé. Parcourir littoral, musoir, passerelle, sous-face et retour au large. Répéter cinq fois après une passe à froid, à résolution fixe, puis sous calcul concurrent.

**02 · Mesurer.** Temps image médian, p95 et p99, délai du clic au résultat, RAM, VRAM, débit disque, erreur de reprojection, débit de cellules utiles et durée murale par heure physique. Consigner pilote et version. Cible de confort proposée : p95 ≤ 33,3 ms en 3 840 × 2 160, sans abaisser les exigences scientifiques.

**03 · Éliminer puis départager.** Éliminer tout candidat qui échoue à la fidélité des données, au fonctionnement local requis ou aux droits d’usage. Comparer ensuite lisibilité, réactivité, maintenance et coût total. Tester CUDA et calcul portable séparément du choix du rendu.

> **Décision différée.** Le moteur de rendu et le fournisseur de GPU restent ouverts. Le noyau, les cas de vérification et le format des résultats peuvent avancer sans ce choix.

Références : [Cesium · Unreal](https://cesium.com/learn/unreal/unreal-faq/), [Licence Unreal](https://www.unrealengine.com/license), [Three.js](https://threejs.org/manual/pages/webgpurenderer), [wgpu](https://wgpu.rs/doc/wgpu/), [Vulkan](https://docs.vulkan.org/guide/latest/compute_shaders.html), [Timing Insights](https://dev.epicgames.com/documentation/en-us/unreal-engine/timing-insights-in-unreal-engine).

## 13. Le port est le plan de travail

Au premier regard : la passe, les deux musoirs, les postes et la provenance de la mer. Les données apparaissent là où l’ingénieur pose sa question.

### De la côte algérienne à la zone instrumentée

Ouvrir un littoral de contexte dont les sources et les droits sont connus. Encadrer le secteur, voir la couverture des levés locaux, inspecter un écart de cote. Le site mesuré remplace le contexte dans son emprise ; un manque de données reste visible. La vue conserve sa cible et son orientation.

Poser L0 hors influence directe de l’ouvrage, E1 en travers de la passe, P1 et P2 aux points d’exploitation. Les ancrer en coordonnées physiques communes à R/A/B. Si une variante recouvre une sonde, le signal devient indisponible, jamais déplacé automatiquement.

> **Commande principale.** Avant calcul : examiner la couverture ou corriger une entrée. Après contrôle : créer la variante, puis comparer. Un inspecteur contextuel, une échelle métrique, le nord et un statut de preuve suffisent dans la vue principale.

Références : [OGC · tuiles](https://www.ogc.org/standards/3DTiles/), [Cesium · géoréférence](https://cesium.com/learn/cesium-unreal/ref-doc/classACesiumGeoreference.html), [PROJ · repère local](https://proj.org/en/stable/operations/conversions/topocentric.html).

## 14. Du geste à la section physique

Saisir le musoir de A, l’allonger, changer son orientation. Lire immédiatement ce qui change dans la géométrie et ce qui doit être recalculé.

### Le même objet, trois représentations

**Paramètres.** Axe et chaînage, profil variable, largeur et cote de crête, talus H/V, banquettes, pied, noyau, filtres, carapace, musoir et raccords. Modifier par poignées ou cotes exactes. Afficher pente, emprise et intersections pendant le déplacement.

**Géométrie.** Intersecter les talus avec le terrain, contrôler auto-intersections, couche inversée et volume. Générer un solide fermé pour les quantités et un rendu détaillé pour l’inspection. Rapporter les volumes par matériau et les incertitudes du fond.

**Physique.** Définir séparément par zone : paroi, milieu poreux, friction et conditions de transmission selon modèle. Vérifier les ouvertures hydrauliques après discrétisation. Ne jamais imposer une perte deux fois via le matériau et une frontière équivalente.

> **Réponse immédiate permise :** longueur, section et largeur géométrique de passe. **Réponse différée :** agitation, courant, franchissement et effort. Le recalcul apparaît avec sa date et son état.

Références : [EurOtop · ouvrages](https://overtopping-manual.com/eurotop/downloads/), [OpenUSD · composition](https://openusd.org/release/intro.html), [SWASH · schématisation](https://swash.sourceforge.io/online_doc/swashuse/swashuse.html).

## 15. Voir ce que voit le pilote

Vue de travail visée, sans usage comme aide à la navigation. Passer en vue embarquée à l’instant sélectionné. Revenir en coupe sans déplacer la sonde, le navire ni l’horloge de l’étude.

### Deux lectures d’un même état

**Inspection.** L’eau porte l’élévation η au temps physique. Les vitesses proviennent du champ disponible, avec unité et profondeur. En 2DH, ne pas inventer de turbulence verticale. Les trajectoires de particules dans un écoulement instationnaire requièrent une intégration temporelle, pas de simples lignes de courant.

**Immersion.** Ajouter détails de matériaux, embruns visuels et éclairage sans modifier les cotes. Couper ces effets en mode mesure. La houle décorative ne doit jamais s’ajouter à l’élévation calculée. Signaler les images interpolées et les zones sans résultat.

> **Recette.** À un temps stocké, sélectionner un sommet de grille puis une sonde interpolée. Vérifier la même convention d’échantillonnage dans la scène, la courbe et le fichier exporté. Répéter après changement d’origine graphique et de niveau de détail.

Références : [AISM · balisage](https://www.iala.int/content/uploads/2022/05/C75-10.3.7-Revised-Recommendation-R1001-Ed2.0-The-IALA-Maritime-Buoyage-System-June-2022.pdf#page=10), [PIANC · simulation](https://www.pianc.org/publication/ship-handling-simulation-dedicated-to-channel-and-harbour-design/), [ParaView · tracés](https://docs.paraview.org/en/v5.10.1/UsersGuide/filteringData.html), [Unreal · eau](https://dev.epicgames.com/documentation/unreal-engine/single-layer-water-shading-model-in-unreal-engine).

## 16. Pourquoi A ne gagne pas forcément

Exercice fictif de lecture. Ces valeurs illustrent le futur rapport, sans simulation, sans prétention de représenter un port réel et sans seuil normatif.

| Indicateur | R | A | B | Lecture |
| --- | --- | --- | --- | --- |
| Hₘ₀ au poste P1 | 0,50 m | 0,30 m | 0,38 m | A : −40 %. B : −24 %. |
| Hₘ₀ au poste P2 | 0,25 m | 0,34 m | 0,24 m | A déplace une partie du problème. |
| Courant traversier max. E1 en valeur absolue | 0,32 m/s | 0,55 m/s | 0,34 m/s | Un seuil fictif de 0,45 m/s écarterait A. |
| Garde sous quille dynamique | Absente | Absente | Absente | Aucune conclusion sur la navigation. |

### À l’écran : retrouver la cause, pas seulement l’écart

Cliquer sur le maximum E1 pour ouvrir l’instant concerné et la coupe normale à la route. Balayer R et A à caméra et échelle communes. Montrer les échantillons qui fondent le maximum. Sur des grilles différentes, comparer sur un support commun validé, sans remplir les zones devenues sèches.

Les cartes d’écart portent le signe variante moins référence, une palette divergente centrée sur zéro et un masque pour les cellules non comparables. Un changement de hauteur significative se compare sur une fenêtre statistique, jamais sur une seule image de surface.

### La décision dans ce cas fictif

A mérite une révision de la géométrie de passe. B mérite une étude complémentaire, y compris sur la bande des longues périodes. Faute de données de manœuvre et de marges validées, aucune solution ne peut être déclarée exploitable.

> **Rapport de sortie.** Une page de décision avec réserves, puis plans, profils, scénarios, indicateurs, intervalles et contrôles. Joindre les séries numériques en secondes, le dictionnaire d’unités et les identifiants nécessaires pour rejouer chaque figure.

Références : [USACE · comparaison de variantes](https://www.poh.usace.army.mil/Portals/10/docs/Civil%20Works/Planning%20Assistance%20to%20the%20States/Hilo%20Bay%20PAS/2016%20Hilo%20Harbor%20Navigation%20Improvements.pdf?ver=sGV2zpksxVaNvzhO6RjxUQ%3D%3D#page=94), [PIANC · accès](https://www.pianc.org/publication/harbour-approach-channels-design-guidelines/), [PIANC · poste](https://www.pianc.org/publication/criteria-for-acceptable-movement-of-ships-at-berths/).

## 17. Ce qui peut commencer maintenant

La première livraison doit produire un résultat contrôlable avant même de dessiner une vague. Chaque lot suivant ajoute une capacité démontrable.

| Lot | Livrable attendu | Preuve de passage |
| --- | --- | --- |
| P01.0 | Banc Rust : profondeur 10 m, période 8 s, faible amplitude, trois grilles. | Étalon d’Airy, séries de sondes, erreurs d’amplitude et de phase, test de non-régression. |
| P01.1 | Contrat de site et d’exécution. Petit lot de référence local ouvrable hors ligne. | Importer, détecter les erreurs d’unités et de zéro, reproduire les cotes. Même sonde après réouverture. |
| P01.2 | Éprouvettes physiques : génération, absorption, repos, réflexion, bassin puis ouvrage 2D. | Bilans et sensibilité spatiale et temporelle, limites publiées. Aucune assimilation à un port validé. |
| P01.3 | Parcours 3D témoin identique pour les candidats. Sélection sur station dédiée. | Comparaison instrumentée selon § 12 et test de cohérence § 15. Décision motivée. |
| P01.4 | Pilote complet R/A/B dans le site, avec résultats synchronisés et rapport. | Rejeu par un deuxième ingénieur, incertitudes, confrontation à un événement indépendant. |
| P01.5 | Ouvrir séparément manœuvre, amarrage, franchissement et morphologie. | Pour chaque usage : données, domaine, vérification, validation et responsable. |

### Trois décisions à réserver au laboratoire

**Site réel.** Choisir une campagne avec fond, niveau, houle et mesures indépendantes compatibles. Sans ce lot, poursuivre les cas analytiques uniquement ou des démonstrateurs explicitement synthétiques.

**Acceptation.** Avant un classement réel, le responsable d’étude doit sélectionner les indicateurs, les tolérances et les conséquences d’un dépassement. Avant production 3D, arbitrer la station et le moteur après les essais comparatifs.

> **Cap maintenu.** Échelle 1:1 et méthode reproductible. L’IA n’est pas une dépendance du calcul. Un futur modèle accéléré devra disposer de son propre domaine de validité et d’une comparaison indépendante au calcul de référence.

Références : [ITTC · incertitudes](https://www.ittc.info/media/11950/75-03-01-01.pdf#page=12), [Celeris · calcul interactif](https://ascelibrary.com/doi/abs/10.1061/JWPED5.WWENG-2370), [AegirJAX · prépublication](https://arxiv.org/abs/2604.07129).

## 18. Premier essai du canal numérique

Résultats calculés par le moteur Rust MS92 en une dimension, puis recalculés à partir des CSV. Il ne s’agit pas de données de terrain.

**Canal :** 480 m de long, profondeur 10 m, T = 8 s, hauteur crête à creux 0,020 m. Génération sur 96 m et absorption sur les derniers 160 m. Après 18 périodes, analyser 6 périodes complètes sur 8 sondes en deux réseaux décalés de 96 m.

### Retard de phase par rapport à Airy, sur 96 m

Pour les mailles de 2, 1 et 0,5 m respectivement : 2,987431°, 0,688200° et 0,122667° de retard. Le CSV donne l’avance signée (négative ici), sur la branche principale modulo 360°.

| Maille | Pas (s) | Instants | Écart A amont | Écart A aval | Kᵣ apparent max. |
| --- | --- | --- | --- | --- | --- |
| 2 m | 0,032258 | 1 488 | +0,04182 % | +0,03121 % | 0,50144 % |
| 1 m | 0,016129 | 2 976 | +0,00445 % | +0,00312 % | 0,11543 % |
| 0,5 m | 0,008073 | 5 946 | −0,00558 % | −0,00576 % | 0,02061 % |

_A désigne ici l’amplitude incidente cible de 10 mm. Kᵣ est un rapport d’amplitudes. Maximum sur les deux réseaux. Le pas et la maille varient ensemble. Valeurs arrondies._

### Ce que le test établit

Sur la maille fine, le retard est de 0,123° et les deux erreurs d’amplitude restent sous 0,006 %. Les trois limites internes de non-régression sur la grille fine (2°, 2 % et 2 %) sont respectées. La phase s’améliore à chaque étape, mais le biais absolu d’amplitude ne décroît pas strictement.

Une projection harmonique puis une séparation incident/réfléchi utilisent le nombre d’onde d’Airy. Un second calcul ajuste directement quatre coefficients réels aux séries. L’accord vérifie la lecture des signaux, pas la justesse de toutes les équations du solveur.

> **Prochaine preuve.** Isoler la part de réflexion due à la frontière, fermer les bilans de masse et d’énergie, tester d’autres périodes puis la diffraction en 2D. Ce test seul ne permet pas de classer deux digues.

Références : [Zelt et Skjelbreia · séparation des ondes](https://doi.org/10.1061/9780872629332.058), [NASA · vérification](https://www.grc.nasa.gov/www/wind/valid/tutorial/verassess.html).
