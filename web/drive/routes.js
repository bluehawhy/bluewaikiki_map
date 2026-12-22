import {enrichedRoads} from '../osm-lanes.js?v=20261217f';
import {roadProfile} from '../field-roads.js?v=street-20261217f';

export const city={name:'부산 도심',bridge:false,lanes:3,opposing:3,length:540,speed:48};
export const bay={name:'광안대교',bridge:true,lanes:4,opposing:0,length:890,speed:70};

// Sample a continuous, gently curving section of the road closest to the map centre.
// End at tile gaps, turns or the end of the line instead of joining unrelated streets.
export function nearby(map) {
  if(!map?.getSource('openmaptiles') || map.getZoom()<13)return null;
  const {lng,lat}=map.getCenter();
  const scale=111195*Math.cos(lat*Math.PI/180),heading=map.getBearing()*Math.PI/180;
  const lines=[];
  let best,score=Infinity;
  for(const feature of enrichedRoads(map)){
    const p=feature.properties||{},g=feature.geometry,profile=roadProfile(p);
    if(!profile||profile.sidewalk<1||p.brunnel==='bridge'||Number(p.ramp))continue;
    for(const line of g.type==='LineString'?[g.coordinates]:g.type==='MultiLineString'?g.coordinates:[]){
      const pts=line.map(([a,b])=>[(a-lng)*scale,(b-lat)*111195]);
      for(let i=1;i<pts.length;i++){
        const [x,y]=pts[i-1],[u,v]=pts[i];
        const len=Math.hypot(u-x,v-y);
        if(len<.2)continue;
        const dx=(u-x)/len,dy=(v-y)/len;
        const t=Math.max(0,Math.min(len,-x*dx-y*dy));
        const a=x+dx*t,b=y+dy*t,d=Math.hypot(a,b);
        if(d>850)continue;
        lines.push([x,y,u,v,profile.lanes]);
        if(d>110)continue;
        const one=String(p.oneway);
        const forward=one==='-1'?-1:['1','true','yes'].includes(one)?1:0;
        const preferred=forward||(dx*Math.sin(heading)+dy*Math.cos(heading)<0?-1:1);
        for(const sign of forward?[forward]:[preferred,-preferred]){
          const xx=dx*sign,yy=dy*sign;
          const path=[[0,0]];
          for(let k=sign>0?i:i-1;k>=0&&k<pts.length;k+=sign){
            const rx=pts[k][0]-a,ry=pts[k][1]-b;
            const z=rx*xx+ry*yy,off=rx*yy-ry*xx;
            const [last,offset]=path.at(-1);
            if(z===0)continue;
            if(z<=last || Math.abs(off-offset)>(z-last)*.27)break;
            path.push([z,off]);
            if(z>=620)break;
          }
          const length=Math.min(620,Math.floor(path.at(-1)[0]));
          const cost=d+(sign===preferred?0:7)+(profile.lanes<3?8:0)-Math.min(length,160)*.08;
          if(length<30 || cost>=score)continue;
          score=cost;
          const lanes=forward?profile.lanes:Math.ceil(profile.lanes/2);
          best={name:p['name:ko']||p.name||'지도 도로',bridge:false,local:true,
            lanes,opposing:profile.lanes-lanes,length,path,speed:lanes>1?44:28,a,b,xx,yy};
        }
      }
    }
  }
  if(!best)return null;
  const {a,b,xx,yy,path}=best;
  const point=(x,y)=>[(x-a)*yy-(y-b)*xx,(x-a)*xx+(y-b)*yy];
  best.streets=lines.map(([x,y,u,v,n])=>[...point(x,y),...point(u,v),n]);
  best.offset=z=>{
    const i=path.findIndex(([s])=>s>=z);
    if(!i)return 0;
    const k=i<0?path.length-1:i;
    const [s,x]=path[k-1],[t,y]=path[k];
    return x+(y-x)*(z-s)/(t-s);
  };
  return best;
}
