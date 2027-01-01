const categories = {
  음식점:['restaurant','fast_food','food_court'],
  카페:['cafe','coffee_shop'],
  편의점:['convenience'],
  주차장:['parking','parking_entrance'],
};
const types = {
  bus:'버스 정류장', railway:'철도역', subway:'지하철', hospital:'병원', pharmacy:'약국',
  bank:'은행', school:'학교', park:'공원', hotel:'호텔', fuel:'주유소', supermarket:'마트',
  grocery:'식료품점', post:'우체국', library:'도서관', atm:'ATM', toilets:'화장실',
};
export const labelOf = props => props['name:ko'] || props.name || props.ref;
export function categoryOf(p) {
  const matches = ([,group]) => group.includes(p.subclass) || group.includes(p.class);
  return Object.entries(categories).find(matches)?.[0] || types[p.subclass] || types[p.class] || '장소';
}

export function validPoint(coords) {
  return Array.isArray(coords) && coords.length===2 && coords.every(Number.isFinite) &&
    Math.abs(coords[0])<=180 && Math.abs(coords[1])<=85.051129;
}

export function parsePoint(str) {
  if (!/^[+-]?\d+(?:\.\d+)?\s*[, ]\s*[+-]?\d+(?:\.\d+)?$/.test(str)) return;
  const [lat,lng] = str.split(/[, ]+/).map(Number);
  if (validPoint([lng,lat])) return [lng,lat];
}

// Use the same geodesic distance for GL, Canvas and previously saved places.
export function metresFrom({lng,lat},[x,y]) {
  const rad=Math.PI/180;
  const a=Math.sin((y-lat)*rad/2)**2+
    Math.cos(lat*rad)*Math.cos(y*rad)*Math.sin((x-lng)*rad/2)**2;
  return 12742017.6*Math.asin(Math.sqrt(Math.min(1,a)));
}

const normalize = str => str.toLowerCase().replace(/\s/g,'');
function anchor(geometry, origin) {
  const {type,coordinates} = geometry;
  if (type === 'Point') return coordinates;
  // A name can span several road fragments. Select an actual vertex
  // near the viewport centre, including for MultiLineString features.
  let best, score=Infinity;
  function visit(path) {
    if (typeof path[0] !== 'number') return path.forEach(visit);
    const d=(path[0]-origin.lng)**2+(path[1]-origin.lat)**2;
    if (d < score) {score=d; best=path;}
  }
  visit(coordinates);
  return best;
}

export function nearby(map, term='', category='') {
  const origin=map.getCenter(), matches=new Map(), query=normalize(term);
  const point=parsePoint(term);
  if (point) return [{title:term,center:point,kind:'좌표'}];
  const layers=category ? ['poi'] : ['poi','place','transportation_name','building'];
  for (const sourceLayer of layers) {
    const features=map.querySourceFeatures('openmaptiles',{sourceLayer});
    for (const f of features) {
      const p=f.properties;
      const kind=sourceLayer==='poi'?categoryOf(p):
        sourceLayer==='transportation_name'?'도로':sourceLayer==='building'?'건물':'지역';
      if (category && category!==kind) continue;
      const title=labelOf(p) || (category ? kind : '');
      if (!title || (!normalize(title).includes(query) && !normalize(kind).includes(query))) continue;
      const center=anchor(f.geometry,origin);
      if (!validPoint(center)) continue;
      const metres=metresFrom(origin,center);
      const key=kind+'|'+title+(sourceLayer==='poi'?'|'+center.map(v=>v.toFixed(5)).join():'');
      if (!matches.has(key) || matches.get(key).metres>metres) matches.set(key,{title,kind,center,metres});
    }
  }
  return [...matches.values()].sort((a,b)=>a.metres-b.metres).slice(0,24);
}
