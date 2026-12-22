import {city,bay,nearby} from './routes.js';
import {dashboard} from './dashboard.js';

const icon=path=>'<svg aria-hidden="true" viewBox="0 0 24 24">'+path+'</svg>';
const play=icon('<path d="M7 4l12 8-12 8Z" fill="currentColor"/>');
const pause=icon('<path d="M8 5v14m8-14v14" stroke-width="4"/>');
const moon=icon('<path d="M20.5 14.2A9 9 0 0 1 9.8 3.5a9 9 0 1 0 10.7 10.7Z"/>');
const sun=icon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4L19 5"/>');

export function mountDrive(map) {
  const launch=document.getElementById('drive-launch');
  if(!launch || launch.dataset.ready)return;
  launch.dataset.ready='true';
  const dialog=document.createElement('dialog');
  dialog.id='drive';
  dialog.setAttribute('aria-label','부산 드라이브 · 모의 주행');
  dialog.innerHTML=`
    <canvas id="drive-screen" aria-label="운전석 시점. 좌우로 드래그해서 둘러보세요."></canvas>
    <canvas id="drive-nav" width="720" height="300" aria-label="모의 주행 경로와 속도"></canvas>
    <header>
      <button id="drive-close" aria-label="지도 돌아가기">${icon('<path d="m14.5 5-7 7 7 7"/>')}</button>
      <nav aria-label="주행 코스">
        <button data-course="city">부산 도심</button>
        <button data-course="bay">광안대교</button>
        <button data-course="near" hidden>지도 도로</button>
      </nav>
      <button id="drive-light"></button>
    </header>
    <a id="drive-credit" hidden href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>
    <footer>
      <button id="drive-play"></button>
      <div id="drive-bar">
        <div><span id="drive-caption"></span><span id="drive-count"></span></div>
        <input id="drive-range" type="range" min="0" step="0.1" value="0" aria-label="주행 위치 조절">
      </div>
    </footer>
    <p id="drive-error" role="alert" hidden></p>`;
  document.body.append(dialog);
  const get=id=>dialog.querySelector('#drive-'+id);
  const canvas=get('screen'),nav=get('nav'),panel=nav.getContext('2d');
  const range=get('range'),toggle=get('play'),light=get('light'),warning=get('error');
  const tabs=dialog.querySelectorAll('[data-course]');
  const routes={city,bay};
  let renderer,route,playing,dusk,travel,yaw,raf,previous,drag,session=0,lastMetre;
  function stopFrame(){
    cancelAnimationFrame(raf);
    previous=null;
  }
  function schedule(){
    stopFrame();
    if(dialog.open && !document.hidden && renderer && route)raf=requestAnimationFrame(frame);
  }
  function updateButtons(){
    toggle.innerHTML=playing?pause:play;
    toggle.setAttribute('aria-label',playing?'일시 정지':travel>=route.length?'처음부터 재생':'재생');
    light.innerHTML=dusk?sun:moon;
    light.setAttribute('aria-label',dusk?'낮으로 변경':'노을로 변경');
    light.title=light.getAttribute('aria-label');
  }
  function fail(error){
    stopFrame();
    playing=false;
    warning.textContent='3D 화면을 열 수 없어요. WebGL 2를 지원하는 브라우저에서 다시 시도해 주세요.';
    warning.hidden=false;
    nav.hidden=get('bar').parentElement.hidden=light.hidden=dialog.querySelector('nav').hidden=true;
    console.error(error);
  }
  function frame(now){
    if(!dialog.open || !renderer || document.hidden || !warning.hidden)return;
    const dt=previous===null?0:Math.min(.1,(now-previous)/1000);
    previous=now;
    if(playing){
      travel=Math.min(route.length,travel+dt*route.speed/3.6);
      if(travel>=route.length){playing=false;updateButtons();}
    }
    if(!drag && yaw)yaw=Math.abs(yaw)<.0005?0:yaw*Math.exp(-dt*8);
    try{
      renderer.draw(travel,dusk,yaw);
      if(lastMetre!==Math.floor(travel)){
        lastMetre=Math.floor(travel);
        dashboard(panel,route,travel);
        get('count').textContent=lastMetre+' / '+route.length+' m';
      }
      range.value=travel;
    }catch(error){fail(error);return;}
    if(playing || (!drag&&yaw))raf=requestAnimationFrame(frame);
  }
  function select(course){
    if(!renderer || !routes[course])return;
    route=routes[course];
    travel=yaw=0;lastMetre=-1;drag=null;
    dusk=route.bridge;
    playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
    range.max=route.length;
    get('credit').hidden=!route.local;
    get('caption').textContent=route.name+' · 모의 주행';
    for(const button of tabs)button.setAttribute('aria-pressed',String(course===button.dataset.course));
    try{renderer.select(route);}catch(error){fail(error);return;}
    updateButtons();schedule();
  }
  async function open(course){
    if(dialog.open)return;
    const token=++session;
    dialog.showModal();
    warning.hidden=true;
    nav.hidden=get('bar').parentElement.hidden=light.hidden=dialog.querySelector('nav').hidden=false;
    routes.near=null;
    try{routes.near=nearby(map);}catch(error){console.warn('Nearby road unavailable',error);}
    dialog.querySelector('[data-course=near]').hidden=!routes.near;
    try{
      const {createRenderer}=await import('./renderer.js');
      if(token!==session||!dialog.open)return;
      renderer=createRenderer(canvas);
      select(course);
    }catch(error){if(token===session)fail(error);}
  }
  launch.addEventListener('click',()=>open('city'));
  get('close').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
    session++;stopFrame();renderer?.destroy();renderer=route=drag=null;
    if(['#drive','#bridge'].includes(location.hash))history.replaceState(null,'',location.pathname+location.search);
    launch.focus({preventScroll:true});
  });
  for(const button of tabs)button.onclick=()=>select(button.dataset.course);
  toggle.onclick=()=>{
    if(!route)return;
    if(travel>=route.length)travel=0;
    playing=!playing;updateButtons();schedule();
  };
  light.onclick=()=>{if(route){dusk=!dusk;updateButtons();schedule();}};
  range.oninput=()=>{if(route){travel=range.valueAsNumber;updateButtons();schedule();}};
  canvas.onpointerdown=e=>{
    if(!route || !e.isPrimary)return;
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,yaw};
  };
  canvas.onpointermove=e=>{
    if(!drag || !e.isPrimary)return;
    yaw=Math.max(-.45,Math.min(.45,drag.yaw+(drag.x-e.clientX)/canvas.clientWidth));
    if(!playing)schedule();
  };
  canvas.onlostpointercapture=()=>{drag=null;schedule();};
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();
    if(dialog.open)fail(Error('Drive context lost'));
  });
  document.addEventListener('visibilitychange',schedule);
  window.addEventListener('resize',schedule);
  function deepLink(){
    if(location.hash==='#drive'||location.hash==='#bridge')open(location.hash==='#drive'?'city':'bay');
  }
  window.addEventListener('hashchange',deepLink);
  deepLink();
}
