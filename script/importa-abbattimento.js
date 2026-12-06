// Aggiunge una o più registrazioni di abbattimento direttamente su Firestore,
// stesso schema usato da saveAbbattimento() in index.html (collezione 'haccp',
// documento 'abbattimenti', campo 'data' = array). Uso: compilare NUOVE_VOCI
// sotto (lette a mano da uno screenshot Cosmo) e lanciare con node.
const https = require('https');

const PROJECT_ID = 'lancora-haccp';
const API_KEY = 'AIzaSyCiq4s0XNvXWe90VU1cYIZ8KyXLJpD3OXM';

// ── Compilare qui, una voce per ciclo letto dagli screenshot ──────────────
// tipo: 'rapido' | 'anisakis' — esito: 'ok' | 'ko'
// inizio/fine: formato "YYYY-MM-DDTHH:MM" (dal testo Cosmo "Inizio:"/"Fine:")
const NUOVE_VOCI = [
  // { prod:'Palamita', tipo:'rapido', inizio:'2026-10-21T15:31', fine:'2026-10-21T16:51', temp:-25.8, op:'—', note:'' },
];

function uid(){ return Math.random().toString(36).slice(2) + Date.now().toString(36); }
function today(){ return new Date().toISOString().slice(0,10); }
function ore(inizio, fine){ return +(((new Date(fine)) - (new Date(inizio))) / 3600000).toFixed(1); }

function getJson(url){
  return new Promise((resolve, reject) => {
    https.get(url, r => { let d=''; r.on('data',c=>d+=c); r.on('end',()=>{ try{ resolve(JSON.parse(d)); }catch(e){ reject(e); } }); }).on('error', reject);
  });
}
function patchJson(url, body){
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const u = new URL(url);
    const req = https.request({ hostname:u.hostname, path:u.pathname+u.search, method:'PATCH',
      headers:{ 'Content-Type':'application/json', 'Content-Length':Buffer.byteLength(data) } }, r=>{
      let d=''; r.on('data',c=>d+=c); r.on('end',()=>{ try{ resolve(JSON.parse(d)); }catch(e){ reject(e); } });
    });
    req.on('error', reject); req.write(data); req.end();
  });
}

// Converte un valore JS in formato campi Firestore REST
function aFirestoreValue(v){
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(aFirestoreValue) } };
  if (typeof v === 'object') return { mapValue: { fields: aFirestoreFields(v) } };
}
function aFirestoreFields(obj){
  const out = {};
  Object.keys(obj).forEach(k => { out[k] = aFirestoreValue(obj[k]); });
  return out;
}
function daFirestoreValue(v){
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return parseInt(v.integerValue, 10);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values||[]).map(daFirestoreValue);
  if ('mapValue' in v) return daFirestoreFields2(v.mapValue.fields||{});
  return null;
}
function daFirestoreFields2(fields){
  const out = {};
  Object.keys(fields).forEach(k => { out[k]=daFirestoreValue(fields[k]); });
  return out;
}

(async () => {
  if (!NUOVE_VOCI.length) { console.log('NUOVE_VOCI è vuoto — compila lo script prima di lanciarlo.'); return; }

  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/haccp/abbattimenti?key=${API_KEY}`;
  const j = await getJson(url);
  const esistenti = (j.fields && j.fields.data) ? daFirestoreValue(j.fields.data) : [];

  const nuove = NUOVE_VOCI.map(v => ({
    id: uid(), date: today(), prod: v.prod, tipo: v.tipo,
    inizio: v.inizio, fine: v.fine, ore: ore(v.inizio, v.fine),
    temp: v.temp, esito: v.esito || 'ok', op: v.op || '—', note: v.note || ''
  }));

  const tutte = [...nuove, ...esistenti]; // nuove in cima, come fa l'app (unshift)

  const body = { fields: { data: aFirestoreValue(tutte) } };
  await patchJson(url + '&updateMask.fieldPaths=data', body);

  console.log('Aggiunte', nuove.length, 'registrazioni. Totale ora:', tutte.length);
  nuove.forEach(n => console.log(' -', n.prod, n.tipo, n.temp+'°C', n.ore+'h', n.esito));
})();
