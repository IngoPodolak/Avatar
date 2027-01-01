// Avatar ohne Dashboard: eigene Seite für die PC-App und den Fernseher. Die App darum herum heißt hier „host“.
const BASE=new URL('./',import.meta.url).href,VERSION=BASE.split('/').at(-2);
const host=window.AvatarHost,json=x=>typeof x=='string'?JSON.parse(x||'{}'):x||{};
const tell=s=>host?.state?.(JSON.stringify(s));

// ---- Symbole: gleiche Dateien wie das HA-Frontend
let meta;const parts={};
async function path(name){meta??=fetch('/static/mdi/iconMetadata.json').then(r=>r.json());const p=(await meta).parts;let f=p[0];for(const x of p)if(!x.start||name>=x.start)f=x;parts[f.file]??=fetch(`/static/mdi/${f.file}.json`).then(r=>r.json());return(await parts[f.file])[name]}
class Icon extends HTMLElement{
 static observedAttributes=['icon'];
 get icon(){return this.i}set icon(v){if(v==this.i)return;this.i=v;this.draw()}
 attributeChangedCallback(_,__,v){this.icon=v}connectedCallback(){this.draw()}
 async draw(){this.style.cssText='display:inline-flex;width:var(--mdc-icon-size,24px);height:var(--mdc-icon-size,24px);pointer-events:none';const i=this.i,[set,n]=(i||'').split(':');if(set!='mdi'||!this.isConnected)return;const d=await path(n).catch(()=>'');if(i==this.i)this.innerHTML=d?`<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor"><path d="${d}"/></svg>`:''}
}
customElements.get('ha-icon')||customElements.define('ha-icon',Icon);

// ---- Verbindung zu Home Assistant, so weit der Avatar sie braucht
class Link{
 constructor(on){this.on=on;this.n=0;this.calls=new Map;this.subs=new Map;this.states={};this.seen=new Set;this.names={};this.wait=1}
 async open(){clearTimeout(this.tm);let token;try{token=await host.token()}catch(e){}if(!token){this.on.down('auth');return this.again()}
  const s=this.socket=new WebSocket(location.origin.replace(/^http/,'ws')+'/api/websocket');
  s.onmessage=e=>{if(s!=this.socket)return;const all=JSON.parse(e.data);for(const m of Array.isArray(all)?all:[all])this.take(m,token)};
  s.onclose=()=>{if(s!=this.socket)return;this.up=false;for(const c of this.calls.values())c[1]({code:'lost',message:'Verbindung unterbrochen'});this.calls.clear();this.subs.clear();this.seen.clear();this.on.down(this.bad?'auth':'offline');this.again()}}
 again(){clearTimeout(this.tm);this.tm=setTimeout(()=>this.open(),this.wait*1000);this.wait=Math.min(30,this.wait*2)}
 now(){if(!this.up){this.wait=1;this.open()}}
 take(m,token){if(m.type=='auth_required')return this.socket.send(JSON.stringify({type:'auth',access_token:token}));if(m.type=='auth_invalid'){this.bad=true;return}
  if(m.type=='auth_ok'){this.bad=false;this.up=true;this.wait=1;return this.on.up(m)}
  if(m.type=='result'){const c=this.calls.get(m.id);this.calls.delete(m.id);c&&(m.success?c[0](m.result):c[1](m.error))}else if(m.type=='event')this.subs.get(m.id)?.(m.event)}
 call(msg,cb){if(!this.up)return Promise.reject({code:'lost',message:'Keine Verbindung'});const id=++this.n;if(cb)this.subs.set(id,cb);return new Promise((a,b)=>{this.calls.set(id,[a,b]);this.socket.send(JSON.stringify({...msg,id}))}).then(r=>cb?()=>{this.subs.delete(id);return this.call({type:'unsubscribe_events',subscription:id}).catch(()=>{})}:r).catch(e=>{this.subs.delete(id);throw e})}
 // nur die Geräte beobachten, um die es gerade geht
 async watch(ids){ids=[...new Set(ids||[])].filter(i=>i&&!this.seen.has(i));if(!ids.length)return;ids.forEach(i=>this.seen.add(i));await Promise.race([new Promise((ok,no)=>this.call({type:'subscribe_entities',entity_ids:ids},e=>{const S={...this.states};for(const[i,s]of Object.entries(e.a||{}))S[i]={entity_id:i,state:s.s,attributes:s.a||{}};for(const[i,c]of Object.entries(e.c||{})){const o=S[i];if(!o)continue;const a={...o.attributes,...c['+']?.a};for(const k of c['-']?.a||[])delete a[k];S[i]={...o,state:c['+']?.s??o.state,attributes:a}}for(const i of e.r||[])delete S[i];this.states=S;this.on.states();ok()}).catch(no)),new Promise(r=>setTimeout(r,2500))]).catch(()=>{})}
 async words(lang){const r=await this.call({type:'frontend/get_translations',language:lang,category:'entity_component',integration:['light','switch','fan','cover','climate','lock','media_player','vacuum','sensor','binary_sensor','input_boolean','humidifier']}).catch(()=>({}));this.names=r.resources||{}}
 say(s){const[d]=s.entity_id.split('.'),k=c=>this.names[`component.${d}.entity_component.${c}.state.${s.state}`];return(s.attributes.device_class&&k(s.attributes.device_class))||k('_')||s.state+(s.attributes.unit_of_measurement?' '+s.attributes.unit_of_measurement:'')}
 hass(conf){const lang=conf?.language||navigator.language||'de';return{states:this.states,language:lang,locale:{language:lang},themes:{darkMode:true},config:conf,connection:this.face,callWS:m=>this.ask(m),callService:(domain,service,data)=>this.call({type:'call_service',domain,service,service_data:data}),formatEntityState:s=>this.say(s)}}
 async ask(m){const r=await this.call(m);if(m.type=='avatar/ask')await this.watch(r.devices);return r}
 get face(){const L=this;return{get socket(){return L.socket},subscribeMessage:(cb,m)=>L.call(m,m.type!='avatar/live'?cb:e=>e.type=='turn'&&e.devices?.length?L.watch(e.devices).then(()=>cb(e)):cb(e))}}
}

