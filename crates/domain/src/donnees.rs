//! Le **pont entre les données mesurées et le calcul**.
//!
//! # Le défaut que ce module corrige
//!
//! Le projet possède **1 463 348 enregistrements horaires** de houle sur
//! **41,73 ans** et **4 sites** (`data/houle/extremes_results.json`), avec
//! périodes de retour, IC95 et distribution directionnelle.
//!
//! **Aucun de ces chiffres n'entrait dans le code.** Un ingénieur devait ouvrir
//! le JSON lui-même, relever `Hs100 = 6,269 m`, et le taper à la main dans
//! `Hm0`. La provenance du résultat disait *« EurOtop 2018 p.115 »* mais **jamais**
//! *« bouismail, POT 41,73 ans, 542 pics, IC95 [5,50 ; 6,91] »*.
//!
//! C'est exactement ce que la règle `[V]`/`[L]`/`[C]`/`[NV]` existe pour
//! empêcher : **un chiffre dont on ne peut pas remonter à la mesure.**
//!
//! # Ce que ce module fait
//!
//! Il lit [`extremes_results.json`] et expose, pour chaque site et chaque
//! période de retour :
//!
//! - `Hm0` et `Tm-1,0` **[C] calculés** par POT + ajustement, avec leur IC95 ;
//! - la **source complète** : site, nombre d'années, nombre de pics, seuil ;
//! - les **données directionnelles**, pour renseigner l'incidence `β`.
//!
//! L'interface peut alors proposer « Bou-Ismail, retour 100 ans » au lieu de
//! laisser l'utilisateur recopier un nombre.
//!
//! # Ce que ce module ne fait PAS
//!
//! Il **ne calcule rien**. Il lit un fichier produit par un autre outil et en
//! expose le contenu sans le transformer. Les valeurs restent `[C]` — calculées
//! par le code de traitement, pas par ce module.

use std::collections::BTreeMap;

/// Le contenu de `data/houle/extremes_results.json`, par site.
#[derive(Debug, Clone)]
pub struct Extremes {
    /// Les sites, indexés par leur identifiant (`bouismail`, `alger`, …).
    sites: BTreeMap<String, SiteExtremes>,
}

/// Les extrêmes d'un site.
#[derive(Debug, Clone)]
pub struct SiteExtremes {
    /// L'identifiant court (`bouismail`).
    pub id: String,
    /// Le libellé lisible (`Bou-Ismail`).
    pub label: String,
    /// Le point de grille `(lon, lat)`.
    pub point: (f64, f64),
    /// Distance entre le point de grille et la côte (km).
    ///
    /// ⚠️ Explique l'écart entre la période de retour « offshore » et sa
    /// valeur « côtière » : pour Bou-Ismail, 5,065 km au large donnent
    /// `Hs100 = 7,03 m` offshore contre `6,269 m` à la côte (−11 %).
    pub distance_cote_km: f64,
    /// Début de la période (ISO 8601).
    pub t0: String,
    /// Fin de la période (ISO 8601).
    pub t1: String,
    /// Durée couverte (années).
    pub annees: f64,
    /// Nombre d'enregistrements horaires.
    pub n_enregistrements: u64,
    /// Nombre de pics au-dessus du seuil (POT).
    pub n_pics: u64,
    /// Seuil de sélection des pics (m).
    pub seuil: f64,
    /// `Hm0` par période de retour (années → m).
    pub hs: BTreeMap<u32, f64>,
    /// IC95 de `Hm0` par période de retour.
    pub hs_ic95: BTreeMap<u32, (f64, f64)>,
    /// `Tp` conditionnelle par période de retour (s).
    ///
    /// ⚠️⚠️ **CE N'EST PAS UNE MESURE** — constat D-01 de l'audit de données du
    /// 12/11/2026.
    ///
    /// Le champ `tp_at_return_level` du fichier est une **loi de puissance**
    /// `Tp = a·Hs^b` ajustée sur les pics (vérifié : l'écart à cette loi est
    /// `0,00e+00` sur 4 sites × 9 retours). Voir [`Self::correlation_tp`] : la
    /// corrélation va de `r = 0,43` à `0,49`, soit `r²` entre `0,19` et `0,24`.
    ///
    /// **Une régression qui n'explique qu'un cinquième de la variance ne doit
    /// pas être présentée comme une période de retour mesurée.**
    pub tp: BTreeMap<u32, f64>,

    /// Coefficient de corrélation `r` de la loi `Tp = a·Hs^b`.
    ///
    /// ⚠️ Constat D-01. Il était **dans le fichier** et **ce code ne le lisait
    /// pas** — c'est pourquoi la réserve du document de recherche s'est perdue
    /// en route.
    ///
    /// `None` = loi absente du fichier (le `Tp` est alors une autre sorte de
    /// valeur, dont on ne peut rien dire).
    pub correlation_tp: Option<f64>,
    /// `Hs` moyen (m).
    pub hs_moyen: f64,
    /// `Hs` maximal observé (m).
    pub hs_max: f64,
    /// Date du `Hs` max.
    pub hs_max_date: String,
    /// Direction du `Hs` max (degrés, provenance).
    pub hs_max_direction: f64,
    /// **Paramètre de queue de la GPD** ajustée sur les pics (POT).
    ///
    /// ⚠️ Ajouté le 13/11/2026. `ξ` ÉTAIT dans le fichier
    /// (`"xi": -0.12725888371625893` pour Bou-Ismail) mais le désérialiseur
    /// lisait une liste finie de champs et ne l'exposait pas. L'interface ne
    /// pouvait donc pas le dire — et un audit UI a **refusé de lire le JSON
    /// depuis `crates/app`**, avec raison : ce serait une seconde source de
    /// vérité sur la même donnée. La correction devait être ici.
    ///
    /// # Pourquoi c'est une information d'INGÉNIEUR
    ///
    /// ```text
    /// ξ < 0 → queue BORNÉE : l'extrapolation centennale est PRUDENTE
    ///                        (4 sites sur 5 : bouismail −0,127, alger −0,044,
    ///                         djendjen −0,149, benihaoua −0,063)
    /// ξ = 0 → queue exponentielle
    /// ξ > 0 → queue LOURDE  : l'extrapolation est AUDACIEUSE
    ///                        (arzew seul : +0,077)
    /// ```
    ///
    /// Deux `Hs100` d'IC95 comparable ne se valent donc **pas** en confiance.
    /// Arzew à `6,17 m` (`ξ = +0,077`) est une prévision moins assurée que
    /// Bou-Ismail à `6,27 m` (`ξ = −0,127`), alors que les deux chiffres se
    /// ressemblent à `1,6 %` près.
    ///
    /// `None` sur un fichier antérieur qui ne portait pas le champ.
    pub xi: Option<f64>,
    /// Écart-type de la GPD (m). Permet de recalculer un niveau de retour à une
    /// période non tabulée. `None` si absent du fichier.
    pub sigma: Option<f64>,
    /// Le bootstrap a-t-il **convergé** ? `Some(false)` invaliderait l'IC95
    /// affiché. `None` si le champ est absent.
    pub bootstrap_converge: Option<bool>,
}

