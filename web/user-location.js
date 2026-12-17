// A single browser location fix. No watch, persistence, analytics, or API call.
const SOURCE='bw-user-accuracy';
const EMPTY={type:'FeatureCollection',features:[]};
const options={enableHighAccuracy:false,maximumAge:8000,timeout:12000};
const mercator=85.05112878;
const message = {
  policy:'현재 사이트 설정에서 위치 기능을 막고 있어요. 지도 경로의 권한 설정이 필요해요.',
  unavailable:'이 브라우저에서는 위치를 사용할 수 없어요. Safari 또는 Chrome에서 열어 주세요.',
  1:'위치 권한이 꺼져 있어요. 브라우저에서 이 사이트의 위치 접근을 허용해 주세요.',
  2:'현재 위치를 확인하지 못했어요. 기기의 위치 서비스가 켜져 있는지 확인해 주세요.',
  3:'위치 확인에 시간이 걸리고 있어요. 잠시 뒤 다시 눌러 주세요.',
};
export function positionData(coords) {
  const {longitude:lng,latitude:lat,accuracy}=coords||{};
  if (![lng,lat,accuracy].every(Number.isFinite) || Math.abs(lng)>180 || Math.abs(lat)>mercator || accuracy<0) return null;
  return {center:[lng,lat],accuracy};
}

export function accuracyCircle([longitude,latitude],metres) {
  if (!metres) return EMPTY;
  const rad=Math.PI/180, lon=longitude*rad, lat=latitude*rad;
  const size=Math.min(metres,2000000)/6371008.8, points=[];
  for(let i=0;i<48;i++) {
    const b=i*2*Math.PI/48;
    const p=Math.asin(Math.sin(lat)*Math.cos(size)+Math.cos(lat)*Math.sin(size)*Math.cos(b));
    const l=lon+Math.atan2(Math.sin(b)*Math.sin(size)*Math.cos(lat),Math.cos(size)-Math.sin(lat)*Math.sin(p));
    points.push([l/rad,Math.max(-mercator,Math.min(mercator,p/rad))]);
  }
  return {type:'FeatureCollection',features:[{type:'Feature',properties:{},geometry:{
    type:'Polygon',coordinates:[[...points,points[0]]],
  }}]};
}

export function locationPolicyAllows(document) {
  try {
    const policy=document?.permissionsPolicy??document?.featurePolicy;
    return policy?.allowsFeature?.('geolocation')!==false;
  } catch {return true;}
}
export function singleLocation(geo,{start,found,failed,allows=()=>true}) {
  let serial=0, busy=false;
  return {
    request() {
      if (busy) return;
      if(!allows()){failed('policy');return;}
      if(!geo?.getCurrentPosition) {failed('unavailable');return;}
      busy=true;const token=++serial;start();
      const finish=(value,success)=>{
        if(serial!==token || !busy)return;
        busy=false;
        if(success)found(value);
        else failed(value);
      };
      try {
        geo.getCurrentPosition(result=>{
          const data=positionData(result?.coords);
          finish(data||2,!!data);
        },error=>finish(error?.code||2,false),options);
      } catch {finish(2,false);}
    },
    clear() {serial++;busy=false;},
  };
}

export function mountUserLocation(map,lib,mount,{isField=()=>false,offset=()=>[0,0],trigger=null}={}) {
  if(!mount) return;
  const standalone='<button type="button" class="bw-location-button" disabled><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.7" fill="currentColor"/><path d="M12 0v5m0 14v5M0 12h5m14 0h5"/></svg>내 위치</button>';
  mount.innerHTML=(trigger?'':standalone)+'<button type="button" class="bw-location-clear" hidden>숨기기</button><p class="bw-location-info" role="status" aria-live="polite"></p>';
  const button=trigger||mount.querySelector('.bw-location-button');
  const hide=mount.querySelector('.bw-location-clear');
  const info=mount.querySelector('.bw-location-info');
  let marker,last;
  const say=(line,kind='')=>{info.textContent=line;mount.dataset.locationState=kind;};
  const addMapLayers=()=>{
    if (!last) return;
    const circle=accuracyCircle(last.center,last.accuracy);
    if (!map.getSource(SOURCE)) {
      map.addSource(SOURCE,{type:'geojson',data:circle});
      const before=['bluewaikiki-3d-buildings','bw-field-buildings','major-place-labels'].find(id=>map.getLayer(id));
      map.addLayer({id:SOURCE+'-fill',source:SOURCE,type:'fill',paint:{'fill-color':'#2676ff','fill-opacity':.16}},before);
      map.addLayer({id:SOURCE+'-outline',source:SOURCE,type:'line',paint:{
        'line-color':'#2666cc','line-width':1.2,'line-opacity':.68,
      }},before);
    } else map.getSource(SOURCE).setData(circle);
  };
  const setBusy=busy=>{
    button.setAttribute('aria-busy',String(busy));
    button.disabled=busy;
  };
  function removePosition() {
    last=undefined;
    marker?.remove();marker=undefined;
    map.getSource(SOURCE)?.setData(EMPTY);
    hide.hidden=true;
  }
  const location=singleLocation(globalThis.isSecureContext===false?null:globalThis.navigator?.geolocation,{
    allows:()=>locationPolicyAllows(document),
    start(){setBusy(true);say('현재 위치 확인 중…','busy');},
    found(data){
      last=data;
      if(!marker) {
        const dot=document.createElement('span');
        dot.className='bw-user-dot';
        dot.setAttribute('role','img');
        dot.setAttribute('aria-label','내 위치');
        marker=new lib.Marker({element:dot,anchor:'center',subpixelPositioning:true}).setLngLat(data.center).addTo(map);
      } else marker.setLngLat(data.center);
      addMapLayers();
      const field=isField();
      const zoom=field?map.getZoom():Math.max(7,Math.min(16.5,17-Math.log2(Math.max(50,data.accuracy)/50)));
      map.easeTo({center:data.center,zoom,offset:offset(field),duration:globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches?0:450});
      hide.hidden=false;
      say(data.accuracy>=1000?'내 위치 · 오차 약 '+(data.accuracy/1000).toFixed(1)+'km':'내 위치 · 오차 약 '+Math.max(1,Math.round(data.accuracy))+'m','ok');
      setBusy(false);
    },
    failed(code){
      if(code===1 || code==='policy') removePosition();
      setBusy(false);
      say(message[code]||message[2],'error');
    },
  });
  const clear=()=>{location.clear();removePosition();setBusy(false);say('');};
  map.once('load',()=>{button.disabled=false;});
  map.on('style.load',addMapLayers);
  map.once('remove',()=>{location.clear();marker?.remove();last=marker=undefined;button.removeEventListener('click',location.request);globalThis.removeEventListener?.('pagehide',clear);});
  button.addEventListener('click',location.request);
  hide.addEventListener('click',()=>{clear();button.focus();});
  globalThis.addEventListener?.('pagehide',clear);
}
