// Kostüme und Requisiten. Jede Funktion liefert Teile [Geometrie, Farbe, Materialoptionen].
import * as T from './vendor/three.js';
const V=T.Vector3,M4=T.Matrix4;
const at=(g,x=0,y=0,z=0,rx=0,ry=0,rz=0,s=1)=>g.applyMatrix4(new M4().compose(new V(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz)),new V().setScalar(1).multiply(Array.isArray(s)?new V(...s):new V(s,s,s))));
const lathe=(p,n=48)=>new T.LatheGeometry(p.map(a=>new T.Vector2(...a)),n);
const tube=(p,r,n=40,cl=false)=>new T.TubeGeometry(new T.CatmullRomCurve3(p.map(a=>new V(...a)),cl),n,r,12,cl);
const bump=(g,f,seg)=>{const p=g.attributes.position,v=new V;for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);f(v);p.setXYZ(i,v.x,v.y,v.z)}g.computeVertexNormals();return g};
const tex=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t};
const fur=g=>bump(g,v=>{const n=Math.sin(v.x*9.1+v.y*7.7)*Math.sin(v.z*8.3+v.x*5.1)*Math.sin(v.y*9.7-v.z*4.2);v.multiplyScalar(1+n*.018)});
const C=[9.5,11.6]; // Kopfumfang am Hutrand (Halbachsen)
const HY=173.6,HZ=1.6,TILT=-.13; // Sitz des Hutes
const hat=(g,dy=0)=>at(at(g,0,dy,0),0,HY,HZ,TILT);
const oval=g=>at(g,0,0,0,0,0,0,[C[0]/10,1,C[1]/10]);
const CL={roughness:.92},MET={roughness:.3,metalness:1},GL={roughness:.05,transparent:true,opacity:.17,envMapIntensity:.35};
const steam=(x,y,z)=>[null,[x,y,z],{steam:1}];

