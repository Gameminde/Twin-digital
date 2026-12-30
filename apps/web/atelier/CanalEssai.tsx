import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Box, ChevronRight, Crosshair, Download, Focus, Layers, Pause, Play, RotateCcw, StepBack, StepForward, Waves } from "lucide-react";
import { fmt, idSonde } from "./site";
import { canal, coteCanal, csvCanal, lireCanal, nbImages } from "./canal";
import { creerCanal3d } from "./canal3d";
import "./canal.css";

const dernier = nbImages - 1;
const scenario = ["Sans éponge", "Demi-onde", "Onde entière"];

export function CanalEssai({fermer}:{fermer:()=>void}) {
  const [champs, charger] = useState<Float32Array[]>();
  const [erreur, informer] = useState("");
  const [essai, relancer] = useState(0);
  useEffect(()=>{
    const ctrl=new AbortController();
    lireCanal(ctrl.signal).then(c=>{if(!ctrl.signal.aborted) charger(c);}).catch(e=>{
      if(!ctrl.signal.aborted) informer(e instanceof Error?e.message:"Lecture impossible.");
    });
    return ()=>ctrl.abort();
  },[essai]);
  useEffect(()=>{
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape") fermer();};
    window.addEventListener("keydown",escape);
    return ()=>window.removeEventListener("keydown",escape);
  },[fermer]);
  return <div className="canal">
    <header>
      <button onClick={fermer} autoFocus><ArrowLeft/>Retour au site</button>
      <div className="nom">LEM<ChevronRight/><strong>Canal d’essai</strong></div>
      <span className="preuve">Synthétique · {canal.protocole}</span>
      <span className="sourceCanal">Relecture Rust · 16 Hz</span>
    </header>
    {champs?<LireCanal champs={champs}/>:<main className="attente">
      {erreur?<><p role="alert">{erreur}</p><button onClick={()=>{informer("");relancer(n=>n+1);}}><RotateCcw/>Réessayer</button></>:"Contrôle des champs…"}
    </main>}
    <footer><span>Fond plat · 10 m</span><span>384 × 256 m · 144 × 96 cellules</span><span>Onde normale · Sans ouvrage · Hors site</span></footer>
  </div>;
}

