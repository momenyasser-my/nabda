/* نبضة — pregnancy companion (offline web app). All data stays on the phone. Text lives in i18n.js. */
"use strict";

// ---------------------------------------------------------------- helpers
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const dayKey = (d = new Date()) => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const parseDay = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const dayDiff = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const toLocalInput = d => { d = new Date(d); return `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const minutesToHHMM = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const hhmmToMinutes = (s, fallback = 0) => { if (!s || !s.includes(":")) return fallback; const [h, m] = s.split(":").map(Number); return h * 60 + m; };
const parseNum = s => { const v = parseFloat(String(s || "").replace(/[٠-٩]/g, c => "٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(",", ".")); return isFinite(v) ? v : null; };

// ---------------------------------------------------------------- state
const KEY = "nabda.v1";
const blank = () => ({
  settings: { lang: "ar", momName: "", babyName: "", gender: "girl", lmp: "", preWeight: null, onboarded: false },
  kicks: [], sessions: [], meds: [], doses: {}, appts: [], questions: [], weights: [], babyWeights: [], contractions: [], ctActive: null, bag: null
});
let S = (() => {
  try { const s = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || "{}")); s.settings = Object.assign(blank().settings, s.settings); return s; }
  catch { return blank(); }
})();
const LINK_KEY = "nabda.link", PARTNER_KEY = "nabda.partner";
const readJSON = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
let link = readJSON(LINK_KEY);         // mother: { id, write, read, notif, code, codeExp }
let partner = readJSON(PARTNER_KEY);   // partner: { id, read, lang, notif, cache, updated }
const save = () => { if (partner) return; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { alert(L().storageFull); } scheduleSync(); };

// language
const L = () => I18N[S.settings.lang] || I18N.ar;
const num = (n, frac = 0) => new Intl.NumberFormat(L().locale, { maximumFractionDigits: frac }).format(n);
const N = n => num(n);
const fmt = (d, o) => new Intl.DateTimeFormat(L().locale, o).format(d instanceof Date ? d : new Date(d));
const timeOf = d => fmt(d, { hour: "numeric", minute: "2-digit" });
const longDate = d => fmt(d, { day: "numeric", month: "long", year: "numeric" });
const timeLabel = m => { const d = new Date(); d.setHours(Math.floor(m / 60), m % 60, 0, 0); return timeOf(d); };

// photos live in IndexedDB (too big for localStorage)
const idb = new Promise(res => {
  const r = indexedDB.open("nabda", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("photos");
  r.onsuccess = () => res(r.result); r.onerror = () => res(null);
});
const photoCache = {};
async function putPhoto(id, url) { photoCache[id] = url; const db = await idb; if (db) db.transaction("photos", "readwrite").objectStore("photos").put(url, id); }
async function getPhoto(id) {
  if (photoCache[id]) return photoCache[id];
  const db = await idb; if (!db) return null;
  return new Promise(res => { const q = db.transaction("photos").objectStore("photos").get(id); q.onsuccess = () => { photoCache[id] = q.result; res(q.result); }; q.onerror = () => res(null); });
}
async function delPhoto(id) { delete photoCache[id]; const db = await idb; if (db) db.transaction("photos", "readwrite").objectStore("photos").delete(id); }
async function hydratePhotos(root = document) {
  for (const img of root.querySelectorAll("img[data-photo]")) { const src = await getPhoto(img.dataset.photo); if (src) { img.src = src; img.hidden = false; } }
}
function readImage(file, maxSide = 1000) {
  return new Promise(res => {
    const fr = new FileReader();
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, maxSide / Math.max(img.width, img.height));
        const c = document.createElement("canvas"); c.width = img.width * k; c.height = img.height * k;
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", 0.78));
      };
      img.onerror = () => res(null); img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

// ---------------------------------------------------------------- domain
const babyName = () => (S.settings.babyName || "").trim() || L().babyDefault[S.settings.gender];
function pregnancy(now = new Date()) {
  if (!S.settings.lmp) return null;
  const lmp = parseDay(S.settings.lmp);
  const total = Math.max(0, dayDiff(lmp, now));
  const weeks = Math.floor(total / 7), days = total % 7, due = addDays(lmp, 280);
  return { lmp, total, weeks, days, due, daysLeft: Math.max(0, 280 - total), progress: Math.min(1, total / 280),
    trimester: L().trimesters[weeks < 14 ? 0 : weeks < 28 ? 1 : 2], weekOn: d => dayDiff(lmp, new Date(d)) / 7 };
}
const lmpFromWeeks = (w, d) => dayKey(addDays(new Date(), -(w * 7 + d)));
const lmpFromDue = due => dayKey(addDays(parseDay(due), -280));

const SIZES = [[4, "🌱", .1, 0], [5, "🌱", .2, 0], [6, "🫘", .6, 0], [7, "🫐", 1.3, 1], [8, "🫘", 1.6, 1], [9, "🍇", 2.3, 2], [10, "🌴", 3.1, 4],
  [11, "🟣", 4.1, 7], [12, "🍋", 5.4, 14], [13, "🫛", 7.4, 23], [14, "🍋", 8.7, 43], [15, "🍎", 10.1, 70], [16, "🥑", 11.6, 100], [17, "🔴", 13, 140],
  [18, "🫑", 14.2, 190], [19, "🍅", 15.3, 240], [20, "🍌", 25.6, 300], [21, "🥕", 26.7, 360], [22, "🥭", 27.8, 430], [23, "🥭", 28.9, 500],
  [24, "🌽", 30, 600], [25, "🥦", 34.6, 660], [26, "🥬", 35.6, 760], [27, "🥬", 36.6, 875], [28, "🍆", 37.6, 1000], [29, "🎃", 38.6, 1150],
  [30, "🥬", 39.9, 1320], [31, "🥥", 41.1, 1500], [32, "🥒", 42.4, 1700], [33, "🍍", 43.7, 1920], [34, "🍈", 45, 2150], [35, "🍈", 46.2, 2380],
  [36, "🥬", 47.4, 2620], [37, "🥬", 48.6, 2860], [38, "🧅", 49.8, 3080], [39, "🍉", 50.7, 3290], [40, "🍉", 51.2, 3460]]
  .map(([week, emoji, cm, g], i) => ({ week, emoji, cm, g, i }));
const sizeFor = w => SIZES[Math.min(40, Math.max(4, w)) - 4];
const fruitName = s => L().fruits[s.i];
const typicalWeight = w => { if (w < 4) return null; const lo = sizeFor(Math.floor(w)), hi = sizeFor(Math.ceil(w)); return lo.g + (hi.g - lo.g) * (w - Math.floor(w)); };
const kicksOn = d => { const k = dayKey(d); return S.kicks.filter(t => dayKey(t) === k); };
const GOAL = 10, H12 = 12 * 3600e3;   // target: 10 felt movements within 12 hours
// true if some 12-hour window of these kicks holds 10 or more
const tenIn12 = list => { const k = [...list].sort((a, b) => a - b); for (let i = 0; i + GOAL - 1 < k.length; i++) if (k[i + GOAL - 1] - k[i] <= H12) return true; return false; };
const medSlots = m => (m.times === 3 ? [0, 2, 1] : m.times === 2 ? [0, 1] : [m.onceSlot || 0]);   // 0 morning, 2 afternoon, 1 evening
const slotMinutes = (m, s) => (s === 0 ? m.morning : s === 2 ? (m.noon ?? 840) : m.evening);
const slotName = s => (s === 0 ? L().morning : s === 2 ? L().noon : L().evening);

// ---------------------------------------------------------------- UI plumbing
let tab = "home", followTab = "appts", selWeek = null, editingAppt = null, editingMed = null;
function haptic() { try { $("#hapticLbl").click(); } catch { } if (navigator.vibrate) navigator.vibrate(12); }
let toastTimer;
function toast(text, actionLabel, action) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(text)}</span>${actionLabel ? `<button id="toastBtn">${esc(actionLabel)}</button>` : ""}`;
  t.classList.remove("hidden", "out"); void t.offsetWidth; t.classList.add("in");
  if (actionLabel) $("#toastBtn").onclick = () => { action(); hideToast(); };
  clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, 4000);
}
function hideToast() { const t = $("#toast"); t.classList.add("out"); setTimeout(() => t.classList.add("hidden"), 200); }
function openSheet(title, html, onOpen) {
  const sh = $("#sheet");
  $("#sheetCard").innerHTML = `<div class="grabber"></div><div class="sheet-head"><h2>${esc(title)}</h2><button class="btn soft sm" data-act="closeSheet">${L().close}</button></div>${html}`;
  sh.classList.remove("hidden", "closing"); void sh.offsetWidth; sh.classList.add("open");
  hydratePhotos($("#sheetCard")); onOpen && onOpen($("#sheetCard"));
}
function closeSheet() {
  const sh = $("#sheet"); stopSessionTimer();
  sh.classList.remove("open"); sh.classList.add("closing");
  setTimeout(() => { sh.classList.add("hidden"); sh.classList.remove("closing"); $("#sheetCard").innerHTML = ""; render(); }, 230);
}
const sheetOpen = () => !$("#sheet").classList.contains("hidden");

// in-app confirmation (browser confirm() can be silently blocked)
function askConfirm(message, okLabel, danger = true) {
  return new Promise(resolve => {
    const d = document.createElement("div");
    d.className = "dialog";
    d.innerHTML = `<div class="dialog-card"><p>${esc(message)}</p><div class="two">
      <button class="btn soft" data-r="0">${L().cancel}</button><button class="btn ${danger ? "danger-solid" : ""}" data-r="1">${esc(okLabel)}</button></div></div>`;
    document.body.appendChild(d); void d.offsetWidth; d.classList.add("open");
    const done = v => { d.classList.remove("open"); setTimeout(() => d.remove(), 200); resolve(v); };
    d.addEventListener("click", e => { const b = e.target.closest("[data-r]"); if (b) done(b.dataset.r === "1"); else if (e.target === d) done(false); });
  });
}
function askText(title, value) {
  return new Promise(resolve => {
    const d = document.createElement("div");
    d.className = "dialog";
    d.innerHTML = `<div class="dialog-card"><p><b>${esc(title)}</b></p><textarea class="dlg-input" rows="3">${esc(value)}</textarea><div class="two">
      <button class="btn soft" data-r="0">${L().cancel}</button><button class="btn" data-r="1">${L().save}</button></div></div>`;
    document.body.appendChild(d); void d.offsetWidth; d.classList.add("open");
    const ta = d.querySelector("textarea"); setTimeout(() => ta.focus(), 150);
    const done = v => { d.classList.remove("open"); setTimeout(() => d.remove(), 200); resolve(v); };
    d.addEventListener("click", e => { const b = e.target.closest("[data-r]"); if (b) done(b.dataset.r === "1" ? ta.value.trim() : null); else if (e.target === d) done(null); });
  });
}
$("#sheet").addEventListener("click", e => { if (e.target.id === "sheet") closeSheet(); });

function setTheme() {
  const l = L();
  document.documentElement.lang = S.settings.lang; document.documentElement.dir = l.dir;
  document.body.dataset.gender = S.settings.gender;
  const soft = getComputedStyle(document.body).getPropertyValue("--accent-soft").trim();
  document.querySelector('meta[name="theme-color"]').content = soft || "#FBEAF0";
  document.querySelectorAll("#tabs button").forEach(b => { b.querySelector(".tl").textContent = l.tabs[b.dataset.tab]; });
}

