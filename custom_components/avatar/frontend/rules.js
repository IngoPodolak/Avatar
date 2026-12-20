// Dynamische Regeln: welche Einblendung passt gerade? Die erste passende Regel gewinnt.
export const LAYOUTS={bubble:['Große Blase','Big bubble'],popup:['Popup mit Chat','Popup with chat'],capsule:['Kapsel unten','Capsule at the bottom'],island:['Kapsel oben','Capsule at the top'],corner:['In der Ecke','In the corner'],sidebar:['Seitenleiste','Sidebar'],controls:['Antwort mit Reglern','Answer with controls'],full:['Vollbild-Gespräch','Full screen'],ring:['Lichtring','Ring of light'],notice:['Meldung von unten','Notice from below']};
// Ansichten mit Verlauf gehören zum Schreiben, alle anderen zum Sprechen
export const HISTORY=['popup','sidebar'];
export const screenOf=(w,h)=>w<600||h<380?'phone':w>=1500?'large':'tablet';
const yes=(want,is)=>!want||(want=='yes')==!!is,among=(l,v)=>!l?.length||l.includes(v);
export function matches(rule,c,hass,now=new Date()){const w=rule.when||{};if(rule.enabled===false||!rule.layouts?.length)return false;
 if(w.kind&&w.kind!=c.kind)return false;if(w.turns&&(c.turns||0)<w.turns)return false;
 if(!yes(w.devices,c.devices)||!yes(w.buttons,c.buttons)||!yes(w.typed,c.typed))return false;
 if(w.text_min&&(c.length||0)<w.text_min)return false;if(w.text_max&&(c.length||0)>w.text_max)return false;
 if(!among(w.screens,c.screen)||!among(w.groups,c.group)||!among(w.scenes,c.scene)||!among(w.avatars,c.avatar)||!among(w.displays,c.display))return false;
 if(w.after||w.before){const t=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0'),a=w.after||'00:00',b=w.before||'24:00';if(a<=b?t<a||t>=b:t<a&&t>=b)return false}
 if(w.entity&&w.state!=null&&w.state!==''){const s=hass?.states?.[w.entity]?.state;if(s==null||!String(w.state).split(',').some(x=>x.trim().toLowerCase()==s.toLowerCase()))return false}
 return true}
// last: zuletzt gezeigte Einblendung; current: läuft gerade dasselbe Gespräch, bleibt sie stehen
export function pick(rules,c,hass,last,current){const fit=l=>c.kind!='talk'||HISTORY.includes(l)==!!c.typed;let L=[];const r=(rules||[]).find(r=>matches(r,c,hass)&&(L=r.layouts.filter(fit)).length);if(!r)return{layout:c.kind=='talk'?(c.typed?(c.screen=='large'?'sidebar':'popup'):'capsule'):'notice',rule:null};
 if(current&&L.includes(current))return{layout:current,rule:r};const o=L.length>1?L.filter(l=>l!=last):L;return{layout:o[Math.random()*o.length|0]||L[0],rule:r}}
