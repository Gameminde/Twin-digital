/**
 * ============================================================================
 * 2026 3D DIGITAL TWIN VIEWPORT & TOWING TANK ENGINE
 * SBG Ops Dashboard — Marine Digital Twins & Towing Tank Test Benches
 * ============================================================================
 * - 4.00m x 0.65m Parametric Container Vessel Model with Cosine Stations
 * - Dual-Tone Vertex Coloring (Navy Topsides, Dark Boot Topping, Oxide Red Keel)
 * - Physical Draft Markings at Bow/Stern and Centerline Keel Strip
 * - Transparent Acrylic Basin Tank (6.0m x 2.2m x 1.38m) with Floor Metric Grid
 * - Real-Time Gerstner Wave Displacement & PBR Water Optics (Schlick Fresnel IOR=1.333)
 * - Calibrated 4-Point Daylight Lighting Rig
 * - Smooth OrbitControls with Camera Presets (Perspective, Isometric, Plan, Profile, Chase)
 */

class TwinViewport3D {
  constructor(containerId = 'twin-canvas-container') {
    this.container = document.getElementById(containerId);
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;

    // Vessel & Environment Groups
    this.vesselGroup = null;
    this.hullMesh = null;
    this.waterMesh = null;
    this.basinGroup = null;

    // Water wave physics parameters
    this.waveTime = 0;
    this.waveHeightM = 0.045;
    this.wavePeriodS = 1.45;

    // Vessel Dimensions
    this.vesselConfig = {
      loa: 4.00,       // 4.00m length overall
      beam: 0.65,      // 0.65m beam
      depth: 0.21,     // 0.21m moulded depth
      draft: 0.145     // 0.145m design draft
    };

    // Camera presets
    this.presets = {
      perspective: { pos: new THREE.Vector3(5.8, 3.4, 5.0), target: new THREE.Vector3(0, 0, 0), fov: 32 },
      isometric: { pos: new THREE.Vector3(4.5, 4.5, 4.5), target: new THREE.Vector3(0, 0, 0), fov: 28 },
      plan: { pos: new THREE.Vector3(0, 8.5, 0.01), target: new THREE.Vector3(0, 0, 0), fov: 30 },
      profile: { pos: new THREE.Vector3(0, 0.8, 6.2), target: new THREE.Vector3(0, 0, 0), fov: 30 },
      chase: { pos: new THREE.Vector3(-5.5, 2.2, 0), target: new THREE.Vector3(0.5, 0, 0), fov: 35 }
    };

    this.currentPreset = 'perspective';
    this.isInitialized = false;

    // Lighting refs for theme updates
    this.hemiLight = null;
    this.sunLight = null;

    if (window.THREE) {
      this.init();
    } else {
      window.addEventListener('DOMContentLoaded', () => this.init());
    }
  }

  init() {
    if (!this.container || this.isInitialized) return;

    // 1. Scene Setup
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf1f5f9);

    // 2. Camera Setup
    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 450;
    this.camera = new THREE.PerspectiveCamera(32, w / h, 0.1, 50.0);
    this.camera.position.set(5.8, 3.4, 5.0);

    // 3. WebGL Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.container.appendChild(this.renderer.domElement);

    // 4. OrbitControls
    if (window.THREE.OrbitControls) {
      this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.06;
      this.controls.minDistance = 1.5;
      this.controls.maxDistance = 22.0;
      this.controls.maxPolarAngle = Math.PI / 2 + 0.12;
      this.controls.target.set(0, 0, 0);
    }

    // 5. Calibrated 4-Point Daylight Lighting Rig
    this.setupLighting();

    // 6. Towing Tank Basin (6.0m x 2.2m x 1.38m)
    this.buildBasin();

    // 7. Interactive Gerstner Water Surface
    this.buildWaterSurface();

    // 8. 4.00m x 0.65m Parametric Container Vessel
    this.buildParametricContainerVessel();

    // 9. Resize and Theme Listeners
    window.addEventListener('resize', () => this.handleResize());
    window.addEventListener('themechange', (e) => this.handleThemeChange(e.detail));

