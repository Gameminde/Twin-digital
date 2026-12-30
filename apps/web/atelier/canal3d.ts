import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { canal, coteCanal } from "./canal";

type Image = { champ: Float32Array; image: number; gain: number; sonde: number; absorption: number };
type Repere = { left: number; top: number };

export function creerCanal3d(
  cible: HTMLCanvasElement, initial: Image, choisir: (i: number) => void,
  reperes: (pts: Repere[]) => void,
) {
  const renderer = new T.WebGLRenderer({canvas:cible, alpha:true, antialias:true});
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-300,300,200,-200,.1,2500);
  const orbite = new OrbitControls(camera,cible);
  orbite.maxPolarAngle = 1.46;
  orbite.minZoom = .45;
  orbite.maxZoom = 7;
  orbite.zoomToCursor = true;
  const n = canal.nz, pas = canal.longueur_m/n, demi = canal.largeur_m/2;
  const debut = (pas-canal.longueur_m)/2;
  const positions = new Float32Array(n*4*3), faces:number[] = [];
  // X graphique = distance longitudinale, Y = cote, Z = déport transversal.
  // Pas de surface jusqu'aux cellules fantômes, ni de bruit ajouté aux élévations.
  for (let i=0; i<n; i++) {
    for (let j=0;j<4;j++) positions.set([debut+i*pas, j<2?0:-10, (j%2?1:-1)*(demi-pas/2)],12*i+3*j);
    const a=4*i;
    if (i+1<n) faces.push(a,a+1,a+4, a+1,a+5,a+4);
  }
  const sommets = new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage);
  const geom = new T.BufferGeometry();
  geom.setAttribute("position",sommets);
  geom.setIndex(faces);
  const mat = new T.ShaderMaterial({
    uniforms:{gain:{value:1},absorption:{value:0}},
    side:T.DoubleSide,
    vertexShader:`
      varying vec3 p;
      void main(){p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}
    `,
    fragmentShader:`
      uniform float gain, absorption;
      varying vec3 p;
      float trait(float v) {
        return 1.-smoothstep(0.,1.3,abs(v)/max(0.00001,fwidth(v)));
      }
      void main(){
        float z=p.x+192.;
        float mm=p.y*1000./gain;
        float r=clamp(abs(mm)/18.,0.,1.);
        vec3 eau=mix(vec3(.035,.52,.59), mm>0.?vec3(.83,.99,.89):vec3(.025,.15,.32),r);
        vec2 grilleM=abs(fract(p.xz/32.+.5)-.5)*32.;
        vec2 lignes=1.-smoothstep(vec2(0.),vec2(1.1),grilleM/max(fwidth(p.xz),vec2(.00001)));
        float grille=max(lignes.x,lignes.y);
        eau=mix(eau,vec3(.87,1.,1.),grille*.19);
        float delta=p.z+z;
        float h=1.-smoothstep(0.,1.35,abs(mod(delta+5.,10.)-5.)/max(.00001,fwidth(delta)));
        if(z<56.|| z>384.-absorption) {
          eau=mix(eau,vec3(.08,.22,.3),.31+h*.38);
        }
        eau=mix(eau,vec3(1.,.85,.5),trait(z-80.));
        eau=mix(eau,vec3(1.),trait(p.z)*.85);
        gl_FragColor=vec4(eau,1.);
      }
    `,
  });
  const eau = new T.Mesh(geom,mat);
  const bords:number[]=[];
  for(let j=0;j<2;j++) for(let i=0;i<n-1;i++){
    const a=i*4+j;
    bords.push(a,a+2,a+4,a+2,a+4,a+6);
  }
  for(const a of [0,4*(n-1)]) bords.push(a,a+1,a+2,a+2,a+1,a+3);
  const bord = new T.BufferGeometry();
  bord.setAttribute("position",sommets);
  bord.setIndex(bords);
  const flanc = new T.Mesh(bord,new T.MeshBasicMaterial({color:0x0b455b,side:T.DoubleSide}));
  const fond = new T.Mesh(new T.BoxGeometry(384,2,256), new T.MeshBasicMaterial({color:0x142f3d}));
  fond.position.y=-11;
  const marqueurs=canal.sondes_m.map(()=>new T.Mesh(new T.SphereGeometry(1,14,10),
    new T.MeshBasicMaterial({depthTest:false,depthWrite:false})));
  for (const m of marqueurs) m.renderOrder=3;
  scene.add(fond,flanc,eau,...marqueurs);
  let courant = initial, frame=0, plan=false;
  function dessiner(){
    frame=0;
    const w=cible.clientWidth,h=cible.clientHeight;
    if(!w||!h) return;
    const longueur=(camera.right-camera.left)/camera.zoom/w;
    marqueurs.forEach((m,i)=>m.scale.setScalar((i===courant.sonde?5:3.5)*longueur));
    renderer.render(scene,camera);
    reperes(marqueurs.map(m=>{
      const p=m.position.clone().project(camera);
      return {left:(1+p.x)*w/2,top:(1-p.y)*h/2};
    }));
  }
  function invalider(){ if(!frame) frame=requestAnimationFrame(dessiner); }
  function dimensionner(){
    const w=cible.clientWidth,h=cible.clientHeight;
    if(!w||!h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));
    renderer.setSize(w,h,false);
    const demiVue=Math.max((plan?225:271)*h/w,plan?182:141);
    camera.top=demiVue; camera.bottom=-demiVue;
    camera.right=demiVue*w/h; camera.left=-camera.right;
    camera.updateProjectionMatrix(); invalider();
  }
  function cadrer(dessus:boolean){
    plan=dessus;
    camera.zoom=1;
    camera.position.set(...(dessus?[0,600,.001]:[194,351,508]) as [number,number,number]);
    orbite.target.set(0,-4,0);
    orbite.enableRotate=!dessus;
    orbite.mouseButtons.LEFT=dessus?T.MOUSE.PAN:T.MOUSE.ROTATE;
    orbite.update(); dimensionner();
  }
  function appliquer(v: Image){
    courant=v;
    mat.uniforms.gain.value=v.gain;
    mat.uniforms.absorption.value=v.absorption;
    for(let j=0;j<n;j++){
      positions[12*j+1]=positions[12*j+4]=v.gain*v.champ[v.image*n+j];
    }
    sommets.needsUpdate=true;
    geom.computeBoundingSphere();
    bord.computeBoundingSphere();
    canal.sondes_m.forEach((z,i)=>{
      const m=marqueurs[i];
      m.position.set(z-192,v.gain*coteCanal(v.champ,v.image,z),0);
      m.material.color.setHex(i===v.sonde ? 0xff8717 : 0x103747);
    });
    invalider();
  }
  const ray=new T.Raycaster();
  let depart:T.Vector2 | null=null;
  function debutClic(e:PointerEvent){
    depart=e.isPrimary&&e.button===0 ? new T.Vector2(e.clientX,e.clientY) : null;
  }
  function selection(e:PointerEvent){
    const a=depart;
    depart=null;
    if(!a||Math.hypot(a.x-e.clientX,a.y-e.clientY)>4) return;
    const r=cible.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),camera);
    const hit=ray.intersectObject(eau,false)[0];
    if(!hit) return;
    const z=hit.point.x+192;
    choisir(canal.sondes_m.reduce((k,u,i)=>Math.abs(u-z)<Math.abs(canal.sondes_m[k]-z)?i:k,0));
  }
  const watch=new ResizeObserver(dimensionner);
  watch.observe(cible);
  cible.addEventListener("pointerdown",debutClic);
  cible.addEventListener("pointerup",selection);
  orbite.addEventListener("change",invalider);
  appliquer(initial); cadrer(false);
  return {appliquer,cadrer, dispose(){
    watch.disconnect();
    cible.removeEventListener("pointerdown",debutClic);
    cible.removeEventListener("pointerup",selection);
    orbite.removeEventListener("change",invalider);orbite.dispose();
    cancelAnimationFrame(frame);
    for(const mesh of [eau,fond,flanc,...marqueurs]) {mesh.geometry.dispose();mesh.material.dispose();}
    renderer.dispose();
  }};
}