// ---------------------------------------------------------------- charts (plain SVG, works offline)
function barsHTML(days) {
  const max = Math.max(1, ...days.map(d => d.n));
  return `<div class="bars">${days.map(d => `<div class="b ${d.cls || ""}"><span class="val">${d.cls === "ok" ? "✓ " : ""}${d.n ? N(d.n) : ""}</span>
      <div class="bar" style="height:${Math.max(3, (d.n / max) * 100)}%"></div><span class="lbl">${esc(d.label)}</span></div>`).join("")}</div>`;
}
function lineChart(series, { xMin, xMax, yMin, yMax, xLabel = v => v, yLabel = v => v }) {
  const W = 320, H = 170, Lp = 38, R = 8, T = 10, B = 22;
  if (yMax === yMin) { yMax += 1; yMin -= 1; }
  const X = x => Lp + (x - xMin) / (xMax - xMin || 1) * (W - Lp - R);
  const Y = y => T + (1 - (y - yMin) / (yMax - yMin)) * (H - T - B);
  const grid = [0, .5, 1].map(f => { const v = yMin + (yMax - yMin) * f; return `<line x1="${Lp}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${Lp - 4}" y="${Y(v) + 4}" font-size="10" text-anchor="end" fill="var(--muted)">${esc(yLabel(v))}</text>`; }).join("");
  const xl = `<text x="${Lp}" y="${H - 6}" font-size="10" fill="var(--muted)">${esc(xLabel(xMin))}</text><text x="${W - R}" y="${H - 6}" font-size="10" text-anchor="end" fill="var(--muted)">${esc(xLabel(xMax))}</text>`;
  const lines = series.map(s => {
    if (!s.points.length) return "";
    const d = s.points.map((p, i) => `${i ? "L" : "M"}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(" ");
    const dots = s.dots ? s.points.map(p => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="4" fill="var(--accent)"/>`).join("") : "";
    return `<path class="draw" pathLength="1" d="${d}" fill="none" stroke="var(--accent)" stroke-opacity="${s.opacity ?? 1}" stroke-width="${s.width ?? 2.5}" stroke-linecap="round" stroke-linejoin="round"/>${dots}`;
  }).join("");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="direction:ltr">${grid}${xl}${lines}</svg>`;
}

// ---------------------------------------------------------------- baby artwork (girl has a bow; boy / unknown in blue)
const babySrc = () => (S.settings.gender === "girl" ? "img/baby_girl.png" : "img/baby_boy.png");
const babyImg = (size = 210) => `<img class="baby" src="${babySrc()}" width="${size}" height="${size}" alt="" draggable="false">`;

// ---------------------------------------------------------------- render
function render(animate = false) {
  setTheme();
  const scr = $("#screen");
  if (partner) { $("#tabs").style.display = "none"; scr.innerHTML = partnerHTML(); scr.classList.remove("enter"); if (animate) { void scr.offsetWidth; scr.classList.add("enter"); } return; }
  if (!S.settings.onboarded) { $("#tabs").style.display = "none"; scr.innerHTML = onboardingHTML(); bindPregEditor(scr); return; }
  $("#tabs").style.display = "";
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
  scr.innerHTML = { home: homeHTML, preg: pregHTML, follow: followHTML, meds: medsHTML, settings: settingsHTML }[tab]();
  scr.classList.remove("enter");   // only animate on navigation, not on every refresh
  if (animate) { void scr.offsetWidth; scr.classList.add("enter"); }
  if (tab === "settings") { bindPregEditor(scr); refreshPregSummary(); }
  if (tab === "preg") { const s = $(".strip .sel"); s && s.scrollIntoView({ inline: "center", block: "nearest" }); }
  hydratePhotos();
}
const isStandalone = () => window.navigator.standalone || matchMedia("(display-mode: standalone)").matches;

function homeHTML() {
  const l = L(), p = pregnancy(), today = kicksOn(new Date());
  const last = today.length ? Math.max(...today) : null;
  const greet = new Date().getHours() < 12 ? l.goodMorning : l.goodEvening;
  return `
  <div class="hero">
    <div class="hero-top"><div><div class="hello-sub">${esc(greet)}${S.settings.momName ? (S.settings.lang === "en" ? "," : " يا") : ""}</div>
      <div class="hello-name">${esc(S.settings.momName || "")}</div></div>
      ${p ? `<div class="day-pill">${esc(l.dayN(N(p.total)))}</div>` : ""}</div>
    <div class="belly-wrap" id="bellyWrap"><div class="belly" data-act="kick">${babyImg()}</div></div>
    <div class="hint">${esc(l.tapHint(babyName()))}</div>
    <div class="count"><span class="num" id="kickNum">${N(today.length)}</span><span class="lbl">${esc(l.kicksToday)}</span></div>
    <div class="muted small center" id="lastKick">${last ? esc(l.lastKick(timeOf(last))) : "&nbsp;"}</div>
    <div id="goalLine">${goalLine()}</div>
    <div class="count-actions"><button data-act="kickMinus">${l.minusOne}</button><button data-act="kickReset">${l.resetToday}</button></div>
  </div>
  ${p ? `<div class="card preg-card press" data-tab-go="preg">
      <div class="row between"><b class="big">${esc(l.weeksDaysPregnant(N(p.weeks), N(p.days)))}</b><span class="chev">›</span></div>
      <div class="muted">${esc(p.trimester)}</div>
      <div class="due-row" data-act="editPreg"><span class="due-ic">🍼</span><div class="grow"><div class="muted small">${l.due}</div><b>${longDate(p.due)}</b></div><span class="due-btn">${l.edit}</span></div>
      <div class="progress" style="margin-top:10px"><div style="width:${(p.progress * 100).toFixed(1)}%"></div></div>
      <div class="muted small" style="margin-top:6px">${esc(l.daysToGo(N(p.daysLeft)))}</div>
    </div>` : `<div class="card press" data-act="editPreg"><b>${esc(l.setPregnancy)}</b><div class="link" style="margin-top:6px">${l.setNow} ›</div></div>`}
  <div class="tools"><button class="tool ${S.ctActive ? "live" : ""}" data-act="ct"><span>⏱</span><b>${l.ctTitle}</b></button>
    <button class="tool" data-act="bag"><span>🧳</span><b>${l.bagTitle}</b></button>${shopTool()}</div>
  <div class="two">
    <button class="btn" data-act="session">${l.countTo10}</button>
    <button class="btn line" data-act="history">${l.history}</button>
  </div>
  <div class="card"><h2>${l.last7}</h2><div id="weekBars">${weekBars()}</div></div>`;
}
function goalLine() {
  const l = L(), today = kicksOn(new Date()), n = today.filter(t => t > Date.now() - H12).length;
  return tenIn12(today) ? `<div class="goal ok">${esc(l.goalReached)}</div>` : `<div class="goal">${esc(l.goalLeft(N(GOAL - n)))}</div>`;
}
function weekBars() {
  return barsHTML([...Array(7)].map((_, i) => {
    const d = addDays(new Date(), i - 6), n = kicksOn(d).length;
    return { n, label: i === 6 ? L().today : fmt(d, { weekday: "short" }), cls: tenIn12(kicksOn(d)) ? "ok" : (i === 6 ? "" : "low") };
  })) + `<div class="legend"><span><i class="dot ok"></i>${L().legendOk}</span><span><i class="dot low"></i>${L().legendLow}</span></div>`;
}
function kick() {
  S.kicks.push(Date.now()); save(); haptic();
  const belly = $(".belly"), wrap = $("#bellyWrap");
  belly.classList.remove("kick"); void belly.offsetWidth; belly.classList.add("kick");
  const r = document.createElement("div"); r.className = "ripple"; wrap.appendChild(r); setTimeout(() => r.remove(), 950);
  for (let i = 0; i < 4; i++) {
    const h = document.createElement("div"); h.className = "float-heart"; h.textContent = "♥";
    h.style.left = (100 + Math.random() * 40) + "px"; h.style.top = "90px";
    h.style.setProperty("--dx", (Math.random() * 80 - 40) + "px"); h.style.animationDelay = i * 70 + "ms";
    wrap.appendChild(h); setTimeout(() => h.remove(), 1400);
  }
  refreshCounts();
  toast(L().kickSaved, L().undo, () => { S.kicks.pop(); save(); refreshCounts(); });
}
function refreshCounts() {
  const today = kicksOn(new Date()), n = $("#kickNum"); if (!n) return;
  n.textContent = N(today.length); n.classList.remove("pop"); void n.offsetWidth; n.classList.add("pop");
  $("#lastKick").innerHTML = today.length ? esc(L().lastKick(timeOf(Math.max(...today)))) : "&nbsp;";
  $("#weekBars").innerHTML = weekBars();
  const g = $("#goalLine"); if (g) g.innerHTML = goalLine();
}

// count-to-10 session
let session = null, sessionTimer = null;
function stopSessionTimer() { clearInterval(sessionTimer); sessionTimer = null; }
const mmss = ms => { const s = Math.floor(ms / 1000); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; };
function openSession() {
  session = null; const l = L(), past = S.sessions.slice(-8).reverse();
  openSheet(l.sessTitle, `<div id="sess"><div class="center" style="padding:6px 0 4px"><div style="font-size:52px">⏱</div>
    <p class="muted">${l.sessIntro}</p><button class="btn block" data-act="sessStart">${l.sessStart}</button></div>
    ${past.length ? `<div class="sec-title">${l.pastSessions}</div><div class="list">${past.map(s => `<div class="item"><span class="grow">${fmt(s.start, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span><b style="color:var(--accent);direction:ltr">${mmss(s.end - s.start)}</b></div>`).join("")}</div>` : ""}</div>`);
}
function sessionHTML() {
  const l = L(), done = session.end != null;
  return `<div class="timer" id="sessTime">${mmss((session.end || Date.now()) - session.start)}</div>
    <div class="center muted" style="margin:4px 0 10px">${l.ofTen(N(session.count))}</div>
    <div class="progress"><div style="width:${session.count * 10}%"></div></div>
    <div class="belly-wrap small-belly"><div class="belly" data-act="sessTap">${babyImg(150)}</div></div>
    <div class="center hint">${done ? l.sessDone : l.tapEach}</div>
    ${done ? `<div class="card center"><b style="color:var(--accent)">${l.bravo(mmss(session.end - session.start))}</b><div class="muted small" style="margin-top:6px">${l.bravoNote}</div></div>` : ""}`;
}
function sessStart() {
  session = { start: Date.now(), count: 0, end: null }; $("#sess").innerHTML = sessionHTML();
  sessionTimer = setInterval(() => { const t = $("#sessTime"); if (t && session && !session.end) t.textContent = mmss(Date.now() - session.start); }, 500);
}
function sessTap() {
  if (!session || session.end) return;
  session.count++; S.kicks.push(Date.now()); haptic();
  if (session.count >= 10) { session.end = Date.now(); S.sessions.push({ start: session.start, end: session.end }); stopSessionTimer(); }
  save(); $("#sess").innerHTML = sessionHTML();
  $("#sess .belly").classList.add("kick");
}
function openHistory() {
  const l = L(), byDay = {};
  S.kicks.forEach(t => (byDay[dayKey(t)] ||= []).push(t));
  const keys = Object.keys(byDay).sort().reverse();
  openSheet(l.historyTitle, keys.length ? `<div class="list">${keys.map(k => `
    <details class="item" style="display:block"><summary class="row between" style="list-style:none">
      <span>${k === dayKey() ? l.today : fmt(parseDay(k), { weekday: "long", day: "numeric", month: "long" })}</span>
      <span class="row" style="gap:8px"><b style="color:var(--accent)">${esc(l.kicksN(N(byDay[k].length)))}</b>${tenIn12(byDay[k]) ? `<span class="badge ok">${l.dayOk}</span>` : (k === dayKey() ? "" : `<span class="badge low">${l.dayLow}</span>`)}</span></summary>
      <div class="kick-times">${byDay[k].sort((a, b) => a - b).map(t => `<span class="kt">${timeOf(t)}<button data-act="kickDel" data-t="${t}" aria-label="✕">✕</button></span>`).join("")}</div></details>`).join("")}</div>
      <p class="muted small" style="margin:10px 4px 0">${l.lowNote}<br>${l.tapToRemove}<br>${l.autoNote}</p>`
    : `<div class="empty"><div class="big">♡</div>${l.noKicks}</div>`);
}

function pregHTML() {
  const l = L(), p = pregnancy();
  if (!p) return `<h1>${l.pregTitle}</h1><div class="empty"><div class="big">🗓</div>${l.pregEmpty}<br><br><button class="btn" data-tab-go="settings">${l.goSettings}</button></div>`;
  const w = selWeek ?? p.weeks, s = sizeFor(w), C = 2 * Math.PI * 100;
  const bag = S.bag || [], bagDone = bag.filter(i => i.done).length;
  return `<h1>${l.pregTitle}</h1>
  <div class="tools"><button class="tool ${S.ctActive ? "live" : ""}" data-act="ct"><span>⏱</span><b>${l.ctTitle}</b></button>
    <button class="tool" data-act="bag"><span>🧳</span><b>${l.bagTitle}</b>${bag.length ? `<small>${N(bagDone)}/${N(bag.length)}</small>` : ""}</button>${shopTool()}</div>
  <div class="ring"><svg viewBox="0 0 230 230"><circle cx="115" cy="115" r="100" fill="none" stroke="var(--accent-soft)" stroke-width="18"/>
    <circle class="ring-fill" cx="115" cy="115" r="100" fill="none" stroke="var(--accent)" stroke-width="18" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - p.progress)}" style="--c:${C}"/></svg>
    <div class="in"><span class="muted small">${l.youAreIn}</span><span class="wk">${esc(l.weekBig(N(p.weeks)))}</span><b>${esc(l.andDays(N(p.days)))}</b><span class="muted small">${N(Math.round(p.progress * 100))}%</span></div></div>
  <div class="card">
    <div class="due-row" data-act="editPreg" style="margin:0"><span class="due-ic">🍼</span><div class="grow"><div class="muted small">${l.due}</div><b>${longDate(p.due)}</b></div><span class="due-btn">${l.changeDue}</span></div><div class="divider"></div>
    <div class="kv"><span class="muted">${l.left}</span><b>${esc(l.daysN(N(p.daysLeft)))}</b></div><div class="divider"></div>
    <div class="kv"><span class="muted">${l.stage}</span><b>${esc(p.trimester)}</b></div>
  </div>
  <div class="card"><div class="size"><div class="emoji">${s.emoji}</div><div>
    <div class="muted small">${esc(w === p.weeks ? l.sizeNow(babyName()) : l.inWeek(N(s.week)))}</div>
    <div class="fruit">${esc(l.asBig(fruitName(s)))}</div>
    <div style="color:var(--accent)">${esc(l.approx(num(s.cm, 1), s.g >= 1 ? N(s.g) : ""))}</div></div></div>
    <div class="muted small" style="margin-top:10px">${esc(l.sizeNote(babyName()))}</div></div>
  <div class="strip">${SIZES.map(z => `<button class="${z.week === w ? "sel" : ""} ${z.week === p.weeks ? "cur" : ""}" data-act="week" data-w="${z.week}"><span>${z.emoji}</span>${N(z.week)}</button>`).join("")}</div>`;
}

// ---------------------------------------------------------------- follow-up
function followHTML() {
  const l = L(), segs = [["appts", l.segAppts], ["qs", l.segQs], ["weight", l.segWeight]];
  const body = followTab === "appts" ? apptsHTML() : followTab === "qs" ? questionsHTML() : weightHTML();
  return `<div class="row between"><h1>${l.followTitle}</h1>${followTab === "appts" ? `<button class="iconbtn" data-act="apptNew" aria-label="+">+</button>` : ""}</div>
    <div class="seg">${segs.map(([k, t]) => `<button class="${followTab === k ? "on" : ""}" data-act="followTab" data-k="${k}">${t}</button>`).join("")}</div><div class="fade-in">${body}</div>`;
}
// every question belongs to one appointment (apptId); nothing carries over on its own
const apptById = id => S.appts.find(a => a.id === id);
function apptKind(a) {
  if (a.kind) return a.kind;
  for (const lang of Object.values(I18N)) { const hit = lang.specialties.find(([, t]) => t === a.title); if (hit) return hit[0]; }
  return /سونار|كشف|scan|check-up|ultrasound|ob-gyn|نسا/i.test(a.title || "") ? "ob" : "other";
}
const nextAppt = () => [...S.appts].filter(a => a.date >= Date.now()).sort((a, b) => a.date - b.date)[0];
const qsFor = id => S.questions.filter(q => q.apptId === id);
const isGeneral = q => !q.apptId || !apptById(q.apptId);
// unasked questions that could be moved into appointment `id`: unlinked ones, or ones left over from a past visit
const looseQs = id => S.questions.filter(q => !q.asked && q.apptId !== id && (isGeneral(q) || apptById(q.apptId).date < Date.now()));
function apptsHTML() {
  const l = L(), now = Date.now(), list = [...S.appts].sort((a, b) => a.date - b.date);
  const up = list.filter(a => a.date >= now), past = list.filter(a => a.date < now).reverse();
  if (!list.length) return `<div class="empty"><div class="big">🩺</div>${l.apptEmpty}<br><br><button class="btn" data-act="apptNew">${l.addAppt}</button></div>`;
  const row = a => `<div class="item press" data-act="apptEdit" data-id="${a.id}"><div class="grow"><div class="row between"><b>${esc(a.title)}</b><span class="muted small">${fmt(a.date, { day: "numeric", month: "short" })}</span></div>
    ${(a.momKg || a.babyG) ? `<div class="small" style="color:var(--accent)">${[a.momKg ? l.youKg(num(a.momKg, 1)) : "", a.babyG ? l.babyG(N(a.babyG)) : ""].filter(Boolean).join(" · ")}</div>` : ""}
    ${a.notes ? `<div class="muted small">${esc(a.notes).slice(0, 90)}</div>` : ""}</div></div>`;
  let html = "";
  if (up[0]) {
    const a = up[0], d = dayDiff(new Date(), new Date(a.date)), q = qsFor(a.id).filter(x => !x.asked).length;
    html += `<div class="card next press" data-act="apptEdit" data-id="${a.id}">
      <div class="small" style="color:var(--accent);font-weight:700">${d === 0 ? l.nextToday : d === 1 ? l.nextTomorrow : l.nextIn(N(d))}</div>
      <div class="big" style="margin:4px 0">${esc(a.title)}</div>
      <div>🗓 ${fmt(a.date, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}</div>
      ${a.doctor || a.place ? `<div>📍 ${esc([a.doctor, a.place].filter(Boolean).join(", "))}</div>` : ""}
      ${q ? `<div style="color:var(--accent);margin-top:4px">❓ ${l.qReady(N(q))}</div>` : ""}</div>`;
  }
  if (up.length > 1) html += `<div class="sec-title">${l.upcoming}</div><div class="list">${up.slice(1).map(row).join("")}</div>`;
  if (past.length) html += `<div class="sec-title">${l.pastVisits}</div><div class="list">${past.map(row).join("")}</div>`;
  return html;
}
function apptForm(a) {
  editingAppt = a;
  const l = L(), isNew = !S.appts.some(x => x.id === a.id);
  const specs = l.specialties, kind = apptKind(a), known = specs.some(([, t]) => t === a.title);
  const isPregK = k => k === "ob" || k === "us";
  const qs = qsFor(a.id), loose = looseQs(a.id);
  openSheet(isNew ? l.newAppt : l.apptDetails, `
    <label class="field"><span>${l.specialty}</span><select id="aTitle">${specs.map(([k, t]) => `<option value="${esc(t)}" data-k="${k}" ${t === a.title ? "selected" : ""}>${esc(t)}</option>`).join("")}
      ${known ? "" : `<option value="${esc(a.title)}" data-k="${kind}" selected>${esc(a.title)}</option>`}<option value="__other" data-k="other">${l.otherSpec}</option></select></label>
    <label class="field" id="aCustomWrap" hidden><span>${l.otherSpecName}</span><input id="aCustom" placeholder="${l.otherSpecPh}"></label>
    <label class="field"><span>${l.dateTime}</span><input id="aDate" type="datetime-local" value="${toLocalInput(a.date)}"></label>
    <label class="field"><span>${l.doctor}</span><input id="aDoc" value="${esc(a.doctor)}"></label>
    <label class="field"><span>${l.place}</span><input id="aPlace" value="${esc(a.place)}"></label>
    <button class="btn soft block" data-act="apptICS">${l.apptCal}</button>
    <div class="sec-title">${l.myQs}</div>
    <div class="list" id="aQs">${qs.map(q => qRow(q)).join("") || `<div class="item muted small">${l.noQs}</div>`}</div>
    <div id="aCarry">${loose.length ? `<button class="btn line block" style="margin-top:8px" data-act="qCarry">${esc(l.carryQs(N(loose.length)))}</button>` : ""}</div>
    <div class="row" style="margin-top:8px"><label class="field grow" style="margin:0"><input id="aNewQ" placeholder="${l.newQ}"></label><button class="iconbtn" data-act="apptAddQ" data-id="${a.id}">+</button></div>
    <div class="sec-title">${l.visitResult}</div>
    <div id="aPreg" ${isPregK(kind) ? "" : "hidden"}>
      <label class="field"><span>${l.yourKg}</span><input id="aMom" inputmode="decimal" value="${a.momKg ?? ""}"></label>
      <label class="field"><span>${l.babyWeight}</span><input id="aBaby" inputmode="numeric" value="${a.babyG ?? ""}"></label>
      <p class="muted small" style="margin:-4px 4px 10px">${l.babyWeightNote}</p></div>
    <label class="field"><span>${l.notes}</span><textarea id="aNotes">${esc(a.notes)}</textarea></label>
    <label class="btn line block"><span id="aPhotoLbl">${l.photoLabel(kind, !!a.photo)}</span><input id="aPhoto" type="file" accept="image/*" hidden></label>
    ${a.photo ? `<img class="photo-prev" data-photo="${a.photo}" hidden alt="">` : ""}
    <div class="two" style="margin-top:16px"><button class="btn" data-act="apptSave">${l.save}</button>
    ${isNew ? `<button class="btn soft" data-act="closeSheet">${l.cancel}</button>` : `<button class="btn danger" data-act="apptDel" data-id="${a.id}">${l.del}</button>`}</div>`, card => {
    const sel = card.querySelector("#aTitle");
    sel.onchange = () => {
      const k = sel.selectedOptions[0].dataset.k;
      card.querySelector("#aCustomWrap").hidden = sel.value !== "__other";
      if (sel.value === "__other") setTimeout(() => card.querySelector("#aCustom").focus(), 50);
      card.querySelector("#aPreg").hidden = !isPregK(k);
      card.querySelector("#aPhotoLbl").textContent = L().photoLabel(k, !!a.photo);
    };
    card.querySelector("#aPhoto").onchange = async e => { const f = e.target.files[0]; if (!f) return; const pid = uid(); await putPhoto(pid, await readImage(f, 1400)); a._newPhoto = pid; toast(L().sonarAdded); };
  });
}
function readApptHead(a) {
  const sel = $("#aTitle"), other = sel.value === "__other";
  a.title = other ? ($("#aCustom").value.trim() || L().otherSpec.replace("…", "")) : sel.value;
  a.kind = sel.selectedOptions[0].dataset.k;
  a.date = new Date($("#aDate").value).getTime() || a.date;
  a.doctor = $("#aDoc").value.trim(); a.place = $("#aPlace").value.trim();
}
function qRow(q) {
  return `<div class="item" style="align-items:flex-start"><button class="check ${q.asked ? "on" : ""}" data-act="qToggle" data-id="${q.id}">${q.asked ? "✓" : ""}</button>
    <div class="grow"><div class="${q.asked ? "asked" : ""}">${esc(q.text)}</div>${q.asked ? `<input class="small answer" placeholder="${L().answer}" data-answer="${q.id}" value="${esc(q.answer)}">` : ""}</div>
    <div class="q-tools"><button class="xbtn" data-act="qEdit" data-id="${q.id}" aria-label="${L().editQ}">✎</button><button class="xbtn" data-act="qDel" data-id="${q.id}" aria-label="${L().del}">✕</button></div></div>`;
}
function refreshQs() {
  if (sheetOpen() && editingAppt && $("#aQs")) {
    const l = L(), id = editingAppt.id, loose = looseQs(id);
    $("#aQs").innerHTML = qsFor(id).map(q => qRow(q)).join("") || `<div class="item muted small">${l.noQs}</div>`;
    $("#aCarry").innerHTML = loose.length ? `<button class="btn line block" style="margin-top:8px" data-act="qCarry">${esc(l.carryQs(N(loose.length)))}</button>` : "";
  } else render();
}
function questionsHTML() {
  const l = L(), now = Date.now();
  const appts = [...S.appts].sort((a, b) => a.date - b.date);
  const order = [...appts.filter(a => a.date >= now), ...appts.filter(a => a.date < now).reverse()];
  const groups = order.map(a => [`${a.title} · ${fmt(a.date, { day: "numeric", month: "short" })}`, qsFor(a.id)]).filter(g => g[1].length);
  const general = S.questions.filter(isGeneral);
  if (general.length) groups.push([l.generalQs, general]);
  return `<div class="row"><label class="field grow" style="margin:0"><input id="qNew" placeholder="${l.qPlaceholder}"></label><button class="iconbtn" data-act="qAdd">+</button></div>
    <p class="muted small" style="margin:8px 4px">${l.qNote}</p>
    ${groups.map(([title, qs]) => `<div class="sec-title">${esc(title)}</div><div class="list">${qs.map(q => qRow(q)).join("")}</div>`).join("")}
    ${!S.questions.length ? `<div class="empty"><div class="big">❓</div>${l.qEmpty}</div>` : ""}`;
}
function weightHTML() {
  const l = L(), dshort = t => fmt(t, { day: "numeric", month: "short" });
  const del = (act, t) => `<button class="xbtn" data-act="${act}" data-t="${t}" aria-label="✕">✕</button>`;
  // mother
  const pts = [...S.weights.map(w => ({ t: w.date, kg: w.kg, own: true })), ...S.appts.filter(a => a.momKg).map(a => ({ t: a.date, kg: a.momKg }))].sort((a, b) => a.t - b.t);
  const last = pts[pts.length - 1];
  let mom = `<div class="card"><h2>⚖️ ${l.yourWeight}</h2>`;
  if (last) {
    const gain = S.settings.preWeight ? last.kg - S.settings.preWeight : null, ys = pts.map(p => p.kg);
    mom += `<div class="row between"><span class="bignum">${esc(l.kg(num(last.kg, 1)))}</span>
      ${gain != null ? `<span class="muted small">${esc(l.gain((gain >= 0 ? "+" : "") + num(gain, 1)))}</span>` : ""}</div>
      ${pts.length > 1 ? lineChart([{ points: pts.map(p => [p.t, p.kg]), dots: true }], { xMin: pts[0].t, xMax: last.t, yMin: Math.floor(Math.min(...ys) - 1), yMax: Math.ceil(Math.max(...ys) + 1), xLabel: v => dshort(v), yLabel: v => num(v) }) : ""}
      <div class="divider"></div>${pts.slice(-6).reverse().map(p => `<div class="kv small"><span class="muted">${dshort(p.t)}${p.own ? "" : " · " + l.fromVisit}</span><span>${esc(l.kg(num(p.kg, 1)))} ${p.own ? del("weightDel", p.t) : ""}</span></div>`).join("")}`;
  } else mom += `<div class="muted small">${l.weightEmpty}</div>`;
  mom += `</div>`;
  // baby (from scans: direct entries + visit results)
  const p = pregnancy();
  const braw = [...S.babyWeights.map(b => ({ t: b.date, g: b.g, own: true })), ...S.appts.filter(a => a.babyG).map(a => ({ t: a.date, g: a.babyG }))].sort((a, b) => a.t - b.t);
  let baby = `<div class="card"><h2>👶 ${l.babyScan}</h2>`;
  if (braw.length) {
    const lastB = braw[braw.length - 1];
    if (p) {
      const bpts = braw.map(b => [p.weekOn(b.t), b.g]);
      const x0 = Math.max(4, Math.floor(bpts[0][0]) - 2), x1 = Math.min(40, Math.ceil(bpts[bpts.length - 1][0]) + 4);
      const ref = []; for (let w = x0; w <= x1; w += .5) ref.push([w, typicalWeight(w)]);
      const yMax = Math.max(...ref.map(r => r[1]), ...bpts.map(b => b[1])) * 1.1;
      baby += `<div class="bignum" style="font-size:24px">${esc(l.babyAt(N(lastB.g), N(Math.floor(p.weekOn(lastB.t)))))}</div>
        ${lineChart([{ points: ref, width: 7, opacity: .22 }, { points: bpts, dots: true }], { xMin: x0, xMax: x1, yMin: 0, yMax, xLabel: v => l.weekShort(N(Math.round(v))), yLabel: v => N(Math.round(v)) })}
        <div class="muted small">${l.refNote}</div>`;
    } else baby += `<div class="bignum" style="font-size:24px">${N(lastB.g)} g</div>`;
    baby += `<div class="divider"></div>${braw.slice(-6).reverse().map(b => `<div class="kv small"><span class="muted">${dshort(b.t)}${p ? " · " + l.weekShort(N(Math.floor(p.weekOn(b.t)))) : ""}${b.own ? "" : " · " + l.fromVisit}</span><span>${esc(l.babyG(N(b.g)))} ${b.own ? del("babyWeightDel", b.t) : ""}</span></div>`).join("")}`;
  } else baby += `<div class="muted small">${l.babyEmpty}</div>`;
  baby += `</div>`;
  return `<div class="two" style="margin-top:0"><button class="btn" data-act="weightNew">${l.addMyWeight}</button><button class="btn soft" data-act="babyWeightNew">${l.addBabyWeight}</button></div>` + mom + baby;
}

// ---------------------------------------------------------------- meds
function medsHTML() {
  const l = L(), active = S.meds.filter(m => m.active);
  const doses = active.flatMap(m => medSlots(m).map(s => ({ m, s }))).sort((a, b) => slotMinutes(a.m, a.s) - slotMinutes(b.m, b.s));
  const today = S.doses[dayKey()] || {};
  const thumb = m => `<div class="thumb">${m.photo ? `<img data-photo="${m.photo}" hidden alt="">` : "💊"}</div>`;
  if (!S.meds.length) return `<h1>${l.medsTitle}</h1><div class="empty"><div class="big">💊</div>${l.medsEmpty}<br><br><button class="btn" data-act="medNew">${l.addMed}</button></div>`;
  const doneN = doses.filter(d => today[`${d.m.id}-${d.s}`]).length;
  return `<div class="row between"><h1>${l.medsTitle}</h1><button class="iconbtn" data-act="medNew" aria-label="+">+</button></div>
    ${doses.length ? `<div class="sec-title">${l.todayDone(N(doneN), N(doses.length))}</div><div class="list">${doses.map(({ m, s }) => {
      const on = !!today[`${m.id}-${s}`];
      return `<div class="item">${thumb(m)}<div class="grow"><b class="${on ? "done" : ""}">${esc(m.name)}</b><div class="muted small">${slotName(s)} · ${timeLabel(slotMinutes(m, s))}</div></div>
        <button class="check ${on ? "on" : ""}" data-act="dose" data-id="${m.id}" data-s="${s}">${on ? "✓" : ""}</button></div>`;
    }).join("")}</div>` : ""}
    <div class="sec-title">${l.myMeds}</div><div class="list">${S.meds.map(m => `<div class="item press" data-act="medEdit" data-id="${m.id}">${thumb(m)}<div class="grow"><b>${esc(m.name)}</b>
      <div class="muted small">${m.times === 3 ? l.thriceDesc : m.times === 2 ? l.twiceDesc : l.onceDesc(m.onceSlot)}${m.active ? "" : l.paused}</div></div><span class="muted chev">›</span></div>`).join("")}</div>`;
}
function medForm(m) {
  editingMed = m;
  const l = L(), isNew = !S.meds.some(x => x.id === m.id);
  openSheet(isNew ? l.newMed : m.name, `
    <label class="field"><span>${l.medName}</span><input id="mName" value="${esc(m.name)}" placeholder="${l.medEx}"></label>
    <div class="row" style="margin-bottom:10px">
      <div class="thumb" style="width:64px;height:64px;flex-basis:64px" id="mThumb">${m.photo ? `<img data-photo="${m.photo}" hidden alt="">` : "💊"}</div>
      <div class="grow stack"><label class="btn line block">${l.takePhoto}<input id="mCam" type="file" accept="image/*" capture="environment" hidden></label>
      <label class="btn soft block">${l.pickPhoto}<input id="mLib" type="file" accept="image/*" hidden></label></div></div>
    <div class="sec-title">${l.howMany}</div>
    <div class="seg"><button class="${m.times === 1 ? "on" : ""}" data-act="mTimes" data-v="1">${l.once}</button><button class="${m.times === 2 ? "on" : ""}" data-act="mTimes" data-v="2">${l.twice}</button><button class="${m.times === 3 ? "on" : ""}" data-act="mTimes" data-v="3">${l.thrice}</button></div>
    <div id="mSlots"></div>
    ${isNew ? "" : `<label class="field row between"><span style="margin:0">${l.medActive}</span><input id="mActive" type="checkbox" ${m.active ? "checked" : ""} style="width:auto"></label>`}
    <button class="btn block" data-act="medSave">${l.save}</button>
    <button class="btn soft block" style="margin-top:10px" data-act="medICS">${l.medCal}</button>
    <p class="muted small">${l.medCalNote}</p>
    ${isNew ? "" : `<button class="btn danger block" data-act="medDel">${l.delMed}</button>`}`, card => {
    const onFile = async e => { const f = e.target.files[0]; if (!f) return; const pid = uid(); await putPhoto(pid, await readImage(f)); m._newPhoto = pid; card.querySelector("#mThumb").innerHTML = `<img src="${photoCache[pid]}" alt="">`; };
    card.querySelector("#mCam").onchange = onFile; card.querySelector("#mLib").onchange = onFile;
    drawSlots();
  });
}
function drawSlots() {
  const l = L(), m = editingMed || {}, box = $("#mSlots"); if (!box) return;
  const morning = `<label class="field"><span>${l.morningTime}</span><input id="mMorning" type="time" value="${minutesToHHMM(m.morning)}"></label>`;
  const evening = `<label class="field"><span>${l.eveningTime}</span><input id="mEvening" type="time" value="${minutesToHHMM(m.evening)}"></label>`;
  const noon = `<label class="field"><span>${l.noonTime}</span><input id="mNoon" type="time" value="${minutesToHHMM(m.noon ?? 840)}"></label>`;
  box.innerHTML = m.times === 3 ? morning + noon + evening : m.times === 2 ? morning + evening :
    `<div class="seg"><button class="${!m.onceSlot ? "on" : ""}" data-act="mOnce" data-v="0">${l.morning}</button><button class="${m.onceSlot ? "on" : ""}" data-act="mOnce" data-v="1">${l.evening}</button></div>` + (m.onceSlot ? evening : morning);
}
function readMedForm() {
  const m = editingMed; m.name = $("#mName").value.trim();
  if ($("#mMorning")) m.morning = hhmmToMinutes($("#mMorning").value, m.morning ?? 540);
  if ($("#mEvening")) m.evening = hhmmToMinutes($("#mEvening").value, m.evening ?? 1260);
  if ($("#mNoon")) m.noon = hhmmToMinutes($("#mNoon").value, m.noon ?? 840);
  if ($("#mActive")) m.active = $("#mActive").checked;
}

// ---------------------------------------------------------------- calendar reminders (.ics)
function icsDate(d) { d = new Date(d); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`; }
const icsEsc = s => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
function makeICS(events) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nabda//AR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  events.forEach(e => {
    lines.push("BEGIN:VEVENT", `UID:${e.uid}@nabda`, `DTSTAMP:${stamp}`, `DTSTART:${icsDate(e.start)}`, `DURATION:${e.duration || "PT15M"}`, `SUMMARY:${icsEsc(e.title)}`);
    if (e.notes) lines.push(`DESCRIPTION:${icsEsc(e.notes)}`);
    if (e.place) lines.push(`LOCATION:${icsEsc(e.place)}`);
    if (e.daily) lines.push("RRULE:FREQ=DAILY");
    (e.alarms || ["PT0M"]).forEach(a => lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEsc(e.title)}`, `TRIGGER:${a}`, "END:VALARM"));
    lines.push("END:VEVENT");
  });
  lines.push("END:VCALENDAR"); return lines.join("\r\n");
}
function openICS(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name + ".ics"; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 5000);
}
function medICS(m) {
  const l = L();
  openICS("nabda-" + m.name, makeICS(medSlots(m).map(s => {
    const start = new Date(); start.setHours(Math.floor(slotMinutes(m, s) / 60), slotMinutes(m, s) % 60, 0, 0);
    if (start < new Date()) start.setDate(start.getDate() + 1);
    return { uid: `${m.id}-${s}`, start, daily: true, duration: "PT5M", title: l.medEvent(m.name, slotName(s)), notes: l.medEventNote };
  })));
}
function apptICS(a) {
  const l = L(), q = qsFor(a.id).filter(x => !x.asked).map(x => "• " + x.text).join("\n");
  openICS("nabda-visit", makeICS([{ uid: a.id, start: a.date, duration: "PT1H", title: `🩺 ${a.title}${a.doctor ? " — " + a.doctor : ""}`, place: a.place,
    notes: q ? l.apptQsHeader + "\n" + q : l.fromNabda, alarms: ["-P1D", "-PT2H"] }]));
}

// ---------------------------------------------------------------- contraction timer (طلق)
const fmtDur = ms => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${pad(s % 60)}`; };
let ctTimer = null;
function ctStats() {
  const list = S.contractions, hourAgo = Date.now() - 3600e3;
  const recent = list.filter(c => c.s >= hourAgo);
  const gaps = recent.map(c => list.indexOf(c)).filter(i => i > 0).map(i => list[i].s - list[i - 1].s).filter(g => g <= 60 * 60e3);
  const avgDur = recent.length ? recent.reduce((t, c) => t + (c.e - c.s), 0) / recent.length : 0;
  const avgGap = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;
  // 5-1-1: about an hour of contractions, ≤5 min apart, ≥1 min long
  const span = recent.length ? Date.now() - recent[0].s : 0;
  const regular = recent.length >= 6 && span >= 50 * 60e3 && avgGap > 0 && avgGap <= 5.5 * 60e3 && avgDur >= 55e3;
  return { recent, avgDur, avgGap, regular };
}
function ctHTML() {
  const l = L(), active = S.ctActive, st = ctStats();
  const rows = [...S.contractions].reverse().slice(0, 30).map((c, i) => {
    const prev = S.contractions[S.contractions.length - 2 - i];
    const gap = prev && c.s - prev.s <= 60 * 60e3 ? fmtDur(c.s - prev.s) : "—";   // more than an hour apart = a new episode
    return `<div class="item"><span class="grow">${timeOf(c.s)}</span><span class="ct-cell"><span class="muted small">${l.ctDuration}</span><b>${fmtDur(c.e - c.s)}</b></span>
      <span class="ct-cell"><span class="muted small">${l.ctInterval}</span><b>${gap}</b></span><button class="xbtn" data-act="ctDel" data-s="${c.s}" aria-label="${l.del}">✕</button></div>`;
  }).join("");
  return `${st.regular ? `<div class="alert">⚠️ ${l.ct511}</div>` : ""}
    <div class="ct-big ${active ? "on" : ""}" data-act="ctToggle"><div class="ct-time" id="ctTime">${active ? fmtDur(Date.now() - active) : "0:00"}</div>
      <div class="ct-lbl">${active ? l.ctStop : l.ctStart}</div></div>
    ${active ? `<div class="center muted small" style="margin-top:6px">${l.ctRunning}</div><div class="alert soft" id="ctLong" ${Date.now() - active > 180e3 ? "" : "hidden"} style="margin-top:8px">${l.ctLong}</div>` : `<p class="muted small center">${l.ctIntro}</p>`}
    ${st.recent.length ? `<div class="card" style="margin-top:12px"><div class="kv"><span class="muted">${l.ctAvg}</span><b>${esc(l.ctLasts(fmtDur(st.avgDur)))}${st.avgGap ? " · " + esc(l.ctEvery(fmtDur(st.avgGap))) : ""}</b></div></div>` : ""}
    ${rows ? `<div class="list" style="margin-top:12px">${rows}</div><button class="btn soft block" style="margin-top:10px" data-act="ctClear">${l.ctClear}</button>` : `<div class="empty" style="padding:20px">${l.ctEmpty}</div>`}
    <p class="muted small">${l.ctNote}</p>`;
}
function openCT() { openSheet(L().ctTitle, `<div id="ctBox">${ctHTML()}</div>`); ctTick(); }
function ctTick() {
  clearInterval(ctTimer);
  if (!S.ctActive) return;
  ctTimer = setInterval(() => {
    const t = $("#ctTime"); if (!t || !S.ctActive) return clearInterval(ctTimer);
    t.textContent = fmtDur(Date.now() - S.ctActive);
    const lg = $("#ctLong"); if (lg) lg.hidden = Date.now() - S.ctActive <= 180e3;
  }, 250);
}

