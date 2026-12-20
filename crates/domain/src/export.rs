//! **Sortie fichier** — emporter un résultat avec tout ce qui le rend défendable.
//!
//! # Le défaut que ce module corrige
//!
//! Constat **R2** de `docs/audits/CLOTURE_VAGUE_4.md`, présent depuis la vague 4 :
//! *« Aucune sortie fichier. Un ingénieur ne peut pas emporter son résultat. »*
//!
//! # La règle qui gouverne ce module
//!
//! Un fichier exporté est **une capture de l'écran**, pas un chiffre nu. Il doit
//! contenir, dans cet ordre :
//!
//! 1. la **valeur** avec son unité ;
//! 2. sa **plage** et son niveau de confiance ;
//! 3. sa **provenance** (formule, source, page) ;
//! 4. ses **biais connus** — tous, y compris celui de la plage partielle ;
//! 5. ses **manques** — ce qu'on ne sait pas ;
//! 6. la **provenance de la donnée** d'entrée, si elle vient d'une mesure ;
//! 7. un **avertissement final** qui dit ce que le fichier ne prouve pas.
//!
//! # Pourquoi du texte et pas du JSON seul
//!
//! Un JSON est fait pour une machine. Un ingénieur qui ouvre le fichier dans cinq
//! ans doit comprendre **sans** le schéma. On écrit donc du texte structuré,
//! lisible, avec les chiffres alignés.
//!
//! ⚠️ Ce n'est **pas** un format d'archivage : il n'y a ni version de schéma, ni
//! garantie de relecture automatique. C'est un **rapport**.

use crate::calcul::ReponseCalcul;
use crate::resultat::Resultat;

/// Une ligne du rapport, prête à écrire.
#[derive(Debug, Clone, PartialEq)]
pub struct Rapport {
    /// Le contenu texte, en UTF-8.
    pub texte: String,
    /// Le nom de fichier proposé, sans répertoire.
    pub nom_fichier: String,
}

impl Rapport {
    /// Le nombre de lignes.
    #[must_use]
    pub fn lignes(&self) -> usize {
        self.texte.lines().count()
    }
}

/// Construit le rapport texte d'un résultat de calcul.
///
/// # Paramètres
///
/// - `titre` : ce que l'utilisateur a demandé (« dépassement, digue ») ;
/// - `reponse` : la réponse complète — **c'est elle qui porte le verdict** ;
/// - `donnee` : provenance de la donnée d'entrée, si elle vient d'une mesure
///   (`None` = saisie manuelle).
///
/// # Le nom de fichier
///
/// Il est **daté à la seconde** et **slugifié** : un ingénieur qui produit dix
/// essais dans l'heure doit pouvoir les distinguer sans les ouvrir.
#[must_use]
pub fn construire(
    titre: &str,
    reponse: &ReponseCalcul<'_>,
    donnee: Option<&str>,
    horodatage: &str,
) -> Rapport {
    construire_complet(titre, reponse, donnee, horodatage, None, None)
}

