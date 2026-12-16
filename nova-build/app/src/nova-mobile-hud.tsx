import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';

const otaPost=(type)=>{try{window.ReactNativeWebView?.postMessage(JSON.stringify({type}))}catch{}};
// Old native shell sends percent/ETA but no bytes. Fetch the real manifest
// size (https, same host the shell uses) so bytes = real % x real total,
// labelled with ~ until the new shell sends measured bytes directly.
const otaManifestSize=async()=>{try{const r=await fetch('https://goldkid1000.github.io/nova-ota/manifest.json?t='+Date.now(),{headers:{'Cache-Control':'no-cache'}});if(!r.ok)return null;const m=await r.json();return m&&Number(m.sizeBytes)>0?{sizeBytes:Number(m.sizeBytes),version:m.version,whatsNew:m.whatsNew}:null}catch{return null}};
const isFakeAddr=a=>/nova-pc\.local/i.test(String(a||''));
const normAddr=a=>{a=String(a||'').trim().replace(/\s+/g,'').replace(/^https?:\/\//i,'').replace(/\/.*$/,'');a=a.replace(/:8443$/i,':8765');if(a&&!/\:\d+$/.test(a))a+=':8765';return a?'http://'+a:''};
const mapHelperEntries=(hlp)=>{const seen=new Set(),out=[];for(const it of hlp?.items||[]){if(!/muse|cosmo|chatgpt|grok/i.test(String(it.helper||'')))continue;const k=it.id||it.hash;if(seen.has(k)||(it.hash&&seen.has(it.hash)))continue;seen.add(k);if(it.hash)seen.add(it.hash);out.push({id:it.id,hash:it.hash,helper:it.helper,symbol:it.symbol,kind:it.type||'message',version:String(it.version||'').replace(/^v/,''),whatsNew:it.title,report:[it.detail,(it.sources||[]).join(' \u00b7 ')].filter(Boolean).join(' \u2014 '),status:it.status==='unread'?'PENDING_APPROVAL':it.status==='approved'?'APPROVED (NOT INSTALLED)':String(it.status||'').toUpperCase(),unread:!!it.unread,timestamp:it.timestamp});}return out;};
const helperAlerts=(entries)=>entries.map(e=>({id:e.id,helper:e.helper,unread:e.unread,title:`${e.symbol||''} ${e.helper}: ${e.whatsNew}`,detail:e.report}));
const authH=(link)=>link?.token?{Authorization:'Bearer '+link.token}:{};
const novaUid=(p)=>p+'_'+Date.now()+'_'+Math.random().toString(36).slice(2,9);
const __novaBridgePending={};let __novaBridgeSeq=0;
try{window.addEventListener('nova-native-fetch',e=>{const d=e.detail||{};const p=__novaBridgePending[d.id];if(!p)return;delete __novaBridgePending[d.id];if(d.error)p.reject(new Error(d.error));else p.resolve({ok:d.status>=200&&d.status<300,status:d.status,json:async()=>JSON.parse(d.body||'{}'),text:async()=>d.body||''})})}catch{}
const fetchT=(url,opts={})=>{const{timeoutMs,...rest}=opts;const ms=timeoutMs||12000;
 // Native bridge: HUD page origin is https://nova.local, so WKWebView blocks
 // http://LAN fetches as mixed content (Load failed) even though Safari works.
 // React Native fetch is not mixed-content bound; App.tsx does the request.
 if(window.__NOVA_NATIVE_FETCH__&&window.ReactNativeWebView&&/^http:\/\//i.test(String(url))){
  return new Promise((resolve,reject)=>{const id='nf'+(++__novaBridgeSeq)+'_'+Date.now();
   const timer=setTimeout(()=>{delete __novaBridgePending[id];const e=new Error('AbortError');e.name='AbortError';reject(e)},ms);
   __novaBridgePending[id]={resolve:v=>{clearTimeout(timer);resolve(v)},reject:e=>{clearTimeout(timer);reject(e)}};
   try{window.ReactNativeWebView.postMessage(JSON.stringify({type:'nova-fetch',id,url:String(url),method:rest.method||'GET',headers:rest.headers||{},body:rest.body||null,timeoutMs:ms}))}catch(e){delete __novaBridgePending[id];clearTimeout(timer);reject(e)}})}
 const c=new AbortController();const t=setTimeout(()=>c.abort(),ms);return fetch(url,{...rest,signal:c.signal}).finally(()=>clearTimeout(t))};
const loadSettings=()=>{try{const d=JSON.parse(localStorage.getItem('nova_mobile_settings_v1')||'{}');return d.settings||d||{}}catch{return{}}};
const loadSettingsSavedAt=()=>{try{return JSON.parse(localStorage.getItem('nova_mobile_settings_v1')||'{}').savedAt||null}catch{return null}};
const saveSettings=(st)=>{try{const v=JSON.stringify({settings:st,savedAt:new Date().toISOString()});localStorage.setItem('nova_mobile_settings_v1',v);try{window.ReactNativeWebView?.postMessage(JSON.stringify({type:'settings-record',value:v}))}catch{}}catch{}};
const isDomainLike=(v)=>/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(String(v||'').trim());
const speakNova=(text)=>{try{if(!window.speechSynthesis)return false;window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(String(text||'').slice(0,300));u.rate=1;u.pitch=0.95;window.speechSynthesis.speak(u);return true}catch{return false}};
function SubsystemPanel({api}){
  const [sub,setSub]=useState(null);const [note,setNote]=useState('');const [memQ,setMemQ]=useState('');const [mems,setMems]=useState([]);const [task,setTask]=useState('');
  const load=useCallback(async()=>{try{const r=await api('/subsystems');const d=await r.json().catch(()=>null);if(r.ok&&d)setSub(d);else setNote('Backend offline or old backend — restart Nova on PC for subsystems.')}catch(e){setNote('Backend offline: '+String(e.message||e))}},[api]);
  useEffect(()=>{load();const t=setInterval(load,5000);return()=>clearInterval(t)},[load]);
  const act=async(label,path,body)=>{setNote(label+'…');try{const r=await api(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{}),timeoutMs:30000});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||('HTTP '+r.status));setNote(label+' done.');load();return d}catch(e){setNote(label+' failed: '+String(e.message||e));return null}};
  const searchMem=async()=>{try{const r=await api('/memory?q='+encodeURIComponent(memQ));const d=await r.json().catch(()=>({}));setMems(d.memories||[]);setNote((d.memories||[]).length+' memory result(s).')}catch(e){setNote('Memory search failed: '+String(e.message||e))}};
  const mic=()=>{const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){setNote('Mic recognition not supported in this app build — type instead. Voice output (Test voice) still works.');return}try{const rec=new SR();rec.lang='en-US';rec.onresult=(e)=>{const t=e.results?.[0]?.[0]?.transcript||'';setTask(t);setNote('Heard: '+t)};rec.onerror=(e)=>setNote('Mic error: '+String(e.error||'unknown'));rec.start();setNote('Listening… speak now.')}catch(e){setNote('Mic failed: '+String(e.message||e))}};
  const rows=[['voice','Voice'],['memory','Memory'],['worker','Worker'],['backup','Backup'],['mcp','MCP'],['telegram','Telegram']];
  const btn="nova-btn-press px-2.5 py-1 rounded bg-[#07121F] border border-[#65F5C1]/50 text-[#65F5C1] cursor-pointer";
  const inp="w-full rounded bg-[#07121F] border border-slate-700 px-2 py-1.5 text-xs text-white";
  return (<div className="rounded-2xl bg-[#102B40]/90 border border-[#65F5C1]/35 p-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs"><span className="text-[#65F5C1] font-semibold uppercase">Subsystem Wiring (Voice · Memory · Worker · Backup · MCP · Telegram)</span><span className="text-slate-400 text-[10px]">REAL STATUS FROM PC BACKEND</span></div>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
      {rows.map(([k,label])=>{const it=sub?.[k];return (<div key={k} className="rounded-xl bg-[#07121F] border border-slate-800 p-3"><div className="flex items-center justify-between gap-2"><div className="text-xs font-semibold text-white">{label}</div><span className={`font-mono text-[10px] ${it?.wired?'text-[#65F5C1]':'text-[#FF806F]'}`}>{!sub?'UNRECORDED':it?.wired?'WIRED':'NOT CONFIGURED'}</span></div><div className="font-mono text-[10px] text-slate-400 mt-1">{it?.detail||'Waiting for backend…'}</div></div>)})}
    </div>
    <div className="flex flex-wrap gap-2 font-mono text-[10px]">
      <button type="button" className={btn} onClick={()=>setNote(speakNova('Nova voice is working.')?'Speaking…':'Speech synthesis not supported here.')}>Test voice</button>
      <button type="button" className={btn} onClick={mic}>Mic</button>
      <button type="button" className={btn} onClick={()=>act('Backup','/backup')}>Backup now</button>
      <button type="button" className={btn} onClick={()=>act('MCP test','/mcp/test')}>Test MCP</button>
      <button type="button" className={btn} onClick={()=>act('Telegram test','/telegram/test')}>Test Telegram</button>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <div className="space-y-1.5"><input className={inp} value={memQ} onChange={(e)=>setMemQ(e.target.value)} placeholder="Search memory…" /><div className="flex gap-2 font-mono text-[10px]"><button type="button" className={btn} onClick={searchMem}>Search memory</button><button type="button" className={btn} onClick={async()=>{if(!memQ.trim())return;const d=await act('Save memory','/memory',{text:memQ.trim(),source:'user'});if(d)searchMem()}}>Save as memory</button></div>
      {mems.slice(0,5).map(m=>(<div key={m.id} className="font-mono text-[10px] text-slate-300 rounded bg-[#07121F] border border-slate-800 px-2 py-1">#{m.id} {m.text}</div>))}</div>
      <div className="space-y-1.5"><input className={inp} value={task} onChange={(e)=>setTask(e.target.value)} placeholder="Atlas research task…" /><button type="button" className={btn+" font-mono text-[10px]"} onClick={()=>task.trim()&&act('Worker task','/worker/run',{task:task.trim()})}>Run worker</button>
      {(sub?.worker?.jobs||[]).slice(-3).reverse().map(j=>(<div key={j.id} className="font-mono text-[10px] text-slate-300 rounded bg-[#07121F] border border-slate-800 px-2 py-1">{j.status}: {j.task}{(j.results||[]).length?` · ${j.results.length} sources`:''}{j.error?` · ${j.error}`:''}</div>))}</div>
    </div>
    {(sub?.backup?.backups||[])[0]&&<div className="font-mono text-[10px] text-slate-400">Last backup: {sub.backup.backups[0].name} · {Math.round(sub.backup.backups[0].size_bytes/1024)} KB</div>}
    {note&&<div className="font-mono text-[10px] text-slate-300">{note}</div>}
  </div>);
}
function LifePanel({api}){
  const [brief,setBrief]=useState(null);const [note,setNote]=useState('');const [calT,setCalT]=useState('');const [remT,setRemT]=useState('');
  const [files,setFiles]=useState([]);const [studio,setStudio]=useState('code');const [draft,setDraft]=useState('');
  const [steps,setSteps]=useState('');const [sleepH,setSleepH]=useState('');const [camOn,setCamOn]=useState(false);const videoRef=useRef(null);const streamRef=useRef(null);
  const load=useCallback(async()=>{try{const r=await api('/briefing');const d=await r.json().catch(()=>null);if(r.ok&&d)setBrief(d);else setNote('Backend offline or old backend — restart Nova on PC.')}catch(e){setNote('Backend offline: '+String(e.message||e))}},[api]);
  useEffect(()=>{load();const t=setInterval(load,10000);return()=>clearInterval(t)},[load]);
  useEffect(()=>()=>{try{streamRef.current?.getTracks?.().forEach(t=>t.stop())}catch{}},[]);
  const post=async(label,path,body)=>{try{const r=await api(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||('HTTP '+r.status));setNote(label+' done.');load();return d}catch(e){setNote(label+' failed: '+String(e.message||e));return null}};
  const loadFiles=async()=>{try{const r=await api('/files');const d=await r.json().catch(()=>({}));setFiles(d.files||[]);setNote((d.files||[]).length+' Nova files on PC.')}catch(e){setNote('Files failed: '+String(e.message||e))}};
  const loadStudio=async(st)=>{setStudio(st);try{const r=await api('/studios?studio='+st);const d=await r.json().catch(()=>({}));setDraft(d.text||'');setNote(st+' draft '+(d.exists?'loaded from PC.':'not saved yet.'))}catch(e){setNote('Studio load failed: '+String(e.message||e))}};
  const toggleCam=async()=>{if(camOn){try{streamRef.current?.getTracks?.().forEach(t=>t.stop())}catch{}streamRef.current=null;setCamOn(false);setNote('Hand tracking camera off.');return}
    try{if(!navigator.mediaDevices?.getUserMedia)throw new Error('camera not supported in this app build');const stream=await navigator.mediaDevices.getUserMedia({video:true});streamRef.current=stream;setCamOn(true);setTimeout(()=>{if(videoRef.current)videoRef.current.srcObject=stream},50);setNote('Camera on. Hand keypoints: UNRECORDED (no hand model in this build — no fake coordinates).')}catch(e){setNote('Camera failed: '+String(e.message||e))}};
  const btn="nova-btn-press px-2.5 py-1 rounded bg-[#07121F] border border-[#65F5C1]/50 text-[#65F5C1] cursor-pointer";
  const inp="w-full rounded bg-[#07121F] border border-slate-700 px-2 py-1.5 text-xs text-white";
  const card="rounded-xl bg-[#07121F] border border-slate-800 p-3 space-y-1.5";
  const h=brief?.health||{};
  return (<div className="rounded-2xl bg-[#102B40]/90 border border-[#A78BFA]/35 p-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs"><span className="text-[#A78BFA] font-semibold uppercase">Daily Briefing · Calendar · Files · Studios · Hand Tracking · Reminders · Health</span><button type="button" className={btn+" font-mono text-[10px]"} onClick={load}>Refresh briefing</button></div>
    <div className={card}><div className="font-mono text-[10px] text-[#65F5C1] uppercase">Daily Briefing {brief?.generated_at?'· '+new Date(brief.generated_at).toLocaleTimeString():'· UNRECORDED'}</div>
    {(brief?.summary_lines||['Waiting for backend…']).map((l,i)=>(<div key={i} className="font-mono text-[11px] text-slate-200">{l}</div>))}</div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      <div className={card}><div className="font-mono text-[10px] text-[#65F5C1] uppercase">Calendar ({(brief?.calendar||[]).length})</div>
        {(brief?.calendar||[]).slice(0,5).map(c=>(<div key={c.id} className="font-mono text-[11px] text-slate-200">{c.title}{c.when?' · '+c.when:''}</div>))}
        <input className={inp} value={calT} onChange={e=>setCalT(e.target.value)} placeholder="New event title…" />
        <button type="button" className={btn+" font-mono text-[10px]"} onClick={async()=>{if(calT.trim()&&await post('Calendar add','/calendar',{title:calT.trim()}))setCalT('')}}>Add event</button></div>
      <div className={card}><div className="font-mono text-[10px] text-[#65F5C1] uppercase">Reminders ({(brief?.reminders||[]).filter(r=>!r.done).length} open)</div>
        {(brief?.reminders||[]).slice(0,5).map(r=>(<button key={r.id} type="button" onClick={()=>post('Reminder toggle','/reminders/toggle',{id:r.id})} className="block text-left font-mono text-[11px] text-slate-200 cursor-pointer">{r.done?'✓':'○'} {r.title}</button>))}
        <input className={inp} value={remT} onChange={e=>setRemT(e.target.value)} placeholder="New reminder…" />
        <button type="button" className={btn+" font-mono text-[10px]"} onClick={async()=>{if(remT.trim()&&await post('Reminder add','/reminders',{title:remT.trim()}))setRemT('')}}>Add reminder</button></div>
      <div className={card}><div className="font-mono text-[10px] text-[#65F5C1] uppercase">Files (Nova on PC)</div>
        <button type="button" className={btn+" font-mono text-[10px]"} onClick={loadFiles}>List files</button>
        {files.slice(0,8).map((f,i)=>(<div key={i} className="font-mono text-[10px] text-slate-300">{f.folder}/{f.name} · {Math.round(f.size_bytes/1024)} KB</div>))}</div>
      <div className={card}><div className="font-mono text-[10px] text-[#65F5C1] uppercase">Health Sync</div>
        <div className="font-mono text-[11px] text-slate-200">Steps {h.steps??'UNRECORDED'} · HR {h.heart_rate_bpm??'UNRECORDED'} · Sleep {h.sleep_hours??'UNRECORDED'}h</div>
        <div className="font-mono text-[9px] text-slate-400">{h.source||'UNRECORDED'}{h.last_synced_at?' · '+new Date(h.last_synced_at).toLocaleString():''}</div>
        <div className="flex gap-2"><input className={inp} value={steps} onChange={e=>setSteps(e.target.value)} placeholder="Steps" inputMode="numeric" /><input className={inp} value={sleepH} onChange={e=>setSleepH(e.target.value)} placeholder="Sleep hrs" inputMode="decimal" /></div>
        <button type="button" className={btn+" font-mono text-[10px]"} onClick={()=>post('Health sync','/health-sync',{steps:steps?Number(steps):null,sleep_hours:sleepH?Number(sleepH):null,source:'owner entry'})}>Sync health</button></div>
    </div>
    <div className={card}><div className="font-mono text-[10px] text-[#65F5C1] uppercase">Studios (drafts saved on PC)</div>
      <div className="flex flex-wrap gap-2 font-mono text-[10px]">{['code','game','3d','app','research'].map(st=>(<button key={st} type="button" className={btn+(studio===st?' bg-[#65F5C1]/20':'')} onClick={()=>loadStudio(st)}>{st}</button>))}</div>
      <textarea className={inp} rows={4} value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Studio draft / notes / code… saved to PC, no fake build output." />
      <button type="button" className={btn+" font-mono text-[10px]"} onClick={()=>post('Studio save','/studios',{studio,text:draft})}>Save draft</button></div>
    <div className={card}><div className="flex items-center justify-between gap-2"><span className="font-mono text-[10px] text-[#65F5C1] uppercase">Hand Tracking</span><button type="button" className={btn+" font-mono text-[10px]"} onClick={toggleCam}>{camOn?'Camera off':'Camera on'}</button></div>
      <div className="font-mono text-[10px] text-slate-400">Hands detected: UNRECORDED until a hand model ships. Camera preview is real; no fake keypoints.</div>
      {camOn&&<video ref={videoRef} autoPlay playsInline muted className="w-full rounded-lg border border-slate-700" />}</div>
    {note&&<div className="font-mono text-[10px] text-slate-300">{note}</div>}
  </div>);
}
const sensitiveUrl=(v)=>/(login|sign[-_ ]?in|password|checkout|payment|billing|bank|credit[-_ ]?card|buy[-_ ]?now|purchase|account\/settings|delete[-_ ]?account)/i.test(String(v||''));
const browseLoad=async(link,raw)=>{const q=String(raw||'').trim();if(!q)throw new Error('Empty search');const base=normAddr(link.pcAddress),h=authH(link);
 if(/^https?:\/\//i.test(q)||isDomainLike(q)){const url=/^https?:\/\//i.test(q)?q:'https://'+q;const r=await fetchT(base+'/browser/fetch?url='+encodeURIComponent(url),{headers:h,timeoutMs:20000});const d=await r.json().catch(()=>({}));if(!r.ok||d.error)throw new Error(d.error||('Browser fetch HTTP '+r.status));return{url:d.url||url,title:d.title||url,content:d.text||'No readable text on page.',sources:[d.url||url],needsApproval:!!d.needs_approval||sensitiveUrl(url)}}
 const r=await fetchT(base+'/browser/search?q='+encodeURIComponent(q),{headers:h,timeoutMs:20000});const d=await r.json().catch(()=>({}));if(!r.ok||d.error)throw new Error(d.error||('Search HTTP '+r.status));const res=d.results||[];return{url:d.search_url||('https://duckduckgo.com/?q='+encodeURIComponent(q)),title:'Search: '+q,content:res.length?res.map(x=>x.title+(x.snippet?' — '+x.snippet:'')).join('\n'):'No sources found.',sources:res.map(x=>x.url).filter(Boolean),needsApproval:!!d.needs_approval||sensitiveUrl(q)}};

const KNOWN_PC_ADDRS=['192.168.1.25:8765','100.107.170.76:8765'];
const parsePairText=(raw)=>{const t=String(raw||'').trim();if(!t)return{};try{const j=JSON.parse(t);if(j&&(j.address||j.pcAddress||j.code))return{address:j.address||j.pcAddress||'',code:String(j.code||'').replace(/\D/g,'').slice(0,6)}}catch{}
 const q=t.match(/[?&#](?:address|pc|host)=([^&#]+)/i),c=t.match(/[?&#]code=(\d{6})/i);
 if(q||c)return{address:q?decodeURIComponent(q[1]):'',code:c?c[1]:''};
 const ip=t.match(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/),code=t.match(/\b(\d{6})\b/);
 if(ip||code&&t.length>6)return{address:ip?ip[0]:'',code:code?code[1]:''};return{address:t,code:''}};
const probePc=async(addr,timeoutMs=3000)=>{const base=normAddr(addr);try{const h=await fetchT(base+'/health',{timeoutMs});const hd=await h.json().catch(()=>({}));
 if(!h.ok||hd.service!=='nova-backend')return{addr:base,ok:false,error:'answered, but not Nova backend (HTTP '+h.status+')'};
 if(hd.bind_host==='127.0.0.1')return{addr:base,ok:false,localhostOnly:true,error:'Nova is running but localhost-only — fully quit Nova PC, reopen it, then fresh code'};
 return{addr:base,ok:true,bindHost:hd.bind_host||''}}catch(e){return{addr:base,ok:false,error:e.name==='AbortError'?'no answer (timed out)':'could not reach (Load failed)'}}};
const discoverPc=async(extra=[],scan=false,onNote)=>{const seen=new Set(),cands=[];
 for(const a of[...extra,...KNOWN_PC_ADDRS]){if(!a||isFakeAddr(a))continue;const n=normAddr(a);if(!seen.has(n)){seen.add(n);cands.push(n)}}
 const tried=[];
 for(const a of cands){onNote&&onNote('Trying '+a.replace('http://','')+' …');const r=await probePc(a,3500);tried.push(r);if(r.ok)return{found:r,tried}}
 if(scan){for(const net of['192.168.1.','192.168.0.','10.0.0.']){onNote&&onNote('Scanning Wi-Fi '+net+'x for Nova PC …');
  for(let start=2;start<255;start+=32){const batch=[];for(let i=start;i<Math.min(start+32,255);i++){const a=net+i+':8765';if(seen.has(normAddr(a)))continue;batch.push(probePc(a,900))}
   const rs=await Promise.all(batch);const hit=rs.find(r=>r.ok);if(hit)return{found:hit,tried:[...tried,...rs.filter(r=>r.localhostOnly)]}}}}
 return{found:null,tried}};
const telemetryOf=(sys,prev)=>sys?{cpuTemp:sys.cpu?.temp_c!=null?sys.cpu.temp_c+'\u00b0C':null,cpuLoad:sys.cpu?.load_percent!=null?sys.cpu.load_percent+'%':null,gpuTemp:sys.gpu?.temp_c!=null?sys.gpu.temp_c+'\u00b0C':null,gpuLoad:sys.gpu?.load_percent!=null?sys.gpu.load_percent+'%':null,ramSummary:sys.ram?.total_gb!=null?((sys.ram.used_gb??'UNRECORDED')+' / '+sys.ram.total_gb+' GB'):null,ramLoad:sys.ram?.percent!=null?sys.ram.percent+'%':null,weather:sys.weather??null,source:'PC /system',recordedAt:sys.timestamp}:prev;
const STORAGE_KEY = 'nova_mobile_one_time_pairing_v1';

/**
 * Initial mobile state for NOVA iPhone companion.
 * Zero fabricated telemetry or search results; RAM comes only from PC /system
 * and missing values display "UNRECORDED". Wired v5.3.23-ios.
 */
const INITIAL_MOBILE_STATE = {
  firstRun: {
    assistantName: 'NOVA',
    wakeWord: 'Hey Nova',
    voiceProfile: 'Calm Local Synth v1',
    ownerMode: 'Single Owner Private',
  },
  brainIdentity: {
    instanceName: 'NOVA Core',
    brainId: 'nova-core-01',
    architecture: 'From-Scratch Python/PyTorch Small Transformer (No API / No Ollama)',
    syncState: 'UNPAIRED',
    pcHardwareTelemetry: {
      cpuTemp: null,
      cpuLoad: null,
      gpuTemp: null,
      gpuLoad: null,
      ramSummary: null,
      ramLoad: null,
      weather: null,
      source: 'UNRECORDED',
      recordedAt: null,
    },
  },
  phoneLink: {
    pairedOnce: false,
    pcAddress: '',
    pairedDeviceName: null,
    pairedAt: null,
    lastSeenAt: null,
    connectedToPc: false,
    connectionError: null,
  },
  lockdown: {
    engaged: false,
    reason: 'Standby — no active training lockdown',
  },
  verifiedRuns: [],
  learningStreakDays: 0,
  verifiedAchievements: [],
  memoryStore: {
    verifiedCount: null,
    checkpointStep: null,
    constellationNodes: [],
  },
  activeTrainingSession: null,
  districts: [
    { id: 'memoryEnabled', name: 'Memory', building: 'Memory Library' },
    { id: 'coding', name: 'Coding', building: 'Coding Workshop' },
    { id: 'research', name: 'Research', building: 'Research University' },
    { id: 'creations', name: 'Creations', building: 'Create Studio' },
    { id: 'skills', name: 'Skills', building: 'Research University' },
    { id: 'goals', name: 'Goals', building: 'Town Hall' },
    { id: 'knowledge', name: 'Knowledge', building: 'Knowledge Building' },
    { id: 'marketing', name: 'Marketing', building: 'Town Hall' },
  ],
  agents: [
    { id: 'atlas', name: 'Atlas', role: 'Evidence & Source Researcher', status: 'IDLE_NO_RUN' },
    { id: 'pixel', name: 'Pixel', role: 'Visual, 3D, Game & Animation Creator', status: 'IDLE_NO_RUN' },
    { id: 'cipher', name: 'Cipher', role: 'Software Engineer & Test Runner', status: 'IDLE_NO_RUN' },
    { id: 'echo', name: 'Echo', role: 'Checked Memory & Proof Auditor', status: 'IDLE_NO_RUN' },
  ],
  settings: {
    notificationsEnabled: true, soundWhooshEnabled: false,
    reducedMotionOverride: 'auto', weatherGlow: 'clear', faceAnimationEnabled: true, browserPopupEnabled: true,
    voiceEnabled: true, helperInboxEnabled: true, trainingEnabled: true, memoryEnabled: true, privacyEnabled: true,
  },
  notifications: { items: [] },
  helperInbox: [],
  activityLog: [],
  liveTrainingProgress: null,
  lastTrainingRun: null,
  pairStatus: null,
  workspaces: {
    chat: {
      draft: '',
      messages: [],
      voiceMode: 'IDLE',
    },
  },
  updates: {
    currentVersion: 'v5.3.25-ios',
    status: 'idle', checking: false, sizeBytes: null,
    availableUpdateVersion: null,
    rollbackVersion: null,
    whatsNew:
      'Manual updates only: nothing checks, downloads or applies by itself, open or closed. You tap Check, then Download, then Apply.',
    activeDownload: null,
    pendingApplyVersion: null,
    lastUpdateCheckNote: null,
    browsingSession: null,
  },
};


// Update loading display: one honest state machine for check/download.
// idle != 0% stuck; checking = animated indeterminate; available = size +
// tap Download; downloading = real percent/bytes/ETA; ready = 100% held;
// uptodate = full bar + label. Never invent bytes: unknown size = no bytes.
function otaDisplay(u) {
  const dl = u?.activeDownload;
  const status = u?.checking ? 'checking' : (u?.status || (dl ? 'downloading' : 'idle'));
  const fmtB = (n) => { const v = Number(n); if (!Number.isFinite(v) || v <= 0) return null; return v >= 1048576 ? (v/1048576).toFixed(2)+' MB' : Math.max(1, Math.round(v/1024))+' KB'; };
  const total = Number(dl?.totalBytes) || Number(u?.sizeBytes) || 0;
  const got = Number(dl?.downloadedBytes) || 0;
  let pct = dl && Number.isFinite(Number(dl.percent)) ? Math.max(0, Math.min(100, Number(dl.percent))) : 0;
  if (status === 'ready' || status === 'uptodate' || status === 'applying') pct = 100;
  const etaS = dl?.etaSeconds != null ? Number(dl.etaSeconds) : null;
  const etaText = status === 'downloading' ? (etaS != null && Number.isFinite(etaS) ? (etaS <= 1 ? '~1s left' : `~${Math.ceil(etaS)}s left`) : 'estimating…') : (status === 'ready' ? 'done' : '—');
  const bytesText = total > 0 ? `${fmtB(status==='ready'||status==='applying' ? total : got) || '0 KB'} / ${fmtB(total)}` : null;
  const sizeText = total > 0 ? fmtB(total) : null;
  let label;
  if (status === 'checking') label = 'Checking for updates…';
  else if (status === 'downloading') label = `Downloading ${pct.toFixed(1)}%${bytesText ? ' · ' + bytesText : ''} · ETA ${etaText}`;
  else if (status === 'ready') label = `Downloaded 100%${bytesText ? ' · ' + bytesText : ''} — tap Apply & restart`;
  else if (status === 'applying') label = 'Applying update & restarting…';
  else if (status === 'available') label = `Update ${u.availableUpdateVersion || ''} available${sizeText ? ' · ' + sizeText : ''} — tap Download`;
  else if (status === 'uptodate') label = `Up to date (${u.currentVersion})`;
  else if (status === 'error') label = dl ? `Download stopped at ${pct.toFixed(1)}%${bytesText ? ' · ' + bytesText : ''} — tap Download to retry` : 'Update check failed — tap Check to retry';
  else label = 'Tap Check for updates';
  const barPct = status === 'checking' ? 40 : pct;
  return { status, pct, barPct, label, etaText, bytesText, sizeText, downloading: status === 'downloading', checking: status === 'checking' };
}

function playOptionalWhoosh(enabled) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(520, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.03, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.095);
    setTimeout(() => {
      if (ctx && typeof ctx.close === 'function') {
        ctx.close().catch(() => {});
      }
    }, 150);
  } catch {
    // Ignore audio playback restrictions
  }
}

function loadPersistedPairing() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.pairedOnce && typeof parsed.pcAddress === 'string' && parsed.pcAddress.trim()) {
      return {
        pairedOnce: true,
        pcAddress: parsed.pcAddress.trim(),
        pairedDeviceName: parsed.pairedDeviceName || 'NOVA PC',
        pairedAt: parsed.pairedAt || null,
        lastSeenAt: parsed.lastSeenAt || null,
        token: parsed.token || null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function savePersistedPairing(pairingObj) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!pairingObj) {
      window.localStorage.removeItem(STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pairingObj)); try{window.ReactNativeWebView?.postMessage(JSON.stringify({type:'pair-record',value:JSON.stringify(pairingObj)}))}catch{}
  } catch {
    // Ignore storage errors
  }
}

function isUsEasternDst(utcDate) {
  const year = utcDate.getUTCFullYear();
  const mar1 = new Date(Date.UTC(year, 2, 1));
  const firstSundayMar = 1 + ((7 - mar1.getUTCDay()) % 7);
  const dstStartUtc = Date.UTC(year, 2, firstSundayMar + 7, 7, 0, 0);
  const nov1 = new Date(Date.UTC(year, 10, 1));
  const firstSundayNov = 1 + ((7 - nov1.getUTCDay()) % 7);
  const dstEndUtc = Date.UTC(year, 10, firstSundayNov, 6, 0, 0);
  const t = utcDate.getTime();
  return t >= dstStartUtc && t < dstEndUtc;
}

function getNewYorkWallDate(isoOrDate) {
  try {
    const baseDate = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
    if (!(baseDate instanceof Date) || Number.isNaN(baseDate.getTime())) return null;
    const offsetHours = isUsEasternDst(baseDate) ? -4 : -5;
    return {
      wallDate: new Date(baseDate.getTime() + offsetHours * 3600 * 1000),
      tzLabel: offsetHours === -4 ? 'EDT' : 'EST',
    };
  } catch {
    return null;
  }
}

function formatLocalNewYork(isoOrDate) {
  try {
    const info = getNewYorkWallDate(isoOrDate);
    if (!info) return 'UNRECORDED';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const d = info.wallDate;
    const monthName = months[d.getUTCMonth()];
    const dayNum = String(d.getUTCDate()).padStart(2, '0');
    const hours24 = d.getUTCHours();
    const mins = String(d.getUTCMinutes()).padStart(2, '0');
    const secs = String(d.getUTCSeconds()).padStart(2, '0');
    const ampm = hours24 >= 12 ? 'PM' : 'AM';
    const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
    return `${monthName} ${dayNum}, ${hours12}:${mins}:${secs} ${ampm} ${info.tzLabel}`;
  } catch {
    return 'UNRECORDED';
  }
}

function HelperSymbolBadge({ helper }) {
  if (!helper) return null;
  const normalized = String(helper).toLowerCase();
  if (normalized.includes('muse') || normalized.includes('cosmo')) {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-mono bg-[#65F5C1]/20 text-[#65F5C1] border border-[#65F5C1]/50">
        <span>◆</span>
        <span>Muse/Cosmo</span>
      </span>
    );
  }
  if (normalized.includes('chatgpt')) {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-mono bg-[#FF806F]/20 text-[#FF806F] border border-[#FF806F]/50">
        <span>●</span>
        <span>ChatGPT</span>
      </span>
    );
  }
  if (normalized.includes('grok')) {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-mono bg-[#A78BFA]/20 text-[#A78BFA] border border-[#A78BFA]/50">
        <span>▲</span>
        <span>Grok Bot</span>
      </span>
    );
  }
  return null;
}


const HELPER_DESK=[
 {helper:'Muse',label:'Muse/Cosmo',symbol:'◆',role:'Build / implementation',color:'#65F5C1',match:/muse|cosmo/i},
 {helper:'ChatGPT',label:'ChatGPT',symbol:'●',role:'Training / architecture',color:'#FF806F',match:/chatgpt/i},
 {helper:'Grok',label:'Grok Bot',symbol:'▲',role:'Review / alternative ideas',color:'#A78BFA',match:/grok/i}];

function HelperDeskComposer({onPost,connected}){
 const [seat,setSeat]=useState('Muse');const [category,setCategory]=useState('report');const [note,setNote]=useState('');const [busy,setBusy]=useState(false);const [msg,setMsg]=useState('');
 const submit=async(e)=>{e.preventDefault();const text=note.trim();if(!text||busy)return;setBusy(true);setMsg('Posting to desk…');try{await onPost(seat,category,text);setNote('');setMsg('Posted live to Helper Desk. Owner approval still required for updates.');}catch(err){setMsg('Post failed: '+String(err.message||err));}finally{setBusy(false);}};
 return (<form onSubmit={submit} className="rounded-xl bg-[#07121F] border border-slate-800 p-2 space-y-1.5">
  <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
   <select aria-label="Helper seat" value={seat} onChange={(e)=>setSeat(e.target.value)} className="rounded bg-[#102B40] border border-slate-700 px-1.5 py-1 text-white">
    <option value="Muse">◆ Muse</option><option value="ChatGPT">● ChatGPT</option><option value="Grok">▲ Grok</option>
   </select>
   <select aria-label="Entry type" value={category} onChange={(e)=>setCategory(e.target.value)} className="rounded bg-[#102B40] border border-slate-700 px-1.5 py-1 text-white">
    <option value="report">Report</option><option value="update">Update</option><option value="training">Training</option>
   </select>
   <input type="text" value={note} onChange={(e)=>setNote(e.target.value)} maxLength={1000} placeholder="Post live report/update/training..." className="flex-1 min-w-[110px] rounded bg-[#102B40] border border-slate-700 px-2 py-1 text-white placeholder-slate-400" />
   <button type="submit" disabled={busy||!note.trim()||connected===false} className="nova-mob-btn-press px-2 py-1 rounded bg-[#65F5C1]/20 border border-[#65F5C1] text-[#65F5C1] font-semibold cursor-pointer disabled:opacity-50">{busy?'Posting…':'Post'}</button>
  </div>
  {msg&&<div className="font-mono text-[9px] text-slate-300 break-words">{msg}</div>}
  {connected===false&&<div className="font-mono text-[9px] text-[#FF806F]">PC offline — posting needs Nova PC running + paired.</div>}
 </form>);
}

function HelperDesk({inbox}){
 const items=(inbox||[]).filter(e=>HELPER_DESK.some(h=>h.match.test(String(e.helper||''))));
 const totalUnread=items.filter(e=>e.unread).length;
 return (<div className="rounded-2xl bg-[#102B40]/90 border border-[#A78BFA]/40 p-3 space-y-2.5 text-xs">
  <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
   <span className="text-[#A78BFA] font-semibold uppercase">Helper Desk · 3 Seats (Gemini = UI Design Only)</span>
   <span className="px-2 py-0.5 rounded-full bg-[#07121F] border border-[#65F5C1]/40 text-[#65F5C1] shrink-0">{totalUnread} UNREAD</span></div>
  <div className="grid grid-cols-1 gap-2">
   {HELPER_DESK.map(h=>{const mine=items.filter(e=>h.match.test(String(e.helper||'')));
    const unread=mine.filter(e=>e.unread).length; const latest=mine[0];
    const status=unread?'REPORT WAITING':(mine.length?'IDLE':'NO REPORTS YET');
    return (<div key={h.helper} className="rounded-xl bg-[#07121F] border p-2.5 flex flex-col justify-between gap-2" style={{borderColor:h.color+'55'}}>
     <div className="rounded-xl bg-[#102B40] border border-slate-700/80 p-2 text-[11px] text-slate-100 leading-snug">
      <div className="font-mono text-[9px] text-slate-400 uppercase mb-0.5">Latest{latest&&latest.version?' · v'+latest.version:''} · {h.role}</div>
      <div className="break-words">{latest?latest.whatsNew:'No report yet — nothing invented.'}</div></div>
     <div className="rounded-lg bg-[#102B40]/60 border border-slate-800 px-2 py-1.5 flex items-center justify-between gap-1.5">
      <div className="flex items-center gap-2 min-w-0">
       <div className="w-7 h-7 rounded-full bg-[#07121F] border-2 flex items-center justify-center font-mono text-xs font-bold shrink-0" style={{borderColor:h.color,color:h.color}}>{h.symbol}</div>
       <div className="min-w-0">
        <div className="flex items-center gap-1"><span className="font-bold text-[11px] truncate" style={{color:h.color}}>{h.label}</span>
        {unread?<span className="px-1.5 rounded-full font-mono text-[9px] font-bold bg-[#FF806F]/20 text-[#FF806F] border border-[#FF806F]/60">{unread}</span>:null}</div>
        <div className="font-mono text-[9px] text-slate-300">{status}</div></div></div>
      <span className="font-mono text-[8px] px-1.5 py-0.5 rounded bg-[#07121F] text-slate-400 border border-slate-800">DESK</span></div>
    </div>);})}
  </div>
  <div className="text-center font-mono text-[10px] text-slate-400">ONE DESK · SHARED THREAD BELOW · APPROVE / REJECT EACH REPORT</div>
 </div>);
}

function HonestEmptyState({ title, whatIsMissing, compact = false }) {
  return (
    <div
      className={`rounded-xl border border-dashed border-[#FF806F]/50 bg-[#07121F]/90 ${
        compact ? 'p-3' : 'p-4'
      } text-left space-y-1.5`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-mono uppercase tracking-wider text-[#FF806F] font-semibold">
          Honest Empty State
        </span>
        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#102B40] text-slate-300 border border-slate-700">
          UNRECORDED
        </span>
      </div>
      <div className="text-xs font-medium text-white">{title}</div>
      <p className="text-[11px] text-slate-300 leading-relaxed">{whatIsMissing}</p>
    </div>
  );
}

function BreathingOrb({
  lockdownEngaged = false,
  isTrainingActive = false,
  connectedToPc = false,
  activePopup = null,
  constellationStars = [],
  nowMs = 0,
}) {
  const tone = useMemo(() => {
    if (isTrainingActive || lockdownEngaged || activePopup?.tone === 'red') {
      return { primary: '#FF806F', secondary: '#FF3B4F', accent: '#65F5C1', label: 'TRAINING / LOCKDOWN' };
    }
    if (activePopup?.tone === 'coral') {
      return { primary: '#FF806F', secondary: '#A78BFA', accent: '#65F5C1', label: 'SPEAKING' };
    }
    if (activePopup?.tone === 'violet') {
      return { primary: '#A78BFA', secondary: '#65F5C1', accent: '#38BDF8', label: 'THINKING' };
    }
    if (activePopup?.tone === 'blue') {
      return { primary: '#65F5C1', secondary: '#38BDF8', accent: '#A78BFA', label: 'LISTENING' };
    }
    return {
      primary: '#65F5C1',
      secondary: '#A78BFA',
      accent: '#38BDF8',
      label: connectedToPc ? 'IDLE · PC LINKED' : 'IDLE · PC OFFLINE',
    };
  }, [activePopup, connectedToPc, isTrainingActive, lockdownEngaged]);

  const lookX = Number((Math.sin(nowMs * 0.0014) * 3.2).toFixed(2));
  const lookY = Number((Math.cos(nowMs * 0.0011) * 2.2).toFixed(2));
  const pOrbit = nowMs * 0.0018;
  const showVoiceWave = tone.label === 'SPEAKING' || tone.label === 'LISTENING';

  return (
    <div className="flex flex-col items-center justify-center py-2 select-none">
      <div className="relative flex items-center justify-center w-36 h-36">
        <div
          style={{
            background: `radial-gradient(circle, ${tone.primary}38 0%, ${tone.secondary}1f 50%, transparent 72%)`,
          }}
          className="nova-mob-aura-pulse absolute inset-0 rounded-full blur-lg pointer-events-none"
        />
        <svg
          viewBox="0 0 220 220"
          className="nova-mob-orb-breathe w-full h-full relative z-10 overflow-visible"
          role="img"
          aria-label="NOVA mobile orb"
        >
          <defs>
            <radialGradient id="mobNovaSphere" cx="38%" cy="32%" r="65%">
              <stop offset="0%" stopColor={tone.primary} stopOpacity="0.48" />
              <stop offset="55%" stopColor={tone.secondary} stopOpacity="0.28" />
              <stop offset="100%" stopColor="#07121F" stopOpacity="0.96" />
            </radialGradient>
            <linearGradient id="mobNovaRibbon" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={tone.primary} />
              <stop offset="100%" stopColor={tone.accent} />
            </linearGradient>
          </defs>
          <circle
            cx="110"
            cy="110"
            r="74"
            fill="url(#mobNovaSphere)"
            stroke="url(#mobNovaRibbon)"
            strokeWidth="2.4"
          />
          <ellipse
            cx="110"
            cy="110"
            rx="88"
            ry="24"
            transform="rotate(-22 110 110)"
            fill="none"
            stroke={tone.primary}
            strokeWidth="1.6"
            strokeDasharray="7 5"
            className="nova-mob-ring-spin"
          />
          <ellipse
            cx="110"
            cy="110"
            rx="82"
            ry="19"
            transform="rotate(26 110 110)"
            fill="none"
            stroke={tone.secondary}
            strokeWidth="1.4"
            className="nova-mob-ring-spin-rev"
          />
          <g transform={`translate(${lookX}, ${lookY})`}>
            <g className="nova-mob-eye-blink">
              <path d="M80 104 Q88 94 96 104" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M124 104 Q132 94 140 104" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
            </g>
            <circle cx="110" cy="112" r="3" fill="#FFFFFF" />
            <path
              d={
                tone.label === 'SPEAKING'
                  ? 'M98 123 Q110 135 122 123 Q110 129 98 123'
                  : 'M99 124 Q110 133 121 124'
              }
              fill={tone.label === 'SPEAKING' ? '#FF806F55' : 'none'}
              stroke="#FFFFFF"
              strokeWidth="2.8"
              strokeLinecap="round"
              className={tone.label === 'SPEAKING' ? 'nova-mob-mouth-speak' : ''}
            />
          </g>
          <circle cx={110 + Math.cos(pOrbit) * 56} cy={110 + Math.sin(pOrbit) * 40} r="2.2" fill="#FFFFFF" opacity="0.9" />
          <circle cx={110 - Math.sin(pOrbit * 0.9) * 54} cy={110 + Math.cos(pOrbit * 0.9) * 42} r="2" fill={tone.primary} />
          <circle cx={110 + Math.cos(pOrbit * 1.2 + 2) * 50} cy={110 - Math.sin(pOrbit * 1.2 + 2) * 38} r="1.9" fill={tone.secondary} />
          <circle cx={110 + Math.sin(-pOrbit * 1.3 + 1.5) * 62} cy={110 + Math.cos(-pOrbit * 1.3 + 1.5) * 30} r="1.7" fill={tone.accent} opacity="0.85" />
          {constellationStars.slice(0, 6).map((st, idx) => {
            const ang = (idx / Math.max(1, Math.min(6, constellationStars.length))) * Math.PI * 2 + pOrbit * 0.3;
            return (
              <circle
                key={st.id || idx}
                cx={110 + Math.cos(ang) * 94}
                cy={110 + Math.sin(ang) * 68}
                r="2"
                fill="#65F5C1"
              />
            );
          })}
        </svg>
      </div>
      {showVoiceWave && (
        <div
          aria-label={`Mobile voice wave (${tone.label})`}
          className="mt-1 flex items-center justify-center gap-1 h-4 px-2.5 rounded-full bg-[#07121F] border border-[#65F5C1]/40"
        >
          {[0.5, 0.9, 1, 0.7, 0.85].map((amp, i) => {
            const h = Math.max(3, Math.round((0.45 + 0.55 * Math.abs(Math.sin(nowMs * 0.009 + i))) * amp * 13));
            return (
              <span
                key={i}
                style={{ height: `${h}px`, backgroundColor: tone.primary }}
                className="w-1 rounded-full transition-all duration-75"
              />
            );
          })}
        </div>
      )}
      <div className="mt-1 px-3 py-0.5 rounded-full bg-[#07121F] border border-[#65F5C1]/35 font-mono text-[10px] tracking-wider uppercase text-[#65F5C1] truncate max-w-full">
        {tone.label}
      </div>
    </div>
  );
}

function MobilePopupCard({
  popup,
  queueCount,
  onClose,
  onConfirmAfk,
  onStopAfk,
  onAckReturn,
}) {
  const [touchStartY, setTouchStartY] = useState(null);

  if (!popup) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={popup.title}
      onTouchStart={(e) => {
        if (e.touches && e.touches.length > 0) setTouchStartY(e.touches[0].clientY);
      }}
      onTouchEnd={(e) => {
        if (touchStartY !== null && e.changedTouches && e.changedTouches.length > 0) {
          if (e.changedTouches[0].clientY - touchStartY > 60) onClose();
        }
        setTouchStartY(null);
      }}
      className="nova-mob-popup-spring rounded-2xl bg-[#07121F]/95 border-2 border-[#65F5C1]/70 p-3.5 space-y-2.5 shadow-xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#A78BFA]">
            <span>{popup.kind.replace(/_/g, ' ').toUpperCase()}</span>
            {queueCount > 0 && <span>+{queueCount}</span>}
          </div>
          <div className="text-xs font-semibold text-white break-words">{popup.title}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="nova-mob-btn-press px-2 py-0.5 rounded bg-[#102B40] border border-slate-700 font-mono text-[10px] text-slate-200 cursor-pointer shrink-0"
        >
          Close
        </button>
      </div>

      {popup.kind === 'afk_going' && (
        <div className="space-y-2 text-xs">
          <div className="rounded-lg bg-[#102B40]/80 border border-slate-800 p-2 space-y-1">
            <div className="font-mono text-[10px] text-[#65F5C1]">GAME: {popup.payload?.game}</div>
            <div className="text-slate-200">{popup.payload?.whatNovaWillDo}</div>
            <div className="font-mono text-[10px] text-[#FF806F]">{popup.payload?.rules}</div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onConfirmAfk}
              className="nova-mob-btn-press px-3 py-1.5 rounded-lg bg-[#65F5C1]/20 border border-[#65F5C1] text-[#65F5C1] font-mono text-[11px] font-semibold cursor-pointer"
            >
              Confirm AFK
            </button>
            <button
              type="button"
              onClick={onStopAfk}
              className="nova-mob-btn-press px-3 py-1.5 rounded-lg bg-[#FF3B4F] text-white font-mono text-[11px] font-bold uppercase cursor-pointer"
            >
              STOP
            </button>
          </div>
        </div>
      )}

      {popup.kind === 'afk_return' && (
        <div className="space-y-2 text-xs">
          <div className="rounded-lg bg-[#102B40]/80 border border-[#65F5C1]/40 p-2 space-y-1">
            <div className="font-mono text-[10px] text-[#65F5C1]">AFK RETURN REPORT</div>
            <div className="text-slate-100">{popup.payload?.summary}</div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onAckReturn}
              className="nova-mob-btn-press px-3 py-1.5 rounded-lg bg-[#65F5C1]/20 border border-[#65F5C1] text-[#65F5C1] font-mono text-[11px] cursor-pointer"
            >
              Acknowledge
            </button>
          </div>
        </div>
      )}

      {popup.kind !== 'afk_going' && popup.kind !== 'afk_return' && (
        <div className="rounded-lg bg-[#102B40]/80 border border-slate-800 p-2 font-mono text-[11px] text-slate-200 break-words">
          {popup.payload?.detail || popup.payload?.topic || 'Recorded in local mobile NOVA state.'}
        </div>
      )}
    </div>
  );
}