    this.isInitialized = true;
    this.startAnimationLoop();
  }

  setupLighting() {
    // 1. Hemisphere Light (Laboratory daylight sky & floor bounce)
    this.hemiLight = new THREE.HemisphereLight(0x9db8c4, 0x16231f, 0.75);
    this.scene.add(this.hemiLight);

    // 2. Key Sun Light (Main daylight directional with soft shadows)
    this.sunLight = new THREE.DirectionalLight(0xe8eef3, 2.5);
    this.sunLight.position.set(5.6, 7.8, 5.9);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 0.5;
    this.sunLight.shadow.camera.far = 25;
    this.sunLight.shadow.camera.left = -4;
    this.sunLight.shadow.camera.right = 4;
    this.sunLight.shadow.camera.top = 4;
    this.sunLight.shadow.camera.bottom = -4;
    this.sunLight.shadow.bias = -0.00015;
    this.sunLight.shadow.normalBias = 0.015;
    this.scene.add(this.sunLight);

    // 3. Cool Fill Light
    const fillLight = new THREE.DirectionalLight(0x8fa4b0, 0.65);
    fillLight.position.set(-4.6, 4.0, -6.2);
    this.scene.add(fillLight);

    // 4. Rim Light
    const rimLight = new THREE.DirectionalLight(0xc8d6de, 0.70);
    rimLight.position.set(-6.2, 4.8, 4.6);
    this.scene.add(rimLight);

    // 5. Low Hull Fill Light (Eliminates muddy shadows under vessel)
    const hullFill = new THREE.DirectionalLight(0x7895a3, 0.35);
    hullFill.position.set(5.0, 0.8, -1.8);
    this.scene.add(hullFill);
  }

  buildBasin() {
    this.basinGroup = new THREE.Group();

    const tankL = 6.2;
    const tankW = 2.4;
    const tankDepth = 1.38;
    const floorY = -tankDepth;

    // Floor Metric Grid & Plane
    const floorGeo = new THREE.PlaneGeometry(tankL, tankW, 32, 16);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.8,
      metalness: 0.1
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = floorY;
    floorMesh.receiveShadow = true;
    this.basinGroup.add(floorMesh);

    // Metric Datum Grid Lines on Basin Floor
    const gridHelper = new THREE.GridHelper(6.0, 30, 0x64748b, 0xcbd5e1);
    gridHelper.position.y = floorY + 0.002;
    this.basinGroup.add(gridHelper);

    // Acrylic Transparent Side Walls
    const wallMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.22,
      roughness: 0.05,
      transmission: 0.88,
      ior: 1.49, // Acrylic IOR
      depthWrite: false
    });

    // Side walls (Port & Starboard)
    const sideWallGeo = new THREE.BoxGeometry(tankL, tankDepth + 0.2, 0.04);
    const portWall = new THREE.Mesh(sideWallGeo, wallMat);
    portWall.position.set(0, floorY + (tankDepth + 0.2) / 2, tankW / 2 + 0.02);
    this.basinGroup.add(portWall);

    const stbdWall = new THREE.Mesh(sideWallGeo, wallMat);
    stbdWall.position.set(0, floorY + (tankDepth + 0.2) / 2, -tankW / 2 - 0.02);
    this.basinGroup.add(stbdWall);

    // End walls (Bow & Stern tank ends)
    const endWallGeo = new THREE.BoxGeometry(0.04, tankDepth + 0.2, tankW + 0.08);
    const fwdWall = new THREE.Mesh(endWallGeo, wallMat);
    fwdWall.position.set(tankL / 2 + 0.02, floorY + (tankDepth + 0.2) / 2, 0);
    this.basinGroup.add(fwdWall);

    const aftWall = new THREE.Mesh(endWallGeo, wallMat);
    aftWall.position.set(-tankL / 2 - 0.02, floorY + (tankDepth + 0.2) / 2, 0);
    this.basinGroup.add(aftWall);

    // Basin Coping / Metallic Frame Rails
    const railMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.3 });
    const topRailGeo = new THREE.BoxGeometry(tankL + 0.1, 0.04, 0.04);

    const railPort = new THREE.Mesh(topRailGeo, railMat);
    railPort.position.set(0, 0.15, tankW / 2 + 0.02);
    this.basinGroup.add(railPort);

    const railStbd = new THREE.Mesh(topRailGeo, railMat);
    railStbd.position.set(0, 0.15, -tankW / 2 - 0.02);
    this.basinGroup.add(railStbd);

    this.scene.add(this.basinGroup);
  }

  buildWaterSurface() {
    // 6.0m x 2.2m High-Density Grid for Gerstner Wave Displacement
    const waterGeo = new THREE.PlaneGeometry(6.0, 2.2, 96, 48);
    waterGeo.rotateX(-Math.PI / 2);

    // Store base positions for real-time vertex displacement
    this.waterBasePositions = waterGeo.attributes.position.array.slice();

    // PBR Optical Water Material with Schlick Fresnel (IOR=1.333)
    this.waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0.62,
      roughness: 0.12,
      metalness: 0.05,
      transmission: 0.75, // Allows underwater hull and floor grid to be clearly visible
      ior: 1.333,         // Water IOR
      reflectivity: 0.9,
      depthWrite: false
    });

    this.waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    this.waterMesh.position.y = 0; // Baseline water level
    this.waterMesh.receiveShadow = true;
    this.scene.add(this.waterMesh);
  }

  buildParametricContainerVessel() {
    this.vesselGroup = new THREE.Group();

    const L = this.vesselConfig.loa;       // 4.00m
    const B = this.vesselConfig.beam;      // 0.65m
    const D = this.vesselConfig.depth;     // 0.21m
    const T = this.vesselConfig.draft;     // 0.145m

    const nStations = 64;
    const nGirth = 32;

    const positions = [];
    const colors = [];
    const normals = [];
    const indices = [];

    // Helper smootherstep
    const smootherstep = (a, b, x) => {
      const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
      return t * t * t * (t * (t * 6 - 15) + 10);
    };

    // Color definitions
    const cNavy = new THREE.Color(0x1c2b38);     // Topsides
    const cGraphite = new THREE.Color(0x10151b); // Boot topping
    const cRed = new THREE.Color(0x7a2e28);      // Oxide Red Antifouling Keel

    // Generate parametric station vertices
    for (let i = 0; i <= nStations; i++) {
      const u = i / nStations;
      // Cosine station distribution: clusters vertices at bow and stern
      const xn = -Math.cos(Math.PI * u); // xn in [-1, +1]
      const x = (xn * L) / 2;

      // Keel line profile
      let yKeel = -T;
      if (xn < -0.72) {
        yKeel = -T + smootherstep(-0.72, -1.0, xn) * (0.30 * T);
      } else if (xn > 0.70) {
        yKeel = -T + smootherstep(0.70, 0.985, xn) * (0.40 * T);
      }

      // Deck sheer profile
      let sheer = xn > 0 ? 0.12 * D * Math.pow(xn, 2.25) : 0.04 * D * Math.pow(-xn, 2.10);
      const forecastle = 0.095 * D * smootherstep(0.79, 0.90, xn);
      const yDeck = (D - T) + sheer + forecastle;

      // Waterline half-breadth
      let bWl = B / 2;
      if (xn > 0.40) {
        bWl = (B / 2) * Math.max(0.008, 1.0 - Math.pow((xn - 0.40) / 0.59, 1.42));
      } else if (xn < -0.52) {
        bWl = (B / 2) * Math.max(0.56, 1.0 - Math.pow((-0.52 - xn) / 0.48, 2.15));
      }

      for (let j = 0; j <= nGirth; j++) {
        const v = j / nGirth; // 0: keel (yKeel), 1: deck (yDeck)
        const y = yKeel + v * (yDeck - yKeel);

        // Transverse section shape (bilge rounding)
        let zShape = Math.sin((Math.PI / 2) * Math.pow(v, 0.35));
        if (xn < -0.65) {
          // Stern transom flare
          zShape = Math.pow(v, 0.65);
        }
        let z = bWl * zShape;

        // Bow stem rake correction
        const vRatio = Math.max(0, Math.min(1, (y - yKeel) / Math.max(0.001, yDeck - yKeel)));
        const rakeDelta = (1.0 - Math.pow(vRatio, 1.35)) * 0.055 * smootherstep(0.84, 1.0, xn);
        const xSurf = Math.min(L / 2, x - rakeDelta);

        // Vertex positions (Starboard half: z >= 0)
        positions.push(xSurf, y, z);

        // Dual-tone vertex coloring based on draft level y
        let vertexColor = new THREE.Color();
        if (y < -0.02) {
          vertexColor.copy(cRed); // Submerged oxide red
        } else if (y < 0.015) {
          vertexColor.copy(cGraphite); // Boot topping
        } else {
          vertexColor.copy(cNavy); // Navy topsides
        }
        colors.push(vertexColor.r, vertexColor.g, vertexColor.b);
      }
    }

    // Connect Starboard hull grid indices
    for (let i = 0; i < nStations; i++) {
      for (let j = 0; j < nGirth; j++) {
        const a = i * (nGirth + 1) + j;
        const b = (i + 1) * (nGirth + 1) + j;
        const c = (i + 1) * (nGirth + 1) + (j + 1);
        const d = i * (nGirth + 1) + (j + 1);

        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    // Mirror to Port side (z <= 0)
    const stbdVertexCount = positions.length / 3;
    for (let i = 0; i < stbdVertexCount; i++) {
      const px = positions[i * 3];
      const py = positions[i * 3 + 1];
      const pz = -positions[i * 3 + 2]; // Invert Z
      positions.push(px, py, pz);

      const cr = colors[i * 3];
      const cg = colors[i * 3 + 1];
      const cb = colors[i * 3 + 2];
      colors.push(cr, cg, cb);
    }

    const stbdIndexCount = indices.length;
    for (let i = 0; i < stbdIndexCount; i += 3) {
      indices.push(
        indices[i] + stbdVertexCount,
        indices[i + 2] + stbdVertexCount,
        indices[i + 1] + stbdVertexCount
      );
    }

    // Construct Three.js BufferGeometry
    const hullGeo = new THREE.BufferGeometry();
    hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    hullGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    hullGeo.setIndex(indices);
    hullGeo.computeVertexNormals();

    const hullMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.35,
      metalness: 0.15,
      side: THREE.DoubleSide
    });

    this.hullMesh = new THREE.Mesh(hullGeo, hullMat);
    this.hullMesh.castShadow = true;
    this.hullMesh.receiveShadow = true;
    this.vesselGroup.add(this.hullMesh);

    // Centerline Keel Strip (3.60m x 0.010m x 0.008m)
    const keelGeo = new THREE.BoxGeometry(3.60, 0.008, 0.010);
    const keelMat = new THREE.MeshStandardMaterial({ color: 0x5a1e1a, roughness: 0.6 });
    const keelMesh = new THREE.Mesh(keelGeo, keelMat);
    keelMesh.position.set(0, -T - 0.004, 0);
    this.vesselGroup.add(keelMesh);

    // Bulbous Bow Ellipsoidal Mesh at Bow
    const bulbGeo = new THREE.SphereGeometry(0.04, 16, 12);
    bulbGeo.scale(2.0, 0.8, 0.8);
    const bulbMesh = new THREE.Mesh(bulbGeo, new THREE.MeshStandardMaterial({ color: 0x7a2e28, roughness: 0.4 }));
    bulbMesh.position.set(1.90, -T + 0.035, 0);
    bulbMesh.castShadow = true;
    this.vesselGroup.add(bulbMesh);

    // Physical Draft Markings (Bow & Stern stations, Port and Starboard)
    this.buildDraftMarkings();

    // Deck Surface & Hatch Covers
    const deckGeo = new THREE.BoxGeometry(L * 0.95, 0.01, B * 0.90);
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.position.set(0, D - T, 0);
    this.vesselGroup.add(deckMesh);

    // Superstructure & Bridge Deckhouse (Aft section)
    const bridgeGeo = new THREE.BoxGeometry(0.35, 0.18, 0.48);
    const bridgeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 });
    const bridgeMesh = new THREE.Mesh(bridgeGeo, bridgeMat);
    bridgeMesh.position.set(-1.1, D - T + 0.09, 0);
    bridgeMesh.castShadow = true;
    this.vesselGroup.add(bridgeMesh);

    // Bridge Windows
    const winGeo = new THREE.BoxGeometry(0.08, 0.03, 0.44);
    const winMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1 });
    const winMesh = new THREE.Mesh(winGeo, winMat);
    winMesh.position.set(-0.96, D - T + 0.14, 0);
    this.vesselGroup.add(winMesh);

    // Container Bays & Colorful Stacks (Instanced blocks)
    this.buildContainerStacks();

    this.scene.add(this.vesselGroup);
  }

  buildDraftMarkings() {
    const markMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const markGeo = new THREE.BoxGeometry(0.02, 0.003, 0.002);

    const stations = [1.68, -1.76]; // Bow & Stern
    const yLevels = [-0.14, -0.12, -0.10, -0.08, -0.06, -0.04, -0.02, 0.0, 0.02];

    stations.forEach(x => {
      yLevels.forEach(y => {
        // Port side mark
        const markPort = new THREE.Mesh(markGeo, markMat);
        markPort.position.set(x, y, 0.28);
        this.vesselGroup.add(markPort);

        // Starboard side mark
        const markStbd = new THREE.Mesh(markGeo, markMat);
        markStbd.position.set(x, y, -0.28);
        this.vesselGroup.add(markStbd);
      });
    });
  }

  buildContainerStacks() {
    const containerColors = [0x0284c7, 0xd97706, 0x059669, 0xbe123c, 0x4f46e5];
    const cWidth = 0.12;
    const cHeight = 0.07;
    const cLength = 0.38;

    const bayXPositions = [0.9, 0.45, 0.0, -0.45];
    const D = this.vesselConfig.depth;
    const T = this.vesselConfig.draft;

    bayXPositions.forEach((x, bIdx) => {
      for (let row = -1; row <= 1; row++) {
        for (let tier = 0; tier < 2; tier++) {
          const colHex = containerColors[(bIdx + row + tier + 5) % containerColors.length];
          const cGeo = new THREE.BoxGeometry(cLength, cHeight, cWidth);
          const cMat = new THREE.MeshStandardMaterial({ color: colHex, roughness: 0.5 });
          const cMesh = new THREE.Mesh(cGeo, cMat);
          cMesh.position.set(
            x,
            (D - T) + 0.005 + (tier + 0.5) * cHeight,
            row * (cWidth + 0.02)
          );
          cMesh.castShadow = true;
          this.vesselGroup.add(cMesh);
        }
      }
    });
  }

  setCameraPreset(presetKey) {
    if (!this.presets[presetKey] || !this.camera || !this.controls) return;
    this.currentPreset = presetKey;
    const targetConfig = this.presets[presetKey];

    // Smooth transition
    this.camera.position.copy(targetConfig.pos);
    this.camera.fov = targetConfig.fov;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(targetConfig.target);
    this.controls.update();

    document.querySelectorAll('.cam-btn').forEach(btn => {
      if (btn.dataset.preset === presetKey) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });
  }

  updateMotion(rollDeg, pitchDeg, heaveM, yawDeg) {
    if (!this.vesselGroup) return;

    // Convert degrees to radians
    const rollRad = (rollDeg * Math.PI) / 180;
    const pitchRad = (pitchDeg * Math.PI) / 180;
    const yawRad = ((yawDeg - 42.5) * Math.PI) / 180; // Relative to baseline

    // Three.js Coordinate Conventions: X=Longitudinal(Bow+), Y=Vertical(Heave+), Z=Transverse(Port+)
    this.vesselGroup.position.y = heaveM;
    this.vesselGroup.rotation.x = rollRad;   // Roll around longitudinal X
    this.vesselGroup.rotation.z = -pitchRad; // Pitch around transverse Z
    this.vesselGroup.rotation.y = yawRad;   // Yaw around vertical Y
  }

  animateWater(dt) {
    if (!this.waterMesh || !this.waterBasePositions) return;

    this.waveTime += dt;
    const posAttr = this.waterMesh.geometry.attributes.position;
    const count = posAttr.count;
    const omega = (2 * Math.PI) / Math.max(0.2, this.wavePeriodS);
    const k = (2 * Math.PI) / 1.8; // Wavenumber for ~1.8m wave

    for (let i = 0; i < count; i++) {
      const bx = this.waterBasePositions[i * 3];
      const by = this.waterBasePositions[i * 3 + 1];
      const bz = this.waterBasePositions[i * 3 + 2];

      // Trochoidal / Gerstner displacement formula
      const phase = k * bx - omega * this.waveTime;
      const eta = this.waveHeightM * Math.cos(phase) +
        (this.waveHeightM * 0.25) * Math.cos(1.8 * phase + 0.4);

      posAttr.setXYZ(i, bx, by + eta, bz);
    }
    posAttr.needsUpdate = true;
    this.waterMesh.geometry.computeVertexNormals();
  }

  handleThemeChange(detail) {
    if (!detail || !detail.tokens) return;
    const tokens = detail.tokens;

    if (this.scene && tokens.threeClearColor) {
      this.scene.background = new THREE.Color(tokens.threeClearColor);
    }
    if (this.hemiLight) {
      if (tokens.threeAmbientSky) this.hemiLight.color.setHex(tokens.threeAmbientSky);
      if (tokens.threeAmbientGround) this.hemiLight.groundColor.setHex(tokens.threeAmbientGround);
    }
    if (this.waterMat && tokens.threeWaterTint) {
      this.waterMat.color.setHex(tokens.threeWaterTint);
    }
  }

  handleResize() {
    if (!this.container || !this.camera || !this.renderer) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w > 0 && h > 0) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }
  }

  startAnimationLoop() {
    let lastTime = performance.now();

    const loop = (currentTime) => {
      const dt = Math.min((currentTime - lastTime) / 1000, 0.1);
      lastTime = currentTime;

      if (this.controls) this.controls.update();

      // Real-time Gerstner wave displacement
      this.animateWater(dt);

      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }

      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}

window.twinViewport3D = new TwinViewport3D();
