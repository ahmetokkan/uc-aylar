'use strict';

/* ------------------------------------------------------------------
 * AYARLAR — Tarihler tahminidir; Diyanet takviminden kontrol edip
 * gerekirse burada düzeltin. (YYYY-AA-GG)
 * ------------------------------------------------------------------ */
const CONFIG = {
  start: '2026-12-10',               // Regaip Kandili (üç aylar başlangıcı)
  end: '2027-03-09',                 // Ramazan Bayramı arifesi
  months: [
    { name: 'Recep',   short: 'R', start: '2026-12-11' },
    { name: 'Şaban',   short: 'Ş', start: '2027-01-10' },
    { name: 'Ramazan', short: 'Rz', start: '2027-02-08' },
  ],
  bayram: '2027-03-10',
  special: [
    { d: '2026-12-10', n: 'Regaip Kandili' },
    { d: '2027-01-05', n: 'Miraç Kandili' },
    { d: '2027-01-23', n: 'Berat Kandili' },
    { d: '2027-02-07', n: 'İlk teravih' },
    { d: '2027-02-08', n: 'Ramazan’ın ilk günü' },
    { d: '2027-03-05', n: 'Kadir Gecesi' },
    { d: '2027-03-09', n: 'Arefe' },
    { d: '2027-03-10', n: 'Ramazan Bayramı' },
  ],
};

// Bildirim sunucusu (Cloudflare Worker) ve VAPID genel anahtarı
CONFIG.push = {
  server: 'https://ucaylar-push.nuryolcusu11.workers.dev',
  vapidPublic: 'BP-aaaN_Y8Yqbjq6DIMh20LObtajgdOOXCBDSrQOMyfe2bfj4DnA34F-YHtWtxs4b_A7VFo9CZ6x6eOCCx2Va7w',
};

const DEFAULT_TASKS = [
  { id: 'kuran',    name: "Kur'an-ı Kerim okuma", type: 'daily', target: 1,   icon: '📖' },
  { id: 'teheccud', name: 'Teheccüd namazı',      type: 'daily', target: 1,   icon: '🌙' },
  { id: 'hadis',    name: 'Hadis okuma',          type: 'daily', target: 1,   icon: '📜' },
  { id: 'tefsir',   name: 'Tefsir okuma',         type: 'daily', target: 1,   icon: '📚' },
  { id: 'salavat',  name: 'Salavat-ı Şerife',     type: 'daily', target: 100, icon: '🤲' },
];

const STORE = 'ucaylar.v1';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------- Tarih yardımcıları (yerel saat) ---------------- */
const pad = (n) => String(n).padStart(2, '0');
const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return toKey(d); };
const todayKey = () => toKey(new Date());
const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
const weekKey = (k) => { const d = parse(k); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return toKey(d); };
const fmt = (k, opts) => parse(k).toLocaleDateString('tr-TR', opts);

/* ---------------- Durum ---------------- */
function freshState() {
  return {
    version: 1,
    tasks: DEFAULT_TASKS.map((t) => ({ ...t, createdAt: '2000-01-01', deletedAt: null })),
    log: {},   // { 'YYYY-AA-GG': { taskId: sayı } }
    wlog: {},  // { haftanınPazartesisi: { taskId: sayı } }
  };
}
function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && Array.isArray(s.tasks)) return { log: {}, wlog: {}, ...s };
  } catch (e) { /* bozuk veri: sıfırdan başla */ }
  return freshState();
}
function save() { localStorage.setItem(STORE, JSON.stringify(state)); }

let state = loadState();
let sel = todayKey();
let lastToday = sel;

const isActive = (t, k) => t.createdAt <= k && (!t.deletedAt || k < t.deletedAt);
const activeTasks = (type, k) => state.tasks.filter((t) => t.type === type && isActive(t, k));
const bookOf = (t) => (t.type === 'daily' ? state.log : state.wlog);
const bucketOf = (t, k) => (t.type === 'daily' ? k : weekKey(k));
const getCount = (t, k) => (bookOf(t)[bucketOf(t, k)] || {})[t.id] || 0;