// ---------------------------------------------------------------- hospital bag (شنطة الولادة)
const BAG_DEFAULT = { papers: ["id", "file", "insurance"], mom: ["nightgown", "bra", "pads", "undies", "slippers", "toiletries", "charger", "snacks", "clothesHome"],
  baby: ["bodies", "hats", "socks", "swaddle", "diapers", "wipes", "babyOut", "carSeat"] };
function bagItems() {
  if (!S.bag) { S.bag = []; for (const [g, keys] of Object.entries(BAG_DEFAULT)) keys.forEach(k => S.bag.push({ id: uid(), g, key: k, done: false })); save(); }
  return S.bag;
}
const bagLabel = it => it.key ? L().bagItems[it.key] : it.text;
function bagHTML() {
  const l = L(), items = bagItems(), done = items.filter(i => i.done).length;
  const groups = [["papers", l.bagPapers], ["mom", l.bagMom], ["baby", l.bagBaby], ["mine", l.bagMine]];
  return `<div class="row between"><b>${esc(l.bagProgress(N(done), N(items.length)))}</b></div>
    <div class="progress" style="margin:8px 0 4px"><div style="width:${items.length ? (done / items.length * 100).toFixed(1) : 0}%"></div></div>
    ${groups.map(([g, t]) => { const gi = items.filter(i => i.g === g); return gi.length ? `<div class="sec-title">${t}</div><div class="list">${gi.map(i => `
      <div class="item"><button class="check ${i.done ? "on" : ""}" data-act="bagToggle" data-id="${i.id}">${i.done ? "✓" : ""}</button>
      <span class="grow ${i.done ? "asked" : ""}">${esc(bagLabel(i))}</span><div class="q-tools"><button class="xbtn" data-act="bagEdit" data-id="${i.id}" aria-label="${l.bagEdit}">✎</button><button class="xbtn" data-act="bagDel" data-id="${i.id}" aria-label="${l.del}">✕</button></div></div>`).join("")}</div>` : ""; }).join("")}
    <div class="row" style="margin-top:10px"><label class="field grow" style="margin:0"><input id="bagNew" placeholder="${l.bagAdd}"></label><button class="iconbtn" data-act="bagAdd">+</button></div>`;
}
function openBag() { openSheet(L().bagTitle, `<div id="bagBox">${bagHTML()}</div>`); }
const bagRefresh = () => { const b = $("#bagBox"); if (b) b.innerHTML = bagHTML(); };

