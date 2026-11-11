import * as THREE from "three";

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const n00 = hash2(xi, yi);
  const n10 = hash2(xi + 1, yi);
  const n01 = hash2(xi, yi + 1);
  const n11 = hash2(xi + 1, yi + 1);
  return n00 * (1 - u) * (1 - v) + n10 * u * (1 - v) + n01 * (1 - u) * v + n11 * u * v;
}

function fbm(x: number, y: number, octaves: number): number {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  for (let i = 0; i < octaves; i++) {
    value += valueNoise(x * frequency, y * frequency) * amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return value;
}

function configureTexture(texture: THREE.CanvasTexture, colorSpace: THREE.ColorSpace, repeatX: number, repeatY: number): THREE.CanvasTexture {
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 8;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createPaintRoughnessTexture(size = 256): THREE.CanvasTexture {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(x * 0.035, y * 0.035, 4);
      const grain = hash2(x * 0.73, y * 1.21) * 0.08;
      const v = Math.max(0, Math.min(255, (0.47 + n * 0.18 + grain) * 255));
      const i = (y * size + x) * 4;
      image.data[i] = v;
      image.data[i + 1] = v;
      image.data[i + 2] = v;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return configureTexture(new THREE.CanvasTexture(canvas), THREE.NoColorSpace, 6, 3);
}

export function createDeckAlbedoTexture(size = 256): THREE.CanvasTexture {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#4b5651";
  ctx.fillRect(0, 0, size, size);
  const image = ctx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = (fbm(x * 0.06, y * 0.06, 3) - 0.5) * 16;
      const grit = (hash2(x * 1.7, y * 2.1) - 0.5) * 7;
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) image.data[i + c] = Math.max(0, Math.min(255, image.data[i + c] + n + grit));
    }
  }
  ctx.putImageData(image, 0, 0);
  ctx.strokeStyle = "rgba(14,22,20,0.16)";
  ctx.lineWidth = 1;
  const step = size / 10;
  for (let i = 0; i <= 10; i++) {
    ctx.beginPath(); ctx.moveTo(i * step, 0); ctx.lineTo(i * step, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * step); ctx.lineTo(size, i * step); ctx.stroke();
  }
  return configureTexture(new THREE.CanvasTexture(canvas), THREE.SRGBColorSpace, 14, 6);
}

export function createDeckRoughnessTexture(size = 256): THREE.CanvasTexture {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(x * 0.09, y * 0.09, 3);
      const v = Math.max(0, Math.min(255, (0.71 + n * 0.20) * 255));
      const i = (y * size + x) * 4;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return configureTexture(new THREE.CanvasTexture(canvas), THREE.NoColorSpace, 14, 6);
}

export function createContainerSideTexture(): THREE.CanvasTexture {
  const c = makeCanvas(512, 256);
  const g = c.getContext("2d")!;
  g.fillStyle = "#dedad1";
  g.fillRect(0, 0, 512, 256);

  // Corrugated painted steel with directional highlights/shadows.
  const ridges = 30;
  const pitch = 512 / ridges;
  for (let i = 0; i < ridges; i++) {
    const x = i * pitch;
    g.fillStyle = "rgba(0,0,0,0.14)";
    g.fillRect(x, 9, pitch * 0.23, 238);
    g.fillStyle = "rgba(255,255,255,0.095)";
    g.fillRect(x + pitch * 0.23, 9, pitch * 0.18, 238);
    g.fillStyle = "rgba(0,0,0,0.045)";
    g.fillRect(x + pitch * 0.78, 9, pitch * 0.12, 238);
  }

  // Corner posts and top/bottom rails read even when instanced containers are small.
  g.fillStyle = "rgba(0,0,0,0.20)";
  g.fillRect(0, 0, 512, 9);
  g.fillRect(0, 247, 512, 9);
  g.fillRect(0, 0, 9, 256);
  g.fillRect(503, 0, 9, 256);
  g.strokeStyle = "rgba(0,0,0,0.11)";
  g.lineWidth = 2;
  g.strokeRect(17, 18, 478, 220);

  // Extremely subtle deterministic paint grain; no fake rust/weathering.
  const image = g.getImageData(0, 0, 512, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 512; x++) {
      const n = (hash2(x * 0.39, y * 0.43) - 0.5) * 7;
      const i = (y * 512 + x) * 4;
      for (let ch = 0; ch < 3; ch++) image.data[i + ch] = Math.max(0, Math.min(255, image.data[i + ch] + n));
    }
  }
  g.putImageData(image, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createContainerRoughnessTexture(size = 256): THREE.CanvasTexture {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ridge = 0.05 * Math.sin((x / size) * Math.PI * 60);
      const n = fbm(x * 0.08, y * 0.08, 3);
      const v = Math.max(0, Math.min(255, (0.55 + n * 0.20 + ridge) * 255));
      const i = (y * size + x) * 4;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function createSteelRoughnessTexture(size = 128): THREE.CanvasTexture {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(x * 0.12, y * 0.04, 3);
      const v = Math.max(0, Math.min(255, (0.36 + n * 0.24) * 255));
      const i = (y * size + x) * 4;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return configureTexture(new THREE.CanvasTexture(canvas), THREE.NoColorSpace, 4, 2);
}

// Retained for legacy/engineering code paths; the live viewport now uses the
// premium shader water and keeps reference lines on the basin floor instead.
export function createWaterGridTexture(): THREE.CanvasTexture {
  const c = makeCanvas(1024, 1024);
  const g = c.getContext("2d")!;
  g.fillStyle = "#0d1a24";
  g.fillRect(0, 0, 1024, 1024);
  g.strokeStyle = "rgba(140,180,200,0.18)";
  g.lineWidth = 1;
  const step = 64;
  for (let i = 0; i <= 1024; i += step) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 1024); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(1024, i); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.anisotropy = 8;
  return tex;
}

export function createContainerEndTexture(): THREE.CanvasTexture {
  const c = makeCanvas(256, 256);
  const g = c.getContext("2d")!;
  g.fillStyle = "#d7d2c8";
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(0,0,0,0.28)";
  g.lineWidth = 3;
  g.strokeRect(10, 10, 110, 236);
  g.strokeRect(136, 10, 110, 236);
  for (let k = 0; k < 2; k++) {
    const ox = k === 0 ? 10 : 136;
    g.fillStyle = "rgba(0,0,0,0.09)";
    for (let r = 0; r < 8; r++) g.fillRect(ox + 8, 22 + r * 28, 94, 3);
    g.fillStyle = "rgba(0,0,0,0.22)";
    g.fillRect(ox + 88, 110, 14, 28);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createLabelSprite(
  text: string,
  color = "#e8eef4",
  bg = "rgba(8,14,20,0.78)",
): THREE.Sprite {
  const c = makeCanvas(256, 64);
  const g = c.getContext("2d")!;
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 64);
  g.strokeStyle = "rgba(160,190,210,0.35)";
  g.strokeRect(1, 1, 254, 62);
  g.font = "600 28px 'IBM Plex Sans', 'Segoe UI', sans-serif";
  g.fillStyle = color;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.12, 0.03, 1);
  sprite.renderOrder = 10;
  return sprite;
}
