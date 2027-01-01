import {buildingLevels} from './building-height.js?v=level1';
import {createMap, DEFAULT_ROAD_STYLE_WIDTHS} from './map.js?v=blocks2';
import {FIELD, attachFieldView} from './field-view.js?v=blocks2';
import {mountUserLocation, locationPolicyAllows, singleLocation} from './user-location.js?v=20261217h';
import {roadProfile} from './field-roads.js?v=map-0102';
import {labelOf, categoryOf, validPoint, parsePoint, nearby, metresFrom} from './places.js?v=map-0102c';

const $ = id => document.getElementById(id);
const widthsKey='bluewaikiki-map-road-widths-v3', savedKey='bluewaikiki-map-places-v1';
const chips = document.querySelectorAll('[data-category]');
const pressed = (button,value) => button.setAttribute('aria-pressed',String(value));
const listen = (id,fn) => $(id).addEventListener('click',fn);
let timer;
function notify(message, ms=3000) {
  clearTimeout(timer);
  $('status').textContent=message;
  if (ms) timer=setTimeout(()=> $('status').textContent='',ms);
}
function load(key) {
  try {return JSON.parse(localStorage.getItem(key)) ?? undefined;} catch {return undefined;}
}
function store(key,value) {
  try {localStorage.setItem(key,JSON.stringify(value));return true;}
  catch {notify('이 브라우저에서는 저장할 수 없어요.');return false;}
}
function distance(m) {
  return m>=1000 ? (m/1000).toFixed(1)+'km' : Math.round(m)+'m';
}
const coords = ([lng,lat]) => lat.toFixed(6)+', '+lng.toFixed(6);
const keyOf = item => coords(item.center);
const saved=load(savedKey);
let bookmarks=Array.isArray(saved)?saved.filter(item=>validPoint(item?.center) && typeof item.title==='string'):[];
const linked=parsePoint(new URLSearchParams(location.search).get('point') || '');

