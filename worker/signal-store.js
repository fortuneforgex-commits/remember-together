// Remember Together shared signal store (synthetic demo only).
// Consent-gated: signals are stored only when consent===true.
// Linking hash is SHA-256(salt + synthetic entity id), computed identically
// by all three sites; salt is public and stated in app.js. Synthetic data only.
const SITES = ["bank","wallet","marketplace"];
const TTL_MS = 15*60*1000;
const ORIGINS=["https://remember-together-bank.pages.dev","https://remember-together-wallet.pages.dev","https://remember-together-marketplace.pages.dev"];
let reqOrigin="";
function cors(){const o=ORIGINS.includes(reqOrigin)?reqOrigin:ORIGINS[0];return {"Access-Control-Allow-Origin":o,"Vary":"Origin","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":"content-type","content-type":"application/json"}}
function json(o,s=200){return new Response(JSON.stringify(o),{status:s,headers:cors()})}
export class SignalStore {
  constructor(state){this.state=state}
  async fetch(req){
    const url=new URL(req.url); reqOrigin=req.headers.get("origin")||""; if(reqOrigin && !ORIGINS.includes(reqOrigin)) return json({ok:false,reason:"origin not allowed"},403);
    if(req.method==="OPTIONS") return new Response(null,{headers:cors()});
    let body={}; try{body=await req.json()}catch{}
    const hash=String(body.hash||url.searchParams.get("hash")||""); const run=String(body.run||url.searchParams.get("run")||"default").slice(0,64).replace(/[^a-zA-Z0-9_-]/g,""); const key=hash+":"+run;
    if(!/^[a-f0-9]{64}$/.test(hash)) return json({ok:false,reason:"hash must be sha256 hex"},400);
    const now=Date.now();
    let rec=(await this.state.storage.get(key))||{sites:{}};
    for(const k of Object.keys(rec.sites)) if(now-rec.sites[k].at>TTL_MS) delete rec.sites[k];
    const evidence=(site)=>{const sites=Object.keys(rec.sites);const peers=sites.filter(s=>s!==site);
      return {sites,peerSites:peers,peerCount:peers.length,linkedCount:sites.length,
        verdict: sites.length>=3?"HOLD":(sites.length===2?"STEP-UP":"ALLOW")}};
    if(url.pathname==="/reset"){await this.state.storage.delete(key);return json({ok:true,reset:true,peerCount:0,linkedCount:0,verdict:"ALLOW"})}
    if(url.pathname==="/signal"){
      const site=String(body.site||"");
      if(!SITES.includes(site)) return json({ok:false,reason:"unknown site"},400);
      if(body.consent!==true){await this.state.storage.put(key,rec);
        return json({ok:true,shared:false,reason:"consent not granted; nothing stored",...evidence(site)})}
      rec.sites[site]={band:String(body.band||"band-2"),at:now};
      await this.state.storage.put(key,rec);
      return json({ok:true,shared:true,...evidence(site)});
    }
    if(url.pathname==="/evidence"){
      const site=String(url.searchParams.get("site")||body.site||"");
      return json({ok:true,...evidence(site)});
    }
    if(url.pathname==="/hold"){
      const site=String(body.site||""); if(!SITES.includes(site)) return json({ok:false,held:false,reason:"unknown site"},400); const ev=evidence(site);
      if(body.confirmed!==true) return json({ok:false,held:false,reason:"Refused: hold requires confirmed:true (human confirmation)",...ev},400);
      if(rec.held) return json({ok:true,held:true,idempotent:true,...ev,verdict:"HOLD"});
      if(ev.peerCount<2) return json({ok:false,held:false,reason:"Refused: hold requires peer evidence from both other sites; peerCount="+ev.peerCount,...ev},409);
      rec.held={site,at:now}; await this.state.storage.put(key,rec);
      return json({ok:true,held:true,...ev,verdict:"HOLD"});
    }
    return json({ok:false,reason:"not found"},404);
  }
}
export default { async fetch(req,env){
  const id=env.SIGNALS.idFromName("remember-together-v1");
  return env.SIGNALS.get(id).fetch(req);
}};
