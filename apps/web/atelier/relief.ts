import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { point, type Leve } from "./site";
import { matiereMer, matiereTerre, textureMarine } from "./matieres";

export type Reglages = {
  facteur: number;
  isolignes: boolean;
  coupe: boolean;
  selection: number;
  sondes: number[];
  niveau?: number;
  littoral: boolean;
};
type Repere = { left: number; top: number; i: number };

function maquette(s: Leve) {
  const { nx, nz, min_zh_m, max_zh_m } = s.reference;
  const vertices: number[] = [], faces: number[] = [];
  for (let i = 0; i < s.cotes.length; i++) {
    const { x, h, nord } = point(s, i);
    vertices.push(x, h, -nord);
    if (i % nx && i >= nx) {
      const a = i - nx - 1;
      faces.push(a, a+1, i, a, i, i-1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  const grain=textureMarine();
  const optique={grain:{value:grain},littoral:{value:false},niveau:{value:0}};
  const material = new T.ShaderMaterial({
    uniforms: {
      ...optique,
      lignes: { value: true },
      bilan: { value: false },
      minH: { value: Math.min(-1, min_zh_m) },
      maxH: { value: Math.max(1, max_zh_m) },
      pas: { value: Math.max(1, Math.ceil((max_zh_m - min_zh_m) / 32)) },
    },
    vertexShader: `
      varying vec3 N;
      varying float h;
      varying vec2 q;
      void main() {
        q=position.xz;
        h = position.y;
        N = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec3 N;
      varying float h;
      varying vec2 q;
      uniform bool littoral;
      uniform sampler2D grain;
      ${matiereTerre}
      uniform bool lignes;
      uniform bool bilan;
      uniform float niveau;
      uniform float minH, maxH, pas;
      float iso(float v) {
        float w = max(0.00001, fwidth(v));
        return (1. - smoothstep(.08, 1.02, abs(fract(v + .5)-.5)/w)) * (1. - smoothstep(.2,.7,w));
      }
      void main() {
        if(littoral){
          if(h<niveau) discard;
          gl_FragColor=vec4(terrain(q,h-niveau,normalize(N)),1.);
          return;
        }
        float d = clamp(h / minH, 0., 1.);
        float r = clamp(h / maxH, 0., 1.);
        vec3 sea = mix(vec3(.64,.895,.82), vec3(.034,.64,.67), smoothstep(.0,.31,d));
        sea = mix(sea, vec3(.02,.34,.53), smoothstep(.24,.74,d));
        sea = mix(sea, vec3(.034,.145,.295),smoothstep(.62,1.,d));
        vec3 land = mix(vec3(.98,.901,.727), vec3(.698,.736,.57),smoothstep(.04,.34,r));
        land = mix(land, vec3(.41,.52,.415),smoothstep(.23,.8,r));
        land = mix(land, vec3(.76,.75,.673),smoothstep(.68,1.,r));
        vec3 n = normalize(vec3(N.x*3.,N.y,N.z*3.));
        float shade = .74 + .42*dot(n,normalize(vec3(-.56,.79,-.36)));
        vec3 color = (h >= 0. ? land : sea) * shade;
        if (lignes) {
          float lines = iso(h/pas)*.27 + iso(h/(5.*pas))*.33;
          color = mix(color, h>0. ? vec3(.16,.21,.15) : vec3(.8,1.,1.), lines);
        }
        float pente = fwidth(h);
        float shore = pente>0. ? 1. - smoothstep(0.,1.4,abs(h-niveau)/pente) : 0.;
        if (bilan) {
          color = (h<niveau ? mix(vec3(.02,.25,.42),vec3(.29,.81,.84),.48+.52*color.g)
                            : mix(vec3(.41,.42,.39),vec3(.95,.90,.75),color.g)) * shade;
        }
        gl_FragColor = vec4(mix(color, vec3(1.,.99,.88),shore),1.);
      }`,
  });
  // Même triangulation que le bilan Rust. Les fragments secs sont éliminés
  // par la profondeur interpolée du triangle, sans déplacer les sommets du fond.
  const eau=new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms:optique,
    vertexShader:`
      varying vec2 q;
      varying float profondeur;
      uniform float niveau;
      void main(){
        q=position.xz;
        profondeur=niveau-position.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position.x,niveau,position.z,1.);
      }`,
    fragmentShader:`
      varying vec2 q;
      varying float profondeur;
      ${matiereMer}
      void main(){
        if(profondeur<=0.) discard;
        vec3 oeil=normalize(vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]));
        gl_FragColor=vec4(mer(q,vec3(0.,1.,0.),oeil,profondeur),1.);
      }`
  }));
  eau.frustumCulled=false;

  // Les flancs sous le terrain sont le socle de la maquette, pas une coupe géologique.
  const bords = [];
  for (let i = 0; i < nx; i++) bords.push(i);
  for (let j = 1; j < nz; j++) bords.push((j+1)*nx-1);
  for (let i = nx-2; i >= 0; i--) bords.push((nz-1)*nx+i);
  for (let j = nz-2; j >= 0; j--) bords.push(j*nx);
  const base = min_zh_m - Math.max((max_zh_m - min_zh_m)*.08, .5);
  const sides = new T.BufferGeometry(), coords = [], idx = [];
  for (const [j, i] of bords.entries()) {
    const { x, h, nord } = point(s, i);
    coords.push(x, h, -nord, x, base, -nord);
    if (j) idx.push(j*2-2,j*2-1,j*2, j*2,j*2-1,j*2+1);
  }
  sides.setAttribute("position",new T.Float32BufferAttribute(coords,3));
  sides.setAttribute("sol",new T.Float32BufferAttribute(bords.flatMap(i=>[s.cotes[i],s.cotes[i]]),1));
  sides.setIndex(idx);
  const flanc = new T.Mesh(sides,new T.ShaderMaterial({
    uniforms:optique,
    side: T.DoubleSide,
    vertexShader: `varying float h;
      varying float d;
      attribute float sol;
      uniform float niveau;
      uniform bool littoral;
      void main(){
        vec3 v=position;
        if(littoral && gl_VertexID%2==0) v.y=max(niveau,v.y);
        h=v.y;
        d=sol-v.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(v,1.);
      }`,
    fragmentShader: `varying float h;
      varying float d;
      uniform bool littoral;
      void main(){
        vec3 col=h>0.?vec3(.52,.50,.395):vec3(.043,.216,.292);
        if(littoral) col=mix(vec3(.21,.245,.227),vec3(.025,.26,.32),smoothstep(0.,.6,-d));
        gl_FragColor=vec4(littoral?col:col+.035*fract(h/2.),1.);
      }`,
  }));
  return { surface:new T.Mesh(geometry,material), flanc, base, eau, grain };
}

