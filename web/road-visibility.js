// Capture the map immediately before and after the road layers. The difference
// is the actual projected road coverage, including widths, one-way dividers
// and bends. A far-depth pass then blends it through only nearer 3D surfaces.
// No readPixels, per-feature IDs or geometry queries during pinch/rotation.
export const BEFORE_ROADS='bw-before-roads';
export const REVEAL_ROADS='bw-reveal-roads';
const AFTER_ROADS='bw-after-roads';
const vertex=`#version 300 es
void main(){
  vec2 corner=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
  gl_Position=vec4(corner*2.-1.,1.,1.);
}`;
const fragment=`#version 300 es
precision highp float;
uniform sampler2D beforeRoads, afterRoads;
uniform float strength;
out vec4 pixel;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  vec3 base=texelFetch(beforeRoads,p,0).rgb;
  vec4 road=texelFetch(afterRoads,p,0);
  vec3 delta=abs(road.rgb-base);
  float coverage=smoothstep(.004,.045,max(delta.r,max(delta.g,delta.b)));
  pixel=road*(strength*coverage);
}`;

function createPass(gl) {
  const program=gl.createProgram();
  for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
    const error=gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(error);
  }
  const textures=[gl.createTexture(),gl.createTexture()];
  const uniforms=['beforeRoads','afterRoads','strength'].map(name=>gl.getUniformLocation(program,name));
  let width=0,height=0,stage=0;
  function capture(index) {
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    if (!w || !h || (index===1 && stage!==1)) return;
    gl.activeTexture(gl.TEXTURE0);
    if (width!==w || height!==h) {
      width=w;height=h;
      for (const tex of textures) {
        gl.bindTexture(gl.TEXTURE_2D,tex);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      }
    }
    gl.bindTexture(gl.TEXTURE_2D,textures[index]);
    gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,w,h);
    gl.bindTexture(gl.TEXTURE_2D,null);
    stage=index+1;
  }
  function draw(strength) {
    if (stage!==2) return;
    stage=0;
    gl.useProgram(program);
    gl.bindVertexArray(null);
    textures.forEach((tex,i)=>{
      gl.activeTexture(gl.TEXTURE0+i);
      gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.uniform1i(uniforms[i],i);
    });
    gl.uniform1f(uniforms[2],strength);
    // MapLibre reserves the far end of the depth buffer for the basemap.
    // Only pixels written by extruded buildings/walls pass GREATER.
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.GREATER);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
    gl.bindTexture(gl.TEXTURE_2D,null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,null);
  }
  return {capture,draw,destroy(){
    for (const tex of textures) gl.deleteTexture(tex);
    gl.deleteProgram(program);
  }};
}

export function installRoadVisibility(map) {
  if (!map.getLayer('local-roads-border') || map.getLayer(REVEAL_ROADS)) return;
  let pass,failed=false;
  const release=()=>{pass?.destroy();pass=undefined;};
  const reset=()=>{pass=undefined;failed=false;};
  const steps=[
    [BEFORE_ROADS,'local-roads-border'],
    [AFTER_ROADS,'bw-selected-building-fill'],
    [REVEAL_ROADS,'major-place-labels'],
  ];
  for (const [i,[id,before]] of steps.entries()) {
    map.addLayer({
      id,type:'custom',renderingMode:'3d',
      onAdd(){if (i===0) map.on('webglcontextrestored',reset);},
      onRemove(){if (i===0) {map.off('webglcontextrestored',reset);release();}},
      render(gl) {
        const pitch=map.getPitch();
        if (pitch<1 || map.getZoom()<14 || failed) {
          if (i===0 && pass) release();
          return;
        }
        try {
          if (i===0) pass??=createPass(gl);
          if (i<2) pass?.capture(i);
          else pass?.draw(.68*Math.min(1,pitch/18));
        } catch(error) {
          failed=true;
          release();
          console.warn('Road visibility layer unavailable',error);
        }
      },
    },map.getLayer(before)?before:undefined);
  }
}