/// Le rapport complet, **avec les hypothèses de saisie** (F-17).
///
/// hypotheses = liste (nom, valeur formatée, statut) des entrées qui ont
/// produit le chiffre. None = non fournies (le rapport le dit).
#[must_use]
#[allow(clippy::too_many_arguments)]
pub fn construire_complet(
    titre: &str,
    reponse: &ReponseCalcul<'_>,
    donnee: Option<&str>,
    horodatage: &str,
    origine_seuil: Option<(&str, &str)>,
    hypotheses: Option<&[(&str, String, &str)]>,
) -> Rapport {
    let r = &reponse.resultat;
    let plage = r.plage();

    let mut t = String::with_capacity(2048);

    // ---------------------------------------------------------------- en-tête
    t.push_str("══════════════════════════════════════════════════════════════════\n");
    t.push_str("  LEM — Laboratoire d'Études Maritimes\n");
    t.push_str("  Rapport de calcul\n");
    t.push_str("══════════════════════════════════════════════════════════════════\n\n");
    t.push_str(&format!("  objet      : {titre}\n"));
    t.push_str(&format!("  produit le : {horodatage}\n\n"));

    // ---------------------------------------------------------------- valeur
    t.push_str("── RÉSULTAT ──────────────────────────────────────────────────────\n\n");

    // ⚠️⚠️ **Constat RV-02 de la review du 13/11/2026 — R-04 ÉTAIT VIOLÉE ICI.**
    //
    // `export.rs` ne demandait **rien** au type : ni `est_presentable()`, ni
    // `Provenance::NonVerifie`. Un `Resultat::non_verifie` sortait dans le
    // fichier exactement comme un résultat vérifié. Or ce fichier est **le
    // document qu'on archive et qu'on remet à une autorité portuaire**.
    //
    // Tout le dépôt a été bâti pour empêcher ça — `Resultat::new` refuse `[NV]`,
    // `est_presentable()` existe, l'écran l'affiche en ambre — et la **dernière
    // fonction de la chaîne**, celle qui produit le livrable, ne demandait pas.
    //
    // Le type savait. L'export n'a jamais demandé.
    if !r.est_presentable() {
        t.push_str(
            "  ╔══════════════════════════════════════════════════════════════════╗\n\
             ║  ⚠️  RÉSULTAT NON VÉRIFIÉ — NE PAS PRÉSENTER COMME ACQUIS        ║\n\
             ╚══════════════════════════════════════════════════════════════════╝\n\n\
             \x20 Ce chiffre est marqué [NV] : **au moins une de ses entrées** est une\n\
             \x20 hypothèse, pas une mesure. La FORMULE est sourcée ; ce qui la nourrit\n\
             \x20 ne l'est pas. Voir « HYPOTHÈSES DE SAISIE » plus bas pour savoir laquelle.\n\n\
             \x20 Conformément à R-04 de docs/PROJET.md, un résultat [NV] ne peut PAS\n\
             \x20 être présenté comme un résultat. Il est écrit ici pour être discuté,\n\
             \x20 pas pour être opposé.\n\n",
        );
    }

    // Et la marque du résultat lui-même, toujours — pas seulement quand il est
    // douteux. Un lecteur doit pouvoir distinguer `[L]` de `[C]` de `[NV]` sans
    // remonter dans le corps du rapport.
    t.push_str(&format!(
        "  statut     : {} ({})\n\n",
        r.provenance().niveau.marqueur(),
        r.provenance().source
    ));

    // ⚠️ Le domaine calcule en `m³/s/m`, l'ingénieur lit des `l/s/m`.
    // On imprime les DEUX : l'unité de calcul (traçable) et l'unité de lecture
    // (lisible). Une seule des deux laisserait un doute sur l'échelle.
    let facteur = if r.unite().contains("m³/s/m") { 1000.0 } else { 1.0 };
    if facteur != 1.0 {
        t.push_str(&format!(
            "  {:.4} {}   =   {:.1} l/s/m\n\n",
            r.valeur(),
            r.unite(),
            r.valeur() * facteur
        ));
    } else {
        t.push_str(&format!("  {:.4} {}\n\n", r.valeur(), r.unite()));
    }

    // ---------------------------------------------------------------- plage
    //
    // ⚠️ Constat G-06 de l'audit du 12/11/2026 : la VALEUR était imprimée en
    // deux unités, la PLAGE en une seule (`m³/s/m`). Un lecteur qui compare les
    // deux lignes doit pouvoir le faire sans convertir de tête.
    if facteur != 1.0 {
        t.push_str(&format!(
            "  plage      : [{:.4} ; {:.4}] {}  =  [{:.1} ; {:.1}] l/s/m  à {:.0} %\n",
            plage.min,
            plage.max,
            r.unite(),
            plage.min * facteur,
            plage.max * facteur,
            plage.niveau * 100.0
        ));
    } else {
        t.push_str(&format!(
            "  plage      : [{:.4} ; {:.4}] {}  à {:.0} %\n",
            plage.min,
            plage.max,
            r.unite(),
            plage.niveau * 100.0
        ));
    }

    // L'autre bord : c'est lui qui informe.
    //
    // ⚠️⚠️ CONSTATS G-04 ET F-02 — LA DÉDUCTION PAR POSITION EST SUPPRIMÉE.
    //
    // Le code a d'abord fait (G-04) :
    //
    // ```text
    // let vers_min = (valeur - min).abs() < (valeur - max).abs();
    // let (autre, role) = if vers_min { (max, "cas de design") } else { (min, "cas moyen") };
    // ```
    //
    // puis (correction G-04) il a gardé `vers_min` pour choisir la VALEUR et
    // pris l'origine dans `plage.origine_*` — ce qui était juste **par
    // coïncidence**, tant que `q` était exactement l'une des deux bornes.
    //
    // L'audit final (F-02) a relevé que la position décidait encore de la
    // valeur : si `q` n'est plus sur une borne, la ligne affiche une étiquette
    // qui ne correspond pas au chiffre.
    //
    // **On ne déduit plus rien.** La plage est un encadrement
    // `[q(CasMoyen) ; q(CasDesign)]` — c'est garanti par `calculer_depassement`.
    // L'autre bord est celui qui n'a PAS produit la valeur, et son origine vient
    // du type. Si elle est inconnue, on l'écrit au lieu de l'inventer.
    let (autre, origine) = match (plage.origine_min, plage.origine_max) {
        // La borne basse est la moyenne : l'autre bord est le design.
        (crate::resultat::OrigineBorne::CasMoyen, o) => (plage.max, o),
        // La borne basse est le design : l'autre bord est la moyenne.
        (crate::resultat::OrigineBorne::CasDesign, o) => (plage.min, o),
        // Toute autre combinaison : on ne devine pas.
        _ => (f64::NAN, crate::resultat::OrigineBorne::Inconnue),
    };

    // G-06 : même remarque que pour la plage — deux unités ou aucune.
    if autre.is_nan() {
        t.push_str(
            "  autre bord : non affiché — l'origine des bornes n'est pas celle d'un \
             encadrement moyenne/design.\n\n",
        );
    } else if facteur != 1.0 {
        t.push_str(&format!(
            "  autre bord : {autre:.4} {unite}  =  {autre_l:.1} l/s/m  ({role})\n\n",
            unite = r.unite(),
            autre_l = autre * facteur,
            role = origine.libelle()
        ));
    } else {
        t.push_str(&format!(
            "  autre bord : {autre:.4} {unite}  ({role})\n\n",
            unite = r.unite(),
            role = origine.libelle()
        ));
    }

    // -------------------------------------------------- sensibilité IC95 (D-04)
    //
    // ⚠️⚠️ CONSTAT D-04 — `SensibiliteHm0` était calculée, PAYÉE (trois
    // évaluations EurOtop supplémentaires), stockée dans la réponse… et
    // **exportée nulle part**. Le rapport imprimait une plage de coefficients et
    // laissait croire que c'était toute l'incertitude.
    //
    // Le libellé est une décision : ce n'est PAS un intervalle de confiance sur
    // `q`, c'est la sensibilité au même niveau de sûreté. Le texte le dit.
    t.push_str("── SENSIBILITÉ À L'IC95 SUR Hm0 ─────────────────────────────────\n\n");
    // ✅ RV-08 — TROIS cas, pas deux. « aucun IC95 fourni » et « IC95 fourni
    // mais propagation impossible » ne doivent pas produire le même texte :
    // le second est une erreur à nommer, pas une absence.
    match &reponse.sensibilite_hm0 {
        crate::calcul::Sensibilite::Calculee(s) => {
            t.push_str(&format!(
                "  Hm0 bas  = {:.3} m  →  q = {:.4} m³/s/m\n",
                s.hm0_bas, s.q_a_hm0_bas
            ));
            t.push_str(&format!(
                "  Hm0 haut = {:.3} m  →  q = {:.4} m³/s/m\n\n",
                s.hm0_haut, s.q_a_hm0_haut
            ));
            t.push_str(
                "  ⚠️ Ce n'est PAS un intervalle de confiance sur q. C'est la\n  \
                 sensibilité du résultat à l'incertitude de sa donnée d'entrée,\n  \
                 évaluée au MÊME niveau de sûreté.\n\n",
            );
        }
        crate::calcul::Sensibilite::Absente => {
            t.push_str(
                "  Aucun IC95 fourni sur Hm0 : q n'est qualifié que par sa plage de\n  \
                 coefficients (moyenne → design). L'incertitude de la DONNÉE d'entrée\n  \
                 n'est donc pas quantifiée ici.\n\n",
            );
        }
        crate::calcul::Sensibilite::Echec(cause) => {
            t.push_str(&format!(
                "  ⚠️ IC95 FOURNI, mais la propagation a échoué :\n  {cause}\n\n  \
                 Le résultat est calculé au Hm0 de travail, mais son incertitude\n  \
                 d'entrée reste NON QUANTIFIÉE pour cet essai.\n\n"
            ));
        }
    }

    // ---------------------------------------------------------------- verdict
    t.push_str(&format!("  verdict    : {}\n", reponse.verdict.libelle()));
    // ⚠️ G-19 : le seuil, AVEC son statut, juste sous le verdict. Un verdict
    // sans seuil documenté a l'air de sortir d'une norme.
    match origine_seuil {
        Some((libelle, statut)) => {
            t.push_str(&format!("  seuil      : {libelle}  {statut}\n\n"));
        }
        None => {
            // Pas de bouton : c'est l'opérateur qui a posé le seuil. On le dit.
            if !matches!(reponse.verdict, crate::calcul::Verdict::SansSeuil) {
                t.push_str(
                    "  seuil      : saisi à la main — sa provenance n'est pas \
                     enregistrée\n\n",
                );
            } else {
                t.push('\n');
            }
        }
    }

    // ---------------------------------------------------------------- provenance
    t.push_str("── PROVENANCE DE LA FORMULE ──────────────────────────────────────\n\n");
    t.push_str(&format!("  {}\n\n", r.provenance()));

    // ---------------------------------------------------- provenance donnée
    t.push_str("── PROVENANCE DE LA DONNÉE ───────────────────────────────────────\n\n");
    match donnee {
        Some(d) => t.push_str(&format!("  {d}\n\n")),
        None => t.push_str(
            "  Saisie manuelle. Aucun enregistrement n'accompagne cette valeur :\n  \
             sa provenance est la responsabilité de l'opérateur.\n\n",
        ),
    }

    // ---------------------------------------------------------------- biais
    // ⚠️ F-17 DE L'AUDIT FINAL DU 12/11/2026 — LES HYPOTHÈSES DE SAISIE.
    //
    // Aucun livrable ne citait les valeurs `[NV]` qui ont POURTANT produit le
    // chiffre : `Rc`, `cot α`, `Dn50`, `Δ`, `N`, `P`, `Sd`, `Tm`, le revêtement.
    // Un rapport qui donne un verdict sans dire sur quoi il repose ne permet pas
    // de le contester — seulement de le croire.
    //
    // On les imprime, **avant** les biais : ce sont les données d'entrée, elles
    // précèdent l'interprétation.
    if let Some(h) = hypotheses {
        t.push_str("── HYPOTHÈSES DE SAISIE ──────────────────────────────────────────\n\n");
        if h.is_empty() {
            t.push_str("  Aucune hypothèse enregistrée.\n\n");
        } else {
            for (nom, valeur, statut) in h {
                t.push_str(&format!("  {nom:<16}: {valeur}  {statut}\n"));
            }
            t.push_str(
                "\n  ⚠️ Ces valeurs sont des ENTRÉES, pas des résultats. Si l'une est \n  \
                 fausse, le verdict l'est aussi — quelle que soit la qualité de la \n  \
                 formule. Les valeurs marquées [NV] ne viennent pas d'une mesure de \n  \
                 ce dépôt.\n\n",
            );
        }
    }

    t.push_str("── BIAIS CONNUS ──────────────────────────────────────────────────\n\n");
    if r.biais().is_empty() {
        t.push_str("  Aucun biais déclaré. Ce n'est PAS une garantie d'exactitude :\n  \
                    c'est l'absence de biais répertorié à cette date.\n\n");
    } else {
        for (i, b) in r.biais().iter().enumerate() {
            t.push_str(&format!("  {}. {}\n\n", i + 1, b.description()));
        }
    }

    // ---------------------------------------------------------------- manques
    t.push_str("── CE QUI MANQUE ─────────────────────────────────────────────────\n\n");
    if r.manques().is_empty() {
        t.push_str("  Rien de déclaré manquant.\n\n");
    } else {
        for m in r.manques() {
            t.push_str(&format!("  · {m}\n"));
        }
        t.push('\n');
    }

    // ------------------------------------------------------- incohérence
    if r.incoherence_interne() {
        t.push_str("── ⚠️ INCOHÉRENCE INTERNE ────────────────────────────────────────\n\n");
        t.push_str(&format!(
            "  La valeur {:.4} sort de sa propre plage [{:.4} ; {:.4}].\n  \
             La plage a été calculée sur autre chose que la valeur.\n\n",
            r.valeur(),
            plage.min,
            plage.max
        ));
    }

    // ------------------------------------------------------- avertissement
    t.push_str("── AVERTISSEMENT ─────────────────────────────────────────────────\n\n");
    if biais_plage_partielle(r) {
        t.push_str(
            "  La plage de ce résultat ne couvre PAS la variabilité entre ouvrages.\n  \
             Mesure sur 6 057 essais CLASH : dispersion 1,23 décade contre 0,52 publiée.\n  \
             Le chiffre est juste en moyenne, son INTERVALLE est trop optimiste.\n  \
             Voir docs/audits/BANC_CLASH.md.\n\n",
        );
    }
    t.push_str(
        "  Ce rapport ne constitue PAS une validation du modèle. Le niveau VVUQ 5\n  \
         (validation) n'est pas atteint : une seule source indépendante, sans\n  \
         stratification. Un chiffre juste n'est pas un chiffre validé.\n\n",
    );

    // ---------------------------------------------------------------- pied
    t.push_str("══════════════════════════════════════════════════════════════════\n");
    t.push_str("  Marquage : [V] vérifié · [L] lu avec page · [C] calculé et testé\n");
    t.push_str("             [NV] non vérifié — jamais présentable comme résultat\n");
    t.push_str("══════════════════════════════════════════════════════════════════\n");

    Rapport {
        texte: t,
        nom_fichier: nom_de_fichier(titre, horodatage),
    }
}

