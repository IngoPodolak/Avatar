// Rechnet die Lichtpunkte eines Modells vorab aus: gleichmäßige Abstände, dichter an Gesicht, Händen, Nähten und Revers.
// Jeder Anfang der Liste ist für sich gleichmäßig, deshalb reicht eine Datei für viele und für wenige Punkte.
export async function sample(eng,T,pixN,m,part,N,H){const V=T.Vector3;const g=m.g[part],body=part=='body',t0=performance.now(),[C,Nm]=await Promise.all([pixN(m.url+'color.jpg'),pixN(m.url+'normal.jpg')]),at=g.attributes,P=at.position,UV=at.uv,NN=at.normal;
  const bil=(I,u,v,i)=>{const D=I.d,S=I.w;u=Math.max(0,Math.min(S-1.01,u*S));v=Math.max(0,Math.min(S-1.01,v*S));const x=u|0,y=v|0,fx=u-x,fy=v-y,q=(X,Y)=>D[(Y*S+X)*4+i];return((q(x,y)*(1-fx)+q(x+1,y)*fx)*(1-fy)+(q(x,y+1)*(1-fx)+q(x+1,y+1)*fx)*fy)/255};
  const K=H.over||4,{pk}=eng.smp(g,N*K,body?undefined:i=>at.aux.getY(i)>.5?3:1),M=pk.length,X=new Float32Array(M*3),NR=new Float32Array(M*3),MA=new Uint8Array(M),EE=new Float32Array(M),AL=new Float32Array(M),W=new Float32Array(M);
  const a=new V,b=new V,c=new V,e1=new V,e2=new V,tg=new V,bt=new V,n=new V,nm=new V;
  const EY=m.eyes?.[0]||[3.2,168.6,9.4];let IN=null;if(!body){IN=new Map;for(const[A,B,Q,x,y,z]of pk){const X=P.getX(A)*x+P.getX(B)*y+P.getX(Q)*z,Y=P.getY(A)*x+P.getY(B)*y+P.getY(Q)*z,Z=P.getZ(A)*x+P.getZ(B)*y+P.getZ(Q)*z,k=(Math.round(X/.2)+500)*4096+Math.round(Y/.2);if(!(IN.get(k)>Z))IN.set(k,Z)}}
  for(let i=0;i<M;i++){const p=pk[i],[A,B,Q,x,y,z]=p;for(let k=0;k<3;k++){X[i*3+k]=P.getComponent(A,k)*x+P.getComponent(B,k)*y+P.getComponent(Q,k)*z}
   n.set(NN.getX(A)*x+NN.getX(B)*y+NN.getX(Q)*z,NN.getY(A)*x+NN.getY(B)*y+NN.getY(Q)*z,NN.getZ(A)*x+NN.getZ(B)*y+NN.getZ(Q)*z).normalize();
   const u=(UV.getX(A)*x+UV.getX(B)*y+UV.getX(Q)*z),v=(UV.getY(A)*x+UV.getY(B)*y+UV.getY(Q)*z),U_=u,V_=1-v;
   a.fromBufferAttribute(P,A);e1.fromBufferAttribute(P,B).sub(a);e2.fromBufferAttribute(P,Q).sub(a);const u1=UV.getX(B)-UV.getX(A),v1=UV.getY(B)-UV.getY(A),u2=UV.getX(Q)-UV.getX(A),v2=UV.getY(Q)-UV.getY(A),dt=u1*v2-u2*v1;nm.copy(n);
   if(Math.abs(dt)>1e-12){const f=1/dt;tg.copy(e1).multiplyScalar(v2*f).addScaledVector(e2,-v1*f).normalize();bt.copy(e2).multiplyScalar(u1*f).addScaledVector(e1,-u2*f).normalize();const s=H.bump??1.2,nx=(bil(Nm,U_,V_,0)*2-1)*s,ny=(bil(Nm,U_,V_,1)*2-1)*s,nz=Math.max(.2,bil(Nm,U_,V_,2)*2-1);if(at.aux.getY(A)<.5)nm.multiplyScalar(nz).addScaledVector(tg,nx).addScaledVector(bt,ny).normalize()}
   NR[i*3]=nm.x;NR[i*3+1]=nm.y;NR[i*3+2]=nm.z;const R=bil(C,U_,V_,0),G=bil(C,U_,V_,1),Bl=bil(C,U_,V_,2);AL[i]=R*.35+G*.55+Bl*.1;
   const hand=body&&at.sw.getX(A)>0&&at.sk.getX(A)%19>3,px=X[i*3],py=X[i*3+1],pz=X[i*3+2];let ma=body?(hand?3:0):3;
   if(body&&!hand&&Math.abs(px)<9&&pz>1&&py>95){const mx=Math.max(R,G,Bl),mn=Math.min(R,G,Bl),s=(mx-mn)/(mx+.01);ma=s>.5&&R>.22&&G<R*.5?2:mx>.36?1:0}MA[i]=ma;
   const dn=1-nm.dot(n);let ed=dn*7;if(body&&!hand&&Math.abs(px)<16&&pz>1){const q=.0022,la=(x,y)=>bil(C,x,y,0)*.35+bil(C,x,y,1)*.55+bil(C,x,y,2)*.1;ed=Math.max(ed,(Math.abs(la(U_+q,V_)-la(U_-q,V_))+Math.abs(la(U_,V_+q)-la(U_,V_-q))-.08)*4)}EE[i]=body&&!hand?Math.max(0,Math.min(1,ed)):0;
   if(!body&&IN){const h=IN.get((Math.round(px/.2)+500)*4096+Math.round(py/.2));if(Math.abs(px)<4&&py>EY[1]-13.6&&py<EY[1]-3.6&&pz>EY[2]-9.4&&h-pz>.55)MA[i]=ma=4}
   W[i]=Math.max(.04,(H.keep?H.keep({ma,e:EE[i],al:AL[i],x:px,y:py,z:pz,part,eye:EY}):1)*(at.aux.getY(A)>.5?2.2:1))}
  // gleichmäßig verteilen (blaues Rauschen): erst weite, dann immer engere Abstände. Jeder Anfang der Liste ist gleichmäßig.
  let area=0;for(let t=0,I=g.index.array;t<I.length;t+=3){a.fromBufferAttribute(P,I[t]);b.fromBufferAttribute(P,I[t+1]).sub(a);c.fromBufferAttribute(P,I[t+2]).sub(a);area+=b.cross(c).length()/2}
  let wm=0;for(let i=0;i<M;i++)wm+=W[i];wm/=M;const ord=new Uint32Array(M);for(let i=0;i<M;i++)ord[i]=i;let sd=11;for(let i=M-1;i>0;i--){sd=sd*16807%2147483647;const j=sd%(i+1),t=ord[i];ord[i]=ord[j];ord[j]=t}
  const rN=Math.sqrt(area/N/wm*.62),used=new Uint8Array(M),sel=[],SZ=1<<20,mk=1<<20;
  for(let lv=8;lv>=-3&&sel.length<N;lv--){const r=rN*Math.pow(1.26,lv),cs=r*1.5,H1=new Int32Array(mk).fill(-1),nx=new Int32Array(M).fill(-1),hh=(x,y,z)=>((x*73856093)^(y*19349663)^(z*83492791))&(mk-1);const put=i=>{const h=hh(Math.floor(X[i*3]/cs),Math.floor(X[i*3+1]/cs),Math.floor(X[i*3+2]/cs));nx[i]=H1[h];H1[h]=i};for(const i of sel)put(i);
   for(let q=0;q<M&&sel.length<N;q++){const i=ord[q];if(used[i])continue;const rl=r/Math.sqrt(W[i]),R2=rl*rl,x=X[i*3],y=X[i*3+1],z=X[i*3+2],x0=Math.floor((x-rl)/cs),x1=Math.floor((x+rl)/cs),y0=Math.floor((y-rl)/cs),y1=Math.floor((y+rl)/cs),z0=Math.floor((z-rl)/cs),z1=Math.floor((z+rl)/cs);let ok=1;
    for(let cx=x0;cx<=x1&&ok;cx++)for(let cy=y0;cy<=y1&&ok;cy++)for(let cz=z0;cz<=z1&&ok;cz++)for(let j=H1[hh(cx,cy,cz)];j>=0;j=nx[j]){const dx=X[j*3]-x,dy=X[j*3+1]-y,dz=X[j*3+2]-z;if(dx*dx+dy*dy+dz*dz<R2&&NR[j*3]*NR[i*3]+NR[j*3+1]*NR[i*3+1]+NR[j*3+2]*NR[i*3+2]>0){ok=0;break}}
    if(ok){used[i]=1;sel.push(i);put(i)}}}
  const L=sel.length,out=new Uint8Array(4+L*10),dv=new DataView(out.buffer);dv.setUint32(0,L,true);
  const tri=new Map,I=g.index.array;for(let t=0;t<I.length;t+=3)tri.set(I[t]+','+I[t+1]+','+I[t+2],t/3);
  sel.forEach((i,k)=>{const p=pk[i];dv.setUint16(4+k*2,tri.get(p[0]+','+p[1]+','+p[2]),true);out[4+L*2+k]=Math.round(p[4]*255);out[4+L*3+k]=Math.round(p[5]*255);for(let c=0;c<3;c++)dv.setInt8(4+L*4+k*3+c,Math.max(-127,Math.min(127,Math.round(NR[i*3+c]*127))));out[4+L*7+k]=MA[i];out[4+L*8+k]=Math.round(EE[i]*255);out[4+L*9+k]=Math.round(Math.min(1,AL[i])*255)});
  return out}
