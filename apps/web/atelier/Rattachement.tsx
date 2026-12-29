import { useRef, useState, type FormEvent } from "react";
import { Geodesic } from "geographiclib-geodesic";
import { Check, Download, FileUp, MapPinned, X } from "lucide-react";
import { fmt, lireSite, telecharger, type Fiche, type Leve } from "./site";
import "./rattachement.css";

export function positionWgs(f:Fiche, x:number, z:number) {
  const azimut = f.azimut_z_deg + Math.atan2(x,z)*180/Math.PI;
  const q = Geodesic.WGS84.Direct(f.centre_lat_deg,f.centre_lon_deg,azimut,Math.hypot(x,z));
  return { lat:q.lat2!, lon:q.lon2! };
}

// Projection du nord au centre sur le plan de l'écran, y compris en vue oblique.
export function directionNord(azimut:number, camera:number, inclinaison:number) {
  const angle=camera-azimut*Math.PI/180;
  return Math.atan2(Math.sin(angle),Math.cos(angle)*Math.cos(inclinaison));
}

const etats = {
  declare: "Déclaré · sans témoins",
  conforme: "Témoins dans les tolérances",
  hors_tolerance: "Écarts hors tolérance",
};

export function Rattachement({s,appliquer}:{s:Leve; appliquer:(v:Leve)=>void}) {
  const panneau=useRef<HTMLDialogElement>(null);
  const fichier=useRef<HTMLInputElement>(null);
  const f=s.projet.site.rattachement;
  const bilan=s.rattachement;
  const r=s.reference;
  const [erreur,signaler]=useState("");
  const [charge,attendre]=useState(false);
  const [edition,editer]=useState(!f);
  const [aperçu,verifier]=useState<Leve>();
  const nom=s.projet.site.source.nom.replace(/\.csv$/i,"");
  const etat=bilan?etats[bilan.etat]:"Repère local";
  const ferme=()=>{ if(!charge) panneau.current?.close(); };

  async function operation(action:()=>Promise<void>) {
    attendre(true);signaler("");
    try { await action(); }
    catch(e) { signaler(e instanceof SyntaxError?"Fiche JSON illisible.":e instanceof Error?e.message:"Opération impossible."); }
    finally { attendre(false); }
  }
  async function tester(fiche:unknown) {
    const v=await lireSite({action:"rattacher",projet:s.projet,fiche});
    verifier(v);
    editer(false);
  }
  function declarer(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const texte=(k:string)=>String(data.get(k)).trim();
    const fiche:Fiche={
      schema:"lem.rattachement.1",leve_sha256:r.sha256,crs:"EPSG:4326",
      campagne:texte("campagne"),date_leve:texte("date"),source:texte("source"),
      centre_lat_deg:Number(texte("lat")),centre_lon_deg:Number(texte("lon")),
      azimut_z_deg:Number(texte("angle")),reference_zh:texte("zh"),
    };
    void operation(()=>tester(fiche));
  }
  const vue=aperçu??s;
  const resultat=vue.rattachement;
  const meta=vue.projet.site.rattachement;
  const controle=meta?.controle;
  return <>
    <button className="geoEntree" data-etat={bilan?.etat} onClick={()=>{
      signaler("");editer(!f);verifier(undefined);panneau.current?.showModal();
    }}><MapPinned/>{etat}</button>
    <dialog ref={panneau} className="fiche" aria-labelledby="titreGeo"
      onCancel={e=>{if(charge)e.preventDefault();}}>
      <h2 id="titreGeo">Rattachement du levé
        <button aria-label="Fermer la fiche" disabled={charge} onClick={ferme}><X/></button>
      </h2>
      <div className="geoSource">
        <b>{s.projet.site.source.nom}</b>
        <span>Centre X {fmt(r.centre_x_m)} · Z {fmt(r.centre_z_m)} m</span>
        <code title="SHA-256 du levé">{r.sha256}</code>
      </div>
      {s.projet.site.synthetique&&<p className="reserve">Terrain synthétique · Le rattachement ne constitue pas un levé réel.</p>}
      {edition ? <form id="declaration" onSubmit={declarer}>
        <div className="champs">
          <label>Campagne<input name="campagne" required maxLength={100} defaultValue={meta?.campagne}/></label>
          <label>Date du levé<input name="date" type="date" required defaultValue={meta?.date_leve}/></label>
          <label>Source du levé<input name="source" required maxLength={120} defaultValue={meta?.source}/></label>
          <label>Référence locale du ZH<input name="zh" required maxLength={120} defaultValue={meta?.reference_zh}/></label>
        </div>
        <h3>Centre de grille · WGS84 (EPSG:4326)</h3>
        <div className="champs angles">
          <label>Latitude (°)<input name="lat" type="number" min={-90} max={90} step="any" required defaultValue={meta?.centre_lat_deg}/></label>
          <label>Longitude (°)<input name="lon" type="number" min={-180} max={180} step="any" required defaultValue={meta?.centre_lon_deg}/></label>
          <label>Azimut +Z (°)<input name="angle" type="number" min={0} max={359.99999999} step="any" required defaultValue={meta?.azimut_z_deg}/></label>
        </div>
        <p>Projection locale équidistante. Azimut horaire depuis le nord vrai au centre. +X à droite de +Z. Cotes déjà en m ZH.</p>
        {f?.controle&&<p className="reserve">La nouvelle déclaration remplacera la fiche et ses témoins après confirmation.</p>}
      </form> : meta&&resultat&&<>
        <h3 data-etat={resultat.etat}>{etats[resultat.etat]}{aperçu?" · Aperçu":""}</h3>
        <dl className="metadata">
          <dt>Campagne</dt><dd>{meta.campagne} · {meta.date_leve}</dd>
          <dt>Source</dt><dd>{meta.source}</dd>
          <dt>Centre WGS84</dt><dd>{fmt(meta.centre_lat_deg,7)}° / {fmt(meta.centre_lon_deg,7)}°</dd>
          <dt>Azimut +Z</dt><dd>{fmt(meta.azimut_z_deg,4)}°</dd>
          <dt>Référence ZH</dt><dd>{meta.reference_zh}</dd>
          {controle&&<><dt>Contrôles</dt><dd>{controle.origine}</dd></>}
        </dl>
        {controle?<div className="residus">
          <table>
            <thead><tr><th>Témoin</th><th>XY ≤ {controle.tolerance_xy_m} m</th><th>|Δ ZH| ≤ {controle.tolerance_zh_m} m</th><th>État</th></tr></thead>
            <tbody>{resultat.ecarts.map(v=><tr key={v.id} data-echec={!v.conforme}>
              <td>{v.id}</td><td>{fmt(v.distance_m,4)}</td><td>{fmt(v.delta_zh_m,4)}</td><td>{v.conforme?"Dans les limites":"Hors limites"}</td>
            </tr>)}</tbody>
          </table>
        </div>:<p>Position indicative. Aucune mesure indépendante fournie.</p>}
        <div className="geoActions">
          <button disabled={charge} onClick={()=>editer(true)}>Modifier</button>
          <button disabled={charge} onClick={()=>telecharger(meta,nom+".repere.json")}><Download/>Fiche JSON</button>
          {resultat.etat==="conforme"&&!aperçu&&<button disabled={charge} onClick={()=>operation(async()=>{
            const geo=await lireSite({action:"geojson",projet:s.projet});
            telecharger(geo,nom+".geojson");
          })}><Download/>GeoJSON</button>}
        </div>
      </>}
      {erreur&&<p role="status" className="reserve">{erreur}</p>}
      <div className="geoActions bas">
        <input type="file" ref={fichier} hidden accept=".json" aria-label="Fiche de rattachement" onChange={e=>{
          const file=e.target.files?.[0];
          e.target.value="";
          if(file) void operation(async()=>{
            if(file.size>256*1024) throw new Error("Fiche limitée à 256 Kio.");
            await tester(JSON.parse(await file.text()));
          });
        }}/>
        <button disabled={charge} onClick={()=>fichier.current?.click()}><FileUp/>Charger une fiche</button>
        {edition?<button disabled={charge} className="principal" type="submit" form="declaration">Vérifier</button>:
          aperçu&&<button disabled={charge} className="principal" onClick={()=>{
            appliquer(aperçu);ferme();
          }}><Check/>Appliquer au site</button>}
      </div>
    </dialog>
  </>;
}
