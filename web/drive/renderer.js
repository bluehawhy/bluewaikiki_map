import {atlas} from './atlas.js';
import {buildWorld} from './world.js';
import {screenVertex, skyFragment, worldVertex, worldFragment, finishFragment} from './shaders.js';

export function createRenderer(canvas) {
  const gl=canvas.getContext('webgl2',{antialias:false,alpha:false,depth:false});
  if(!gl)throw Error('WebGL 2를 사용할 수 없어요.');
  function program(vertex,fragment){
    const p=gl.createProgram();
    for(const [kind,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const shader=gl.createShader(kind);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(p,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    const uniforms={};
    for(const name of ['travel','yaw','dusk','bridge','size','atlas','scene'])uniforms[name]=gl.getUniformLocation(p,name);
    return {p,uniforms};
  }
  const sky=program(screenVertex,skyFragment),world=program(worldVertex,worldFragment);
  const finish=program(screenVertex,finishFragment);
  const sheet=gl.createTexture(),scene=gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D,sheet);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,atlas(document.createElement('canvas')));
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  const frame=gl.createFramebuffer(),depth=gl.createRenderbuffer();
  const vao=gl.createVertexArray(),buffer=gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  for(let i=0;i<5;i++){
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,i===4?2:3,gl.FLOAT,false,56,i*12);
  }
  gl.bindVertexArray(null);
  let width,height,batches,route;
  function select(next){
    route=next;
    gl.useProgram(world.p);
    gl.uniform1i(gl.getUniformLocation(world.p,'localRoad'),route.local?1:0);
    if(route.local)gl.uniform1fv(gl.getUniformLocation(world.p,'offsets[0]'),
      Float32Array.from({length:65},(_,i)=>route.offset(i*10)));
    const meshes=buildWorld(route);
    let cursor=0;
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,meshes.reduce((n,m)=>n+m.vertices.byteLength,0),gl.STATIC_DRAW);
    batches=meshes.map(({vertices,start,stop,moving})=>{
      gl.bufferSubData(gl.ARRAY_BUFFER,cursor*56,vertices);
      const batch={start,stop,speed:moving?vertices[12]:0,first:cursor,count:vertices.length/14};
      cursor+=batch.count;
      return batch;
    });
  }
  function resize(){
    const ratio=Math.min(devicePixelRatio||1,2,Math.sqrt(1450000/(canvas.clientWidth*canvas.clientHeight)));
    const w=Math.max(1,Math.round(canvas.clientWidth*ratio)),h=Math.max(1,Math.round(canvas.clientHeight*ratio));
    if(w===width && h===height)return;
    canvas.width=width=w;canvas.height=height=h;
    gl.viewport(0,0,w,h);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,scene);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,scene,0);
    gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete drive framebuffer');
  }
  function draw(travel,dusk,yaw) {
    resize();
    function use({p,uniforms:u}){
      gl.useProgram(p);
      gl.uniform2f(u.size,width,height);
      gl.uniform1f(u.travel,travel);
      gl.uniform1f(u.dusk,Number(dusk));
      gl.uniform1f(u.bridge,Number(route.bridge));
      gl.uniform1f(u.yaw,yaw);
      gl.uniform1i(u.atlas,0);
      gl.uniform1i(u.scene,1);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    use(sky);
    gl.drawArrays(gl.TRIANGLES,0,3);
    use(world);
    gl.bindVertexArray(vao);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    for(const batch of batches){
      const z=(1-batch.speed)*travel;
      if(batch.stop>=z-4 && batch.start<=z+(batch.speed?300:1300))gl.drawArrays(gl.TRIANGLES,batch.first,batch.count);
    }
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    use(finish);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  return {select,draw,destroy(){
    for(const {p} of [world,sky,finish])gl.deleteProgram(p);
    gl.deleteVertexArray(vao);gl.deleteBuffer(buffer);gl.deleteTexture(sheet);gl.deleteTexture(scene);
    gl.deleteRenderbuffer(depth);gl.deleteFramebuffer(frame);
  }};
}
