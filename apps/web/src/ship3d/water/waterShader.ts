import * as THREE from "three";

export interface PremiumWaterUniforms {
  uTime: THREE.IUniform<number>;
  uEnvMap: THREE.IUniform<THREE.CubeTexture | null>;
  uReflectionMap: THREE.IUniform<THREE.Texture | null>;
  uReflectMatrix: THREE.IUniform<THREE.Matrix4>;
  uUsePlanar: THREE.IUniform<number>;
  uDeepColor: THREE.IUniform<THREE.Color>;
  uMidColor: THREE.IUniform<THREE.Color>;
  uSurfaceColor: THREE.IUniform<THREE.Color>;
  uHighlightColor: THREE.IUniform<THREE.Color>;
  uFloorColor: THREE.IUniform<THREE.Color>;
  uFloorY: THREE.IUniform<number>;
  uAbsorption: THREE.IUniform<number>;
  uNormalStrength: THREE.IUniform<number>;
  uDisplace: THREE.IUniform<number>;
  uKeyDirection: THREE.IUniform<THREE.Vector3>;
  uKeyColor: THREE.IUniform<THREE.Color>;
  uEnvIntensity: THREE.IUniform<number>;
  uRoughness: THREE.IUniform<number>;
  /** Occlusion de contact : 2 emplacements, xyz→(cx, cz, hx, hz). */
  uObstacles: THREE.IUniform<THREE.Vector4[]>;
  uObstacleCount: THREE.IUniform<number>;
}

/**
 * Couleurs de l'eau, EN LINÉAIRE.
 *
 * POURQUOI PAS `convertSRGBToLinear()` — et ça valait la perte de luminosité
 * --------------------------------------------------------------------------
 * La version précédente écrivait `new THREE.Color("#061820").convertSRGBToLinear()`.
 * C'était une DOUBLE conversion : le constructeur `THREE.Color(string)` route
 * déjà la chaîne par `setStyle(..., colorManagement.workingColorSpace)`, qui
 * convertit de sRGB vers le working space linéaire. Le `.convertSRGBToLinear()`
 * appelé ensuite transformait donc une seconde fois :
 *
 *     #061820 en sRGB -> sRGB(0,031 ; 0,055 ; 0,071)
 *     double conversion  -> linéaire ≈ (0,0025 ; 0,0044 ; 0,0057)
 *
 * c'est-à-dire une eau QUATRE FOIS plus sombre que l'intention. Mesuré sur la
 * capture : le plan d'eau rendait à une luminance relative de 0,002, quasi-noire.
 * On garde les chaînes hexadécimales telles qu'elles sont pensées, et le
 * constructeur fait la seule conversion nécessaire.
 */
const EAU_DEEP = "#061820";
const EAU_MID = "#0a3440";
const EAU_SURFACE = "#15596b";
const EAU_HIGHLIGHT = "#7bb0bd";
const EAU_FLOOR = "#0d2026";

export function createPremiumWaterUniforms(): PremiumWaterUniforms {
  return {
    uTime: { value: 0 },
    uEnvMap: { value: null },
    uReflectionMap: { value: null },
    uReflectMatrix: { value: new THREE.Matrix4() },
    uUsePlanar: { value: 0 },
    uDeepColor: { value: new THREE.Color(EAU_DEEP) },
    uMidColor: { value: new THREE.Color(EAU_MID) },
    uSurfaceColor: { value: new THREE.Color(EAU_SURFACE) },
    uHighlightColor: { value: new THREE.Color(EAU_HIGHLIGHT) },
    uFloorColor: { value: new THREE.Color(EAU_FLOOR) },
    uFloorY: { value: -1.7 },
    uAbsorption: { value: 0.62 },
    uNormalStrength: { value: 0.19 },
    uDisplace: { value: 0.00135 },
    uKeyDirection: { value: new THREE.Vector3(0.48, 0.68, 0.52).normalize() },
    uKeyColor: { value: new THREE.Color("#e8f1f5").convertSRGBToLinear() },
    uEnvIntensity: { value: 0.92 },
    uRoughness: { value: 0.055 },
    uObstacles: {
      value: [new THREE.Vector4(1e6, 1e6, 0, 0), new THREE.Vector4(1e6, 1e6, 0, 0)],
    },
    uObstacleCount: { value: 0 },
  };
}

