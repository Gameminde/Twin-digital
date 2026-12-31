import * as T from "three";

// Grain optique déterministe, filtré sur le GPU. Aucune perturbation des sommets.
export function textureMarine() {
  const taille = 256;
  const pixels = new Uint8Array(taille*taille*4);
  let seed = 832;
  for (let i=0; i<pixels.length; i++) {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0;
    pixels[i] = seed>>>24;
  }
  const t = new T.DataTexture(pixels,taille,taille);
  t.wrapS=t.wrapT=T.RepeatWrapping;
  t.magFilter=T.LinearFilter;
  t.minFilter=T.LinearMipmapLinearFilter;
  t.generateMipmaps=true;
  t.needsUpdate=true;
  return t;
}

// Les deux scènes partagent un modèle optique illustratif. L'incidence et les
// pentes viennent de la géométrie ; le grain n'affecte que la lumière réfléchie.
export const matiereMer = `
  uniform sampler2D grain;
  vec3 mer(vec2 q, vec3 normale, vec3 oeil, float profondeur) {
    vec2 uv = mat2(.86,-.51,.51,.86)*q;
    vec2 rugosite = texture2D(grain,uv*vec2(.0024,.009)).rg-.5;
    rugosite += 1.65*(texture2D(grain,uv*vec2(.011,.038)).ba-.5);
    rugosite += 2.1*(texture2D(grain,uv*vec2(.067,.12)).rg-.5);
    vec3 n=normalize(normale+vec3(rugosite.x,0.,rugosite.y)*.068);
    float f=.021+.979*pow(1.-clamp(dot(oeil,n),0.,1.),5.);
    vec3 reflet=reflect(-oeil,n);
    vec3 soleil=normalize(vec3(-.32,.62,-.81));
    float alignement=max(0.,dot(reflet,soleil));
    vec3 ciel=mix(vec3(.93,.962,.965),vec3(.28,.61,.83),pow(max(0.,reflet.y),.52));
    float brume=texture2D(grain,reflet.xz*.021).g;
    ciel=mix(ciel,vec3(1.),smoothstep(.42,.79,brume)*.52);
    vec3 transmission=exp(-max(0.,profondeur)*vec3(.41,.148,.163));
    float sable=texture2D(grain,q*.0003).g*.2+texture2D(grain,q*.0013).a*.08;
    vec3 fond=mix(vec3(.018,.195,.27),vec3(.88,.94,.81)-sable,transmission);
    float atten=(profondeur-5.)/5.;
    fond+=vec3(-.02,.128,.079)*exp(-atten*atten);
    vec3 surface=mix(fond,ciel,clamp(f+.095*pow(max(0.,1.-n.y),.4),0.,1.));
    surface+=vec3(1.,.94,.83)*(.89*pow(alignement,690.)+.095*pow(alignement,31.));
    return surface;
  }
`;

export const matiereTerre = `
  vec3 terrain(vec2 q, float h, vec3 normale) {
    vec2 uv=mat2(.83,.56,-.56,.83)*q;
    float pente=1.-clamp(normale.y,0.,1.);
    float large=texture2D(grain,uv*.00010).r;
    float moyen=texture2D(grain,uv*.00043).g;
    float fin=texture2D(grain,uv*.00185).b;
    float grainFin=texture2D(grain,uv*.0068).a;
    float densite=.36*large+.28*moyen+.21*fin+.15*grainFin;
    vec3 sable=mix(vec3(.66,.57,.43),vec3(.96,.88,.70),smoothstep(0.,1.2,h));
    vec3 roche=mix(vec3(.39,.36,.32),vec3(.78,.76,.66),.56*fin+.44*grainFin);
    vec3 terre=mix(vec3(.25,.336,.197),vec3(.73,.686,.467),smoothstep(.3,.73,densite));
    terre=mix(terre,roche,smoothstep(.05,.35,pente+.25*(moyen-.5)));
    vec3 col=mix(sable,terre,smoothstep(1.3,5.6,h+(densite-.5)*10.));
    float ombre=.52+.66*max(0.,dot(normale,normalize(vec3(-.58,.73,-.36))));
    return col*ombre*(.81+.22*grainFin+.16*fin);
  }
`;
