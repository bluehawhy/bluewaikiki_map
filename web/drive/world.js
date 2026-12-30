// Coordinates in metres, +z forward, +x right. Vertex batches stay on the GPU while driving.
const {sin,cos,PI}=Math;
const BODY=0, WALL=1, ROAD=2, GLASS=3, PAINT=4, LAMP=5, LEAVES=6, SIGN=7, SHADE=8, SEA=9, METAL=10;
const steel=0x9fa9b1, ivory=0xe5e4dc, black=0x151b23;
// Map mode reuses these meshes without generating the fictional drive route.
export function streetModels() {
  return buildWorld({lanes: 1, opposing: 0, length: 0, modelsOnly: true});
}

export function buildWorld({bridge, lanes, opposing, length, local, modelsOnly = false}) {
  let seed=1738;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  const pick=a=>a[Math.floor(rand()*a.length)];
  const end=length+(bridge?660:490);
  const lane=3.6, driver=Math.floor((lanes-1)/2);
  const divider=-lane*(driver+.5), left=divider-lane*opposing-1, right=divider+lane*lanes+1;
  const mid=(left+right)/2, width=right-left;
  const batches=[];
  let data=[], speed=0, origin=0, dir=1;
  function flush(start,stop,moving=false) {
    if(data.length)batches.push({start,stop,moving,vertices:new Float32Array(data)});
    data=[];
  }
  // One interleaved vertex layout for static structures, moving traffic and textured quads.
  function face(a,b,c,d,color,material=BODY,uv=[0,0,1,1]) {
    const u=b[0]-a[0],v=b[1]-a[1],w=b[2]-a[2];
    const i=d[0]-a[0],j=d[1]-a[1],k=d[2]-a[2];
    let nx=v*k-w*j,ny=w*i-u*k,nz=u*j-v*i;
    const m=Math.hypot(nx,ny,nz)||1;
    nx/=m;ny/=m;nz/=m;
    const r=(color>>16)/255,g=(color>>8&255)/255,bl=(color&255)/255;
    function push(p,s,t){
      data.push(p[0],p[1],p[2],nx,ny,nz,r,g,bl,material,s,t,speed,origin);
    }
    const [l,t,h,f]=uv;
    push(a,l,t);push(b,h,t);push(c,h,f);push(a,l,t);push(c,h,f);push(d,l,f);
  }
  function box(x,y,z,w,h,d,col,mat=BODY) {
    const a=x-w/2,b=x+w/2,l=y-h/2,r=y+h/2,s=z-d/2,t=z+d/2;
    face([a,r,s],[b,r,s],[b,l,s],[a,l,s],col,mat);
    face([b,r,t],[a,r,t],[a,l,t],[b,l,t],col,mat);
    face([a,r,t],[a,r,s],[a,l,s],[a,l,t],col,mat);
    face([b,r,s],[b,r,t],[b,l,t],[b,l,s],col,mat);
    face([a,r,t],[b,r,t],[b,r,s],[a,r,s],col,mat);
    if(l>.15)face([a,l,s],[b,l,s],[b,l,t],[a,l,t],col,mat);
  }
  function beam(a,b,r,col,n=5) {
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
    const m=Math.hypot(dx,dy,dz),q=Math.hypot(dx,dy);
    if(m<.001)return;
    const u=q?[-dy/q,dx/q,0]:[1,0,0],v=[-dz*u[1]/m,dz*u[0]/m,q/m];
    const point=(p,t)=>p.map((x,k)=>x+r*(u[k]*cos(t)+v[k]*sin(t)));
    for(let i=0;i<n;i++){
      const s=i*2*PI/n,t=(i+1)*2*PI/n;
      face(point(a,s),point(a,t),point(b,t),point(b,s),col,METAL);
    }
  }
  function flat(x,z,w,d,y,col,mat=PAINT) {
    const a=x-w/2,b=x+w/2,s=z-d/2,t=z+d/2;
    face([a,y,t],[b,y,t],[b,y,s],[a,y,s],col,mat);
  }
  function sign(x,y,z,w,h,id,side=0){
    const l=side?0:w/2,d=side*w/2;
    const u=(id%4)*.25,v=id<8?Math.floor(id/4)*.125:.25+Math.floor((id-8)/4)*.0625;
    face([x-l,y+h/2,z-d],[x+l,y+h/2,z+d],[x+l,y-h/2,z+d],[x-l,y-h/2,z-d],
      ivory,SIGN,[u+.002,v+.002,u+.248,v+(id<8?.123:.0605)]);
  }
  function pole(x,z,s) {
    beam([x,0,z],[x,8,z],.087,steel);
    beam([x,8,z],[x+s*.3,8.42,z],.076,steel);
    beam([x+s*.3,8.42,z],[x+2.4*s,8.68,z],.062,steel);
    box(x+2.44*s,8.68,z,.88,.12,.33,0x7d8586);
    box(x+2.44*s,8.605,z,.76,.045,.3,ivory,LAMP);
    box(x,.42,z,.28,.84,.28,0x747e89);
  }
  function overhead(z,labels) {
    const x=bridge?mid:divider+lane*lanes/2;
    const span=Math.min(width-1,lanes*lane+1,labels.length*4.56);
    for(const a of [left-.14,right+.14])beam([a,0,z],[a,9.06,z],.175,steel);
    for(const y of [7.71,8.58])beam([left-.2,y,z],[right+.2,y,z],.087,steel);
    for(let a=left;a<right-1;a+=1.6)beam([a,7.71,z],[a+1.6,8.58,z],.046,steel,4);
    labels.forEach((id,i)=>{
      const a=x+span*((i+.5)/labels.length-.5), w=span/labels.length-.15;
      box(a,8.1,z-.22,w+.06,2.25,.14,0x475961);
      sign(a,8.1,z-.3,w,2.21,id);
    });
  }
  function intersection(z) {
    flat(mid,z,width+90,18,.004,0x555b65,ROAD);
    for(const s of [-1,1]){
      for(let x=left+1;x<right-.5;x+=.9)flat(x,z+s*7.3,.49,3.2,.017,ivory);
      flat(mid,z+s*10,width-.8,.38,.018,ivory);
      const a=s===1?right+.6:left-.6;
      beam([a,0,z+5*s],[a,7.12,z+5*s],.114,steel);
      beam([a,6.1,z+5*s],[mid,z+5*s],.095,steel);
      beam([a,7.04,z+5*s],[mid,z+5*s],.035,steel);
      for(const x of [(mid+a)*.5,mid+s*1.1]){
        box(x,5.83,z+5*s,1.76,.53,.27,black);
        for(let i=0;i<4;i++){
          box(x-.625+i*.417,5.83,z+5*s-.15,.32,.32,.05,i===3?0x3affb9:0x283537,i===3?LAMP:BODY);
          box(x-.625+i*.417,6.02,z+5*s-.23,.38,.05,.3,black);
        }
      }
    }
  }
  function tree(x,z) {
    const h=3.4+rand()*1.45;
    beam([x,0,z],[x,h,z],.135,0x64584b);
    for(let i=-1;i<=1;i++){
      const a=x+i*(.85+rand()*.4),y=h+rand(),w=1.5+rand()*.95;
      beam([x,h*.57,z],[a,y,z],.068,0x514838);
      const u=rand()<.5?0:.25;
      const b=z+rand()*.5;
      face([a-w,y+w,b],[a+w,y+w,b],[a+w,y-w,b],[a-w,y-w,b],ivory,LEAVES,[u,.5,u+.25,.75]);
    }
    flat(x,z,7.3,6,.19,black,SHADE);
  }
  function cityBlock(z) {
    intersection(z+60);
    for(const s of [-1,1]){
      const edge=s<0?left:right;
      box(edge+s*3,.08,z,6,.16,100,0xb7b6ae);
      box(edge+s*.08,.105,z,.24,.21,100,ivory);
      for(let i=-42;i<46;i+=12)tree(edge+s*(1.3+rand()*.7),z+i);
      for(let i=-34;i<=36;i+=34)pole(edge+s*.7,z+i,-s);
      for(let i=-36;i<=36;i+=24){
        const w=16+rand()*13,d=20+rand()*3;
        const x=edge+s*(6+rand()*3+w/2),b=z+i;
        const h=pick([12,15,21,24,32,52,68,84])*(z===60?.66:1);
        const col=pick([0x8bafc7,0x98aec1,0xd0c8b5,0x7197ab,0xa0b3bc,0xb2b7bb]);
        box(x,h/2,b,w,h,d,col,WALL);
        box(x,h+.24,b,w+.28,.48,d+.28,ivory);
        box(x,h+1,b,w*.56,2,d*.55,steel);
        const front=x-s*(w/2+.17);
        box(front,2.3,b,.40,4.6,d,0x3d505c,GLASS);
        for(let k=-9;k<=9;k+=3)box(front-s*.27,2.1,b+k,.25,4.2,.36,0xadacaa);
        for(let k=-7;k<=7;k+=7){
          sign(front-s*.4,4.32,b+k,6.8,1.2,8+Math.floor(rand()*16),s);
          if(h<35)sign(front-s*.4,8.12,b+k,6.6,1.05,8+Math.floor(rand()*16),s);
        }
        if(h<40)sign(x,4.3,b-d/2-.04,w*.55,1.36,8+Math.floor(rand()*16));
        const back=32+rand()*94;
        box(x+s*43,back/2,b,28,back,22,0xb6c2c9,WALL);
      }
    }
  }
  function suspension() {
    // Rounded portal and continuous parabolic main cables, in the same space as the road.
    const gap=480, first=315, radius=width/2+3;
    for(const z of [first,first+gap]){
      for(const s of [-1,1]) {
        const x=mid+s*radius;
        box(x,34,z,3.35,114,5.1,ivory,METAL);
        box(x,50,z-2.58,1.74,81,.18,0xb3bbc1,METAL);
        box(x,91.25,z,.7,.48,.7,0xff5536,LAMP);
      }
      for(let i=0;i<48;i++){
        const a=(i/24-1),b=(i/24-23/24);
        const top=t=>81.5+8.4*Math.pow(t,6);
        const low=t=>74.5-16*(1-Math.sqrt(Math.max(0,1-t*t)));
        const x=mid+radius*a,y=mid+radius*b;
        for(const p of [-2.51,2.51])face([x,top(a),z+p],[y,top(b),z+p],[y,low(b),z+p],[x,low(a),z+p],ivory,METAL);
        for(const f of [top,low])face([x,f(a),z-2.51],[y,f(b),z-2.51],[y,f(b),z+2.51],[x,f(a),z+2.51],0x989fb0);
      }
    }
    const height=z=>z<first?3+86*(z/first)**2:z>first+gap?3+86*((first+gap+315-z)/315)**2:11+78*((z-first-gap/2)/(gap/2))**2;
    for(const s of [-1,1])for(let z=0;z<first+gap+315;z+=5){
      const x=mid+radius*s;
      beam([x,height(z),z],[x,height(z+5),z+5],.36,ivory);
      if(z%15===0)beam([x,0,z],[x,height(z),z],.087,steel,4);
    }
  }
  if (modelsOnly) {
    const model = draw => {
      data = [];
      draw();
      return new Float32Array(data);
    };
    const cars = [0xf6f5f0,0x273340,0x8d9dab,0x315278,0xbbc0c6,0x782d30]
      .map((color,i) => model(() => vehicle(0,color,i%2)));
    const trees = [0,1,2].map(() => model(() => tree(0,0)));
    const signal = model(() => {
      beam([0,0,0],[0,6.4,0],.11,steel);
      beam([0,6.1,0],[-6.2,6.1,0],.085,steel);
      for(const x of [-2.2,-5.3]){
        box(x,5.8,0,1.7,.51,.28,black);
        for(let i=0;i<4;i++){
          box(x-.6+i*.4,5.8,-.15,.3,.3,.04,i===3?0x3affb9:0x283537,i===3?LAMP:BODY);
          box(x-.6+i*.4,5.99,-.23,.36,.05,.29,black);
        }
      }
    });
    const board = model(() => {
      beam([0,0,0],[0,8,0],.14,steel);
      beam([0,7.55,0],[-5.9,7.55,0],.10,steel);
      box(-3.5,7.55,-.19,4.6,2.28,.16,steel);
      sign(-3.5,7.55,-.29,4.5,2.2,7);
    });
    return {cars, trees, signal, board};
  }
  for(let z=-60;z<end;z+=120){
    for(let i=-60;i<60;i+=10){
      const b=z+i+5;
      flat(mid,b,width+.1,10,0,0x555e6b,ROAD);
      for(const x of [left+.4,right-.4])flat(x,b,.16,10,.012,ivory);
      if(!bridge && Math.abs(i+5)>49)continue;
      for(let l=1;l<lanes+opposing;l++){
        const x=left+1+l*lane;
        if(l===opposing){
          for(const s of [-1,1])flat(x+s*.15,b,.15,10,.013,0xffbb30);
        }else flat(x,b,.145,bridge?5.5:4,.013,ivory);
      }
    }
    if(!bridge)cityBlock(z);
    else {
      for(const s of [-1,1]){
        const edge=s<0?left:right;
        for(let i=-60;i<60;i+=10){
          const b=z+i+5;
          box(edge,.19,b,.5,.38,10,0xa1a4af);
          for(const h of [.55,.84,1.14])box(edge,h,b,.18,.092,10,steel,METAL);
          for(let j=-5;j<5;j+=2.5)box(edge,.72,b+j,.14,.92,.13,steel,METAL);
          if((i+60)%30===0)pole(edge,z+i,-s);
        }
      }
    }
    flush(z-70,z+70);
  }
  if(bridge) {
    suspension();
    overhead(19,[3,5,4]);
    overhead(615,[5,4,3]);
    flat(mid,500,6000,6200,-39,0x527387,SEA);
    for(let i=0;i<360;i++){
      const x=(rand()-.5)*2250,h=rand()**2*123+13,z=420+rand()*1470;
      if(Math.abs(x)<130 && z<1450)continue;
      box(x,h/2-40,z,16+rand()*32,h,26,0x9ba9bd,WALL);
    }
  } else {
    const boards=local?[7]:[0,1,2].slice(0,lanes);
    for(let z=87;z<end;z+=360)overhead(z,boards);
  }
  flush(-200,end);
  function vehicle(x,col,suv) {
    const h=suv?1.73:1.44, half=suv ? .96 : .91;
    const body=(dx,y,z,w,t,d,c,m)=>box(x+dx,y,dir*z,w,t,d,c,m);
    flat(x,0,3.9,7.8,.031,0,SHADE);
    flat(x,0,2.9,6.5,.033,0,SHADE);
    body(0,.31,0,half*1.94,.28,4.35,black);
    // Cross sections from rear bumper to roof, then down the windshield.
    const profile=[[-2.28,.28,.94],[-2.34,.52,1],[-2.28,.91,.99],[-2.16,1,.95],
      [suv?-2.08:-1.5,1.05,.94],[suv?-1.69:-.81,h-.045,.81],[-.35,h,.78],
      [.64,h-.04,.78],[1.56,.96,.92],[2.13,.85,.97],[2.31,.61,1],[2.30,.25,.92]];
    const cross=[-1,-.9,-.64,0,.64,.9,1];
    const point=([z,y,w],s)=>{
      const edge=s**6;
      return [x+s*half*w,y-edge*(y>.96 ? .075 : .044),z*dir*(1-.046*edge)];
    };
    for(let i=1;i<profile.length;i++){
      const a=profile[i-1],b=profile[i],glass=i===5||i===8;
      for(let j=1;j<cross.length;j++){
        const l=cross[j-1],r=cross[j],pane=glass&&j!==1&&j!==cross.length-1;
        face(point(a,l),point(a,r),point(b,r),point(b,l),pane?0x273744:col,pane?GLASS:METAL);
      }
      for(const s of [-1,1]){
        const base=p=>[x+s*half*(p[2]+.02),i>=5&&i<=8?.96:.31,p[0]*dir];
        face(point(a,s),point(b,s),base(b),base(a),i>=5&&i<=8?black:col,i>=5&&i<=8?GLASS:METAL);
      }
    }
    body(0,.596,-.13,half*1.97,.61,3.96,col,METAL);
    body(0,.358,-2.287,1.57,.126,.092,black);
    body(0,.561,-2.341,1.29,.022,.026,col,METAL);
    body(0,.51,-2.342,1.56,.027,.022,steel);
    body(0,.72,-2.333,.49,.13,.027,ivory);
    for(let i=-3;i<=3;i++)body(i*.05,.72,-2.35,.023,.069,.008,black);
    body(0,.883,-2.305,.13,.057,.026,steel,METAL);
    if(suv)body(0,.841,-2.309,1.52,.041,.03,0x9e1519);
    body(0,.943,-2.277,1.49,.027,.048,0x44464b);
    body(0,.48,2.305,1,.34,.039,black);
    body(0,h-.045,suv?-1.7:-.82,1.55,.066,.24,col,METAL);
    for(const s of [-1,1]){
      const a=s*half;
      body(a*.74,.854,-2.284,.391,.146,.084,0x650918);
      body(a*.74,.799,-2.333,.30,.026,.025,0xffddd0,LAMP);
      body(a*.965,.766,-2.07,.047,.108,.358,0xcb161b);
      body(a*.95,1.02,.34,.04,.042,2.31,steel);
      body(a*.977,.832,.61,.048,.04,.25,steel);
      body(a*.977,.832,-.94,.048,.04,.25,steel);
      beam([x+a*.955,.96,0],[x+a*.78,h-.035,0],.058,black);
      beam([x+a*.953,.96,1.55*dir],[x+a*.78,h-.089,.64*dir],.062,col);
      body(a*.76,.876,-2.347,.40,.048,.02,0xff2721,LAMP);
      body(a*.92,.808,-2.344,.056,.142,.02,0xff281c,LAMP);
      body(a*.79,.71,2.271,.346,.12,.087,0xfff9d9,LAMP);
      body(a*.76,.345,-2.312,.24,.043,.02,0xb0261e);
      body(a*1.08,1.037,.98,.24,.119,.21,col,METAL);
      body(a*.94,.99,0,.05,.045,3.45,steel);
      for(const z of [-1.46,1.44]){
        const wheel=(r,offset)=>[x+a*offset,.335+r[0],z*dir+r[1]];
        const ring=(t,r)=>[cos(t)*r,sin(t)*r];
        for(let j=0;j<12;j++){
          const t=j*PI/6,u=t+PI/6;
          const p=ring(t,.338),q=ring(u,.338);
          face(wheel(p,.81),wheel(p,1.026),wheel(q,1.026),wheel(q,.81),0x101217);
          face(wheel(p,1.026),wheel(q,1.026),wheel(ring(u,.19),1.026),wheel(ring(t,.19),1.026),0x16191f);
          face(wheel(ring(t,.19),1.026),wheel(ring(u,.19),1.026),wheel([0,0],1.026),wheel([0,0],1.026),j%2?steel:0x3a3b42);
        }
      }
    }
  }
  const colors=[0xf5f4ec,0x232b36,0x77889b,0xf1f3f6,0x325680,0xbfc6cd,0x29343e,0x8e332d];
  for(let l=-opposing;l<lanes;l++){
    dir=l<0?-1:1;
    const relative=l-driver;
    speed=dir<0?-1:relative===0?1:relative<0?1.13:.88;
    let offset=dir<0?35+rand()*55:relative===0?24:relative===1?17:relative===-1?10:31;
    for(let i=dir>0?-2:0;i<(dir>0?6:Math.ceil((length*2+350)/55));i++){
      origin=offset+i*(dir<0?56:61)+(i?rand()*18:0);
      const color=i===0&&dir>0?(relative===0?(bridge?0x2266a0:0xf1f3f6):relative===1?0x242b32:0xc3cbd2):pick(colors);
      vehicle(relative*lane,color,i===0?relative!==0:rand()<.46);
      flush(origin-4,origin+4,true);
    }
  }
  return batches;
}
