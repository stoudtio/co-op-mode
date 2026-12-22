import * as T from 'three';

// Keep the hand-painted values through a turn, with a warm grazing light
// to separate the silhouette from the foundry.
export function paint(map?: T.Texture) {
  return new T.ShaderMaterial({
    vertexColors: true,
    defines: map ? { PORTRAIT: 1 } : {},
    uniforms: { portrait: { value: map ?? null } },
    vertexShader: `
      varying vec3 shade, norm, view;
      varying vec2 st;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        norm=normalMatrix*normal;
        view=-p.xyz;
        shade=color;
        st=uv;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 shade, norm, view;
      varying vec2 st;
      uniform sampler2D portrait;
      void main(){
        vec3 n=normalize(norm);
        float facing=clamp(dot(n,normalize(view)),0.,1.);
        float edge=1.-facing;
        float light=dot(n,vec3(-.46,.8,.39));
        vec3 rgb=shade;
        #ifdef PORTRAIT
          rgb*=texture2D(portrait,st).rgb;
          rgb*=mix(vec3(1.),vec3(.38,.14,.09),smoothstep(.02,.76,edge));
          rgb+=vec3(1.,.64,.28)*pow(edge,5.)*(.42+.41*n.y);
        #else
          // Soft brush marks follow the sweep. Fade fine detail on small figures.
          float fiber=st.x*16.+1.4*sin(4.*st.y+st.x*2.);
          float grain=.069*sin(fiber)*(1.-smoothstep(.7,3.,fwidth(fiber)));
          rgb*=.97+grain+.16*light;
          rgb+=vec3(1.,.56,.18)*edge*edge*edge*(.16+.14*n.y)*(.4+.6*st.y);
        #endif
        gl_FragColor=vec4(rgb,1.);
        #include <colorspace_fragment>
      }`,
  });
}
