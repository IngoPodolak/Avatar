// Spracherkennung über die Assist-Pipeline von Home Assistant.
const BASE=new URL('./',import.meta.url).href,Q=new URL(import.meta.url).search;
const{openMic,ownMic}=await import(BASE+'mic.js'+Q);
export const canListen=()=>!!window.avatarMic||!!(window.isSecureContext&&navigator.mediaDevices?.getUserMedia&&window.AudioWorkletNode);
export class Listener{
 constructor(hass,pipeline,on){this.h=hass;this.p=pipeline;this.on=on}
 async start(){const own=ownMic();if(own){let wait=[];await own.start(this.own=({a,l})=>{if(this.done)return;this.on.level?.(l);if(this.id==null){wait.push(a);if(wait.length>160)wait.shift();return}for(const x of wait)this.send(x);wait=[];this.send(a)});if(this.off)return this.mic();return this.begin(16000)}this.st=await openMic();if(this.off)return this.mic();
  const C=this.ac=new(window.AudioContext||window.webkitAudioContext)();await C.audioWorklet.addModule(BASE+'mic-worklet.js'+Q);if(this.off)return this.mic();if(C.state=='suspended')await C.resume();const src=C.createMediaStreamSource(this.st),n=this.node=new AudioWorkletNode(C,'avatar-mic'),z=C.createGain();z.gain.value=0;src.connect(n).connect(z).connect(C.destination);let wait=[];
  n.port.onmessage=({data})=>{if(this.done)return;this.on.level?.(data.l);if(this.id==null){wait.push(data.a);if(wait.length>200)wait.shift();return}for(const a of wait)this.send(a);wait=[];this.send(data.a)};
  await this.begin(C.sampleRate)}
 async begin(rate){this.unsub=await this.h.connection.subscribeMessage(e=>this.event(e),{type:'assist_pipeline/run',start_stage:'stt',end_stage:'stt',input:{sample_rate:rate},...(this.p?{pipeline:this.p}:{})});if(this.off)this.stop()}
 send(a){const s=this.h.connection.socket;if(s?.readyState!=1)return;const u=new Uint8Array(1+a.byteLength);u[0]=this.id;u.set(new Uint8Array(a.buffer,a.byteOffset,a.byteLength),1);s.send(u)}
 event(e){const d=e.data||{};if(e.type=='run-start'){this.id=d.runner_data?.stt_binary_handler_id;if(this.fin)this.finish()}else if(e.type=='stt-vad-start')this.on.hear?.();else if(e.type=='stt-vad-end')this.mic();else if(e.type=='stt-end'){this.mic();this.got=1;this.on.text(d.stt_output?.text?.trim()||'')}else if(e.type=='error'){this.mic();if(!this.got){this.got=1;this.on.error(d.code||'',d.message||'')}}else if(e.type=='run-end')this.end()}
 // Sprechpause von Hand beenden
 finish(){if(this.id==null){this.fin=1;return}if(this.done)return;this.mic();this.send(new Int16Array(0))}
 mic(){this.done=true;if(this.own){ownMic()?.stop(this.own);this.own=null}this.st?.getTracks().forEach(t=>t.stop());this.st=null;this.node&&(this.node.port.onmessage=null);this.ac?.close().catch(()=>{});this.ac=null}
 end(){const u=this.unsub;this.unsub=null;u&&Promise.resolve(u()).catch(()=>{})}
 stop(){this.off=1;this.got=1;this.mic();this.end()}
}
