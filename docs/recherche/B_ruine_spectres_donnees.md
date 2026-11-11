# Modélisation physique en génie côtier — AXES 3 et 4 + recommandations LEM

Suite de `RECHERCHE_LEM_JUMEAU_NUMERIQUE.md`. Mêmes conventions de provenance :
**【EN LIGNE】** vérifié cette session · **【MÉMOIRE】** connu sans vérification · **【SUPPOSÉ】** déduction · **NON VÉRIFIÉ** à ne pas citer.

---

# AXE 3 — Critères de ruine et essais de résistance

## 3.1 Comment on définit la ruine

### La définition de référence

Coastal Wiki reprend le CEM et énonce :

> « Failure of a shore protection structure means: **damage that result in structure performance and functionality below the minimum anticipated design**. »

**【EN LIGNE — https://www.coastalwiki.org/wiki/Stability_of_rubble_mound_breakwaters_and_shore_revetments】**

C'est une définition **fonctionnelle**. Elle a trois conséquences pour l'architecture du logiciel :

1. **La ruine n'est pas un état binaire.** Il faut un niveau de service paramétrable.
2. **Le seuil dépend de l'usage** : un brise-lames protégeant un port de plaisance n'a pas le même seuil qu'une digue protégeant une zone urbanisée.
3. **Il faut séparer dommage physique et perte de fonction**. Coastal Wiki insiste : « There is no unique relationship between 'acceptable damage' and 'loss of intended performance and functionality'. » **【EN LIGNE, même page】**

### La gradation d'endommagement — le cas concret des carapaces

Les valeurs de $S$ de la table Van der Meer (§2.1) donnent une **échelle d'endommagement à trois niveaux** :

| Niveau | $S$ (pente 1:2) | Signification |
|---|---|---|
| Début de dommage | 2 | quelques blocs bougent, aucune action |
| Réparation nécessaire | 4–6 | l'ouvrage perd son esthétique et sa marge |
| Ruine (noyau exposé) | 8 | perte de fonction immédiate |

**【EN LIGNE — https://en.wikipedia.org/wiki/Van_der_Meer_formula, table sourcée CIRIA C683】**

C'est exactement le format que doit afficher le logiciel : **trois états**, pas un booléen.

### Le critère de ruine pour un caisson

Ce n'est pas $S$ mais **glissement et basculement** — explicitement nommés :

> « It is used to assess failure mechanisms of caisson breakwaters, especially sliding and overturning. »

**【EN LIGNE — https://www.coastalwiki.org/wiki/Wave_loading_on_coastal_structures】**

Donc pour un caisson, le critère de ruine est :
$$
\text{ruine} \iff \left( \frac{H_{\text{dérive}}}{F_{\text{glissement,résistant}}}>1 \right) \;\text{ou}\; \left( \frac{M_{\text{basculement}}}{M_{\text{stabilisant}}}>1 \right)
$$

… avec les forces et moments issus de l'intégration de la distribution de pression (Goda + sous-pression). **【SUPPOSÉ — architecture de calcul standard, la source ne donne pas l'algorithme】**

**Point critique** : la sous-pression $p_u$ sous le caisson est un contributeur majeur au basculement et son importance dépend de la perméabilité de la fondation. Coastal Wiki : « It is much less relevant for nearly impermeable foundations such as stiff clay or fine, dense sand. » **【EN LIGNE】** Donc le même caisson peut passer ou échouer **selon la nature du fond** — un paramètre géotechnique que le bassin doit reproduire ou que le calcul doit modéliser.

### Le critère de ruine pour un duc-d'albe / pieu

Deux mécanismes distincts :

1. **Excès de force horizontale** ⟹ flexion du pieu. Force via Morison (§2.3). Critère : moment à l'encastrement vs moment résistant.
2. **Excès d'affouillement** ⟹ perte de fiche ⟹ le pieu devient un pieu court, la capacité latérale chute. Critère couplé : $S_{\text{affouillement}}$ vs fiche disponible.

Pour un duc-d'albe d'amarrage, il faut **ajouter** :
3. **Énergie d'accostage** absorbée par la défense — la défense ne doit pas être surcomprimée.
4. **Effort d'amarrage** sur la ligne — la ligne ne doit pas casser.

**【MÉMOIRE / SUPPOSÉ — architecture. Les valeurs de résistance doivent venir de PIANC WG 211/215 et BS 6349-4, non consultés.】**

## 3.2 Hudson vs Van der Meer — la comparaison

### Hudson (1959) — historique, géométrique, déterministe

Formes exactes : voir §2.1. Genèse : **「developed by the United States Army Corps of Engineers, Waterways Experiment Station (WES), following extensive investigations by Hudson (1953, 1959, 1961a, 1961b)」**. **【EN LIGNE — https://en.wikipedia.org/wiki/Hudson%27s_equation】**

Hypothèses de validité **【EN LIGNE, même page + Stability of rubble mound...】** :
- houle **régulière, non déferlante** ;
- profondeur au pied $\gg H_s$ ;
- noyau **perméable** ;
- dommage fixé (0–5 % de blocs déplacés) ;
- ne donne **aucune information sur la progression** du dommage.

**Pourquoi elle survit** : simplicité, et c'est la seule formule que tout le monde connaît. Elle reste utilisée pour le pré-dimensionnement. **Mais** Wikipedia précise : « For concrete breakwater elements often a variant of the Hudson formula is used. » **【EN LIGNE】**

### Van der Meer (1988) — moderne, houle irrégulière, avec dommage

Genèse : « Around 1985 it was found that the Hudson formula in use at that time had considerable limitations (only valid for permeable breakwaters and steep (storm) waves). That is why the Dutch government agency Rijkswaterstaat commissioned Deltares to start research for a more complete formula. » **【EN LIGNE — https://en.wikipedia.org/wiki/Van_der_Meer_formula】**

Apports :
- **houle irrégulière** ;
- **nombre de vagues $N$** ;
- **période de houle** (via $\xi_m$) ;
- **perméabilité** $P$ ;
- **niveau de dommage $S$** en **sortie**, pas en entrée ;
- distinction **plunging / surging** via $\xi_{cr}$.

Propriété révélatrice : « This formula yields that the damage $S$ is proportional to $H_s^5$ ». **【EN LIGNE, même page】** — la sensibilité très forte à la hauteur de houle (puissance 5) signifie qu'une **erreur de 10 % sur $H_s$ produit 61 % d'erreur sur le dommage**. C'est l'argument décisif pour soigner la mesure de $H_s$ en bassin et pour refuser de prédire sur une houle mal caractérisée.

### Variantes et corrections

- **Vidal (2006)** : remplacer $H_s$ par $H_{50}$ = hauteur moyenne des 50 plus fortes vagues de la durée de vie. Permet de prédire le dommage **indépendamment de la distribution des hauteurs et de la succession des états de mer**, et supprime $N$ de la formule. **Mais** : « the calculus of $H_{50}$ requires detailed information of the incident wave statistics at the structure's toe, both for short term (sea states) and long term (wave regimes) ». **【EN LIGNE, même page, réf. Vidal, Medina & Lomonaco 2006, Coastal Eng. 53: 711-722, DOI 10.1016/j.coastaleng.2006.02.007】** — donc cette formule est **particulièrement adaptée à un jumeau numérique** qui dispose d'une longue série d'états de mer. **C'est une recommandation forte.**

- **Van der Meer (2021)** : réécriture avec la **période spectrale** au lieu de $T_m$, « recognising that the spectral wave period had largely replaced the use of mean or peak periods for wave overtopping calculations ». **【EN LIGNE, même page, réf. J. Coastal and Hydraulic Structures, DOI 10.48438/JCHS.2021.0008, en accès libre sur journals.open.tudelft.nl】** — **article gratuit, à télécharger :** https://journals.open.tudelft.nl/jchs/article/view/5661

- **Etemad-Shahidi et al. (2020), re-calibré par Scaravaglione et al. (2025)** — formule à 6 paramètres, plus complète. Forme exacte **【EN LIGNE — Stability of rubble mound breakwaters...】** :

$$N_s = 4{,}5\,C_p\,\xi^{-7/12}n^{-1/10}S_d^{1/6}(1-3m) \quad \xi<1{,}8$$
$$N_s = 3{,}55\,C_p\,\xi^{-1/3}n^{-1/10}S_d^{1/6}(1-3m) \quad \xi>1{,}8$$

  avec $C_p = [1+(D_{core}/D_{armor})^{0{,}3}]^{0{,}6}$ et le facteur $(1-3m)$ appliqué **seulement si $h < 3H_s$**.
  Avertissement : « shallow water conditions ($0{,}4 < H/h$, $H$ = deep water significant wave height) are underrepresented in the datasets on which these empirical formulas are based. Hence, the formulas are less reliable for these conditions. »

**C'est la formule la plus complète que j'aie pu vérifier en ligne, et je la recommande comme moteur de prédiction principal** — avec la Van der Meer 1988 classique en second moteur pour comparaison, et Hudson en ordre de grandeur.

### Un exemple chiffré de la source, utile pour tester le logiciel

Pour $\cot\alpha=1{,}5$, avant-plage $m=1/50$, $D_{core}/D_{armor}=0{,}2$, $n=1000$ vagues surging, raideur $s=0{,}035$ :
$$N_s \approx 1{,}46\,S_d^{1/6}$$
Et pour $S_d=4$ : $D_{n50} \approx 0{,}33\,H_s$. **【EN LIGNE, même page】**

C'est un **cas test de validation** gratuit : implémenter la formule, vérifier qu'on retrouve $D_{n50}=0{,}33H_s$. Bonne pratique.

## 3.3 Mesurer la résistance d'un modèle réduit — capteurs

Je dois être direct : **le Coastal Wiki ne traite pas de l'instrumentation des essais de résistance structurelle.** La seule mention d'instrumentation est générique (sondes de niveau, pressions, profileurs) et, pour les essais de navire amarré, les **ressorts + capteurs d'effort** pour simuler les aussières :

> « the load-elongation characteristics of mooring lines are reproduced by elastic elements (e.g. coil springs) in combination with force transducers. Inelastic strings (e.g. kevlar) are used to connect the ship to the mooring points on the berth. »

