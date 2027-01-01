// SWASH testsuite 654886075d8befac5ace200782fefeb00639cbfa.
// Local reference files only. Never run SWASH or make network calls here.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const [repo, dir, ...extra] = process.argv.slice(2);
assert(repo && dir && !extra.length, "node check-swash.mjs swash-testsuite cuve");
const basin = path.join(repo, "testcases/standing-wave-in-closed-basin");
const port = path.join(repo, "testcases/waves-in-port-of-limassol");
const lines = file => fs.readFileSync(file,"utf8").trim().split(/\r?\n/).map(l=>l.trim());
const close = (a,b,tol=1e-8)=>assert(Math.abs(a-b)<=tol,a+" != "+b);
const tau = 2*Math.PI;
const k = tau/20;
const airy = g=>tau/Math.sqrt(g*k*Math.tanh(5.5*k));

function verifierTableSwash(file,n,cols,header) {
  const data = lines(file).filter(l=>l && !l.startsWith("%"));
  if(header) assert.equal(data.shift(),header);
  if(n) assert.equal(data.length,n);
  return data.map(l=>{
    const champs = l.split(header?";":/\s+/);
    assert.equal(champs.length,cols,file);
    assert(champs.every(s=>s.trim() && Number.isFinite(+s)),file);
    return champs.map(Number);
  });
}

function periodesCuve(rows) {
  const crosses = [];
  for(let i=1;i<rows.length;i++){
    const [t0,v0]=rows[i-1], [t,v]=rows[i];
    assert(t>t0);
    if (v0>0 && v<=0) crosses.push(t0+(t-t0)*v0/(v0-v));
  }
  assert(crosses.length>=6);
  return (crosses.at(-1)-crosses[0])/(crosses.length-1);
}

function comparerCuve(nom,rows,g) {
  const periode = periodesCuve(rows);
  const attente = airy(g);
  const err = 100*(periode/attente-1);
  const pics = [0,24].map(debut=>Math.max(...rows.filter(([t])=>t>=debut && t<debut+6)
    .map(([,h])=>Math.abs(h))));
  assert(pics.every(v=>v>0));
  console.log(nom,"T (s)",periode.toFixed(5),"Airy",attente.toFixed(5),
    "écart (%)",err.toFixed(3),"pic fin/début", (pics[1]/pics[0]).toFixed(4));
  return Math.abs(err);
}

function verifierLimassol() {
  const points = verifierTableSwash(path.join(port,"limassol.pnt"),28,2);
  const hs = verifierTableSwash(path.join(port,"output/hs.tbl"),28,3);
  const input = lines(path.join(port,"lima.sws")).filter(l=>!l.startsWith("$")).join(" ");
  assert.match(input,/2680\.\s+3500\.\s+536\s+1750/);
  assert.match(input,/HS DUR 15 MIN/);
  assert.match(input,/h=2\.81\s+per=7\.06\s+dir=110/);
  assert.equal(new Set(points.map(p=>p.join(","))).size,28);
  hs.forEach(([x,y,h],i)=>{
    assert.deepEqual([x,y],points[i]);
    assert(x>=-20 && x<=2660 && y>=-20 && y<=3480 && h>=0);
  });
  const valeurs=hs.map(r=>r[2]);
  console.log("Limassol, référence seule :",hs.length,"points, Hsig (m)",
    Math.min(...valeurs),Math.max(...valeurs));
}

const exact = Array.from({length:301},(_,i)=>[i/10,Math.cos(tau*i/36)]);
close(periodesCuve(exact),3.6);
assert.throws(()=>periodesCuve(exact.map(([t])=>[t,1])));
assert.throws(()=>periodesCuve(exact.toReversed()));

assert.deepEqual(verifierTableSwash(path.join(basin,"a11stwav.bot"),2,1),[[1],[1]]);
const initial = verifierTableSwash(path.join(basin,"a11stwav.wlv"),21,1);
initial.forEach(([v],i)=>close(v,.1*Math.cos(i*k)));
for (const [id,step] of [["01",.08],["02",.1],["03",.1]]) {
  const file = "a11stw"+id;
  const input = lines(path.join(basin,file+".sws")).filter(l=>!l.startsWith("$")).join(" ");
  assert.match(input,/CGRID 0\. 0\. 0\. 20\. 0\. 20 0/);
  assert.match(input,/WLEV 1\. 'a11stwav\.wlv'/);
  assert.match(input,/BOTTOM 5\.5 'a11stwav\.bot'/);
  assert.match(input,/GROUP 'GAUGE' 18 18 1 1/);
  const rows = verifierTableSwash(path.join(basin,"output",file+".tbl"),1+30/step,2);
  rows.forEach(([t],i)=>close(t,i*step,2e-6));
  comparerCuve("SWASH "+id,rows,9.81);
}
for(const n of [64,96]){
  const rows = verifierTableSwash(path.join(dir,"cuve_"+n+".csv"),null,5,
    "temps_equivalent_s;mode_equivalent_m;residu_spatial_m;defaut_max_m3;sous_pas");
  close(rows[0][0],0);
  close(rows[0][1],.1);
  assert(rows.at(-2)[0]<30 && rows.at(-1)[0]>=30);
  rows.forEach(([, ,r,m,s],i)=>{
    assert(r>=0 && m>=0 && m<=.01 && Number.isInteger(s));
    assert.equal(s,i);
    if (i) close(rows[i][0],i*rows[1][0]);
  });
  const erreur = comparerCuve("LEM "+n,rows,9.80665);
  assert(erreur < 2, "LEM "+n+" : écart de période à Airy >= 2 %");
  console.log("Résidu spatial max (m)",Math.max(...rows.map(r=>r[2])),
    "défaut max (m³)",Math.max(...rows.map(r=>r[3])));
}
verifierLimassol();
