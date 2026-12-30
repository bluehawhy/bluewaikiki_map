// A single view-space projection for the street, sun and reflected scene.
const common = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 size;
uniform float travel, dusk, bridge, yaw;
uniform sampler2D atlas;
float focal(){return max(size.y*.83,size.x*.65);}
float horizon(){return size.x>size.y? .56:.537;}
float noise2(vec2 p){
  return textureLod(atlas,vec2(.501)+fract(p/1024.)*.498,0.).r;
}
vec3 sunDir(){return normalize(mix(vec3(.83,.86,.37),vec3(.141,.054,1.),dusk));}
vec3 haze(){return mix(vec3(.83,.875,.89),vec3(1.,.788,.619),dusk);}
vec3 sky(vec3 ray) {
  float a=max(0.,ray.y);
  vec3 c=mix(haze(),mix(vec3(.19,.46,.73),vec3(.24,.32,.55),dusk),1.-exp(-a*3.15));
  float sun=distance(ray,sunDir());
  vec2 p=ray.xz/(.025+a)*2.75+vec2(59.,97.+travel*.00068);
  float n=noise2(p)*.48+noise2(p*2.2)*.25+noise2(p*4.6)*.155+noise2(p*9.8)*.08+noise2(p*19.)*.035;
  float cloud=smoothstep(.49,.72,n)*smoothstep(.01,.17,a);
  c=mix(c,mix(vec3(.98,.98,.99),vec3(1.,.768,.658),dusk),cloud*(.84-.47*dusk));
  c+=vec3(1.,.77,.39)*(.43*exp(-sun*15.)+.18*exp(-sun*3.))*dusk;
  c+=vec3(.36,.49,.78)*dusk*(1.-smoothstep(.008,.011,sun));
  return c;
}
`;
export const screenVertex=common+`
out vec2 uv;
void main(){
  uv=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
  gl_Position=vec4(uv*2.-1.,.999999,1.);
}`;
export const skyFragment=common+`
out vec4 pixel;
void main(){
  vec2 p=(gl_FragCoord.xy-size*vec2(.5,horizon()))/focal();
  vec3 ray=normalize(vec3(p.x+yaw,p.y,1.));
  pixel=vec4(sky(ray),1.);
}`;
export const worldVertex=common+`
layout(location=0) in vec3 vertex;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 tint;
layout(location=3) in vec3 surface;
layout(location=4) in vec2 motion;
out vec3 world,eye,n,color;
out vec2 uv;
flat out int kind;
uniform bool localRoad;
uniform float offsets[65];
float bend(float z){
  if(localRoad){
    float t=clamp(z*.1,0.,64.);
    int k=min(int(t),63);
    return mix(offsets[k],offsets[k+1],t-float(k))+(z*.1-t)*(offsets[k+1]-offsets[k]);
  }
  return mix(16.*sin(z*.006-.92),-11.*sin(z*.004+1.74),bridge);
}
void main(){
  world=vertex;
  world.z+=motion.y+motion.x*travel;
  float z=world.z-travel;
  float curve=bend(world.z)-bend(travel)-z*(bend(travel+6.)-bend(travel-6.))/12.;
  float bounce=.007*sin(travel*1.7)+.01*sin(.36*travel);
  eye=vec3(world.x+curve+.21-.09*sin(.09*travel),world.y-1.54-bounce,z);
  vec2 plane=(eye.xy-vec2(yaw*z,0.))*focal()*2./size;
  gl_Position=vec4(plane+vec2(0.,(horizon()*2.-1.)*z),z*1.00013-.32,z);
  n=normal;color=tint;uv=surface.yz;kind=int(surface.x);
}`;
const edges=`float line(float x,float w){
  float f=max(.001,fwidth(x)*.57);
  return 1.-smoothstep(w-f,w+f,abs(x));
}
`;
const surfaceFragment=common+edges+`
in vec3 world,eye,n,color;
in vec2 uv;
flat in int kind;
out vec4 pixel;
#ifdef MAP_STREET
uniform float shineEnabled;
uniform float night;
#endif
float hash(vec2 a){return fract(sin(dot(mod(a,207.),vec2(41.1,84.3)))*5781.42);}
float shade(){
  // Afternoon light broken up by blocks on the right of the avenue.
  float z=world.z-world.x*.48;
  float s=smoothstep(9.,9.32,abs(mod(z+26.,77.)-38.5));
  return (1.-bridge)*s*(1.-smoothstep(7.,13.,world.x+sin(z*.082)*13.));
}
void main(){
  vec3 v=normalize(eye),N=faceforward(normalize(n),v,normalize(n));
  vec3 r=reflect(v,N),L=sunDir();
  float lit=max(dot(N,L),0.);
  vec3 ambient=mix(vec3(.69,.76,.86),vec3(.50,.47,.57),dusk);
  vec3 direct=mix(vec3(.51,.464,.385),vec3(.95,.55,.265),dusk);
  vec3 light=ambient+direct*lit;
  vec3 c=color*light;
  float alpha=1.;
  if(kind==1){
    #ifdef MAP_STREET
    float x=uv.x;
    if(shineEnabled<.5) r=vec3(0.,.25,1.);
    #else
    float x=abs(n.x)>.5?world.z:world.x;
    #endif
    vec2 p=vec2(x*.69,world.y*.286);
    vec2 id=floor(p),q=fract(p);
    float style=fract(color.r*17.);
    float frame=max(line(q.x-.5,style>.54?.04:.021),line(q.y-.5,.058));
    float wide=max(line(fract(p.x*.25)-.5,.011),line(q.y-.375,.066));
    float blind=hash(id);
    float shine=clamp(.6+.5*r.y-.21*noise2(vec2(r.x*8.+r.z*4.,r.y*9.)),.18,.95);
    vec3 glass=color*vec3(.61,.8,.94)*shine;
    glass+=.078*blind+.067*sin(9.*r.x+world.y*.035);
    if(blind>.82 && q.y<blind-.22)glass=mix(glass,vec3(.93,.94,.93),.32);
    if(style<.2)wide=max(line(q.x-.5,.091),line(q.y-.5,.15));
    vec3 wall=mix(glass,vec3(.77,.8,.82),frame*.65);
    wall=mix(wall,mix(color,vec3(.94),.61),wide);
    c=mix(wall,glass*.65+color*.35,smoothstep(.18,.69,fwidth(p.x)))*light;
    if(dusk>.5&&blind>.93)c+=vec3(.69,.41,.13)*(1.-max(wide,frame));
    c*=.58+.42*smoothstep(0.,12.,world.y);
  } else if(kind==2 || kind==4){
    #ifdef MAP_STREET
    vec2 p=uv;
    #else
    vec2 p=world.xz;
    #endif
    float grit=noise2(p*155.)-.5;
    float grain=noise2(p*18.)-.5;
    float stripe=sin(p.x*3.49+.07*sin(p.y*.27));
    vec3 asphalt=color*(.965+stripe*.046+grit*.154+grain*.087+.09*(noise2(p*1.74)-.5));
    c=asphalt*(ambient+mix(vec3(.34,.324,.29),vec3(.175,.094,.048),dusk)*(1.-shade()));
    c*=1.-.34*shade();
    if(kind==2) {
      #ifdef MAP_STREET
      c+=vec3(.09,.095,.105)*pow(1.-abs(v.y),4.)*shineEnabled;
      #else
      c+=vec3(.09,.095,.105)*pow(1.-abs(v.y),4.);
      #endif
      c+=vec3(.59,.293,.138)*dusk*exp(-abs(r.x-L.x)*12.-abs(r.y-L.y)*10.)*(.69+.6*grain);
    }
  } else if(kind==3){
    c=vec3(.034,.05,.069)+sky(r)*(.04+.21*smoothstep(.01,.7,r.y));
    c+=vec3(.15)*line(fract(world.y*31.)-.5,.035)*.37;
  } else if(kind==5){
    c=color*(color.r>.99?1.45:1.12);
  } else if(kind==6||kind==7){
    vec4 tex=texture(atlas,uv);
    if(tex.a<.41)discard;
    c=tex.rgb*(ambient+direct*(kind==6?.48:.38));
  } else if(kind==8){
    c=vec3(.016,.018,.034);
    alpha=(1.-smoothstep(.235,.5,length(uv-.5)))*.81;
    #ifdef MAP_STREET
    if(world.y>.1) alpha*=.37;
    #endif
  } else if(kind==9){
    c=color*ambient+.08*noise2(world.xz*vec2(.7,3.));
    c+=vec3(1.,.55,.25)*dusk*exp(-abs(v.x-L.x)*16.);
  } else if(kind==10){
    float f=pow(1.-abs(dot(N,v)),3.);
    c=mix(c,sky(r),.047+.19*f);
    c+=direct*pow(max(0.,dot(L,r)),36.);
  }
  float fog=1.-exp(-length(eye)*mix(.00315,.00132,bridge));
  vec3 distanceColor=mix(haze(),vec3(.63,.57,.63),dusk*.65);
  c=mix(c,distanceColor,fog);
  c+=vec3(1.,.62,.25)*dusk*.21*exp(-distance(v,L)*11.);
  #ifdef MAP_STREET
  if(night>.5 && kind!=5) c*=vec3(.28,.34,.46);
  pixel=vec4(c*alpha,alpha);
  #else
  pixel=vec4(c,alpha);
  #endif
}`;
export const worldFragment=surfaceFragment;
export const streetFragment=surfaceFragment.replace('#version 300 es','#version 300 es\n#define MAP_STREET');
export const streetSky=common+`
uniform float pitch;
uniform float bearing;
uniform float lens;
out vec4 pixel;
void main(){
  vec2 p=(gl_FragCoord.xy-.5*size)/lens;
  float up=p.y*sin(pitch)-cos(pitch);
  if(up<0.)discard;
  float forward=sin(pitch)+p.y*cos(pitch);
  vec3 ray=normalize(vec3(p.x*cos(bearing)+forward*sin(bearing),up,forward*cos(bearing)-p.x*sin(bearing)));
  pixel=vec4(sky(ray),1.);
}`;
export const finishFragment=common+edges+`
in vec2 uv;
uniform sampler2D scene;
out vec4 pixel;
void main(){
  vec2 p=uv;
  float x=p.x-.5;
  float hood=mix(.348,.256,smoothstep(.6,1.65,size.x/size.y))-.07*x*x+.022*x;
  float base=hood-.067+.012*x;
  vec3 c=texture(scene,p).rgb;
  if(p.y<hood){
    vec2 q=vec2(.5+x*(.94+1.1*(hood-p.y)),horizon()-.027+(hood-p.y)*2.46+.13*x*x);
    vec3 refl=texture(scene,q).rgb;
    c=vec3(.048,.072,.091)+refl*mix(.75,.92,dusk);
    c+=.082*line(abs(x)-.39+(.31-p.y)*.64,.0035);
    c*=1.-.3*smoothstep(.36,.55,abs(x));
    c+=vec3(.21)*line(p.y-hood,.0014);
    if(p.y<base){
      float t=base-p.y;
      c=vec3(.036,.052,.075)+vec3(.085,.102,.119)*exp(-t*25.);
      c*=.58+.42*smoothstep(.003,.011,t);
      c+=vec3(.11)*line(t-.014,.0016);
      c+=vec3(.36,.425,.46)*line(t-.029,.0011);
      c+=vec3(.045)*line(t-.032,.0021);
      c+=.026*noise2(p*size);
    }
  }
  c*=1.-.29*dot(p-.5,p-.5);
  c+=.012*(noise2(p*size)-.5);
  pixel=vec4(c,1.);
}`;
