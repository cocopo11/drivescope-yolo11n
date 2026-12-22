export async function json(url,signal){
  const response=await fetch(url,{signal});
  if(!response.ok) throw Error('HTTP '+response.status);
  return response.json();
}

// Keep at most the current block and its two neighbours. A rapid scrub cancels
// distant requests even when the selected recording stays the same.
export class Blocks {
  constructor(meta,base){
    this.meta=meta;
    this.base=base;
    this.blocks=new Map();
  }
  clear(center=Infinity){
    for(const [n,block] of this.blocks){
      if(Math.abs(n-center)>1){
        block.abort.abort();
        this.blocks.delete(n);
      }
    }
  }
  get(index){
    const {chunk,count,id,first,fps}=this.meta;
    const n=Math.floor(index/chunk);
    if(!this.blocks.has(n)){
      const abort=new AbortController();
      const block={abort};
      block.promise=json(new URL(n+'.json',this.base),abort.signal).then(data=>{
        if(data.id!==id || data.start!==n*chunk || data.rows.length!==Math.min(chunk,count-data.start) ||
          data.rows.some((r,i)=>r.frame!==first+data.start+i || Math.abs(r.t-(data.start+i)/fps)>1e-6)){
          throw Error('Invalid frame data');
        }
        // The A2 measurements are the original public series, indexed by sensor frame.
        if(id==='A2'){
          data.rows.forEach((row,i)=>{
            const sample=driveSeries.samples[data.start+i];
            if(sample.frame!==row.frame || sample.t!==row.t ||
                sample.demand!==(row.sent?.brake??null) || sample.applied!==row.applied.brake){
              throw Error('A2 frame mismatch');
            }
            // A2 calls its scalar brake measurement "applied". Preserve the full control vector.
            const {speed,target,gap,mode}=sample;
            Object.assign(row,{speed,target,gap,mode});
          });
        }
        block.rows=data.rows;
        return data.rows;
      });
      this.blocks.set(n,block);
    }
    return this.blocks.get(n);
  }
  around(index){
    const {chunk,count}=this.meta;
    this.clear(Math.floor(index/chunk));
    const block=this.get(index);
    if(chunk-index%chunk<=Math.ceil(this.meta.fps*3) && index+chunk-index%chunk<count){
      this.get(index+chunk-index%chunk).promise.catch(()=>{});
    }
    return block;
  }
}

export function createPlayer(meta, {canvas,video,render,onReady,transport,unavailable,loading}){
  const signal=new AbortController();
  const base=new URL('./records/'+meta.id+'/',import.meta.url);
  const {count,fps,chunk}=meta, last=count-1;
  const pages=new Blocks(meta,base);
  const ctx=canvas.getContext('2d',{alpha:false});
  const native=typeof video.requestVideoFrameCallback==='function';
  let current=0,pending=null,job=0,cb=null,retry=0,tries=0;
  let ready=false,playing=false,failed=false;
  const alive=()=>!signal.signal.aborted && !failed;
  const clamp=i=>Math.max(0,Math.min(last,Math.round(i)));
  const listen=(type,fn)=>video.addEventListener(type,()=>{if(alive())fn()},{signal:signal.signal});
  function cancel(){
    cancelAnimationFrame(retry);
    if(cb!==null){
      if(native)video.cancelVideoFrameCallback(cb);
      else cancelAnimationFrame(cb);
      cb=null;
    }
  }
  function destroy(){
    job++;
    signal.abort();pages.clear();cancel();
    video.pause();video.removeAttribute('src');video.load();video.remove();
  }
  function fail(err){
    if(!alive()||err?.name==='AbortError')return;
    failed=true;destroy();unavailable();
  }
  function draw(i,source){
    const r=pages.get(i).rows[i%chunk];
    ctx.drawImage(source,0,0,canvas.width,canvas.height);
    pending=null;current=i;
    render(i,r);
    transport(playing,i);
  }
  function start(){
    if(!alive()||!playing||pending!==null)return;
    video.play().catch(e=>{
      if(e.name!=='AbortError'&&alive()){
        playing=false;transport(false,current);
      }
    });
  }
  function present(timestamp,seek=false){
    if(!alive()||video.seeking||video.readyState<2)return false;
    let vf;
    try {
      // The canvas, labels and chart cursors always describe the same image.
      if(window.VideoFrame){
        try{vf=new VideoFrame(video)}catch{/* Older decoders use the media clock. */}
      }
      const i=clamp(vf?Math.round(vf.timestamp*fps/1e6):
        timestamp!=null?Math.round(timestamp*fps):Math.floor(video.currentTime*fps+1e-6));
      if(seek && i!==pending)return false;
      const block=pages.around(i);
      if(!block.rows){
        // Hold the last complete pair, never show different-frame telemetry.
        go(i,playing);
        return false;
      }
      draw(i,vf||video);
      return true;
    }finally{vf?.close()}
  }
  function finish(){
    cancelAnimationFrame(retry);
    if(!alive()||pending===null||video.seeking||!ready)return;
    if(!pages.get(pending).rows)return;
    if(present(null,true)){
      if(playing)start();
    }else if(++tries<150)retry=requestAnimationFrame(finish);
    else fail();
  }
  function next(){
    if(!alive()||!playing||pending!==null||cb!==null)return;
    const update=(_,frame)=>{
      cb=null;
      if(!playing||pending!==null||!alive())return;
      present(frame?.mediaTime);
      next();
    };
    cb=native?video.requestVideoFrameCallback(update):requestAnimationFrame(update);
  }
  async function go(value,resume=false){
    if(!alive()||!ready)return;
    const ticket=++job;
    const target=clamp(value);
    cancel();
    video.pause();
    pending=target;playing=resume;tries=0;
    transport(playing,target);
    const block=pages.around(target);
    if(!block.rows)loading();
    try{
      await block.promise;
      if(ticket!==job||!alive())return;
      // Seek just inside the PTS interval, including the last sample.
      video.currentTime=(target+(target===0?0:.08))/fps;
      if(!video.seeking)retry=requestAnimationFrame(finish);
    }catch(e){if(ticket===job)fail(e)}
  }
  function toggle(){
    if(!ready||!alive())return;
    if(playing)return go(pending??current,false);
    if((pending??current)===last||video.ended)return go(0,true);
    playing=true;
    transport(true,pending??current);
    start();
  }
  listen('error',fail);
  listen('seeked',finish);
  listen('playing',next);
  listen('pause',()=>{
    if(playing&&pending===null&&video.paused&&!video.ended){
      playing=false;cancel();transport(false,current);
    }
  });
  listen('ended',()=>{
    if(!video.ended)return;
    cancel();playing=false;
    if(!present((count-1)/fps)||current!==last)go(last);
    else transport(false,last);
  });
  const decoded=new Promise(resolve=>listen('loadeddata',resolve));
  video.src=new URL(meta.id==='A2'?'../../drive.mp4':'drive.mp4',base);
  Promise.all([decoded,pages.get(0).promise,json(new URL('trace.json',base),signal.signal)]).then(([, ,trace])=>{
    if(!alive())return;
    if(trace.id!==meta.id || !Number.isFinite(video.duration) || Math.abs(video.duration-meta.duration)>.5/fps ||
        video.videoWidth!==meta.width || video.videoHeight!==meta.height)throw Error('Wrong source');
    ready=true;
    pending=0;
    onReady(trace);finish();
  }).catch(fail);
  return {go,toggle,destroy,step:delta=>go((pending??current)+delta)};
}
