import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {ArrowLeft,ChevronRight,Crosshair,Download,Focus,Layers,Pause,Play,RotateCcw,StepBack,StepForward,Waves} from "lucide-react";
import {fmt} from "./site";
import {creerBassinHoule} from "./houle3d";
import fiche from "./temoins/direction/bassin.json";
import "./canal.css";
import "./houle.css";

const {nx,nz,images,hz,debut,points,pas}=fiche;
const taille=nx*nz, fin=images-1;
const abscisse=(i:number)=>(i%nx-(nx-1)/2)*pas;
const distance=(i:number)=>(Math.floor(i/nx)-(nz-1)/2)*pas;

async function chargerBassin(signal:AbortSignal){
  const r=await fetch(new URL("./temoins/direction/surface.f32",import.meta.url),{signal});
  if(!r.ok)throw new Error("Surface indisponible");
  const brut=await r.arrayBuffer();
  const cle=await crypto.subtle.digest("SHA-256",brut);
  if(brut.byteLength!==taille*images*4 || Array.from(new Uint8Array(cle),x=>x.toString(16).padStart(2,"0")).join("")!==fiche.sha256){
    throw new Error("Surface incomplète ou modifiée");
  }
  const vue=new DataView(brut);
  return Float32Array.from({length:images*taille},(_,i)=>vue.getFloat32(i*4,true));
}

function csvBassin(champ:Float32Array,index:number){
  const lignes=["echantillon;temps_s;x_m;z_m;eta_m"];
  for(let i=0;i<images;i++){
    lignes.push([i,debut+i/hz,abscisse(index),distance(index),champ[i*taille+index]].join(";"));
  }
  const lien=document.createElement("a");
  lien.href=URL.createObjectURL(new Blob([lignes.join("\r\n")+"\r\n"],{type:"text/csv;charset=utf-8"}));
  lien.download="LEM_houle_P01_2e_noeud_"+index+".csv";
  lien.click();
  setTimeout(()=>URL.revokeObjectURL(lien.href),1000);
}

export function HouleBassin({fermer}:{fermer:()=>void}){
  const [champ,setChamp]=useState<Float32Array>();
  const [erreur,signaler]=useState("");
  const [essai,reessayer]=useState(0);
  useEffect(()=>{
    const ctrl=new AbortController();
    chargerBassin(ctrl.signal).then(y=>{if(!ctrl.signal.aborted)setChamp(y);})
      .catch(e=>{if(!ctrl.signal.aborted)signaler(e.message);});
    return ()=>ctrl.abort();
  },[essai]);
  useEffect(()=>{
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape")fermer();};
    window.addEventListener("keydown",escape);
    return ()=>window.removeEventListener("keydown",escape);
  },[fermer]);
  return <div className="canal bassin">
    <header>
      <button onClick={fermer} autoFocus><ArrowLeft/>Retour au site</button>
      <div className="nom">LEM<ChevronRight/><strong>Bassin de houle</strong></div>
      <span className="preuve">Synthétique · P01.2e</span>
      <span className="sourceCanal">Relecture Rust · 8 Hz</span>
    </header>
    {champ?<SurfaceHoule champ={champ}/>:<main className="attente">
      {erreur?<><p role="alert">{erreur}</p><button onClick={()=>{signaler("");reessayer(v=>v+1);}}><RotateCcw/>Réessayer</button></>:"Contrôle de la surface…"}
    </main>}
    <footer><span>Fond plat · 10 m</span><span>71 × 71 nœuds · Pas 4,44 m</span><span>Interpolation temporelle · Hors site</span></footer>
  </div>;
}

