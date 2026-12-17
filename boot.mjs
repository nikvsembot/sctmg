// Sign-in, saving and pictures. Everything personal lives in the owner's own folder in Firebase
// (users/{uid}/sctmg_*), never in this public repository. Same Firebase project as Deckscan.
import * as fb from './vendor/fb.mjs';
import { run } from './app.mjs';
import { cutOut } from './cut.mjs';

// Public identifiers that every Firebase web page ships; the data is protected by Firestore rules.
const CONFIG = { apiKey: 'AIzaSyBU7MMlOlnaEP54MyBghHNTVVuOBwy6srU', authDomain: 'deckscan-d64e8.firebaseapp.com', projectId: 'deckscan-d64e8', appId: '1:175405784113:web:015a7971643aa2b35f8910' };
const $ = i => document.getElementById(i), NAME = 'sctmg', COLS = ['units', 'boxes', 'news'];

/* pictures: kept on this phone in IndexedDB, and in the owner's Firebase folder for a new phone */
const idb = new Promise((ok, no) => { const r = indexedDB.open('sctmg-pictures', 1); r.onupgradeneeded = () => r.result.createObjectStore('pics'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) });
const store = async (mode, f) => { const d = await idb; return new Promise((ok, no) => { const t = d.transaction('pics', mode), q = f(t.objectStore('pics')); t.oncomplete = () => ok(q?.result); t.onerror = () => no(t.error) }) };
const urls = new Map();
const keep = (n, blob) => { if (urls.has(n)) URL.revokeObjectURL(urls.get(n)); urls.set(n, URL.createObjectURL(blob)) };
async function loadLocal() { const [ks, vs] = await Promise.all([store('readonly', s => s.getAllKeys()), store('readonly', s => s.getAll())]); ks.forEach((k, i) => keep(k, vs[i])) }

let auth, fsdb, uid = '';
const col = c => fb.collection(fsdb, 'users', uid, 'sctmg_' + c), ref = (c, id) => fb.doc(fsdb, 'users', uid, 'sctmg_' + c, id);
const safe = n => n.replace(/\//g, '~');
/* a save counts as done once it is on the phone; Firebase sends it on by itself when there is internet */
const sent = p => { let bad; const q = p.catch(e => { bad = e; throw e }); q.catch(() => {}); return Promise.race([q, new Promise(r => setTimeout(r, 1200))]).then(() => { if (bad) throw bad }) };
const db = {
  collection: c => ({
    doc: () => ({ id: fb.doc(col(c)).id }),
    onSnapshot: (ok, no) => fb.onSnapshot(col(c), { includeMetadataChanges: true }, s => ok({ empty: s.empty, metadata: { fromCache: s.metadata.fromCache }, docs: s.docs.map(d => ({ id: d.id, data: () => d.data() })) }), no),
  }),
  doc: p => { const i = p.indexOf('/'), r = ref(p.slice(0, i), p.slice(i + 1)); return { set: v => sent(fb.setDoc(r, v)), update: v => sent(fb.updateDoc(r, v)), delete: () => sent(fb.deleteDoc(r)) } },
};
/* Pictures are saved on the phone first, so they show at once. They go to Firebase in the background, and what is
   not sent yet is remembered, so closing the app in the middle is fine. */
let app, sending = false, cloudOnce;
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch {} return null };
const upKey = () => 'sctmg.up.' + uid, verKey = () => 'sctmg.pics.' + uid;
const waiting = () => { try { return JSON.parse(ls(upKey())) || [] } catch { return [] } };
const setWaiting = l => ls(upKey(), l.length ? JSON.stringify([...new Set(l)]) : null);
async function keepPics(list) {
  for (const [, blob] of list) if (blob.size > 1e6) throw Object.assign(Error('That picture is too big.'), { code: 'too_big' });
  await store('readwrite', s => { for (const [n, blob] of list) s.put(blob, n) });
  for (const [n, blob] of list) { keep(n, blob); dropCut(n) }
  setWaiting([...waiting(), ...list.map(x => x[0])]); sendPics();
}
async function sendPics() {
  if (sending) return; sending = true; let shared = false;
  const busy = new Set(), one = async () => {
    for (let n; (n = waiting().find(x => !busy.has(x)));) {
      busy.add(n); const blob = await store('readonly', s => s.get(n));
      if (blob) await fb.setDoc(ref('pics', safe(n)), { n, t: blob.type, b: fb.Bytes.fromUint8Array(new Uint8Array(await blob.arrayBuffer())) });
      if (!n.startsWith('own/')) shared = true;
      setWaiting(waiting().filter(x => x !== n)); busy.delete(n); app?.sync();
    }
  };
  try { await Promise.all([one(), one(), one()]); if (shared && !waiting().length) { const v = Date.now(); await fb.setDoc(ref('meta', 'pics'), { v }); ls(verKey(), String(v)) } } catch {}
  sending = false;
}
const assets = { async upload(blob) { const id = fb.doc(col('pics')).id; await keepPics([['own/' + id, blob]]); return { id } } };
const take = async d => { const v = d.data(); if (!v?.n) return false; const blob = new Blob([v.b.toUint8Array()], { type: v.t }); await store('readwrite', q => q.put(blob, v.n)); keep(v.n, blob); dropCut(v.n); return true };
/* a new phone, or a newer set of pictures: fetch them all once. Later only what is missing. */
async function loadCloud() {
  if (waiting().length) return 0;
  const m = await fb.getDoc(ref('meta', 'pics')), v = m.exists() ? String(m.data().v) : ''; if (!v || v === ls(verKey())) return 0;
  let k = 0; for (const d of (await fb.getDocs(col('pics'))).docs) if (await take(d)) k++;
  ls(verKey(), v); return k;
}
const asked = new Set;
const picURL = n => { const u = urls.get(n); if (!u && uid && !asked.has(n)) { asked.add(n); (async () => { await cloudOnce; if (urls.has(n)) return; const d = await fb.getDoc(ref('pics', safe(n))); if (d.exists() && await take(d)) app?.redraw() })().catch(() => {}) } return u || '' };