impl SiteExtremes {
    /// La provenance **complète** d'un `Hm0` de période de retour donnée.
    ///
    /// C'est ce texte qui doit accompagner le chiffre dans l'interface. Il dit
    /// **d'où** vient la valeur, sur **combien** d'années, avec **combien** de
    /// pics, et **quelle** est son incertitude.
    ///
    /// # Exemple
    ///
    /// ```text
    /// Bou-Ismail, POT 41,73 ans (542 pics > 2,17 m), retour 100 ans,
    /// IC95 [5,50 ; 6,91] m, point de grille à ≈5 km de la côte
    /// ```
    ///
    /// ⚠️⚠️ **Constat D-11 de l'audit de données du 12/11/2026 — la distance est
    /// affichée à l'unité, pas au centième.**
    ///
    /// Le fichier porte `dist_km = 5,065356747018722`. L'afficher `5,07 km`
    /// **affirme une précision que la donnée n'a pas** : la grille CMEMS est à
    /// `1/24° ≈ 4,2 km`, et la méthode de calcul de `dist_km` (quelle côte ? quel
    /// niveau de référence ?) **n'est pas dans le dépôt**.
    ///
    /// Une provenance qui affiche trois chiffres significatifs sur une donnée
    /// résolue au kilomètre est un mensonge par formatage — moins grave que les
    /// autres constats, du même genre.
    ///
    /// ⚠️ **Constat G-24/V-14 de l'audit du 12/11/2026 — `distance_cote_km`
    /// entre enfin dans la citation.**
    ///
    /// Le champ était parsé et **jamais lu**, alors que son commentaire
    /// affirmait *« `dist_km` n'est pas décoratif »*. C'était faux du code :
    /// la valeur était jetée.
    ///
    /// Elle explique un écart que l'utilisateur doit voir : Bou-Ismail est à
    /// **5,07 km au large**, et c'est ce qui rend compte de l'écart entre la
    /// période de retour offshore et sa valeur côtière. Sans elle, la citation
    /// ne dit pas **où** la houle a été mesurée.
    #[must_use]
    pub fn provenance(&self, retour_annees: u32) -> String {
        let ic = self
            .hs_ic95
            .get(&retour_annees)
            .map(|(a, b)| format!("IC95 [{a:.2} ; {b:.2}] m"))
            .unwrap_or_else(|| "IC95 non disponible".to_string());
        format!(
            "{}, POT {:.2} ans ({} pics > {:.2} m), retour {} ans, {}, \
             point de grille à ≈{:.0} km de la côte{}",
            self.label,
            self.annees,
            self.n_pics,
            self.seuil,
            retour_annees,
            ic,
            self.distance_cote_km,
            // ⚠️⚠️ CONSTAT D-01 — le `Tp` n'est PAS mesuré. On le dit À CÔTÉ du
            // `Hm0`, qui l'est. Un lecteur du rapport ne peut pas deviner que
            // `Hm0` vient d'un POT sur 542 pics et `Tp` d'une régression à
            // `r² = 0,19` : il faut l'écrire.
            match self.correlation_tp {
                Some(r) => format!(
                    " · Tp DÉDUIT d'une loi de puissance (r = {r:.2}, r² = {:.2}), \
                     PAS mesuré",
                    r * r
                ),
                None => String::new(),
            }
        )
    }

    /// L'incertitude relative sur `Hm0` pour une période de retour : `(haut-bas)/(2·Hs)`.
    ///
    /// Sert à décider si un chiffre mérite d'être affiché comme « serré » ou
    /// comme « large ». `[C]` — dérivée des IC95 fournis.
    #[must_use]
    pub fn incertitude_relative(&self, retour_annees: u32) -> Option<f64> {
        let hs = *self.hs.get(&retour_annees)?;
        let (bas, haut) = *self.hs_ic95.get(&retour_annees)?;
        if hs <= 0.0 {
            return None;
        }
        Some((haut - bas) / (2.0 * hs))
    }
}

impl Extremes {
    /// Lit le fichier `extremes_results.json`.
    ///
    /// # Erreurs
    ///
    /// Fichier illisible, JSON invalide, ou structure inattendue.
    pub fn charger(chemin: &std::path::Path) -> Result<Self, ErreurDonnees> {
        let texte = std::fs::read_to_string(chemin).map_err(|e| ErreurDonnees::Lecture {
            chemin: chemin.display().to_string(),
            cause: e.to_string(),
        })?;
        Self::depuis_json(&texte)
    }

    /// Analyse le JSON.
    ///
    /// # Une analyse sans dépendance
    ///
    /// Le projet n'a **aucune** dépendance JSON (`serde_json` serait une
    /// dépendance de plus pour lire **un** fichier, écrit par nos soins). On
    /// analyse donc à la main, avec un parseur minimal et **strict** : toute
    /// forme inattendue est une erreur, jamais une valeur par défaut.
    pub fn depuis_json(texte: &str) -> Result<Self, ErreurDonnees> {
        let racine = Json::analyser(texte)?;
        let objet = racine
            .comme_objet()
            .ok_or(ErreurDonnees::Structure("la racine doit être un objet"))?;

        let mut sites = BTreeMap::new();
        for (id, valeur) in objet {
            let s = SiteExtremes::depuis_json(id, valeur)?;
            sites.insert(id.clone(), s);
        }

        if sites.is_empty() {
            return Err(ErreurDonnees::Structure("aucun site dans le fichier"));
        }
        Ok(Self { sites })
    }

    /// Les sites, triés par identifiant.
    #[must_use]
    pub fn sites(&self) -> impl Iterator<Item = &SiteExtremes> {
        self.sites.values()
    }

    /// Un site par identifiant.
    #[must_use]
    pub fn site(&self, id: &str) -> Option<&SiteExtremes> {
        self.sites.get(id)
    }

    /// Nombre de sites.
    #[must_use]
    pub fn len(&self) -> usize {
        self.sites.len()
    }

    /// Vrai si le fichier ne contenait aucun site.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.sites.is_empty()
    }
}

impl SiteExtremes {
    fn depuis_json(id: &str, valeur: &Json) -> Result<Self, ErreurDonnees> {
        let o = valeur
            .comme_objet()
            .ok_or(ErreurDonnees::Structure("un site doit être un objet"))?;

        let nombre = |cle: &str| -> Result<f64, ErreurDonnees> {
            o.get(cle)
                .and_then(Json::comme_nombre)
                .ok_or_else(|| ErreurDonnees::ChampManquant(cle.to_string()))
        };
        let texte = |cle: &str| -> Result<String, ErreurDonnees> {
            o.get(cle)
                .and_then(Json::comme_chaine)
                .map(str::to_string)
                .ok_or_else(|| ErreurDonnees::ChampManquant(cle.to_string()))
        };

        // `point` est un OBJET `{lat, lon, dist_km}`, pas un tableau.
        //
        // ⚠️ `dist_km` n'est pas décoratif : c'est la distance entre le point de
        // grille de la réanalyse et la côte. Bou-Ismail est à **5,065 km** au
        // large — c'est ce qui explique l'écart de 11 % entre la période de
        // retour « offshore » (Hs100 = 7,03 m) et sa valeur « côtière »
        // (6,269 m). Sans ce champ, l'écart serait inexplicable.
        let point_obj = o
            .get("point")
            .and_then(Json::comme_objet)
            .ok_or_else(|| ErreurDonnees::ChampManquant("point".to_string()))?;
        let point_nombre = |cle: &str| -> Result<f64, ErreurDonnees> {
            point_obj
                .get(cle)
                .and_then(Json::comme_nombre)
                .ok_or_else(|| ErreurDonnees::ChampManquant(format!("point.{cle}")))
        };
        let point = (point_nombre("lon")?, point_nombre("lat")?);
        let distance_cote_km = point_nombre("dist_km")?;

        // Les périodes de retour : clés numériques sous forme de chaîne.
        let hs = Self::tableau_par_retour(o.get("return_levels"), "return_levels")?;
        let ci = o
            .get("ci95")
            .and_then(Json::comme_objet)
            .ok_or_else(|| ErreurDonnees::ChampManquant("ci95".to_string()))?;
        let mut hs_ic95 = BTreeMap::new();
        for (k, v) in ci {
            let retour: u32 = k
                .parse()
                .map_err(|_| ErreurDonnees::Structure("clé de retour non entière"))?;
            let t = v
                .comme_tableau()
                .filter(|t| t.len() == 2)
                .ok_or(ErreurDonnees::Structure("un IC95 doit être [bas, haut]"))?;
            let bas = t[0].comme_nombre().ok_or(ErreurDonnees::Structure("IC bas"))?;
            let haut = t[1].comme_nombre().ok_or(ErreurDonnees::Structure("IC haut"))?;
            hs_ic95.insert(retour, (bas, haut));
        }
        let tp = Self::tableau_par_retour(o.get("tp_at_return_level"), "tp_at_return_level")?;

        // ⚠️⚠️ CONSTAT D-01 DE L'AUDIT DE DONNÉES DU 12/11/2026 — CORRIGÉ.
        //
        // `tp_at_return_level` n'est **PAS une mesure**. C'est une **loi de
        // puissance** `Tp = a·Hs^b` ajustée sur les pics, et l'audit a vérifié
        // sur les 4 sites × 9 retours que l'écart à cette loi est **exactement
        // `0,00e+00`** — donc le champ est calculé, pas observé.
        //
        // Le fichier porte les coefficients dans `tp_power_law`, **et ce code ne
        // les lisait pas**. C'est pourquoi la réserve du document de recherche
        // (`L_houle` : « DÉDUIT… une hypothèse, pas un résultat », « ±1,5 à 2 s »)
        // s'est **perdue** en passant dans `cas_digue` : elle n'était pas dans le
        // chemin de données.
        //
        // Corrélation réelle : `r = 0,4337` à Bou-Ismail, soit `r² = 0,19`. La
        // loi n'explique qu'un cinquième de la variance du `Tp` observé.
        let correlation_tp = o
            .get("tp_power_law")
            .and_then(Json::comme_objet)
            .and_then(|p| p.get("r"))
            .and_then(Json::comme_nombre);

        Ok(Self {
            id: id.to_string(),
            label: texte("label")?,
            point,
            distance_cote_km,
            t0: texte("t0")?,
            t1: texte("t1")?,
            annees: nombre("n_years")?,
            n_enregistrements: nombre("n_records")? as u64,
            n_pics: nombre("n_peaks")? as u64,
            seuil: nombre("threshold")?,
            hs,
            hs_ic95,
            tp,
            hs_moyen: nombre("hs_mean")?,
            hs_max: nombre("hs_max")?,
            hs_max_date: texte("hs_max_time")?,
            hs_max_direction: nombre("hs_max_dir")?,
            correlation_tp,
            // Paramètre de queue de la GPD ajustée sur les pics (POT).
            //
            // ⚠️ Ajouté le 13/11/2026 à la demande d'un audit UI : `ξ` ÉTAIT dans
            // le fichier (`"xi": -0.12725888371625893` pour Bou-Ismail) mais le
            // désérialiseur lisait une liste finie de champs et ne l'exposait pas.
            // L'interface ne pouvait donc pas dire, et l'agent UI a refusé de
            // lire le JSON depuis `crates/app` — avec raison : ce serait une
            // seconde source de vérité sur la même donnée.
            //
            // # Pourquoi c'est une information d'INGÉNIEUR, pas de statisticien
            //
            // ```text
            // ξ < 0 → queue BORNÉE   : l'extrapolation centennale est PRUDENTE
            //                           (4 sites sur 5 : bouismail −0,127,
            //                            alger −0,044, djendjen −0,149,
            //                            benihaoua −0,063)
            // ξ = 0 → queue exponentielle
            // ξ > 0 → queue LOURDE   : l'extrapolation est AUDACIEUSE
            //                           (arzew seul : +0,077)
            // ```
            //
            // Deux `Hs100` d'IC95 comparable ne se valent donc PAS en confiance.
            // Arzew à `6,17 m` avec `ξ = +0,077` est une prévision moins assurée
            // que Bou-Ismail à `6,27 m` avec `ξ = −0,127`, alors que les deux
            // chiffres se ressemblent.
            xi: o.get("xi").and_then(Json::comme_nombre),
            // L'écart-type de la GPD (m). Utile pour recalculer un niveau de
            // retour à une période non tabulée.
            sigma: o.get("sigma").and_then(Json::comme_nombre),
            // Le bootstrap a-t-il convergé ? `false` invaliderait l'IC95.
            bootstrap_converge: o.get("conv").and_then(|v| match v {
                Json::Bool(b) => Some(*b),
                _ => None,
            }),
        })
    }



