import {createPlayer,json} from './player.js';
import {clock,graph,route,sampleAt} from './graphics.js?v=design';

const $=id=>document.getElementById(id);
const text=(id,str)=>{$(id).textContent=str};
const board=$('board'), lens=$('lens'), slider=$('sample');
const scale=(n,d=2,unit='')=>n==null?'—':n.toFixed(d)+unit;
const speed=n=>scale(n*3.6,2,' km/h');
const distance=n=>Math.abs(n)>=1000?scale(n/1000,3,' km'):scale(n,2,' m');
const percent=n=>n==null?'—':scale(n*100,1,'%');
const modes={FOLLOW:'추종',DECELERATE:'감속',DESTINATION_STOP:'목적지 제동',
  acquire:'인식 준비',straight:'직진',curve:'곡선',curve_entry:'곡선 진입',recover:'조향 복원',
  approach:'목적지 감속',stopping:'정지 제동',hold:'정지 유지',degraded:'관측 저하'};
let player,meta,trace,row,idx=0,marks=[],selected=[],ready=false;
function node(tag,content){
  const e=document.createElement(tag);
  if(content!=null)e.textContent=content;
  return e;
}
function drawGraphs(){
  if(!trace)return;
  marks=[graph($('velocity'),meta,trace,'speed'),graph($('commands'),meta,trace,$('signal').value)];
  if(!$('evaluation').hidden){
    marks.push(graph($('lateral'),meta,trace,'lateral'),route($('route'),trace));
  }
  if(row)updateGraphs();
}
function updateGraphs(){
  text('v-now',scale(row.speed*3.6));text('v-target',scale(row.target*3.6));
  text('v-control',$('signal').value==='brake'?percent(row.sent?.brake):scale(row.sent?.steer,4));
  for(const draw of marks)draw(idx,row);
  if(!$('evaluation').hidden){
    text('lateral-value',scale(row.gt.offset,4,' m'));
    text('gt-now','기준선 진행 거리 '+distance(row.gt.station)+'  ·  횡오차 '+scale(row.gt.offset,4,' m')+
        (row.gt.gap==null?'':'  ·  차체 간격 '+distance(row.gt.gap))+
        (row.gt.lead==null?'':'  ·  시나리오 선행차 속도 '+speed(row.gt.lead)));
  }
}
function render(i,r){
  idx=i;row=r;
  board.classList.remove('loading');$('notice').hidden=true;
  board.dataset.case=meta.id;board.dataset.frame=r.frame;
  slider.value=i;slider.setAttribute('aria-valuetext',r.t.toFixed(2)+'초, 프레임 '+r.frame);
  text('time',clock(r.t));
  for(const id of ['frame','mobile-frame'])text(id,'F'+r.frame);
  text('mode',modes[r.mode]||r.mode);
  text('speed',speed(r.speed));text('target',speed(r.target));
  text('travel',distance(r.distance));text('remain',distance(r.remaining));
  text('gap',meta.id==='A2'?
      (r.gap==null?'—':(r.lead==null?'':'#'+r.lead+'  ·  ')+distance(r.gap)):percent(r.confidence));
  text('gas',percent(r.sent?.throttle));text('gas-applied',percent(r.applied.throttle));
  text('demand',percent(r.sent?.brake));text('applied',percent(r.applied.brake));
  text('steer',scale(r.sent?.steer,4));text('steer-applied',scale(r.applied.steer,4));
  text('sensor','관측 F'+r.frame+' · 녹화 시각 '+scale(r.t,2,'초')+' · 차선 신뢰도 '+percent(r.confidence));
  const event=meta.events.filter(e=>e.index<=i).at(-1);
  for(const [k,el] of selected.entries())el.setAttribute('aria-pressed',String(meta.events[k]===event));
  let title=event?.label||'주행 시작', note=event?.note||'그래프에서 시점을 선택하거나 아래 주요 장면으로 이동하세요.';
  if(event?.gt)title+=' · 사후 기록';
  if(event && r.t-event.t>12 && meta.id!=='A2'){
    title='주행 기록 · '+clock(r.t);
    note=meta.description;
  }
  if(i===meta.count-1){title='마지막 관측';note='새 명령을 보내지 않았습니다. 적용값은 직전 명령을 반영합니다.'}
  text('event',title);text('explanation',note);
  updateGraphs();
}
function transport(playing,i){
  $('play').classList.toggle('playing',playing);
  const label=playing?'일시정지':'재생';
  $('play').title=label+' (Space)';$('play').setAttribute('aria-label',label);
  $('launch').hidden=!ready||playing||i!==0;
  $('prev').disabled=!ready||i===0;$('next').disabled=!ready||i===meta.count-1;
  for(const el of [slider,$('restart'),$('play'),$('signal'),$('rate'),...selected])el.disabled=!ready;
}
function evaluate(open){
  $('evaluation').hidden=!open;
  $('gt-toggle').setAttribute('aria-expanded',String(open));
  text('gt-toggle',open?'GT 사후 평가 닫기':'GT 사후 평가 보기');
  drawGraphs();
}
function change(next,autoplay=false){
  player?.destroy();player=null;
  ready=false;row=trace=null;marks=[];idx=0;
  meta=next;const m=meta;
  board.hidden=false;board.classList.add('loading');
  delete board.dataset.case;delete board.dataset.frame;
  for(const id of ['velocity','commands','lateral','route','gt-now','time','frame','mobile-frame','sensor',
      'mode','speed','target','travel','remain','gap','gas','gas-applied','demand','applied','steer',
      'steer-applied','event','explanation','v-now','v-target','v-control','lateral-value'])text(id,'');
  $('details').hidden=true;$('record').open=false;evaluate(false);
  for(const button of $('picker').children)button.setAttribute('aria-pressed',String(button.dataset.id===m.id));
  $('case').replaceChildren(node('span',m.id),' '+m.title);
  text('verdict',m.description);
  $('verdict').classList.toggle('caution',m.id==='C5-15-R1');
  text('source',m.map+(m.map==='OpenDriveMap'?' 생성 시험로':' 설치 맵')+' · 녹화 '+clock(m.duration)+' · '+m.fps+' FPS');
  for(const [id,key,title] of [['result','functional','기능'],['realtime','realtime','실시간']]){
    text(id,title+(m[key]?' 통과':' 미달'));$(id).className=m[key]?'pass':'warn';
  }
  text('definition','명령 간격');
  text('cycle',scale(m.cycle,2,' ms'));
  text('model','YOLO11n v3 FP32 · ByteTrack');
  text('performance','순항 설정 '+m.cruise+' km/h · 폐루프 '+scale(m.throughput,2,' FPS')+' · 최고 '+scale(m.peak,2,' km/h'));
  text('origin',m.revision+' · '+m.count.toLocaleString('ko-KR')+'프레임. 녹화 재생률은 20 FPS이며 폐루프 처리량은 실험 당시 실제 경과 시간으로 측정했습니다.');
  text('context','기능과 실시간 평가는 선택한 한 회차의 결과입니다. 명령 간격은 연속한 제어 호출이 반환된 시점의 차이입니다.');
  $('metrics').replaceChildren(...['실측 '+distance(m.distance)+' / 목표 '+m.goal+' m','차로 이탈 '+m.departures+'회',
    '충돌 '+m.collisions+'건','명령 p95 '+scale(m.command,2,' ms'),m.functional?'정차 완주':'기능 미달'].map(t=>node('span',t)));
  text('gap-title',m.id==='A2'?'추적 ID · 추정 차간거리':'차선 신뢰도');
  text('notice','녹화와 관측을 불러오는 중입니다.');
  $('notice').hidden=false;$('retry').hidden=true;
  const focus=m.events.find(e=>e.label===(m.id==='A2'?'선행차 감속':'첫 좌측 곡선'));
  text('highlight',m.id==='A2'?'감속 보기':'첫 곡선 보기');
  $('highlight').hidden=false;
  $('highlight').onclick=()=>player.go(focus.index,true);
  document.querySelector('.duration').textContent=' / '+clock(m.duration);
  $('rate').value='1';$('signal').value=m.id==='A2'?'brake':'steer';
  slider.max=m.count-1;slider.value=0;slider.removeAttribute('aria-valuetext');
  selected=m.events.map(e=>{
    const button=node('button',e.label);
    const t=node('time',clock(e.t));t.dateTime='PT'+e.t+'S';
    button.append(t);button.title=e.t.toFixed(2)+'초 · F'+e.frame+(e.gt?' · 사후 기록':'');
    button.onclick=()=>player.go(e.index);
    return button;
  });
  $('events').style.setProperty('--events',selected.length);
  $('events').replaceChildren(...selected);
  transport(false,0);
  lens.width=m.width;lens.height=m.height;
  lens.setAttribute('aria-label',m.id+' '+m.title+' 전방 카메라 녹화');
  const video=node('video');video.id='drive';video.muted=true;video.playsInline=true;
  video.setAttribute('aria-hidden','true');video.preload='auto';$('camera').prepend(video);
  player=createPlayer(m,{canvas:lens,video,transport,render,
    onReady(data){
      trace=data;ready=true;
      $('details').hidden=false;board.classList.remove('loading');drawGraphs();
      if(autoplay)player.go(0,true);
    },
    loading(){text('notice','선택한 구간을 불러오는 중입니다.');$('notice').hidden=false},
    unavailable(){
      ready=false;transport(false,0);
      text('notice','녹화와 측정값을 확인할 수 없습니다. 다시 불러오세요.');
      $('notice').hidden=false;$('retry').hidden=false;
    }});
}
$('retry').onclick=()=>change(meta);
$('gt-toggle').onclick=()=>evaluate($('evaluation').hidden);
$('signal').onchange=drawGraphs;
slider.oninput=()=>player.go(slider.valueAsNumber);
$('prev').onclick=()=>player.step(-1);$('next').onclick=()=>player.step(1);
$('play').onclick=lens.onclick=()=>{if(ready)player.toggle()};
$('restart').onclick=$('start').onclick=()=>player.go(0,true);
$('rate').onchange=()=>{$('drive').playbackRate=Number($('rate').value)};
const observer=new ResizeObserver(drawGraphs);
for(const id of ['velocity','commands','lateral','route']){
  const svg=$(id);
  observer.observe(svg);
  if(id==='route')continue;
  const seek=e=>{if(ready)player.go(sampleAt(svg,e.clientX,meta.count))};
  svg.onpointerdown=e=>{if(!e.button){svg.setPointerCapture(e.pointerId);seek(e)}};
  svg.onpointermove=e=>{if(svg.hasPointerCapture(e.pointerId))seek(e)};
}
function fullLabel() {
  const expanded = document.fullscreenElement === board || board.classList.contains('expanded');
  const label = expanded ? '전체화면 종료' : '전체화면';
  $('full').setAttribute('aria-label', label);
  $('full').title = label + ' (F)';
  $('full').setAttribute('aria-pressed', String(expanded));
}
document.addEventListener('fullscreenchange', fullLabel);
$('full').addEventListener('click', async () => {
  if (document.fullscreenElement === board) await document.exitFullscreen();
  else if (board.classList.contains('expanded')) board.classList.remove('expanded');
  else {
    try {
      await board.requestFullscreen();
    } catch {
      // Keep the controls and live graphs together even without the Fullscreen API.
      board.classList.add('expanded');
    }
  }
  fullLabel();
});
document.addEventListener('keydown', e => {
  if (!ready || $('figure').open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' && board.classList.contains('expanded')) {
    $('full').click();
    return;
  }
  if (e.target.matches('select, input, summary, a') ||
      (e.code === 'Space' && e.target.matches('button'))) return;
  if (board.getBoundingClientRect().bottom <= 0 || board.getBoundingClientRect().top >= innerHeight) return;
  if (e.key === 'ArrowLeft') player.step(-1);
  else if (e.key === 'ArrowRight') player.step(1);
  else if (e.code === 'Space' && !e.repeat) player.toggle();
  else if (e.key.toLowerCase() === 'f' && !e.repeat) $('full').click();
  else return;
  e.preventDefault();
});

