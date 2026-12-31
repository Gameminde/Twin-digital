import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowDownToLine, Box, Check, ChevronRight, Crosshair, Download, FileUp,
  Focus, FolderOpen, Layers, MapPin, MapPinPlus, Minus, MountainSnow, Plus,
  RotateCcw, ScanLine, Trash2, Waves, WavesArrowUp, X, type LucideIcon,
} from "lucide-react";
import "@fontsource-variable/ibm-plex-sans";
import "@fontsource/ibm-plex-mono/400.css";
import { creerScene } from "./relief";
import { directionNord, positionWgs, Rattachement } from "./Rattachement";
import { enregistrer, fmt, idSonde, lireSite, point, telecharger, type Leve, type Projet } from "./site";
import "./atelier.css";
import { CanalEssai } from "./CanalEssai";
import { HouleBassin } from "./HouleBassin";

function Outil({ icon:Icon, nom, actif, clic }: {
  icon:LucideIcon; nom:string; actif?:boolean; clic:()=>void;
}) {
  return <button className="outil" aria-label={nom} title={nom} aria-pressed={actif} onClick={clic}>
    <Icon size={18}/>
  </button>;
}

function Profil({s,i,choisir}:{s:Leve;i:number;choisir:(i:number)=>void}) {
  const r=s.reference;
  const debut=Math.floor(i/r.nx)*r.nx;
  const ligne=s.cotes.slice(debut,debut+r.nx);
  const niveau=s.bilan?.entree.niveau_zh_m??0;
  const min=Math.min(niveau,...ligne), max=Math.max(niveau,...ligne);
  const x=(j:number)=>j/(r.nx-1)*1000;
  const y=(h:number)=>8+(max-h)/Math.max(max-min,.001)*82;
  const xy=ligne.map((h,j)=>x(j)+","+y(h)).join(" ");
  const curseur=x(i-debut);
  return <div className="profil">
    <div className="profilTitre"><ScanLine size={16}/><b>{s.rattachement?"Coupe suivant X":"Coupe Ouest / Est"}</b><span>{s.rattachement?"Z":"N"} {fmt(point(s,i).nord_m)} m</span>
      <small>Altitude · m ZH</small></div>
    <div className="graph">
      <div className="bornes"><span>{fmt(max,1)}</span><span>{fmt(min,1)}</span></div>
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label="Coupe du fond, échelles indépendantes">
        <polygon points={"0,100 "+xy+" 1000,100"} fill="#cbe3e1"/>
        {s.bilan&&<rect x={0} y={y(niveau)} width={1000} height={100-y(niveau)} fill="#70cde4" opacity=".32"/>}
        <polyline points={xy} fill="none" stroke="#007776" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
        <line x1={0} x2={1000} y1={y(niveau)} y2={y(niveau)} stroke="#2b7195" strokeDasharray="5 5"/>
        <line x1={curseur} x2={curseur} y1={0} y2={100} stroke="#e47619" strokeWidth="1.5"/>
      </svg>
      <i style={{left:curseur/10+"%",top:y(s.cotes[i])+"%"}}/>
      <input type="range" aria-label="Position de la sonde sur la coupe" min={0} max={r.nx-1} value={i-debut}
        onChange={e=>choisir(debut+Number(e.target.value))}/>
      <div className="distances">{[0,.25,.5,.75,1].map(t=><span key={t}>{fmt(t*r.largeur_m, r.largeur_m%4?1:0)} m</span>)}</div>
    </div>
  </div>;
}

