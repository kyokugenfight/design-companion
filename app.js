/* Design Companion: pocket game design workstation.
   Local first: everything is saved in IndexedDB on this device, then synced to a
   private GitHub repository (app/records.json). Game data (game/snapshot.json)
   and the asset audit (game/assets.json) are built on the PC and only read here. */
'use strict';
(() => {
const VERSION = '1.1.0';
const REC_PATH = 'app/records.json', SNAP_PATH = 'game/snapshot.json', ASSET_PATH = 'game/assets.json', ART_PATH = 'game/art.json';
const STATUSES = ['inbox', 'idea', 'ready', 'implemented', 'verified', 'archived'];
const ST_LABEL = {inbox: 'Inbox', idea: 'Idea', ready: 'Ready', implemented: 'Implemented', verified: 'Verified', archived: 'Archived'};
const ST_TAG = {inbox: '', idea: 'blue', ready: 'gold', implemented: 'pos', verified: 'pos', archived: ''};
const KIND_LABEL = {note: 'Note', encounter: 'Encounter', draft: 'Draft', change: 'Data change', asset: 'Asset'};
const NOTE_TYPES = ['idea', 'bug', 'balance', 'task', 'feedback'];
const DRAFT_TYPES = ['scene', 'dialogue', 'description', 'note'];
const MECHANICS = ['Push', 'Pull', 'Break', 'Trouble event', 'Stage event', 'Countdown', 'Summons', 'Timeline trap', 'Buffs', 'Debuffs', 'Distracted', 'Stripping'];
const ASSET_CATS = ['Outfit picture', 'Thumbnail', 'Battle sprite', 'Map sprite', 'Face', 'CG', 'Expression', 'Background', 'Other'];
const DB_KINDS = [['outfits', 'Outfits'], ['underwear', 'Underwear'], ['states', 'States'], ['skills', 'Skills'], ['actors', 'Characters'], ['enemies', 'Enemies'], ['troops', 'Troops'], ['items', 'Items'], ['weapons', 'Weapons']];
const PARAMS = ['MHP', 'MMP', 'ATK', 'DEF', 'MAT', 'MDF', 'AGI', 'LUK'];
const XP = ['Hit', 'Evasion', 'Crit', 'Crit evasion', 'Magic evasion', 'Magic reflect', 'Counter', 'HP regen', 'MP regen', 'TP regen'];
const SP = ['Aggro', 'Guard', 'Recovery', 'Item effect', 'MP cost', 'TP charge', 'Phys. damage taken', 'Magic damage taken', 'Floor damage', 'EXP'];
const EDITABLE = {
  outfits: [['name', 'Name', 'text'], ['description', 'Description', 'area'], ['params', 'Stats', 'params'], ['note', 'Note tags', 'note']],
  underwear: [['name', 'Name', 'text'], ['description', 'Description', 'area'], ['params', 'Stats', 'params'], ['note', 'Note tags', 'note']],
  weapons: [['name', 'Name', 'text'], ['description', 'Description', 'area'], ['params', 'Stats', 'params'], ['note', 'Note tags', 'note']],
  states: [['name', 'Name', 'text'], ['note', 'Note tags', 'note']],
  skills: [['name', 'Name', 'text'], ['description', 'Description', 'area'], ['mpCost', 'MP cost', 'num'], ['tpCost', 'TP cost', 'num'], ['damage.formula', 'Damage formula', 'mono'], ['note', 'Note tags', 'note']],
  actors: [['name', 'Name', 'text'], ['nickname', 'Nickname', 'text'], ['profile', 'Profile', 'area'], ['note', 'Note tags', 'note']],
  enemies: [['name', 'Name', 'text'], ['params', 'Stats', 'params'], ['note', 'Note tags', 'note']],
  items: [['name', 'Name', 'text'], ['description', 'Description', 'area'], ['price', 'Price', 'num'], ['note', 'Note tags', 'note']],
  troops: [['name', 'Name', 'text']]
};

// ---------- utilities ----------
const $ = s => document.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const getPath = (o, p) => p.split('.').reduce((a, k) => a == null ? undefined : a[k], o);
function setPath(o, p, v) { const ks = p.split('.'); let a = o; ks.slice(0, -1).forEach((k, i) => { if (a[k] == null) a[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; a = a[k]; }); a[ks[ks.length - 1]] = v; }
const when = t => { if (!t) return 'never'; const d = new Date(t), n = new Date(); const hm = d.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}); return d.toDateString() === n.toDateString() ? hm : d.toLocaleDateString([], {month: 'short', day: 'numeric'}) + ' ' + hm; };
const firstLine = t => String(t || '').trim().split('\n')[0].slice(0, 90);
const words = t => (String(t || '').trim().match(/\S+/g) || []).length;
function b64enc(str) { const bytes = new TextEncoder().encode(str); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); }
function b64dec(b64) { const bin = atob(String(b64).replace(/\s/g, '')); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return new TextDecoder().decode(bytes); }

// ---------- storage: IndexedDB key-value, localStorage fallback ----------
const store = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('design-companion', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  async function get(k) { try { const d = await open(); return await new Promise((res, rej) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); } catch (e) { try { return JSON.parse(localStorage.getItem('dc.' + k) || 'null'); } catch (e2) { return null; } } }
  async function set(k, v) { try { const d = await open(); await new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); } catch (e) { try { localStorage.setItem('dc.' + k, JSON.stringify(v)); } catch (e2) {} } }
  return {get, set};
})();

let installEvt = null, updateReady = false, waitingSW = null;
const S = {records: {}, snapshot: null, assets: null, art: null, artidx: {}, cfg: {owner: '', repo: '', branch: 'main', token: ''}, sync: {dirty: false, lastSync: 0, error: '', snapSha: '', assetSha: '', artSha: '', busy: false}};
const ui = {tab: 'today', rec: null, db: null, dbKind: 'outfits', dbQ: '', qStatus: 'idea', qKind: 'all', designSeg: 'encounter', dataSeg: 'db', showOk: false, last: null, sheet: null, confirm: null};
const persist = k => store.set(k, k === 'ui' ? {tab: ui.tab, dbKind: ui.dbKind, qStatus: ui.qStatus, qKind: ui.qKind, designSeg: ui.designSeg, dataSeg: ui.dataSeg, last: ui.last, rec: ui.rec} : S[k]);

// ---------- game data helpers ----------
const items = k => (S.snapshot && S.snapshot[k]) || [];
const sys = () => (S.snapshot && S.snapshot.system) || {};
const byId = (k, id) => items(k).find(x => x.id === Number(id));
const nameOf = (k, id) => { const x = byId(k, id); return x ? x.name : (k + ' ' + id); };
const dbLabel = k => (DB_KINDS.find(d => d[0] === k) || [k, k])[1];
function noteTags(note) {
  const out = [], re = /<([A-Za-z][^:<>\n]{1,60}):\s*([^<>\n]{1,120})>/g; let m;
  while ((m = re.exec(String(note || '')))) {
    let v = m[2].trim();
    if (/(Trait|State)\b/i.test(m[1]) && /^\d+(\s*,\s*\d+)*$/.test(v)) v = v.split(/\s*,\s*/).map(id => nameOf('states', id)).join(', ');
    out.push(m[1].replace(/^[A-Z]{2,4}\s+(?=[A-Z])/, '') + ': ' + v);
  }
  return out;
}
function traits(list) {
  const el = sys().elements || [], st = sys().skillTypes || [], out = [];
  (list || []).forEach(t => {
    const c = t.code, d = t.dataId, v = t.value;
    if (c === 11) out.push([(el[d] || 'Element ' + d) + ' damage ×' + Math.round(v * 100) + '%', v > 1 ? -1 : 1]);
    else if (c === 13) out.push([nameOf('states', d) + ' rate ×' + Math.round(v * 100) + '%', 0]);
    else if (c === 14) out.push(['Immune: ' + nameOf('states', d), 1]);
    else if (c === 21) out.push([PARAMS[d] + ' ×' + Math.round(v * 100) + '%', v >= 1 ? 1 : -1]);
    else if (c === 22) out.push([(XP[d] || 'Ex ' + d) + ' ' + (v >= 0 ? '+' : '') + Math.round(v * 100) + '%', v >= 0 ? 1 : -1]);
    else if (c === 23) out.push([(SP[d] || 'Sp ' + d) + ' ×' + Math.round(v * 100) + '%', 0]);
    else if (c === 31) out.push(['Attack element: ' + (el[d] || d), 0]);
    else if (c === 32) out.push(['Attack adds ' + nameOf('states', d) + ' ' + Math.round(v * 100) + '%', 0]);
    else if (c === 41) out.push(['Adds skill type: ' + (st[d] || d), 1]);
    else if (c === 43) out.push(['Adds skill: ' + nameOf('skills', d), 1]);
    else if (c === 44) out.push(['Seals skill: ' + nameOf('skills', d), -1]);
    else if (c === 61) out.push(['Extra action ' + Math.round(v * 100) + '%', 1]);
    else out.push(['Trait ' + c + ' (' + d + ', ' + v + ')', 0]);
  });
  return out;
}
function dbSub(k, it) {
  if (k === 'skills') return (it.description || '').replace(/\s+/g, ' ') || 'MP ' + it.mpCost + ' · ' + ((it.damage && it.damage.formula) || 'no formula');
  if (k === 'states') return traits(it.traits).slice(0, 3).map(t => t[0]).join(' · ') || noteTags(it.note)[0] || 'No traits';
  if (k === 'actors') return it.nickname || (it.profile || '').replace(/\s+/g, ' ');
  if (k === 'enemies') return 'HP ' + it.params[0] + ' · ATK ' + it.params[2] + ' · AGI ' + it.params[6] + ' · ' + (it.actions || []).length + ' actions';
  if (k === 'troops') return (it.members || []).map(id => nameOf('enemies', id)).join(', ');
  return (it.description || '').replace(/\s+/g, ' ') || (it.params || []).map((v, i) => v ? PARAMS[i] + ' ' + (v > 0 ? '+' : '') + v : '').filter(Boolean).join(' · ');
}
const partyNames = () => items('actors').map(a => a.name.trim()).filter((n, i, a) => n && a.indexOf(n) === i);

