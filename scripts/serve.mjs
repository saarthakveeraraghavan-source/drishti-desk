import http from 'node:http';
import {readAssets} from './build.mjs';
import {route} from '../server/router.mjs';
const port=Number(process.env.PORT||4178);
http.createServer(async(req,res)=>{
  try {
    const chunks=[];let bytes=0;for await(const c of req){bytes+=c.length;if(bytes>12000){res.writeHead(413);res.end();return;}chunks.push(c);}
    const request=new Request('http://'+(req.headers.host||'localhost')+req.url,{method:req.method,headers:req.headers,...(chunks.length?{body:Buffer.concat(chunks)}:{})});
    const result=await route(request,await readAssets());res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
  }catch{res.writeHead(500);res.end('Desk service unavailable');}
}).listen(port,'127.0.0.1',()=>console.log('Drishti Desk http://127.0.0.1:'+port));
