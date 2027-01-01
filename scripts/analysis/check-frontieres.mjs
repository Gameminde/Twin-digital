// P01.2h : recalcul sur les séries brutes, sans bibliothèque du solveur.
// Le second dossier contient les témoins e1 et e2 originaux de P01.2d.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const [dir, ref, ...extra] = process.argv.slice(2);
assert(dir && ref && (!extra.length || (extra.length<=2 && extra[0]==="--profils-6s")),
  "node check-frontieres.mjs frontieres absorption [--profils-6s [grille-fine]]");
const fin = extra[1];
const tau = 2*Math.PI;
const positions = [208,224,240,264,212,232,248,256,272];
const variantes = ["ouvert","amont_court","aval_court","ouvert_376","mur","mur_376"];
const colonnes = ["temps_s", ...positions.flatMap(d=>["eta_"+d+"_m","q_"+d+"_m2_s"])];
const number = x => {
  assert(x.trim() && Number.isFinite(+x), "champ vide ou non fini : "+x);
  return +x;
};
const near = (x,y,tol=1e-9) => assert(Math.abs(x-y)<=tol, x+" != "+y);
const dot = (a,b) => a.reduce((s,v,i)=>s+v*b[i],0);
const rotate = ([a,b],t) => [a*Math.cos(t)-b*Math.sin(t),b*Math.cos(t)+a*Math.sin(t)];
const norm = v => Math.hypot(...v.flat());
const diff = (a,b) => a.map((v,i)=>v-b[i]);
const err = (a,b) => norm(diff(a.flat(),b.flat())) / Math.max(norm(a),1e-6);
const phase = ([a,b]) => Math.atan2(b,a);
const wrap = v => Math.atan2(Math.sin(v),Math.cos(v));

function lireFrontiere(file, n, headers) {
  const [h,...lines] = fs.readFileSync(file,"utf8").trimEnd().split(/\r?\n/);
  assert.equal(lines.length,n,file);
  const keys = h.split(";");
  if (headers) assert.deepEqual(keys,headers,file);
  return lines.map(l=>{
    const cells = l.split(";");
    assert.equal(cells.length,keys.length,file);
    return headers ? cells.map(number) : Object.fromEntries(keys.map((k,i)=>[k,cells[i]]));
  });
}

// Projection réelle cos et sin sur les quatre sondes d'ajustement, séparément
// en phase et en quadrature. La référence est la face aval et non le centre fantôme.
function ajustementFrontiere(points, eta, k) {
  const z = points.slice(0,4);
  const c = z.map(x=>Math.cos(k*x)), s = z.map(x=>Math.sin(k*x));
  const cc = dot(c,c), ss = dot(s,s), cs = dot(c,s), det = cc*ss-cs*cs;
  assert(det>0);
  const [[u,v],[w,y]] = [0,1].map(j=>{
    const h = eta.slice(0,4).map(a=>a[j]);
    return [(dot(c,h)*ss-dot(s,h)*cs)/det,(dot(s,h)*cc-dot(c,h)*cs)/det];
  });
  const a = [(u-y)/2,(w+v)/2], b = [(u+y)/2,(w-v)/2];
  const pred = points.map(x=>rotate(a,-k*x).map((v,j)=>v+rotate(b,k*x)[j]));
  const q = points.map(x=>diff(rotate(a,-k*x),rotate(b,k*x)));
  return {a,b,pred,q,det:4*det/z.length**2};
}

function projectionFrontiere(rows, bloc, T, col) {
  const n = rows.length/2;
  let x=0, y=0;
  for(let i=0;i<n;i++){
    const h = rows[bloc*n+i][col], angle = tau*i/(32*T);
    x += h*Math.cos(angle);
    y -= h*Math.sin(angle);
  }
  return [2*x/n,2*y/n];
}

function diagnosticFrontiere(rows, t, k, L, mur) {
  const [prev,eta,q] = [[0,1],[1,1],[1,2]].map(([bloc,col])=>
    positions.map((_,i)=>projectionFrontiere(rows,bloc,t,2*i+col)));
  const {a,b,pred,q:qc,det} = ajustementFrontiere(positions.map(x=>x-L),eta,k);
  const residu = err(eta.slice(0,4),pred.slice(0,4));
  const prediction = err(eta.slice(4),pred.slice(4));
  const derive = err(eta,prev);
  const refus = [];
  if (det<.2) refus.push("geometrie");
  if (norm(a)<1e-6) refus.push("incident_faible");
  if (residu>.05) refus.push("ajustement");
  if (prediction>.05) refus.push("prediction");
  if (derive>.05) refus.push("transitoire");
  const stats = {determinant:det,residu,prediction,derive};
  if (refus.length) return {stats,refus};
  const dq = err(q,qc.map(p=>p.map(x=>x*tau/(k*t))));
  const kr = norm(b)/norm(a), angle = wrap(phase(b)-phase(a))*360/tau;
  if (dq>.05) refus.push("debit");
  if (mur) {
    if (Math.abs(kr-1)>.05) refus.push("amplitude_mur");
    if (Math.abs(angle)>5) refus.push("phase_mur");
  } else if (kr>.05) refus.push("retour");
  if (Math.abs(norm(a)/.01-1)>.05) refus.push("incident");
  Object.assign(stats,{incident_re_m:a[0],incident_im_m:a[1],retour_re_m:b[0],
    retour_im_m:b[1],kr,phase_deg:angle,ecart_debit:dq});
  return {stats,refus,a,b,eta};
}

