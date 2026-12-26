import { expect, it } from "vitest";
import { sliceMetrics, transverse, type Work, type WorkModel, type Vertex } from "./works.js";

it("coupe les faces et préserve les deux pieds, même à la jonction d'une maille", () => {
  const work: Work = {
    nom:"A", axe:[[-50,0],[50,0]], crete_zh_m:2, largeur_m:6, gauche_h_v:1, droite_h_v:2,
    debut_arrondi:false, fin_arrondie:false, materiau:"test", porosite:0.4, masse_volumique_kg_m3:2500,
  };
  const model:WorkModel = {
    controles:[],
    longueur_m:100, emprise_m2:3600, volume_m3:21000, volume_solide_m3:12600,
    masse_t:31500, faces:[], parois:[], troncons:[[0,12]],
  };
  const row = (x:number):Vertex[]=>[[x,-8,-13,-8],[x,2,-3,-8],[x,2,3,-8],[x,-8,23,-8]];
  for (const i of [-50,0]) {
    const a=row(i), b=row(i+50);
    for (let j=0;j<3;j++) model.faces.push([a[j],a[j+1],b[j]],[b[j],a[j+1],b[j+1]]);
  }
  for (const f of [0.01,0.4,0.5,0.99]) {
    const section=transverse(model,work,0,f);
    expect(section[0][0].x).toBeCloseTo(-13);
    expect(section.at(-1)![1].x).toBeCloseTo(23);
    const { area,width } = sliceMetrics(section);
    expect(area).toBeCloseTo(210);
    expect(width).toBeCloseTo(36);
  }
  expect(transverse(model,work,1,0.5)).toEqual([]);
});
