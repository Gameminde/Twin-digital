import * as T from "three";
import {OrbitControls} from "three/examples/jsm/controls/OrbitControls.js";
import {matiereMer,textureMarine} from "./matieres";
import fiche from "./temoins/direction/bassin.json";

export type ImageBassin={index:number; instant:number; gain:number; mesure:boolean};
const {nx,nz,pas}=fiche;
const largeur=(nx-1)*pas, longueur=(nz-1)*pas;
const pasImage=nx*nz;

export function creerBassinHoule(canvas:HTMLCanvasElement, serie:Float32Array, initial:ImageBassin,
  viser:(index:number)=>void, repere:(point:{left:number;top:number;visible:boolean})=>void){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(42,1,.5,1800);
  const plan=new T.OrthographicCamera(-200,200,200,-200,.5,1800);
  const orbite=new OrbitControls(camera,canvas);
  orbite.minDistance=12;
  orbite.maxDistance=720;
  orbite.maxPolarAngle=Math.PI*.47;
  orbite.enablePan=false;
  const dessus=new OrbitControls(plan,canvas);
  dessus.enableRotate=false;
  dessus.minZoom=.65;
  dessus.maxZoom=10;
  dessus.zoomToCursor=true;
  dessus.mouseButtons.LEFT=T.MOUSE.PAN;

  // Les sommets et le rayon de sélection partagent les mêmes triangles.
  const geom=new T.PlaneGeometry(largeur,longueur,nx-1,nz-1);
  geom.rotateX(-Math.PI/2);
  const pos=geom.getAttribute("position") as T.BufferAttribute;
  pos.setUsage(T.DynamicDrawUsage);
  for(let i=0;i<pasImage;i++){
    pos.setXYZ(i,(i%nx)*pas-largeur/2,0,longueur/2-Math.floor(i/nx)*pas);
  }
  // L'axe +Z du calcul pointe vers le haut de la carte.
  const faces:number[]=[];
  for(let i=0;i<pasImage;i++)if(i%nx>0 && i>=nx){
    faces.push(i-nx-1,i-nx,i,i-nx-1,i,i-1);
  }
  geom.setIndex(faces);
  const grain=textureMarine();
  const mat=new T.ShaderMaterial({
    uniforms:{grain:{value:grain},mesure:{value:false},gain:{value:1}},
    vertexShader:`
      varying vec3 p,n;
      void main(){
        p=position;
        n=normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 p,n;
      uniform bool mesure;
      uniform float gain;
      ${matiereMer}
      void main(){
        if(mesure){
          float eta=p.y/gain;
          vec3 eau=mix(vec3(.92,.96,.94),eta>0.?vec3(.86,.29,.07):vec3(.025,.26,.45),clamp(abs(eta)*5.,0.,1.));
          vec2 d=abs(fract(p.xz/25.+.5)-.5)*25.;
          vec2 tr=1.-smoothstep(vec2(0.),vec2(1.2),d/max(fwidth(p.xz),vec2(.00001)));
          gl_FragColor=vec4(mix(eau,vec3(.10,.22,.26),.19*max(tr.x,tr.y)),1.);
        }else{
          vec3 oeil=normalize(cameraPosition-p);
          vec3 eau=mer(p.xz,normalize(n),oeil,10.+p.y/gain);
          gl_FragColor=vec4(eau,1.);
        }
      }`
  });
  const eau=new T.Mesh(geom,mat);
  const base=new T.Mesh(new T.BoxGeometry(largeur,2,longueur),new T.MeshBasicMaterial({color:0x12343f}));
  base.position.y=-11;
  const contour:number[]=[];
  for(let i=0;i<nx;i++)contour.push(i);
  for(let j=1;j<nz;j++)contour.push(j*nx+nx-1);
  for(let i=nx-2;i>=0;i--)contour.push((nz-1)*nx+i);
  for(let j=nz-2;j>=0;j--)contour.push(j*nx);
  const bord=new T.BufferGeometry();
  const profil=new T.BufferAttribute(new Float32Array(6*contour.length),3);
  const indices:number[]=[];
  contour.forEach((i,j)=>{
    profil.setXYZ(2*j+1,pos.getX(i),-10,pos.getZ(i));
    if(j>0)indices.push(j*2-2,j*2-1,j*2,j*2,j*2-1,j*2+1);
  });
  bord.setAttribute("position",profil);
  bord.setIndex(indices);
  const flanc=new T.Mesh(bord,new T.MeshBasicMaterial({side:T.DoubleSide,color:0x155268}));
  scene.add(eau,base,flanc);
  let etat=initial, frame=0, depart:T.Vector2|undefined;
  const rayon=new T.Raycaster();
  const vue=()=>etat.mesure?plan:camera;
  const noeud=(i:number)=>new T.Vector3().fromBufferAttribute(pos,i);

  function peindreBassin(){
    frame=0;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const cam=vue();
    renderer.render(scene,cam);
    const p=noeud(etat.index).project(cam);
    const left=(1+p.x)*w/2, top=(1-p.y)*h/2;
    repere({left,top,visible:p.z>=-1 && p.z<=1 && top>48 && top<h-6 && left>24 && left<w-24});
  }
  function projectionBassin(){if(!frame)frame=requestAnimationFrame(peindreBassin);}
  function adapterVue(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
    const demi=Math.max(w<620?215:185,185*h/w);
    plan.top=demi;plan.bottom=-demi;plan.left=-demi*w/h;plan.right=-plan.left;
    plan.updateProjectionMatrix();
    projectionBassin();
  }
  function placerCamera(large=false){
    const centre=noeud(etat.index);
    const x=large?0:centre.x, z=large?0:centre.z;
    orbite.target.set(x,0,z);
    camera.position.set(x+(large?175:20),large?320:39,z+(large?387:51));
    dessus.target.set(0,0,0);
    plan.zoom=1;
    plan.position.set(0,600,.001);
    orbite.update();dessus.update();adapterVue();
  }
  function changerChamp(val:ImageBassin){
    const suivre=etat.index!==val.index && !val.mesure;
    etat=val;
    orbite.enabled=!val.mesure;
    dessus.enabled=val.mesure;
    mat.uniforms.mesure.value=val.mesure;
    mat.uniforms.gain.value=val.gain;
    const offset=val.instant*pasImage;
    for(let i=0;i<pasImage;i++)pos.setY(i,val.gain*serie[offset+i]);
    pos.needsUpdate=true;
    geom.computeVertexNormals();
    geom.computeBoundingSphere();
    contour.forEach((i,j)=>profil.setXYZ(2*j,pos.getX(i),pos.getY(i),pos.getZ(i)));
    profil.needsUpdate=true;
    bord.computeBoundingSphere();
    if(suivre) {
      const cible=noeud(val.index);
      cible.y=0;
      camera.position.add(cible.clone().sub(orbite.target));
      orbite.target.copy(cible);
      orbite.update();
    }
    projectionBassin();
  }
  function debutSonde(e:PointerEvent){
    depart=e.isPrimary && e.button===0?new T.Vector2(e.clientX,e.clientY):undefined;
  }
  function viserSonde(e:PointerEvent){
    const d=depart;depart=undefined;
    if(!d||Math.hypot(e.clientX-d.x,e.clientY-d.y)>4)return;
    const r=canvas.getBoundingClientRect();
    rayon.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),vue());
    const hit=rayon.intersectObject(eau,false)[0];
    if(!hit)return;
    viser(Math.round((longueur/2-hit.point.z)/pas)*nx+Math.round((hit.point.x+largeur/2)/pas));
  }
  canvas.addEventListener("pointerdown",debutSonde);
  canvas.addEventListener("pointerup",viserSonde);
  const resize=new ResizeObserver(adapterVue);
  resize.observe(canvas);
  orbite.addEventListener("change",projectionBassin);
  dessus.addEventListener("change",projectionBassin);
  changerChamp(initial);
  placerCamera();
  return {changerChamp,placerCamera,libererBassin(){
    resize.disconnect();
    canvas.removeEventListener("pointerdown",debutSonde);
    canvas.removeEventListener("pointerup",viserSonde);
    orbite.removeEventListener("change",projectionBassin);
    dessus.removeEventListener("change",projectionBassin);
    orbite.dispose();dessus.dispose();
    cancelAnimationFrame(frame);
    for(const m of [eau,base,flanc]){m.geometry.dispose();m.material.dispose();}
    grain.dispose();
    renderer.dispose();
  }};
}
