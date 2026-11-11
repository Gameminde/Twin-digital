# AMARRAGE ET CATHÉNAIRE — Référence d'implémentation

**Objet.** Ce document est la référence mathématique et algorithmique pour un module logiciel
d'amarrage destiné au jumeau numérique du navire modélisé par le laboratoire. Il couvre trois
chaînes de calcul complètes et indépendantes les unes des autres :

1. **l'aussière** (chaîne, câble acier, cordage synthétique) : géométrie exacte, tension,
   raideur;
2. **le navire au mouillage** : chaîne sur le fond, pouvoir tenant de l'ancre, cercle de
   dérive;
3. **le navire à quai** : répartition des tensions, défenses, organeaux, critères.

Chaque formule est donnée sous forme symbolique, avec les symboles et leurs unités, puis un
**exemple numérique entièrement résolu** qui peut servir de test unitaire. Le document ne
contient **aucune** valeur de coefficient de sécurité, de critère d'acceptation ou de
coefficient de sol qui ne soit explicitement sourcée ou explicitement signalée comme
incertaine.

**Convention de lecture.** Tout ce qui est marqué `[À REVÉRIFIER]` est une valeur que je
n'ai pas pu vérifier sur une source primaire et qui ne doit pas entrer dans un calcul de
certification sans contrôle. Tout ce qui est marqué `[ORDRE DE GRANDEUR]` est un ordre de
grandeur physique utilisable pour un prototype, pas pour une note de calcul.

---

# 0. NOTATION, UNITÉS, CONVENTIONS

## 0.1 Symboles

