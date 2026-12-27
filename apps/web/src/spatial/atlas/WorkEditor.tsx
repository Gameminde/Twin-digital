import { useEffect, useMemo, useState, type PointerEvent } from "react";
import { quantities, type Profile, type Workspace } from "./workshop.js";
import { ArrowRight, Box, Crosshair, Download, Eye, EyeOff, Trash2, Undo2, X } from "lucide-react";
import type { LocalPoint } from "./atlas.js";
import { formatMeasure as fmt, sliceMetrics, transverse, type Slice, type Work, type WorkModel, type Works } from "./works.js";

type Props = {
  stage:Workspace;
  draft?:Works;
  candidate?:WorkModel;
  level:string;
  setLevel:(level:string)=>void;
  profile:Profile;
  setProfile:(profile:Profile)=>void;
  waterLevel?:number;
  go:(stage:Workspace)=>void;
  drawing:boolean;
  draw:()=>void;
  cancel:()=>void;
  undo:()=>void;
  canUndo:boolean;
  baseline?:ReturnType<typeof quantities>;
  example:boolean;
  project?: Works;
  models?: WorkModel[];
  index: number;
  points: LocalPoint[];
  survey: boolean;
  unplaced: boolean;
  problem: string;
  hidden: boolean;
  toggle: () => void;
  change: (next?: Works) => void;
  select: (index:number) => void;
  create: (next:Works) => void;
  focus: () => void;
  report: () => void;
  mark: (slice:Slice) => void;
};

type GripKey="crete_zh_m"|"largeur_m"|"gauche_h_v"|"droite_h_v";
type Grip={key:GripKey; value:number; start:number; pixelsPerUnit:number; unit:string};

