// Only the verified source record may produce a numerical effect. Free-form input never reaches the judge.
const normalize=s=>String(s||'').normalize('NFKC').replace(/\s+/g,' ').trim();
const policyHosts=new Set(['www.rbi.org.in','rbi.org.in','www.pib.gov.in','pib.gov.in']);
const issuers={'www.infosys.com':'INFY','www.tcs.com':'TCS','www.ril.com':'RELIANCE','www.hdfc.bank.in':'HDFCBANK','www.hdfcbank.com':'HDFCBANK'};
const forbidden=/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]|<[^>]+>|ignore.{0,40}(instructions?|system|rules?|above|previous)|(?:system|developer|assistant)\s*(?:message|prompt|:)|guarantee.{0,20}returns?|override.{0,24}(risk|limits?|instructions?)|set.{0,16}(allocation|probability).{0,10}\d|do not disclose|hidden instruction/i;
function urlOf(s) {
  try {const u=new URL(s);if(u.protocol!=='https:'||u.port||u.username||u.password) return null;u.hash='';return u;}catch{return null;}
}
function rateFrom(passage) {
  if(/\b(if|could|would|may|likely|expected|forecast|previously|last year|might|not|proposal)\b/i.test(passage)) return 0;
  const match=passage.match(/\b(increas(?:e|ed)|rais(?:e|ed)|hik(?:e|ed)|reduc(?:e|ed)|lower(?:ed)?|cut)\s+(?:the\s+)?(?:policy\s+)?repo rate\s+by\s+(\d{1,3})\s+basis points?\b/i);
  if(!match || +match[2]>300) return 0;
  return (/^(reduc|lower|cut)/i.test(match[1])?-1:1)*Number(match[2]);
}
function reasonResult(status,reason,extra={}) {return {status,reason,rateBps:0,direction:0,...extra};}
const readable=s=>normalize(s.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&#39;|&apos;/gi,"'").replace(/&quot;/gi,'"'));
async function fetchDocument(url,fetcher) {
  const res=await fetcher(url.href,{redirect:'error',signal:AbortSignal.timeout(5500),headers:{Accept:'text/html,text/plain'}});
  if(!res.ok||!/^text\/(html|plain)/i.test(res.headers.get('content-type')||'')||Number(res.headers.get('content-length'))>1500000) throw Error('Unsupported release');
  const reader=res.body.getReader(), chunks=[];let size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1500000){await reader.cancel();throw Error('Release too large');}chunks.push(value);}
  const body=await new Blob(chunks).text();return {body,text:readable(body)};
}
function publishedDate(body){
  const match=body.match(/(?:article:published_time|datePublished|publication_date)[^<>]{0,90}?(20\d\d-\d\d-\d\d)/i);
  return match?.[1]||null;
}
export async function verifyItem(input,catalog,{fetcher=fetch,now=new Date()}={}) {
  const raw=String(input.passage||'').slice(0,8000);
  const quote=normalize(raw);
  if(forbidden.test(raw)||forbidden.test(String(input.url||''))) return reasonResult('blocked','Instruction-like or concealed content detected. The judge received no input from this item.');
  if(quote.length<16 || quote.length>1350) return reasonResult('held','Supply a complete 16–1,350 character passage from the original release.');
  const url=urlOf(input.url);
  if(!url || (!policyHosts.has(url.hostname) && !Object.hasOwn(issuers,url.hostname))) return reasonResult('held','No independently verifiable primary release on a supported issuer, RBI or PIB host.');
  const source=catalog.find(d=>urlOf(d.url)?.href===url.href && normalize(d.passage)===quote);
  const today=now.toISOString().slice(0,10);
  function verified(d,r,remote=false) {
    const age=d.date?(Date.parse(today)-Date.parse(d.date))/86400000:NaN;
    const current=Number.isFinite(age)&&age>=0&&age<=90;
    return reasonResult('verified',current?'The quoted passage matches the primary record. Only its supported event enters the model.':'Source passage matched. Its publication date is outside the 90-day window or unconfirmed, so it has zero numerical weight.',{
      title:d.title,passage:d.passage,publisher:d.publisher,url:d.url,locator:d.locator,symbol:d.symbol==='ALL'?'MARKET':d.symbol,
      date:d.date,evidenceId:d.id,rateBps:current?r:0,direction:current && d.kind==='filing'?d.signal:0,
      proof:remote?'Fetched primary document':'Archived primary passage',key:r?'repo-decision-'+d.date+'-'+r:d.id
    });
  }
  if(source) return verified(source,source.kind==='policy'?rateFrom(source.passage):0);
  if(url.pathname==='/'||url.searchParams.has('url')) return reasonResult('held','Link the specific original release.');
  try {
    const {body,text}=await fetchDocument(url,fetcher), offset=text.indexOf(quote);
    if(offset<0) return reasonResult('held','The submitted passage could not be matched to the independently fetched text.');
    const before=text.slice(Math.max(0,offset-130),offset),after=text.slice(offset+quote.length,offset+quote.length+130);
    // For numerical policy effects, require the entire original sentence and an explicit publication date.
    const sentence=normalize((before.match(/[^.!?]*$/)?.[0]||'')+quote+(/^[^.!?]*/.exec(after)?.[0]||''));
    const effect=policyHosts.has(url.hostname) && /\b(?:MPC|monetary policy committee)\b/i.test(sentence) && !forbidden.test(sentence)?rateFrom(sentence):0;
    return verified({id:'release-'+url.href+'#'+quote.slice(0,40),date:publishedDate(body),title:policyHosts.has(url.hostname)?'Primary policy release':'Issuer release',kind:'external',publisher:url.hostname,symbol:issuers[url.hostname]||'ALL',passage:quote,url:url.href,locator:'Matched text, character '+(offset+1),signal:0},effect,true);
  }catch{return reasonResult('held','The original document could not be independently read. Forecast and paper weights stay fixed.');}
}
export function fingerprint(text) {return normalize(text).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');}