function start(lib,build=createMap) {
  const canvas=build!==createMap;
  const canLocate=locationPolicyAllows(document);
  let ready=false, current, marker, category='', mode='', debounce;
  const controller=build({
    lib,container:'map',roadStyleWidths:load(widthsKey),
    onModeChange(is3D) {pressed($('tilt'),is3D);pressed($('flat'),!is3D);},
    onFeatureSelect: inspect,
    onError(error) {
      console.warn('지도 로딩 오류',error);
      if (!ready) notify('지도를 불러오지 못했어요. 연결을 확인한 뒤 새로고침해 주세요.',0);
    },
    onReady() {
      ready=true;
      for(const button of document.querySelectorAll('.dock button')) button.disabled=false;
      if (!canLocate) $('locate-me').disabled=false;
      notify('');
      if (canvas) {
        $('tilt').title=$('street').title='3D는 WebGL 2를 지원하는 기기에서 사용할 수 있어요.';
        $('night').closest('.row').hidden=true;
        $('options').querySelector('p').textContent='이 브라우저에서는 2D 지도를 사용할 수 있어요.';
        if (canLocate) enableCanvasLocation(controller);
      }
      if (linked) focusPlace({center:linked,title:'공유받은 위치',kind:'공유 장소'});
      if (!$('results').hidden) refresh();
    },
  });
  const {map}=controller;
  const field=controller.field || attachFieldView(map,{overviewCamera:controller.camera,onChange:controller.setFieldEnabled});
  if (!canvas && canLocate) mountUserLocation(map,lib,$('user-location'),{isField:field.isActive,trigger:$('locate-me')});
  const query=$('query');
  function close() {
    clearTimeout(debounce);
    mode=category='';
    for (const id of ['results','options','detail']) $(id).hidden=true;
    for (const id of ['saved','settings']) $(id).setAttribute('aria-expanded','false');
    for (const chip of chips) pressed(chip,false);
    marker?.remove();
    current=undefined;
    controller.clearFeatureSelection();
  }
  function setFlat() {
    if (!controller.is3DEnabled()) return;
    field.exit({camera:false});
    controller.set3DEnabled(false);
  }
  function focusPlace(item,zoom=17.6) {
    close();
    setFlat();
    map.easeTo({center:item.center, zoom, pitch:0,bearing:0, duration:450});
    show(item);
  }
  function updateSave() {
    const active=bookmarks.some(item=>keyOf(item)===keyOf(current));
    pressed($('save'),active);
    $('save').querySelector('span').textContent=active?'저장됨':'저장';
  }
  function show(item,selection,extra='') {
    current=item;
    $('kind').textContent=item.kind;
    $('title').textContent=item.title;
    $('info').textContent=[extra,coords(item.center)].filter(Boolean).join('  ·  ');
    $('source').hidden=!selection;
    $('source').open=false;
    $('raw').textContent=selection ? JSON.stringify(selection.feature,null,2) : '';
    updateSave();
    $('detail').hidden=false;
    if (canvas || !selection || selection.kind==='place') {
      if (canvas && !marker) {
        const pin=document.createElement('span');
        pin.className='canvas-pin';
        marker=controller.marker(pin);
      }
      marker ??= new lib.Marker({color:'#1262df',scale:.84});
      marker.setLngLat(item.center).addTo(map);
    }
  }
  function inspect(selection) {
    if (!ready) return;
    // The inspector has already replaced the highlight on the map.
    marker?.remove();
    const {kind,feature,center,lanes}=selection,p=feature.properties;
    const type=kind==='place'?categoryOf(p):kind==='building'?'건물':'도로';
    let extra='';
    if (kind==='building' && +p.render_height>0) extra='추정 높이 '+Math.round(buildingLevels(p).top)+'m';
    if (kind==='road') {
      const profile=roadProfile(p);
      const count=lanes || +p.lanes;
      extra=count ? count+'차로' : profile ? '약 '+profile.lanes+'차로 추정' : '보행로';
      if (['1','-1','yes','true'].includes(String(p.oneway))) extra+=' · 일방통행';
    }
    const title=labelOf(p) || (kind==='building'?'선택한 건물':kind==='road'?'선택한 도로':type);
    show({kind:type,title,center},selection,extra);
  }
  function refresh() {
    const savedOnly=mode==='saved';
    const term=mode==='coordinates'?'':query.value.trim();
    const items=savedOnly?bookmarks.map(item=>({...item,metres:metresFrom(map.getCenter(),item.center)})):
      ready?nearby(map,term,category):[];
    $('results-title').textContent=savedOnly?'저장한 장소':(category?'주변 '+category:term?'검색 결과':'지도 중심에서 가까운 곳');
    const list=$('items');
    list.replaceChildren();
    if (mode==='coordinates' && !term) {
      $('results-title').textContent='좌표로 이동';
      const note=document.createElement('p');
      note.textContent='이 사이트에서는 자동 위치 확인이 제한돼요. 위도, 경도 순으로 입력하세요. 예시 35.1796, 129.0756';
      list.append(note);
      return;
    }
    if (!items.length) {
      const note=document.createElement('p');
      note.textContent=savedOnly?'지도에서 장소를 누른 뒤 저장해 보세요.':
        !ready?'지도를 불러오는 중이에요.':'주변에 결과가 없어요. 지도를 이동하거나 확대해 보세요.';
      list.append(note);
    }
    for (const item of items) {
      const row=document.createElement('button');
      row.innerHTML='<svg aria-hidden="true"><use href="#pin"/></svg><span></span><small></small>';
      row.querySelector('span').textContent=item.title;
      const meta=item.title===item.kind?'':item.kind;
      row.querySelector('small').textContent=[meta,item.metres!=null?distance(item.metres):''].filter(Boolean).join(' · ');
      row.onclick=()=>{query.value=''; focusPlace(item);};
      list.append(row);
    }
  }
  function search(next='nearby',filter='') {
    close();
    mode=next;
    category=filter;
    $('results').hidden=false;
    $('saved').setAttribute('aria-expanded',String(next==='saved'));
    for (const chip of chips) pressed(chip,chip.dataset.category===filter);
    refresh();
  }
  query.onfocus=()=>search();
  query.oninput=()=>{
    clearTimeout(debounce);
    debounce=setTimeout(()=>search(),180);
  };
  $('search-form').onsubmit=event=>{event.preventDefault();query.blur();search();};
  for (const chip of chips) chip.onclick=()=>{
    query.value='';
    if (category===chip.dataset.category) close();
    else search('nearby',chip.dataset.category);
  };
  listen('saved',()=>mode==='saved'?close():search('saved'));
  listen('save',()=>{
    if (!current) return;
    const rest=bookmarks.filter(item=>keyOf(item)!==keyOf(current));
    const adding=rest.length===bookmarks.length;
    if (adding) rest.unshift({title:current.title,kind:current.kind,center:current.center});
    if (!store(savedKey,rest)) return;
    bookmarks=rest;
    updateSave();
    notify(adding?'이 기기에 저장했어요.':'저장 목록에서 뺐어요.',1400);
  });
  listen('share',async()=>{
    const link=new URL(location.pathname,location.origin);
    link.searchParams.set('point',coords(current.center));
    try {
      if (navigator.share) await navigator.share({url:link.href,title:current.title});
      else {await navigator.clipboard.writeText(link.href);notify('위치 링크를 복사했어요.');}
    } catch(error) {
      if (error.name!=='AbortError') window.prompt('위치 링크',link.href);
    }
  });
  listen('copy',async()=>{
    try {await navigator.clipboard.writeText($('raw').textContent);notify('지도 데이터를 복사했어요.');}
    catch {notify('복사 권한을 확인해 주세요.');}
  });
  listen('go',()=>{
    const center=current.center;
    close();
    map.easeTo({center,zoom:Math.min(20,Math.max(18,map.getZoom()+1))});
  });
  listen('settings',()=>{
    const wasOpen=!$('options').hidden;
    close();
    $('options').hidden=wasOpen;
    $('settings').setAttribute('aria-expanded',String(!wasOpen));
  });
  function widths(values,save=true) {
    if (save) store(widthsKey,values);
    for (const key of ['road','center']) {
      $(key).value=values[key];
      $(key+'-value').textContent=values[key].toFixed(2)+(key==='road'?'배':'px');
    }
  }
  widths(controller.getRoadStyleWidths(),false);
  for (const id of ['road','center']) $(id).oninput=()=>widths(controller.setRoadStyleWidths({[id]:+$(id).value}));
  listen('reset',()=>widths(controller.setRoadStyleWidths(DEFAULT_ROAD_STYLE_WIDTHS)));
  if (!canvas) {
    $('night').onchange=field.toggleNight;
    $('light').onchange=field.toggleLight;
  }
  for (const b of document.querySelectorAll('[data-turn]')) b.onclick=()=>field.turn(+b.dataset.turn);
  for (const b of document.querySelectorAll('[data-walk]')) b.onclick=()=>field.walk(+b.dataset.walk);
  for (const b of document.querySelectorAll('[data-close]')) b.onclick=close;
  function back() {
    if (document.activeElement===query || document.querySelector('#results:not([hidden]),.panel:not([hidden])')) {
      close();
      query.blur();
    } else if (controller.is3DEnabled()) setFlat();
    else return false;
    return true;
  }
  window.blueMapBack=back;
  document.addEventListener('keydown',event=>{
    if (event.key==='Escape' && back()) event.preventDefault();
  });
  map.getContainer().addEventListener('pointerdown',()=>{query.blur();close();});
  map.on('rotate',()=> $('needle').style.transform='rotate('+(-map.getBearing())+'deg)');
  listen('zoom-in',controller.zoomIn);
  listen('zoom-out',controller.zoomOut);
  listen('north',field.resetBearing);
  if (canLocate) listen('locate-me',close);
  else {
    $('locate-me').title='좌표로 이동';
    $('locate-me').setAttribute('aria-label','좌표로 이동');
    listen('locate-me',()=>{
      query.value='';
      query.focus();
      search('coordinates');
    });
  }
  listen('home',()=>{close();query.value='';setFlat();controller.reset();});
  listen('flat',()=>{close();setFlat();});
  if (canvas) {
    const unavailable=()=>notify($('tilt').title);
    listen('tilt',unavailable);
    listen('street',unavailable);
    return;
  }
  listen('tilt',()=>{
    close();
    if (controller.is3DEnabled()) return;
    if (map.getZoom()>=FIELD.enterZoom) field.enter({align:false});
    else controller.set3DEnabled(true);
  });
  listen('street',()=>{
    close();
    if (!field.isActive()) field.enter();
    else if (!field.followRoad()) notify('가까운 도로가 없어요. 도로 쪽으로 이동해 주세요.');
  });
}

