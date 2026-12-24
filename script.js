"use strict";
/* OrbitTrack — live ISS plotting table.
   Real data: wheretheiss.at (NORAD 25544). Orbit path + pass scan use
   the positions endpoint (max 10 timestamps per request, batched). */

/* ── pure math (unit-tested in Node) ─────────────────────────────── */
const R_EARTH = 6371;
const rad = d => d * Math.PI / 180;
const deg = r => r * 180 / Math.PI;

function haversineKm(lat1, lon1, lat2, lon2) {
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(a)));
}
function bearingDeg(lat1, lon1, lat2, lon2) {
  const y = Math.sin(rad(lon2 - lon1)) * Math.cos(rad(lat2));
  const x = Math.cos(rad(lat1)) * Math.sin(rad(lat2)) -
    Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lon2 - lon1));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const compassName = b => COMPASS[Math.round(b / 45) % 8];
/* Elevation of satellite above observer horizon, degrees (spherical Earth). */
function elevationDeg(obsLat, obsLon, satLat, satLon, altKm) {
  const central = haversineKm(obsLat, obsLon, satLat, satLon) / R_EARTH; // radians
  const rho = (R_EARTH + altKm) / R_EARTH;
  const el = Math.atan2(Math.cos(central) - 1 / rho, Math.sin(central));
  return deg(el);
}
function fmtCoord(v, pos, neg) {
  return Math.abs(v).toFixed(2) + "° " + (v >= 0 ? pos : neg);
}
function nearestOceanOrLand(lat, lon) {
  /* Friendly region label from coarse boxes — honest "roughly over". */
  const boxes = [
    [7, 37, 68, 97, "India ke upar 🇮🇳"], [5, 20, 95, 108, "South-East Asia"],
    [18, 54, 73, 135, "Central / East Asia"], [36, 71, -10, 45, "Europe"],
    [-35, 37, -18, 52, "Africa"], [15, 72, -170, -52, "North America"],
    [-56, 12, -82, -34, "South America"], [-40, -10, 112, 154, "Australia"],
    [60, 84, -60, -20, "Greenland / Arctic"], [-90, -60, -180, 180, "Antarctica"],
    [-60, 5, -180, -80, "Pacific Ocean"], [-60, 30, -80, -10, "Atlantic Ocean"],
    [-60, 25, 40, 110, "Indian Ocean"], [30, 66, 130, 180, "North Pacific"],
    [-10, 30, 110, 180, "West Pacific"]
  ];
  for (const [la1, la2, lo1, lo2, name] of boxes)
    if (lat >= la1 && lat <= la2 && lon >= lo1 && lon <= lo2) return "lagbhag " + name;
  return "samundar ke upar";
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { haversineKm, bearingDeg, compassName, elevationDeg, fmtCoord, nearestOceanOrLand };
}

