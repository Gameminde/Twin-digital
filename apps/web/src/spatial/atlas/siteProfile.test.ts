import { describe, expect, it } from "vitest";
import { meshLevel, pointAt, section } from "./siteProfile.js";

describe("Coupe sur les faces affichées", () => {
  const grid = { nx:2,nz:2,width:100,height:40,level:(i:number) => [-6,-2,-2,-6][i] };
  it("conserve le sommet intérieur même si les deux extrémités sont au même niveau", () => {
    const s = section(grid,[[-50,-20],[50,20]])!;
    expect(s.map(p=>p.level)).toEqual([-6,-2,-6]);
    expect(s[1].point).toEqual([0,0]);
    expect(s[1].distance).toBeCloseTo(Math.hypot(50,20),10);
    expect(pointAt(s,s[1].distance/2).level).toBeCloseTo(-4,10);
    expect(meshLevel(grid,[25,10])).toBeCloseTo(-4,10);
  });
  it("traite un axe inversé, un pli, les bords et les intersections simultanées", () => {
    const s = section({ ...grid,nx:3,nz:3,level:i=>i },[[50,-20],[-50,20],[-50,-20]])!;
    expect(s.map(p=>p.level)).toEqual([2,4,6,3,0]);
    expect(s.at(-1)!.distance).toBeCloseTo(Math.hypot(100,40)+40,10);
    expect(pointAt(s,-1)).toEqual(s[0]);
    expect(pointAt(s,1000)).toEqual(s.at(-1));
  });
  it("n'invente ni coupe ni cote sur un trajet vide", () => {
    expect(section(grid,[])).toEqual([]);
    expect(section(grid,[[0,0],[0,0]])).toHaveLength(1);
  });
});