// ---------- game art (small WebP copies kept in IndexedDB) ----------
const artUrls = {};
const art = f => (f && artUrls[f]) || '';
const artOf = (group, id) => art(S.art && S.art[group] && S.art[group][String(id)]);
async function loadArt() {
  await Promise.all(Object.keys(S.artidx || {}).map(async f => { if (artUrls[f]) return; const v = await store.get('art:' + f); if (v && v.blob) artUrls[f] = URL.createObjectURL(v.blob); }));
}
function actorByName(name) { name = String(name || '').trim().toLowerCase(); return items('actors').find(a => a.name.trim().toLowerCase() === name && artOf('actors', a.id)) || items('actors').find(a => a.name.trim().toLowerCase() === name); }
function ownerOf(it) {
  const m = /<TLR Costume Actor:\s*(\d+)>/.exec(it.note || ''); if (m) return byId('actors', m[1]);
  const first = String(it.note || '').split('\n')[0].replace(/[^A-Za-z ]/g, '').trim().toLowerCase();
  return first ? items('actors').find(a => { const n = a.name.trim().toLowerCase(); return n && (n === first || n.startsWith(first)); }) : null;
}
function itemArt(k, it) {
  if (!it) return '';
  if (k === 'actors') return artOf('actors', it.id);
  if (k === 'enemies') return artOf('enemies', it.id);
  if (k === 'troops') return artOf('enemies', (it.members || [])[0]);
  if (k === 'outfits' || k === 'underwear') { const o = ownerOf(it); return artOf('outfits', it.id) || (o ? artOf('actors', o.id) : ''); }
  return '';
}
function recArt(r) {
  const d = r.data || {};
  if (r.kind === 'encounter' && (d.enemies || [])[0]) return artOf('enemies', d.enemies[0].id);
  if (r.kind === 'change') return itemArt(d.table, byId(d.table, d.itemId));
  const who = r.kind === 'draft' ? (d.characters || [])[0] : r.kind === 'asset' ? d.character : null;
  if (who) { const a = actorByName(who); if (a) return artOf('actors', a.id); }
  for (const l of r.links || []) { if (l.t !== 'rec') { const u = itemArt(l.t, byId(l.t, l.id)); if (u) return u; } }
  return '';
}
const thumb = (u, k) => u ? '<img class="thumb' + (k === 'enemies' || k === 'troops' || k === 'encounter' ? ' contain' : '') + '" src="' + esc(u) + '" alt="">' : '';

// ---------- records ----------
const live = () => Object.values(S.records).filter(r => !r.deleted);
function newRecord(kind, extra) {
  const now = Date.now();
  const r = Object.assign({id: uid(kind[0]), kind, title: '', body: '', status: kind === 'note' ? 'inbox' : 'idea', tags: [], links: [], data: {}, createdAt: now, updatedAt: now}, extra || {});
  if (kind === 'encounter') r.data = Object.assign({area: '', stage: 'early', type: 'normal', enemies: [], party: [], mechanics: [], goal: '', signals: '', counterplay: '', setups: [{name: 'Setup A', party: [], notes: ''}], test: '', result: ''}, r.data);
  if (kind === 'draft') r.data = Object.assign({type: 'scene', characters: []}, r.data);
  if (kind === 'asset') r.data = Object.assign({category: 'Outfit picture', character: '', file: ''}, r.data);
  return r;
}
let saveT = null;
function touch(r) { r.updatedAt = Date.now(); S.records[r.id] = r; S.sync.dirty = true; clearTimeout(saveT); saveT = setTimeout(() => { persist('records'); persist('sync'); }, 250); syncSoon(); pill(); }
function removeRecord(id) { const r = S.records[id]; if (!r) return; S.records[id] = {id, kind: r.kind, deleted: true, updatedAt: Date.now()}; S.sync.dirty = true; persist('records'); persist('sync'); syncSoon(); }
const recTitle = r => r.title || firstLine(r.body) || (r.kind === 'change' && r.data && r.data.itemName ? 'Change: ' + r.data.itemName : 'Untitled ' + KIND_LABEL[r.kind].toLowerCase());

// ---------- GitHub sync ----------
const configured = () => !!(S.cfg.owner && S.cfg.repo && S.cfg.token);
function gh(path, opts) {
  opts = opts || {};
  return fetch('https://api.github.com/repos/' + encodeURIComponent(S.cfg.owner) + '/' + encodeURIComponent(S.cfg.repo) + path, Object.assign({}, opts, {
    cache: 'no-store',
    headers: Object.assign({'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + S.cfg.token, 'X-GitHub-Api-Version': '2022-11-28'}, opts.headers || {})
  }));
}
function httpError(r) { const e = new Error(r.status === 401 ? 'GitHub refused the token. Check that it is still valid.' : r.status === 403 ? 'The token is not allowed to do this. It needs Contents: read and write on the data repository.' : r.status === 404 ? 'Repository not found, or the token cannot see it.' : 'GitHub answered ' + r.status + '.'); e.status = r.status; return e; }
const ref = () => '?ref=' + encodeURIComponent(S.cfg.branch || 'main');
async function getText(path) {
  const r = await gh('/contents/' + path + ref());
  if (r.status === 404) return {exists: false};
  if (!r.ok) throw httpError(r);
  const j = await r.json();
  let text = j.content && j.encoding === 'base64' ? b64dec(j.content) : null;
  if (text == null || (!j.content && j.size > 0)) { const rr = await gh('/contents/' + path + ref(), {headers: {'Accept': 'application/vnd.github.raw'}}); if (!rr.ok) throw httpError(rr); text = await rr.text(); }
  return {exists: true, sha: j.sha, text};
}
async function putText(path, text, sha, message) {
  const body = {message, content: b64enc(text), branch: S.cfg.branch || 'main'};
  if (sha) body.sha = sha;
  const r = await gh('/contents/' + path, {method: 'PUT', body: JSON.stringify(body)});
  if (r.status === 409 || r.status === 422) return {conflict: true};
  if (!r.ok) throw httpError(r);
  return {sha: (await r.json()).content.sha};
}
async function listGame() {
  const r = await gh('/contents/game' + ref());
  if (r.status === 404) return {};
  if (!r.ok) throw httpError(r);
  const m = {}; (await r.json()).forEach(f => { m[f.path] = f.sha; }); return m;
}
const artFiles = () => { const a = S.art || {}, out = a.hero ? [a.hero] : []; ['actors', 'enemies', 'outfits'].forEach(g => Object.values(a[g] || {}).forEach(f => out.push(f))); return [...new Set(out)]; };
async function syncArt() {
  if (!window.indexedDB) return;
  const r = await gh('/contents/game/art' + ref());
  if (!r.ok) return;
  const remote = {}; (await r.json()).forEach(f => { remote[f.path] = f.sha; });
  const want = artFiles().filter(f => remote[f] && remote[f] !== S.artidx[f]);
  let i = 0;
  const worker = async () => { while (i < want.length) { const f = want[i++]; const rr = await gh('/contents/' + f + ref(), {headers: {'Accept': 'application/vnd.github.raw'}}); if (!rr.ok) continue;
    const blob = new Blob([await rr.arrayBuffer()], {type: 'image/webp'}); await store.set('art:' + f, {sha: remote[f], blob}); S.artidx[f] = remote[f]; if (artUrls[f]) URL.revokeObjectURL(artUrls[f]); artUrls[f] = URL.createObjectURL(blob); } };
  await Promise.all([worker(), worker(), worker(), worker()]);
  Object.keys(S.artidx).forEach(f => { if (!remote[f]) delete S.artidx[f]; });
  persist('artidx');
}
let syncT = null;
function syncSoon() { clearTimeout(syncT); syncT = setTimeout(() => syncNow(false), 6000); }
async function syncNow(manual) {
  if (!configured() || S.sync.busy) { pill(); return; }
  if (!navigator.onLine) { pill(); return; }
  S.sync.busy = true; pill();
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const f = await getText(REC_PATH);
      const remote = f.exists ? (JSON.parse(f.text).records || []) : [];
      const rmap = {}; remote.forEach(r => { rmap[r.id] = r; });
      let pushNeeded = !f.exists, changed = 0;
      Object.values(S.records).forEach(l => { const r = rmap[l.id]; if (!r || (l.updatedAt || 0) > (r.updatedAt || 0)) { pushNeeded = true; changed++; } });
      remote.forEach(r => { const l = S.records[r.id]; if (!l || (r.updatedAt || 0) > (l.updatedAt || 0)) S.records[r.id] = r; });
      if (pushNeeded) {
        const all = Object.values(S.records).sort((a, b) => (a.createdAt || a.updatedAt || 0) - (b.createdAt || b.updatedAt || 0));
        const res = await putText(REC_PATH, JSON.stringify({version: 1, savedAt: Date.now(), records: all}, null, 1), f.sha, 'Companion: ' + changed + ' change' + (changed === 1 ? '' : 's') + ' from phone');
        if (res.conflict) continue;
      }
      break;
    }
    const shas = await listGame();
    if (shas[SNAP_PATH] && shas[SNAP_PATH] !== S.sync.snapSha) { const t = await getText(SNAP_PATH); S.snapshot = JSON.parse(t.text); S.sync.snapSha = shas[SNAP_PATH]; persist('snapshot'); }
    if (shas[ASSET_PATH] && shas[ASSET_PATH] !== S.sync.assetSha) { const t = await getText(ASSET_PATH); S.assets = JSON.parse(t.text); S.sync.assetSha = shas[ASSET_PATH]; persist('assets'); }
    let artChanged = false;
    if (shas[ART_PATH] && shas[ART_PATH] !== S.sync.artSha) { const t = await getText(ART_PATH); S.art = JSON.parse(t.text); S.sync.artSha = shas[ART_PATH]; persist('art'); artChanged = true; }
    if (S.art && (artChanged || artFiles().some(f => !S.artidx[f]))) await syncArt();
    S.sync.dirty = false; S.sync.error = ''; S.sync.lastSync = Date.now();
    persist('records');
  } catch (e) {
    S.sync.error = e && e.status ? e.message : (manual ? 'Could not reach GitHub. Your changes stay on this phone.' : '');
  } finally {
    S.sync.busy = false; persist('sync'); pill(); render();
  }
}
window.addEventListener('online', () => syncNow(false));
window.addEventListener('offline', pill);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(false); else { persist('records'); persist('ui'); } });
setInterval(() => { if (document.visibilityState === 'visible') syncNow(false); }, 180000);

