// P01.2e : contre-calcul autonome à partir des séries, sans bibliothèque Rust.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const [dir,temoin,out,...extra]=process.argv.slice(2);
const lateral=out==="--laterales"?extra[0]:undefined;
assert(dir&&temoin&&(out==="--laterales"?lateral&&extra.length===1:!extra.length),
  "Usage : node check-direction.mjs direction temoin [nouveau_dossier | --laterales repertoire]");
const tau=2*Math.PI, N=1024, n=17;
function lignesCSV(f,base=dir){
  const [h,...data]=fs.readFileSync(path.join(base,f+".csv"),"utf8").trimEnd().split(/\r?\n/);
  const keys=h.split(";");
  return data.map(line=>{
    const v=line.split(";");
    assert.equal(v.length,keys.length,f);
    return Object.fromEntries(keys.map((k,i)=>[k,v[i]]));
  });
}
const nombre=v=>{assert.ok(String(v).trim()!==""&&Number.isFinite(+v),String(v));return +v;};
const pres=(a,b,eps=1e-9)=>assert.ok(Math.abs(nombre(a)-nombre(b))<=eps,a+" != "+b);
const poses=lignesCSV("positions"), sources=lignesCSV("sources"), diagnostic=lignesCSV("diagnostic");
const ref=lignesCSV("sondes_8hz",temoin);
const noms=["amont","centre","aval","gauche","droite"];
assert.equal(poses.length,n);
assert.equal(ref.length,2*N);
assert.equal(diagnostic.length,60);
const points=poses.map((p,j)=>{
  const x=j<12?[-8,0,8][j%3]:[0,0,0,-10,10][j-12];
  const z=j<12?[-11,-4,3,12][Math.floor(j/3)]:[-10,0,10,0,0][j-12];
  assert.equal(p.id,"S"+String(j+1).padStart(2,"0"));
  assert.equal(p.fonction,j<12?"ajustement":noms[j-12]);
  pres(p.x_m,x*320/72);pres(p.z_m,z*320/72);
  return {id:p.id,x:+p.x_m,z:+p.z_m,index:(35+z)*71+35+x};
});

function controleSource(){
  const angles=[-10,13,-5,16,-14,6.5,0,-3.5,8.5,-12,15,-7.5,11,-15.5,4.5];
  const phases=[.35,2.41,4.87,1.19,5.63,3.08,.92,4.15,1.76,5.12,2.89,.54,3.74,5.91,2.03];
  const kpic=Math.hypot(+sources[6].kx_rad_m,+sources[6].kz_rad_m);
  const beta=80/(.55*tau/kpic)**2;
  let variance=0;
  sources.forEach((s,i)=>{
    const omega=nombre(s.omega_rad_s), kx=nombre(s.kx_rad_m), kz=nombre(s.kz_rad_m);
    const k=Math.hypot(kx,kz), gain=nombre(s.source_m_s);
    assert.ok(gain>0);
    pres(s.frequence_hz,omega/tau);
    pres(s.direction_deg,Math.atan2(kx,kz)*360/tau);
    if(i>=15){
      assert.equal(s.famille,"liee");pres(s.indice,i-15);
      pres(s.frequence_hz,1/128,1e-8);nombre(s.phase_rad);
      return;
    }
    assert.equal(s.famille,"libre");pres(s.indice,i+10);
    pres(s.frequence_hz,(i+10)/128,1e-7);
    pres(s.direction_deg,angles[i],2e-6);
    pres(s.phase_rad,phases[i],3e-7);
    pres(omega**2,9.80665*k*Math.tanh(10*k),3e-7);
    const cg=omega/(2*k)*(1+20*k/Math.sinh(20*k));
    const a=gain*Math.sqrt(Math.PI/beta)*Math.exp(-kz*kz/(4*beta))/(2*cg*kz/k);
    variance+=a*a/2;
  });
  assert.ok(sources.length>15);
  pres(4*Math.sqrt(variance),.2,1e-7);
}
controleSource();

const serie=(nom,base=dir)=>{
  const rows=lignesCSV(nom,base);
  assert.equal(rows.length,2*N);
  return rows.map((r,i)=>{
    pres(r.temps_s,128+i/8);
    return points.map(p=>nombre(r[p.id+"_m"]));
  });
};
const complet=serie("complet"), libres=serie("libres");
ref.forEach((r,i)=>{
  pres(r.temps_s,128+i/8);
  noms.forEach((nom,j)=>pres(r[nom+"_m"],complet[i][12+j],0));
});