/// Construit le rapport puis l'**écrit** à côté de l'exécutable.
///
/// # Erreurs
///
/// Écriture impossible (disque plein, droits, chemin invalide).
pub fn ecrire(
    titre: &str,
    reponse: &ReponseCalcul<'_>,
    donnee: Option<&str>,
    horodatage: &str,
    origine_seuil: Option<(&str, &str)>,
    hypotheses: Option<&[(&str, String, &str)]>,
    repertoire: &std::path::Path,
) -> std::io::Result<std::path::PathBuf> {
    let rapport = construire_complet(
        titre,
        reponse,
        donnee,
        horodatage,
        origine_seuil,
        hypotheses,
    );

    // ⚠️ CONSTAT G-07 DE L'AUDIT DU 12/11/2026 — CORRIGÉ.
    //
    // `std::fs::write` **écrase** un fichier existant en silence. Le nom porte
    // l'horodatage à la **seconde** : deux exports dans la même seconde, et le
    // premier disparaît sans un mot. Un rapport d'ingénierie n'est pas un cache
    // — il ne doit jamais être détruit par accident.
    //
    // On cherche un nom libre : `…-00.txt`, puis `…-00-1.txt`, `…-00-2.txt`…
    // Après 100 tentatives, on rend une erreur plutôt que d'écraser.
    let base = chemin_sans_extension(&rapport.nom_fichier);
    let mut chemin = repertoire.join(&rapport.nom_fichier);

    // ⚠️ CONSTAT V-09 DE L'AUDIT DE VÉRIFICATION DU 12/11/2026 — CORRIGÉ.
    //
    // La première version testait `chemin.exists()` PUIS écrivait. Entre les
    // deux, un autre processus pouvait créer le fichier : c'est une **course**
    // (TOCTOU), et `fs::write` écrasait alors le rapport d'autrui.
    //
    // On crée maintenant le fichier **atomiquement** avec `create_new(true)` :
    // le système refuse si le nom existe déjà, sans fenêtre entre le test et
    // l'écriture. Si le nom est pris, on essaie le suivant.
    //
    // Le message d'erreur a aussi été corrigé : « 100 exports dans la même
    // seconde ? » était un **diagnostic inventé**. On ne sait pas pourquoi les
    // 100 noms sont pris ; on dit ce qu'on sait.
    let mut n = 0_u32;
    let mut fichier = loop {
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&chemin)
        {
            Ok(f) => break f,
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
                n += 1;
                if n > 100 {
                    return Err(std::io::Error::new(
                        std::io::ErrorKind::AlreadyExists,
                        format!(
                            "aucun nom libre pour « {} » après 100 tentatives \
                             ({base}, {base}-1 … {base}-100). Le répertoire \
                             contient peut-être déjà d'autres rapports du même \
                             objet.",
                            rapport.nom_fichier
                        ),
                    ));
                }
                chemin = repertoire.join(format!("{base}-{n}.txt"));
            }
            Err(e) => return Err(e),
        }
    };

    use std::io::Write;
    fichier.write_all(rapport.texte.as_bytes())?;
    Ok(chemin)
}