class NovaTabErrorBoundary extends React.Component {
  constructor(props){super(props);this.state={err:null};}
  static getDerivedStateFromError(err){return{err};}
  componentDidCatch(err){try{window.ReactNativeWebView?.postMessage(JSON.stringify({type:'hud-tab-error',message:String(err&&err.message||err).slice(0,300)}))}catch{}}
  componentDidUpdate(prev){if(prev.resetKey!==this.props.resetKey&&this.state.err)this.setState({err:null});}
  render(){
    if(this.state.err){
      return (<div className="rounded-2xl bg-[#07121F] border border-[#FF806F]/60 p-4 space-y-2 text-xs">
        <div className="font-mono text-[10px] uppercase text-[#FF806F]">This tab hit an error — Nova is still running</div>
        <div className="font-mono text-[11px] text-slate-200 break-words">{String(this.state.err.message||this.state.err)}</div>
        <button type="button" onClick={()=>this.setState({err:null})} className="nova-mob-btn-press px-3 py-1.5 rounded-lg bg-[#65F5C1]/20 border border-[#65F5C1] text-[#65F5C1] font-mono text-[11px] cursor-pointer">Retry tab</button>
        <button type="button" onClick={()=>otaPost('ota-check')} className="nova-mob-btn-press ml-2 px-3 py-1.5 rounded-lg bg-[#102B40] border border-slate-700 text-slate-200 font-mono text-[11px] cursor-pointer">Check for update</button>
      </div>);
    }
    return this.props.children;
  }
}

