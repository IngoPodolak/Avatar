// Avatar-Engine: Gesicht, Lippen, Arme (IK), Gesten, Kostüme und Requisiten.
// Figurenmodelle: Microsoft Rocketbox (MIT), siehe LICENSES.md.
import * as T from './vendor/three.js';
import{HATS,WEAR,PROPS}from'./props.js';
const V=T.Vector3,Q=T.Quaternion,v3=a=>new V(...a),tl=new T.TextureLoader();
export{HATS,WEAR,PROPS};
const MOOD={n:{},r:{browL:1,browDn:.12,smirk:.4,squint:.2},s:{blink:.62,browIn:.55,lookD:.5,frown:.18},g:{browDn:.85,squint:.45,frown:.1},f:{smile:.42,browIn:.22,squint:.15},u:{browL:.8,browR:.8,browIn:.5,wide:.45}};
const TILT={n:[0,0,0],r:[.02,.1,-.07],s:[.13,-.05,.03],g:[.07,0,0],f:[.03,.02,.05],u:[-.05,0,0]};
// Handhaltung: w Handgelenk, f Fingerrichtung, p Handfläche, c Krümmung [Daumen, Zeige, Mittel, Ring, klein], e Ellbogenrichtung. L = rechts im Bild.
const REST={w:[25,97,5],f:[.05,-1,.12],p:[-1,0,-.15],c:[.2,.25,.3,.35,.4],e:[.5,-.3,-.8]};
const mir=h=>({...h,w:[-h.w[0],h.w[1],h.w[2]],f:[-h.f[0],h.f[1],h.f[2]],p:[-h.p[0],h.p[1],h.p[2]],e:[-h.e[0],h.e[1],h.e[2]]});
const H={
 point:{w:[-2.5,139,25],f:[-.95,.14,.20],p:[-.05,-.5,-.86],c:[.62,.04,1.3,1.4,1.45],e:[.85,-.5,.12]},
 point_up:{w:[17,146,26],f:[-.04,.99,.10],p:[-.35,-.08,.93],c:[1.0,.03,1.45,1.5,1.5],e:[.75,-.9,-.1]},
 point_down:{w:[6,138,27],f:[-.45,-.88,.12],p:[-.2,0,-.97],c:[.6,.04,1.3,1.4,1.45],e:[1,.15,-.2]},
 wave:{w:[24,150,20],f:[.12,.98,.15],p:[0,-.12,1],c:[.12,.06,.06,.08,.12],e:[.6,-.9,-.1]},
 invite:{w:[21,127,23],f:[.5,.12,.85],p:[-.35,.92,-.1],c:[.15,.1,.14,.2,.28],e:[.4,-1,-.2]},
 carry:{w:[15.4,125,21],f:[-.12,.28,1],p:[-1,.12,-.1],c:[.15,.18,.2,.22,.25],e:[.7,-.6,-.5]},
 tray:{w:[10.5,124,16],f:[.25,.02,1],p:[0,1,-.05],c:[.1,.12,.12,.15,.2],e:[.5,-.9,-.3]},
 grip:{w:[20,126,21],f:[-.30,.12,1],p:[-1,0,-.30],c:[.55,.95,1.0,1.02,1.05],e:[.5,-.85,-.3]},
 tie:{w:[8.5,134,20.5],f:[-.72,.66,-.25],p:[-.2,-.2,-1],c:[.55,.7,.8,.9,1],e:[.8,-.6,.1]},
 watch:{w:[-1,134.5,25],f:[-1,-.05,.05],p:[.02,-.75,-.66],c:[.4,.9,1,1.1,1.2],e:[.8,-.6,.1]},
 knock:{w:[13,149,33],f:[-.1,.45,.9],p:[-.25,-.9,.42],c:[1.5,1.4,1.45,1.5,1.5],e:[.6,-.8,-.2]},
 shrug:{w:[20,130,22],f:[.62,.30,.72],p:[-.12,1,-.15],c:[.15,.12,.18,.25,.32],e:[.2,-1,-.2]},
 yawn:{w:[8.5,152.5,20.5],f:[-.80,.62,-.05],p:[-.15,-.1,-1],c:[.2,.25,.25,.3,.35],e:[.8,-.6,.1]},
 heart:{w:[10,131,17.5],f:[-.92,.38,.02],p:[0,-.05,-1],c:[.15,.12,.15,.18,.2],e:[.8,-.6,-.1]}
};
// Gesten: Zeitleisten für L (rechts im Bild) und R (links im Bild), Zeiten in Sekunden ab Sprechbeginn.
export const GESTURES={
 none:{},
 point:{R:[[0,0],[1.2,'point']],look:[2.0,3.6]},
 tie:{R:[[0,'tie'],[2.5,0],[3.0,'point']],L:[[0,0],[.15,'tie'],[2.6,0]],look:[3.2,4.5],wig:[.6,2.4],down:[.3,1.6]},
 watch:{L:[[0,0],[.05,'watch'],[2.5,0]],R:[[0,0],[2.9,'point']],wear:['watch'],down:[.4,2.0],look:[3.6,4.8]},
 knock:{R:[[0,'knock'],[1.5,0],[3.9,'point']],knock:[.45,.7,.95],look:[4.2,5.4]},
 shrug:{R:[[0,0],[.4,'shrug'],[4.0,0],[4.4,'point']],L:[[0,0],[.4,'shrug'],[4.2,0]],lift:[.4,3.0],look:[4.8,5.8]},
 yawn:{R:[[0,'yawn'],[2.4,0],[4.2,'point']],yawn:[0,1.9],look:[4.4,5.4]},
 bow:{R:[[0,0],[1.1,'heart']],bow:[1.5,2.7]},
 wave:{R:[[0,0],[.15,'wave'],[2.8,0]],wave:[.3,2.7]},
 invite:{R:[[0,0],[.5,'invite'],[4.5,0]],L:[[0,0],[.5,'invite'],[4.5,0]]},
 look_down:{down:[3.2,4.6]}
};
// Wie eine Requisite gehalten wird: both = beide Hände, tray = Tablett, grip = Griff
export const HOLD={parcel:'both',vanille:'both',pumpkin:'both',cloche:'tray',cake:'tray',mug:'grip',beer:'grip',fork:'grip'};
// Aussehen der Lichtpunkte (Argus): welche Stellen dichter sind und wie sie leuchten.
// ma: 0 Stoff, 1 Hemd/hell, 2 Krawatte, 3 Haut; e: Kante (Naht, Revers, Stoffgrenze)
export const LOOKS={
 edges:{n:70000,keep:o=>o.ma==0?.34+o.e*.66:.42,frag:'o=J>.5?c*(.34+lj*.62)+vec3(.75,.97,1.)*E*(.45+lj*.7):S>.5?vec3(.9,1.,1.)*(.3+lj*.7):c*lj;'},
 blue:{n:80000,keep:o=>o.ma==0?o.e*.5+.2:o.ma==2?.6:.45,frag:'o=J>.5?mix(vec3(.10,.26,.42),vec3(.35,.68,.95),k)*(.25+lj*.7)+vec3(.5,.85,1.)*E*.5:S>.5?vec3(1.)*(.35+lj*.75):K>.5?tieC*(.45+lj*.9):c*lj;'},
 scan:{n:70000,keep:o=>(Math.abs((((o.y+o.z*.25)%1.15)+1.15)%1.15-.57)<.13?(o.ma==0?.75:1):0)+(o.ma==0?o.e*.28:0),frag:'o=J>.5?vec3(.35,.75,.95)*(.2+lj*.75)+vec3(.8,1.,1.)*E*.5:S>.5?vec3(1.)*(.3+lj*.7):c*lj;'},
 vest:{n:60000,body:'vest',keep:o=>o.ma==0?o.e*.6+.12:.28,frag:'o=J>.5?mix(vec3(.10,.26,.42),vec3(.35,.68,.95),k)*(.25+lj*.75)+vec3(.6,.9,1.)*E*.6:S>.5?vec3(1.)*(.25+lj*.7):c*lj;'},
 fade:{n:56000,body:'plain',bib:1,plain:1,keep:o=>o.h?.3:Math.max(0,Math.min(1,(o.y-112)/34)),frag:'float z=max(vM.z,clamp((vP.y-112.)/34.,0.,1.));o=c*(.14+lq*1.1+f*.8)*(.25+.9*z);'}};
