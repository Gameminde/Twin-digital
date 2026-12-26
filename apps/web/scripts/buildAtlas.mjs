// Manual, one-area offline build, never run at app startup. See docs/ATLAS.md.
import { createCanvas } from "@napi-rs/canvas";
import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import { PNG } from "pngjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const output = fileURLToPath(new URL("../public/atlas/", import.meta.url));
const cache = fileURLToPath(new URL("../../../.temp/atlas/", import.meta.url));
const catalog = JSON.parse(await readFile(new URL("../../../data/houle/sites_v2_joint.json", import.meta.url)));
const plan = [
  // id, zoom, west tile, north tile, columns, rows
  ["littoral", 8, 125, 98, 11, 5],
  ["arzew", 12, 2042, 1608, 5, 4],
  ["benihaoua", 12, 2064, 1599, 7, 4],
  ["bouismail", 12, 2076, 1597, 5, 4],
  ["alger", 12, 2081, 1596, 5, 4],
  ["djendjen", 12, 2111, 1595, 6, 4],
  ["port", 14, 8458, 6385, 4, 4],
];
const agent = "LEMStudio-Atlas/0.1 (github.com/Gameminde/Twin-digital)";
const edition = "20261220_080001_pt";
let transferred = 0;

async function tile(z, x, y, relief) {
  const name = relief ? "terrarium" : edition;
  const path = join(cache, [name, z, x, y].join("-"));
  try { return await readFile(path); } catch (e) { if (e.code !== "ENOENT") throw e; }
  const key = [z, x, y].join("/");
  const url = relief ? "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/" + key + ".png"
    : "https://tiles.openfreemap.org/planet/" + edition + "/" + key + ".pbf";
  const response = await fetch(url, { headers: { "User-Agent": agent }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error(url + ": " + response.status);
  const data = Buffer.from(await response.arrayBuffer());
  if (!relief) {
    transferred += Number(response.headers.get("content-length") || data.length);
    if (transferred > 49_000_000) throw Error("Offline vector budget exceeded");
  }
  await writeFile(path, data);
  return data;
}

// Land hillshade only. Water comes from polygons, never a zero-height threshold.
function shade(ctx, png, size) {
  const { data, width: w, height: h } = PNG.sync.read(png);
  const dem = createCanvas(w, h);
  const dc = dem.getContext("2d");
  const img = dc.createImageData(w, h);
  const H = (x,y) => {
    const i = 4 * (Math.min(h-1,Math.max(0,y))*w + Math.min(w-1,Math.max(0,x)));
    return Math.max(0, data[i]*256 + data[i+1] + data[i+2]/256 - 32768);
  };
  for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
    const i=(y*w+x)*4;
    const f=Math.min(1,Math.sqrt(H(x,y)/1200));
    const slope=H(x+1,y)-H(x-1,y)+H(x,y+1)-H(x,y-1);
    const light=40*Math.tanh(slope/(size===384 ? 115 : 18));
    img.data[i]=112+f*88+light;
    img.data[i+1]=141+f*39+light;
    img.data[i+2]=108+f*22+light;
    img.data[i+3]=255;
  }
  dc.putImageData(img,0,0);
  ctx.drawImage(dem,0,0,size,size);
}

function paint(ctx, layers, size, zoom) {
  function layer(id, style) {
    const l = layers[id];
    if (!l) return;
    for (let i=0; i<l.length; i++) {
      const feature=l.feature(i);
      const brush=style(feature.properties.class, feature.type);
      if (!brush) continue;
      const [fill,stroke,weight]=brush;
      const k=size/feature.extent;
      ctx.beginPath();
      for (const line of feature.loadGeometry()) {
        line.forEach((point,j) => j ? ctx.lineTo(point.x*k, point.y*k) : ctx.moveTo(point.x*k, point.y*k));
        if (feature.type===3) ctx.closePath();
      }
      if (fill) { ctx.fillStyle=fill;ctx.fill("evenodd"); }
      if (stroke) { ctx.lineWidth=weight;ctx.strokeStyle=stroke;ctx.stroke(); }
    }
  }
  layer("landcover", c=>[({wood:"#24493061",grass:"#8eb87242",sand:"#e4cea3",farmland:"#c3b46559"})[c]]);
  layer("landuse", c=>[c==="industrial" ? "#9ba09a" : c==="residential" ? "#bcbba8b8" : "#c4b99e44"]);
  layer("waterway", ()=>[null,"#559fa5",1]);
  layer("water", ()=>["#135364","#b1ded2",1.1]);
  layer("transportation",(c,t)=>{
    if (c==="pier") return [t===3?"#ccc5b1":null,"#d7d1bf",2];
    if (["motorway","trunk","primary"].includes(c)) return [null,"#ffdfa0",zoom===8?1:2.6];
    if (c==="rail") return [null,"#44484490",1];
    return ["secondary","tertiary","minor","service"].includes(c) ? [null,"#faf1dbb5",1] : null;
  });
  layer("building",()=>["#e6dfce","#585c587d",0.75]);
}

await mkdir(cache, { recursive:true });
await mkdir(output, { recursive:true });
const sheets=[];
for (const [id,z,x,y,cols,rows] of plan) {
  const size = z===8 ? 384 : 512;
  const canvas = createCanvas(cols*size,rows*size);
  const ctx=canvas.getContext("2d");
  for (let row=0;row<rows;row++) for (let col=0;col<cols;col++) {
    const bytes = await tile(z,x+col,y+row,false);
    const layers = new VectorTile(new Pbf(bytes)).layers;
    ctx.save();
    ctx.translate(col*size,row*size);
    ctx.beginPath(); ctx.rect(0,0,size,size); ctx.clip();
    shade(ctx,await tile(z,x+col,y+row,true),size);
    paint(ctx,layers,size,z);
    ctx.restore();
  }
  const bytes=canvas.toBuffer("image/webp",88);
  await writeFile(join(output,id+".webp"),bytes);
  sheets.push({id,z,x,y,cols,rows});
  console.log(id, bytes.length);
}
const sites = Object.values(catalog.sites).map(({site_id:id,configured_port:anchor,selected_point:wave})=>({id,anchor,wave}));
await writeFile(new URL("../src/spatial/atlas/catalog.json",import.meta.url),
  JSON.stringify({edition, dataset:catalog.dataset_id, sheets, sites},null,2)+"\n");
console.log("OpenFreeMap bytes",transferred);