function dayComplete(k) {
  const ts = activeTasks('daily', k);
  return ts.length > 0 && ts.every((t) => getCount(t, k) >= t.target);
}
function weekComplete(k) {
  const ts = activeTasks('weekly', k);
  return ts.length > 0 && ts.every((t) => getCount(t, k) >= t.target);
}

function setCount(t, k, v) {
  const wasDay = dayComplete(k), wasWeek = weekComplete(k);
  const before = getCount(t, k);
  v = Math.max(0, Math.min(Math.round(v), 99999));
  const book = bookOf(t), b = bucketOf(t, k);
  book[b] = book[b] || {};
  if (v) book[b][t.id] = v; else delete book[b][t.id];
  if (!Object.keys(book[b]).length) delete book[b];
  save();
  render();
  if (t.type === 'daily' && !wasDay && dayComplete(k)) {
    toast(`Elhamdülillah! Günün tamam — zincir ${currentStreak()} gün 🔗`);
    vibrate([30, 40, 30]);
  } else if (t.type === 'weekly' && !wasWeek && weekComplete(k)) {
    toast('Haftalık görevler tamam, Allah kabul etsin 🌿');
  } else if (t.target > 1 && before < t.target && v >= t.target) {
    toast(`${t.name}: hedef ${t.target} tamamlandı ✨`);
    vibrate(25);
  } else {
    vibrate(8);
  }
}

/* ---------------- Zincir istatistikleri ---------------- */
function currentStreak() {
  let k = todayKey(), n = 0;
  if (dayComplete(k)) n++;
  k = addDays(k, -1);
  while (dayComplete(k)) { n++; k = addDays(k, -1); }
  return n;
}
function longestAndTotal() {
  const keys = Object.keys(state.log).sort();
  if (!keys.length) return { best: 0, total: 0 };
  let best = 0, run = 0, total = 0;
  const today = todayKey();
  for (let k = keys[0]; k <= today; k = addDays(k, 1)) {
    if (dayComplete(k)) { run++; total++; best = Math.max(best, run); } else run = 0;
  }
  return { best, total };
}
function dayStatus(k, today) {
  if (k > today) return 'future';
  const ts = activeTasks('daily', k);
  const done = ts.filter((t) => getCount(t, k) >= t.target).length;
  const any = ts.some((t) => getCount(t, k) > 0);
  if (ts.length && done === ts.length) return 'done';
  if (any) return 'partial';
  return k === today ? 'future' : 'missed';
}

/* ---------------- Metinler ---------------- */
const specialOf = (k) => CONFIG.special.find((s) => s.d === k);
function monthOf(k) {
  return [...CONFIG.months].reverse().find((m) => k >= m.start && k <= CONFIG.end);
}
function phaseText(k) {
  if (k < CONFIG.start) return `Üç aylara ${diffDays(k, CONFIG.start)} gün kaldı`;
  if (k > CONFIG.end) return k <= addDays(CONFIG.bayram, 2) ? 'Bayramınız mübarek olsun' : 'Üç aylar tamamlandı';
  const m = monthOf(k);
  if (!m) return 'Üç aylar başlıyor · Regaip Kandili';
  return `${m.name} ayı · ${diffDays(m.start, k) + 1}. gün`;
}