// ---- Seite
let cfg={},ind,conf,ha,busy=Promise.resolve(),away;
const link=new Link({
 async up(){tell({link:'up'});try{ha=await link.call({type:'get_config'})}catch{}link.words((ha?.language||'de').split('-')[0]).then(paint);mics();link.call({type:'assist_pipeline/pipeline/list'}).then(r=>tell({preferred:r.preferred_pipeline,pipelines:r.pipelines.map(p=>[p.id,p.name,p.wake_word_id||''])})).catch(()=>{});if(cfg.relay)return;
  // Nach einem Neustart antwortet Home Assistant schon, bevor der Avatar geladen ist: dann weiter fragen
  const s=link.socket;for(let bad=false;link.up&&s==link.socket;)try{await link.call({type:'avatar/subscribe',display:cfg.display||'desktop',bell:cfg.bell||'',...(cfg.wake?{wake:true}:{})},take);if(bad)tell({link:'up'});return}catch(e){if(e.code=='lost')return;bad=true;tell({link:e.code=='unknown_command'?'missing':'error',message:e.message});await new Promise(r=>setTimeout(r,5000))}},
 down(why){tell({link:why})},states:()=>paint()});
const paint=()=>{if(ind)ind.hass=link.hass(ha)};
const rooms=c=>[...new Set((c?.rules||[]).map(r=>r.when?.entity).filter(Boolean))];

async function indoor(){if(ind)return ind;const{Indoor,LAYOUTS}=await import(BASE+'indoor.js'),de=(ha?.language||'de').startsWith('de');tell({layouts:Object.entries(LAYOUTS).map(([k,v])=>[k,v[de?0:1]])});if(ind)return ind;
 const ev=(event,x)=>link.call({type:'avatar/event',display:cfg.display||'desktop',event,...x});
 ind=new Indoor(document.getElementById('a'),{display:cfg.display||'desktop',device:cfg.device||'desktop',config:options(),
  onEvent:(t,x)=>ev(t,{scene:x.scene||''}).catch(()=>{}),onButton:(b,s)=>ev('button',{scene:s?.id||'',button:b.id}).catch(()=>({})),
  follow:s=>link.call({type:'avatar/scene',scene:s,avatar:away||'',bell:cfg.bell||''}).then(show).catch(()=>ind.close()),
  ...(host?.listen&&cfg.ears=='google'?{hear:()=>new Promise(r=>{heard=r;host.listen()}),unhear:()=>{heard=null;host.unlisten?.()}}:{})});
 paint();if(conf)ind.config=conf;new MutationObserver(report).observe(ind.w,{attributes:true,attributeFilter:['class','data-l','data-st','style']});new ResizeObserver(report).observe(ind.pn);return ind}