export function creerScene(
  canvas: HTMLCanvasElement, s: Leve, initial: Reglages,
  select: (i: number) => void, labels: (points: Repere[], deg: number, pixels: number, inclinaison: number) => void,
) {
  const renderer = new T.WebGLRenderer({canvas, antialias: true, alpha: true});
  const scene = new T.Scene();
  const { surface, flanc, base, eau, grain } = maquette(s);
  const { largeur_m: l, longueur_m: w, nx, nz, max_zh_m: haut } = s.reference;
  const taille = Math.max(l,w);
  const camera = new T.OrthographicCamera(-1,1,1,-1,.1, 50*taille);
  const controls = new OrbitControls(camera,canvas);
  controls.maxPolarAngle = Math.PI*.476;
  controls.minZoom = .18;
  controls.maxZoom = 15;
  controls.zoomToCursor = true;
  const coupe = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({
    color: 0xff922e, depthTest:false, transparent:true,
  }));
  coupe.renderOrder = 5;
  const plot = new T.Mesh(new T.SphereGeometry(1,16,12), new T.MeshBasicMaterial({color:0xff922e,depthTest:false,transparent:true}));
  plot.renderOrder = 6;
  const groupe = new T.Group();
  groupe.add(surface,flanc,eau,coupe);
  scene.add(groupe,plot);
  let state = initial, frame = 0, plan = false;
  const ray = new T.Raycaster();
  const position = (i: number) => {
    const p = point(s,i);
    const y = state.littoral ? Math.max(state.niveau??0,p.h) : p.h;
    return new T.Vector3(p.x, y, -p.nord);
  };

  function dessiner() {
    frame = 0;
    const px = canvas.clientWidth, py = canvas.clientHeight;
    const ratio = px * camera.zoom / (camera.right-camera.left);
    plot.scale.setScalar(4.7/ratio);
    renderer.render(scene,camera);
    const nodes = state.sondes.map(i => {
      const v = groupe.localToWorld(position(i)).project(camera);
      return {i,left:(1+v.x)*px/2,top:(1-v.y)*py/2};
    });
    labels(nodes,controls.getAzimuthalAngle(),ratio,controls.getPolarAngle());
  }
  function invalidate() {
    if (!frame) frame = requestAnimationFrame(dessiner);
  }
  function projection() {
    const px = canvas.clientWidth, py = canvas.clientHeight;
    if (!px || !py) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(px,py,false);
    const height = (Math.max(haut,state.littoral?state.niveau??0:haut)-base) * state.facteur;
    const az = plan ? 0 : .49;
    const width = Math.cos(az)*l+Math.sin(az)*w;
    const depth = Math.sin(az)*l+Math.cos(az)*w;
    const half = .5*Math.max(width/(px/py), plan ? depth : depth*.63+height*.78)*1.15;
    camera.top=half; camera.bottom=-half;
    camera.right=half*px/py; camera.left=-camera.right;
    camera.updateProjectionMatrix();
    invalidate();
  }
  function cadrer(vuePlan: boolean) {
    plan = vuePlan;
    camera.zoom = 1;
    camera.position.set(...(plan ? [0, 3*taille, .0001] : [1.11*taille, 1.87*taille, 2.08*taille]) as [number,number,number]);
    controls.target.set(0,0,0);
    controls.enableRotate = !plan;
    controls.mouseButtons.LEFT = plan ? T.MOUSE.PAN : T.MOUSE.ROTATE;
    controls.update();
    projection();
  }
  function appliquer(r: Reglages) {
    const rescale = r.facteur !== state.facteur || r.littoral!==state.littoral || r.niveau!==state.niveau;
    state = r;
    groupe.scale.y = r.facteur;
    groupe.position.y = -(Math.max(haut,r.littoral?r.niveau??0:haut)+base)*.5*r.facteur;
    surface.material.uniforms.lignes.value = r.isolignes;
    surface.material.uniforms.bilan.value = r.niveau !== undefined;
    surface.material.uniforms.niveau.value = r.niveau ?? 0;
    surface.material.uniforms.littoral.value=r.littoral;
    eau.visible=r.littoral;
    const start = Math.floor(r.selection/nx)*nx;
    coupe.geometry.dispose();
    coupe.geometry = new T.BufferGeometry().setFromPoints(Array.from({length:nx},(_,i)=>position(start+i)));
    coupe.visible=r.coupe;
    plot.position.copy(groupe.localToWorld(position(r.selection)));
    if (rescale) projection();
    invalidate();
  }
  let down: {x:number;y:number}|null=null;
  function begin(e: PointerEvent) {
    down = e.button === 0 && e.isPrimary ? {x:e.clientX,y:e.clientY} : null;
  }
  function pick(e: PointerEvent) {
    const d = down;
    down = null;
    if (!d || Math.hypot(d.x-e.clientX,d.y-e.clientY)>4) return;
    const a = canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2(2*(e.clientX-a.left)/a.width-1,1-2*(e.clientY-a.top)/a.height),camera);
    const hit = ray.intersectObject(surface,false)[0];
    const v = hit ? groupe.worldToLocal(hit.point) : new T.Vector3();
    if (state.littoral && (!hit || v.y<(state.niveau??0))) {
      // La nappe est déplacée dans le shader : tester son plan dans le même
      // repère que le relief, puis rejeter les clics hors de l'emprise.
      const rayon = ray.ray.clone().applyMatrix4(groupe.matrixWorld.clone().invert());
      if (!rayon.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-(state.niveau??0)),v)
          || Math.abs(v.x)>l/2 || Math.abs(v.z)>w/2) return;
    } else if (!hit) return;
    const col = Math.round((v.x/l+.5)*(nx-1));
    const row = Math.round((.5-v.z/w)*(nz-1));
    if (col>=0 && col<nx && row>=0 && row<nz) select(row*nx+col);
  }
  const watch = new ResizeObserver(projection);
  watch.observe(canvas);
  controls.addEventListener("change",invalidate);
  canvas.addEventListener("pointerdown",begin);
  canvas.addEventListener("pointerup",pick);
  appliquer(state);
  cadrer(false);
  return {
    appliquer, cadrer,
    zoom(ratio: number) {
      camera.zoom = T.MathUtils.clamp(camera.zoom*ratio, controls.minZoom, controls.maxZoom);
      camera.updateProjectionMatrix();
      invalidate();
    },
    dispose() {
      watch.disconnect();
      canvas.removeEventListener("pointerdown",begin);
      canvas.removeEventListener("pointerup",pick);
      controls.removeEventListener("change",invalidate);
      controls.dispose();
      cancelAnimationFrame(frame);
      eau.material.dispose();
      grain.dispose();
      for (const obj of [surface,flanc,coupe,plot]) {
        obj.geometry.dispose();
        obj.material.dispose();
      }
      renderer.dispose();
    },
  };
}