function CrossSection({ model, work, mark, waterLevel, flat, patch }: {
  model?:WorkModel; work:Work; mark:Props["mark"]; waterLevel?:number; flat:number|null;
  patch:(fields:Partial<Work>)=>void;
}) {
  const [segment,setSegment] = useState(0);
  const [percent,setPercent] = useState(50);
  const [drag,setDrag]=useState<Grip>();
  const reach = Math.min(segment,work.axe.length-2);
  const slice = useMemo(()=>model ? transverse(model,work,reach,percent/100) : [],[work,model,reach,percent]);
  useEffect(()=>{
    mark(slice);
    return ()=>mark([]);
  },[mark,slice]);
  const {area,width}=sliceMetrics(slice);
  if (!model) return <div className="section-pending"><h2>Coupe transversale</h2><span>En attente de géométrie</span></div>;
  if (!slice.length) return <div className="atlas-warning">Coupe indisponible.</div>;
  const left=slice[0][0].x, right=slice[slice.length-1][1].x;
  const bottom=slice.reduce((v,[a,b])=>Math.min(v,a.bed,b.bed),work.crete_zh_m);
  const top=waterLevel!==undefined ? Math.max(work.crete_zh_m,waterLevel) : work.crete_zh_m;
  const scale=Math.min(268/(right-left),85/(top-bottom));
  const x=(d:number)=>150+(d-(right+left)/2)*scale;
  const y=(h:number)=>98-(h-bottom)*scale;
  const half=work.largeur_m/2;
  const height=flat===null ? null : work.crete_zh_m-flat;
  const crestVisible=left<=-half+1e-6 && right>=half-1e-6;
  const grip=(key:GripKey,label:string,cx:number,cy:number,units:number,unit:string)=>{
    const vertical=key==="crete_zh_m";
    const shift=drag?.key===key ? (drag.value-work[key])*units*scale : 0;
    const move=(e:PointerEvent<SVGCircleElement>)=>{
      if(drag?.key!==key || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const delta=((vertical?e.clientY:e.clientX)-drag.start)/drag.pixelsPerUnit;
      const lower=vertical ? -200 : key==="largeur_m" ? 0.1 : 0;
      const upper=vertical ? 200 : key==="largeur_m" ? 500 : 10;
      const value=Math.max(lower,Math.min(upper,Math.round((work[key]+delta)*10)/10));
      setDrag({...drag,value});
    };
    return <circle data-grip={key} cx={cx+(vertical?0:shift)} cy={cy+(vertical?shift:0)} r="7"
      style={{cursor:vertical?"ns-resize":"ew-resize"}} onPointerDown={e=>{
        const matrix=e.currentTarget.ownerSVGElement?.getScreenCTM();
        if(!matrix || e.button!==0 || drag) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag({key,value:work[key],start:vertical?e.clientY:e.clientX,
          pixelsPerUnit:scale*units*(vertical?matrix.d:matrix.a),unit});
      }} onPointerMove={move} onPointerCancel={()=>setDrag(undefined)}
      onPointerUp={e=>{
        if(!e.currentTarget.hasPointerCapture(e.pointerId) || drag?.key!==key) return;
        setDrag(undefined);
        if(drag.value!==work[key]) patch({[key]:drag.value});
      }}><title>{label} · {fmt(work[key])} {unit}</title></circle>;
  };
  return <>
    <div className="atlas-row"><h2>Coupe transversale</h2>
      <select aria-label="Tronçon de coupe" value={reach} onChange={e=>setSegment(Number(e.target.value))}>
        {model.troncons.map((_,i)=><option key={i} value={i}>T{i+1} · {percent} %</option>)}
      </select>
    </div>
    {slice.length>0 && <>
      <svg className="work-cut" data-testid="work-cut" viewBox="0 0 300 112" aria-label="Section de remblai à échelle égale">
        {slice.map(([a,b],i)=><g key={i}>
          <polygon points={[x(a.x),y(a.top),x(b.x),y(b.top),x(b.x),y(b.bed),x(a.x),y(a.bed)].join(" ")}
            fill="#49887e" stroke="#49887e" strokeWidth="0.7" />
          <line x1={x(a.x)} y1={y(a.bed)} x2={x(b.x)} y2={y(b.bed)} stroke="#0e4350" strokeWidth={2}/>
          <line x1={x(a.x)} y1={y(a.top)} x2={x(b.x)} y2={y(b.top)} stroke="#177064" strokeWidth={1.6}/>
        </g>)}
        <line x1={x(0)} y1="2" x2={x(0)} y2="110" stroke="white" strokeDasharray="4 4"/>
        {waterLevel!==undefined && waterLevel>=bottom &&
          <line x1="1" x2="299" y1={y(waterLevel)} y2={y(waterLevel)} stroke="#0a739d" strokeWidth={2} strokeDasharray="9 3"/>}
        {crestVisible && grip("crete_zh_m","Cote de crête",x(0),y(work.crete_zh_m),-1,"m ZH")}
        {crestVisible && half*scale>16 && grip("largeur_m","Largeur de crête",x(half),y(work.crete_zh_m),0.5,"m")}
        {/* A cropped reach or a varying bed cannot be inverted from one toe coordinate. */}
        {height!==null && height>0 && Math.abs(left+half+work.gauche_h_v*height)<1e-6 &&
          grip("gauche_h_v","Talus gauche",x(left),y(bottom),-height,"H/V")}
        {height!==null && height>0 && Math.abs(right-half-work.droite_h_v*height)<1e-6 &&
          grip("droite_h_v","Talus droit",x(right),y(bottom),height,"H/V")}
      </svg>
      <div className="atlas-row"><span>Largeur cumulée {fmt(width)} m</span>
        {drag ? <strong>{fmt(drag.value)} {drag.unit}</strong> : <strong>{fmt(area)} m²</strong>}</div>
    </>}
    <input type="range" aria-label="Position de coupe du tronçon" min={1} max={99} value={percent}
      onChange={e=>setPercent(Number(e.target.value))}/>
    <div className="atlas-note">Échelles identiques{waterLevel!==undefined &&
      " · Crête − eau : "+percentFormat.format(work.crete_zh_m-waterLevel)+" m"}</div>
  </>;
}

const percentFormat = new Intl.NumberFormat("fr-FR",{maximumFractionDigits:2,signDisplay:"exceptZero"});

function GridChecks({rows}: {rows: WorkModel["controles"]}) {
  if (!rows?.length) return <div className="atlas-note">Contrôle du maillage indisponible.</div>;
  const missed=rows.filter(r=>!r.noeuds);
  const contact=rows.filter(r=>r.contact);
  const grids=(items:typeof rows)=>items.map(r=>r.nx+"×"+r.nz).join(", ");
  return <details open className="work-resolution">
    <summary>Résolution du maillage{(missed.length>0 || contact.length>0) && <strong>À vérifier</strong>}</summary>
    <table aria-label="Écarts géométriques par grille">
      <thead><tr><th>Grille</th><th>Nœuds</th><th>Δ emprise</th><th>Δ volume</th></tr></thead>
      <tbody>{rows.map(r=><tr key={r.nx}>
        <th scope="row">{r.nx}×{r.nz}<small>{fmt(r.dx_m)} × {fmt(r.dz_m)} m</small></th>
        <td>{r.noeuds}</td><td>{percentFormat.format(r.ecart_emprise_pct)} %</td>
        <td>{percentFormat.format(r.ecart_volume_pct)} %</td>
      </tr>)}</tbody>
    </table>
    {missed.length>0 && <div className="atlas-warning">Aucun nœud sur l’ouvrage : {grids(missed)}.</div>}
    {contact.length>0 && <div className="atlas-warning">Passage à vérifier : nœuds voisins de deux ouvrages sur {grids(contact)}.</div>}
    <div className="atlas-note">Écarts au métré 3D · échantillonnage géométrique hors solveur</div>
  </details>;
}

export function WorkEditor({project,models,index,points,survey,unplaced,problem,hidden,
  draft,candidate,level,setLevel,profile,setProfile,waterLevel,
  toggle,change,select,create,focus,report,mark,stage,go,drawing,draw,cancel,undo,canUndo,baseline,example}: Props) {
  const work=project?.ouvrages[index];
  const model=models?.[index];
  const total=models && quantities(models);
  const add = () => {
    if (draft && candidate) create(draft);
  };
  const patch = (fields:Partial<Work>) => {
    if (!project) return;

    change({...project,ouvrages:project.ouvrages.map((w,i)=>i===index ? {...w,...fields} : w)});
  };
  const remove = () => {
    if (!project || !work || !window.confirm("Retirer « "+work.nom+" » et son axe du projet ?")) return;
    const remaining=project.ouvrages.filter((_,i)=>i!==index);

    select(Math.max(0,index-1));
    change(remaining.length ? {...project,ouvrages:remaining} : undefined);
  };
  const field = (label:string,value:number,set:(v:number)=>void,step=0.1) =>
    <label>{label}<input type="number" step={step} aria-label={label} value={Number.isFinite(value) ? value : ""}
      onChange={e=>set(e.target.valueAsNumber)} /></label>;
  const updatePoint = (i:number,k:number,v:number) => {
    if (!work) return;
    const axe=work.axe.slice();
    axe[i]=[...axe[i]];
    axe[i][k]=v;
    patch({axe});
  };

  if (drawing || !project || !work) return <div className="atlas-fields work-fields">
    <section>
      <div className="atlas-row"><h2>Nouvel ouvrage</h2>
        {drawing && <button onClick={cancel} aria-label="Fermer le tracé" title="Fermer le tracé"><X/></button>}</div>
      <div className="profile-choice">
        {(["digue","quai","épi"] as const).map(type=><button key={type} aria-pressed={profile===type}
          onClick={()=>setProfile(type)}><svg viewBox="0 0 56 24" aria-hidden="true">
            <path d={type==="quai"?"M9 21 V4 H46 V21 Z":type==="épi"?"M6 21 L26 7 H30 L50 21 Z":"M2 21 L20 4 H36 L54 21 Z"}/>
          </svg>{type==="digue"?"Digue":type==="quai"?"Quai":"Épi"}</button>)}
      </div>
      <div className="atlas-note">{profile==="quai"?"Parois verticales · bloc homogène":profile==="digue"?"Talus symétriques · musoir arrondi":"Crête étroite · musoir arrondi"}</div>
    </section>
    <section>
      <h2>Axe en plan</h2>
      {drawing ? <div className="atlas-row"><span>{points.length} sommet(s)</span>
        <b>{points.length<2 ? points.length===0 ? "Départ à placer" : "Extrémité à placer" : "Axe défini"}</b></div> :
        <button className="atlas-cta" onClick={draw}>{points.length?"Reprendre le tracé":"Commencer le tracé"} <ArrowRight/></button>}
      {points.length>128 && <div className="atlas-warning">128 sommets maximum par ouvrage.</div>}
      {drawing && work && points.length>=2 && points.length<=128 && <button onClick={()=>{patch({axe:points});cancel();}}>Remplacer l’axe de {work.nom}</button>}
    </section>
    <section>
      <h2>Fondation</h2>
      {survey ? <div>Grille du levé · m ZH</div> : unplaced ? <div className="atlas-warning">Repère de grille non confirmé.</div> :
        project ? <div>Plan hypothétique · {project.plan_zh_m} m ZH</div> :
        <label className="work-level">Fond hypothétique (m ZH)
          <input aria-label="Fond hypothétique (m ZH)" type="number" step="0.1" placeholder="Cote" value={level} onChange={e=>setLevel(e.target.value)}/>
        </label>}
      {!example && !survey && <button className="work-create" onClick={()=>go("site")}>Rattacher un levé</button>}
      {project?.ouvrages.length===12 && <div className="atlas-warning">Limite de 12 ouvrages par projet.</div>}
      {problem && <div className="atlas-warning" role="alert">{problem}</div>}
      {draft && !candidate && !problem && <div className="atlas-note" role="status">Calcul de l’aperçu…</div>}
      {candidate && <div className="work-quantities" data-testid="draft-quantities">
        <div>Volume prévu<strong>{fmt(candidate.volume_m3)} m³</strong></div>
        <div>Emprise<strong>{fmt(candidate.emprise_m2)} m²</strong></div>
      </div>}
      {drawing && <button className="atlas-cta" onClick={add} disabled={!candidate}>
        <Box/>Confirmer l’ouvrage 3D</button>}
      {drawing && points.length>=2 && !unplaced && !survey && !project && !level.trim() && <div className="atlas-note" role="status">Cote de fond manquante.</div>}
    </section>
    {canUndo && <section><button onClick={undo}><Undo2/>Annuler la dernière édition</button></section>}
  </div>;
  if(stage==="results") return <div className="atlas-fields work-fields">
    <section><h2>Métré du projet</h2>
      {total && <>
        <div className="total-volume">{fmt(total.volume)} <span>m³ bruts</span></div>
        {baseline && <div className="delta">Écart au premier calcul · {percentFormat.format(total.volume-baseline.volume)} m³</div>}
        <div className="atlas-row">Longueur cumulée<b>{fmt(total.length)} m</b></div>
        <div className="atlas-row">Emprise<b>{fmt(total.area)} m²</b></div>
        <div className="atlas-row">Volume solide<b>{fmt(total.solid)} m³</b></div>
        <div className="atlas-row">Masse sèche<b>{fmt(total.mass)} t</b></div>
        <button className="atlas-cta" onClick={report} aria-label="Métré du projet · JSON"><Download/>Exporter le métré JSON</button>
      </>}
    </section>
    <section><h2>Répartition par ouvrage</h2>
      {models?.map((m,i)=><button className="work-share" key={i} onClick={()=>{select(i);go("design");}}>
        <span>{project.ouvrages[i].nom}</span><b>{fmt(m.volume_m3)} m³</b><ArrowRight/>
      </button>)}
    </section>
    <section><h2>Portée du calcul</h2><p>{survey?"Grille déclarée":"Fond hypothétique"} · section homogène par ouvrage.</p>
      <p>Aucun calcul de houle ni de stabilité. Les quantités sont géométriques.</p></section>
  </div>;
  return <div className="atlas-fields work-fields">
    <section>
      <div className="atlas-row"><h2>{stage==="check"?"Contrôle de grille":"Ouvrage actif"}</h2>
        <button title="Annuler la dernière édition" aria-label="Annuler la dernière édition" disabled={!canUndo} onClick={undo}><Undo2/></button>
      </div>
      <div className="work-selector">
        <select aria-label="Ouvrage actif" value={index} onChange={e=>{select(Number(e.target.value));}}>
          {project.ouvrages.map((w,i)=><option key={i} value={i}>{i+1} · {w.nom}</option>)}
        </select>
        <button title="Cadrer l’ouvrage" aria-label="Cadrer l’ouvrage" onClick={focus} disabled={!model || hidden}><Crosshair/></button>
        <button title={hidden?"Afficher les ouvrages":"Masquer les ouvrages"} aria-label={hidden?"Afficher les ouvrages":"Masquer les ouvrages"}
          onClick={toggle}>{hidden?<EyeOff/>:<Eye/>}</button>
        <button title="Retirer l’ouvrage" aria-label="Retirer l’ouvrage" onClick={remove}><Trash2/></button>
      </div>
      {problem && <div className="atlas-warning" role="alert">{problem}</div>}
      {!models && !problem && <div role="status" className="model-pending">Calcul géométrique…</div>}
      {model && <div className="work-quantities" data-testid="work-quantities">
        <div>Volume brut<strong>{fmt(model.volume_m3)} m³</strong></div>
        <div>Emprise<strong>{fmt(model.emprise_m2)} m²</strong></div>
      </div>}
    </section>
    {stage==="check" ? model && <>
      <section><GridChecks rows={model.controles}/></section>
      <section><h2>Contrôle géométrique</h2><p>Les blocs représentent le volume retenu par chaque grille. Le contour doré reste celui du projet.</p>
        <p>Un écart négatif indique un manque. Un faible écart global ne garantit pas que les passages restent ouverts.</p></section>
    </> : <>
      <section className="section-cut">
        <CrossSection key={index} model={model} work={work} mark={mark} waterLevel={waterLevel} flat={project.plan_zh_m} patch={patch}/>
      </section>
      <section>
        <h2>Profil de l’ouvrage</h2>
        <div className="atlas-grid">
          {field("Crête (m ZH)",work.crete_zh_m,v=>patch({crete_zh_m:v}))}
          {field("Largeur crête (m)",work.largeur_m,v=>patch({largeur_m:v}))}
          {field("Gauche (H/V)",work.gauche_h_v,v=>patch({gauche_h_v:v}))}
          {field("Droite (H/V)",work.droite_h_v,v=>patch({droite_h_v:v}))}
        </div>
        {project.plan_zh_m!==null && <div className="work-foundation">{field("Fond supposé (m ZH)",project.plan_zh_m,v=>change({...project,plan_zh_m:v}))}</div>}
        <div className="atlas-row">
          <label className="site-layer"><input type="checkbox" checked={work.debut_arrondi}
            onChange={e=>patch({debut_arrondi:e.target.checked})}/>Musoir début</label>
          <label className="site-layer"><input type="checkbox" checked={work.fin_arrondie}
            onChange={e=>patch({fin_arrondie:e.target.checked})}/>Musoir fin</label>
        </div>
        <details>
          <summary>Identité et matériau</summary>
          <label className="work-level">Nom<input aria-label="Nom de l’ouvrage" value={work.nom} onChange={e=>patch({nom:e.target.value})}/></label>
          <label className="work-level">Matériau<input aria-label="Matériau" value={work.materiau}
            onChange={e=>patch({materiau:e.target.value})}/></label>
          <div className="atlas-grid">
            {field("Porosité (0 à <1)",work.porosite,v=>patch({porosite:v}),0.01)}
            {field("Masse vol. (kg/m³)",work.masse_volumique_kg_m3,v=>patch({masse_volumique_kg_m3:v}),10)}
          </div>
        </details>
        <details>
          <summary>Axe local · {work.axe.length} pts {model && "· "+fmt(model.longueur_m)+" m"}</summary>
          {work.axe.map(([x,z],i)=><div key={i} className="work-point">
            {field("X"+(i+1)+" (m)",x,v=>updatePoint(i,0,v))}
            {field("Z"+(i+1)+" (m)",z,v=>updatePoint(i,1,v))}
            <button aria-label={"Retirer le point "+(i+1)} title="Retirer le point" disabled={work.axe.length<=2}
              onClick={()=>patch({axe:work.axe.filter((_,j)=>j!==i)})}><X/></button>
          </div>)}
          {points.length>=2 && points.length<=128 && <button onClick={()=>patch({axe:points})}>Remplacer par l’axe tracé</button>}
        </details>
      </section>
    </>}
  </div>;
}