const pix=async u=>{const i=await createImageBitmap(await(await fetch(u)).blob()),c=new OffscreenCanvas(1024,1024),g=c.getContext('2d',{willReadFrequently:true});g.drawImage(i,0,0,1024,1024);return g.getImageData(0,0,1024,1024).data};
const NOISE=`float h3(vec3 p){return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.5);}`;
const SK=`uniform vec4 bm[117];mat4 bmat(float i){if(i<.5)return mat4(1.);int k=(int(i+.5)-1)*3;vec4 a=bm[k],b=bm[k+1],c=bm[k+2];return mat4(a.x,b.x,c.x,0.,a.y,b.y,c.y,0.,a.z,b.z,c.z,0.,a.w,b.w,c.w,1.);}`;

export class Butler{
 constructor(canvas,base='./'){this.base=base;this.cv=canvas;const r=this.r=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true});r.toneMapping=T.ACESFilmicToneMapping;r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;
  this.bm=Array.from({length:117},(_,i)=>new T.Vector4(i%3==0?1:0,i%3==1?1:0,i%3==2?1:0,0));
  this.U={headRot:{value:new T.Matrix3()},piv:{value:new V(0,154,1)},eyeL:{value:new V(3.2,168.6,9.4)},bm:{value:this.bm},scat:{value:0},tm:{value:0},psz:{value:1}};
  this.w={};this.tex={};this.geo={};this.gz=[0,0];this.gzT=[0,0];this.nextG=0;this.nextB=1;this.bl=0;this.rot=[0,0,0];this.mood='n';this.zoom=0;this.bowA=0;this.lift=0;this.dim=1;this.scn={};this.def=null;this.user={};this.off=new V;this.sct=-1;
  this.scene=new T.Scene();this.cam=new T.PerspectiveCamera(19,1,10,900);this.key=new T.DirectionalLight();const K=this.key;K.castShadow=true;K.shadow.mapSize.set(1536,1536);Object.assign(K.shadow.camera,{left:-46,right:46,top:40,bottom:-58,near:20,far:420});K.shadow.bias=-.0007;K.shadow.normalBias=.28;K.shadow.radius=4;
  this.rim=new T.DirectionalLight();this.rim2=new T.DirectionalLight();for(const l of[K,this.rim,this.rim2]){l.target.position.set(0,150,0);this.scene.add(l,l.target)}
  const e=new T.Scene();e.background=new T.Color(.035,.037,.04);const box=(x,y,z,sx,sy,c)=>{const m=new T.Mesh(new T.PlaneGeometry(sx,sy),new T.MeshBasicMaterial({color:new T.Color(c,c,c),side:2}));m.position.set(x,y,z);m.lookAt(0,0,0);e.add(m)};box(-6,4,5,3,7,7);box(7,1,1,1.4,9,9);box(-7,0,-3,1,9,6);box(0,8,0,7,2,3);box(3,-5,6,6,1.5,.8);box(0,2,10,9,5,.42);
  this.scene.environment=new T.PMREMGenerator(r).fromScene(e,.03).texture;
  this.root=new T.Group();this.body=new T.Group();this.headG=new T.Group();this.both=new T.Group();this.hG={L:new T.Group(),R:new T.Group()};this.wr=new T.Group();this.hG.L.matrixAutoUpdate=this.hG.R.matrixAutoUpdate=this.wr.matrixAutoUpdate=false;this.fig=new T.Group();this.root.add(this.fig,this.body,this.headG,this.both,this.hG.L,this.hG.R,this.wr);this.root.position.y=0;this.scene.add(this.root);this.steams=[]}
 async model(kind,id){const key=kind+'/'+id;return this.geo[key]??=(async()=>{const url=`${this.base}models/${key}/`,res=await fetch(url+'model.json'+(this.ver||''));if(!res.ok)throw Error(`Modell ${key} fehlt`);const j=await res.json(),b=Uint8Array.from(atob(j.b64),c=>c.charCodeAt(0)).buffer,A=(C,[o,n])=>new C(b,o,n);this.names??=j.names;const g_={};
  for(const[k,p]of Object.entries(j.parts)){const g=new T.BufferGeometry(),n=p.n;g.setAttribute('position',new T.BufferAttribute(A(Float32Array,p.pos),3));const nn=new Float32Array(n*3),s=A(Int8Array,p.nor);for(let i=0;i<n;i++)for(let c=0;c<3;c++)nn[i*3+c]=s[i*4+c]/127;g.setAttribute('normal',new T.BufferAttribute(nn,3));g.setAttribute('uv',new T.BufferAttribute(A(Float32Array,p.uv),2));g.setAttribute('aux',new T.BufferAttribute(A(Uint8Array,p.aux),4,true));
   g.setAttribute('sk',new T.BufferAttribute(p.sk?Float32Array.from(A(Uint8Array,p.sk)):new Float32Array(n*4),4));g.setAttribute('sw',new T.BufferAttribute(p.sw?Float32Array.from(A(Uint8Array,p.sw),x=>x/255):new Float32Array(n*4),4));g.setIndex(new T.BufferAttribute(A(Uint16Array,p.idx),1));
   if(Object.keys(p.morph).length){g.morphTargetsRelative=true;const mp=[],mn=[];for(const m of j.names){const[I,D,Z]=p.morph[m],i=A(Uint16Array,I),d=A(Int16Array,D),q=A(Int8Array,Z),a=new Float32Array(n*3),c=new Float32Array(n*3);i.forEach((v,k)=>{for(let z=0;z<3;z++){a[v*3+z]=d[k*3+z]/4000;c[v*3+z]=q[k*3+z]/63}});mp.push(new T.BufferAttribute(a,3));mn.push(new T.BufferAttribute(c,3))}g.morphAttributes.position=mp;g.morphAttributes.normal=mn}g_[k]=g}
  const{b64,parts,...meta}=j;return{...meta,g:g_,url,key}})()}
 makeRig(m){this.rig={};for(const S of['L','R']){const B={};m.bones.forEach(([n,p],i)=>{if(n[0]==S)B[n.slice(2)]={i,p:v3(p)}});const sg=S=='L'?1:-1,s=B.UpperArm.p,e=B.Forearm.p,w=B.Hand.p,f0=B.Finger2.p.clone().sub(w).normalize(),s0=B.Finger1.p.clone().sub(B.Finger4.p).normalize();let p0=new V().crossVectors(f0,s0).normalize();if(p0.x*sg>0)p0.negate();
    this.rig[S]={B,sg,s,e,w,l1:s.distanceTo(e),l2:e.distanceTo(w),d1:e.clone().sub(s).normalize(),d2:w.clone().sub(e).normalize(),n0:new V().crossVectors(e.clone().sub(s),w.clone().sub(e)).normalize(),f0,p0,cur:null}}}
 t(url,srgb){return this.tex[url]??=tl.loadAsync(url+(this.ver||'')).then(t=>{if(srgb)t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t})}
 patch(m,o={}){m.onBeforeCompile=s=>{Object.assign(s.uniforms,this.U,{tieC:{value:new T.Color(o.tie||'#222')},tint:{value:new T.Color(o.tint||'#d9fff6')}});const pt=m.isPointsMaterial;
   s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 aux,sk,sw;uniform mat3 headRot;uniform vec3 piv;uniform float scat,tm;varying vec4 vAux;varying vec3 vP,vNn,vVn;'+SK+NOISE+'mat4 SM(){float r=1.-dot(sw,vec4(1.));return bmat(sk.x)*(sw.x+r)+bmat(sk.y)*sw.y+bmat(sk.z)*sw.z+bmat(sk.w)*sw.w;}')
    .replace('#include <morphnormal_vertex>','#include <morphnormal_vertex>\nobjectNormal=mat3(SM())*normalize(mix(objectNormal,headRot*objectNormal,aux.x));')
    .replace('#include <morphtarget_vertex>','#include <morphtarget_vertex>\nvAux=aux;vP=position;transformed=mix(transformed,headRot*(transformed-piv)+piv,aux.x);transformed=(SM()*vec4(transformed,1.)).xyz;'+(pt?'vNn=mat3(SM())*normalize(mix(normal,headRot*normal,aux.x));vVn=normalMatrix*vNn;{vec3 r=vec3(h3(position),h3(position.yzx),h3(position.zxy))-.5;float q=h3(position.zyx);transformed+=r*(.10+.10*sin(tm*2.+q*40.))+(r*46.+vec3(sin(position.y*.2+tm)*9.,r.y*30.+12.,0.))*scat*scat*(.5+q);}':''))
    .replace('#include <defaultnormal_vertex>','#include <defaultnormal_vertex>\nvNn=objectNormal;vVn=normalMatrix*objectNormal;');
   if(m.isMeshDepthMaterial)return;
   s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec4 vAux;varying vec3 vP,vNn,vVn;uniform vec3 tieC,eyeL,tint;uniform float scat;'+NOISE);
   if(o.part=='body')s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>\n{vec3 c=diffuseColor.rgb;float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),l=dot(c,vec3(.3,.6,.1));float tm=smoothstep(.22,.34,(mx-mn)/(mx+.004))*step(abs(vP.x),7.)*step(.012,mx);diffuseColor.rgb=mix(c,tieC*(.5+1.6*l),tm);}`);
   if(o.part=='head')s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nif(vAux.y>.5)roughnessFactor=.08;').replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vec3(.10,.035,.02)*(1.-vAux.y);');
   if(o.part=='bronze')s.fragmentShader=s.fragmentShader.replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n{float q=sin(vP.x*.21+vP.y*.13+sin(vP.z*.3)*1.4)*sin(vP.y*.17-vP.z*.23+sin(vP.x*.19)*1.6);float p=smoothstep(.35,.95,q)*.45*(1.-vAux.y);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.23,.18),p);metalnessFactor=1.-p*.5;roughnessFactor+=p*.3;}');
   if(o.part=='onyx')s.fragmentShader=s.fragmentShader.replace('#include <dithering_fragment>','#include <dithering_fragment>\nif(vAux.y>.5)gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.93,.98,.95),1.-smoothstep(.5,.62,length(vec2(abs(vP.x)-eyeL.x,vP.y-eyeL.y))));');
   if(pt){const L=LOOKS[o.look];if(o.body&&L)s.vertexShader='attribute vec4 mt;varying vec4 vM;\n'+s.vertexShader.replace('#include <morphtarget_vertex>','#include <morphtarget_vertex>\nvM=mt;');s.fragmentShader=(o.body&&L?'varying vec4 vM;\n':'')+s.fragmentShader.replace('#include <premultiplied_alpha_fragment>',`vec2 q=gl_PointCoord-.5;if(dot(q,q)>.25)discard;vec3 n=normalize(vVn);float k=max(0.,dot(n,normalize(vec3(-.55,.5,.7)))),f=pow(1.-abs(n.z),2.),lq=k*.95+max(0.,dot(n,normalize(vec3(.75,.1,.55))))*.42,lj=.12+lq*1.25+f*.8;vec3 c=mix(tint*vec3(.25,.42,.52),mix(tint,vec3(1.),.45),clamp(k*k*1.5,0.,1.)),o=c*lj;${o.body&&L?'float J=step(vM.x,.5),S=step(.5,vM.x)*step(vM.x,1.5),K=step(1.5,vM.x)*step(vM.x,2.5),E=vM.y;'+L.frag:''}gl_FragColor=vec4(o,.95);if(vAux.y>.5)gl_FragColor.rgb=mix(gl_FragColor.rgb*.5,vec3(1.),step(length(vec2(abs(vP.x)-eyeL.x,vP.y-eyeL.y)),.66));`)}};
  m.customProgramCacheKey=()=>m.type+(o.part||'')+(o.body?'b'+o.look:'');return m}
 // def: {style,head,body,tie,hair,light:{key,rim},smile}
 async setAvatar(def){const tk=this.tk=(this.tk||0)+1,LK=def.style=='points'?LOOKS[def.look]||LOOKS.edges:null,lady=(def.head||'')=='lady',bid=LK?.body&&!lady?LK.body:def.body||'suit',[Hm,Bm]=await Promise.all([this.model('heads',def.head||'classic'),this.model('bodies',bid)]);const st=def.style||'real',ms=[],dep=()=>this.patch(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}));
  const col=(m,f='color.jpg')=>this.t(m.url+f,1),nor=m=>this.t(m.url+'normal.jpg'),stone={bronze:{color:'#7a4420',roughness:.4,metalness:1,envMapIntensity:1.3},marble:{color:'#e4ded2',roughness:.4,metalness:0,envMapIntensity:.45},onyx:{color:'#050607',roughness:.17,metalness:.1,envMapIntensity:1.2,clearcoat:1,clearcoatRoughness:.07}}[st];
  if(st=='points'){const lk=LOOKS[def.look]?def.look:'edges';for(const[m,p,N]of[[Hm,'head',42000],[Bm,'body',0]]){const d=new T.Mesh(m.g[p],this.patch(new T.MeshBasicMaterial({colorWrite:false,polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:2})));const b=p=='body',o=new T.Points(b?await this.dots(Bm,lk,lady):this.pts(m.g[p],m.key,N,false),this.patch(new T.PointsMaterial({size:.9,transparent:true,depthWrite:false}),{part:'p',tint:def.color,tie:def.tie||'#e01a22',look:lk,body:b}));ms.push(d,o)}
   if(LK.bib&&!lady){const B=await this.model('heads','bib');ms.push(new T.Points(await this.dots(B,lk,0,1),this.patch(new T.PointsMaterial({size:.9,transparent:true,depthWrite:false}),{part:'p',tint:def.color,look:lk,body:true})))}}
  else for(const[m,p]of[[Hm,'head'],[Bm,'body'],...(Hm.g.opacity&&!stone?[[Hm,'opacity']]:[])]){const n=await nor(m);let x;
    if(stone)x=this.patch(new(st=='onyx'?T.MeshPhysicalMaterial:T.MeshStandardMaterial)({...stone,color:def.color||stone.color,normalMap:n,normalScale:new T.Vector2(.8,.8)}),{part:st});
    else{x=this.patch(new T.MeshStandardMaterial({map:await col(m,p=='opacity'?'hair.png':'color.jpg'),normalMap:p=='opacity'?null:n,roughness:p=='head'?.54:p=='body'?.82:.6,envMapIntensity:p=='head'?.55:.4,normalScale:new T.Vector2(1.1,1.1)}),{part:p,tie:p=='body'?def.tie||'':''});if(p=='opacity')Object.assign(x,{transparent:true,side:2,alphaTest:.15})}
    const o=new T.Mesh(m.g[p],x);o.castShadow=o.receiveShadow=p!='opacity';o.customDepthMaterial=dep();o.name=p;ms.push(o)}
  if(tk!=this.tk)return false;this.def=def;this.st=st;this.Hm=Hm;this.Bm=Bm;this.U.piv.value.fromArray(Hm.pivot);this.U.eyeL.value.fromArray(Hm.eyes[0]);this.makeRig(Bm);this.rc=null;
  // Passung: Hüte sitzen auf jedem Kopf, Kleidung an jedem Hals
  const eye=v3(Hm.eyes[0]),sk=Hm.skull,w=sk[1][0]-sk[0][0],d=sk[1][2]-sk[0][2],S=[Math.min(1.12,w/16.9),Math.min(1.06,(sk[1][1]-eye.y)/12),Math.min(1.08,d/18.9)],z0=(sk[0][2]+sk[1][2])/2;this.fitH=new T.Matrix4().makeTranslation(0,eye.y,z0).multiply(new T.Matrix4().makeScale(...S)).multiply(new T.Matrix4().makeTranslation(0,-168.6,-1.9));this.fitF=new T.Matrix4().makeTranslation(0,eye.y-168.6,eye.z-9.4);
  const nk=Bm.neck;this.off.set(0,nk[1]-152.1,nk[2]+1.2);this.body.position.copy(this.off);
  this.fig.clear();ms.forEach(o=>{o.frustumCulled=false});this.fig.add(...ms);this.thin();this.dress();return true}
 // Körperpunkte nach Aussehen: Stoff, Hemd, Krawatte und Kanten aus den Texturen
 async dots(m,lk,lady,bib){const ck='d'+m.key+lk+(bib?'b':'');if(this[ck])return this[ck];const L=LOOKS[lk],g=bib?m.g.head:m.g.body,N=Math.round(L.n*(bib?.12:1)),{pk}=this.smp(g,N*4),uv=g.attributes.uv,P=g.attributes.position,out=[],flat=L.plain||bib;let C,Nm;if(!flat)[C,Nm]=await Promise.all([pix(m.url+'color.jpg'+(this.ver||'')),pix(m.url+'normal.jpg'+(this.ver||''))]);
  const px=(D,x,y)=>{x=Math.max(0,Math.min(1023,x|0));y=Math.max(0,Math.min(1023,y|0));const i=(y*1024+x)*4;return[D[i]/255,D[i+1]/255,D[i+2]/255]},at=(a,p,k)=>a.getComponent(p[0],k)*p[3]+a.getComponent(p[1],k)*p[4]+a.getComponent(p[2],k)*p[5];
  for(const p of pk){const o={p,x:at(P,p,0),y:at(P,p,1),z:at(P,p,2),ma:0,e:0,ch:0,h:!bib&&g.attributes.sw.getX(p[0])>0&&g.attributes.sk.getX(p[0])%19>3?1:0};if(bib){const r=Math.hypot(o.x,(o.z-1)*.9);if(o.y>=153||r<5.2||o.y>144&&r<6.4)continue}{const A=g.attributes.sw,K=g.attributes.sk;o.ch=!bib&&Math.abs(o.x)<15&&o.z>1&&o.y>90&&[0,1,2].every(k=>[0,1,2,3].every(c=>A.getComponent(p[k],c)<.15||K.getComponent(p[k],c)<.5||(K.getComponent(p[k],c)-1)%19==0))}if(!flat){const u=at(uv,p,0)*1024,v=(1-at(uv,p,1))*1024,c=px(C,u,v),mx=Math.max(...c),mn=Math.min(...c),s=(mx-mn)/(mx+.01);o.ma=mx<.24&&s<.6?0:s>.55&&c[0]>.3&&c[1]<c[0]*.45?2:s>.22?3:mx>.3?1:0;let e=0;for(const[dx,dy]of[[2,0],[0,2],[2,2],[2,-2]]){const a=px(Nm,u+dx,v+dy),q=px(Nm,u-dx,v-dy);e=Math.max(e,Math.hypot(a[0]-q[0],a[1]-q[1]))}o.e=o.ch?Math.min(1,Math.max(0,e-.16)*3.2):0}out.push(o)}
  if(!flat){const R=.55,H=new Map,key=(x,y,z)=>x*73856093^y*19349663^z*83492791,cell=o=>[Math.floor(o.x/R),Math.floor(o.y/R),Math.floor(o.z/R)];for(const o of out){const k=key(...cell(o));(H.get(k)||H.set(k,[]).get(k)).push(o)}for(const o of out){if(o.e==1||!(o.ch))continue;const[a,b,c]=cell(o);let d=0;for(let i=-1;i<2&&!d;i++)for(let j=-1;j<2&&!d;j++)for(let k=-1;k<2&&!d;k++)for(const q of H.get(key(a+i,b+j,c+k))||[])if(q.ma!=o.ma&&(q.x-o.x)**2+(q.y-o.y)**2+(q.z-o.z)**2<R*R){d=1;break}if(d)o.e=1}}
  // so auswählen, dass ungefähr N Punkte bleiben
  const w=out.map(o=>Math.max(0,Math.min(1,L.keep(o)))),sum=w.reduce((a,b)=>a+b,0)||1,f=bib?1:Math.min(4,N/sum);let sd=7;const rnd=()=>(sd=sd*16807%2147483647)/2147483647,pick=out.filter((o,i)=>rnd()<w[i]*f);
  return this[ck]=this.pts(g,m.key+lk+(bib?'b':''),pick.map(o=>o.p),!bib,pick)}
 pts(g,k,N,body,info){const c='p'+k;if(this[c])return this[c];const{pk}=Array.isArray(N)?{pk:N}:this.smp(g,N,i=>g.attributes.aux.getY(i)>.5?5:g.attributes.sw.getX(i)>0&&g.attributes.sk.getX(i)%19>3?3:1);{const ix=pk.map((_,i)=>i);let s=11;for(let i=ix.length-1;i>0;i--){s=s*16807%2147483647;const j=s%(i+1),t=ix[i];ix[i]=ix[j];ix[j]=t}const P2=ix.map(i=>pk[i]);if(info)info=ix.map(i=>info[i]);pk.splice(0,pk.length,...P2)}N=pk.length;const mk=at=>{const n=at.itemSize,o=new Float32Array(N*n);pk.forEach(([a,b,c,x,y,z],i)=>{for(let k=0;k<n;k++)o[i*n+k]=at.getComponent(a,k)*x+at.getComponent(b,k)*y+at.getComponent(c,k)*z});return new T.BufferAttribute(o,n)};const q=new T.BufferGeometry();for(const n of['position','normal','aux'])q.setAttribute(n,mk(g.attributes[n]));
  // Knochengewichte vom nächsten Eckpunkt übernehmen
  for(const n of['sk','sw']){const at=g.attributes[n],o=new Float32Array(N*4);pk.forEach(([a,b,c,x,y,z],i)=>{const v=x>y&&x>z?a:y>z?b:c;for(let k=0;k<4;k++)o[i*4+k]=at.getComponent(v,k)});q.setAttribute(n,new T.BufferAttribute(o,4))}
  if(body){const sk=g.attributes.sk,sw=g.attributes.sw,a=q.attributes.sk.array,b=q.attributes.sw.array;pk.forEach(([i,j,l,x,y,z],n)=>{const m=new Map;[[i,x],[j,y],[l,z]].forEach(([v,f])=>{for(let k=0;k<4;k++){const w=sw.getComponent(v,k)*f;if(w)m.set(sk.getComponent(v,k),(m.get(sk.getComponent(v,k))||0)+w)}});const e=[...m].sort((p,q)=>q[1]-p[1]).slice(0,4),s=e.reduce((p,q)=>p+q[1],0)||1;for(let k=0;k<4;k++){a[n*4+k]=e[k]?.[0]||0;b[n*4+k]=(e[k]?.[1]||0)/s}})}
  if(g.morphAttributes.position){q.morphTargetsRelative=true;q.morphAttributes.position=g.morphAttributes.position.map(mk)}if(info){const M=new Float32Array(N*4);info.forEach((o,i)=>M.set([o.ma,o.e,o.h||0,0],i*4));q.setAttribute('mt',new T.BufferAttribute(M,4))}return this[c]=q}
 smp(g,N,wt=()=>1){const P=g.attributes.position,I=g.index?g.index.array:[...Array(P.count).keys()],A=new V,B=new V,C=new V,cum=[];let s=0;for(let t=0;t<I.length;t+=3){A.fromBufferAttribute(P,I[t]);B.fromBufferAttribute(P,I[t+1]).sub(A);C.fromBufferAttribute(P,I[t+2]).sub(A);s+=B.cross(C).length()*wt(I[t]);cum.push(s)}if(typeof N=='function')N=N(s/2);let sd=3;const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647;const pk=[];for(let i=0;i<N;i++){const r=(i+rnd())/N*s;let a=0,b=cum.length-1;while(a<b){const m=a+b>>1;cum[m]<r?a=m+1:b=m}let u=rnd(),v=rnd();if(u+v>1){u=1-u;v=1-v}pk.push([I[a*3],I[a*3+1],I[a*3+2],1-u-v,u,v])}return{pk}}
 // Requisite als Körper oder als Lichtpunkte
 build(parts){const G=new T.Group();for(const[g,col,o={}]of parts){if(o.steam){const s=this.mkSteam();s.position.set(...col);G.add(s);continue}
   const{pc,pe,...mo}=o;if(this.st!='points'){const m=new T.MeshStandardMaterial({color:col,side:2,...mo,envMapIntensity:mo.envMapIntensity??(mo.metalness?2.1:.5)});const x=new T.Mesh(g,m);x.castShadow=!mo.transparent;x.receiveShadow=true;G.add(x)}
   else{if(!mo.transparent){const d=new T.Mesh(g,new T.MeshBasicMaterial({colorWrite:false,side:2,polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:2}));G.add(d)}
    const{pk}=this.smp(g,a=>Math.min(22000,Math.max(60,a*(mo.transparent?7:17)|0))),N=pk.length,P=g.attributes.position,M=g.attributes.normal,U=g.attributes.uv,p=new Float32Array(N*3),n=new Float32Array(N*3),c=new Float32Array(N*3);let im=null;const tx=mo.emissiveMap&&pe?mo.emissiveMap:mo.map;if(tx){const k=tx.image;im=[k.getContext('2d').getImageData(0,0,k.width,k.height).data,k.width,k.height]}const C=new T.Color(pc||col),cc=new T.Color;
    pk.forEach(([a,b,d,x,y,z],i)=>{for(let k=0;k<3;k++){p[i*3+k]=P.getComponent(a,k)*x+P.getComponent(b,k)*y+P.getComponent(d,k)*z;n[i*3+k]=M.getComponent(a,k)*x+M.getComponent(b,k)*y+M.getComponent(d,k)*z}cc.copy(C);if(im&&U){const u=U.getX(a)*x+U.getX(b)*y+U.getX(d)*z,v=1-(U.getY(a)*x+U.getY(b)*y+U.getY(d)*z),q=(Math.min(im[2]-1,Math.max(0,v*im[2]|0))*im[1]+Math.min(im[1]-1,Math.max(0,u*im[1]|0)))*4;if(pe){if(im[0][q]>90)cc.set('#fff0c0').multiplyScalar(2.2)}else cc.setRGB(im[0][q]/255,im[0][q+1]/255,im[0][q+2]/255,T.SRGBColorSpace)}if(mo.emissive&&!pe)cc.multiplyScalar(2);cc.toArray(c,i*3)});
    const q=new T.BufferGeometry();q.setAttribute('position',new T.BufferAttribute(p,3));q.setAttribute('normal',new T.BufferAttribute(n,3));q.setAttribute('color',new T.BufferAttribute(c,3));
    const m=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{scat:this.U.scat,tm:this.U.tm,psz:this.U.psz},vertexShader:NOISE+'attribute vec3 color;uniform float scat,tm,psz;varying vec3 c;void main(){vec3 n=normalize(normalMatrix*normal);float k=abs(dot(n,normalize(vec3(-.55,.5,.7)))),f=pow(1.-abs(n.z),2.);vec3 b=mix(vec3(.45,.8,.85),vec3(1.),k);float l=max(color.r,max(color.g,color.b));vec3 h=color/max(l,.05)*(.35+.65*sqrt(l));c=mix(b*.5,pow(h,vec3(.7)),.86)*(.5+k*1.5+f*.7);vec3 r=vec3(h3(position),h3(position.yzx),h3(position.zxy))-.5;vec3 p=position+r*.08*sin(tm*2.+r.x*40.)+(r*50.+vec3(0.,14.,0.))*scat*scat;vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=max(1.15,psz*.19/-m.z);}',fragmentShader:'varying vec3 c;void main(){vec2 q=gl_PointCoord-.5;if(dot(q,q)>.25)discard;gl_FragColor=vec4(c,.95);}'});
    const x=new T.Points(q,m);x.frustumCulled=false;G.add(x)}}return G}
 mkSteam(){const N=14,g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(N*3),3));g.setAttribute('s',new T.BufferAttribute(Float32Array.from({length:N},(_,i)=>i/N),1));const m=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{tm:this.U.tm,psz:this.U.psz,scat:this.U.scat},vertexShader:'attribute float s;uniform float tm,psz;varying float a;void main(){float t=fract(s+tm*.17);a=sin(t*3.14)*.13;vec3 p=vec3(sin(s*40.+t*4.+tm*.3)*(.6+t*2.4),t*17.,cos(s*31.)*1.5);vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=psz*(3.+t*9.)/-m.z;}',fragmentShader:'uniform float scat;varying float a;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(.93,.96,1.),a*pow(max(0.,1.-d),1.6)*(1.-scat));}'});const p=new T.Points(g,m);p.frustumCulled=false;p.renderOrder=5;return p}
 front(x,y){this.rc??=new T.Mesh(this.Bm.g.body,new T.MeshBasicMaterial({side:2}));const r=new T.Raycaster(new V(x,y+this.off.y,60),new V(0,0,-1)),h=r.intersectObject(this.rc).find(h=>h.point.z>-5);return(h?h.point.z:8)-this.off.z}
 // eigene Requisite aus einer GLB-Datei, auf Wunschhöhe skaliert
 async glb(a){const{GLTFLoader}=await import('./vendor/GLTFLoader.js');const g=(await new GLTFLoader().loadAsync(a.url)).scene;g.updateMatrixWorld(true);const b=new T.Box3().setFromObject(g),s=b.getSize(new V),c=b.getCenter(new V),k=(a.size||15)/Math.max(s.x,s.y,s.z,1e-6);const tray=a.hold=='tray'||a.kind=='hat';const m=new T.Matrix4().makeScale(k,k,k).multiply(new T.Matrix4().makeTranslation(-c.x,tray?-b.min.y:-c.y,-c.z));const R=new T.Matrix4().makeRotationY((a.turn||0)*Math.PI/180),o=[];g.traverse(x=>{if(!x.isMesh)return;const q=x.geometry.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(R,m).multiply(x.matrixWorld));if(!q.attributes.normal)q.computeVertexNormals();const M=[].concat(x.material)[0];o.push([q,M.color?'#'+M.color.getHexString():'#ccc',{map:M.map||undefined,roughness:M.roughness??.6,metalness:M.metalness??0,glb:1}])});return o}
 async part(reg,id){if(!id)return null;if(reg[id])return reg[id]((x,y)=>this.front(x,y));const a=this.user[id];if(!a)return null;try{return await(a.cache??=this.glb(a))}catch(e){console.warn('Avatar: Requisite',id,e);return null}}
 async dress(){const S=this.scn,n=this.dn=(this.dn||0)+1;if(!this.def)return;const hold=S.prop&&(HOLD[S.prop]||this.user[S.prop]?.hold||'grip'),ge=GESTURES[S.gesture]||{};
  // Bewegungsplan: Requisite belegt Hände, die Geste nutzt die freien
  const P=this.plan={...ge,hold},side=this.side=['left','up','down'].includes(S.bell)?S.bell:'right',pts=(ge.R||[]).some(x=>x[1]=='point');
  // Klingel links: die andere Hand zeigt. Oben und unten: eigene Handhaltung.
  if(pts){const nm={up:'point_up',down:'point_down'}[side]||'point',k=ge.R.map(([a,n])=>[a,n=='point'?nm:n]);if(side=='left'){P.L=[...(ge.L||[[0,0]]),...k.filter(x=>x[1]==nm)];P.R=k.filter(x=>x[1]!=nm)}else P.R=k}
  const H1=pts&&side=='left'?'R':'L',H2=pts&&side!='left'?'L':'R';
 if(hold=='both'){P.L=P.R=[[0,'carry']]}else if(hold=='tray'){P[H1]=[[0,'tray']];P.hand=H1}else if(hold=='grip'){P[H2]=[[0,'grip']];P.hand=H2}
  const wear=[...(S.wear||[]),...(ge.wear||[])],[hat,prop,...w]=await Promise.all([this.part(HATS,S.hat),this.part(PROPS,S.prop),...wear.map(x=>x=='watch'?this.part(PROPS,x):this.part(WEAR,x))]);if(n!=this.dn)return;
  const wipe=g=>{g.traverse(o=>{if(o!=g&&!o.userData.keep){o.geometry?.dispose();o.material?.dispose()}});g.clear()};[this.body,this.headG,this.both,this.hG.L,this.hG.R,this.wr].forEach(wipe);
  if(hat){const g=new T.Group();let p=hat;if(this.user[S.hat]){p=hat.map(([q,c,o])=>[q.clone().translate(0,174,1.6),c,o])}g.add(this.build(p));g.matrixAutoUpdate=false;g.matrix.copy(S.hat=='shades'?this.fitF:this.fitH);this.headG.add(g)}
  const hair=this.fig.children.find(o=>o.name=='opacity');if(hair)hair.visible=!S.hat||S.hat=='shades'||S.hat=='party';
  w.forEach((x,i)=>{if(x)(wear[i]=='watch'?this.wr:this.body).add(this.build(x))});if(prop)(hold=='both'?this.both:this.hG[P.hand]).add(this.build(prop));this.setLight(S.light||'')}
 setLight(n){const L=this.def?.light||{},K=this.key,R=this.rim,Z=this.rim2;K.color.set(L.key||'#ffeedd');this.kI=(L.power||4.1)*.62*({marble:.75,onyx:.6,bronze:1.5}[this.st]||1);K.position.set(-120,240,150);R.color.set(L.rim||'#9fc4e8');const ri=this.st=='onyx'?12:6;R.intensity=ri*.5;R.position.set(150,190,-110);Z.color.set(L.rim||'#9fc4e8');Z.intensity=ri*.22;Z.position.set(-150,170,-130);this.eI=.75;
  if(n=='spooky'){K.position.set(-25,70,135);K.color.set('#ffc48a');this.kI*=.8;this.eI=.22;R.color.set('#9a7be0');Z.color.set('#9a7be0')}if(n=='warm')K.color.set('#ffd3a0');if(n=='cold'){K.color.set('#dcecff');R.color.set('#bfe0ff')}if(n=='alarm'){R.color.set('#ff3a2a');Z.color.set('#ff3a2a');R.intensity*=1.8}}
 size(w,h,d=Math.min(devicePixelRatio||1,2)){this.cam.zoom=this.vz||1;this.r.setPixelRatio(d);this.r.setSize(w,h,false);this.asp=w/h;this.cam.aspect=w/h;this.hp=h*d;this.U.psz.value=h*d/(2*Math.tan(19*Math.PI/360))*(this.vz||1);this.cam.updateProjectionMatrix();this.thin()}
 // Lichtpunkte der Bildgröße anpassen: Auf kleinen Flächen weniger Punkte, sonst verschmilzt das Gesicht
 thin(){if(this.st!='points'||!this.hp)return;const H=this.hp*(this.vz||1),f=Math.max(.1,Math.min(1,(H/720)**2))*(this.pf||1);for(const o of this.fig.children)if(o.isPoints)o.geometry.setDrawRange(0,Math.round(o.geometry.attributes.position.count*f))}
 // Szene wechseln: Argus zerfällt in Lichtpunkte und setzt sich neu zusammen, Albrecht geht kurz ins Dunkel
 async show(sc,instant,keep){const n=this.sid=(this.sid||0)+1;this.spk=null;this.mood='n';if(!instant){this.out=1;await new Promise(r=>setTimeout(r,this.st=='points'?480:280));if(n!=this.sid)return false}this.scn=sc||{};this.sct=0;await this.dress();if(n!=this.sid)return false;if(!keep)for(const S of['L','R'])this.rig[S].cur=null;this.out=0;return true}
 speak(d,clock){this.spk={d,clock}}
 // Bildausschnitt: z Vergrößerung, y Höhe in cm
 view(z=1,y=0){this.vz=z;this.vy=y}
 stop(){this.spk=null;this.mood=this.rest||'n';this.done=1}
 key_(tr,t){let h=0;for(const[a,n]of tr||[[0,0]])if(t>=a)h=n;return h}
 arm(S,t,dt,now){const r=this.rig[S],sg=r.sg,sc=this.plan||{};let nm=this.key_(sc[S],t);let h=nm?H[nm]:REST;let W=v3(h.w),off=new V;
  if(nm=='knock')for(const k of sc.knock){const x=(t-k+.11)/.2;if(x>0&&x<1)off.z+=Math.sin(x*3.14)*4.5}
  if(nm=='tie'&&sc.wig&&t>sc.wig[0]&&t<sc.wig[1]){off.x=Math.sin(t*13)*.7;off.y=Math.cos(t*7)*.5}
  if(nm=='point')off.x=-Math.max(0,Math.sin(t*4.6))*1.3;else if(nm=='point_up'||nm=='point_down')off.y=Math.max(0,Math.sin(t*4.6))*(nm=='point_up'?1.6:-1.6);
  if(nm&&nm!='carry'){off.y+=Math.sin(now*1.3+sg)*.35;off.x+=Math.sin(now*.9+sg*2)*.25}
  if(nm=='wave'&&sc.wave&&t>sc.wave[0]&&t<sc.wave[1])off.x=Math.sin(t*9)*4;W.add(off);if(nm&&nm!='rest')W.add(this.off);const m=x=>sg>0?x:new V(-x.x,x.y,x.z);const f=m(v3(h.f)).normalize(),p=m(v3(h.p)).normalize();W=m(W);p.addScaledVector(f,-p.dot(f)).normalize();const pole=m(v3(h.e)).normalize();
  const bas=(a,b)=>{const c=new V().crossVectors(a,b).normalize();return new Q().setFromRotationMatrix(new T.Matrix4().makeBasis(a,b,c))};const b0=r.b0??=(()=>{const q=r.p0.clone().addScaledVector(r.f0,-r.p0.dot(r.f0)).normalize();r.pp=q;return bas(r.f0,q)})();const qT=bas(f,p).multiply(b0.clone().invert());
  let c=r.cur;if(!c){const a0=m(v3(REST.w)),start=nm?W.clone().lerp(a0,.0):a0;c=r.cur={W:start.add(new V(0,nm&&!sc.hold?-26:nm?-9:0,0)),q:qT.clone(),e:pole.clone(),c:[...h.c],v:new V}}
  const om=nm=='knock'?22:7.2;const ac=W.clone().sub(c.W).multiplyScalar(om*om).addScaledVector(c.v,-2*om*.88);c.v.addScaledVector(ac,dt);c.W.addScaledVector(c.v,dt);const k=1-Math.exp(-dt*7);c.q.slerp(qT,k);c.e.lerp(pole,k).normalize();h.c.forEach((x,i)=>{c.c[i]+=(x-c.c[i])*k});
  // Zwei-Knochen-IK
  const s=r.s.clone();const li=this.lift;s.y+=li*3.2;const D=c.W.clone().sub(s),L=Math.min(D.length(),(r.l1+r.l2)*.995);D.normalize();const ca=(r.l1*r.l1+L*L-r.l2*r.l2)/(2*r.l1*L),sa=Math.sqrt(Math.max(0,1-ca*ca));const pe=c.e.clone().addScaledVector(D,-c.e.dot(D)).normalize();const E=s.clone().addScaledVector(D,r.l1*ca).addScaledVector(pe,r.l1*sa),We=s.clone().addScaledVector(D,L);
  const d1=E.clone().sub(s).normalize(),d2=We.clone().sub(E).normalize(),n1=new V().crossVectors(d1,d2).normalize();const fr=(d,n)=>bas(d,n);const Ru=fr(d1,n1).multiply(fr(r.d1,r.n0).invert());let Rf=fr(d2,n1).multiply(fr(r.d2,r.n0).invert());
  const rel=Rf.clone().invert().multiply(c.q);let tw=2*Math.atan2(new V(rel.x,rel.y,rel.z).dot(r.d2),rel.w);if(tw>Math.PI)tw-=2*Math.PI;if(tw<-Math.PI)tw+=2*Math.PI;Rf.multiply(new Q().setFromAxisAngle(r.d2,tw*.6));
  const set=(b,q,pos)=>{const x=new T.Matrix4().makeRotationFromQuaternion(q),o=r.B[b].p.clone().applyQuaternion(q),e=x.elements,i=r.B[b].i*3;this.bm[i].set(e[0],e[4],e[8],pos.x-o.x);this.bm[i+1].set(e[1],e[5],e[9],pos.y-o.y);this.bm[i+2].set(e[2],e[6],e[10],pos.z-o.z)};
  const cl=r.B.Clavicle.p;set('Clavicle',new Q().setFromAxisAngle(new V(0,0,1),sg*li*.22),cl);set('UpperArm',Ru,s);set('Forearm',Rf,E);set('Hand',c.q,We);
  const ax=new V().crossVectors(r.f0,r.pp).normalize();for(let i=0;i<5;i++){let q=c.q.clone(),pa='Hand',pp=We.clone();const a=i?ax:new V().crossVectors(r.B.Finger01.p.clone().sub(r.B.Finger0.p).normalize(),r.pp).normalize();['','1','2'].forEach((x,j)=>{const b='Finger'+i+x;const pos=r.B[b].p.clone().sub(r.B[pa].p).applyQuaternion(q).add(pp);q=q.clone().multiply(new Q().setFromAxisAngle(a,c.c[i]*(i?[.85,1.05,.75][j]:[.35,.6,.6][j])));set(b,q,pos);pa=b;pp=pos})}
  // Griffpunkt für Requisiten
  const fd=r.f0.clone().applyQuaternion(c.q),pd=r.pp.clone().applyQuaternion(c.q),sd=new V().crossVectors(pd,fd).multiplyScalar(sg).normalize();r.W=We;const g=this.hG[S];if(sc.hand==S){const tr=nm=='tray';const pos=We.clone().addScaledVector(fd,tr?8.5:8.2).addScaledVector(pd,tr?2.2:this.scn.prop=='fork'?2.1:5.2);const up=tr?pd:new V(0,1,0).lerp(sd.y>0?sd:sd.clone().negate(),.6).normalize();const z=new V(0,0,1).addScaledVector(up,-up.z).normalize();g.matrix.makeBasis(new V().crossVectors(up,z),up,z).setPosition(pos)}
  if(S=='L'&&sc.wear?.includes('watch')){const a=new V().crossVectors(pd,fd).normalize();this.wr.matrix.makeBasis(a,pd.clone().negate(),fd.clone().negate()).setPosition(We.clone().addScaledVector(fd,-.6).addScaledVector(pd,.3))}}
 frame(now,dt){const w=this.w,tg={},s=this.spk,sc=this.plan||{};let t=-1;if(!this.def)return;if(this.sct>=0)this.sct+=dt;
  if(s){t=s.clock();this.sct=t;for(const[a,m]of s.d.m)if(t>=a-.18)this.mood=m;if(t>s.d.d+1.2)this.stop()}const T0=this.sct;const on=r=>r&&T0>r[0]&&T0<r[1];
  tg.browDn=.14;for(const[k,v]of Object.entries(MOOD[this.mood]))tg[k]=v;
  let en=0;if(s)for(const[a,b,q]of s.d.p){if(q=='sil'||t<a-.09||t>b+.09)continue;const c=(a+b)/2,h=(b-a)/2+.075,x=Math.max(0,1-Math.abs(t+.025-c)/h),e=x*x*(3-2*x),vow='aaEIOU'.includes(q);tg[q]=Math.max(tg[q]||0,e*(q=='PP'?1:q=='FF'?.85:q=='aa'?.58:vow?.7:.42));if(vow)en=Math.max(en,e)}
  if(s&&tg.PP>.5)for(const v of['aa','E','I','O','U'])if(tg[v])tg[v]*=1-tg.PP*.8;
  if(on(sc.yawn)){const y=Math.sin((T0-sc.yawn[0])/(sc.yawn[1]-sc.yawn[0])*Math.PI);tg.jaw=y*.75;tg.blink=Math.max(tg.blink||0,y*.9);tg.browIn=y*.8}
  if(on(sc.lift)){tg.browL=tg.browR=.8;tg.frown=.4}
  if(now>this.nextB){this.bl=.001;this.nextB=now+2.2+Math.random()*3.8}let bk=0;if(this.bl){this.bl+=dt;const x=this.bl/.2;bk=x<.35?x/.35:Math.max(0,1-(x-.35)/.65);if(x>1)this.bl=0}
  if(this.gaze)this.gzT=this.gaze;else if(now>this.nextG){this.nextG=now+.7+Math.random()*2.2;this.gzT=Math.random()<.65?[0,0]:[(Math.random()-.5)*.45,(Math.random()-.5)*.25]}
  let gx=this.gzT[0],gy=this.gzT[1];const gl=on(sc.look),dn=on(sc.down);const[lx,ly]={left:[-1,0],up:[0,1],down:[0,-1]}[this.side]||[1,0];if(gl){gx=lx*.95;gy=ly?ly*.9:-.15}if(dn){gx=0;gy=-.95}
  const kz=1-Math.exp(-dt*26);this.gz[0]+=(gx-this.gz[0])*kz;this.gz[1]+=(gy-this.gz[1])*kz;const fast=1-Math.exp(-dt*34),slow=1-Math.exp(-dt*6.5);
  for(const n of this.names){const v=tg[n]||0,f=/^(PP|FF|TH|DD|KK|CH|SS|nn|RR|aa|E|I|O|U)$/.test(n);w[n]=(w[n]||0)+(v+(n=='smile'&&this.mood!='s'?this.def?.smile??.28:0)-(w[n]||0))*(f?fast:slow)}
  const W={...w};W.blink=Math.min(1,Math.max(w.blink||0,bk));W.lookL=Math.max(0,this.gz[0]);W.lookR=Math.max(0,-this.gz[0]);W.lookU=Math.max(0,this.gz[1]);W.lookD=Math.max(w.lookD||0,-this.gz[1]);W.browIn=(w.browIn||0)+en*.1;
  for(const o of this.fig.children)if(o.morphTargetInfluences)this.names.forEach((n,i)=>{o.morphTargetInfluences[i]=W[n]||0});
  const z=now,e=TILT[this.mood],sw=[Math.sin(z*.53)*.012+Math.sin(z*1.31)*.007,Math.sin(z*.37+1)*.03+Math.sin(z*.91)*.012,Math.sin(z*.29+2)*.012];const bw=on(sc.bow)?1:0;const kr=1-Math.exp(-dt*5);this.bowA+=(bw-this.bowA)*kr;this.lift+=((on(sc.lift)?1:0)-this.lift)*(1-Math.exp(-dt*9));
  const aim=[e[0]+sw[0]+en*.035+(dn?.24:0)+(gl?-ly*(ly>0?.17:.22):0)+bw*.3,e[1]+sw[1]+(gl?lx*.3:0)+this.gz[0]*.06,e[2]+sw[2]-(gl?lx*.04:0)+(on(sc.lift)?.09:0)];for(let i=0;i<3;i++)this.rot[i]+=(aim[i]-this.rot[i])*kr;
  const R=new T.Euler(...this.rot,'YXZ'),m4=new T.Matrix4().makeRotationFromEuler(R);this.U.headRot.value.setFromMatrix4(m4);this.headG.matrixAutoUpdate=false;this.headG.matrix.makeTranslation(...this.U.piv.value).multiply(m4).multiply(new T.Matrix4().makeTranslation(...this.U.piv.value.clone().negate()));
  this.arm('L',T0,dt,now);this.arm('R',T0,dt,now);if(sc.hold=='both'){const a=this.rig.L.W.clone().add(this.rig.R.W).multiplyScalar(.5);this.both.position.set(a.x,a.y+(this.scn.prop=='pumpkin'?8:7.6),a.z+(this.scn.prop=='parcel'?8.5:9.5));this.both.rotation.set(.04,Math.sin(now*.7)*.03,0)}
  this.root.position.y=Math.sin(z*1.15)*.16;this.root.rotation.y=this.rot[1]*.12;this.root.rotation.x=this.bowA*.10;
  const o=this.out?1:0;if(this.st=='points'){this.U.scat.value+=(o-this.U.scat.value)*(1-Math.exp(-dt*(o?7:3.6)));this.dim=1}else{this.U.scat.value=0;this.dim+=((o?0:1)-this.dim)*(1-Math.exp(-dt*(o?14:5)))}
  this.key.intensity=this.kI*this.dim;this.scene.environmentIntensity=this.eI*(.06+.94*this.dim);this.U.tm.value=now;
  const hy=this.off.y+(this.vy||0);const a=this.asp,dist=(a<.8?246*(.8/a)**.75:246);this.cam.position.set(0,157+hy,dist);this.cam.lookAt(0,152.6+hy,0);this.r.render(this.scene,this.cam)}
}