function pill() {
  const el = $('#sync'); if (!el) return;
  let cls = 'pill ok', t = 'Synced ' + when(S.sync.lastSync);
  if (!configured()) { cls = 'pill warn'; t = 'Set up sync'; }
  else if (S.sync.busy) { cls = 'pill'; t = 'Syncing…'; }
  else if (S.sync.error) { cls = 'pill off'; t = 'Sync problem'; }
  else if (!navigator.onLine) { cls = 'pill off'; t = S.sync.dirty ? 'Offline · saved here' : 'Offline'; }
  else if (S.sync.dirty) { cls = 'pill warn'; t = 'Saved here · syncing soon'; }
  if (updateReady) { cls = 'pill warn'; t = 'Update ready · tap'; }
  el.className = cls; el.textContent = t;
}

// ---------- rendering ----------
function typing() { const a = document.activeElement; return !!(a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.closest('#view') && a.type !== 'checkbox'); }
let pendingRender = false;
function render(force) {
  if (!force && typing()) { pendingRender = true; return; }
  pendingRender = false;
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === ui.tab ? 'page' : 'false'));
  const inboxN = live().filter(r => r.status === 'inbox').length;
  const nb = document.querySelector('nav button[data-tab=queue]'); let badge = nb.querySelector('.badge');
  if (inboxN) { if (!badge) { badge = document.createElement('span'); badge.className = 'badge'; nb.appendChild(badge); } badge.textContent = inboxN; } else if (badge) badge.remove();
  const r = ui.rec && S.records[ui.rec] && !S.records[ui.rec].deleted ? S.records[ui.rec] : null;
  if (ui.rec && !r) ui.rec = null;
  let html, title;
  if (r) { html = viewRecord(r); title = KIND_LABEL[r.kind]; }
  else if (ui.tab === 'today') { html = viewToday(); title = 'Design Companion'; }
  else if (ui.tab === 'queue') { html = viewQueue(); title = 'Queue'; }
  else if (ui.tab === 'design') { html = viewDesign(); title = 'Design'; }
  else if (ui.tab === 'data') { html = ui.db ? viewDbItem() : ui.dataSeg === 'assets' ? viewAssets() : viewDb(); title = 'Game data'; }
  else { html = viewSync(); title = 'Sync'; }
  $('#title').textContent = title;
  $('#view').innerHTML = html;
  renderSheet();
  persist('ui');
}
const tag = (t, c) => '<span class="tag ' + (c || '') + '">' + esc(t) + '</span>';
const seg = (items2, cur, attr) => '<div class="seg" role="group">' + items2.map(([v, l, n]) => '<button type="button" ' + attr + '="' + esc(v) + '" aria-pressed="' + (cur === v) + '">' + esc(l) + (n != null ? '<small>' + n + '</small>' : '') + '</button>').join('') + '</div>';
function recRow(r) {
  const sub = r.kind === 'encounter' ? [r.data.area, r.data.stage, (r.data.enemies || []).map(e => nameOf('enemies', e.id) + (e.n > 1 ? ' ×' + e.n : '')).join(', ')].filter(Boolean).join(' · ')
    : r.kind === 'draft' ? r.data.type + ' · ' + words(r.body) + ' words' : r.kind === 'change' ? dbLabel(r.data.table) + ' #' + r.data.itemId + ' · ' + Object.keys(r.data.changes || {}).join(', ') : (r.tags || []).join(', ');
  return '<button class="row" type="button" data-open="' + esc(r.id) + '">' + thumb(recArt(r), r.kind) + '<span class="main"><b>' + esc(recTitle(r)) + '</b><span class="sub">' + esc(KIND_LABEL[r.kind]) + (sub ? ' · ' + esc(sub) : '') + ' · ' + when(r.updatedAt) + '</span></span>' + tag(ST_LABEL[r.status] || r.status, ST_TAG[r.status]) + '</button>';
}
function noData() { return '<div class="empty"><b>No game data on this device yet</b>Set up sync on the Sync tab; the game data downloads with the first sync (about 330 KB).</div>'; }