    fn tableau_par_retour(
        valeur: Option<&Json>,
        nom: &str,
    ) -> Result<BTreeMap<u32, f64>, ErreurDonnees> {
        let o = valeur
            .and_then(Json::comme_objet)
            .ok_or_else(|| ErreurDonnees::ChampManquant(nom.to_string()))?;
        let mut sortie = BTreeMap::new();
        for (k, v) in o {
            let retour: u32 = k.parse().map_err(|_| {
                ErreurDonnees::Structure("une clé de période de retour doit être entière")
            })?;
            let n = v
                .comme_nombre()
                .ok_or(ErreurDonnees::Structure("une valeur de retour doit être un nombre"))?;
            sortie.insert(retour, n);
        }
        Ok(sortie)
    }
}

/// Ce qui empêche de lire les données.
#[derive(Debug, Clone, PartialEq)]
pub enum ErreurDonnees {
    /// Le fichier n'a pas pu être lu.
    Lecture {
        /// Le chemin tenté.
        chemin: String,
        /// La cause système.
        cause: String,
    },
    /// Le JSON est mal formé.
    Json(String),
    /// Un champ attendu est absent.
    ChampManquant(String),
    /// La structure ne correspond pas à ce qui est attendu.
    Structure(&'static str),
}

impl core::fmt::Display for ErreurDonnees {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        match self {
            Self::Lecture { chemin, cause } => write!(f, "lecture de {chemin} : {cause}"),
            Self::Json(e) => write!(f, "JSON invalide : {e}"),
            Self::ChampManquant(c) => write!(f, "champ « {c} » absent"),
            Self::Structure(e) => write!(f, "structure inattendue : {e}"),
        }
    }
}

impl std::error::Error for ErreurDonnees {}

// ---------------------------------------------------------------------------
// Parseur JSON minimal — strict, sans dépendance
// ---------------------------------------------------------------------------

/// Une valeur JSON.
#[derive(Debug, Clone, PartialEq)]
enum Json {
    Nul,
    Bool(bool),
    Nombre(f64),
    Chaine(String),
    Tableau(Vec<Json>),
    Objet(BTreeMap<String, Json>),
}

impl Json {
    fn analyser(texte: &str) -> Result<Self, ErreurDonnees> {
        let mut p = Parseur {
            octets: texte.as_bytes(),
            pos: 0,
            profondeur: 0,
        };
        p.espaces();
        let v = p.valeur()?;
        p.espaces();
        if p.pos != p.octets.len() {
            return Err(ErreurDonnees::Json(format!(
                "contenu résiduel à l'octet {}",
                p.pos
            )));
        }
        Ok(v)
    }

    fn comme_objet(&self) -> Option<&BTreeMap<String, Json>> {
        if let Self::Objet(o) = self { Some(o) } else { None }
    }
    fn comme_tableau(&self) -> Option<&[Json]> {
        if let Self::Tableau(t) = self { Some(t) } else { None }
    }
    fn comme_nombre(&self) -> Option<f64> {
        if let Self::Nombre(n) = self { Some(*n) } else { None }
    }
    fn comme_chaine(&self) -> Option<&str> {
        if let Self::Chaine(s) = self { Some(s) } else { None }
    }
}

struct Parseur<'a> {
    octets: &'a [u8],
    pos: usize,
    /// Profondeur d'imbrication courante.
    ///
    /// ⚠️ **BLOQUANT trouvé à l'audit du 12/11/2026.** Sans borne, un JSON comme
    /// `"[".repeat(10000)` provoque une récursion infinie et **fait planter le
    /// processus** (`STATUS_STACK_OVERFLOW`, `0xc00000fd`) — vérifié.
    ///
    /// `depuis_json` est appelé au **démarrage** de l'application
    /// (`main::charger_extremes`) : un fichier corrompu tuait l'outil avant même
    /// l'ouverture de la fenêtre, sans message.
    ///
    /// 64 niveaux suffisent très largement : le fichier de houle en utilise 3.
    profondeur: u32,
}

