import {verifyItem} from './intake.mjs';
import {fetchLiveFeed} from './feed.mjs';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
let liveCache=null,livePending=null;
export async function route(request,assets) {
  const {pathname}=new URL(request.url);
  if(pathname==='/api/live' && request.method==='GET'){
    if(!liveCache || Date.now()-liveCache.saved>300000){
      try{livePending??=fetchLiveFeed();liveCache={saved:Date.now(),data:await livePending};}catch{return json({error:'Live feeds unavailable. Archived sources remain accessible.'},503);}finally{livePending=null;}
    }
    return json(liveCache.data);
  }
  if(pathname==='/api/verify' && request.method==='POST'){
    if(!request.headers.get('content-type')?.includes('application/json'))return json({error:'Expected JSON'},415);
    if(request.headers.get('origin') && request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Use the desk on this origin'},403);
    try{
      const body=await request.text();if(body.length>12000)return json({error:'Item too large'},413);
      const v=JSON.parse(body);return json(await verifyItem({passage:v.passage,url:v.url},JSON.parse(assets['/data/evidence.json'])));
    }catch{return json({error:'Could not read this feed item'},400);}
  }
  if(request.method!=='GET' && request.method!=='HEAD')return json({error:'Method unavailable'},405);
  const key=pathname==='/'?'/index.html':pathname;
  if(!Object.hasOwn(assets,key))return json({error:'Missing resource'},404);
  const mime=key.endsWith('.css')?'text/css':key.endsWith('.json')?'application/json':key.endsWith('.html')?'text/html':key.endsWith('.svg')?'image/svg+xml':'text/javascript';
  return new Response(request.method==='HEAD'?null:assets[key],{headers:{'content-type':mime+'; charset=utf-8','x-content-type-options':'nosniff','referrer-policy':'no-referrer','cache-control':'no-cache','content-security-policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"}});
}