// ---------------------------------------------------------------- settings + onboarding
let pregMode = "w";
function pregEditorHTML() {
  const l = L(), p = pregnancy(), w = p ? p.weeks : 24, d = p ? p.days : 0;
  const lmp = S.settings.lmp || lmpFromWeeks(w, d);
  return `<div class="seg">${[["w", l.modeWeeks], ["lmp", l.modeLmp], ["due", l.modeDue]].map(([k, t]) => `<button class="${pregMode === k ? "on" : ""}" data-pmode="${k}">${t}</button>`).join("")}</div>
    <div id="pW" ${pregMode === "w" ? "" : "hidden"}><div class="field stepper"><span style="margin:0">${l.weeksL}</span><div class="row"><button data-step="w" data-d="-1">−</button><b id="pWv">${N(w)}</b><button data-step="w" data-d="1">+</button></div></div>
    <div class="field stepper"><span style="margin:0">${l.daysL}</span><div class="row"><button data-step="d" data-d="-1">−</button><b id="pDv">${N(d)}</b><button data-step="d" data-d="1">+</button></div></div>
    <p class="muted small" style="margin:0 4px 10px">${l.autoCount}</p></div>
    <label class="field" id="pL" ${pregMode === "lmp" ? "" : "hidden"}><span>${l.lmpL}</span><input type="date" id="pLmp" max="${dayKey()}" value="${lmp}"></label>
    <label class="field" id="pD" ${pregMode === "due" ? "" : "hidden"}><span>${l.dueL}</span><input type="date" id="pDue" value="${dayKey(addDays(parseDay(lmp), 280))}"></label>`;
}
function bindPregEditor(root) {
  if (!root.querySelector("#pW")) return;
  let w = pregnancy()?.weeks ?? 24, d = pregnancy()?.days ?? 0;
  if (!S.settings.lmp) { S.settings.lmp = lmpFromWeeks(w, d); save(); }
  const sync = () => {
    const p = pregnancy(); w = p.weeks; d = p.days;
    root.querySelector("#pWv").textContent = N(w); root.querySelector("#pDv").textContent = N(d);
    root.querySelector("#pLmp").value = S.settings.lmp; root.querySelector("#pDue").value = dayKey(p.due);
    refreshPregSummary();
  };
  root.querySelectorAll("[data-pmode]").forEach(b => b.onclick = () => {
    pregMode = b.dataset.pmode;
    root.querySelectorAll("[data-pmode]").forEach(x => x.classList.toggle("on", x === b));
    root.querySelector("#pW").hidden = pregMode !== "w"; root.querySelector("#pL").hidden = pregMode !== "lmp"; root.querySelector("#pD").hidden = pregMode !== "due";
  });
  root.querySelectorAll("[data-step]").forEach(b => b.onclick = () => {
    if (b.dataset.step === "w") w = Math.min(42, Math.max(0, w + +b.dataset.d)); else d = Math.min(6, Math.max(0, d + +b.dataset.d));
    S.settings.lmp = lmpFromWeeks(w, d); save(); sync();
  });
  root.querySelector("#pLmp").onchange = e => { if (e.target.value) { S.settings.lmp = e.target.value; save(); sync(); } };
  root.querySelector("#pDue").onchange = e => { if (e.target.value) { S.settings.lmp = lmpFromDue(e.target.value); save(); sync(); } };
}
function refreshPregSummary() {
  const el = $("#pSum"), p = pregnancy(), l = L(); if (!el || !p) return;
  el.innerHTML = `<div class="kv"><span class="muted">${l.now}</span><b>${esc(l.weekDays(N(p.weeks), N(p.days)))}</b></div><div class="kv"><span class="muted">${l.due}</span><b>${longDate(p.due)}</b></div>`;
}
const genderSeg = () => `<div class="seg">${Object.entries(L().genders).map(([k, t]) => `<button class="${S.settings.gender === k ? "on" : ""}" data-act="gender" data-k="${k}">${t}</button>`).join("")}</div>`;
const langSeg = () => `<div class="seg"><button class="${S.settings.lang === "ar" ? "on" : ""}" data-act="lang" data-k="ar">العربية</button><button class="${S.settings.lang === "en" ? "on" : ""}" data-act="lang" data-k="en">English</button></div>`;

