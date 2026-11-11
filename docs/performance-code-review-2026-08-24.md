# Rapport Performance et Qualite - SBG Ops Dashboard

Date: 2026-08-24
Scope: application web desktop, ecran Live, rendu 3D Three.js, graphes canvas, build Vite.

## Conclusion Executive

L'application etait lourde pour trois raisons principales:

1. Le rendu 3D Three.js etait dans le chemin principal de l'ecran Live.
2. La scene WebGL animait comme une vue premium alors que l'app sert d'instrument de mesure.
3. Les graphes canvas et l'horloge React imposaient du travail regulier meme quand l'operateur lit seulement les valeurs.

Les corrections appliquees gardent le design professionnel et les donnees scientifiques intactes. Elles reduisent la pression GPU/CPU et structurent le bundle pour que le navigateur parse moins de code applicatif au demarrage.

## Changements Appliques

### 1. Build plus leger et plus cacheable

Fichier: `apps/web/vite.config.ts`

Le bundle Vite est maintenant decoupe en chunks explicites:

- `vendor-three`: moteur 3D live.
- `vendor-three-export`: export GLB optionnel.
- `vendor-react`: React et React DOM.
- `vendor-icons`: icones Lucide.
- `index`: code applicatif.

Impact build observe:

- `index`: 154.37 kB, gzip 47.98 kB.
- `vendor-three`: 551.53 kB, gzip 139.72 kB.
- `vendor-react`: 193.83 kB, gzip 60.55 kB.
- `vendor-icons`: 19.00 kB, gzip 4.14 kB.
- `vendor-three-export`: 35.25 kB, gzip 10.51 kB, charge seulement par l'export GLB.

Avant ce passage, le chunk principal etait autour de 955 kB minifie. Apres decoupage, le code applicatif principal est autour de 154 kB.

### 2. Export GLB sorti du chemin Live

Fichier: `apps/web/src/ship3d/vessel/createTestVessel.ts`

`GLTFExporter` n'est plus importe statiquement. Il est charge par import dynamique uniquement quand `exportGLB()` est appele.

Pourquoi c'est mieux:

- l'ecran Live ne paie pas le cout de l'export quand il ne l'utilise pas;
- le comportement public `exportGLB()` reste disponible;
- le code optionnel est visible dans le build comme chunk separe.

### 3. Profil 3D terrain plus sobre

Fichier: `apps/web/src/ship3d/scene/renderProfile.ts`

Le profil 3D reste en mode terrain:

- eau `field`;
- reflexion planaire desactivee;
- antialias desactive;
- shadow map desactivee;
- DPR 3D limite a 1.2;
- FPS maximum passe de 30 a 24.

Pourquoi c'est mieux:

- moins de frames GPU par seconde;
- moins de pixels a rendre sur ecrans haute densite;
- moins de passes de rendu couteuses;
- la vue reste lisible comme instrument, sans viser un rendu cinema.

### 4. Graphes canvas moins couteux

Fichiers:

- `apps/web/src/lib/traceRenderProfile.ts`
- `apps/web/src/components/TelemetryGraphs.tsx`

Les six graphes canvas plafonnent maintenant leur DPR a 1.25. Sur un ecran DPR 2, cela evite de dessiner quatre fois plus de pixels pour de petits graphes instrumentaux.

Effet attendu:

- moins de travail canvas par redraw;
- meilleure fluidite quand le curseur ou les donnees changent;
- lisibilite conservee car les graphes sont petits et decimes.

### 5. Horloge React moins agressive

Fichier: `apps/web/src/lib/useDerivedTelemetry.ts`

L'horloge shell passe de 250 ms a 500 ms.

Pourquoi c'est mieux:

- le shell React re-render deux fois moins souvent;
- les ages de canaux restent mis a jour avant le seuil stale de 1 seconde;
- l'information operationnelle reste correcte.

## Revue Qualite

### Points corriges

- Travail WebGL limite par profil central teste.
- Travail canvas limite par profil central teste.
- Bundle principal separe des grosses dependances.
- Export GLB optionnel rendu lazy.
- Tests ajoutes pour eviter une regression performance invisible.

### Points restants a surveiller

- `vendor-three` reste au-dessus de 500 kB parce que Three.js et les modules 3D live restent necessaires a l'ecran Live.
- Une optimisation future plus forte serait de lazy-loader toute la scene 3D apres le premier paint, mais cela changerait le comportement de chargement visible.
- Les six graphes partagent encore le curseur temporel; c'est bon pour l'analyse, mais chaque mouvement de curseur peut redessiner plusieurs facets.

## Validation

Commandes executees:

- `npm run test -w apps/web -- src/build/chunkPlan.test.ts src/lib/traceRenderProfile.test.ts src/lib/useDerivedTelemetry.test.ts src/ship3d/scene/renderProfile.test.ts src/components/AppShell.render.test.tsx src/ship3d/engineering/waterlineMath.test.ts src/ship3d/scene/viewPresetMath.test.ts`
  - Resultat: 7 fichiers de tests passes, 59 tests passes.
- `npm run typecheck -w apps/web`
  - Resultat: passe.
- `npm run build -w apps/web`
  - Resultat: passe.

Note: Vite garde un warning sur `vendor-three` > 500 kB. Le warning est attendu: le moteur 3D live reste gros, mais il est maintenant separe du chunk applicatif et l'export optionnel est sorti.