function enableCanvasLocation(controller) {
  const button=$('locate-me'),dot=document.createElement('span');
  dot.className='bw-user-dot';
  const marker=controller.marker(dot);
  const fix=singleLocation(navigator.geolocation,{
    allows:()=>locationPolicyAllows(document),
    start(){button.disabled=true;notify('위치를 확인하는 중이에요.',0);},
    found({center,accuracy}){
      button.disabled=false;
      controller.map.easeTo({center,zoom:16.5});
      marker.setLngLat(center).addTo();
      const hide=document.createElement('button');
      hide.textContent='숨기기';
      hide.onclick=()=>{marker.remove();$('user-location').replaceChildren();};
      $('user-location').replaceChildren(hide,'오차 약 '+distance(accuracy));
      notify('');
    },
    failed(code){
      button.disabled=false;
      notify(code==='policy'?'사이트 설정으로 위치 사용이 제한돼요. 검색창에 위도와 경도를 입력할 수 있어요.':'위치를 확인할 수 없어요. 위치 권한을 확인해 주세요.');
    },
  });
  button.disabled=false;
  button.addEventListener('click',fix.request);
  window.addEventListener('pagehide',()=>{fix.clear();marker.remove();$('user-location').replaceChildren();});
}

try {
  try {
    start(await import('https://unpkg.com/maplibre-gl@6.17.0/dist/maplibre-gl.mjs'));
  } catch (error) {
    console.info('Using 2D canvas',error.message);
    const fallback=await import('./canvas-map.js?v=blocks2');
    start(await fallback.loadCanvas(),fallback.createCanvasMap);
  }
} catch (error) {
  console.error('Map initialization failed',error);
  notify('지도 연결이 끊겼어요. 잠시 후 새로고침해 주세요.',0);
}
