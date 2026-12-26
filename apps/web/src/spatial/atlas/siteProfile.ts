import type { LocalPoint } from "./atlas.js";

export interface Grid {
  width: number;
  height: number;
  nx: number;
  nz: number;
  level: (i: number) => number;
}

export type SectionPoint = { point: LocalPoint; level: number; distance: number };

function uv({ width, height, nx, nz }: Grid, [x, z]: LocalPoint) {
  return [
    Math.max(0, Math.min(nx - 1, (x / width + 0.5) * (nx - 1))),
    Math.max(0, Math.min(nz - 1, (z / height + 0.5) * (nz - 1))),
  ];
}

// Three.PlaneGeometry splits a cell on the diagonal from bottom-left to top-right.
export function meshLevel(grid: Grid, point: LocalPoint) {
  const [u, v] = uv(grid, point);
  const { nx, nz, level: h } = grid;
  const i = Math.min(nx-2, Math.floor(u)), j = Math.min(nz-2, Math.floor(v));
  const k = j*nx+i, a = u-i, b = v-j;
  return a+b <= 1 ? h(k)*(1-a-b)+h(k+1)*a+h(k+nx)*b :
    h(k+nx+1)*(a+b-1)+h(k+1)*(1-b)+h(k+nx)*(1-a);
}

// All face boundaries are integer isolines of u, v or u+v. Between them the
// section is exactly linear; fixed sampling could miss a narrow crest.
export function section(grid: Grid, axis: LocalPoint[]): SectionPoint[] | null {
  const first = axis[0];
  if (!first) return [];
  const result: SectionPoint[] = [{ point: first, distance: 0, level: meshLevel(grid, first) }];
  let distance = 0;
  for (let i = 1; i < axis.length; i++) {
    const start = axis[i-1], end = axis[i];
    const dx = end[0]-start[0], dz = end[1]-start[1];
    const length = Math.hypot(dx, dz);
    if (!length) continue;
    const [u,v] = uv(grid, start), [s,t] = uv(grid, end);
    const cuts: number[] = [];
    for (const [a,b] of [[u,s],[v,t],[u+v,s+t]]) {
      for (let k = Math.floor(Math.min(a,b))+1; k < Math.max(a,b); k++) {
        cuts.push((k-a)/(b-a));
      }
    }
    cuts.sort((a,b) => a-b);
    let previous = 0;
    for (const fraction of cuts) {
      if (fraction - previous < 1e-12 || fraction > 1 - 1e-12) continue;
      previous = fraction;
      const point: LocalPoint = [start[0]+dx*fraction, start[1]+dz*fraction];
      result.push({ point, distance:distance+fraction*length, level:meshLevel(grid, point) });
    }
    distance += length;
    result.push({ point:end, distance, level:meshLevel(grid, end) });
    if (result.length > 32000) return null;
  }
  return result;
}

export function pointAt(samples: SectionPoint[], distance: number): SectionPoint {
  let lo = 0, hi = samples.length-1;
  if (distance <= 0) return samples[lo];
  if (distance >= samples[hi].distance) return samples[hi];
  while (hi-lo > 1) {
    const mid = Math.floor((lo+hi)/2);
    if (samples[mid].distance < distance) lo = mid;
    else hi = mid;
  }
  const a = samples[lo], b = samples[hi];
  const f = (distance-a.distance)/(b.distance-a.distance);
  const blend = (x: number,y: number) => x+(y-x)*f;
  return {distance, level:blend(a.level,b.level),
    point:[blend(a.point[0],b.point[0]),blend(a.point[1],b.point[1])]};
}