const somme=Array.from({length:2*N},()=>Array(n).fill(0));
const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
function confronterProjection(y,h){
  const src=sources[h-10];
  const cos=[],sin=[];
  for(let i=0;i<N;i++){
    cos.push(2*Math.cos(i*h*tau/N)/N);sin.push(-2*Math.sin(i*h*tau/N)/N);
  }
  return [0,N].map(off=>points.map(({x},j)=>{
    const v=Array.from({length:N},(_,i)=>y[i+off][j]);
    const a=dot(v,cos), b=dot(v,sin), t=x*src.kx_rad_m;
    return [a*Math.cos(t)-b*Math.sin(t),a*Math.sin(t)+b*Math.cos(t)];
  }));
}

function verifierDirection(cas,h,y,table=diagnostic){
  const [avant,signal]=confronterProjection(y,h);
  const rows=table.filter(r=>r.cas===cas&&+r.harmonique===h);
  assert.equal(rows.length,1);
  const d=rows[0];
  const kz=+sources[h-10].kz_rad_m;
  const c=points.map(p=>Math.cos(kz*p.z)), s=points.map(p=>Math.sin(kz*p.z));
  // Projection réelle cos / sin séparée pour chacune des deux quadratures.
  const fit=v=>v.slice(0,12), u=fit(c), v=fit(s);
  const cc=dot(u,u), ss=dot(v,v), cs=dot(u,v), det=cc*ss-cs*cs;
  assert.ok(det>0);
  const [[a,b],[e,f]]=[0,1].map(j=>{
    const z=fit(signal).map(r=>r[j]);
    return [(dot(u,z)*ss-dot(v,z)*cs)/det,(dot(v,z)*cc-dot(u,z)*cs)/det];
  });
  const inc=Math.hypot(a-f,e+b)/2, ret=Math.hypot(a+f,e-b)/2;
  const model=c.map((r,i)=>[a*r+b*s[i],e*r+f*s[i]]);
  const erreur=(p,i,j)=>{
    const w=signal.slice(i,j).flat(), m=p.slice(i,j).flat();
    const delta=w.map((x,l)=>x-m[l]);
    return 100*Math.sqrt(dot(delta,delta)/Math.max(1e-12,dot(w,w)));
  };
  const res=erreur(model,0,12), pred=erreur(model,12,n), derive=erreur(avant,0,n);
  pres(d.frequence_hz,h/128);pres(d.amplitude_centre_m,Math.hypot(...signal[13]));
  pres(d.det_normalise,4*det/144);
  pres(d.residu_pct,res);pres(d.prediction_pct,pred);pres(d.intercycles_pct,derive);
  const refus=[];
  if(4*det/144<.2)refus.push("geometrie");
  if(inc<1e-6)refus.push("incident_faible");
  if(res>5)refus.push("ajustement");
  if(pred>5)refus.push("prediction");
  if(derive>5)refus.push("transitoire");
  assert.equal(d.refus,refus.join("+"));
  if(refus.length) assert.deepEqual([d.incident_m,d.retour_m,d.kr_pct],["","",""]);
  else {pres(d.incident_m,inc);pres(d.retour_m,ret);pres(d.kr_pct,100*ret/inc);}
  return [avant,signal];
}
for(let h=10;h<=24;h++){
  const r=serie("raie_"+h);
  verifierDirection("raie_"+h,h,r);
  r.forEach((row,i)=>row.forEach((x,j)=>somme[i][j]+=x));
}
const comp=lignesCSV("comparaison");
assert.equal(comp.length,34);
const rms=(a,b,i,j)=>Math.sqrt(a.slice(i*N,(i+1)*N).reduce((v,r,k)=>v+(r[j]-b[i*N+k][j])**2,0)/N);
for(const [cas,y] of Object.entries({somme,libres,complet})){
  const raies=Array.from({length:15},(_,i)=>verifierDirection(cas,i+10,y));
  comp.forEach((r,t)=>{
    const i=Math.floor(t/n), j=t%n;
    assert.equal(r.sonde,points[j].id);pres(r.debut_s,128+i*128);
    const m=raies.reduce((q,b)=>q+Math.hypot(...b[i][j])**2/2,0);
    pres(r["hm0_"+cas+"_m"],4*Math.sqrt(m));
    pres(r.rms_libres_moins_somme_m,rms(libres,somme,i,j));
    pres(r.rms_complet_moins_libres_m,rms(complet,libres,i,j));
  });
}