/// Retire l'extension `.txt` d'un nom de fichier.
fn chemin_sans_extension(nom: &str) -> String {
    nom.strip_suffix(".txt").unwrap_or(nom).to_string()
}

/// Le biais « plage partielle » est-il posé ?
fn biais_plage_partielle(r: &Resultat<'_>) -> bool {
    r.biais().contains(&crate::biais::BiaisConnu::PlageNeCouvrePasLaVariabiliteInterOuvrages)
}

/// Slugifie un titre pour en faire un nom de fichier.
///
/// Garde les lettres ASCII, les chiffres et les tirets ; remplace le reste par
/// `-`. Jamais d'accent ni d'espace dans un nom de fichier.
#[must_use]
pub fn slug(titre: &str) -> String {
    let mut s = String::with_capacity(titre.len());
    let mut dernier_tiret = true;
    for c in titre.chars() {
        if c.is_ascii_alphanumeric() {
            s.push(c.to_ascii_lowercase());
            dernier_tiret = false;
        } else if !dernier_tiret {
            s.push('-');
            dernier_tiret = true;
        }
    }
    while s.ends_with('-') {
        s.pop();
    }
    if s.is_empty() {
        "resultat".to_string()
    } else {
        s
    }
}

/// `lem-<slug>-<horodatage>.txt`
#[must_use]
fn nom_de_fichier(titre: &str, horodatage: &str) -> String {
    let h = slug(horodatage);
    format!("lem-{}-{}.txt", slug(titre), h)
}

// =========================================================================
// WAVE 2B-1 — Export Dossier d'Étude V2 avec verrouillage dur R-04
// =========================================================================

/// Dossier structuré d'étude côtière/maritime Wave 2 combinant l'évaluateur multi-domaines
/// et l'éventuelle interrogation d'analogues CLASH.
#[derive(Debug, Clone, PartialEq)]
pub struct DossierEtudeV2 {
    /// Contenu texte formaté pour l'ingénieur.
    pub texte_lisible: String,
    /// Nom de fichier daté recommandé.
    pub nom_fichier: String,
    /// Domaine d'ouvrage évalué.
    pub statut_domaine: String,
    /// `true` uniquement si toutes les sorties sont présentables (aucun `[NV]` ni `OutOfDomain`).
    pub est_presentable: bool,
    /// Verrou dur R-04 : `true` si l'export officiel opposable doit être bloqué.
    pub bloque_par_r04: bool,
    /// Motif exact du blocage R-04 le cas échéant.
    pub raison_blocage_r04: Option<String>,
    /// Entrées ou statuts `[NV]` relevés.
    pub entrees_non_verifiees: Vec<String>,
    /// Réserves et manques recensés.
    pub manques: Vec<String>,
    /// Verdict global lisible (`"TIENT"`, `"NE TIENT PAS"`, `"calculé, sans seuil"`).
    pub verdict_global: &'static str,
    /// Métadonnées structurées clef -> valeur pour export machine.
    pub indicateurs: Vec<(String, String)>,
}

/// Construit le [`DossierEtudeV2`] complet pour inspection/discussion.
#[must_use]
pub fn construire_dossier_etude_v2<'a>(
    titre: &str,
    cas: &crate::calcul::CasEtudeV2<'a>,
    rep: &crate::calcul::ReponseEtudeV2<'a>,
    clash: Option<&crate::clash_analogues::ResultatAnaloguesClash<'a>>,
    horodatage: &str,
) -> DossierEtudeV2 {
    let mut nvs: Vec<String> = rep
        .entrees_non_verifiees
        .iter()
        .map(|s| (*s).to_string())
        .collect();
    if let Some(c) = clash
        && !c.est_presentable
    {
        nvs.push(format!("CLASH {:?} [NV]", c.envelope));
    }
    let est_presentable = rep.est_presentable && clash.is_none_or(|c| c.est_presentable);
    let bloque_par_r04 = !est_presentable;
    let raison_blocage_r04 = if bloque_par_r04 {
        if let Some(msg) = rep.message_indisponibilite {
            Some(format!("R-04 bloquée ({msg})"))
        } else {
            Some(format!("R-04 bloquée : éléments non vérifiés [{}]", nvs.join(", ")))
        }
    } else {
        None
    };

    let mut indicateurs = Vec::new();
    indicateurs.push(("ouvrage".into(), cas.structure.nom().to_string()));
    indicateurs.push(("domaine".into(), format!("{:?}", rep.domaine)));
    indicateurs.push(("est_presentable".into(), est_presentable.to_string()));
    indicateurs.push(("verdict".into(), rep.verdict.libelle().to_string()));

    let mut t = String::with_capacity(2048);
    t.push_str("══════════════════════════════════════════════════════════════════\n");
    t.push_str("  LEM — DOSSIER D'ÉTUDE WAVE 2 (Option A)\n");
    t.push_str("══════════════════════════════════════════════════════════════════\n");
    t.push_str(&format!("  Objet    : {titre} ({})\n", cas.id));
    t.push_str(&format!("  Ouvrage  : {}\n", cas.structure.nom()));
    t.push_str(&format!("  Date     : {horodatage}\n"));
    t.push_str(&format!("  Verdict  : {}\n\n", rep.verdict.libelle()));

    if let Some(ref motif) = raison_blocage_r04 {
        t.push_str("  ⚠️  VERROU R-04 ACTIF — DOCUMENT NON OPPOSABLE [NV] :\n");
        t.push_str(&format!("      {motif}\n\n"));
    }

    if let Some(tr) = rep.transfert_pied {
        t.push_str(&format!(
            "  Transfert large->pied : H0' = {:.3} m | H1/3,toe = {:.3} m | beta_toe = {:.2}° | Qb = {:.4}\n",
            tr.h_0_prime, tr.h_1_3_toe, tr.beta_toe_deg, tr.q_b
        ));
        indicateurs.push(("h_1_3_toe_m".into(), format!("{:.4}", tr.h_1_3_toe)));
    }
    if let Some(ref sq) = rep.surverse_q_l_s_m {
        t.push_str(&format!(
            "  Surverse / Débit      : {:.3} {} ({})\n",
            sq.valeur(),
            sq.unite(),
            sq.provenance()
        ));
        indicateurs.push(("surverse_val".into(), format!("{:.4}", sq.valeur())));
    }
    if let Some(ref gp) = rep.grandeur_principale {
        t.push_str(&format!(
            "  Grandeur principale   : {:.4} {} ({})\n",
            gp.valeur(),
            gp.unite(),
            gp.provenance()
        ));
        indicateurs.push(("grandeur_val".into(), format!("{:.4}", gp.valeur())));
    }
    if let Some(ca) = rep.indicateurs_caisson {
        let berme_txt = match ca.berme_m50_t {
            Some(m) => format!("{m:.2} t"),
            None => String::from("N/A [NV]"),
        };
        t.push_str(&format!(
            "  Caisson Goda-Takahashi: p1={:.2} kPa | alpha_I={:.3} | SF_slide={:?} | Berme M50={berme_txt}\n",
            ca.p1_kpa, ca.alpha_i, ca.sf_glissement
        ));
        if let Some(m) = ca.berme_m50_t {
            indicateurs.push(("berme_m50_t".into(), format!("{m:.4}")));
        }
    }
    if let Some(aff) = rep.affouillement {
        let sm_txt = match aff.s_m_m {
            Some(s) => format!("{s:.3} m"),
            None => String::from("N/A [NV]"),
        };
        t.push_str(&format!(
            "  Affouillement P-02    : KC={:.2} | Sm={sm_txt} | Shields={:?}\n",
            aff.kc, aff.ratio_shields
        ));
        if let Some(s) = aff.s_m_m {
            indicateurs.push(("affouillement_sm_m".into(), format!("{s:.4}")));
        }
    }
    if let Some(c) = clash {
        t.push_str(&format!(
            "  Analogues CLASH       : {:?} | d_mean={:.4} | q_med={:?} ({})\n",
            c.envelope, c.d_mean, c.q_median_m3_s_m, c.provenance
        ));
        indicateurs.push(("clash_d_mean".into(), format!("{:.4}", c.d_mean)));
    }
    if !rep.manques.is_empty() {
        t.push_str("\n  Réserves & Manques :\n");
        for m in &rep.manques {
            t.push_str(&format!("   · {m}\n"));
        }
    }

    DossierEtudeV2 {
        texte_lisible: t,
        nom_fichier: nom_de_fichier(titre, horodatage),
        statut_domaine: format!("{:?}", rep.domaine),
        est_presentable,
        bloque_par_r04,
        raison_blocage_r04,
        entrees_non_verifiees: nvs,
        manques: rep.manques.clone(),
        verdict_global: rep.verdict.libelle(),
        indicateurs,
    }
}