**【EN LIGNE — https://www.coastalwiki.org/wiki/Scaling_Issues_in_Hydraulic_Modelling, section « Behaviour of Moored Ships »】**

C'est une technique réutilisable : **ressort = raideur ajustable, capteur d'effort = mesure.** Le même principe s'applique à un pieu : ressort en série pour reproduire la raideur du sol, cellule de charge pour mesurer l'effort.

### Ce que je connais par expérience du métier — à vérifier avant achat

**【MÉMOIRE — non vérifié cette session, à confirmer sur catalogue constructeur】**

| Grandeur | Capteur | Remarque |
|---|---|---|
| Effort axial / tranchant sur pieu | **Cellule de charge** (jauges de contrainte, pont complet) | Attention : la cellule en série dans le pieu modifie la raideur. Préférer un peson instrumenté avec raideur connue. |
| Moment à l'encastrement d'un pieu | **Jauges de contrainte** collées sur la section + pont de Wheatstone | Il faut une section instrumentée (4 jauges en demi-pont ou pont complet) et un étalonnage en flexion connue. |
| Déformation d'une paroi de caisson | **Jauges de contrainte** + acquisition dynamique haute fréquence (kHz) | Le signal de choc dure 10–100 ms : **une acquisition à 100 Hz est insuffisante**. |
| Pression sur une paroi | **Capteurs de pression piézo-résistifs** noyés dans la paroi, affleurants | Le capteur ne doit pas créer de discontinuité de surface (effet sur la pression d'impact). |
| Pression interstitielle dans un noyau / sous un caisson | **Capteurs de pression différentielle** ou piézo-électriques enterrés | Indispensable pour comprendre glissement/basculement. |
| Mouvement d'un caisson | **Accéléromètres / capteurs de déplacement laser / vision** | Pour la réponse dynamique. |
| Profil de dommage de carapace | **Photogrammétrie / scan 3D / profilomètre laser** | Plus fiable que le comptage manuel ; permet la profondeur d'érosion. |
| Efforts sur lignes de mouillage | **Dynamomètres à jauge de contrainte in-line** | |

**Contraintes de dimensionnement de la chaîne de mesure** (déduites des lois d'échelle §1.2) :
- **Efforts** : $F_m = \lambda^3 F_p$. À 1:50, un effort de 500 kN (≈ 50 t) devient **4 N**. **C'est minuscule.** Un duc-d'albe prototype reprenant 500 kN ne peut pas être mesuré en cellule de charge crédible à 1:50 — c'est un argument pour une échelle **1:15 à 1:25** pour les essais d'effort sur pieux.
- **Pressions** : $\sigma_m = \lambda \sigma_p$. À 1:50, 300 kPa → 6 kPa. À 1:15, → 20 kPa. Encore une fois, **plus grand est mieux**.
- **Fréquences** : $f_m = \lambda^{-1/2} f_p$. Un choc prototype de 50 ms devient, à 1:50, une impulsion de **7 ms**. Il faut **au moins 10 points sur la montée**, donc une acquisition à **≥ 1,5 kHz** minimum, idéalement 5–10 kHz. **Ce n'est pas une chaîne d'acquisition standard de laboratoire d'hydraulique — c'est une chaîne d'acquisition de type essai de choc.**

**【SUPPOSÉ — ces trois déductions découlent directement des lois d'échelle et sont cohérentes ; les chiffres sont mes propres calculs, vérifiables à la main】**

### Le budget d'incertitude

Chaîne d'incertitude typique sur un effort mesuré en bassin, à documenter dans le logiciel :
1. **Incertitude de génération** (calibration de la batteuse, spectre réalisé vs visé) — généralement quelques %
2. **Incertitude de répétabilité** (variabilité phase par phase entre réalisations) — la part **dominante** pour les impacts
3. **Effet d'échelle non corrigé** (aération) — la part **dominante** pour les pressions crête
4. **Incertitude de mesure** (capteur + étalonnage + acquisition)
5. **Incertitude de similitude matériau** (module, résistance) — la part **dominante** pour la ruine structurelle

**Le logiciel doit afficher ces cinq contributions séparément.** Un résultat à « ±5 % » annoncé sans décomposition est faux.

## 3.4 Stabilité mécanique vs stabilité hydraulique

J'ai cherché une opposition explicite dans les sources ; **elle n'est pas formulée comme telle dans le Coastal Wiki.** Voici la distinction telle que je la reconstruis des mécanismes décrits. **【SUPPOSÉ — reconstruction personnelle, pas une citation】**

### Stabilité hydraulique

Question : **les éléments restent-ils en place sous la houle ?**
- Grandeur mesurée : déplacement de blocs, $S_d$, $N_{od}$, ou pour un caisson : glissement/basculement.
- Mécanisme moteur : forces hydrodynamiques (impulsion, portance, gradient de pression interstitiel).
- Outil : bassin à houle, fond fixe.
- Ruine = déplacement excessif.

### Stabilité mécanique / structurelle

Question : **le matériau est-il capable de reprendre les contraintes ?**
- Grandeur mesurée : contrainte dans le bloc, déformation, fissuration, rupture.
- Mécanisme moteur : contraintes internes issues des efforts hydrodynamiques (mais aussi du poids propre, du retrait, de la fatigue).
- Outil : essai de flexion / compression sur l'élément, ou modèle très grande échelle.
- Ruine = rupture avec désagrégation.

### Pourquoi la distinction est *capitale* pour le LEM

Parce que **le bassin ne teste bien que la première**. Coastal Wiki liste explicitement, dans les armures en béton : « Interlocking concrete armor elements are susceptible to breakage. Breakage of armor elements compromises the stability of the armor layer. » **【EN LIGNE — Stability of rubble mound breakwaters...】** — mais la rupture n'est pas prédite par Hudson ou Van der Meer, qui ne parlent que de déplacement.

**Donc : le LEM peut dire « les blocs ne bougent pas », il ne peut pas dire « les blocs ne cassent pas ».** Pour la casse, il faut :
- un essai de résistance sur l'élément isolé (flexion sur appui simple),
- ou un calcul éléments finis,
- ou un essai à grande échelle 1:4/1:10.

C'est exactement la frontière que le jumeau numérique doit **matérialiser dans son interface**, pas cacher.

## 3.5 "Survit à la houle" vs "ne déplace pas ses blocs" — la nuance décisive

C'est la distinction la plus importante de tout l'axe 3, et elle est **explicitement documentée**.

### Les deux phrases

1. **« La structure survit à la houle »** = elle n'est pas détruite, elle conserve sa fonction principale.
2. **« La structure ne déplace pas ses blocs »** = dommage nul/insignifiant, aucune réparation.

Entre les deux, il y a tout un gradient. Coastal Wiki le dit :

> « Start of damage is often associated with values of $S_d$ of about 2 and 'failure' with values of about 12. However, for reshaping structures and for structures with a very gentle slope the values are much higher. »

**【EN LIGNE — https://www.coastalwiki.org/wiki/Stability_of_rubble_mound_breakwaters_and_shore_revetments】**

Et pour les ouvrages **reformulables** (berm breakwaters, reef breakwaters) le concept est **renversé** :

> « A dynamically stable (reshaping) berm breakwater is designed to allow its profile to reshape into a more stable form under wave action. […] When properly designed, this reshaping process enhances breakwater stability without compromising functionality. »

et : « For a fully reshaping design the damage factor $S_d$ can be as large as 20. This larger damage factor implies a larger stability number (a factor 2 is possible) and consequently less severe conditions on armor stone size and breakwater slope. **The cost savings compared to the conventional design can amount to 40%.** »

**【EN LIGNE, même page】**

### Ce que cela signifie pour le logiciel

**Un seul modèle ne peut pas prédire les deux.** Il faut deux sorties distinctes, toujours affichées ensemble :

| Sortie A — État de dommage | Sortie B — Performance |
|---|---|
| $S_d$, $N_{od}$, profondeur d'érosion | $K_t$ (transmission), $q$ (déversement), $R_2$ (run-up), agitation résiduelle |
| « combien de blocs ont bougé » | « reste-t-il assez de protection » |
| Critère : seuils Van der Meer | Critère : seuils EurOtop / seuils de niveau de service du client |

Et pour un ouvrage **reformulable**, la sortie A doit avoir un seuil **différent** (jusqu'à $S_d=20$), sinon le logiciel déclarera « ruine » sur un ouvrage qui fonctionne parfaitement.

**Synthèse opérationnelle :** la question client « tiendra ou ne tiendra pas » est mal posée. La bonne formulation est :
> « Sous l'état de mer $X$, la structure aura un dommage $S_d = s \pm \delta$, un déversement $q = \ldots$, et conservera / ne conservera pas sa fonction $F$. »

Le logiciel doit **imposer** ce format de réponse. **【SUPPOSÉ — recommandation personnelle】**

## 3.6 Les cas de ruine par le sol — souvent oubliés

Coastal Wiki est très riche sur ce point, et c'est un axe que le LEM ne doit pas négliger, parce que les sols portuaires algériens (vases du port d'Alger, sables de Bejaïa, marnes de Jijel) sont hétérogènes. **【SUPPOSÉ — connaissance géographique générale】**

### Liquéfaction

Deux mécanismes distincts **【EN LIGNE — https://www.coastalwiki.org/wiki/Wave-induced_seabed_liquefaction】** :

**1. Liquéfaction transitoire (transient)** — la pression interstitielle en profondeur est supérieure au poids déjaugé de la couche superficielle. La couche supérieure (typiquement « ten to several tens of centimeters ») est liquéfiée autour du passage du creux. La condition est donnée explicitement :

$$\frac{\sqrt{2}\,m}{1+m}\frac{p_0}{d} > \frac{\partial\sigma'_0}{\partial z} = \gamma'\frac{1+2K_0}{3}$$

avec $p_0 = \dfrac{\rho g H}{2\cosh(2\pi h/L)}$, et $d$ la profondeur caractéristique :

$$d = \left(\frac{2c_v}{\omega}\right)^{1/2}, \qquad c_v = \frac{K}{\rho g}\frac{1}{m_v + n\beta}$$

**2. Liquéfaction résiduelle (residual)** — accumulation de pression interstitielle sous chargement cyclique, si le squelette se comprime plus vite que l'eau ne s'évacue. Condition :

$$\frac{B D p_0}{c_v T} \ge g(\rho_{soil}-\rho)$$

avec $B \approx 10^{-3}$ pour du sable fin peu compacté **【EN LIGNE, réf. [39]】**.

**Exemple numérique complet donné par la source** (à réutiliser comme cas test) : $n=0{,}4$, $K=10^{-5}$ m/s, $G=10^7$ Pa, $\beta=10^{-8}$ Pa⁻¹, $\rho_{sed}=2650$ kg/m³, $\nu=0{,}3$ ($\phi\approx35°$), $h=5$ m, $T=10$ s, $L=70$ m ⟹ $m \approx 0{,}14$, $d \approx 31$ cm, **liquéfaction transitoire si $H > 2{,}4$ m**, et $c_v \approx 0{,}03$ m²/s avec liquéfaction résiduelle à $H > 6$ m pour $B=10^{-2}$ et $D=10$ m. **【EN LIGNE, même page】**

- **Résultat contre-intuitif et important** : « Experiments in a wave flume have shown that the residual pore pressure generated by random waves can be much higher than that by regular waves with equivalent mean wave height and period. Low-frequency waves in particular can make a significant contribution to the residual pressure. » **【EN LIGNE】** — encore un argument pour la houle irrégulière.
- **Interaction affouillement ⟷ liquéfaction** : « Seabed liquefaction and seabed scour can reinforce each other, as removal of top soil strengthens the upward pore pressure gradient in the soil underneath. » **【EN LIGNE】**
- **Avec la structure présente, la liquéfaction est plus probable** : « Large-scale flume experiments by Windt et al. (2025) indicate that 'the presence of a structure and the associated additional loads supports the buildup of pore pressure up to the point of liquefaction for wave heights smaller than the threshold found for sole wave–soil interaction.' » **【EN LIGNE, réf. [36]】**

**La liquéfaction nécessite une centrifugeuse pour la similitude correcte** (cf. §1.1). **Le LEM ne peut pas dimensionner la liquéfaction en bassin gravitaire.** Il peut en revanche **observer** ses effets sur un modèle de digue à fond sableux si la mise en place reproduit la densité relative — mais ce serait un essai qualitatif, pas quantitatif.

### Tassement et fluage

Sur sols mous, « the breakwater can undergo substantial settling, amounting to several meters, both during construction and afterwards », en deux phases : consolidation initiale rapide, puis fluage logarithmique dans le temps. Modèle théorique de Gibson et al. (1981). Et : « poro-elastic theories do not provide a reliable description of large soil deformation processes, and typically underestimate the observed soil subsidence ». **【EN LIGNE — Stability of rubble mound breakwaters...】**

### Rupture par surface de glissement dans le noyau

Se produit si le noyau saturé est mal drainé et soumis à un chargement cyclique. Coastal Wiki avertit qu'une chute rapide du niveau d'eau peut déstabiliser un talus de noyau peu perméable, « as the loss of seawater pressure is not immediately balanced by a reduction in pore water pressure ». **【EN LIGNE, même page】** — donc les phases de houle + marée + surcote sont un facteur.

### Bref — la conclusion

**Quatre familles de ruine hydraulique/structurelle, quatre domaines d'outils différents :**

| Famille | Outil du LEM ? |
|---|---|
| Instabilité de carapace | **Bassin : OUI** |
| Glissement/basculement de caisson | **Bassin : OUI** |
| Affouillement au pied | **Canal : OUI (avec réserves)** |
| Liquéfaction / tassement | **Bassin gravitaire : NON (centrifugeuse requise)** |

---

# AXE 4 — Paramètres d'essai et données

## 4.1 Les spectres de houle

### Pierson–Moskowitz (PM, 1964)

**En ligne, source Coastal Wiki** — forme normalisée en fréquence avec exposant 4 (version « adaptée » recommandée) **【EN LIGNE — https://www.coastalwiki.org/wiki/Statistical_description_of_wave_parameters, éq. (B2)】** :

$$E_{PM}(f) = \alpha_{PM}\frac{\langle E\rangle}{f_p}\left(\frac{f_p}{f}\right)^4 e^{-\left(\frac{f_p}{f}\right)^4}$$

avec (empirique, développé pleinement) :

$$\langle E\rangle \approx 0{,}005\,\rho\, g^{-1}U_{10}^4, \qquad f_p \approx 0{,}123\, g\, U_{10}^{-1}, \qquad \alpha_{PM} \approx 3{,}26$$

**Attention à un piège de normalisation** : la source dit explicitement « For deep water without fetch restriction, it is recommended to use the adapted Pierson-Moskowitz frequency distribution (frequency exponent 4 rather than 5) » — donc l'exposant 4 est la version **normalisée en énergie totale**, l'exposant 5 étant la forme **dimensionnelle originale de PM (1964)**. **Il ne faut pas mélanger les deux.** Un logiciel qui implémente « le PM » sans préciser l'exposant produira des spectres faux.

Wikipedia confirme l'existence du spectre PM 1964 et des mesures en Atlantique Nord, mais **ne donne pas la formule**. **【EN LIGNE — https://en.wikipedia.org/wiki/Pierson%E2%80%93Moskowitz_spectrum】** Elle cite la ré-analyse d'Alves, Banner & Young (2003), « Revisiting the Pierson–Moskowitz Asymptotic Limits for Fully Developed Wind Waves », J. Phys. Oceanogr. 33(7): 1301-1323, DOI 10.1175/1520-0485(2003)033<1301:RTPALF>2.0.CO;2 — **utile si le LEM veut justifier des coefficients modernes.**

### JONSWAP (1973, Hasselmann et al.)

**Forme exacte, source Coastal Wiki** **【EN LIGNE — même page, éq. (B3)】** :

$$E_{JWP}(f) = \alpha_{JWP}\frac{\langle E\rangle}{f_p}\left(\frac{f_p}{f}\right)^4 e^{-\left(\frac{f_p}{f}\right)^4}\gamma^{\delta}, \qquad \delta = e^{-\frac{1}{2}\left(\frac{f/f_p - 1}{\sigma}\right)^2}$$

**Paramètres, valeur par défaut standard** **【EN LIGNE, même page】** :

$$\sigma = 0{,}07 \text{ pour } f \le f_p ; \qquad \sigma = 0{,}09 \text{ pour } f > f_p$$

$$\gamma \in [1, 7], \qquad \text{« The most usual value is } \gamma = 3{,}3 \text{ »}$$

**MAIS un avertissement de la source qui change la donne :**

> « but a lower value (between 1 and 2) is probably more appropriate for most ocean regions [réf. Mazzaretto, Menendez & Lobeto 2022, Ocean Engineering 266, 112756] »

**【EN LIGNE, même page, réf. [16]】**

**C'est un point majeur pour l'Algérie.** Le $\gamma=3{,}3$ est une valeur de **mer du Nord / fetch limité**. Pour la Méditerranée occidentale, la référence Mazzaretto et al. 2022 (« A global evaluation of the JONSWAP spectra suitability on coastal areas ») est précisément l'article à consulter. **Le LEM ne doit pas coder $\gamma=3{,}3$ en dur pour des essais de houle méditerranéenne.** Il doit :
1. implémenter $\gamma$ comme paramètre,
2. si possible, calibrer $\gamma$ sur les données réelles du site (cf. §4.5),
3. documenter la valeur retenue et sa justification.

**C'est, à mon avis, la recommandation la plus concrètement actionnable de tout l'axe 4.** **【SUPPOSÉ — recommandation personnelle fondée sur la citation ci-dessus】**

Note : $\gamma=1$ redonne exactement PM. **【EN LIGNE, même page】**

Validation croisée : les coefficients originaux de JONSWAP en formulation dimensionnelle (avec $g$ et le fetch $X$) ne sont **pas** donnés sur cette page. **【MÉMOIRE :** $\alpha \sim 0{,}076$ (ou $0{,}0081$ selon normalisation), $X$-dépendances — **je ne cite pas ces chiffres comme vérifiés. NON VÉRIFIÉ】** Si le logiciel doit générer un spectre JONSWAP à partir d'un **vent et d'un fetch** (et non d'une énergie totale), il faut la source originale Hasselmann et al. 1973 ou le CEM II-1.

### TMA

**Je n'ai trouvé aucune page source en ligne donnant la formule TMA dans cette session.** **【MÉMOIRE seulement】** : le TMA (Texel–Marsen–Arsloe) est une adaptation du JONSWAP pour les **eaux peu profondes**, avec un facteur de correction $\phi(\omega h)$ qui tend vers 1 en eau profonde et qui redonne correctement la limite de Philbrick–Choi dans le domaine des faibles $f$ en eau peu profonde. Il est utilisé dans les bassins pour générer des houles courtes en petit fond. **NON VÉRIFIÉ — ne pas coder sans la source (Bouws et al. 1985, J. Geophys. Res.).**

**Point honnête** : le TMA est très utilisé dans les bassins européens pour les essais en zone portuaire peu profonde (c'est le spectre de génération typique des batteuses 2D des grands bassins). Le fait qu'il ne figure pas sur les pages consultées ne signifie **pas** qu'il n'est pas indispensable — au contraire. **Je recommande de le traiter comme un item prioritaire de recherche documentaire parallèle.** Voir note finale.

### Périodes dérivées du spectre — formules exactes

**【EN LIGNE — Statistical description of wave parameters, éq. (B4)】** :

$$T_{01} = \frac{\int_0^\infty E(f)\,df}{\int_0^\infty E(f)\,f\,df}, \qquad T_{02} = \sqrt{\frac{\int_0^\infty E(f)\,df}{\int_0^\infty E(f)\,f^2\,df}}, \qquad T_E \equiv T_{m-1,0} = \frac{\int_0^\infty E(f)\,f^{-1}\,df}{\int_0^\infty E(f)\,df}$$

**Rapports utiles** **【EN LIGNE, même page】** : $T_E/T_p \approx 0{,}85$ pour PM, $0{,}9$ pour JONSWAP ; données de terrain $0{,}81$–$0{,}85$ global, $0{,}85$–$0{,}88$ (mer du vent), $0{,}93$–$0{,}97$ (houle de swell).

**Attention** : la source avertit que ces périodes sont **trompeuses en spectre multi-pics** (mer du vent + swell + infragravité) : « The periods defined by Eq. (B4) can be misleading when the frequency spectrum has multiple peaks ». **Donc pour un spectre bimodal méditerranéen (très fréquent : swell d'ouest + mer du vent d'est), il faut intégrer par bande de fréquence et non sur tout le spectre.** **【EN LIGNE, même page】**

### Distribution directionnelle

**【EN LIGNE — même page, éq. (B5)】** :

$$\langle E\rangle \equiv \int_0^\infty\int_0^{2\pi} S(f,\theta)\,df\,d\theta \equiv \int_0^\infty\int_0^{2\pi} E(f)\,D(f,\theta)\,df\,d\theta, \qquad \int_0^{2\pi}D(f,\theta)\,d\theta=1$$

La forme de $D(f,\theta)$ (cos²$^s$, cos$^{2s}$, von Mises) n'est pas donnée sur la page. **【MÉMOIRE :** les formes classiques sont $\cos^{2s}(\theta/2)$ normalisée avec $s$ l'étalement, et Mitsuyasu pour l'étalement fonction de la fréquence. **NON VÉRIFIÉ】**

L'étalement directionnel **n'est pas un détail** pour les essais : (§2.2 et §2.1) le facteur $\gamma_\beta$ de réduction pour incidence oblique dépend de **crêtes courtes vs longues**, et Coastal Wiki note (§1.5 et Scaling Issues) que « Bound-long waves in short crested seas are expected to have magnitudes that are about half the size of the set-down in long crested seas ». **Donc un bassin 2D (long-crested) produit un forçage long-wave double de celui d'un bassin 3D.** Ce biais doit être connu et corrigé. **【EN LIGNE — Scaling Issues in Hydraulic Modelling, section Moored Ships】**

## 4.2 La distribution des hauteurs de vague, la houle irrégulière

### Rayleigh — le socle

**【EN LIGNE — Statistical description of wave parameters, annexe A】**

$$p_R(H) = \frac{2H}{H_{rms}^2}\exp\left[-\left(\frac{H}{H_{rms}}\right)^2\right], \qquad Q_R(H) = \exp\left[-\left(\frac{H}{H_{rms}}\right)^2\right]$$

$$\langle H\rangle = \frac{\sqrt{\pi}}{2}H_{rms} \approx 0{,}89H_{rms}, \qquad H_s \approx 1{,}6\langle H\rangle = 1{,}42H_{rms}, \qquad H_{rms}^2 = 8m_0$$

$$H_s \approx H_{m0} \equiv 4\sqrt{m_0}, \qquad H_{1/100} \approx 1{,}52H_s$$

(Cette dernière est la forme correcte : $H_{1/100}$ = hauteur dépassée par 1 % des vagues ; la page écrit « exceeded by 1% » mais la notation $H_{1/100}$ est ambiguë — **attention à la convention dans le code**.)

Domaines de validité (conditions de Longuet-Higgins) et limites, citées : spectre à bande étroite, composantes gaussiennes indépendantes. Limites : « the Rayleigh distribution tends to overestimate wave heights », surestimation « greatest (more than 8%) for high long-period waves », causes : déferlement et spectre à bande large. **【EN LIGNE, même page】**

### Weibull — l'alternative

**【EN LIGNE, même page, éq. (A10)】** :

$$p_W(H)=\frac{m}{\lambda}\left(\frac{H}{\lambda}\right)^{m-1}\exp\left[-\left(\frac{H}{\lambda}\right)^m\right], \qquad Q_W(H)=\exp\left[-\left(\frac{H}{\lambda}\right)^m\right]$$

Rayleigh = Weibull avec $m=2$, $\lambda = H_{rms}$.

**Pour l'eau peu profonde** : Battjes & Groenendijk (2000) recommandent Weibull avec $m=3{,}6$ au-dessus d'un seuil $H_{tr}$ de déferlement induit par la profondeur, et alors :
$$H_{1/100} \approx 1{,}28\,H_s \quad\text{(au lieu de } 1{,}52\,H_s\text{)}$$

**【EN LIGNE, même page, éqs. A10, A11】**

C'est **exactement le cas d'un bassin peu profond** avec une digue sur petit fond : la distribution rayleighienne surestimerait les plus hautes vagues. **Le logiciel doit avoir un sélecteur Rayleigh / Weibull-Battjes basé sur $h$ et $H_s$.** **【SUPPOSÉ — recommandation】**

### Distribution des hauteurs de crête — Forristall

Pour les crêtes (crucial pour le run-up et le déversement), la Rayleigh **sous-estime**. Formule de Forristall (2000) donnée en ligne **【EN LIGNE, même page】** :

$$Q(\eta_c) = \exp\left[-\left(\frac{\eta_c}{\alpha H_s}\right)^\beta\right]$$
$$\alpha = 0{,}3536 + 0{,}2568\,S + 0{,}08\,U_r, \qquad \beta = 2 - 1{,}7912\,S - 0{,}5302\,U_r + 0{,}2824\,U_r^2$$

avec $S = H_s/L_{01}$ et $U_r = \dfrac{H_s}{4\pi^2 h}\left(\dfrac{L_{01}}{h}\right)^2$ (nombre d'Ursell).

**C'est la formule à utiliser pour prédire les crêtes extrêmes**. Raffinement : Karmpadakis & Swan (2022). **【EN LIGNE, même page】**

### Distribution non-linéaire de l'élévation de surface

La page donne la distribution exacte à l'ordre 2 de Fuhrman, Klahn & Zhai (2023), J. Fluid Mech. 970, A38 **【EN LIGNE, même page, annexe C】** :

$$p(\zeta) = \left|\frac{2}{S}\right|^{1/3}\exp\left(\frac{1}{3S^2}+\frac{\zeta}{S}\right)\mathrm{Ai}(\chi), \quad \chi = \left|\frac{2}{S}\right|^{1/3}\left(\frac{1}{2|S|}+\zeta\frac{S}{|S|}\right)$$

avec $S$ = skewness. C'est très au-delà du besoin immédiat d'un laboratoire, mais **la page cite aussi une version à l'ordre 3 avec kurtosis** (Fuhrman, Zhai & Klahn 2026, JFM 1046, A60), qui montre que « inclusion of the excess kurtosis raises the tail of the probability distribution, corresponding to a higher probability of extreme waves ». **Pour les événements rares, c'est le bon cadre.**

## 4.3 Vent : spectres, profils, houle générée par le vent

### Beaufort et vitesses

La relation empirique moderne **【EN LIGNE — https://en.wikipedia.org/wiki/Beaufort_scale】** :

$$v = 0{,}836\,B^{3/2} \text{ [m/s]}, \qquad v = 1{,}625\,B^{3/2} \text{ [knots]}$$

avec $v$ la vitesse équivalente à **10 m au-dessus de la surface de la mer**. C'est exactement le $U_{10}$ utilisé dans les formules spectrales ci-dessus. **Il y a donc cohérence : Beaufort → $U_{10}$ → spectre PM/JONSWAP.**

### Le profil de vent logarithmique

**Je n'ai trouvé aucune page source donnant la loi logarithmique ou la loi de puissance dans cette session.** **【MÉMOIRE seulement** — à vérifier} : la loi de paroi en atmosphère neutre s'écrit

$$U(z) = \frac{u_*}{\kappa}\ln\left(\frac{z}{z_0}\right)$$

avec $\kappa \approx 0{,}40$ (constante de von Kármán), $u_*$ la vitesse de frottement, $z_0$ la longueur de rugosité de surface. Sur mer, $z_0$ dépend de l'état de mer (Charnock). **NON VÉRIFIÉ — ne pas coder sans source.** En pratique pour un bassin, le vent soufflera en tunnel à travers le bassin, et le profil dépendra du dispositif de génération.

### Spectres de vent (Kaimal, Davenport, Harris)

**Aucune page source trouvée.** **【MÉMOIRE** : le spectre de Kaimal s'écrit typiquement sous la forme

$$\frac{f S_u(f)}{u_*^2} = \frac{A\, f z / U(z)}{(1 + B f z/U(z))^{5/3}}$$

avec des coefficients dont je ne garantis pas les valeurs. **NON VÉRIFIÉ — ne pas coder.** Ces spectres sont utilisés en génie du vent (structures, bâtiments) et rarement en génie côtier ; leur pertinence pour le LEM est seconde par rapport à la houle. **【SUPPOSÉ】**

C'est une **lacune réelle de cette recherche** : l'axe « vent » est le moins bien couvert par les sources que j'ai pu atteindre. Je le signale franchement plutôt que d'inventer.

### Échelles de vent : Rayleigh et Weibull

**Important** : la distribution **Rayleigh** est le modèle naturel de la **vitesse** du vent (résultante de deux composantes gaussiennes). Wikipedia le dit explicitement **【EN LIGNE — https://en.wikipedia.org/wiki/Rayleigh_distribution】** :

> « One example where the Rayleigh distribution naturally arises is when wind velocity is analyzed in two dimensions. Assuming that each component is uncorrelated, normally distributed with equal variance, and zero mean, then the overall wind speed will be characterized by a Rayleigh distribution. (In reality these assumptions are rarely even approximately satisfied, however, so the Weibull distribution is more frequently used in practice.) »

**Donc : Rayleigh pour le vent est un modèle théorique, Weibull est le modèle pratique.** C'est cohérent avec la pratique du génie éolien (Weibull $k\approx2$ pour le vent, $k$ variable selon le site). **【EN LIGNE pour le principe Weibull = pratique ; MÉMOIRE pour la valeur $k\approx2$】**

La distribution Weibull (définie sous la forme "standard" Wikipedia = paramètres $k$ de forme, $\lambda$ d'échelle) a pour densité et fonction de survie **【EN LIGNE — https://en.wikipedia.org/wiki/Weibull_distribution】** :

$$f(x;\lambda,k) = \frac{k}{\lambda}\left(\frac{x}{\lambda}\right)^{k-1}e^{-(x/\lambda)^k}, \qquad F(x) = 1 - e^{-(x/\lambda)^k}$$

moyenne $\lambda\Gamma(1+1/k)$ ; la Weibull **interpole entre l'exponentielle ($k=1$) et la Rayleigh ($k=2$, $\lambda = \sqrt{2}\sigma$)**.

**Attention aux conventions de paramétrage** : la page Coastal Wiki utilise la notation $(m, \lambda)$ avec $\lambda$ d'échelle (éq. A10) ; la page Wikipedia utilise $(k, \lambda)$. Le Coastal Wiki écrit Rayleigh = Weibull avec $m=2$, $\lambda=H_{rms}$ ; la page Rayleigh de Wikipedia écrit Rayleigh(σ) avec PDF $x/\sigma^2\exp(-x^2/2\sigma^2)$. Donc $\lambda_{CW} = \sqrt{2}\sigma_{Rayleigh}$. **Il faut fixer une convention et s'y tenir dans le code.** **【EN LIGNE pour les deux conventions, SUPPOSÉ pour la mise en correspondance, à vérifier numériquement】**

### Houle générée par le vent

Coastal Wiki donne les relations énergie/période de pic en fonction de $U_{10}$ pour le PM pleinement développé (cf. §4.1). Et une relation pratique indépendante **【EN LIGNE — Statistical description of wave parameters, éq. (1)】** :

$$T_p \approx 5\sqrt{H_{m0}}$$

avec cet avertissement : « It should not be used as a general physical law, especially not for swell-dominated, mixed, fetch-limited or shallow-water wave conditions. » **Donc : ne pas l'utiliser en Méditerranée où le swell est significatif.** **【EN LIGNE】**

Les facteurs de croissance (fetch, durée) ne sont pas donnés sur les pages consultées. **【MÉMOIRE :** les relations de type SMB donnent $gH_s/U^2$ et $gT_p/U$ en fonction de $gX/U^2$ ; **NON VÉRIFIÉ, ne pas coder】**.

## 4.4 Les courants

Coastal Wiki donne un panorama complet et chiffré **【EN LIGNE — https://www.coastalwiki.org/wiki/Currents】** :

| Type de courant | Caractéristique chiffrée |
|---|---|
| **Courant de marée** en embouchure / goulet | « typical maximum current speeds in tidal inlets are approx. 1 m/s » ; jusqu'à ~3 m/s dans les détroits et estuaires |
| **Courant de vent** | « normally located in the upper layer » ; « Wind-generated current speeds are typically less than 5 per cent of the wind speed » |
| **Courant de surcote (storm surge)** | généré par le cisaillement du vent + gradient barométrique ; profil logarithmique ; « strongest at large water depths away from the coastline and in confined areas » |
| **Courant longitudinal (longshore) de zone de déferlement** | « During storms the longshore current can reach speeds exceeding 2.5 m/s » ; varie comme $\sqrt{H}$ et comme $\sin(2\alpha_b)$ |
| **Undertow** | « During moderate conditions… undertow velocities are small. In conditions with large waves, undertow velocities may be up to about 50 cm/s » |
| **Courant de houle (rip, cellules)** | « Rip currents are often rhythmically spaced along the beach, having wavelengths of approximately 100-1000 m » |

**Le point sur la loi de proportionnalité du courant longitudinal est directement utilisable :**

> « The longshore current is generally parallel to the coastline and it varies in strength approximately proportional to the square root of the wave height and with $\sin(2\alpha_b)$ »

$$\implies \bar{v}_{\text{long}} \propto \sqrt{H_s}\,\sin(2\alpha_b)$$

**【EN LIGNE, même page】** — c'est une formule empirique de structure, à ne pas confondre avec la formule de Longuet-Higgins complète. **【MÉMOIRE, NON VÉRIFIÉ】** : la formule de Longuet-Higgins (1970) fait intervenir le rapport d'amortissement de la houle de près de la plage et un nombre de frottement $P$, avec $\bar{v} = \frac{5\pi}{16}\frac{\tan\beta}{f_w}c_b\sin\alpha_b$ — je ne certifie pas ces coefficients.

**Autre point cité** : l'obstruction du courant longitudinal par une structure dans la zone de déferlement produit « offshore-directed jet-like currents, which cause loss of beach material ». **【EN LIGNE, même page】**

**Ce qui manque pour le LEM** : aucune source consultée ne donne de loi d'échelle de courant en similitude de Froude **en présence de roulement et de turbulence**. Le courant de marée se scale comme $u_m = \lambda^{1/2} u_p$ (Froude), mais son effet sur l'affouillement dépend du nombre de Shields, donc de Reynolds de grain, donc ne se scale pas. **【SUPPOSÉ — déduction, cohérente avec la non-similité de Reynolds]** C'est un argument de plus pour traiter les essais houle+courant **séparément** des essais de dimensionnement, ou en acceptant une incertitude.

Un critère de Shields est cité dans la liste des nombres sans dimension du Coastal Wiki/du Coastal Wiki hydrodynamique mais **la page n'est pas consultée**. **NON VÉRIFIÉ.**

## 4.5 Les données réelles — où trouver les états de mer en Méditerranée / Algérie

### Sources vérifiées en ligne

| Source | Contenu | Résolution | URL vérifiée | Gratuit ? |
|---|---|---|---|---|
| **ERA5 (ECMWF/Copernicus C3S)** — « ERA5 hourly data on single levels from 1940 to present » | Réanalyse atmosphérique **et océanique (houle)**. Variables : vent, vagues. Inclut l'océan-wave. | **Atmosphère 0,25° × 0,25° ; océan waves 0,5° × 0,5°** ; **horaire** ; **1940 → présent** ; mise à jour quotidienne, latence ~5 jours ; GRIB | **https://cds.climate.copernicus.eu/datasets/reanalysis-era5-single-levels** ; DOI **10.24381/cds.adbb2d47** ; licence **CC-BY** | **OUI** |
| **Copernicus Marine — « Global Ocean Waves Reanalysis » (WAVERYS), ID GLOBAL_MULTIYEAR_WAV_001_032** | Réanalyse de houle mondiale. Modèle **MFWAM** (3e génération, spectre directionnel). Assimile **SWH altimétrique** et **spectres directionnels Sentinel-1 SAR depuis 2017**. Courants océaniques de **GLORYS12** pris en compte. | **0,2° × 0,2°** ; pas de temps **3 h** ; **1980 → 31 août 2026** ; NetCDF-4 | **https://data.marine.copernicus.eu/product/GLOBAL_MULTIYEAR_WAV_001_032/description** ; DOI **10.48670/moi-00022** | **OUI** (enregistrement requis) |

**Détail important pour la génération de spectres en bassin** : WAVERYS discrétise le spectre **« into 30 frequencies obtained from a geometric sequence of first member 0.035 Hz and a reason 7.5 »** **【EN LIGNE, même page】** — donc une échelle de fréquence logarithmique. C'est **exactement** la structure de discrétisation qu'il faut utiliser pour reconstruire un spectre de batteuse à partir des données Copernicus. **Bonne pratique, directement exploitable.**

Autre point : WAVERYS **sépare** les variables en « sea surface wind wave » (mer du vent) / « primary swell » / « secondary swell », avec hauteur, période moyenne, direction pour chacune. **【EN LIGNE, liste des variables de la fiche produit】** C'est **précieux pour l'Algérie**, où la mer combine souvent une houle d'ouest/nord-ouest et une mer du vent d'est. Le bassin devra générer ces composantes **séparément**, ce que le spectre monomodal JONSWAP ne permet pas.

### Sources vérifiées mais non directement interrogeables

- **EMODnet Physics ERDDAP** — serveur de données océanographiques (bouées, satellites) avec API REST. URL vérifiée : **https://erddap.emodnet-physics.eu/erddap/index.html** — « View a List of All 803 Datasets ». **Une recherche sur « Algeria » dans ce serveur renvoie ZÉRO résultat** (testé : https://erddap.emodnet-physics.eu/erddap/search/index.html?searchFor=Algeria ⟹ « Your query produced no matching results »). **【EN LIGNE — résultat de recherche confirmé】**

  **Interprétation** : EMODnet ne couvre pas (ou ne nomme pas) les eaux algériennes. **Conséquence importante : il n'existe, dans les sources que j'ai pu atteindre, aucune série de bouée algérienne en accès libre.** C'est une conclusion forte et à transmettre au laboratoire : **les données de bouées in situ pour le littoral algérien sont probablement à chercher du côté national (Office National de la Météorologie, Service Hydrographique de la Marine, universités, laboratoires), et à faire acquérir ou partager par convention.** **【SUPPOSÉ pour la partie nationale — je n'ai pas pu vérifier ce que détiennent les organismes algériens】**

- **ESA CCI / CCI+ Sea State** — jeu de données de 18 ans (2002-2020) sur les variables de l'état de mer, à partir d'altimétrie, SAR, in situ. DLR a étendu l'algorithme au mode vague de Sentinel-1 ▸ archive complète traitée. **【EN LIGNE — https://www.dlr.de/en/eoc/research-transfer/projects-missions/cci-sea-state/ et https://climate.esa.int/en/projects/sea-state/】** Utile pour la **climatologie** et la validation, moins pour des états de mer à générer.

- **WAVEWATCH III / SWAN** — mentionnés comme modèles spectraux open-source dans la table des outils du Coastal Wiki **【EN LIGNE — https://www.coastalwiki.org/wiki/Modelling_coastal_hydrodynamics, Table 2】** : « Spectral wave modelling : SWAN ; WAVEWATCH III — Offshore and coastal wave climates, wave transformation — Low to moderate — **Open source** ». C'est la voie pour **retro-modéliser** une série de houle nearshore à partir de l'ERA5 offshore, avant injection en bassin.

### Ce que je n'ai pas pu trouver / vérifier

- **Aucune source en ligne consultée ne donne un atlas de houle algérien**. **NON VÉRIFIÉ.**
- **Aucun accès aux bouées in-situ méditerranéennes algériennes**. Le test EMODnet renvoie zéro. **【EN LIGNE pour le résultat négatif】**
- **Copernicus Marine Med (Mediterranean Sea Waves Analysis/Forecast)** — je sais de mémoire qu'il existe des produits régionaux Med (MEDSEA_WAV...), mais **je ne les ai pas vérifiés en ligne** ; par analogie avec le produit global vérifié, ils existent probablement. **NON VÉRIFIÉ — à vérifier avant de citer.**
- **L'API Copernicus Marine pour l'Algérie** existe techniquement (0,2° couvre la Méditerranée), mais je n'ai pas testé d'extraction sur un point algérien.

## 4.6 Niveaux d'eau extrêmes et surcotes

### Décomposition du niveau d'eau

Coastal Wiki donne une décomposition opérationnelle **【EN LIGNE — https://www.coastalwiki.org/wiki/Extreme_storms】** :

> « Sea level is composed of three components, namely the mean sea level, the tidal level and zero mean surge level (i.e. the meteorological residual). »

$$\eta_{total} = \eta_{MSL} + \eta_{marée} + \eta_{surcote}$$

**La surcote (storm surge) est définie comme le résidu météorologique** : « mainly induced by the inverse barometer effect and strong winds ».

### Définition d'un événement de surcote et d'un événement de houle

**【EN LIGNE — même page】** :

- **Tempête de houle** : événement où $H_s$ dépasse un seuil critique pendant une durée minimale. Exemple chiffré donné pour l'Espagne méditerranéenne : « $H_s$ overpasses the threshold of **2 m** with a minimum duration of **6 h** ». **C'est un point de comparaison utile pour l'Algérie.** On définit aussi un temps maximum sous le seuil toléré dans un même événement.
- **Événement de surcote** : même logique avec un seuil de surcote.

### Analyse des extrêmes

**【EN LIGNE — même page】** :

- **Block maxima (taille de bloc = 1 an)** ⟹ famille **GEV** (Generalized Extreme Value).
- **POT (Peaks Over Threshold)** ⟹ excès au-dessus du seuil suivent une **GPD** (Generalized Pareto), nombre d'événements **Poisson**. Modèle bidimensionnel ($y$, $N_u$).

### Le point vraiment important : probabilité conjointe

**【EN LIGNE, même page】** — c'est le passage sur lequel un logiciel qui ne fait que des calculs séparés est faux :

> « The most frequent natural hazards to coastal areas, such as coastal flooding and coastal erosion, are particularly likely when high tides, storm surge and/or large waves occur at the same time. Where the source of a hazard consists of more than one variables… it is necessary to consider the joint probability distribution of these variables. »

Méthodes citées :
1. Approche simple : distributions marginales + évaluation de la dépendance ; période de retour conjointe exprimée en combinant les marginales.
2. Approche complète : ajuster une distribution conjointe et extrapoler. Nécessite beaucoup de données simultanées. **Théorie des valeurs extrêmes multivariée** et **copules**.
3. Copules : « able to model multivariate datasets with mixed marginal distributions and complex dependence structures ».

Exemples d'application cités : $(H_s, T_p)$, $(H_s, T_m)$, surcote $S$ et « fullness » $F$ de la courbe de surcote, et surtout **trivariées** (Corbella & Stretch) : hauteur de vague, période, **durée de tempête**, niveau d'eau, temps inter-arrivée.

**Le concept opératoire clé** **【EN LIGNE, même page】** :

> « Failure probability referring to the occurrence of a particular response (i.e. overtopping, force on the structure) can be obtained by intersecting the equal response curve with the joint exceedance probability curve of a certain joint return period. The intersection point is referred to as the **worst case loading combination** (critical condition) for the response under study. The area within the response curve represents the failure probability of the structure for this particular response. »

**Exemple chiffré donné** : « joint return period of 4000 years for a design overtopping discharge $Q = 0{,}002$ m³/s/m of a seawall at the Dutch coast. The wave period for the resulting failure condition is $T = 8{,}4$ s ».

**C'est le concept central du jumeau numérique.** Ce n'est pas une houle de projet imposée, c'est **la combinaison $(H_s, \eta, T)$ qui produit la réponse critique**. Le logiciel doit donc savoir construire une courbe de réponse égale (iso-dommage, iso-déversement, iso-force) **sur le plan** $(H_s, \eta)$ — ce que **seul** un grand nombre d'essais (ou un modèle numérique calé sur les essais) permet.

### Désignation des niveaux d'eau par approche fiabiliste

**【EN LIGNE, même page】** : mention des approches probabilistes basées sur la fiabilité, de l'optimisation de conception sous contrainte de coût et de probabilité de ruine, et de la conception basée sur le risque où « the failure probability for which the structure is designed depends on the consequences of failure ». Ce sont exactement les niveaux de sécurité dont parle **PIANC WG 196** (cf. §1.6).

### Ce qui manque pour l'Algérie

**Aucune donnée chiffrée de surcote ou de niveau d'eau extrême pour l'Algérie n'a été trouvée dans les sources consultées.** Toutes les valeurs chiffrées du Coastal Wiki sont néerlandaises, britanniques, catalanes ou américaines. **NON VÉRIFIÉ.**

**Conséquence directe et importante** : le laboratoire ne pourra pas produire un niveau d'eau de projet algérien à partir de la littérature ouverte. Il faudra :
1. dériver les niveaux d'eau extrêmes du site à partir d'ERA5 (vent + pression) + un modèle de surcote (2D) + une marée astronomique locale (les marées algériennes sont faibles, **【MÉMOIRE** : microtidal, ordre de quelques dizaines de cm — **NON VÉRIFIÉ】**),
2. ou obtenir les données in situ nationales.

**Ce point est un risque projet majeur à signaler dès maintenant.** **【SUPPOSÉ — conclusion personnelle, mais elle découle directement du vide documentaire constaté】**

---

# CE QUE ÇA CHANGE POUR LE LABO

## A. Les grandeurs que le laboratoire doit pouvoir MESURER

Je les classe par **faisabilité immédiate** avec 5 bassins + 1 canal de traction.

### A1. Instrumentation de base — indispensable, à acquérir ou vérifier

| Grandeur | Unités | Où | Criticité |
|---|---|---|---|
| Élévation de surface libre $\eta(t)$ — plusieurs points | m, précision mm | Tous bassins | **Vitale** |
| Séparation incident/réfléchi | — | Tous | **Vitale** (sinon tout est biaisé) |
| Spectre directionnel $S(f,\theta)$ | m²/Hz/rad | Bassins 3D | **Vitale** pour l'axe 4 |
| Vent $U(z)$ à plusieurs hauteurs, $U_{10}$ | m/s | Bassins avec générateur de vent | **Vitale** si le vent est un paramètre d'essai |
| Courant $\bar{u}(z)$ | m/s | Canal, bassins | **Vitale** si courant = paramètre |
| Niveau d'eau moyen $\bar{\eta}$ | m | Tous | **Vitale** (set-up, surcote simulée) |
| Profil bathymétrique avant/après | m | Bassins à fond mobile | **Vitale** pour le dommage |

### A2. Instrumentation structurelle — le cœur du besoin déclaré

| Grandeur | Unités | Remarque critique |
|---|---|---|
| **Force / moment sur un élément** (pieu, duc-d'albe, bloc) | N, N·m | **Cellule de charge + jauges** ; raideur connue et documentée |
| **Pression sur paroi** (caisson, mur de quai) | Pa | Capteurs affleurants, haute fréquence (≥ 1 kHz) |
| **Pression interstitielle dans noyau / sous caisson** | Pa | Différentielle, enterrée |
| **Déplacement / rotation d'un bloc** | m, rad | Vision + marqueurs, ou accéléromètres |
| **Profondeur d'érosion de carapace** | m | Photogrammétrie / laser — **meilleur critère que $S_d$** (cf. §2.1) |
| **Déplacement d'un caisson** (glissement, basculement) | m, rad | LVDT, laser, vision |
| **Efforts de mouillage / aussières** | N | Dynamomètre in-line + ressort de raideur ajustée |
| **Mouvement 6 DOF d'un flotteur** | m, rad | Optique / inertiel |

**Investissement prioritaire n°1** : **une chaîne d'acquisition dynamique ≥ 5 kHz, synchronisée, 16+ voies**, avec conditionnement de jauges. Sans cela, les essais d'impact et de réponse dynamique ne sont pas exploitables — et c'est précisément ce que demande un client qui veut savoir si son caisson tient.

**Investissement prioritaire n°2** : **un système de mesure de profil 3D** (photogrammétrie calibrée ou scanner laser) pour la carapace. C'est ce qui transforme « on a vu des blocs bouger » en « $S_d = 3{,}2 \pm 0,4$ ».

### A3. Grandeurs qu'il faut pouvoir mesurer mais qui sont difficiles

- **Champ de vitesse** près de la structure (ADV, PIV, LDV). Nécessaire pour valider Morison et comprendre l'affouillement. **Coûteux.**
- **Contenu en air / aération** au déferlement. **Très difficile**, et c'est pourtant la source de l'erreur d'échelle n°1. À défaut, documenter le biais comme systématique.
- **Granulométrie et densité des matériaux modèles** ($\Delta$, $d_{n50}$). Facile mais **indispensable et souvent négligé**.
- **Densité relative in situ du fond sableux** (pour la liquéfaction) — difficile en bassin, et de toute façon non scalable.

## B. Les grandeurs que le laboratoire doit pouvoir PRÉDIRE

C'est le contrat avec le client. Je les classe par **niveau de confiance que la science permet**.

### B1. Confiance élevée — le LEM peut s'engager

| Grandeur à prédire | Base | Incertitude typique |
|---|---|---|
| $S_d$ / $N_{od}$ (dommage de carapace) sous houle irrégulière | Van der Meer 1988 / Etemad-Shahidi-Scaravaglione | Bonne si même matériau, même pente, pas de rupture d'élément ; **attention : $S \propto H_s^5$ amplifie les erreurs** |
| $D_{n50}$ requis pour un $S_d$ donné | idem + Hudson en contrôle | ±10–20 % typique **【SUPPOSÉ】** |
| $R_2$ (run-up 2 %) | EurOtop : $R_2 = 1{,}65\gamma_f H_{m0}\xi$ plafonné | Prévision « pas meilleure que $0{,}25R$ » selon la source, soit **±25 %** |
| $q$ (déversement moyen) | EurOtop 2018 ; van Gent 2022 | Facteur 2–3 réaliste **【EN LIGNE : « The standard deviation of observational data with respect to this formula is about a factor 3 » pour Etemad-Shahidi 2022】** |
| $K_t$ (transmission, digue basse) | d'Angremond / van Gent 2023 | 62 % des données à ±20 %, 87 % à ±50 % **【EN LIGNE】** |
| Force de houle sur pieu (Morison) | Morison 1950 + $C_d$, $C_m$ mesurés | Bonne **si** les coefficients sont issus des essais, pas d'un table |
| Charge quasi-statique sur paroi verticale (Goda, Brossotti) | Goda 1974 + Takahashi 1994 ; CEM VI-5 | Bonne hors régime impulsif |
| Combinaison critique $(H_s, \eta)$ produisant une réponse donnée | analyse conjointe / copules | **Le vrai livrable du jumeau numérique** |

### B2. Confiance moyenne — le LEM peut s'engager avec intervalle large

- **Affouillement au pied** : possible en relatif (quel cas est pire), pas en absolu. **Correction d'échelle non maîtrisée.**
- **Effort d'accostage / défense** : dépend de la vitesse d'accostage que le client doit fournir ; la physique est bien établie mais les valeurs de $C_e$, $C_m$ à vérifier.
- **Transmission d'un brise-lames flottant** : très dépendante du mouillage et de la connexion, donc de la maquette.

### B3. Confiance faible — le LEM ne doit PAS s'engager (ou seulement avec avertissement contractuel explicite)

- **Pression d'impact absolue** — biaisée par l'aération, surestimée. **【EN LIGNE : « physical model test overestimate the maximum forces on the wall »】**
- **Rupture structurelle d'un élément en béton** (Dolos, Tetrapod, caisson en BA) — problème de Cauchy non résolu en Froude. **【EN LIGNE : « the model structure will be $\lambda$ too stiff which lead to erroneous resistance obtained in the model »】**
- **Rupture d'un géotextile / géotube** — modèle délibérément trop résistant (1:1 à 1:3). **【EN LIGNE】**
- **Liquéfaction du sol** — nécessite une centrifugeuse. **【EN LIGNE】**
- **Transport sédimentaire quantitatif** sans distorsion + lois de Vellinga. **【EN LIGNE + NON VÉRIFIÉ pour les exposants】**
- **Niveaux d'eau extrêmes algériens** — non disponibles dans la littérature ouverte consultée. **【EN LIGNE pour le vide constaté】**

**Recommandation forte** : le logiciel doit porter cette classification **dans son interface**, pas dans une note de bas de page. Un utilisateur qui demande « la pression d'impact sur mon caisson » doit voir apparaître un avertissement de niveau 3. C'est de la responsabilité professionnelle, pas du confort. **【SUPPOSÉ — recommandation personnelle, mais c'est le cœur de la crédibilité du labo auprès des autorités portuaires】**

## C. Les essais que le logiciel doit pouvoir décrire

Je propose une **taxonomie de 12 essais**, chacun avec ses entrées/sorties. C'est la spécification fonctionnelle minimale.

### T1 — Stabilité de carapace 2D (canal à houle)
- **Entrées** : profil du fond, géométrie de la digue (cot $\alpha$, crête, berme), $D_{n50}$, $D_{core}$, $\rho_r$, $\rho_w$, $\gamma$, spectre ($H_{m0}$, $T_{m-1,0}$ ou $T_p$, $\gamma_{JONSWAP}$), $n$ vagues, niveau d'eau
- **Sorties** : $S_d(t)$, $N_{od}$, profil final, profondeur d'érosion, $K_t$ si crête basse
- **Critère de ruine** : table Van der Meer (§2.1) ou seuil client
- **Échelle** : $\ge1{:}30$ recommandé pour éviter $T_m<0{,}35$ s **【EN LIGNE pour le seuil】**
- **Sources de ruine prédictibles** : hydraulique seule (pas la rupture de bloc)

### T2 — Stabilité de carapace 3D et effet d'angle (bassin)
- **Idem T1** + angle d'incidence $\beta$, étalement directionnel
- **But** : quantifier $\gamma_\beta$ pour le cas réel ; comportement de la tête (roundhead)
- **Remarque** : le roundhead est plus exposé que le tronc — **【EN LIGNE : « High-density armor elements are recommended for the breakwater tip (the so-called roundhead), which is more strongly exposed to wave attack than the breakwater trunk »】**

### T3 — Charge et stabilité de caisson (canal 2D + bassin)
- **Entrées** : géométrie caisson (largeur, hauteur, poids, ancrage), fondation (perméable / imperméable), bathymétrie $d$, spectre, niveau d'eau, surcote
- **Sorties** : distribution de pression $p(z,t)$, sous-pression $p_u(t)$, effort horizontal intégré, moment de basculement, déplacement résiduel, moments de renversement
- **Modes de ruine** : glissement, basculement — **【EN LIGNE】**
- **Critère** : coefficient de sécurité $\ge$ seuil client, ou fiabilité
- **Alerte** : la charge de retour (Boccotti) doit être testée en eau profonde ($d/L>0{,}2$)

### T4 — Impact de déferlement sur mur vertical
- **Entrées** : même T3 + conditions de déferlement ($\xi$, pente de fond)
- **Sorties** : $F(t)$ à haute fréquence, distribution statistique des pics, $F_{1/250}$, durée des impulsions
- **Critère** : résistance locale du béton (fournie par le client) vs contrainte mesurée — **avec avertissement de surestimation**
- **Important** : ce n'est PAS un essai de stabilité globale (la page le dit : le pic est localisé, n'affecte pas la stabilité d'ensemble, mais cause du dommage local)

### T5 — Run-up et déversement (canal 2D)
- **Entrées** : profil, géométrie, spectre, $R_c$, $\gamma_f$
- **Sorties** : $R_2$, $q$, volumes individuels $V_{2\%}$, hauteurs $h_{2\%}$, vitesses $u_{2\%}$
- **Formules de contrôle** : EurOtop §4.1 ; $V_2$, $h_2$, $u_2$ selon de Ridder et al. 2025 (formules données en ligne, cf. §2.1 du fichier 1 — en fait §4.1 de l'axe 4) **【EN LIGNE — formulas (6) de Wave_overtopping】**
- **Critère** : seuils de déversement admissibles par usage (EurOtop chapitre hazards)

### T6 — Effort sur duc-d'albe / pieu (canal + bassin)
- **Entrées** : $D$, hauteur, profondeur d'encastrement, spectre, courant, $KC$, $Re$
- **Sorties** : $F(t)$ en ligne et en travers (portance), cartographie $C_d(KC, Re)$, $C_m(KC, Re)$
- **Critère** : moment à l'encastrement vs résistance fournie par le calcul de structure
- **Gain** : la cartographie $C_d$, $C_m$ est **le livrable scientifique durable du labo** — c'est réutilisable pour tout futur projet

### T7 — Affouillement autour d'un pieu / duc-d'albe (canal à fond mobile)
- **Entrées** : $D$, $U$ ou houle, sable ($d_{50}$, $\sigma_g$, densité), durée
- **Sorties** : profondeur d'affouillement d'équilibre, cinétique temporelle
- **Critère** : affouillement vs fiche disponible
- **Alerte** : mesurer **en continu ou au pic**, pas à la fin **【EN LIGNE — Bridge scour : « the maximum depth of scour cannot be simply modelled after the event »】**

### T8 — Affouillement au pied d'un ouvrage (canal à fond mobile)
- **Entrées** : géométrie du pied (talus, berme, enrochement de protection), sable, houle / courant
- **Sorties** : $S$ (affouillement), évolution du profil, répartition du sable érodé
- **Base** : la seule loi vérifiée en ligne pour les murs/revetements : $S/H_0$ de 0,35 à 0,8 quand $\xi$ de 0,5 à 1,3, puis plafonnement **【EN LIGNE — Seawalls and revetments】**

### T9 — Digue basse / immergée : transmission + morphologie (bassin 3D à fond mobile)
- **Entrées** : géométrie, freeboard $R_c$, largeur de crête $G_c$, brèches $L_G$, spectre, plage
- **Sorties** : $K_t$, setup, courants de retour, évolution du trait de côte (salient / tombolo / érosion)
- **Critère** : $C_t$ cible + position du trait de côte
- **Alertes** : le résultat peut être **érosion** (2 cellules) ou **accrétion** (4 cellules) ; dépend de $h_B$ et des brèches — **impossible de prédire sans 3D**

### T10 — Agitation / absorption portuaire (bassin 3D)
- **Entrées** : plan de masse du port, bathymétrie, spectre, direction
- **Sorties** : coefficients d'agitation dans le bassin, périodes de résonance
- **Critère** : seuils d'agitation par type de navire/activité
- **Notes** : résonance portuaire typiquement 2–10 min **【EN LIGNE — Waves】** ; nécessite excitation des ondes longues (set-down compensation, second ordre) **【EN LIGNE — Scaling Issues】**

### T11 — Navire amarré / ducs d'amarrage (bassin 3D)
- **Entrées** : navire (maquette), raideurs d'aussières et de défenses, spectre, vent, courant
- **Sorties** : mouvements 6 DOF, efforts sur aussières, efforts sur défenses, taux d'indisponibilité
- **Critère** : critères de mouvement acceptable (PIANC WG 212 « Criteria for Acceptable Movement of Ships at Berths », juillet 2023 — **【EN LIGNE, page 2 de l'index MarCom】**)
- **Note d'échelle** : échelles usuelles 1:80 à 1:120 **【EN LIGNE — « Usual scales range between 1:80 and 1:120 »】**

### T12 — Brise-lames flottant (bassin 3D)
- **Entrées** : géométrie (largeur $W$, tirant d'eau, mouillage), spectre
- **Sorties** : $C_t = H_t/H_i$, mouvements 6 DOF, efforts de mouillage, efforts de connexion
- **Critère** : $C_t$ cible + efforts < capacités de mouillage
- **Alerte** : la ruine est souvent le mouillage, pas l'hydraulique

## D. Ordre de priorité — ma recommandation

### Priorité 0 — à faire avant d'écrire une ligne de logiciel (2–3 mois)

1. **Acquérir les 3 documents de base** : Hughes (1993), Frostick/McLelland/Mercer (2011, IAHR), Heller (2011). Sans eux, le logiciel sera construit sur des lois d'échelle approximatives.
2. **Télécharger les gratuits** : EurOtop 2018 (immédiat), CEM USACE (à récupérer), Mangor 2017 (DHI), van der Meer 2021 (JCHS, libre).
3. **Mesurer la densité et la granulométrie des matériaux disponibles en Algérie** (agrégats, sables modèles) — déterminant pour tout le reste.
4. **Établir le seuil de similitude du bassin** : à partir des dimensions réelles des 5 bassins et 1 canal, calculer $\lambda_{min}$ pour que $T_m \ge 0{,}35$ s et $h_m \ge 2$ cm sur les cas de projet réels. **Cela peut révéler qu'une échelle impossible est demandée par certains clients.**

### Priorité 1 — le socle logiciel (6–12 mois)

5. **Module échelles** : conversion bidirectionnelle prototype ↔ modèle, avec tous les rapports, avec la documentation des limites (Cauchy, Weber, Reynolds).
6. **Module spectres** : PM, JONSWAP (avec $\gamma$ paramétrable **et un défaut méditerranéen justifié**), génération de séries temporelles, séparation mer du vent / swell. **TMA à trancher après recherche complémentaire.**
7. **Module statistiques** : Rayleigh, Weibull, Battjes–Groenendijk en eau peu profonde, Forristall pour les crêtes.
8. **Module prédiction T1 + T5** (carapace + run-up/déversement) : les plus fiables, les plus demandés, et ceux où les formules sont entièrement vérifiées. C'est là qu'on gagne la crédibilité.

### Priorité 2 — le différenciateur (12–24 mois)

9. **Module T3 + T4** (caisson : Goda, sous-pression, retour, impact). Nécessite la chaîne d'acquisition dynamique et les coefficients Goda/Takahashi — non vérifiés dans cette recherche.
10. **Module T6** (Morison + cartographie $C_d$, $C_m$ par essais). C'est le livrable scientifique du labo : un abaque propre sur la géométrie de ducs-d'albe locaux.
11. **Module T7 + T8** (affouillement), en assumant les limites.
12. **Module analyse conjointe $H_s$/niveau** — le vrai cœur du jumeau numérique : produire la combinaison critique, pas la houle imposée.

### Priorité 3 — ce qui demandera des essais et/ou de la CFD

13. **T9** (digue basse 3D morphologique) — nécessite un bassin 3D à fond mobile + une stratégie de mesure de fond.
14. **T10/T11** (agitation portuaire, navire amarré) — si le labo a déjà une pratique sur ces essais (probable, vu « essais sur modèles réduits pour chantiers et autorités portuaires »), c'est la **voie la plus rapide vers un revenu**, parce que les trois manuels PIANC (WG 212, WG 186, WG 211) donnent les critères acceptables.
15. **T12** (flottant) — niche.

### Ce qui n'est pas dans le périmètre et qu'il faut dire

- **La liquéfaction et le tassement** — nécessitent une centrifugeuse.
- **La rupture structurelle du béton** — nécessite un essai de résistance isolé + calcul.
- **Le transport sédimentaire quantitatif long terme** — nécessite des modèles numériques (XBeach, Delft3D) calés sur les essais.

## E. Trois vérités inconfortables à transmettre au laboratoire

1. **Le jumeau numérique ne peut pas être "prédictif" au sens où un client l'entend.** Il peut produire une prédiction **conditionnelle avec intervalle de confiance** : $S_d = 3{,}2 \pm 1{,}1$ sous $(H_s=4{,}5\,\text{m}, T_p=9\,\text{s}, \eta=+0{,}6\,\text{m})$, avec les 5 sources d'incertitude décomposées. C'est ce que la science permet. Promettre la valeur ponctuelle est le risque principal.

2. **La valeur du labo n'est pas dans le logiciel, elle est dans la base d'essais.** Le logiciel ne fait que mettre en forme des formules empiriques publiées — que le client peut acheter pour 200 € en achetant le Rock Manual. Ce que le client ne peut pas acheter, c'est **1000 essais sur son site, avec son sable, ses blocs, sa bathymétrie**. Le logiciel doit donc être conçu comme l'**interface commerciale** de la base d'essais, pas comme un produit autonome. **【SUPPOSÉ — recommandation stratégique personnelle】**

3. **Le point faible documentaire est la Méditerranée et l'Algérie.** Toutes les données chiffrées vérifiées en ligne sont européennes du Nord, catalanes ou américaines. Aucune bouée algérienne en accès libre, aucune valeur de surcote algérienne, aucun $\gamma$ JONSWAP méditerranéen vérifié. **La première tâche scientifique du projet n'est donc pas informatique, elle est océanographique : constituer un atlas de houle, de niveaux d'eau et de surcotes pour les sites algériens.** Et ce corpus, une fois construit, sera un actif scientifique unique en Algérie.

---

# NOTES DE FIABILITÉ ET LACUNES DE CETTE RECHERCHE

Pour que le laboratoire sache exactement où placer sa confiance.

## Ce qui est SOLIDE (lu intégralement en ligne cette session)

- Toutes les formules et valeurs marquées **【EN LIGNE】** avec URL : Hudson, Van der Meer, Etemad-Shahidi/Scaravaglione, Goda (description), Boccotti, Cuomo, Morison, KC, Iribarren, breaker index, run-up (Hunt, Stockdon, van der Meer & Stam), overtopping (EurOtop, van Gent, Etemad-Shahidi, de Ridder, Tuozzo), transmission (d'Angremond, van Gent, Huang), PM/JONSWAP (formes normalisées), Rayleigh/Weibull/Forristall, échelles et effets d'échelle, causes de ruine, liquéfaction, scour de mur, courants, Beaumont/Beaufort, ERA5, WAVERYS, EMODnet.
- Les **lois d'échelle** $L$, $T$, $u$, $A$, $V$, $Q$, $F$, $\sigma$ : dérivation directe de Froude, cohérente avec les mentions explicites ($\lambda^2$ surface, $\lambda^{1/2}$ temps, $\lambda^3$ coût).

## Ce qui est FAIBLE et à re-vérifier AVANT usage

- **Coefficients de Goda ($\alpha_1, \alpha_2, \alpha_3$)** — la page ne les donne pas. Il faut le **CEM Vol. VI-5 pp. 145-173** ou **Goda 2010**. **NON VÉRIFIÉ, ne pas coder.**
- **Formule TMA** — aucune source trouvée. **NON VÉRIFIÉ.**
- **Spectres de vent (Kaimal, Davenport, Harris)** — aucune source trouvée. **NON VÉRIFIÉ.**
- **Loi logarithmique de vent** — aucune source trouvée. **NON VÉRIFIÉ.**
- **Exposants des lois de Vellinga** — mentionnées sans formule. **NON VÉRIFIÉ.**
- **Facteurs de correction d'échelle pour l'affouillement sur cylindre** — mentionnés sans valeurs. **NON VÉRIFIÉ.**
- **Valeurs usuelles de $C_d$, $C_m$ pour un cylindre sous houle** — classiques mais non vérifiées. **NON VÉRIFIÉ.**
- **Énergie d'accostage, vitesse d'accostage, coefficients $C_e$/$C_m$** — PIANC WG 211 non consulté. **NON VÉRIFIÉ.**
- **Référence ONU/PNUD de modélisation côtière** — mentionnée par le demandeur, **non trouvée ni confirmée**. Je ne la cite pas.
- **Existence d'un guide PIANC dédié à la modélisation physique** — non trouvé dans l'index MarCom consulté (pages 1 à 5). **Je ne certifie pas son existence.** À vérifier côté InCom/RecCom.
- **Coefficients JONSWAP dimensionnels (avec fetch)** — non trouvés.

## Ce qui n'a PAS pu être fait

- **Recherche bibliographique par mots-clés** (l'outil `web_search` a échoué : HTTP 401 pendant toute la session). Conséquence : couverture plus faible sur les **articles de revue récents** (2018-2026) hors ceux cités par le Coastal Wiki, qui est lui-même à jour (dernières éditions 2026 consultées).
- **Lecture des documents payants** (Rock Manual, CEM, Hughes 1993, Heller 2011, PIANC). Seuls les résumés/mentions sont connus.
- **Extraction de données Copernicus/ERA5** sur un point algérien. La disponibilité est confirmée, le test ne l'est pas.
- **Vérification de l'existence de jeux de données nationaux algériens.**

## Ce que je recommande comme recherche complémentaire

1. **Interroger un moteur de recherche académique** : Google Scholar, Scopus, Web of Science sur « physical modelling coastal structures scale effects 2020-2026 », « resilience-based design breakwaters », « TMA spectrum generation wave flume ».
2. **Vérifier le PIANC InCom** pour un éventuel guide de modélisation.
3. **Rechercher spécifiquement** : « Algeria wave hindcast », « Mediterranean wave climate Algeria buoy », « storm surge Algeria », « JONSWAP gamma Mediterranean ».
4. **Consulter Mazzaretto, Menendez & Lobeto (2022), Ocean Engineering 266, 112756** : « A global evaluation of the JONSWAP spectra suitability on coastal areas » — **la référence la plus directement utile pour calibrer $\gamma$ en Méditerranée.**
5. **Télécharger van der Meer (2021), J. Coastal and Hydraulic Structures** (libre) : https://journals.open.tudelft.nl/jchs/article/view/5661

---

*Fin de la note. Fichier 1 (AXE 1, AXE 2) : `RECHERCHE_LEM_JUMEAU_NUMERIQUE.md`. Fichier 2 (AXE 3, AXE 4, recommandations) : ce fichier.*