function Atelier({s,modifier,erreur,rattacher}:{s:Leve;modifier:(p:Projet)=>void;erreur:(msg:string)=>void;rattacher:(v:Leve)=>void}) {
  const r=s.reference, points=s.projet.sondes;
  const sondes=useMemo(()=>points.map(p=>p.noeud),[points]);
  const nom=(j:number)=>idSonde(points[j].id);
  const canvas=useRef<HTMLCanvasElement>(null);
  const vue=useRef<ReturnType<typeof creerScene>|null>(null);
  const [selection,choisir]=useState(sondes[0]??Math.floor(r.nz/2)*r.nx+Math.floor(r.nx/2));
  const [coupe,setCoupe]=useState(true);
  const [plan,setPlan]=useState(false);
  const [aspect,voirLittoral]=useState(s.projet.site.synthetique);
  const [isolignes,lignes]=useState(true);
  const [facteur,echelle]=useState(s.projet.site.synthetique?3:1);
  const [overlay,setOverlay]=useState({points:[] as {left:number;top:number;i:number}[],angle:0,px:1,inclinaison:0});
  const [panne,stop]=useState(false);
  const niveau=s.bilan?.entree.niveau_zh_m;
  const littoral=aspect&&!plan;
  const state={sondes,selection,isolignes,facteur,coupe,niveau,littoral};
  const p=point(s,selection), ordre=sondes.indexOf(selection);
  const fiche=s.projet.site.rattachement;
  const geo=useMemo(()=>fiche?positionWgs(fiche,p.x,p.nord):null,[fiche,p.x,p.nord]);
  const nord=directionNord(fiche?.azimut_z_deg??0,overlay.angle,overlay.inclinaison);
  const sec=r.min_zh_m>=0;
  const mini=sec?0:Math.min(r.min_zh_m,-1);
  const maxi=r.max_zh_m<=0&&!sec?0:Math.max(1,r.max_zh_m);
  const barre=[.1,.2,.5,1,2,5,10,20,50,100,200,500,1000,2000,5000,10000].filter(m=>m*overlay.px<=130).pop();
  useLayoutEffect(()=>{
    const el=canvas.current!;
    function perte(e: Event){e.preventDefault(); stop(true);}
    el.addEventListener("webglcontextlost",perte);
    try {
      vue.current=creerScene(el,s,state,choisir,(points,angle,px,inclinaison)=>setOverlay({points,angle,px,inclinaison}));
    } catch(e) {
      console.error(e);
      stop(true);
    }
    return ()=>{ el.removeEventListener("webglcontextlost",perte); vue.current?.dispose(); vue.current=null; };
    // Une instance par levé. Les changements de sondes ne recréent jamais la caméra.
  },[]);
  useLayoutEffect(()=>vue.current?.appliquer(state),[selection,sondes,isolignes,facteur,coupe,niveau,littoral]);
  function cadrer(nouveau:boolean) {
    vue.current?.cadrer(nouveau);
    setPlan(nouveau);
  }
  function ajouter() {
    if(sondes.length>=32) return erreur("Limite de 32 sondes par site.");
    let id=1;
    while(points.some(pt=>pt.id===id)) id++;
    if (ordre<0) modifier({...s.projet,sondes:[...points,{id,noeud:selection}]});
  }
  const dx=r.largeur_m/(r.nx-1),dy=r.longueur_m/(r.nz-1);
  return <div className="travail">
    <main>
      <div className="scene">
        <canvas ref={canvas} aria-label="Relief bathymétrique interactif"/>
        {overlay.points.map(({i,left,top})=>{
          const j=sondes.indexOf(i);
          return j<0?null:<button key={i} className={"balise"+(i===selection?" active":"")}
            onClick={()=>choisir(i)} style={{left,top}} title={"Sonde "+nom(j)}>{nom(j)}</button>;
        })}
        <div className="modes">
          <button aria-pressed={littoral} onClick={()=>{voirLittoral(true);cadrer(false);}}><Waves/>Littoral</button>
          <button aria-pressed={!plan&&!aspect} onClick={()=>{voirLittoral(false);cadrer(false);}}><Box size={15}/>Relief</button>
          <button aria-pressed={plan} onClick={()=>cadrer(true)}><Layers size={15}/>Plan</button>
        </div>
        <div className="boussole" style={{transform:"rotate("+nord+"rad)"}}>
          <span>N</span>
          <svg viewBox="0 0 40 56"><path d="M20 3L31 38L20 31L9 38Z" fill="#153747"/><path d="M20 3L20 31L9 38Z" fill="#049487"/></svg>
        </div>
        <div className="outils">
          <Outil icon={Plus} nom="Zoom avant" clic={()=>vue.current?.zoom(1.3)}/>
          <Outil icon={Minus} nom="Zoom arrière" clic={()=>vue.current?.zoom(1/1.3)}/>
          <Outil icon={Focus} nom="Recadrer le site" clic={()=>cadrer(plan)}/>
          <hr/>
          <Outil icon={MountainSnow} nom="Courbes de niveau" actif={!littoral&&isolignes} clic={()=>{if(littoral){voirLittoral(false);lignes(true);}else lignes(!isolignes);}}/>
          <Outil icon={ScanLine} nom={fiche?"Coupe suivant X":"Coupe Ouest / Est"} actif={coupe} clic={()=>setCoupe(!coupe)}/>
        </div>
        {panne && <div className="panne">Rendu 3D indisponible. Les cotes et la coupe restent accessibles.</div>}
        {littoral?<div className="legende">Plan d’eau · {fmt(niveau??0,2)} m ZH<br/>Textures illustratives</div>:
        niveau!==undefined?<div className="legende seuil"><span>Sous le niveau</span><b>{fmt(niveau,3)} m ZH</b></div>:<div className="legende">
          <div className="rampe" style={sec?{background:"linear-gradient(to right,#fae5b8,#a9b996,#6c836a,#bdbbb0)"}:
            maxi===0?{background:"linear-gradient(to right,#09254b,#075484,#0aa5af,#a5e3d0)"}:
            {"--rivage":(-mini/(maxi-mini))*100+"%"} as React.CSSProperties}/>
          <div><span>{fmt(mini,1)}</span><span>{fmt(maxi,1)} m ZH</span></div>
        </div>}
        {plan&&barre&&<div className="regle" style={{width:barre*overlay.px}}>{fmt(barre,barre<1?1:0)} m</div>}
        <label className="facteur">Relief vertical
          <select value={facteur} onChange={e=>echelle(Number(e.target.value))}>
            {[1,2,3,5].map(v=><option value={v} key={v}>×{v}</option>)}
          </select>
        </label>
      </div>
      {coupe&&<Profil s={s} i={selection} choisir={choisir}/>}
    </main>
    <aside>
      <section className="resume">
        <h2><MountainSnow/>Terrain</h2>
        <dl><dt>Emprise</dt><dd>{fmt(r.largeur_m,2).replace(/,00$/,"")} × {fmt(r.longueur_m,2).replace(/,00$/,"")} m</dd>
          <dt>Maille {fiche?"X / Z":"E / N"}</dt><dd>{fmt(dx)} / {fmt(dy)} m</dd>
          <dt>Repère</dt><dd>{fiche?"WGS84 · ZH":"Est · Nord / ZH"}</dd>
          <dt>Nœuds</dt><dd>{fmt(s.cotes.length,0)}</dd></dl>
      </section>
      <section className="inspect">
        <Rattachement s={s} appliquer={rattacher}/>
        <h2><Crosshair/>{ordre<0?"Point sélectionné":"Sonde "+nom(ordre)}</h2>
        <div className="mesure">{fmt(p.h,3)} <small>m ZH</small></div>
        <dl>
          <dt>{fiche?"X local":"Est"}</dt><dd>{fmt(p.est_m)} m</dd>
          <dt>{fiche?"Z local":"Nord"}</dt><dd>{fmt(p.nord_m)} m</dd>
          {geo&&<><dt>Latitude</dt><dd>{fmt(geo.lat,7)}°</dd>
            <dt>Longitude</dt><dd>{fmt(geo.lon,7)}°</dd></>}
          {niveau!==undefined&&<><dt>Hauteur locale</dt><dd>{fmt(Math.max(0,niveau-p.h),3)} m</dd></>}
        </dl>
        <label className="rangee">Ligne {fiche?"Z":"N"}
          <input type="range" min={0} max={r.nz-1} value={Math.floor(selection/r.nx)}
            onChange={e=>choisir(Number(e.target.value)*r.nx+selection%r.nx)}/>
        </label>
        {ordre<0?<button className="ajouter" onClick={ajouter}><MapPinPlus/>Fixer une sonde</button>:
          <div className="fixe"><Check/>Sonde fixée au nœud</div>}
      </section>
      <section className="immersion">
        <h2><Layers/>Bilan géométrique</h2>
        <form onSubmit={e=>{
          e.preventDefault();
          modifier({...s.projet,niveau_zh_m:Number(new FormData(e.currentTarget).get("niveau"))});
        }}>
          <label>Niveau fixe · m ZH
            <input type="number" name="niveau" min={-200} max={200} step="0.001" required defaultValue={niveau??0}/>
          </label>
          <button type="submit" className="principal">Calculer</button>
        </form>
        {s.bilan&&<>
          <dl>
            <dt>Niveau calculé</dt><dd>{fmt(s.bilan.entree.niveau_zh_m,3)} m</dd>
            <dt>Surface en plan</dt><dd>{fmt(s.bilan.aire_m2,1)} m²</dd>
            <dt>Volume</dt><dd>{fmt(s.bilan.volume_m3,1)} m³</dd>
          </dl>
          <p>Dépressions isolées incluses. Sans écoulement.</p>
          <div className="execution">
            <code title={s.bilan.id}>{s.bilan.id.slice(0,10)}</code>
            <Outil icon={Download} nom="Exporter le bilan JSON" clic={()=>telecharger({
              projet:s.projet, bilan:s.bilan, rattachement:s.rattachement,
            },"bilan-"+s.bilan!.id.slice(0,10)+".json")}/>
            <Outil icon={X} nom="Retirer le niveau" clic={()=>modifier({...s.projet,niveau_zh_m:undefined})}/>
          </div>
        </>}
      </section>
      <section>
        <h2><MapPin/>Sondes <small>{sondes.length} / 32</small></h2>
        {!sondes.length&&<p>Aucune sonde sur ce levé.</p>}
        {sondes.map((i,j)=><div key={i} className="ligne" data-selected={selection===i}>
          <button onClick={()=>choisir(i)}><b>{nom(j)}</b><span>{fmt(s.cotes[i],3)} m</span></button>
          <Outil icon={Trash2} nom={"Retirer "+nom(j)} clic={()=>modifier({...s.projet,sondes:points.filter(p=>p.noeud!==i)})}/>
        </div>)}
      </section>
    </aside>
  </div>;
}

