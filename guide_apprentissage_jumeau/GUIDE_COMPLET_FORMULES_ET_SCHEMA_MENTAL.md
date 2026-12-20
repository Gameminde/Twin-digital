# Cahier d'Apprentissage Hydraulique & Maritime — Toutes les Formules Expliquées Symbole par Symbole

Ce document a été conçu selon la manière naturelle dont le cerveau humain comprend et retient la physique :
1. **D'abord l'histoire concrète** (ce que vos yeux voient en mer, raconté simplement sans jargon).
2. **Ensuite la formule écrite clairement**, suivie du **dictionnaire complet de chaque lettre** (comment elle se prononce, ce qu'elle représente physiquement, son unité et sa valeur habituelle).
3. **Puis la réaction vivante** (« Si j'augmente ce terme, que fait l'eau ? »).
4. **Enfin la fonction exacte dans le logiciel** (quelles entrées elle reçoit, comment elle calcule, ce qu'elle renvoie).

---

## Vue d'Ensemble — Les 3 Idées Simples qui gouvernent tout le logiciel

Avant d'ouvrir les chapitres, retenez que **toutes** les formules d'ingénierie maritime ne racontent que trois phénomènes :

1. **L'embouteillage d'énergie quand le fond remonte**
   Au large, l'énergie des vagues avance vite dans une eau très profonde. Près de la plage, le fond remonte et freine l'avant de la vague. Comme l'arrière continue de pousser, l'eau s'empile en hauteur : la vague gonfle (*shoaling*), tourne face à la plage (*réfraction*), puis finit par trébucher et casser quand il n'y a plus assez d'eau sous elle (*déferlement*).

2. **Le duel entre la poussée de l'eau et le poids sous l'eau**
   Une vague qui frappe un rocher, un bloc de béton, un mur de quai ou un grain de sable essaie de l'arracher. Ce qui retient l'objet, c'est **son poids immergé** (sa densité moins celle de l'eau) et **son accrochage avec ses voisins**. Toutes les formules de stabilité (Hudson, Van der Meer, Goda, Shields, Morison) comparent simplement la force qui pousse à la force qui retient.

3. **Le croisement des vagues : soit elles s'additionnent, soit elles s'annulent**
   Si une vague rebondit contre un mur plein, l'aller et le retour s'additionnent : la hauteur d'eau double presque devant le quai (*clapotis*). Mais si on creuse dans le quai une chambre d'eau réglée au **quart de la longueur de la vague** (*Quai Jarlan*), l'onde qui ressort arrive pile à contretemps : sa bosse remplit le creux de la suivante et **éteint l'agitation**.

---

## Chapitre 1 — Naissance de la Houle au Large (Dispersion, Orbites & Tempêtes)

### 1.1 Relation de Dispersion d'Airy : comment la profondeur dicte la longueur des vagues

**Ce qui se passe en vrai :**
Supposez qu'au large, il passe une crête de vague toutes les $10\text{ secondes}$. Ce rythme de $10\text{ secondes}$ est l'horloge de la vague : il ne changera **jamais** jusqu'à la plage. En revanche, dès que le fond marin remonte, la vague frotte contre l'espace réduit sous elle et ralentit. Comme il arrive toujours une nouvelle crête toutes les $10\text{ secondes}$ derrière une vague qui avance moins vite, l'écart entre deux crêtes se resserre comme un accordéon. La relation de dispersion calcule exactement cet écartement.

$$\omega^2 = g \cdot k \cdot \tanh(k \cdot d)$$

**Chaque lettre expliquée une par une :**

| Symbole | Prononciation | Ce que c'est concrètement | Unité | Ordre de grandeur réel |
| :--- | :--- | :--- | :--- | :--- |
| $\omega$ | *oméga* | **Pulsation (cadence de la vague)** : vaut $\frac{2\pi}{T}$, où $T$ est le temps en secondes entre deux crêtes. Plus $T$ est court, plus $\omega$ est grand. | $\text{rad/s}$ | $0,31\text{ à }1,57\text{ rad/s}$ (pour $T = 4\text{ à }20\text{ s}$) |
| $g$ | *gé* | **Gravité terrestre** : la force de rappel qui tire chaque bosse d'eau vers le bas pour la refaire descendre. | $\text{m/s}^2$ | $9,80665\text{ m/s}^2$ (fixe) |
| $k$ | *ka* | **Nombre d'onde (resserrement spatial)** : vaut $\frac{2\pi}{L}$, où $L$ est la distance en mètres entre deux crêtes. **C'est l'inconnue qu'on cherche !** Grand $k$ = vagues courtes et serrées ; petit $k$ = vagues longues. | $\text{rad/m}$ | $0,03\text{ rad/m}$ ($L \approx 200\text{ m}$ au large) à $0,25\text{ rad/m}$ ($L \approx 25\text{ m}$ au bord) |
| $d$ | *dé* | **Profondeur d'eau calme** : distance verticale entre la surface au repos et le fond marin à l'endroit étudié. | $\text{m}$ | $1,0\text{ m}$ près du rivage à $100\text{ m}$ au large |
| $\tanh(k \cdot d)$ | *tangente hyperbolique* | **Interrupteur d'influence du fond** (varie toujours entre $0$ et $1$) : au large ($k\cdot d$ grand), $\tanh(kd) = 1$ (la vague ne sent plus du tout le fond). Près du bord ($k\cdot d$ très petit), $\tanh(kd) \approx k\cdot d$ (le fond gouverne tout). | sans unité | De $0,15$ (très peu profond) à $1,00$ (eau profonde) |

**Ce qui se passe quand on bouge les paramètres :**
- **En eau profonde** ($\frac{d}{L} > 0,5$) : $\tanh(kd) = 1$, donc $k = \frac{\omega^2}{g}$, ce qui donne directement $L_0 = \frac{g T^2}{2\pi} \approx 1,56 \, T^2$. Une houle de $10\text{ s}$ mesure $156\text{ m}$ d'une crête à l'autre !
- **En eau très peu profonde** ($\frac{d}{L} < 0,05$) : $\tanh(kd) \approx kd$, donc la vitesse de la vague devient simplement $c = \sqrt{g \cdot d}$. Par $1,2\text{ m}$ d'eau, toutes les vagues avancent à $\sqrt{9,81 \times 1,2} \approx 3,43\text{ m/s}$, quelle que soit leur période.

**Comment fonctionne la fonction dans le code (`crates/physics/src/houle.rs` $\to$ `resoudre_k(t, d)`) :**
1. **Entrées :** la période $T$ (en secondes) et la profondeur $d$ (en mètres).
2. **Problème mathématique :** $k$ est présent à la fois dehors et dedans $\tanh(k\cdot d)$ ; on ne peut pas l'isoler avec une formule directe sur papier, il faut procéder par approches successives.
3. **Pourquoi pas la méthode classique de Newton ?** En eau profonde, la courbe $\tanh(kd)$ devient toute plate (pente nulle). Newton divise par la pente et produit `NaN` (division par zéro).
4. **Solution du code :** `resoudre_k` encadre la vraie valeur entre la borne d'eau profonde et la borne d'eau peu profonde, puis resserre l'étau par corde (*Regula Falsi*) jusqu'à une précision de $10^{-14}$. Elle renvoie $k$, d'où l'on tire aussitôt la longueur d'onde $L = \frac{2\pi}{k}$.

---

### 1.2 Vitesse d'une Crête ($c$) vs Vitesse de l'Énergie ($c_g$)

**Ce qui se passe en vrai :**
Quand un train de vagues traverse l'océan, les crêtes individuelles courent à la vitesse $c$, mais le **paquet d'énergie** dans son ensemble avance moins vite au large, à la vitesse de groupe $c_g$. Près de la plage, le paquet rattrape les crêtes et les deux avancent à la même vitesse.

$$c = \frac{L}{T} = \frac{\omega}{k} \qquad \text{et} \qquad c_g = n \cdot c \quad \text{avec} \quad n = \frac{1}{2}\left(1 + \frac{2 k d}{\sinh(2 k d)}\right)$$

| Symbole | Prononciation | Ce que c'est concrètement | Unité | Comportement |
| :--- | :--- | :--- | :--- | :--- |
| $c$ | *cé* | **Vitesse de phase** : vitesse à laquelle vous voyez défiler une crête d'écume à la surface. | $\text{m/s}$ | $15,6\text{ m/s}$ au large pour $T=10\text{ s}$ |
| $c_g$ | *cé-gé* | **Vitesse de groupe** : vraie vitesse à laquelle voyage l'énergie mécanique de la houle. | $\text{m/s}$ | $7,8\text{ m/s}$ au large $\to$ $3,4\text{ m/s}$ par $1,2\text{ m}$ de fond |
| $n$ | *ène* | **Facteur de couplage énergétique** : vaut $0,5$ en eau profonde (l'énergie va 2 fois moins vite que la crête) et monte progressivement jusqu'à $1,0$ près de la plage. | sans unité | Toujours compris entre $0,5$ et $1,0$ |
| $\sinh(2kd)$ | *sinus hyperbolique* | Grandit exponentiellement quand la profondeur augmente, ce qui fait tomber $\frac{2kd}{\sinh(2kd)}$ à $0$ au large. | sans unité | De $0$ (bord) à $+\infty$ (large) |

**Fonction dans le code :** `houle::celerite_phase(k, t)` et `houle::celerite_groupe(k, t, d)`.

---

### 1.3 Le Mouvement de l'Eau Sous la Surface : Orbites $(u, w)$

**Ce qui se passe en vrai :**
L'eau de mer n'avance pas avec la vague : chaque goutte d'eau tourne sur place en dessinant une boucle fermée ! Juste sous la surface, elle décrit un grand cercle. Plus on descend vers le fond marin, plus le sol bloque le mouvement vertical : le cercle s'écrase en une ellipse aplatie, et tout au fond, sur le sable, il ne reste qu'un va-et-vient horizontal de gauche à droite.

$$u(x, z, t) = \frac{H}{2} \, \omega \, \frac{\cosh\!\big(k(z + d)\big)}{\sinh(k d)} \cos(k x - \omega t)$$

$$w(x, z, t) = \frac{H}{2} \, \omega \, \frac{\sinh\!\big(k(z + d)\big)}{\sinh(k d)} \sin(k x - \omega t)$$

| Symbole | Prononciation | Ce que c'est concrètement | Unité | Détail essentiel |
| :--- | :--- | :--- | :--- | :--- |
| $u, w$ | *u, double-vé* | **Vitesses horizontale ($u$) et verticale ($w$)** d'une particule d'eau à l'instant $t$. | $\text{m/s}$ | $u$ pousse les pieux ; $w$ soulève les sous-faces de dalle |
| $H$ | *ache* | **Hauteur crête-à-creux** de la vague (distance verticale entre le creux le plus bas et le sommet). | $\text{m}$ | $0,5\text{ m}$ (calme) à $10\text{ m}$ (tempête) |
| $z$ | *zède* | **Altitude du point étudié** mesurée depuis la surface calme ($z = 0$ en surface, $z = -d$ posé sur le fond). | $\text{m}$ | Toujours négatif sous l'eau : de $0$ à $-d$ |
| $z + d$ | *zède plus dé* | **Hauteur au-dessus du fond marin** : vaut $0$ pile sur le sable et vaut $d$ à la surface. | $\text{m}$ | En $z = -d$, $\sinh(0) = 0 \implies w = 0$ (l'eau ne traverse pas le sol !) |
| $\cos / \sin$ | *cosinus / sinus* | Traduisent le **décalage d'un quart de tour ($90^\circ$)** entre vitesse horizontale et verticale (et entre vitesse et accélération). | sans unité | Entre $-1$ et $+1$ |

**Cas particulier crucial au ras du sable ($z = -d$) :**
Comme $\cosh(0) = 1$, l'amplitude maximale du va-et-vient horizontal sur le fond vaut :
$$u_{b,\max} = \frac{\pi \, H}{T \, \sinh(k d)}$$
C'est exactement cette vitesse au fond qui arrache le sable autour des pieux et des conduites sous-marines.

**Fonction dans le code :** `crates/physics/src/cinematique.rs` $\to$ `HouleReguliere::champ_cinematique(x, z, t)`.

---

### 1.4 Spectre JONSWAP & Tempêtes Centennales (POT / GPD)

**Ce qui se passe en vrai :**
En vraie mer, mille vagues de tailles et de rythmes différents se superposent. Pour résumer cet état chaotique avec seulement trois chiffres fiables, on trace l'énergie portée par chaque fréquence $f$ : c'est le **spectre $S(f)$**.

$$H_{m0} = 4\sqrt{m_0} \qquad \text{et} \qquad T_{m-1,0} = \frac{m_{-1}}{m_0} \qquad \text{avec} \quad m_n = \int_0^\infty f^n \, S(f)\,df$$

| Symbole | Prononciation | Ce que c'est concrètement | Unité | Ordre de grandeur |
| :--- | :--- | :--- | :--- | :--- |
| $f$ et $f_p$ | *èfe, èfe-pé* | **Fréquence** ($f = 1/T$, nombre de vagues par seconde) et **fréquence dominante du pic** ($f_p = 1/T_p$). | $\text{Hz}$ ($\text{s}^{-1}$) | $0,08\text{ Hz}$ pour une houle de $12,5\text{ s}$ |
| $S(f)$ | *èsse de èfe* | **Densité d'énergie** concentrée à la fréquence $f$. | $\text{m}^2\cdot\text{s}$ | Courbe en cloche dissymétrique |
| $m_0$ | *ème-zéro* | **Variance totale de la surface de la mer** (l'aire totale sous la courbe du spectre). | $\text{m}^2$ | Si $H_{m0} = 4\text{ m}$, $m_0 = 1,0\text{ m}^2$ |
| $H_{m0}$ | *ache-ème-zéro* | **Hauteur significative spectrale** : correspond à l'œil humain à la moyenne du tiers des plus grosses vagues d'une tempête. | $\text{m}$ | Entrée standard de tous les calculs modernes |
| $T_{m-1,0}$ | *té-moins-un-zéro* | **Période énergétique moyenne** : donne plus de poids aux vagues longues qui portent le plus d'énergie. Vaut environ $T_p / 1,1$. | $\text{s}$ | Exigée par EurOtop 2018 à la place de $T_p$ |
| $\gamma$ | *gamma* | **Facteur d'appointement du pic JONSWAP** : indique si le pic d'énergie est large ($\gamma = 1$, vieille houle océanique) ou très pointu ($\gamma = 3,3$, mer jeune poussée par le vent). | sans unité | Entre $1,0$ et $7,0$ ($3,3$ en moyenne) |

**Et pour prédire la tempête de 100 ans (`crates/physics/src/extremes.rs`) :**
On sélectionne toutes les tempêtes indépendantes (séparées d'au moins $48\text{ h}$) qui dépassent un seuil haut $u$, et on extrapole avec la **Loi de Pareto Généralisée** :
$$H_s(T_R) = u + \frac{\sigma}{\xi}\Big[(\lambda_u \cdot T_R)^\xi - 1\Big]$$
- $T_R$ : **période de retour** visée en années (ex. $50$ ou $100\text{ ans}$).
- $u$ : **seuil de tempête** en mètres au-dessus duquel on retient les pics (ex. quantile $97,5\%$).
- $\lambda_u$ (*lambda-u*) : **cadence annuelle** (nombre moyen de tempêtes dépassant $u$ par an).
- $\sigma$ (*sigma*) : **échelle de dispersion** des dépassements (en mètres).
- $\xi$ (*ksi*) : **courbure de la queue extrême** ($\xi < 0$ plafonne, $\xi > 0$ annonce des tempêtes rares très violentes).

---

## Chapitre 2 — Approche de la Côte : Réfraction, Shoaling & Déferlement

### 2.1 Réfraction de Snell, Shoaling & Nombre d'Iribarren

Quand la houle arrive de biais (angle $\beta_0$) vers une côte qui remonte :

$$\frac{\sin\beta}{c} = \frac{\sin\beta_0}{c_0} \implies K_{\text{réfr}} = \sqrt{\frac{\cos\beta_0}{\cos\beta}}, \qquad K_s = \sqrt{\frac{c_{g0}}{c_g}}, \qquad \xi_{m-1,0} = \frac{\tan\alpha}{\sqrt{H_{m0} / L_0}}$$

| Symbole | Prononciation | Ce que c'est concrètement | Unité | Effet visuel immédiat |
| :--- | :--- | :--- | :--- | :--- |
| $\beta_0, \beta$ | *bêta* | **Angle des crêtes** par rapport au rivage (au large $\beta_0$, puis près du pied $\beta$). | degrés | Quand $c$ baisse, $\beta$ tend vers $0^\circ$ : les vagues s'alignent face à la plage ! |
| $K_{\text{réfr}}$ | *ka-réfraction* | **Coefficient d'étirement de réfraction** : la crête qui tourne s'étire sur une plus grande largeur, ce qui adoucit un peu sa hauteur. | sans unité | Souvent entre $0,85$ et $1,00$ |
| $K_s$ | *ka-èsse* | **Coefficient de cabrage (*shoaling*)** : comme la vitesse d'énergie $c_g$ ralentit près du bord, la hauteur de vague gonfle. | sans unité | Descend à $0,91$ puis grimpe à $1,30+$ avant de casser |
| $\tan\alpha$ | *tangente alpha* | **Pente du fond ou du talus d'ouvrage** ($\text{hauteur} / \text{horizontal}$, soit l'inverse de $\cot\alpha$). | sans unité | $0,02$ (plage plate $1/50$) à $0,67$ (digue $3/2$) |
| $\xi_{m-1,0}$ | *ksi* | **Nombre d'Iribarren** : compare la raideur de la pente à la cambrure de la vague. Indique *comment* la vague va casser. | sans unité | $<0,5$ écume glissante ; $0,5\text{–}3$ tube plongeant ; $>3$ gonflement sans rouleau |

---

### 2.2 Le Plafond de Déferlement Bathymétrique (Miche / Goda) : pourquoi `1,0 m – 1,3 m` protège des vagues géantes

**Ce qui se passe en vrai :**
Une vague a besoin d'eau sous elle pour rester debout. Dès que sa hauteur $H$ approche environ **78 % de la profondeur d'eau locale $d$**, les particules d'eau tout en haut de la crête avancent plus vite que la vague elle-même : la crête bascule dans le vide et éclate en rouleau d'écume turbulente.

$$H_b \approx 0,78 \cdot d$$

| Symbole | Prononciation | Ce que c'est concrètement | Unité | Exemple concret dans notre studio 3D |
| :--- | :--- | :--- | :--- | :--- |
| $H_b$ | *ache-bé* | **Hauteur maximale de déferlement (*breaking*)** qu'une profondeur donnée peut physiquement porter sans casser. | $\text{m}$ | Si vous posez un épi ou un petit quai par **$d = 1,20\text{ m}$** de fond, même par tempête de $5\text{ m}$ au large, les vagues arrivent déjà brisées à **$H_b \approx 0,94\text{ m}$** ! |
| $d$ | *dé* | **Profondeur d'eau totale locale** (incluant la marée et la surcote de tempête). | $\text{m}$ | Si la marée monte de $+0,50\text{ m}$, $d$ passe à $1,70\text{ m}$ et laisse passer des vagues de $1,33\text{ m}$ ! |

**Fonction dans le code :** `propagation::goda_surf_zone` (formule complète sur fond en pente) et `solveur_2d::simuler_domaine_spatial_2d` (viscosité de rouleau $\nu_{\text{break}}$ activée dès que l'élévation de crête dépasse $0,36\,h$).

---

## Chapitre 3 — Tenue des Digues : Blocs de Carapace, Franchissement & Caissons

### 3.1 Formule de Hudson : quel poids doit faire chaque bloc pour ne pas être arraché ?

**Ce qui se passe en vrai :**
Sur une digue à talus, la carapace externe encaisse le choc direct des vagues. La formule de Hudson donne la **masse médiane $M_{50}$** (en kilogrammes ou en tonnes) que doit peser chaque rocher ou bloc en béton pour rester en place.

$$M_{50} = \frac{\rho_r \cdot H_s^3}{K_D \cdot \Delta^3 \cdot \cot\alpha} \qquad \text{avec} \qquad \Delta = \frac{\rho_r}{\rho_w} - 1 \qquad \text{et} \qquad D_{n50} = \left(\frac{M_{50}}{\rho_r}\right)^{1/3}$$

| Symbole | Prononciation | Ce que c'est concrètement | Unité | Rôle mécanique dans le bras de fer |
| :--- | :--- | :--- | :--- | :--- |
| $M_{50}$ | *ème-cinquante* | **Masse médiane d'un bloc** (50 % des blocs du chantier pèsent au moins ce poids). | $\text{kg}$ (diviser par $1000$ pour tonnes) | Si $H_s$ double ($\times 2$), $H_s^3$ fait **$\times 8$** sur le poids de chaque bloc ! |
| $D_{n50}$ | *dé-ène-cinquante* | **Taille du cube équivalent** qui aurait exactement le même volume que le bloc. Sert à mettre à l'échelle nos modèles 3D `.glb`. | $\text{m}$ | Un bloc béton de $12\text{ tonnes}$ à $2400\text{ kg/m}^3$ fait $5\text{ m}^3$, donc $D_{n50} = \sqrt[3]{5} = 1,71\text{ m}$ |
| $\rho_r$ | *rhô-ère* | **Masse volumique du bloc** (roche de carrière ou béton). | $\text{kg/m}^3$ | Béton standard $\approx 2400$ ; Granit/Basalte $\approx 2650$ |
| $\rho_w$ | *rhô-double-vé* | **Masse volumique de l'eau** qui entoure le bloc (poussée d'Archimède !). | $\text{kg/m}^3$ | Eau de mer = **$1025$** ; Eau douce de labo = **$1000$** |
| $\Delta$ | *delta majuscule* | **Densité déjaugée sous l'eau** ($\frac{\rho_r}{\rho_w} - 1$) : un bloc de $2,4\text{ t/m}^3$ plongé dans la mer ne « pèse » plus efficacement que $1,34\times$ l'eau ! Comme il est au **cube ($\Delta^3$)**, une petite variation de densité change énormément la tenue. | sans unité | $\approx 1,34$ pour le béton en mer ; $\approx 1,58$ pour la roche |
| $K_D$ | *ka-dé* | **Coefficient d'imbrication géométrique** : mesure à quel point la forme du bloc s'accroche à ses voisins au lieu de rouler. | sans unité | Roche = $3,5$ · Cube Antifer = $7,0$ · Tétrapode = $8,0$ · Accropode = $12,0$ |
| $\cot\alpha$ | *cotangente alpha* | **Douceur du talus** (combien de mètres on avance horizontalement quand on descend de $1\text{ m}$). | sans unité | Talus raide $4/3 \implies 1,33$ ; Talus doux $2/1 \implies 2,0$ (blocs plus légers sur pente douce) |

**Fonction dans le code :** `crates/physics/src/stabilite.rs` $\to$ `hudson_masse50_kg(&CasHudson)` et `diametre_nominal(m50_kg, rho_rocher)`.

---

### 3.2 Franchissement EurOtop 2018 : combien d'eau passe par-dessus la crête de la digue ?

**Ce qui se passe en vrai :**
Même si aucun bloc ne bouge, une digue trop basse laisse passer des paquets de mer qui inondent le terre-plein arrière ou abîment les camions et les bâtiments. On calcule d'abord jusqu'à quelle hauteur grimpent les 2 % de vagues les plus hautes (**Run-up $R_{u2\%}$**), puis le débit moyen d'eau **$q$** qui passe par-dessus chaque mètre de mur.

$$\frac{q}{\sqrt{g \cdot H_{m0}^3}} = \frac{0,023}{\sqrt{\tan\alpha}} \, \gamma_b \, \xi_{m-1,0} \, \exp\!\left[-\left(2,7 \, \frac{R_c}{\xi_{m-1,0} \cdot H_{m0} \cdot \gamma_b \cdot \gamma_f \cdot \gamma_\beta \cdot \gamma_v}\right)^{1,3}\right]$$

| Symbole | Prononciation | Ce que c'est concrètement | Unité | Comment il agit sur les paquets de mer |
| :--- | :--- | :--- | :--- | :--- |
| $q$ | *ku* | **Débit linéique moyen de franchissement** : volume d'eau qui passe chaque seconde par-dessus $1\text{ mètre}$ de largeur de digue. | $\text{m}^3/\text{s}/\text{m}$ ($\times 1000$ en $\text{L/s/m}$) | $< 0,1\text{ L/s/m}$ sûr piétons · $1\text{–}10\text{ L/s/m}$ fort embrun · $>50\text{ L/s/m}$ danger pour la digue |
| $R_c$ | *ère-cé* | **Revanche de crête (*crest freeboard*)** : hauteur du sommet du mur de couronnement au-dessus du niveau calme de la mer. | $\text{m}$ | Placé dans une exponentielle négative puissance $1,3$ : rehausser le mur de $+1\text{ m}$ divise $q$ de façon spectaculaire ! |
| $\gamma_f$ | *gamma-èfe* | **Facteur de rugosité et de perméabilité** de la carapace : freine la lame d'eau qui grimpe dans les interstices des blocs. | sans unité | Béton lisse = $1,00$ (rien ne freine) · Accropode = $0,46$ · Roche 2 couches = $0,40$ · Tétrapode = $0,38$ |
| $\gamma_b$ | *gamma-bé* | **Facteur de berme** : réduction apportée par un replat horizontal au milieu du talus qui casse l'élan du jet. | sans unité | $1,0$ sans berme ; descend jusqu'à $0,60$ avec berme |
| $\gamma_\beta$ | *gamma-bêta* | **Facteur d'obliquité** : une houle qui arrive de biais grimpe moins haut qu'une houle de face. | sans unité | $1,0$ de face ($\beta=0^\circ$) ; diminue quand $|\beta|$ augmente |
| $\gamma_v$ | *gamma-vé* | **Facteur de mur chasse-mer** au sommet du talus (déflecteur qui renvoie le jet vers le large). | sans unité | Entre $0,65$ et $1,00$ |

**Fonction dans le code :** `crates/physics/src/eurotop.rs` $\to$ `run_up_2pct` et `surverse_moyenne`.

---

### 3.3 Caisson Vertical : Poussée et Sous-Pression de Goda–Takahashi

**Ce qui se passe en vrai :**
Un caisson vertical en béton résiste uniquement par son énorme poids posé sur une assise de pierres. Quand une crête frappe sa façade, l'eau exerce **deux actions simultanées très dangereuses** : elle pousse horizontalement le mur vers l'intérieur du port ($P$), **et** la pression s'infiltre dans les pierres sous le caisson pour le soulever comme un cric hydraulique ($U$). Allégé par en dessous, le caisson risque de **glisser** ou de **basculer autour de son arête arrière**.

$$SF_{\text{glissement}} = \frac{\mu \cdot (W' - U)}{P} \ge 1,20 \qquad \text{et} \qquad SF_{\text{renversement}} = \frac{M_{W'} - M_U}{M_P} \ge 1,20$$

| Symbole | Prononciation | Ce que c'est concrètement | Unité | Rôle mécanique |
| :--- | :--- | :--- | :--- | :--- |
| $p_1, p_3, p_u$ | *pé-un, pé-trois, pé-u* | **Pressions de Goda** : $p_1$ au niveau calme de la mer (la plus forte), $p_3$ tout en bas de la façade, et $p_u$ la sous-pression sous le bord avant du radier. | $\text{Pa}$ (ou $\text{kPa}$) | Calculées avec la vague maximale de projet $H_D \approx 1,8\,H_{1/3}$ |
| $\eta^*$ | *êta-étoile* | **Hauteur maximale d'impact** jusqu'où la vague pourrait plaquer une pression sur un mur infiniment haut : vaut $0,75(1+\cos\beta)H_D$. | $\text{m}$ | Si le caisson est moins haut ($h_c < \eta^*$), le haut du trapèze déborde et est tronqué |
| $P$ | *pé majuscule* | **Force horizontale totale** de poussée de la vague par mètre de quai/digue (aire du trapèze rouge). | $\text{N/m}$ (ou $\text{kN/m}$) | Pousse le caisson à glisser |
| $U$ | *u majuscule* | **Force verticale de soulèvement (*uplift*)** sous le radier (aire du triangle sous la base). | $\text{N/m}$ | Soustrait directement du poids $W'$ ! |
| $W'$ | *double-vé prime* | **Poids déjaugé du caisson** (poids total béton + sable de remplissage, moins la poussée d'Archimède statique). | $\text{N/m}$ | S'augmente en élargissant la largeur $B$ du caisson |
| $\mu$ | *mu* | **Coefficient de frottement** entre le fond en béton du caisson et le tapis d'enrochement. | sans unité | Standard mondial = **$0,60$** (jusqu'à $0,70$ avec tapis bitumineux) |
| $M_{W'}, M_P, M_U$ | *moments* | **Moments de rotation** calculés autour du talon arrière du caisson ($F \times \text{bras de levier}$). | $\text{N}\cdot\text{m}/\text{m}$ | Vérifient que le caisson ne bascule pas en arrière |

**Fonction dans le code :** `crates/physics/src/caisson.rs` $\to$ `goda_takahashi_caisson(&ParamsCaissonGoda)`.

---

## Chapitre 4 — Le Bassin Spatial 2DH, les Milieux Poreux & les Quais Anti-Houle

### 4.1 Freinage dans les Pierres Poreuses : Loi de Darcy–Forchheimer (van Gent 1995)

Quand la vague pénètre à l'intérieur d'un massif poreux (digue en enrochements ou talus sous quai), le solveur 2DH applique une force de freinage interne :

$$R(\mathbf{u}) = a \cdot \mathbf{u} + b \cdot |\mathbf{u}| \cdot \mathbf{u}$$

| Symbole | Prononciation | Ce que c'est concrètement | Unité | Rôle physique |
| :--- | :--- | :--- | :--- | :--- |
| $\mathbf{u}$ | *vecteur u* | **Vitesse de filtration** de l'eau à travers le massif poreux. | $\text{m/s}$ | Plus l'eau va vite, plus les pierres la freinent |
| $n$ | *ène* | **Porosité volumique** : fraction de vide entre les pierres par où l'eau peut circuler ($1 - n$ est la fraction de pierre pleine). | sans unité | Typiquement $0,38\text{ à }0,45$ ($38\text{ à }45\%$ de vide) |
| $a$ | *a* | **Coefficient de frottement visqueux (Darcy)** : proportionnel à $\frac{(1-n)^2}{n^3 D_{50}^2}$. Domine quand l'eau s'infiltre lentement dans du sable/gravier fin. | $\text{s}^{-1}$ | Très sensible à la finesse des grains $D_{50}$ |
| $b$ | *bé* | **Coefficient de freinage turbulent (Forchheimer)** : proportionnel à $\frac{1-n}{n^3 D_{50}}$. Domine dans les gros enrochements où chaque pierre crée des tourbillons. | $\text{m}^{-1}$ | Dissipe l'essentiel de l'énergie des vagues ! |

---

### 4.2 Le Quai Perforé de Jarlan & le Clapotis devant les Quais

**Ce qui se passe en vrai :**
Dans un port, si les quais sont des murs pleins en béton, l'onde incidente ($H_{\text{inc}}$) rebondit avec un **coefficient de réflexion $K_r \approx 0,95$**. La superposition de l'onde qui arrive et de celle qui repart crée un **clapotis** :

$$H_{s,\text{poste}} = H_{s,\text{inc}} \sqrt{1 + K_r^2} \qquad \text{et} \qquad E_{\text{dissipée}} = 1 - K_r^2$$

Pour casser cette réflexion sans perdre la verticalité du quai d'accostage, **G. E. Jarlan (1961)** a remplacé la façade pleine par **une paroi percée d'alvéoles** (porosité de surface $\varepsilon$), suivie d'une **chambre d'eau calme de largeur $B_c$** et d'un mur arrière étanche :

$$\Delta p_{\text{paroi}} = \frac{\rho_w}{2 \, C_d^2 \, \varepsilon^2} \, u \, |u| \quad \text{(Yu 1995)} \qquad \text{et accord optimal quand :} \quad B_c \approx \frac{L}{4}$$

| Symbole | Prononciation | Ce que c'est concrètement | Unité | Pourquoi c'est décisif pour votre port |
| :--- | :--- | :--- | :--- | :--- |
| $K_r$ | *ka-ère* | **Coefficient de réflexion** : rapport $\frac{H_{\text{réfléchie}}}{H_{\text{incidente}}}$. Vaut $0$ si tout est absorbé, $1$ si tout rebondit comme sur un miroir. | sans unité | Quai plein $\approx 0,95$ · Quai Jarlan $\approx 0,27$ · Quai sur pieux + talus $\approx 0,22$ |
| $1 - K_r^2$ | *un moins ka-ère carré* | **Part d'énergie détruite** dans le quai (car l'énergie d'une vague est proportionnelle au **carré** de sa hauteur !). | $\%$ | Si $K_r = 0,30$, alors $K_r^2 = 0,09 \implies \mathbf{91\%}$ de l'énergie est détruite ! |
| $\varepsilon$ | *epsilon* | **Porosité de la paroi avant perforée** : pourcentage de la surface du mur occupé par des trous. | sans unité (ou $\%$) | Optimum entre $0,20$ et $0,30$ ($20\text{–}30\%$). Trop fermé = rebondit devant ; trop ouvert = rebondit au fond ! |
| $C_d$ | *cé-dé* | **Coefficient de contraction des jets** dans les trous du mur ($\approx 0,68$). | sans unité | Plus le bord du trou est vif, plus les tourbillons brûlent d'énergie |
| $B_c$ | *bé-cé* | **Largeur de la chambre d'amortissement** entre la paroi percée avant et le mur plein arrière. | $\text{m}$ | Quand $B_c \approx L/4$, l'aller-retour fait $L/2$ : l'onde ressort à contretemps et annule la réflexion ! |

---

### 4.3 Frontière Géométrique Sans Escalier : la Fonction Distance Signée (SDF)

Pour positionner et tourner librement vos quais à la souris à n'importe quel angle $\theta$ sans que la grille carrée $(x,z)$ ne transforme le mur en marches d'escalier :

$$\phi(s, r) = \sqrt{\max\!\left(|s| - \frac{L}{2},\, 0\right)^2 + \max\!\left(|r| - \frac{B}{2},\, 0\right)^2} + \min\!\left(\max\!\left(|s| - \frac{L}{2},\, |r| - \frac{B}{2}\right),\, 0\right)$$

- $(s, r)$ : coordonnées d'une maille d'eau mesurées dans le **repère tourné du quai** ($s$ le long du quai de longueur $L$, $r$ perpendiculaire à la façade de largeur $B$).
- $\phi$ (*phi*) : **distance exacte en mètres jusqu'au bord du quai** ($\phi > 0$ dans l'eau, $\phi = 0$ exactement sur le parement béton, $\phi < 0$ à l'intérieur du béton).
- Sa pente $\nabla\phi$ donne l'angle exact du mur : l'eau glisse parallèlement au quai tourné sans aucune fausse diffraction d'escalier.

---

## Chapitre 5 — Ouvrages Spéciaux : Pieux (Morison), Affouillement & Barrages Ogee

### 5.1 Efforts sur Pieux & Colonnes Sous-Marines : Équation de Morison

$$f(z, t) = \frac{1}{2} \rho_w \, C_D \, D \, u \, |u| + \rho_w \, C_M \, \frac{\pi D^2}{4} \, \frac{\partial u}{\partial t} \qquad \text{pilotée par} \qquad KC = \frac{u_m \cdot T}{D}$$

| Symbole | Prononciation | Ce que c'est concrètement | Unité | Rôle physique |
| :--- | :--- | :--- | :--- | :--- |
| $f(z,t)$ | *èfe* | **Effort horizontal exercé par l'eau** sur une tranche de $1\text{ mètre}$ de hauteur du pieu. | $\text{N/m}$ | Somme de la traînée (liée à la vitesse) et de l'inertie (liée à l'accélération) |
| $D$ | *dé majuscule* | **Diamètre extérieur du pieu** ou de la colonne de prise d'eau. | $\text{m}$ | La traînée grandit comme $D$, mais l'inertie grandit comme $D^2$ ! |
| $C_D$ | *cé-dé* | **Coefficient de traînée de sillage** : dépend de la rugosité marine (moules, concrétions) et de $KC$. | sans unité | Lisse $\approx 0,65$ ; rugueux marin $\approx 1,05\text{ à }1,50$ |
| $C_M$ | *cé-ème* | **Coefficient d'inertie** ($1 + \text{masse d'eau ajoutée}$ entraînée autour du cylindre). | sans unité | Vaut $2,0$ quand $KC < 3$, descend vers $\sim 1,6$ à fort $KC$ |
| $\frac{\partial u}{\partial t}$ | *dé-ronde u sur dé-té* | **Accélération horizontale de l'eau** : maximale au moment précis où la vitesse $u$ passe par zéro en changeant de sens ! | $\text{m/s}^2$ | Décalée de $90^\circ$ par rapport à $u|u|$ |
| $KC$ | *ka-cé* | **Nombre de Keulegan–Carpenter** : combien de fois le diamètre $D$ l'eau parcourt-elle pendant un aller-retour $T$ ? | sans unité | $KC < 3$ : pas de tourbillons · $KC \ge 6$ : tourbillons détachés + affouillement ! |

---

### 5.2 Fosse d'Affouillement au Pied des Pieux (Sumer & Fredsøe) & Mobilité du Sable (Shields)

$$\theta_w = \frac{\tau_w}{(\rho_s - \rho_w) \, g \, d_{50}} > \theta_{\text{cr}} \qquad \text{et pour un pieu circulaire :} \qquad \frac{S_m}{D} = 1,3 \Big[1 - \exp\big(-0,03\,(KC - 6)\big)\Big]$$

| Symbole | Prononciation | Ce que c'est concrètement | Unité | Repère pratique |
| :--- | :--- | :--- | :--- | :--- |
| $d_{50}, \rho_s$ | *dé-cinquante, rhô-èsse* | **Diamètre médian des grains de sable** du fond (ex. $0,2\text{ mm} = 0,0002\text{ m}$) et densité du quartz ($2650\text{ kg/m}^3$). | $\text{m}$, $\text{kg/m}^3$ | Un sable fin bouge très vite sous les vagues |
| $\tau_w$ | *tau-double-vé* | **Frottement de cisaillement** exercé par le va-et-vient de l'eau sur le lit de sable ($\frac{1}{2}\rho_w f_w u_b^2$). | $\text{Pa}$ ($\text{N/m}^2$) | Force qui balaye les grains |
| $\theta_w, \theta_{\text{cr}}$ | *thêta* | **Nombre de Shields** (force de balayage divisée par le poids d'un grain) comparé au **seuil d'arrachement $\theta_{\text{cr}}$** ($\approx 0,04$). | sans unité | Dès que $\theta_w > \theta_{\text{cr}}$, le fond devient vivant et mobile |
| $S_m$ | *èsse-ème* | **Profondeur maximale du trou d'affouillement** creusé autour du pieu par le tourbillon en fer à cheval. | $\text{m}$ | Nul si $KC < 6$ ; plafonne à **$1,3 \times D$** par forte tempête (un pieu de $1,2\text{ m}$ peut voir un trou de $1,56\text{ m}$ sans tapis d'enrochement !) |

---

### 5.3 Barrage Hydraulique : Débit d'Évacuation sur Crête Profilée Ogee

$$Q = C_{\text{SI}} \cdot L_e \cdot H^{3/2}$$

| Symbole | Prononciation | Ce que c'est concrètement | Unité | Piège majeur à retenir |
| :--- | :--- | :--- | :--- | :--- |
| $Q$ | *ku majuscule* | **Débit total de crue évacué** par-dessus le barrage. | $\text{m}^3/\text{s}$ | $1\text{ m}^3/\text{s} = 1000\text{ litres}$ par seconde |
| $L_e$ | *èle-e* | **Longueur utile du seuil déversant**, déduction faite du pincement de l'eau contre les piles latérales. | $\text{m}$ | Légèrement inférieure à la largeur géométrique brute |
| $H$ | *ache* | **Charge hydraulique amont** : hauteur du plan d'eau du lac au-dessus de la crête du déversoir (énergie cinétique d'approche incluse). | $\text{m}$ | L'exposant $3/2 = 1,5$ combine la hauteur d'eau ($H^1$) et la vitesse de chute ($\sqrt{2gH} \propto H^{0,5}$) |
| $C_{\text{SI}}$ | *cé-èsse-i* | **Coefficient de forme de la crête** en système métrique international. | $\text{m}^{0,5}/\text{s}$ | Crête Ogee profilée = **$2,181$** · Crête arrondie = $1,684$ · Arête vive = $1,463$. *(Attention : ne jamais prendre le chiffre américain $3,95$ sans le diviser par $\sqrt{3,28084} = 1,8113$, sinon $Q$ est faux de $+81\%$ !)* |

---

## Chapitre 6 — Navire Amarré 6-DOF, Aussières Caténaires, SBG Ekinox & Maquette Froude

### 6.1 Chaînette Caténaire des Aussières (`catenary.ts`) & Pied de Pilote PIANC

$$d_{\text{poste}} \ge 1,12 \cdot T_{\text{navire}}, \qquad z(x) = a \cdot \cosh\!\left(\frac{x}{a}\right), \qquad a \cdot \sinh\!\left(\frac{X}{2a}\right) = \frac{L}{2}, \qquad \frac{T_{\max}}{\text{MBL}} \le 50\%$$

| Symbole | Prononciation | Ce que c'est concrètement | Unité | Sens pratique |
| :--- | :--- | :--- | :--- | :--- |
| $T_{\text{navire}}$ | *té* | **Tirant d'eau du navire** (profondeur d'enfoncement de la quille sous la surface). | $\text{m}$ | Méthanier $295\text{ m} \implies T = 11,8\text{ m}$ (exige $d \ge 13,2\text{ m}$ d'eau minimum !) |
| $X$ et $L$ | *ikse, èle* | **Distance horizontale $X$** entre le bollard du quai et le navire, et **longueur déroulée $L$** du câble ($L > X$). | $\text{m}$ | Quand le navire s'écarte, $X$ rattrape $L$ : le mou disparaît et la tension explose ! |
| $q$ | *ku* | **Poids linéique du câble/chaîne** par mètre de longueur. | $\text{N/m}$ | C'est ce propre poids qui incurve la ligne en cosinus hyperbolique |
| $a$ | *a* | **Paramètre de raideur de la chaînette** : vaut $\frac{H_{\text{tension}}}{q}$. Petit $a$ = câble très souple qui pend ; très grand $a$ = câble tendu presque droit. | $\text{m}$ | Résolu dans `catenary.ts` par itérations sécurisées |
| $\text{MBL}$ | *ème-bé-èle* | **Charge de rupture minimale garantie (*Minimum Breaking Load*)** d'une aussière neuve. | $\text{kN}$ | La norme mondiale OCIMF MEG4 interdit de dépasser **$50\%$ du MBL** en service |

---

### 6.2 Centrale Inertielle SBG Ekinox : Correction du Bras de Levier Rigide

$$\mathbf{a}_P = \mathbf{a}_G + \dot{\boldsymbol{\omega}} \times \mathbf{r} + \boldsymbol{\omega} \times (\boldsymbol{\omega} \times \mathbf{r})$$

- $\mathbf{a}_G, \mathbf{a}_P$ : accélération réelle du **centre de gravité $G$** du navire et accélération mesurée par le **capteur SBG fixé au point $P$** (en $\text{m/s}^2$).
- $\mathbf{r}$ : **vecteur bras de levier** $(r_x, r_y, r_z)$ en mètres qui relie $G$ au capteur $P$ (par exemple posé à $18\text{ m}$ de haut sur la passerelle).
- $\boldsymbol{\omega}$ et $\dot{\boldsymbol{\omega}}$ : **vitesse de rotation** ($\text{rad/s}$) et **accélération angulaire** ($\text{rad/s}^2$) de roulis/tangage/lacet.
- $\dot{\boldsymbol{\omega}} \times \mathbf{r}$ est le fouettement latéral du mât quand le roulis s'inverse ; $\boldsymbol{\omega} \times (\boldsymbol{\omega} \times \mathbf{r})$ est la force centrifuge qui tire vers le centre de rotation.

---

### 6.3 Similitude de Froude ($1:\lambda$) entre la Mer Réelle (`1:1`) et un Bassin Physique (`1/60`)

Pour qu'une maquette réduite d'un facteur $\lambda$ (par exemple $\lambda = 60$ au laboratoire) respecte le même équilibre entre inertie et gravité qu'en vraie mer, on impose l'égalité du **nombre de Froude** :

$$Fr = \frac{u}{\sqrt{g \cdot d}} = \text{identique en mer et en bassin}$$

| Grandeur | Symbole | Formule de passage Mer ($p$) $\to$ Maquette ($m$) | Exemple parlant au $1/60$ ($\lambda = 60$) |
| :--- | :--- | :--- | :--- |
| **Dimensions & Vagues** | $L, d, H_s$ | $H_m = \dfrac{H_p}{\lambda}$ | Vague de **$9,60\text{ m}$** en mer $\to$ vaguelette de **$16,0\text{ cm}$** en cuve |
| **Temps & Période** | $T$ | $T_m = \dfrac{T_p}{\sqrt{\lambda}}$ | Période de **$14,20\text{ s}$** en mer $\to$ **$1,83\text{ s}$** en cuve ($\sqrt{60} = 7,75\times$ plus rapide !) |
| **Vitesses d'eau** | $u, c$ | $u_m = \dfrac{u_p}{\sqrt{\lambda}}$ | Jet de **$10,0\text{ m/s}$** $\to$ **$1,29\text{ m/s}$** |
| **Masse d'un bloc** | $M_{50}$ | $M_m = \dfrac{M_p}{\lambda^3} \cdot \dfrac{\rho_m}{\rho_p}$ | Bloc géant de **$21,6\text{ tonnes}$** $\to$ petit caillou de **$100\text{ grammes}$** ($\div 216\,000$) |

**Et pour séparer l'onde envoyée de l'onde réfléchie sur le rail de sondes en cuve (`jumeau.rs`) :**
Deux sondes espacées de $\Delta x$ doivent impérativement respecter $\sin(k \cdot \Delta x) \neq 0$, c'est-à-dire que $\Delta x$ ne doit **jamais** tomber sur un multiple d'une demi-longueur d'onde ($L/2$), sinon les deux sondes lisent exactement le même signal inversé et deviennent aveugles au sens de propagation !