// Estimation auxiliaire, jamais utilisée par le verdict : k est identifié
// à vide sur quatre sondes, puis imposé au mur, sans retoucher sa position.
function ecartsDePropagation(ouvert,mur,t,k) {
  if (!ouvert.a || !mur.a) return null;
  const z = positions.map(d=>d-384);
  const cout = q=>{
    const v=ouvert.eta.slice(0,4);
    return err(v,ajustementFrontiere(z,v,q).pred.slice(0,4));
  };
  // Recherche bornée à +/- 5 % ; écarter un minimum de bord.
  let minimum=Infinity, best=0;
  for(let i=-500;i<=500;i++){
    const e = cout(k*(1+i/10000));
    if (e<minimum) { minimum=e; best=i; }
  }
  if (Math.abs(best)===500) return null;
  const q=k*(1+best/10000);
  const tests=[ouvert,mur].map(({eta})=>{
    const fit=ajustementFrontiere(z,eta,q);
    const controle=err(eta.slice(4),fit.pred.slice(4));
    const angle=wrap(phase(fit.b)-phase(fit.a))*360/tau;
    return {controle,angle};
  });
  if (tests.some(r=>r.controle>.05)) return null;
  return {periode:t,ecartK:100*(q/k-1),phaseMur:tests[1].angle};
}

// Cas exact : la surface stationnaire ne suffit pas si le débit est inversé.
// Une perturbation limitée à une sonde réservée doit bloquer la publication de Kr.
{
  const t=8, k=.09, L=384, w=tau/t;
  const signal = Array.from({length:12*t*32},(_,i)=>[120+i/32,...positions.flatMap(x=>[
    .02*Math.cos(k*(x-L))*Math.cos(w*i/32),
    .02*w/k*Math.sin(k*(x-L))*Math.sin(w*i/32)
  ])]);
  const test = rows=>diagnosticFrontiere(rows,t,k,L,true);
  assert.deepEqual(test(signal).refus,[]);
  const exact = test(signal);
  const propagation = ecartsDePropagation(exact,exact,t,k);
  near(propagation.ecartK,0);
  near(propagation.phaseMur,0);
  assert.deepEqual(test(signal.map(row=>row.map((v,i)=>i && i%2===0?-v:v))).refus,["debit"]);
  const altered = test(signal.map(row=>row.map((v,i)=>i===9?-v:v)));
  assert.deepEqual(altered.refus,["prediction"]);
  assert.equal(altered.stats.kr,undefined);
  assert.deepEqual(diagnosticFrontiere(signal,t,k,L+2,true).refus,["phase_mur"]);
}

// Identification exploratoire sur deux charges : A = S + R B à une
// section fixe z=240. Une rotation ramène chaque couple à la même section.
// Utiliser le mur à 384 m pour l'identification et les deux essais à 376 m
// pour la prédiction. Ne jamais substituer cette loi à l'essai à vide.
function comparerPaires(ouvert, mur, court, murCourt, k) {
  if (![ouvert,mur,court,murCourt].every(r=>r.a && r.stats.ecart_debit<=.05)) return null;
  const section = ({a,b},L)=>[rotate(a,k*(L-240)),rotate(b,k*(240-L))];
  const [ai,bi] = section(ouvert,384), [aj,bj] = section(mur,384);
  const da=diff(aj,ai), db=diff(bj,bi);
  if (norm(db)<.005) return null;
  const gain = norm(da)/norm(db), angle = phase(da)-phase(db);
  const produit = b=>rotate(b,angle).map(x=>x*gain);
  const source = diff(ai,produit(bi));
  const prediction = [court,murCourt].map(r=>{
    const [a,b]=section(r,376);
    return norm(diff(diff(a,produit(b)),source))/norm(a);
  });
  return {gain,prediction};
}