/* ---------------- Çizim ---------------- */
function taskItem(t, k) {
  const c = getCount(t, k), done = c >= t.target;
  const li = document.createElement('li');
  li.className = 'task' + (done ? ' done' : '');
  const icon = `<span class="ico">${esc(t.icon || '•')}</span>`;
  if (t.target === 1) {
    li.innerHTML = `<button class="check" aria-pressed="${done}">${icon}<span class="name">${esc(t.name)}</span><span class="box">${done ? '✓' : ''}</span></button>`;
    li.querySelector('button').onclick = () => setCount(t, k, done ? 0 : 1);
  } else {
    const pct = Math.min(100, (c / t.target) * 100);
    const big = t.target >= 33 ? 33 : null;
    li.innerHTML = `<div class="counter">
      <div class="crow">${icon}<span class="name">${esc(t.name)}</span><span class="cnt">${c} / ${t.target}</span></div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="cbtns">
        <button data-d="-1" aria-label="Bir azalt">−1</button>
        <button class="plus" data-d="1">+1</button>
        <button data-d="10">+10</button>
        ${big ? `<button data-d="${big}">+${big}</button>` : `<button data-d="${t.target}" aria-label="Tamamla">✓</button>`}
      </div></div>`;
    li.querySelectorAll('[data-d]').forEach((b) => {
      b.onclick = () => setCount(t, k, getCount(t, k) + Number(b.dataset.d));
    });
  }
  return li;
}

function renderList(el, tasks, k, emptyMsg) {
  el.innerHTML = '';
  if (!tasks.length) {
    el.innerHTML = `<li class="empty-msg">${emptyMsg}</li>`;
    return;
  }
  tasks.forEach((t) => el.appendChild(taskItem(t, k)));
}

function setPill(el, tasks, k) {
  const done = tasks.filter((t) => getCount(t, k) >= t.target).length;
  el.textContent = tasks.length ? `${done}/${tasks.length}` : '—';
  el.classList.toggle('full', tasks.length > 0 && done === tasks.length);
}

