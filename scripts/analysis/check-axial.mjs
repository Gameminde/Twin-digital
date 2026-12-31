// P01.2g : contrôle autonome des profils bruts. Les cinq derniers points ne
// participent jamais au calcul des deux amplitudes publiées par le banc.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const [dir, reference, ...extra] = process.argv.slice(2);
assert(dir && reference && !extra.length, "node check-axial.mjs axial laterales");
const tau = 2*Math.PI, omega = tau/8, ds = 320/72, N = 1024;
const names = ["temoin","demi_pas","intermediaire","fin","eloigne","extension","eponges","source"];
const near = (x,y,tol=1e-9) => assert(Number.isFinite(x) && Math.abs(x-y)<=tol, x+" != "+y);
const numeric = x => {assert(x.trim() && Number.isFinite(+x), "nombre absent ou non fini"); return +x;};
function lireMatriceAxe(file, length, header) {
  const [h,...rows] = fs.readFileSync(path.join(dir,file+".csv"),"utf8").trimEnd().split(/\r?\n/);
  if(header) assert.equal(h,header);
  assert.equal(rows.length,length,file);
  const keys=h.split(";");
  return rows.map(line=>{
    const cells=line.split(";");
    assert.equal(cells.length,keys.length,file);
    return header ? cells.map(numeric) : Object.fromEntries(keys.map((k,i)=>[k,cells[i]]));
  });
}

