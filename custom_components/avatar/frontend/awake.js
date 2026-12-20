// Viele Lautsprecher (Bluetooth, USB, Fernseher) schlafen bei Stille ein und verschlucken dann den ersten Ton.
// Ein unhörbar leises Rauschen hält sie wach, solange der Avatar zu sehen ist.
let C,src,since=0,users=0,tm;
export function wake(hold=true){if(hold)users++;clearTimeout(tm);try{C??=new(window.AudioContext||window.webkitAudioContext)();if(C.state=='suspended')C.resume().catch(()=>{});if(!src){const n=C.sampleRate*2,b=C.createBuffer(1,n,C.sampleRate),d=b.getChannelData(0);for(let i=0;i<n;i++)d[i]=(Math.random()-.5)*.0004;src=C.createBufferSource();src.buffer=b;src.loop=true;src.connect(C.destination);src.start();since=performance.now()}}catch{}}
export function rest(){users=Math.max(0,users-1);clearTimeout(tm);tm=setTimeout(()=>{if(users)return;try{src?.stop()}catch{}src=null;C?.suspend().catch(()=>{})},1500)}
// wartet, bis der Lautsprecher lange genug läuft
export const ready=(ms=450)=>new Promise(r=>setTimeout(r,src?Math.max(0,ms-(performance.now()-since)):0));