/// Exporte un dossier V2 sur disque **uniquement** si le verrou dur R-04 est levé (`!bloque_par_r04`).
/// Refuse avec `ErrorKind::PermissionDenied` dès qu'une grandeur `[NV]` ou CLASH `OutOfDomain` est présente.
pub fn exporter_dossier_defendable_v2(
    dossier: &DossierEtudeV2,
    repertoire: &std::path::Path,
) -> std::io::Result<std::path::PathBuf> {
    if dossier.bloque_par_r04 || !dossier.est_presentable {
        return Err(std::io::Error::new(
            std::io::ErrorKind::PermissionDenied,
            dossier
                .raison_blocage_r04
                .clone()
                .unwrap_or_else(|| String::from("Export bloqué par verrou dur R-04 [NV]")),
        ));
    }
    let chemin = repertoire.join(&dossier.nom_fichier);
    let mut f = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&chemin)?;
    use std::io::Write;
    f.write_all(dossier.texte_lisible.as_bytes())?;
    Ok(chemin)
}

// Exposer le biais pour les appelants qui veulent le nom sans la constante.
#[cfg(test)]
mod tests {
    use super::*;
    use crate::biais::BiaisConnu;
    use crate::calcul::{calculer_depassement, EntreesTalus, Verdict};
    use crate::provenance::Provenance;
    use crate::resultat::{Plage, Resultat};
    use lem_physics::eurotop::NiveauSurete;

    fn entrees() -> EntreesTalus {
        EntreesTalus {
            hm0: Some(6.269),
            tm_minus_1_0: Some(10.014),
            // ⚠️ F-04 : `Tm` temporelle ≈ 0,86 × Tm-1,0 pour JONSWAP γ=3,3.
            tm: Some(8.612),
            cot_alpha: Some(3.0),
            rc: Some(3.0),
            dn50: None,
            delta: None,
            n_vagues: None,
            sd: None,
            permeabilite: None,
            q_admissible_l: Some(1.0),
            incidence_rad: None,
            profondeur_m: None,
            hm0_ic95: Some((5.50, 6.91)),
            // ⚠️ F-13 : enrochement, pas béton.
            revetement: Some(lem_physics::eurotop::Revetement::RochesDeuxCouchesPerm),
            // ⚠️ D-01 : entrées vérifiées — ce module teste le rapport, pas la
            // présentabilité.
            provenance_entrees: crate::calcul::ProvenanceEntrees {
                hm0: Some(lem_physics::Provenance::Fichier),
                tm_minus_1_0: Some(lem_physics::Provenance::Calcule),
                tm: Some(lem_physics::Provenance::Livre),
                cot_alpha: Some(lem_physics::Provenance::Livre),
                rc: Some(lem_physics::Provenance::Livre),
                ..Default::default()
            },
        }
    }

