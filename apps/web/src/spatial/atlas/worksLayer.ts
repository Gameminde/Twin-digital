import * as T from "three";
import type { Slice, Works, WorkModel } from "./works.js";

function body(model: WorkModel, crest: number, selected:boolean) {
  const surface = new T.BufferGeometry();
  const positions:number[] = [], colors:number[] = [];
  const ridge = new T.Color(selected ? 0xffce73 : 0xe2dad0);
  const slope = new T.Color(selected ? 0xb48c5d : 0x889a9e);
  const wall = new T.Color(selected ? 0xd8ad80 : 0x9caaaa);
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
  const mesh = new T.Mesh(surface, new T.MeshStandardMaterial({
    side:T.DoubleSide, vertexColors:true, roughness:0.94, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1,
  }));
  mesh.add(new T.LineSegments(new T.EdgesGeometry(surface,12),new T.LineBasicMaterial({
    color:selected ? 0x492f1a : 0x243235,transparent:true,opacity:0.7,
  })));
  return mesh;
}

export function worksLayer(scene:T.Scene, draw:()=>void) {
  const bodies = new T.Group();
  const cut = new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0xffffff,depthTest:false}));
  cut.renderOrder=8;
  scene.add(bodies,cut);
  return {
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