function captureBar() { return '<form id="cap-inline" class="bar" style="flex-wrap:nowrap;margin-top:12px"><input type="text" id="cap-text" placeholder="Quick note: idea, bug, balance…" aria-label="Quick note"><button class="btn primary" type="submit">Save</button></form>'; }
function viewToday() {
  const L = live(), n = st => L.filter(r => r.status === st).length, newest = (x, y) => y.updatedAt - x.updatedAt;
  const done = L.filter(r => r.status === 'implemented').sort(newest), ready = L.filter(r => r.status === 'ready').sort(newest);
  const hero = art(S.art && S.art.hero);
  const syncLine = !configured() ? 'Sync is not set up' : S.sync.error ? 'Sync problem: see Sync' : 'Synced ' + when(S.sync.lastSync);
  const stat = (st, label, cls) => '<button class="hstat" type="button" data-gostatus="' + st + '"><b class="' + cls + '">' + n(st) + '</b><span>' + label + '</span></button>';
  const lastPara = t => { const p = String(t || '').trim().split(/\n\s*\n/); return p[p.length - 1].slice(0, 260); };
  const doneCard = r => '<div class="card"><div class="bar">' + tag('Implemented', 'blue') + '<span class="small muted">' + when(r.updatedAt) + '</span></div>' +
    '<button class="linkish" type="button" data-open="' + esc(r.id) + '">' + esc(recTitle(r)) + '</button>' +
    (r.body ? '<p class="small muted" style="margin:4px 0 0;white-space:pre-line">' + esc(lastPara(r.body)) + '</p>' : '') +
    '<div class="bar" style="margin-top:10px;flex-wrap:nowrap"><button class="btn primary" type="button" data-verify="' + esc(r.id) + '" style="flex:1">Looks right</button><button class="btn" type="button" data-sendback="' + esc(r.id) + '" style="flex:1">Send back</button></div></div>';
  const cast = []; const seen = new Set();
  items('actors').forEach(a => { const nm = a.name.trim(); if (!nm || seen.has(nm.toLowerCase())) return; seen.add(nm.toLowerCase()); cast.push(actorByName(nm)); });
  const mentions = nm => L.filter(r => r.status !== 'archived' && r.status !== 'verified' && (
    (r.links || []).some(l => l.t === 'actors' && String(l.n || '').trim().toLowerCase() === nm) || ((r.data || {}).party || []).some(p => p.trim().toLowerCase() === nm) ||
    ((r.data || {}).characters || []).some(p => p.trim().toLowerCase() === nm) || String((r.data || {}).character || '').trim().toLowerCase() === nm)).length;
  const last = ui.last && S.records[ui.last] && !S.records[ui.last].deleted ? S.records[ui.last] : null;
  return '<section class="hero">' + (hero ? '<img src="' + esc(hero) + '" alt="">' : '') +
    '<div class="hero-txt"><span class="eyebrow">' + esc(new Date().toLocaleDateString([], {weekday: 'long', month: 'long', day: 'numeric'})) + '</span><h2>Today</h2><span class="hero-sync">' + esc(syncLine) + '</span></div>' +
    '<div class="hero-stats">' + stat('inbox', 'Inbox', 'c-ink') + stat('ready', 'Ready', 'c-pos') + stat('implemented', 'Done', 'c-blue') + stat('idea', 'Ideas', 'c-gold') + '</div></section>' +
    (done.length ? '<h2 class="sec-h">Back from the PC</h2>' + done.slice(0, 3).map(doneCard).join('') + (done.length > 3 ? '<button class="back" type="button" data-gostatus="implemented">See all ' + done.length + ' ›</button>' : '') : '') +
    '<h2 class="sec-h">Ready for the PC</h2>' + (ready.length ? '<div class="list" style="margin-top:0">' + ready.slice(0, 5).map(recRow).join('') + '</div>' + (ready.length > 5 ? '<button class="back" type="button" data-gostatus="ready">See all ' + ready.length + ' ›</button>' : '') :
      '<div class="empty" style="padding:16px"><b>Nothing waiting</b>Set a record to Ready when it should be built at the PC.</div>') +
    (cast.length ? '<h2 class="sec-h">Characters</h2><div class="faces">' + cast.map(a => { const c = mentions(a.name.trim().toLowerCase()), u = artOf('actors', a.id);
      return '<button class="face" type="button" data-goto="actors:' + a.id + '">' + (u ? '<img src="' + esc(u) + '" alt="">' : '<span class="noface">' + esc(a.name.trim()[0]) + '</span>') + esc(a.name.trim()) + (c ? '<span class="badge">' + c + '</span>' : '') + '</button>'; }).join('') + '</div>' : '') +
    (last ? '<h2 class="sec-h">Continue where you left off</h2>' + recRow(last) : '');
}
function viewQueue() {
  const all = live();
  const kinds = [['all', 'All'], ['note', 'Notes'], ['encounter', 'Encounters'], ['draft', 'Drafts'], ['change', 'Data changes'], ['asset', 'Assets']];
  const inKind = all.filter(r => ui.qKind === 'all' || r.kind === ui.qKind);
  const shown = inKind.filter(r => r.status === ui.qStatus).sort((a, b) => b.updatedAt - a.updatedAt);
  return seg(['inbox', 'idea', 'ready', 'implemented', 'verified', 'archived'].map(s => [s, ST_LABEL[s], inKind.filter(r => r.status === s).length]), ui.qStatus, 'data-qs') +
    '<div style="margin-top:8px">' + seg(kinds.map(([k, l]) => [k, l]), ui.qKind, 'data-qk') + '</div>' +
    '<p class="small muted" style="margin:10px 0 0">' + ({inbox: 'Captured, not sorted yet. Tap a note to tag it, link it or give it a status.', idea: 'Being designed.', ready: 'Decided and specified: ready to build at the PC.', implemented: 'In the game, not yet playtested.', verified: 'Checked in play.', archived: 'Dropped or replaced.'}[ui.qStatus]) + '</p>' + (ui.qStatus === 'inbox' ? captureBar() : '') +
    '<div class="list">' + (shown.length ? shown.map(recRow).join('') : '<div class="empty"><b>Nothing here</b>Pick another status or kind.</div>') + '</div>';
}
function viewDesign() {
  const list = live().filter(r => r.kind === ui.designSeg && r.status !== 'archived').sort((a, b) => b.updatedAt - a.updatedAt);
  return '<div class="bar spread">' + seg([['encounter', 'Encounters'], ['draft', 'Drafts']], ui.designSeg, 'data-ds') + '<button class="btn primary small" type="button" data-new="' + ui.designSeg + '">New ' + (ui.designSeg === 'encounter' ? 'encounter' : 'draft') + '</button></div>' +
    (ui.designSeg === 'draft' ? '<p class="small muted" style="margin:8px 0 0">Scenes and dialogue to turn into events. Write lines as <b>Name: …</b>, notes to Claude in [brackets].</p>' : '<p class="small muted" style="margin:8px 0 0">One card per fight: who, why, what the player should notice, and the first test to run at the PC.</p>') +
    '<div class="list">' + (list.length ? list.map(recRow).join('') : '<div class="empty"><b>Nothing yet</b>Start one with the button above.</div>') + '</div>';
}
function viewDb() {
  if (!S.snapshot) return seg([['db', 'Database'], ['assets', 'Assets']], ui.dataSeg, 'data-dseg') + noData();
  const q = ui.dbQ.trim().toLowerCase(), list = items(ui.dbKind);
  const shown = list.filter(it => !q || (it.name + ' ' + it.id + ' ' + (it.description || '') + ' ' + (it.note || '')).toLowerCase().includes(q));
  const changed = new Set(live().filter(r => r.kind === 'change' && r.data.table === ui.dbKind && r.status !== 'archived').map(r => r.data.itemId));
  return seg([['db', 'Database'], ['assets', 'Assets']], ui.dataSeg, 'data-dseg') +
    '<div style="margin-top:8px">' + seg(DB_KINDS.map(([k, l]) => [k, l, items(k).length]), ui.dbKind, 'data-dk') + '</div>' +
    '<input type="search" id="db-q" placeholder="Search names, ids, notes" value="' + esc(ui.dbQ) + '" style="margin-top:8px" aria-label="Search game data">' +
    '<div class="list" id="db-list">' + dbRows(shown, changed) + '</div>';
}
function dbRows(shown, changed) {
  return shown.length ? shown.slice(0, 150).map(it => { const u = itemArt(ui.dbKind, it); return '<button class="row" type="button" data-dbopen="' + it.id + '">' + (u ? thumb(u, ui.dbKind) : '<span class="idbox">' + it.id + '</span>') + '<span class="main"><b>' + esc(it.name) + '</b><span class="sub">' + (u ? '#' + it.id + ' · ' : '') + esc(dbSub(ui.dbKind, it)) + '</span></span>' + (changed.has(it.id) ? tag('change', 'gold') : '') + '</button>'; }).join('') : '<div class="empty"><b>Nothing matches</b>Try another word.</div>';
}
function viewDbItem() {
  const k = ui.db.kind, it = byId(k, ui.db.id);
  if (!it) { ui.db = null; return viewDb(); }
  const meta = [];
  if (k === 'skills') meta.push('Type: ' + ((sys().skillTypes || [])[it.stypeId] || 'none'), 'MP ' + it.mpCost, 'TP ' + it.tpCost, 'Speed ' + (it.speed || 0));
  if (k === 'actors') meta.push('Class ' + it.classId, 'Lv ' + it.initialLevel + '–' + it.maxLevel);
  if (k === 'states') meta.push('Priority ' + it.priority, it.removeAtBattleEnd ? 'Ends after battle' : 'Stays after battle');
  if (k === 'outfits' || k === 'underwear') meta.push('Armor type: ' + ((sys().armorTypes || [])[it.atypeId] || it.atypeId), 'Price ' + it.price);
  if (k === 'enemies') meta.push('EXP ' + it.exp, 'Gold ' + it.gold);
  const tags = noteTags(it.note), tr = traits(it.traits);
  let extra = '';
  if (it.params && k !== 'actors') extra += '<div class="card"><h3>Stats</h3><div class="scroll"><table><tr>' + PARAMS.map(p => '<th class="num">' + p + '</th>').join('') + '</tr><tr>' + it.params.map(v => '<td class="num">' + v + '</td>').join('') + '</tr></table></div></div>';
  if (k === 'skills' && it.damage && it.damage.type) extra += '<div class="card"><h3>Damage</h3><div class="mono" style="overflow-wrap:anywhere">' + esc(it.damage.formula) + '</div><div class="small muted">Element ' + esc((sys().elements || [])[it.damage.elementId] || it.damage.elementId) + ' · variance ' + it.damage.variance + '%</div></div>';
  if (k === 'enemies') extra += '<div class="card"><h3>Actions</h3>' + ((it.actions || []).length ? '<div class="scroll"><table><tr><th>Skill</th><th class="num">Rating</th><th>Condition</th></tr>' + it.actions.map(a => '<tr><td>' + esc(nameOf('skills', a.skillId)) + '</td><td class="num">' + a.rating + '</td><td>' + esc(['Always', 'Turn', 'HP', 'MP', 'State', 'Party level', 'Switch'][a.conditionType] || a.conditionType) + (a.conditionType ? ' ' + a.conditionParam1 + (a.conditionParam2 ? '–' + a.conditionParam2 : '') : '') + '</td></tr>').join('') + '</table></div>' : '<p class="muted small" style="margin:0">No actions.</p>') + '</div>';
  if (k === 'troops') extra += '<div class="card"><h3>Members</h3><div class="wrap">' + (it.members || []).map(id => '<button class="chip" type="button" data-goto="enemies:' + id + '">' + esc(nameOf('enemies', id)) + '</button>').join('') + '</div></div>';
  const refs = live().filter(r => (r.links || []).some(l => l.t === k && Number(l.id) === it.id) || (r.kind === 'change' && r.data.table === k && r.data.itemId === it.id) || (r.kind === 'encounter' && k === 'enemies' && (r.data.enemies || []).some(e => e.id === it.id)));
  return '<button class="back" type="button" data-back>‹ ' + esc(dbLabel(k)) + '</button>' +
    '<div class="card">' + (itemArt(k, it) ? '<img class="itemart' + (k === 'actors' ? ' face' : '') + '" src="' + esc(itemArt(k, it)) + '" alt="">' : '') + '<span class="small muted">' + esc(dbLabel(k)) + ' #' + it.id + '</span><h2>' + esc(it.name) + '</h2>' +
    (it.description ? '<p style="margin:6px 0 0">' + esc(it.description) + '</p>' : '') + (it.profile ? '<p style="margin:6px 0 0">' + esc(it.profile) + '</p>' : '') +
    (meta.length ? '<div class="wrap" style="margin-top:8px">' + meta.map(m => tag(m)).join('') + '</div>' : '') +
    '<div class="bar" style="margin-top:12px"><button class="btn small" type="button" data-noteon>Note about this</button>' + (EDITABLE[k] ? '<button class="btn small" type="button" data-propose>Propose a change</button>' : '') + (k === 'enemies' || k === 'troops' ? '<button class="btn small" type="button" data-encfrom>New encounter with this</button>' : '') + '</div></div>' +
    extra +
    (tags.length ? '<div class="card"><h3>Note tags</h3><div class="wrap">' + tags.map(t => tag(t)).join('') + '</div></div>' : '') +
    (tr.length ? '<div class="card"><h3>Traits</h3><div class="wrap">' + tr.map(t => tag(t[0], t[1] > 0 ? 'pos' : t[1] < 0 ? 'neg' : '')).join('') + '</div></div>' : '') +
    (refs.length ? '<div class="card"><h3>Your notes and designs</h3><div class="list" style="margin-top:0">' + refs.map(recRow).join('') + '</div></div>' : '');
}
function viewAssets() {
  const head = seg([['db', 'Database'], ['assets', 'Assets']], ui.dataSeg, 'data-dseg');
  const tracked = live().filter(r => r.kind === 'asset' && r.status !== 'archived').sort((a, b) => b.updatedAt - a.updatedAt);
  const list = (S.assets && S.assets.assets) || [];
  const missing = list.filter(a => !a.ok && !a.notSet), notSet = list.filter(a => a.notSet), ok = list.filter(a => a.ok);
  const shown = list.filter(a => ui.showOk || !a.ok);
  const isTracked = a => tracked.some(r => r.data.auto === a.kind + ':' + a.id + ':' + a.asset);
  return head + '<div class="bar spread" style="margin-top:10px"><b>Your asset list</b><button class="btn small" type="button" data-new="asset">New asset task</button></div>' +
    '<div class="list">' + (tracked.length ? tracked.map(recRow).join('') : '<div class="empty" style="padding:14px"><b>Nothing tracked yet</b>Track items from the audit below, or add your own.</div>') + '</div>' +
    '<div class="card"><h3>Audit from the game files</h3>' + (S.assets ? '<div class="stat"><div><b>' + missing.length + '</b><span>file missing</span></div><div><b>' + notSet.length + '</b><span>not set yet</span></div><div><b>' + ok.length + '</b><span>OK</span></div></div>' +
      '<p class="small muted" style="margin:8px 0 0">Built ' + when(S.assets.builtAt) + (S.assets.commit ? ' from commit ' + esc(S.assets.commit) : '') + '. Note tags compared with the image files.</p>' +
      '<label class="bar small" style="margin-top:8px;font-weight:800"><input type="checkbox" id="show-ok"' + (ui.showOk ? ' checked' : '') + '> Show OK assets too</label>' +
      '<div class="list">' + shown.map(a => '<div class="row" style="cursor:default"><span class="main"><b>' + esc(a.name) + ' · ' + esc(a.asset) + '</b><span class="sub">' + esc(a.ok ? a.file : a.notSet ? 'No ' + a.asset.toLowerCase() + ' set in the note tags' : 'Missing file: ' + a.file) + '</span></span>' +
        (a.ok ? tag('OK', 'pos') : isTracked(a) ? tag('tracked', 'gold') : '<button class="btn small" type="button" data-track="' + esc(JSON.stringify([a.kind, a.id, a.asset, a.name, a.file || ''])) + '">Track</button>') + '</div>').join('') + '</div>'
      : noData()) + '</div>';
}