    fn reponse() -> ReponseCalcul<'static> {
        calculer_depassement(&entrees(), NiveauSurete::Moyenne).unwrap()
    }

    /// **RV-02 — le rapport exporté DIT qu'un résultat n'est pas vérifié.**
    ///
    /// ⚠️⚠️ Constat de la review du 13/11/2026. `export.rs` ne demandait rien au
    /// type : ni `est_presentable()`, ni la marque. Un `Resultat::non_verifie`
    /// sortait dans le fichier **exactement comme un résultat vérifié** — alors
    /// que ce fichier est le document qu'on archive et qu'on remet à une autorité.
    ///
    /// C'est R-04 violée au **point de sortie**, par la seule fonction de la
    /// chaîne qui ne demandait pas au type. Le type savait ; l'export n'a jamais
    /// demandé.
    ///
    /// # Pourquoi ce test pouvait manquer
    ///
    /// Aucun test n'exportait un `Resultat::non_verifie` : tous partaient d'un
    /// cas aux entrées `[L]`/`[C]`. Un test qui n'exerce jamais le cas douteux ne
    /// peut pas voir une omission sur ce cas.
    #[test]
    fn rv02_un_resultat_non_verifie_est_signale_dans_le_fichier() {
        // 1. Un cas VÉRIFIÉ ne porte pas l'avertissement.
        let verifie = reponse();
        assert!(
            verifie.resultat.est_presentable(),
            "le cas de test doit être vérifié au départ"
        );
        let rapport_verifie = construire_complet(
            "digue vérifiée",
            &verifie,
            None,
            "2026-11-13T01:00",
            Some(("structure (1 l/s/m)", "[NV] pratique")),
            None,
        );
        assert!(
            !rapport_verifie.texte.contains("RÉSULTAT NON VÉRIFIÉ"),
            "un résultat [L] ne doit PAS porter l'avertissement — sinon \
             l'avertissement ne distingue plus rien"
        );

        // 2. Le MÊME cas, avec une entrée passée en `[NV]`.
        let mut e = entrees();
        e.provenance_entrees.rc = Some(lem_physics::Provenance::NonVerifie);
        let non_verifie = calculer_depassement(&e, NiveauSurete::Moyenne).unwrap();
        assert!(
            !non_verifie.resultat.est_presentable(),
            "Rc [NV] doit rendre le résultat non présentable"
        );

        let rapport = construire_complet(
            "digue non vérifiée",
            &non_verifie,
            None,
            "2026-11-13T01:00",
            Some(("structure (1 l/s/m)", "[NV] pratique")),
            None,
        );

        assert!(
            rapport.texte.contains("RÉSULTAT NON VÉRIFIÉ"),
            "le fichier DOIT avertir : un [NV] exporté sans avertissement est \
             R-04 violée au point de sortie"
        );
        assert!(
            rapport.texte.contains("[NV]"),
            "le rapport doit porter la marque [NV] du résultat"
        );
        // Et il doit renvoyer le lecteur vers les hypothèses, pas le laisser seul.
        assert!(
            rapport.texte.contains("HYPOTHÈSES DE SAISIE"),
            "l'avertissement doit pointer vers la section qui nomme l'entrée fautive"
        );
    }

    /// **D-04 — la sensibilité à l'IC95 est EXPORTÉE, avec le bon libellé.**
    ///
    /// Avant cette correction, `SensibiliteHm0` était calculée, payée (trois
    /// évaluations EurOtop), stockée — et **0 ligne dans le rapport**. Un
    /// ingénieur lisait une plage de coefficients et croyait que c'était toute
    /// l'incertitude, alors que son `Hm0` bouge de 5,50 à 6,91 m (+26 %).
    #[test]
    fn d04_la_sensibilite_ic95_est_dans_le_rapport() {
        let r = reponse();
        let s = r
            .sensibilite_hm0
            .valeur()
            .expect("la fixture fournit un IC95 → la sensibilité doit exister");

        let texte = construire_complet(
            "t",
            &r,
            None,
            "2026-11-13T00:00:00",
            None,
            None,
        ).texte;

        assert!(
            texte.contains("SENSIBILITÉ À L'IC95 SUR Hm0"),
            "la section doit être titrée"
        );
        // Les quatre nombres qui composent la sensibilité sont présents.
        assert!(
            texte.contains(&format!("{:.3} m", s.hm0_bas)),
            "la borne basse de l'IC95 doit être imprimée"
        );
        assert!(
            texte.contains(&format!("{:.3} m", s.hm0_haut)),
            "la borne haute de l'IC95 doit être imprimée"
        );
        assert!(
            texte.contains(&format!("{:.4} m³/s/m", s.q_a_hm0_bas)),
            "q à la borne basse doit être imprimé"
        );
        assert!(
            texte.contains(&format!("{:.4} m³/s/m", s.q_a_hm0_haut)),
            "q à la borne haute doit être imprimé"
        );
        // Le libellé qui empêche la lecture fautive.
        assert!(
            texte.contains("PAS un intervalle de confiance sur q"),
            "le rapport doit interdire explicitement la lecture « IC sur q »"
        );
    }

    /// **D-04 — sans IC95, le rapport dit que l'incertitude d'entrée n'est pas
    /// quantifiée.** Un silence se lirait comme « il n'y a pas d'incertitude ».
    #[test]
    fn d04_sans_ic95_le_rapport_le_dit() {
        let mut e = entrees();
        e.hm0_ic95 = None;
        let r = calculer_depassement(&e, NiveauSurete::Moyenne).unwrap();
        assert!(matches!(r.sensibilite_hm0, crate::calcul::Sensibilite::Absente));

        let texte = construire_complet("t", &r, None, "2026-11-13T00:00:00", None, None).texte;
        assert!(
            texte.contains("Aucun IC95 fourni sur Hm0"),
            "l'absence doit être NOMMÉE, pas silencieuse"
        );
    }

    /// **RV-08 — les TROIS états de `Sensibilite` produisent TROIS textes.**
    ///
    /// Le défaut : `Echec` et `Absente` étaient le même `None`, donc le même
    /// texte. Un ingénieur qui avait saisi son IC95 lisait « Aucun IC95 fourni »
    /// et croyait à un bug de saisie.
    ///
    /// On construit ici les trois `ReponseCalcul` à la main — c'est le seul
    /// moyen d'exercer `Echec`, qu'aucun cas réel ne produit de façon fiable.
    #[test]
    fn rv08_les_trois_etats_donnent_trois_textes_differents() {
        let base = reponse();

        let avec = |sens: crate::calcul::Sensibilite| ReponseCalcul {
            resultat: base.resultat.clone(),
            verdict: base.verdict,
            sensibilite_hm0: sens,
        };

        let t_absent = construire_complet(
            "t",
            &avec(crate::calcul::Sensibilite::Absente),
            None,
            "h",
            None,
            None,
        )
        .texte;

        let t_echec = construire_complet(
            "t",
            &avec(crate::calcul::Sensibilite::Echec(
                "Hm0 = 5.500 m : hors domaine".to_string(),
            )),
            None,
            "h",
            None,
            None,
        )
        .texte;

        // 1. Absent : le texte dit qu'aucun IC95 n'a été fourni.
        assert!(t_absent.contains("Aucun IC95 fourni"));
        assert!(!t_absent.contains("a échoué"));

        // 2. Échec : le texte dit que l'IC95 A été fourni et que ça a échoué,
        //    AVEC la cause. Il ne doit PAS prétendre à une absence.
        assert!(
            t_echec.contains("IC95 FOURNI") && t_echec.contains("échoué"),
            "un échec doit être nommé : {t_echec}"
        );
        assert!(
            t_echec.contains("Hm0 = 5.500 m"),
            "la cause doit être citée : {t_echec}"
        );
        assert!(
            !t_echec.contains("Aucun IC95 fourni"),
            "un IC95 fourni ne doit JAMAIS être présenté comme absent (RV-08)"
        );

        // 3. Les deux textes diffèrent — c'était le défaut.
        assert_ne!(t_absent, t_echec, "les deux états doivent se distinguer");
    }

    /// **Le rapport contient TOUT ce qui est à l'écran — et rien de moins.**
    ///
    /// C'est le test qui empêche la régression : un rapport qui n'aurait que la
    /// valeur redeviendrait un chiffre nu.
    #[test]
    fn le_rapport_contient_tout_l_ecran() {
        let rap = construire("dépassement, digue", &reponse(), Some("Bou-Ismail, POT"), "2026-11-12T04:00");
        let t = &rap.texte;

        for (nom, attendu) in [
            ("la valeur", "l/s/m"),
            ("la plage", "plage      : ["),
            ("l'autre bord", "autre bord :"),
            ("le verdict", "verdict    :"),
            ("la provenance", "EurOtop"),
            ("la donnée", "Bou-Ismail, POT"),
            ("les biais", "BIAIS CONNUS"),
            ("les manques", "CE QUI MANQUE"),
            ("l'avertissement", "AVERTISSEMENT"),
            ("le marquage", "[NV]"),
        ] {
            assert!(t.contains(attendu), "le rapport doit contenir {nom} (« {attendu} »)");
        }
    }

    /// **Sans donnée mesurée, le rapport le DIT.**
    #[test]
    fn sans_donnee_le_rapport_le_dit() {
        let rap = construire("test", &reponse(), None, "2026-11-12T04:00");
        assert!(
            rap.texte.contains("Saisie manuelle"),
            "le rapport doit signaler une saisie manuelle : {}",
            rap.texte
        );
    }

    /// **Le biais de plage partielle est repris en toutes lettres.**
    #[test]
    fn le_rapport_repete_la_plage_partielle() {
        let rap = construire("test", &reponse(), None, "2026-11-12T04:00");
        assert!(
            rap.texte.contains("ne couvre PAS la variabilité entre ouvrages"),
            "le rapport doit reprendre le biais de plage : {}",
            rap.texte
        );
        assert!(
            rap.texte.contains("6 057 essais CLASH"),
            "et citer sa source mesurée"
        );
    }

    /// **Le rapport dit qu'il n'est PAS une validation.**
    ///
    /// C'est la phrase la plus importante du fichier : un ingénieur qui
    /// l'envoie à un tiers ne doit pas laisser croire que le modèle est validé.
    #[test]
    fn le_rapport_dit_qu_il_n_est_pas_une_validation() {
        let rap = construire("test", &reponse(), None, "2026-11-12T04:00");
        assert!(
            rap.texte.contains("ne constitue PAS une validation"),
            "le rapport doit refuser le mot « validation » : {}",
            rap.texte
        );
        assert!(rap.texte.contains("VVUQ 5"));
    }

    /// **Le verdict est celui de la réponse**, pas une conclusion reformulée.
    #[test]
    fn le_verdict_est_celui_de_la_reponse() {
        let r = reponse();
        assert_eq!(r.verdict, Verdict::NeTientPas, "cas de test : dépasse le seuil");
        let rap = construire("test", &r, None, "2026-11-12T04:00");
        assert!(
            rap.texte.contains(r.verdict.libelle()),
            "le rapport doit citer le verdict littéral : {}",
            rap.texte
        );
    }

    /// **Un résultat incohérent est signalé dans le fichier.**
    #[test]
    fn une_incoherence_est_signalee_dans_le_fichier() {
        // On fabrique un résultat dont la valeur sort de sa plage.
        let plage = Plage::new(1.0, 2.0, 0.68).unwrap();
        let resultat = Resultat::new(5.0, "m", plage, Provenance::livre("test")).unwrap();
        let r = ReponseCalcul {
            resultat,
            verdict: Verdict::SansSeuil,
            sensibilite_hm0: crate::calcul::Sensibilite::Absente,
        };
        let rap = construire("test", &r, None, "2026-11-12T04:00");
        assert!(
            rap.texte.contains("INCOHÉRENCE INTERNE"),
            "le fichier doit signaler l'incohérence : {}",
            rap.texte
        );
    }

    /// **Le nom de fichier ne contient ni accent ni espace.**
    #[test]
    fn le_nom_de_fichier_est_sain() {
        let rap = construire(
            "Dépassement — digue du port d'Alger",
            &reponse(),
            None,
            "2026-11-12T04:05:09",
        );
        let n = &rap.nom_fichier;
        assert!(n.starts_with("lem-"), "préfixe : {n}");
        assert!(n.ends_with(".txt"), "extension : {n}");
        assert!(
            n.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.'),
            "le nom doit être ASCII sans espace : {n}"
        );
    }

    /// Le slug est stable et lisible.
    #[test]
    fn le_slug_est_stable() {
        assert_eq!(slug("Dépassement, digue"), "d-passement-digue");
        assert_eq!(slug("  ---  "), "resultat");
        assert_eq!(slug("A_b C"), "a-b-c");
    }

    /// **Le rapport fait au moins 25 lignes** — un rapport de 3 lignes n'est pas
    /// un rapport.
    #[test]
    fn le_rapport_a_une_vraie_taille() {
        let rap = construire("test", &reponse(), Some("donnée"), "2026-11-12T04:00");
        assert!(
            rap.lignes() >= 25,
            "rapport trop court : {} lignes",
            rap.lignes()
        );
    }

    /// **Écriture réelle sur disque, puis relecture.**
    #[test]
    fn le_fichier_s_ecrit_et_se_relit() {
        let dir = std::env::temp_dir().join("lem-test-export");
        std::fs::create_dir_all(&dir).unwrap();
        let chemin = ecrire("essai", &reponse(), None, "2026-11-12T04:00", None, None, &dir).unwrap();
        let relu = std::fs::read_to_string(&chemin).unwrap();
        assert!(relu.contains("RÉSULTAT"));
        assert!(relu.contains("AVERTISSEMENT"));
        std::fs::remove_file(&chemin).ok();
    }

    /// **G-08 — les branches « aucun biais » et « aucun manque » sont exercées.**
    ///
    /// ⚠️ Constat mineur de l'audit du 12/11/2026 : ces deux branches étaient
    /// écrites et **jamais testées**. Or leurs messages portent une nuance qui
    /// compte :
    ///
    /// - « Aucun biais déclaré. **Ce n'est PAS une garantie d'exactitude** » —
    ///   l'absence de biais répertorié n'est pas l'absence de biais ;
    /// - « Rien de déclaré manquant » — pas « rien ne manque ».
    ///
    /// Une branche non testée est une branche qui peut mentir sans qu'on le sache.
    #[test]
    fn g08_les_branches_vides_sont_exercees() {
        let plage = Plage::new(1.0, 2.0, 0.68).unwrap();
        // Un résultat SANS biais et SANS manque — construit à la main.
        let resultat = Resultat::new(1.5, "m", plage, Provenance::livre("test")).unwrap();
        let r = ReponseCalcul {
            resultat,
            verdict: Verdict::SansSeuil,
            sensibilite_hm0: crate::calcul::Sensibilite::Absente,
        };
        assert!(r.resultat.biais().is_empty(), "le cas de test doit être vide");
        assert!(r.resultat.manques().is_empty());

        let rap = construire("vide", &r, None, "2026-11-12T05:00");

        assert!(
            rap.texte.contains("Aucun biais déclaré"),
            "la branche « aucun biais » doit s'afficher : {}",
            rap.texte
        );
        assert!(
            rap.texte.contains("Ce n'est PAS une garantie d'exactitude"),
            "et SON AVERTISSEMENT doit suivre : l'absence de biais répertorié \
             n'est pas l'absence de biais"
        );
        assert!(
            rap.texte.contains("Rien de déclaré manquant"),
            "la branche « aucun manque » doit s'afficher"
        );
        // Et on ne prétend pas que « rien ne manque ».
        assert!(
            !rap.texte.contains("Rien ne manque"),
            "le rapport ne doit pas affirmer l'absence de manque"
        );
    }
    /// **G-07 — un rapport existant n'est JAMAIS écrasé.**
    ///
    /// ⚠️ Constat mineur de l'audit du 12/11/2026. `fs::write` **écrase** en
    /// silence, et le nom ne porte l'horodatage qu'à la **seconde** : deux
    /// exports dans la même seconde, et le premier disparaît sans un mot.
    ///
    /// **Un rapport d'ingénierie n'est pas un cache.** Ce test exporte deux fois
    /// avec le MÊME horodatage et vérifie que les deux fichiers existent, avec
    /// des noms distincts.
    #[test]
    fn g07_un_rapport_existant_n_est_pas_ecrase() {
        let dir = std::env::temp_dir().join("lem-test-export-g07");
        std::fs::create_dir_all(&dir).unwrap();
        // On nettoie d'abord pour un résultat déterministe.
        for e in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
            std::fs::remove_file(e.path()).ok();
        }

        let horo = "2026-11-12T05:00:00";
        let a = ecrire("collision", &reponse(), None, horo, None, None, &dir).unwrap();
        let b = ecrire("collision", &reponse(), None, horo, None, None, &dir).unwrap();
        let c = ecrire("collision", &reponse(), None, horo, None, None, &dir).unwrap();

        assert_ne!(a, b, "deux exports ne doivent pas viser le même fichier");
        assert_ne!(b, c);
        assert!(a.exists(), "le premier export doit avoir survécu");
        assert!(b.exists());
        assert!(c.exists());
        assert_eq!(
            std::fs::read_dir(&dir).unwrap().count(),
            3,
            "trois exports, trois fichiers"
        );

        for e in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
            std::fs::remove_file(e.path()).ok();
        }
    }

    /// Le biais exposé par `biais_plage_partielle` est bien celui du résultat.
    #[test]
    fn le_biais_de_plage_est_detecte() {
        let r = reponse();
        assert!(r
            .resultat
            .biais()
            .contains(&BiaisConnu::PlageNeCouvrePasLaVariabiliteInterOuvrages));
        assert!(biais_plage_partielle(&r.resultat));
    }

    #[test]
    fn v2_verrou_dur_r04_bloque_nv_et_clash_out_of_domain() {
        use crate::calcul::{evaluer_cas_etude_v2, CasEtudeV2};
        use crate::clash_analogues::{
            rechercher_analogues_clash, EnregistrementClash, EnvelopeStatus, ModeNoyauClash,
            PoolAnaloguesClash, G_CLASH,
        };
        use crate::provenance::Niveau;
        use crate::site::EtatMerV2;
        use crate::structure::StructureV2;

        let mer_ok = EtatMerV2 {
            hm0_m: Some(2.0),
            tp_s: Some(7.0),
            tm_minus_1_0_s: Some(6.3),
            tm_s: Some(5.4),
            beta_rad: Some(0.0),
            profondeur_toe_m: Some(10.0),
            hm0_ic95: None,
            est_au_large: false,
            bathymetrie_transfert: None,
            provenance_houle: Niveau::Livre,
            source_houle: "Test R-04",
        };
        let cas_ok = CasEtudeV2 {
            id: "r04-ok",
            titre: "Digue validée",
            structure: StructureV2::TalusEnrochement {
                nom: "Digue",
                cot_alpha: 2.0,
                dn50_m: Some(1.2),
                delta: Some(1.65),
                permeabilite: Some(0.4),
                n_vagues: Some(3000.0),
                sd_admissible: Some(2.0),
                rc_m: Some(3.0),
                revetement: Some(lem_physics::eurotop::Revetement::RochesDeuxCouchesPerm),
            },
            etat_mer: mer_ok,
            q_admissible_l_s_m: Some(50.0),
            sf_caisson_min: None,
            duree_affouillement_s: None,
            surete: lem_physics::eurotop::NiveauSurete::Moyenne,
        };
        let rep_ok = evaluer_cas_etude_v2(&cas_ok).unwrap();

        let corpus: Vec<EnregistrementClash> = (0..10)
            .map(|i| EnregistrementClash {
                id: i,
                test_name: format!("C-{i}"),
                reference_id: (i as i32) + 1,
                reference_citation: None,
                hm0_toe_m: 0.10,
                tm_m1_0_toe_s: 1.5,
                beta_deg: 0.0,
                h_m: 0.25,
                ht_m: 0.25,
                bt_m: 0.0,
                hb_m: 0.0,
                b_berm_m: 0.0,
                rc_m: 0.10 + 0.005 * (i as f64),
                ac_m: 0.10 + 0.005 * (i as f64),
                gc_m: 0.0,
                cotad: 2.0,
                cotaincl: 2.0,
                gf: 1.0,
                wf_pool_eligible: true,
                q_obs_m3_s_m: 1e-4,
                log10_q_star: -3.5,
            })
            .collect();

        let mut req_in = corpus[0].comme_requete(false);
        req_in.hm0_toe_m = 0.101;
        let clash_in = rechercher_analogues_clash(
            &corpus,
            &req_in,
            10,
            ModeNoyauClash::Gaussien,
            PoolAnaloguesClash::WfFiableSeulement,
        )
        .unwrap();
        assert_eq!(clash_in.envelope, EnvelopeStatus::InDomain);

        let dir = std::env::temp_dir().join("lem-test-export-v2-r04");
        std::fs::create_dir_all(&dir).unwrap();
        for e in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
            std::fs::remove_file(e.path()).ok();
        }

        let dos_ok = construire_dossier_etude_v2(
            "Test R04 OK",
            &cas_ok,
            &rep_ok,
            Some(&clash_in),
            "2026-11-28T02:20:00",
        );
        assert!(dos_ok.est_presentable);
        assert!(!dos_ok.bloque_par_r04);
        let p_ok = exporter_dossier_defendable_v2(&dos_ok, &dir).expect("export permis si présentable");
        assert!(p_ok.exists());
        std::fs::remove_file(&p_ok).ok();

        // CLASH OutOfDomain -> verrou dur R-04 bloque avec PermissionDenied
        let mut req_ood = corpus[0].comme_requete(false);
        req_ood.hm0_toe_m = 8.0;
        req_ood.cotad = 10.0;
        req_ood.cotaincl = 20.0;
        req_ood.beta_deg = 80.0;
        req_ood.rc_m = -2.0;
        let _ = G_CLASH;
        let clash_ood = rechercher_analogues_clash(
            &corpus,
            &req_ood,
            10,
            ModeNoyauClash::Gaussien,
            PoolAnaloguesClash::WfFiableSeulement,
        )
        .unwrap();
        assert_eq!(clash_ood.envelope, EnvelopeStatus::OutOfDomain);
        let dos_ood = construire_dossier_etude_v2(
            "Test R04 OOD",
            &cas_ok,
            &rep_ok,
            Some(&clash_ood),
            "2026-11-28T02:20:01",
        );
        assert!(dos_ood.bloque_par_r04);
        let err_ood = exporter_dossier_defendable_v2(&dos_ood, &dir).unwrap_err();
        assert_eq!(err_ood.kind(), std::io::ErrorKind::PermissionDenied);

        // Domaine non modélisé [NV] -> verrou dur R-04 bloque avec PermissionDenied
        let cas_port = CasEtudeV2 {
            id: "r04-port",
            titre: "Port NV",
            structure: StructureV2::PortAgitation { nom: "Bassin" },
            etat_mer: mer_ok,
            q_admissible_l_s_m: None,
            sf_caisson_min: None,
            duree_affouillement_s: None,
            surete: lem_physics::eurotop::NiveauSurete::Moyenne,
        };
        let rep_port = evaluer_cas_etude_v2(&cas_port).unwrap();
        let dos_port = construire_dossier_etude_v2(
            "Test Port NV",
            &cas_port,
            &rep_port,
            None,
            "2026-11-28T02:20:02",
        );
        assert!(dos_port.bloque_par_r04);
        let err_port = exporter_dossier_defendable_v2(&dos_port, &dir).unwrap_err();
        assert_eq!(err_port.kind(), std::io::ErrorKind::PermissionDenied);
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 0);
    }
}