let heard;
// Mikrofon der Fernbedienung: die App liefert Stücke mit 16 kHz
let pcm=new Set;
window.avatarPcm=b=>{const s=atob(b),a=new Int16Array(s.length>>1);let e=0;for(let i=0;i<a.length;i++){let v=s.charCodeAt(2*i)|s.charCodeAt(2*i+1)<<8;if(v>32767)v-=65536;a[i]=v;e+=v*v}const l=Math.sqrt(e/a.length)/32768;for(const f of pcm)f({a,l})};
function remoteMic(){window.avatarMic=host?.micStart&&cfg.ears!='google'?{async start(f){const first=!pcm.size;pcm.add(f);if(first){const no=host.micStart();if(no){pcm.delete(f);throw{say:no}}}},stop(f){pcm.delete(f);if(!pcm.size)host.micStop()}}:null}
// Mikrofone für die Einstellungen der App; die Auswahl gilt nur für diese Seite
async function mics(){if(!host?.hit)return;const M=await import(BASE+'mic.js');if(cfg.mic!=null)M.setMic(cfg.mic);tell({mics:await M.listMics().catch(()=>[])})}
const options=()=>({hold:8,blur:false,look:'dark',...cfg});

const inTalk=i=>!!(i?.open_&&i.ctx.kind=='talk'&&(i.live||i.w.dataset.st!='idle'));
// Der App melden, was zu sehen ist: danach richtet sie Fenster, Mausklicks und Ton
let last='',rt,r2;
function report(){clearTimeout(rt);rt=setTimeout(measure,16);clearTimeout(r2);r2=setTimeout(measure,600)}
function measure(){{if(!ind)return;const w=ind.w,open=!!ind.open_,st=open?w.dataset.st:'idle',full=open&&w.classList.contains('dm'),rects=[];
 // Die Knöpfe stehen in manchen Ansichten neben oder unter ihrem Feld
 if(open&&!full)for(const e of[ind.fig,ind.pn,...ind.pn.children]){const r=e.getBoundingClientRect(),m=40,p=ind.pn.getBoundingClientRect();if(r.width&&r.height&&(e.parentNode!=ind.pn||r.top<p.top-1||r.left<p.left-1||r.right>p.right+1||r.bottom>p.bottom+1))rects.push([Math.floor(r.x-m),Math.floor(r.y-m),Math.ceil(r.width+2*m),Math.ceil(r.height+2*m)])}
 const s=JSON.stringify({open,state:st,full,rects,keys:open&&!ind.mir&&(ind.ctx.kind=='talk'||!!ind.chips.children.length),talk:inTalk(ind)});if(s!=last){last=s;host?.state?.(s)}
 // Unter Linux schneidet die App das Fenster nach diesen Maßen zu: auch nach langsamen Übergängen muss es passen
 if(open&&cfg.device=='desktop'){clearTimeout(r2);r2=setTimeout(measure,700)}}}
addEventListener('mousemove',e=>{if(!host?.hit)return;const t=ind?.open_&&ind.root.elementFromPoint(e.clientX,e.clientY);const on=!!t&&t!=ind.host;if(on!=hit)host.hit(hit=on)},{passive:true});
let hit=false;

// Vorab geladen hat das Fenster noch keine Größe
async function sized(){for(let n=0;innerWidth<50&&n<40;n++)await new Promise(r=>setTimeout(r,30))}
async function show(m){const i=await indoor();away=m.avatar.id;await link.watch([...(m.scene.entities||[]),...rooms(conf)]);await host?.wake?.();await sized();paint();i.show(m);report()}
// Gespräch eines Sprachsatelliten im selben Raum
async function mirror(m){if(m.type!='open')return ind?.mirror(m);const i=await indoor();await host?.wake?.();await sized();paint();if(conf)await link.watch(rooms(conf));if(!i.av)i.av=m.avatar;i.mirror(m);report()}
function take(m){busy=busy.then(async()=>{
 if(m.type=='config'){if(m.version!=VERSION){if(!ind?.open_)return location.reload();fresh=true}conf=m;link.watch(rooms(m));if(ind)ind.config=m;else await indoor();tell({avatar:m.avatar?.id,avatars:(m.avatars||[]).map(a=>[a.id,typeof a.name=='object'?a.name.de||a.name.en:a.name])});face(m)}
 else if(m.type=='mirror')await mirror(m.event);else if(m.type=='hide')ind?.close();else if(m.type=='show'&&!cfg.quiet)await show(m)}).catch(e=>{console.error('Avatar',e);tell({error:String(e?.message||e)})})}