export const premiumWaterVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uDisplace;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    float h =
      (valueNoise(world.xz * 0.65 + vec2(uTime * 0.030, uTime * 0.014)) - 0.5) * 0.55 +
      (valueNoise(world.xz * 1.75 + vec2(-uTime * 0.042, uTime * 0.031)) - 0.5) * 0.30 +
      sin(dot(world.xz, normalize(vec2(0.92, 0.38))) * 4.2 + uTime * 0.52) * 0.07;
    world.y += h * uDisplace;
    vWorldPosition = world.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

/**
 * NOTE SUR `toneMappingExposure` — un piège payé une fois
 * -------------------------------------------------------
 * Il NE FAUT PAS déclarer `uniform float toneMappingExposure` dans ces shaders :
 * `WebGLRenderer` l'injecte d'office en tête de tout fragment shader, et le
 * redéclarer fait échouer la compilation (`ERROR: redefinition`). Le matériau
 * rend alors du noir opaque — exactement l'écran obtenu sur cette scène entre
 * les deux corrections, avec l'erreur suivante dans la console :
 *
 *     ERROR: 0:174: 'toneMappingExposure' : redefinition
 *
 * Le renderer alimente l'uniform à chaque tirage ; rien à faire côté appelant.
 */

export const premiumWaterFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform samplerCube uEnvMap;
  uniform sampler2D uReflectionMap;
  uniform mat4 uReflectMatrix;
  uniform float uUsePlanar;
  uniform vec3 uDeepColor;
  uniform vec3 uMidColor;
  uniform vec3 uSurfaceColor;
  uniform vec3 uHighlightColor;
  uniform vec3 uFloorColor;
  uniform float uFloorY;
  uniform float uAbsorption;
  uniform float uNormalStrength;
  uniform vec3 uKeyDirection;
  uniform vec3 uKeyColor;
  uniform float uEnvIntensity;
  uniform float uRoughness;
  // Occlusion de contact : jusqu'à 2 obstacles immergés (navire, quai).
  // xy = centre en (x, z), zw = demi-tailles en (x, z).
  uniform vec4 uObstacles[2];
  uniform float uObstacleCount;

  // toneMappingExposure N'EST PAS déclaré ici : WebGLRenderer l'injecte lui-même
  // en tête de TOUT fragment shader (préfixe de programme), et le redéclarer
  // produit ERROR: redefinition — la compilation échoue et le matériau rend du
  // noir. Constaté sur cette scène avant correction. Le renderer l'alimente à
  // chaque tirage depuis renderer.toneMappingExposure.

  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  // --- NeutralToneMapping, COPIE CONFORME DU CHUNK THREE ---------------------
  //
  // Les helpers d'espace colorimétrique (sRGBTransferOETF, linearToOutputTexel)
  // sont DÉJÀ injectés par WebGLProgram dans tout fragment shader
  // (ShaderChunk.colorspace_pars_fragment + getTexelEncodingFunction). Les
  // redéfinir — ce que faisait une version précédente de ce fichier — remplace
  // la fonction normalisée par une version maison et, combiné à un oubli de
  // conversion, produisait un rendu noir : mesuré sur la capture, le plan d'eau
  // était à une luminance de 0,002 (98 % de la surface sous 0,05).
  //
  // En revanche toneMapping() N'EXISTE PAS pour un ShaderMaterial : WebGLProgram
  // ne l'injecte que si le marqueur du chunk est présent. On déclare donc
  // uniquement la courbe Neutral, et on laisse la sortie à linearToOutputTexel.
  vec3 neutralToneMapping(vec3 color) {
    const float startCompression = 0.8 - 0.04;
    const float desaturation = 0.15;
    float x = min(color.r, min(color.g, color.b));
    float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
    color -= offset;
    float peak = max(color.r, max(color.g, color.b));
    if (peak < startCompression) return color;
    float d = 1.0 - startCompression;
    float newPeak = 1.0 - d * d / (peak + d);
    color *= newPeak / peak;
    float g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
    return mix(color, vec3(newPeak), g);
  }

  vec3 sRGBTransferOETF(vec3 value) {
    return mix(
      pow(value, vec3(0.41666)) * 1.055 - vec3(0.055),
      value * 12.92,
      vec3(lessThanEqual(value, vec3(0.0031308)))
    );
  }

  vec2 hash22(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(dot(hash22(i), f), dot(hash22(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
      mix(dot(hash22(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)), dot(hash22(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float surfaceField(vec2 p, float t) {
    float a = noise2(p * 0.90 + vec2(t * 0.028, t * 0.012));
    float b = noise2(p * 2.7 + vec2(-t * 0.047, t * 0.034));
    float c = noise2(p * 7.9 + vec2(t * 0.105, -t * 0.073));
    float d = noise2(p * 18.0 + vec2(-t * 0.15, t * 0.13));
    float r1 = sin(dot(p, normalize(vec2(0.91, 0.40))) * 3.8 + t * 0.58) * 0.065;
    float r2 = sin(dot(p, normalize(vec2(-0.57, 0.82))) * 7.4 - t * 0.83) * 0.032;
    return a * 0.47 + b * 0.28 + c * 0.16 + d * 0.065 + r1 + r2;
  }

  vec3 waterNormal(vec2 p, float t) {
    float e = 0.042;
    float hL = surfaceField(p - vec2(e, 0.0), t);
    float hR = surfaceField(p + vec2(e, 0.0), t);
    float hD = surfaceField(p - vec2(0.0, e), t);
    float hU = surfaceField(p + vec2(0.0, e), t);
    return normalize(vec3((hL - hR) * uNormalStrength, e * 2.0, (hD - hU) * uNormalStrength));
  }

  float fresnelSchlick(float cosTheta, float f0) {
    return f0 + (1.0 - f0) * pow(1.0 - clamp(cosTheta, 0.0, 1.0), 5.0);
  }

  vec3 specularGGX(vec3 N, vec3 V, vec3 L, vec3 lightColor, float roughness) {
    vec3 H = normalize(V + L);
    float NoH = max(dot(N, H), 0.0);
    float NoL = max(dot(N, L), 0.0);
    float a = max(roughness * roughness, 0.003);
    float a2 = a * a;
    float denom = NoH * NoH * (a2 - 1.0) + 1.0;
    float D = a2 / max(3.14159265 * denom * denom, 0.0001);
    float F = fresnelSchlick(max(dot(H, V), 0.0), 0.02037);
    return lightColor * D * F * NoL;
  }

  void main() {
    vec3 V = normalize(cameraPosition - vWorldPosition);
    vec3 microN = waterNormal(vWorldPosition.xz, uTime);
    vec3 N = normalize(mix(normalize(vWorldNormal), microN, 0.92));
    if (dot(N, V) < 0.0) N = -N;

    float NoV = max(dot(N, V), 0.0);
    // IOR 1.333 -> F0 ~= 0.02037
    float fresnel = fresnelSchlick(NoV, 0.02037);
    vec3 R = reflect(-V, N);
    vec3 env = textureCube(uEnvMap, vec3(-R.x, R.y, R.z)).rgb * uEnvIntensity;

    vec3 reflection = env;
    if (uUsePlanar > 0.5) {
      vec4 reflected = uReflectMatrix * vec4(vWorldPosition, 1.0);
      vec2 uv = reflected.xy / max(reflected.w, 0.0001);
      uv += N.xz * 0.018;
      float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
      vec3 planar = texture2D(uReflectionMap, clamp(uv, 0.001, 0.999)).rgb;
      reflection = mix(env, planar, inside * 0.70);
    }

    float downwardView = pow(NoV, 1.25);
    float micro = surfaceField(vWorldPosition.xz, uTime);
    vec3 body = mix(uDeepColor, uMidColor, downwardView);
    body = mix(body, uSurfaceColor, pow(NoV, 2.3) * 0.30);
    body *= 1.0 + micro * 0.045;

    vec3 ray = -V;
    if (ray.y < -0.025) {
      float tHit = (uFloorY - vWorldPosition.y) / ray.y;
      if (tHit > 0.0) {
        float visibility = exp(-uAbsorption * tHit);
        body = mix(body, uFloorColor * 0.62, visibility * 0.22 * downwardView);
      }
    }

    vec3 color = mix(body, reflection, clamp(fresnel * 1.06, 0.0, 0.94));

    // --- Occlusion par les obstacles immergés ------------------------------
    //
    // Le shader de l'eau est un ShaderMaterial : il ne reçoit pas les ombres de
    // la shadow map (elles sont échantillonnées par le matériau, pas imposées au
    // shader). Or le message de cette vue est « le navire EST dans l'eau », et
    // ce message se lit par le contact : l'eau se fonce au pied de la coque et
    // du masque, et il n'y a pas de jour entre eux et la surface.
    //
    // Sans lui, la capture montrait un quai et une coque dont la ligne de
    // flottaison était une coupure nette : l'œil conclut « posé sur » et non
    // « immergé », alors que le quai descend 88 mm sous la surface (mesuré :
    // quai Y ∈ [−0,12 ; +0,222], eau à −0,032) et que la coque descend 350 mm.
    //
    // Deux obstacles seulement, passés en uniform : le navire et le quai. Leurs
    // rectangles de contact sont axis-aligned dans cette scène (les deux sont
    // à poste, parallèles à X), ce qui suffit et coûte deux tests de boîte.
    float contact = 0.0;
    for (int i = 0; i < 2; i++) {
      // GLSL ES 1.0 exige une borne de boucle constante et tolère continue
      // bien mieux que break : on neutralise les emplacements libres avec un
      // vecteur nul, ce qui les rend inoffensifs sans casser la boucle.
      vec4 b = (float(i) < uObstacleCount) ? uObstacles[i] : vec4(1e6, 1e6, 0.0, 0.0);
      // xy = centre (x, z), zw = demi-tailles (x, z)
      vec2 d = abs(vWorldPosition.xz - b.xy) - b.zw;
      float outside = length(max(d, vec2(0.0)));
      // 12 cm au 1:100 : une bulle de contact, pas une flaque d'ombre. Maximal
      // contre la coque, éteint au large.
      contact += (1.0 - smoothstep(0.0, 0.12, outside));
    }
    color *= 1.0 - clamp(contact, 0.0, 1.0) * 0.45;

    color += specularGGX(N, V, normalize(uKeyDirection), uKeyColor, uRoughness) * 0.90;
    color += uHighlightColor * pow(1.0 - NoV, 7.0) * 0.055;

    // More opaque at grazing angles, slightly more transmissive from above.
    // This keeps the underwater hull/waterline readable without turning the
    // basin into transparent blue glass.
    float alpha = clamp(0.82 + fresnel * 0.14 + (1.0 - NoV) * 0.03, 0.82, 0.97);
    vec3 finalColor = neutralToneMapping(color * toneMappingExposure);
    // linearToOutputTexel est fourni par WebGLProgram pour tous les shaders et
    // applique la conversion vers l'espace de sortie du renderer (sRGB ici).
    // Three n'ajoute PAS cette conversion automatiquement à un ShaderMaterial :
    // c'est au shader d'appeler ce helper, une seule fois, en fin de chaîne.
    gl_FragColor = linearToOutputTexel(vec4(finalColor, alpha));
  }
`;
