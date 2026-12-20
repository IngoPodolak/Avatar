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
 if(w.screens?.length&&!w.screens.some(s=>s==c.screen||s==c.device)||!among(w.groups,c.group)||!among(w.scenes,c.scene)||!among(w.avatars,c.avatar)||!among(w.displays,c.display))return false;
 if(w.after||w.before){const t=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0'),a=w.after||'00:00',b=w.before||'24:00';if(a<=b?t<a||t>=b:t<a&&t>=b)return false}
 if(w.entity&&w.state!=null&&w.state!==''){const s=hass?.states?.[w.entity]?.state;if(s==null||!String(w.state).split(',').some(x=>x.trim().toLowerCase()==s.toLowerCase()))return false}
 return true}
// last: zuletzt gezeigte Einblendung; current: läuft gerade dasselbe Gespräch, bleibt sie stehen
export function pick(rules,c,hass,last,current){const fit=l=>c.kind!='talk'||HISTORY.includes(l)==!!c.typed;let L=[];const r=(rules||[]).find(r=>matches(r,c,hass)&&(L=r.layouts.filter(fit)).length);if(!r)return{layout:c.kind=='talk'?(c.typed?(c.screen=='large'?'sidebar':'popup'):'capsule'):'notice',rule:null};
 if(current&&L.includes(current))return{layout:current,rule:r};const o=L.length>1?L.filter(l=>l!=last):L;return{layout:o[Math.random()*o.length|0]||L[0],rule:r}}
// Verabschiedung, Dank oder „das war's“: nur wenn der Satz aus nichts anderem besteht
const BYE=/\b(danke(schön|sehr)?|dank|tschüss(i|chen)?|tschau|ciao|servus|adieu|auf wieder(sehen|hören)|bis (später|bald|dann|morgen|nachher|zum nächsten mal)|gute nacht|schönen (abend|tag|feierabend)|schönes wochenende|mach'?s gut|machen sie'?s gut|das (war|wär|wäre|ist)'?s?( dann| jetzt)?( auch)?( schon)? ?(alles|es)?|(ich bin|wir sind) (fertig|durch)|(mehr|sonst|weiter)( \w+){0,3} nichts( mehr)?|(das )?gespräch (beenden|ist (zu ende|beendet|vorbei))|beende das gespräch|ende|schluss|feierabend|fertig|thanks|thank you|goodbye|bye( bye)?|good night|see you( later| soon| tomorrow)?|that'?s (all|it)|(i am|i'm|we are|we're) done|end (the )?conversation)\b/gi;
const FILL=/^(ok|okay|gut|super|prima|perfekt|toll|klasse|wunderbar|alles|klar|nein|nö|nee|dann|noch|jetzt|für|heute|erstmal|erst|mal|die|deine|ihre|hilfe|dir|ihnen|euch|dich|sie|es|vielen|herzlichen|lieben|besten|schönen|schön|einen|sehr|und|auch|also|na|ja|so|mein|lieber|reicht|war|the|very|much|your|help|for|no|great|that|is|all|and|a|lot|avatar)$/i;
export function farewell(text,name=''){const t=String(text||'').toLowerCase().replace(/ß/g,'ss').replace(/[’`´]/g,"'").replace(/[.,!?;:…„“"–-]+/g,' ').replace(/\s+/g,' ').trim();if(!t||t.length>120)return false;const r=t.replace(BYE,' ').trim();if(r==t)return false;
 // „Ja, danke“ ist eine Antwort auf eine Frage, kein Abschied
 if(/^(ja|yes|gerne?)\b/.test(t)&&/^(ja|yes|gerne?)[ ]*(bitte |gerne )?(danke|thanks)/.test(t))return false;const n=name.toLowerCase();return r.split(/\s+/).filter(Boolean).every(w=>FILL.test(w)||w==n)}