export default function App() {
  const [brain, setBrain] = useState(()=>({...INITIAL_MOBILE_STATE,settings:{...INITIAL_MOBILE_STATE.settings,...loadSettings()}}));
  const [activeTab, setActiveTab] = useState('home');
  const [bouncingTab, setBouncingTab] = useState(null);
  const [activityOpen, setActivityOpen] = useState(false);
  const [expandedTraceId, setExpandedTraceId] = useState(null);
  const [utcClock, setUtcClock] = useState(() => new Date().toISOString());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [popupQueue, setPopupQueue] = useState([]);
  const [mobSettingsNotice, setMobSettingsNotice] = useState(null);
  const [pairNote, setPairNote] = useState('');
  const [discoveringFlag, setDiscoveringFlag] = useState(false);

  const [pairAddressInput, setPairAddressInput] = useState('');
  const [pairCodeInput, setPairCodeInput] = useState('');
  const [connectingFlag, setConnectingFlag] = useState(false);
  const [reconnectingFlag, setReconnectingFlag] = useState(false);

  const isTrainingActive = Boolean(brain.activeTrainingSession?.active);
  const isNovaWorking = useMemo(() => {
    if (isTrainingActive) return true;
    if (brain.updates?.browsingSession?.active) return true;
    if ((brain.agents || []).some((a) => a.status && a.status !== 'IDLE_NO_RUN')) return true;
    if ((brain.workspaces?.chat?.messages || []).some((m) => m.reply === 'Nova thinking\u2026')) return true;
    if ((brain.activityLog || []).some((e) => e.status === 'In progress')) return true;
    return false;
  }, [brain.agents, brain.updates?.browsingSession?.active, brain.workspaces?.chat?.messages, brain.activityLog, isTrainingActive]);

  const prefersReducedMotion = useMemo(() => {
    if (brain.settings?.faceAnimationEnabled === false) return true;
    const mode = brain.settings?.reducedMotionOverride || 'auto';
    if (mode === 'on') return true;
    if (mode === 'off') return false;
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, [brain.settings?.reducedMotionOverride, brain.settings?.faceAnimationEnabled]);

  const realMoodRing = useMemo(() => {
    if (isTrainingActive) return { label: 'MOOD: TRAINING', color: '#FF806F' };
    if (brain.lockdown.engaged) return { label: 'MOOD: LOCKDOWN', color: '#FF3B4F' };
    if (brain.verifiedRuns.length > 0) return { label: 'MOOD: VERIFIED', color: '#65F5C1' };
    return { label: 'MOOD: STANDBY', color: '#A78BFA' };
  }, [brain.lockdown.engaged, brain.verifiedRuns.length, isTrainingActive]);

  const enqueuePopup = useCallback(
    (item) => {
      setPopupQueue((prev) => [
        ...prev.slice(-3),
        { id: `mpop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ...item },
      ]);
      playOptionalWhoosh(brain.settings.soundWhooshEnabled);
    },
    [brain.settings.soundWhooshEnabled]
  );

  const dismissPopup = useCallback(() => {
    setPopupQueue((prev) => prev.slice(1));
  }, []);

  const attemptBackendAutoReconnect = useCallback((savedLink) => {
    if (!savedLink || !savedLink.pairedOnce) return;
    setReconnectingFlag(true);
    setBrain((prev) => ({
      ...prev,
      phoneLink: {
        ...prev.phoneLink,
        pairedOnce: true,
        pcAddress: savedLink.pcAddress,
        pairedDeviceName: savedLink.pairedDeviceName || 'NOVA PC',
        pairedAt: savedLink.pairedAt || null,
        lastSeenAt: savedLink.lastSeenAt || null,
        connectedToPc: false,
        connectionError: null,
      },
      brainIdentity: {
        ...prev.brainIdentity,
        syncState: 'RECONNECTING_TO_PC',
      },
    }));

    fetchT(normAddr(savedLink.pcAddress)+'/state',{headers:authH(savedLink),timeoutMs:8000}).then(async r=>{if(r.status===401){savePersistedPairing(null);try{window.ReactNativeWebView?.postMessage(JSON.stringify({type:'pair-record',value:''}))}catch{}throw new Error('Pairing expired/revoked — pair again with a fresh code.')}if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}).then(()=>{setReconnectingFlag(false);setBrain(prev=>({...prev,phoneLink:{...prev.phoneLink,connectedToPc:true,connectionError:null},brainIdentity:{...prev.brainIdentity,syncState:'CONNECTED_TO_PC'}}))}).catch(e=>{setReconnectingFlag(false);setBrain(prev=>({...prev,phoneLink:{...prev.phoneLink,pairedOnce:!/Pairing expired/.test(String(e.message||e)),connectedToPc:false,connectionError:'Could not reach Nova at '+normAddr(savedLink.pcAddress)+'. '+String(e.message||e)+' Is Nova running on the PC? Same Wi-Fi or Tailscale on?'},brainIdentity:{...prev.brainIdentity,syncState:'PC_OFFLINE'}}))});
  }, []);

  useEffect(() => {
    const saved = loadPersistedPairing();
    if (saved) {
      attemptBackendAutoReconnect(saved);
    } else {
      setPairNote('Looking for Nova PC on Wi-Fi / Tailscale…');
      discoverPc([],false,setPairNote).then(({found})=>{if(found){setPairAddressInput(found.addr.replace('http://',''));setPairNote('Found Nova PC at '+found.addr.replace('http://','')+' — enter the 6-digit code from PC Settings → Pair Phone.')}else setPairNote('Nova PC not found yet. Open Nova on PC, same Wi-Fi (Settings → Nova → Local Network ON) or Tailscale ON, then tap Find Nova PC. Manual address / paste pairing link also works.')}).catch(()=>setPairNote(''));
    }
  }, [attemptBackendAutoReconnect]);

  const wasTrainingTabRef=useRef(false);
  useEffect(() => {
    if (isTrainingActive && !wasTrainingTabRef.current) {
      setActiveTab('pipeline');
      enqueuePopup({kind:'hologram',title:'Training Active',tone:'red',payload:{topic:'Active Training — Chat Paused'}});
    } else if (!isTrainingActive && activeTab === 'pipeline') setActiveTab('home');
    wasTrainingTabRef.current=isTrainingActive;
  }, [isTrainingActive, activeTab, enqueuePopup]);

  useEffect(() => {
    const timer = setInterval(() => {
      const ts = Date.now();
      setNowMs(ts);
      setUtcClock(new Date(ts).toISOString());
    }, 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(()=>{try{window.__NOVA_RENDERED__=true;window.ReactNativeWebView?.postMessage(JSON.stringify({type:'ota-healthy'}))}catch{}},[]);
  useEffect(()=>{const apply=(x)=>{if(!x)return;setBrain(prev=>{const u=prev.updates;const total=Number(x.totalBytes)||Number(x.sizeBytes)||Number(u.sizeBytes)||Number(u.activeDownload?.totalBytes)||0;let dl=u.activeDownload;if(x.status==='downloading'){const raw=Number.isFinite(Number(x.progress))?Number(x.progress):(u.activeDownload?.percent||0);const pct=Math.max(u.activeDownload?.percent||0,Math.max(0,Math.min(100,raw)));dl={percent:pct,downloadedBytes:Number(x.downloadedBytes)||(total?Math.round(pct/100*total):0),totalBytes:total,etaSeconds:x.etaSeconds!=null?Number(x.etaSeconds):null}}else if(x.status==='ready'||x.status==='applying'){dl={percent:100,downloadedBytes:total,totalBytes:total,etaSeconds:0}}else if(x.status==='available'){dl=null}else if(x.status==='uptodate'){dl=null}else if(x.status==='error'){dl=u.activeDownload}return{...prev,updates:{...u,status:x.status||u.status,checking:x.status==='checking',sizeBytes:total||u.sizeBytes||null,currentVersion:x.currentVersion||u.currentVersion,availableUpdateVersion:x.availableVersion||(x.status==='uptodate'?null:u.availableUpdateVersion),pendingApplyVersion:x.status==='ready'?x.availableVersion:(x.status==='uptodate'?null:u.pendingApplyVersion),rollbackVersion:x.canRollback?u.rollbackVersion:null,whatsNew:x.whatsNew||u.whatsNew,activeDownload:dl,lastUpdateCheckNote:x.message||u.lastUpdateCheckNote}}})};apply(window.__NOVA_OTA_STATE__);const h=(e)=>apply(e.detail);window.addEventListener('nova-ota',h);return()=>window.removeEventListener('nova-ota',h)},[]);
  const settingsHashRef=useRef('');const settingsSyncedRef=useRef(false);
  useEffect(()=>{let dead=false,busy=false,seq=0;const load=async()=>{const link=loadPersistedPairing();if(!link?.pcAddress||busy)return;busy=true;const my=++seq;try{const h=authH(link);const rs=await Promise.all(['/state','/system','/training/status','/helpers','/activity','/settings','/pair/status'].map(x=>fetchT(normAddr(link.pcAddress)+x,{headers:h,timeoutMs:10000}).then(async r=>({status:r.status,data:r.ok?await r.json().catch(()=>null):null})).catch(()=>({status:0,data:null}))));if(dead||my!==seq)return;const[stR,sysR,trR,hlpR,actR,setgR,pairR]=rs;const st=stR.data,sys=sysR.data,tr=trR.data,hlp=hlpR.data,act=actR.data,setg=setgR?.data,pairSt=pairR?.data;
   if(stR.status===401){savePersistedPairing(null);try{window.ReactNativeWebView?.postMessage(JSON.stringify({type:'pair-record',value:''}))}catch{}setBrain(prev=>({...prev,phoneLink:{pairedOnce:false,pcAddress:'',pairedDeviceName:null,pairedAt:null,lastSeenAt:null,connectedToPc:false,connectionError:'Pairing expired/revoked — pair again with a fresh code.'},brainIdentity:{...prev.brainIdentity,syncState:'UNPAIRED'}}));return;}
   const entries=hlp?mapHelperEntries(hlp):null;
   setBrain(prev=>{let nextSettings=prev.settings;
   if(setg?.settings&&!settingsSyncedRef.current){settingsSyncedRef.current=true;const localAt=loadSettingsSavedAt();if(!localAt||!setg.updated_at||setg.updated_at>=localAt){nextSettings={...prev.settings,...setg.settings};settingsHashRef.current=JSON.stringify(nextSettings);saveSettings(nextSettings);}}
   return {...prev,pairStatus:pairSt||prev.pairStatus,settings:nextSettings,phoneLink:{...prev.phoneLink,pairedOnce:true,pcAddress:link.pcAddress,connectedToPc:!!st,connectionError:st?null:'PC offline — Nova backend not reachable. Is Nova open on PC? Same Wi-Fi/Tailscale?'},activityLog:act?.items||(st?prev.activityLog:[]),memoryStore:{...prev.memoryStore,verifiedCount:st?.memory_count??null,checkpointStep:st?.checkpoint_step??st?.checkpoint_meta?.step??null},activeTrainingSession:st&&tr?.running?{active:true,stageTitle:'BACKEND TRAINING RUN',startedAt:tr.started_at||null,stepCurrent:tr.step,stepTotal:tr.total_steps,estimatedFinishIso:tr.eta_s!=null?new Date(Date.now()+tr.eta_s*1000).toISOString():null,lossSeries:(tr.loss_history||[]).map(x=>x.loss??x),learningNow:{topic:tr.data_file||tr.data||'UNRECORDED'}}:null,lastTrainingRun:tr&&!tr.running?{lastRun:tr.last_run||null,lossSeries:(tr.loss_history||[]).map(x=>x.loss??x),kind:tr.loss_history_kind||'historical'}:prev.lastTrainingRun,lockdown:tr&&!tr.running&&prev.lockdown.engaged?{engaged:false,reason:'Training stopped / not running'}:prev.lockdown,liveTrainingProgress:tr?{live:!!tr.running}:null,helperInbox:entries||(st?prev.helperInbox:[]),notifications:entries?{items:helperAlerts(entries)}:(st?prev.notifications:{items:[]}),brainIdentity:{...prev.brainIdentity,syncState:st?'CONNECTED_TO_PC':'PC_OFFLINE',pcHardwareTelemetry:st?telemetryOf(sys,prev.brainIdentity.pcHardwareTelemetry):{cpuTemp:null,cpuLoad:null,gpuTemp:null,gpuLoad:null,ramSummary:null,ramLoad:null,weather:null,source:'PC OFFLINE',recordedAt:null}}}})}catch{}finally{busy=false}};load();const t=setInterval(load,5000);return()=>{dead=true;clearInterval(t)}},[brain.phoneLink.pairedOnce]);
  const handlePostHelper=useCallback(async(helper,category,text)=>{const link=loadPersistedPairing();if(!link?.pcAddress)throw new Error('not paired to PC');const r=await fetchT(normAddr(link.pcAddress)+'/helpers/post',{method:'POST',headers:{'Content-Type':'application/json',...authH(link)},body:JSON.stringify({helper,category,text,version:brain.updates.currentVersion})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||('HTTP '+r.status));const hlp=await fetchT(normAddr(link.pcAddress)+'/helpers',{headers:{...authH(link)}}).then(x=>x.ok?x.json():null).catch(()=>null);if(hlp){const entries=mapHelperEntries(hlp);setBrain(prev=>({...prev,helperInbox:entries,notifications:{items:helperAlerts(entries)}}));}return d;},[brain.updates.currentVersion]);
  const handleHelperAction=useCallback(async(action,entry)=>{const link=loadPersistedPairing();if(!link?.pcAddress)return;try{const r=await fetchT(normAddr(link.pcAddress)+'/helpers/'+action,{method:'POST',headers:{'Content-Type':'application/json',...authH(link)},body:JSON.stringify({id:entry.id})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Helper action failed');setBrain(prev=>{const helperInbox=(prev.helperInbox||[]).map(x=>x.id===entry.id?{...x,unread:false,status:action==='approve'?'APPROVED (NOT INSTALLED)':action==='reject'?'REJECTED':'READ'}:x);return{...prev,helperInbox,notifications:{items:helperAlerts(helperInbox)},updates:action==='approve'?{...prev.updates,lastUpdateCheckNote:`Approved ${entry.helper}. Manual only \u2014 tap Check for update when ready; nothing auto-checks, downloads or installs.`}:prev.updates}});}catch(e){setBrain(prev=>({...prev,updates:{...prev.updates,lastUpdateCheckNote:'Helper action failed: '+String(e.message||e)}}))}},[]);
  const seenNotifyRef=useRef(new Set());const wasTrainingRef=useRef(false);const notifySeededRef=useRef(false);
  const [notifyPerm,setNotifyPerm]=useState('checking');
  useEffect(()=>{const h=(e)=>{if(e.detail?.status)setNotifyPerm(String(e.detail.status))};window.addEventListener('nova-notify-permission',h);return()=>window.removeEventListener('nova-notify-permission',h)},[]);
  useEffect(()=>{if(brain.settings?.notificationsEnabled!==false){try{window.ReactNativeWebView?.postMessage(JSON.stringify({type:'notify-permission'}))}catch{}}},[brain.settings?.notificationsEnabled]);
  useEffect(()=>{const notify=(title,body)=>{try{window.ReactNativeWebView?.postMessage(JSON.stringify({type:'notify',title,body,badge:(brain.notifications?.items||[]).filter(n=>n.unread).length}))}catch{}};
    if(!notifySeededRef.current){if((brain.notifications?.items||[]).length||brain.phoneLink.connectedToPc){(brain.notifications?.items||[]).forEach(n=>seenNotifyRef.current.add(n.id));const u0=brain.updates?.availableUpdateVersion||brain.updates?.pendingApplyVersion;if(u0)seenNotifyRef.current.add('upd-'+u0);notifySeededRef.current=true;}wasTrainingRef.current=!!brain.activeTrainingSession?.active;return;}
    if(brain.settings?.notificationsEnabled===false){(brain.notifications?.items||[]).forEach(n=>seenNotifyRef.current.add(n.id));wasTrainingRef.current=!!brain.activeTrainingSession?.active;return;}
    (brain.notifications?.items||[]).filter(n=>n.unread&&!seenNotifyRef.current.has(n.id)).forEach(n=>{seenNotifyRef.current.add(n.id);notify('Nova helper update',n.title||'New helper alert');});
    const upd=brain.updates?.availableUpdateVersion||brain.updates?.pendingApplyVersion;if(upd&&!seenNotifyRef.current.has('upd-'+upd)){seenNotifyRef.current.add('upd-'+upd);notify('Nova update ready',upd);}
    const live=!!brain.activeTrainingSession?.active;if(wasTrainingRef.current&&!live)notify('Nova training finished','Training run ended. Open Nova for report.');wasTrainingRef.current=live;
  },[brain.notifications?.items,brain.updates?.availableUpdateVersion,brain.updates?.pendingApplyVersion,brain.activeTrainingSession?.active,brain.settings?.notificationsEnabled]);


  const handleFindPc = useCallback(async()=>{
    setDiscoveringFlag(true);setPairNote('Searching for Nova PC…');
    try{const parsed=parsePairText(pairAddressInput);const{found,tried}=await discoverPc([parsed.address],true,setPairNote);
      if(found){setPairAddressInput(found.addr.replace('http://',''));setPairNote('Found Nova PC at '+found.addr.replace('http://','')+' — enter the 6-digit code from PC, then Pair Once.');setBrain(prev=>({...prev,phoneLink:{...prev.phoneLink,connectionError:null}}));}
      else{const local=tried.find(r=>r.localhostOnly);setPairNote('');setBrain(prev=>({...prev,phoneLink:{...prev.phoneLink,connectionError:local?local.error:'Nova PC not found. Check: 1) Nova open on PC 2) same Wi-Fi + iPhone Settings → Nova → Local Network ON, or Tailscale ON on both 3) Windows Firewall allows port 8765. Tried: '+tried.map(r=>r.addr.replace('http://','')+' ('+r.error+')').join('; ')+'. You can still type the address from PC Settings → Pair Phone, or paste a pairing QR link.'}}));}
    }catch(e){setBrain(prev=>({...prev,phoneLink:{...prev.phoneLink,connectionError:'Find failed: '+String(e.message||e)}}))}
    setDiscoveringFlag(false);
  },[pairAddressInput]);

  const handlePastePairLink = useCallback(async()=>{
    try{const t=await navigator.clipboard.readText();const parsed=parsePairText(t);
      if(parsed.address)setPairAddressInput(parsed.address);if(parsed.code)setPairCodeInput(parsed.code);
      setPairNote(parsed.address||parsed.code?'Pairing link pasted — tap Pair Once.':'Clipboard had no pairing address/code. Paste it into PC Address instead.');
    }catch{setPairNote('Clipboard blocked. Long-press PC Address and Paste the pairing QR link there — address + code fill in automatically.')}
  },[]);

  const handleOneTimeConnectSubmit = useCallback(
    (e) => {
      e.preventDefault();
      const parsed=parsePairText(pairAddressInput);
      const addr=(parsed.address||'').trim();
      const code=(pairCodeInput.trim()||parsed.code||'').replace(/\D/g,'');
      if(parsed.code&&!pairCodeInput.trim())setPairCodeInput(parsed.code);
      if (!/^\d{6}$/.test(code)) {
        setBrain((prev) => ({...prev,phoneLink:{...prev.phoneLink,connectionError:'Enter the 6-digit one-time pairing code from Nova PC (Settings → Pair Phone). Address can stay blank — Nova will auto-find the PC.'}}));
        return;
      }
      setConnectingFlag(true);setPairNote(addr?'Trying '+addr+' …':'Auto-finding Nova PC (Wi-Fi + Tailscale)…');
      setBrain((prev) => ({...prev,phoneLink:{...prev.phoneLink,connectionError:null}}));
      (async()=>{
        const{found,tried}=await discoverPc(addr&&!isFakeAddr(addr)?[addr]:[],false,setPairNote);
        if(!found){const local=tried.find(r=>r.localhostOnly);throw new Error(local?local.error:'Nova PC not reachable. Tried: '+tried.map(r=>r.addr.replace('http://','')+' ('+r.error+')').join('; ')+'. Fix: Nova open on PC, same Wi-Fi + Local Network ON (iPhone Settings → Nova), or Tailscale ON on both, Windows Firewall port 8765 allowed. Then tap Find Nova PC for a full Wi-Fi scan.')}
        setPairAddressInput(found.addr.replace('http://',''));setPairNote('Found Nova PC — checking code…');
        const r=await fetchT(found.addr+'/pair/claim',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,device:'iPhone'}),timeoutMs:8000});
        const d=await r.json().catch(()=>({}));
        if(!r.ok)throw new Error((d.error||('Pairing failed HTTP '+r.status))+' — codes expire in 10 minutes and work once. Tap New Pairing Code on PC and enter the fresh code.');
        if(!d.token)throw new Error('Pairing response had no token — get a fresh code on PC and try again.');
        setConnectingFlag(false);setPairNote('');
        const link={pairedOnce:true,pcAddress:found.addr,pairedDeviceName:'NOVA PC',pairedAt:new Date().toISOString(),token:d.token};
        savePersistedPairing(link);setPairCodeInput('');
        setBrain(prev=>({...prev,phoneLink:{...prev.phoneLink,...link,connectedToPc:true,connectionError:null},brainIdentity:{...prev.brainIdentity,syncState:'CONNECTED_TO_PC'}}));
      })().catch(err=>{setConnectingFlag(false);setPairNote('');setBrain(prev=>({...prev,phoneLink:{...prev.phoneLink,pairedOnce:false,connectedToPc:false,connectionError:String(err.message||err)}}))});
    },
    [pairAddressInput, pairCodeInput]
  );

  const handleDisconnectAndPairAgain = useCallback(() => { const link=loadPersistedPairing(); if(link)fetchT(normAddr(link.pcAddress)+'/pair/disconnect',{method:'POST',headers:authH(link)}).catch(()=>{}); savePersistedPairing(null); try{window.ReactNativeWebView?.postMessage(JSON.stringify({type:'pair-record',value:''}))}catch{}
    setPairAddressInput('');
    setPairCodeInput('');
    setConnectingFlag(false);
    setReconnectingFlag(false);
    setBrain((prev) => ({
      ...prev,
      phoneLink: {
        pairedOnce: false,
        pcAddress: '',
        pairedDeviceName: null,
        pairedAt: null,
        lastSeenAt: null,
        connectedToPc: false,
        connectionError: null,
      },
      brainIdentity: {
        ...prev.brainIdentity,
        syncState: 'UNPAIRED',
        pcHardwareTelemetry: {
          cpuTemp: null,
          cpuLoad: null,
          gpuTemp: null,
          gpuLoad: null,
          ramSummary: null,
          ramLoad: null,
          weather: null,
          source: 'UNRECORDED',
          recordedAt: null,
        },
      },
    }));
  }, []);

  const handleEmergencyStop = useCallback(async () => {
    const link=loadPersistedPairing();
    enqueuePopup({kind:'alert',title:'Emergency Stop requested',tone:'red',payload:{detail:'Waiting for PC confirmation…'}});
    if(!link){enqueuePopup({kind:'alert',title:'Emergency Stop FAILED',tone:'red',payload:{detail:'Not paired to PC.'}});return;}
    try{
      const r=await fetchT(normAddr(link.pcAddress)+'/training/stop',{method:'POST',headers:authH(link),timeoutMs:8000});
      const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'HTTP '+r.status);
      setBrain(prev=>({...prev,lockdown:{engaged:!!d.training?.running,reason:d.note||'Emergency Stop'}}));
      enqueuePopup({kind:'alert',title:d.was_running?'Emergency Stop sent':'No training was running',tone:'red',payload:{detail:d.note||''}});
    }catch(e){enqueuePopup({kind:'alert',title:'Emergency Stop FAILED',tone:'red',payload:{detail:'PC did not confirm: '+String(e.message||e)}});}
  }, [enqueuePopup]);

  const handleSendChat = useCallback(() => {
    if (isTrainingActive) return;
    const text = String(brain.workspaces.chat.draft || '').trim();
    if (!text) return;
    const lower = text.toLowerCase();

    if (
      lower.startsWith('browse ') ||
      lower.startsWith('search ') ||
      lower.startsWith('open ') ||
      lower.startsWith('look up ')
    ) {
      const targetQuery = text.replace(/^(browse|search|open|look up)\s+/i, '').trim();
      setActiveTab('home');
      setBrain((prev) => ({
        ...prev,
        updates: {
          ...prev.updates,
          browsingSession: {
            active: true,
            url: targetQuery.startsWith('http')
              ? targetQuery
              : (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(targetQuery)?'https://'+targetQuery:`https://duckduckgo.com/?q=${encodeURIComponent(targetQuery)}`),
            history: [],
            historyIndex: 0,
            loginPaymentApproved: false, needsApproval: sensitiveUrl(targetQuery),
            pageTitle: `Query: ${targetQuery}`,
            pageContent: 'Searching\u2026',
            sources: [],
          },
        },
      })); const link=loadPersistedPairing();
      setBrain(prev=>({...prev,workspaces:{...prev.workspaces,chat:{draft:'',messages:[...prev.workspaces.chat.messages.slice(-14),{id:novaUid('m'),prompt:text,reply:'Opened browser pop-up, searching\u2026'}]}}}));
      if(link)browseLoad(link,targetQuery).then(d=>setBrain(prev=>{const b=prev.updates.browsingSession;if(!b)return prev;const entry={url:d.url,title:d.title,content:d.content,sources:d.sources,needsApproval:d.needsApproval};return{...prev,updates:{...prev.updates,browsingSession:{...b,url:d.url,history:[entry],historyIndex:0,pageTitle:d.title,pageContent:d.content,sources:d.sources,needsApproval:d.needsApproval,loginPaymentApproved:false}}}})).catch(e=>setBrain(prev=>prev.updates.browsingSession?{...prev,updates:{...prev.updates,browsingSession:{...prev.updates.browsingSession,pageContent:'Browser failed: '+String(e.message||e),sources:[]}}}:prev));
      else setBrain(prev=>prev.updates.browsingSession?{...prev,updates:{...prev.updates,browsingSession:{...prev.updates.browsingSession,pageContent:'Pair with Nova PC first to browse.',sources:[]}}}:prev);
      return;
    } else if (lower.includes('going afk') || lower.includes('im going afk') || lower.includes("i'm going afk")) {
      enqueuePopup({
        kind: 'afk_going',
        title: 'Going AFK — Not Built Yet',
        tone: 'coral',
        payload: {
          game: 'No game window detected',
          whatNovaWillDo: 'AFK gaming is not built yet. Nova cannot play or monitor a game right now.',
          rules: 'No anti-cheat bypass · No prohibited automation · No spending',
        },
      });
      setBrain(prev=>({...prev,workspaces:{...prev.workspaces,chat:{draft:'',messages:[...prev.workspaces.chat.messages.slice(-14),{id:novaUid('m'),prompt:text,reply:'AFK gaming is not built yet — nothing was armed.'}]}}}));
      return;
    } else if (lower.includes('im back') || lower.includes("i'm back") || lower.includes('back from afk')) {
      enqueuePopup({
        kind: 'afk_return',
        title: 'Welcome Back — Session Summary',
        tone: 'mint',
        payload: {
          summary: 'No AFK session was running, so there is no AFK report.',
        },
      });
      setBrain(prev=>({...prev,workspaces:{...prev.workspaces,chat:{draft:'',messages:[...prev.workspaces.chat.messages.slice(-14),{id:novaUid('m'),prompt:text,reply:'Welcome back. No AFK session was running.'}]}}}));
      return;
    } else {
      enqueuePopup({
        kind: 'hologram',
        title: text,
        tone: 'violet',
        payload: { topic: text },
      });
    }

    const msgId=novaUid('m');
    setBrain(prev=>({...prev,workspaces:{...prev.workspaces,chat:{draft:'',messages:[...prev.workspaces.chat.messages.slice(-14),{id:msgId,prompt:text,reply:'Nova thinking\u2026'}]}}}));
    const link=loadPersistedPairing();
    if(link){fetchT(normAddr(link.pcAddress)+'/chat',{method:'POST',headers:{'Content-Type':'application/json',...authH(link)},body:JSON.stringify({message:text}),timeoutMs:60000}).then(async r=>{const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'HTTP '+r.status);return d}).then(d=>{if(brain.settings?.voiceEnabled!==false)speakNova(d.reply||'');setBrain(prev=>({...prev,workspaces:{...prev.workspaces,chat:{...prev.workspaces.chat,messages:prev.workspaces.chat.messages.map(m=>m.id===msgId?{...m,reply:d.reply||'Backend connected, no reply text.'}:m)}}}));}).catch(e=>setBrain(prev=>({...prev,workspaces:{...prev.workspaces,chat:{...prev.workspaces.chat,messages:prev.workspaces.chat.messages.map(m=>m.id===msgId?{...m,reply:'Nova backend offline/error ('+String(e.message||e)+'). Zero fabricated reply.'}:m)}}})))}
    else setBrain(prev=>({...prev,workspaces:{...prev.workspaces,chat:{...prev.workspaces.chat,messages:prev.workspaces.chat.messages.map(m=>m.id===msgId?{...m,reply:'Pair with Nova PC first. Zero fabricated reply.'}:m)}}}));
  }, [brain.workspaces.chat.draft, enqueuePopup, isTrainingActive]);

  useEffect(()=>{saveSettings(brain.settings);const h=JSON.stringify(brain.settings);if(settingsSyncedRef.current&&h!==settingsHashRef.current){settingsHashRef.current=h;const link=loadPersistedPairing();if(!link)return;const t=setTimeout(()=>fetchT(normAddr(link.pcAddress)+'/settings',{method:'POST',headers:{'Content-Type':'application/json',...authH(link)},body:JSON.stringify({settings:brain.settings})}).catch(()=>{}),400);return()=>clearTimeout(t);}},[brain.settings]);
  const activeTask = Boolean(isTrainingActive || brain.updates?.browsingSession?.active || (brain.workspaces.chat.messages||[]).some(m=>m.reply==='Nova thinking\u2026'));
  const wasActiveTaskRef=useRef(false);
  useEffect(()=>{if(activeTask&&!wasActiveTaskRef.current)setActivityOpen(true);wasActiveTaskRef.current=activeTask;},[activeTask]);
  const handleSelectTab = useCallback((tabId) => {
    setActiveTab(tabId);
    setBouncingTab(tabId);
    setTimeout(() => {
      setBouncingTab((curr) => (curr === tabId ? null : curr));
    }, 280);
  }, []);

  const isConnectedToPc = Boolean(brain.phoneLink.connectedToPc);
  const unreadAlertsCount = useMemo(
    () => (brain.notifications?.items || []).filter((n) => n.unread).length,
    [brain.notifications?.items]
  );
  const unreadInboxCount = useMemo(
    () => (brain.helperInbox || []).filter((h) => h.unread).length,
    [brain.helperInbox]
  );
  const activePopup = popupQueue.length > 0 ? popupQueue[0] : null;
  const readyVersion = brain.updates.pendingApplyVersion || brain.updates.availableUpdateVersion || null;

  const mobileTraceGroups = useMemo(() => {
    const groups = { main: [], atlas: [], pixel: [], cipher: [], echo: [] };
    const _seen=new Set();(brain.activityLog || []).filter(e=>e.taskTitle!=='Phone Pairing').forEach((e) => { if(_seen.has(e.id))return;_seen.add(e.id); const lane = groups[e.lane] ? e.lane : 'main'; groups[lane].push({ id: e.id, lane: lane.toUpperCase(), taskTitle: e.taskTitle, status: e.status, startedAt: e.startedAt, stepTitle: e.stepTitle, detail: e.detail, canStop: !!e.canStop }); });
    return groups;
  }, [brain.activityLog]);

  const totalMobileTraces = useMemo(
    () =>
      mobileTraceGroups.main.length +
      mobileTraceGroups.atlas.length +
      mobileTraceGroups.pixel.length +
      mobileTraceGroups.cipher.length +
      mobileTraceGroups.echo.length,
    [mobileTraceGroups]
  );

  const browseNavigate = useCallback((raw, histOverride) => {
    const link=loadPersistedPairing(); const q=String(raw||'').trim(); if(!q)return;
    setBrain(prev=>{const b=prev.updates?.browsingSession;if(!b)return prev;return{...prev,updates:{...prev.updates,browsingSession:{...b,active:true,url:q,pageTitle:'Browsing: '+q,pageContent:'Searching\u2026',sources:[],needsApproval:sensitiveUrl(q),loginPaymentApproved:false}}}});
    if(!link)return;
    browseLoad(link,q).then(d=>setBrain(prev=>{const b=prev.updates?.browsingSession;if(!b)return prev;const entry={url:d.url,title:d.title,content:d.content,sources:d.sources,needsApproval:d.needsApproval};const hist=histOverride?histOverride.map((h,i)=>i===histOverride.length-1?entry:h):[...(b.history||[]).slice(0,(b.historyIndex||0)+1),entry];return{...prev,updates:{...prev.updates,browsingSession:{...b,url:d.url,history:hist,historyIndex:hist.length-1,pageTitle:d.title,pageContent:d.content,sources:d.sources,needsApproval:d.needsApproval,loginPaymentApproved:false}}}}))
    .catch(e=>setBrain(prev=>prev.updates?.browsingSession?{...prev,updates:{...prev.updates,browsingSession:{...prev.updates.browsingSession,pageContent:'Browser failed: '+String(e.message||e),sources:[]}}}:prev));
  }, []);
  const browseGoHistory = useCallback((idx) => {
    const b=brain.updates?.browsingSession; const entry=(b?.history||[])[idx]; if(!b||!entry)return;
    if(typeof entry==='object')setBrain(prev=>({...prev,updates:{...prev.updates,browsingSession:{...b,url:entry.url,historyIndex:idx,pageTitle:entry.title,pageContent:entry.content,sources:entry.sources||[],needsApproval:!!entry.needsApproval,loginPaymentApproved:false}}}));
    else browseNavigate(entry,(b.history||[]).slice(0,idx+1));
  }, [brain.updates?.browsingSession, browseNavigate]);
  const renderConnectedBody = () => {
    switch (activeTab) {
      case 'home': {
        const browse = brain.updates?.browsingSession;
        const showBrowserPopup = Boolean(browse && browse.active && brain.settings?.browserPopupEnabled !== false);
        const od = otaDisplay(brain.updates);
        const hw = brain.brainIdentity.pcHardwareTelemetry;

        return (
          <div className="nova-mob-tab-enter space-y-3">
            <BreathingOrb
              lockdownEngaged={brain.lockdown.engaged}
              isTrainingActive={isTrainingActive}
              connectedToPc={isConnectedToPc}
              activePopup={activePopup}
              constellationStars={brain.memoryStore.constellationNodes || []}
              nowMs={nowMs}
            />

            {showBrowserPopup && (
              <div className="nova-mob-popup-spring rounded-2xl bg-[#102B40]/95 border border-[#65F5C1]/60 p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-1.5 font-mono text-[10px]">
                  <span className="text-[#65F5C1] font-semibold truncate">
                    {browse.pageTitle || 'NOVA BROWSER'}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => browseGoHistory(Math.max(0, (browse.historyIndex || 0) - 1))}
                      className="nova-mob-btn-press px-1.5 py-0.5 rounded bg-[#07121F] border border-slate-700 text-slate-200 cursor-pointer"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => browseGoHistory(Math.min((browse.history || []).length - 1, (browse.historyIndex || 0) + 1))}
                      className="nova-mob-btn-press px-1.5 py-0.5 rounded bg-[#07121F] border border-slate-700 text-slate-200 cursor-pointer"
                    >
                      Fwd
                    </button>
                    <button
                      type="button"
                      onClick={() => browseNavigate(browse.url, (browse.history || []).slice(0, (browse.historyIndex || 0) + 1))}
                      className="nova-mob-btn-press px-1.5 py-0.5 rounded bg-[#07121F] border border-slate-700 text-slate-200 cursor-pointer"
                    >
                      Reload
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setBrain((prev) => ({
                          ...prev,
                          updates: {
                            ...prev.updates,
                            browsingSession: null,
                          },
                        }))
                      }
                      className="nova-mob-btn-press px-1.5 py-0.5 rounded bg-[#FF806F]/20 border border-[#FF806F]/60 text-[#FF806F] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
                <div className="font-mono text-[10px] text-slate-300 bg-[#07121F] rounded px-2 py-1 border border-slate-800 break-all">
                  {browse.url || 'UNRECORDED'}
                </div>
                {(browse.needsApproval || sensitiveUrl(browse.url)) && !browse.loginPaymentApproved ? (
                  <div className="rounded-lg bg-[#07121F] border border-[#FF806F]/60 p-2 space-y-1.5">
                    <div className="font-mono text-[10px] text-[#FF806F]">Login/payment page — approve before Nova shows it. Nova never enters passwords or pays.</div>
                    <button type="button" onClick={() => setBrain((prev) => ({ ...prev, updates: { ...prev.updates, browsingSession: { ...prev.updates.browsingSession, loginPaymentApproved: true } } }))} className="nova-mob-btn-press px-2 py-0.5 rounded bg-[#65F5C1]/20 border border-[#65F5C1] text-[#65F5C1] cursor-pointer">Approve Page</button>
                  </div>
                ) : (
                <div className="text-[11px] text-slate-200 leading-snug">
                  {browse.pageContent || 'No live browser content recorded.'}
                </div>
                )}
                <div className="text-[10px] font-mono text-slate-400">
                  Sources:{' '}
                  {Array.isArray(browse.sources) && browse.sources.length > 0 ? (
                    browse.sources.map((s, idx) => (
                      <button key={idx} type="button" onClick={() => browseNavigate(s)} className="text-[#65F5C1] underline mr-2">
                        {s}
                      </button>
                    ))
                  ) : (
                    <span className="text-slate-400">UNRECORDED</span>
                  )}
                </div>
              </div>
            )}

            <div className="rounded-2xl bg-gradient-to-b from-[#102B40] to-[#07121F] border border-[#65F5C1]/35 p-3 space-y-2">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-white truncate">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isConnectedToPc ? 'bg-[#65F5C1]' : 'bg-[#FF806F]'
                    }`}
                  />
                  <span className="truncate">{brain.firstRun.assistantName} iPhone</span>
                </div>
                <span
                  style={{ borderColor: realMoodRing.color, color: realMoodRing.color }}
                  className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-[#07121F] border shrink-0"
                >
                  {realMoodRing.label}
                </span>
                <button
                  type="button"
                  onClick={() => setActivityOpen((o) => !o)}
                  className="nova-mob-btn-press px-2 py-0.5 rounded bg-[#07121F] border border-[#65F5C1]/50 text-[#65F5C1] font-mono text-[9px] cursor-pointer shrink-0"
                >
                  Log ({totalMobileTraces})
                </button>
                <button
                  type="button"
                  onClick={handleEmergencyStop}
                  className="nova-mob-btn-press px-2 py-0.5 rounded bg-[#FF3B4F] text-white font-mono text-[9px] font-bold uppercase cursor-pointer shrink-0"
                >
                  E-Stop
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-[9px] text-slate-300">
                <div className="rounded bg-[#07121F] border border-slate-800 px-2 py-1">
                  CPU: {hw.cpuLoad ?? 'UNRECORDED'} · {hw.cpuTemp ?? 'UNRECORDED'}
                </div>
                <div className="rounded bg-[#07121F] border border-slate-800 px-2 py-1">
                  GPU: {hw.gpuLoad ?? 'UNRECORDED'} · {hw.gpuTemp ?? 'UNRECORDED'}
                </div>
                <div className="rounded bg-[#07121F] border border-slate-800 px-2 py-1">
                  RAM: {hw.ramSummary || 'UNRECORDED'} · Weather: {hw.weather ?? 'UNRECORDED'}
                </div>
                <div className="rounded bg-[#07121F] border border-slate-800 px-2 py-1">
                  Mem: {brain.memoryStore.verifiedCount ?? 'UNRECORDED'} · Step:{' '}
                  {brain.memoryStore.checkpointStep ?? 'UNRECORDED'}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1 font-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => setActiveTab('home')}
                  className="nova-mob-btn-press px-2.5 py-1.5 rounded-lg bg-[#65F5C1]/20 border border-[#65F5C1] text-[#65F5C1] font-semibold cursor-pointer"
                >
                  Chat
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setBrain((prev) => ({
                      ...prev,
                      workspaces: { ...prev.workspaces, chat: { ...prev.workspaces.chat, draft: 'search ' } },
                      updates: {
                        ...prev.updates,
                        browsingSession: {
                          active: true,
                          url: '',
                          history: [],
                          historyIndex: 0,
                          loginPaymentApproved: false,
                          pageTitle: 'NOVA Search',
                          pageContent: 'Type search <topic> in chat below — Nova searches through your PC and shows real sources.',
                          sources: [],
                        },
                      },
                    }))
                  }
                  className="nova-mob-btn-press px-2.5 py-1.5 rounded-lg bg-[#07121F] border border-[#65F5C1]/60 text-[#65F5C1] cursor-pointer"
                >
                  Search
                </button>
                <button
                  type="button"
                  onClick={() => (isTrainingActive ? setActiveTab('pipeline') : setMobSettingsNotice('Not training; Train tab appears only while training.'))}
                  className="nova-mob-btn-press px-2.5 py-1.5 rounded-lg bg-[#07121F] border border-[#FF806F]/60 text-[#FF806F] cursor-pointer"
                >
                  Train
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="nova-mob-btn-press px-2.5 py-1.5 rounded-lg bg-[#07121F] border border-[#A78BFA]/60 text-[#A78BFA] cursor-pointer"
                >
                  Pair Phone
                </button>
                <button
                  type="button"
                  onClick={() => { setBrain((prev) => ({ ...prev, updates: { ...prev.updates, checking: true, status: 'checking', lastUpdateCheckNote: 'Checking for updates\u2026' } })); otaPost('ota-check'); setMobSettingsNotice('Checking for updates\u2026'); }}
                  className="nova-mob-btn-press px-2.5 py-1.5 rounded-lg bg-[#07121F] border border-slate-700 text-slate-200 cursor-pointer"
                >
                  Check Updates
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1 font-mono text-[9px] pt-1">
                {(brain.agents || []).map((ag) => (
                  <div key={ag.id} className="rounded bg-[#07121F] border border-slate-800 px-1.5 py-1 text-center">
                    <div className="text-white font-semibold truncate">{ag.name}</div>
                    <div className="text-[#65F5C1] truncate">{ag.status === 'IDLE_NO_RUN' ? 'IDLE' : ag.status}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-[#102B40]/90 border border-[#A78BFA]/35 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between font-mono text-[10px]">
                <span className="text-[#A78BFA] font-semibold uppercase">Live Helper Desk ◆ ● ▲</span>
                <span className="text-[#65F5C1]">{unreadInboxCount} UNREAD</span>
              </div>
              <HelperDeskComposer onPost={handlePostHelper} connected={isConnectedToPc} />
              <HelperDesk inbox={brain.helperInbox || []} />
            </div>

            {activityOpen && isNovaWorking && (
              <div className="nova-mob-popup-spring rounded-2xl bg-[#102B40]/90 border border-[#65F5C1]/40 p-3 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                  <span className="text-[#65F5C1] font-semibold uppercase">
                    Activity Log / Task Trace
                  </span>
                  <button
                    type="button"
                    onClick={() => setActivityOpen(false)}
                    className="nova-mob-btn-press px-2 py-0.5 rounded bg-[#07121F] border border-slate-700 text-slate-200 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                {[
                  { key: 'main', label: 'MAIN' },
                  { key: 'atlas', label: 'Atlas' },
                  { key: 'pixel', label: 'Pixel' },
                  { key: 'cipher', label: 'Cipher' },
                  { key: 'echo', label: 'Echo' },
                ].map((lane) => {
                  const steps = mobileTraceGroups[lane.key] || [];
                  return (
                    <div key={lane.key} className="rounded-xl bg-[#07121F]/90 border border-slate-800 p-2 space-y-1.5">
                      <div className="flex items-center justify-between font-mono text-[9px]">
                        <span className="text-[#A78BFA] uppercase font-semibold">{lane.label}</span>
                        <span className="text-slate-400">{steps.length} REAL</span>
                      </div>
                      {steps.length === 0 ? (
                        <div className="font-mono text-[9px] text-slate-500">0 real steps recorded</div>
                      ) : (
                        steps.map((st, i) => {
                          const open = expandedTraceId === st.id;
                          return (
                            <div key={st.id} className="relative">
                              {i < steps.length - 1 && (
                                <div
                                  aria-hidden="true"
                                  className="absolute left-2.5 top-5 bottom-[-6px] border-l-2 border-dotted border-slate-600"
                                />
                              )}
                              <div className="rounded-lg bg-[#102B40]/70 border border-slate-800 p-2 space-y-1">
                                <div className="flex items-center justify-between gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setExpandedTraceId((c) => (c === st.id ? null : st.id))}
                                    className="flex items-center gap-1.5 text-left min-w-0 flex-1 cursor-pointer"
                                  >
                                    <span className="font-mono text-[11px] shrink-0">
                                      {st.status === 'In progress' ? (
                                        <span className="inline-block w-3 h-3 rounded-full border-2 border-[#A78BFA] border-t-transparent animate-spin" />
                                      ) : st.status === 'Failed' ? (
                                        <span className="text-[#FF806F] font-bold">✕</span>
                                      ) : (
                                        <span className="text-[#65F5C1] font-bold">✓</span>
                                      )}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="text-[11px] font-semibold text-white truncate">{st.taskTitle}</div>
                                      <div className="text-[10px] text-slate-300 truncate">{st.stepTitle}</div>
                                      <div className="font-mono text-[9px] text-slate-400">
                                        {formatLocalNewYork(st.startedAt)}
                                      </div>
                                    </div>
                                  </button>
                                  <div className="flex items-center gap-1 shrink-0 font-mono text-[9px]">
                                    <span className="px-1.5 py-0.5 rounded bg-[#07121F] border border-slate-700 text-[#65F5C1]">
                                      {st.status}
                                    </span>
                                    {st.canStop && (
                                      <button
                                        type="button"
                                        onClick={handleEmergencyStop}
                                        className="nova-mob-btn-press px-1.5 py-0.5 rounded bg-[#FF3B4F] text-white font-bold uppercase cursor-pointer"
                                      >
                                        Stop
                                      </button>
                                    )}
                                  </div>
                                </div>
                                {open && (
                                  <div className="pl-4 pt-1 text-[10px] text-slate-200 border-t border-slate-800/80 break-words">
                                    {st.detail}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="rounded-2xl bg-[#102B40]/90 border border-[#A78BFA]/45 p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[#A78BFA] font-semibold truncate">
                    {brain.updates.currentVersion}
                  </span>
                  {readyVersion && (
                    <span className="px-1.5 py-0.5 rounded bg-[#65F5C1]/20 border border-[#65F5C1] text-[#65F5C1] shrink-0">
                      READY {readyVersion}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={od.checking || od.downloading}
                  onClick={() => { setBrain((prev) => ({ ...prev, updates: { ...prev.updates, checking: true, status: 'checking', lastUpdateCheckNote: 'Checking for updates\u2026' } })); otaManifestSize().then((m) => { if (m) setBrain((prev) => ({ ...prev, updates: { ...prev.updates, sizeBytes: m.sizeBytes } })); }); otaPost('ota-check'); }}
                  className="nova-mob-btn-press px-2 py-0.5 rounded bg-[#07121F] border border-[#A78BFA]/60 text-[#A78BFA] cursor-pointer disabled:opacity-50"
                >
                  {od.checking ? 'Checking…' : 'Check for updates'}
                </button>
              </div>
              <div className="w-full h-2 rounded-full bg-[#07121F] overflow-hidden">
                <div style={{ width: `${od.barPct}%` }} className={`h-full bg-gradient-to-r from-[#A78BFA] to-[#65F5C1] transition-all duration-300 ${od.checking ? 'animate-pulse' : ''}`} />
              </div>
              <div className="font-mono text-[10px] text-slate-300">
                {od.label}
              </div>
              <div className="text-[11px] text-slate-200">{brain.updates.whatsNew}</div>
              <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                <button
                  type="button"
                  disabled={od.downloading || od.checking || od.status === 'ready' || !brain.updates.availableUpdateVersion}
                  onClick={() => { setBrain((prev) => ({ ...prev, updates: { ...prev.updates, status: 'downloading', activeDownload: { percent: 0, downloadedBytes: 0, totalBytes: prev.updates.sizeBytes || 0, etaSeconds: null }, lastUpdateCheckNote: 'Downloading update\u2026' } })); otaManifestSize().then((m) => { if (m) setBrain((prev) => ({ ...prev, updates: { ...prev.updates, sizeBytes: m.sizeBytes, activeDownload: prev.updates.activeDownload ? { ...prev.updates.activeDownload, totalBytes: m.sizeBytes } : prev.updates.activeDownload } })); }); otaPost('ota-download'); }}
                  className="nova-mob-btn-press px-2 py-1 rounded bg-[#65F5C1]/20 border border-[#65F5C1]/60 text-[#65F5C1] cursor-pointer disabled:opacity-50"
                >
                  {od.downloading ? `Downloading ${od.pct.toFixed(1)}%` : od.status === 'ready' ? 'Downloaded ✓' : 'Download'}
                </button>
                <button
                  type="button"
                  disabled={!brain.updates.pendingApplyVersion}
                  onClick={() => { otaPost('ota-apply'); setBrain((prev) => ({ ...prev, updates: { ...prev.updates, status: 'applying', lastUpdateCheckNote: 'Applying update & restarting\u2026' } })); }}
                  className="nova-mob-btn-press px-2 py-1 rounded bg-[#07121F] border border-slate-700 text-slate-200 cursor-pointer disabled:opacity-50"
                >
                  Apply &amp; restart
                </button>
                <button
                  type="button"
                  onClick={() => { otaPost('ota-rollback'); setBrain((prev) => ({ ...prev, updates: { ...prev.updates, lastUpdateCheckNote: 'Rolling back\u2026' } })); }}
                  className="nova-mob-btn-press px-2 py-1 rounded bg-[#FF806F]/15 border border-[#FF806F]/50 text-[#FF806F] cursor-pointer"
                >
                  Rollback
                </button>
              </div>
              {brain.updates.lastUpdateCheckNote && (
                <div className="font-mono text-[10px] text-[#FF806F]">{brain.updates.lastUpdateCheckNote}</div>
              )}
            </div>

            {brain.lastTrainingRun?.lastRun && !isTrainingActive && (
              <div className="rounded-2xl bg-[#102B40]/90 border border-[#A78BFA]/45 p-3 space-y-2 text-xs">
                <div className="font-mono text-[10px] text-[#A78BFA]">LAST TRAINING RUN · HISTORICAL (NOT LIVE)</div>
                <div className="font-mono text-[10px] text-slate-300">
                  {brain.lastTrainingRun.lastRun.finished_at ? formatLocalNewYork(brain.lastTrainingRun.lastRun.finished_at) : 'Date UNRECORDED'}
                  {' · '}{brain.lastTrainingRun.lastRun.steps ?? 'UNRECORDED'} steps
                  {' · final loss '}{brain.lastTrainingRun.lastRun.final_loss ?? 'UNRECORDED'}
                </div>
              </div>
            )}

            {activePopup && (
              <MobilePopupCard
                popup={activePopup}
                queueCount={popupQueue.length - 1}
                onClose={dismissPopup}
                onConfirmAfk={() => {
                  dismissPopup();
                  enqueuePopup({
                    kind: 'alert',
                    title: 'AFK Not Built Yet',
                    tone: 'mint',
                    payload: { detail: 'Nothing was armed. Nova cannot play or monitor a game right now.' },
                  });
                }}
                onStopAfk={() => {
                  dismissPopup();
                  handleEmergencyStop();
                }}
                onAckReturn={dismissPopup}
              />
            )}

            <div className="rounded-2xl bg-[#102B40]/90 border border-[#65F5C1]/35 p-3 space-y-2">
              <div className="flex items-center justify-between font-mono text-[10px] text-[#65F5C1]">
                <span>CHAT</span>
                <span className="text-[#FF806F]">
                  {isTrainingActive ? 'CHAT PAUSED (TRAINING)' : isConnectedToPc ? 'PC LINKED' : 'PC OFFLINE'}
                </span>
              </div>
              {isTrainingActive ? (
                <div className="rounded-xl bg-[#07121F] border border-[#FF806F]/50 p-2.5 font-mono text-[10px] text-[#FF806F]">
                  Chat paused while Nova trains. Open Train tab or press E-Stop.
                </div>
              ) : (
                <>
                  {brain.workspaces.chat.messages.map((m) => (
                    <div key={m.id} className="rounded-xl bg-[#07121F] border border-slate-800 p-2 text-xs space-y-0.5">
                      <div className="text-slate-100">{m.prompt}</div>
                      <div className="font-mono text-[10px] text-[#65F5C1]">{m.reply}</div>
                    </div>
                  ))}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSendChat();
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={brain.workspaces.chat.draft}
                      onChange={(e) =>
                        setBrain((prev) => ({
                          ...prev,
                          workspaces: { ...prev.workspaces, chat: { ...prev.workspaces.chat, draft: e.target.value } },
                        }))
                      }
                      placeholder="Message NOVA..."
                      className="flex-1 min-w-0 rounded-xl bg-[#07121F] border border-[#65F5C1]/40 px-2.5 py-2 text-xs text-slate-100 placeholder-slate-400"
                    />
                    <button
                      type="submit"
                      className="nova-mob-btn-press shrink-0 px-3 py-2 rounded-xl bg-[#65F5C1]/20 border border-[#65F5C1]/60 text-[#65F5C1] font-mono text-xs font-semibold cursor-pointer"
                    >
                      Send
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        );
      }

      case 'town': {
        const nyHour = getNewYorkWallDate(utcClock)?.wallDate?.getUTCHours() ?? 23;
        const nightTown = nyHour < 6 || nyHour >= 20;
        const weatherGlow = brain.settings?.weatherGlow || 'clear';
        const mobBuildings = [
          { id: 'mb-mem', label: 'Memory Lib', x: 14, y: 16, w: 84, h: 34, color: '#65F5C1', isLib: true },
          { id: 'mb-res', label: 'Research Uni', x: 222, y: 16, w: 84, h: 34, color: '#38BDF8', isLib: true },
          { id: 'mb-cre', label: 'Create Studio', x: 14, y: 98, w: 84, h: 34, color: '#FF806F', isLib: false },
          { id: 'mb-hal', label: 'Town Hall', x: 222, y: 98, w: 84, h: 34, color: '#A78BFA', isLib: false },
        ];
        const walkPhase = (Math.sin(nowMs * 0.0012) + 1) * 0.5;
        const walkerX = Math.round(160 + (56 - 160) * walkPhase);
        const walkerY = Math.round(73 + (33 - 73) * walkPhase);
        const carX = Math.round(20 + (((nowMs * 0.00018) % 1 + 1) % 1) * 280);
        const isWalkerNearMem = Math.hypot(walkerX - 56, walkerY - 33) < 42;

        const workingLanes = new Set((brain.activityLog || []).filter((e) => e.status === 'In progress').map((e) => e.lane));
        if (isTrainingActive) { workingLanes.add('main'); workingLanes.add('atlas'); }
        if (brain.updates?.browsingSession?.active) workingLanes.add('atlas');
        if ((brain.workspaces?.chat?.messages || []).some((m) => m.reply === 'Nova thinking\u2026')) workingLanes.add('echo');
        const anyWorking = workingLanes.size > 0;
        const latestByLane = {}; (brain.activityLog || []).forEach((e) => { if (e.lane) latestByLane[e.lane] = e; });
        const agentHomes = [[56,33],[264,33],[56,115],[264,115]];
        const mobAgents = (brain.agents || []).slice(0,4).map((ag, idx) => {
          const isWorking = workingLanes.has(ag.id);
          const ph = isWorking ? (Math.sin(nowMs * 0.0012 + idx * 1.55) + 1) * 0.5 : 0;
          const [hx, hy] = agentHomes[idx % 4];
          return { ...ag, isWorking, x: Math.round(hx + (160 - hx) * ph * 0.55), y: Math.round(hy + (73 - hy) * ph * 0.55),
            bubble: !brain.phoneLink?.connectedToPc ? 'OFFLINE' : brain.lockdown?.engaged ? 'LOCKDOWN' : isWorking ? String(latestByLane[ag.id]?.stepTitle || (isTrainingActive ? 'TRAINING' : 'WORKING')).slice(0,14) : 'IDLE' };
        });
        return (
          <div className="nova-mob-tab-enter space-y-2.5">
            <div className="flex items-center justify-between font-mono text-[10px] text-[#65F5C1]">
              <span>LIVING TOWN ({nightTown ? 'NIGHT' : 'DAY'} · {weatherGlow.toUpperCase()})</span>
              <span className="text-slate-400">{!brain.phoneLink?.connectedToPc ? 'PC OFFLINE' : anyWorking ? 'WORKING' : 'IDLE'}</span>
            </div>
            <div
              className={`rounded-xl border p-2 relative overflow-hidden ${
                nightTown ? 'bg-[#07121F]' : 'bg-[#0e2d4a]'
              } ${isTrainingActive ? 'border-[#FF3B4F]' : 'border-[#65F5C1]/35'}`}
            >
              <svg viewBox="0 0 320 148" className="w-full h-36" role="img" aria-label="Mobile living town">
                {/* Road paths */}
                <path d="M 16 33 L 304 33 M 16 115 L 304 115 M 160 16 L 160 132" stroke="#1e3a52" strokeWidth="10" strokeLinecap="round" />
                {/* Streetlights */}
                {[112, 208].map((lx, i) => (
                  <circle
                    key={`m-lt-${i}`}
                    cx={lx}
                    cy="24"
                    r={nightTown ? '4' : '2.5'}
                    fill={nightTown ? '#65F5C1' : '#38BDF8'}
                    opacity={nightTown ? '0.9' : '0.45'}
                  />
                ))}
                {/* Data car: only while real work runs */}
                {anyWorking && (
                <g transform={`translate(${carX}, 115)`}>
                  <rect x="-8" y="-3.5" width="16" height="7" rx="2" fill="#07121F" stroke="#65F5C1" strokeWidth="1.2" />
                  <circle cx="10" cy="0" r={nightTown ? '3' : '1.8'} fill="#FFFFFF" opacity={nightTown ? '0.9' : '0.5'} />
                </g>)}
                {/* Buildings */}
                {mobBuildings.map((b) => {
                  const redPulse = isTrainingActive && b.id === 'mb-res';
                  const lit = redPulse || mobAgents.some((a) => a.isWorking && Math.hypot(a.x-(b.x+b.w/2), a.y-(b.y+b.h/2)) < 52);
                  return (
                    <g
                      key={b.id}
                      onClick={() =>
                        enqueuePopup({
                          kind: 'hologram',
                          title: `${b.label} Panel`,
                          tone: redPulse ? 'red' : 'mint',
                          payload: {
                            detail: redPulse
                              ? `${b.label} pulsing red during active training.`
                              : `${b.label} (${lit ? 'WORKING AGENT HERE' : 'STANDBY'}) · items UNRECORDED.`,
                          },
                        })
                      }
                      className="cursor-pointer"
                    >
                      <rect
                        x={b.x}
                        y={b.y}
                        width={b.w}
                        height={b.h}
                        rx="6"
                        fill={redPulse ? '#3a111a' : lit ? '#173e5c' : '#102B40'}
                        stroke={redPulse ? '#FF3B4F' : b.color}
                        strokeWidth={lit || redPulse ? '2.2' : '1.2'}
                      />
                      <text x={b.x + b.w / 2} y={b.y + 20} textAnchor="middle" fill="#FFFFFF" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
                        {b.label}
                      </text>
                    </g>
                  );
                })}
                {/* Central NOVA Orb */}
                <circle cx="160" cy="73" r="11" fill="#102B40" stroke={isTrainingActive ? '#FF3B4F' : '#65F5C1'} strokeWidth="1.8" />
                <text x="160" y="75.5" textAnchor="middle" fill="#65F5C1" fontSize="6.5" fontFamily="JetBrains Mono, monospace">NOVA</text>
                {/* Data packets to orb: working agents only */}
                {mobAgents.filter((a) => a.isWorking).map((a, idx) => {
                  const pt = ((nowMs * 0.0006 + idx * 0.25) % 1 + 1) % 1;
                  return <circle key={`pkt-${a.id}`} cx={Math.round(a.x + (160 - a.x) * pt)} cy={Math.round(a.y + (73 - a.y) * pt)} r="3" fill="#A78BFA" />;
                })}
                {/* Agents + real-status speech bubbles */}
                {mobAgents.map((a) => (
                  <g key={a.id} onClick={() => enqueuePopup({ kind: 'hologram', title: a.fullTitle || a.name, tone: 'mint', payload: { detail: a.isWorking ? (latestByLane[a.id]?.detail || latestByLane[a.id]?.stepTitle || 'Working now') : 'Idle — no real task running' } })} className="cursor-pointer">
                    <g transform={`translate(${a.x}, ${a.y - 19})`}>
                      <rect x="-24" y="-8" width="48" height="10" rx="4" fill="#07121F" stroke="#65F5C1" strokeWidth="0.9" />
                      <text x="0" y="-0.5" textAnchor="middle" fill="#FFFFFF" fontSize="6.2" fontFamily="JetBrains Mono, monospace">{a.bubble}</text>
                    </g>
                    <circle cx={a.x} cy={a.y} r="6.5" fill="#07121F" stroke={a.isWorking ? '#65F5C1' : '#A78BFA'} strokeWidth="1.8" />
                    <text x={a.x} y={a.y + 14} textAnchor="middle" fill="#65F5C1" fontSize="7.5" fontFamily="JetBrains Mono, monospace">{a.name}</text>
                  </g>
                ))}
              </svg>
            </div>
            <div className="rounded-xl bg-[#07121F] border border-slate-800 p-2 flex items-center justify-between gap-2 text-[10px] font-mono">
              <span className="text-[#65F5C1]">MINI-MAP · 8 DISTRICTS</span>
              <span className="text-slate-400">4 AGENTS · {anyWorking ? 'PACKETS → NOVA' : 'IDLE — NO PACKETS'}</span>
            </div>
            {brain.districts.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() =>
                  enqueuePopup({
                    kind: 'hologram',
                    title: `${d.building} (${d.name})`,
                    tone: 'violet',
                    payload: { detail: `${d.building} opened · items UNRECORDED.` },
                  })
                }
                className="nova-mob-btn-press w-full rounded-xl bg-[#07121F] border border-slate-800 p-2.5 flex items-center justify-between text-xs text-left cursor-pointer"
              >
                <div>
                  <div className="font-semibold text-white">{d.name}</div>
                  <div className="text-[10px] font-mono text-[#A78BFA]">{d.building}</div>
                </div>
                <span className="font-mono text-[10px] text-slate-400">UNRECORDED</span>
              </button>
            ))}
          </div>
        );
      }

      case 'agents':
        return (
          <div className="nova-mob-tab-enter space-y-2.5">
            {brain.agents.map((ag) => (
              <div key={ag.id} className="rounded-xl bg-[#07121F] border border-slate-800 p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-white">{ag.name}</div>
                  <span className="font-mono text-[10px] text-[#65F5C1]">{ag.status}</span>
                </div>
                <div className="text-[11px] text-slate-300">{ag.role}</div>
              </div>
            ))}
          </div>
        );

      case 'pipeline':
        if (!isTrainingActive) {
          return (
            <HonestEmptyState
              compact
              title="Train view is hidden when not training"
              whatIsMissing="Appears automatically when a real backend training run starts and pauses chat."
            />
          );
        }
        return (
          <div className="nova-mob-tab-enter space-y-2.5">
            <div className="rounded-xl bg-[#07121F] border-2 border-[#FF3B4F] p-3 space-y-2 nova-mob-lockdown-pulse">
              <div className="font-mono text-xs font-bold text-[#FF806F]">
                ACTIVE TRAINING · CHAT PAUSED
              </div>
              <div className="font-mono text-[11px] text-white">
                {brain.activeTrainingSession?.stageTitle || 'UNRECORDED STAGE'}
              </div>
              <button
                type="button"
                onClick={handleEmergencyStop}
                className="nova-mob-btn-press w-full py-2 rounded-lg bg-[#FF3B4F] text-white font-mono text-xs font-bold uppercase cursor-pointer"
              >
                Emergency Stop
              </button>
            </div>
          </div>
        );

      case 'tools':
        return (<div className="nova-panel-slide space-y-4 text-xs"><LifePanel api={(path,opts={})=>{const link=loadPersistedPairing();if(!link?.pcAddress)return Promise.reject(new Error('Not paired'));return fetchT(normAddr(link.pcAddress)+path,{...opts,headers:{...(opts.headers||{}),...authH(link)}})}} /></div>);
      case 'settings':
      default: {
        const codeActive = Boolean(brain.pairStatus?.pairing_code_active);
        const secsLeft = codeActive ? Math.max(0, Number(brain.pairStatus?.pairing_code_expires_in_s) || 0) : 0;
        const mmss = `${Math.floor(secsLeft / 60)}:${String(secsLeft % 60).padStart(2, '0')}`;

        const renderMobSwitch = (key, label, realStatus) => {
          const checked = brain.settings?.[key] !== false;
          return (
            <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800/70 last:border-b-0">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-white truncate">{label}</div>
                <div className="font-mono text-[9px] text-slate-400 truncate">{realStatus}</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={checked}
                aria-label={label}
                onClick={() => {
                  const on = brain.settings?.[key] === false;
                  setBrain((prev) => ({ ...prev, settings: { ...prev.settings, [key]: on } }));
                  if (key === 'notificationsEnabled' && on) {
                    try { window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'notify-permission' })); window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'notify', title: 'Nova notifications on', body: 'Helper, update and training alerts enabled.' })); } catch {}
                  }
                }}
                className={`nova-mob-btn-press w-10 h-5 rounded-full p-0.5 cursor-pointer shrink-0 transition-colors ${
                  checked ? 'bg-[#65F5C1]' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-[#07121F] transition-transform ${
                    checked ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          );
        };

        return (
          <div className="nova-mob-tab-enter space-y-3 text-xs">
            <div className="rounded-xl bg-[#07121F] border border-[#65F5C1]/40 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                <span className="uppercase text-[#65F5C1] font-semibold">Pair Phone</span>
                <span className="text-slate-200">
                  {reconnectingFlag ? 'Reconnecting...' : isConnectedToPc ? 'Phone Connected' : 'Not connected'}
                </span>
              </div>
              <div className="font-mono text-[10px] text-slate-400 break-all">
                PC Address: {brain.phoneLink.pcAddress || 'UNRECORDED'}
              </div>
              {codeActive ? (
                <div className="rounded-lg bg-[#102B40] border border-[#65F5C1]/40 p-2 space-y-0.5">
                  <div className="font-mono text-[9px] text-[#A78BFA]">EXPIRES IN {mmss}</div>
                  <div className="font-mono text-xl font-bold tracking-[0.24em] text-[#65F5C1]">
                    CODE ON PC
                  </div>
                </div>
              ) : (
                <div className="font-mono text-[10px] text-slate-400">No active pairing code — start one on Nova PC (Settings → Pair Phone)</div>
              )}
              <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                {!codeActive && (
                  <button
                    type="button"
                    onClick={() => setMobSettingsNotice('Pairing codes start on Nova PC only: PC Settings → Pair Phone, then enter the code in this app.')}
                    className="nova-mob-btn-press px-2.5 py-1 rounded bg-[#65F5C1]/20 border border-[#65F5C1] text-[#65F5C1] font-semibold cursor-pointer"
                  >
                    How to Pair
                  </button>
                )}
                {codeActive && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
                          navigator.clipboard.writeText(brain.phoneLink.pcAddress || '').catch(() => {});
                        }
                        setMobSettingsNotice('Copied PC address');
                      }}
                      className="nova-mob-btn-press px-2.5 py-1 rounded bg-[#65F5C1]/20 border border-[#65F5C1]/60 text-[#65F5C1] cursor-pointer"
                    >
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={() => setMobSettingsNotice('Codes can only be cancelled on Nova PC.')}
                      className="nova-mob-btn-press px-2.5 py-1 rounded bg-[#102B40] border border-slate-700 text-slate-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => handleDisconnectAndPairAgain()}
                  className="nova-mob-btn-press px-2.5 py-1 rounded bg-[#FF806F]/15 border border-[#FF806F]/60 text-[#FF806F] cursor-pointer"
                >
                  Disconnect phone
                </button>
              </div>
              {mobSettingsNotice && (
                <div className="font-mono text-[10px] text-[#65F5C1]">{mobSettingsNotice}</div>
              )}
            </div>

<SubsystemPanel api={(path,opts={})=>{const link=loadPersistedPairing();if(!link?.pcAddress)return Promise.reject(new Error('Not paired'));return fetchT(normAddr(link.pcAddress)+path,{...opts,headers:{...(opts.headers||{}),...authH(link)}})}} />
<LifePanel api={(path,opts={})=>{const link=loadPersistedPairing();if(!link?.pcAddress)return Promise.reject(new Error('Not paired'));return fetchT(normAddr(link.pcAddress)+path,{...opts,headers:{...(opts.headers||{}),...authH(link)}})}} />
                        <div className="rounded-xl bg-[#07121F] border border-slate-800 p-3 space-y-1">
              <div className="font-mono text-[10px] uppercase text-[#A78BFA] pb-1">
                Settings · {brain.updates.currentVersion}
              </div>
              {renderMobSwitch('notificationsEnabled', 'Notifications', `${unreadAlertsCount} unread alert(s)`)}
              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800/70">
                <div className="font-mono text-[9px] text-slate-400">
                  iPhone permission: {notifyPerm}{notifyPerm==='denied' ? ' — turn on in iPhone Settings > Nova > Notifications' : ''}
                </div>
                <button type="button" className="font-mono text-[10px] text-[#65F5C1] border border-[#65F5C1]/50 rounded-lg px-2 py-1 shrink-0"
                  onClick={()=>{try{window.ReactNativeWebView?.postMessage(JSON.stringify({type:'notify-permission'}));window.ReactNativeWebView?.postMessage(JSON.stringify({type:'notify',title:'Nova test notification',body:'Notifications are working. Helper, update and training alerts will show here.',badge:unreadAlertsCount}))}catch{}}}>
                  Test notification
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800/70">
                <div>
                  <div className="text-[11px] font-medium text-white">Sound</div>
                  <div className="font-mono text-[9px] text-slate-400">
                    {brain.settings.soundWhooshEnabled ? 'Sound ON' : 'Sound OFF'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(brain.settings.soundWhooshEnabled)}
                  aria-label="Sound"
                  onClick={() =>
                    setBrain((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, soundWhooshEnabled: !prev.settings.soundWhooshEnabled },
                    }))
                  }
                  className={`nova-mob-btn-press w-10 h-5 rounded-full p-0.5 cursor-pointer shrink-0 transition-colors ${
                    brain.settings.soundWhooshEnabled ? 'bg-[#65F5C1]' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-[#07121F] transition-transform ${
                      brain.settings.soundWhooshEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
              {renderMobSwitch('voiceEnabled', 'Voice', brain.firstRun.voiceProfile)}
              {renderMobSwitch('faceAnimationEnabled', 'Face animation', prefersReducedMotion ? 'Reduced motion' : 'Active')}
              {renderMobSwitch(
                'browserPopupEnabled',
                'Browser pop-up',
                brain.updates.browsingSession?.active ? 'Open on HUD' : 'Hidden'
              )}
              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800/70">
                <div>
                  <div className="text-[11px] font-medium text-white">Activity log</div>
                  <div className="font-mono text-[9px] text-slate-400">{totalMobileTraces} real step(s)</div>
                </div>
                <button
                  type="button"
                  onClick={() => setActivityOpen((o) => !o)}
                  className="nova-mob-btn-press px-2 py-0.5 rounded bg-[#102B40] border border-slate-700 font-mono text-[9px] text-[#65F5C1] cursor-pointer"
                >
                  {activityOpen ? 'Hide' : 'Show'}
                </button>
              </div>
              {renderMobSwitch('helperInboxEnabled', 'Helper inbox', `${unreadInboxCount} unread · approval required`)}
              {renderMobSwitch('trainingEnabled', 'Training', isTrainingActive ? 'Training active' : 'Not training')}
              {renderMobSwitch(
                'memory',
                'Memory',
                `Verified: ${brain.memoryStore.verifiedCount ?? 'UNRECORDED'}`
              )}
              {renderMobSwitch('privacyEnabled', 'Privacy/permissions', brain.firstRun.ownerMode)}

              <div className="pt-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => { setBrain((prev) => ({ ...prev, updates: { ...prev.updates, checking: true, status: 'checking', lastUpdateCheckNote: 'Checking for updates\u2026' } })); otaPost('ota-check'); setMobSettingsNotice('Checking for updates\u2026'); }}
                  className="nova-mob-btn-press px-2 py-1 rounded bg-[#102B40] border border-[#A78BFA]/60 text-[#A78BFA] cursor-pointer"
                >
                  Check for updates
                </button>
                <button
                  type="button"
                  onClick={() => { otaPost('ota-rollback'); setMobSettingsNotice('Rolling back\u2026'); }}
                  className="nova-mob-btn-press px-2 py-1 rounded bg-[#FF806F]/15 border border-[#FF806F]/60 text-[#FF806F] cursor-pointer"
                >
                  Rollback
                </button>
                <button
                  type="button"
                  onClick={handleEmergencyStop}
                  className="nova-mob-btn-press px-2.5 py-1 rounded bg-[#FF3B4F] text-white font-bold uppercase cursor-pointer"
                >
                  Emergency Stop
                </button>
              </div>
              <div className="font-mono text-[9px] text-slate-400 pt-1">
                Data/export: settings saved on phone + PC · About Nova: {brain.brainIdentity.instanceName} ({brain.updates.currentVersion})
              </div>
            </div>

            <div className="rounded-xl bg-[#07121F] border border-[#A78BFA]/45 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[#A78BFA]">
                <span>HELPER DESK ◆ ● ▲ ({unreadInboxCount} UNREAD)</span>
                <span className="text-[#65F5C1]">NO AUTO-INSTALL</span>
              </div>
              <HelperDeskComposer onPost={handlePostHelper} connected={isConnectedToPc} />
              <HelperDesk inbox={brain.helperInbox || []} />
              {(brain.helperInbox || []).length === 0 && (
                <HonestEmptyState compact title="No helper reports yet" whatIsMissing="Real Muse ◆ / ChatGPT ● / Grok ▲ reports from Nova PC appear here. Nothing is invented." />
              )}
              {(brain.helperInbox || []).map((entry) => (
                <div
                  key={entry.id}
                  onClick={() => handleHelperAction('read', entry)}
                  className="rounded-lg bg-[#102B40]/80 border border-slate-800 p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <HelperSymbolBadge helper={entry.helper} />
                    <span className="font-mono text-[9px] text-slate-300">
                      v{entry.version} · {entry.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-200">{entry.whatsNew}</div>
                  <div className="text-[10px] text-slate-400">{entry.report}</div>
                  <div className="flex items-center gap-1.5 font-mono text-[10px]">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleHelperAction('approve', entry); }}
                      className="nova-mob-btn-press px-2 py-0.5 rounded bg-[#65F5C1]/20 border border-[#65F5C1] text-[#65F5C1] cursor-pointer"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleHelperAction('reject', entry); }}
                      className="nova-mob-btn-press px-2 py-0.5 rounded bg-[#FF806F]/20 border border-[#FF806F] text-[#FF806F] cursor-pointer"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleHelperAction('read', entry); }}
                      className="nova-mob-btn-press px-2 py-0.5 rounded bg-[#07121F] border border-slate-700 text-slate-200 cursor-pointer"
                    >
                      Read
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      }
    }
  };

  const needsFirstTimeConnect = !brain.phoneLink.pairedOnce;

  return (
    <div
      style={{
        fontFamily: "'Inter', system-ui, sans-serif",
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
      className="min-h-screen w-full bg-[#050d17] text-slate-100 flex items-center justify-center p-2 sm:p-4 overflow-x-hidden"
    >
      <style>{`
        @keyframes novaMobOrbBreathe {
          0%, 100% { transform: scale(1) translateY(0px); }
          50% { transform: scale(1.035) translateY(-2px); }
        }
        @keyframes novaMobAuraPulse {
          0%, 100% { opacity: 0.72; transform: scale(0.97); }
          50% { opacity: 1; transform: scale(1.06); }
        }
        @keyframes novaMobEyeBlink {
          0%, 92%, 100% { transform: scaleY(1); }
          96% { transform: scaleY(0.12); }
        }
        @keyframes novaMobMouthSpeak {
          0%, 100% { transform: scaleY(0.85); }
          50% { transform: scaleY(1.3); }
        }
        @keyframes novaMobRingSpin {
          from { transform: rotate(-22deg); }
          to { transform: rotate(338deg); }
        }
        @keyframes novaMobRingSpinRev {
          from { transform: rotate(26deg); }
          to { transform: rotate(-334deg); }
        }
        @keyframes novaMobPopupSpring {
          0% { opacity: 0; transform: translateY(16px) scale(0.94); }
          65% { opacity: 1; transform: translateY(-3px) scale(1.015); }
          100% { opacity: 1; transform: translateY(0px) scale(1); }
        }
        @keyframes novaMobTabEnter {
          0% { opacity: 0; transform: translateY(9px) scale(0.99); }
          100% { opacity: 1; transform: translateY(0px) scale(1); }
        }
        @keyframes novaMobNavBounce {
          0% { transform: translateY(0px) scale(1); }
          40% { transform: translateY(-5px) scale(1.06); }
          75% { transform: translateY(1px) scale(0.98); }
          100% { transform: translateY(0px) scale(1); }
        }
        @keyframes novaMobLockdownPulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(255, 59, 79, 0.38); }
          50% { box-shadow: 0 0 0 8px rgba(255, 59, 79, 0); }
        }
        .nova-mob-orb-breathe { animation: novaMobOrbBreathe 3.4s cubic-bezier(0.37, 0, 0.63, 1) infinite; will-change: transform; }
        .nova-mob-aura-pulse { animation: novaMobAuraPulse 3.4s cubic-bezier(0.37, 0, 0.63, 1) infinite; will-change: transform, opacity; }
        .nova-mob-eye-blink { transform-origin: 110px 102px; animation: novaMobEyeBlink 4.6s ease-in-out infinite; }
        .nova-mob-mouth-speak { transform-origin: 110px 126px; animation: novaMobMouthSpeak 0.34s ease-in-out infinite; }
        .nova-mob-ring-spin { transform-origin: 110px 110px; animation: novaMobRingSpin 7.5s linear infinite; will-change: transform; }
        .nova-mob-ring-spin-rev { transform-origin: 110px 110px; animation: novaMobRingSpinRev 9.5s linear infinite; will-change: transform; }
        .nova-mob-popup-spring { animation: novaMobPopupSpring 0.3s cubic-bezier(0.22, 1, 0.36, 1) both; will-change: transform, opacity; }
        .nova-mob-tab-enter { animation: novaMobTabEnter 0.24s cubic-bezier(0.22, 1, 0.36, 1) both; will-change: transform, opacity; }
        .nova-mob-nav-bounce { animation: novaMobNavBounce 0.3s cubic-bezier(0.22, 1, 0.36, 1); }
        .nova-mob-lockdown-pulse { animation: novaMobLockdownPulse 1.7s ease-in-out infinite; }
        .nova-mob-btn-press { transition: transform 130ms cubic-bezier(0.22, 1, 0.36, 1); }
        .nova-mob-btn-press:active { transform: scale(0.955); }
        ${
          prefersReducedMotion
            ? `.nova-mob-orb-breathe,
               .nova-mob-aura-pulse,
               .nova-mob-eye-blink,
               .nova-mob-mouth-speak,
               .nova-mob-ring-spin,
               .nova-mob-ring-spin-rev,
               .nova-mob-popup-spring,
               .nova-mob-tab-enter,
               .nova-mob-nav-bounce,
               .nova-mob-lockdown-pulse { animation: none !important; }`
            : ''
        }
      `}</style>

      <div
        style={{
          paddingLeft: 'env(safe-area-inset-left, 0px)',
          paddingRight: 'env(safe-area-inset-right, 0px)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
        className="w-full max-w-[430px] min-h-[660px] max-h-[92dvh] rounded-[2.5rem] border-2 border-[#65F5C1]/45 bg-[#07121F] shadow-2xl flex flex-col overflow-hidden relative"
      >
        <div className="pt-2.5 pb-1 flex justify-center bg-[#07121F] shrink-0">
          <div className="w-24 h-5 rounded-full bg-[#050d17] border border-slate-800 flex items-center justify-end pr-2">
            <span className="w-2 h-2 rounded-full bg-[#65F5C1]/40" />
          </div>
        </div>

        <div className="px-3.5 py-2 bg-[#102B40] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">
              {brain.firstRun.assistantName} iPhone
            </div>
            <div className="text-[10px] font-mono text-[#65F5C1] truncate">
              {formatLocalNewYork(utcClock)}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="nova-mob-btn-press px-2 py-0.5 rounded-full bg-[#07121F] border border-[#A78BFA]/60 text-[#A78BFA] font-mono text-[10px] cursor-pointer"
            >
              Alerts ({unreadAlertsCount})
            </button>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono text-[10px] border ${
                isConnectedToPc
                  ? 'bg-[#65F5C1]/15 border-[#65F5C1]/60 text-[#65F5C1]'
                  : 'bg-[#07121F] border-slate-700 text-slate-300'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isConnectedToPc ? 'bg-[#65F5C1]' : 'bg-[#FF806F]'
                }`}
              />
              {reconnectingFlag ? 'Syncing' : isConnectedToPc ? 'PC Linked' : 'PC Offline'}
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
          {needsFirstTimeConnect ? (
            <div className="rounded-2xl bg-[#102B40]/90 border border-[#65F5C1]/40 p-3.5 space-y-3">
              <div className="space-y-1">
                <div className="font-mono text-[10px] uppercase tracking-wider text-[#65F5C1]">
                  One-Time PC Pairing
                </div>
                <div className="text-sm font-bold text-white">Link iPhone to Nova PC</div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Enter only the 6-digit code from Nova PC (Settings → Pair Phone). Nova auto-finds the PC on Wi-Fi / Tailscale — address can stay blank, or paste a pairing QR link there.
                </p>
              </div>

              <form onSubmit={handleOneTimeConnectSubmit} className="space-y-2.5">
                <div>
                  <label className="block font-mono text-[10px] uppercase text-slate-300 mb-1">
                    PC Address
                  </label>
                  <input
                    type="text"
                    value={pairAddressInput}
                    onChange={(e) => setPairAddressInput(e.target.value)}
                    placeholder="Auto-find, or 192.168.1.25:8765 / paste QR link"
                    className="w-full rounded-xl bg-[#07121F] border border-[#65F5C1]/40 px-3 py-2 text-xs text-white placeholder-slate-500"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase text-slate-300 mb-1">
                    6-Digit One-Time Code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={pairCodeInput}
                    onChange={(e) => setPairCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="w-full rounded-xl bg-[#07121F] border border-[#65F5C1]/40 px-3 py-2 font-mono text-sm tracking-[0.25em] text-white placeholder-slate-500"
                  />
                </div>

                {pairNote && (
                  <div className="rounded-xl bg-[#07121F] border border-[#65F5C1]/40 p-2.5 font-mono text-[10px] text-[#65F5C1]">
                    {pairNote}
                  </div>
                )}
                {brain.phoneLink.connectionError && (
                  <div className="rounded-xl bg-[#07121F] border border-[#FF806F]/60 p-2.5 font-mono text-[10px] text-[#FF806F]">
                    {brain.phoneLink.connectionError}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleFindPc}
                  disabled={discoveringFlag}
                  className="nova-mob-btn-press w-full py-2.5 rounded-xl bg-[#102B40] border border-slate-700 text-slate-200 font-mono text-xs font-bold uppercase cursor-pointer disabled:opacity-60"
                >
                  {discoveringFlag ? 'Searching Wi-Fi…' : 'Find Nova PC'}
                </button>
                <button
                  type="button"
                  onClick={handlePastePairLink}
                  className="nova-mob-btn-press w-full py-2.5 rounded-xl bg-[#102B40] border border-slate-700 text-slate-200 font-mono text-xs font-bold uppercase cursor-pointer"
                >
                  Paste Pairing QR Link
                </button>
                <button
                  type="submit"
                  disabled={connectingFlag}
                  className="nova-mob-btn-press w-full py-2.5 rounded-xl bg-[#65F5C1] text-[#07121F] font-mono text-xs font-bold uppercase cursor-pointer disabled:opacity-60"
                >
                  {connectingFlag ? 'Finding PC / Verifying...' : 'Pair Once'}
                </button>
                {(brain.updates.pendingApplyVersion || brain.updates.availableUpdateVersion) && (
                  <button type="button" onClick={() => otaPost('ota-apply')} className="nova-mob-btn-press w-full py-2.5 rounded-xl bg-[#102B40] border border-slate-700 text-slate-200 font-mono text-xs font-bold uppercase cursor-pointer">
                    Apply Update {brain.updates.pendingApplyVersion || brain.updates.availableUpdateVersion} First
                  </button>
                )}
                <button type="button" onClick={() => otaPost('ota-check')} className="nova-mob-btn-press w-full py-2.5 rounded-xl bg-[#102B40] border border-slate-700 text-slate-200 font-mono text-xs font-bold uppercase cursor-pointer">
                  Check For Update ({brain.updates.currentVersion})
                </button>
                {brain.updates.lastUpdateCheckNote && (
                  <div className="rounded-xl bg-[#07121F] border border-[#65F5C1]/40 p-2.5 font-mono text-[10px] text-[#65F5C1]">{brain.updates.lastUpdateCheckNote}</div>
                )}
              </form>
            </div>
          ) : (
            <NovaTabErrorBoundary resetKey={activeTab}>{renderConnectedBody()}</NovaTabErrorBoundary>
          )}
        </div>

        <div
          style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom, 0px))' }}
          className={`px-2 pt-2 bg-[#07121F] border-t border-slate-800 grid ${
            isTrainingActive ? 'grid-cols-5' : 'grid-cols-4'
          } gap-1.5 font-mono text-[10px] shrink-0`}
        >
          {[
            { id: 'home', label: 'HUD' },
            { id: 'town', label: 'World' },
            { id: 'agents', label: 'Agents' },
            { id: 'tools', label: 'Tools' },
            ...(isTrainingActive ? [{ id: 'pipeline', label: 'Train' }] : []),
            { id: 'settings', label: 'More' },
          ].map((tab) => {
            const active = activeTab === tab.id;
            const bouncing = bouncingTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`nova-mob-btn-press w-full min-w-0 px-1 py-1.5 rounded-lg text-center border cursor-pointer truncate transition-transform duration-150 ${
                  bouncing ? 'nova-mob-nav-bounce' : ''
                } ${
                  active
                    ? 'bg-[#65F5C1]/20 border-[#65F5C1] text-[#65F5C1] font-semibold -translate-y-0.5'
                    : 'bg-[#102B40]/60 border-transparent text-slate-300'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}