# Comment un instrument scientifique affiche un VERDICT et une PROVENANCE

**Recherche documentaire** — Exa (mode `deep`) + arXiv.
**Date** : 2026-11-13.
**Aucun fichier de `crates/` modifié.**

---

## 0. Le problème, tel qu'il est posé

Notre outil doit **prouver qu'il ne fabrique pas le chiffre**. Chaque nombre porte une marque :

```
[V] vérifié en ligne      [L] lu dans un ouvrage        [C] calculé et testé
[F] lu dans un fichier de données                        [NV] hypothèse — JAMAIS un résultat
```

Aujourd'hui `[L]` s'affiche **en petit gris à côté d'une phrase**. L'ingénieur lit le chiffre et ne voit pas la marque.

Et le défaut de fond, déjà mesuré dans nos audits : `Resultat::new` **refuse** un `[NV]` par construction, mais **l'export le laissait passer** jusqu'à correction (constat RV-02). *Le type savait, l'interface ne demandait pas.*

**Ce que la recherche dit de ce problème** — et ce n'est pas une opinion :

| Source | Constat |
|---|---|
| NIST SOP-1 (certificats d'étalonnage) | Un certificat **doit** nommer la **règle de décision** appliquée, et **documenter le risque** associé (fausse acceptation, faux rejet) |
| ISO/IEC 17025 via NIST SOP-1 | Une déclaration de conformité doit identifier **à quels résultats** elle s'applique, **quelles spécifications** sont satisfaites, et **quelle règle** a tranché |
| Origins of « alarm fatigue » (§3) | **74 à 99 %** des alarmes ne sont pas actionnables. Quand tout alerte, plus rien n'alerte |

**Conclusion de cadrage** : notre problème n'est pas « comment écrire `[NV]` en plus gros ». C'est **comment rendre la marque structurellement impossible à ignorer**, et **comment lier le verdict à sa règle de décision**.

---

## 1. La provenance dans les instruments scientifiques — [LU EN LIGNE]

### 1.1 La métrologie ne « décore » pas la provenance : elle l'exige

Le NIST, dans sa procédure officielle de rédaction des certificats d'étalonnage ([SOP 1, 2019](https://www.nist.gov/system/files/documents/2019/05/13/sop-1-calibration-certificate-preparation-20190506.pdf)), impose :

> *« A statement of the measurement uncertainty, and corresponding measurement unit, **coverage factor**, and **estimated confidence interval** shall accompany the measurement result. »*

Trois éléments **inséparables** : valeur, incertitude, niveau de confiance. Chez nous, c'est `Resultat` : `valeur` + `plage` + `niveau`. **Nous sommes alignés sur la norme métrologique** — le type fait ce que le NIST exige.

Mais le NIST va plus loin, sur le **verdict** :

> *« When a statement of conformity is made, the laboratory must clearly identify **to which results** the statement of conformity applies, **which specifications** are met or not met, and **the decision rule applied** (unless the decision rule is inherent in the specification). »*
>
> *« …the laboratory shall **document the decision rule applied**, take into account **the level of risk** associated with the decision rule employed (such as **false accept, false reject**, and statistical assumptions), and apply the decision rule. »*

**Traduction pour nous** : un `TIENT` / `NE TIENT PAS` sans la règle de décision et sans le risque de fausse acceptation est **non conforme à la pratique métrologique internationale**. Nous avons `Verdict`, nous avons `Plage`, mais **nous n'affichons ni la règle, ni le risque**.

### 1.2 Le certificat sépare *incertitude* et *conformité* — deux objets distincts

Le certificat d'étalonnage porte **deux sections séparées** :
1. **Le résultat et son incertitude** — un fait
2. **La déclaration de conformité** — une décision, avec sa règle et son risque

⚠️ **C'est la leçon structurante** : ce ne sont pas deux formats du même objet. Ce sont **deux objets**. Notre interface les fusionne dans un même panneau, ce qui autorise la lecture « le chiffre dit donc il conclut ».

### 1.3 Le certificat numérique (DCC) : la provenance est un **graphe**

Les travaux du PTB sur les *Digital Calibration Certificates* ([IMEKO TC6](https://doi.org/10.21014/tc6-2025.043), [MDPI 2024](https://www.mdpi.com/2673-8244/5/3/52)) modélisent la traçabilité avec le **W3C PROV** : chaque résultat est relié à des `Activity` (calibration, assurance qualité), des `Entity` (étalon primaire, étalon de contrôle), et la chaîne remonte jusqu'à l'étalon national.

Notre `Provenance` est **une étiquette plate** (`niveau` + `source: &str`). C'est suffisant pour un document, **pas pour un graphe de traçabilité**. ⚠️ Ce n'est pas un défaut à corriger aujourd'hui — mais c'est la limite explicite de notre modèle si un jour le LEM doit répondre à une accréditation.

### 1.4 L'exemple le plus proche de nous : `TASCopilot` (arXiv 2611.13374, 09/11/2026)

Un assistant pour la diffusion de neutrons aux neutrons à trois axes ([arXiv:2611.13374](http://arxiv.org/abs/2611.13374v1)). Son abstraction verbatim :

> *« A scientific assistant must connect that evidence **without turning a plausible interpretation into an unsupported conclusion**. »*
>
> *« It **preserves provenance**: the sources, processing steps, and **review decisions** behind each result. »*
>
> *« Validation rules and **human review govern how evidence can support a claim**. **Language models extract information and explain outcomes but do not approve scientific claims** or control the instrument. »*

**Trois principes transposables directement :**

1. **« Ne pas transformer une interprétation plausible en conclusion non étayée »** — exactement notre `[NV]` qui ne doit pas devenir un résultat.
2. **La provenance inclut les DÉCISIONS DE REVUE**, pas seulement les sources. Chez nous : `OrigineBorne` (cas moyen / design / donnée basse / haute) est une décision de revue — elle est modélisée, c'est bien.
3. **Le modèle explique mais n'approuve pas.** Pour nous : `calculer_depassement` **calcule** ; il **ne conclut pas** sur l'acceptabilité. Le `Verdict` est une comparaison mécanique à un seuil saisi — ce n'est pas une approbation. ⚠️ **À nous de le dire à l'écran**, car aujourd'hui la couleur d'accent donne l'impression d'une recommandation.

---

## 2. L'incertitude comme objet visuel — MESURES, PAS OPINIONS

### 2.1 Quantile dotplots : les chiffres de l'étude de référence

**Fernandes, Walls, Munson, Hullman & Kay (2018)**, *Uncertainty Displays Using Quantile Dotplots or CDFs Improve Transit Decision-Making*, CHI '18 ([papier](https://www.mjskay.com/papers/chi2018-uncertain-bus-decisions.pdf), [ACM](https://dl.acm.org/doi/10.1145/3173574.3173718)) — expérience **contrôlée et incitative**, **408 participants** :

| Format | Résultat mesuré (paiement attendu, en % de l'optimum) | Écart vs contrôle |
|---|---|---|
| **Quantile dotplot 50 points** | **97 %** — IC95 [95 %, 98 %] | **+5 points** — IC95 [2, 8] |
| CDF | « presque aussi bien » | — |
| Incertitude **textuelle** | **en dessous** | sensible à l'intervalle communiqué |
| Plasma (« intervals », PDF) | moins bon | environ **−1 à −5 points** |

**Consistance intra-sujet** : dotplot 50 points → écart-type **3 points** [2, 4], soit **4 points de moins** que le contrôle [2, 6].

**Détail du papier** (verbatim) : *« Uncertainty displays outperform no-uncertainty displays, with expected payoffs that are about 97 % of the expected payoff under the optimal strategy, about 5 percentage points more than displays without uncertainty. »*

**Et le classement des formats, verbatim** : *« these displays lead to expected payoffs that are higher than lower-fidelity and/or less perceptually effective representations, like **text, intervals, or PDFs**, by anywhere from about 1 to 5 percentage points. »*

### 2.2 Pourquoi ça marche : le cadrage en fréquence

**Kay, Kola, Hullman & Munson (2016)**, *When (ish) is My Bus?*, CHI '16 ([ACM](https://doi.org/10.1145/2858036.2858558)) :

> Les quantile dotplots **réduisent la variance des estimations probabilistes d'environ 1,15×** par rapport aux graphes de densité, et facilitent une estimation plus confiante.

Le mécanisme proposé : **compter des points** au lieu de comparer des aires. Quand l'intervalle est près du bord, le **subitizing** (reconnaissance instantanée de petits nombres) prend le relais.

### 2.3 Ajouter la moyenne **dégrade** les décisions

**Kale, Kay & Hullman (2020)**, *Visual Reasoning Strategies for Effect Size Judgments and Decisions*, IEEE TVCG ([papier](https://www.mjskay.com/papers/infovis2020-uncertainty-decision-making.pdf)) :

> *« Adding means to uncertainty visualizations has **small biasing effects on both magnitude estimation and decision-making**, consistent with **discounting uncertainty**. »*
>
> *« Quantile dotplots lead to the least bias in magnitude estimation, but **other visualizations lead to the least bias in decision-making**. »*
>
> *« Uncertainty visualizations which are optimally designed in theory may not be the most effective in practice because of the ways that users **satisfice with heuristics**. »*

⚠️ **Résultat contre-intuitif et important** : afficher la moyenne **à côté** de l'incertitude pousse à l'ignorer. C'est exactement notre problème aujourd'hui : le chiffre est énorme, la plage est petite et grise.

**À haute variance**, verbatim : *« No visualization design we tested **eliminated bias** in decision-making at higher variance. »* — c'est notre cas quand l'IC95 est large (`Hs100` ± 25 %).

### 2.4 Le format « 85 % des chances que… » : ce que la recherche en dit

**Hills, Herzog et al. / revue systématique des termes de probabilité verbale** ([PMC](https://ncbi.nlm.nih.gov/pmc/articles/11067312)) — cinq termes ont reçu une **interprétation numérique stable** :

| Terme | Interprétation | Fourchette |
|---|---|---|
| « Très probable » | **90 %** | 80 – 95 % |
| « Probable » | **70 %** | 60 – 80 % |
| « Possible » | **40 %** | 30 – 60 % |
| « Peu probable » | **20 %** | 10 – 30 % |
| « Très peu probable » | **10 %** | 5 – 15 % |

Et la recommandation opérationnelle : *« Probability terms should be presented with their **corresponding numeric ranges** during discussions… Numeric values should be presented as **X-in-100 natural frequency statements**, even for low values; and not as percentages, X-in-1000, X-in-Y, odds, fractions, 1-in-X. »*

⚠️ **Pour nous** : ne jamais écrire « probable » ou « défavorable » seul. **Toujours le couple (terme + nombre)**, et en fréquence naturelle (`1 essai sur 10`) plutôt qu'en pourcentage.

### 2.5 La valeur absolue avant la visualisation : les pictogrammes

**Fagerlin, Zikmund-Fisher & Ubel (2011)**, *Helping Patients Decide: Ten Steps to Better Risk Communication* ([JNCI](https://doi.org/10.1093/jnci/djr318)) — dix méthodes **empiriquement démontrées**. Trois nous concernent :

> **Rec. 2** : *« Present data using **absolute risks**. »*
> **Rec. 3** : *« Present information in **pictographs** if you are going to include graphs. »*
>
> *« A growing body of research has conclusively shown that when communicating individual statistics, pictographs are **more quickly and better comprehended** than other graphical formats. »*

Et le piège du temps : *« a risk is defined as the ratio of events observed to the total population size **during a certain period**… people tend to **perceive a treatment to be more effective when its risk reduction is shown in a 15-year survival curve graphic instead of a 5-year curve**. »*

⚠️ **Pour nous** : `Hs100` **doit** s'afficher avec sa période. « Hs = 6,269 m » sans « période de retour 100 ans » est exactement le défaut que la recherche décrit.

### 2.6 La confiance qualitative **et** quantitative

**Kale, Kay, [et al.] 2020 Frontiers in Psychology**, *Uncertain About Uncertainty* ([Frontiers](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2020.579267/full)) :

> *« participants utilize **both direct quantitative uncertainty and indirect qualitative uncertainty** when conveyed as quantile dotplots and forecaster confidence. »*
>
> *« Based on the findings from both experiments, we recommend that forecasters present **qualitative expressions of model confidence whenever possible alongside quantified uncertainty**. »*

**C'est exactement notre architecture** : `Plage` (quantitatif) + `BiaisConnu` (qualitatif). La recherche dit qu'il faut **les deux** — nous les avons. **Il faut juste les rendre visibles ensemble.**

### 2.7 Ce qui ne marche pas

- **Les intervalles seuls** : *« static interval plots, such as the ubiquitous 95 % confidence interval, can lead to **errors and biases** »* (Frontiers, citant Belia et al. 2005 ; Joslyn & LeClerc 2012 ; Padilla et al. 2017).
- **Le texte** : *« verbal descriptions led to **significantly higher estimations of risk** compared to the other two formats »* (étude des risques médicamenteux, [PubMed](https://pubmed.ncbi.nlm.nih.gov/18992183/)). Le texte **exagère systématiquement**.
- **Les PDF/densités** : battus par les dotplots et les CDF.
- **Les barres d'erreur** : Kale et al. montrent que les observateurs **ont besoin de plus de preuve** pour juger un trend avec des barres d'erreur qu'avec des HOPs.

---

## 3. Le verdict dans les systèmes de décision — et le coût du trop d'alarmes

### 3.1 Les chiffres de l'alarme fatigue — vertigineux

| Mesure | Valeur | Source |
|---|---|---|
| Alarmes par lit et par jour (Johns Hopkins, 2 ICU) | **317** et **771** | [ECRI / Johns Hopkins](https://members.ecri.org/guidance/a-comprehensive-study-of-alarm-fatigue-johns-hopkins-hospital-s-award-winni) |
| Alarmes **non actionnables** | **74 – 99 %** | [Revue systématique, PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC4778561) |
| Faux positifs sur alarmes d'arythmie annotées (12 671) | **88,8 %** | [Drew et al. 2014, PLoS ONE](https://pubmed.ncbi.nlm.nih.gov/25338067/) |
| Alarmes VT vraies non soutenues assez longtemps | **93 %** | idem |
| Décès rapportés à la FDA liés aux alarmes (2005-2008) | **566** | [NCBI NBK555522](https://www.ncbi.nlm.nih.gov/books/NBK555522/) |
| ECRI « top hazard » : alarmes | **chaque année depuis 2011** (n°1 en 2012 et 2014) | idem |

**Et la relation causale mesurée** [PMC4778561] : *« Voepel-Lewis and colleagues found that nurse responses were **slower** to patients with the **highest quartile of alarms (57,6 secondes)** compared to those with the lowest (**45,4 s**) or medium (42,3 s) quartiles (P=0,046). »*

**Une alarme de plus dégrade la réponse aux autres.** Ce n'est pas une opinion, c'est mesuré.

### 3.2 Les interventions qui marchent — avec leurs chiffres

| Intervention | Effet mesuré | Source |
|---|---|---|
| Seuil SpO₂ abaissé 90 % → 88 % | **−45 %** d'alarmes | [AAMI](https://array.aami.org/doi/10.2345/0899-8205-45.s1.46) |
| Seuil SpO₂ abaissé 90 % → 85 % | **−75 %** | idem |
| **88 % + délai 15 s** | **−85 %** | idem |
| 88 % + délai 15 s, sur 250 alarmes/j | **250 → 38/j** (÷6) | idem |
| RCT : SpO₂ 85 % au lieu de 90 % | **−61 %** d'alarmes | PMC4778561 |
| Alarme VT limitée aux ≥ 10 s | **−85 %** de vraies alarmes VT (sans perte clinique) | Drew et al. 2014 |
| Programme Johns Hopkins complet | **−24 à −74 %** par unité | [CMAJ](https://www.cmaj.ca/content/186/3/178) |

⚠️ **Mais** [PMC4778561] : *« widening alarm parameters and implementing alarm delays had **mixed safety outcomes** »*. Le RCT sur SpO₂ 85 % a produit **significativement plus de vraies hypoxémies** (p=0,001). **Réduire les alarmes peut manquer des événements.**

### 3.3 La hiérarchie qui gouverne ces systèmes

**Trois niveaux, standard de fait** [AAMI, revue intégrative](https://array.aami.org/doi/full/10.2345/0899-8205-46.4.268) :

> *« Audible alarms are delineated as **high, medium, and low priority**. High-priority alarms indicate an **urgent situation requiring immediate attention**; medium-priority alarms indicate a **dangerous situation requiring a quick response**; and low-priority alarms indicate that **attention is needed**. »*

Dans la table de Drew et al. (UCSF) : `Warning`, `Advisory`, `Message`. Et **chaque niveau a un son ET un comportement visuel distincts** — jamais la couleur seule.

**Et une règle indispensable** [PMC4778561] : la distinction entre **invalide (faux)** et **valide mais non actionnable (nuisance)**. ⚠️ **Nous avons les deux sans les nommer** : un `[NV]` est un résultat **invalide** ; un résultat `[L]` hors domaine est **valide mais non actionnable**. **Ils doivent avoir des traitements visuels différents.**

---

## 4. Ce qui est faisable en egui 2D — trois propositions concrètes

> **Chaque proposition ci-dessous est ancrée sur une mesure du §2 ou du §3. Aucune n'est une préférence esthétique.**

### Proposition 1 — `[NV]` : le rendre **impossible à lire comme un résultat**

**Ce que la recherche dit** :
- Les **pictogrammes / fréquence** sont compris plus vite et mieux que les graphiques et le texte (Fagerlin et al., rec. 3).
- Un format **distributionnel** bat un format **résumé** : quantile dotplots et densités produisent des jugements plus précis que *mean plots* ([Castro et al. 2021](https://spencercastro.com/assets/publications/Castro_Hosseinpour_Quinan_Padilla_2021.pdf)).
- Les formats **textuels** exagèrent la perception du risque ([PubMed 18992183](https://pubmed.ncbi.nlm.nih.gov/18992183/)).

**Concrètement, en egui 2D** :

1. **Le chiffre `[NV]` n'est plus un nombre.** Il est remplacé par le glyphe `—` (tiret cadratin) accompagné de la phrase **« valeur non vérifiée »**, en corps de texte normal — **pas en petit gris**. Un lecteur qui balaie l'écran *ne peut pas* lire un chiffre, parce qu'il n'y en a pas.
   *Base mesurée* : Fagerlin rec. 2 (risques absolus en fréquence) + le fait que le texte seul exagère → on ne met **ni** chiffre **ni** texte ambigu.

2. **Un bandeau plein largeur, pas une ligne de note.** Hauteur ≥ 3 lignes de texte, fond `ERREUR`, texte `TEXTE` (contraste maximal). **C'est le niveau « high priority » du §3.3**, et il ne doit exister que sur ce cas.

3. **La marque `[NV]` est répétée dans le libellé du panneau**, pas seulement sous le chiffre : `RÉSULTAT — NON VÉRIFIÉ`. *Base* : TASCopilot, « le modèle explique mais n'approuve pas » → le panneau se nomme lui-même comme non approuvé.

4. ⚠️ **Ce qu'il ne faut pas faire** : afficher le nombre `[NV]` en petit avec la marque à côté. Kale et al. 2020 le montre : **la moyenne ajoutée à une incertitude est « discountée »** ; ici, le nombre ajouté à la marque sera « discounté » de la même façon.

**Restriction technique egui** : `RichText` + `Frame::fill` + `Frame::stroke`. Aucune animation nécessaire. **Coût d'implémentation : faible.**

---

### Proposition 2 — **la plage** : ne pas la mettre *à côté* du chiffre, la mettre **dessous, et en fréquence**

**Ce que la recherche dit** :
- Ajouter la moyenne **à côté** de l'incertitude **biaise** les décisions et conduit à **discount the uncertainty** (Kale et al. 2020).
- Le format **fréquence** (compter des points) réduit la variance des estimations de **1,15×** (Kay et al. 2016) ; le dotplot 50 points donne **97 % de l'optimum** (Fernandes et al. 2018).
- **Aucune** visualisation testée n'élimine le biais à **haute variance** (Kale et al. 2020).

**Concrètement, en egui 2D** :

1. **Le chiffre reste seul sur sa ligne**, grand, sans plage à sa droite. **C'est le changement le plus important** et il est directement appuyé par Kale 2020.

2. **Sous le chiffre, une bande de 40 points** (`q ∈ {2,5 %, …, 97,5 %}`) dessinée comme un **quantile dotplot** : largeur = `Rect` du panneau, 40 cercles de rayon ~4 px empilés en colonnes. Le point correspondant à la valeur courante est **accentué**.
   *Base* : Fernandes 2018 (97 % de l'optimum, +5 pts), Kay 2016 (÷1,15 sur la variance).

3. **À droite de la bande, en texte normal** : `82 chances sur 100 que Hs ≤ 6,9 m`. **Format fréquence naturelle `X sur 100`**, pas `82 %`.
   *Base* : revue systématique des termes de probabilité ([PMC 11067312](https://ncbi.nlm.nih.gov/pmc/articles/11067312)) — « X-in-100 natural frequency statements … **and not** as percentages ».

4. **Si `plage.niveau` est large** (IC95 ± >20 %), un **second bandeau de niveau « advisory »** (pas « high priority ») : `Plage large : décision sensible aux entrées`. *Base* : Kale 2020 — à haute variance, **aucun** design n'élimine le biais, donc il faut **le dire** plutôt que le corriger par le dessin.

**Restriction technique egui** : `Painter::circle_filled` dans un `allocate_painter`. 40 à 50 cercles = coût de peinture négligeable. Animation : **aucune** (les HOPs, qui sont animés, ont un avantage mesuré mais un coût d'implémentation élevé et une lisibilité incertaine à faible variance).

---

### Proposition 3 — le **verdict** : trois niveaux, jamais la couleur seule

**Ce que la recherche dit** :
- Trois niveaux `Warning` / `Advisory` / `Message` sont le standard ([AAMI](https://array.aami.org/doi/full/10.2345/0899-8205-46.4.268)), **chacun avec un son ET un comportement visuel distincts**.
- **74 à 99 %** des alarmes sont non actionnables ; **une alarme de plus ralentit la réponse aux autres** (57,6 s vs 45,4 s, p=0,046).
- Un **délai** (15 s) réduit de **85 %** les alarmes ([AAMI 2011](https://array.aami.org/doi/10.2345/0899-8205-45.s1.46)) — mais les résultats de sécurité sont **mitigés** (PMC4778561).
- Le NIST exige de **nommer la règle de décision** et d'estimer le risque (fausse acceptation / faux rejet).

**Concrètement, en egui 2D** — et c'est la proposition la plus structurelle :

1. **Le verdict n'est plus une phrase, c'est une ligne structurée** :
   ```
   NE TIENT PAS           q = 0,306 m³/s/m  >  seuil 0,100 l/s/m
   └ règle : comparaison directe, Rc saisi [NV]      └ marge : ×3,06
   ```
   *Base* : NIST SOP-1 — la déclaration de conformité **doit** identifier les résultats concernés et la règle appliquée.

2. **Trois niveaux visuels, avec redondance** (jamais la couleur seule) :

   | Niveau | Couleur | Forme | Texte |
   |---|---|---|---|
   | **Warning** (verdict défavorable **et** `[NV]` dans les entrées) | `ERREUR` | bordure 3 px **+** glyphe `⛔` **+** texte `NE TIENT PAS` | — |
   | **Advisory** (verdict défavorable, entrées `[L]`/`[C]`) | `AVERTISSEMENT` | bordure 2 px **+** glyphe `⚠` **+** texte | — |
   | **Message** (verdict favorable) | `TEXTE` | bordure 1 px, glyphe `✓` | — |

   *Base* : AAMI — les niveaux ont **typiquement** un son distinct ; en 2D on substitue la **forme + le glyphe**. Et `NE TIENT PAS` est **toujours écrit**, jamais remplacé par l'icône seule.

3. **Distinguer « invalide » de « non actionnable »** (§3.3) : une entrée `[NV]` rend le verdict **invalide** (Warning) ; un résultat `[L]` **hors domaine** rend le verdict **valide mais non actionnable** (Advisory). Aujourd'hui nous n'avons qu'un seul niveau.

4. ⚠️ **Ce qu'il ne faut pas faire** : un voyant clignotant ou une animation d'alerte. La recherche montre que **l'excès d'alerte dégrade la réponse** (57,6 s vs 45,4 s) et que le **délai** est efficace précisément parce qu'il **retire** des alarmes. Pour nous : **pas d'animation**. Un verdict stable et lisible.

**Restriction technique egui** : `RichText` + glyphes Unicode dans la police par défaut. Vérifier la présence de `⛔`/`⚠`/`✓` dans `theme::police_*` — sinon utiliser des `Painter::rect_stroke` dessinés.

---

## 5. Ce que la recherche ne dit pas — et qu'il ne faut pas inventer

| Question | État |
|---|---|
| Une **étude contrôlée** sur l'affichage de marques de provenance `[V]/[L]/[C]/[NV]` dans un outil d'ingénierie | **NON TROUVÉE.** Les études de provenance portent sur des **graphes** (PROV), pas sur des **étiquettes visuelles** |
| Un seuil mesuré « à partir de quelle largeur de plage faut-il alerter » | **NON TROUVÉ.** Kale 2020 dit seulement qu'à haute variance **aucun** design n'élimine le biais |
| Une comparaison quantile dotplot **vs** intervalle **dans un contexte d'ingénierie de structures** | **NON TROUVÉE.** Toutes les études sont en transport, santé ou météo |
| Le taux de fausse acceptation acceptable pour un concept de NIST | **NON TROUVÉ** dans SOP-1. Le NIST **exige** de le déclarer, pas de le fixer |
| Un équivalent d'« alarm fatigue » mesuré pour les **avertissements de modèle** en ingénierie | **NON TROUVÉ** |

⚠️ **Conséquence** : nos trois propositions sont **des transpositions**, appuyées sur des mesures faites **dans d'autres domaines**. Elles doivent être **testées sur nos utilisateurs** (l'ingénieur du LEM), pas adoptées sur la foi de la littérature. Ce que nous pouvons affirmer : **ces formats sont supérieurs dans les contextes où ils ont été mesurés**. Ce que nous ne pouvons pas affirmer : **qu'ils le seront chez nous**.

---

## 6. Sources

**Métrologie et provenance**
- NIST, *SOP 1 — Calibration Certificate Preparation*, 2019 — https://www.nist.gov/system/files/documents/2019/05/13/sop-1-calibration-certificate-preparation-20190506.pdf
- IMEKO TC6, *Provenance information in metrological traceability*, 2025 — https://doi.org/10.21014/tc6-2025.043
- MDPI, *Provenance in the Context of Metrological Traceability*, 2024 — https://www.mdpi.com/2673-8244/5/3/52
- IMEKO, *Tracking and viewing modifications in digital calibration certificates*, 2023 — https://doi.org/10.21014/actaimeko.v12i1.1407
- arXiv, *Data provenance, curation and quality in metrology*, 2102.08228 — https://ar5iv.labs.arxiv.org/html/2102.08228

**Incertitude visuelle — études contrôlées**
- Fernandes, Walls, Munson, Hullman & Kay, *Uncertainty Displays Using Quantile Dotplots or CDFs Improve Transit Decision-Making*, CHI 2018 — https://www.mjskay.com/papers/chi2018-uncertain-bus-decisions.pdf
- Kay, Kola, Hullman & Munson, *When (ish) is My Bus?*, CHI 2016 — https://doi.org/10.1145/2858036.2858558
- Kale, Kay & Hullman, *Visual Reasoning Strategies for Effect Size Judgments and Decisions*, TVCG 2020 — https://www.mjskay.com/papers/infovis2020-uncertainty-decision-making.pdf
- Kale, Nguyen, Kay & Hullman, *Hypothetical Outcome Plots Help Untrained Observers Judge Trends in Ambiguous Data*, TVCG 2019 — https://idl.cs.washington.edu/files/2019-HOPsTrends-InfoVis.pdf
- Castro, Hosseinpour, Quinan & Padilla, *Examining Effort in 1D Uncertainty Communication*, TVCG 2021 — https://spencercastro.com/assets/publications/Castro_Hosseinpour_Quinan_Padilla_2021.pdf
- Hullman, Kale & Kay, *In Pursuit of Error: A Survey of Uncertainty Visualization Evaluation*, InfoVis 2019 — https://idl.cs.washington.edu/files/2019-UncertaintyEval-InfoVis.pdf
- *Uncertain About Uncertainty*, Frontiers in Psychology 2020 — https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2020.579267/full
- *Visual Encodings of Temporal Uncertainty*, PubMed 26529717 — https://pubmed.ncbi.nlm.nih.gov/26529717/

**Communication du risque**
- Fagerlin, Zikmund-Fisher & Ubel, *Helping Patients Decide: Ten Steps to Better Risk Communication*, JNCI 2011 — https://doi.org/10.1093/jnci/djr318
- *Verbal Probability Terms for Communicating Clinical Risk — a Systematic Review* — https://ncbi.nlm.nih.gov/pmc/articles/11067312
- *Perceived risk of medicine side effects: verbal descriptors, percentages and natural frequencies*, PubMed 18992183 — https://pubmed.ncbi.nlm.nih.gov/18992183/
- Hills et al., *Reducing the Influence of Anecdotal Reasoning*, Med Decis Making 2005 — https://doi.org/10.1177/0272989x05278931

**Verdict, alarmes**
- NCBI NBK555522, *Alarm Fatigue — Making Healthcare Safer III* — https://www.ncbi.nlm.nih.gov/books/NBK555522/
- Drew et al., *Insights into the Problem of Alarm Fatigue with Physiologic Monitor Devices*, PLoS ONE 2014 — https://pubmed.ncbi.nlm.nih.gov/25338067/
- *Systematic review of physiologic monitor alarm characteristics and pragmatic interventions*, PMC4778561 — https://pmc.ncbi.nlm.nih.gov/articles/PMC4778561/
- AAMI, *An Evidence-Based Approach to Reduce Nuisance Alarms and Alarm Fatigue* — https://array.aami.org/doi/10.2345/0899-8205-45.s1.46
- AAMI, *Monitor Alarm Fatigue: An Integrative Review* — https://array.aami.org/doi/full/10.2345/0899-8205-46.4.268
- CMAJ, *Alarm fatigue a top patient safety hazard* — https://www.cmaj.ca/content/186/3/178
- ECRI, *A Comprehensive Study of Alarm Fatigue — Johns Hopkins* — https://members.ecri.org/guidance/a-comprehensive-study-of-alarm-fatigue-johns-hopkins-hospital-s-award-winni

**arXiv**
- TASCopilot (provenance-preserving scientific assistant), 2611.13374, 2026-11-09 — http://arxiv.org/abs/2611.13374v1
- Adaptive Uncertainty Visualization With jk-Plots, 2610.31050, 2026-10-22 — http://arxiv.org/abs/2610.31050v1
- How Data Journalists Visualize Uncertainty, 2611.03018, 2026-11-02 — http://arxiv.org/abs/2611.03018v1
- Visualizing Uncertainty-to-Action Composition for Human Oversight, 2608.16428, 2026-08-17 — http://arxiv.org/abs/2608.16428v1
- Communicating Uncertainty in AI-Supported Nurse Scheduling, 2610.18679, 2026-10-13 — http://arxiv.org/abs/2610.18679v1
- Towards Trustworthy AI-Enabled Emergency Medical Dispatch, 2610.31944, 2026-10-22 — http://arxiv.org/abs/2610.31944v1
