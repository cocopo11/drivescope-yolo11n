export function clock(v){
  const n=Math.round(v*100);
  return Math.floor(n/6000)+':'+String(Math.floor(n/100)%60).padStart(2,'0')+'.'+String(n%100).padStart(2,'0');
}

function node(parent,tag,attrs,content){
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
  if(content!=null)el.textContent=content;
  parent.append(el);
  return el;
}

const left=42, right=28;
export function sampleAt(svg,clientX,count){
  const rect=svg.getBoundingClientRect();
  return (clientX-rect.left-left)*(count-1)/(rect.width-left-right);
}

function scale(value){
  if(!value) return 1;
  const magnitude=10**Math.floor(Math.log10(value));
  return Math.ceil(value/magnitude*2)*magnitude/2;
}

export function graph(svg, meta, trace, kind){
  svg.replaceChildren();
  const w=svg.clientWidth,h=svg.clientHeight;
  if(!w || !h) return ()=>{};
  const last=meta.count-1;
  const series=kind==='speed'?['target','speed']:[kind];
  const colors={target:'var(--goal)',speed:'var(--speed)',lateral:'var(--speed)',steer:'var(--command)',brake:'var(--command)'};
  const signed=kind==='lateral'||kind==='steer';
  const max=scale(Math.max(...series.flatMap(k=>trace[k].map(p=>Math.abs(p[1]))),kind==='speed'?meta.cruise:0));
  const min=signed?-max:0;
  const x=i=>left+(w-left-right)*i/last;
  const y=v=>11+(max-v)/(max-min)*(h-35);
  for(let i=0;i<=2;i++){
    const v=min+(max-min)*i/2;
    node(svg,'line',{x1:left,y1:y(v),x2:x(last),y2:y(v),stroke:'var(--line)'});
    node(svg,'text',{x:left-6,y:y(v)+4,'text-anchor':'end'},Number(v.toPrecision(3)));
  }
  const ticks=Math.max(2,Math.floor((w-left-right)/85));
  for(let k=0;k<=ticks;k++){
    const i=Math.round(k*last/ticks);
    const t=i/meta.fps;
    node(svg,'text',{x:x(i),y:h-5,'text-anchor':'middle'},clock(t));
  }
  const dots=[];
  for(const name of series){
    const pts=trace[name].map(([i,v])=>x(i).toFixed(2)+','+y(v).toFixed(2));
    node(svg,'polyline',{fill:'none',stroke:colors[name],points:pts.join(' '),'stroke-width':name==='target'?1.8:2.3,
        'stroke-linejoin':'round','stroke-dasharray':name==='target'?'5 4':'none'});
    dots.push([name,node(svg,'circle',{r:4.6,stroke:'white','stroke-width':1.7,fill:colors[name]})]);
  }
  const cursor=node(svg,'line',{y1:4,y2:h-21,stroke:'var(--cursor)','stroke-dasharray':'3 3'});
  return (i,r)=>{
    cursor.setAttribute('x1',x(i));cursor.setAttribute('x2',x(i));
    const values={speed:r.speed*3.6,target:r.target*3.6,lateral:r.gt.offset,
      brake:r.sent?r.sent.brake*100:null,steer:r.sent?.steer};
    for(const [key,dot] of dots){
      const v=values[key];
      dot.setAttribute('visibility',v==null?'hidden':'visible');
      if(v!=null){dot.setAttribute('cx',x(i));dot.setAttribute('cy',y(v))}
    }
  };
}

export function route(svg,trace){
  svg.replaceChildren();
  const w=svg.clientWidth,h=svg.clientHeight;
  const all=trace.reference.concat(trace.driven);
  const extent=k=>all.reduce(([lo,hi],p)=>[Math.min(lo,p[k]),Math.max(hi,p[k])],[Infinity,-Infinity]);
  const [x0,x1]=extent(0), [y0,y1]=extent(1);
  const s=Math.min((w-42)/Math.max(.01,x1-x0),(h-52)/Math.max(.01,y1-y0));
  const point=([x,y])=>[w/2+(x-(x0+x1)/2)*s,h/2+(y-(y0+y1)/2)*s];
  for(const [points,color,width] of [[trace.reference,'var(--track)',9],[trace.driven,'var(--speed)',3]]){
    node(svg,'polyline',{points:points.map(p=>point(p).join(',')).join(' '),stroke:color,'stroke-width':width,
        'stroke-linecap':'round','stroke-linejoin':'round',fill:'none'});
  }
  for(const [p,label] of [[trace.reference[0],'출발'],[trace.reference.at(-1),'도착']]){
    const [x,y]=point(p);
    node(svg,'circle',{cx:x,cy:y,r:4,fill:'white'});
    node(svg,'text',{x,y:y<35?y+21:y-13,'text-anchor':'middle'},label);
  }
  const marker=node(svg,'circle',{r:6.4,stroke:'#081727','stroke-width':2,fill:'var(--here)'});
  return (_,row)=>{
    const [x,y]=point(row.gt.pos);
    marker.setAttribute('cx',x);marker.setAttribute('cy',y);
  };
}
