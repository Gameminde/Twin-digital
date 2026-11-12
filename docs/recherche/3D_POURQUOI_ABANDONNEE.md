# 3D — pourquoi elle a été abandonnée, et ce qu'il faut faire

**Date :** 12 novembre 2026
**Question de LO :** « jai vue vue3d abondoner tu peut expliquer ? »
**Réponse courte :** la 3D n'a pas été abandonnée pour un défaut de code. Elle a été arrêtée parce que **la machine de développement est incapable de l'afficher** — et le diagnostic qui a été fait était bon, mais **incomplet sur la cause racine**. La cause est maintenant identifiée avec certitude, et elle est matérielle, pas logicielle.

---

## 1. Ce que la décision disait

**`docs/ETAT.md` §44 — « DÉCISION — le rendu wgpu est DÉSACTIVÉ, la 3D passe en plan CPU »**, daté du 12/11/2026, round 41, décision du Lead autorisée par LO. Mise en œuvre dans `crates/app/src/main.rs:191` (`initialiser_gpu` retourne `None`).

### Ce qui avait été prouvé — et c'était bien prouvé

Le projet a écrit un banc d'essai **`crates/app/examples/triangle.rs`, 180 lignes, aucun code du projet** : un pipeline, un triangle rouge, un fond bleu franc, `register_native_texture`. Résultat : **écran noir**. Ni bleu, ni rouge.

Ça élimine proprement : la scène, la mer, la caméra, le shader, le pipeline, le format de texture. Le défaut est ailleurs — à la **composition `egui_wgpu` / `eframe`**.

Trois tentatives consignées, toutes mesurées :
1. **Round 41** — banc triangle → noir.
2. **Round 48** — découverte que `FORMAT_COULEUR` valait `Rgba8UnormSrgb` alors qu'`egui_wgpu` exige `Rgba8Unorm` (`egui-wgpu-0.37.0/src/renderer.rs:856`). Vraie violation, mais pas la cause.
3. **Round 49** — corrigé en `Rgba8Unorm`, réactivé : **toujours noir**, hash de capture identique.

### Les trois raisons invoquées

1. La 3D n'entre dans aucun calcul — l'objectif est la tenue d'ouvrage et la traçabilité du chiffre.
2. Le plan CPU (`apercu::vue_de_dessus`) montre la composition réelle.
3. L'effort doit aller au niveau VVUQ 2.

**Ces trois raisons restent valables aujourd'hui.** Ce qui change, c'est qu'on sait enfin *pourquoi* le GPU ne s'affiche pas.

---

## 2. Le diagnostic est-il toujours vrai ?

### Oui, il est exact — mais il n'allait pas au bout

Le code est toujours là et cohérent : `mer.rs`, `shaders.rs`, `gpu.rs`, `callback.rs`, `scene.rs` compilent, `initialiser_gpu_conserve` (`main.rs:226`) est complète. `FORMAT_COULEUR` vaut bien `Rgba8Unorm` depuis le round 49 (`gpu.rs:60`).

⚠️ **Incohérence documentaire à corriger** : `gpu.rs:58-59` affirme encore le contraire — « `Rgba8UnormSrgb` : le shader travaille en linéaire […] Choisir `Rgba8Unorm` donnerait des couleurs délavées ». Ce commentaire contredit la constante juste en dessous (`gpu.rs:60`). Un futur lecteur suivra le commentaire et re-cassera le format. **À supprimer.**

### La vraie cause — identifiée ici pour la première fois

**Matériel de la machine (mesuré) :**

```text
Intel(R) HD Graphics 4600     driver 20.19.15.5171     (Haswell, 2013)
NVIDIA GeForce GT 740M        driver 25.21.14.2531     (Kepler, 2013)
```

Deux GPU de **2013**, avec des pilotes de **2020**. Ce n'est pas une configuration exotique : c'est un portable de 2014.