function SurfaceHoule({champ}:{champ:Float32Array}){
  const [index,choisir]=useState(points[1].index);
  const [instant,aller]=useState(0);
  const [gain,regler]=useState(12);
  const [mesure,mode]=useState(false);
  const [lecture,lire]=useState(false);
  const [actif,afficher]=useState(true);
  const [panne,signaler]=useState(false);
  const [repere,placer]=useState({visible:false,top:0,left:0});
  const canvas=useRef<HTMLCanvasElement>(null);
  const vue=useRef<ReturnType<typeof creerBassinHoule>|null>(null);
  const etat={index,instant,gain,mesure};
  const sonde=points.find(v=>v.index===index);
  const y=champ[instant*taille+index]*100;
  const serie=useMemo(()=>Array.from({length:images},(_,i)=>champ[i*taille+index]*100),[champ,index]);
  const trace=useMemo(()=>serie.map((v,i)=>1000*i/fin+","+(50-2*v)).join(" "),[serie]);
  useLayoutEffect(()=>{
    if(!actif)return;
    const cible=canvas.current!;
    function perteBassin(e:Event){e.preventDefault();lire(false);signaler(true);afficher(false);}
    cible.addEventListener("webglcontextlost",perteBassin);
    try {
      vue.current=creerBassinHoule(cible,champ,etat,choisir,placer);
    }catch(e){console.error(e);afficher(false);signaler(true);}
    return ()=>{
      cible.removeEventListener("webglcontextlost",perteBassin);
      vue.current?.libererBassin();
      vue.current=null;
    };
  },[actif,champ]);
  useLayoutEffect(()=>vue.current?.changerChamp(etat),[instant,index,gain,mesure]);
  useEffect(()=>{
    if(!lecture)return;
    const timer=setInterval(()=>{if(!document.hidden)aller(i=>Math.min(i+1,fin));},1000/hz);
    return ()=>clearInterval(timer);
  },[lecture]);
  useEffect(()=>{if(instant===fin)lire(false);},[instant]);
  function choisirInstant(i:number){lire(false);aller(i);}
  return <div className="travail">
    <main>
      <div className="scene">
        {actif?<><canvas ref={canvas} aria-label="Bassin de houle calculé"/>
          <div className="modes">
            <button aria-pressed={!mesure} onClick={()=>{mode(false);vue.current?.placerCamera();}}><Waves/>Surface</button>
            <button aria-pressed={mesure} onClick={()=>{mode(true);vue.current?.placerCamera(true);}}><Layers/>Mesure</button>
            <button className="outil" title="Vue d’ensemble" aria-label="Vue d’ensemble" onClick={()=>vue.current?.placerCamera(true)}><Focus/></button>
          </div>
          {repere.visible&&<span className="repereCanal" style={{left:repere.left,top:repere.top}}>{sonde?.id??"P"} · {fmt(y,2)} cm</span>}
          {mesure?<div className="legende"><div className="rampe"/><div><span>−20</span><span>η · cm</span><span>+20</span></div></div>:
            <span className="matiere">Reflets illustratifs</span>}
          {!mesure&&<label className="facteur">Relief de l’eau
            <select value={gain} onChange={e=>regler(+e.target.value)}>
              {[1,5,12,25].map(v=><option key={v} value={v}>×{v}</option>)}
            </select>
          </label>}
          {mesure&&<span className="axeZ">+Z ↑ · +X →</span>}
        </>:<div className="sansCanal">{panne?"Rendu 3D interrompu":"Rendu 3D arrêté"}</div>}
      </div>
      <div className="lectureCanal">
        <div className="barreCanal">
          <button className="outil" disabled={instant===0} aria-label="Image précédente" title="Image précédente" onClick={()=>choisirInstant(instant-1)}><StepBack/></button>
          <button className="principal" aria-label={lecture?"Pause":"Lire"} title={lecture?"Pause":"Lire"} onClick={()=>{if(instant===fin)aller(0);lire(!lecture);}}>{lecture?<Pause/>:<Play/>}</button>
          <button className="outil" disabled={instant===fin} aria-label="Image suivante" title="Image suivante" onClick={()=>choisirInstant(instant+1)}><StepForward/></button>
          <output>{fmt(debut+instant/hz,3)} s</output>
          <b>{sonde?.id??"Point libre"} · η (cm)</b>
          <button title="Exporter la série au point sélectionné" aria-label="Exporter le point CSV" onClick={()=>csvBassin(champ,index)}><Download/>CSV</button>
        </div>
        <div className="graph">
          <div className="bornes"><span>+25</span><span>0</span><span>−25</span></div>
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label="Chronologie de la surface libre">
            <path d="M0 50H1000" stroke="#a8bfc2" strokeDasharray="4 4"/>
            <polyline points={trace} fill="none" stroke="#00766b" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
            <line x1={1000*instant/fin} x2={1000*instant/fin} y1="0" y2="100" stroke="#d45a06" strokeWidth="1.4"/>
          </svg>
          <i style={{left:100*instant/fin+"%",top:50-2*y+"%"}}/>
          <input aria-label="Instant du bassin" type="range" min="0" max={fin} value={instant} onChange={e=>choisirInstant(+e.target.value)}/>
          <div className="distances">{[0,32,64,96,fin].map(n=><span key={n} style={{left:100*n/fin+"%"}}>{fmt(debut+n/hz,n===fin?3:0)} s</span>)}</div>
        </div>
      </div>
    </main>
    <aside>
      <section className="inspect">
        <h2><Crosshair/>{sonde?"Sonde "+sonde.id:"Point libre"}<small>η instantanée</small></h2>
        <div className="mesure">{fmt(y,3)} <small>cm</small></div>
        <dl>
          <dt>X / Z (m)</dt><dd>{fmt(abscisse(index))} / {fmt(distance(index))}</dd>
          <dt>Min. / max. (cm)</dt><dd>{fmt(Math.min(...serie))} / {fmt(Math.max(...serie))}</dd>
        </dl>
        <p>Extrait · 368 à 384 s</p>
      </section>
      <section>
        <h2>Houle locale<small>Hm0 · cm</small></h2>
        <p>15 raies · 256 à 384 s</p>
        <div className="implantation">{points.map(pt=><button key={pt.id} aria-pressed={pt.index===index} className="positionBassin"
          title={pt.id+" · "+pt.nom+" · X "+fmt(pt.x)+" m, Z "+fmt(pt.z)+" m"}
          style={{gridColumn:2+Math.sign(pt.x),gridRow:2-Math.sign(pt.z)}}
          onClick={()=>{choisir(pt.index);}}><span>{pt.nom}</span><b>{fmt(pt.hm0*100,3)}</b></button>)}</div>
      </section>
      <section>
        <h2><Waves/>Forçage directionnel</h2>
        <dl><dt>Consigne Hm0</dt><dd>20 cm</dd><dt>Période de pic</dt><dd>8 s</dd>
          <dt>Raies séparables</dt><dd>{fiche.valides.length} / 15</dd></dl>
        {!fiche.valides.length&&<p className="refusBassin">Part incidente non identifiée</p>}
      </section>
      <label className="interrupteur"><input type="checkbox" checked={actif} onChange={e=>{signaler(false);afficher(e.target.checked);}}/>Rendu 3D</label>
    </aside>
  </div>;
}