const dialog = $('figure');
$('close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', e => {
  if (e.target === dialog) dialog.close();
});
for (const link of document.querySelectorAll('.pair a, .structure')) {
  link.addEventListener('click', e => {
    if (!dialog.showModal || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const image = dialog.querySelector('img');
    image.alt = link.querySelector('img')?.alt || '주행 인지와 차량 제어 시스템 구조';
    image.src = link.href;
    text('figure-title', image.alt);
    dialog.showModal();
  });
}

const catalog=json(new URL('./catalog.json',import.meta.url));
catalog.then(data=>{
  if(data.version!==1)throw Error('Incompatible manifest');
  const wanted=new URL(location.href).searchParams.get('drive');
  for(const item of data.cases){
    const button=node('button');
    button.dataset.id=item.id;
    const rating='기능 '+(item.functional?'통과':'미달')+' · 실시간 '+(item.realtime?'통과':'미달');
    const details=node('span',item.cruise+' km/h · '+distance(item.distance));
    const duration=node('span',' '+clock(item.duration));
    duration.className='clip-duration';
    details.append(duration);
    button.append(node('small',item.revision),node('b',item.title),details,node('small',rating));
    button.onclick=()=>{if(item!==meta)change(item)};
    $('picker').append(button);
  }
  change(data.cases.find(m=>m.id===wanted)||data.cases.find(m=>m.id===data.default));
}).catch(()=>text('source','녹화 목록을 불러올 수 없습니다. 페이지를 다시 열어 주세요.'));

// Stills do not fetch any video. Play the chosen recording in the same synced view.
for(const preview of document.querySelectorAll('#clips button')){
  preview.onclick=async()=>{
    const data=await catalog.catch(()=>null);
    if(!data){
      $('trace').scrollIntoView();
      return;
    }
    const item=data.cases.find(m=>m.id===preview.dataset.drive);
    if(item===meta && ready)player.go(0,true);
    else change(item,true);
    board.focus({preventScroll:true});
    $('case').scrollIntoView({block:'start'});
  };
}
$('curves').onclick=async()=>{
  const data=await catalog.catch(()=>null);
  if(data && meta.id==='A2')change(data.cases.find(m=>m.id===data.default));
};
