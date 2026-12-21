# PRODUCT — LEM, Plateforme d'études maritimes

> Contexte métier initial. Pour le périmètre actuel : [cahier des charges](docs/CAHIER_DES_CHARGES.md) et [pilotage](docs/PILOTAGE.md).

> Outil **interne** au Laboratoire d'Études Maritimes (Alger). Décision LEM du
> 11/11/2026. Pas un produit commercial : un instrument de travail.

## Ce que c'est

Un **banc de réponse** pour l'ingénieur côtier du LEM. Il pose un état de mer et
la géométrie d'un ouvrage, et l'outil rend **un chiffre, sa plage, sa provenance,
et un verdict**.

## La question à laquelle il répond

> **Cet ouvrage tient-il debout sous cet état de mer ?**

Rien d'autre n'est le sujet. Tout le reste — l'interface, les documents, les
audits — existe pour rendre cette phrase défendable.

## Le principe non négociable

**Prouver qu'on ne fabrique pas le chiffre.**

Une valeur absente est **absente**. Elle ne devient jamais `0`, jamais un défaut,
jamais une estimation silencieuse. Cinq marques accompagnent chaque nombre :

| Marque | Sens |
|---|---|
| `[V]` | vérifié en ligne, URL citée |
| `[L]` | lu dans un ouvrage, page citée |
| `[C]` | calculé par le dépôt, test qui le prouve |
| `[F]` | lu dans un fichier de données versionné |
| `[NV]` | hypothèse — **jamais un résultat** |

Un `[NV]` ne peut pas être présenté comme un acquis. `Resultat::new` le refuse
par construction.

## Qui s'en sert, dans quelles conditions

**Un ingénieur du LEM, à son bureau**, sur un poste modeste (Intel HD 4600,
1366×768). Il prépare une note, un chiffrage, un avis sur un ouvrage. Il tape des
cotes relevées sur plan, choisit un site, lit un verdict, l'emporte.

**Ce qu'il ne doit jamais faire sans le savoir :** présenter un chiffre que
l'outil lui-même juge non vérifié.

## Les quatre choses qui comptent, dans l'ordre

1. **Le chiffre** et le **verdict** — le livrable
2. **La plage** et l'**IC95** — ce qu'on peut en dire
3. **La provenance** — d'où il sort
4. **Ce qui manque** — ce que l'outil ne sait pas

## Périmètre

Six domaines visés : protection côtière, ports, tenue de navire, sablettes,
barrages, dessalement.

**Un seul est calculable aujourd'hui :** la protection côtière (EurOtop +
Van der Meer + Morison). Les cinq autres sont affichés **grisés avec leur
raison** — pas cachés, pas simulés.

## Ce que l'outil n'est pas

- Pas un CFD
- Pas un jumeau numérique temps réel
- Pas un substitut au bassin à houle — il ne vaut pas validation
- Pas un générateur de rapport automatique qui masquerait les manques

## Contraintes

- **Hors ligne**, entièrement (aucune crate réseau)
- **Moins de 2 s** par prédiction (mesuré : 2,14 µs)
- **En français**
- Poste de travail modeste, écran 1366×768, clavier souris

## Vocabulaire système

« L'outil », « la plateforme », « le banc ». Jamais « l'app », jamais « le
produit ». Les grandeurs gardent leur symbole d'ingénieur : `Hm0`, `Tm-1,0`,
`cot α`, `Rc`, `Dn50`, `Δ`, `Sd`, `ξ`.
