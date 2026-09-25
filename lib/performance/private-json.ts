import "server-only";
import { createHash, randomUUID } from "node:crypto";
// Only call after authentication and authorization. Never shared HTTP caching.
const instance = randomUUID();
const cache = new Map<string,{body:string;size:number}>();
let used=0;
const budget=16*1024*1024;
export function privateJson(request:Request, identity:string, version:string, load:()=>unknown) {
  const etag='"'+createHash('sha256').update(instance+identity+version).digest('hex')+'"';
  const headers={"Cache-Control":"private, no-cache, max-age=0, must-revalidate",Vary:"Cookie",ETag:etag,"Content-Type":"application/json; charset=utf-8"};
  if(request.headers.get('if-none-match')===etag)return new Response(null,{status:304,headers});
  let entry=cache.get(etag);
  if(entry){cache.delete(etag);cache.set(etag,entry);}
  else {
    const body=JSON.stringify(load());entry={body,size:Buffer.byteLength(body)};
    if(entry.size<=budget) {
      while(cache.size>=64||used+entry.size>budget){const first=cache.keys().next().value!;used-=cache.get(first)!.size;cache.delete(first);}
      cache.set(etag,entry);used+=entry.size;
    }
  }
  return new Response(entry.body,{headers});
}