function extraireBassin(){
  const data=fs.readFileSync(path.join(dir,"surface.f32"));
  assert.equal(data.length,128*71*71*4);
  let max=0;
  for(let i=0;i<data.length;i+=4)max=Math.max(max,Math.abs(nombre(data.readFloatLE(i))));
  for(let i=0;i<128;i++)points.forEach((p,j)=>{
    pres(data.readFloatLE(4*(i*71*71+p.index)),Math.fround(complet[1920+i][j]),0);
  });
  const valides=diagnostic.filter(r=>r.cas==="complet"&&!r.refus).map(v=>+v.harmonique);
  console.log("60 diagnostics dont",diagnostic.filter(r=>!r.refus).length,"interprétables. Complet :",valides);
  console.log("2 176 lectures de surface vérifiées ; maximum absolu (m)",max);
  if(!out||lateral)return;
  const fiche={schema:"lem.direction.1",nx:71,nz:71,pas:320/72,hz:8,debut:368,images:128,
    sha256:createHash("sha256").update(data).digest("hex"),valides,
    points:points.slice(12).map((p,i)=>({...p,nom:noms[i],hm0:+comp[n+12+i].hm0_complet_m}))};
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out,"surface.f32"),data,{flag:"wx"});
  fs.writeFileSync(path.join(out,"bassin.json"),JSON.stringify(fiche,null,2)+"\n",{flag:"wx"});
}
extraireBassin();

// À pas spatial constant, la somme aux deux voisins vaut 2 cos(kz Δz)
// fois le point central pour toute combinaison des deux ondes attendues.
function controleAxial([amont,centre,aval],angle){
  const g=2*Math.cos(angle);
  return 1000*Math.hypot(...centre.map((x,j)=>amont[j]+aval[j]-g*x));
}
function separationLaterale(base){
  const exact=[-1,0,1].map(i=>[.03*Math.cos(.77*i),.02*Math.sin(.77*i)]);
  pres(controleAxial(exact,.77),0,1e-12);
  exact[0][0]+=.001;
  pres(controleAxial(exact,.77),1,1e-12);
  const table=lignesCSV("diagnostic",base);
  assert.equal(table.length,6);
  assert.deepEqual(lignesCSV("sources",base),sources);
  assert.deepEqual(lignesCSV("positions",base),poses);
  for(const h of [16,15,17]){
    for(const profil of ["avec","sans"]){
      const id=profil+"_"+h;
      const y=serie(id,base);
      if(profil==="avec")assert.deepEqual(y,serie("raie_"+h));
      const [,z]=verifierDirection(id,h,y,table);
      const d=table.find(v=>v.cas===id);
      // Une fois la phase kx retirée, les points d'un même Z doivent coïncider
      // si le modèle à deux ondes est exact. À incidence normale, contrôler
      // aussi les 2 048 signaux temporels, sans retirer de phase.
      const lignes=[[0,1,2],[3,4,5],[6,7,8],[9,10,11],[15,13,16]];
      let max=0;
      for(const [a,b,c] of lignes){
        for(const j of [a,c]){
          max=Math.max(max,Math.hypot(z[j][0]-z[b][0],z[j][1]-z[b][1]));
          if(h===16&&profil==="sans")for(const ligne of y)pres(ligne[j],ligne[b],1e-12);
        }
      }
      const section=[15,13,16].map(i=>[1000*Math.hypot(...z[i]),Math.atan2(z[i][1],z[i][0])*360/tau]);
      const axial_mm=controleAxial(z.slice(12,15),sources[h-10].kz_rad_m*points[14].z);
      console.log(JSON.stringify({id,max_mm:max*1000,axial_mm,section,residu:+d.residu_pct,
        prediction:+d.prediction_pct,derive:+d.intercycles_pct,refus:d.refus,kr:d.kr_pct}));
    }
  }
}
if(lateral)separationLaterale(lateral);