/* models cut off their white background: made on this phone, kept on this phone, never sent */
const CUT = 'cut1/', cutFailed = new Set, cutList = new Map; let cutting = false;
const cutURL = f => urls.get(CUT + f) || '';
const dropCut = n => { const k = CUT + n; cutFailed.delete(n); if (urls.has(k)) { URL.revokeObjectURL(urls.get(k)); urls.delete(k); store('readwrite', s => s.delete(k)).catch(() => {}) } };
async function makeCuts(list) {
  for (const [f, w] of list) if (urls.has(f) && !urls.has(CUT + f) && !cutFailed.has(f)) cutList.set(f, w);
  if (cutting) return; cutting = true;
  for (let x; (x = [...cutList].at(-1));) { // the page you look at goes first
    const [f, w] = x; cutList.delete(f);
    try { const b = await cutOut(await store('readonly', s => s.get(f)), w); await store('readwrite', s => s.put(b, CUT + f)).catch(() => {}); keep(CUT + f, b); app?.redraw() } catch { cutFailed.add(f) }
    await new Promise(r => setTimeout(r, 30));
  }
  cutting = false;
}

/* one file holds the whole collection, with or without the pictures */
const b64 = async blob => { const a = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s) };
async function importFile(file, say) {
  let d; try { d = JSON.parse(await file.text()) } catch { throw Error('That is not a collection file.') }
  if (d?.app !== 'sctmg' || !d.units || !d.boxes) throw Error('That is not a collection file.');
  say('Saving the pictures');
  await keepPics(Object.entries(d.pics || {}).map(([n, v]) => { const raw = atob(v.b), a = new Uint8Array(raw.length); for (let k = 0; k < raw.length; k++) a[k] = raw.charCodeAt(k); return [n, new Blob([a], { type: v.t })] }));
  say('Saving your models');
  for (const c of COLS) { const es = Object.entries(d[c] || {}); for (let k = 0; k < es.length; k += 100) { const w = fb.writeBatch(fsdb); for (const [id, v] of es.slice(k, k + 100)) w.set(ref(c, id), v); await sent(w.commit()) } }
}
async function backup(data, withPics) {
  const pics = {}; if (withPics) for (const [k, blob] of await Promise.all([store('readonly', s => s.getAllKeys()), store('readonly', s => s.getAll())]).then(([a, b]) => a.map((x, i) => [x, b[i]]).filter(([x]) => !x.startsWith(CUT)))) pics[k] = { t: blob.type, b: await b64(blob) };
  const a = document.createElement('a'), d = new Date(); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'sctmg', v: 1, ...data, pics })], { type: 'application/json' }));
  a.download = `my-models-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
/* release news is public and comes with the app; what was read is remembered in the owner's folder */
const readNews = () => fetch('data/news.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).catch(() => ({}));

const show = html => { $('main').innerHTML = html };
const page = (h, p, btns) => show(`<div class="head"><h1>${h}</h1></div><div class="say" id="gate"><p style="font-size:19px">${p}</p><div class="gb">${btns}</div><p id="gm" role="status"></p></div>`);
function signInPage(err) {
  document.body.classList.add('gate');
  page('My models', 'Sign in with the same Google account as Deckscan. Then your models follow you to any phone or computer.', '<a class="b k w" id="deck" href="/deckscan/#settings">Sign in on Deckscan, then come back</a><button class="b w" id="pop">Sign in here (computer)</button><button class="b w" id="again">I am signed in, try again</button>');
  $('gm').textContent = err || ''; $('again').onclick = () => { localStorage.removeItem('sctmg.out'); location.reload() };
  $('deck').onclick = () => localStorage.removeItem('sctmg.out');
  $('pop').onclick = () => fb.signInWithPopup(auth, new fb.GoogleAuthProvider(), fb.browserPopupRedirectResolver).catch(e => { $('gm').textContent = /closed|cancel/i.test(e.code || '') ? '' : 'Sign-in did not work here. Use the button above.' });
}
const pickFile = (then) => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = () => i.files[0] && then(i.files[0]); i.click() };
function emptyPage(begin) {
  document.body.classList.add('gate');
  page('Welcome', 'Your list is empty. Load your collection file and everything is here at once: models, poses, orders and pictures.', '<button class="b k w" id="load">Load my collection file</button><button class="b w" id="none">Start empty</button>');
  $('load').onclick = () => pickFile(async f => { document.querySelectorAll('.gb button').forEach(b => b.disabled = true); try { await importFile(f, t => { const e = $('gm'); if (e) e.textContent = t }); begin() } catch (e) { $('gm').textContent = e.message || 'That did not work. Try again.'; document.querySelectorAll('.gb button').forEach(b => b.disabled = false) } });
  $('none').onclick = begin;
}

let started = false;
async function enter(user) {
  if (started) return; started = true; uid = user.uid; await loadLocal().catch(() => {});
  const begin = () => { document.body.classList.remove('gate'); app.start() };
  app = run({ db, cut: cutURL, makeCuts, left: () => waiting().length, assets, pic: picURL, readNews, email: user.email || '', backup, importFile, pickFile, signOut: async () => { localStorage.setItem('sctmg.out', '1'); await fb.signOut(auth); location.reload() } });
  // is there anything yet? the phone's own copy answers first, then Firebase
  let first; const late = setTimeout(() => page('My models', 'Still connecting. It opens by itself when there is internet.', '<button class="b k w" onclick="location.reload()">Try again</button>'), 9000);
  try { first = await new Promise((ok, no) => { const stop = fb.onSnapshot(col('units'), { includeMetadataChanges: true }, s => { if (!s.empty || !s.metadata.fromCache) { stop(); ok(!s.empty) } }, no) }) }
  catch (e) { clearTimeout(late); return page('My models', 'Your Google account is signed in, but the saved list could not be opened (' + String(e.code || e.message).replace(/[^\w /-]/g, '') + ').', '<button class="b k w" onclick="location.reload()">Try again</button>') }
  clearTimeout(late);
  if (!first) return emptyPage(begin);
  begin(); sendPics(); cloudOnce = loadCloud().then(k => { if (k) app.redraw() }, () => {});
}
(async () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.storage?.persist?.().catch(() => {});
  const app = fb.initializeApp(CONFIG, NAME); auth = fb.initializeAuth(app, { persistence: fb.browserLocalPersistence });
  try { fsdb = fb.initializeFirestore(app, { localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }) }) } catch { fsdb = fb.initializeFirestore(app, {}) }
  await auth.authStateReady();
  if (!auth.currentUser && !localStorage.getItem('sctmg.out')) { // Deckscan lives on the same address: if it is signed in, use that sign-in
    try { const deck = fb.initializeAuth(fb.initializeApp(CONFIG), { persistence: fb.browserLocalPersistence }); await deck.authStateReady(); if (deck.currentUser) await fb.updateCurrentUser(auth, deck.currentUser) } catch {}
  }
  fb.onAuthStateChanged(auth, u => u ? enter(u) : signInPage());
})().catch(e => page('My models', 'The app could not start. ' + String(e.message || e).replace(/[<>&]/g, ''), '<button class="b k w" onclick="location.reload()">Try again</button>'));