{
  const k=.08;
  const essai = (L,b)=>{
    const a = diff([.01,0],rotate(b,Math.PI+.7).map(v=>v*.08));
    return {a:rotate(a,k*(240-L)),b:rotate(b,k*(L-240)),stats:{ecart_debit:0}};
  };
  const cas = [essai(384,[0,.0002]),essai(384,[.008,.005]),
    essai(376,[.0001,0]),essai(376,[0,-.009])];
  const r = comparerPaires(...cas,k);
  near(r.gain,.08);
  near(norm(r.prediction),0);
  cas[3].a[0]+=.001;
  assert(comparerPaires(...cas,k).prediction[1]>.05);
  assert.equal(comparerPaires(cas[0],cas[0],cas[2],cas[3],k),null);
}

const synth = lireFrontiere(path.join(dir,"synthese.csv"),36);
if (fin) synth.push(...lireFrontiere(path.join(fin,"synthese.csv"),6));
let index=0, mesures=0, temoins=0, admissibles=0, conformes=0;
const opt = ["incident_re_m","incident_im_m","retour_re_m","retour_im_m","kr","phase_deg","ecart_debit"];
const historique = ["temps_s",...[1,2,3].flatMap(i=>Array.from({length:8},(_,j)=>"eta_L"+i+"_S"+(j+1)+"_m"))];
const plans = [6,8,10].flatMap(t=>[[t,64],[t,96]]);
if (fin) plans.push([6,128]);
for(const [t,x] of plans) {
  const base = "t"+t+"_x"+x;
  const controles = [];
  for (const v of variantes) {
    const id = base+"_e2_"+v, s = synth[index++];
    assert.equal(s.cas,id);
    const mur = v.startsWith("mur"), L = v.endsWith("376")?376:384;
    const k = number(s.k_rad_m);
    assert(k>0);
    near(9.80665*k*Math.tanh(10*k),(tau/t)**2,1e-8);
    near(number(s.periode_s),t);
    near(number(s.longueur_m),L);
    near(number(s.amont_m),v==="amont_court"?28:56);
    near(number(s.aval_m),mur?0:tau/k/(v==="aval_court"?2:1));
    near(number(s.miroir),Number(mur));
    near(number(s.dz_m),256/x);
    assert(L-number(s.aval_m)>Math.max(...positions)+256/x);
    near(number(s.pas),32*(120+12*t));
    near(number(s.initial_m3),L*256*10,1e-6);
    if (mur) assert.equal(number(s.nord_m3),0);
    const delta = number(s.final_m3)-number(s.initial_m3)+number(s.sud_m3)+number(s.nord_m3)
      -number(s.source_m3)-number(s.eponge_m3);
    assert(Math.abs(delta)<=number(s.defaut_max_m3)+1e-9 && +s.defaut_max_m3<=.01);
    number(s.non_attribue_j);
    const rows = lireFrontiere(path.join(x===128?fin:dir,id+".csv"),12*t*32,colonnes);
    rows.forEach(([time],i)=>assert.equal(time,120+i/32));
    mesures += rows.length*2*positions.length;
    if (v==="ouvert" || v==="aval_court") {
      const file = base+(v==="ouvert"?"_e2":"_e1")+".csv";
      const old = lireFrontiere(path.join(ref,file),rows.length,historique);
      rows.forEach((row,i)=>{
        assert.equal(old[i][0],row[0]);
        for(let j=0;j<4;j++){
          near(row[1+2*j],old[i][5+j],1e-12);
          temoins++;
        }
      });
    }
    const d = diagnosticFrontiere(rows,t,k,L,mur);
    for(const [key,value] of Object.entries(d.stats)) near(number(s[key]),value);
    if(!d.a) for(const key of opt) assert.equal(s[key],"");
    else admissibles++;
    assert.equal(s.controle,d.refus.join("|")||"ok",id);
    if (!d.refus.length) conformes++;
    controles.push(d);
  }
  const [vide,amont,aval,decale,mur,murDecale] = controles;
  // À position de sonde fixe le décalage attendu vaut +2k*8. À la face
  // respective du mur, le résidu sur cette différence doit donc être nul.
  const ecart = mur.a && murDecale.a ? wrap((murDecale.stats.phase_deg-mur.stats.phase_deg)*tau/360)*360/tau : null;
  const r = comparerPaires(vide,mur,decale,murDecale,number(synth[index-1].k_rad_m));
  const prop = ecartsDePropagation(vide,mur,t,number(synth[index-1].k_rad_m));
  const pct = d=>d.a ? (100*d.stats.kr).toFixed(2) : "refus";
  console.log(base,"Kr (%)", [vide,amont,aval,decale,mur,murDecale].map(pct).join(" "),
    "résidu de déplacement (°)",ecart?.toFixed(2)??"refus",
    "gain amont et erreurs ouvert/mur à 376 m (%)",
    r ? [r.gain,...r.prediction].map(x=>(100*x).toFixed(3)).join(" ") : "refus",
    "sensibilité : dk (%) / phase mur (°)", prop ? [prop.ecartK,prop.phaseMur].map(x=>x.toFixed(2)).join(" ") : "refus");
}
console.log({mesures,temoins,admissibles,conformes});