function settingsHTML() {
  const l = L();
  return `<h1>${l.settingsTitle}</h1>
  <div class="sec-title">${l.language}</div>${langSeg()}
  <div class="sec-title">${l.names}</div>
  <label class="field"><span>${l.yourName}</span><input data-set="momName" value="${esc(S.settings.momName)}" placeholder="${l.yourNamePh}"></label>
  <label class="field"><span>${l.babyNameL}</span><input data-set="babyName" value="${esc(S.settings.babyName)}"></label>
  <div class="sec-title">${l.babyGender}</div>${genderSeg()}
  <div class="sec-title">${l.pregnancy}</div>${pregEditorHTML()}<div class="card" id="pSum"></div>
  <div class="sec-title">${l.weightSec}</div>
  <label class="field"><span>${l.preWeight}</span><input data-set="preWeight" inputmode="decimal" value="${S.settings.preWeight ?? ""}"></label>
  ${linkHTML()}
  <div class="sec-title">${l.homeScreen}</div>
  <div class="card install"><b>${isStandalone() ? l.installed : l.installTitle}</b><div class="muted small" style="margin-top:6px">${l.installBody}</div></div>
  <div class="sec-title">${l.backup}</div>
  <div class="card"><div class="muted small">${l.backupNote}</div>
    <div class="two"><button class="btn soft" data-act="backup">${l.saveBackup}</button><label class="btn line">${l.restore}<input id="restoreIn" type="file" accept="application/json,.json" hidden></label></div></div>
  <div class="center muted small" style="margin:24px 0 8px">${l.about}</div>`;
}
function onboardingHTML() {
  const l = L();
  return `<div class="onboard">${langSeg()}
  <div class="center" style="padding-top:6px"><img src="${babySrc()}" class="baby" width="160" height="160" alt=""><h1 style="margin:4px 0">${l.welcome}</h1><p class="muted">${l.twoSteps}</p></div>
  <label class="field"><span>${l.yourName}</span><input data-set="momName" value="${esc(S.settings.momName)}" placeholder="${l.yourNamePh}"></label>
  <div class="sec-title">${l.babyGender}</div>${genderSeg()}
  <div class="sec-title">${l.whereAreYou}</div>${pregEditorHTML()}
  <button class="btn block" style="margin-top:10px" data-act="startApp">${l.start}</button>
  <button class="btn block line" style="margin-top:22px" data-act="partnerJoin">💑 ${l.iAmPartner}</button></div>`;
}