/* ── browser app ─────────────────────────────────────────────────── */
if (typeof document !== "undefined") {
const $ = id => document.getElementById(id);
const API = "https://api.wheretheiss.at/v1/satellites/25544";
const LS = { log: "orbittrack-log-v1", base: "orbittrack-base-v1" };

let live = null;          // latest live fix
let pathPts = [];         // [{t, lat, lon, alt, vel, vis, foot}] -50..+50 min
let scrubMin = 0;         // 0 = live
let base = { name: "Panvel", lat: 18.9894, lon: 73.1175 };
try { const b = JSON.parse(localStorage.getItem(LS.base)); if (b && b.name) base = b; } catch (e) {}
let lastFetchOk = 0, pulse = 0;

const canvas = $("mapCanvas"), ctx = canvas.getContext("2d");

/* Coarse continent polygons [lon,lat] — plotting-table style, not survey grade. */
const LAND = [
  [[-168,66],[-140,70],[-125,71],[-110,68],[-95,69],[-85,66],[-80,62],[-78,58],[-65,50],[-55,47],[-65,44],[-70,42],[-74,39],[-76,35],[-80,32],[-81,26],[-84,30],[-89,30],[-94,29],[-97,26],[-97,22],[-94,18],[-90,21],[-87,21],[-88,16],[-83,9],[-79,9],[-83,15],[-90,14],[-97,16],[-105,20],[-110,23],[-114,29],[-117,33],[-122,37],[-124,46],[-130,54],[-145,60],[-160,58],[-168,66]],
  [[-79,9],[-72,12],[-64,10],[-52,5],[-44,-3],[-35,-8],[-39,-15],[-40,-22],[-48,-27],[-57,-35],[-65,-41],[-68,-50],[-69,-54],[-71,-54],[-74,-48],[-73,-37],[-71,-30],[-70,-20],[-75,-15],[-80,-5],[-80,1],[-79,9]],
  [[-17,15],[-10,31],[0,36],[10,37],[20,32],[30,31],[35,28],[38,22],[43,12],[51,12],[48,5],[42,-2],[40,-12],[36,-22],[33,-27],[26,-34],[18,-33],[13,-22],[12,-15],[9,-1],[9,4],[-8,5],[-17,15]],
  [[-9,43],[-2,49],[0,51],[7,54],[10,57],[18,56],[21,60],[25,66],[30,70],[45,68],[60,69],[80,73],[105,77],[130,72],[155,70],[178,66],[178,62],[162,60],[156,51],[142,50],[140,40],[129,33],[122,31],[120,25],[108,15],[104,8],[100,6],[98,10],[94,17],[89,22],[80,15],[77,8],[72,20],[66,25],[57,27],[52,29],[48,30],[43,12],[39,21],[35,29],[30,36],[22,37],[15,38],[10,44],[3,43],[-9,43]],
  [[113,-22],[114,-32],[118,-35],[126,-32],[132,-32],[137,-35],[140,-38],[147,-38],[150,-37],[153,-27],[153,-20],[146,-19],[142,-11],[136,-12],[132,-11],[126,-14],[122,-17],[117,-20],[113,-22]],
  [[-55,60],[-45,60],[-32,68],[-22,70],[-25,76],[-40,80],[-55,76],[-58,68],[-55,60]],
  [[130,31],[133,34],[137,35],[140,37],[141,41],[142,44],[140,45],[138,39],[135,34],[131,33],[130,31]],
  [[95,5],[100,0],[104,-3],[110,-6],[114,-8],[119,-9],[113,-7],[106,-6],[100,2],[95,5]],
  [[167,-45],[172,-41],[176,-38],[178,-37],[175,-37],[173,-40],[169,-46],[167,-45]],
  [[43,-12],[47,-14],[50,-17],[47,-24],[45,-25],[44,-20],[43,-16],[43,-12]]
];

function xy(lat, lon, w, h) { return [(lon + 180) / 360 * w, (90 - lat) / 180 * h]; }

function drawMap() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth, h = w / 2;
  if (canvas.width !== w * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#171208"); grad.addColorStop(.5, "#100c09"); grad.addColorStop(1, "#0c0f0c");
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);

  /* graticule */
  ctx.strokeStyle = "rgba(184,168,143,.14)"; ctx.lineWidth = 1;
  ctx.font = "10px ui-monospace,monospace"; ctx.fillStyle = "rgba(184,168,143,.55)";
  for (let lon = -150; lon <= 150; lon += 30) {
    const [x] = xy(0, lon, w, h);
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    ctx.fillText((lon === 0 ? "0°" : Math.abs(lon) + "°" + (lon < 0 ? "W" : "E")), x + 3, h - 6);
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const [, y] = xy(lat, 0, w, h);
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    ctx.fillText(Math.abs(lat) + "°" + (lat < 0 ? "S" : "N"), 5, y - 4);
  }

  /* dotted land */
  ctx.save();
  ctx.beginPath();
  for (const poly of LAND) {
    poly.forEach(([lon, lat], i) => {
      const [x, y] = xy(lat, lon, w, h);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.closePath();
  }
  ctx.clip();
  ctx.fillStyle = "rgba(255,200,77,.16)"; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "rgba(243,233,215,.5)";
  const step = Math.max(7, w / 110);
  for (let x = step / 2; x < w; x += step)
    for (let y = step / 2; y < h; y += step) {
      ctx.beginPath(); ctx.arc(x, y, 1.15, 0, 7); ctx.fill();
    }
  ctx.restore();
  ctx.strokeStyle = "rgba(255,200,77,.35)"; ctx.lineWidth = 1;
  for (const poly of LAND) {
    ctx.beginPath();
    poly.forEach(([lon, lat], i) => {
      const [x, y] = xy(lat, lon, w, h);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.closePath(); ctx.stroke();
  }

  /* orbit path (split at date line) */
  if (pathPts.length > 1) {
    ctx.strokeStyle = "rgba(126,224,184,.85)"; ctx.lineWidth = 1.8;
    ctx.setLineDash([5, 4]); ctx.beginPath();
    let pen = false;
    for (const p of pathPts) {
      const [x, y] = xy(p.lat, p.lon, w, h);
      if (!pen) { ctx.moveTo(x, y); pen = true; }
      else {
        const prev = pathPts[pathPts.indexOf(p) - 1];
        if (Math.abs(p.lon - prev.lon) > 180) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
    }
    ctx.stroke(); ctx.setLineDash([]);
  }

  /* base marker */
  const [bx, by] = xy(base.lat, base.lon, w, h);
  ctx.strokeStyle = "#ffc84d"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(bx, by, 6, 0, 7); ctx.stroke();
  ctx.fillStyle = "#ffc84d"; ctx.beginPath(); ctx.arc(bx, by, 2, 0, 7); ctx.fill();
  ctx.font = "bold 10.5px ui-monospace,monospace";
  ctx.fillText(base.name.toUpperCase(), bx + 10, by + 3);

  /* ISS + footprint */
  const cur = currentFix();
  if (cur) {
    const [x, y] = xy(cur.lat, cur.lon, w, h);
    const footDeg = (cur.foot / 2) / 111.32;                 // radius in degrees lat
    const ry = footDeg / 180 * h;
    const rx = Math.min(w / 2, footDeg / Math.max(.25, Math.cos(rad(cur.lat))) / 360 * w);
    ctx.fillStyle = "rgba(255,107,26,.10)";
    ctx.strokeStyle = "rgba(255,107,26,.55)"; ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.setLineDash([]);
    /* signal pulse */
    const pr = 12 + (pulse % 1) * 22;
    ctx.strokeStyle = `rgba(255,107,26,${.65 * (1 - (pulse % 1))})`;
    ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, pr, 0, 7); ctx.stroke();
    /* station glyph */
    ctx.save(); ctx.translate(x, y); ctx.rotate(-.5);
    ctx.fillStyle = "#ff6b1a";
    ctx.fillRect(-13, -3, 9, 6); ctx.fillRect(4, -3, 9, 6);   // solar wings
    ctx.fillStyle = "#f3e9d7"; ctx.fillRect(-3.5, -3.5, 7, 7);
    ctx.restore();
    ctx.fillStyle = "#f3e9d7"; ctx.font = "bold 11px ui-monospace,monospace";
    ctx.fillText("ISS", x + 16, y - 10);
  }
}

function currentFix() {
  if (scrubMin === 0) return live;
  if (!pathPts.length) return live;
  const target = Date.now() / 1000 + scrubMin * 60;
  let best = pathPts[0];
  for (const p of pathPts) if (Math.abs(p.t - target) < Math.abs(best.t - target)) best = p;
  return best;
}

function render() {
  const cur = currentFix();
  drawMap();
  if (!cur) return;
  $("readoutCoords").textContent = fmtCoord(cur.lat, "N", "S") + " · " + fmtCoord(cur.lon, "E", "W");
  $("readoutPlace").textContent = nearestOceanOrLand(cur.lat, cur.lon);
  $("readoutMode").textContent = scrubMin === 0 ? "LIVE POSITION" :
    (scrubMin > 0 ? "+" : "") + scrubMin + " MIN " + (scrubMin > 0 ? "AAGE" : "PEECHE");
  $("tLat").innerHTML = fmtCoord(cur.lat, "N", "S");
  $("tLon").innerHTML = fmtCoord(cur.lon, "E", "W");
  $("tAlt").innerHTML = Math.round(cur.alt) + " <small>km</small>";
  $("tVel").innerHTML = Math.round(cur.vel).toLocaleString("en-IN") + " <small>km/h</small>";
  $("tFoot").innerHTML = Math.round(cur.foot).toLocaleString("en-IN") + " <small>km</small>";
  const eclipsed = cur.vis === "eclipsed";
  $("tVis").textContent = eclipsed ? "🌑 Dharti ki chhaon" : "☀ Suraj ki roshni";
  $("visBadge").textContent = eclipsed ? "🌑 ECLIPSED — chhaon mein" : "☀ DAYLIGHT — chamak raha hai";
  $("visBadge").style.color = eclipsed ? "#b8a88f" : "#ffc84d";

  const dist = haversineKm(base.lat, base.lon, cur.lat, cur.lon);
  const brg = bearingDeg(base.lat, base.lon, cur.lat, cur.lon);
  const el = elevationDeg(base.lat, base.lon, cur.lat, cur.lon, cur.alt);
  $("baseDist").textContent = Math.round(dist).toLocaleString("en-IN") + " km";
  $("baseBearing").textContent = compassName(brg) + " · " + Math.round(brg) + "°";
  $("baseElev").textContent = el > 0 ? Math.round(el) + "° upar" : "kshitij ke neeche";
  $("needle").style.transform = `translate(-50%,-100%) rotate(${brg}deg)`;
  $("compassCaption").textContent = el > 10
    ? `Station ${base.name} se ${compassName(brg)} direction mein ${Math.round(el)}° upar hai — bahar niklo, dikh sakta hai!`
    : `Needle station ki taraf hai (${compassName(brg)}), par abhi kshitij ke neeche hai.`;
}

async function fetchJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
const toFix = d => ({ t: d.timestamp, lat: d.latitude, lon: d.longitude,
  alt: d.altitude, vel: d.velocity, vis: d.visibility, foot: d.footprint });

async function fetchLive() {
  try {
    live = toFix(await fetchJSON(API + "?units=kilometers"));
    lastFetchOk = Date.now();
    $("liveDot").className = "live-dot on";
    $("liveLabel").textContent = "SIGNAL LIVE";
    $("teleUpdated").textContent = "update: " +
      new Date().toLocaleTimeString("en-IN", { hour12: true }) + " · har 5s refresh";
    $("dataNote").innerHTML = 'Data: <a href="https://wheretheiss.at" target="_blank" rel="noopener">wheretheiss.at</a> live satellite API, har 5 second mein refresh. Fake number kabhi nahi.';
  } catch (e) {
    $("liveDot").className = "live-dot " + (live ? "" : "off");
    $("liveLabel").textContent = live ? "SIGNAL SLOW — LAST FIX" : "SIGNAL NAHI MILA";
    if (live) $("dataNote").textContent =
      "⚠ Network slow hai — ye last mila hua real signal hai (" +
      new Date(lastFetchOk).toLocaleTimeString("en-IN", { hour12: true }) +
      " ka). Naya signal aate hi khud update ho jayega.";
    else $("readoutPlace").textContent = "signal nahi mila — internet check karke refresh dabao";
  }
  render();
}

async function fetchPath() {
  const now = Math.floor(Date.now() / 1000);
  const stamps = [];
  for (let m = -50; m <= 50; m += 2) stamps.push(now + m * 60);
  try {
    const chunks = [];
    for (let i = 0; i < stamps.length; i += 10) chunks.push(stamps.slice(i, i + 10));
    const results = await Promise.all(chunks.map(c =>
      fetchJSON(API + "/positions?timestamps=" + c.join(",") + "&units=kilometers")));
    pathPts = results.flat().map(toFix).sort((a, b) => a.t - b.t);
    $("scrubHint").textContent = "Orbit path taiyaar hai — rail ghumao, station ±50 minute tak kahin bhi le jao. LIVE button se abhi pe wapas.";
  } catch (e) {
    $("scrubHint").textContent = "Orbit path load nahi hua (network). Live position phir bhi chal raha hai — thodi der mein rail phir try karo.";
  }
  render();
}

/* time rail */
const scrub = $("timeScrub");
scrub.addEventListener("input", () => {
  scrubMin = Number(scrub.value);
  $("liveBtn").hidden = scrubMin === 0;
  const when = new Date(Date.now() + scrubMin * 60000);
  $("scrubLabel").textContent = scrubMin === 0 ? "LIVE · abhi" :
    (scrubMin > 0 ? "+" : "") + scrubMin + " min · " +
    when.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
  render();
});
$("liveBtn").addEventListener("click", () => {
  scrub.value = 0; scrub.dispatchEvent(new Event("input"));
});

/* base presets + geolocation */
function setBase(name, lat, lon) {
  base = { name, lat, lon };
  try { localStorage.setItem(LS.base, JSON.stringify(base)); } catch (e) {}
  document.querySelectorAll("[data-base]").forEach(b =>
    b.classList.toggle("is-on", b.dataset.base === name));
  $("passResult").textContent = "Base " + name + " set. Next pass scan chalao, hisaab lagta hai.";
  render();
}
document.querySelectorAll("[data-base]").forEach(b =>
  b.addEventListener("click", () =>
    setBase(b.dataset.base, Number(b.dataset.lat), Number(b.dataset.lon))));
$("geoBtn").addEventListener("click", () => {
  if (!navigator.geolocation) { toast("Is browser mein location nahi milti"); return; }
  toast("Location dhundh raha hai…");
  navigator.geolocation.getCurrentPosition(
    p => { setBase("Meri jagah", p.coords.latitude, p.coords.longitude);
           toast("Base set: tumhari location 📍"); },
    () => toast("Location permission nahi mili — sheher chuno"),
    { timeout: 9000 });
});
document.querySelectorAll("[data-base]").forEach(b =>
  b.classList.toggle("is-on", b.dataset.base === base.name));

/* next-pass scan: +0..180 min, step 3 min, batched by 10 */
$("passBtn").addEventListener("click", async () => {
  const btn = $("passBtn"), out = $("passResult");
  btn.disabled = true; btn.textContent = "🛰 Orbit scan chal raha hai…";
  out.textContent = "Agle 3 ghante ki orbit " + base.name + " ke hisaab se naap raha hai…";
  try {
    const now = Math.floor(Date.now() / 1000), stamps = [];
    for (let m = 0; m <= 180; m += 3) stamps.push(now + m * 60);
    const chunks = [];
    for (let i = 0; i < stamps.length; i += 10) chunks.push(stamps.slice(i, i + 10));
    const pts = (await Promise.all(chunks.map(c =>
      fetchJSON(API + "/positions?timestamps=" + c.join(",") + "&units=kilometers"))))
      .flat().map(toFix).sort((a, b) => a.t - b.t);
    let best = null;
    for (const p of pts) {
      const el = elevationDeg(base.lat, base.lon, p.lat, p.lon, p.alt);
      if (!best || el > best.el) best = { ...p, el };
    }
    const when = new Date(best.t * 1000);
    const timeStr = when.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
    const dist = Math.round(haversineKm(base.lat, base.lon, best.lat, best.lon)).toLocaleString("en-IN");
    const brg = compassName(bearingDeg(base.lat, base.lon, best.lat, best.lon));
    if (best.el > 10) {
      out.innerHTML = "🎯 <b>" + timeStr + "</b> pe station " + base.name + " ke sabse nazdeek hoga — " +
        brg + " direction mein <b>" + Math.round(best.el) + "° upar</b>, zameen se " + dist +
        " km door. " + (best.vis === "eclipsed"
          ? "Us waqt station Dharti ki chhaon mein hoga, chamak kam ho sakti hai."
          : "Us waqt station suraj ki roshni mein hoga — shaam/subah ka dhundhlaka ho toh saaf dikhega!");
    } else if (best.el > 0) {
      out.innerHTML = "🌅 Agle 3 ghante mein sabse achha mauka <b>" + timeStr + "</b> pe hai — " +
        brg + " taraf sirf <b>" + Math.round(best.el) + "° upar</b> (kshitij ke paas), " + dist +
        " km door. Khuli jagah se try karna, pakka wala pass iske baad aayega.";
    } else {
      out.innerHTML = "🙈 Agle 3 ghante mein station " + base.name +
        " ke kshitij ke upar nahi aayega (sabse nazdeek " + timeStr + ", " + dist +
        " km). Thodi der baad phir scan karo — har ~93 minute mein naya chakkar.";
    }
  } catch (e) {
    out.textContent = "Scan fail ho gaya (network). Thodi der mein phir try karo — live map chal raha hai.";
  }
  btn.disabled = false; btn.textContent = "🛰 Next pass dhundo (agle 3 ghante)";
});

/* sighting log */
let log = [];
try { log = JSON.parse(localStorage.getItem(LS.log)) || []; } catch (e) { log = []; }
function renderLog() {
  const ul = $("logList");
  ul.innerHTML = "";
  $("logCount").textContent = log.length;
  $("logEmpty").hidden = log.length > 0;
  log.slice().reverse().forEach((entry, ri) => {
    const li = document.createElement("li");
    const when = document.createElement("span"); when.className = "when";
    when.textContent = new Date(entry.t).toLocaleString("en-IN",
      { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
    const note = document.createElement("span"); note.className = "note";
    note.textContent = "✦ " + entry.note + "  ·  " + entry.place;
    const del = document.createElement("button"); del.className = "del";
    del.textContent = "✕"; del.setAttribute("aria-label", "Ye sighting hatao");
    del.addEventListener("click", () => {
      log.splice(log.length - 1 - ri, 1); saveLog(); toast("Sighting hata di");
    });
    li.append(when, note, del); ul.appendChild(li);
  });
}
function saveLog() {
  try { localStorage.setItem(LS.log, JSON.stringify(log)); } catch (e) {}
  renderLog();
}
$("logForm").addEventListener("submit", e => {
  e.preventDefault();
  const note = $("logNote").value.trim() || "Station dikha!";
  log.push({ t: Date.now(), note, place: base.name });
  $("logNote").value = "";
  saveLog();
  toast("✦ Sighting darj! Total " + log.length + " — badhai ho, space watcher!");
});
renderLog();

/* copy + refresh + toast */
let toastTimer;
function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 3400);
}
$("copyBtn").addEventListener("click", async () => {
  const cur = currentFix();
  const text = cur
    ? `🛰 OrbitTrack — ISS abhi ${fmtCoord(cur.lat, "N", "S")}, ${fmtCoord(cur.lon, "E", "W")} (${nearestOceanOrLand(cur.lat, cur.lon)}), ${Math.round(cur.alt)} km upar, ${Math.round(cur.vel).toLocaleString("en-IN")} km/h. ${base.name} se ${Math.round(haversineKm(base.lat, base.lon, cur.lat, cur.lon)).toLocaleString("en-IN")} km door. Meri sightings: ${log.length}.`
    : "🛰 OrbitTrack — ISS live tracker";
  try { await navigator.clipboard.writeText(text); toast("Summary copy ho gaya ⧉"); }
  catch (e) { toast("Copy nahi hua — browser permission check karo"); }
});
$("refreshBtn").addEventListener("click", () => { fetchLive(); fetchPath(); toast("Signal refresh ho raha hai…"); });

/* clocks + loops */
setInterval(() => {
  $("topClock").textContent = new Date().toLocaleTimeString("en-IN",
    { hour12: false, timeZone: "Asia/Kolkata" }) + " IST";
}, 1000);
setInterval(fetchLive, 5000);
setInterval(fetchPath, 5 * 60 * 1000);
let lastFrame = 0;
(function animate(ts) {
  if (live && ts - lastFrame > 66) { pulse += 0.045; drawMap(); lastFrame = ts; }
  requestAnimationFrame(animate);
})(0);
window.addEventListener("resize", drawMap);

fetchLive();
fetchPath();
}