// P01.2i : les profils P01.2d ne contiennent que la cote du dernier bloc.
// Ne jamais en déduire le débit, la stabilité du réseau entier ou un verdict Kr.
function controlerProfilSixSecondes() {
  const profils = lireFrontiere(path.join(ref,"profils.csv"),4752);
  const k = number(synth[0].k_rad_m);
  for (const x of [64,96,128]) for (const e of [0,1,2]) {
    const id = "t6_x"+x+"_e"+e, dz = 256/x;
    const profil = profils.filter(p=>p.cas===id).map((p,i)=>{
      const z = number(p.distance_depuis_face_amont_m);
      near(z,(i+.5)*dz);
      return {z,eta:[number(p.eta_re_m),number(p.eta_im_m)]};
    });
    assert.equal(profil.length,384/dz,id);
    const interpoler = z=>{
      const u = z/dz-.5, j = Math.floor(u), w = u-j;
      return profil[j].eta.map((a,h)=>(1-w)*a+w*profil[j+1].eta[h]);
    };
    const serie = lireFrontiere(path.join(ref,id+".csv"),2304,historique);
    serie.forEach((row,i)=>near(row[0],120+i/32));
    for (const [j,z] of [128,144,160,184,...positions.slice(0,4)].entries()) {
      const mesure = projectionFrontiere(serie,1,6,j+1);
      near(norm(diff(mesure,interpoler(z))),0,1e-12);
    }
    const eta = positions.map(interpoler);
    const fit = ajustementFrontiere(positions.map(z=>z-384),eta,k);
    const controle = err(eta.slice(4),fit.pred.slice(4));
    // Exclure tous les centres qui alimentent les quatre interpolations de calage.
    const reserve = profil.filter(p=>p.z>=208 && p.z<=272 &&
      positions.slice(0,4).every(z=>Math.abs(z-p.z)>=dz-1e-9));
    assert(reserve.length>0);
    const pred = reserve.map(({z})=>{
      const a = rotate(fit.a,-k*(z-384)), b = rotate(fit.b,k*(z-384));
      return a.map((v,i)=>v+b[i]);
    });
    const centres = err(reserve.map(p=>p.eta),pred);
    if ((x!==128 || fin) && e!==0) {
      const suffixe = e===1 ? "aval_court" : "ouvert";
      const h = synth.find(s=>s.cas==="t6_x"+x+"_e2_"+suffixe);
      near(controle,number(h.prediction));
    }
    console.log(id,"erreur de surface (%) : 5 sondes",(100*controle).toFixed(3),
      "/",reserve.length,"centres",(100*centres).toFixed(3));
  }
}

// Projection de la source prescrite seule, avant résolution. Ce rapport
// n'est ni un coefficient de réflexion ni une correction des amplitudes.
function projectionSourceP01() {
  for (const t of [6,8,10]) {
    const k = number(synth.find(s=>+s.periode_s===t).k_rad_m);
    const beta = 80/(.55*tau/k)**2;
    const reference = Math.sqrt(Math.PI/beta)*Math.exp(-k*k/(4*beta));
    for (const x of [64,96,128]) {
      const dz = 256/x;
      const integrale = q=>{
        let re=0, im=0;
        for(let j=0;j<384/dz;j++){
          const z = (j+.5)*dz-80, g = Math.exp(-beta*z*z);
          if (g<=1e-4) continue;
          re += dz*g*Math.cos(q*z);
          im += dz*g*Math.sin(q*z);
        }
        near(im,0,1e-12);
        return re/reference;
      };
      // Phase normale mobile : q = 0 vers +Z, 2k vers -Z. Fixe : ±k.
      near(integrale(k),integrale(-k));
      const ratios = [0,2*k,k].map(integrale);
      if (x===128) {
        const alpha = k*k/(4*beta);
        near(ratios[0],Math.exp(alpha),1e-4);
        near(ratios[1],Math.exp(-3*alpha),1e-4);
        near(ratios[2],1,1e-4);
      }
      console.log("Source",t,"s, X",x,"mobile +Z / -Z / fixe :",
        ratios.map(v=>v.toFixed(5)).join(" "));
    }
  }
}

if (extra.length) {
  controlerProfilSixSecondes();
  projectionSourceP01();
}