let fresh;
// Kopf des Avatars als Bild, z. B. für das Symbol in der Taskleiste
async function face(m){if(!host?.face)return;const a=m.avatars?.find(a=>a.id==cfg.avatar)||m.avatar,{portrait}=await import(BASE+'indoor.js');portrait(a).then(async u=>{const i=new Image;i.src=u;await i.decode();const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');g.drawImage(i,0,0,128,128);host.face(c.toDataURL('image/png'))}).catch(()=>{})}

// ---- Befehle der App
const key={// Fernbedienung
 list(){return[...ind.root.querySelectorAll('.pn>.ctl .m,.pn>.ctl .x .ib,.chip,.in button')].filter(e=>e.offsetParent&&getComputedStyle(e).visibility!='hidden')},
 press(k){const L=this.list(),a=ind.root.activeElement,i=L.indexOf(a);if(k=='back')return ind.close();if(k=='ok'){if(i>=0)return a.click();return L.length&&ind.ctx.kind=='talk'?ind.mic():ind.close()}if(!L.length)return;const d=k=='left'||k=='up'?-1:1;(L[i<0?0:(i+d+L.length)%L.length]).focus();ind.touch()}};
async function command(c,x){if(c=='config'){const was=cfg.ears;cfg={...cfg,...json(x)};remoteMic();if(ind&&was!=cfg.ears&&!ind.open_)return location.reload();mics();if(ind){Object.assign(ind.cfg,options());ind.stage.o.volume=(cfg.volume??100)/100;paint();if(conf)face(conf)}return}
 if(c=='ask'&&link.up)return(await indoor()).ask(x,false);if(c=='net')return link.now();if(c=='message')return take(json(x));if(c=='close')return ind?.close();if(c=='key')return ind?.open_&&key.press(x);if(c=='heard'){const f=heard;heard=null;return f?.(json(x))}
 if(!link.up){link.now();tell({refused:link.bad?'auth':'offline'});return}
 for(let n=0;!conf&&n<40;n++)await new Promise(r=>setTimeout(r,100));
 const i=await indoor();if(c=='toggle'&&i.open_&&i.ctx.kind=='talk')return i.close();if(c=='wake'){if(inTalk(i))return;/* Hat ein anderes Gerät die Person besser gehört, antwortet dieses */const v=json(x).level;if(v!=null){const r=await Promise.race([link.call({type:'avatar/wake',display:cfg.display||'desktop',level:v}).catch(()=>null),new Promise(r=>setTimeout(r,1500))]);if(r?.answer===false)return}}if(c=='test')return link.call({type:'call_service',domain:'avatar',service:'show',service_data:{display:cfg.display,message:x||'Guten Tag. Ich bin jetzt auch hier für Sie da.',mood:'f',gesture:'invite'}});await host?.wake?.();await sized();if(conf)await link.watch(rooms(conf));c=='type'?i.type():i.start();report();probe(i)}
// Fehlersuche: beim ersten Öffnen kurz Lage der Figur und Bildrate ins Protokoll (Fernseher meldet es an Home Assistant)
let probed=0;function probe(i){if(probed++)return;let n=0,fr=0;const cnt=()=>{fr++;if(n<=24)requestAnimationFrame(cnt)};requestAnimationFrame(cnt);const iv=setInterval(()=>{const e=i.stage?.en,f=v=>(+v||0).toFixed(2);console.log('[avatar] probe',n,'fps',fr*2,'root',f(e?.root?.rotation?.y),'rot',(e?.rot||[]).map(f).join('/'),'cam',(e?.cam?.position?.toArray?.()||[]).map(v=>(+v).toFixed(1)).join('/'),'scat',f(e?.U?.scat?.value));fr=0;if(++n>24)clearInterval(iv)},500)}
window.avatarCommand=(c,x)=>command(c,x).catch(e=>{console.error('Avatar',e);tell({error:String(e?.message||e)})});
setInterval(()=>{if(fresh&&!ind?.open_)location.reload()},5000);
if(!host)document.getElementById('a').innerHTML='<p style="font:18px system-ui;padding:40px;color:#888">Diese Seite wird von der Avatar-App für PC und Fernseher genutzt.<br>This page is used by the Avatar app for desktop and TV.</p>';
else{cfg=json(await host.config());remoteMic();await link.open();tell({ready:true})}