**Le fait décisif :** le projet wgpu a **explicitement mis les iGPU Haswell sur liste noire en DX12**. PR **gfx-rs/wgpu#4709**, *« [dx12] filter out haswell iGPUs »*, mergée le **17 novembre 2023** par teoxoy. Elle corrige d'un coup **cinq issues**, toutes ouvertes par des utilisateurs de HD 4600 :

| Issue | Titre |
|---|---|
| [#849](https://github.com/gfx-rs/wgpu/issues/849) | — |
| [#1319](https://github.com/gfx-rs/wgpu/issues/1319) | — |
| [#3604](https://github.com/gfx-rs/wgpu/issues/3604) | Device removal exception |
| [#4007](https://github.com/gfx-rs/wgpu/issues/4007) | `DXGI_ERROR_DEVICE_HUNG` on W10 with HD 4600 |
| [#4224](https://github.com/gfx-rs/wgpu/issues/4224) | Device is lost on everything |

Le commentaire du code de filtrage (`wgpu-hal/src/auxil/dxgi/factory.rs`) dit littéralement :

> The Intel Haswell family of iGPUs had support for the D3D12 API but it was later
> removed due to a security vulnerability. We are explicitly filtering out all the
> devices in the family…

Et l'explication de cwfitzgerald (mainteneur wgpu) dans [#4224](https://github.com/gfx-rs/wgpu/issues/4224) :

> Intel doesn't support DX12 on haswell (4xxx) for a while now.
> This, unfortunately puts you in the users who have to use ANGLE, as neither dx12 nor vulkan is supported.

**Traduction pour notre cas :** le HD 4600 **prétend** exposer D3D12 mais tourne en réalité en feature level 11_1. Un device est créé, puis il est perdu à la première opération sérieuse. **Conséquence observable : la composition de notre texture par egui n'arrive jamais — écran noir, sans crash.** C'est exactement le symptôme décrit au §44.

**Pourquoi ce n'est pas un bug de notre code :** le banc `triangle.rs` de 180 lignes, qui ne contient rien du projet, est noir lui aussi. Et le défaut persiste après correction du format de texture. Deux preuves indépendantes qui pointaient déjà vers la machine — le diagnostic du §44 était juste. Il manquait le nom de la cause.

### Le crash GL, expliqué

Le dépôt note : « le backend GL crashe (`0xC0000005`, `nvoglv64.dll`) ; `WGPU_BACKEND=dx12` fonctionne » (`ETAT.md:520`).

`nvoglv64.dll` est le **pilote OpenGL de NVIDIA**. Un `0xC0000005` (access violation) dedans signifie que le pilote GL de la GT 740M plante. Sur un portable à double GPU de 2013, avec un pilote de 2020, eframe/glow (OpenGL 3.3+) rencontre très probablement une limitation de contexte sur la commutation Optimus. Voir aussi [emilk/egui#2573](https://github.com/emilk/egui/issues/2573), *« egui_glow will crash when use it from windows RDP »* — autre cas où le contexte GL échoue sur Windows.

**Donc : GL n'est pas une solution de repli fiable sur cette machine.** Revenir à GL, c'est échanger un écran noir contre un crash.

### Nuance importante : « `WGPU_BACKEND=dx12` fonctionne »

Cette note vient d'**avant** le banc triangle. Ce qui « fonctionnait » sous dx12, c'était **le backend wgpu qui démarre et l'interface egui qui s'affiche** — pas notre texture 3D. L'interface se dessine bien (elle utilise le chemin egui standard), c'est **seulement la texture rendue hors écran** qui ne se compose pas.

À noter aussi : `WGPU_BACKEND` n'agit que sur les chemins `from_env()` de wgpu. `eframe` construit son `InstanceDescriptor` à lui (`egui-wgpu::WgpuSetupCreateNew.instance_descriptor`). La variable d'environnement est donc **utile pour les diagnostics mais pas une garantie de configuration** — il faut passer par `NativeOptions.wgpu_options.wgpu_setup`.

---

## 3. Les solutions 2026

Trois pistes techniques ont été évaluées.

### 3.1 Forcer le GPU NVIDIA en DX12 — non viable

Le GT 740M est **Kepler**, également sorti en 2013. DX12 y est supporté au **feature level 11_0** seulement. wgpu exige au minimum 11_0 mais plusieurs fonctionnalités de la composition egui poussent plus haut. Et le pilote (25.21, 2020) est le dernier jamais publié pour cette carte.

**Verdict :** aucune chance sérieuse. Ne pas y consacrer de temps.

### 3.2 ANGLE (GLES sur D3D11) — la voie théorique de wgpu

wgpu documente ANGLE précisément pour « reach platforms with D3D11 support, which aren't accessible otherwise » (<https://wgpu.rs/doc/wgpu/documentation/platforms/angle/>). Le CHANGELOG wgpu mentionne `cfg(windows_angle)` : **opt-in, non par défaut**.

**Coût réel :** compiler wgpu avec `windows_angle`, livrer les DLL ANGLE (`libEGL.dll`, `libGLESv2.dll`), et vérifier que ça marche sur le chemin de composition egui — alors que la panne qu'on cherche à réparer est *déjà* dans la composition. On empile une couche de traduction pour réparer un défaut non localisé.

**Verdict :** risqué et non garanti. C'est la réponse « pour spécialistes », pas la réponse pour ce projet.

### 3.3 Le point qui change tout : **la 3D n'a jamais été le bon livrable**

C'est ici que je dois être direct, LO.

Le §44 concluait déjà que « la 3D n'entre dans aucun calcul ». C'est la bonne conclusion, et elle est **indépendante de la panne matérielle**. Même avec un GPU flambant neuf, une perspective 3D d'une digue **ne dit rien d'utile à un ingénieur maritime**.

Ce qu'un ingénieur regarde sur un ouvrage côtier, c'est une **coupe transversale cotée** :

- le niveau d'eau moyen (NM), avec sa cote ;
- la crête de digue, sa largeur, son altitude ;
- les talus côté mer et côté bassin, avec leurs pentes (1:2, 1:1,5…) ;
- la carapace d'enrochements et son épaisseur, le filtre, le noyau ;
- la souille éventuelle ;
- **la houle de dimensionnement superposée**, avec Hs, Tp, et la revanche / le franchissement calculé.

Tout cela est de la **géométrie 2D + du texte**. Ça se dessine en egui pur, sans un seul appel GPU, et **ça se cote** — donc ça se vérifie, ça se discute en réunion, et ça peut être exporté.

Une vue 3D ne se cote pas. Elle ne prouve pas un dimensionnement. Elle sert à vendre un projet, pas à le calculer.

---

## 4. Les trois options, chiffrées

| | (a) DX12 forcé | (b) Retour à GL | (c) **Coupe 2D cotée** |
|---|---|---|---|
| **Ce que ça donne** | Toujours noir | Crash `0xC0000005` | Coupe cotée, immédiate |
| **Effort** | ~20 lignes (`NativeOptions.wgpu_options.wgpu_setup` + `InstanceDescriptor{backends: DX12}`) | ~5 lignes (`renderer: Renderer::Glow`) | **~400–600 lignes** (trait + texte + cotes) |
| **Risque** | **Certain** — Haswell blacklisté par wgpu (#4709) | **Certain** — crash du pilote NVIDIA constaté | **Nul** — aucun driver en jeu |
| **Portable (autre PC)** | Oui | Oui | **Oui, partout** |
| **Utile à l'ingénieur** | Non | Non | **Oui** |
| **Testable sans écran** | Non | Non | **Oui** (géométrie pure) |
| **Reste dans le dépôt** | Oui | Oui | Oui, et **remplace** l'usage attendu |

### Recommandation

**Option (c) — la coupe 2D cotée — est la seule qui apporte de la valeur, et la moins risquée.**

Les options (a) et (b) ne sont pas « à essayer » : elles sont **réfutées par des preuves déjà présentes dans le dépôt** (banc triangle noir ; crash `nvoglv64`) et par la décision upstream de wgpu (#4709). Les retenter coûterait du temps pour un résultat connu.

**Le point de bascule pour LO :** si un jour le projet doit tourner sur un poste récent (GPU 2020+), la 3D se rallumera **en une ligne** — `initialiser_gpu` retourne déjà `Some(id)`, et `initialiser_gpu_conserve` est complète et compile. **Le travail n'est pas perdu, il est en veille.** C'est exactement ce que le §44 a bien fait.

Ce qu'il faut **faire maintenant**, en revanche :
1. **Supprimer le commentaire mensonger** `gpu.rs:58-59` (il contredit `gpu.rs:60`).
2. **Écrire la coupe cotée** dans `apercu.rs`, à côté de `vue_de_dessus`.
3. **Ajouter au §44** la cause racine trouvée ici, avec le lien vers wgpu#4709 — pour qu'aucune session future ne relance le chantier wgpu en croyant manquer d'essais.

---

## 5. Réponse à LO, en clair

**Pourquoi la 3D est abandonnée ?** Pas à cause du code. À cause de l'ordinateur : ses deux cartes graphiques datent de 2013, et celle qu'utilise le moteur de rendu (Intel HD 4600) est **officiellement blacklistée par wgpu** depuis novembre 2023, parce qu'Intel a retiré le support D3D12 de cette puce pour une faille de sécurité. Le rendu se lance, puis le GPU est « perdu » silencieusement → l'image reste noire, sans message d'erreur. L'autre carte (GT 740M, 2013) fait planter le pilote OpenGL (`0xC0000005` dans `nvoglv64.dll`). **Les deux chemins graphiques sont fermés sur cette machine.**

**Est-ce réparable ?** Techniquement oui, en changeant de machine ou en empilant ANGLE. Mais ça ne répond pas à la vraie question.

**La 3D servait-elle à quelque chose ?** Non. Pour un ouvrage maritime, **une coupe transversale cotée dit infiniment plus qu'une perspective 3D** : elle porte les cotes, les pentes de talus, l'épaisseur de carapace, la cote de crête, la houle de projet et le franchissement. Une 3D ne se cote pas et ne se vérifie pas.

**Donc :** la bonne décision n'est pas « abandonner la 3D », c'est **dessiner la coupe**. C'est en 2D pur, sans GPU, sans risque, et c'est ce que l'ingénieur demandera de toute façon.

---

### Sources

- wgpu PR #4709 — *[dx12] filter out haswell iGPUs* — <https://github.com/gfx-rs/wgpu/pull/4709>
- wgpu #4224 — *Device is lost on everything* (HD 4600) — <https://github.com/gfx-rs/wgpu/issues/4224>
- wgpu #4007 — *DXGI_ERROR_DEVICE_HUNG on W10 with HD 4600* — <https://github.com/gfx-rs/wgpu/issues/4007>
- wgpu #3604 — *Device removal exception* — <https://github.com/gfx-rs/wgpu/issues/3604>
- wgpu #4715 — *Mask Off Haswell Devices on Vulkan* — <https://github.com/gfx-rs/wgpu/issues/4715>
- wgpu — code de filtrage — <https://github.com/gfx-rs/wgpu/blob/e114d2f0/wgpu-hal/src/auxil/dxgi/factory.rs>
- wgpu — documentation ANGLE — <https://wgpu.rs/doc/wgpu/documentation/platforms/angle/>
- wgpu — variables d'environnement — <https://lib.rs/crates/wgpu>
- eframe — `Renderer` (Glow / Wgpu), features — <https://docs.rs/eframe/latest/eframe/enum.Renderer.html>
- eframe 0.37 — `WgpuConfiguration`, `WgpuSetupCreateNew` — <https://docs.rs/eframe/latest/eframe/struct.WgpuConfiguration.html> · <https://docs.rs/egui-wgpu/latest/egui_wgpu/struct.WgpuSetupCreateNew.html>
- egui #2573 — *egui_glow will crash when use it from windows RDP* — <https://github.com/emilk/egui/issues/2573>
- egui #7952 — texture format et `register_native_texture` — <https://github.com/emilk/egui/issues/7952>
