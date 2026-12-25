# Réception d'un levé traité | J1.2

**Objet :** confronter la grille du site avant travaux à une coupe et à des points témoins. Ce contrôle ne porte ni sur le fond après dragage, ni sur les ouvrages, ni sur la réponse hydraulique. Il ne qualifie pas à lui seul un site.

## Essai sur PC en trois minutes

1. Dans **Nouvelle étude maritime**, choisir le port et importer [port_pilote.csv](../crates/engine/tests/fixtures/port_pilote.csv). C'est un fond fictif à −8 m ZH, de 252 × 252 m. Utiliser le fichier du dépôt sans le réenregistrer.
2. Dans **Coupe et points témoins**, importer [port_pilote.controle.json](../crates/engine/tests/fixtures/port_pilote.controle.json). Déplier la ligne de synthèse. Les trois points de coupe ont un écart nul. Au témoin T1 : −8 − (−7,98) = **−0,02 m**. Sur les quatre points, biais −0,005 m, racine de l'erreur quadratique moyenne 0,01 m. La limite fictive est 0,05 m.
3. Dans une copie de la fiche, remplacer uniquement la cote T1 par −7,80. Réimporter la copie : l'écart vaut −0,20 m. T1 est signalé et **Ouvrir le terrain** est bloqué. Revenir à la fiche d'origine pour poursuivre. Ne jamais modifier une vraie mesure pour faire passer un contrôle.
4. Ouvrir le terrain puis enregistrer une révision dans **Études et révisions**. Rouvrir cette révision : le contrôle est recalculé à partir des fichiers archivés. Le détail est consultable sous **Mer et fonds**. Les fichiers externes ne sont plus nécessaires au rejeu ; conserver néanmoins les originaux et les justificatifs hors Git.

## Remise par le laboratoire

Avant toute comparaison, convenir par écrit de l'emprise et des stations, de la tolérance verticale absolue et de la méthode de contrôle. Le responsable de la mission choisit des points indépendants de la fabrication de la grille, au moins un par zone sensible. **Ne pas recopier les cotes interpolées de l'application dans la fiche.** La tolérance d'exemple n'est pas une recommandation.

- Livrer le [CSV régulier](LEM_SITE_MOTEUR_UNIQUE.md#2-contrat-du-levé) traité, autorisé et en UTF-8. Axe Z horizontal croissant du large vers le rivage ; altitude en mètres ZH positive vers le haut. Convertir les profondeurs et réaliser les transformations de repères en amont. Ni les longitudes/latitudes ni les exports sonar bruts ne sont acceptés.
- Importer le CSV, puis télécharger le **Modèle de contrôle JSON** (icône de téléchargement de la ligne de contrôle). Le moteur fournit l'empreinte du CSV exact. Un changement, même de fins de ligne, demande de vérifier la source et de refaire le rattachement. Sur Windows, contrôle indépendant : `Get-FileHash -Algorithm SHA256 .\leve.csv`.
- Compléter la fiche UTF-8 avec des nombres JSON (point décimal, sans guillemets), pas de valeur nulle, ni commentaire. Limite : 256 Kio. Les champs de texte acceptent 255 octets chacun, sans saut de ligne. La fiche est jointe au CSV, pas insérée dans ses colonnes.

| Champ | Contenu attendu |
| --- | --- |
| `schema`, `leve_sha256` | Version 1 et empreinte hexadécimale en minuscules. |
| `source`, `date_leve` | Campagne, organisme et révision de traitement ; date du levé AAAA-MM-JJ. |
| `repere_horizontal` | Système source et orientation des axes préparés ; référencer le document de transformation si nécessaire. |
| `rattachement_zh` | Référence verticale locale, repère matérialisé, lien NGA/ZH, signe et correction déjà appliquée. |
| `origine_controles` | Identifier le document ou jeu de mesures indépendant et sa version. |
| `emprise` | Limites X et Z en mètres **dans le repère du CSV** et nombres de nœuds par axe selon le plan de livraison. Comparaison des limites à 10⁻⁶ m près (tolérance informatique, pas instrumentale). |
| `tolerance_m` | Écart vertical absolu maximal en mètres, strictement positif, arrêté avant examen des résidus. |
| `profil` | Au moins trois stations à X constant et Z strictement croissant. Chaque station a un identifiant, X, Z et une cote ZH. |
| `temoins` | Au moins un point de X différent de celui de la coupe. Même format. Identifiants et positions uniques ; 1 024 stations au total au maximum. |

## Calcul et lecture des écarts

Le moteur soustrait le centre de la grille aux coordonnées horizontales du fichier. Il utilise ensuite la même interpolation bilinéaire que le terrain initial du moteur. Il ne prolonge pas la grille au-delà du levé. Une discontinuité verticale ou un quai ne doit pas être interprété comme une surface lisse sur la foi de cette interpolation.

Pour chaque station : `e = cote_grille − cote_reference`. Un écart positif place le fond calculé plus haut que le témoin. Les valeurs affichées sont arrondies ; la décision se prend sur les valeurs non arrondies, avec une marge uniquement pour l'arithmétique flottante. La limite est inclusive.

- **Biais** : somme des écarts divisée par le nombre total de stations. Des écarts opposés peuvent s'annuler.
- **RMSE** : racine carrée de la moyenne des carrés des écarts. Chaque station a le même poids, quelle que soit la densité de la coupe.
- **Maximum absolu** : plus grand |e|. Une seule station au-delà de la limite bloque la sauvegarde et le calcul avec cette fiche. Le détail reste visible pour investigation. Une fiche incohérente est rejetée avant comparaison.

Sans fiche, seule la voie exploratoire existante est disponible. L'application ne prouve pas l'indépendance des mesures, l'authenticité du dossier, la justesse du datum ni la couverture de toutes les zones. Les libellés de repères sont déclaratifs, sans reprojection. Refaire le contrôle avec le vrai levé, les plans cotés et les tolérances approuvées au LEM avant réception P01. Le rapport spatial reste suspendu.