// ---------- record editors ----------
function linkChips(r) {
  return '<div class="wrap">' + (r.links || []).map((l, i) => '<span class="chip" style="display:inline-flex;gap:6px;align-items:center"><button type="button" data-golink="' + i + '" style="border:0;background:none;padding:0;font-weight:800;cursor:pointer">' + esc(l.n || l.id) + '</button><button type="button" data-unlink="' + i + '" aria-label="Remove link" style="border:0;background:none;padding:0;cursor:pointer;font-weight:900">×</button></span>').join('') +
    '<button class="chip" type="button" data-picker="link">+ Link</button></div>';
}
function statusSelect(r) {
  const opts = (r.kind === 'note' ? STATUSES : STATUSES.slice(1));
  return '<label class="f">Status<select data-bind="status">' + opts.map(s => '<option value="' + s + '"' + (r.status === s ? ' selected' : '') + '>' + ST_LABEL[s] + '</option>').join('') + '</select></label>';
}
function footer(r) {
  return '<div class="bar spread" style="margin-top:14px"><span class="small muted">Saved ' + when(r.updatedAt) + '</span>' +
    (ui.confirm === 'del' ? '<span class="bar"><button class="btn danger small" type="button" data-delyes>Delete</button><button class="btn small" type="button" data-cancel>Keep</button></span>' : '<button class="btn danger small" type="button" data-del>Delete</button>') + '</div>';
}
function viewRecord(r) {
  ui.last = r.id;
  const back = '<button class="back" type="button" data-back>‹ Back</button>';
  if (r.kind === 'note') return back + '<div class="card"><label class="f" style="margin-top:0">Note<textarea data-bind="body" rows="5">' + esc(r.body) + '</textarea></label>' +
    '<div style="margin-top:12px"><b class="small">Type</b><div class="wrap" style="margin-top:6px">' + NOTE_TYPES.map(t => '<button class="chip" type="button" data-toggle="tags" data-val="' + t + '" aria-pressed="' + (r.tags || []).includes(t) + '">' + t + '</button>').join('') + '</div></div>' +
    '<div style="margin-top:12px"><b class="small">Linked to</b><div style="margin-top:6px">' + linkChips(r) + '</div></div>' + statusSelect(r) +
    '<div class="bar" style="margin-top:12px"><button class="btn small" type="button" data-convert="encounter">Turn into encounter</button><button class="btn small" type="button" data-convert="draft">Turn into draft</button></div>' + footer(r) + '</div>';
  if (r.kind === 'draft') return back + '<div class="card"><label class="f" style="margin-top:0">Title<input type="text" data-bind="title" value="' + esc(r.title) + '" placeholder="e.g. Finding the bikini"></label>' +
    '<label class="f">Type<select data-bind="data.type">' + DRAFT_TYPES.map(t => '<option' + (r.data.type === t ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '<div style="margin-top:12px"><b class="small">Characters</b><div class="wrap" style="margin-top:6px">' + partyNames().map(n => '<button class="chip" type="button" data-toggle="data.characters" data-val="' + esc(n) + '" aria-pressed="' + (r.data.characters || []).includes(n) + '">' + esc(n) + '</button>').join('') + '</div></div>' +
    '<label class="f">Text <span class="muted small">' + words(r.body) + ' words</span><textarea data-bind="body" rows="16" style="font-size:17px">' + esc(r.body) + '</textarea></label>' +
    '<div style="margin-top:12px"><b class="small">Linked to</b><div style="margin-top:6px">' + linkChips(r) + '</div></div>' + statusSelect(r) + footer(r) + '</div>';
  if (r.kind === 'asset') return back + '<div class="card"><label class="f" style="margin-top:0">What is needed<input type="text" data-bind="title" value="' + esc(r.title) + '" placeholder="e.g. Bikini outfit portrait"></label>' +
    '<label class="f">Category<select data-bind="data.category">' + ASSET_CATS.map(t => '<option' + (r.data.category === t ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '<label class="f">Character<select data-bind="data.character"><option value="">(none)</option>' + partyNames().map(n => '<option' + (r.data.character === n ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></label>' +
    '<label class="f">File name<input type="text" class="mono" data-bind="data.file" value="' + esc(r.data.file) + '" placeholder="img/pictures/Equip/…"></label>' +
    '<label class="f">Notes (pose, expression, camera, layers)<textarea data-bind="body" rows="4">' + esc(r.body) + '</textarea></label>' +
    '<div style="margin-top:12px"><b class="small">Linked to</b><div style="margin-top:6px">' + linkChips(r) + '</div></div>' + statusSelect(r) + footer(r) + '</div>';
  if (r.kind === 'change') return back + viewChange(r);
  return back + viewEncounter(r);
}
function viewChange(r) {
  const d = r.data, it = byId(d.table, d.itemId);
  if (!it) return '<div class="card"><h2>' + esc(d.itemName || 'Unknown item') + '</h2><p class="muted">This item is not in the current game data.</p>' + footer(r) + '</div>';
  const cur = f => f in (d.changes || {}) ? d.changes[f] : getPath(it, f);
  const fields = (EDITABLE[d.table] || []).map(([f, label, type]) => {
    const val = cur(f), orig = getPath(it, f), changed = JSON.stringify(val) !== JSON.stringify(orig);
    const was = changed ? '<div class="was">Was: ' + esc(type === 'params' ? orig.join(' / ') : orig === '' ? '(empty)' : orig) + '</div>' : '';
    if (type === 'params') return '<div style="margin-top:12px"><b class="small">' + label + '</b><div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:6px">' + PARAMS.map((p, i) => '<label class="small muted" style="font-weight:800">' + p + '<input type="number" inputmode="numeric" data-cf="params" data-i="' + i + '" value="' + esc(val[i]) + '" style="margin-top:3px;padding:8px;text-align:center"></label>').join('') + '</div>' + was + '</div>';
    const input = type === 'area' || type === 'note' ? '<textarea data-cf="' + f + '" rows="' + (type === 'note' ? 6 : 3) + '"' + (type === 'note' ? ' class="mono"' : '') + '>' + esc(val) + '</textarea>'
      : '<input type="' + (type === 'num' ? 'number' : 'text') + '"' + (type === 'mono' ? ' class="mono"' : '') + ' data-cf="' + f + '" value="' + esc(val) + '">';
    return '<label class="f' + (changed ? ' changed' : '') + '">' + label + input + '</label>' + was;
  }).join('');
  return '<div class="card"><span class="small muted">' + esc(dbLabel(d.table)) + ' #' + d.itemId + '</span><h2>' + esc(it.name) + '</h2><p class="small muted" style="margin:4px 0 0">Edit what should change. Claude applies it at the PC and checks it against the current data.</p>' + fields +
    '<label class="f">Anything else (traits, effects, events)<textarea data-bind="body" rows="3" placeholder="Describe the change in words">' + esc(r.body) + '</textarea></label>' + statusSelect(r) + footer(r) + '</div>';
}
function viewEncounter(r) {
  const d = r.data, party = partyNames();
  const enemyRows = (d.enemies || []).map((e, i) => { const en = byId('enemies', e.id); return '<tr><td>' + esc(en ? en.name : 'Enemy ' + e.id) + '</td><td><span class="stepper"><button type="button" data-encdec="' + i + '" aria-label="Fewer">−</button><span>' + e.n + '</span><button type="button" data-encinc="' + i + '" aria-label="More">+</button></span></td>' + (en ? [0, 2, 3, 4, 5, 6].map(p => '<td class="num">' + en.params[p] + '</td>').join('') : '<td colspan="6"></td>') + '</tr>'; }).join('');
  const total = (d.enemies || []).reduce((s, e) => { const en = byId('enemies', e.id); return s + (en ? en.params[0] * e.n : 0); }, 0);
  const skillsUsed = [...new Set((d.enemies || []).flatMap(e => { const en = byId('enemies', e.id); return en ? (en.actions || []).map(a => nameOf('skills', a.skillId)) : []; }))];
  return '<div class="card"><label class="f" style="margin-top:0">Encounter name<input type="text" data-bind="title" value="' + esc(r.title) + '" placeholder="e.g. Two Green Slimes"></label>' +
    '<div class="bar" style="flex-wrap:nowrap"><label class="f" style="flex:1">Area<input type="text" data-bind="data.area" value="' + esc(d.area) + '" placeholder="e.g. Meadow Plain"></label>' +
    '<label class="f" style="flex:1">When<select data-bind="data.stage">' + ['early', 'mid', 'late', 'post-game'].map(s => '<option' + (d.stage === s ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></label>' +
    '<label class="f" style="flex:1">Type<select data-bind="data.type">' + ['normal', 'optional', 'boss', 'scripted'].map(s => '<option' + (d.type === s ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></label></div></div>' +
    '<div class="card"><div class="bar spread"><h3 style="margin:0">Enemies</h3><span class="bar"><button class="btn small" type="button" data-picker="enemy">+ Enemy</button><button class="btn small" type="button" data-picker="troop">From troop</button></span></div>' +
    (enemyRows ? '<div class="scroll" style="margin-top:8px"><table><tr><th>Enemy</th><th>Count</th><th class="num">HP</th><th class="num">ATK</th><th class="num">DEF</th><th class="num">MAT</th><th class="num">MDF</th><th class="num">AGI</th></tr>' + enemyRows + '</table></div><p class="small muted" style="margin:6px 0 0">Total HP ' + total + (skillsUsed.length ? ' · uses ' + esc(skillsUsed.join(', ')) : '') + '</p>' : '<p class="small muted" style="margin:8px 0 0">No enemies yet.</p>') + '</div>' +
    '<div class="card"><h3>Party</h3><div class="wrap">' + party.map(n => '<button class="chip" type="button" data-toggle="data.party" data-val="' + esc(n) + '" aria-pressed="' + (d.party || []).includes(n) + '">' + esc(n) + '</button>').join('') + '</div>' +
    '<h3 style="margin-top:14px">Mechanics involved</h3><div class="wrap">' + MECHANICS.map(n => '<button class="chip" type="button" data-toggle="data.mechanics" data-val="' + esc(n) + '" aria-pressed="' + (d.mechanics || []).includes(n) + '">' + esc(n) + '</button>').join('') + '</div></div>' +
    '<div class="card"><label class="f" style="margin-top:0">What this fight teaches<textarea data-bind="data.goal" rows="2" placeholder="e.g. Interrupt the slimes before their event resolves">' + esc(d.goal) + '</textarea></label>' +
    '<label class="f">What the enemy signals<textarea data-bind="data.signals" rows="2" placeholder="How the player sees the threat coming on the timeline">' + esc(d.signals) + '</textarea></label>' +
    '<label class="f">What the player can do<textarea data-bind="data.counterplay" rows="2" placeholder="Counterplay, and what happens if they don\'t">' + esc(d.counterplay) + '</textarea></label></div>' +
    '<div class="card"><div class="bar spread"><h3 style="margin:0">Setups</h3><button class="btn small" type="button" data-addsetup>+ Setup</button></div>' +
    (d.setups || []).map((s, i) => '<div class="setup"><div class="bar" style="flex-wrap:nowrap"><input type="text" data-bind="data.setups.' + i + '.name" value="' + esc(s.name) + '" aria-label="Setup name" style="font-weight:800"><button class="btn small" type="button" data-dupsetup="' + i + '">Copy</button><button class="btn small danger" type="button" data-delsetup="' + i + '" aria-label="Remove setup">×</button></div>' +
      '<div class="wrap" style="margin-top:8px">' + party.map(n => '<button class="chip" type="button" data-toggle="data.setups.' + i + '.party" data-val="' + esc(n) + '" aria-pressed="' + (s.party || []).includes(n) + '">' + esc(n) + '</button>').join('') + '</div>' +
      '<textarea data-bind="data.setups.' + i + '.notes" rows="2" style="margin-top:8px" placeholder="What to look for with this setup">' + esc(s.notes) + '</textarea></div>').join('') + '</div>' +
    '<div class="card"><label class="f" style="margin-top:0">First test at the PC<textarea data-bind="data.test" rows="3" placeholder="e.g. Play each opener twice: attack normally, then answer the event. Note when the threat shows and whether acting changes the outcome.">' + esc(d.test) + '</textarea></label>' +
    '<label class="f">Playtest result<textarea data-bind="data.result" rows="2" placeholder="Fill in after testing">' + esc(d.result) + '</textarea></label>' +
    '<div style="margin-top:12px"><b class="small">Linked to</b><div style="margin-top:6px">' + linkChips(r) + '</div></div>' + statusSelect(r) + footer(r) + '</div>';
}

function viewSync() {
  const n = live().length, ready = live().filter(r => r.status === 'ready').length;
  const snap = S.snapshot && S.snapshot.meta;
  return '<div class="card" style="margin-top:0"><b style="font-size:18px">' + (!configured() ? 'Sync is not set up yet' : S.sync.error ? 'Last sync had a problem' : navigator.onLine ? 'Connected to GitHub' : 'Offline: working from this phone') + '</b>' +
    (S.sync.error ? '<div class="note err">' + esc(S.sync.error) + '</div>' : '') +
    '<div class="stat"><div><b>' + n + '</b><span>records</span></div><div><b>' + ready + '</b><span>ready for the PC</span></div><div><b>' + (S.sync.dirty ? 'yes' : 'no') + '</b><span>unsynced changes</span></div></div>' +
    '<p class="small muted" style="margin:10px 0 0">Last sync ' + when(S.sync.lastSync) + '. Game data ' + (snap ? 'from ' + when(snap.builtAt) + ' (' + esc(snap.branch) + ' @ ' + esc(snap.commit) + ')' : 'not downloaded yet') + '.</p>' +
    '<div class="bar" style="margin-top:10px"><button class="btn primary" type="button" data-syncnow' + (configured() ? '' : ' disabled') + '>Sync now</button>' + (installEvt ? '<button class="btn" type="button" data-install>Install app</button>' : '') + '</div>' +
    '<div class="note">At the PC, tell Claude: “Apply my Companion changes.” Everything marked Ready gets built.</div></div>' +
    '<div class="card"><h3>GitHub data repository</h3><form id="cfg">' +
    '<label class="f" style="margin-top:0">Owner<input type="text" id="cfg-owner" value="' + esc(S.cfg.owner) + '" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
    '<label class="f">Repository<input type="text" id="cfg-repo" value="' + esc(S.cfg.repo) + '" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
    '<label class="f">Branch<input type="text" id="cfg-branch" value="' + esc(S.cfg.branch || 'main') + '" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
    '<label class="f">Access token<input type="password" id="cfg-token" value="' + esc(S.cfg.token) + '" autocomplete="off" placeholder="github_pat_…"></label>' +
    '<div class="hint">Stored only on this device. Use a fine-grained token limited to the data repository, with Contents: read and write.</div>' +
    '<div class="bar" style="margin-top:12px"><button class="btn primary" type="submit">Save and sync</button></div></form></div>' +
    '<div class="card"><h3>Backup</h3><p class="small muted" style="margin:0 0 8px">A file with all your records, for safekeeping or moving to another device. The token is not included.</p><div class="bar"><button class="btn small" type="button" data-export>Download backup</button><label class="btn small" style="display:inline-flex;align-items:center">Import backup<input type="file" id="import" accept="application/json,.json" hidden></label></div></div>' +
    '<p class="small muted" style="text-align:center">Design Companion ' + VERSION + '</p>';
}

// ---------- sheets (capture, picker) ----------
function renderSheet() {
  const o = $('#overlay'), s = ui.sheet;
  if (!s) { if (o.innerHTML) o.innerHTML = ''; return; }
  if (s.type === 'capture') {
    if (o.querySelector('#cap-sheet')) return;
    o.innerHTML = '<div class="sheet" data-closesheet><div role="dialog" aria-label="Quick capture"><div class="bar spread"><h2>Quick note</h2><button class="btn small" type="button" data-closesheet>Close</button></div>' +
      (s.link ? '<p class="small muted" style="margin:6px 0 0">About: <b>' + esc(s.link.n) + '</b></p>' : '') +
      '<form id="cap-sheet"><textarea id="cap-body" rows="4" style="margin-top:10px" placeholder="Idea, bug, balance concern…"></textarea><div class="wrap" style="margin-top:10px">' + NOTE_TYPES.map(t => '<button class="chip" type="button" data-captype="' + t + '" aria-pressed="false">' + t + '</button>').join('') + '</div>' +
      '<div class="bar" style="margin-top:12px"><button class="btn primary" type="submit">Save to inbox</button></div></form></div></div>';
    setTimeout(() => { const t = $('#cap-body'); if (t) t.focus(); }, 50);
    return;
  }
  if (s.type === 'sendback') {
    if (o.querySelector('#sb-form')) return;
    const r = S.records[s.id];
    o.innerHTML = '<div class="sheet" data-closesheet><div role="dialog" aria-label="Send back"><div class="bar spread"><h2>Send back to the PC</h2><button class="btn small" type="button" data-closesheet>Close</button></div>' +
      '<p class="small muted" style="margin:6px 0 0">' + esc(r ? recTitle(r) : '') + '</p><form id="sb-form"><textarea id="sb-body" rows="4" style="margin-top:10px" placeholder="What is still wrong, or what should change?"></textarea>' +
      '<div class="bar" style="margin-top:12px"><button class="btn primary" type="submit">Send back as Ready</button></div></form></div></div>';
    setTimeout(() => { const t = $('#sb-body'); if (t) t.focus(); }, 50);
    return;
  }
  if (s.type === 'picker') {
    const q = (s.q || '').toLowerCase();
    const kinds = s.mode === 'enemy' ? ['enemies'] : s.mode === 'troop' ? ['troops'] : DB_KINDS.map(d => d[0]);
    let res = [];
    kinds.forEach(k => items(k).forEach(it => { if (!q || (it.name + ' ' + it.id).toLowerCase().includes(q)) res.push({t: k, id: it.id, n: it.name, sub: dbLabel(k) + ' #' + it.id}); }));
    if (s.mode === 'link') live().filter(r => r.id !== ui.rec && (!q || recTitle(r).toLowerCase().includes(q))).forEach(r => res.push({t: 'rec', id: r.id, n: recTitle(r), sub: KIND_LABEL[r.kind]}));
    res = res.slice(0, 60);
    const listHtml = res.length ? res.map(x => '<button class="row" type="button" data-pick="' + esc(JSON.stringify([x.t, x.id, x.n])) + '"><span class="main"><b>' + esc(x.n) + '</b><span class="sub">' + esc(x.sub) + '</span></span></button>').join('') : '<div class="empty"><b>Nothing matches</b></div>';
    if (o.querySelector('#pick-q')) { o.querySelector('#pick-list').innerHTML = listHtml; return; }
    o.innerHTML = '<div class="sheet" data-closesheet><div role="dialog" aria-label="Pick"><div class="bar spread"><h2>' + (s.mode === 'enemy' ? 'Add an enemy' : s.mode === 'troop' ? 'Copy a troop' : 'Link to…') + '</h2><button class="btn small" type="button" data-closesheet>Close</button></div>' +
      '<input type="search" id="pick-q" placeholder="Search" style="margin-top:10px" aria-label="Search"><div class="list" id="pick-list">' + listHtml + '</div></div></div>';
  }
}

// ---------- events ----------
document.querySelector('nav').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (!b) return; ui.tab = b.dataset.tab; ui.rec = null; ui.db = null; ui.confirm = null; render(true); window.scrollTo(0, 0); });
$('#fab').addEventListener('click', () => { ui.sheet = {type: 'capture'}; renderSheet(); });
$('#sync').addEventListener('click', () => { if (updateReady && waitingSW) { waitingSW.postMessage('skipWaiting'); return; } ui.tab = 'sync'; ui.rec = null; ui.db = null; render(true); });
function openRec(id) { ui.rec = id; ui.confirm = null; render(true); window.scrollTo(0, 0); }
function curRec() { return ui.rec ? S.records[ui.rec] : null; }
function addLink(r, t, id, n) { r.links = r.links || []; if (!r.links.some(l => l.t === t && String(l.id) === String(id))) r.links.push({t, id, n}); }
function captureNote(text, types, link) {
  text = String(text || '').trim(); if (!text) return null;
  const r = newRecord('note', {body: text, tags: types || []});
  if (link) addLink(r, link.t, link.id, link.n);
  S.records[r.id] = r; touch(r); return r;
}
const view = $('#view');
view.addEventListener('click', e => {
  const t = e.target.closest('button,[data-open]'); if (!t) return;
  const d = t.dataset, r = curRec();
  if (d.open) openRec(d.open);
  else if (d.gostatus) { ui.tab = 'queue'; ui.qStatus = d.gostatus; ui.qKind = 'all'; ui.rec = null; render(true); window.scrollTo(0, 0); }
  else if (d.verify) { const x = S.records[d.verify]; if (x) { x.status = 'verified'; touch(x); render(true); } }
  else if (d.sendback) { ui.sheet = {type: 'sendback', id: d.sendback}; renderSheet(); }
  else if ('back' in d) { if (ui.rec) ui.rec = null; else ui.db = null; ui.confirm = null; render(true); }
  else if (d.qs) { ui.qStatus = d.qs; render(true); }
  else if (d.qk) { ui.qKind = d.qk; render(true); }
  else if (d.ds) { ui.designSeg = d.ds; render(true); }
  else if (d.dseg) { ui.dataSeg = d.dseg; ui.db = null; render(true); }
  else if (d.dk) { ui.dbKind = d.dk; ui.dbQ = ''; render(true); }
  else if (d.dbopen) { ui.db = {kind: ui.dbKind, id: Number(d.dbopen)}; render(true); window.scrollTo(0, 0); }
  else if (d.goto) { const [k, id] = d.goto.split(':'); ui.tab = 'data'; ui.dataSeg = 'db'; ui.dbKind = k; ui.db = {kind: k, id: Number(id)}; ui.rec = null; render(true); window.scrollTo(0, 0); }
  else if (d.new) { const nr = newRecord(d.new); S.records[nr.id] = nr; touch(nr); openRec(nr.id); }
  else if ('noteon' in d) { const it = byId(ui.db.kind, ui.db.id); ui.sheet = {type: 'capture', link: {t: ui.db.kind, id: it.id, n: it.name}}; renderSheet(); }
  else if ('propose' in d) {
    const it = byId(ui.db.kind, ui.db.id);
    let ex = live().find(x => x.kind === 'change' && x.data.table === ui.db.kind && x.data.itemId === it.id && ['idea', 'ready'].includes(x.status));
    if (!ex) { ex = newRecord('change', {data: {table: ui.db.kind, itemId: it.id, itemName: it.name, changes: {}, base: {}}}); addLink(ex, ui.db.kind, it.id, it.name); S.records[ex.id] = ex; touch(ex); }
    openRec(ex.id);
  }
  else if ('encfrom' in d) {
    const k = ui.db.kind, it = byId(k, ui.db.id), nr = newRecord('encounter');
    if (k === 'enemies') nr.data.enemies = [{id: it.id, n: 1}];
    else { const c = {}; (it.members || []).forEach(id => { c[id] = (c[id] || 0) + 1; }); nr.data.enemies = Object.keys(c).map(id => ({id: Number(id), n: c[id]})); nr.title = it.name; }
    addLink(nr, k, it.id, it.name); S.records[nr.id] = nr; touch(nr); ui.tab = 'design'; ui.designSeg = 'encounter'; ui.db = null; openRec(nr.id);
  }
  else if (d.track) {
    const [kind, id, asset, name, file] = JSON.parse(d.track);
    const nr = newRecord('asset', {title: name + ': ' + asset, data: {category: ASSET_CATS.includes(asset.replace(/ \(.*\)$/, '')) ? asset.replace(/ \(.*\)$/, '') : 'Other', character: '', file, auto: kind + ':' + id + ':' + asset}});
    addLink(nr, kind, id, name); S.records[nr.id] = nr; touch(nr); render(true);
  }
  else if (d.toggle && r) { const arr = (getPath(r, d.toggle) || []).slice(); const i = arr.indexOf(d.val); if (i >= 0) arr.splice(i, 1); else arr.push(d.val); setPath(r, d.toggle, arr); touch(r); render(true); }
  else if (d.picker) { ui.sheet = {type: 'picker', mode: d.picker, q: ''}; renderSheet(); }
  else if (d.unlink && r) { r.links.splice(Number(d.unlink), 1); touch(r); render(true); }
  else if (d.golink && r) { const l = r.links[Number(d.golink)]; if (l.t === 'rec') openRec(l.id); else { ui.tab = 'data'; ui.dataSeg = 'db'; ui.dbKind = l.t; ui.db = {kind: l.t, id: Number(l.id)}; ui.rec = null; render(true); } }
  else if (d.convert && r) {
    const nr = newRecord(d.convert); nr.links = (r.links || []).slice(); addLink(nr, 'rec', r.id, recTitle(r));
    if (d.convert === 'encounter') { nr.title = firstLine(r.body); nr.data.goal = r.body; } else { nr.title = firstLine(r.body); nr.body = r.body; }
    S.records[nr.id] = nr; touch(nr); r.status = 'idea'; addLink(r, 'rec', nr.id, KIND_LABEL[nr.kind]); touch(r); ui.tab = 'design'; ui.designSeg = d.convert; openRec(nr.id);
  }
  else if (d.encinc && r) { r.data.enemies[Number(d.encinc)].n++; touch(r); render(true); }
  else if (d.encdec && r) { const en = r.data.enemies[Number(d.encdec)]; en.n--; if (en.n <= 0) r.data.enemies.splice(Number(d.encdec), 1); touch(r); render(true); }
  else if ('addsetup' in d && r) { r.data.setups.push({name: 'Setup ' + String.fromCharCode(65 + r.data.setups.length), party: [], notes: ''}); touch(r); render(true); }
  else if (d.dupsetup && r) { const s = clone(r.data.setups[Number(d.dupsetup)]); s.name += ' (copy)'; r.data.setups.splice(Number(d.dupsetup) + 1, 0, s); touch(r); render(true); }
  else if (d.delsetup && r) { r.data.setups.splice(Number(d.delsetup), 1); touch(r); render(true); }
  else if ('del' in d) { ui.confirm = 'del'; render(true); }
  else if ('delyes' in d && r) { removeRecord(r.id); ui.rec = null; ui.confirm = null; render(true); }
  else if ('cancel' in d) { ui.confirm = null; render(true); }
  else if ('syncnow' in d) syncNow(true);
  else if ('install' in d && installEvt) { installEvt.prompt(); installEvt = null; }
  else if ('export' in d) exportBackup();
});
view.addEventListener('change', e => {
  const t = e.target, r = curRec();
  if (t.id === 'show-ok') { ui.showOk = t.checked; render(true); return; }
  if (t.id === 'import' && t.files && t.files[0]) { importBackup(t.files[0]); return; }
  if (r && t.tagName === 'SELECT' && t.dataset.bind) { setPath(r, t.dataset.bind, t.value); touch(r); render(true); }
});
const timers = {};
const later = (k, fn) => { clearTimeout(timers[k]); timers[k] = setTimeout(fn, 400); };
view.addEventListener('input', e => {
  const t = e.target, d = t.dataset, r = curRec();
  if (t.id === 'db-q') { ui.dbQ = t.value; const q = t.value.trim().toLowerCase(); const changed = new Set(live().filter(x => x.kind === 'change' && x.data.table === ui.dbKind).map(x => x.data.itemId)); $('#db-list').innerHTML = dbRows(items(ui.dbKind).filter(it => !q || (it.name + ' ' + it.id + ' ' + (it.description || '') + ' ' + (it.note || '')).toLowerCase().includes(q)), changed); return; }
  if (!r) return;
  if (d.bind && t.tagName !== 'SELECT') { const id = r.id, path = d.bind, val = t.value; later('b' + path, () => { const rr = S.records[id]; if (!rr) return; setPath(rr, path, val); touch(rr); }); }
  else if (d.cf) {
    const id = r.id, field = d.cf, it = byId(r.data.table, r.data.itemId); if (!it) return;
    let val;
    if (field === 'params') { val = ('params' in r.data.changes ? r.data.changes.params : it.params).slice(); val[Number(d.i)] = Number(t.value) || 0; }
    else val = t.type === 'number' ? Number(t.value) || 0 : t.value;
    later('c' + field, () => { const rr = S.records[id]; if (!rr) return; const orig = getPath(it, field); if (JSON.stringify(val) === JSON.stringify(orig)) { delete rr.data.changes[field]; delete rr.data.base[field]; } else { rr.data.changes[field] = val; rr.data.base[field] = orig; } touch(rr); });
  }
});
view.addEventListener('focusout', () => setTimeout(() => { if (pendingRender && !typing()) render(); }, 0));
view.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'cap-inline') { const inp = $('#cap-text'); if (captureNote(inp.value, [])) { inp.value = ''; render(true); } }
  else if (e.target.id === 'cfg') {
    S.cfg = {owner: $('#cfg-owner').value.trim(), repo: $('#cfg-repo').value.trim(), branch: $('#cfg-branch').value.trim() || 'main', token: $('#cfg-token').value.trim()};
    S.sync.error = ''; persist('cfg');
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    render(true); syncNow(true);
  }
});
const overlay = $('#overlay');
overlay.addEventListener('click', e => {
  const t = e.target;
  if (t.matches('[data-closesheet]') && (t.classList.contains('sheet') || t.tagName === 'BUTTON')) { ui.sheet = null; renderSheet(); return; }
  const b = t.closest('button'); if (!b) return;
  if (b.dataset.captype) b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
  if (b.dataset.pick) {
    const [kind, id, n] = JSON.parse(b.dataset.pick), r = curRec(), mode = ui.sheet.mode;
    if (r && mode === 'link') addLink(r, kind, id, n);
    if (r && mode === 'enemy') { const ex = r.data.enemies.find(x => x.id === id); if (ex) ex.n++; else r.data.enemies.push({id, n: 1}); }
    if (r && mode === 'troop') { const tr = byId('troops', id); (tr.members || []).forEach(eid => { const ex = r.data.enemies.find(x => x.id === eid); if (ex) ex.n++; else r.data.enemies.push({id: eid, n: 1}); }); if (!r.title) r.title = tr.name; addLink(r, 'troops', id, n); }
    if (r) touch(r);
    ui.sheet = null; renderSheet(); render(true);
  }
});
overlay.addEventListener('input', e => { if (e.target.id === 'pick-q') { ui.sheet.q = e.target.value; renderSheet(); } });
overlay.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'sb-form') {
    const x = S.records[ui.sheet && ui.sheet.id], txt = $('#sb-body').value.trim();
    if (x) { x.body = (x.body ? x.body.trim() + '\n\n' : '') + '[Sent back ' + new Date().toLocaleDateString() + ']' + (txt ? ' ' + txt : ''); x.status = 'ready'; touch(x); }
    ui.sheet = null; renderSheet(); render(true); return;
  }
  const types = [...overlay.querySelectorAll('[data-captype][aria-pressed=true]')].map(b => b.dataset.captype);
  if (captureNote($('#cap-body').value, types, ui.sheet && ui.sheet.link)) { ui.sheet = null; renderSheet(); render(); }
});

function exportBackup() {
  const blob = new Blob([JSON.stringify({app: 'design-companion', version: VERSION, exportedAt: Date.now(), records: Object.values(S.records)}, null, 1)], {type: 'application/json'});
  const a = document.createElement('a'), d = new Date();
  a.href = URL.createObjectURL(blob); a.download = 'companion-backup-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.json';
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function importBackup(file) {
  const fr = new FileReader();
  fr.onload = () => {
    try {
      const j = JSON.parse(fr.result); let n = 0;
      (j.records || []).forEach(r => { const l = S.records[r.id]; if (r && r.id && (!l || (r.updatedAt || 0) > (l.updatedAt || 0))) { S.records[r.id] = r; n++; } });
      S.sync.dirty = true; S.sync.error = n ? '' : 'The backup had nothing newer than this device.'; persist('records'); syncSoon(); render(true);
    } catch (e) { S.sync.error = 'That file is not a Design Companion backup.'; render(true); }
  };
  fr.readAsText(file);
}

// ---------- service worker, install ----------
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (ui.tab === 'sync') render(); });
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then(reg => {
    const watch = w => { if (!w) return; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) { waitingSW = w; updateReady = true; pill(); } }); };
    if (reg.waiting && navigator.serviceWorker.controller) { waitingSW = reg.waiting; updateReady = true; pill(); }
    reg.addEventListener('updatefound', () => watch(reg.installing));
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
}

// ---------- boot ----------
(async () => {
  const [records, snapshot, assets, cfg, sync, u, artm, artidx] = await Promise.all(['records', 'snapshot', 'assets', 'cfg', 'sync', 'ui', 'art', 'artidx'].map(k => store.get(k)));
  if (records) S.records = records;
  if (snapshot) S.snapshot = snapshot;
  if (assets) S.assets = assets;
  if (cfg) S.cfg = Object.assign(S.cfg, cfg);
  if (sync) S.sync = Object.assign(S.sync, sync, {busy: false});
  if (u) Object.assign(ui, u);
  if (ui.tab === 'inbox') ui.tab = 'today';
  if (artm) S.art = artm;
  if (artidx) S.artidx = artidx;
  await loadArt().catch(() => {});
  if (!configured() && !u) ui.tab = 'sync';
  render(true); pill();
  syncNow(false);
})();
})();