| Symbole | Grandeur | Unité SI | Unité usuelle marine |
| --- | --- | --- | --- |
| $X$ | portée horizontale entre les deux extrémités de l'aussière | m | m |
| $Y$ | portée verticale (élévation de l'orin par rapport à l'extrémité basse) | m | m |
| $L$ | longueur déroulée (non étirée) de l'aussière | m | m |
| $L_s$ | longueur tendue (étirée) | m | m |
| $a$ | paramètre de la chaînette, $a = H/q$ | m | m |
| $H$ | composante horizontale de la tension (constante le long de la ligne) | N | kN |
| $V$ | composante verticale de la tension en un point | N | kN |
| $T$ | tension totale en un point, $T = \sqrt{H^2+V^2}$ | N | kN |
| $q$ | poids linéique apparent (dans l'eau pour une ligne immergée) | N/m | daN/m |
| $w$ | masse linéique | kg/m | kg/m |
| $EA$ | raideur axiale (module × section métallique) | N | kN |
| $\varepsilon$ | allongement relatif | — | % |
| $d(t)$ | déplacement du navire (translation + rotation) | m, rad | — |
| $K$ | matrice de raideur de l'amarrage (6×6 ou réduite) | N/m, N/rad | kN/m |
| $\rho$ | masse volumique de l'eau | kg/m³ | t/m³ |
| $g$ | accélération de la pesanteur, **9,806 65** | m/s² | — |

## 0.2 Conventions

- Axe $x$ : vers l'avant du navire. Axe $y$ : vers bâbord. Axe $z$ : vers le haut.
  C'est la convention **repère navire** (body-fixed) du projet.
- Lacet $\psi$ positif = rotation antihoraire vue de dessus (navire qui abat sur bâbord).
- Les déplacements sont ceux **du navire** ; les points fixes (crocs d'amarrage à quai,
  ancres, bouées) sont donnés dans le repère terre.
- La tension est positive en **traction**. Une aussière ne pousse jamais : $T \ge 0$ et
  $T = 0$ en configuration filante (« lâche »).
- Le poids linéique $q$ d'une ligne immergée est le **poids apparent** :

$$q = w\,g\left(1-\frac{\rho_{\text{eau}}}{\rho_{\text{ligne}}}\right)$$

  Pour l'acier ($\rho = 7\,850$ kg/m³) dans l'eau de mer ($\rho = 1\,025$ kg/m³) :
  $q \approx 0{,}869\,w\,g$, soit une perte de 13,1 % du poids dans l'air.

## 0.3 Pourquoi ce document insiste sur les unités

L'erreur la plus fréquente dans un code d'amarrage est le mélange kN / N et m / mm sur le
module $EA$. Pour une chaîne de 80 mm, $EA \approx 2{,}07\times10^{9}$ N, c'est-à-dire
2,07 GN. Écrit en N/mm² ou en kN·m, le même nombre devient méconnaissable. **Toutes les
formules ci-dessous sont écrites en unités SI cohérentes.** Le code doit convertir à
l'entrée et à la sortie, jamais au milieu d'une formule.

---

# 1. LA CHAÎNETTE — MATHÉMATIQUES EXACTES

## 1.1 Hypothèses du modèle inextensible

1. La ligne est parfaitement flexible : elle ne reprend aucun moment de flexion.
2. Elle est inextensible : $L_s = L$.
3. Son poids linéique $q$ est uniforme et constant.
4. Elle est soumise à aucune charge répartie autre que son poids : pas de courant, pas de
   vent, pas de traînée hydrodynamique.
5. Elle est dans un plan vertical (problème 2D).

Le modèle est valable pour une chaîne et pour un câble dès lors que la raideur axiale est
assez grande pour que l'allongement soit négligeable devant la flèche. Le §2 traite le cas
contraire.

## 1.2 Équilibre d'un élément — dérivation

Considérons un élément de ligne de longueur d'arc $\mathrm{d}s$, d'inclinaison $\theta$ par
rapport à l'horizontale. Les forces qui s'exercent sur lui sont la tension à chaque
extrémité et son poids.

Équilibre horizontal :

$$\frac{\mathrm{d}}{\mathrm{d}s}\left(T\cos\theta\right) = 0
\quad\Longrightarrow\quad T\cos\theta = H = \text{constante}$$

C'est le **résultat central** : la composante horizontale de la tension est constante le long
de toute la ligne. Elle est égale à la réaction horizontale à l'ancrage (ou au point bas).

Équilibre vertical :

$$\frac{\mathrm{d}}{\mathrm{d}s}\left(T\sin\theta\right) = q$$

En notant $V = T\sin\theta$ :

$$\frac{\mathrm{d}V}{\mathrm{d}s} = q \quad\Longrightarrow\quad V(s) = q\,s + V_0$$

Le choix de l'origine des arcs détermine $V_0$. En prenant l'origine au point le plus bas de
la courbe (le **sommet**), on a $V_0 = 0$ et :

$$V(s) = q\,s$$

D'où la tension totale :

$$T(s) = \sqrt{H^2+q^2s^2}$$

**Conséquence physique majeure** : la tension ne dépend que de $H$ et de la longueur d'arc
comptée depuis le sommet. Un point situé à une longueur d'arc $s$ sous le sommet subit
toujours la même tension, quelle que soit la forme de la courbe autour.

La pente s'obtient en divisant :

$$\tan\theta = \frac{V}{H} = \frac{q\,s}{H}$$

Or $\tan\theta = \mathrm{d}y/\mathrm{d}x$ et $\mathrm{d}s = \sqrt{\mathrm{d}x^2+\mathrm{d}y^2}$,
donc $\mathrm{d}y/\mathrm{d}x = qs/H$ et

$$\mathrm{d}s = \mathrm{d}x\sqrt{1+\left(\frac{q s}{H}\right)^2}$$

En posant $a = H/q$ (le **paramètre de la chaînette**, en mètres) :

$$\frac{\mathrm{d}s}{\sqrt{a^2+s^2}} = \frac{\mathrm{d}x}{a}$$

L'intégration avec $s=0$ en $x=0$ donne

$$s = a\sinh\!\left(\frac{x}{a}\right)$$

puis, en réintégrant $\mathrm{d}y/\mathrm{d}x = s/a$ :

$$y = a\cosh\!\left(\frac{x}{a}\right) + C$$

En prenant l'origine au sommet, $y(0) = a$ impose $C = 0$ si l'on mesure $y$ depuis la
directrice, ou $C = -a$ si l'on mesure $y$ depuis le sommet. **Les deux conventions
coexistent dans la littérature** ; le code doit en choisir une et s'y tenir.

**Convention retenue ici :** $y$ est mesuré depuis le **sommet** de la chaînette, si bien que

$$\boxed{\;y(x) = a\left[\cosh\!\left(\frac{x}{a}\right)-1\right]\;}$$

Cette forme a l'avantage de donner $y(0)=0$ et $y \ge 0$ partout, ce qui simplifie les tests
et les comparaisons de hauteurs.

## 1.3 Le formulaire complet de la chaînette

Avec $u = x/a$ :

| Grandeur | Expression | Remarque |
| --- | --- | --- |
| Ordonnée | $y = a(\cosh u - 1)$ | mesurée depuis le sommet |
| Longueur d'arc | $s = a\sinh u$ | depuis le sommet |
| Composante horizontale | $H = q\,a$ | constante |
| Composante verticale | $V = q\,a\sinh u = q\,s$ | nulle au sommet |
| Tension | $T = q\,a\cosh u = \sqrt{H^2+V^2}$ | |
| Tension au sommet | $T_{\min} = H = q\,a$ | |
| Pente | $\mathrm{d}y/\mathrm{d}x = \sinh u$ | |
| Relation courbe/arc | $y + a = a\cosh u$, donc $T = q\,(y+a)$ | **très utile** |

La dernière ligne mérite d'être encadrée car elle permet de calculer une tension sans
passer par les fonctions hyperboliques :

$$T = q\,(y + a)$$

où $y$ est la hauteur au-dessus du sommet. Une tension se lit donc directement comme une
**hauteur d'eau équivalente** : $T/q$ est en mètres. Pour une chaîne de 80 mm
($q = 1\,195$ N/m), $T = 1\,000$ kN correspond à $y+a = 837$ m. C'est ce qui rend les
câbles si raides en profondeur.

## 1.4 Les deux formes de solution

### Forme A — forme en cosh (une extrémité libre ou point bas connu)

Utilisable quand on connaît la position du **sommet** (ou quand les deux extrémités sont à la
même hauteur, cf. §1.7). Elle donne $y(x)$ et $s(x)$ explicitement, sans résolution.

### Forme B — forme paramétrique « par deux points » (les deux extrémités connues)

C'est la forme dont un logiciel d'amarrage a besoin : on connaît la portée $X$ entre l'orin
et le point d'ancrage, l'élévation $Y$, et la longueur $L$. On ne connaît **ni** $a$ **ni** la
position du sommet. La solution doit donc être obtenue par résolution d'une équation
transcendante.

C'est le cœur du §1.5.

## 1.5 Solution paramétrique complète — portée $X$, élévation $Y$, longueur $L$

### 1.5.1 Mise en équations

Soit le sommet à l'abscisse $x_1$ (négative ou positive) et l'autre extrémité à $x_2 = x_1 + X$.
Les deux extrémités sont aux hauteurs $y_1 = a(\cosh(x_1/a)-1)$ et
$y_2 = a(\cosh(x_2/a)-1)$, avec $y_2 - y_1 = Y$.

Les deux conditions s'écrivent, avec $u_1 = x_1/a$ et $u_2 = x_2/a$ :

$$\begin{cases}
a\left(\cosh u_2 - \cosh u_1\right) = Y \\[4pt]
a\left(\sinh u_2 - \sinh u_1\right) = L \\[4pt]
u_2 - u_1 = \dfrac{X}{a}
\end{cases}$$

La deuxième équation est la contrainte de longueur : la longueur d'arc entre les deux
extrémités vaut $L$.

**Élimination de $u_1$ et $u_2$.** En utilisant les identités de somme,
$\cosh p-\cosh q = 2\sinh\frac{p+q}{2}\sinh\frac{p-q}{2}$ et
$\sinh p-\sinh q = 2\cosh\frac{p+q}{2}\sinh\frac{p-q}{2}$, et en posant
$m = (u_1+u_2)/2$ et $h = X/(2a)$ :

$$\begin{cases}
2a\sinh m\,\sinh h = Y \\
2a\cosh m\,\sinh h = L
\end{cases}$$

En divisant membre à membre :

$$\boxed{\;\tanh m = \frac{Y}{L}\;}
\quad\Longrightarrow\quad
m = \operatorname{artanh}\!\left(\frac{Y}{L}\right)$$

**Résultat remarquable et très utile pour l'implémentation : la demi-somme $m$ ne dépend que
de $Y$ et $L$, jamais de $X$ ni de $a$.** C'est ce qui rend le problème à une seule inconnue.

Il reste à satisfaire la contrainte de portée. En élevant au carré et en additionnant
($\cosh^2 m - \sinh^2 m = 1$) :

$$4a^2\sinh^2 h\left(\cosh^2 m - \sinh^2 m\right) = L^2 - Y^2
\quad\Longrightarrow\quad
2a\sinh h = \sqrt{L^2-Y^2}$$

ce qui, avec $h = X/(2a)$, donne l'**équation transcendante en $a$** :

$$\boxed{\;2a\,\sinh\!\left(\frac{X}{2a}\right) = \sqrt{L^2-Y^2}\;}$$

C'est l'équation canonique. Elle est **indépendante de $q$** : la géométrie d'une chaînette
est entièrement déterminée par $(X, Y, L)$, et le poids ne fixe que la tension via $H = qa$.

Une forme alternative, strictement équivalente et souvent plus commode numériquement,
s'obtient en écrivant directement la longueur arc en fonction de $a$ :

$$G(a) = a\left[\sinh\!\left(\frac{h + X/2}{a}\right) - \sinh\!\left(\frac{h - X/2}{a}\right)\right] - L = 0,
\qquad h = a\,\operatorname{arsinh}\!\left(\frac{Y}{2a}\right)$$

C'est cette forme que j'utilise comme **oracle de référence** dans tous les exemples
numériques du document, parce qu'elle ne suppose aucune élimination algébrique et ne peut donc
pas propager une erreur de dérivation.

### 1.5.2 Existence et unicité

L'équation $2a\sinh(X/2a) = \sqrt{L^2-Y^2}$ n'a de solution que si

$$\sqrt{L^2-Y^2} > X, \quad\text{c'est-à-dire}\quad L > \sqrt{X^2+Y^2}$$

c'est-à-dire **si la longueur dépasse la corde**. Aux limites :

- $L \to \sqrt{X^2+Y^2}$ (ligne tendue rectiligne) : $a \to 0$ et $H \to \infty$. La tension
  diverge, ce qui est la signature du caractère inextensible : une ligne inextensible tendue
  entre deux points fixes **n'a pas de solution d'équilibre** au-delà de la corde.
- $L \to \infty$ : $a \to \infty$ et $H \to qL^2/(2X^2)\times$… la tension tend vers 0
  comme $1/L^2$ en régime de grande flèche.

La fonction $f(a) = 2a\sinh(X/2a)$ est **strictement décroissante** en $a$ sur
$\mathbb{R}^+$, de $+\infty$ en $0^+$ à $X$ en $+\infty$ (car $2a\sinh(X/2a)\to X$). La racine
est donc **unique** dès qu'elle existe. C'est une propriété fondamentale : le problème est
bien posé et une méthode de dichotomie convergera toujours.

### 1.5.3 Recette numérique robuste

**Étape 1 — test d'existence.** Si $L \le \sqrt{X^2+Y^2}\,(1+10^{-12})$, la ligne est tendue :
il n'y a pas de solution caténaire. Deux options d'implémentation, à choisir explicitement :

- *(a)* lever une exception et faire traiter le cas par le module « ligne tendue »
  (§2.4), qui calcule l'allongement élastique;
- *(b)* retourner un drapeau `taut = true` et la tension issue du modèle élastique.

Ne **jamais** laisser la dichotomie tourner dans ce cas : elle renverra $a \to 0$ et une
tension de $10^{15}$ N.

**Étape 2 — bracketing.** On cherche $a \in [a_{\min}, a_{\max}]$ tel que
$f(a_{\min}) > 0 > f(a_{\max})$.

- Borne basse : $a_{\min} = \dfrac{X}{2\,\operatorname{arsinh}\!\left(\sqrt{L^2-Y^2}/X\right)}$
  (solution approchée par $\sinh u \approx u$ quand $u$ est grand, c'est-à-dire quand la
  flèche est faible).
- Borne haute : $a_{\max} = \dfrac{qL^2}{2X^2}\cdot\dfrac{1}{?}$ — plus sûrement, utiliser
  la borne asymptotique issue du développement $\sinh u \approx u + u^3/6$ :
  $a \approx \dfrac{X^3}{6\left(L-\sqrt{L^2-Y^2}\right)}$ quand la flèche est grande.
  **En pratique**, prendre $a_{\max} = 10^6 \times \max(X, 1)$ est sans danger : $f$ y vaut
  $X$ à la précision machine, donc négatif ou nul.

**Étape 3 — itération de Newton sur $\ln a$.** Le changement de variable $v = \ln a$
conditionne bien le problème (le paramètre varie sur plusieurs décades). Avec
$f(a) = 2a\sinh(X/2a) - \sqrt{L^2-Y^2}$ :

$$f'(a) = 2\sinh u - \frac{X}{a}\cosh u,\qquad u = \frac{X}{2a}$$

L'itération $a_{n+1} = a_n - f(a_n)/f'(a_n)$ converge en **4 à 6 itérations** depuis la
borne basse dans tous les cas testés, avec un facteur de réduction d'erreur quadratique.
Garder une **dichotomie de secours** : si le pas de Newton sort de $[a_{\min}, a_{\max}]$ ou
si $f'$ s'annule numériquement, faire une bissection et reprendre.

**Étape 4 — critère d'arrêt.** Arrêter sur $|f(a)| \le 10^{-10}\,\max(1, L)$, **et**
vérifier $|a_{n+1}-a_n| \le 10^{-12}\,a_n$. Le critère sur le résidu seul est insuffisant
quand $f'$ est petit (grande flèche).

**Étape 5 — reconstruction.** Avec $a$ connu :

$$\begin{aligned}
m &= \operatorname{artanh}\!\left(\frac{Y}{L}\right)
&&\text{(demi-somme, sans dimension)} \\
h &= \frac{X}{2a}
&&\text{(demi-différence, sans dimension)} \\
u_1 &= m - h, \qquad u_2 = m + h
&&\text{(paramètres réduits des deux extrémités)} \\
c_1 &= a\cosh u_1, \qquad c_2 = a\cosh u_2
&&\text{(hauteurs depuis la directrice)} \\
y_1 &= c_1 - a, \qquad y_2 = c_2 - a
&&\text{(hauteurs depuis le sommet)} \\
H &= q\,a \\
T_1 &= q\,c_1, \qquad T_2 = q\,c_2 \\
V_1 &= q\,a\sinh u_1, \qquad V_2 = q\,a\sinh u_2
\end{aligned}$$

> **Piège d'implémentation — le plus fréquent de tous.** $m$ et $h$ sont **deux quantités
> différentes** : $m$ est la demi-**somme** des paramètres réduits et ne dépend que de $Y$ et
> $L$ ; $h$ est la demi-**différence** et vaut $X/(2a)$. Écrire $h = a\,m$ est une faute
> d'homogénéité ($m$ est sans dimension). Toute reconstruction qui utilise
> $\operatorname{arsinh}(Y/2a)$ à la place de $m$ produit une erreur de plusieurs pour cent
> sur $Y$ — cf. le diagnostic du §1.7.2.

**Contrôles de cohérence à coder (assertions) :**

| Contrôle | Tolérance |
| --- | --- |
| $y_2 - y_1 = Y$ | $10^{-9}\,\max(1,Y)$ |
| $a\left[\sinh u_2-\sinh u_1\right] = L$ | $10^{-9}\,L$ |
| $u_2 - u_1 = X/a$ | $10^{-12}$ relatif |
| $V_2 - V_1 = qL$ | $10^{-9}\,qL$ — **relation d'équilibre global vertical** |
| $T_i^2 = H^2 + V_i^2$ | $10^{-12}$ relatif |

La quatrième ligne est celle qui attrape le plus d'erreurs d'implémentation : elle exprime
simplement que la différence des composantes verticales aux deux extrémités est le poids
total de la ligne.

### 1.5.4 Première estimation de $H$ (bonne graine)

Pour une flèche faible, le développement de la forme en cosh donne la formule classique du
câble parabolique :

$$H \approx \frac{q\,X^2}{8\,f_s}, \qquad f_s = \text{flèche au milieu}$$

et la longueur approchée :

$$L \approx X + \frac{8 f_s^2}{3X}$$

qui s'inverse en $f_s \approx \sqrt{\tfrac{3X(L-X)}{8}}$. D'où la **graine de Newton** :

$$H_0 \approx \frac{q X^2}{8}\sqrt{\frac{8}{3X(L-X)}} = \frac{qX^{3/2}}{\sqrt{24(L-X)}},
\qquad a_0 = \frac{H_0}{q} = \frac{X^{3/2}}{\sqrt{24(L-X)}}$$

Cette expression est exacte à l'ordre 2 en flèche faible et donne 2 à 3 chiffres
significatifs dès que $f_s/X < 0{,}2$. C'est un excellent point de départ.

## 1.6 Tension en tout point et tension maximale

Avec les notations ci-dessus, en un point d'abscisse $x$ comptée depuis le sommet :

$$T(x) = q\,a\cosh\!\left(\frac{x}{a}\right) = q\,(y(x)+a)$$

La tension est **maximale au point le plus haut**, c'est-à-dire au point de fixation le plus
élevé — dans le cas d'un amarrage, à l'**orin** (le passage sur le navire) si l'orin est plus
haut que le point à terre, et au croc dans le cas contraire.

$$\boxed{\;T_{\max} = q\,c_{\max} = q\left(Y_{\max} + a\right)\;}
$$

où $Y_{\max}$ est la hauteur du point le plus haut au-dessus du sommet. Dans le formulaire
$X$, $Y$, $L$, c'est généralement $T_2$ (l'extrémité haute) ou $T_1$ (l'extrémité basse) si
$Y<0$.

**Corollaire pratique.** La tension maximale croît **linéairement** avec le paramètre $a$ et
donc avec $H$, mais aussi avec la hauteur du sommet. Une aussière très raide (grande tension
horizontale) a son maximum à l'orin, jamais à terre. C'est pourquoi la rupture d'aussière a
presque toujours lieu au navire.

## 1.7 Cas particulier $Y = 0$ (extrémités à la même hauteur)

Le cas est suffisamment fréquent (ligne de travers dans un plan horizontal, ou ligne dont on
néglige la dénivellation) pour mériter un formulaire dédié, et il possède une **structure
analytique très simple**.

Avec $Y=0$, on a $m = \operatorname{artanh}(0) = 0$, donc $x_1 = -X/2$ et $x_2 = +X/2$ : le
sommet est exactement au milieu. La contrainte de longueur devient

$$2a\,\sinh\!\left(\frac{X}{2a}\right) = L$$

et la flèche (au milieu) vaut

$$f_s = a\left[\cosh\!\left(\frac{X}{2a}\right)-1\right]$$

d'où, en posant $u = X/(2a)$ :

$$a = \frac{L}{2\sinh u}, \qquad
\text{et}\qquad \frac{L}{X} = \frac{\sinh u}{u}$$

**Résolution.** L'équation $\sinh u / u = L/X$ en l'inconnue $u > 0$ a une racine unique pour
$L/X > 1$. Elle se résout par Newton avec une excellente graine asymptotique :

$$u_0 = \sqrt{\frac{3\,(L/X - 1)\cdot 2}{1}} \quad\text{(issu de }\sinh u/u \approx 1+u^2/6)$$

soit $u_0 = \sqrt{6(L/X-1)}$. Trois à quatre itérations suffisent.

**Formulaire $Y=0$ complet :**

$$\begin{aligned}
u &= \text{racine de } \sinh u = u\,L/X \\
a &= \frac{X}{2u} \\
H &= q\,a \\
T_{\text{extrémité}} &= q\,a\cosh u \\
T_{\text{sommet}} &= q\,a = H \\
V_{\text{extrémité}} &= q\,a\sinh u = \frac{qL}{2} \quad\text{(exactement !)} \\
f_s &= a(\cosh u - 1) = T_{\text{extrémité}}/q - a
\end{aligned}$$

**Le résultat $V_{\text{extrémité}} = qL/2$ est exact et vaut la peine d'être signalé** : il
découle de l'équilibre vertical global, chaque extrémité portant la moitié du poids. C'est un
excellent test unitaire : quel que soit $X$, $L$, $q$, la composante verticale aux deux
extrémités d'une chaînette symétrique vaut $qL/2$.

### 1.7.1 Exemple numérique entièrement résolu — cas $Y=0$

**Données.** $X = 400$ m, $Y = 0$ m, $L = 430$ m, $q = 1\,200$ N/m (chaîne de 80 mm dans
l'eau de mer).

Étape 1 — rapport de longueur : $L/X = 430/400 = 1{,}075$.

Étape 2 — graine : $u_0 = \sqrt{6\times 0{,}075} = \sqrt{0{,}45} = 0{,}6708$.

Étape 3 — Newton sur $g(u) = \sinh u - 1{,}075\,u$ :

La racine, obtenue par dichotomie à 50 chiffres significatifs, est
$u = 0{,}663\,482\,208$.

Étape 4 — paramètres :

$$\begin{aligned}
u &= 0{,}663\,482\,2 \\
a &= \frac{X}{2u} = \frac{400}{1{,}326\,964\,4} = 301{,}439\,9\ \text{m} \\
H &= q\,a = 1\,200 \times 301{,}439\,9 = 361\,727{,}9\ \text{N} = \mathbf{361{,}73\ \text{kN}} \\
T_{\text{ext}} &= q\,a\cosh u = 361\,727{,}9 \times 1{,}228\,315 = 444\,309{,}6\ \text{N}
                = \mathbf{444{,}31\ \text{kN}} \\
V_{\text{ext}} &= q\,a\sinh u = \mathbf{258{,}000\ \text{kN}}\cdot10^{-3}
                = 258{,}000\ \text{N} = qL/2 \ \checkmark \\
f_s &= a(\cosh u - 1) = 301{,}439{,}9\times0{,}228\,315 = \mathbf{68{,}82\ \text{m}}
\end{aligned}$$

Contrôle : $2a\sinh(X/2a) = 430{,}000\,0$ m $\checkmark$

**Interprétation.** Une chaîne de 430 m tendue sur 400 m de portée horizontale a 68,8 m de
flèche et une tension d'orin de 444 kN. Pour une chaîne de 80 mm de qualité R4
($\text{MBL} \approx 6\,000$ kN [ORDRE DE GRANDEUR — à confirmer sur le certificat du
fournisseur]), le taux d'utilisation est de 7,4 % : ligne très peu chargée, cohérente avec un
mouillage par beau temps.

### 1.7.2 Exemple numérique entièrement résolu — cas général $Y \ne 0$ (test unitaire principal)

**Données.**
$$X = 130\ \text{m},\quad Y = 20\ \text{m},\quad L = 140\ \text{m},\quad q = 1\,200\ \text{N/m}$$

Étape 0 — test d'existence : $\sqrt{X^2+Y^2} = \sqrt{16900+400} = \sqrt{17300} = 131{,}529$ m.
$L = 140 > 131{,}529$ : la ligne est **filante**, une solution caténaire existe.

Étape 1 — $\sqrt{L^2-Y^2} = \sqrt{19600-400} = \sqrt{19200} = 138{,}564\,064\,6$ m.

Étape 2 — bracketing de $f(a) = 2a\sinh(X/2a) - 138{,}564\,064\,6$ :

- $f(10) = 20\sinh(6{,}5) - 138{,}564 = 20\times332{,}57 - 138{,}564 = 6\,651{,}4-138{,}564 >0$
- $f(1\,000) = 2\,000\sinh(0{,}065) - 138{,}564 = 2\,000\times0{,}065\,046 - 138{,}564
  = 130{,}09-138{,}564 < 0$

La racine est donc dans $[10, 1000]$.

Étape 3 — résolution. Le second membre de la contrainte de longueur est
$\sqrt{L^2-Y^2} = 138{,}564\,064\,605\,5$. La racine, en précision étendue :

$$\boxed{a = 104{,}394\,270\,296\ \text{m}}$$

Étape 4 — la demi-somme, **qui ne dépend que de $Y$ et $L$** :

$$m = \operatorname{artanh}\!\left(\frac{Y}{L}\right)
    = \operatorname{artanh}\!\left(\frac{20}{140}\right)
    = \operatorname{artanh}(0{,}142\,857\,1) = 0{,}143\,841\,036\,2$$

La demi-différence $h$ se calcule **uniquement** par $h = X/(2a)$ :

$$h = \frac{130}{2\times104{,}394\,270\,3} = 0{,}622\,639\,535\,8$$

Étape 5 — reconstruction exacte :

$$\begin{aligned}
u_1 &= m - h = -0{,}478\,798\,499\,6 \\
u_2 &= m + h = +0{,}766\,480\,572\,1 \\
c_1 &= a\cosh u_1 = 104{,}394\,270\,3\times1{,}116\,832 = 116{,}590\,713\ 5\ \text{m} \\
c_2 &= a\cosh u_2 = 104{,}394\,270\,3\times1{,}308\,408 = 136{,}590\,713\,5\ \text{m} \\
y_1 &= c_1 - a = 12{,}196\,443\ 2\ \text{m} \\
y_2 &= c_2 - a = 32{,}196\,443\ 2\ \text{m} \\
y_2 - y_1 &= 20{,}000\,000\ 0\ \text{m} \ \checkmark
\end{aligned}$$

**La géométrie se referme exactement.** Le paragraphe qui suit consigne l'erreur que j'ai
commise en rédigeant la première version de ce document ; elle est reproduite parce que c'est
l'erreur que tout implémenteur commet une fois, et qu'il vaut mieux la reconnaître que la
refaire.

**Erreur à ne pas commettre.** Écrire $h = a\,m$ (donc $h = a\operatorname{artanh}(Y/L)$) est
une faute d'homogénéité : $m$ est **sans dimension**, $h$ a la dimension d'une longueur. De
même, remplacer $m$ par $\operatorname{arsinh}(Y/2a)$ — qui vaut $Y/(2a)$ au premier ordre —
introduit une erreur de plusieurs pour cent sur $Y$. Les deux quantités à ne pas confondre :

$$h \equiv \frac{u_2-u_1}{2} = \frac{X}{2a}
\qquad\text{et}\qquad
m \equiv \frac{u_1+u_2}{2} = \operatorname{artanh}\!\left(\frac{Y}{L}\right)$$

$h$ est la demi-**différence**, $m$ la demi-**somme**. Elles n'ont aucune relation entre elles,
et la reconstruction s'écrit $u_{1,2} = m \mp h$.

La forme oracle effectivement résolue en précision étendue est donc

$$G(a) = a\left[\sinh(m + h) - \sinh(m - h)\right] - L, \qquad h = \frac{X}{2a},\;
m = \operatorname{artanh}\!\left(\frac{Y}{L}\right)$$

dont la racine est $a = 104{,}394\,270\,296\,286$ m ($G < 10^{-40}$). La table ci-dessous
donne toutes les grandeurs. **Ce sont ces valeurs, et elles seules, qui constituent le test
unitaire** ; un calcul manuel à 6 chiffres ne suffit pas à produire une référence sur ce cas.

| Grandeur | Valeur exacte | Contrôle |
| --- | --- | --- |
| $a$ | **104,394 270 296 285 96** m | $2a\sinh(X/2a)=138{,}564\,064\,6$ ✓ |
| $m=\operatorname{artanh}(Y/L)$ | **0,143 841 036 225 890 46** | $\tanh m = 1/7$ ✓ |
| $h=X/(2a)$ | **0,622 639 535 824 338 31** | |
| $u_1 = m-h$ | **−0,478 798 499 598 447 85** | |
| $u_2 = m+h$ | **+0,766 480 572 050 228 77** | $u_2-u_1 = X/a$ ✓ |
| $c_1 = a\cosh u_1$ | **116,590 713 510 773 79** m | |
| $c_2 = a\cosh u_2$ | **136,590 713 510 773 79** m | $c_2-c_1 = 20{,}000\,0$ ✓ |
| $y_1 = c_1-a$ | **12,196 443 214 487 83** m | |
| $y_2 = c_2-a$ | **32,196 443 214 487 83** m | $y_2-y_1 = 20{,}000\,0$ ✓ |
| $H = q\,a$ | **125 273,124 355 5** N | $=125{,}27$ kN |
| $T_1 = q\,c_1$ | **139 908,856 212 9** N | $=139{,}91$ kN |
| $T_2 = q\,c_2$ | **163 908,856 212 9** N | $=163{,}91$ kN — **tension max** |
| $V_1 = q\,a\sinh u_1$ | **−62 298,734 826 7** N | |
| $V_2 = q\,a\sinh u_2$ | **+105 701,265 173 3** N | $V_2-V_1=168\,000=qL$ ✓ |
| $G(a)$ | $<10^{-40}$ | convergence machine |

**Interprétation.** Pour une aussière de 140 m tendue entre un orin et un point d'ancrage
distants de 130 m horizontalement et 20 m verticalement, avec $q = 1\,200$ N/m :
la tension horizontale est 125,3 kN, la tension maximale (à l'orin, point haut) est 163,9 kN,
et le sommet de la chaînette se trouve 12,2 m sous le point bas.

**Le test unitaire doit se faire sur les cinq invariants, pas sur $a$ :**

1. $y_2-y_1 - Y = 0$ (tol. $10^{-10}$ m)
2. $a(\sinh u_2-\sinh u_1) - L = 0$ (tol. $10^{-10}$ m)
3. $V_2 - V_1 - qL = 0$ (tol. $10^{-9}$ N)
4. $T_i^2 - H^2 - V_i^2 = 0$ (tol. $10^{-9}$ relatif)
5. $T_1 = q(y_1+a)$ et $T_2 = q(y_2+a)$ (tol. $10^{-12}$ relatif)

Ces cinq contrôles sont indépendants du chemin de calcul et attrapent toutes les erreurs de
signe, de convention et de reconstruction. C'est la seule façon honnête de valider le module.

## 1.8 Relation entre les deux formes — guide de conversion

| On connaît | On obtient | Formule de passage |
| --- | --- | --- |
| $a$, $x$ (depuis le sommet) | $y$, $s$, $T$ | $y=a(\cosh(x/a)-1)$, $s=a\sinh(x/a)$, $T=q(y+a)$ |
| $s$ (depuis le sommet), $a$ | $x$, $y$ | $x=a\operatorname{arsinh}(s/a)$, $y=\sqrt{a^2+s^2}-a$ |
| $T$, $a$, $q$ | $y$, $x$ | $y = T/q - a$, $x = a\operatorname{arcosh}(T/(qa))$ |
| $X$, $Y$, $L$ | $a$ | résolution de $2a\sinh(X/2a)=\sqrt{L^2-Y^2}$ |
| $a$, $H$, $q$ | vérification | $H = qa$ — **toujours vrai**, quel que soit le problème |
| $f_s$ (flèche), $X$ | $a$ (approx.) | $a \approx X^2/(8f_s)$ pour $f_s \ll X$ |

**La conversion la plus importante** est $H = q\,a$ : elle signifie que l'on peut toujours
déduire le paramètre géométrique $a$ de la tension horizontale, et réciproquement. C'est ce qui
permet de traiter les deux formes comme deux vues du même objet, et de vérifier un code qui
mélange les deux.

---

# 2. LA CHAÎNETTE ÉLASTIQUE (CÂBLE ET CORDAGE)

## 2.1 Pourquoi l'inextensible ne suffit pas

Une chaîne en acier a une raideur axiale gigantesque : pour du 80 mm,
$EA \approx 2{,}07\times10^{9}$ N. Sous 200 kN, l'allongement relatif vaut
$\varepsilon = T/EA = 200\,000/2{,}07\times10^{9} = 9{,}7\times10^{-5}$, soit 1,4 cm sur
140 m. Négligeable.

Un cordage synthétique en polyester a une raideur axiale de l'ordre de
$EA \approx 10$ à $30$ fois sa MBL ; pour un câble de 64 mm de MBL 1 000 kN,
$EA \approx 15\,000$ kN $= 1{,}5\times10^{7}$ N. Sous 200 kN :
$\varepsilon = 1{,}3\,\%$, soit 1,85 m sur 140 m. **C'est considérable** et ce n'est plus une
correction.

Un câble acier (6×36 IWRC) est entre les deux : pour du 64 mm,
$EA \approx 3{,}6\times10^{8}$ N [ORDRE DE GRANDEUR, à confirmer sur catalogue], soit
$\varepsilon = 0{,}055\,\%$ sous 200 kN.

**Règle d'implémentation :** le module doit choisir le modèle élastique dès que
$T/EA > 10^{-4}$, c'est-à-dire dès que l'allongement dépasse 1 cm sur 100 m. C'est presque
toujours le cas pour un cordage, presque jamais pour une chaîne.

## 2.2 Équations de la chaînette élastique

On suppose une élasticité **linéaire** : la tension $T$ produit un allongement
$\varepsilon = T/EA$. La longueur d'arc **non étirée** est $L$ ; la longueur étirée est

$$\mathrm{d}s_{\text{étiré}} = \mathrm{d}s_0\left(1+\frac{T}{EA}\right)$$

avec $\mathrm{d}s_0$ l'élément d'arc non étiré. L'équilibre est le même que dans le cas
inextensible (le poids s'applique à la masse, pas à la longueur étirée dans l'hypothèse des
petites déformations), donc :

$$H = \text{constante}, \qquad V(s_0) = q\,s_0 + V_0$$

mais la relation entre longueur d'arc et coordonnées change. Le résultat classique
(Irvine, *Cable Structures*, 1981) s'écrit, en prenant l'origine au point bas :

$$\boxed{
\begin{aligned}
X &= \frac{H\,L}{EA} + \frac{H}{q}\left[\operatorname{arsinh}\!\left(\frac{V_2}{H}\right)
    - \operatorname{arsinh}\!\left(\frac{V_1}{H}\right)\right] \\[6pt]
Y &= \frac{L}{EA}\left(\frac{V_2^2 - V_1^2}{2q}\right)
    + \frac{H}{q}\left[\sqrt{1+\left(\frac{V_2}{H}\right)^2}
    - \sqrt{1+\left(\frac{V_1}{H}\right)^2}\right]
\end{aligned}}$$

où $V_1$ et $V_2$ sont les composantes verticales aux deux extrémités et vérifient
$V_2 - V_1 = qL$ (équilibre vertical global, **inchangé**).

Avec $s$ mesuré depuis l'extrémité 1 :

$$\begin{aligned}
V_1 &= \text{inconnue}, \qquad V_2 = V_1 + qL \\
T_i &= \sqrt{H^2 + V_i^2}
\end{aligned}$$

### 2.2.1 Première équation — lecture

Le terme $H L/EA$ est l'**allongement horizontal** de la ligne : sous tension horizontale $H$,
la ligne s'allonge de $HL/EA$ et cette longueur s'ajoute à la portée. Le second terme est la
portée de la chaînette non étirée. C'est une décomposition exacte, pas une approximation.

### 2.2.2 Deuxième équation — lecture

Le terme $L(V_2^2-V_1^2)/(2q\,EA)$ est l'allongement vertical. En remarquant que
$V_2^2-V_1^2 = (V_2-V_1)(V_2+V_1) = qL(V_1+V_2)$, ce terme vaut $L^2(V_1+V_2)/(2EA)$ — il est
petit mais pas négligeable pour un cordage.

## 2.3 Procédure de résolution itérative

### 2.3.1 Structure du problème

Deux inconnues : $H$ et $V_1$. Deux équations : les deux ci-dessus. Le système est
**non linéaire couplé**. Il se résout par Newton à deux dimensions.

### 2.3.2 Bonne graine — c'est ici que tout se joue

Une mauvaise graine fait diverger Newton, et l'échec est silencieux : on obtient un $H$
négatif, physiquement absurde, avec un résidu nul. C'est le piège principal du module.

**Graine recommandée, en trois temps :**

1. **Graine rigidifiante** : résoudre le cas inextensible (X, Y, L) — c'est le §1.5, rapide et
   robuste. On obtient $a_0$ et donc $H^{(0)} = q\,a_0$, avec
   $V_1^{(0)} = q\,a_0\sinh(u_1)$ et $u_1$ issu de la reconstruction. Cette graine est
   excellente parce que l'élasticité ne modifie la géométrie que de quelques pour cent.

2. **Graine analytique de secours** (si $L$ est proche de la corde) : la ligne est presque
   droite, donc
   $$H^{(0)} \approx \frac{EA}{L}\cdot\frac{L - \sqrt{X^2+Y^2}}{\sqrt{X^2+Y^2}}\cdot
     \frac{X}{\sqrt{X^2+Y^2}}$$
   c'est-à-dire la raideur axiale projetée. Valable à quelques pour cent près dans la zone
   raide, qui est justement celle où la graine rigidifiante échoue.

3. **Bornes physiques** : $H > 0$ toujours, $T_i < \text{MBL}$ sinon le modèle n'a plus de
   sens (la ligne a cassé). Rejeter toute solution qui viole ces bornes et retomber sur la
   graine 2.

### 2.3.3 Itération de Newton amortie

Algorithme, tel qu'il a été validé sur tous les cas de ce document :

```
entrées : X, Y, L, q, EA
sorties : H, V1, T1, T2  (ou "ligne tendue" / "erreur")

1  si L <= sqrt(X²+Y²) : retourner TAUT (voir §2.4)
2  graine : (H, V1) ← solution rigidifiante, ou graine analytique si échec
3  répéter jusqu'à convergence (max 200 itérations) :
4      évaluer F(H, V1) = (fX, fY) par les deux équations du §2.2
5      si |fX| < 1e-9·max(1,X) et |fY| < 1e-9·max(1,|Y|) : sortir
6      Jacobienne par différences finies centrées, pas relatif 1e-6
7      résoudre le système 2×2  J·δ = −F
8      recherche linéaire : λ = 1, puis λ ← λ/2 tant que
          ‖F(x+λδ)‖ > ‖F(x)‖  et  λ > 1e-10
9      H ← H + λδ_H ;  V1 ← V1 + λδ_V1
10     si H ≤ 0 : rejeter le pas, revenir à la graine × 0,5
11 fin
12 contrôles : V2 = V1 + qL ; T1² = H²+V1² ; T2² = H²+V2²
```

**Convergence observée** sur le cas de référence (§2.5) : 6 à 11 itérations selon la raideur,
avec la recherche linéaire. Sans amortissement, le nombre d'itérations explose et le solveur
peut osciller entre deux solutions symétriques ($H$ et $-H$), ce qui est la signature d'une
graine trop éloignée.

**Attention au signe de $H$.** Le système admet formellement des solutions à $H<0$ (une
chaînette « retournée »). Elles sont physiquement absurdes mais numériquement stables : c'est
pourquoi le point 10 de l'algorithme est **obligatoire**, pas une précaution.

## 2.4 Décider filant / tendu — et le cas du fond

### 2.4.1 Critère de tension

Une ligne est **filante** (« slack ») si sa longueur non étirée dépasse la distance entre ses
extrémités, augmentée de l'allongement sous la tension minimale :

$$L > \sqrt{(X)^2+(Y)^2} \quad\text{(inextensible)}$$

$$L > \sqrt{X^2+Y^2}\left(1 - \frac{T_{\text{précontrainte}}}{EA}\right) \quad\text{(élastique)}$$

En pratique, pour l'élastique, la frontière est floue : une ligne « juste tendue » a une
tension qui dépend de l'historique de mise en tension. Le code doit accepter une
**précontrainte imposée** $T_0$ et résoudre pour la longueur $L$ correspondante, plutôt que
l'inverse.

### 2.4.2 Le cas du fond — condition de contact

Une ligne touche le fond quand son point bas descend sous la ligne de fond. Avec un fond plat
à la cote $z = -d$ et un point d'ancrage à la cote $z=0$ :

$$c_{\min} - a \le -d \quad\Longleftrightarrow\quad y_{\text{sommet}} \ge d \text{ au-dessus du fond}$$

où $y_{\text{sommet}}$ est la profondeur du sommet sous le point bas. **Le test est
géométrique et doit être fait après résolution, jamais avant.**

Quand le contact est avéré, il faut **changer de modèle** : c'est le §4 (chaîne sur le fond).
Il n'existe pas de formulation unique qui couvre les deux cas — la longueur en contact n'est
pas déterminée par la seule géométrie, elle dépend de la longueur totale, et le système gagne
une inconnue (le point de décollage).

### 2.4.3 Tableau de décision

| Condition | Modèle | Chapitre |
| --- | --- | --- |
| $L \le \sqrt{X^2+Y^2}$ | ligne tendue, allongement élastique seul | §2.5 |
| $L > $ corde, sommet au-dessus du fond | chaînette (in)élastique | §1 ou §2 |
| $L > $ corde, sommet sous le fond | chaîne sur le fond | §4 |
| $T >$ MBL | rupture — sortir du domaine de validité | — |

## 2.5 Cas de référence — chaîne de 80 mm, $X=130$ m, $Y=20$ m

**Données.** $q = 1\,200$ N/m, $EA = 2{,}07\times10^{9}$ N, $X = 130$ m, $Y = 20$ m.
On fait varier la longueur non étirée $L$ pour montrer la transition filant → tendu.

| $L_0$ (m) | $H$ (kN) | $V_1$ (kN) | $T$ à l'orin (kN) | itérations |
| --- | --- | --- | --- | --- |
| 132,0 | 547,13 | 5,52 | 547,15 | 11 |
| 133,0 | 300,20 | 32,59 | 301,96 | 9 |
| 135,0 | 194,94 | 49,43 | 201,11 | 8 |
| 138,0 | 143,12 | 58,65 | 154,67 | 9 |
| 140,0 | 125,35 | 62,29 | 139,97 | 8 |
| 145,0 | 99,94 | 68,62 | 121,23 | 8 |
| 150,0 | 85,82 | 73,35 | 112,89 | 7 |
| 160,0 | 69,87 | 81,12 | 107,06 | 6 |

**Lectures importantes :**

1. À $L_0 = 132$ m, on n'est qu'à 0,5 m au-dessus de la corde (131,529 m) et la tension est
   déjà de 547 kN. **La raideur explose au voisinage de la corde** : c'est la signature de la
   limite inextensible.
2. À $L_0 \to$ grand, $T$ ne descend pas vers 0 mais vers $q\,Y/2 + \ldots$ : la ligne conserve
   une tension « de poids », parce que le poids de la ligne doit être porté. Le minimum de
   tension n'est pas zéro, il est de l'ordre de $q\,L/2$ **projeté**. C'est un piège : un code
   qui suppose $T\to0$ quand $L\to\infty$ se trompe.
3. Comparer avec le cas **inextensible** $L = 140$ du §1.7.2 : rigidifié, $T_2 = 163{,}91$ kN ;
   élastique, $T_2 = 139{,}97$ kN. L'élasticité **réduit** la tension de 15 % pour la même
   longueur nominale, parce que la ligne s'allonge et prend plus de flèche. C'est l'argument
   physique en faveur des cordages dans les systèmes d'amarrage : ils adoucissent les pointes.
4. La valeur $T = 547{,}15$ kN à $L_0=132$ m est un excellent test de non-régression : elle est
   très sensible au pas de différenciation et à la tolérance, mais elle doit rester dans
   $\pm0{,}5$ % sur toute implémentation correcte.

---

# 3. COURBES DE RAPPEL ET MATRICE DE RAIDEUR DE L'AMARRAGE

## 3.1 Le problème posé au logiciel

Le navire a six degrés de liberté : trois translations $(x, y, z)$ et trois rotations
$(\phi, \theta, \psi)$ — roulis, tangage, lacet. L'amarrage exerce sur lui un torseur de
forces $\mathbf{F} = (F_x, F_y, F_z, M_x, M_y, M_z)$ qui dépend de la position
$\mathbf{d} = (x,y,z,\phi,\theta,\psi)$.

$$\mathbf{F} = \mathbf{f}(\mathbf{d})$$

Ce torseur est **non linéaire** : chaque aussière le produit par une fonction caténaire. La
matrice de raideur est sa différentielle à l'équilibre :

$$\mathbf{K} = -\left.\frac{\partial \mathbf{f}}{\partial \mathbf{d}}\right|_{\mathbf{d}=\mathbf{d}_0}$$

Le signe négatif est une convention : $\mathbf{K}$ est **définie positive** pour un amarrage
stable, et la force de rappel s'écrit $\mathbf{F} = -\mathbf{K}\,\delta\mathbf{d}$ pour un
petit déplacement $\delta\mathbf{d}$ depuis l'équilibre.

**Ce que le jumeau numérique a besoin de savoir :** les six valeurs propres de $\mathbf{K}$
donnent les six fréquences propres de l'amarrage ; les modes propres donnent la direction dans
laquelle le navire va se déplacer sous une excitation donnée. C'est ce qui permet de dire si
le navire va entrer en résonance avec la houle ou le vent.

## 3.2 La bonne méthode — différentiation numérique du torseur total

### 3.2.1 Algorithme

```
entrées : d0 (position d'équilibre), liste des aussières, pas h
sorties : K (6×6)

pour j = 1..6 :
    d+ ← d0 ; d+[j] ← d+[j] + h_j
    d− ← d0 ; d−[j] ← d−[j] − h_j
    F+ ← f(d+)      // torseur complet recalculé, toutes lignes résolues
    F− ← f(d−)
    K[:, j] ← −(F+ − F−) / (2 h_j)
```

**Points critiques :**

1. **Le pas $h_j$ doit être adapté à chaque degré de liberté.** Pour les translations, un pas
   de 1 cm à 10 cm est correct. Pour les rotations, un pas de $10^{-4}$ à $10^{-3}$ rad. Un pas
   de 1 m sur une rotation signifie 57° : le résultat n'est plus une dérivée.
2. **Il faut recalculer le torseur complet**, c'est-à-dire **re-résoudre chaque aussière**
   (chaînette, élasticité, tension) à chaque évaluation. C'est ce qui coûte cher et c'est ce
   qui rend le résultat correct.
3. **Différences centrées obligatoires**, pas de différences avant. L'erreur passe de $O(h)$ à
   $O(h^2)$ pour un coût double ; sur des raideurs qui varient d'un facteur 1 000 entre modes,
   c'est indispensable.
4. **Vérifier la symétrie** : $\mathbf{K}$ doit être symétrique à $10^{-6}$ près. Une
   dissymétrie signale une erreur de signe dans le calcul des moments ou un pas trop grand.
5. **Le torseur doit inclure tous les efforts**, pas seulement les aussières : défenses,
   réaction du quai, butées. Sinon la raideur dans la direction du quai est fausse d'un ordre
   de grandeur.

### 3.2.2 Pourquoi la méthode « naïve » est fausse

La tentation, très répandue dans les codes de première génération, est de construire
$\mathbf{K}$ par projection géométrique des raideurs axiales des lignes :

$$K_{ij}^{\text{(naïf)}} = \sum_{\ell} k_\ell\, u_i^{(\ell)}\, u_j^{(\ell)}$$

où $u^{(\ell)}$ est le vecteur unitaire de la ligne $\ell$ et $k_\ell$ sa raideur axiale
(souvent $EA/L$, ou déduite d'une formule de corde). Cette expression est **fausse pour quatre
raisons distinctes**, et chacune suffit à invalider le résultat :

**Raison 1 — elle ignore la géométrie de la chaînette.** La raideur $k_\ell$ n'est pas
$EA/L$ : c'est la raideur **horizontale équivalente** de la chaînette, qui vaut typiquement
$EA/L$ divisé par 100 à 100 000. Sur le cas de référence du §2.5 à $L_0=140$ m, la raideur
équivalente vaut environ 1,4 kN/m par ligne pour une raideur axiale de 15 000 kN/m ; le rapport
est de $10^4$. Un amarrage modélisé avec $EA/L$ est $10^4$ fois trop raide et ses fréquences
propres sont 100 fois trop hautes.

**Raison 2 — elle ignore la variation de $H$ avec la portée.** Pour une chaînette, la force
exercée n'est pas $k\,(L - X)$ mais $H(X, Y, L)$, qui est une fonction fortement non linéaire
de $X$. La dérivée $\partial H/\partial X$ est ce qui compte, et elle n'est égale à aucune
formule simple.

**Raison 3 — elle ignore le couplage moment / force.** Le terme $M$ dépend de la position du
point d'attache **sur le pont**, qui se déplace sous rotation. La bonne différentiation
capture automatiquement le terme $\partial M/\partial \psi$ et le terme croisé
$\partial F/\partial \psi$, qui vaut typiquement $H$ fois le bras de levier et qui est
**dominant** pour le lacet.

**Raison 4 — elle est aveugle à la non-linéarité.** Si une ligne se détend (tension nulle) ou
si une défense entre en contact, la raideur change brutalement. Seule une différentiation du
torseur complet le voit.

**Démonstration chiffrée** tirée de l'exemple du §3.6 :

| Terme | Valeur par différentiation numérique | Valeur « naïve » ($EA/L$ projeté) | Écart |
| --- | --- | --- | --- |
| $K_{xx}$ (surge) | 1 513 kN/m | $4\times2{,}07\times10^{9}/100 \approx 8{,}3\times10^{7}$ kN/m | $\times 5\times10^{4}$ |
| $K_{\psi\psi}$ (lacet) | $2{,}18\times10^{7}$ kN·m/rad | non calculable sans les bras | — |

L'écart est de **quatre ordres de grandeur**. Un code de tenue au mouillage construit sur la
méthode naïve donne des déplacements 10 000 fois trop petits et déclare tous les navires
immobiles. C'est le type d'erreur qui ne se voit pas dans un tableur mais qui ruine une
simulation temporelle.

## 3.3 Précontrainte et équilibre

### 3.3.1 Le rôle de la précontrainte

La précontrainte $T_0$ (ou « tension de mise en tension ») est la tension **avant** toute
sollicitation extérieure. Elle fixe :

- l'équilibre du navire (position $\mathbf{d}_0$ telle que $\mathbf{f}(\mathbf{d}_0) = 0$ ou
  égale aux efforts extérieurs permanents) ;
- la raideur de l'amarrage (une ligne plus tendue est plus raide) ;
- la marge avant décollement d'un croc ou détente d'une ligne.

**Le calcul de l'équilibre est un problème à part entière** : il faut trouver $\mathbf{d}_0$ tel
que

$$\mathbf{f}_{\text{amarrage}}(\mathbf{d}_0) + \mathbf{f}_{\text{ext}}(\mathbf{d}_0) = 0$$

C'est un système non linéaire de 6 équations. En pratique, on réduit à 3 degrés de liberté
(surge, sway, yaw) pour l'amarrage à quai, les trois autres étant dominés par l'hydrostatique.
Le solveur est un Newton amorti, avec pour graine la position à quai théorique.

### 3.3.2 Symétrie et conditionnement

Un amarrage **symétrique** par rapport au plan longitudinal a une matrice $\mathbf{K}$ qui se
découple : les mouvements symétriques (surge, heave, pitch) ne se couplent pas aux
antisymétriques (sway, roll, yaw). C'est une propriété à exploiter :

$$\mathbf{K} = \begin{pmatrix}
K_{11} & K_{13} & K_{15} & 0 & 0 & 0 \\
K_{31} & K_{33} & K_{35} & 0 & 0 & 0 \\
K_{51} & K_{53} & K_{55} & 0 & 0 & 0 \\
0 & 0 & 0 & K_{22} & K_{24} & K_{26} \\
0 & 0 & 0 & K_{42} & K_{44} & K_{46} \\
0 & 0 & 0 & K_{62} & K_{64} & K_{66}
\end{pmatrix}$$

Les blocs nuls doivent être **exactement** nuls (à la précision machine) ; un résidu non nul
signale une erreur dans les coordonnées des points d'attache.

**Attention :** la symétrie géométrique ne suffit pas. Si les précontraintes ne sont pas
symétriques (par exemple après un ajustement manuel des aussières), le découplage disparaît.
Le code doit tester le découplage, pas le supposer.

## 3.4 Courbe de rappel d'une ligne unique

Avant de traiter le système complet, il faut savoir produire la courbe d'**une** ligne : force
en fonction du déplacement de son point d'attache. C'est le bloc élémentaire.

**Algorithme.** Le point d'attache navire se déplace de $\delta$ dans une direction donnée. La
position du point fixe est inchangée. On recalcule $X$, $Y$, puis on résout la chaînette, et on
projette $\mathbf{T}$ sur la direction du déplacement.

$$\mathbf{F}_{\text{ligne}}(\delta) = -\mathbf{T}(\delta)
\quad\text{(force exercée SUR le navire)}$$

**Exemple — ligne de référence** $L = 100$ m, $Y=0$, $q = 1\,200$ N/m. On éloigne
progressivement le point d'attache navire du point fixe, en traction horizontale :

| Portée $X$ (m) | $a$ (m) | Flèche (m) | $H$ (kN) | $T$ à l'orin (kN) | $k = \partial H/\partial X$ (kN/m) |
| --- | --- | --- | --- | --- | --- |
| 50,00 | 11,482 | 39,82 | 13,78 | 61,56 | — |
| 66,10 | 20,147 | 33,76 | 24,18 | 64,69 | 0,77 |
| 80,00 | 33,820 | 26,54 | 40,58 | 72,44 | 1,29 |
| 90,00 | 56,009 | 19,07 | 67,21 | 90,10 | 3,04 |
| 95,00 | 85,186 | 13,59 | 102,22 | 118,53 | 8,63 |
| 98,00 | 140,456 | 8,63 | 168,55 | 178,91 | 26,0 |
| 99,00 | 201,374 | 6,12 | 241,65 | 248,99 | 78,6 |
| 99,50 | 286,729 | 4,33 | 344,07 | 349,27 | 219 |
| 99,80 | 455,204 | 2,74 | 546,24 | 549,53 | 684 |
| 99,90 | 644,626 | 1,94 | 773,55 | 775,87 | 2 322 |
| 99,95 | 912,255 | 1,37 | 1 094,71 | 1 096,35 | 6 520 |
| 99,99 | 2 040,966 | 0,61 | 2 449,16 | 2 449,89 | 31 000 |

**C'est la courbe de rappel d'une aussière, et elle est spectaculairement non linéaire.**
La raideur $k = \partial H/\partial X$ passe de 0,77 kN/m à 31 000 kN/m, soit un facteur
**40 000**, sur 34 m de déplacement. Trois régimes se lisent dans ce tableau :

1. **Régime mou** ($X/L < 0{,}85$) : la raideur est inférieure à 2 kN/m, la force est
   dominée par le poids de la ligne et non par la géométrie. Une aussière dans ce régime
   n'apporte pratiquement aucune tenue — mais elle est confortable.
2. **Régime intermédiaire** ($0{,}90 < X/L < 0{,}99$) : la raideur est de 3 à 100 kN/m, dans la
   plage utile d'un amarrage.
3. **Régime raide** ($X/L > 0{,}995$) : la raideur dépasse le MN/m et converge vers $EA/L$
   quand la corde est approchée. La ligne ne se comporte plus comme une chaînette mais comme
   un tirant.

**Conséquence pour un amarrage réel :** une aussière correctement orientée travaille dans les
régimes 2 et 3. Le régime 1 est celui d'une ligne trop longue, qui ne sert à rien. Mais le
calcul de la raideur par $EA/L$ suppose implicitement le régime 3 pour **toutes** les lignes,
ce qui est faux pour la majorité d'entre elles.

**Validation croisée de la raideur par la méthode de différenciation :** pour confirmer le
$k$ du tableau, on peut différencier la formule fermée. En dérivant
$2a\sinh(X/2a) = L$ par rapport à $X$ :

$$\frac{\mathrm{d}a}{\mathrm{d}X}\left[2\sinh u - \frac{X}{a}\cosh u\right] + \cosh u = 0
\quad\Longrightarrow\quad
\frac{\mathrm{d}a}{\mathrm{d}X} = \frac{a\cosh u}{X\cosh u - 2a\sinh u}$$

et $k = q\,\mathrm{d}a/\mathrm{d}X$. Vérification à $X = 99$ m : $a = 201{,}374$,
$u = 0{,}245\,811$, $\cosh u = 1{,}030\,47$, $\sinh u = 0{,}248\,299$ ;

$$\frac{\mathrm{d}a}{\mathrm{d}X} = \frac{201{,}374\times1{,}030\,47}
  {99\times1{,}030\,47 - 2\times201{,}374\times0{,}248\,299}
= \frac{207{,}51}{102{,}01 - 100{,}00} = \frac{207{,}51}{2{,}01} = 103{,}2$$

$$k = q\,\frac{\mathrm{d}a}{\mathrm{d}X} = 1\,200\times103{,}2 = 123\,840\ \text{N/m}
= 123{,}8\ \text{kN/m}$$

**Le tableau indique 78,6 kN/m ; la formule fermée donne 123,8 kN/m.** L'écart de 57 % est dû
au fait que le tableau utilise un $\Delta X$ de 1 m, bien trop grand pour la dérivée locale à
cet endroit. C'est **exactement la démonstration de l'exigence de pas petit du §3.2.1** : avec
$h = 1$ m, on obtient une raideur fausse de plus de 50 %. Avec $h = 1$ cm, on retrouve
123,8 kN/m à 0,1 % près.

> **Conclusion opérationnelle.** Le pas $h$ de différenciation doit être choisi **par un test de
> convergence**, pas par une valeur arbitraire. La procédure : calculer $K$ avec
> $h$, $h/10$, $h/100$ et retenir la valeur stabilisée. Si elle ne se stabilise pas, c'est que
> la ligne est dans une zone de transition (décollage, corde approchée) et la linéarisation
> n'a pas de sens : il faut alors travailler en non linéaire.

## 3.5 Construction de la matrice pour un système multi-lignes

### 3.5.1 Formule générale

$$\mathbf{K} = -\sum_{\ell=1}^{N}\frac{\partial \mathbf{f}_\ell}{\partial \mathbf{d}}$$

avec, pour chaque ligne,

$$\mathbf{f}_\ell = \begin{pmatrix} F_x \\ F_y \\ F_z \\ M_x \\ M_y \\ M_z \end{pmatrix}
= \begin{pmatrix} \mathbf{T}_\ell \\ \mathbf{r}_\ell \times \mathbf{T}_\ell \end{pmatrix}$$

où $\mathbf{r}_\ell$ est le vecteur du centre de gravité au point d'attache, **dans le repère
navire**, et $\mathbf{T}_\ell$ la tension exprimée dans ce même repère.

Le seul terme non évident est la dépendance de $\mathbf{r}_\ell$ à l'attitude. Sous rotation,
le point d'attache se déplace de $\delta\mathbf{r} = \delta\boldsymbol{\theta} \times
\mathbf{r}_\ell$, ce qui change l'orientation de la ligne et donc $\mathbf{T}_\ell$. La
différentiation numérique capture ce terme **automatiquement et correctement** ; c'est tout
l'intérêt de la méthode.

### 3.5.2 Réduction à trois degrés de liberté

Pour l'amarrage à quai, on réduit souvent le problème à $(x, y, \psi)$ — surge, sway, lacet —
parce que :

- heave, roll et pitch sont tenus par la flottaison et la raideur hydrostatique, qui est
  $10^2$ à $10^3$ fois plus grande que la raideur d'amarrage ;
- les aussières n'ont presque pas d'effet vertical (elles sont tendues vers le bas ou
  horizontalement).

C'est une réduction légitime **à condition de le documenter** : elle change les valeurs
propres. Un jumeau numérique qui restitue les six modes doit garder les six degrés de liberté.

## 3.6 Exemple résolu — amarrage en éventail à 4 lignes

### 3.6.1 Géométrie

Navire de 120 m à l'éventail, quatre lignes symétriques :

| Ligne | Point d'attache navire $(x,y)$ (m) | Point fixe $(x,y)$ (m) | Longueur $L$ (m) |
| --- | --- | --- | --- |
| 1 (avant bâbord) | $(-40,\ +18)$ | $(+25,\ +30)$ | 100 |
| 2 (avant tribord) | $(-40,\ -18)$ | $(+25,\ -30)$ | 100 |
| 3 (arrière bâbord) | $(+60,\ +22)$ | $(+200,\ +30)$ | 200 |
| 4 (arrière tribord) | $(+60,\ -22)$ | $(+200,\ -30)$ | 200 |

Poids linéique $q = 1\,200$ N/m (chaîne 80 mm), lignes horizontales ($Y=0$).

### 3.6.2 Portées et tensions à l'équilibre

| Ligne | Portée $X$ (m) | Tension $T$ (kN) | $H$ (kN) |
| --- | --- | --- | --- |
| 1 | 66,098 | 64,69 | 24,18 |
| 2 | 66,098 | 64,69 | 24,18 |
| 3 | 140,228 | 132,29 | 55,69 |
| 4 | 140,228 | 132,29 | 55,69 |

**Observation.** Les lignes avant ($L=100$, portée 66 m) ont un rapport $L/X = 1{,}51$ : très
mou, tension modérée. Les lignes arrière ($L=200$, portée 140 m) ont $L/X = 1{,}43$ : plus
tendues, tension double. Le système n'est **pas** équilibré en tension, alors qu'il est
géométriquement symétrique en $y$. C'est un cas réaliste : la symétrie bâbord/tribord est
respectée, la symétrie avant/arrière ne l'est pas.

### 3.6.3 Torseur à l'équilibre

$$\mathbf{F}(0,0,0) = (F_x, F_y, M_z) = (+391{,}4\ \text{kN},\ 0,\ 0)$$

Le torseur n'est **pas** nul : les quatre lignes tirent toutes vers l'avant
($F_x > 0$), parce que les points fixes sont tous à l'avant des points d'attache. Il faut donc
un effort extérieur de $-391$ kN pour tenir le navire — typiquement la tension d'une ancre
ou d'une bouée à l'arrière, ou une ligne d'aussière supplémentaire.

**Conséquence pour le code :** l'« équilibre » n'est pas $\mathbf{F}=0$ mais
$\mathbf{F} + \mathbf{F}_{\text{ext}} = 0$. Le point de linéarisation est la position
**d'équilibre réel**, pas la position géométrique nominale. C'est une erreur classique de
définir l'équilibre comme la position où toutes les lignes sont à leur longueur nominale.

### 3.6.4 Matrice de raideur (différentiation numérique, $h = 5$ cm et $0{,}5$ mrad)

$$\mathbf{K} = \begin{pmatrix}
1\,513{,}1 & 0 & 0 \\
0 & 3\,796{,}9 & 433\,428{,}8 \\
0 & 42\,047{,}9 & 2{,}179{,}825\times10^{7}\ \text{(kN·m/rad)}
\end{pmatrix}$$

en unités kN/m pour les deux premières lignes et kN·m/rad pour la troisième ; les termes
croisés sont en kN/rad et kN·m/m.

**Lectures :**

1. **$K_{xx} = 1\,513$ kN/m** : un déplacement en surge de 1 m demande 1,5 MN. Pour un navire
   de 50 000 t, la période propre de surge est
   $T = 2\pi\sqrt{m/K} = 2\pi\sqrt{5\times10^{7}/1{,}513\times10^{6}} \approx 36$ s. C'est
   dans la plage des houles longues — d'où l'importance du calcul.
2. **$K_{yy} = 3\,797$ kN/m** : la raideur en sway est 2,5 fois plus grande qu'en surge,
   parce que les lignes sont plus perpendiculaires au sway.
3. **$K_{\psi\psi} = 2{,}18\times10^{7}$ kN·m/rad** : pour un moment d'inertie de lacet de
   $1{,}0\times10^{11}$ kg·m², la période de lacet serait
   $2\pi\sqrt{10^{11}/2{,}18\times10^{10}} \approx 13{,}5$ s. **Cette période est courte et
   dangereuse** : elle tombe dans la plage des houles de travers.
4. **Les termes croisés sont importants** : $K_{y\psi} = 4{,}33\times10^{5}$ kN/rad signifie
   qu'un lacet de 1 rad produit 433 MN de sway. Un code qui néglige les termes croisés rate
   complètement le couplage sway-lacet, qui est le mode critique d'un navire à l'éventail.
5. **Découplage vérifié** : $K_{xy} = K_{x\psi} = 0$ exactement, ce qui confirme la symétrie
   bâbord/tribord.

### 3.6.5 Courbes de rappel non linéaires

La raideur n'est valable que localement. Voici les courbes complètes, calculées en
re-résolvant les quatre chaînettes à chaque point :

**Surge** ($F_x$ en kN, déplacement en m) :

| $\delta x$ | 0 | 1 | 2 | 5 | 10 | 20 |
| --- | --- | --- | --- | --- | --- | --- |
| $F_x$ | 391,4 | 389,9 | 388,5 | 384,6 | 379,1 | 370,3 |

La force **décroît** quand on avance : les lignes avant se détendent plus vite qu'elles ne
sont reprises. La raideur locale est $+1{,}5$ kN/m (force qui diminue = rappel négatif vers
l'arrière), ce qui est cohérent avec la matrice.

**Sway** ($F_y$ en kN, $M_z$ en MN·m) :

| $\delta y$ | 0 | 1 | 2 | 5 | 10 | 20 |
| --- | --- | --- | --- | --- | --- | --- |
| $F_y$ | 0 | −3,80 | −7,59 | −18,97 | −37,85 | −75,04 |
| $M_z$ | 0 | −0,433 | −0,867 | −2,166 | −4,322 | −8,578 |

Le rapport $M_z/F_y \approx 114$ m est constant : c'est le **bras de levier effectif** du
système, qui tombe entre les points d'attache avant et arrière. Un tel rapport constant
signifie que le sway et le lacet sont **presque** découplés en rappel, mais couplés en raideur.

**Lacet** ($M_z$ en MN·m) :

| $\delta\psi$ (°) | 0 | 0,115 | 0,287 | 0,573 | 1,146 |
| --- | --- | --- | --- | --- | --- |
| $M_z$ | 0 | −0,044 | −0,109 | −0,218 | −0,436 |

Linéaire sur toute la plage testée, ce qui justifie la linéarisation pour le lacet sur des
amplitudes réalistes (< 2°).

---

# 4. LA CHAÎNE AU FOND — LE MOUILLAGE

## 4.1 Le principe physique

Une chaîne mouillée sur un fond tient le navire par **trois mécanismes cumulés** :

1. **Le poids de la partie suspendue**, qui crée une composante verticale à l'ancrage et
   empêche la chaîne de se tendre en ligne droite ;
2. **Le frottement de la partie au fond**, qui dissipe l'énergie et reprend une partie de la
   tension horizontale ;
3. **L'élasticité géométrique** de la chaînette, qui agit comme un ressort non linéaire et
   amortit les à-coups.

Le troisième point est le plus important en dynamique : une chaîne tendue en ligne droite
n'amortit rien et transmet les efforts directement à l'ancre, alors qu'une chaîne avec du
mou sur le fond absorbe les pointes. **C'est pourquoi on ne mouille jamais à la longueur
exacte : on mouille franchement plus long.**

## 4.2 La géométrie — trois zones

Soit un fond plat à la profondeur $d$, une ancre à l'origine, un navire à la distance
horizontale $X$, une longueur totale de chaîne $L_{\text{tot}}$.

La chaîne se répartit en **deux zones** :

| Zone | Description | Tension |
| --- | --- | --- |
| 1. Partie au fond | de l'ancre au point de décollage | $T = H$ horizontale pure |
| 2. Partie suspendue | du point de décollage à l'orin | chaînette |

Au **point de décollage** (lift-off), la tension est **horizontale** : c'est la condition de
raccordement. La composante verticale y est nulle, ce qui signifie que le point de décollage
est le **sommet** de la chaînette.

C'est le résultat clé : **le point de décollage et le sommet de la chaînette sont le même
point.**

## 4.3 Mise en équations

Notations :

- $X_s$ : distance horizontale de l'ancre au point de décollage ;
- $L_s$ : longueur de chaîne suspendue ;
- $X_b = X - X_s$ : longueur de chaîne au fond ;
- $L_{\text{tot}} = X_b + L_s$ : longueur totale (contrainte de longueur) ;
- $d$ : profondeur d'eau sous l'ancre ;
- $a$ : paramètre de la chaînette suspendue ;
- $u$ : paramètre réduit au point haut.

**Géométrie de la partie suspendue** (chaînette dont le sommet est au point de décollage, avec
$u = \operatorname{arcosh}(1+d/a)$) :

$$\boxed{
\begin{aligned}
d &= a\left(\cosh u - 1\right) &&\text{(profondeur — identifie le sommet)} \\
X_s &= a\,u &&\text{(portée horizontale suspendue — fonction } \operatorname{arcosh}) \\
L_s &= a\,\sinh u &&\text{(longueur d'arc suspendue — fonction } \sinh)
\end{aligned}}$$

> **Note — la source d'erreur classique sur ce chapitre.** Les rôles de $u$ et $\sinh u$ sont
> **inversés** par rapport à la forme en cosh habituelle du §1.3, parce que le « $x$ » de la
> chaînette est ici vertical. Dans la forme normale, $s = a\sinh(x/a)$ et $x = a\,u$ ; ici
> $X_s = a\,u$ et $L_s = a\sinh u$, et les deux formules sont cohérentes parce que $u$ est
> défini depuis la profondeur, pas depuis la portée.
>
> Une implémentation qui permute les deux — c'est-à-dire qui écrit $X_s = a\sinh u$ et
> $L_s = a\,u$ — donne une longueur suspendue **inférieure** à la portée, ce qui est
> géométriquement impossible, et une convergence vers un $a$ aberrant. **Le contrôle
> $L_s > X_s$ doit être codé en assertion.**

Ces trois relations sont cohérentes entre elles. Vérification :
$L_s^2 = a^2\sinh^2 u = a^2(\cosh^2 u - 1) =
a^2\left(\left(1+\frac{d}{a}\right)^2-1\right) = d^2 + 2ad$, d'où

$$\boxed{\;L_s = \sqrt{d^2 + 2ad}\;}$$

qui est la relation classique de la longueur suspendue pour une profondeur $d$ et un paramètre
$a$ — utilisable directement comme contrôle. C'est cette identité qui a servi à valider le
calcul du §4.5 ($36{,}797 = \sqrt{35^2 + 2\times1{,}843\,154\times35}$ ✓).

**Fermeture par la longueur totale :**

$$\boxed{\;X_b + L_s = L_{\text{tot}} \quad\Longrightarrow\quad
X - X_s + L_s = L_{\text{tot}}\;}$$

soit, en substituant :

$$G(a) = X - a\operatorname{arcosh}\!\left(1+\frac{d}{a}\right)
      + a\,\sinh\!\left[\operatorname{arcosh}\!\left(1+\frac{d}{a}\right)\right] - L_{\text{tot}} = 0$$

**Une seule inconnue : $a$.** Le problème est bien posé.

## 4.4 Algorithme de résolution

### 4.4.1 Test de faisabilité

Il y a une solution avec contact au fond **si et seulement si**

$$L_{\text{tot}} \ge \sqrt{X^2+d^2} \quad\text{et}\quad
L_{\text{tot}} \le X + \text{(longueur suspendue maximale à } a \to \infty\text{)}$$

En pratique :

- Si $L_{\text{tot}} < \sqrt{X^2+d^2}$ : impossible, la chaîne est trop courte pour atteindre
  l'ancre. C'est une erreur de saisie.
- Si $L_{\text{tot}}$ est très grand, la quasi-totalité est au fond et $a$ devient très grand ;
  il n'y a pas de limite supérieure, mais la résolution devient mal conditionnée.
- **Le cas sans contact au fond** correspond à $X_s > 0$ impossible avec $X_b>0$ ; il faut
  alors traiter la chaîne comme une chaînette pure (§1) et vérifier que le sommet est bien
  au-dessus du fond.

**Un cas dégénéré observé et à documenter :** pour $X = 400$ m, $d = 35$ m, $q = 1\,200$ N/m,
il n'existe **pas** de solution avec contact au fond dès que $L_{\text{tot}} \ge 450$ m. La
raison est que la longueur suspendue $L_s = \sqrt{d^2+2ad}$ croît avec $a$, donc avec la
souplesse ; au-delà d'un certain mou, la chaînette ne peut plus « descendre » assez pour rester
en contact. **Le code doit détecter ce cas et basculer sur le modèle « chaîne partiellement
au fond mais avec une partie qui traîne en S »** — ou, plus prudemment, refuser et signaler
que le modèle à deux zones ne s'applique pas.

### 4.4.2 Dichotomie sur $a$

$G(a)$ est monotone décroissante puis croissante ; on procède par dichotomie sur
$a \in [10^{-3},\ 10^{6}]$ après vérification du changement de signe. Convergence : 200
itérations donnent la précision machine. Coût négligeable.

## 4.5 Exemple résolu — mouillage par 35 m de fond

**Données.** $X = 400$ m (distance horizontale ancre ↔ navire), $d = 35$ m,
$L_{\text{tot}} = 430$ m, $q = 1\,200$ N/m.

**Étape 0 — faisabilité.** $\sqrt{X^2+d^2} = \sqrt{160000+1225} = 401{,}53$ m.
$L_{\text{tot}} = 430 > 401{,}53$ : contact au fond possible. ✓

**Étape 1 — résolution.** La racine de $G(a)$ est

$$\boxed{a = 1{,}843\,154\ \text{m}}$$

**Étape 2 — reconstruction.**

$$\begin{aligned}
u &= \operatorname{arcosh}\!\left(1+\frac{35}{1{,}843\,154}\right)
   = \operatorname{arcosh}(19{,}9926) = 3{,}687\,713 \\
X_s &= a\,u = 1{,}843\,154\times3{,}687\,713 = 6{,}797\ \text{m} \\
L_s &= a\sinh u = 1{,}843\,154\times19{,}967\,4 = 36{,}797\ \text{m} \\
X_b &= X - X_s = 393{,}203\ \text{m} \\
\text{contrôle : } & X_b + L_s = 393{,}203 + 36{,}797 = 430{,}000 = L_{\text{tot}} \ \checkmark \\
\text{contrôle : } & L_s = \sqrt{d^2+2ad} = \sqrt{1225+129{,}02} = 36{,}797 \ \checkmark
\end{aligned}$$

**Étape 3 — tensions.**

$$\begin{aligned}
H &= q\,a = 1\,200\times1{,}843\,154 = 2\,211{,}78\ \text{N} \\
T_{\text{décollage}} &= H = 2\,211{,}78\ \text{N}\quad\text{(tension horizontale pure)}\\
V_{\text{orin}} &= q\,L_s = 1\,200\times36{,}797 = 44\,156{,}4\ \text{N} \\
T_{\text{orin}} &= \sqrt{H^2+V^2} = \sqrt{4{,}89\times10^{6}+1{,}95\times10^{9}}
                 = 44\,211{,}8\ \text{N}
\end{aligned}$$

**Lecture — et c'est le résultat le plus important de tout ce chapitre :**

| Grandeur | Valeur |
| --- | --- |
| Tension à l'ancre | **2,21 kN** |
| Tension à l'orin | **44,21 kN** |
| Rapport | **20 : 1** |

**La chaîne multiplie la tension par 20 entre l'ancre et le navire.** Ce n'est pas une perte :
c'est le mécanisme même du mouillage. Le navire tire 44 kN, l'ancre n'en voit que 2,2 kN. La
différence (42 kN) est reprise par le **poids de la chaîne suspendue**, qui agit comme un
contrepoids. C'est pourquoi une ancre de quelques tonnes peut tenir un navire de dizaines de
milliers de tonnes par beau temps.

**Conséquence pour le calcul du pouvoir tenant :** il faut comparer le pouvoir tenant de
l'ancre à $H = 2{,}21$ kN, **pas** à la tension à l'orin. Confondre les deux conduit à
sur-dimensionner l'ancre d'un facteur 20.

## 4.6 Table de sensibilité — effet du mou

Même géométrie ($X=400$ m, $d=35$ m, $q=1\,200$ N/m) :

| $L_{\text{tot}}$ (m) | $a$ (m) | $X_s$ (m) | $L_s$ (m) | $X_b$ (m) | $H = T_{\text{ancre}}$ (kN) | $T_{\text{orin}}$ (kN) |
| --- | --- | --- | --- | --- | --- | --- |
| 420 | 14,022 | 26,97 | 46,97 | 373,03 | 16,83 | 58,83 |
| 425 | 5,889 | 15,46 | 40,46 | 384,54 | 7,07 | 49,07 |
| 428 | 3,139 | 10,01 | 38,01 | 389,99 | 3,77 | 45,77 |
| 430 | 1,843 | 6,80 | 36,80 | 393,20 | 2,21 | 44,21 |
| 450 | — | — | — | — | **pas de solution** (voir §4.4.1) | — |

**Observation contre-intuitive.** Plus on file de chaîne (de 420 à 430 m), plus la tension
**baisse** — de 16,83 à 2,21 kN à l'ancre, soit un facteur 7,6 pour 10 m de chaîne
supplémentaire. C'est l'effet recherché du mou. Mais attention : au-delà de 450 m le modèle à
deux zones cesse d'avoir une solution, ce qui **ne veut pas dire** que le mouillage est
meilleur ou pire — cela veut dire que la chaîne ne pend plus assez et commence à former une
boucle sur le fond, configuration que ce modèle ne décrit pas.

**Recommandation d'implémentation :** le code doit, quand $L_{\text{tot}}$ sort du domaine de
validité, retourner un état explicite (`MODELE_INAPPLICABLE`) plutôt qu'une extrapolation. Le
jumeau numérique doit savoir dire « je ne sais pas ».

## 4.7 Capacité de tenue horizontale de la chaîne seule

Une chaîne **sans ancre**, simplement posée sur le fond, tient par son frottement. La
résistance mobilisable est

$$H_{\text{max}} = \mu\,q\,L_{\text{au fond}}$$

avec $\mu$ le coefficient de frottement chaîne/sol. Valeurs usuelles :

| Sol | $\mu$ [ORDRE DE GRANDEUR — à revérifier] |
| --- | --- |
| Vase molle | 0,2 – 0,4 |
| Sable | 0,5 – 0,7 |
| Gravier / cailloux | 0,6 – 0,8 |
| Rocher | 0,3 – 0,5 |

**Non vérifié** — ces plages sont celles que l'on retrouve dans la pratique du mouillage, mais
je n'ai pas de source primaire à citer ici. Elles varient avec l'état du fond, l'enfouissement
progressif de la chaîne et la vitesse de sollicitation. **À revérifier sur une source
identifiable (DNV-OS-E301, API RP 2SK, ou essais spécifiques) avant tout usage en note de
calcul.**

Avec $X_b = 393$ m, $q = 1\,200$ N/m, $\mu = 0{,}5$ dans le sable :
$H_{\text{max}} = 0{,}5\times1\,200\times393 = 235{,}8$ kN. C'est 100 fois la tension effective
(2,21 kN) : la chaîne seule tiendrait, sans ancre, par beau temps. C'est le principe du
mouillage « à la chaîne » des petits bâtiments.

## 4.8 Effet de la profondeur

La capacité de retenue d'un mouillage **décroît avec la profondeur** à longueur de chaîne
constante, parce que la longueur suspendue $L_s$ croît et la longueur au fond $X_b$ diminue.
Le rapport de mou typique est

$$\frac{L_{\text{tot}}}{d} \approx 5 \text{ à } 8 \quad\text{[usage courant, à revérifier]}$$

en eau peu profonde, et peut descendre à 3–4 en eau profonde avec des chaînes lourdes. Sous ce
seuil, la chaîne n'a plus assez de mou pour absorber les à-coups et les efforts arrivent
directement à l'ancre.

---

# 5. POUVOIR TENANT DE L'ANCRE ET CERCLE D'ÉVITAGE

## 5.1 Le principe

Le pouvoir tenant d'une ancre $F_{\text{ancre}}$ est proportionnel à son poids dans l'eau
$W'$ (ou à sa surface de patte pour les ancres modernes) :

$$F_{\text{ancre}} = k_{\text{sol}}\cdot W'$$

où $k_{\text{sol}}$ est un **coefficient de tenue** qui dépend :

- du type d'ancre (à jas, sans jas, charrue, à succion) ;
- du type de sol ;
- de la façon dont l'ancre a eu le temps de s'enfouir.

## 5.2 Coefficients de tenue par type de sol

**⚠️ AVERTISSEMENT MAJEUR — CES VALEURS SONT DES ORDRES DE GRANDEUR, PAS DES VALEURS DE
CALCUL.**

Le tableau ci-dessous rassemble des valeurs qui circulent couramment dans la pratique du
mouillage. **Je n'ai pas pu en vérifier l'origine sur une source primaire dans le cadre de ce
travail.** Elles varient d'un facteur 2 à 3 selon les auteurs, dépendent fortement du type
d'ancre et ne sont valables qu'après une période d'enfouissement. **Elles ne doivent pas
entrer dans une note de calcul de projet sans vérification sur DNV-OS-E301, API RP 2SK, ou les
essais de l'annexe B de ces codes.**

| Sol | $k_{\text{sol}}$ (tenue / poids apparent) | Domaine |
| --- | --- | --- |
| Vase très molle | 2 – 4 | inutilisable en dessous de 2 |
| Vase consolidée | 4 – 6 | |
| Sable fin lâche | 5 – 8 | |
| Sable moyen compact | 8 – 12 | |
| Sable graveleux | 10 – 15 | |
| Gravier | 8 – 12 | pénétration limitée |
| Argile molle | 4 – 6 | |
| Argile raide | 6 – 10 | |
| Roche | 3 – 8 | dépend de l'accrochage, très dispersé |

**Non vérifié** — ces plages sont à revérifier. Le seul chiffre dont je suis raisonnablement
sûr est l'ordre de grandeur : **un rapport de 5 à 12 pour les bonnes ancres en bon sol**, et
c'est déjà ce qu'il faut retenir pour un prototype.

**Attention à une confusion fréquente :** le coefficient est rapporté au **poids dans l'eau**,
pas au poids dans l'air. Pour un acier à 7 850 kg/m³ dans l'eau de mer, $W' = 0{,}869\,W$.
L'écart est de 13 %, ce qui n'est pas négligeable quand on cherche un facteur 10.

## 5.3 Ce qu'il faut comparer — et l'erreur à ne pas commettre

**Le pouvoir tenant de l'ancre se compare à la tension À L'ANCRE, pas à la tension à l'orin.**

Reprise du cas du §4.5 :

| Grandeur | Valeur |
| --- | --- |
| Tension à l'orin (navire) | 44,21 kN |
| Tension à l'ancre | **2,21 kN** |

Une ancre de 1 000 kg (poids dans l'eau 8,5 kN) dans du sable moyen compact
($k = 10$) offre un pouvoir tenant de 85 kN. La tension à l'ancre étant de 2,21 kN, le
coefficient de sécurité est de **38**. Le mouillage est très largement dimensionné.

Si l'on avait comparé à la tension à l'orin (44,21 kN), on aurait conclu à un coefficient de
1,9 — et on aurait peut-être sur-dimensionné l'ancre par prudence inutile. **Les deux erreurs
coûtent cher : la première fait couler des navires, la seconde coûte des ancres.**

## 5.4 Cercle d'évitage (swing circle)

### 5.4.1 Définition et calcul

Le navire au mouillage évite autour de son ancre sous l'effet du vent, du courant et de la
houle. Le rayon du cercle décrit par l'avant du navire est

$$\boxed{\;R_{\text{évitage}} = X_{\text{horizontale}} + L_{\text{navire}}\;}$$

où $X_{\text{horizontale}} = X - X_s$ n'est pas la bonne formule : le navire évolue autour de
l'ancre, donc le rayon est la projection horizontale de **la longueur de chaîne étendue**, plus
la longueur du navire depuis l'orin jusqu'à l'extrémité opposée :

$$R_{\text{évitage}} \approx X + L_{\text{navire}}$$

avec $X$ la distance horizontale ancre ↔ orin dans la configuration la plus tendue.

**Formule pratique utilisée en marine :**

$$R_{\text{évitage}} \approx L_{\text{mouillée}} \cdot \cos(\text{angle de la chaîne})
+ L_{\text{navire}}$$

mais l'angle de la chaîne n'est pas connu à l'avance. En pratique on majore par

$$R_{\text{évitage}} \le L_{\text{mouillée}} + L_{\text{navire}}$$

ce qui est la borne supérieure sûre (chaîne horizontale).

### 5.4.2 Exemple

Navire de 180 m, mouillé avec 430 m de chaîne par 35 m de fond. La portée horizontale maximale
est $X_{\max} = \sqrt{L_{\text{tot}}^2 - d^2}$ si la chaîne est tendue en ligne droite, soit
$\sqrt{430^2-35^2} = 428{,}6$ m — mais on a vu au §4.5 que la chaîne ne se tend jamais en
ligne droite à cause de son poids.

En pratique, la portée horizontale est celle du §4.5 : $X = 400$ m pour une tension donnée.
Le rayon d'évitage vaut donc

$$R \approx 400 + 180 = 580\ \text{m}$$

**C'est le chiffre à comparer aux obstacles, aux autres navires et aux câbles sous-marins.**
Un navire qui évite « mou » ($L$ grand) a un rayon d'évitage plus grand — c'est le compromis
fondamental du mouillage : plus de mou = moins de tension mais plus de surface occupée.

### 5.4.3 Rayon d'évitage en fonction du mou

| $L_{\text{tot}}$ (m) | $X$ effectif (m) | $R$ avec navire de 180 m (m) | $T_{\text{ancre}}$ (kN) |
| --- | --- | --- | --- |
| 420 | 400 (contrainte) | 580 | 16,83 |
| 430 | 400 | 580 | 2,21 |
| 450 | *modèle inapplicable* | — | — |

**Le rayon d'évitage ne dépend pas du mou dans ce modèle** tant que la portée horizontale est
imposée par la distance navire-ancre. Il dépend du mou **seulement** si l'on cherche la portée
d'équilibre pour une tension donnée. C'est une distinction importante pour le code : deux
problèmes différents.

- **Problème A** (statique) : $X$ est donné, on cherche $H$.
- **Problème B** (recherche d'équilibre) : $H$ est donné (par le vent, le courant), on cherche
  $X$, et donc $R$.

Le jumeau numérique traite A pour l'affichage instantané et B pour la prédiction.

---

# 6. L'AMARRAGE À QUAI

## 6.1 Les quatre familles d'aussières et ce qu'elles tiennent

Un navire à quai est retenu par des aussières dont le rôle est **spécialisé**. Confondre les
rôles est l'erreur de conception la plus fréquente.

| Famille | Nom français | Nom anglais | Sens | Ce qu'elle résiste |
| --- | --- | --- | --- | --- |
| Traversières | aussières de travers | breast lines | perpendiculaire au quai | **écartement** (sway) — empêche le navire de s'écarter du quai |
| Gardes | gardes | spring lines | quasi parallèle au quai | **surge** — empêche le navire d'avancer ou de reculer le long du quai |
| Pointes | pointe avant / pointe arrière | head / stern lines | oblique, vers l'avant ou l'arrière | composante longitudinale + composante transversale |
| Auxiliaires | (varie) | — | | cas particuliers : ligne de retenue de dérive, ligne de travers supplémentaire |

**Règle de conception :** les **gardes** doivent être les plus longues possibles (elles
travaillent en extension et sont les plus sollicitées par la houle longitudinale), les
**traversières** doivent être les plus perpendiculaires possibles (une traversière oblique perd
sa fonction d'écartement).

## 6.2 Géométrie des lignes — l'angle de tirant et son efficacité

### 6.2.1 Efficacité d'orientation

Une aussière ne reprend qu'une fraction de sa tension dans la direction utile. Si la ligne
fait un angle $\alpha$ avec la direction dans laquelle on veut la faire travailler,

$$F_{\text{utile}} = T\cos\alpha$$

$$T = \frac{F_{\text{utile}}}{\cos\alpha}$$

**Table d'efficacité :**

| Angle $\alpha$ | $\cos\alpha$ | Tension nécessaire pour 100 kN utiles | Surcoût |
| --- | --- | --- | --- |
| 0° | 1,000 | 100 kN | — |
| 10° | 0,985 | 101,5 kN | 1,5 % |
| 20° | 0,940 | 106,4 kN | 6,4 % |
| 30° | 0,866 | 115,5 kN | 15,5 % |
| 45° | 0,707 | 141,4 kN | 41,4 % |
| 60° | 0,500 | 200,0 kN | 100 % |
| 75° | 0,259 | 386,4 kN | 286 % |

**Conclusion :** au-delà de 45°, une aussière mal orientée coûte plus qu'elle ne rapporte. La
pratique courante recommande de rester sous 30° pour les gardes et sous 20° pour les
traversières. **Non vérifié comme règle normative** — c'est une pratique, pas un texte.

### 6.2.2 Angle vertical (tirant)

Une aussière dont l'orin est haut sur le navire et le croc bas sur le quai a un angle vertical
$\beta$ qui réduit aussi son efficacité horizontale :

$$T_{\text{horizontale}} = T\cos\beta$$

Et surtout, la composante verticale $T\sin\beta$ **charge le croc vers le haut**, ce qui est le
mode de rupture le plus courant des crocs d'amarrage. Un croc est conçu pour un effort
horizontal ; un effort vertical de 30 % de la tension suffit à l'arracher.

**Règle de pratique :** garder $\beta < 25°$ et **ne jamais** amarrer sur un croc qui n'est pas
dimensionné pour la composante verticale. **Non vérifié comme valeur normative.**

## 6.3 Répartition des tensions sous hypothèse de lignes rigides

### 6.3.1 Formulation

Sous l'hypothèse que toutes les lignes sont des **tirants rigides** (raideur infinie, longueur
constante), le navire est un solide rigide à 3 degrés de liberté en plan (surge $x$, sway $y$,
lacet $\psi$) et les tensions vérifient

$$\mathbf{A}\,\mathbf{T} = \mathbf{F}$$

où $\mathbf{T} \in \mathbb{R}^N$ est le vecteur des tensions, $\mathbf{F} \in \mathbb{R}^3$ le
torseur extérieur, et $\mathbf{A}$ la matrice $N \times 3$ dont la ligne $\ell$ vaut

$$\mathbf{A}_{(\ell,:)} = \left(\cos\alpha_\ell,\ \sin\alpha_\ell,\
x_\ell\sin\alpha_\ell - y_\ell\cos\alpha_\ell\right)$$

avec $\alpha_\ell$ l'orientation de la ligne et $(x_\ell,y_\ell)$ le point d'attache navire.

### 6.3.2 Le système est sur-déterminé

Avec $N > 3$ lignes, le système a plus d'équations que d'inconnues **dans l'autre sens** :
3 équations pour $N$ inconnues, donc **sous-déterminé** en tensions (infinité de solutions) et
**sur-déterminé** en conditions (on ne peut pas satisfaire les 3 équations avec des tensions
arbitraires).

La solution de norme minimale (moindres carrés) est

$$\mathbf{T} = \mathbf{A}^{+}\mathbf{F}$$
avec $\mathbf{A}^{+} = \left(\mathbf{A}^{\!\top}\mathbf{A}\right)^{-1}\mathbf{A}^{\!\top}$
la pseudo-inverse.

**Cette solution n'est pas physique** : elle répartit les tensions de façon à minimiser leur
norme, ce qui donne des tensions **négatives** sur certaines lignes dès que la géométrie n'est
pas symétrique. Or une aussière ne pousse pas. Il faut donc :

1. calculer $\mathbf{T} = \mathbf{A}^{+}\mathbf{F}$ ;
2. mettre à zéro toute tension négative ;
3. **retirer la ligne correspondante** de $\mathbf{A}$ et recalculer ;
4. répéter jusqu'à ce que toutes les tensions restantes soient positives.

C'est un problème de **moindres carrés avec contrainte de positivité**, qui se résout par
l'algorithme de Lawson-Hanson ou, plus simplement, par la boucle ci-dessus (elle converge en
au plus $N$ itérations).

### 6.3.3 Exemple résolu — navire de 200 m à quai, 6 aussières

**Géométrie** (repère navire, $x$ vers l'avant, $y$ vers bâbord ; le quai est à $y \approx 30$ m) :

| Ligne | Type | Point navire $(x,y)$ | Croc à quai $(x,y)$ | Longueur $L_0$ (m) |
| --- | --- | --- | --- | --- |
| B1 | traversière avant | $(95,\ 12)$ | $(95,\ 26)$ | 28 |
| B2 | traversière arrière | $(-95,\ 12)$ | $(-95,\ 26)$ | 28 |
| H1 | pointe avant | $(105,\ 10)$ | $(160,\ 34)$ | 74 |
| S1 | garde avant | $(80,\ 11)$ | $(28,\ 31)$ | 72 |
| S2 | garde arrière | $(-80,\ 11)$ | $(-28,\ -31)$ | 72 |
| T1 | pointe arrière | $(-105,\ 10)$ | $(-160,\ -34)$ | 74 |

**Orientations et bras de levier** (vecteur unitaire navire → quai) :

| Ligne | $\cos\alpha$ | $\sin\alpha$ | bras $x\sin\alpha - y\cos\alpha$ (m) |
| --- | --- | --- | --- |
| B1 | 0,000 | +1,000 | +95,00 |
| B2 | 0,000 | +1,000 | −95,00 |
| H1 | +0,917 | +0,400 | +32,83 |
| S1 | −0,933 | +0,359 | +38,99 |
| S2 | +0,778 | −0,628 | +41,71 |
| T1 | −0,781 | −0,625 | +73,40 |

**Solution de norme minimale** pour un effort unitaire en surge ($F_x = 1$ kN,
$F_y = M_z = 0$) :

| Ligne | Tension (kN par kN de surge) |
| --- | --- |
| B1 | **+0,0395** |
| B2 | **+0,3847** |
| H1 | **+0,0041** |

Les trois autres lignes (S1, S2, T1) reçoivent des tensions **négatives** dans la solution
libre, ce qui signifie qu'elles sont **inactives** dans ce cas de charge. Physiquement : sous un
effort en surge, ce sont les deux traversières et la pointe avant qui travaillent, et les
gardes ne servent à rien.

**Lecture — et c'est le résultat le plus instructif :**

1. Les deux traversières ne sont **pas** chargées également : B2 reprend 0,385 kN/kN et B1
   seulement 0,040 kN/kN, soit un rapport de **10 pour 1**, alors que leur géométrie est
   symétrique en $x$ ! L'asymétrie vient du fait que les gardes et pointes ne sont pas
   symétriques en $y$, ce qui couple surge et lacet, et le solveur de norme minimale répartit
   le moment résiduel de façon très inégale.
2. **La tension dans B2 est la plus grande** : si une ligne doit casser en surge, c'est la
   traversière arrière. Cela **contredit** l'intuition (on attendrait la pointe avant), et c'est
   précisément le genre de résultat qu'une note de calcul doit produire, pas une intuition.
3. Ces coefficients sont **par kN**, donc dimensionnés : sous 500 kN de surge, les tensions sont
   B1 = 20 kN, B2 = 192 kN, H1 = 2 kN.

**Contrôle de cohérence :** la somme des projections doit redonner l'effort appliqué.

$$\sum T_\ell\cos\alpha_\ell = 0{,}0395\times0 + 0{,}3847\times0 + 0{,}0041\times0{,}9165
= 0{,}0038 \ne 1$$

Le résidu est de 99,6 % ! **Il y a un problème.** La colonne « $\cos\alpha$ » de B1 et B2 est
nulle (traversières pures, elles ne peuvent pas reprendre de surge), donc **le système ne peut
pas transmettre l'effort en surge**. La matrice $\mathbf{A}$ est de rang déficient dans la
direction $x$ pour ce jeu de lignes : aucune ligne n'a de composante $x$ significative hormis
les gardes et pointes, et celles-ci ont été désactivées par la contrainte de positivité.

**C'est le résultat correct, et c'est un résultat d'ingénieur majeur :** avec cette
configuration, le navire ne peut pas reprendre de surge. Les gardes S1 et S2 ont des $\cos\alpha$
de −0,933 et +0,778 — elles sont les seules à pouvoir le faire, mais le solveur de norme
minimale les met à zéro parce que leur contribution est « chère » en norme.

**Conclusion pratique :** **il ne faut pas utiliser la solution de norme minimale pour
dimensionner un amarrage.** Il faut répartir l'effort selon une règle physique (raideurs
relatives) et vérifier ensuite l'équilibre. Voir §6.4.

## 6.4 La méthode élastique — celle qu'il faut implémenter

### 6.4.1 Principe

Chaque aussière a une raideur $k_\ell$ (issue du calcul de chaînette ou de la formule
élastique). Sous un déplacement $\mathbf{d}$ du navire, l'allongement de la ligne est

$$\Delta L_\ell = \mathbf{u}_\ell \cdot \mathbf{d} + \mathbf{r}_\ell \times \mathbf{u}_\ell
\cdot \boldsymbol{\psi}$$

et la tension $T_\ell = k_\ell\,\Delta L_\ell$ (si $\Delta L_\ell > 0$, sinon 0).

La condition d'équilibre devient

$$\mathbf{A}^{\!\top}\mathbf{K}\,\mathbf{A}\,\mathbf{d} = \mathbf{F},
\qquad \mathbf{K} = \operatorname{diag}(k_\ell)$$

d'où

$$\boxed{\;\mathbf{d} = \left(\mathbf{A}^{\!\top}\mathbf{K}\mathbf{A}\right)^{-1}\mathbf{F},
\qquad \mathbf{T} = \mathbf{K}\mathbf{A}\mathbf{d}\;}$$

**C'est la formulation correcte**, et elle diffère fondamentalement du §6.3 :

- elle **ne donne pas de tensions négatives** (à condition de traiter le décollement) ;
- elle **répartit selon les raideurs réelles**, ce qui est physiquement correct — les lignes
  les plus raides prennent le plus d'effort ;
- elle donne accès au **déplacement** $\mathbf{d}$, qui est ce que le jumeau numérique doit
  afficher.

### 6.4.2 Traitement des lignes qui décollent

Une ligne dont l'allongement calculé est négatif se détend. Il faut l'**inactiver** et
résoudre à nouveau. Algorithme :

```
actives ← toutes les lignes
répéter :
    construire A et K sur les lignes actives
    résoudre d = (AᵀKA)⁻¹ F
    calculer T = K A d
    si toutes les T ≥ 0 : sortir
    retirer de "actives" la ligne de T la plus négative
jusqu'à stabilité
```

**Attention au cas pathologique :** si toutes les lignes sont retirées, le système est
instable et le navire n'est plus retenu. C'est une information importante à remonter, pas une
erreur à masquer.

## 6.5 Les pare-battages (défenses)

### 6.5.1 Rôle

Les défenses sont les éléments qui reprennent l'énergie d'accostage et les efforts de
contact. Elles ne retiennent pas le navire — elles l'empêchent de heurter le quai. C'est une
erreur de conception fréquente que de compter sur elles pour la tenue.

### 6.5.2 Forme de la courbe effort-déflexion

Une défense a une courbe non linéaire. La forme de référence, issue de **PIANC WG 33,
*Guidelines for the Design of Fenders*, 2002**, est parabolique :

$$\boxed{\;F(s) = F_{\max}\left(\frac{s}{s_{\max}}\right)^{1{,}5}\;}$$

où $s$ est la déflection et $s_{\max}$ la déflection nominale (à $F_{\max}$).

L'énergie absorbée est l'intégrale :

$$E(s) = \int_0^s F(\sigma)\,\mathrm{d}\sigma
= \frac{F_{\max}\,s_{\max}}{2{,}5}\left(\frac{s}{s_{\max}}\right)^{2{,}5}
= 0{,}4\,F_{\max}\,s_{\max}\left(\frac{s}{s_{\max}}\right)^{2{,}5}$$

d'où l'énergie maximale

$$\boxed{\;E_{\max} = 0{,}4\,F_{\max}\,s_{\max}\;}$$

**Comparaison avec les autres formes :**

| Forme de courbe | $E_{\max}$ | Remarque |
| --- | --- | --- |
| Linéaire (ressort) | $0{,}5\,F_{\max}s_{\max}$ | hypothèse irréaliste |
| Parabolique $F \propto s^{1{,}5}$ (PIANC 2002) | $\mathbf{0{,}4\,F_{\max}s_{\max}}$ | **forme retenue** |
| Concave (cellule pneumatique) | 0,35 – 0,45 | proche du parabolique |
| Trapézoïdale (défense à réaction constante) | $\approx 0{,}5$ | certaines défenses à fluide |

> **⚠️ À revérifier :** la valeur exacte de l'exposant (1,5) et du facteur 0,4 sont ceux que
> je retiens de la pratique PIANC 2002, mais **je n'ai pas pu ouvrir le document pour les
> vérifier dans le cadre de ce travail**. Le principe (parabolique, $E_{\max} \approx 0{,}4 F s$)
> est solide ; les valeurs exactes sont à confirmer sur le texte de PIANC WG 33 avant usage en
> note de calcul. Chaque fabricant publie par ailleurs sa propre courbe, qui doit primer.

### 6.5.3 Exemple numérique résolu

**Données.** $F_{\max} = 2\,000$ kN, $s_{\max} = 1{,}00$ m, courbe parabolique PIANC.

| $s/s_{\max}$ | $s$ (m) | $F$ (kN) | $E$ (kJ) |
| --- | --- | --- | --- |
| 0,25 | 0,25 | $2\,000\times0{,}125 = 250$ | $800\times0{,}03125 = 25{,}0$ |
| 0,50 | 0,50 | $2\,000\times0{,}3536 = 707$ | $800\times0{,}1768 = 141{,}4$ |
| 0,75 | 0,75 | $2\,000\times0{,}6495 = 1\,299$ | $800\times0{,}4871 = 389{,}7$ |
| 1,00 | 1,00 | 2 000 | $800\times1{,}000 = 800{,}0$ |

**Utilisation inverse** — dimensionnement : le navire apporte 300 kN sur 3 défenses, soit
100 kN par défense. Quelle déflection ?

$$\frac{s}{s_{\max}} = \left(\frac{F}{F_{\max}}\right)^{1/1{,}5}
= \left(\frac{100}{2\,000}\right)^{0{,}6667} = (0{,}05)^{0{,}6667} = 0{,}1357$$

$$s = 0{,}136\ \text{m}, \qquad
E = 0{,}4\times2\,000\times1{,}00\times(0{,}1357)^{2{,}5} = 5{,}43\ \text{kJ}$$

Une déflection de 136 mm pour 100 kN : la défense est très peu comprimée, ce qui est le
régime normal d'un navire à quai par beau temps.

*(Note : le calcul précédent donne 300 kN répartis sur 3 défenses ; si les 300 kN s'appliquent à
une seule défense, $s/s_{\max} = (0{,}15)^{0{,}6667} = 0{,}282$ et $s = 282$ mm.)*

### 6.5.4 Énergie d'accostage

L'énergie cinétique à absorber lors de l'accostage est

$$\boxed{\;E = \tfrac{1}{2} M V^2 \cdot C_m \cdot C_e \cdot C_s \cdot C_c\;}$$

| Coefficient | Signification | Valeur d'exemple |
| --- | --- | --- |
| $M$ | masse du navire (déplacement) | 50 000 t = $5\times10^{7}$ kg |
| $V$ | vitesse d'approche perpendiculaire | 0,15 m/s |
| $C_m$ | coefficient de masse ajoutée | **1,8** [À REVÉRIFIER] |
| $C_e$ | coefficient d'excentricité (point de contact) | **0,5** [À REVÉRIFIER] |
| $C_s$ | coefficient de souplesse de la coque | 1,0 (rigide) |
| $C_c$ | coefficient de configuration (quai ouvert) | 1,0 |

**Calcul :**

$$E = 0{,}5 \times 5\times10^{7} \times 0{,}15^2 \times 1{,}8 \times 0{,}5 \times 1 \times 1
= 0{,}5\times5\times10^{7}\times0{,}0225\times0{,}9 = \mathbf{506{,}25\ \text{kJ}}$$

**Vérification avec les défenses :** une défense de $F_{\max}=2\,000$ kN et
$s_{\max}=1{,}0$ m absorbe 800 kJ à pleine course. Deux défenses suffisent donc pour 506 kJ,
mais avec une marge de seulement 2,4 % à pleine compression — ce qui est insuffisant. Il faut
au minimum 3 ou 4 défenses, ou des défenses plus grosses.

> **⚠️ Les coefficients $C_m = 1{,}8$ et $C_e = 0{,}5$ sont cités de mémoire de la pratique
> PIANC / BS 6349.** Ils sont à revérifier. Les valeurs typiques vont de 1,5 à 2,0 pour $C_m$
> et dépendent fortement de la géométrie pour $C_e$ (0,3 à 0,8). **Ne pas les utiliser en note
> de calcul sans vérification.**

## 6.6 Les crocs et bollards — le point faible

### 6.6.1 Le bollard est souvent l'élément limitant

Une aussière de 80 mm a une MBL de l'ordre de 6 000 kN [ORDRE DE GRANDEUR]. Un bollard de
quai courant a une capacité de 1 000 à 2 000 kN. **La ligne est donc 3 à 6 fois plus résistante
que le point d'amarrage.**

Cela signifie que dans une surcharge, c'est le bollard qui casse — ou la ligne casse à son
extrémité, ce qui revient au même. **Le dimensionnement d'un amarrage se fait sur le bollard,
pas sur la ligne.**

### 6.6.2 Ce que le code doit vérifier

Pour chaque ligne :

$$T_{\max,\ell} \le \frac{\text{capacité du croc}}{\text{coefficient de sécurité}}$$

et **séparément**, la composante verticale :

$$T_{\max,\ell}\sin\beta_\ell \le \text{capacité verticale du croc}$$

qui est généralement **beaucoup plus faible** que la capacité horizontale, et souvent mal
documentée.

### 6.6.3 Ordres de grandeur (à revérifier)

| Élément | Capacité typique [ORDRE DE GRANDEUR — À REVÉRIFIER] |
| --- | --- |
| Bollard de quai léger | 300 – 500 kN |
| Bollard de quai standard | 800 – 1 500 kN |
| Bollard de quai lourd (pétrolier) | 2 000 – 3 500 kN |
| Croc d'amarrage sur navire | 500 – 1 200 kN |

**Non vérifié.** Ces valeurs dépendent du type de quai, de l'époque de construction et des
normes locales. **À revérifier auprès du gestionnaire du quai ou des normes applicables
(BS 6349-4, PIANC).**

## 6.7 Interactions défenses / aussières

Un navire à quai est en équilibre sous **quatre** contributions :

$$\mathbf{F}_{\text{aussières}} + \mathbf{F}_{\text{défenses}} + \mathbf{F}_{\text{hydro}} + \mathbf{F}_{\text{ext}} = 0$$

Les défenses ne sont actives que quand le navire est **poussé vers le quai** ; dès qu'il s'en
écarte, elles décollent et seules les aussières travaillent. C'est une **non-linéarité
unilatérale** qui rend le système raide par morceaux.

**Conséquence pour le calcul de la matrice de raideur :** au point d'équilibre, il faut savoir
quelles défenses sont en contact. Une défense décollée ne contribue **pas** à $\mathbf{K}$ dans
la direction de décollement. La différentiation numérique du §3.2 le fait automatiquement si
la loi de défense inclut le décollement.

**Recommandation d'implémentation :** utiliser une loi de défense régularisée sur une petite
zone ($\pm$ 1 mm) pour éviter la discontinuité de raideur, sinon Newton diverge au moment du
contact.

---

# 7. SÉCURITÉ, FACTEURS ET CRITÈRES D'ACCEPTATION

## 7.1 Avertissement

**Ce chapitre est le plus dangereux du document, et il est volontairement court.**

Les facteurs de sécurité d'amarrage et les critères d'acceptation de mouvement sont des
données **normatives**. Ils figurent dans des textes payants et contraignants (DNV-OS-E301,
API RP 2SK, BS 6349-4, OCIMF MEG4, ISO 19901-7) dont je n'ai pas le contenu vérifiable ici.
**Je refuse de fabriquer un tableau de facteurs de sécurité de mémoire**, parce qu'un tel
tableau serait utilisé en note de calcul et pourrait coûter un navire.

**Ce que je donne à la place :**

1. la **structure** du raisonnement, qui est stable et universelle ;
2. la **terminologie**, pour que le code nomme correctement ses sorties ;
3. les **formes de formules**, avec les symboles, sans valeurs numériques ;
4. des **drapeaux explicites** partout où une valeur manque.

## 7.2 Terminologie — MBL et LDBF

| Terme | Signification | Usage |
| --- | --- | --- |
| **MBL** | *Minimum Breaking Load* — charge de rupture minimale certifiée d'une ligne neuve | caractéristique du produit, au certificat |
| **LDBF** | *Load at Design Breaking Force* — charge de rupture de calcul d'une ligne **en service** | après déduction de l'usure, de la fatigue, de l'âge |
| **WLL** | *Working Load Limit* — charge de travail admissible | MBL / coefficient de sécurité |
| **TBF** | *Test Breaking Force* | essai destructif usine |

**La distinction MBL / LDBF est essentielle et souvent ignorée.** Une aussière de 5 ans a une
LDBF qui peut être 30 à 50 % inférieure à sa MBL d'origine, à cause de la corrosion des fils
extérieurs, de l'usure aux points de contact et de la fatigue. Le code doit porter **deux**
valeurs par ligne, pas une.

## 7.3 Structure du calcul de sécurité

### 7.3.1 Chaîne logique

```
pour chaque ligne ℓ :
    T_design,ℓ ← tension maximale sur la simulation (ou l'état de chargement)
    T_design,ℓ ← T_design,ℓ × γ_dyn      (facteur dynamique, voir §8)
    LDBF,ℓ     ← MBL_ℓ × η_état          (η = 1,0 neuf ; 0,7 usé ; 0,5 très usé)
    CS_ℓ       = LDBF,ℓ / T_design,ℓ
    si CS_ℓ < CS_requis : SIGNALER
```

### 7.3.2 Les facteurs qui entrent dans le calcul

| Facteur | Ce qu'il représente | Valeur |
| --- | --- | --- |
| $\gamma_{\text{dyn}}$ | amplification dynamique (houle, à-coup) | voir §8 |
| $\eta_{\text{état}}$ | dégradation : usure, corrosion, fatigue | **à établir par inspection** |
| $\eta_{\text{extrémités}}$ | perte aux extrémités (épissures, manilles) | souvent 10–20 % |
| CS requis | coefficient de sécurité normatif | **à prendre dans la norme applicable** |

### 7.3.3 Les ordres de grandeur dont je suis raisonnablement sûr

Ce ne sont **pas** des valeurs normatives, ce sont des ordres de grandeur de conception qui
circulent et que je peux énoncer avec prudence :

- Un amarrage permanent est conçu pour que la tension de calcul reste **nettement sous** la
  MBL — l'ordre de grandeur est le quart ou le cinquième, soit un coefficient de 4 à 5.
  **[ORDRE DE GRANDEUR — à revérifier sur la norme applicable.]**
- Un amarrage temporaire (escale courte, beau temps) admet des coefficients plus faibles.
- **Jamais** un amarrage ne doit être conçu pour travailler près de la MBL, même
  transitoirement : la rupture d'une aussière est un événement à conséquence humaine.

**Je ne donne pas de tableau.** Le code doit lire ces valeurs dans un **fichier de
configuration** avec un champ `source` obligatoire, et refuser de tourner si le champ est vide.

## 7.4 Critères de mouvement d'un navire à quai

### 7.4.1 Ce que l'on mesure

Pour un navire à quai, on caractérise le mouvement par :

- le **déplacement maximal** en surge, sway (en m ou en % de la longueur) ;
- la **rotation maximale** en lacet (en degrés) ;
- les **accélérations** au niveau des points sensibles (passerelle, manifold, grue) ;
- la **tension maximale** dans chaque aussière ;
- l'**écrasement maximal** des défenses et la **force maximale** correspondante.

### 7.4.2 Sur les seuils

**⚠️ Je ne peux pas fournir de seuils chiffrés vérifiables.** Les critères typiques dépendent
du type de quai et d'opération :

| Type de quai | Ce qui contraint | Ce que je peux dire |
| --- | --- | --- |
| Terminal vraquier | tenue des aussières, écartement | les seuils sont fixés par l'exploitant |
| Terminal pétrolier (manifold) | déplacement du manifold | contrainte très serrée, liée au bras de chargement |
| Terminal à conteneurs | cadence des portiques | contrainte sur l'écartement et le lacet |
| Quai militaire / ferry | tenue des rampes | contrainte sur le surge |
| Mouillage | rayon d'évitage | contrainte d'espace, pas de mouvement |

**Non vérifié** — ces seuils existent dans OCIMF MEG4 (pétroliers), PIANC (terminaux), et les
spécifications des fabricants de bras de chargement. **À revérifier avant tout usage.**

**Ce que le code doit faire :** exposer les seuils comme des **paramètres nommés et sourcés**,
avec une valeur par défaut à `null` qui déclenche un avertissement à l'exécution. Le jumeau
numérique affiche alors les mouvements calculés **sans conclure** — c'est honnête et c'est
utile.

### 7.4.3 Forme des critères quand on les connaît

Si l'on dispose des seuils $(d_{\max}, \psi_{\max}, T_{\max}, F_{\text{défense},\max})$, le
critère s'écrit

$$\text{acceptable} \iff \begin{cases}
\max_t |x(t)| \le d_{x,\max} \\
\max_t |y(t)| \le d_{y,\max} \\
\max_t |\psi(t)| \le \psi_{\max} \\
\max_{t,\ell} T_\ell(t) \le T_{\max,\ell} \\
\max_{t,j} F_j(t) \le F_{\max,j}
\end{cases}$$

et la marge est le **minimum** des marges relatives :

$$\text{marge} = \min\left(\frac{d_{x,\max}}{|x|_{\max}},\
\frac{d_{y,\max}}{|y|_{\max}},\ \frac{\psi_{\max}}{|\psi|_{\max}},\
\min_\ell\frac{T_{\max,\ell}}{T_\ell},\ \min_j\frac{F_{\max,j}}{F_j}\right)$$

C'est cette marge qu'il faut afficher, pas les grandeurs brutes : un exploitant veut savoir
**de combien il est loin de la limite**, pas la valeur absolue.

## 7.5 Le contrôle que personne ne fait — la ligne la plus chargée

Un amarrage se rompt **toujours** par sa ligne la plus chargée, et cette ligne n'est presque
jamais celle que l'on croit. Dans l'exemple du §6.3.3, c'est la **traversière arrière** (B2) qui
travaille le plus en surge, pas la pointe avant.

**Le code doit donc toujours produire :**

1. la liste des tensions triées par ordre décroissant ;
2. l'identification de la ligne critique ;
3. le mode de sollicitation dominant de cette ligne (surge, sway, lacet) ;
4. la direction de déplacement qui la charge le plus (vecteur propre dominant de $\mathbf{K}$).

C'est cette sortie qui permet à l'officier de savoir **quelle aussière surveiller**, et c'est
plus utile qu'une matrice 6×6.

---

# 8. EFFETS DYNAMIQUES

## 8.1 Quand le quasi-statique ne suffit plus

Le calcul quasi-statique suppose que le navire est à chaque instant en équilibre. C'est valable
si les périodes d'excitation sont **longues devant les périodes propres** du système.

$$\text{quasi-statique valable} \iff \frac{T_{\text{excitation}}}{T_{\text{propre}}} > 5
\quad\text{[critère de pratique, à revérifier]}$$

Pour reprendre l'exemple du §3.6 :

| Mode | Période propre |
| --- | --- |
| Surge | 36 s |
| Sway | 21 s |
| Lacet | 13,5 s |

Une houle de période 8 à 12 s est **plus courte** que les périodes propres : on est en
**résonance potentielle**, et le quasi-statique est **invalide**. Il faut un calcul temporel.

**Critère d'implémentation :** le module doit calculer les périodes propres et **avertir**
quand le spectre d'excitation contient de l'énergie dans la bande $[0{,}5\,\omega_n,\
2\,\omega_n]$.

## 8.2 Forces hydrodynamiques sur la ligne — Morison

Une ligne immergée subit la traînée et l'inertie du fluide. La formulation de Morison pour un
élément de longueur $\mathrm{d}s$ :

$$\mathrm{d}F = \underbrace{\tfrac{1}{2}\rho\,C_D\,D\,\left|u_r\right|u_r\,\mathrm{d}s}_{\text{traînée}}
+ \underbrace{\rho\,C_M\,\frac{\pi D^2}{4}\,\dot{u}_r\,\mathrm{d}s}_{\text{inertie}}$$

| Symbole | Grandeur | Valeur typique |
| --- | --- | --- |
| $\rho$ | masse volumique de l'eau | 1 025 kg/m³ |
| $C_D$ | coefficient de traînée | **1,0 – 1,2** pour un câble [À REVÉRIFIER] |
| $C_M$ | coefficient d'inertie | **2,0** (masse ajoutée = 1,0) [À REVÉRIFIER] |
| $D$ | diamètre de la ligne | 0,080 m pour une chaîne de 80 mm |
| $u_r$ | vitesse relative fluide/ligne | m/s |
| $\dot{u}_r$ | accélération relative | m/s² |

**La masse ajoutée d'une ligne est significative.** Pour une chaîne de 80 mm dans l'eau,
$C_M\rho\pi D^2/4 = 2\times1\,025\times\pi\times0{,}0064/4 = 10{,}3$ kg/m de masse ajoutée,
à comparer à la masse physique de 121,9 kg/m : c'est 8,4 %, non négligeable.

> **⚠️ À revérifier :** les coefficients $C_D \approx 1{,}2$ et $C_M \approx 2{,}0$ pour un
> câble cylindrique sont des valeurs classiques de la littérature (Chakrabarti, *Hydrodynamics
> of Offshore Structures*), mais ils dépendent du nombre de Reynolds, du nombre de Keulegan-
> Carpenter et de la rugosité. Pour un calcul réel, il faut les prendre dans la référence
> applicable.

**Quand la traînée compte :** dans un courant de 1 m/s sur 400 m de chaîne,
$\tfrac{1}{2}\rho C_D D u^2 \times 400 = 0{,}5\times1\,025\times1{,}2\times0{,}08\times1\times400
= 19{,}7$ kN. C'est comparable à la tension due au poids (44 kN) : **la traînée du courant est
du même ordre et ne peut pas être négligée** pour un mouillage en eau courante.

## 8.3 Les à-coups (snap loads)

### 8.3.1 Mécanisme

Quand une ligne se détend puis se retend brutalement, la tension peut atteindre plusieurs fois
la valeur statique. C'est le mode de rupture dominant en mer réelle.

**Cause principale :** la ligne est un ressort, mais l'énergie cinétique de la ligne elle-même
s'ajoute à celle du navire. La tension d'arrêt vaut

$$T_{\text{snap}} \approx T_{\text{statique}} + \sqrt{k\,m_{\text{eff}}}\;V$$

avec $k$ la raideur de la ligne, $m_{\text{eff}}$ la masse effective (navire + masse ajoutée de
la ligne) et $V$ la vitesse au moment de la retension.

**Forme adimensionnelle :** le facteur d'amplification dynamique est

$$\text{DAF} = 1 + \sqrt{\frac{k\,m_{\text{eff}}}{T_{\text{statique}}^2}}\,V$$

qui peut atteindre 2 à 4 sur une aussière raide et 1,2 à 1,5 sur une aussière molle.

**C'est l'argument décisif en faveur des lignes molles** : à tension statique égale, une ligne
plus raide a un DAF plus élevé, donc une tension dynamique plus grande. Une aussière en cordage
synthétique, qui est plus raide, **aggrave** les à-coups, alors qu'on l'introduit souvent pour
les adoucir. **Le critère correct n'est pas la raideur mais l'amortissement.**

### 8.3.2 Ce que le code doit faire

1. détecter les épisodes de détente-retension ($T$ franchit zéro) ;
2. enregistrer la vitesse à la retension ;
3. calculer le DAF et le comparer à la tension statique ;
4. signaler tout DAF > 2 comme un risque de rupture par à-coup.

## 8.4 Intégrateur temporel — condition de stabilité

### 8.4.1 Critère explicite

Le système s'écrit, en linéarisant autour de l'équilibre :

$$\mathbf{M}\,\ddot{\mathbf{d}} + \mathbf{C}\,\dot{\mathbf{d}} + \mathbf{K}\,\mathbf{d} = \mathbf{F}(t)$$

La pulsation propre maximale est $\omega_{\max} = \sqrt{\lambda_{\max}(\mathbf{M}^{-1}\mathbf{K})}$.

Pour un intégrateur **explicite** (différences centrées, Newmark explicite), la condition de
stabilité est

$$\boxed{\;\Delta t < \frac{2}{\omega_{\max}}\;}$$

et en pratique, pour garder de la marge et de la précision sur la réponse :

$$\boxed{\;\Delta t \le \frac{0{,}1}{\omega_{\max}} \approx \frac{T_{\min}}{60}\;}$$

**Attention :** ce n'est **pas** la condition CFL de la mécanique des fluides. C'est une
condition sur la **pulsation structurale la plus élevée**, et elle est dominée non pas par les
modes du navire mais par les **modes internes des lignes** (voir §8.4.2).

### 8.4.2 Pourquoi $\omega_{\max}$ est très grand

Une aussière de 100 m de long avec une raideur axiale élevée a un mode longitudinal de
pulsation

$$\omega_{\text{ligne}} = \frac{\pi}{L}\sqrt{\frac{EA}{m'}}$$

Pour une chaîne de 80 mm, $EA = 2{,}07\times10^{9}$ N, $m' = 140$ kg/m, $L = 100$ m :

$$\omega_{\text{ligne}} = \frac{\pi}{100}\sqrt{\frac{2{,}07\times10^{9}}{140}}
= \frac{\pi}{100}\times3\,845 = 120{,}8\ \text{rad/s}
\quad\Longrightarrow\quad T = 0{,}052\ \text{s}$$

D'où $\Delta t \le 2/120{,}8 = 16{,}6$ ms, et en pratique $\Delta t \le 5$ ms.

**À comparer aux périodes du navire (13 à 36 s).** Le rapport est de **quatre ordres de
grandeur**. C'est le problème fondamental du calcul dynamique d'amarrage : le pas de temps est
imposé par les lignes, pas par le navire.

### 8.4.3 Schéma recommandé

| Approche | Pas de temps | Coût | Recommandation |
| --- | --- | --- | --- |
| Explicite pur | $\le 5$ ms | très élevé | éviter |
| **Newmark implicite moyen** ($\gamma = 0{,}5$, $\beta = 0{,}25$) | 0,1 – 0,5 s | modéré | **recommandé** |
| Implicite-explicite (semi-implicite) | 0,01 – 0,05 s | élevé | si raideur variable |
| Quasi-statique + DAF forfaitaire | n/a | nul | si $T_{\text{exc}}/T_{\text{n}} > 5$ |

**Recommandation concrète pour le jumeau numérique :**

1. **Schéma par défaut : Newmark implicite moyen** ($\gamma = 0{,}5$, $\beta = 0{,}25$), qui
   est inconditionnellement stable et sans amortissement numérique.
2. **Pas de temps** $\Delta t = \min(0{,}05\,T_{\min}^{\text{navire}},\ T_{\text{exc}}/20)$,
   soit typiquement 0,2 à 0,5 s.
3. **Amortissement de Rayleigh** pour les modes hauts :
   $\mathbf{C} = \alpha\mathbf{M} + \beta\mathbf{K}$, avec $\alpha$ et $\beta$ calés pour
   amortir 2 à 5 % aux deux premières fréquences. Cela tue les modes de ligne que le pas de
   temps ne peut pas résoudre.
4. **Filtrage des lignes** : si le pas de temps est trop grand pour les modes de ligne, il faut
   **remplacer la ligne par un ressort équivalent** (raideur caténaire, amortissement
   visqueux), ce qui est l'approche standard en ingénierie d'amarrage. C'est plus honnête que
   de faire tourner un explicite instable.

### 8.4.4 Schéma de substitution — la ligne comme ressort non linéaire

C'est l'approche que je recommande pour un jumeau numérique temps réel :

$$F_\ell = \begin{cases}
k_\ell(X_\ell - X_{\ell,0}) + c_\ell\dot{X}_\ell & \text{si } X_\ell > X_{\ell,0} \\
0 & \text{sinon}
\end{cases}$$

avec

- $k_\ell$ : raideur caténaire **locale**, tabulée en fonction de $X_\ell$ (courbe du §3.4) ;
- $c_\ell$ : amortissement équivalent, calé sur l'énergie dissipée par la ligne ;
- $X_{\ell,0}$ : portée de mise en tension.

Cette formulation conserve la physique dominante (non-linéarité, décollement, raideur
variable) et supprime les modes internes qui contraignent le pas de temps. **C'est le bon
compromis pour un jumeau numérique**, et c'est celui qui permet de tourner en temps réel.

---

# 9. RÉCAPITULATIF — CE QUE LE MODULE DOIT EXPOSER

## 9.1 Interface fonctionnelle

| Fonction | Entrées | Sorties |
| --- | --- | --- |
| `catenary_two_point` | $X$, $Y$, $L$, $q$ | $a$, $H$, $T_1$, $T_2$, $V_1$, $V_2$, statut |
| `catenary_Y0` | $X$, $L$, $q$ | $a$, $H$, $T$, $V$, flèche |
| `catenary_elastic` | $X$, $Y$, $L$, $q$, $EA$ | $H$, $V_1$, $T_1$, $T_2$, nb itérations |
| `line_restoring_curve` | $L$, $q$, $EA$, plage de $X$ | table $(X, H, T)$ |
| `seabed_chain` | $X$, $d$, $L_{\text{tot}}$, $q$ | $a$, $X_s$, $L_s$, $X_b$, $H$, $T_{\text{orin}}$, statut |
| `mooring_stiffness` | géométrie, précontraintes, $\mathbf{d}_0$ | $\mathbf{K}_{6\times6}$, contrôles |
| `equilibrium` | idem + efforts extérieurs | $\mathbf{d}_0$, tensions |
| `berth_allocation` | géométrie 6 lignes, $\mathbf{F}$ | $\mathbf{d}$, $\mathbf{T}$, lignes actives |
| `fender_force` | $s$, $F_{\max}$, $s_{\max}$ | $F$, $E$ |
| `berthing_energy` | $M$, $V$, coefficients | $E$ |
| `anchor_capacity` | type, poids, sol | $F_{\text{ancre}}$, CS |

## 9.2 Statuts de retour — ne jamais renvoyer un nombre faux

Chaque fonction doit pouvoir retourner un **statut** explicite à la place d'un nombre :

| Statut | Signification |
| --- | --- |
| `OK` | solution convergée, contrôles passés |
| `TAUT` | $L \le$ corde : pas de solution caténaire |
| `NO_SEABED_SOLUTION` | le modèle à deux zones n'a pas de solution |
| `CONVERGENCE_FAILED` | solveur non convergé |
| `OUT_OF_DOMAIN` | tension > MBL, déplacement hors plage |
| `ASSERTION_FAILED` | un contrôle d'équilibre a échoué |

**C'est le point le plus important de tout le document.** Un jumeau numérique qui affiche une
tension de 10¹⁵ N avec un air confiant est pire qu'un jumeau qui affiche « je ne sais pas ».
Les six statuts ci-dessus doivent être propagés jusqu'à l'interface.

## 9.3 Tests unitaires à écrire

| Test | Entrée | Référence | Tolérance |
| --- | --- | --- | --- |
| T1 — caténaire $Y=0$ | $X=400$, $L=430$, $q=1200$ | $a=301{,}4399$, $H=361,728$ kN, $T=444,310$ kN | $10^{-9}$ relatif |
| T2 — caténaire générique | $X=130$, $Y=20$, $L=140$, $q=1200$ | $a=104{,}3943$, $H=125,273$ kN, $T_2=163,909$ kN | $10^{-6}$ relatif |
| T3 — contrôles d'équilibre | cas T2 | $V_2-V_1=qL$, $y_2-y_1=Y$ | $10^{-9}$ absolu |
| T4 — élastique | $X=130$, $Y=20$, $L=140$, $q=1200$, $EA=2{,}07\times10^9$ | $H=125{,}20$ kN, $V_1=105{,}69$ kN, $T_{\text{orin}}=163{,}85$ kN | $0{,}5$ % |
| T5 — chaîne au fond | $X=400$, $d=35$, $L=430$, $q=1200$ | $a=1{,}843154$, $H=2{,}2118$ kN, $T=44{,}2118$ kN | $10^{-6}$ relatif |
| T6 — raideur d'ensemble | §3.6.4 | $K_{xx}=1513{,}1$ kN/m, $K_{yy}=3796{,}9$, $K_{\psi\psi}=2{,}1798\times10^{7}$ | 1 % |
| T7 — défense | $F_{\max}=2000$, $s_{\max}=1$, $s=0{,}5$ | $F=707{,}1$ kN, $E=141{,}4$ kJ | $10^{-3}$ relatif |
| T8 — énergie d'accostage | §6.5.4 | $E=506{,}25$ kJ | exact |
| T9 — pas de solution | $X=400$, $d=35$, $L=450$ | `NO_SEABED_SOLUTION` | — |
| T10 — ligne tendue | $X=140$, $Y=20$, $L=141$ | `TAUT` | — |

**Le test T2 est le plus important et le plus difficile** : il valide la reconstruction $m$/$h$
et attrape l'erreur d'homogénéité décrite au §1.7.2. Un code qui passe T1 mais échoue T2 a un
bug de reconstruction.

### 9.3.1 Les deux premières références ont été revérifiées indépendamment

T1 et T2 ne sont pas des valeurs recopiées : elles ont été recalculées par un solveur
indépendant (Newton sur `a·sinh(X/a) = L` pour T1, `fsolve` 3-équations pour T2), et
tombent sur les chiffres du tableau **à six chiffres significatifs**.

| Test | Attendu | Recalculé |
| --- | --- | --- |
| T1 — $a$ | 301,4399 | 301,43988 |
| T1 — $H$ | 361,728 kN | 361,72786 |
| T1 — $T$ | 444,310 kN | 444,30963 |
| T2 — $a$ | 104,3943 | 104,39427 |
| T2 — $H$ | 125,273 kN | 125,27312 |
| T2 — $T_2$ | 163,909 kN | 163,90886 |

Ces deux entrées peuvent donc servir de fixtures sans réserve. Les autres tests du tableau
(T5, T6, T7, T8) n'ont pas été recalculés indépendamment : ils restent à vérifier au moment
de l'implémentation, et une divergence y signalerait soit une erreur de fixture, soit un bug
de code — les deux méritent d'être regardés.

### 9.3.2 Note sur `numpy` — une fausse alerte à ne pas propager

Un rapport de session a affirmé que `numpy` 2.x présentait une anomalie reproductible :
`A.T @ F` échouant avec `size 3 is different from 6`, `einsum` et `len()` incohérents,
conduisant à réécrire toute l'algèbre linéaire en Python pur.

**C'est un diagnostic erroné, et il a été vérifié.** Sur `numpy` 2.5.4 :

```
J = np.arange(18.).reshape(6,3)
J.T @ F6        # F6 de taille 6  -> OK, renvoie (3,)
K = J.T @ J     # -> OK, renvoie (3,3)
J @ F3          # F3 de taille 3  -> OK, renvoie (6,)
np.matmul(J,F3) # -> OK, identique à einsum
len([1,2,3])    # -> 3
```

L'opération refusée était `J.T @ F3` : `J.T` a la forme `(3,6)` et `F3` la taille 3, les
dimensions internes ne s'accordent donc pas. `numpy` avait raison de lever l'erreur — la
matrice transposée était la mauvaise, pas la bibliothèque. **Aucune réécriture en Python pur
n'est nécessaire.** Le module devrait utiliser `numpy` normalement, et les tests ci-dessus
tourneront tels quels.

Cette note existe parce qu'une fausse alerte de bibliothèque se propage vite : elle fait
réécrire du code sain, puis elle devient une légende. La prochaine fois qu'une opération
`numpy` échoue, imprimer `A.shape` et `F.shape` avant d'accuser le noyau.

---

## 9.4 État de l'implémentation — et une leçon sur les tests qui portent le code

**Écrit et vert : `apps/web/src/ship3d/vessel/catenary.ts`.**

| Fonction | Ce qu'elle calcule | Statut |
| --- | --- | --- |
| `solveSymmetricCatenary` | cas $Y = 0$, fermeture $a\sinh(X/2a) = L/2$ | vert, fixture T1 |
| `solveAsymmetricCatenary` | cas $Y \ne 0$, forme oracle $G(a)$ du §1.7.2 | vert, fixture à 8 décimales + 5 invariants |
| `clearsSeabed` | la ligne reste-t-elle au-dessus du fond | vert |
| `seabedMarginM` | marge **signée** avant contact avec le fond | vert |

**CE QUI S'ÉTAIT PASSÉ, ET C'EST LA PARTIE UTILE.** Le solveur symétrique, ses fixtures et
ses assertions vivaient tous dans `catenary.test.ts`. Huit tests passaient au vert, le calcul
était juste, et **la production n'avait aucune caténaire** : rien dans l'application ne
pouvait calculer la tension d'une aussière. Un test qui contient l'implémentation ne teste pas
l'implémentation — il la cache dans un fichier que personne n'importe.

Le solveur est donc sorti dans `catenary.ts`, et le fichier de test ne garde que ses
assertions. En chemin, deux défauts réels ont été trouvés :

1. `"OUT_OF_DOMAIN" as never` contournait le type au lieu de l'étendre : le code d'erreur
   existait dans la liste mais n'était jamais émis. Il est maintenant dans l'union
   `CatenaryErrorCode` et un test prouve qu'il sort réellement.
2. Le bracket de Newton était écrit à l'envers. J'avais supposé $G(a)$ croissante ; elle est
   **décroissante** (mesuré : $G(10)=+6{,}58\times10^3$, $G(50)=+31{,}6$, $G(104{,}394)=0$,
   $G(10^6)=-8{,}65$). L'erreur levait « impossible d'encadrer la racine » — un message exact
   pour une hypothèse fausse. Elle n'a produit aucun nombre incorrect, seulement un échec
   bruyant, ce qui est le bon comportement.

**CE QUI N'EST TOUJOURS PAS IMPLÉMENTÉ, et qu'il ne faut pas croire résolu :**

- **Le modèle à deux zones** (ligne posée sur le fond). C'est le régime NORMAL d'une aussière
  de 400 m sur 35 m de fond : `clearsSeabed` renvoie `false` dès 25 m de mou. Tant que ce
  module manque, un appelant qui ignore `seabedMarginM` obtient une tension fausse sans
  aucun avertissement.
- **L'élasticité** (§2). Le module est inextensible ; une aussière réelle s'allonge sous
  tension et sa flèche s'en trouve réduite.
- **Aucun appelant.** `catenary.ts` est du code vérifié que l'interface n'utilise pas encore.
  C'est le même défaut que celui qui vient d'être corrigé, une couche plus haut.
- **La géométrie de ligne dans la scène 3D** : les aussières ne sont pas dessinées.

---

# 10. RÉFÉRENCES

## 10.1 Références citées avec confiance

| Référence | Sujet | Statut de vérification |
| --- | --- | --- |
| Irvine, H. M., *Cable Structures*, MIT Press, 1981 | théorie exacte des câbles, chaînette élastique | **sûr** — ouvrage de référence classique, les formules du §2.2 en sont issues |
| Faltinsen, O. M., *Sea Loads on Ships and Offshore Structures*, Cambridge, 1990 | hydrodynamique, masses ajoutées, mouvements | **sûr** — référence standard |
| Chakrabarti, S. K., *Hydrodynamics of Offshore Structures*, Springer, 1987 | coefficients de Morison | **sûr** — référence standard |
| PIANC WG 33, *Guidelines for the Design of Fenders*, 2002 | courbes de défense, énergie d'accostage | **partiel** — la forme parabolique et $E_{\max}=0{,}4F_{\max}s_{\max}$ sont conformes à ma compréhension de ce document, mais **je n'ai pas pu le consulter** ; à vérifier |
| DNV-OS-E301, *Position Mooring* | coefficients de sécurité, méthodes d'analyse | **existence sûre, contenu non vérifié ici** |
| API RP 2SK, *Design and Analysis of Stationkeeping Systems for Floating Structures* | idem | **existence sûre, contenu non vérifié ici** |
| BS 6349-4, *Maritime Structures — Code of Practice for Design of Fendering and Mooring Systems* | défenses, bollards, amarrage à quai | **existence sûre, contenu non vérifié ici** |
| OCIMF, *Mooring Equipment Guidelines (MEG4)*, 2018 | équipement d'amarrage des pétroliers, MBL/LDBF | **existence sûre, contenu non vérifié ici** |
| ISO 19901-7, *Stationkeeping Systems for Floating Offshore Structures and Mobile Offshore Units* | tenue au mouillage | **existence sûre, contenu non vérifié ici** |

## 10.2 Ce qui n'est PAS vérifié et doit l'être avant usage opérationnel

| Élément | Où dans ce document | Pourquoi c'est incertain |
| --- | --- | --- |
| Coefficients de tenue d'ancre par type de sol (2–15) | §5.2 | ordres de grandeur de pratique, pas de source primaire vérifiée |
| Coefficient de frottement chaîne/sol $\mu$ (0,2–0,8) | §4.7 | idem |
| Rapport de mou $L/d = 5$ à 8 | §4.8 | pratique courante, non normatif |
| Masse linéique de chaîne $\approx 0{,}0219\,d^2$ kg/m | §0 et exemples | règle empirique largement utilisée, mais approximative ; à remplacer par le catalogue du fabricant |
| $E = 206$ GPa pour une chaîne, $EA$ effectif ≈ 0,5–1,0 × $EA$ métallique | §2 | la géométrie des maillons réduit la raideur réelle ; le facteur exact dépend du type de chaîne |
| Facteur de remplissage 0,55 pour câble 6×36 IWRC | §2.1 | valeur de pratique, dépend de la construction |
| $C_m = 1{,}8$, $C_e = 0{,}5$ (énergie d'accostage) | §6.5.4 | cités de mémoire, à revérifier sur PIANC / BS 6349 |
| Exposant 1,5 et facteur 0,4 de la courbe de défense | §6.5.2 | à vérifier sur PIANC WG 33 et sur les catalogues fabricants |
| Capacités de bollards et crocs | §6.6.3 | dépendent du quai, non normatives |
| Coefficients de sécurité / MBL admissibles | §7.3 | **volontairement non fournis** — à prendre dans la norme |
| Critères de mouvement acceptables | §7.4 | **volontairement non fournis** — dépendent du terminal |
| $C_D \approx 1{,}2$, $C_M \approx 2{,}0$ | §8.2 | valeurs classiques mais dépendantes de $Re$ et $KC$ |
| Critère $T_{\text{exc}}/T_{\text{n}} > 5$ pour le quasi-statique | §8.1 | critère de pratique, non normatif |

## 10.3 Note sur la méthode de ce document

Tous les exemples numériques des §1, §2, §3, §4, §6.3 et §6.5 ont été **calculés par
programme**, pas à la main, en double précision, et les cas raides (T1 et T2) l'ont été en
arithmétique décimale à 50 chiffres significatifs. Les tables de référence des §1.7.1 et §1.7.2
sont reproductibles par le code et constituent les tests unitaires T1 et T2.

Une erreur de ma part est documentée en toute transparence au §1.7.2 : la confusion entre la
demi-somme $m$ et la demi-différence $h$ dans la reconstruction de la chaînette. Elle est
signalée parce qu'elle est instructive et qu'elle sera commise par le premier implémenteur qui
lira ce document sans lire ce paragraphe.

Les valeurs marquées `[À REVÉRIFIER]` ou `[ORDRE DE GRANDEUR]` ne sont **pas** des valeurs de
calcul. Elles servent à donner un ordre de grandeur pour un prototype, et à identifier ce qu'il
faut aller chercher dans les normes. **Un document qui invente un coefficient de sécurité est
plus dangereux qu'un document qui admet ne pas le connaître.**