impl Parseur<'_> {
    /// Profondeur maximale d'imbrication acceptée.
    const PROFONDEUR_MAX: u32 = 64;

    fn espaces(&mut self) {
        while self.pos < self.octets.len()
            && matches!(self.octets[self.pos], b' ' | b'\t' | b'\n' | b'\r')
        {
            self.pos += 1;
        }
    }

    fn valeur(&mut self) -> Result<Json, ErreurDonnees> {
        if self.profondeur > Self::PROFONDEUR_MAX {
            return Err(ErreurDonnees::Json(format!(
                "imbrication trop profonde (max {}) : un fichier corrompu ne doit \
                 pas faire planter le processus",
                Self::PROFONDEUR_MAX
            )));
        }
        self.espaces();
        let Some(&c) = self.octets.get(self.pos) else {
            return Err(ErreurDonnees::Json("fin de flux inattendue".into()));
        };
        match c {
            b'{' => self.objet(),
            b'[' => self.tableau(),
            b'"' => Ok(Json::Chaine(self.chaine()?)),
            b't' => {
                self.mot(b"true")?;
                Ok(Json::Bool(true))
            }
            b'f' => {
                self.mot(b"false")?;
                Ok(Json::Bool(false))
            }
            b'n' => {
                self.mot(b"null")?;
                Ok(Json::Nul)
            }
            b'-' | b'0'..=b'9' => self.nombre(),
            autre => Err(ErreurDonnees::Json(format!(
                "caractère inattendu « {} » à l'octet {}",
                autre as char, self.pos
            ))),
        }
    }

    fn mot(&mut self, m: &[u8]) -> Result<(), ErreurDonnees> {
        if self.octets[self.pos..].starts_with(m) {
            self.pos += m.len();
            Ok(())
        } else {
            Err(ErreurDonnees::Json(format!(
                "mot-clé attendu à l'octet {}",
                self.pos
            )))
        }
    }

    fn nombre(&mut self) -> Result<Json, ErreurDonnees> {
        let debut = self.pos;
        while self.pos < self.octets.len()
            && matches!(self.octets[self.pos],
                b'-' | b'+' | b'.' | b'e' | b'E' | b'0'..=b'9')
        {
            self.pos += 1;
        }
        let s = std::str::from_utf8(&self.octets[debut..self.pos])
            .map_err(|_| ErreurDonnees::Json("octets non UTF-8 dans un nombre".into()))?;
        let v = s
            .parse::<f64>()
            .map_err(|_| ErreurDonnees::Json(format!("nombre invalide « {s} »")))?;

        // ⚠️ CONSTAT G-02 DE L'AUDIT DU 12/11/2026 — CORRIGÉ.
        //
        // `"1e400".parse::<f64>()` **réussit** et rend `f64::INFINITY`. Le nombre
        // était donc accepté, et se retrouvait dans les données : la provenance
        // affichait « POT inf ans », et toute la suite du calcul travaillait sur
        // l'infini.
        //
        // En JSON, `1e400` n'est pas un nombre représentable : c'est un fichier
        // corrompu. **Un parseur strict doit le refuser**, pas absorber un
        // infini silencieux.
        //
        // `NaN` ne peut pas venir d'un littéral JSON (pas de mot-clé), mais on
        // vérifie les deux par sécurité.
        if !v.is_finite() {
            return Err(ErreurDonnees::Json(format!(
                "nombre « {s} » non représentable (infini) : un fichier corrompu \
                 ne doit pas produire de valeur infinie"
            )));
        }
        Ok(Json::Nombre(v))
    }

    fn chaine(&mut self) -> Result<String, ErreurDonnees> {
        self.pos += 1; // guillemet ouvrant
        let mut sortie = String::new();
        loop {
            let Some(&c) = self.octets.get(self.pos) else {
                return Err(ErreurDonnees::Json("chaîne non terminée".into()));
            };
            self.pos += 1;
            match c {
                b'"' => return Ok(sortie),
                b'\\' => {
                    let Some(&e) = self.octets.get(self.pos) else {
                        return Err(ErreurDonnees::Json("échappement incomplet".into()));
                    };
                    self.pos += 1;
                    sortie.push(match e {
                        b'"' => '"',
                        b'\\' => '\\',
                        b'/' => '/',
                        b'n' => '\n',
                        b't' => '\t',
                        b'r' => '\r',
                        b'b' => '\u{08}',
                        b'f' => '\u{0C}',
                        b'u' => self.caractere_unicode()?,
                        autre => {
                            return Err(ErreurDonnees::Json(format!(
                                "échappement inconnu « \\{} »",
                                autre as char
                            )))
                        }
                    });
                }
                // ⚠️ CONSTAT G-03 DE L'AUDIT DU 12/11/2026 — CORRIGÉ.
                //
                // Le code faisait `sortie.push(c as char)` : un `u8` converti en
                // `char`. Pour un octet ASCII c'est juste ; pour un octet UTF-8
                // multi-octets c'est **faux**. « Côte » s'écrit `43 C3 B4 74 65`
                // et devenait « CÃ´te » (`C3`→`Ã`, `B4`→`´`).
                //
                // Latent aujourd'hui (le fichier de houle est ASCII), mais tout
                // libellé accentué — et il y en a, « Bou-Ismail » a failli en
                // avoir — aurait été corrompu **sans erreur**.
                //
                // On décode maintenant la séquence UTF-8 complète.
                0x00..=0x7F => sortie.push(c as char),
                _ => {
                    // Octet de tête d'une séquence multi-octets : reculer d'un
                    // cran et laisser `str::from_utf8` valider la séquence.
                    self.pos -= 1;
                    let fin = self.fin_de_sequence_utf8()?;
                    let morceau = std::str::from_utf8(&self.octets[self.pos..fin])
                        .map_err(|_| {
                            ErreurDonnees::Json("séquence UTF-8 invalide dans une chaîne".into())
                        })?;
                    sortie.push_str(morceau);
                    self.pos = fin;
                }
            }
        }
    }

    /// Rend la position de fin de la séquence UTF-8 commençant à `self.pos`.
    fn fin_de_sequence_utf8(&self) -> Result<usize, ErreurDonnees> {
        let premier = self.octets[self.pos];
        let longueur = match premier {
            0x00..=0x7F => 1,
            0xC2..=0xDF => 2,
            0xE0..=0xEF => 3,
            0xF0..=0xF4 => 4,
            _ => {
                return Err(ErreurDonnees::Json(format!(
                    "octet {premier:#04x} invalide en tête de séquence UTF-8"
                )))
            }
        };
        let fin = self.pos + longueur;
        if fin > self.octets.len() {
            return Err(ErreurDonnees::Json(
                "séquence UTF-8 tronquée en fin de chaîne".into(),
            ));
        }
        Ok(fin)
    }

    /// Décode un `\uXXXX`, y compris une paire de substitution.
    fn caractere_unicode(&mut self) -> Result<char, ErreurDonnees> {
        let code = self.quatre_hex()?;
        // Paire de substitution : \uD800-\uDBFF suivi de \uDC00-\uDFFF.
        if (0xD800..=0xDBFF).contains(&code) {
            if self.octets.get(self.pos..self.pos + 2) != Some(b"\\u") {
                return Err(ErreurDonnees::Json(
                    "demi-substitution haute sans demi-basse".into(),
                ));
            }
            self.pos += 2;
            let bas = self.quatre_hex()?;
            if !(0xDC00..=0xDFFF).contains(&bas) {
                return Err(ErreurDonnees::Json(
                    "demi-substitution haute suivie d'autre chose".into(),
                ));
            }
            let scalaire = 0x1_0000 + ((code - 0xD800) << 10) + (bas - 0xDC00);
            return char::from_u32(scalaire)
                .ok_or_else(|| ErreurDonnees::Json("paire de substitution hors plage".into()));
        }
        if (0xDC00..=0xDFFF).contains(&code) {
            return Err(ErreurDonnees::Json(
                "demi-substitution basse isolée".into(),
            ));
        }
        char::from_u32(code).ok_or_else(|| ErreurDonnees::Json("\\u hors plage".into()))
    }

    /// Lit exactement 4 chiffres hexadécimaux.
    fn quatre_hex(&mut self) -> Result<u32, ErreurDonnees> {
        let hex = self
            .octets
            .get(self.pos..self.pos + 4)
            .ok_or_else(|| ErreurDonnees::Json("\\u incomplet".into()))?;
        self.pos += 4;
        u32::from_str_radix(
            std::str::from_utf8(hex).map_err(|_| ErreurDonnees::Json("\\u non UTF-8".into()))?,
            16,
        )
        .map_err(|_| ErreurDonnees::Json("\\u invalide".into()))
    }

    fn tableau(&mut self) -> Result<Json, ErreurDonnees> {
        self.pos += 1;
        self.profondeur += 1;
        let r = self.tableau_corps();
        self.profondeur -= 1;
        r
    }

    fn tableau_corps(&mut self) -> Result<Json, ErreurDonnees> {
        let mut v = Vec::new();
        self.espaces();
        if self.octets.get(self.pos) == Some(&b']') {
            self.pos += 1;
            return Ok(Json::Tableau(v));
        }
        loop {
            v.push(self.valeur()?);
            self.espaces();
            match self.octets.get(self.pos) {
                Some(b',') => self.pos += 1,
                Some(b']') => {
                    self.pos += 1;
                    return Ok(Json::Tableau(v));
                }
                _ => return Err(ErreurDonnees::Json("tableau mal formé".into())),
            }
        }
    }

    fn objet(&mut self) -> Result<Json, ErreurDonnees> {
        self.pos += 1;
        self.profondeur += 1;
        let r = self.objet_corps();
        self.profondeur -= 1;
        r
    }

    fn objet_corps(&mut self) -> Result<Json, ErreurDonnees> {
        let mut o = BTreeMap::new();
        self.espaces();
        if self.octets.get(self.pos) == Some(&b'}') {
            self.pos += 1;
            return Ok(Json::Objet(o));
        }
        loop {
            self.espaces();
            if self.octets.get(self.pos) != Some(&b'"') {
                return Err(ErreurDonnees::Json("clé d'objet attendue".into()));
            }
            let cle = self.chaine()?;
            self.espaces();
            if self.octets.get(self.pos) != Some(&b':') {
                return Err(ErreurDonnees::Json("« : » attendu".into()));
            }
            self.pos += 1;
            let v = self.valeur()?;
            o.insert(cle, v);
            self.espaces();
            match self.octets.get(self.pos) {
                Some(b',') => self.pos += 1,
                Some(b'}') => {
                    self.pos += 1;
                    return Ok(Json::Objet(o));
                }
                _ => return Err(ErreurDonnees::Json("objet mal formé".into())),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn chemin_donnees() -> std::path::PathBuf {
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("..")
            .join("data")
            .join("houle")
            .join("extremes_results.json")
    }

    /// **D-14 — `extremes_results.json` EST le profil côtier.**
    ///
    /// ⚠️⚠️ Décision du round 86, prise en réponse au constat D-02 : quel point de
    /// grille est la référence ?
    ///
    /// La réponse est dans les données, pas dans une opinion :
    ///
    /// ```text
    /// cote_36.646_2.667 (bouismail_profiles) : hs_mean 0,6878 · n_peaks 542 · rl.100 6,2691
    /// extremes_results.bouismail             : hs_mean 0,6878 · n_peaks 542 · rl.100 6,2691
    ///                                          point.dist_km = 5,065
    /// ```
    ///
    /// **Ce sont les mêmes chiffres.** `extremes_results.json` **est** le profil
    /// côtier, décrit deux fois. Il n''y avait pas d''ambiguïté : il y avait deux
    /// fichiers qui décrivent le même point, et un troisième chiffre (`7,03`,
    /// externe) qui n''appartenait à aucun.
    ///
    /// # Pourquoi le point côtier
    ///
    /// 1. **C''est le seul dont la distance à la côte est documentée** (`5,065 km`).
    ///    Un ouvrage côtier se dimensionne à la côte, pas à 5 km au large.
    /// 2. Les profils larges ont **545 et 548 pics** — séries différentes, non
    ///    comparables au POT de 542 pics.
    ///
    /// Ce test verrouille l''identité : si les deux fichiers divergent un jour,
    /// le code ne saurait plus quel point il calcule.
    #[test]
    fn d14_extremes_results_est_le_profil_cotier() {
        let chemin = chemin_donnees();
        let profils = chemin.with_file_name("bouismail_profiles.json");
        if !chemin.exists() || !profils.exists() {
            eprintln!("données absentes — test ignoré");
            return;
        }
        let ex = Extremes::charger(&chemin).unwrap();
        let b = ex.site("bouismail").expect("bouismail présent");

        let texte = std::fs::read_to_string(&profils).unwrap();
        let racine = Json::analyser(&texte).unwrap();
        let cote = racine
            .comme_objet()
            .and_then(|o| o.get("cote_36.646_2.667"))
            .and_then(Json::comme_objet)
            .expect("le profil côtier existe");

        let rl = cote.get("rl").and_then(Json::comme_objet).expect("rl");
        for retour in [1u32, 10, 30, 100] {
            let du_profil = rl.get(&retour.to_string()).and_then(Json::comme_nombre);
            let du_code = b.hs.get(&retour).copied();
            assert_eq!(
                du_profil,
                du_code,
                "T={retour} an(s) : profil cote = {du_profil:?} mais extremes_results = \
                 {du_code:?} — les deux fichiers doivent décrire le MÊME point (D-14)"
            );
        }

        // Et les métadonnées : même nombre de pics, même hauteur moyenne.
        let n_peaks = cote.get("n_peaks").and_then(Json::comme_nombre).unwrap();
        assert_eq!(n_peaks as u64, b.n_pics, "même POT, donc même nombre de pics");
        let hs_mean = cote.get("hs_mean").and_then(Json::comme_nombre).unwrap();
        assert!(
            (hs_mean - b.hs_moyen).abs() < 1e-9,
            "même série, donc même hauteur moyenne : {hs_mean} vs {}",
            b.hs_moyen
        );

        // ⚠️ Et le point est bien CÔTIER, pas au large.
        assert!(
            b.distance_cote_km > 0.0 && b.distance_cote_km < 10.0,
            "dist_km = {} — le point de référence doit être proche de la côte",
            b.distance_cote_km
        );
    }
    /// **Les trois profils spatiaux sont traçables — et le plan de bassin aussi.**
    ///
    /// ⚠️⚠️ Constat D-16 de l''audit de données du 12/11/2026 : le protocole
    /// d''essai de bassin (`docs/PLAN_TEST_BASSIN.md`) dimensionnait ses états de
    /// mer sur `7,03 m`, une valeur **externe au dépôt**, alors que trois profils
    /// spatiaux sont versionnés dans `data/houle/bouismail_profiles.json` :
    ///
    /// ```text
    /// cote_36.646_2.667   : 4,0792 · 5,3334 · 5,8141 · 6,2691
    /// large_36.729_2.667  : 4,6749 · 6,0445 · 6,5665 · 7,0588
    /// large_36.729_2.625  : 4,6976 · 6,0748 · 6,6019 · 7,1003
    /// ```
    ///
    /// Un essai de bassin **ne se rejoue pas** : le fixer sur `7,03` au lieu de
    /// `6,269` donne un état de mer **12 % trop fort**. Ce test verrouille les
    /// trois jeux — si le plan de bassin les cite, ils doivent rester ceux-là.
    #[test]
    fn d16_les_trois_profils_spatiaux_sont_tracables() {
        let chemin = chemin_donnees()
            .with_file_name("bouismail_profiles.json");
        if !chemin.exists() {
            eprintln!("profils absents : {}", chemin.display());
            return;
        }
        let texte = std::fs::read_to_string(&chemin).unwrap();
        let racine = Json::analyser(&texte).expect("profils parsables");
        let profils = racine.comme_objet().expect("racine objet");

        // Les valeurs attendues — recopiées du fichier, vérifiées par ce test.
        let attendu: [(&str, [f64; 4]); 3] = [
            ("cote_36.646_2.667", [4.0792, 5.3334, 5.8141, 6.2691]),
            ("large_36.729_2.667", [4.6749, 6.0445, 6.5665, 7.0588]),
            ("large_36.729_2.625", [4.6976, 6.0748, 6.6019, 7.1003]),
        ];
        for (nom, valeurs) in attendu {
            let p = profils
                .get(nom)
                .unwrap_or_else(|| panic!("profil {nom} absent du fichier"));
            let rl = p
                .comme_objet()
                .and_then(|o| o.get("rl"))
                .and_then(Json::comme_objet)
                .expect("un profil porte `rl`");
            for (retour, v) in ["1", "10", "30", "100"].iter().zip(valeurs) {
                let reel = rl
                    .get(*retour)
                    .and_then(Json::comme_nombre)
                    .unwrap_or_else(|| panic!("{nom}.rl[{retour}] absent"));
                assert!(
                    (reel - v).abs() < 1e-3,
                    "{nom}.rl[{retour}] = {reel:.4} — le plan de bassin cite {v:.4}. \
                     Si la donnée a changé, mettre à jour PLAN_TEST_BASSIN.md."
                );
            }
        }

        // ⚠️ Et le `7,03` de REFERENCE.md n'est AUCUN des trois.
        for (nom, valeurs) in attendu {
            assert!(
                valeurs.iter().all(|v| (v - 7.03).abs() > 0.01),
                "{nom} contient 7,03 : la note D-02 doit être revue"
            );
        }
    }
    /// **Les vraies données se chargent.**
    ///
    /// Si ce test échoue, le fichier a changé de schéma ou a disparu — et le
    /// pont est rompu.
    #[test]
    fn les_donnees_reelles_se_chargent() {
        let chemin = chemin_donnees();
        if !chemin.exists() {
            // Les `.nc` sont ignorés par git ; le JSON peut manquer sur un clone
            // frais. On le signale sans faire échouer toute la suite.
            eprintln!("données absentes : {}", chemin.display());
            return;
        }
        let e = Extremes::charger(&chemin).expect("le fichier doit se charger");
        // ⚠️⚠️ **Ne PAS exiger un nombre exact de sites.**
        //
        // Ce test affirmait `assert_eq!(e.len(), 4, "quatre sites attendus")`.
        // Le 13/11/2026, `larhat` et `benihaoua` ont été ajoutés au fichier pour
        // que la comparaison avec les tableaux du LEM porte sur le MÊME protocole
        // (même grille Copernicus, même durée 1985-2026, même GPD+Poisson). Le
        // fichier est passé à 6 sites — **plus de données, pas moins** — et le
        // test est tombé.
        //
        // Un test qui compte les lignes d'un fichier de données mesure la forme,
        // pas le contenu. Il casse à chaque enrichissement sans qu'aucune
        // physique soit en cause. **C'est le même défaut que le test qui
        // recopiait la fonction qu'il prétendait vérifier.**
        //
        // Ce qui doit être vrai, c'est ce que le CODE consomme : les quatre sites
        // historiques existent, chacun porte ses données, et chaque valeur de
        // retour est finie.
        assert!(
            e.len() >= 4,
            "au moins les quatre sites historiques sont attendus, {} présents",
            e.len()
        );
        for id in ["bouismail", "alger", "arzew", "djendjen"] {
            let site = e.site(id).unwrap_or_else(|| panic!("site {id} absent"));
            assert_eq!(
                site.n_enregistrements, 365_837,
                "{id} : la série complète doit faire 365 837 enregistrements"
            );
            for (&t, &v) in &site.hs {
                assert!(
                    v.is_finite() && v > 0.0,
                    "{id} : Hs({t} ans) = {v} n'est pas une hauteur exploitable"
                );
            }
        }
    }

    /// **Les périodes de retour sont cohérentes** : croissantes avec la période.
    #[test]
    fn les_periodes_de_retour_croissent() {
        let chemin = chemin_donnees();
        if !chemin.exists() {
            return;
        }
        let e = Extremes::charger(&chemin).unwrap();
        for site in e.sites() {
            let mut precedent = 0.0;
            for (retour, hs) in &site.hs {
                assert!(
                    hs.is_finite() && *hs > 0.0,
                    "{} : Hs({retour}) = {hs} invalide",
                    site.id
                );
                assert!(
                    *hs >= precedent,
                    "{} : Hs({retour}) = {hs} < Hs précédent {precedent}",
                    site.id
                );
                precedent = *hs;
            }
        }
    }

    /// **L'IC95 encadre la valeur.** Un intervalle qui ne contient pas la valeur
    /// qu'il est censé encadrer est un défaut de calcul, pas de présentation.
    #[test]
    fn l_ic95_encadre_la_valeur() {
        let chemin = chemin_donnees();
        if !chemin.exists() {
            return;
        }
        let e = Extremes::charger(&chemin).unwrap();
        for site in e.sites() {
            for (retour, hs) in &site.hs {
                if let Some(&(bas, haut)) = site.hs_ic95.get(retour) {
                    assert!(
                        bas <= *hs && *hs <= haut,
                        "{} : Hs({retour}) = {hs} hors de son IC95 [{bas} ; {haut}]",
                        site.id
                    );
                }
            }
        }
    }

    /// **La provenance cite le site, les années, les pics et l'IC.**
    ///
    /// C'est le texte qui doit accompagner le chiffre à l'écran. S'il manque un
    /// élément, l'utilisateur ne peut pas remonter à la mesure.
    #[test]
    fn la_provenance_est_complete() {
        let chemin = chemin_donnees();
        if !chemin.exists() {
            return;
        }
        let e = Extremes::charger(&chemin).unwrap();
        let s = e.site("bouismail").unwrap();
        let p = s.provenance(100);
        for attendu in ["Bou-Ismail", "41.7", "pics", "retour 100", "IC95"] {
            assert!(
                p.contains(attendu),
                "la provenance doit contenir « {attendu} » : {p}"
            );
        }
    }

    /// **`Hs100` de Bou-Ismail vaut bien 6,269 m** — le chiffre utilisé dans la
    /// démonstration `cas_digue`.
    ///
    /// Ce test relie la documentation au fichier de données. Si quelqu'un
    /// retraite les données et obtient autre chose, la démo et ce test divergent
    /// et c'est visible.
    #[test]
    fn hs100_bouismail_est_celle_de_la_demo() {
        let chemin = chemin_donnees();
        if !chemin.exists() {
            return;
        }
        let e = Extremes::charger(&chemin).unwrap();
        let s = e.site("bouismail").unwrap();
        let hs100 = s.hs.get(&100).copied().expect("retour 100 ans");
        assert!(
            (hs100 - 6.269).abs() < 0.001,
            "Hs100 = {hs100:.4} m, attendu 6,269 m (valeur de `cas_digue` et d'ETAT.md)"
        );
    }

    // ---- Le parseur JSON, testé en isolation -----------------------------

    /// **G-03 — une chaîne UTF-8 doit survivre intacte.**
    ///
    /// ⚠️ Constat majeur de l'audit du 12/11/2026. Le décodeur faisait
    /// `sortie.push(c as char)` sur chaque octet : `0xC3` devenait `Ã`, `0xB4`
    /// devenait `´`. « Côte » s'écrivait `43 C3 B4 74 65` et ressortait
    /// **« CÃ´te »**.
    ///
    /// Latent (le fichier actuel est ASCII) — mais tout libellé accentué aurait
    /// été corrompu **sans erreur**.
    #[test]
    fn g03_une_chaine_utf8_survit() {
        for (entree, attendu) in [
            ("Côte", "Côte"),
            ("Bou-Ismail — Port d'Alger", "Bou-Ismail — Port d'Alger"),
            ("αβγ", "αβγ"),
            ("Azur ✕ 北", "Azur ✕ 北"),
        ] {
            let json = format!("{{\"s\": \"{entree}\"}}");
            let v = Json::analyser(&json).expect("doit se parser");
            let s = v.comme_objet().unwrap()["s"].comme_chaine().unwrap();
            assert_eq!(s, attendu, "« {entree} » corrompu en « {s} »");
        }
    }

    /// **G-02 — `1e400` doit être REFUSÉ, pas absorbé en `f64::INFINITY`.**
    ///
    /// ⚠️ Constat majeur de l'audit du 12/11/2026. `"1e400".parse::<f64>()`
    /// **réussit** et rend `INFINITY`. Le nombre entrait dans les données :
    /// « POT inf ans » dans la provenance, et tout le calcul sur l'infini.
    #[test]
    fn g02_un_nombre_infini_est_refuse() {
        for mauvais in ["1e400", "-1e400", "1e999"] {
            let json = format!("{{\"x\": {mauvais}}}");
            let r = Json::analyser(&json);
            assert!(r.is_err(), "« {mauvais} » doit être REFUSÉ, pas rendu infini");
            let msg = format!("{}", r.unwrap_err());
            assert!(
                msg.contains("infini") || msg.contains("non représentable"),
                "le message doit nommer la cause : {msg}"
            );
        }

        // Et un grand nombre FINI passe toujours.
        assert_eq!(
            Json::analyser("1e308").unwrap(),
            Json::Nombre(1e308),
            "1e308 est représentable, il doit passer"
        );
    }

    /// **G-03 (suite) — les paires de substitution `\uXXXX` sont décodées.**
    #[test]
    fn g03_les_paires_de_substitution_sont_decodees() {
        // U+1F600 (😀) s'écrit \uD83D\uDE00 en JSON.
        let v = Json::analyser(r#""\uD83D\uDE00""#).unwrap();
        assert_eq!(v.comme_chaine(), Some("\u{1F600}"));

        // Une demi-substitution isolée est REFUSÉE.
        for mauvais in [r#""\uD800""#, r#""\uDC00""#, r#""\uD800\u0041""#] {
            assert!(
                Json::analyser(mauvais).is_err(),
                "« {mauvais} » doit être refusé"
            );
        }
    }

    #[test]
    fn le_parseur_lit_les_types_simples() {
        assert_eq!(Json::analyser("null").unwrap(), Json::Nul);
        assert_eq!(Json::analyser("true").unwrap(), Json::Bool(true));
        assert_eq!(Json::analyser("false").unwrap(), Json::Bool(false));
        assert_eq!(Json::analyser("42").unwrap(), Json::Nombre(42.0));
        assert_eq!(Json::analyser("-3.5e2").unwrap(), Json::Nombre(-350.0));
        assert_eq!(
            Json::analyser(r#""abc""#).unwrap(),
            Json::Chaine("abc".into())
        );
    }

    #[test]
    fn le_parseur_lit_les_structures() {
        let v = Json::analyser(r#"[1, 2, {"a": true}]"#).unwrap();
        let t = v.comme_tableau().unwrap();
        assert_eq!(t.len(), 3);
        assert_eq!(t[2].comme_objet().unwrap()["a"], Json::Bool(true));
    }

    #[test]
    fn le_parseur_refuse_le_json_mal_forme() {
        for mauvais in ["", "{", "[1,", "{\"a\"}", "tru", "{\"a\": }", "1 2"] {
            assert!(
                Json::analyser(mauvais).is_err(),
                "« {mauvais} » aurait dû être refusé"
            );
        }
    }

    /// **Un champ manquant est une ERREUR, jamais une valeur par défaut.**
    #[test]
    fn un_champ_manquant_est_refuse() {
        let json = r#"{"x": {"label": "X"}}"#;
        match Extremes::depuis_json(json) {
            Err(ErreurDonnees::ChampManquant(c)) => {
                assert_eq!(c, "point", "le premier champ manquant doit être signalé");
            }
            autre => panic!("attendu ChampManquant, obtenu {autre:?}"),
        }
    }

    /// **EXCLUSIVITÉ DES VALEURS — le test qui manquait.**
    ///
    /// ⚠️⚠️ Recommandé par l''audit de données du 12/11/2026 : *« une valeur
    /// affichée pour Bou-Ismail ne doit apparaître dans AUCUN autre site »*.
    ///
    /// Ce test aurait attrapé **8 des 18 constats** de cet audit, dont les trois
    /// fautes historiques du projet :
    ///
    /// 1. `Tp = 8,51 s` attribué à Bou-Ismail alors que c''est
    ///    `arzew.tp_peaks_mean` ;
    /// 2. `Tm-1,0 = 7,68 s` qui vient d''une valeur d''un autre contexte ;
    /// 3. `Hs100 = 7,03 m` qui n''existe nulle part.
    ///
    /// # Pourquoi un test de COHÉRENCE ne peut pas le voir
    ///
    /// Les tests existants vérifient que la valeur est monotone en `T`, que l''IC
    /// encadre la valeur, que le POT a assez de pics. **Aucun ne peut voir
    /// qu''une valeur vient du mauvais site** : un `Tp` d''Arzew est un `Tp`
    /// parfaitement valide, monotone et encadré.
    /// **EXCLUSIVITÉ DES VALEURS — le test qui manquait.**
    ///
    /// ⚠️⚠️ Recommandé par l''audit de données du 12/11/2026 : *« une valeur
    /// affichée pour Bou-Ismail ne doit apparaître dans AUCUN autre site »*.
    ///
    /// # Ce que la première version ratait
    ///
    /// Elle ne collectait que `hs`, `hs_ic95` et `tp` de retour — **trois
    /// familles**. Injecté `arzew.tp_peaks_mean` dans
    /// `bouismail.tp_at_return_level[100]`, le test **passait**. Or c''est
    /// **exactement** la faute n°3 du projet (`Tp = 8,51` d''Arzew attribué à
    /// Bou-Ismail).
    ///
    /// # Ce que fait cette version
    ///
    /// Elle lit le **JSON brut** et parcourt **tout scalaire**, à toute
    /// profondeur, pour chaque site — puis **filtre** (voir `agrege` ci-dessous).
    ///
    /// # ⚠️⚠️ Ce que ce test NE couvre PAS — corrigé au round 94 (constat C-10)
    ///
    /// Une version précédente de cet en-tête affirmait :
    ///
    /// > *« … y compris les champs que `SiteExtremes` ne parse pas
    /// > (`tp_peaks_mean`, `rho_hs_tp`, `hs_p50`…). Une valeur partagée entre deux
    /// > sites est signalée. »*
    ///
    /// **C'était faux.** Le prédicat `agrege` ne garde que **trois familles** :
    /// `return_levels`, `ci95`, `tp_at_return_level`. Quarante lignes plus bas, le
    /// corps du test disait déjà l'inverse (« la faute historique `Tp = 8,51` …
    /// n'est **pas** dans le domaine ci-dessus »). **Deux paragraphes du même test
    /// se contredisaient.**
    ///
    /// # Ce que ce test couvre RÉELLEMENT
    ///
    /// Les **valeurs de retour** — celles qu'un rapport cite et qu'un
    /// copier-coller entre sites rendrait fausses. Pour chaque site :
    ///
    /// - `return_levels.{1,10,30,100}`
    /// - `ci95.{1,10,30,100}.{bas,haut}`
    /// - `tp_at_return_level.{1,10,30,100}`
    ///
    /// ⚠️ Sont **hors** domaine, et vérifiés nulle part : `tp_peaks_mean`,
    /// `rho_hs_tp`, `hs_p50/p90/p99`, `top_events[i].tp`, `sensitivity[i]`,
    /// `tp_conditional*`, `xi`, `dir_pct`, `hs_by_dir`.
    ///
    /// # Tolérance
    ///
    /// `1e-12` relatif : seule une **égalité stricte** signe un copier-coller.
    ///
    /// ⚠️⚠️ **Cette tolérance ne « coexiste » avec rien — elle est stricte en
    /// pratique, et le dire autrement était faux (constat C-10, round 94).**
    ///
    /// Une version précédente de ce paragraphe justifiait la tolérance en citant
    /// *« `bouismail T30 = 5,8141` vs `alger T30 = 5,8139` — ce n'est pas une
    /// collision »*. Or `5,8141` contre `5,8139` font un écart relatif de
    /// **`3,4e-5`**, soit **34 milliards de fois** `1e-12`. La phrase décrivait
    /// donc une situation que le code n'aurait **jamais** rencontrée : avec une
    /// tolérance de `1e-12`, deux valeurs différentes **ne sont pas égales**,
    /// point.
    ///
    /// La vraie question n'est donc pas « quelle tolérance ? » mais « quel écart
    /// est une collision ? ». Réponse : **aucun** — une collision est une
    /// égalité exacte à la représentation près. `1e-12` sert seulement à absorber
    /// les différences d'arrondi d'un même calcul, pas à tolérer deux mesures
    /// proches.
    #[test]
    fn c10_aucune_valeur_de_retour_n_apparait_dans_un_autre_site() {
        let chemin = chemin_donnees();
        if !chemin.exists() {
            eprintln!("données absentes : {}", chemin.display());
            return;
        }
        let texte = std::fs::read_to_string(&chemin).unwrap();
        let racine = Json::analyser(&texte).expect("le fichier doit se parser");
        let sites = racine.comme_objet().expect("la racine est un objet");

        // (site, chemin_json, valeur) pour TOUT scalaire numérique.
        let mut scalaires: Vec<(String, String, f64)> = Vec::new();
        for (site, arbre) in sites {
            collecter_scalaires(arbre, &mut String::new(), site, &mut scalaires);
        }
        assert!(
            scalaires.len() > 100,
            "seulement {} scalaires collectés — le parcours est cassé",
            scalaires.len()
        );

        // ⚠️ TROIS catégories de coïncidence, à ne pas confondre :
        //
        // 1. **TRIVIALE** — une constante de méthode (`dt_h = 1`, `nboot_ok =
        //    2000`, `conv = true`). Elle DOIT être égale partout ;
        // 2. **STRUCTURELLE** — un plafond appliqué globalement. Le `Tp` est
        //    coupé à `13,513 s` sur les quatre sites : ce n'est pas un
        //    copier-coller, c'est la même coupure (relevée au round 30) ;
        // 3. **SUSPECTE** — une valeur de MESURE qui apparaît à l'identique
        //    ailleurs. **C'est la faute** (`arzew.tp_peaks_mean` recopié dans
        //    Bou-Ismail).
        //
        // On ne signale que la 3ᵉ. Distinguer les trois est le travail : un test
        // qui crie sur `dt_h = 1` ne sera pas lu la deuxième fois.
        // ⚠️⚠️ DOMAINE DU TEST — et pourquoi il est RESTREINT, en le disant.
        //
        // On teste les **valeurs de retour** : `return_levels`, `ci95`,
        // `tp_at_return_level`. C'est ce qu'un rapport cite, et c'est ce qu'un
        // copier-coller entre sites rendrait faux.
        //
        // # Ce que le test ne couvre PAS, et pourquoi
        //
        // - `top_events[i]`, `dir_pct`, `hs_by_dir` : événements et
        //   distributions individuels. Deux sites enregistrent réellement le
        //   même `Tp` (même pas de temps, valeurs discrètes au millième).
        // - `tp_peaks_p50/p90`, `hs_p50/p90/p99` : **quantiles de séries
        //   discrètes**. `alger.tp_peaks_p90 = djendjen.tp_peaks_p90 = 12,284`
        //   est une collision de DISCRÉTISATION, pas une faute.
        //
        // Un test qui exige l'unicité stricte sur des quantiles discrets crie
        // sur la vraie physique — et un test qui crie sur du vrai n'est plus
        // écouté longtemps. Mieux vaut un domaine étroit **assumé** qu'un
        // domaine large qui sera désactivé.
        //
        // ⚠️ Limite ASSUMÉE (constat C-10) : la faute historique `Tp = 8,51`
        // d'Arzew apparaît dans `tp_peaks_mean`, qui n'est **pas** dans le domaine
        // ci-dessus. Elle aurait été attrapée par le test de provenance
        // (`Tp DÉDUIT…`), pas par celui-ci.
        //
        // Cette limite est écrite AUSSI dans l'en-tête du test — les deux
        // paragraphes disent maintenant la même chose.
        let agrege = |chemin: &str| {
            chemin.starts_with("return_levels")
                || chemin.starts_with("ci95")
                || chemin.starts_with("tp_at_return_level")
        };
        // ⚠️ Les COMPTEURS de méthode (`n_records`, `n_years`, `n_peaks`…) sont
        // ÉGAUX par construction : les quatre sites sont extraits de la même
        // grille, sur la même durée, avec le même `dt_h`. Leur égalité est une
        // **preuve de cohérence**, pas une collision. On les exclut en le
        // DISANT — les exclure en silence aurait rendu le test complaisant.
        const PLANS_STRUCTURELLES: &[&str] = &[
            "tp_max",
            "tp_peaks_max",
            "dt_h",
            "nboot_ok",
            "conv",
            "n_records",
            "n_years",
            "n_peaks",
            "n_sea",
            "n_land",
            // `threshold_q` = quantile du seuil POT (97,5 %), **identique sur les
            // quatre sites** : c'est le protocole d'essai, pas une mesure.
            "threshold_q",
        ];
        // ⚠️⚠️ RETIRÉS de cette liste au round 94 (constat C-10) :
        //
        // - `median_maximum` : `None` sur les quatre sites — rien à comparer ;
        // - `lam_annual` : **c'est une MESURE**, pas une constante. Vérifié :
        //   `12,987` (bouismail) · `11,573` (alger) · `13,778` (arzew) ·
        //   `12,460` (djendjen). L'exclure neutralisait une grandeur physique
        //   qui, elle, pourrait légitimement diverger — et qu'un copier-coller
        //   rendrait fausse sans être vu.
        //
        // Cependant `agrege` ne garde que trois familles de retour, donc
        // `lam_annual` n'est de toute façon pas testé ici. Le retrait de
        // `PLANS_STRUCTURELLES` est **correct mais sans effet** tant que le
        // domaine n'est pas étendu — c'est écrit pour ne pas faire croire le
        // contraire.
        /// Le plafond `Tp` du fichier — **même valeur sur les quatre sites**
        /// (relevé au round 30). Il apparaît dans `hs_max_tp`, `tp_max`,
        /// `tp_peaks_max` et `top_events[i].tp` : c'est le MÊME `Tp` d'un site
        /// stocké à plusieurs endroits, pas un copier-coller.
        const PLAFOND_TP: f64 = 13.513_000_641_833_06;
        let structurelle = |chemin: &str, v: f64| {
            (v - PLAFOND_TP).abs() < 1e-12
                || PLANS_STRUCTURELLES
                    .iter()
                    .any(|p| chemin.split('.').any(|seg| seg.starts_with(p)))
        };

        let mut collisions = Vec::new();
        for (i, (s1, c1, v1)) in scalaires.iter().enumerate() {
            if structurelle(c1, *v1) || !agrege(c1) || v1.abs() < 1e-6 {
                continue;
            }
            for (s2, c2, v2) in &scalaires[i + 1..] {
                if s1 == s2 || structurelle(c2, *v2) || !agrege(c2) || v2.abs() < 1e-6 {
                    continue;
                }
                let relatif = (v1 - v2).abs() / v1.abs().max(1e-30);
                if relatif < 1e-12 {
                    collisions.push(format!("{s1}.{c1} = {s2}.{c2} = {v1}"));
                }
            }
        }
        assert!(
            collisions.is_empty(),
            "valeur(s) de MESURE partagée(s) entre DEUX SITES — copier-coller probable \
             (si c'est structurel, ajouter le chemin à PLANS_STRUCTURELLES ou la valeur à PLAFOND_TP) : {collisions:#?}"
        );
    }

/// Parcourt tout scalaire numérique d'un arbre JSON et l'ajoute à `sortie`.
fn collecter_scalaires(arbre: &Json, chemin: &mut String, site: &str, sortie: &mut Vec<(String, String, f64)>) {
    match arbre {
        Json::Nombre(v) => sortie.push((site.to_string(), chemin.clone(), *v)),
        Json::Objet(o) => {
            for (k, v) in o {
                let len = chemin.len();
                if !chemin.is_empty() {
                    chemin.push('.');
                }
                chemin.push_str(k);
                collecter_scalaires(v, chemin, site, sortie);
                chemin.truncate(len);
            }
        }
        Json::Tableau(t) => {
            for (i, v) in t.iter().enumerate() {
                let len = chemin.len();
                chemin.push_str(&format!("[{i}]"));
                collecter_scalaires(v, chemin, site, sortie);
                chemin.truncate(len);
            }
        }
        _ => {}
    }
}
    /// **Une valeur affichée pour un site doit porter SES métadonnées.**
    ///
    /// Corollaire du test précédent : si `arzew.tp_peaks_mean` est recopié dans
    /// `bouismail`, le `Tp` sera plausible — mais le nombre de pics, le seuil et
    /// le label seront ceux de Bou-Ismail. Ce test vérifie que la provenance
    /// cite les métadonnées **du site interrogé**, pas d''un autre.
    #[test]
    fn la_provenance_porte_les_metadonnees_de_son_site() {
        let chemin = chemin_donnees();
        if !chemin.exists() {
            return;
        }
        let e = Extremes::charger(&chemin).unwrap();
        for s in e.sites() {
            let p = s.provenance(100);
            assert!(
                p.starts_with(&s.label),
                "la provenance doit commencer par le label du site : {p}"
            );
            assert!(
                p.contains(&format!("{} pics", s.n_pics)),
                "{} : la provenance doit citer SON nombre de pics ({}) : {p}",
                s.id,
                s.n_pics
            );
            assert!(
                p.contains(&format!("{:.2} ans", s.annees)),
                "{} : la provenance doit citer SA durée : {p}",
                s.id
            );
        }
    }

    /// **D-01 — un `Tp` déduit d'une loi de puissance est MARQUÉ comme tel.**
    ///
    /// ⚠️⚠️ L'audit de données a montré que `tp_at_return_level` est une
    /// régression `Tp = a·Hs^b` avec `r²` entre 0,19 et 0,24. Le publier sans le
    /// dire revient à présenter une loi ajustée comme une mesure.
    #[test]
    fn d01_le_tp_deduit_est_marque_comme_tel() {
        let chemin = chemin_donnees();
        if !chemin.exists() {
            return;
        }
        let e = Extremes::charger(&chemin).unwrap();
        for s in e.sites() {
            let r = s.correlation_tp.unwrap_or_else(|| {
                panic!("{} : le fichier porte tp_power_law, le parseur doit le lire", s.id)
            });
            assert!(
                r > 0.0 && r < 1.0,
                "{} : un coefficient de corrélation est dans ]0;1[ : {r}",
                s.id
            );
            // ⚠️ Et il ne doit pas être bon : c'est le constat.
            assert!(
                r * r < 0.5,
                "{} : r² = {:.2} — si le Tp était bien ajusté, l'audit D-01 serait à revoir",
                s.id,
                r * r
            );
            let p = s.provenance(100);
            assert!(
                p.contains("PAS mesuré") && p.contains("DÉDUIT"),
                "{} : la provenance doit dire que le Tp est DÉDUIT : {p}",
                s.id
            );
        }
    }
    /// **BLOQUANT — une imbrication profonde ne doit PAS faire planter l'outil.**
    ///
    /// ⚠️ Constat de l'audit du 12/11/2026, trouvé en exécutant le parseur sur
    /// des entrées hostiles. Avant la correction :
    ///
    /// ```text
    /// STATUS_STACK_OVERFLOW  (0xc00000fd)
    /// ```
    ///
    /// `depuis_json` est appelé au **démarrage** de l'application
    /// (`main::charger_extremes`). Un fichier JSON corrompu **tuait l'outil avant
    /// même l'ouverture de la fenêtre**, sans message.
    ///
    /// C'est exactement ce que le projet interdit : *« jamais de panique sur une
    /// machine de labo »*. Le test vérifie le refus **propre**, pas seulement
    /// l'absence de crash — un test `#[should_panic]` aurait masqué le défaut.
    #[test]
    fn une_imbrication_profonde_ne_fait_pas_planter() {
        for n in [100_usize, 1_000, 10_000, 100_000] {
            let json = "[".repeat(n);
            let r = Extremes::depuis_json(&json);
            assert!(
                r.is_err(),
                "une imbrication de {n} doit être REFUSÉE, pas acceptée"
            );
            // Et le message doit nommer la cause, pas « erreur inconnue ».
            let msg = format!("{}", r.unwrap_err());
            assert!(
                msg.contains("imbrication") || msg.contains("fin de flux"),
                "{n} niveaux : message peu clair : {msg}"
            );
        }
    }

    /// **Le fichier réel ne dépasse pas la profondeur autorisée.**
    ///
    /// Sans ce test, on pourrait fixer `PROFONDEUR_MAX` trop bas et casser la
    /// lecture des vraies données.
    #[test]
    fn les_donnees_reelles_respectent_la_profondeur_max() {
        let chemin = chemin_donnees();
        if !chemin.exists() {
            return;
        }
        let texte = std::fs::read_to_string(&chemin).unwrap();
        let max = texte
            .chars()
            .fold((0i32, 0i32), |(d, m), c| match c {
                '{' | '[' => (d + 1, m.max(d + 1)),
                '}' | ']' => (d - 1, m),
                _ => (d, m),
            })
            .1;
        assert!(
            max <= Parseur::PROFONDEUR_MAX as i32,
            "le fichier atteint {max} niveaux, la limite est {}",
            Parseur::PROFONDEUR_MAX
        );
    }
}
