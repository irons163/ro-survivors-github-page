import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isIP } from 'node:net';
import { createGuideRag } from './guide-rag.mjs';
import { createGuideModel } from './guide-model.mjs';

const localOrigin = origin => { try {const url=new URL(origin);return url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)&&url.origin===origin;}catch{return false;} };
export function createGuideServer({corpus,allowedOrigins=[],allowLocalhost=false,rateLimit=30,now=Date.now,generate=null,trustProxy=false}={}) {
  const rag=createGuideRag(corpus), buckets=new Map();
  let inFlight=0;
  const origins=new Set(allowedOrigins);
  const server=http.createServer(async(req,res)=>{
    const origin=req.headers.origin;
    const allowed=!origin||origins.has(origin)||(allowLocalhost&&localOrigin(origin));
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Vary','Origin');
    const reply=(status,body)=>{if(res.destroyed)return;res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(body));};
    if(!allowed)return reply(403,{error:'不允許的遊戲來源。'});
    if(origin)res.setHeader('Access-Control-Allow-Origin',origin);
    const path=new URL(req.url,'http://guide.local').pathname;
    if(req.method==='OPTIONS'){
      res.setHeader('Access-Control-Allow-Methods','POST, GET, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type');res.writeHead(204);return res.end();
    }
    if(path==='/health'&&req.method==='GET')return reply(200,{ok:true,source:'librarian',sections:corpus.sections.length,passages:corpus.docs.length,version:corpus.fingerprint});
    if(path!=='/ask')return reply(404,{error:'找不到問答服務。'});
    if(req.method!=='POST'){res.setHeader('Allow','POST');return reply(405,{error:'請使用 POST。'});}
    if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))return reply(415,{error:'請傳送 JSON。'});
    // Enable only behind the dedicated internal proxy network. Caddy replaces
    // this header, so players have separate limits without trusting XFF.
    const clientIP=trustProxy&&isIP(req.headers['x-ro-client-ip']??'')?req.headers['x-ro-client-ip']:req.socket.remoteAddress;
    const time=now(),key=clientIP;
    let bucket=buckets.get(key);
    if(!bucket||time-bucket.start>=60000){bucket={start:time,count:0};if(buckets.size>=10000)for(const [ip,value]of buckets)if(time-value.start>=60000)buckets.delete(ip);if(buckets.size>=10000&&!buckets.has(key))return reply(503,{error:'問答服務忙碌，請稍後重試。'});buckets.set(key,bucket);}
    if(++bucket.count>rateLimit){res.setHeader('Retry-After',String(Math.max(1,Math.ceil((60000-(time-bucket.start))/1000))));return reply(429,{error:'詢問太頻繁，請稍後再試。'});}
    try{
      if(Number(req.headers['content-length'])>65536){req.resume();return reply(413,{error:'問題或存檔摘要過大。'});}
      let bytes=0;const chunks=[];
      for await(const chunk of req){bytes+=chunk.length;if(bytes>65536){reply(413,{error:'問題或存檔摘要過大。'});req.resume();return;}chunks.push(chunk);}
      let body;
      try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return reply(400,{error:'JSON 格式不正確。'});}
      if(!body||Array.isArray(body)||typeof body!=='object')return reply(400,{error:'無效的問答請求。'});
      let result=rag.answer({question:body.question,progress:body.progress});
      if(generate&&result.status==='answered'){
        if(inFlight>=8)return reply(503,{error:'圖書館員忙碌中，請稍後重試。'});
        const controller=new AbortController(),disconnect=()=>controller.abort();
        res.once('close',disconnect);inFlight++;
        try{result=await generate({question:body.question,result,signal:controller.signal});}
        finally{inFlight--;res.off('close',disconnect);}
      }
      return reply(200,result);
    }catch(error){return reply(error.status??500,{error:error.status?error.message:'問答服務暫時無法使用，請稍後重試。'});}
  });
  server.requestTimeout=15000;server.headersTimeout=10000;
  server.keepAliveTimeout=5000;
  return server;
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const host=process.env.GUIDE_HOST??'127.0.0.1',port=Number(process.env.GUIDE_PORT??8789);
  const corpus=JSON.parse(await readFile(new URL('./guide-corpus.json',import.meta.url),'utf8'));
  const allowedOrigins=(process.env.GUIDE_ALLOWED_ORIGINS??'').split(',').map(value=>value.trim()).filter(Boolean);
  if(host!=='127.0.0.1'&&!allowedOrigins.length)throw Error('Set GUIDE_ALLOWED_ORIGINS before exposing the guide service');
  const generate=process.env.GUIDE_MODEL_ENDPOINT?createGuideModel({endpoint:process.env.GUIDE_MODEL_ENDPOINT,model:process.env.GUIDE_MODEL,apiKey:process.env.GUIDE_MODEL_API_KEY}):null;
  const server=createGuideServer({corpus,allowedOrigins,allowLocalhost:host==='127.0.0.1',generate,trustProxy:process.env.GUIDE_TRUST_PROXY==='1'});
  server.listen(port,host,()=>console.log(`Game guide listening on http://${host}:${server.address().port}/ (${corpus.docs.length} librarian passages)`));
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>process.exit(0)));
}
