export const companies = {
  INFY: {name:'Infosys', sector:'Technology', rateSensitivity:0.25},
  HDFCBANK: {name:'HDFC Bank', sector:'Banking', rateSensitivity:1},
  TCS: {name:'Tata Consultancy Services', sector:'Technology', rateSensitivity:0.25},
  RELIANCE: {name:'Reliance Industries', sector:'Energy & industry', rateSensitivity:0.65}
};
export const limits = {position:0.18, sector:0.27, stress:0.05, drawdown:0.08};
export const scenarios = [
  {name:'Broad sell-off', moves:{Technology:-0.12,Banking:-0.14,'Energy & industry':-0.16}},
  {name:'Credit squeeze', moves:{Technology:-0.05,Banking:-0.22,'Energy & industry':-0.11}},
  {name:'Technology reset', moves:{Technology:-0.24,Banking:-0.04,'Energy & industry':-0.08}}
];
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0;
export const pct=(n,d=1)=>(100*n).toFixed(d)+'%';
export const signed=(n,d=1)=>(n>0?'+':'')+pct(n,d);
const ret=(a,b)=>a/b-1;
const valid=n=>Number.isFinite(n)&&n>0;
export function horizon(m) {
  if (/quarter/i.test(m.frequency)) return {steps:1,name:'next reported quarter'};
  if (/month/i.test(m.frequency)) return {steps:1,name:'next reported month'};
  if (/week/i.test(m.frequency)) return {steps:4,name:'next four reported weeks'};
  return {steps:20,name:'next 20 trading sessions'};
}
function aligned(m,symbol,asOf) {
  const idx=m.series.BENCHMARK;
  return m.dates.flatMap((date,i)=>date<=asOf && valid(m.series[symbol]?.[i]) && valid(idx?.[i])?[{date,stock:m.series[symbol][i],bench:idx[i],index:i}]:[]);
}
function feature(rows,i,step) {
  const prev=rows[i-step],now=rows[i];
  return ret(now.stock,prev.stock)-ret(now.bench,prev.bench);
}
function analogForecast(rows,step,index) {
  if(index<step) return {p:0.5,n:0,wins:0,trailing:0,examples:[]};
  const trailing=feature(rows,index,step);
  const observations=[];
  for(let i=step;i+step<=index;i+=step) {
    if(rows[i+step].index-rows[i-step].index!==step*2) continue;
    observations.push({distance:Math.abs(feature(rows,i,step)-trailing),win:feature(rows,i+step,step)>0,date:rows[i].date});
  }
  const selected=observations.sort((a,b)=>a.distance-b.distance).slice(0,12);
  const wins=selected.filter(x=>x.win).length;
  return {p:(wins+4)/(selected.length+8),n:selected.length,wins,trailing,examples:selected.map(o=>o.date)};
}
function evalTrend(rows,steps) {
  const errors=[],outcomes=[];
  for(let i=steps*6;i+steps<rows.length;i+=steps){
    const f=analogForecast(rows,steps,i);
    if(f.n<4 || rows[i+steps].index-rows[i].index!==steps) continue;
    const y=Number(feature(rows,i+steps,steps)>0);
    errors.push((f.p-y)**2); outcomes.push(y);
  }
  return {n:errors.length,brier:errors.length?mean(errors):null,outcomes};
}
export function analyze(m,docs,symbol,events=[],asOf=m.asOf) {
  const rows=aligned(m,symbol,asOf),h=horizon(m);
  const i=rows.length-1,last=rows[i],prev=rows[i-h.steps];
  const trend=analogForecast(rows,h.steps,i);
  const history=rows.slice(-Math.max(5,h.steps*3));
  const peak=Math.max(...history.map(r=>r.stock),0);
  const dd=peak&&last?last.stock/peak-1:0;
  const usableDocs=docs.filter(d=>d.symbol===symbol && d.date<=asOf && d.signal && !['sentiment','headline'].includes(d.kind)).sort((a,b)=>b.date.localeCompare(a.date));
  const recentDocs=usableDocs.filter(d=>(Date.parse(asOf)-Date.parse(d.date))/86400000<=150).slice(0,2);
  const filingAdj=0.025*mean(recentDocs.map(d=>clamp(Number(d.signal)||0,-1,1)));
  const riskAdj=clamp(dd*0.16,-0.04,0);
  const accepted=events.filter(e=>['verified','scenario'].includes(e.status) && (e.symbol==='MARKET'||e.symbol===symbol));
  const rateAdj=clamp(accepted.reduce((v,e)=>v+(Number(e.rateBps)||0),0)/-100*0.08*companies[symbol].rateSensitivity,-0.12,0.12);
  const issuerAdj=clamp(accepted.filter(e=>e.symbol===symbol && e.direction && !recentDocs.some(d=>d.id===e.evidenceId)).reduce((v,e)=>v+0.025*e.direction,0),-0.05,0.05);
  const probability=clamp(trend.p+filingAdj+riskAdj+rateAdj+issuerAdj,0.15,0.85);
  return {symbol,asOf,rows,trend,horizon:h,probability,dd,filingAdj,riskAdj,rateAdj,issuerAdj,recentDocs,accepted,score:evalTrend(rows,h.steps),stockReturn:last&&prev?ret(last.stock,prev.stock):null,benchReturn:last&&prev?ret(last.bench,prev.bench):null};
}
export function allocate(analyses,brake=false) {
  const weights=Object.fromEntries(analyses.map(a=>[a.symbol,0]));
  const sectors={};
  if(!brake) for(const a of [...analyses].sort((a,b)=>b.probability-a.probability)) {
    if (!a.trend.n || a.probability<=0.5) continue;
    const sector=companies[a.symbol].sector;
    const weight=Math.max(0,Math.min(limits.position,(a.probability-0.5)*1.6,limits.sector-(sectors[sector]||0)));
    weights[a.symbol]=weight;
    sectors[sector]=(sectors[sector]||0)+weight;
  }
  const losses=scenarios.map(s=>-Object.entries(weights).reduce((n,[sym,w])=>n+w*s.moves[companies[sym].sector],0));
  const scale=Math.min(1,limits.stress/(Math.max(...losses)||1e-12));
  for(const key in weights) weights[key]*=scale;
  return {weights,cash:1-Object.values(weights).reduce((a,b)=>a+b,0),losses:losses.map(v=>v*scale),scale};
}
export function portfolio(m,docs,events=[],asOf=m.asOf) {
  const symbols=Object.keys(companies).filter(s=>m.series[s]);
  let peak=1,value=1,maxDD=0,brake=false;
  let prior={},path=[],previousIndex=-1,breachedOn=null;
  for(let i=0;i<m.dates.length && m.dates[i]<=asOf;i++) {
    // Rebalance only when all marks exist. Cash earns zero; carry positions across missing marks.
    if(![...symbols,'BENCHMARK'].every(s=>valid(m.series[s][i]))) continue;
    if(previousIndex>=0) value*=1+symbols.reduce((s,k)=>s+(prior[k]||0)*ret(m.series[k][i],m.series[k][previousIndex]),0);
    peak=Math.max(peak,value); maxDD=Math.max(maxDD,1-value/peak);
    if(1-value/peak>=limits.drawdown && !brake){brake=true;breachedOn=m.dates[i];}
    path.push({date:m.dates[i],value});
    // Replay only the as-of statistical model; curated source availability is not assumed historically.
    const historic=symbols.map(s=>analyze(m,[],s,[],m.dates[i]));
    prior=allocate(historic,brake).weights;
    previousIndex=i;
  }
  const current=symbols.map(s=>analyze(m,docs,s,events,asOf));
  return {...allocate(current,brake),value,maxDD,brake,breachedOn,path};
}