// ---------------------------------------------------------------- cloud: sound reminders + partner (only after she turns it on)
const API = "https://nabda-api.nabda-app.workers.dev/api";
const VAPID = "BJEgiLhDQ54fETIcZgE6GY5jUssBafNnm-GpzWyEAfRyYM9hPJxvFm1Al1uXi0pOYFqwBX59pKaR38TIIgo2zns";
const APP_URL = "https://momenyasser-my.github.io/nabda/";
const saveLink = () => localStorage.setItem(LINK_KEY, JSON.stringify(link));
const savePartner = () => localStorage.setItem(PARTNER_KEY, JSON.stringify(partner));
async function api(path, body) {
  const r = await fetch(API + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || r.status), { status: r.status });
  return data;
}
async function ensureLink() { if (!link) { link = await api("/family", {}); saveLink(); } return link; }

// what the server and the partner see: no photos, only recent kicks / contractions / doses
function syncPayload() {
  const since = dayKey(addDays(new Date(), -7));
  return { ...S, bag: null, shop: null, shopSynced: null, kicks: S.kicks.filter(t => t > Date.now() - 30 * 864e5), contractions: S.contractions.filter(c => c.s > Date.now() - 864e5),
    doses: Object.fromEntries(Object.entries(S.doses).filter(([k]) => k >= since)) };
}
let syncTimer;
function scheduleSync(delay = 1500) { if (!link || partner) return; clearTimeout(syncTimer); syncTimer = setTimeout(pushSync, delay); }
async function pushSync() {
  if (!link) return;
  try { await api("/sync", { id: link.id, write: link.write, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, state: syncPayload(), ctAlert: ctStats().regular }); }
  catch (e) { if (e.status === 403) { link = null; localStorage.removeItem(LINK_KEY); } }
}

const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const pushReady = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const notifState = flag => !pushReady() ? (isIOS && !isStandalone() ? "home" : "unsupported") : Notification.permission === "denied" ? "denied" : flag && Notification.permission === "granted" ? "on" : "off";
function b64u(s) { const b = atob((s + "=".repeat((4 - s.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, c => c.charCodeAt(0)); }
// must start from a tap: iOS only shows the permission prompt for a direct user action
async function subscribe(role, id, t) {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw Object.assign(new Error("denied"), { denied: true });
  return { perm, finish: async () => {
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(VAPID) });
    await api("/subscribe", { id: id(), t: t(), role, sub: sub.toJSON(), lang: S.settings.lang });
  } };
}
function notifCard(state, body, act, he = false) {
  const l = L();
  const msg = { home: l.notifNeedHome, unsupported: l.notifUnsupported, denied: l.notifDenied }[state];
  return `<div class="card"><b>${l.notifTitle}</b><div class="muted small" style="margin:6px 0 10px">${body}</div>
    ${msg ? `<div class="alert soft">${msg}</div>` : state === "on"
      ? `<div class="row between"><span class="goal ok" style="margin:0">${l.notifIsOn}</span><button class="btn soft sm" data-act="${act}">${he ? l.pNotifTest : l.notifTest}</button></div>`
                    : `<button class="btn block" data-act="${act}">${he ? l.pNotifOn : l.notifOn}</button>`}</div>`;
}
function linkHTML() {
  const l = L(), codeOk = link?.code && link.codeExp > Date.now();
  return `<div class="sec-title">${l.linkSec}</div>
  ${notifCard(notifState(link?.notif), l.notifBody, "notifOn")}
  <div class="card"><b>${l.partnerTitle}</b><div class="muted small" style="margin:6px 0 10px">${l.partnerBody}</div>
    ${codeOk ? `<div class="center"><div class="muted small">${l.codeIs}</div><div class="pair-code">${esc(link.code)}</div></div>
      <div class="muted small" style="margin:8px 0">${l.codeHow}</div><button class="btn block" data-act="shareCode">${l.shareCode}</button>`
      : `<button class="btn block line" data-act="makeCode">${l.makeCode}</button>`}</div>
  <div class="muted small" style="margin:-4px 4px 8px">${l.cloudNote}</div>`;
}

// ---------------------------------------------------------------- partner (read-only follow-along screen)
function usePartnerState() {
  const st = partner.cache || {};
  S = Object.assign(blank(), st);
  S.settings = Object.assign(blank().settings, st.settings, { lang: partner.lang || "ar", onboarded: true });
}
let partnerBusy = false;
async function refreshPartner(show = false) {
  if (!partner || partnerBusy) return; partnerBusy = true;
  try {
    const r = await api(`/state?id=${encodeURIComponent(partner.id)}&t=${encodeURIComponent(partner.read)}`);
    partner.cache = r.state; partner.updated = r.updated; savePartner(); usePartnerState();
    if (!sheetOpen()) render();
  } catch (e) { if (show) toast(L().notifFail); }
  partnerBusy = false;
}
function partnerHTML() {
  const l = L(), p = pregnancy(), mom = S.settings.momName;
  if (!partner.cache) return `<h1>${esc(l.pFollow(""))}</h1><div class="card center muted">${l.pNoData}</div>
    <button class="btn block soft" data-act="pRefresh">${l.pRefresh}</button><button class="btn block line" style="margin-top:10px" data-act="pUnlink">${l.pUnlink}</button>`;
  const today = kicksOn(new Date()), last = today.length ? Math.max(...today) : null;
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes(), dk = dayKey();
  const doses = S.meds.filter(m => m.active).flatMap(m => medSlots(m).map(s => ({ m, s }))).sort((a, b) => slotMinutes(a.m, a.s) - slotMinutes(b.m, b.s));
  const medRows = doses.map(({ m, s }) => {
    const taken = S.doses[dk]?.[`${m.id}-${s}`], at = slotMinutes(m, s), late = !taken && nowMin > at + 30;
    return `<div class="item"><div class="grow"><b>${esc(m.name)}</b><div class="muted small">${esc(slotName(s))} · ${timeLabel(at)}</div></div>
      ${taken ? `<span class="badge ok">${l.pTaken}</span>` : late ? `<button class="btn sm" data-act="nudge" data-k="med">${l.pRemind}</button>` : `<span class="muted small">${l.pPending}</span>`}</div>`;
  }).join("");
  const a = nextAppt(), qs = a ? qsFor(a.id).filter(q => !q.asked) : [];
  const st = ctStats(), ctLive = S.ctActive || st.recent.length;
  const lastW = [...S.weights].sort((x, y) => y.date - x.date)[0], lastB = [...S.babyWeights, ...S.appts.filter(x => x.babyG).map(x => ({ date: x.date, g: x.babyG }))].sort((x, y) => y.date - x.date)[0];
  const size = p && p.weeks >= 4 ? sizeFor(p.weeks) : null;
  return `<div class="row between"><h1 style="margin-bottom:0">${esc(l.pFollow(mom))}</h1><button class="btn soft sm" data-act="pRefresh">↻ ${l.pRefresh}</button></div>
  <div class="muted small" style="margin:2px 2px 12px">${partner.updated ? esc(l.pUpdated(fmt(partner.updated, { weekday: "short", hour: "numeric", minute: "2-digit" }))) : ""}</div>
  ${ctLive ? `<div class="alert">${l.pCt}<br>${esc(l.pCtLastHour(N(st.recent.length)))}${st.avgGap ? ` · ${esc(l.ctEvery(fmtDur(st.avgGap)))} · ${esc(l.ctLasts(fmtDur(st.avgDur)))}` : ""}${st.regular ? `<br><b>${l.ct511}</b>` : ""}</div>` : ""}
  <div class="hero partner-hero">
    <div class="row" style="gap:12px">${babyImg(92)}<div class="grow">
      ${p ? `<b class="big">${esc(l.weekDays(N(p.weeks), N(p.days)))}</b><div class="muted small">${l.due}: ${longDate(p.due)}</div><div class="muted small">${esc(l.daysToGo(N(p.daysLeft)))}</div>` : ""}
      ${size ? `<div class="small" style="margin-top:4px">${size.emoji} ${esc(fruitName(size))}</div>` : ""}</div></div>
    ${p ? `<div class="progress" style="margin-top:10px"><div style="width:${(p.progress * 100).toFixed(1)}%"></div></div>` : ""}
  </div>
  <div class="card"><div class="row between"><div><div class="muted small">${l.pKicks}</div><b class="pk-num">${N(today.length)}</b></div>
    <button class="btn soft sm" data-act="nudge" data-k="kicks">${l.pRemind}</button></div>
    <div class="muted small">${last ? esc(l.lastKick(timeOf(last))) : ""}</div>${goalLine()}</div>
  <div class="tools">${shopTool()}</div>
  ${doses.length ? `<div class="sec-title">${l.pMedsToday}</div><div class="list">${medRows}</div>` : ""}
  <div class="sec-title">${l.pNextAppt}</div>
  <div class="card">${a ? `<b>${esc(a.title)}</b>${a.doctor ? ` · ${esc(a.doctor)}` : ""}<div class="muted small">${esc(fmt(a.date, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }))}${a.place ? ` · ${esc(a.place)}` : ""}</div>
    ${qs.length ? `<div class="muted small" style="margin-top:10px">${l.pQuestions}</div><ul class="p-qs">${qs.map(q => `<li>${esc(q.text)}</li>`).join("")}</ul>` : ""}` : `<span class="muted">${l.pNoAppt}</span>`}</div>
  ${lastW || lastB ? `<div class="sec-title">${l.pWeights}</div><div class="card two">
    ${lastW ? `<div><div class="muted small">${l.pMom}</div><b dir="ltr">${num(lastW.kg, 1)} kg</b><div class="muted small">${esc(fmt(lastW.date, { day: "numeric", month: "short" }))}</div></div>` : "<div></div>"}
    ${lastB ? `<div><div class="muted small">${l.pBaby}</div><b dir="ltr">${N(lastB.g)} g</b><div class="muted small">${esc(fmt(lastB.date, { day: "numeric", month: "short" }))}</div></div>` : "<div></div>"}</div>` : ""}
  <div class="sec-title">${l.pRemindTitle}</div>
  <div class="nudges">${Object.entries(l.pNudges).map(([k, t]) => `<button class="btn soft" data-act="nudge" data-k="${k}">${t}</button>`).join("")}</div>
  <div class="sec-title">${l.linkSec}</div>
  ${notifCard(notifState(partner.notif), l.pNotifBody, "pNotifOn", true)}
  ${langSeg()}
  <button class="btn block line" style="margin-top:14px" data-act="pUnlink">${l.pUnlink}</button>
  <div class="center muted small" style="margin:24px 0 8px">${l.about}</div>`;
}
const cloudActions = {
  notifOn: async () => {
    const l = L(), st = notifState(link?.notif);
    if (st === "home" || st === "unsupported" || st === "denied") { render(); return; }
    try {
      const s = await subscribe("mom", () => link.id, () => link.write);
      await ensureLink(); await pushSync(); shopSync(); await s.finish();
      link.notif = true; saveLink(); render(); toast(l.notifIsOn);
    } catch (e) { render(); if (!e.denied) toast(l.notifFail); }
  },
  makeCode: async () => {
    try { await ensureLink(); await pushSync(); shopSync(); const r = await api("/paircode", { id: link.id, write: link.write }); link.code = r.code; link.codeExp = Date.now() + 7 * 864e5 - 60e3; saveLink(); render(); }
    catch { toast(L().notifFail); }
  },
  shareCode: async () => {
    const text = L().shareText(link.code, APP_URL);
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast(L().saved); } } catch { }
  },
  partnerJoin: async () => {
    const code = await askText(L().enterCode, ""); if (!code) return;
    try {
      const r = await api("/pair", { code: code.replace(/[٠-٩]/g, c => "٠١٢٣٤٥٦٧٨٩".indexOf(c)) });
      partner = { id: r.id, read: r.read, lang: S.settings.lang }; savePartner(); usePartnerState(); render(true); refreshPartner(true);
    } catch (e) { toast(e.status === 404 ? L().badCode : L().notifFail); }
  },
  pRefresh: () => refreshPartner(true),
  pNotifOn: async () => {
    const l = L(), st = notifState(partner.notif);
    if (st === "home" || st === "unsupported" || st === "denied") { render(); return; }
    try { const s = await subscribe("partner", () => partner.id, () => partner.read); await s.finish(); partner.notif = true; savePartner(); render(); toast(l.notifIsOn); }
    catch (e) { render(); if (!e.denied) toast(l.notifFail); }
  },
  nudge: async el => {
    try { await api("/nudge", { id: partner.id, t: partner.read, kind: el.dataset.k }); haptic(); toast(L().pSent); } catch { toast(L().notifFail); }
  },
  pUnlink: async () => {
    if (!await askConfirm(L().pUnlinkQ, L().pUnlink)) return;
    try { const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (sub) { api("/unsubscribe", { endpoint: sub.endpoint }).catch(() => { }); await sub.unsubscribe(); } } catch { }
    partner = null; localStorage.removeItem(PARTNER_KEY); location.replace("./");
  },
};

