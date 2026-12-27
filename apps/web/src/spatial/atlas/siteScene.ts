import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ApercuTerrainDto } from "@sbg-ops/types";
import type { LocalPoint, SiteContext, SiteFeature } from "./atlas.js";
import { meshLevel, type SectionPoint } from "./siteProfile.js";
import { worksLayer } from "./worksLayer.js";
import { draftingBed, referencePlane } from "./studioMaterials.js";

export type Tool = "select" | "draw" | "reshape";
export type CameraView = "plan" | "perspective";
export type Inspection = { id: number | null; point: LocalPoint; level: number };

export function siteScene(
  host: HTMLElement, site: SiteContext, terrain: ApercuTerrainDto | undefined,
  inspect: (value: Inspection | null) => void, add: (p: LocalPoint) => void, fail: () => void,
  flat=false,
  example=false,
  selectWork?:(index:number)=>void,
  moveVertex?:(index:number,point:LocalPoint)=>void,
) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: false });
  const canvas = renderer.domElement;
  host.appendChild(canvas);
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio));
  const scene = new T.Scene();
  const perspective = new T.PerspectiveCamera(36, 1, 0.5, 60000);
  const plan = new T.OrthographicCamera(-1,1,1,-1,0.1,60000);
  let camera: T.PerspectiveCamera | T.OrthographicCamera = perspective;
  const controls = new OrbitControls(camera, canvas);
  controls.maxPolarAngle = Math.PI * 0.472;
  controls.enableDamping = false;
  controls.zoomToCursor = true;
  const { width, height } = site.frame;
  const span = Math.max(width, height);
  controls.minDistance = Math.max(5, span / 80);
  controls.maxDistance = span * 5;
  let disposed = false;
  let request = 0;
  const tags:{node:HTMLSpanElement;position:T.Vector3}[]=[];
  const readout=document.createElement("span");
  readout.className="axis-readout";
  readout.hidden=true;
  host.appendChild(readout);
  function placeTags(){
    const placed:{x:number;y:number}[]=[];
    for(const tag of tags) {
      const p=tag.position.clone().project(camera);
      const x=(p.x+1)*host.clientWidth/2,y=(1-p.y)*host.clientHeight/2;
      const occluded=placed.some(q=>Math.abs(x-q.x)<96 && Math.abs(y-q.y)<34);
      tag.node.hidden=occluded || Math.abs(p.z)>1 || x<110 || x>host.clientWidth-60 || y<140 || y>host.clientHeight-64;
      if(!tag.node.hidden){
        placed.push({x,y});
        tag.node.style.transform="translate("+x+"px,"+y+"px) translate(-50%,-100%)";
      }
    }
  }
  function draw() {
    if (request || disposed) return;
    request = requestAnimationFrame(() => {
      request = 0;
      renderer.render(scene, camera);
      placeTags();
    });
  }
  controls.addEventListener("change", draw);
  const texture = terrain || example ? null : new T.TextureLoader().load("/atlas/djendjen-s2.png", draw, undefined, () => {
    if (!disposed) fail();
  });
  if (texture) {
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  }
  scene.add(new T.HemisphereLight(0xf4ffff, 0x768990, 1.7));
  const sun = new T.DirectionalLight(0xfff3da, 2.0);
  sun.position.set(-0.8,1,0.55);
  scene.add(sun);
  const nx = terrain ? terrain.reference.nx : site.grid;
  const nz = terrain ? terrain.reference.nz : site.grid;
  const ground = new T.PlaneGeometry(width, height, nx-1, nz-1);
  ground.rotateX(-Math.PI / 2);
  const colors = new T.BufferAttribute(new Float32Array(nx*nz*3), 3);
  const depths = new T.Color();
  const low = terrain ? terrain.reference.min_zh_m : 0;
  const high = terrain ? terrain.reference.max_zh_m : 0;
  for (let i = 0; i < nx*nz; i++) {
    if (terrain) {
      const h = terrain.cotes_zh_m[i];
      ground.attributes.position.setY(i,h);
      const t = high === low ? 0.5 : (h-low)/(high-low);
      if (low===high) depths.setHex(0x275563);
      else depths.setHSL(0.62-t*0.49, 0.5, 0.27+t*0.38, T.SRGBColorSpace);
      colors.setXYZ(i,depths.r,depths.g,depths.b);
    } else {
      const [u,v,h] = site.surface[i];
      ground.attributes.position.setY(i,flat ? 0 : h);
      ground.attributes.uv.setXY(i,u,1-v);
    }
  }
  ground.setAttribute("color", colors);
  ground.computeVertexNormals();
  const step=span<=500 ? 10 : span<=1600 ? 50 : 100;
  const datum=referencePlane(width,height,step);
  datum.visible=false;
  scene.add(datum);
  const base = new T.Mesh(ground, example ? draftingBed(step) : terrain ? new T.MeshBasicMaterial({vertexColors:true, side:T.DoubleSide}) :
    new T.MeshBasicMaterial({map:texture, color:0xe0ebee, side:T.DoubleSide}));
  scene.add(base);
  const grid = {width,height,nx,nz,level:(i: number) => ground.attributes.position.getY(i)};
  function elevation(point: LocalPoint) {
    return flat ? base.position.y : meshLevel(grid,point);
  }
  const coast = new T.BufferGeometry();
  const segments: T.Vector3[] = [];
  const toVector = (p: LocalPoint) => new T.Vector3(p[0], elevation(p)+0.8, p[1]);
  const objects: T.Object3D[] = [];
  const pickIds = new Map<T.Object3D, number[]>();
  const boundary = new T.LineLoop(new T.BufferGeometry().setFromPoints([
    ...Array.from({length:nx-1},(_,i)=>i),
    ...Array.from({length:nz-1},(_,i)=>nx-1+nx*i),
    ...Array.from({length:nx-1},(_,i)=>nx*nz-1-i),
    ...Array.from({length:nz-1},(_,i)=>nx*(nz-1-i)),
  ].map(i => new T.Vector3().fromBufferAttribute(ground.attributes.position,i))),
  new T.LineBasicMaterial({color:0x92a6b1,transparent:true,opacity:0.8,depthTest:false}));
  scene.add(boundary);
  function outlines(kind: SiteFeature["kind"], color: number) {
    const geometries: T.BufferGeometry[] = [];
    const ids: number[] = [];
    site.objects.forEach((feature, id) => {
      if (feature.kind !== kind) return;
      const paths = feature.rings.map(r => r.map(([x,z]) => new T.Vector2(x,-z)));
      const shape = new T.Shape(paths[0]);
      shape.holes = paths.slice(1).map(path => new T.Path(path));
      const g = feature.height === null
        ? new T.ShapeGeometry(shape).toNonIndexed()
        : new T.ExtrudeGeometry(shape, {depth:feature.height, bevelEnabled:false});
      g.rotateX(-Math.PI/2);
      const pos = g.attributes.position;
      for (let k=0; k<pos.count; k++) pos.setY(k,pos.getY(k)+elevation([pos.getX(k),pos.getZ(k)]));
      g.computeVertexNormals();
      geometries.push(g);
      for (let k=0; k<pos.count; k+=3) ids.push(id);
    });
    if (!geometries.length) return;
    const mesh = new T.Mesh(mergeGeometries(geometries), new T.MeshStandardMaterial({
      color, roughness:1, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1,
    }));
    const edges = new T.LineSegments(new T.EdgesGeometry(mesh.geometry,30),
      new T.LineBasicMaterial({color:0x263e48,opacity:0.55,transparent:true}));
    mesh.add(edges);
    geometries.forEach(g => g.dispose());
    scene.add(mesh);
    objects.push(mesh);
    pickIds.set(mesh, ids);
  }
  const lineId = site.objects.findIndex(obj => obj.kind === "coast");
  if (lineId >= 0) {
    for (const [a,b] of site.objects[lineId].rings) segments.push(toVector(a),toVector(b));
  }
  const line = new T.LineSegments(coast.setFromPoints(segments), new T.LineBasicMaterial({color:0x67ffe0,depthTest:false}));
  line.renderOrder = 1;
  scene.add(line);
  objects.push(line);
  if (!example && !terrain && !flat) {
    outlines("building",0xdbedee);
    outlines("pier",0xffa453);
  }
  const outline = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({color:0xffdf58,depthTest:false}));
  const axis = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({color:0xffc936,depthTest:false}));
  const handles = new T.Points(new T.BufferGeometry(),new T.PointsMaterial({color:0xffdf66,size:8,sizeAttenuation:false,depthTest:false}));
  const marker = new T.Points(new T.BufferGeometry().setFromPoints([new T.Vector3()]),
    new T.PointsMaterial({color:0xffffff,size:11,sizeAttenuation:false,depthTest:false}));
  marker.visible = false;
  marker.renderOrder = 5;
  const station = new T.Points(new T.BufferGeometry().setFromPoints([new T.Vector3()]),
    new T.PointsMaterial({color:0xff5575,size:14,sizeAttenuation:false,depthTest:false}));
  station.renderOrder = 6;
  station.visible = false;
  scene.add(station);
  outline.renderOrder = 2;
  axis.renderOrder = 3;
  handles.renderOrder = 4;
  scene.add(outline, axis, handles, marker);
  let tool: Tool = "select";
  let last:LocalPoint|undefined;
  const previewBuffer=new T.BufferGeometry().setFromPoints([new T.Vector3(),new T.Vector3()]);
  previewBuffer.setAttribute("lineDistance",new T.Float32BufferAttribute([0,0],1));
  const previewLine=new T.Line(previewBuffer,new T.LineDashedMaterial({
    color:0xffef9c,dashSize:span/120,gapSize:span/240,depthTest:false,
  }));
  previewLine.frustumCulled=false;
  previewLine.renderOrder=12;
  scene.add(previewLine);
  const ray = new T.Raycaster();
  const start = new T.Vector2();
  const knots=new T.Points(new T.BufferGeometry(),new T.PointsMaterial({color:0xfbff4d,size:13,sizeAttenuation:false,depthTest:false}));
  const spine=new T.Line(knots.geometry,new T.LineDashedMaterial({color:0x232b28,dashSize:2,gapSize:1,depthTest:false}));
  knots.renderOrder=10;
  spine.renderOrder=9;
  scene.add(knots,spine);
  let drag=-1;
  let level=0;
  let original:LocalPoint[]=[];
  const projectRay = (e:PointerEvent) => {
    const r=canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2((e.clientX-r.left)*2/r.width-1,1-(e.clientY-r.top)*2/r.height),camera);
  };
  const vertices = (points:LocalPoint[]) => {
    knots.geometry.dispose();
    knots.geometry=new T.BufferGeometry().setFromPoints(points.map(([x,z])=>new T.Vector3(x,level,z)));
    spine.geometry=knots.geometry;
    if(points.length) spine.computeLineDistances();
    draw();
  };
  const grab = (e:PointerEvent) => {
    if (tool!=="reshape" || e.button!==0) return;
    const rect=canvas.getBoundingClientRect();
    let best=16;
    original.forEach(([x,z],i)=>{
      const p=new T.Vector3(x,level,z).project(camera);
      const dist=Math.hypot((p.x+1)*rect.width/2-e.clientX+rect.left,(1-p.y)*rect.height/2-e.clientY+rect.top);
      if (dist<best) {best=dist;drag=i;}
    });
    if (drag<0) return;
    controls.enabled=false;
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor="grabbing";
    e.stopImmediatePropagation();
  };
  const dragPosition = (e:PointerEvent):LocalPoint|null=>{
    projectRay(e);
    const p=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-level),new T.Vector3());
    return p && Math.abs(p.x)<=width/2 && Math.abs(p.z)<=height/2 ? [p.x,p.z] : null;
  };
  const moving=(e:PointerEvent)=>{
    if(tool==="draw"){
      projectRay(e);
      const hit=ray.intersectObject(base)[0];
      readout.hidden=!hit;
      previewLine.visible=!!hit && !!last;
      if(hit){
        const {x,z}=hit.point;
        const distance=last?Math.hypot(x-last[0],z-last[1]):null;
        readout.textContent="X "+x.toFixed(1)+" · Z "+z.toFixed(1)+(distance!==null?" · "+distance.toFixed(1)+" m":" m");
        readout.style.left=Math.max(6,Math.min(host.clientWidth-245,e.offsetX+15))+"px";
        readout.style.top=Math.max(6,e.offsetY-33)+"px";
        if(last && distance!==null){
          const attr=previewBuffer.attributes;
          attr.position.setXYZ(0,last[0],elevation(last),last[1]);
          attr.position.setXYZ(1,x,hit.point.y,z);
          attr.position.needsUpdate=true;
          attr.lineDistance.setX(1,distance);
          attr.lineDistance.needsUpdate=true;
        }
      }
      draw();
      return;
    }
    if(drag<0) return;
    const p=dragPosition(e);
    if(p) vertices(original.map((v,i)=>i===drag?p:v));
  };
  const drop=(e:PointerEvent)=>{
    if(drag<0) return;
    const i=drag;
    drag=-1;
    controls.enabled=true;
    canvas.style.cursor="grab";
    if(canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    e.stopImmediatePropagation();
    const p=e.type==="pointerup" ? dragPosition(e) : null;
    vertices(original);
    if(p && Math.hypot(p[0]-original[i][0],p[1]-original[i][1])>0.01) moveVertex?.(i,p);
  };
  canvas.addEventListener("pointerdown",grab,true);
  const clearHover=()=>{readout.hidden=true;previewLine.visible=false;draw();};
  canvas.addEventListener("pointerleave",clearHover);
  canvas.addEventListener("pointermove",moving);
  canvas.addEventListener("pointerup",drop,true);
  canvas.addEventListener("pointercancel",drop,true);
  function down(e: PointerEvent) { start.set(e.clientX,e.clientY); }
  function up(e: PointerEvent) {
    if (e.button !== 0 || start.distanceTo(new T.Vector2(e.clientX,e.clientY))>4) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2((e.clientX-r.left)*2/r.width-1,1-(e.clientY-r.top)*2/r.height), camera);
    if (tool==="select" && selectWork) {
      const work=works.hit(ray);
      if (work>=0) { selectWork(work);return; }
    }
    const surface = ray.intersectObject(base)[0];
    if (!surface) { inspect(null); return; }
    const point: LocalPoint = [surface.point.x,surface.point.z];
    if (tool === "draw") { add(point); return; }
    ray.params.Line.threshold = (camera===plan ? (plan.top-plan.bottom)/plan.zoom : controls.getDistance())*3/r.height;
    const hit = ray.intersectObjects(objects.filter(obj => obj.visible),false)[0];
    const id = !hit ? null : hit.object === line ? lineId :
      hit.faceIndex == null ? null : pickIds.get(hit.object)?.[hit.faceIndex] ?? null;
    inspect({id,point,level:surface.point.y});
  }
  function lost(e: Event) { e.preventDefault(); fail(); }
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("pointerdown",down);
  canvas.addEventListener("pointerup",up);
  let view: CameraView = "perspective";
  function fit(next: CameraView) {
    view = next;
    const aspect=perspective.aspect;
    const extent=Math.max(height,width/aspect);
    const distance = extent / (2*Math.tan(Math.PI/10));
    camera=next==="plan" ? plan : perspective;
    controls.object=camera;
    controls.enableRotate=camera===perspective;
    plan.top=extent*0.605;
    plan.bottom=-plan.top;
    plan.right=plan.top*aspect;
    plan.left=-plan.right;
    plan.zoom=1;
    plan.updateProjectionMatrix();
    controls.target.set(0, terrain ? (low+high)/2 : elevation([0,0]),0);
    const direction = next === "plan" ? new T.Vector3(0,1,0.00001) : new T.Vector3(0.13,0.77,0.76);
    camera.position.copy(controls.target).addScaledVector(direction.normalize(), next==="plan" ? Math.max(600,distance) : distance*1.29);
    controls.update();
    draw();
  }
  const resize = () => {
    const {clientWidth:w,clientHeight:h} = host;
    if (!w || !h) return;
    const initial=!plan.top || plan.top===1;
    renderer.setSize(w,h);
    perspective.aspect = w/h;
    perspective.updateProjectionMatrix();
    if (initial) fit(view);
    else {
      plan.right=plan.top*perspective.aspect;
      plan.left=-plan.right;
      plan.updateProjectionMatrix();
      draw();
    }
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  const works = worksLayer(scene, draw);
  return {
    fit,
    works,
    setBed(zh:number) {
      if(!flat) return;
      // Translate the horizontal meshes together. Raycasts return world coordinates.
      const delta=zh-base.position.y;
      base.position.y=boundary.position.y=line.position.y=zh;
      controls.target.y+=delta;
      camera.position.y+=delta;
      draw();
    },
    dimensions(points:LocalPoint[],y:number) {
      for(const tag of tags) tag.node.remove();
      tags.length=0;
      for(let i=1;i<points.length && tags.length<12;i++){
        const [x,z]=points[i-1], [u,v]=points[i];
        const node=document.createElement("span");
        node.className="length-tag";
        node.textContent=Math.hypot(x-u,z-v).toLocaleString("fr-FR",{maximumFractionDigits:2})+" m";
        host.appendChild(node);
        tags.push({node,position:new T.Vector3((x+u)/2,y,(z+v)/2)});
      }
      draw();
    },
    reference(visible:boolean, zh:number) {
      datum.visible=visible;
      datum.position.y=zh;
      draw();
    },
    handles(points:LocalPoint[],y:number) {
      level=y;
      original=points;
      vertices(points);
    },
    zoom(factor:number) {
      if(camera===plan) {
        plan.zoom=T.MathUtils.clamp(plan.zoom*factor,0.4,5000);
        plan.updateProjectionMatrix();
      } else camera.position.sub(controls.target).divideScalar(factor).add(controls.target);
      controls.update();
      draw();
    },
    focusWork(index:number) {
      const box = works.bounds(index);
      if (!box || box.isEmpty()) return;
      const sphere=box.getBoundingSphere(new T.Sphere());
      const angle=Math.atan(Math.tan(Math.PI/10)*Math.min(1,perspective.aspect));
      const distance=Math.max(controls.minDistance,1.08*sphere.radius/Math.sin(angle));
      controls.target.copy(sphere.center);
      const direction=view==="plan" ? new T.Vector3(0,1,0.00001) : new T.Vector3(-0.42,0.72,0.92);
      if (camera===plan) {
        plan.zoom=Math.min(plan.right,plan.top)/(sphere.radius*1.12);
        plan.updateProjectionMatrix();
      }
      camera.position.copy(controls.target).addScaledVector(direction.normalize(),camera===plan ? Math.max(600,distance) : distance);
      controls.update();
      draw();
    },
    locate(p: LocalPoint | null) {
      station.visible = p !== null;
      if (p) station.position.set(p[0],elevation(p),p[1]);
      draw();
    },
    mark(p: SectionPoint | null) {
      marker.visible = p !== null;
      if (p) marker.position.set(p.point[0],p.level,p.point[1]);
      draw();
    },
    update(next: Tool, points: LocalPoint[], selectedPoint: Inspection | null, coastOn: boolean, builtOn: boolean,
      samples: SectionPoint[] | null) {
      tool = next;
      last=points.at(-1);
      clearHover();
      canvas.style.cursor = next === "draw" ? "crosshair" : "grab";
      for (const obj of objects) obj.visible = !example && (obj === line ? coastOn : builtOn);
      axis.geometry.dispose();
      handles.geometry.dispose();
      axis.geometry = new T.BufferGeometry().setFromPoints((samples ?? []).map(p => new T.Vector3(p.point[0],p.level,p.point[1])));
      handles.geometry = new T.BufferGeometry().setFromPoints(points.map(p => new T.Vector3(p[0],elevation(p),p[1])));
      const selected: T.Vector3[] = [];
      const id = selectedPoint?.id;
      if (selectedPoint) {
        const [x,z] = selectedPoint.point;
        const r = (camera===plan ? (plan.top-plan.bottom)/plan.zoom : controls.getDistance())*0.006;
        selected.push(toVector([x-r,z]),toVector([x+r,z]),toVector([x,z-r]),toVector([x,z+r]));
      }
      if (id != null) {
        for (const path of site.objects[id].rings) {
          for (let i=1; i<path.length; i++) selected.push(toVector(path[i-1]),toVector(path[i]));
        }
      }
      outline.geometry.dispose();
      outline.geometry = new T.BufferGeometry().setFromPoints(selected);
      draw();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(request);
      observer.disconnect();
      controls.dispose();
      for(const tag of tags) tag.node.remove();
      readout.remove();
      canvas.removeEventListener("pointerleave",clearHover);
      canvas.removeEventListener("pointerdown",grab,true);
      canvas.removeEventListener("pointermove",moving);
      canvas.removeEventListener("pointerup",drop,true);
      canvas.removeEventListener("pointercancel",drop,true);
      canvas.removeEventListener("pointerdown",down);
      canvas.removeEventListener("pointerup",up);
      canvas.removeEventListener("webglcontextlost",lost);
      scene.traverse(obj => {
        if (obj instanceof T.InstancedMesh) obj.dispose();
        if (obj instanceof T.Mesh || obj instanceof T.Line || obj instanceof T.Points) {
          obj.geometry.dispose();
          obj.material.dispose();
        }
      });
      texture?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
