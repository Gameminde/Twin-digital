import * as T from "three";

// A static reference surface, not a wave field. The grid is in site metres.
export function referencePlane(width:number,height:number,step:number) {
  const geo=new T.PlaneGeometry(width,height).rotateX(-Math.PI/2);
  const mat=new T.ShaderMaterial({
    uniforms:{pitch:{value:step}},
    vertexShader:`
      varying vec2 xz;
      void main(){ xz = position.xz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }
    `,
    fragmentShader:`
      uniform float pitch;
      varying vec2 xz;
      void main(){
        vec2 p=xz/pitch;
        float sheen=sin(p.y*9.+sin(p.x*4.3))*.025+sin(p.y*45.+p.x*1.7)*.017;
        float shade=.5+.5*sin(.15*p.x+.17*p.y);
        vec3 c=mix(vec3(.002,.165,.207),vec3(.003,.455,.5),shade);
        gl_FragColor=vec4(c+sheen,.44);
        #include <colorspace_fragment>
      }
    `,
    side:T.DoubleSide,transparent:true,depthWrite:false,
  });
  const surface=new T.Mesh(geo,mat);
  surface.renderOrder=2;
  return surface;
}

export function draftingBed(step:number) {
  return new T.ShaderMaterial({
    uniforms:{pitch:{value:step}},
    vertexShader:`
      varying vec2 point;
      void main(){ point = position.xz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }
    `,
    fragmentShader:`
      varying vec2 point;
      uniform float pitch;
      float grid(vec2 p){
        vec2 d=abs(fract(p-.5)-.5)/max(fwidth(p),vec2(.00001));
        return (1.-min(1.,min(d.x,d.y))) * (1.-smoothstep(.13,.6,max(fwidth(p).x,fwidth(p).y)));
      }
      void main(){
        vec2 p=point/pitch;
        vec3 c=mix(vec3(.005,.039,.054),vec3(.014,.119,.135),.5+.5*sin(.11*p.y+.055*p.x));
        c+=vec3(.12,.28,.3)*(.29*grid(p)+.055*grid(p*5.));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }
    `,
    side:T.DoubleSide,
  });
}

// Shading only, in local coordinates. Never displace the engineering mesh.
export function workSurface() {
  const material=new T.MeshStandardMaterial({
    side:T.DoubleSide,vertexColors:true,roughness:0.96,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  });
  material.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec3 localPoint;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\nlocalPoint=position;");
    shader.fragmentShader=`
      varying vec3 localPoint;
      vec2 hashStone(vec2 p) {
        vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
        p3+=dot(p3,p3.yzx+33.33);
        return fract((p3.xx+p3.yz)*p3.zy);
      }
      float stone(vec2 p) {
        vec2 cell=floor(p),q=fract(p);
        float a=10., b=10.,tone=0.;
        for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
          vec2 k=vec2(float(x),float(y));
          vec2 seed=hashStone(cell+k);
          vec2 v=k+.15+.7*seed-q;
          float d=dot(v,v);
          if(d<a){ b=a;a=d;tone=.42+.85*seed.x-.35*v.y+.19*v.x; }
          else b=min(d,b);
        }
        return mix(.18,tone,smoothstep(.0,.13,b-a));
      }
    `+shader.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      vec2 p = localPoint.xz;
      float px=max(length(dFdx(p)),length(dFdy(p)));
      float grain=hashStone(floor(p*14.)).x;
      if(vColor.r<.46){
        float rocks=stone(p*.87);
        diffuseColor.rgb*=mix(rocks,.77,smoothstep(.28,1.4,px))*(.91+.18*grain);
      }else{
        vec2 seams=abs(fract(p/4.)-.5);
        diffuseColor.rgb*=.89+.14*grain-.20*smoothstep(.487,.50,max(seams.x,seams.y));
      }
    `);
  };
  return material;
}
