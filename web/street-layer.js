import {streetCrossings} from './road-paint.js?v=stable4';
import {streetBlocks} from './road-visibility.js?v=lanes3';
import {atlas} from './drive/atlas.js';
import {streetModels} from './drive/world.js?v=street-1231b';
import {screenVertex,streetSky,streetFragment} from './drive/shaders.js?v=street-1231b';
import {mercator,metre,streetScene} from './street-scene.js?v=stable4';
import {enrichedRoads} from './osm-lanes.js?v=lanes3';

const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 tint;
layout(location=3) in vec3 surface;
layout(location=4) in vec4 placement;
out vec3 world,eye,n,color;
out vec2 uv;
flat out int kind;
uniform mat4 clip;
uniform vec3 camera;
uniform vec2 facing;
uniform bool traffic;
void main(){
  kind=int(surface.x);
  vec2 dir=placement.zw;
  vec2 right=vec2(dir.y,-dir.x);
  vec2 offset=position.x*right+position.z*dir;
  if(kind==6) offset=position.x*vec2(facing.y,-facing.x)+position.z*dir;
  world=vec3(placement.x+offset.x,position.y,placement.y+offset.y);
  eye=world-camera;
  n=vec3(normal.x*right.x+normal.z*dir.x,normal.y,normal.x*right.y+normal.z*dir.y);
  uv=surface.yz;
  color=tint;
  gl_Position=clip*vec4(world,1.);
  // Bias the glass just ahead of the matching extrusion without lifting
  // the wall or pulling a distant facade through a nearer roof.
  if(kind==1) gl_Position.z-=min(.000003*gl_Position.w,.0015);
  // Cull a whole nearby vehicle before it fills the driver's field of view.
  vec2 delta=placement.xy-camera.xz;
  bool obstructs=traffic && abs(dot(delta,vec2(facing.y,-facing.x)))<2.3 && length(delta)<12.;
  if(camera.y<7. && kind!=1 && kind!=2 && kind!=4 && (length(delta)<4. || obstructs))
    gl_Position=vec4(2.,2.,2.,1.);
}`;

// Apply translation in double precision before uploading to avoid jitter at zoom 20.
function matrix(m,{unit,origin:[x,y]}) {
  const out=new Float32Array(16);
  for(let i=0;i<4;i++){
    out[i]=m[i]*unit;
    out[4+i]=m[8+i]*unit;
    out[8+i]=-m[4+i]*unit;
    out[12+i]=m[12+i]+m[i]*x+m[4+i]*y;
  }
  return out;
}

function renderer(gl) {
  const dispose=[];
  function program(vs,fs){
    const p=gl.createProgram();
    dispose.push(()=>gl.deleteProgram(p));
    for(const [type,code] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,code);
      gl.compileShader(shader);
      const error=gl.getShaderInfoLog(shader);
      gl.attachShader(p,shader);
      gl.deleteShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(error);
    }
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    const u={};
    for(const name of ['atlas','size','lens','bearing','pitch','clip','camera','facing','traffic','shineEnabled','night'])
      u[name]=gl.getUniformLocation(p,name);
    return {p,u};
  }
  function buffer(data) {
    const b=gl.createBuffer();
    dispose.push(()=>gl.deleteBuffer(b));
    gl.bindBuffer(gl.ARRAY_BUFFER,b);
    if(data)gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    return b;
  }
  function mesh(data){
    const vao=gl.createVertexArray();
    dispose.push(()=>gl.deleteVertexArray(vao));
    gl.bindVertexArray(vao);
    const vertices=buffer(data);
    for(let i=0;i<4;i++){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,3,gl.FLOAT,false,data?56:48,i*12);
    }
    const offsets=buffer();
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4,4,gl.FLOAT,false,16,0);
    gl.vertexAttribDivisor(4,1);
    gl.bindVertexArray(null);
    return {vao,vertices,offsets,count:data?.length/14,amount:0};
  }
  function setOffsets(batch,values){
    batch.amount=values.length/4;
    gl.bindBuffer(gl.ARRAY_BUFFER,batch.offsets);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(values),gl.DYNAMIC_DRAW);
  }
  const city=program(vertex,streetFragment),sky=program(screenVertex,streetSky);
  const sheet=gl.createTexture();
  dispose.push(()=>gl.deleteTexture(sheet));
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D,sheet);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,atlas(document.createElement('canvas')));
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  const {cars,trees,signal,board}=streetModels(),models={signal:mesh(signal),board:mesh(board)};
  cars.forEach((m,i)=>models['car'+i]=mesh(m));
  trees.forEach((m,i)=>models['tree'+i]=mesh(m));
  const ground=mesh();
  setOffsets(ground,[0,0,0,1]);
  let current;
  function render(map,frame,scene,night,reflections){
    if(current!==scene){
      gl.bindBuffer(gl.ARRAY_BUFFER,ground.vertices);
      gl.bufferData(gl.ARRAY_BUFFER,scene.vertices,gl.DYNAMIC_DRAW);
      ground.count=scene.vertices.length/12;
      for(const [name,m] of Object.entries(models))setOffsets(m,scene.instances[name]||[]);
      current=scene;
    }
    const rad=Math.PI/180, pitch=map.getPitch()*rad, bearing=map.getBearing()*rad;
    const [x,y]=mercator(map.getCenter()), tx=Math.sin(bearing),tz=Math.cos(bearing);
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    const focal=.5/Math.tan(map.getVerticalFieldOfView()*rad*.5);
    const distance=focal*map.getContainer().clientHeight/(512*2**map.getZoom()*metre(map.getCenter().lat));
    const ahead=distance*Math.sin(pitch);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,sheet);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    if(!night && pitch>Math.PI*.5-.5/focal){
      gl.useProgram(sky.p);
      gl.uniform2f(sky.u.size,w,h);
      gl.uniform1f(sky.u.lens,h*focal);
      gl.uniform1f(sky.u.pitch,pitch);
      gl.uniform1f(sky.u.bearing,bearing);
      gl.uniform1i(sky.u.atlas,0);
      gl.drawArrays(gl.TRIANGLES,0,3);
    }
    const {p,u}=city;
    gl.useProgram(p);
    gl.uniform1i(u.atlas,0);
    gl.uniform1f(u.night,Number(night));
    gl.uniform1f(u.shineEnabled,Number(reflections));
    gl.uniformMatrix4fv(u.clip,false,matrix(frame.defaultProjectionData.mainMatrix,scene));
    gl.uniform2f(u.facing,tx,tz);
    gl.uniform3f(u.camera,(x-scene.origin[0])/scene.unit-tx*ahead,distance*Math.cos(pitch),
      (scene.origin[1]-y)/scene.unit-tz*ahead);
    gl.uniform1i(u.traffic,0);
    gl.bindVertexArray(ground.vao);
    // Keep the illuminated shop fronts and wet street materials at night.
    if(!night) {
      // Do not put opaque glass back over a cutaway. Avoid drawing stale
      // wall ranges after the neighbourhood was rebuilt on a tile change.
      const data=streetBlocks(map);
      if(data && data===scene.blocks) {
        let first=0;
        for(const wall of scene.walls) {
          if(!data.hidden.has(wall.id)) continue;
          if(wall.start>first) gl.drawArraysInstanced(gl.TRIANGLES,first,wall.start-first,1);
          first=wall.end;
        }
        if(scene.wallCount>first) gl.drawArraysInstanced(gl.TRIANGLES,first,scene.wallCount-first,1);
      }
      if(ground.count>scene.wallCount)
        gl.drawArraysInstanced(gl.TRIANGLES,scene.wallCount,ground.count-scene.wallCount,1);
    }
    for(const [name,batch] of Object.entries(models)){
      if(!batch.amount)continue;
      gl.uniform1i(u.traffic,name.startsWith('car')?1:0);
      gl.bindVertexArray(batch.vao);
      gl.drawArraysInstanced(gl.TRIANGLES,0,batch.count,batch.amount);
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER,null);
    gl.bindTexture(gl.TEXTURE_2D,null);
  }
  return {render,destroy(){dispose.forEach(fn=>fn());}};
}

export function attachStreetLayer(map) {
  const id='bw-drive-streets';
  let active=false,night=false,reflections=true,timer,scene,gpu,failed=false;
  function refresh() {
    timer=undefined;
    if(!active || failed || map.isMoving() || !map.getSource('openmaptiles'))return;
    const blocks=streetBlocks(map);
    const buildings=blocks?.blocks??map.querySourceFeatures('openmaptiles',{sourceLayer:'building'});
    const roads=enrichedRoads(map);
    if(!roads.length && !buildings.length && !map.isSourceLoaded('openmaptiles'))return;
    scene=streetScene(map.getCenter(),roads,buildings,streetCrossings(map));
    scene.blocks=blocks;
    map.triggerRepaint();
  }
  function schedule(){
    if(active && timer===undefined && !failed)timer=setTimeout(refresh,160);
  }
  const onData=e=>{if((e.sourceId==='openmaptiles' || e.sourceId==='bw-road-paint' || e.sourceId==='bw-street-blocks' && scene?.blocks!==streetBlocks(map)) && e.sourceDataType==='content')schedule();};
  const layer={
    id,type:'custom',renderingMode:'3d',
    render(gl,frame){
      if(!active || !scene || failed || map.getZoom()<17.4)return;
      try {
        gpu??=renderer(gl);
        gpu.render(map,frame,scene,night,reflections);
      } catch(error) {
        failed=true;
        gl.bindVertexArray(null);
        console.warn('Street details unavailable, keeping vector streets',error);
      }
    },
    onRemove(){gpu?.destroy();gpu=undefined;},
  };
  function setActive(value){
    active=value;
    clearTimeout(timer);timer=undefined;
    if(!active){
      scene=undefined;
      if(map.getLayer(id))map.removeLayer(id);
      return;
    }
    if(!map.getLayer(id))map.addLayer(layer,map.getLayer('major-place-labels')?'major-place-labels':undefined);
    schedule();
  }
  function restore(){gpu=undefined;failed=false;schedule();}
  map.on('moveend',schedule);
  map.on('sourcedata',onData);
  map.on('webglcontextrestored',restore);
  return {setActive, lighting(isNight,shiny){night=isNight;reflections=shiny;map.triggerRepaint();},
    destroy(){
      setActive(false);
      map.off('moveend',schedule);
      map.off('sourcedata',onData);
      map.off('webglcontextrestored',restore);
    }};
}
