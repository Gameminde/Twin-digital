import * as T from "three";
import { workSurface } from "./studioMaterials.js";
import type { Slice, Works, WorkModel } from "./works.js";

function body(model: WorkModel, crest: number, selected:boolean) {
  const surface = new T.BufferGeometry();
  const positions:number[] = [], colors:number[] = [];
  const ridge = new T.Color(selected ? 0xffdf9d : 0xd4dadc);
  const slope = new T.Color(selected ? 0xafa89e : 0x92a6ab);
  const wall = new T.Color(selected ? 0xe2daca : 0xd0dbde);
  for (const face of model.faces) {
    const color = face.every(p => Math.abs(p[1]-crest)<1e-7) ? ridge : slope;
    // Keep normals facing up even on reversed axes.
    const [a,b,c] = face;
    const forward = (b[2]-a[2])*(c[0]-a[0]) > (b[0]-a[0])*(c[2]-a[2]);
    for (const [x,y,z] of forward ? face : [c,b,a]) {
      positions.push(x,y,z);
      colors.push(color.r,color.g,color.b);
    }
  }
  for (const face of model.parois) {
    for (const p of face) {
      positions.push(...p);
      colors.push(wall.r,wall.g,wall.b);
    }
  }
  surface.setAttribute("position", new T.Float32BufferAttribute(positions,3));
  surface.setAttribute("color", new T.Float32BufferAttribute(colors,3));
  surface.computeVertexNormals();
  const mesh = new T.Mesh(surface, workSurface());
  mesh.add(new T.LineSegments(new T.EdgesGeometry(surface,12),new T.LineBasicMaterial({
    color:selected ? 0xffcb63 : 0xa5b6bd,transparent:true,opacity:0.7,
  })));
  return mesh;
}

function blocks(row:WorkModel["controles"][number], active:boolean) {
  const {nx,nz,dx_m:dx,dz_m:dz,echantillons}=row;
  const mesh=new T.InstancedMesh(
    new T.BoxGeometry(1,1,1),
    new T.MeshStandardMaterial({color:active ? 0x55dccd : 0x86adce,roughness:0.9}),
    echantillons.length,
  );
  const transform=new T.Matrix4();
  echantillons.forEach(([k,bed,h],index)=>{
    const i=k%nx, j=Math.floor(k/nx);
    // Border nodes represent half a cell along each exterior edge.
    const x0=Math.max(0,i-0.5), x1=Math.min(nx-1,i+0.5);
    const z0=Math.max(0,j-0.5), z1=Math.min(nz-1,j+0.5);
    transform.makeScale((x1-x0)*dx,h,(z1-z0)*dz);
    transform.setPosition((x0+x1-nx+1)*dx/2,bed+h/2,(z0+z1-nz+1)*dz/2);
    mesh.setMatrixAt(index,transform);
  });
  return mesh;
}

export function worksLayer(scene:T.Scene, draw:()=>void) {
  const bodies = new T.Group();
  const sampling = new T.Group();
  const cut = new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0xffffff,depthTest:false}));
  cut.renderOrder=8;
  scene.add(bodies,cut,sampling);
  return {
    hit(ray:T.Raycaster) {
      const first=ray.intersectObjects(bodies.children,false)[0];
      return first ? bodies.children.indexOf(first.object) : -1;
    },
    resolution(models: WorkModel[] | undefined, selected:number, nx:number | null) {
      for (const obj of sampling.children) {
        if (obj instanceof T.InstancedMesh) {
          obj.dispose();
          obj.geometry.dispose();
          obj.material.dispose();
        }
      }
      sampling.clear();
      const rows=models?.map(m=>m.controles?.find(r=>r.nx===nx));
      const show=!!rows?.length && rows.every(row=>row?.echantillons);
      bodies.children.forEach((mesh,i)=>{
        if (!(mesh instanceof T.Mesh)) return;
        mesh.material.visible=!show;
        const edges=mesh.children[0];
        if (edges instanceof T.LineSegments) {
          edges.material.depthTest=!show;
          edges.material.opacity=show ? 1 : 0.7;
          edges.renderOrder=show ? 7 : 0;
        }
        const row=rows?.[i];
        if (show && row?.echantillons.length) sampling.add(blocks(row,i===selected));
      });
      draw();
    },
    replace(project:Works | undefined, models:WorkModel[] | undefined, selected:number) {
      bodies.traverse(obj=>{
        if (obj instanceof T.Mesh || obj instanceof T.Line) {
          obj.geometry.dispose();
          obj.material.dispose();
        }
      });
      bodies.clear();
      if (project && models) {
        models.forEach((model,i)=>bodies.add(body(model,project.ouvrages[i].crete_zh_m,i===selected)));
      }
      draw();
    },
    bounds(index:number) {
      const mesh = bodies.children[index];
      return mesh ? new T.Box3().setFromObject(mesh) : null;
    },
    slice(segments:Slice) {
      const vertices = segments.flatMap(([a,b])=>[new T.Vector3(...a.xyz),new T.Vector3(...b.xyz)]);
      cut.geometry.dispose();
      cut.geometry = new T.BufferGeometry().setFromPoints(vertices);
      draw();
    },
  };
}
