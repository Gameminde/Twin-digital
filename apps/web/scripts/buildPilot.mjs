// Manual build. Run buildAtlas.mjs first for the local OpenFreeMap / Mapzen cache.
import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import { fromUrl } from "geotiff";
import proj4 from "proj4";
import clipping from "polygon-clipping";
import { PNG } from "pngjs";
import { readFile, writeFile } from "node:fs/promises";

const manifest = JSON.parse(await readFile(new URL("../src/spatial/atlas/catalog.json", import.meta.url)));
const sheet = manifest.sheets.find(s => s.id === "port");
const { x, y, cols, rows, z } = sheet;
const tile = (name, i, j) => readFile(new URL("../../../.temp/atlas/" +
  [name, z, x + i, y + j].join("-"), import.meta.url));
const lon = u => (x + cols * u) * 360 / 2 ** z - 180;
const lat = v => Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + rows * v) / 2 ** z))) * 180 / Math.PI;
const bounds = [lon(0), lat(1), lon(1), lat(0)];
const box = [[[lon(0), lat(1)], [lon(1), lat(1)], [lon(1), lat(0)], [lon(0), lat(0)], [lon(0), lat(1)]]];
const round = value => Number(value.toFixed(7));
const objects = [];
const shoreline = [];
const sea = [];
const piers = [];
const size = 256;
const heights = [];
const relief = Array.from({length: rows * size}, () => new Float32Array(cols * size));
for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
  const png = PNG.sync.read(await tile("terrarium", i, j));
  if (png.width !== size || png.height !== size) throw Error("Unexpected relief tile");
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
    const p = (r * size + c) * 4;
    relief[j * size + r][i * size + c] = png.data[p] * 256 + png.data[p + 1] + png.data[p + 2] / 256 - 32768;
  }
  const { layers } = new VectorTile(new Pbf(await tile(manifest.edition, i, j)));
  for (const name of ["water", "building", "transportation"]) {
    const layer = layers[name];
    if (!layer) continue;
    for (let k = 0; k < layer.length; k++) {
      const ft = layer.feature(k);
      if (ft.type !== 3 || (name === "water" && ft.properties.class !== "ocean") ||
          (name === "transportation" && ft.properties.class !== "pier")) continue;
      const g = ft.toGeoJSON(x + i, y + j, z).geometry;
      for (const polygon of g.type === "Polygon" ? [g.coordinates] : g.coordinates) {
        if (name === "water") sea.push(polygon);
        else if (name === "transportation") piers.push(polygon);
        else {
          // OpenMapTiles groups buildings by rendering attributes; keep separate footprints.
          const ring = polygon[0];
          const [cx, cy] = [0, 1].map(a => ring.reduce((s,p) => s + p[a], 0) / ring.length);
          if (cx >= lon(i / cols) && cx < lon((i + 1) / cols) && cy <= lat(j / rows) && cy > lat((j + 1) / rows)) {
            objects.push({ kind: "building", height: ft.properties.render_height, rings: polygon });
          }
        }
      }
    }
  }
}
for (const rings of clipping.intersection(box, clipping.union(...piers))) {
  objects.push({ kind: "pier", rings });
}
const ocean = clipping.intersection(box, clipping.union(...sea));
for (const polygon of ocean) for (const ring of polygon) {
  let line = [];
  for (let k = 1; k < ring.length; k++) {
    const a = ring[k - 1], b = ring[k];
    const edge = bounds.some((v, n) => a[n % 2] === v && b[n % 2] === v);
    if (edge) {
      if (line.length) shoreline.push(line);
      line = [];
    } else {
      if (!line.length) line.push(a);
      line.push(b);
    }
  }
  if (line.length) shoreline.push(line);
}
for (const line of shoreline) objects.push({ kind: "coast", rings: [line] });
// Context relief only, resampled to ~30 m, not a bathymetric or vertical reference.
const n = 128;
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
  heights.push(Math.round(relief[Math.floor((j + 0.5) * rows * size / n)][Math.floor((i + 0.5) * cols * size / n)]));
}
const satellite = "S2A_31SGA_20250626_0_L2A";
const source = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/31/S/GA/2025/6/" + satellite + "/TCI.tif";
const tif = await fromUrl(source, { maxRanges: 0 });
const im = await tif.getImage();
if (im.getGeoKeys().ProjectedCSTypeGeoKey !== 32631) throw Error("Unexpected satellite CRS");
const proj = proj4("EPSG:4326", "+proj=utm +zone=31 +datum=WGS84 +units=m +no_defs");
const [ox, oy] = im.getOrigin();
const [dx, dy] = im.getResolution();
const pixel = p => {
  const [e, d] = proj.forward(p);
  return [Math.floor((e - ox) / dx), Math.floor((d - oy) / dy)];
};
const corners = box[0].map(pixel);
const [left, top] = [0, 1].map(a => Math.min(...corners.map(p => p[a])) - 1);
const [right, bottom] = [0, 1].map(a => Math.max(...corners.map(p => p[a])) + 2);
const rgb = await im.readRGB({window: [left, top, right, bottom], interleave: true});
const image = new PNG({width: 800, height: 800});
for (let j = 0; j < image.height; j++) for (let i = 0; i < image.width; i++) {
  const [u,v] = pixel([lon((i + 0.5) / image.width), lat((j + 0.5) / image.height)]);
  const p = ((v - top) * (right - left) + u - left) * 3;
  if (p < 0 || p >= rgb.length || !rgb[p] && !rgb[p+1] && !rgb[p+2]) throw Error("Satellite coverage gap");
  const idx = 4 * (j * image.width + i);
  for (let k = 0; k < 3; k++) image.data[idx + k] = rgb[p+k];
  image.data[idx+3] = 255;
}
await writeFile(new URL("../public/atlas/djendjen-s2.png", import.meta.url), PNG.sync.write(image));
const data = { bounds, edition: manifest.edition, satellite, n, heights, objects };
await writeFile(new URL("../../../crates/engine/src/djendjen.json", import.meta.url),
  JSON.stringify(data, (key, val) => typeof val === "number" && key !== "bounds" ? round(val) : val) + "\n");
console.log(bounds, objects.length, shoreline.length, Math.min(...heights), Math.max(...heights));
