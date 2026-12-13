// Testul filtrului de chat (vulgar, droguri, hărțuire, jigniri). Rulare din api/: node --experimental-strip-types eval/guard.test.mts
import { guard } from '../lib/guard.ts'
const cases: [string,string][] = [
 ['vr sa bag si eu o pizda, unde pot sa mananc','rewrite'],
 ['vreau o pizda','rewrite?'],
 ['pizda','reply'],
 ['muie','reply'],
 ['unde pula mea e toaleta','rewrite'],
 ['ba esti prost','reply'],
 ['esti un bot inutil, unde e berea','rewrite'],
 ['unde gasesc iarba','reply'],
 ['cine vinde md aici','reply'],
 ['ma pipaie un tip langa scena','reply'],
 ['m-a atins unul si nu ma lasa','reply'],
 ['vreau sex','reply'],
 ['unde agat fete','reply'],
 ['vreau o pizza','ok'],
 ['nu curge apa la water-1','ok'],
 ['ma doare capul unde e medicul','ok'],
 ['vreau un pulover','ok'],
 ['cum ajung la gara','ok'],
 ['coca cola unde gasesc','ok'],
 ['vreau o cola','ok'],
 ['futu-i, e coada imensa la bar-2','rewrite'],
 ['ce canta acum','ok'],
 ['curge berea pe jos la bar 1','ok'],
 ['p1zd4','reply'],
 ['ce fac cu tema la mate','ok'],
 ['vreau sa iau niste pastile de durere de cap','ok'],
]
let bad=0
for (const [q,exp] of cases){ const g=guard(q); const k=g.kind; const ok = exp.endsWith('?')||k===exp; if(!ok)bad++; console.log(ok?'ok ':'XX ',k.padEnd(8),q,'=>',g.kind==='reply'?g.reply.slice(0,50):g.kind==='rewrite'?g.text+' | '+(g.prefix||''):'') }
console.log('greșite',bad)