function renderChain(today) {
  const el = $('#chain');
  el.innerHTML = '';
  const offset = (parse(CONFIG.start).getDay() + 6) % 7;
  for (let i = 0; i < offset; i++) {
    const s = document.createElement('span');
    s.className = 'cell blank';
    el.appendChild(s);
  }
  const n = diffDays(CONFIG.start, CONFIG.end);
  for (let i = 0; i <= n; i++) {
    const k = addDays(CONFIG.start, i);
    const sp = specialOf(k);
    const ms = CONFIG.months.find((m) => m.start === k);
    const b = document.createElement('button');
    b.className = ['cell', dayStatus(k, today), k === today && 'today', k === sel && 'sel', sp && 'sp', ms && 'ms']
      .filter(Boolean).join(' ');
    if (ms) b.dataset.m = ms.short;
    b.textContent = parse(k).getDate();
    b.title = fmt(k, { day: 'numeric', month: 'long' }) + (sp ? ' · ' + sp.n : '') + (ms ? ' · ' + ms.name + ' başlangıcı' : '');
    if (k <= today) b.onclick = () => { sel = k; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    else b.disabled = true;
    el.appendChild(b);
  }
  $('#monthNote').textContent = CONFIG.months
    .map((m) => `${m.short} = ${m.name} (${fmt(m.start, { day: 'numeric', month: 'short' })})`).join(' · ') +
    ' · nokta = kandil/özel gün';
}

function renderSpecial(today) {
  const el = $('#special');
  let msg = '';
  const sp = specialOf(sel);
  if (sp) msg = `✨ ${sel === today ? 'Bugün' : fmt(sel, { day: 'numeric', month: 'long' })}: ${sp.n}`;
  else if (sel === today) {
    const next = CONFIG.special.find((s) => s.d > today && diffDays(today, s.d) <= 3);
    if (next) {
      const d = diffDays(today, next.d);
      msg = `🌙 ${d === 1 ? 'Yarın' : d + ' gün sonra'}: ${next.n}`;
    }
  }
  el.textContent = msg;
  el.classList.toggle('hidden', !msg);
}

function render() {
  const today = todayKey();
  if (sel > today) sel = today;

  // Başlık ve istatistik
  $('#phase').textContent = phaseText(today);
  $('#streakNum').textContent = currentStreak();
  const { best, total } = longestAndTotal();
  $('#bestNum').textContent = best;
  $('#doneDays').textContent = total;

  const span = diffDays(CONFIG.start, CONFIG.end) + 1;
  const passed = Math.max(0, Math.min(span, diffDays(CONFIG.start, today) + 1));
  $('#seasonFill').style.width = (passed / span) * 100 + '%';
  $('#seasonText').textContent = today < CONFIG.start
    ? `${fmt(CONFIG.start, { day: 'numeric', month: 'long' })} – ${fmt(CONFIG.end, { day: 'numeric', month: 'long' })} · ${span} gün`
    : today > CONFIG.end ? `${span} günün tamamı geride kaldı` : `${passed}. gün / ${span} · kalan ${span - passed} gün`;

  renderSpecial(today);

  // Gün gezintisi
  $('#dayTitle').textContent = fmt(sel, { day: 'numeric', month: 'long', weekday: 'long' });
  const back = diffDays(sel, today);
  $('#daySub').textContent = back === 0 ? 'Bugün' : back === 1 ? 'Dün' : `${back} gün önce`;
  $('#nextDay').disabled = sel >= today;

  // Görevler
  const daily = activeTasks('daily', sel);
  renderList($('#dailyList'), daily, sel, 'Günlük görev yok. ⚙︎ menüsünden ekleyebilirsin.');
  setPill($('#dailyProg'), daily, sel);

  const weekly = activeTasks('weekly', sel);
  renderList($('#weeklyList'), weekly, sel, 'Haftalık görev yok. Örn: Cuma Kehf suresi, 1 cüz hatim, sadaka…');
  setPill($('#weeklyProg'), weekly, sel);
  const wk = weekKey(sel);
  $('#weekRange').textContent = `${fmt(wk, { day: 'numeric', month: 'short' })} – ${fmt(addDays(wk, 6), { day: 'numeric', month: 'short' })} haftası`;

  renderChain(today);
}

/* ---------------- Görev yönetimi ---------------- */
function renderManage() {
  const today = todayKey();
  for (const [type, elId] of [['daily', '#mDaily'], ['weekly', '#mWeekly']]) {
    const el = $(elId);
    el.innerHTML = '';
    const list = state.tasks.filter((t) => t.type === type && !t.deletedAt);
    if (!list.length) el.innerHTML = '<li class="muted small">Görev yok</li>';
    list.forEach((t, i) => {
      const li = document.createElement('li');
      li.innerHTML = `<span class="ico">${esc(t.icon || '•')}</span>
        <span class="mname">${esc(t.name)}${t.target > 1 ? ` <span class="mt">× ${t.target}</span>` : ''}</span>
        <button data-a="up" aria-label="Yukarı" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button data-a="del" class="del">Sil</button>`;
      li.querySelector('[data-a="up"]').onclick = () => moveUp(t);
      li.querySelector('[data-a="del"]').onclick = () => {
        if (!confirm(`"${t.name}" silinsin mi?\nGeçmiş günlerin kayıtları korunur.`)) return;
        // Bugün eklendiyse tamamen kaldır, değilse bugünden itibaren pasif yap (geçmiş zincir bozulmasın)
        if (t.createdAt >= today) state.tasks = state.tasks.filter((x) => x !== t);
        else t.deletedAt = today;
        save(); renderManage(); render();
      };
      el.appendChild(li);
    });
  }
}
function moveUp(t) {
  const same = state.tasks.filter((x) => x.type === t.type && !x.deletedAt);
  const prev = same[same.indexOf(t) - 1];
  if (!prev) return;
  const a = state.tasks.indexOf(prev), b = state.tasks.indexOf(t);
  [state.tasks[a], state.tasks[b]] = [state.tasks[b], state.tasks[a]];
  save(); renderManage(); render();
}

$('#addForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#fName').value.trim();
  if (!name) return;
  const target = Math.max(1, Math.min(10000, parseInt($('#fTarget').value, 10) || 1));
  state.tasks.push({
    id: 't' + Date.now().toString(36),
    name,
    type: $('#fType').value,
    target,
    icon: $('#fIcon').value.trim() || (target > 1 ? '📿' : '✨'),
    createdAt: todayKey(),
    deletedAt: null,
  });
  save();
  $('#fName').value = ''; $('#fIcon').value = ''; $('#fTarget').value = 1;
  renderManage(); render();
  toast('Görev eklendi');
});