export const HATS={
 santa(){const g=new T.CylinderGeometry(1,1,1,48,40,true);const cone=bump(g,v=>{const t=v.y+.5,a=Math.atan2(v.z,v.x),r=10.1*Math.pow(Math.max(0,1-t),.72)+.9*t+.35*Math.sin(a*5+t*9)*t*(1-t)*4;const b=Math.max(0,t-.28)/.72,bx=13.5*b*b,by=t*18-9*b*b*b;v.set(Math.cos(a)*r*(C[0]/10)*(1-b*.25)+bx,by,Math.sin(a)*r*(C[1]/10)-b*3)});
  return[[hat(cone,.6),'#a50f1b',{...CL,side:2}],[hat(oval(fur(at(new T.TorusGeometry(10.3,1.75,16,90),0,0,0,Math.PI/2)))),'#f2efe8',CL],[hat(fur(new T.IcosahedronGeometry(2.5,5).translate(13.8,8.2,-3))),'#f2efe8',CL]]},
 cap(){return[[hat(oval(lathe([[0,8.6],[6,8.4],[10.6,7],[11.8,5],[10.6,3.2],[10.2,0]]))),'#1d2b45',CL],[hat(oval(lathe([[10.35,-.6],[10.45,3.1],[10.3,3.2]]))),'#c8321f',CL],
  [(()=>{const g=new T.PlaneGeometry(1,1,40,8);return hat(bump(g,v=>{const a=(v.x)*1.75,t=v.y+.5,r=10.2+t*7*Math.cos(a*.8);v.set(Math.sin(a)*r*.95,-.2-t*2.6+Math.abs(Math.sin(a))*-.4,Math.cos(a)*r*1.13)}))})(),'#0c0d10',{roughness:.2,side:2}],
  [hat(at(new T.BoxGeometry(3.6,2.5,.4),0,4.6,12.6,-.2)),'#d9a441',MET]]},
 beanie(){const g=new T.CylinderGeometry(1,1,1,96,24,true);const b=bump(g,v=>{const t=v.y+.5,a=Math.atan2(v.z,v.x),r=10.5*Math.sqrt(Math.max(.002,1-Math.pow(t*.985,2.6)))+.28*Math.cos(a*36);v.set(Math.cos(a)*r*C[0]/10,t*12.5-1,Math.sin(a)*r*C[1]/10)});
  const c=new T.CylinderGeometry(1,1,1,96,6,true);const k=bump(c,v=>{const t=v.y+.5,a=Math.atan2(v.z,v.x),r=11.2+.35*Math.cos(a*36)+Math.sin(t*3.14)*.6;v.set(Math.cos(a)*r*C[0]/10,t*4.6-2.2,Math.sin(a)*r*C[1]/10)});
  return[[hat(b),'#2d4a5e',{...CL,side:2}],[hat(k),'#3f6179',{...CL,side:2}],[hat(fur(new T.IcosahedronGeometry(2.9,5).translate(0,13.4,0))),'#d8dcdc',CL]]},
 chef(){const g=new T.CylinderGeometry(1,1,1,120,26,true);const p=bump(g,v=>{const t=v.y+.5,a=Math.atan2(v.z,v.x),r=10.1+Math.sin(Math.min(1,t*1.15)*2.3)*3.4+.42*Math.cos(a*22)*(.4+t)-Math.pow(t,9)*9;v.set(Math.cos(a)*r*.97,4.5+t*13-Math.pow(t,9)*1.2,Math.sin(a)*r*1.08)});
  return[[hat(p),'#f4f2ec',{...CL,side:2}],[hat(oval(lathe([[10.2,-.8],[10.4,5.2],[9.8,5.4]]))),'#fbfaf6',{...CL,side:2}],[hat(at(new T.CircleGeometry(4.2,40),0,16.1,0,-Math.PI/2)),'#f4f2ec',CL]]},
 party(){const t=tex(256,256,(x,w,h)=>{x.fillStyle='#15161a';x.fillRect(0,0,w,h);x.strokeStyle='#d8aa48';x.lineWidth=17;for(let i=-4;i<8;i++){x.beginPath();x.moveTo(i*64,h);x.lineTo(i*64+128,0);x.stroke()}});const a=g=>at(g,2.2,181.2,3,-.06,0,-.17);
  return[[a(new T.ConeGeometry(4.6,11.5,48,1,true).translate(0,4.6,0)),'#ffffff',{roughness:.5,map:t,side:2,pc:'#d8aa48'}],[a(fur(new T.IcosahedronGeometry(1.5,4).translate(0,10.6,0))),'#d8aa48',CL]]},
 shades(){const l=s=>{const h=new T.Shape();h.moveTo(-2.9,1.5);h.lineTo(2.9,1.7);h.quadraticCurveTo(3.2,-.6,1.9,-1.9);h.quadraticCurveTo(0,-2.5,-1.9,-1.9);h.quadraticCurveTo(-3.1,-.8,-2.9,1.5);return at(new T.ExtrudeGeometry(h,{depth:.35,bevelEnabled:true,bevelSize:.22,bevelThickness:.16,bevelSegments:3}),s*3.55,168.6,12.9,-.06,s*.16,0,[s,1,1])};
  return[[l(1),'#070708',{roughness:.3,side:2,envMapIntensity:.25}],[l(-1),'#070708',{roughness:.3,side:2,envMapIntensity:.25}],[tube([[-1.2,169.6,13.5],[0,170,13.8],[1.2,169.6,13.5]],.3),'#070708',{roughness:.2}],[tube([[6.6,169.6,12],[8.6,169.4,7],[9.3,168.4,1]],.3),'#070708',{roughness:.2}],[tube([[-6.6,169.6,12],[-8.6,169.4,7],[-9.3,168.4,1]],.3),'#070708',{roughness:.2}]]}
};
// am Körper (Weltkoordinaten der Grundhaltung)
export const WEAR={
 scarf(){const r=(k,y,tl,R)=>{const p=[];for(let i=0;i<24;i++){const a=i/24*6.283;p.push([Math.cos(a)*(9.6+R),y+Math.sin(a)*-tl+Math.sin(a*3+k)*.3,-.6+Math.sin(a)*(9.2+R)])}return bump(tube(p,2.1,120,true),v=>{const a=Math.atan2(v.z,v.x);v.y+=Math.sin(a*70)*.07})};
  const end=at(bump(new T.BoxGeometry(6.2,22,1.6,6,40,2),v=>{v.x+=Math.sin(v.y*.3)*.4;v.z+=Math.cos(v.y*2.2)*.12}),-5,137.5,13.4,-.06,-.15,.07);
  return[[r(0,149.6,2.6,.6),'#8f1d22',CL],[r(2,152.4,2.2,-.2),'#a3262b',CL],[end,'#8f1d22',CL]]},
 cape(){const s=(y0,y1,r0,r1,a1,f)=>bump(new T.PlaneGeometry(1,1,70,16),v=>{const a=v.x*2*a1,t=v.y+.5,e=Math.abs(a)/a1;const r=r0+(r1-r0)*t;v.set(Math.sin(a)*r,y0+(y1-y0)*t*f(e),-1.2-Math.cos(a)*r*.82)});
  const collar=(k)=>s(147.5,169,10.2+k,16.6+k,2.35,e=>1-.42*Math.pow(e,3));const dr=s(148.5,100,10.8,27,1.75,()=>1);
  return[[collar(0),'#7c0a14',{roughness:.45,side:2}],[collar(.35),'#0b0b0d',{roughness:.6,side:2}],[dr,'#0b0b0d',{roughness:.7,side:2}],[tube([[-9,147.6,7],[-4,141.5,12.6],[0,138.6,14.2],[4,141.5,12.6],[9,147.6,7]],.35),'#b98a36',MET],[at(lathe([[0,.6],[1.6,.5],[2.3,0],[0,-.1]]),0,137.2,14.4,Math.PI/2),'#b98a36',MET]]},
 apron(front){const nx=28,ny=36,g=new T.PlaneGeometry(1,1,nx,ny),Z=[];const w=y=>y>127?8.2+Math.pow((141-y)/14,2)*6.5:14.7;for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){const y=141-j*(43/ny),x=(i/nx*2-1)*w(y);Z.push([x,y,front(x,y)])}
  const id=(i,j)=>Math.min(ny,Math.max(0,j))*(nx+1)+Math.min(nx,Math.max(0,i));let z=Z.map(a=>a[2]);for(let k=0;k<3;k++)z=z.map((_,q)=>{const i=q%(nx+1),j=q/(nx+1)|0;let m=0,s=0;for(let a=-1;a<2;a++)for(let b=-1;b<2;b++){const v=z[id(i+a,j+b)];m=Math.max(m,v);s+=v/9}return k?s:m});
  const p=g.attributes.position;Z.forEach((a,q)=>p.setXYZ(q,a[0],a[1],z[q]+.9));g.computeVertexNormals();
  const t=tex(512,768,(x,W,H)=>{x.fillStyle='#24292b';x.fillRect(0,0,W,H);x.fillStyle='#c9bfa8';for(let i=0;i<16;i++)x.fillRect(i*33+8,0,2,H);x.strokeStyle='#9a5a2c';x.lineWidth=12;x.strokeRect(6,6,W-12,H+20);x.strokeRect(120,420,272,220);x.fillStyle='#24292b';x.fillRect(150,120,212,92);x.fillStyle='#eadfc6';x.font='600 46px Georgia,serif';x.textAlign='center';x.fillText('Grillchef',256,180)});
  return[[g,'#ffffff',{roughness:.9,map:t,side:2,pc:'#8f9a94'}],[tube([[-7.6,140.6,z[2]+1],[-8.6,147,7.5],[-9.2,151.5,1]],.75),'#7a4320',{roughness:.7}],[tube([[7.6,140.6,z[nx-2]+1],[8.6,147,7.5],[9.2,151.5,1]],.75),'#7a4320',{roughness:.7}]]}
};
// in der Hand oder vor dem Körper; Ursprung = Griffpunkt, y nach oben
const candle=(x,z)=>[[at(new T.CylinderGeometry(.32,.32,4,12),x,9.4,z),'#f3ead6',{roughness:.4}],[at(new T.SphereGeometry(.5,12,12),x,12.5,z,0,0,0,[1,2,1]),'#ffcf6a',{emissive:'#ffae3c',emissiveIntensity:3.5}]];
const tray=()=>[[lathe([[0,0],[12.6,0],[13.8,1],[14.1,.95],[12.9,-.4],[0,-.5]],64),'#cfd3d6',MET]];
export const PROPS={
 parcel(){const t=tex(256,256,(x,w,h)=>{x.fillStyle='#b5834d';x.fillRect(0,0,w,h);for(let i=0;i<900;i++){x.fillStyle=`rgba(80,45,15,${Math.random()*.10})`;x.fillRect(Math.random()*w,Math.random()*h,18,1)}x.fillStyle='#d8bd8d';x.fillRect(108,0,40,h);x.fillStyle='#f5f2ea';x.fillRect(168,150,70,58);x.fillStyle='#222';for(let i=0;i<11;i++)x.fillRect(174+i*5,158,i%3+1,24);x.fillRect(174,190,44,3);x.fillRect(174,198,30,3)});return[[new T.BoxGeometry(25,16.5,16),'#ffffff',{roughness:.85,map:t,pc:'#d29a5c'}]]},
 vanille(){const t=tex(1024,256,(x,w,h)=>{x.fillStyle='#f3e3b4';x.fillRect(0,0,w,h);x.fillStyle='#2e5266';x.fillRect(0,0,w,34);x.fillRect(0,h-34,w,34);x.font='600 84px Georgia,serif';x.textAlign='center';x.fillText('VANILLE',256,158);x.fillText('VANILLE',768,158)});const b=new T.CylinderGeometry(10.4,9,13,64,1,true);b.rotateY(Math.PI*1.5);
  return[[b,'#ffffff',{roughness:.45,map:t,pc:'#ffe6a0'}],[lathe([[0,8.4],[10.2,8.3],[11.1,7.6],[11.1,6],[10.5,6]],64),'#2e5266',{roughness:.4}],steam(0,9,3)]},
 pumpkin(){const g=bump(new T.SphereGeometry(10.6,110,70),v=>{const a=Math.atan2(v.z,v.x),y=v.y/10.6;const r=1-.085*Math.pow(Math.abs(Math.cos(a*5)),.6)*Math.sqrt(Math.max(0,1-y*y));v.x*=r*1.08;v.z*=r;v.y*=.82;v.y-=Math.max(0,Math.abs(y)-.8)*5*Math.sign(y)});
  const t=tex(2048,1024,(x,w,h)=>{x.fillStyle='#d06412';x.fillRect(0,0,w,h);for(let i=0;i<500;i++){x.fillStyle=`rgba(90,30,0,${Math.random()*.07})`;x.fillRect(Math.random()*w,0,5,h)}});const e=tex(2048,1024,(x,w,h)=>{x.fillStyle='#000';x.fillRect(0,0,w,h);const c=w*.25;x.fillStyle='#ffb53a';const P=p=>{x.beginPath();p.forEach(([a,b],i)=>x[i?'lineTo':'moveTo'](c+a,h*.5+b));x.fill()};P([[-190,-60],[-60,-95],[-85,-20]]);P([[190,-60],[60,-95],[85,-20]]);P([[-22,20],[22,20],[0,-18]]);P([[-210,60],[-120,92],[-95,70],[-60,104],[0,112],[25,90],[60,104],[120,92],[210,60],[150,150],[60,180],[30,158],[-5,184],[-60,180],[-150,150]])});
  return[[g,'#ffffff',{roughness:.5,map:t,emissiveMap:e,emissive:'#ffffff',emissiveIntensity:2.2,pc:'#ff8a2a',pe:1}],[tube([[0,7,0],[.4,10,0],[2.6,12.4,.6]],1.1),'#56652c',{roughness:.8}]]},
 mug(){return[[lathe([[0,-4.8],[3.6,-4.8],[4,-4.2],[4.1,4.6],[3.8,4.8],[3.6,4.4],[3.5,-3.9],[0,-4]],48),'#8c1a1f',{roughness:.3}],[tube([[-3.8,2.8,1],[-7.2,2.4,1.6],[-7.2,-2.2,1.6],[-3.8,-2.8,1]],.65),'#8c1a1f',{roughness:.3}],[at(new T.CircleGeometry(3.6,32),0,3.7,0,-Math.PI/2),'#3d0710',{roughness:.1}],[at(new T.CylinderGeometry(2.2,2.2,.4,24),1.8,4.6,-1,.5,0,.7),'#e08a1e',{roughness:.5}],steam(0,6,0)]},
 beer(){const t=tex(64,256,(x,w,h)=>{const g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,'#f0b63a');g.addColorStop(1,'#c9791a');x.fillStyle=g;x.fillRect(0,0,w,h)});
  return[[new T.CylinderGeometry(4.05,3.7,12.4,48).translate(0,-.4,0),'#ffffff',{roughness:.12,map:t,pc:'#f0a83a',emissive:'#a85d0c',emissiveIntensity:.35}],[lathe([[0,-7.6],[4,-7.6],[4.4,-6.8],[4.7,8],[4.4,8.1],[4.2,-6]],48),'#e8f2f4',GL],[fur(bump(new T.SphereGeometry(4.6,40,30),v=>{v.y=v.y*.55+7.2+Math.sin(v.x*2)*Math.cos(v.z*2)*.35})),'#fbf6e8',{roughness:.8}],[tube([[-4.2,5,.6],[-8.6,4.4,1],[-8.6,-3.6,1],[-4.1,-4.4,.6]],.9),'#dfe9ec',{...GL,opacity:.5}]]},
 fork(){const s=bump(tube([[-8.2,22,1],[-4,20.2,1.2],[0,19.6,1.4],[4,20.2,1.2],[8.2,22,1]],1.95,60),v=>{});const cap=x=>at(new T.SphereGeometry(1.95,20,16),x,22,1);const t=tex(256,64,(x,w,h)=>{x.fillStyle='#9c4a22';x.fillRect(0,0,w,h);x.fillStyle='#3a1608';for(let i=0;i<7;i++){x.save();x.translate(28+i*34,0);x.transform(1,0,.35,1,0,0);x.fillRect(0,0,9,h);x.restore()}});
  return[[s,'#ffffff',{roughness:.32,map:t,pc:'#e07a3c'}],[cap(-8.2),'#8b3f1c',{roughness:.32}],[cap(8.2),'#8b3f1c',{roughness:.32}],[tube([[0,-9,0],[0,13,0]],.75,8),'#3a2413',{roughness:.5}],[tube([[0,13,0],[0,16.5,0]],.45,8),'#c9ced1',MET],[tube([[0,16.4,0],[-1.6,17.4,.1],[-1.7,23.4,1]],.28),'#c9ced1',MET],[tube([[0,16.4,0],[1.6,17.4,.1],[1.7,23.4,1]],.28),'#c9ced1',MET],steam(0,23,1)]},
 cloche(){return[...tray(),[lathe([[11.2,.6],[11.3,1.2],[10.8,4.2],[8.8,7.8],[5,10.4],[0,11.3]],64),'#d6dadd',{...MET,roughness:.12}],[lathe([[0,14.2],[1.1,13.9],[1.4,12.9],[.7,11.9],[.8,11.1]],24),'#b98a36',MET]]},
 cake(){const ic=bump(new T.CylinderGeometry(8.4,8.4,2.6,72,6),v=>{const a=Math.atan2(v.z,v.x),r=Math.hypot(v.x,v.z);if(v.y<0&&r>8){v.y-=.7+.8*Math.sin(a*11)}});
  return[...tray(),[new T.CylinderGeometry(8,8,6,64).translate(0,3.4,0),'#5b3420',{roughness:.7}],[lathe([[8.15,2.8],[8.3,3.3],[8.15,3.8]],64),'#f1e2c4',{roughness:.5}],[ic.translate(0,6.4,0),'#f4ead9',{roughness:.35}],...candle(-4.6,2.4),...candle(0,4.6),...candle(4.6,2.4),...candle(-2.6,-3),...candle(2.8,-3)]},
 watch(){return[[at(new T.TorusGeometry(3.15,.55,10,40),0,0,0,0,0,0,[1,1.12,2.4]),'#3a2216',{roughness:.6}],[at(new T.CylinderGeometry(1.75,1.75,.6,40),0,3.5,0),'#d8aa48',MET],[at(new T.CylinderGeometry(1.45,1.45,.12,40),0,3.84,0),'#f4f1e8',{roughness:.2,emissive:'#f4f1e8',emissiveIntensity:.15}],[at(new T.BoxGeometry(.14,.08,1.1),0,3.95,-.5),'#111',CL],[at(new T.BoxGeometry(.8,.08,.14),.4,3.95,0),'#111',CL]]}
};