function App(){
  const [canal,ouvrirCanal]=useState(false);
  const [bassin,ouvrirBassin]=useState(false);
  const boutonBassin=useRef<HTMLButtonElement>(null);
  const boutonCanal=useRef<HTMLButtonElement>(null);
  useLayoutEffect(()=>{
    const racine=document.getElementById("atelier")!;
    racine.classList.toggle("enCanal",canal||bassin);
    return ()=>racine.classList.remove("enCanal");
  },[canal,bassin]);
  const [s,setSite]=useState<Leve>();
  const [version,tour]=useState(0);
  const [charge,attendre]=useState(true);
  const [message,erreur]=useState("");
  const [sale,salir]=useState(false);
  const ouvrir=useRef<HTMLInputElement>(null);
  const csv=useRef<HTMLInputElement>(null);
  const dialogue=useRef<HTMLDialogElement>(null);
  function appliquer(v:Leve) {
    setSite(v);salir(true);erreur("");
  }
  async function reviser(projet:Projet) {
    if(!s || charge) return;
    if(!s.bilan && projet.niveau_zh_m===undefined) {
      appliquer({...s,projet});
      return;
    }
    attendre(true);
    try { appliquer(await lireSite({action:"ouvrir",projet})); }
    catch(e) { erreur(e instanceof Error?e.message:"Calcul impossible."); }
    finally { attendre(false); }
  }
  useEffect(()=>{void charger();},[]);
  useEffect(()=>{
    if (!sale) return;
    function alerte(e: BeforeUnloadEvent) { e.preventDefault();e.returnValue=true; }
    window.addEventListener("beforeunload",alerte);
    return ()=>window.removeEventListener("beforeunload",alerte);
  },[sale]);
  async function charger(f?:File,importCSV=false){
    if(sale&&!confirm("Remplacer l’étude sans exporter les changements ?")) return;
    attendre(true);erreur("");
    try {
      if (f && f.size>12*1024*1024) throw new Error("Fichier supérieur à 12 Mio.");
      const texte=f?new TextDecoder("utf-8",{fatal:true}).decode(await f.arrayBuffer()):"";
      const entree=!f?{action:"exemple"}:importCSV?
        {action:"importer",repere:"Local EN · m",zero:"ZH",source:{nom:f.name,texte}}:
        {action:"ouvrir",projet:JSON.parse(texte)};
      setSite(await lireSite(entree));
      tour(v=>v+1);salir(importCSV);
    } catch(e) {
      erreur(e instanceof SyntaxError?"Projet JSON illisible.":e instanceof Error?e.message:"Import impossible.");
    } finally { attendre(false); }
  }
  return <>
    <header>
      <div className="marque">
        <svg viewBox="0 0 42 38" aria-hidden="true">
          {[0,8,16].map((v,i)=><path key={v} transform={"translate(0 "+v+")"} d="M2 15C12 15 12 4 21 4S31 15 40 15" fill="none" stroke={i===2?"#078979":"currentColor"} strokeWidth="4"/>)}
        </svg>
        LEM
      </div>
      <div className="nom">Atelier maritime<ChevronRight/><strong>{s?.projet.site.source.nom.replace(/\.csv$/i,"")||"Site"}</strong>
        {sale&&<i title="Changements non exportés"/>}</div>
      {s&&<span className="preuve">{s.projet.site.synthetique?"Synthétique":"Import non validé"}</span>}
      <nav>
        <button ref={boutonBassin} disabled={charge} title="Bassin de houle" aria-label="Bassin de houle" onClick={()=>ouvrirBassin(true)}><WavesArrowUp/><span>Bassin de houle</span></button>
        <button ref={boutonCanal} disabled={charge} title="Canal d’essai" aria-label="Canal d’essai" onClick={()=>ouvrirCanal(true)}><Waves/><span>Canal d’essai</span></button>
        <button disabled={charge} title="Ouvrir une étude" onClick={()=>ouvrir.current?.click()}><FolderOpen/><span>Ouvrir</span></button>
        <button disabled={charge} title="Importer un levé" onClick={()=>dialogue.current?.showModal()}><FileUp/><span>Importer un levé</span></button>
        <button className="principal" disabled={!s||charge} title="Exporter l’étude" onClick={()=>{if(s){enregistrer(s.projet);salir(false);}}}><Download/><span>Exporter</span></button>
      </nav>
      <input hidden type="file" ref={ouvrir} accept=".json" onChange={e=>{ const f=e.target.files?.[0];if(f) void charger(f);e.target.value=""; }}/>
      <input hidden type="file" ref={csv} accept=".csv" onChange={e=>{const f=e.target.files?.[0];if(f){dialogue.current?.close();void charger(f,true);}e.target.value="";}}/>
    </header>
    {s?<div className="session" inert={charge}>
      <Atelier key={version} s={s} erreur={erreur} rattacher={appliquer} modifier={reviser}/>
    </div>:<main className="attente">{charge?"Préparation du terrain…":<button onClick={()=>charger()}><RotateCcw/>Recharger la baie témoin</button>}</main>}
    <footer><span>{charge?"Lecture en cours":s?(s.rattachement?"WGS84":"Site local")+" · "+s.projet.schema:"Site indisponible"}</span>
      <span>{s?"Grille "+s.reference.nx+" × "+s.reference.nz:""}</span>
      <span>{sale?"Modifications non exportées":"Terrain statique · Sans simulation"}</span>
      {s&&!s.projet.site.synthetique&&<button onClick={()=>charger()} disabled={charge}>Baie témoin</button>}
    </footer>
    {message&&<div role="alert">{message}<Outil icon={X} nom="Fermer" clic={()=>erreur("")}/></div>}
    <dialog ref={dialogue}>
      <h2>Importer un levé<Outil icon={X} nom="Annuler" clic={()=>dialogue.current?.close()}/></h2>
      <p>Grille CSV régulière et complète, 2 à 256 nœuds par axe. Chaque côté mesure 40 à 5 000 m. Taille maximale : 4 Mio.</p>
      <code>x_m;z_m;cote_zh_m</code>
      <p>Axes horizontaux X et Z en mètres. Orientation initiale : X vers l’est, Z vers le nord. Pour une grille tournée, renseigner l’azimut dans la fiche de repère.</p>
      <p>Les cotes sont positives vers le haut. Aucune conversion de repère ou de zéro.</p>
      <button className="principal" onClick={()=>csv.current?.click()}><ArrowDownToLine/>Confirmer ce repère et choisir le CSV</button>
    </dialog>
    {bassin&&<HouleBassin fermer={()=>{
      ouvrirBassin(false);
      requestAnimationFrame(()=>boutonBassin.current?.focus());
    }}/>}
    {canal&&<CanalEssai fermer={()=>{
      ouvrirCanal(false);
      requestAnimationFrame(()=>boutonCanal.current?.focus());
    }}/>}
  </>;
}
createRoot(document.getElementById("atelier")!).render(<App/>);
