export interface RenderProfile {
  waterQuality: "field" | "high";
  planarReflection: boolean;
  pixelRatioCap: number;
  shadowMap: boolean;
  antialias: boolean;
  maxFps: number;
}

/**
 * Default live profile for field use.
 *
 * The 3D view is an instrument, not a cinematic render. Keep the hull, basin and water
 * readable while avoiding a second reflection render pass, high-DPI GPU pressure and
 * unnecessary 60 Hz work when the canvas is used as an instrument panel.
 *
 * SUR LES OMBRES — une piste essayée puis abandonnée
 * --------------------------------------------------
 * Le « quai qui flotte » se lisait aussi par l'absence de contact au sol, et
 * activer `shadowMap` a été tenté. Mesuré sur la capture avec ombres : aucun
 * changement visible, parce que le KEY_LIGHT éclaire de face et que la shadow
 * map ne touche de toute façon pas le plan d'eau (ShaderMaterial). Le message
 * « les solides sont immergés » est donc porté par l'occlusion de contact du
 * shader (`uObstacles`, voir `waterShader.ts`), qui a été ajoutée et qui, elle,
 * se voit.
 *
 * Le profil retourne donc à ses valeurs d'instrument, à une exception près :
 * rien. `shadowMap` reste désactivé — c'est une décision de coût assumée, pas
 * un oubli.
 */
export const DEFAULT_RENDER_PROFILE: RenderProfile = {
  waterQuality: "field",
  planarReflection: false,
  pixelRatioCap: 1.2,
  shadowMap: false,
  antialias: false,
  maxFps: 24
};