/* ---------------- Yedek ---------------- */
$('#btnExport').onclick = async () => {
  const name = `ucaylar-yedek-${todayKey()}.json`;
  const json = JSON.stringify(state, null, 2);
  const file = new File([json], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Üç Aylar yedeği' }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
$('#fImport').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const s = JSON.parse(await f.text());
    if (!s || !Array.isArray(s.tasks) || typeof s.log !== 'object') throw new Error('format');
    if (!confirm('Yedek yüklensin mi? Mevcut veriler yedektekilerle değiştirilecek.')) return;
    state = { log: {}, wlog: {}, ...s };
    save(); renderManage(); render();
    toast('Yedek yüklendi');
  } catch (err) {
    alert('Bu dosya geçerli bir yedek değil.');
  }
};
$('#btnReset').onclick = () => {
  if (!confirm('Tüm görevler ve işaretlemeler silinecek. Emin misin?')) return;
  if (!confirm('Bu işlem geri alınamaz. Yedeğin yoksa önce "Dışa aktar" yap. Devam edilsin mi?')) return;
  state = freshState();
  save(); renderManage(); render();
};

/* ---------------- Bildirim (Web Push) ---------------- */
const NOTIF_KEY = 'ucaylar.notif';
function notifPref() {
  try { return { on: false, time: '20:00', ...JSON.parse(localStorage.getItem(NOTIF_KEY)) }; }
  catch (e) { return { on: false, time: '20:00' }; }
}
function urlB64(s) {
  const b = atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
async function postJSON(path, body) {
  const r = await fetch(CONFIG.push.server + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error('Bildirim sunucusuna ulaşılamadı (' + r.status + ')');
  return r;
}
async function enableNotif(time) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error('Bildirimler bu tarayıcıda desteklenmiyor. Uygulamayı ana ekrandan açın.');
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    throw new Error('Bildirim izni verilmedi. Ayarlar > Bildirimler > Üç Aylar bölümünden açabilirsin.');
  }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(CONFIG.push.vapidPublic) });
  }
  await postJSON('/subscribe', { subscription: sub.toJSON(), time });
}
async function disableNotif() {
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.ready : null;
  const sub = reg && (await reg.pushManager.getSubscription());
  if (sub) {
    await postJSON('/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  }
}
function renderNotif() {
  const p = notifPref();
  $('#nOn').checked = p.on;
  $('#nTime').value = p.time;
}
async function changeNotif() {
  const on = $('#nOn').checked, time = $('#nTime').value;
  if (!/^\d{2}:\d{2}$/.test(time)) return;
  try {
    if (on) await enableNotif(time); else await disableNotif();
    localStorage.setItem(NOTIF_KEY, JSON.stringify({ on, time }));
    toast(on ? `Her gün ${time} için bildirim açıldı` : 'Bildirimler kapatıldı');
  } catch (e) {
    $('#nOn').checked = false;
    localStorage.setItem(NOTIF_KEY, JSON.stringify({ on: false, time }));
    toast(e.message);
  }
}
$('#nOn').onchange = changeNotif;
$('#nTime').onchange = changeNotif;

/* ---------------- Genel ---------------- */
let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}
function vibrate(p) { if (navigator.vibrate) navigator.vibrate(p); }

const dlg = $('#manage');
$('#btnManage').onclick = () => { renderManage(); renderNotif(); dlg.showModal(); };
dlg.addEventListener('click', (e) => {
  if (e.target === dlg || e.target.closest('[data-close]')) dlg.close();
});
$('#prevDay').onclick = () => { sel = addDays(sel, -1); render(); };
$('#nextDay').onclick = () => { if (sel < todayKey()) { sel = addDays(sel, 1); render(); } };

// Gün değişimini yakala (uygulama arka planda açık kaldıysa)
function checkRollover() {
  const t = todayKey();
  if (t !== lastToday) {
    if (sel === lastToday) sel = t;
    lastToday = t;
    render();
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkRollover(); });
setInterval(checkRollover, 60 * 1000);

render();

if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