// ---------------------------------------------------------------- shared baby shopping list (both phones can add and check off)
const SHOP_DEFAULT = { clothes: ["body", "onesie", "socks", "hat", "swaddle"], care: ["diapers", "wipes", "rashCream", "wash", "bathtub", "towels"],
  feed: ["bottles", "sterilizer", "bibs", "nursingPillow"], sleep: ["crib", "sheets", "carSeat", "stroller", "diaperBag"], health: ["thermometer", "aspirator", "nailClipper", "cordCare"] };
const shopOwner = () => (partner ? partner : S);          // mother keeps it in her data, the partner next to his link
const shopList = () => { const o = shopOwner(); if (!Array.isArray(o.shop)) o.shop = []; return o.shop; };
const shopStore = () => (partner ? savePartner() : save());
const shopTool = () => { const it = shopList().filter(i => !i.del), d = it.filter(i => i.done).length;
  return `<button class="tool" data-act="shop"><span>🛒</span><b>${L().shopTitle}</b>${it.length ? `<small>${N(d)}/${N(it.length)}</small>` : ""}</button>`; };
let shopBusy = false, shopAgain = false;
const shopNotify = [];
async function shopSync() {
  const creds = partner ? { id: partner.id, t: partner.read } : link ? { id: link.id, t: link.write } : null;
  if (!creds) return;
  if (shopBusy) { shopAgain = true; return; }
  shopBusy = true;
  const o = shopOwner(), sentAt = Date.now(), notify = shopNotify.splice(0);
  try {
    const r = await api("/shop", { ...creds, items: shopList().filter(i => i.updated > (o.shopSynced || 0)), notify });
    const newer = new Map(shopList().filter(i => i.updated > sentAt).map(i => [i.id, i]));   // changed while we were waiting
    const merged = r.items.map(i => newer.get(i.id) || i);
    for (const [id, i] of newer) if (!merged.some(x => x.id === id)) merged.push(i);
    o.shop = merged; o.shopSynced = sentAt; shopStore(); if (sheetOpen()) shopRefresh(); else if (partner || tab === "home" || tab === "preg") render();
  } catch { shopNotify.unshift(...notify); }
  shopBusy = false;
  if (shopAgain) { shopAgain = false; shopSync(); }
}
function shopChanged(item, notifyKind) {
  item.updated = Date.now(); shopStore(); shopRefresh();
  if (notifyKind) shopNotify.push({ id: item.id, kind: notifyKind, text: item.text });
  shopSync();
}
function shopHTML() {
  const l = L(), items = shopList().filter(i => !i.del), done = items.filter(i => i.done).length;
  const me = partner ? "partner" : "mom";
  const by = i => i.by === me || i.cat !== "other" ? "" : `<div class="muted small">${esc(i.by === "partner" ? l.shopByPartner : l.shopByMom(S.settings.momName))}</div>`;
  const groups = Object.entries(l.shopCats).map(([k, t]) => {
    const g = items.filter(i => (i.cat in l.shopCats ? i.cat : "other") === k).sort((a, b) => a.done - b.done);
    return g.length ? `<div class="sec-title">${t}</div><div class="list">${g.map(i => `
      <div class="item"><button class="check ${i.done ? "on" : ""}" data-act="shopToggle" data-id="${i.id}">${i.done ? "✓" : ""}</button>
      <div class="grow"><span class="${i.done ? "asked" : ""}">${esc(i.text)}</span>${by(i)}</div>
      <div class="q-tools"><button class="xbtn" data-act="shopEdit" data-id="${i.id}" aria-label="${l.shopEdit}">✎</button><button class="xbtn" data-act="shopDel" data-id="${i.id}" aria-label="${l.del}">✕</button></div></div>`).join("")}</div>` : "";
  }).join("");
  return `${!partner && !link ? `<div class="alert soft" style="margin-bottom:10px">${l.shopLinkHint}</div>` : ""}
    ${items.length ? `<b>${esc(l.shopProgress(N(done), N(items.length)))}</b>${groups}` : `<p class="muted center">${l.shopEmpty}</p><button class="btn block soft" data-act="shopSeed">${l.shopSeed}</button>`}
    <div class="row" style="margin-top:12px"><label class="field grow" style="margin:0"><input id="shopNew" placeholder="${l.shopAdd}"></label><button class="iconbtn" data-act="shopAdd">+</button></div>`;
}
function openShop() { openSheet(L().shopTitle, `<div id="shopBox">${shopHTML()}</div>`); shopSync(); }
function shopRefresh() {
  const b = $("#shopBox"); if (!b) return;
  const inp = $("#shopNew"), keep = inp && inp.value, focused = document.activeElement === inp;
  b.innerHTML = shopHTML();
  if (keep) $("#shopNew").value = keep; if (focused) $("#shopNew").focus();
}
const shopFind = el => shopList().find(x => x.id === el.dataset.id);
const shopActions = {
  shop: openShop,
  shopToggle: el => { const i = shopFind(el); if (!i) return; i.done = !i.done; haptic(); shopChanged(i, i.done ? "done" : null); },
  shopEdit: async el => { const i = shopFind(el); if (!i) return; const t = await askText(L().shopEdit, i.text); if (t) { i.text = t; shopChanged(i); } },
  shopDel: async el => { const i = shopFind(el); if (!i || !await askConfirm(`${L().del}: ${i.text}؟`, L().del)) return; i.del = true; shopChanged(i); },
  shopAdd: () => {
    const inp = $("#shopNew"), t = inp.value.trim(); if (!t) return;
    const i = { id: uid(), text: t, cat: "other", done: false, by: partner ? "partner" : "mom", del: false };
    shopList().push(i); inp.value = ""; shopChanged(i, "add"); $("#shopNew").focus();
  },
  shopSeed: () => {
    const by = partner ? "partner" : "mom", now = Date.now();
    for (const [cat, keys] of Object.entries(SHOP_DEFAULT)) keys.forEach(k => shopList().push({ id: uid(), text: L().shopItems[k], cat, done: false, by, del: false, updated: now }));
    shopStore(); shopRefresh(); shopSync();
  },
};

