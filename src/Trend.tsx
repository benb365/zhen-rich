import { useEffect, useRef, useState } from '@lynx-js/react';
import { formatNumber } from './analytics.js';

const day = 86400000;
const height = 142;
const px = n => n+'px';
const clamp = (n,low,high) => Math.max(low,Math.min(high,n));
const time = s => new Date(s.length === 10 ? s+'T00:00:00' : s+':00').getTime();
const dateText = n => {
  const d=new Date(n);
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('.');
};
function axisValue(n) { return Math.abs(n)>=10000 ? formatNumber(n/10000,null)+'万' : formatNumber(n,null); }

export function Trend({ series, range, onPoint }) {
  const start=time(range.from), end=time(range.to+'T23:59')+59999, full=end-start;
  const min=range.from.slice(0,7)===range.to.slice(0,7) ? full : Math.min(full,30*day);
  const [window,setWindow]=useState({left:start,span:full});
  const [width,setWidth]=useState(250);
  const actual=useRef(window), finger=useRef(null), suppress=useRef(false);
  const plotLeft=useRef(0);
  const points=series.flatMap(s=>s.points);
  function update(left,span) {
    span=clamp(span,min,full);
    const next={left:clamp(left,start,end-span),span};
    actual.current=next; setWindow(next);
  }
  function zoom(factor,ratio) {
    const old=actual.current, span=clamp(old.span*factor,min,full);
    update(old.left+(old.span-span)*ratio,span);
  }
  useEffect(()=>{
    const emitter=lynx.getJSModule('GlobalEventEmitter');
    const wheel=e=>zoom(Math.exp(e.delta*0.003),clamp(e.ratio,0,1));
    const pan=e=>{const v=actual.current; update(v.left-e.ratio*v.span,v.span);};
    emitter.addListener('ledger-chart-wheel',wheel);
    emitter.addListener('ledger-chart-pan',pan);
    return ()=>{emitter.removeListener('ledger-chart-wheel',wheel);emitter.removeListener('ledger-chart-pan',pan);};
  },[start,end]);
  function gesture(e) {
    const t=e.touches || [];
    if (!t.length) {finger.current=null; return;}
    const a=t[0], b=t[1], x=b?(a.clientX+b.clientX)/2:a.clientX;
    const distance=b?Math.abs(a.clientX-b.clientX):0;
    const previous=finger.current;
    if (!previous || e.type==='touchstart' || previous.count!==t.length) {
      if(e.type==='touchstart' && t.length===1) suppress.current=false;
      if(b) suppress.current=true;
      finger.current={count:t.length,x,y:a.clientY,distance,...actual.current}; return;
    }
    if (b && distance>=4 && previous.distance>=4) {
      const span=clamp(previous.span*previous.distance/distance,min,full);
      const at=previous.left+clamp((previous.x-plotLeft.current)/width,0,1)*previous.span;
      update(at-clamp((x-plotLeft.current)/width,0,1)*span,span);
    } else if(!b && Math.abs(x-previous.x)>5 && Math.abs(x-previous.x)>Math.abs(a.clientY-previous.y)) {
      suppress.current=true; update(previous.left-(x-previous.x)/width*previous.span,previous.span);
    }
  }
  let lo=Infinity, hi=-Infinity;
  for(const p of points){lo=Math.min(lo,p.value);hi=Math.max(hi,p.value);}
  if(!points.length){lo=0;hi=1;}
  const pad=(hi-lo || Math.max(1,Math.abs(hi)*0.12))*0.1;
  const rawStep=(hi-lo+2*pad)/3, base=10**Math.floor(Math.log10(rawStep));
  const step=([1,2,2.5,5,10].find(v=>v*base>=rawStep)||10)*base;
  lo=Math.floor((lo-pad)/step)*step; hi=Math.ceil((hi+pad)/step)*step;
  const x=stamp=>(stamp-window.left)/window.span*width;
  const y=value=>(hi-value)/(hi-lo)*(height-12)+6;
  const grid=[], ticks=[], nodes=[];
  for(let i=0;i<=Math.round((hi-lo)/step);i++)grid.push(lo+i*step);
  const last=window.left+window.span, tick=new Date(window.left);
  tick.setHours(0,0,0,0);tick.setDate(1);
  if(tick.getTime()<window.left)tick.setMonth(tick.getMonth()+1);
  let skip=Math.max(1,Math.ceil(window.span/(30.45*day)/Math.max(2,width/52)));
  if(skip>=12) {
    skip=Math.ceil(skip/12)*12;
    if(tick.getMonth()!==0)tick.setFullYear(tick.getFullYear()+1,0,1);
  }
  for(;tick.getTime()<=last;tick.setMonth(tick.getMonth()+skip))ticks.push(tick.getTime());
  if(!ticks.length)ticks.push(window.left);
  for(const line of series) {
    let prev=null;
    for(const p of line.points){
      const bx=x(time(p.at)), by=y(p.value);
      if(prev && prev.bx<=width && bx>=0 && (bx!==prev.bx || by!==prev.by)){
        const ax=prev.bx,ay=prev.by, dx=bx-ax,dy=by-ay;
        const x1=Math.max(0,ax),x2=Math.min(width,bx);
        const y1=dx?ay+dy*(x1-ax)/dx:ay,y2=dx?ay+dy*(x2-ax)/dx:by;
        const length=Math.hypot(x2-x1,y2-y1), angle=Math.atan2(y2-y1,x2-x1)*180/Math.PI;
        nodes.push(<view key={line.name+p.at+'s'} className="plot-line" style={{left:px((x1+x2-length)/2),top:px((y1+y2)/2-1),width:px(length),backgroundColor:line.color,transform:'rotate('+angle+'deg)'}}/>);
      }
      if(bx>=0 && bx<=width)nodes.push(<view key={line.name+p.at+'p'} className="plot-hit" style={{left:px(bx-10),top:px(by-10)}} bindtap={()=>{if(!suppress.current)onPoint(p.ids); suppress.current=false;}}><view className="plot-dot" style={{borderColor:line.color}}/></view>);
      prev={bx,by};
    }
  }
  // Keep gestures that start in the chart out of the overview pull handler.
  return <view className="chart" catchtouchstart={()=>{}}>
    <view className="options">{series.map(s=><view className="legend-item" key={s.name}><view className="dot" style={{backgroundColor:s.color}}/><text className="muted small">{s.name}</text></view>)}</view>
    <view className="plot-row"><view className="plot-axis">{grid.map(v=><text key={v} className="axis-label" style={{top:px(y(v)-7)}}>{axisValue(v)}</text>)}</view>
    <view id="trend-plot" className="plot" bindlayoutchange={e=>{const b=e.detail;if(b.width>0)setWidth(b.width);plotLeft.current=b.left;}}
      bindtouchstart={gesture} bindtouchmove={gesture} bindtouchend={gesture} bindtouchcancel={()=>{finger.current=null;}}>
      {grid.map(v=><view key={v} className="grid-h" style={{top:px(y(v))}}/>)}
      {ticks.map(t=><view key={t} className="grid-v" style={{left:px(x(t))}}/>)}
      {nodes}
      {!points.length && <text className="plot-empty">所选期间还没有记录</text>}
      {ticks.map(t=><text key={t} className="month-label" style={{left:px(clamp(x(t)-20,0,Math.max(0,width-46)))}}>{new Date(t).getMonth()===0?new Date(t).getFullYear()+'年':new Date(t).getMonth()+1+'月'}</text>)}
    </view></view>
    <text className="muted small chart-hint">{(lynx.__globalProps as {chartWheelHint?: boolean}).chartWheelHint===true
      ? 'Ctrl/⌘ + 滚轮缩放' : dateText(window.left)+' — '+dateText(last)}</text>
  </view>;
}
