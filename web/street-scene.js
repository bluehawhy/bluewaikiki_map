import {buildingLevels} from './building-height.js?v=level1';
import {roadProfile} from './field-roads.js?v=street-20261217f';

const radians = Math.PI / 180;
export const mercator = ({lng,lat}) => [
  .5 + lng / 360, .5 - Math.asinh(Math.tan(lat * radians)) / (2 * Math.PI),
];
export const metre = lat => 1 / (40075016.6856 * Math.cos(lat * radians));
const dist = ([x,z]) => Math.hypot(x,z);
const key = ([x,z]) => Math.round(x*2) + ':' + Math.round(z*2);
const ivory = 0xecece4;

function contains([x,z], ring) {
  let inside = false;
  for (let i=0, j=ring.length-1; i<ring.length; j=i++) {
    const [a,b]=ring[i], [c,d]=ring[j];
    if ((b>z)!==(d>z) && x<(c-a)*(z-b)/(d-b)+a) inside=!inside;
  }
  return inside;
}

// Static geometry and instance transforms use east/up/north in local metres.
// No route, building footprint or street name is taken from the mock city.
export function streetScene(center, roads, buildings) {
  const origin = mercator(center), unit = metre(center.lat);
  function local([lng,lat]) {
    const [x,y]=mercator({lng,lat});
    return [(x-origin[0])/unit,(origin[1]-y)/unit];
  }
  const data=[], instances={}, footprints=[], segments=[], seen=new Set();
  const add=(id,x,z,tx,tz)=>(instances[id]??=[]).push(x,z,tx,tz);
  function quad(a,b,c,d,n,col,kind,width,length) {
    const r=(col>>16)/255,g=(col>>8&255)/255,bl=(col&255)/255;
    function vertex(p,u,v) {data.push(...p,...n,r,g,bl,kind,u,v);}
    vertex(a,0,0);vertex(b,width,0);vertex(c,width,length);
    vertex(a,0,0);vertex(c,width,length);vertex(d,0,length);
  }
  const palette=[0x8bafc7,0x98aec1,0xbebdb7,0x799fb4,0xa0b3bc,0xb2b7bb];
  for (const feature of buildings) {
    const g=feature.geometry,p=feature.properties;
    if (['1','true'].includes(String(p.hide_3d))) continue;
    const polys=g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];
    for (const rings of polys) {
      const hull=rings[0].map(local);
      if(!hull.length || !hull.some(q=>dist(q)<420))continue;
      const {base,top}=buildingLevels(p);
      if(base<3)footprints.push(hull);
      const color=palette[Math.abs(Math.trunc(Number(feature.id)||top))%palette.length];
      for(const ring of rings) {
        const rim=ring===rings[0]?hull:ring.map(local);
        for(let i=1;i<rim.length && data.length<1080000;i++){
          const [x,z]=rim[i-1],[u,v]=rim[i],len=Math.hypot(u-x,v-z);
          if(len<.5)continue;
          const id=key(rim[i-1])+'/'+key(rim[i])+'/'+top;
          if(seen.has(id))continue;
          seen.add(id);
          quad([x,base,z],[u,base,v],[u,top,v],[x,top,z],
            [(v-z)/len,0,(x-u)/len],color,1,len,top-base);
        }
      }
    }
  }
  const wallCount=data.length/12;
  const nodes=new Map();
  for(const road of roads) {
    const p=road.properties,profile=roadProfile(p);
    if(!profile || p.brunnel==='bridge')continue;
    const g=road.geometry;
    for(const line of g.type==='LineString'?[g.coordinates]:g.type==='MultiLineString'?g.coordinates:[]){
      if(line.length<2)continue;
      let a=local(line[0]);
      for(let i=1;i<line.length;i++){
        const b=local(line[i]), [x,z]=a,dx=b[0]-x,dz=b[1]-z;
        const len=Math.hypot(dx,dz);
        a=b;
        if(len<.7)continue;
        const tx=dx/len,tz=dz/len;
        const nearest=Math.max(0,Math.min(len,-x*tx-z*tz));
        const distance=Math.hypot(x+tx*nearest,z+tz*nearest);
        if(distance>280)continue;
        const start=key([x,z]),end=key(b),id=start<end?start+'/'+end:end+'/'+start;
        if(seen.has(id))continue;
        seen.add(id);
        const major=['primary','secondary','tertiary','trunk','motorway'].includes(p.class);
        const one=String(p.oneway)==='-1'?-1:/^(1|yes|true)$/.test(p.oneway)?1:0;
        const seg={x,z,tx,tz,len,distance,major,one,profile,start,end,
          seed: Math.abs(Math.round(line[i][0]*1e6)+Math.round(line[i][1]*1e6))};
        segments.push(seg);
        for (const node of [start,end]) {
          if(!nodes.has(node))nodes.set(node,[]);
          nodes.get(node).push(seg);
        }
      }
    }
  }
  segments.sort((a,b)=>a.distance-b.distance);
  const cars=[], trees=[], crossings=[], boards=[];
  const inBuilding=q=>footprints.some(r=>contains(q,r));
  const occupied=(list,q,d)=>list.some(p=>Math.hypot(q[0]-p[0],q[1]-p[1])<d);
  const inRoad=(q,own)=>segments.some(s=>{
    if(own===s)return false;
    const x=q[0]-s.x,z=q[1]-s.z,t=x*s.tx+z*s.tz;
    return t>-.5 && t<s.len+.5 && Math.abs(x*s.tz-z*s.tx)<s.profile.asphalt/2+.4;
  });
  for(const s of segments.slice(0,650)) {
    const {x,z,tx,tz,len,major,one,profile,seed}=s;
    const half=profile.asphalt/2, lanes=profile.lanes, lane=major?3.6:3.1;
    const point=(t,r)=>[x+t*tx+r*tz,z+t*tz-r*tx];
    const junction=node=>nodes.get(node).filter(other=>other!==s &&
      Math.abs(tx*other.tz-tz*other.tx)>.4).reduce((w,o)=>Math.max(w,o.profile.asphalt/2),0);
    const start=junction(s.start), end=junction(s.end);
    const from=Math.max(0,-x*tx-z*tz-280),to=Math.min(len,-x*tx-z*tz+280);
    function strip(a,b,l,r,h,color,kind=4) {
      if(b<=a)return;
      const pos=(t,w)=>{const [u,v]=point(t,w);return [u,h,v];};
      quad(pos(a,l),pos(a,r),pos(b,r),pos(b,l),[0,1,0],color,kind,r-l,b-a);
    }
    // Resurface major roads only. MapLibre supplies corners and small streets.
    if(major && data.length<1600000){
      strip(from,to,-half,half,.012,0x505865,2);
      const a=Math.max(from,start),b=Math.min(to,len-end);
      for(const side of [-1,1]){
        const edge=side*(half-.38);
        strip(a,b,edge-.08,edge+.08,.027,ivory);
      }
      for(let j=1;j<lanes;j++){
        const u=(j-lanes/2)*lane;
        if(!one && j===Math.ceil(lanes/2))strip(a,b,u-.1,u+.1,.032,0xffbf36);
        else for(let t=a;t<b;t+=9)strip(t,Math.min(t+4,b),u-.075,u+.075,.03,ivory);
      }
    }
    if(s.distance>195 || profile.sidewalk<1 || len<6)continue;
    if(major && half>=4 && len>15 && crossings.length<10){
      for(const side of [-1,1]){
        const margin=side===1?end:start;
        if(crossings.length>=10 || margin<2 || margin+6>len)continue;
        const t=side===1?len-margin-2.5:margin+2.5, q=point(t,0);
        if(occupied(crossings,q,16))continue;
        crossings.push(q);
        for(let u=-half+.6;u<half-.6;u+=.95)strip(t-1.6,t+1.6,u,u+.48,.05,ivory);
        const post=point(t+side*1.5,side*(half+.55));
        if(!inBuilding(post))add('signal',...post,tx*side,tz*side);
      }
    }
    const a=Math.max(from,start+4), b=Math.min(to,len-end-4);
    if(major && len>26 && boards.length<5) {
      const side=one||1, q=point((a+b)/2,side*(half+.68));
      if(!inRoad(q,s) && !inBuilding(q) && !occupied(boards,q,110) && !occupied(crossings,q,18)){
        boards.push(q);
        add('board',...q,side*tx,side*tz);
      }
    }
    for(let t=a+seed%4;t<b && trees.length<145;t+=major?12:23){
      for(const side of [-1,1]){
        const q=point(t,side*(half+profile.sidewalk*.56));
        if(trees.length>=145 || occupied(trees,q,7)||occupied(boards,q,4)||inRoad(q,s)||inBuilding(q))continue;
        trees.push(q);
        add('tree'+((seed+trees.length)%3),...q,tx,tz);
      }
    }
    if(!major && lanes<2)continue;
    for(let j=0;j<lanes && cars.length<48;j++){
      const side=one||(j<Math.ceil(lanes/2)?-1:1);
      const offset=(j+.5-lanes/2)*lane;
      for(let t=a+((seed+j*13)%23)+(major?7:0);t<b && cars.length<48;t+=major?24+seed%7:42+seed%14){
        const q=point(t,offset);
        if(occupied(cars,q,3.2)||occupied(crossings,q,6)||inBuilding(q)||inRoad(q,s))continue;
        if(cars.some(([u,v])=>Math.abs((u-q[0])*tz-(v-q[1])*tx)<2.2 &&
          Math.abs((u-q[0])*tx+(v-q[1])*tz)<6))continue;
        cars.push(q);
        add('car'+((seed+cars.length)%6),...q,side*tx,side*tz);
      }
    }
  }
  return {origin,unit,wallCount,vertices:new Float32Array(data),instances};
}