// ---------------------------------------------------------------- events
const actions = {
  ...cloudActions, ...shopActions,
  ct: openCT, bag: openBag,
  ctToggle: () => {
    const redraw = () => { const b = $("#ctBox"); if (b) b.innerHTML = ctHTML(); ctTick(); };
    if (S.ctActive) {
      const c = { s: S.ctActive, e: Date.now() }; S.contractions.push(c); S.ctActive = null;
      toast(L().ctSaved(fmtDur(c.e - c.s)), L().undo, () => { S.contractions = S.contractions.filter(x => x !== c); S.ctActive = c.s; save(); redraw(); });
    } else {
      S.ctActive = Date.now();
      toast(L().ctRunning, L().undo, () => { S.ctActive = null; save(); redraw(); });
    }
    save(); haptic(); redraw();
  },
  ctDel: async el => { if (!await askConfirm(L().ctDel, L().del)) return; S.contractions = S.contractions.filter(c => c.s !== +el.dataset.s); save(); $("#ctBox").innerHTML = ctHTML(); },
  ctClear: async () => { if (!await askConfirm(L().ctConfirmClear, L().del)) return; S.contractions = []; S.ctActive = null; save(); $("#ctBox").innerHTML = ctHTML(); },
  bagToggle: el => { const i = bagItems().find(x => x.id === el.dataset.id); if (i) { i.done = !i.done; save(); haptic(); bagRefresh(); } },
  bagDel: async el => { const i = bagItems().find(x => x.id === el.dataset.id); if (!i || !await askConfirm(`${L().del}: ${bagLabel(i)}؟`, L().del)) return; S.bag = bagItems().filter(x => x.id !== el.dataset.id); save(); bagRefresh(); },
  bagEdit: async el => { const i = bagItems().find(x => x.id === el.dataset.id); if (!i) return; const t = await askText(L().bagEdit, bagLabel(i)); if (t) { i.text = t; delete i.key; save(); bagRefresh(); } },
  bagAdd: () => { const t = $("#bagNew").value.trim(); if (!t) return; bagItems().push({ id: uid(), g: "mine", text: t, done: false }); save(); bagRefresh(); },
  kick, session: openSession, history: openHistory, sessStart, sessTap, closeSheet,
  kickMinus: () => {
    const k = dayKey(); let i = -1;
    for (let j = S.kicks.length - 1; j >= 0; j--) if (dayKey(S.kicks[j]) === k) { i = j; break; }
    if (i < 0) return;
    S.kicks.splice(i, 1); save(); haptic(); refreshCounts(); toast(L().removedOne);
  },
  kickReset: async () => {
    if (!kicksOn(new Date()).length) { toast(L().resetDone); return; }
    if (!await askConfirm(L().confirmReset, L().resetToday.replace("↺ ", ""))) return;
    const k = dayKey(); S.kicks = S.kicks.filter(t => dayKey(t) !== k); save(); refreshCounts(); toast(L().resetDone);
  },
  kickDel: el => {
    const t = +el.dataset.t, i = S.kicks.indexOf(t); if (i < 0) return;
    S.kicks.splice(i, 1); save(); haptic();
    const det = el.closest("details"); const open = det && det.open;
    el.closest(".kt").remove();
    if (det) { const n = det.querySelectorAll(".kt").length; det.querySelector("summary b").textContent = L().kicksN(N(n)); if (n < GOAL) det.querySelector(".badge.ok")?.remove(); if (!n) det.remove(); else det.open = open; }
    toast(L().removedOne);
  },
  week: el => { selWeek = +el.dataset.w; render(); },
  followTab: el => { followTab = el.dataset.k; render(); },
  editPreg: () => { tab = "settings"; pregMode = "due"; render(true); setTimeout(() => $("#pD")?.scrollIntoView({ behavior: "smooth", block: "center" }), 80); },
  gender: el => { S.settings.gender = el.dataset.k; save(); render(); },
  lang: el => { S.settings.lang = el.dataset.k; if (partner) { partner.lang = el.dataset.k; savePartner(); } save(); render(true); },
  startApp: () => { if (!S.settings.lmp) S.settings.lmp = lmpFromWeeks(24, 0); S.settings.onboarded = true; save(); tab = "home"; render(true); },
  apptNew: () => { const d = addDays(new Date(), 7); d.setHours(18, 0, 0, 0); apptForm({ id: uid(), date: d.getTime(), title: L().specialties[0][1], kind: "ob", doctor: "", place: "", notes: "", momKg: null, babyG: null, photo: null }); },
  apptEdit: el => { const a = S.appts.find(x => x.id === el.dataset.id); if (a) apptForm({ ...a }); },
  apptSave: () => {
    const a = editingAppt; if (!a) return;
    readApptHead(a); a.notes = $("#aNotes").value.trim();
    const preg = a.kind === "ob" || a.kind === "us";
    a.momKg = preg ? parseNum($("#aMom").value) : null; a.babyG = preg ? parseNum($("#aBaby").value) : null;
    if (a._newPhoto) { if (a.photo) delPhoto(a.photo); a.photo = a._newPhoto; delete a._newPhoto; }
    const i = S.appts.findIndex(x => x.id === a.id); if (i >= 0) S.appts[i] = a; else S.appts.push(a);
    save(); closeSheet(); toast(L().saved);
  },
  apptDel: async el => { if (!await askConfirm(L().confirmDelAppt, L().del)) return; const a = S.appts.find(x => x.id === el.dataset.id); if (a?.photo) delPhoto(a.photo); S.appts = S.appts.filter(x => x.id !== el.dataset.id); S.questions.forEach(q => { if (q.apptId === el.dataset.id) q.apptId = null; }); save(); closeSheet(); },
  apptICS: () => { const a = editingAppt; readApptHead(a); apptICS(a); },
  apptAddQ: el => { const t = $("#aNewQ").value.trim(); if (!t) return; S.questions.push({ id: uid(), text: t, created: Date.now(), asked: false, answer: "", apptId: el.dataset.id }); save(); $("#aNewQ").value = ""; refreshQs(); },
  qToggle: el => { const q = S.questions.find(x => x.id === el.dataset.id); if (!q) return; q.asked = !q.asked; save(); haptic(); refreshQs(); },
  qEdit: async el => { const q = S.questions.find(x => x.id === el.dataset.id); if (!q) return; const t = await askText(L().editQ, q.text); if (t) { q.text = t; save(); refreshQs(); } },
  qDel: async el => { if (!await askConfirm(L().confirmDelQ, L().del)) return; S.questions = S.questions.filter(x => x.id !== el.dataset.id); save(); refreshQs(); },
  qCarry: () => { const id = editingAppt.id; looseQs(id).forEach(q => { q.apptId = id; }); save(); refreshQs(); toast(L().qMoved); },
  qAdd: () => { const t = $("#qNew").value.trim(); if (!t) return; S.questions.push({ id: uid(), text: t, created: Date.now(), asked: false, answer: "", apptId: nextAppt()?.id || null }); save(); render(); toast(L().qSaved); },
  weightNew: () => openSheet(L().newWeight, `<label class="field"><span>${L().todayWeight}</span><input id="wKg" inputmode="decimal" placeholder="68.5"></label>
    <label class="field"><span>${L().dateL}</span><input id="wDate" type="date" max="${dayKey()}" value="${dayKey()}"></label><button class="btn block" data-act="weightSave">${L().save}</button>`),
  weightSave: () => {
    const kg = parseNum($("#wKg").value); if (!kg) return;
    const d = $("#wDate").value ? parseDay($("#wDate").value) : new Date(); const now = new Date(); d.setHours(now.getHours(), now.getMinutes(), now.getSeconds());
    S.weights.push({ date: d.getTime(), kg }); S.weights.sort((a, b) => a.date - b.date); save(); closeSheet(); toast(L().saved);
  },
  babyWeightNew: () => openSheet(L().newBabyWeight, `<label class="field"><span>${L().babyGrams}</span><input id="bG" inputmode="numeric" placeholder="600"></label>
    <label class="field"><span>${L().dateL}</span><input id="bDate" type="date" max="${dayKey()}" value="${dayKey()}"></label><button class="btn block" data-act="babyWeightSave">${L().save}</button>`),
  babyWeightSave: () => {
    const g = parseNum($("#bG").value); if (!g) return;
    const d = $("#bDate").value ? parseDay($("#bDate").value) : new Date(); d.setHours(12, 0, 0, 0);
    S.babyWeights.push({ date: d.getTime(), g }); S.babyWeights.sort((a, b) => a.date - b.date); save(); closeSheet(); toast(L().saved);
  },
  babyWeightDel: el => { S.babyWeights = S.babyWeights.filter(b => b.date !== +el.dataset.t); save(); render(); },
  weightDel: el => { S.weights = S.weights.filter(w => w.date !== +el.dataset.t); save(); render(); },
  medNew: () => medForm({ id: uid(), name: "", photo: null, times: 1, onceSlot: 0, morning: 9 * 60, noon: 14 * 60, evening: 21 * 60, active: true }),
  medEdit: el => { const m = S.meds.find(x => x.id === el.dataset.id); if (m) medForm({ ...m }); },
  mTimes: el => { readMedForm(); editingMed.times = +el.dataset.v; el.parentElement.querySelectorAll("button").forEach(b => b.classList.toggle("on", b === el)); drawSlots(); },
  mOnce: el => { readMedForm(); editingMed.onceSlot = +el.dataset.v; drawSlots(); },
  medSave: () => {
    readMedForm(); const m = editingMed; if (!m.name) { alert(L().nameNeeded); return; }
    if (m._newPhoto) { if (m.photo) delPhoto(m.photo); m.photo = m._newPhoto; delete m._newPhoto; }
    const i = S.meds.findIndex(x => x.id === m.id); if (i >= 0) S.meds[i] = m; else S.meds.push(m);
    save(); closeSheet(); toast(L().medSaved);
  },
  medICS: () => { readMedForm(); if (!editingMed.name) { alert(L().nameNeeded); return; } medICS(editingMed); },
  medDel: async () => { if (!await askConfirm(L().confirmDelMed, L().del)) return; const m = editingMed; if (m.photo) delPhoto(m.photo); S.meds = S.meds.filter(x => x.id !== m.id); save(); closeSheet(); },
  dose: el => { const k = dayKey(), key = `${el.dataset.id}-${el.dataset.s}`; S.doses[k] ||= {}; if (S.doses[k][key]) delete S.doses[k][key]; else { S.doses[k][key] = Date.now(); haptic(); } save(); render(); },
  backup: async () => {
    const photos = {}; for (const id of [...S.meds.map(m => m.photo), ...S.appts.map(a => a.photo)].filter(Boolean)) photos[id] = await getPhoto(id);
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: "nabda", v: 1, state: S, photos })], { type: "application/json" }));
    a.download = `nabda-backup-${dayKey()}.json`; a.click();
  }
};

document.addEventListener("click", e => {
  const el = e.target.closest("[data-act]");
  const go = e.target.closest("[data-tab-go]");
  if (go && !el) { tab = go.dataset.tabGo; selWeek = null; render(true); window.scrollTo(0, 0); return; }
  const t = e.target.closest("#tabs button");
  if (t) { if (t.dataset.tab !== tab) { tab = t.dataset.tab; selWeek = null; render(true); window.scrollTo({ top: 0 }); haptic(); } return; }
  if (!el) return;
  const fn = actions[el.dataset.act]; if (fn) { e.preventDefault(); fn(el); }
});
document.addEventListener("change", async e => {
  const el = e.target;
  if (el.dataset.set) { S.settings[el.dataset.set] = el.dataset.set === "preWeight" ? parseNum(el.value) : el.value.trim(); save(); }
  else if (el.dataset.answer) { const q = S.questions.find(x => x.id === el.dataset.answer); if (q) { q.answer = el.value.trim(); save(); } }
  else if (el.id === "restoreIn" && el.files[0]) {
    try {
      const data = JSON.parse(await el.files[0].text()); if (data.app !== "nabda") throw 0;
      if (!await askConfirm(L().restoreConfirm, L().restore, false)) return;
      S = Object.assign(blank(), data.state); S.settings = Object.assign(blank().settings, S.settings); save();
      for (const [id, url] of Object.entries(data.photos || {})) if (url) await putPhoto(id, url);
      render(); toast(L().restored);
    } catch { alert(L().notBackup); }
  }
});
document.addEventListener("input", e => { const k = e.target.dataset.set; if (k === "babyName" || k === "momName") { S.settings[k] = e.target.value; save(); } });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (partner) refreshPartner(); else scheduleSync(300);
  shopSync();
  if (!sheetOpen()) render();
});
setInterval(() => { if (partner && !document.hidden) refreshPartner(); }, 60e3);

// new day = counter back to zero, even if the app stays open past midnight
(function midnight() {
  const now = new Date(), next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2);
  setTimeout(() => { if (!sheetOpen()) render(); midnight(); }, next - now);
})();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => { });
// opened from a notification → go straight to the right tab
{ const t = new URLSearchParams(location.search).get("tab"); if (t && ["home", "preg", "follow", "meds", "settings"].includes(t)) tab = t; }
if (partner) { usePartnerState(); refreshPartner(); } else scheduleSync(500);
render(true);
shopSync();
if (new URLSearchParams(location.search).get("open") === "shop") openShop();
