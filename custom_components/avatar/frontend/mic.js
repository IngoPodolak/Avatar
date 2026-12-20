// Gemeinsamer Zugriff auf das Mikrofon: merkt sich pro Gerät die Auswahl.
const KEY='avatar_mic';
export const micId=()=>{try{return localStorage.getItem(KEY)||''}catch{return''}};
export const setMic=id=>{try{id?localStorage.setItem(KEY,id):localStorage.removeItem(KEY)}catch{}};
export async function openMic(){const md=navigator.mediaDevices,a={echoCancellation:true,noiseSuppression:true,autoGainControl:true},id=micId();if(id)try{return await md.getUserMedia({audio:{...a,deviceId:{exact:id}}})}catch(e){if(e.name=='NotAllowedError')throw e}return md.getUserMedia({audio:a})}
// Am Fernseher nimmt die App selbst auf (Mikrofon der Fernbedienung): window.avatarMic liefert 16 kHz
export const ownMic=()=>window.avatarMic||null;
export const micName=s=>s?.getAudioTracks()[0]?.label||'';
export const micMuted=s=>{const t=s?.getAudioTracks()[0];return!t||t.muted||t.readyState!='live'};
export async function listMics(){const l=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind=='audioinput'&&d.deviceId&&!['default','communications'].includes(d.deviceId));return l.map((d,i)=>[d.deviceId,d.label||`Mikrofon ${i+1}`])}
// Pegel 0…1 für die Anzeige
export const gauge=v=>Math.min(1,Math.sqrt(Math.max(0,v-.0008))*2.6);