function LireCanal({champs}:{champs:Float32Array[]}) {
  const [choix,changer]=useState(2);
  const [sonde,choisir]=useState(5);
  const [image,aller]=useState(0);
  const [joue,lire]=useState(false);
  const [gain,amplifier]=useState(350);
  const [plan,orienter]=useState(false);
  const [vitesse,regler]=useState(1);
  const [actif,afficher]=useState(true);
  const [panne,signaler]=useState(false);
  const [points,placer]=useState<{left:number;top:number}[]>([]);
  const canvas=useRef<HTMLCanvasElement>(null);
  const vue=useRef<ReturnType<typeof creerCanal3d>|null>(null);
  const champ=champs[choix], cas=canal.essais[choix];
  const position=canal.sondes_m[sonde], groupe=sonde<4?0:1, reseau=cas.reseaux[groupe];
  const etat={champ,image,gain,sonde,absorption:cas.largeur};
  const temps=canal.temps_s + image/canal.hz;
  const eta=coteCanal(champ,image,position)*1000;
  useLayoutEffect(()=>{
    if(!actif) return;
    const cible=canvas.current!;
    function perte(event: Event){event.preventDefault();signaler(true);afficher(false);lire(false);}
    cible.addEventListener("webglcontextlost",perte);
    try {
      vue.current=creerCanal3d(cible,etat,choisir,placer);
      vue.current.cadrer(plan);
    } catch(e) {
      console.error(e); signaler(true);afficher(false);
    }
    return ()=>{
      cible.removeEventListener("webglcontextlost",perte);
      vue.current?.dispose(); vue.current=null;
    };
  },[actif]);
  useLayoutEffect(()=>vue.current?.appliquer(etat),[champ,image,gain,sonde]);
  useEffect(()=>{
    if (!joue) return;
    const timer=setInterval(()=>{
      if(document.hidden) return;
      aller(i=>i<dernier?i+1:i);
    },1000/canal.hz/vitesse);
    return ()=>clearInterval(timer);
  },[joue,vitesse]);
  useEffect(()=>{if(image===dernier) lire(false);},[image]);
  function caler(i:number){lire(false);aller(i);}
  function cadrer(p:boolean){orienter(p);vue.current?.cadrer(p);}
  const courbe=useMemo(()=>Array.from({length:nbImages},(_,i)=>{
    const y=50-2500*coteCanal(champ,i,position);
    return (1000*i/dernier)+","+y;
  }).join(" "),[champ,position]);
  return <div className="travail">
    <main>
      <div className="scene">
        {actif?<><canvas ref={canvas} aria-label="Surface libre calculée du canal"/>
          <div className="modes">
            <button aria-pressed={!plan} onClick={()=>cadrer(false)}><Box/>Relief</button>
            <button aria-pressed={plan} onClick={()=>cadrer(true)}><Layers/>Plan</button>
            <button className="outil" title="Recadrer le canal" aria-label="Recadrer le canal" onClick={()=>cadrer(plan)}><Focus/></button>
          </div>
          {points[sonde]&&<span className="repereCanal" style={points[sonde]}>{idSonde(sonde+1)}</span>}
          <div className="legende"><div className="rampe"/><div><span>−18</span><span>η · mm</span><span>+18</span></div></div>
          <span className="codeCanal">Hachures : absorption · Trait jaune : source</span>
          <label className="facteur">Relief de l’eau
            <select value={gain} onChange={e=>amplifier(+e.target.value)}>
              {[1,100,350,500].map(v=><option key={v} value={v}>×{v}</option>)}
            </select>
          </label>
        </>:<div className="sansCanal">{panne?"Rendu 3D interrompu":"Rendu 3D arrêté"}</div>}
      </div>
      <div className="lectureCanal">
        <div className="barreCanal">
          <button className="outil" disabled={!image} aria-label="Image précédente" title="Image précédente" onClick={()=>caler(image-1)}><StepBack/></button>
          <button className="principal" aria-label={joue?"Pause":"Lire"} title={joue?"Pause":"Lire"} onClick={()=>{
            if(image===dernier) aller(0); lire(!joue);
          }}>{joue?<Pause/>:<Play/>}</button>
          <button className="outil" disabled={image===dernier} aria-label="Image suivante" title="Image suivante" onClick={()=>caler(image+1)}><StepForward/></button>
          <output>{fmt(temps,4)} s</output>
          <select aria-label="Vitesse de lecture" value={vitesse} onChange={e=>regler(+e.target.value)}>
            {[.25,.5,1,2].map(v=><option key={v} value={v}>×{fmt(v,v<1?2:0)}</option>)}
          </select>
          <b>{idSonde(sonde+1)} · η (mm)</b>
          <button title="Exporter les huit sondes en CSV" aria-label="Exporter les sondes CSV" onClick={()=>csvCanal(champ,choix)}><Download/>CSV</button>
        </div>
        <div className="graph">
          <div className="bornes"><span>+20</span><span>0</span><span>−20</span></div>
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label="Chronologie de la sonde">
            <path d="M0 50H1000" stroke="#a8bfc2" strokeDasharray="4 4"/>
            <polyline points={courbe} fill="none" stroke="#00766b" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
            <line x1={1000*image/dernier} x2={1000*image/dernier} y1="0" y2="100" stroke="#d45a06" strokeWidth="1.4"/>
          </svg>
          <i style={{left:100*image/dernier+"%",top:50-eta*2.5+"%"}}/>
          <input aria-label="Instant du canal" type="range" min="0" max={dernier} value={image} onChange={e=>caler(+e.target.value)}/>
          <div className="distances">{[0,32,64,96,dernier].map(n=><span key={n} style={{left:100*n/dernier+"%"}}>{fmt(canal.temps_s+n/canal.hz,n===dernier?4:0)} s</span>)}</div>
        </div>
      </div>
    </main>
    <aside>
      <section>
        <h2><Waves/>Absorption aval</h2>
        <p>Période 8 s · Amplitude visée 10 mm</p>
        <div className="comparaison">
          {canal.essais.map((e,i)=><button key={e.id} aria-pressed={choix===i} onClick={()=>{lire(false);changer(i);}}>
            <span>{scenario[i]}</span><span>{fmt(e.largeur,2)} m</span>
          </button>)}
        </div>
      </section>
      <section className="inspect">
        <h2><Crosshair/>Sonde {idSonde(sonde+1)}<small>Z = {position} m</small></h2>
        <div className="mesure">{fmt(eta,3)} <small>mm</small></div>
        <div className="sondesCanal">
          {canal.sondes_m.map((z,i)=><button key={z} aria-pressed={i===sonde} title={"Z = "+z+" m"} onClick={()=>choisir(i)}>{idSonde(i+1)}</button>)}
        </div>
      </section>
      <section>
        <h2>Réseau {groupe?"aval":"amont"}</h2>
        <dl>
          <dt>Retour apparent</dt><dd>{reseau.refus?"Refus":fmt(reseau.kr,2)+" %"}</dd>
          <dt>Écart incident</dt><dd>{reseau.refus?"Refus":(reseau.ecart>0?"+":"")+fmt(reseau.ecart,2)+" %"}</dd>
          <dt>Résidu</dt><dd>{fmt(reseau.residu,2)} %</dd>
        </dl>
        <p>{groupe?"S05 à S08":"S01 à S04"} · 168 à 216 s</p>
      </section>
      <label className="interrupteur"><input type="checkbox" checked={actif} onChange={e=>{signaler(false);afficher(e.target.checked);}}/>Rendu 3D</label>
    </aside>
  </div>;
}