const essais=lireMatriceAxe("essais",names.length), diag=lireMatriceAxe("diagnostic",names.length);
const poses=lireMatriceAxe("positions",17), source=lireMatriceAxe("sources",28)[6];
assert.equal(source.indice,"16");
const k=numeric(source.kz_rad_m);
near(k*9.80665*Math.tanh(10*k),omega**2,3e-7);
near(numeric(source.kx_rad_m),0);
near(numeric(source.omega_rad_s),omega,1e-7);
const beta=80/(.55*tau/k)**2;
const cg=omega/(2*k)*(1+20*k/Math.sinh(20*k));
const cible=numeric(source.source_m_s)*Math.sqrt(Math.PI/beta)*Math.exp(-k*k/(4*beta))/(2*cg);
for(const f of ["positions","sources","temoin"]){
  const past=f==="temoin"?"sans_16":f;
  const csv=fs.readFileSync(path.join(dir,f+".csv"));
  assert(csv.equals(fs.readFileSync(path.join(reference,past+".csv"))),f+" différent de P01.2f");
}
const zS=poses.map((p,i)=>{
  assert.equal(p.id,"S"+String(i+1).padStart(2,"0"));
  near(numeric(p.x_m),ds*(i<12?[-8,0,8][i%3]:[0,0,0,-10,10][i-12]));
  near(numeric(p.z_m),ds*(i<12?[-11,-4,3,12][Math.floor(i/3)]:[-10,0,10,0,0][i-12]));
  return +p.z_m;
});
const norm = a=>Math.hypot(...a.flat());
const delta = (x,y)=>x.map((v,i)=>v-y[i]);
const err = (a,b)=>100*norm(a.map((x,i)=>delta(x,b[i])))/Math.max(1e-6,norm(a));
const dot = (a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const scale = (v,a)=>v.map(x=>x*a);
const plus = (a,b)=>a.map((x,i)=>x+b[i]);
const rotationAxe = ([x,y],t)=>[x*Math.cos(t)-y*Math.sin(t),x*Math.sin(t)+y*Math.cos(t)];
const halfWindow = 70; // En dehors de la gaussienne même après doublement.
const cos=Array.from({length:N},(_,i)=>2*Math.cos(i*tau/64)/N);
const sin=Array.from({length:N},(_,i)=>-2*Math.sin(i*tau/64)/N);
function projectionAxe(rows,j,bloc=1){
  const y=Array.from({length:N},(_,i)=>rows[bloc*N+i][j]);
  return [dot(y,cos),dot(y,sin)];
}

// Base réelle cos(kz), sin(kz), quadratures indépendantes.
function ajustementAxe(z,values,q){
  const c=z.map(x=>Math.cos(q*x)), s=z.map(x=>Math.sin(q*x));
  const cc=dot(c,c), ss=dot(s,s), cs=dot(c,s), det=cc*ss-cs*cs;
  assert(det>0);
  const [[a,b],[e,f]]=[0,1].map(j=>{
    const y=values.map(v=>v[j]);
    return [(dot(y,c)*ss-dot(y,s)*cs)/det,(dot(y,s)*cc-dot(y,c)*cs)/det];
  });
  const inc=[(a-f)/2,(e+b)/2], ret=[(a+f)/2,(e-b)/2];
  const model=x=>plus(rotationAxe(inc,-q*x),rotationAxe(ret,q*x));
  return {inc,ret,model,det:4*det/z.length**2};
}

function validerSerieAxiale(y,d){
  const [before,after]=[0,1].map(i=>zS.map((_,j)=>projectionAxe(y,j+1,i)));
  const fit=ajustementAxe(zS.slice(0,12),after.slice(0,12),k);
  const expected=zS.map(fit.model);
  const res=err(after.slice(0,12),expected.slice(0,12));
  const pred=err(after.slice(12),expected.slice(12));
  const drift=err(after,before);
  near(numeric(d.harmonique),16); near(numeric(d.frequence_hz),1/8);
  near(numeric(d.amplitude_centre_m),norm(after[13]));
  near(numeric(d.det_normalise),fit.det);
  near(numeric(d.residu_pct),res); near(numeric(d.prediction_pct),pred);
  near(numeric(d.intercycles_pct),drift);
  const refus=[];
  if(fit.det<.2)refus.push("geometrie");
  if(norm(fit.inc)<1e-6)refus.push("incident_faible");
  if(res>5)refus.push("ajustement");
  if(pred>5)refus.push("prediction");
  if(drift>5)refus.push("transitoire");
  assert.equal(d.refus,refus.join("+"));
  if(refus.length)assert.deepEqual([d.incident_m,d.retour_m,d.kr_pct],["","",""]);
  else {
    near(numeric(d.incident_m),norm(fit.inc));
    near(numeric(d.retour_m),norm(fit.ret));
    near(numeric(d.kr_pct),100*norm(fit.ret)/norm(fit.inc));
  }
  // Borne indépendante de k sur les cinq points pour deux ondes planes normales.
  const [u,v,w,l,r]=after.slice(12);
  const m=scale(plus(plus(l,v),r),1/3), t=plus(u,w);
  assert(norm(m)>1e-6);
  const floor=100*Math.abs(m[0]*t[1]-m[1]*t[0])/(norm(m)*norm(after.slice(12))*Math.sqrt(10/3));
  assert(floor<=pred+1e-9);
  return {floor,fit};
}

// Symbole du noyau centré linéaire conservatif, pas celui du pas de temps complet.
function dispersionAxiale(dz){
  const f=q=>{
    const u=(20*Math.sin(q*dz/2)/dz)**2;
    return 98.0665*(Math.sin(q*dz)/dz)**2*(1+u/15)/(1+.4*u)-omega**2;
  };
  const h=Math.PI/(2*dz);
  assert(f(0)<0&&f(h)>0&&f(2*h)<0);
  return [0,h].map(start=>{
    let lo=start, hi=start+h;
    for(let j=0;j<60;j++){
      const m=(lo+hi)/2;
      if(f(m)*f(start)>0)lo=m;else hi=m;
    }
    return (lo+hi)/2;
  });
}

function controleDebitAxe(z,debit,fit) {
  const q=z.map(x=>scale(delta(rotationAxe(fit.inc,-k*x),rotationAxe(fit.ret,k*x)),omega/k));
  return err(debit,q);
}

function spectreAxe(z,eta,debit,dz){
  const weights=z.map(x=>1+Math.cos(Math.PI*x/halfWindow));
  const total=weights.reduce((a,b)=>a+b,0);
  const projection=(signal,q)=>{
    let a=0,b=0;
    for(let j=0;j<z.length;j++){
      const [re,im]=rotationAxe(signal[j],q*z[j]);
      a+=weights[j]*re;
      b+=weights[j]*im;
    }
    return [a/total,b/total];
  };
  const pic=(signal,min,max,n,signs)=>{
    let q=0,amp=-1;
    for(const sign of signs)for(let i=0;i<=n;i++){
      const u=sign*(min+(max-min)*i/n), a=norm(projection(signal,u));
      if(a>amp){q=u;amp=a;}
    }
    return {q,amp};
  };
  const long=pic(eta,.7*k,1.3*k,1200,[1]);
  const fit=ajustementAxe(z,eta,k);
  const residual=eta.map((v,i)=>delta(v,fit.model(z[i])));
  const short=pic(residual,tau/(4*dz),tau/(2*dz),256,[1,-1]);
  const [kl,ks]=dispersionAxiale(dz);
  // Même fenêtre et même fréquence spatiale pour le débit et la cote.
  const rapport=q=>{
    const e=projection(eta,q), p=projection(debit,q);
    return dot(e,p)/dot(e,e);
  };
  return {
    retard_deg_100m:(long.q-k)*100*360/tau,
    k_long:long.q, k_long_centre:kl, q_sur_eta_m_s:rapport(long.q),
    pic_mm:short.amp*1000, k_court:short.q, mailles:tau/(dz*Math.abs(short.q)),
    mailles_centre:tau/(dz*ks), residu_axe_pct:err(eta,z.map(fit.model))
  };
}

function testProfilAxe(){
  const z=Array.from({length:31},(_,i)=>(i-15)*ds);
  const eta=z.map(x=>plus(rotationAxe([.03,.01],-k*x),rotationAxe([.005,-.004],k*x)));
  const q=z.map(x=>scale(delta(rotationAxe([.03,.01],-k*x),rotationAxe([.005,-.004],k*x)),omega/k));
  const a=ajustementAxe(z,eta,k);
  near(norm(delta(a.inc,[.03,.01])),0);
  near(norm(delta(a.ret,[.005,-.004])),0);
  near(controleDebitAxe(z,q,a),0);
  near(controleDebitAxe(z,q.map(v=>scale(v,-1)),a),200);
  near(spectreAxe(z,eta,q,ds).pic_mm,0);
  for(const sign of [-1,1]){
    const mixed=eta.map((e,i)=>plus(e,rotationAxe([.007,0],sign*tau*.375*z[i]/ds)));
    const p=spectreAxe(z,mixed,q,ds);
    near(p.pic_mm,7,.02); near(p.mailles,1/.375,.02);
    assert.equal(Math.sign(p.k_court),-sign);
  }
}
testProfilAxe();

function verifierEssaiAxial(e,i){
  const name=names[i], d=diag[i];
  assert.equal(e.cas,name); assert.equal(d.cas,name);
  const nx=[71,71,107,139,71,107,107,71][i];
  const dz=71*ds/nx, n=[71,71,107,139,95,143,143,95][i];
  const extra=(n-nx)*dz/2, add=name==="eponges"?extra:0;
  const dt=numeric(essais[0].dt_s)/(i===0?1:2);
  near(numeric(essais[0].dt_s),.24*ds/Math.sqrt(98.0665),1e-7);
  near(numeric(e.dt_s),dt); near(numeric(e.pas),Math.ceil(384/dt));
  near(numeric(e.nz_physique),n); near(numeric(e.dz_m),dz);
  for(const field of ["defaut_max_m3","residu_max_m3"]){
    const v=numeric(e[field]);
    assert(v>=0 && v<=.01);
  }
  for(const col of ["omega_rad_s","kz_rad_m","phase_rad","source_m_s"])near(numeric(e[col]),numeric(source[col]),0);
  const grid=lireMatriceAxe(name+"_grille",n,"z_m;gauss;amortissement_s_inv;viscosite_m2_s");
  const centre=Math.fround(-23*ds);
  const gauss=(z,w)=>{
    const v=Math.exp(-80*((z-centre)/(.55*tau/k*w))**2);
    return v>1e-4?v:0;
  };
  const wide=name==="source";
  const sum=w=>grid.reduce((a,[z])=>a+gauss(z,w),0);
  const ratio=wide?sum(1)/sum(2):1;
  grid.forEach(([z,g,a,v],j)=>{
    near(z,(j-(n-1)/2)*dz);
    near(g,ratio*gauss(z,wide?2:1),2e-7);
    const x=1-Math.min(1,(160+extra+z)/(10*ds+add),(160+extra-z)/(8*ds+add));
    const shape=(30**(x*x)-1)/29;
    near(a,2.8*omega*shape,4e-7);near(v,.85*shape,1e-7);
    if(g>0)assert.equal(a,0);
  });
  const t=lireMatriceAxe(name+"_axe",2*N,"temps_s"+grid.map((_,j)=>";eta_"+(j+1)+"_m;qz_"+(j+1)+"_m2_s").join(""));
  const y=lireMatriceAxe(name,2*N,"temps_s"+poses.map(p=>";"+p.id+"_m").join(""));
  y.forEach((row,j)=>{
    near(row[0],128+j/8,0); near(t[j][0],row[0],0);
    zS.forEach((z,l)=>{
      const u=z/dz+(n-1)/2, m=Math.floor(u), v=u-m;
      near(row[l+1],(1-v)*t[j][2*m+1]+v*t[j][2*m+3],1e-12);
    });
  });
  const {floor,fit}=validerSerieAxiale(y,d);
  const z=[],eta=[],q=[];
  grid.forEach(([x,g,a],j)=>{
    if(Math.abs(x)>halfWindow+1e-9)return;
    assert(g===0&&a===0);
    z.push(x);
    eta.push(projectionAxe(t,1+2*j));
    q.push(projectionAxe(t,2+2*j));
  });
  const p=spectreAxe(z,eta,q,dz);
  const metrics={prediction_pct:+d.prediction_pct,borne_pct:floor,
    debit_pct:controleDebitAxe(z,q,fit),...p};
  assert(Object.values(metrics).every(Number.isFinite));
  return {cas:name,...Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,+v.toFixed(6)])),
    incident_ecart_pct:d.refus?null:100*(numeric(d.incident_m)/cible-1),
    kr_pct:d.kr_pct===""?null:+d.kr_pct};
}

const results=essais.map(verifierEssaiAxial);
const [base,half,medium,fine,far,extended,wide,broad]=results;
// Non-régression du témoin, pas des critères d'acceptation pour un autre site.
near(base.prediction_pct,64.998284,1e-5);
near(base.borne_pct,10.760198,1e-5);
assert.deepEqual(results.map(r=>r.kr_pct!==null),[false,false,true,true,false,true,true,false]);
for(const r of [base,half,far])assert(r.pic_mm>6 && r.debit_pct>40);
for(const r of [medium,fine,extended,wide])assert(r.pic_mm<.4 && r.debit_pct<5);
assert(wide.kr_pct<2 && extended.kr_pct>10);
assert(broad.pic_mm<1 && broad.prediction_pct>5);
console.log(JSON.stringify(results,null,2));
