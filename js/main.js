/* =========================================================
   MakeMeProto: site script
   ---------------------------------------------------------
   STEP 1: Put your real details in CONFIG below.
   Everything on the page (WhatsApp links, email, city)
   updates automatically from here.
   ========================================================= */

const CONFIG = {
  whatsapp: "918487072210",          // country code + number, digits only
  phoneText: "+91 84870 72210",      // how the number is shown on the page
  phone2: "916376364161",            // second number, shown after the main one in the Contact section only (WhatsApp always uses the number above)
  phone2Text: "+91 63763 64161",
  email: "contact@makemeproto.com",
  hours: "Mon–Sat, 10 am – 7 pm",    // shown on the Contact page (the app can change it: More → Website → Contact)
  address: "",                       // street address on the Contact page; empty hides the line
  city: "Ahmedabad",
  cityFull: "Ahmedabad, Gujarat",
  instagram: "makemeproto",          // handle without @
  community: "https://chat.whatsapp.com/B8mMWGawUccGTI1NfGah29",                     // the 3D Adda WhatsApp community invite link (leave "" to use a WhatsApp message instead)
  maxFileMb: 500,                    // biggest STL the quote calculator will read

  // Shop cart: flat shipping per order across India in ₹ (null = "added at checkout", 0 = free),
  // and whether the cart offers online checkout (Razorpay) or only "Order on WhatsApp".
  shipping: null,
  checkout: true,
  // Head sizes for masks and helmets (head circumference). Shown on products with "mask", "helmet" or "cowl" in the name, category or tags.
  headSizes: [
    { k: "S", cm: "54–55 cm" },
    { k: "M", cm: "56–57 cm" },
    { k: "L", cm: "58–59 cm" },
    { k: "XL", cm: "60–62 cm" },
  ],

  // Visitor stats: Cloudflare Web Analytics (free, no cookies). Paste the token from
  // Cloudflare → Analytics & Logs → Web Analytics → makemeproto.com → "Manage site" (the token in the JS snippet).
  // Only counts visits on the live site, never the test sites or a local copy.
  analytics: {
    cloudflareToken: "be87442c7b0c4a959c4370581505190e",
    liveHosts: ["makemeproto.com", "www.makemeproto.com"],
  },

  // Website forms → Google Sheet + Drive (see backend/forms/README.md).
  // Leave endpoint "" and every form simply opens WhatsApp, like before.
  forms: {
    endpoint: "https://script.google.com/macros/s/AKfycbxlvs76-R42puts5UtR2sOP5H7wI-cMJxzRCkHumyaAL-epoGe7Ba2tOd52gxQWj6gO/exec",
    maxMb: { stl: 100, photo: 100, resume: 5 },   // over 20 MB goes straight to Drive (bigger STLs: we ask for a Drive link on WhatsApp)
    directMb: 20,
  },

  // Colours: "filament" (orange), "neem" (green), "neela" (blue), "gulabi" (pink), "jamun" (purple)
  theme: "filament",
  showThemeSwitcher: false,          // true shows the 🎨 colour button

  // Prices are managed from the MakeMeProto Ops app and loaded live (see loadPricing).
  // These are only the fallback if that can't be reached: ₹ per gram, density in g/cm³.
  pricing: {
    materials: [
      { name: "PLA", rate: 5, density: 1.24 },
      { name: "PETG", rate: 6, density: 1.27 },
      { name: "ABS", rate: 6, density: 1.04 },
      { name: "TPU", rate: 8, density: 1.21 },
    ],
    wasteSmallPct: 30,     // filament used by supports, purge and brim on small items
    wasteLargePct: 25,
    smallUpToG: 100,
    minPrice: 300,         // ₹ minimum per order
    gramsPerHour: 15,      // rough printer speed, used for the time estimate
    designPerHour: 300,
    roundTo: 10,
  },
  maxSizeMm: 250,          // biggest single print (warns if the model is larger)
};

/* ---------- Small helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const inr = (n) => "₹" + Math.round(n).toLocaleString("en-IN");

/* ---------- Website settings from the app (More → Website) ----------
   They arrive with the product list (mmp-shop in this browser): theme, home page words and picks,
   Our work photos, extra FAQs, holidays and contact details. Nothing here runs if the app never set them. */
const siteCfg = () => { try { const c = JSON.parse(localStorage.getItem("mmp-shop") || "null"); return (c && c.d && c.d.site) || null; } catch (e) { return null; } };
const fmtPhone = (d) => { d = String(d || ""); return /^91\d{10}$/.test(d) ? `+91 ${d.slice(2, 7)} ${d.slice(7)}` : d ? "+" + d : ""; };
function applySiteContact() {
  const c = (siteCfg() || {}).contact;
  if (!c) return;
  if (/^\d{10,15}$/.test(c.whatsapp || "")) { CONFIG.whatsapp = c.whatsapp; CONFIG.phoneText = c.phone || fmtPhone(c.whatsapp); }
  CONFIG.phone2 = /^\d{10,15}$/.test(c.phone2 || "") ? c.phone2 : ""; CONFIG.phone2Text = fmtPhone(CONFIG.phone2);
  if (c.email) CONFIG.email = c.email;
  if (c.instagram) CONFIG.instagram = c.instagram;
  CONFIG.hours = c.hours || ""; CONFIG.address = c.address || "";
}
applySiteContact();

/* ---------- Prices: one formula, shared with the MakeMeProto Ops app (backend quotePrice) ---------- */
const mat = (name) => CONFIG.pricing.materials.find((m) => m.name === name) || CONFIG.pricing.materials[0];
// grams = actual filament for one piece. We charge for the filament wasted while printing too.
function quotePrice(name, grams, qty) {
  const p = CONFIG.pricing, m = mat(name), g = Math.max(0, +grams || 0), q = Math.max(1, Math.round(+qty || 1));
  const wastePct = g <= p.smallUpToG ? p.wasteSmallPct : p.wasteLargePct;
  const billed = g * (1 + wastePct / 100), print = billed * m.rate * q;
  return { billed, print, min: print > 0 && print < p.minPrice, total: Math.max(p.minPrice, print), hours: billed * q / Math.max(1, p.gramsPerHour) };
}
const priceText = (r) => r.min ? inr(CONFIG.pricing.minPrice) : `${inr(Math.max(CONFIG.pricing.minPrice, r.total * 0.9))} – ${inr(r.total * 1.15)}`;

// Loads the live price list (materials, rates, waste, minimum) that the app manages.
// Starts as soon as this file runs. Visitors who have been here before see their last prices at once;
// first-time visitors see a soft shimmer on prices (html.price-loading) until the live list arrives, never old numbers.
const PRICING_KEY = "mmp-pricing";
let pricingReady = false;
const pricingRequest = (CONFIG.forms.endpoint && typeof fetch === "function")
  ? fetch(CONFIG.forms.endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ form: "pricing" }) })
    .then((r) => r.json()).catch(() => null)
  : Promise.resolve(null);
function loadPricing() {
  const root = document.documentElement;
  const apply = (d, fresh) => {
    if (!d || !Array.isArray(d.materials) || !d.materials.length) return false;
    const before = JSON.stringify(CONFIG.pricing);
    Object.assign(CONFIG.pricing, d);
    if (JSON.stringify(CONFIG.pricing) === before) return true;
    if (fresh && pricingReady) root.classList.add("price-updated");   // prices changed while on the page: fade, don't jump
    document.dispatchEvent(new CustomEvent("mmp:pricing"));
    if (fresh && pricingReady) setTimeout(() => root.classList.remove("price-updated"), 700);
    return true;
  };
  const done = () => { pricingReady = true; root.classList.remove("price-loading"); };
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(PRICING_KEY) || "null"); } catch (e) { /* no storage */ }
  if (cached && apply(cached.d, false)) done();
  setTimeout(done, 4000);   // slow network: show the built-in prices rather than shimmer forever
  pricingRequest.then((d) => {
    if (!d || !d.ok) return done();
    apply(d, true);
    done();
    try { localStorage.setItem(PRICING_KEY, JSON.stringify({ t: Date.now(), d: d })); } catch (e) { /* no storage */ }
  });
}

// Fills every price-dependent bit of the page: material dropdown, material cards, "₹5 / g" labels
function renderPricing() {
  const P = CONFIG.pricing, esc = (t) => String(t || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const sel = $("#material");
  if (sel) {
    const keep = sel.value, labels = {};
    [...sel.options].forEach((o) => { labels[o.value] = o.textContent; });
    sel.innerHTML = P.materials.map((m) => `<option value="${esc(m.name)}">${esc(labels[m.name] || (m.about ? `${m.name}: ${m.about.split(".")[0].toLowerCase()}` : m.name))}</option>`).join("");
    sel.value = P.materials.some((m) => m.name === keep) ? keep : P.materials[0].name;
  }
  const grid = $("#materials .mats");
  if (grid && P.materials.some((m) => m.about)) {
    const annot = grid.querySelector(".annot--mat"), aside = grid.querySelector(".mat__aside");
    grid.innerHTML = P.materials.map((m) => `<article class="mat">
        <div class="mat__swatch" style="--c:${esc(m.hex || "#8E8E8E")}"></div>
        <h3>${esc(m.name)}</h3>
        <p>${esc(m.about)}</p>
        <ul class="mono">
          <li><span>Strength</span><i style="--v:${+m.strength || 3}"></i></li>
          <li><span>Heat</span><i style="--v:${+m.heat || 1}"></i></li>
          <li><span>Flexibility</span><i style="--v:${+m.flex || 1}"></i></li>
        </ul>
        <p class="mat__price mono">₹${m.rate} / g</p>
      </article>`).join("");
    const cards = grid.querySelectorAll(".mat");
    if (annot && cards[0]) cards[0].prepend(annot);
    const bendy = P.materials.findIndex((m) => (+m.flex || 0) >= 5);
    if (aside && bendy >= 0) cards[bendy].querySelector("p").after(aside);
  }
  $$("[data-rate]").forEach((el) => { const m = P.materials.find((x) => x.name === el.dataset.rate); if (m) el.textContent = `₹${m.rate}`; });
  $$("[data-min-price]").forEach((el) => { el.textContent = inr(P.minPrice); });
}
/* Every WhatsApp message is laid out the same way, so they're easy to read and sort:
     *📌 MakeMeProto · Topic*
     ━━━━━━━━━━━━
     *Label:* value
     _Sent from makemeproto website_                                         */
const waFormat = (topic, rows, note) => [
  `*📌 MakeMeProto · ${topic}*`,
  "━━━━━━━━━━━━",
  ...rows.filter((r) => r && r[1] != null && String(r[1]).trim() !== "").map(([k, v]) => (k ? `*${k}:* ${v}` : v)),
  note ? `\n${note}` : null,
  "",
  "_Sent from the makemeproto website_",
].filter((x) => x != null).join("\n");
// data-wa="Topic|Message" on links becomes a formatted message too
const waText = (raw) => {
  if (!raw.includes("|")) return raw;
  const [topic, message] = raw.split("|");
  return waFormat(topic.trim(), [["Message", message.trim()]]);
};
const waLink = (text) => `https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(waText(text))}`;

/* ---------- Language: Hinglish (default in India) or English ---------- */
let LANG = "hi";
const T = (hi, en) => (LANG === "en" ? en : hi);
const original = new WeakMap();

/* ---------- Loader: Proto with a mood instead of "Loading…" (one component, used everywhere) ----------
   mmpLoader(text, mood): mood = "think" (looking for something), "print" (making / sending), "peek" (slow page).
   If it takes long he falls asleep and offers a Retry (reloads the page). */
function mmpLoader(text, mood = "think", small = false) {
  return `<div class="mload mload--${mood}${small ? " mload--sm" : ""}" role="status" aria-live="polite">
    <svg class="mload__bot" viewBox="0 0 120 120" aria-hidden="true">
      <g class="mload__think"><circle cx="96" cy="12" r="3"/><circle cx="106" cy="6" r="4"/><circle cx="116" cy="-2" r="5"/></g>
      <g class="mload__body">
        <path class="proto__side" d="M98 36 112 24v62l-14 14Z"/><path class="proto__top" d="M22 36 36 24h76L98 36Z"/>
        <rect class="proto__front" x="22" y="36" width="76" height="64" rx="6"/><path class="proto__lines" d="M22 56h76M22 76h76"/>
        <g class="mload__eyes"><g transform="translate(46 60)"><circle r="10" fill="#fff"/><circle class="proto__pupil mload__pupil" r="4.5"/></g><g transform="translate(74 60)"><circle r="10" fill="#fff"/><circle class="proto__pupil mload__pupil" r="4.5"/></g></g>
        <g class="mload__shut"><path d="M38 61h16M66 61h16"/></g>
        <path class="mload__mouth" d="M52 82q8 5 16 0"/>
        ${window.mmpOutfitSvg ? window.mmpOutfitSvg() : ""}
      </g>
      <path class="mload__fil" d="M14 114c18-6 30 6 48 0s30-6 46 0"/>
      <g class="mload__z"><text x="98" y="22">z</text><text x="108" y="10">z</text></g>
    </svg>
    <p class="mload__txt hand">${text || T("Ek second…", "One moment…")}</p>
    <p class="mload__late">${T("Thoda time lag raha hai…", "This is taking a while…")} <button type="button" class="mload__retry" onclick="location.reload()">${T("Phir se try karo ↻", "Retry ↻")}</button></p>
  </div>`;
}

function setLang(lang, save) {
  LANG = lang === "en" ? "en" : "hi";
  document.documentElement.lang = LANG === "en" ? "en" : "en-IN";
  // pages are written in English (what search engines read); data-hi holds the Hinglish
  $$("[data-hi]").forEach((el) => {
    if (!original.has(el)) original.set(el, el.innerHTML);
    el.innerHTML = LANG === "en" ? original.get(el) : el.getAttribute("data-hi");
    $$("[data-wa]", el).forEach((a) => { a.href = waLink(a.dataset.wa); });
  });
  $$("[data-en]").forEach((el) => {   // older markup: Hinglish in the page, English in data-en
    if (!original.has(el)) original.set(el, el.innerHTML);
    el.innerHTML = LANG === "en" ? el.getAttribute("data-en") : original.get(el);
    $$("[data-wa]", el).forEach((a) => { a.href = waLink(a.dataset.wa); });
  });
  $$("#langBtn [data-lang], [data-langswitch] [data-lang]").forEach((s) => s.classList.toggle("on", s.dataset.lang === LANG));
  if (save) { try { localStorage.setItem("mmp-lang", LANG); } catch (e) {} }
  window.dispatchEvent(new Event("mmp:lang"));
}
function initLang() {
  let saved = null;
  try { saved = localStorage.getItem("mmp-lang"); } catch (e) {}
  const langs = navigator.languages || [navigator.language || ""];
  const indian = langs.some((l) => /^hi|-IN$/i.test(l));
  setLang(saved || (indian ? "hi" : "en"), false);
  $("#langBtn")?.addEventListener("click", () => setLang(LANG === "en" ? "hi" : "en", true));
  $$("[data-langswitch]").forEach((b) => b.addEventListener("click", () => setLang(LANG === "en" ? "hi" : "en", true)));   // the switch inside the phone menu
}
const hasRealNumber = () => /^\d{10,15}$/.test(CONFIG.whatsapp);

/* ---------- Fill in business details ---------- */
function applyConfig() {
  $$("[data-city]").forEach((el) => (el.textContent = CONFIG.city));
  $$("[data-city-full]").forEach((el) => (el.textContent = CONFIG.cityFull));
  $$("[data-phone-text]").forEach((el) => (el.textContent = CONFIG.phoneText));
  $$("[data-tel]").forEach((el) => { if (hasRealNumber()) el.href = "tel:+" + CONFIG.whatsapp; });
  $$("[data-phone2]").forEach((el) => {
    if (!/^\d{10,15}$/.test(CONFIG.phone2 || "")) { (el.closest("[data-phone2-wrap]") || el).remove(); return; }
    el.textContent = CONFIG.phone2Text;
    el.href = "tel:+" + CONFIG.phone2;
  });
  $$("[data-email]").forEach((el) => {
    el.textContent = CONFIG.email;
    el.href = "mailto:" + CONFIG.email;
  });
  [["hours", CONFIG.hours], ["address", CONFIG.address]].forEach(([k, v]) => $$(`[data-${k}]`).forEach((el) => {
    const wrap = el.closest(`[data-${k}-wrap]`) || el;
    wrap.hidden = !v;
    if (v) el.textContent = v;
  }));
  $$("[data-insta]").forEach((el) => {
    el.textContent = "@" + CONFIG.instagram;
    el.href = "https://instagram.com/" + CONFIG.instagram;
  });
  $$("[data-wa]").forEach((el) => {
    el.href = waLink(el.dataset.wa);
    el.target = "_blank";
    el.rel = "noopener";
  });
  const y = $("#year");
  if (y) y.textContent = new Date().getFullYear();
}

/* ---------- Top bar: the bulk offer. Words, button and link come from the app (More → Website → Look & pages → Top banner) ---------- */
function initTopBar() {
  const bar = $("#topbar");
  if (!bar) return;
  const key = (b) => b ? [b.tag, b.title, b.mark].join("|") : "";
  const LINKS = { bulk: "pricing.html#bulk", shop: "shop.html", pricing: "pricing.html#quote", contact: "contact.html" };
  const put = (el, v) => { if (!el || v == null) return; el.removeAttribute("data-hi"); el.textContent = v; el.hidden = !v; };
  const apply = () => {
    const b = (siteCfg() || {}).bar;
    if (!b) return;                                  // the app never changed it: keep the words in the page
    if (b.on === false) { bar.hidden = true; return; }
    put($(".topbar__tag", bar), b.tag);
    const title = $(".topbar__title", bar);
    if (title && b.title != null) {   // the words picked in the app as "in orange" get the highlight
      title.removeAttribute("data-hi"); title.hidden = !b.title;
      const t = escHtml(b.title), m = escHtml(b.mark || "");
      title.innerHTML = m && t.includes(m) ? t.replace(m, `<mark>${m}</mark>`) : t;
    }
    const pts = $(".topbar__pts", bar);
    if (pts && Array.isArray(b.points)) pts.innerHTML = b.points.filter(Boolean).map((x) => `<li>${escHtml(x)}</li>`).join("");
    const cta = $(".topbar__cta", bar);
    if (b.cta) { cta.innerHTML = ""; cta.textContent = b.cta; }
    const link = LINKS[b.link] || (/^(https:\/\/|[a-z0-9-]+\.html)/.test(b.link || "") ? b.link : "");
    if (link) cta.href = link;
    if (/^https:/.test(link)) { cta.target = "_blank"; cta.rel = "noopener"; }
  };
  apply();
  addEventListener("mmp:site", apply);
  $(".topbar__x", bar)?.addEventListener("click", () => {
    bar.hidden = true;
    try { localStorage.setItem("mmp-bar-x", JSON.stringify({ k: key((siteCfg() || {}).bar), t: Date.now() })); } catch (e) { /* no storage */ }
  });
}

/* ---------- Nav ---------- */
function initNav() {
  const nav = $(".nav");
  const toggle = $("#navToggle");
  const links = $("#navLinks");
  const onScroll = () => { nav.classList.toggle("is-scrolled", window.scrollY > 8); };   // the header stays the same while scrolling (no folding logo: it made the bar jump on phones)
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  toggle.addEventListener("click", () => {
    const open = links.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("is-menu", open);
  });
  // laptops: Guide, Community, Gallery and About sit under "More"
  const more = $("#navMore"), moreBtn = more && $(".nav__morebtn", more);
  if (more) {
    const setMore = (on) => { more.classList.toggle("is-open", on); moreBtn.setAttribute("aria-expanded", String(on)); };
    moreBtn.addEventListener("click", (e) => { e.stopPropagation(); setMore(!more.classList.contains("is-open")); });
    document.addEventListener("click", (e) => { if (!more.contains(e.target)) setMore(false); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") setMore(false); });
    const page = (location.pathname.split("/").pop() || "").toLowerCase();
    if ($$("a", more).some((a) => a.getAttribute("href") === page)) moreBtn.classList.add("is-here");
  }
  // mark the page you're on
  const here = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  $$("a", links).forEach((a) => {
    const file = (a.getAttribute("href") || "").split("#")[0].toLowerCase();
    if (file && file === here) a.setAttribute("aria-current", "page");
  });
  $$("a", links).forEach((a) =>
    a.addEventListener("click", () => {
      links.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      nav.classList.remove("is-menu");
    })
  );
}

/* ---------- Hero: printer playground ----------
   • Starts with the finished print (26/26).
   • Mouse over the printer: move UP to add layers, DOWN to remove them.
     The nozzle follows you left/right and the printer tilts toward the pointer.
   • Click / tap the printer (or the ▶ button): it prints the model from the bed up.
   • Pick a model, type your name, or swap the filament colour.
   • Touch: drag left/right across the printer to scrub layers. */
function initPrinter() {
  const svg = $("#printModel");
  if (!svg) return;
  const printer = $("#printer");
  const frame = svg.parentElement;
  const gantry = $("#gantry");
  const nozzle = $(".printer__nozzle");
  const layerNo = $("#layerNo");
  const status = $("#printStatus");
  const temp = $("#nozzleTemp");
  const hero = $("#play") || $(".hero");
  const visual = $(".hero__visual");
  const playBtn = $("#printPlay");
  const nameInput = $("#printName");
  const tilt = $(".enclosure") || svg.parentElement;   // the whole printer body tilts toward the mouse
  const NS = "http://www.w3.org/2000/svg";

  const LAYERS = 52, H = 300, layerH = 4.6, gap = 0.9, base = H - 6;   // 52 fine layers
  const rowY = (i) => base - (i + 1) * (layerH + gap);       // top y of layer i (0 = bottom)
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* Shapes: inside(v, u) where v = -1…1 across, u = 0 (bed) … 1 (top) */
  const SHAPES = {
    vase: (v, u) => Math.abs(v) < (150 + 70 * Math.sin(u * Math.PI * 1.15 + 0.35) - 40 * u) / 300,
    kulhad: (v, u) => {
      if (u < 0.7) return Math.abs(v) < 0.3 + 0.17 * u;                  // the cup
      if (u < 0.76) return Math.abs(v) < 0.45;                           // rim
      if (u > 0.82) {                                                    // steam
        const s = Math.sin(u * 22) * 0.05;
        return [-0.16, 0, 0.16].some((c) => Math.abs(v - c - s) < 0.04);
      }
      return false;
    },
    rocket: (v, u) => {
      const a = Math.abs(v);
      if (u < 0.07) return a < 0.1;                                      // exhaust
      if (u < 0.3 && a < 0.19 + 0.17 * ((0.3 - u) / 0.23)) return true;      // fins
      if (u > 0.5 && u < 0.6 && a < 0.07) return false;                  // window
      if (u < 0.72) return a < 0.19;                                     // body
      return a < 0.19 * Math.pow(1 - (u - 0.72) / 0.28, 0.7);           // nose cone
    },
    heart: (v, u) => {
      const X = v * 1.3, Y = -1.05 + u * 2.3;
      return Math.pow(X * X + Y * Y - 1, 3) - X * X * Y * Y * Y <= 0;
    },
  };

  // "Your name": draw text on a hidden canvas and slice it into layers
  function textShape(text) {
    const c = document.createElement("canvas");
    c.width = 300; c.height = 300;
    const g = c.getContext("2d");
    let size = 170;
    const fam = getComputedStyle(document.body).getPropertyValue("--f-display") || "sans-serif";
    do { g.font = `900 ${size}px ${fam}`; size -= 2; } while (g.measureText(text).width > 280 && size > 30);
    g.textAlign = "center"; g.textBaseline = "alphabetic";
    const m = g.measureText(text);
    const asc = m.actualBoundingBoxAscent || size * 0.72, desc = m.actualBoundingBoxDescent || 0;
    const sy = Math.min(2.2, 130 / (asc + desc));                           // stretch tall: more layers per letter
    g.save();
    g.translate(150, base - 2);
    g.scale(1, sy);
    g.fillText(text, 0, -desc);                                              // letters sit on the bed
    g.restore();
    const data = g.getImageData(0, 0, 300, 300).data;
    return (v, u) => {
      const x = Math.round(150 + v * 150), y = Math.round(rowY(Math.round(u * (LAYERS - 1))) + layerH / 2);
      return data[(y * 300 + x) * 4 + 3] > 110;
    };
  }

  // Build the <g> layers from a shape
  let layers = [];   // [{ g, x0, x1 }]
  function build(shape) {
    svg.innerHTML = "";
    layers = [];
    for (let i = 0; i < LAYERS; i++) {
      const u = i / (LAYERS - 1);
      const g = document.createElementNS(NS, "g");
      let start = null, x0 = 150, x1 = 150, any = false;
      for (let x = 0; x <= 300; x += 1) {
        const inside = x < 300 && shape((x - 150) / 150, u);
        if (inside && start === null) start = x;
        if (!inside && start !== null) {
          if (x - start >= 3) {
            const r = document.createElementNS(NS, "rect");
            r.setAttribute("x", start); r.setAttribute("y", rowY(i));
            r.setAttribute("width", x - start); r.setAttribute("height", layerH);
            r.setAttribute("rx", layerH / 2);
            g.appendChild(r);
            if (!any) x0 = start;
            x1 = x; any = true;
          }
          start = null;
        }
      }
      svg.appendChild(g);
      layers.push({ g, x0, x1 });
    }
    shown = -1;
  }

  let shown = -1;           // layers drawn right now
  let target = LAYERS;      // where we're heading
  let current = LAYERS;     // smoothed float
  let mode = "idle";        // idle | scrub | auto
  let raf = 0, autoStart = 0, lastSpark = 0, celebrated = true;

  // px inside the frame for a point in svg coords
  function toFrame(x, y) {
    const s = svg.getBoundingClientRect(), f = frame.getBoundingClientRect();
    const k = Math.min(s.width / 300, s.height / H);           // svg keeps its aspect ratio
    const ox = (s.width - 300 * k) / 2, oy = (s.height - H * k) / 2;
    return { x: s.left - f.left + ox + x * k, y: s.top - f.top + oy + y * k };
  }
  function gantryTopFor(n) {
    const y = n > 0 ? rowY(n - 1) : base + 6;
    return Math.max(14, toFrame(0, y).y - 34);
  }

  function render() {
    const n = clamp(Math.round(current), 0, LAYERS);
    if (n !== shown) {
      layers.forEach((l, i) => l.g.classList.toggle("on", i < n));
      shown = n;
    }
    gantry.style.top = gantryTopFor(mode === "auto" ? Math.min(LAYERS, n + 1) : n) + "px";
    layerNo.textContent = String(n).padStart(2, "0");
    const done = n === LAYERS;
    printer.classList.toggle("is-done", done && mode !== "scrub");
    printer.classList.toggle("is-printing", mode === "auto");
    status.textContent = done ? "PRINT DONE ✓" : n === 0 ? "BED READY" : "PRINTING…";
    temp.textContent = mode === "auto" ? 218 + Math.round(Math.random() * 4) : 220;
  }

  /* --- auto print: layer by layer, nozzle tracing each layer --- */
  const MS_PER_LAYER = 58;
  function autoFrame(now) {
    const p = Math.max(0, now - autoStart) / MS_PER_LAYER;  // layers printed (float)
    current = Math.min(LAYERS, p);
    const i = Math.min(LAYERS - 1, Math.floor(p));
    const l = layers[i], frac = p - Math.floor(p);
    const dir = i % 2 ? -1 : 1;                              // zig-zag like a real slicer
    const x = dir > 0 ? l.x0 + (l.x1 - l.x0) * frac : l.x1 - (l.x1 - l.x0) * frac;
    const fx = toFrame(x, 0).x - frame.clientWidth / 2;
    nozzle.style.setProperty("--nx", fx.toFixed(1) + "px");
    if (now - lastSpark > 45 && p < LAYERS) { spark(toFrame(x, rowY(i)).x, gantryTopFor(i + 1) + 34); lastSpark = now; }
    render();
    if (p >= LAYERS) { mode = "idle"; current = target = LAYERS; render(); celebrate(); raf = 0; resetPose(); showIdeas(); window.dispatchEvent(new CustomEvent("mmp:done", { detail: { model: modelKey } })); return; }
    raf = requestAnimationFrame(autoFrame);
  }
  function autoPrint() {
    printer.classList.add("played");
    window.dispatchEvent(new CustomEvent("mmp:print", { detail: { model: modelKey } }));
    cancelAnimationFrame(raf);
    mode = "auto"; celebrated = false;
    current = 0; target = LAYERS; shown = -1;
    printer.classList.remove("is-idle");
    tilt.style.removeProperty("--rx"); tilt.style.removeProperty("--ry");
    autoStart = performance.now();
    raf = requestAnimationFrame(autoFrame);
  }

  /* --- scrub: ease toward the pointer --- */
  function easeLoop() {
    current += (target - current) * 0.18;
    if (Math.abs(target - current) < 0.02) current = target;
    render();
    raf = current !== target ? requestAnimationFrame(easeLoop) : 0;
  }
  const kick = () => { if (!raf && mode !== "auto") raf = requestAnimationFrame(easeLoop); };

  /* --- little hot sparks under the nozzle --- */
  function spark(x, y) {
    const s = document.createElement("i");
    s.className = "spark";
    s.style.left = x + "px"; s.style.top = y + "px";
    s.style.setProperty("--dx", (Math.random() * 30 - 15).toFixed(0) + "px");
    frame.appendChild(s);
    setTimeout(() => s.remove(), 600);
  }

  /* --- after printing a name: "make it for real" ideas --- */
  function showIdeas() {
    if (!ideas || modelKey !== "name" || !modelText) return;
    $("#nameIdeasName").textContent = modelText;
    // laptops: the card replaces the generic "get it made" chips next to the printer, so it's on screen
    // phones: it sits under the printer and scrolls into view
    ideasHome ??= ideas.parentElement;
    const side = $(".play__side"), makeit = $(".makeit"), wide = matchMedia("(min-width: 861px)").matches;
    if (side && wide) { side.appendChild(ideas); if (makeit) makeit.hidden = true; }
    else if (ideasHome && ideas.parentElement !== ideasHome) { ideasHome.appendChild(ideas); if (makeit) makeit.hidden = false; }
    ideas.hidden = false;
    ideas.classList.remove("pop"); void ideas.offsetWidth; ideas.classList.add("pop");
    if (!(side && wide)) setTimeout(() => ideas.scrollIntoView({ behavior: "smooth", block: "nearest" }), 250);
  }
  let ideasHome = null;   // where the card lives under the printer (set on first use)
  $("#nameIdeasX")?.addEventListener("click", () => { ideas.hidden = true; const m = $(".makeit"); if (m) m.hidden = false; });
  $$("[data-idea]").forEach((b) => b.addEventListener("click", () => {
    const msg = waFormat("Name gift idea 🎁", [["Name to print", modelText], ["Product", b.dataset.idea]], "What would it cost?");
    window.open(waLink(msg), "_blank", "noopener");
  }));

  /* --- confetti + "Ho gaya!" when a print finishes --- */
  const bubble = $("#printBubble");
  const phrases = ["Ho gaya! ✨", "Ekdum perfect!", "Bas, ready hai!", "Mast print!", "Taiyaar! 🎉"];
  const phrasesEn = ["Done! ✨", "Looking perfect!", "All ready!", "Nice print!", "Ta-da! 🎉"];
  function celebrate() {
    if (celebrated) return;
    celebrated = true;
    const f = frame.getBoundingClientRect();
    for (let k = 0; k < 22; k++) {
      const c = document.createElement("i");
      c.className = "confetti";
      c.style.left = f.width / 2 + "px"; c.style.top = f.height * 0.35 + "px";
      const a = Math.random() * Math.PI * 2, d = 70 + Math.random() * 110;
      c.style.setProperty("--tx", (Math.cos(a) * d).toFixed(0) + "px");
      c.style.setProperty("--ty", (Math.sin(a) * d - 40).toFixed(0) + "px");
      c.style.setProperty("--r", (Math.random() * 720 - 360).toFixed(0) + "deg");
      c.style.background = k % 3 ? "var(--fil)" : k % 2 ? "var(--paper)" : "var(--mint)";
      frame.appendChild(c);
      setTimeout(() => c.remove(), 1100);
    }
    if (bubble) {
      const list = LANG === "en" ? phrasesEn : phrases;
      bubble.textContent = list[Math.floor(Math.random() * list.length)];
      bubble.classList.remove("pop"); void bubble.offsetWidth; bubble.classList.add("pop");
    }
  }

  function resetPose() {
    nozzle.style.removeProperty("--nx");
    tilt.style.removeProperty("--rx"); tilt.style.removeProperty("--ry");
    printer.classList.add("is-idle");
  }

  /* --- pointer handling --- */
  function onMouse(e) {
    if (mode === "auto" || printer.classList.contains("is-target")) return;
    const fb = frame.getBoundingClientRect();
    // tilt toward the pointer from anywhere in the hero
    const hb = hero.getBoundingClientRect();
    const tx = clamp((e.clientX - (fb.left + fb.width / 2)) / hb.width, -0.5, 0.5);
    const ty = clamp((e.clientY - (fb.top + fb.height / 2)) / hb.height, -0.5, 0.5);
    tilt.style.setProperty("--ry", (tx * 16).toFixed(2) + "deg");
    tilt.style.setProperty("--rx", (-ty * 10).toFixed(2) + "deg");
    const fx = clamp((e.clientX - fb.left) / fb.width, 0, 1) - 0.5;
    nozzle.style.setProperty("--nx", (fx * fb.width * 0.62).toFixed(1) + "px");
    printer.classList.remove("is-idle");
    // layers: only while the pointer is over the printer column
    // only while the pointer is over the printer itself (not the shelf or spools below it)
    const over = e.clientX >= fb.left - 10 && e.clientX <= fb.right + 10 && e.clientY >= fb.top - 30 && e.clientY <= fb.bottom + 6;
    if (over) {
      printer.classList.add("played");
      mode = "scrub";
      target = Math.round(clamp((fb.bottom - e.clientY) / (fb.height * 0.85), 0, 1) * LAYERS);
    } else if (mode === "scrub") {
      mode = "idle"; target = LAYERS;
    }
    kick();
  }
  function onTouch(e) {
    if (mode === "auto") return;
    const fb = frame.getBoundingClientRect();
    const fx = clamp((e.clientX - fb.left) / fb.width, 0, 1);
    mode = "scrub";
    target = Math.round(fx * LAYERS);
    nozzle.style.setProperty("--nx", ((fx - 0.5) * fb.width * 0.62).toFixed(1) + "px");
    printer.classList.remove("is-idle");
    kick();
  }

  /* --- controls: a little shelf of models, spools of filament, a name tag --- */
  const modelBtns = $$(".shelf__item");
  let modelKey = "vase", modelText = "";
  const ideas = $("#nameIdeas");
  function setModel(key, text) {
    modelKey = key; modelText = text || "";
    if (key !== "name" && ideas) ideas.hidden = true;
    modelBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.model === key)));
    build(key === "name" ? textShape(text) : SHAPES[key]);
  }
  // mini layered thumbnails, drawn from the same shapes the printer uses
  $$("[data-thumb]").forEach((el) => {
    const shape = SHAPES[el.dataset.thumb];
    let r = "";
    const ROWS = 30, step = 292 / ROWS, h = step * 0.78;
    for (let i = 0; i < ROWS; i++) {
      const u = i / (ROWS - 1); let start = null;
      for (let x = 0; x <= 300; x += 2) {
        const inside = x < 300 && shape((x - 150) / 150, u);
        if (inside && start === null) start = x;
        if (!inside && start !== null) { r += `<rect x="${start}" y="${(296 - (i + 1) * step).toFixed(1)}" width="${x - start}" height="${h.toFixed(1)}" rx="${(h / 2).toFixed(1)}"/>`; start = null; }
      }
    }
    el.innerHTML = `<svg viewBox="0 0 300 300" aria-hidden="true">${r}</svg>`;
  });
  const go = () => (reduce ? (current = LAYERS, render()) : autoPrint());
  const nameForm = $("#nameForm");
  const openName = (open) => {
    nameForm.hidden = !open;
    if (open) { nameInput.focus(); nameInput.select(); }
  };
  function pick(key) {
    if (key === "name") {
      openName(true);
      if (nameInput.value.trim()) { setModel("name", nameInput.value.trim()); go(); }
      return;
    }
    openName(false);
    setModel(key); go();
  }
  let dragged = false;
  modelBtns.forEach((b) => b.addEventListener("click", () => { if (dragged) { dragged = false; return; } pick(b.dataset.model); }));
  nameForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = nameInput.value.trim();
    if (v) { clearTimeout(nameTimer); setModel("name", v); go(); }
  });
  $("#nameClose")?.addEventListener("click", () => openName(false));
  nameInput?.addEventListener("keydown", (e) => { if (e.key === "Escape") openName(false); });
  let nameTimer = 0;
  nameInput?.addEventListener("input", () => {
    clearTimeout(nameTimer);
    const t = nameInput.value.trim();
    if (!t) return;
    nameTimer = setTimeout(() => { setModel("name", t); go(); }, 600);
  });

  // spools: load a new filament colour
  $$(".spool").forEach((b) => b.addEventListener("click", () => {
    printer.style.setProperty("--fil", b.dataset.fil);
    $$(".spool").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
    b.classList.remove("roll"); void b.offsetWidth; b.classList.add("roll");
  }));

  // drag a model from the shelf onto the printer (mouse / pen)
  modelBtns.forEach((b) => b.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch" || e.button !== 0) return;
    const sx = e.clientX, sy = e.clientY;
    let ghost = null;
    const move = (ev) => {
      if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) {
        ghost = document.createElement("div");
        ghost.className = "shelf__ghost";
        const th = b.querySelector(".shelf__thumb");
        ghost.innerHTML = th ? th.innerHTML : `<span class="hand">${b.textContent.trim()}</span>`;
        document.body.appendChild(ghost);
        printer.classList.add("is-target");
      }
      if (!ghost) return;
      ghost.style.transform = `translate(${ev.clientX - 30}px, ${ev.clientY - 30}px) rotate(${Math.max(-20, Math.min(20, (ev.clientX - sx) / 10))}deg)`;
      const f = frame.getBoundingClientRect();
      printer.classList.toggle("is-over", ev.clientX > f.left && ev.clientX < f.right && ev.clientY > f.top && ev.clientY < f.bottom);
    };
    const up = () => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", up);
      if (!ghost) return;
      dragged = true;
      const hit = printer.classList.contains("is-over");
      printer.classList.remove("is-target", "is-over");
      ghost.remove();
      if (hit) { dragged = false; pick(b.dataset.model); }
      setTimeout(() => { dragged = false; }, 0);
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  }));

  window.mmpPrinter = {
    print: () => autoPrint(),
    printName: () => $('.shelf__item[data-model="name"]')?.click(),
    played: () => printer.classList.contains("played"),
    el: printer,
  };
  window.addEventListener("mmp:lang", () => { if (ideas && !ideas.hidden) $("#nameIdeasName").textContent = modelText; });
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  setModel("vase");
  current = LAYERS;
  render();
  if (reduce) { printer.classList.remove("is-idle"); return; }

  playBtn?.addEventListener("click", autoPrint);

  /* --- show people the printer is a toy: a ghost hand scrubs the layers until they try it --- */
  const hand = $(".demo-hand");
  let demoTimer = 0;
  function demo() {
    if (!hand || printer.classList.contains("played") || mode !== "idle" || document.hidden) return schedule();
    const fb = frame.getBoundingClientRect();
    if (fb.bottom < 0 || fb.top > innerHeight) return schedule();              // only when it's on screen
    printer.classList.add("demo");
    const t0 = performance.now(), D = 3000;
    const step = (now) => {
      const k = (now - t0) / D;
      if (k >= 1 || printer.classList.contains("played")) {
        printer.classList.remove("demo");
        if (!printer.classList.contains("played")) { mode = "idle"; target = LAYERS; kick(); }
        return schedule();
      }
      const y = k < 0.45 ? k / 0.45 : 1 - (k - 0.45) / 0.55;                  // 0 = top, 1 = bottom
      hand.style.setProperty("--hy", (14 + y * 62).toFixed(1) + "%");
      hand.style.setProperty("--hx", (50 + Math.sin(k * Math.PI * 2) * 14).toFixed(1) + "%");
      mode = "scrub";
      target = Math.round((1 - y) * LAYERS);
      kick();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function schedule(ms = 9000) { clearTimeout(demoTimer); if (!printer.classList.contains("played")) demoTimer = setTimeout(demo, ms); }
  schedule(1800);
  window.addEventListener("mmp:theme", autoPrint);   // new colours → fresh print
  let lastType = "mouse";
  frame.addEventListener("click", () => { if (lastType !== "touch") autoPrint(); });
  hero.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse" || e.pointerType === "pen") onMouse(e);
  });
  hero.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "touch" || mode === "auto") return;
    mode = "idle"; target = LAYERS; resetPose(); kick();
  });
  let dragMoved = false;
  frame.addEventListener("pointerdown", (e) => { lastType = e.pointerType; if (e.pointerType === "touch") dragMoved = false; });
  frame.addEventListener("pointermove", (e) => { if (e.pointerType === "touch" && e.buttons) { dragMoved = true; onTouch(e); } });
  frame.addEventListener("pointerup", (e) => {
    if (e.pointerType !== "touch") return;
    if (!dragMoved) { autoPrint(); return; }
    setTimeout(() => { if (mode === "scrub") { mode = "idle"; target = LAYERS; resetPose(); kick(); } }, 1200);
  });
  window.addEventListener("resize", () => render());
}

/* ---------- STL parsing (binary + ASCII) ---------- */
function parseSTL(buffer) {
  const dv = new DataView(buffer);
  let tris = [];
  const isBinary =
    buffer.byteLength >= 84 && 84 + dv.getUint32(80, true) * 50 === buffer.byteLength;

  if (isBinary) {
    const n = dv.getUint32(80, true);
    tris = new Float32Array(n * 9);
    let o = 84;
    for (let t = 0; t < n; t++) {
      o += 12; // skip normal
      for (let k = 0; k < 9; k++) { tris[t * 9 + k] = dv.getFloat32(o, true); o += 4; }
      o += 2; // attribute bytes
    }
  } else {
    const text = new TextDecoder().decode(buffer);
    const re = /vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g;
    const v = [];
    let m;
    while ((m = re.exec(text))) v.push(+m[1], +m[2], +m[3]);
    if (v.length < 9) throw new Error("No triangles found");
    tris = new Float32Array(v.slice(0, Math.floor(v.length / 9) * 9));
  }

  let vol = 0;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let t = 0; t < tris.length; t += 9) {
    const ax = tris[t], ay = tris[t + 1], az = tris[t + 2];
    const bx = tris[t + 3], by = tris[t + 4], bz = tris[t + 5];
    const cx = tris[t + 6], cy = tris[t + 7], cz = tris[t + 8];
    // signed volume of tetrahedron (origin, a, b, c)
    vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
    for (let k = 0; k < 9; k++) {
      const a = k % 3, val = tris[t + k];
      if (val < min[a]) min[a] = val;
      if (val > max[a]) max[a] = val;
    }
  }
  return {
    volumeCm3: Math.abs(vol) / 1000, // STL units are mm
    size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
    triangles: tris.length / 9,
  };
}

/* ---------- Instant quote ---------- */
/* ---------- Visitor stats (Cloudflare Web Analytics, live site only) ---------- */
function initAnalytics() {
  const a = CONFIG.analytics || {};
  if (!a.cloudflareToken || !(a.liveHosts || []).includes(location.hostname)) return;
  const s = document.createElement("script");
  s.defer = true;
  s.src = "https://static.cloudflareinsights.com/beacon.min.js";
  s.setAttribute("data-cf-beacon", JSON.stringify({ token: a.cloudflareToken }));
  document.head.appendChild(s);
}

/* =========================================================
   Website forms: saved to our Google Sheet (+ files to Drive)
   in the background, with a little notification card.
   ========================================================= */
const PAGE_START = Date.now();
const formsOn = () => !!CONFIG.forms?.endpoint;

/* ---------- Notification cards (bottom-left) ---------- */
function toast({ icon = "", title = "", text = "", kind = "info", progress = false, actions = [], timeout = 0 } = {}) {
  let box = $(".toasts");
  if (!box) { box = document.createElement("div"); box.className = "toasts"; document.body.appendChild(box); }
  const el = document.createElement("div");
  el.className = "toast";
  el.innerHTML = `<span class="toast__icon" aria-hidden="true"></span><div class="toast__body"><b class="toast__title"></b><p class="toast__text"></p>
    <div class="toast__bar" hidden><i></i></div><div class="toast__actions"></div></div><button type="button" class="toast__x" aria-label="Close">×</button>`;
  let timer;
  const api = {
    el,
    update(o) {
      if (o.kind) { el.className = "toast toast--" + o.kind + (el.classList.contains("show") ? " show" : ""); el.setAttribute("role", o.kind === "error" ? "alert" : "status"); }
      if (o.icon != null) $(".toast__icon", el).textContent = o.icon;
      if (o.title != null) $(".toast__title", el).textContent = o.title;
      if (o.text != null) $(".toast__text", el).textContent = o.text;
      if (o.progress != null) {
        const bar = $(".toast__bar", el);
        bar.hidden = o.progress === false;
        if (typeof o.progress === "number") $("i", bar).style.width = Math.round(o.progress * 100) + "%";
      }
      if (o.actions) {
        const row = $(".toast__actions", el); row.innerHTML = "";
        o.actions.forEach((a) => {
          const b = document.createElement(a.href ? "a" : "button");
          b.className = "toast__btn" + (a.primary ? " toast__btn--main" : "");
          b.textContent = a.label;
          if (a.href) { b.href = a.href; if (a.newTab !== false) { b.target = "_blank"; b.rel = "noopener"; } } else b.type = "button";
          b.addEventListener("click", () => { a.onClick?.(); if (a.close !== false) api.close(); });
          row.appendChild(b);
        });
      }
      clearTimeout(timer);
      if (o.timeout) timer = setTimeout(() => api.close(), o.timeout);
      return api;
    },
    close() { clearTimeout(timer); el.classList.remove("show"); setTimeout(() => el.remove(), 350); },
  };
  $(".toast__x", el).addEventListener("click", () => api.close());
  box.appendChild(el);
  api.update({ icon, title, text, kind, progress, actions, timeout });
  requestAnimationFrame(() => el.classList.add("show"));
  return api;
}

/* ---------- Is the file what it claims to be? (checked again on the server) ---------- */
const FILE_RULES = {
  stl: ["stl"],
  photo: ["jpg", "jpeg", "png", "webp", "heic"],
  resume: ["pdf", "doc", "docx", "jpg", "jpeg", "png"],
};
async function looksGenuine(file, ext) {
  const head = new Uint8Array(await file.slice(0, 2048).arrayBuffer());
  const asc = (a, n) => String.fromCharCode(...head.slice(a, a + n));
  switch (ext) {
    case "stl": {
      if (/^\s*solid/i.test(asc(0, 80)) && /facet|endsolid/i.test(asc(0, 2048))) return true;
      if (file.size < 134) return false;
      const tris = new DataView(head.buffer).getUint32(80, true);
      return tris > 0 && 84 + tris * 50 === file.size;
    }
    case "jpg": case "jpeg": return head[0] === 0xFF && head[1] === 0xD8 && head[2] === 0xFF;
    case "png": return head[0] === 0x89 && asc(1, 3) === "PNG";
    case "webp": return asc(0, 4) === "RIFF" && asc(8, 4) === "WEBP";
    case "heic": return asc(4, 4) === "ftyp";
    case "pdf": return asc(0, 5) === "%PDF-";
    case "docx": return head[0] === 0x50 && head[1] === 0x4B && head[2] === 0x03 && head[3] === 0x04;
    case "doc": return head[0] === 0xD0 && head[1] === 0xCF && head[2] === 0x11 && head[3] === 0xE0;
  }
  return false;
}
// returns an error message, or "" when the file is fine
async function checkFile(file, kind) {
  if (!file) return "";
  const ext = file.name.toLowerCase().split(".").pop();
  if (!FILE_RULES[kind].includes(ext)) return T(`.${ext} file nahi chalegi. Ye bhejo: ${FILE_RULES[kind].join(", ")}`, `.${ext} files aren't accepted. Use: ${FILE_RULES[kind].join(", ")}`);
  if (kind !== "stl" && file.size > CONFIG.forms.maxMb[kind] * 1048576) return T(`File ${CONFIG.forms.maxMb[kind]} MB se badi hai.`, `File is bigger than ${CONFIG.forms.maxMb[kind]} MB.`);
  if (!(await looksGenuine(file, ext))) return T("Ye file khul nahi rahi ya asli nahi lag rahi. Doosri try karo.", "This file looks damaged or isn't really that type. Try another one.");
  return "";
}

// Big phone photos are shrunk before sending (faster upload, less Drive space)
async function shrinkPhoto(file) {
  if (!/\.(jpe?g|png|webp)$/i.test(file.name) || file.size < 1.2 * 1048576 || !window.createImageBitmap) return file;
  try {
    const img = await createImageBitmap(file), k = Math.min(1, 2000 / Math.max(img.width, img.height));
    const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }) : file;
  } catch (e) { return file; }
}

const toBase64 = (file) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(",")[1] || "");
  r.onerror = () => rej(r.error);
  r.readAsDataURL(file);
});

/* ---------- Sending, in the background ---------- */
let sending = 0;
addEventListener("beforeunload", (e) => { if (sending) { e.preventDefault(); e.returnValue = ""; } });

const OUTBOX = "mmp-outbox";
const outbox = {
  read() { try { return JSON.parse(localStorage.getItem(OUTBOX) || "[]"); } catch (e) { return []; } },
  write(list) { try { list.length ? localStorage.setItem(OUTBOX, JSON.stringify(list.slice(-5))) : localStorage.removeItem(OUTBOX); } catch (e) {} },
};

async function postEntry(payload) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 120000);
  try {
    // text/plain keeps it a "simple" request, so Google Apps Script answers without a CORS preflight
    const r = await fetch(CONFIG.forms.endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(payload), signal: ctrl.signal });
    return await r.json();
  } finally { clearTimeout(t); }
}

/* Where a visitor came from (first page of the visit): Google, Instagram, a WhatsApp share… kept for this tab only.
   It goes into the order's "Submitted from", so the app can show which marketing brings orders. */
const VIA_NAMES = [[/google\./, "Google"], [/bing\./, "Bing"], [/instagram\./, "Instagram"], [/facebook\.|fb\./, "Facebook"], [/whatsapp\.|wa\.me/, "WhatsApp"],
  [/linkedin\.|lnkd\.in/, "LinkedIn"], [/youtube\.|youtu\.be/, "YouTube"], [/^t\.co$|twitter\.|x\.com/, "X"]];
(function rememberVia() {
  try {
    if (sessionStorage.getItem("mmp-via") != null) return;
    const q = new URLSearchParams(location.search), utm = (q.get("utm_source") || q.get("ref") || "").trim().slice(0, 30);
    let via = utm;
    if (!via && document.referrer) {
      const host = new URL(document.referrer).hostname.replace(/^www\./, "");
      if (host && host !== location.hostname) via = (VIA_NAMES.find(([re]) => re.test(host)) || [null, host])[1];
    }
    sessionStorage.setItem("mmp-via", via);
  } catch (e) {}
})();
function entrySource(form) {
  let via = "";
  try { via = sessionStorage.getItem("mmp-via") || ""; } catch (e) {}
  const heard = form === "quote" ? ($("#oHeard")?.value || "") : "";
  return [location.hostname || "local file", via && "via " + via, heard && "said " + heard].filter(Boolean).join(" · ").slice(0, 80);
}

/**
 * Save a form entry. Shows a card that tracks the upload, so people can keep browsing.
 *   form:   "quote" | "contact" | "careers"
 *   fields: plain values for the sheet
 *   files:  [File]
 *   wa:     WhatsApp message used as a fallback (and offered after sending)
 *   done:   wording for the success card
 */
async function sendEntry({ form, fields, files = [], wa, label, done, website = "", chat = true, doneTitle = null, track = false }) {
  if (!formsOn()) { window.open(waLink(wa), "_blank", "noopener"); return { whatsapp: true }; }
  const bytes = files.reduce((n, f) => n + f.size, 0);
  const size = bytes < 1048576 ? Math.max(1, Math.round(bytes / 1024)) + " KB" : (bytes / 1048576).toFixed(1) + " MB";
  const card = toast({ icon: "📤", title: label, text: files.length ? T(`File bhej rahe hain (${size})… aap browse karte raho.`, `Uploading ${size}… feel free to keep browsing.`) : T("Bhej rahe hain…", "Sending…"), progress: 0.04 });
  // the upload can't report real progress here, so we ease towards 95% based on size (~0.4 MB/s on mobile data)
  const expect = Math.max(1500, bytes / 420), t0 = Date.now();
  const tick = setInterval(() => card.update({ progress: 0.95 * (1 - Math.exp(-(Date.now() - t0) / expect * 2.2)) }), 200);
  sending++;
  const payload = { form, fields, website, elapsed: Date.now() - PAGE_START, source: entrySource(form), base: location.href.split(/[?#]/)[0].replace(/[^/]*$/, ""), lang: LANG, files: [], big: [] };
  try {
    for (const f of files) {
      if (f.size > CONFIG.forms.directMb * 1048576) {   // big: straight to Drive, with real progress
        clearInterval(tick);
        payload.big.push(await uploadBig(f, website, (p) => card.update({ progress: 0.05 + 0.85 * p })));
      } else payload.files.push({ name: f.name, data: await toBase64(f) });
    }
    const res = await postEntry(payload);
    clearInterval(tick);
    if (res && res.ok) {
      const ref = res.ref || "";
      card.update({ kind: "ok", icon: "✅", title: doneTitle ? doneTitle(ref, res) : T("Pahunch gaya! 🎉", "Got it! 🎉") + (ref ? ` · ${ref}` : ""), text: done(ref, res), progress: false, timeout: 14000,
        actions: [...(track && ref ? [{ label: T("Order track karo", "Track this order"), href: "track.html?ref=" + encodeURIComponent(ref), newTab: false }] : []), ...(chat ? [{ label: T("WhatsApp pe bhi bolo", "Also message us on WhatsApp"), href: waLink(wa + (ref ? `\n\nRef: ${ref}` : "")) }] : []), { label: T("Theek hai", "Done"), primary: true }] });
      window.mmpGuide?.cheer?.();
      return { ok: true, ref, res };
    }
    card.update({ kind: "error", icon: "⚠️", title: T("Nahi gaya", "Not sent"), text: (res && res.message) || T("Kuch gadbad hui.", "Something went wrong."), progress: false,
      actions: [{ label: T("WhatsApp pe bhejo", "Send on WhatsApp"), href: waLink(wa), primary: true }] });
    return { ok: false, res };
  } catch (err) {
    clearInterval(tick);
    if (!files.length) outbox.write([...outbox.read(), payload]);   // text-only: we'll retry by ourselves next time
    card.update({ kind: "error", icon: "📶", title: T("Network gaya", "Connection dropped"), progress: false,
      text: files.length ? T("Upload poora nahi hua. Dobara try karo ya WhatsApp pe file bhejo.", "The upload didn't finish. Try again or send the file on WhatsApp.")
        : T("Hum agli baar khud bhej denge. Ya abhi WhatsApp pe bhejo.", "We'll send it automatically next time you visit. Or send it on WhatsApp now."),
      actions: [{ label: T("Phir se try", "Try again"), onClick: () => sendEntry({ form, fields, files, wa, label, done, website, chat, doneTitle }) }, { label: "WhatsApp", href: waLink(wa), primary: true }] });
    return { ok: false, err };
  } finally { sending--; }
}

// A big file (over 20 MB): the backend opens an upload just for this file on our Drive, and the browser sends it there directly
async function uploadBig(file, website, onProgress) {
  const s = await postEntry({ form: "bigupload", name: file.name, size: file.size, origin: location.origin, website });
  if (!s || !s.ok || !s.url) throw new Error((s && s.message) || "upload");
  const id = await new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", s.url);
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => { try { const r = JSON.parse(x.responseText); r.id ? resolve(r.id) : reject(new Error("upload")); } catch (e) { reject(e); } };
    x.onerror = () => reject(new Error("network"));
    x.send(file);
  });
  return { id, name: file.name };
}

// Anything that failed earlier without files is quietly sent again
async function flushOutbox() {
  if (!formsOn()) return;
  const list = outbox.read();
  if (!list.length) return;
  const left = [];
  for (const p of list) { try { const r = await postEntry(p); if (!r || !r.ok) left.push(p); } catch (e) { left.push(p); } }
  outbox.write(left);
  if (left.length < list.length) toast({ kind: "ok", icon: "✅", title: T("Purana message bhej diya", "Earlier message sent"), text: T("Jo pichhli baar nahi gaya tha, ab pahunch gaya.", "The message that didn't go through last time has now reached us."), timeout: 8000 });
}

// Shared bits for every form: a hidden field bots fill in, and phone checking
const honeypot = (form) => $('input[name="website"]', form)?.value || "";
const phoneOk = (v) => { const d = String(v).replace(/\D/g, ""); return /^(91)?[6-9]\d{9}$/.test(d) || (/^\d{11,15}$/.test(d) && !/^91/.test(d)); };
function setHint(el, text, bad) { if (!el) return; el.textContent = text; el.classList.toggle("is-bad", !!bad); }
function busy(btn, on, text) {
  if (!btn) return;
  if (on) { btn.dataset.label = btn.textContent; btn.textContent = text; btn.disabled = true; }
  else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; }
}


function initQuote() {
  const drop = $("#drop"), file = $("#stlFile"), info = $("#fileInfo");
  if (!drop || !file) return;
  const grams = $("#manualGrams"), material = $("#material"), qty = $("#qty");
  const infill = $("#infill"), infillVal = $("#infillVal");
  const out = {
    price: $("#price"), note: $("#priceNote"), weight: $("#statWeight"),
    time: $("#statTime"), size: $("#statSize"), vol: $("#statVol"), wa: $("#quoteWa"),
  };
  out.wa.target = "_blank"; out.wa.rel = "noopener";
  let model = null; // parsed STL
  let fileName = "";
  let stlFile = null;   // the real file, uploaded only when they press Send
  let quoteMsg = "", quoteFields = {};
  const cheer = $("#cheer");
  const quoteSec = $("#quote");
  let scrollAfter = false;   // jump to the quote after a file is picked from elsewhere on the page
  const showQuote = () => {
    const r = quoteSec.getBoundingClientRect();
    if (r.top > innerHeight * 0.4 || r.bottom < 200) $("#quoteForm").scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const color = () => $('input[name="color"]:checked').value;

  function calc() {
    infillVal.textContent = infill.value + "%";
    $("#colorVal").textContent = color();
    const m = mat(material.value);
    const q = Math.max(1, parseInt(qty.value, 10) || 1);
    let weight = 0;

    if (model) {
      // Walls and top/bottom are solid; the inside follows infill %.
      const fill = 0.25 + 0.75 * (infill.value / 100);
      weight = model.volumeCm3 * (m.density || 1.24) * fill;
      out.size.textContent = model.size.map((d) => d.toFixed(0)).join(" × ") + " mm";
      out.vol.textContent = model.volumeCm3.toFixed(1) + " cm³";
    } else {
      weight = parseFloat(grams.value) || 0;
      out.size.textContent = "—";
      out.vol.textContent = "—";
    }

    if (weight <= 0) {
      out.price.textContent = "₹ —";
      out.note.textContent = "Upload a file or enter a weight to see your estimate.";
      out.weight.textContent = out.time.textContent = "—";
      out.wa.href = waLink("Quote request 🧾|Hi! I'd like a 3D print. I'll share the details here.");
      quoteMsg = waFormat("Quote request 🧾", [["Material", material.value], ["Colour", color()], ["Quantity", q]]);
      quoteFields = { material: material.value, infill: infill.value + "%", colour: color(), quantity: q, weight: "", size: "", estimate: "", file: fileName };
      cheer?.classList.remove("show");
      return;
    }

    const r = quotePrice(material.value, weight, q);
    const actual = weight;   // what the model itself needs: saved with the order, so the app can plan the print
    weight = r.billed;       // what we show and charge for: includes filament used by supports, purge and brim
    const hours = r.hours;

    out.price.textContent = priceText(r);
    let note = `${q} × ${material.value}, ${infill.value}% infill · incl. supports`;
    if (r.min) note += ` · minimum order ${inr(CONFIG.pricing.minPrice)}`;
    if (model && Math.max(...model.size) > CONFIG.maxSizeMm)
      note += " · larger than our print area, we'll print it in parts";
    out.note.textContent = note;
    out.weight.textContent = `${weight.toFixed(0)} g${q > 1 ? " each" : ""}`;
    out.time.textContent = hours < 1 ? `~${Math.max(10, Math.round(hours * 60))} min` : `~${hours.toFixed(1)} hrs`;

    const msg = waFormat("Quote request 🧾", [
      ["File", fileName || null],
      ["Approx weight", fileName ? null : `${actual.toFixed(0)} g`],
      ["Size", model ? out.size.textContent : null],
      ["Material", material.value],
      ["Infill", `${infill.value}%`],
      ["Colour", color()],
      ["Quantity", q],
      ["Website estimate", out.price.textContent],
    ], fileName ? "📎 I'll attach the STL file in this chat." : null);
    quoteMsg = msg;
    quoteFields = { material: material.value, infill: infill.value + "%", colour: color(), quantity: q, weight: `${actual.toFixed(0)} g${q > 1 ? " each" : ""}`,
      size: model ? out.size.textContent : "", estimate: out.price.textContent, file: fileName };
    out.wa.href = waLink(msg);
    out.wa.target = "_blank";
    out.wa.rel = "noopener";
    out.wa.classList.remove("is-disabled");
    if (cheer && !cheer.classList.contains("show")) { cheer.classList.add("show"); }
  }

  // a photo instead of an STL: it goes with the request below, and we price it by hand
  async function loadPhoto(f) {
    const err = await checkFile(f, "photo");
    if (err) { showFileMsg(err, true); return; }
    const op = $("#oPhoto");
    if (op) { const dt = new DataTransfer(); dt.items.add(f); op.files = dt.files; op.dispatchEvent(new Event("change", { bubbles: true })); }
    model = null; fileName = ""; stlFile = null; file.value = "";
    drop.classList.add("has-file");
    showFileMsg(`📷 ${f.name} added · ${T("Neeche naam aur number daal ke bhejo, hum photo dekh ke price batayenge.", "Add your name and number below and send. We'll check the photo and WhatsApp you a price.")}`);
    calc();
    $("#orderForm")?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => $("#oName")?.focus({ preventScroll: true }), 600);
  }

  async function loadFile(f) {
    if (!f) return;
    if (/^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name)) { loadPhoto(f); return; }
    if (!/\.stl$/i.test(f.name)) { showFileMsg("Please choose an .stl file or a photo", true); return; }
    const mb = f.size / 1048576;
    if (mb > CONFIG.maxFileMb) { showFileMsg(`File is over ${CONFIG.maxFileMb} MB. Send it on WhatsApp instead.`, true); return; }
    showFileMsg(mb > 50 ? `Reading ${f.name} (${Math.round(mb)} MB)… ${T("Badi file hai, thoda time lagega ☕", "Big file, this may take a moment ☕")}` : "Reading " + f.name + "…");
    await new Promise((r) => setTimeout(r, 40));   // let the message show before the heavy work
    try {
      model = parseSTL(await f.arrayBuffer());
      fileName = f.name; stlFile = f;
      grams.value = "";
      drop.classList.add("has-file");
      showFileMsg(`✓ ${f.name} · ${model.triangles.toLocaleString("en-IN")} triangles`);
      if (window.mmpViewer) {
        const v = document.createElement("button");
        v.type = "button"; v.className = "pdp__3d pdp__3d--inline"; v.textContent = "🧊 " + T("3D mein dekho", "View in 3D");
        v.addEventListener("click", async (e) => { e.stopPropagation(); mmpViewer.open({ buffer: await f.arrayBuffer(), title: f.name }); });
        info.append(" ", v);
      }
    } catch (e) {
      model = null; fileName = ""; stlFile = null;
      drop.classList.remove("has-file");
      showFileMsg("Couldn't read this STL. Send it on WhatsApp and we'll check it.", true);
    }
    calc();
    if (scrollAfter) { scrollAfter = false; showQuote(); }
  }

  function showFileMsg(text, isError = false) {
    info.hidden = false;
    info.textContent = text;
    info.style.color = isError ? "#c73f0c" : "";
  }

  drop.addEventListener("click", (e) => { if (e.target.tagName !== "LABEL") file.click(); });
  file.addEventListener("change", () => loadFile(file.files[0]));
  ["dragenter", "dragover"].forEach((ev) =>
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach((ev) =>
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("is-over"); }));

  // Hero button opens the file picker straight away
  $("#heroUpload")?.addEventListener("click", () => { scrollAfter = true; file.click(); });

  // Drop an STL anywhere on the page
  const overlay = $("#dropAll");
  let depth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  addEventListener("dragenter", (e) => { if (!hasFiles(e)) return; depth++; overlay.classList.add("show"); });
  addEventListener("dragleave", () => { depth = Math.max(0, depth - 1); if (!depth) overlay.classList.remove("show"); });
  addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
  addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); depth = 0; overlay.classList.remove("show");
    scrollAfter = !drop.contains(e.target);
    loadFile(e.dataTransfer.files[0]);
  });

  // Sample model so people can try the calculator without a file
  $("#sampleBtn")?.addEventListener("click", () => {
    model = { volumeCm3: 160, size: [80, 64, 92], triangles: 2316 };
    fileName = "sample-phone-stand.stl"; stlFile = null;
    grams.value = ""; file.value = "";
    drop.classList.add("has-file");
    showFileMsg("✓ sample-phone-stand.stl (sample) · 80 × 64 × 92 mm");
    calc();
  });

  grams.addEventListener("input", () => {
    if (grams.value) { // typing a weight replaces the file
      model = null; fileName = ""; stlFile = null; file.value = "";
      drop.classList.remove("has-file"); info.hidden = true;
    }
    calc();
  });
  [material, qty, infill].forEach((el) => el.addEventListener("input", calc));
  document.addEventListener("mmp:pricing", () => { renderPricing(); calc(); });
  $$('input[name="color"]').forEach((el) => el.addEventListener("change", calc));
  $("#quoteForm").addEventListener("submit", (e) => e.preventDefault());
  calc();

  /* ---- Send request: saved to our sheet, STL + photo uploaded in the background ---- */
  const order = $("#orderForm");
  if (!order) return;
  const oName = $("#oName"), oPhone = $("#oPhone"), oPhoto = $("#oPhoto"), oPhotoName = $("#oPhotoName"), oHint = $("#orderHint"), oSend = $("#orderSend");
  if (!formsOn()) { oSend.textContent = T("WhatsApp pe bhejo", "Send on WhatsApp"); }
  oPhoto.addEventListener("change", async () => {
    const f = oPhoto.files[0], err = await checkFile(f, "photo");
    if (err) { oPhoto.value = ""; setHint(oPhotoName, err, true); oPhotoName.classList.remove("on"); return; }
    setHint(oPhotoName, f ? `📎 ${f.name}` : "Broken part, idea or reference · up to 100 MB");
    oPhotoName.classList.toggle("on", !!f);
  });
  order.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = oName.value.trim(), phone = oPhone.value.trim(), notes = $("#oNotes").value.trim(), photo = oPhoto.files[0];
    if (name.length < 2) { setHint(oHint, T("Apna naam likho 🙂", "Please add your name 🙂"), true); oName.focus(); return; }
    if (!phoneOk(phone)) { setHint(oHint, T("10 digit ka mobile number daalo.", "Please add a valid 10-digit mobile number."), true); oPhone.focus(); return; }
    if (!fileName && !parseFloat(grams.value) && !photo && !notes) { setHint(oHint, T("Pehle file, weight ya photo daalo.", "Add a file, a weight or a photo first."), true); return; }
    setHint(oHint, "");
    const files = [];
    let note = notes;
    if (stlFile) {
      const err = await checkFile(stlFile, "stl");
      if (err) { setHint(oHint, err, true); return; }
      if (stlFile.size <= CONFIG.forms.maxMb.stl * 1048576) files.push(stlFile);
      else note = `[STL ${fileName} is ${Math.round(stlFile.size / 1048576)} MB, too big to upload; will share on WhatsApp/Drive]\n` + note;
    }
    if (photo) files.push(await shrinkPhoto(photo));
    const big = stlFile && !files.includes(stlFile);
    busy(oSend, true, T("Bhej rahe hain…", "Sending…"));
    const res = await sendEntry({
      form: "quote", website: honeypot(order), label: T("Quote request", "Quote request"),
      fields: { name, phone, ...quoteFields, notes: note },
      files,
      wa: waFormat("Quote request 🧾", [["Name", name], ...quoteMsg.split("\n").slice(2).filter((l) => /^\*/.test(l)).map((l) => [null, l]), ["Notes", notes || null]]),
      track: true,
      done: () => big ? T("File badi hai, WhatsApp ya Drive link se bhej do. Baaki details mil gayi!", "Your file is too big to upload, so please send it on WhatsApp or as a Drive link. We've got the rest!")
        : T("Hum file check karke WhatsApp pe final price bhejenge, aam taur pe kuch ghanton mein.", "We'll check your file and WhatsApp you the final price, usually within a few hours."),
    });
    busy(oSend, false);
    if (res.ok) setHint(oHint, T("Bhej diya ✓ Kuch aur bhejna ho to dobara bhej sakte ho.", "Sent ✓ You can send another one any time."));
  });
}

/* ---------- Floating "Instant price" pill: shows once the first screen is passed, hides near the calculator ---------- */
function initPriceFloat() {
  const pill = $("#priceFloat");
  if (!pill) return;
  const top = $("#play") || $(".hero") || $("main > section"), quoteSec = $("#quote");
  const toggle = () => {
    const past = top ? top.getBoundingClientRect().bottom < 0 : scrollY > 400;
    let nearQuote = false;
    if (quoteSec) { const q = quoteSec.getBoundingClientRect(); nearQuote = q.top < innerHeight && q.bottom > 0; }
    const foot = $(".footer"), atFooter = foot ? foot.getBoundingClientRect().top < innerHeight - 40 : false;   // don't cover the footer
    pill.classList.toggle("show", past && !nearQuote && !atFooter);
  };
  addEventListener("scroll", toggle, { passive: true }); toggle();
}

/* ---------- Contact form: saved to our sheet (or WhatsApp if forms aren't set up) ---------- */
function initContact() {
  const form = $("#contactForm");
  const hint = $("#contactHint");
  if (!form) return;
  const btn = $('button[type="submit"]', form);
  if (formsOn()) { btn.textContent = T("Message bhejo 📤", "Send message 📤"); setHint(hint, ""); }
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("#cName").value.trim();
    const phone = $("#cPhone").value.trim();
    if (name.length < 2) { setHint(hint, T("Apna naam likho 🙂", "Please add your name 🙂"), true); $("#cName").focus(); return; }
    if (!phoneOk(phone)) { setHint(hint, T("10 digit ka mobile number daalo.", "Please add a valid 10-digit mobile number."), true); $("#cPhone").focus(); return; }
    const fields = { name, phone, service: $("#cService").value, message: $("#cMsg").value.trim() };
    const wa = waFormat("New enquiry 👋", [["Name", name], ["Phone", phone], ["Service", fields.service], ["Details", fields.message || null]]);
    busy(btn, true, T("Bhej rahe hain…", "Sending…"));
    const res = await sendEntry({ form: "contact", fields, wa, website: honeypot(form), label: T("Message", "Message"),
      done: () => T("Hum WhatsApp pe jaldi reply karenge 🙌", "We'll reply on WhatsApp soon 🙌") });
    busy(btn, false);
    if (res.whatsapp) setHint(hint, hasRealNumber() ? "WhatsApp opened. Just press send." : "WhatsApp number not set yet.");
    else if (res.ok) { setHint(hint, T("Bhej diya ✓", "Sent ✓")); $("#cMsg").value = ""; }
  });
}

/* ---------- Bulk & corporate orders (pricing page): goes to the same inbox as messages, marked as a bulk order ---------- */
function initBulk() {
  const form = $("#bulkForm"), hint = $("#bulkHint");
  if (!form) return;
  const btn = $('button[type="submit"]', form);
  const d = $("#bDate"); if (d) { const t = new Date(Date.now() + 10 * 864e5); d.min = t.toISOString().slice(0, 10); }
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("#bName").value.trim(), phone = $("#bPhone").value.trim(), qty = $("#bQty").value.trim();
    if (name.length < 2) { setHint(hint, T("Apna naam likho 🙂", "Please add your name 🙂"), true); $("#bName").focus(); return; }
    if (!phoneOk(phone)) { setHint(hint, T("10 digit ka mobile number daalo.", "Please add a valid 10-digit mobile number."), true); $("#bPhone").focus(); return; }
    if (!(+qty >= bulkMin())) { hint.dataset.said = "1"; setHint(hint, T(`Kitne pieces chahiye? (${bulkMin()} ya zyada)`, `How many pieces? (${bulkMin()} or more)`), true); $("#bQty").focus(); return; }
    const org = $("#bOrg").value.trim(), kind = $("#bKind").value, by = $("#bDate").value, more = $("#bMsg").value.trim();
    const message = [`Pieces: ${qty}`, org && `For: ${org}`, by && `Needed by: ${by}`, more].filter(Boolean).join("\n");
    const fields = { name, phone, service: `Bulk order · ${kind}`, message };
    const wa = waFormat("Bulk order 📦", [["Name", name], ["Phone", phone], ["For", org || null], ["Type", kind], ["Pieces", qty], ["Needed by", by || null], ["Details", more || null]]);
    busy(btn, true, T("Bhej rahe hain…", "Sending…"));
    const res = await sendEntry({ form: "contact", fields, wa, website: honeypot(form), label: T("Bulk order", "Bulk order"),
      done: () => T("Bulk price WhatsApp pe bhejenge 🙌", "We'll WhatsApp you a bulk price 🙌") });
    busy(btn, false);
    if (res.whatsapp) setHint(hint, "WhatsApp opened. Just press send.");
    else if (res.ok) { setHint(hint, T("Bhej diya ✓", "Sent ✓")); form.reset(); }
  });
}

/* ---------- Careers: "Apply" picks the role; the application (and resume) is saved to our sheet and Drive ---------- */
function initCareers() {
  const form = $("#jobForm");
  if (!form) return;
  const role = $("#jRole"), hint = $("#jobHint"), file = $("#jResume"), fileName = $("#jResumeName"), btn = $('button[type="submit"]', form);
  const pickText = () => formsOn() ? T("Resume chuno: PDF, Word ya photo · 5 MB tak", "Choose your resume: PDF, Word or image · up to 5 MB") : "Choose your resume (PDF). You'll attach it in WhatsApp next.";
  if (formsOn()) {
    btn.textContent = T("Application bhejo 📤", "Send application 📤");
    setHint(hint, T("Resume ke saath seedha humare paas aayega.", "Comes straight to us, resume included."));
    fileName.textContent = pickText();
  }
  $$(".job__apply").forEach((b) => b.addEventListener("click", () => {
    role.value = b.dataset.role;
    $("#apply").scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => $("#jName").focus({ preventScroll: true }), 600);
  }));
  file.addEventListener("change", async () => {
    const f = file.files[0];
    const err = formsOn() ? await checkFile(f, "resume") : "";
    if (err) { file.value = ""; setHint(fileName, err, true); fileName.classList.remove("on"); return; }
    setHint(fileName, f ? (formsOn() ? `📎 ${f.name}` : `📎 ${f.name}: attach this in WhatsApp after it opens`) : pickText());
    fileName.classList.toggle("on", !!f);
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("#jName").value.trim(), phone = $("#jPhone").value.trim(), email = $("#jEmail").value.trim();
    if (name.length < 2) { setHint(hint, T("Apna naam likho 🙂", "Please add your name 🙂"), true); $("#jName").focus(); return; }
    if (!phoneOk(phone)) { setHint(hint, T("10 digit ka mobile number daalo.", "Please add a valid 10-digit mobile number."), true); $("#jPhone").focus(); return; }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setHint(hint, T("Email sahi nahi lag raha.", "That email doesn't look right."), true); $("#jEmail").focus(); return; }
    const f = file.files[0];
    const fields = { role: role.value, name, phone, email, city: $("#jCity").value.trim(), portfolio: $("#jLink").value.trim(), why: $("#jWhy").value.trim() };
    const wa = waFormat("Job application 💼", [
      ["Role", fields.role], ["Name", name], ["Phone", phone], ["Email", email || null], ["City", fields.city || null],
      ["Portfolio", fields.portfolio || null], ["Why me", fields.why || null],
    ], f ? `📎 Attaching my resume (${f.name}) in this chat.` : "📎 I'll attach my resume in this chat.");
    busy(btn, true, T("Bhej rahe hain…", "Sending…"));
    const res = await sendEntry({ form: "careers", fields, files: f ? [f] : [], wa, website: honeypot(form), label: T("Job application", "Job application"),
      done: () => T("Shukriya! Role khulte hi hum aapko contact karenge 🙌", "Thank you! We'll get in touch as soon as the role opens 🙌") });
    busy(btn, false);
    if (res.whatsapp) setHint(hint, "WhatsApp opened. Attach your resume there and press send. 🙌");
    else if (res.ok) setHint(hint, T("Application mil gayi ✓", "Application received ✓"));
  });
}

/* =========================================================
   Gallery: reels, behind the scenes, prints and vlogs (data in js/media-data.js)
   ========================================================= */
const MEDIA_TYPES = {
  reel:  { icon: "🎞️", hi: "Reel", en: "Reel", short: "Reel", bg: "linear-gradient(160deg,#FF8A4C,#FF5A1F 55%,#C73F0C)" },
  bts:   { icon: "🎥", hi: "Behind the scenes", en: "Behind the scenes", short: "BTS", bg: "linear-gradient(160deg,#3A3A38,#141414)" },
  print: { icon: "📸", hi: "Print", en: "Print", short: "Print", bg: "linear-gradient(160deg,#FFE58A,#F2B705)" },
  vlog:  { icon: "📹", hi: "Vlog", en: "Vlog", short: "Vlog", bg: "linear-gradient(160deg,#8C6CF0,#5B2FC9)" },
};
const mediaSlug = (m) => (m.titleEn || m.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
const mediaTitle = (m) => (LANG === "en" ? m.titleEn || m.title : m.title);
const mediaCaption = (m) => (LANG === "en" ? m.captionEn || m.caption : m.caption) || "";
const mediaDate = (m) => { try { return new Date(m.date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }); } catch (e) { return m.date; } };
const playable = (m) => !m.soon && (m.instagram || m.youtube || m.video || m.image || m.drive);
const escHtml = (v) => String(v == null ? "" : v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function mediaThumb(m, cls = "mcard__media") {
  const t = MEDIA_TYPES[m.type] || MEDIA_TYPES.reel;
  let inner = `<span class="mthumb__emoji" aria-hidden="true">${m.emoji || t.icon}</span>`;
  if (m.poster) inner = `<img src="${escHtml(m.poster)}" alt="" loading="lazy">`;
  else if (m.image) inner = `<img src="${escHtml(m.image)}" alt="" loading="lazy">`;
  else if (m.video) inner = `<video src="${escHtml(m.video)}" muted loop playsinline preload="metadata" aria-hidden="true"></video>`;
  return `<span class="${cls}" style="--bg:${t.bg}">${inner}</span>`;
}

function initGallery() {
  const grid = $("#mediaGrid");
  const vlogList = $("#vlogList");
  // pinned first (set in the app), "coming soon" last, newest first in between
  const sortMedia = (arr) => arr.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)
    || (a.soon === b.soon ? String(b.date).localeCompare(String(a.date)) : a.soon ? 1 : -1));
  // Everything on the live Gallery is managed in the Ops app (More → Website gallery), the logo reel included.
  // js/media-data.js is only sample content for test sites (?sample=1).
  const SAMPLE = /\.github\.io$|^localhost$|^127\./.test(location.hostname) && /[?&]sample=1\b/.test(location.search);
  const GKEY = "mmp-gallery";
  let cached = null; try { cached = SAMPLE ? null : JSON.parse(localStorage.getItem(GKEY) || "null"); } catch (e) { /* private mode */ }
  let list = SAMPLE ? sortMedia(window.MEDIA || []) : Array.isArray(cached) ? sortMedia(cached) : [];
  let loading = !SAMPLE && !!CONFIG.forms?.endpoint && !Array.isArray(cached);   // a returning visitor sees last time's list at once
  if (!grid && !vlogList) return;
  let filter = "all", shown = [];
  const box = $("#mediaBox"), stage = $("#mboxStage");
  let at = 0;

  function card(m, i) {
    const t = MEDIA_TYPES[m.type] || MEDIA_TYPES.reel, video = m.type !== "print";
    return `<button type="button" class="mcard mcard--${m.type}${m.soon ? " is-soon" : ""}" data-i="${i}" id="m-${mediaSlug(m)}">
      ${mediaThumb(m)}
      <span class="mcard__badge">${t.icon} <span class="mcard__lbl">${T(t.hi, t.en)}</span><span class="mcard__lbl--s">${t.short}</span></span>
      ${m.duration ? `<span class="mcard__dur mono">${escHtml(m.duration)}</span>` : ""}
      ${video && !m.soon ? `<span class="mcard__play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span>` : ""}
      ${m.soon ? `<span class="mcard__soon hand">${T("Jaldi aa raha hai", "Coming soon")}</span>` : ""}
      <span class="mcard__text"><span class="mcard__title">${escHtml(mediaTitle(m))}</span><span class="mcard__date mono">${m.soon ? T("Aa raha hai", "Coming") + " " : ""}${mediaDate(m)}</span></span>
    </button>`;
  }

  function render() {
    if (grid) {
      shown = list.filter((m) => filter === "all" || m.type === filter);
      grid.innerHTML = shown.length ? shown.map(card).join("")
        : loading ? mmpLoader(T("Reels dhoondh raha hoon…", "Finding the reels…"), "think")
        : `<p class="mgrid__empty">${T("Yahan abhi kuch nahi hai. Jaldi aayega! 🎬", "Nothing here yet. Coming soon! 🎬")} <a href="https://instagram.com/makemeproto" target="_blank" rel="noopener">${T("Tab tak Instagram pe dekho →", "Meanwhile, see us on Instagram →")}</a></p>`;
      $$("#mediaFilter .mfilter__btn").forEach((b) => {
        const n = b.dataset.filter === "all" ? list.length : list.filter((m) => m.type === b.dataset.filter).length;
        $("b", b).textContent = n;
      });
      // videos without a poster play quietly while on screen
      $$("video", grid).forEach((v) => io?.observe(v));
    }
    if (vlogList) {
      const vlogs = list.filter((m) => m.type === "vlog");
      vlogList.innerHTML = vlogs.map((m) => `<article class="vlog${m.soon ? " is-soon" : ""}">
        ${mediaThumb(m, "vlog__thumb")}
        <div class="vlog__body">
          <p class="vlog__meta mono">${m.soon ? T("Aa raha hai", "Coming") + " · " : ""}${mediaDate(m)}${m.duration ? " · " + escHtml(m.duration) : ""}</p>
          <h3 class="vlog__title">${escHtml(mediaTitle(m))}</h3>
          <p class="vlog__cap">${escHtml(mediaCaption(m))}</p>
          ${m.soon ? `<a href="#newsletter" class="btn btn--ghost btn--sm">🔔 ${T("Aane pe batao", "Notify me")}</a>`
            : `<button type="button" class="btn btn--ink btn--sm" data-vlog="${list.indexOf(m)}">▶ ${T("Dekho", "Watch")}</button>`}
        </div>
      </article>`).join("") || (loading ? mmpLoader(T("Episodes laa raha hoon…", "Getting the episodes…"), "print") : `<p class="mgrid__empty">${T("Pehla episode jaldi! 🎬", "First episode coming soon! 🎬")}</p>`);
    }
  }

  const io = "IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches
    ? new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? e.target.play().catch(() => {}) : e.target.pause())), { threshold: 0.4 }) : null;

  $$("#mediaFilter .mfilter__btn").forEach((b) => b.addEventListener("click", () => {
    filter = b.dataset.filter;
    $$("#mediaFilter .mfilter__btn").forEach((x) => { x.classList.toggle("is-on", x === b); x.setAttribute("aria-pressed", x === b); });
    render();
  }));

  /* ---- the viewer ---- */
  function open(i, from = shown) {
    if (!box) return;
    shown = from; at = (i + shown.length) % shown.length;
    const m = shown[at], t = MEDIA_TYPES[m.type] || MEDIA_TYPES.reel;
    let html = "";
    if (m.soon || !playable(m)) {
      html = `<div class="mbox__placeholder" style="--bg:${t.bg}"><span aria-hidden="true">${m.emoji || t.icon}</span>
        <p>${m.soon ? T("Ye episode jaldi aa raha hai 🎬", "This episode is coming soon 🎬") : T("Ye video jaldi yahan aayega 🎬", "This video is coming here soon 🎬")}</p></div>`;
    } else if (m.instagram) {
      const url = m.instagram.split("?")[0].replace(/\/?$/, "/");
      html = `<iframe class="mbox__frame mbox__frame--ig" src="${escHtml(url)}embed/" title="${escHtml(mediaTitle(m))}" loading="lazy" allowfullscreen></iframe>`;
    } else if (m.youtube) {
      html = `<iframe class="mbox__frame mbox__frame--yt" src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(m.youtube)}?autoplay=1&rel=0" title="${escHtml(mediaTitle(m))}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
    } else if (m.drive) {
      html = `<iframe class="mbox__frame mbox__frame--drive" src="https://drive.google.com/file/d/${encodeURIComponent(m.drive)}/preview" title="${escHtml(mediaTitle(m))}" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
    } else if (m.video) {
      html = `<video class="mbox__video" src="${escHtml(m.video)}" ${m.poster ? `poster="${escHtml(m.poster)}"` : ""} controls autoplay playsinline loop></video>`;
    } else if (m.image) {
      html = `<img class="mbox__img" src="${escHtml(m.image)}" alt="${escHtml(mediaTitle(m))}">`;
    }
    stage.innerHTML = html;
    stage.className = "mbox__stage mbox__stage--" + (m.type === "vlog" || m.youtube ? "wide" : m.type === "print" ? "photo" : "tall");
    const v = $("video", stage);
    v?.addEventListener("loadedmetadata", () => { if (v.videoWidth > v.videoHeight * 1.1) stage.className = "mbox__stage mbox__stage--wide"; });
    $("#mboxMeta").textContent = `${t.icon} ${T(t.hi, t.en)} · ${mediaDate(m)}${m.duration ? " · " + m.duration : ""}`;
    $("#mboxTitle").textContent = mediaTitle(m);
    $("#mboxCaption").textContent = mediaCaption(m);
    const acts = [];
    if (m.instagram) acts.push(`<a class="btn btn--ink btn--sm" href="${escHtml(m.instagram)}" target="_blank" rel="noopener">${T("Instagram pe kholo", "Open on Instagram")}</a>`);
    if (m.youtube) acts.push(`<a class="btn btn--ink btn--sm" href="https://youtu.be/${encodeURIComponent(m.youtube)}" target="_blank" rel="noopener">${T("YouTube pe dekho", "Watch on YouTube")}</a>`);
    if (m.soon) acts.push(`<a class="btn btn--accent btn--sm" href="#newsletter" data-close>🔔 ${T("Aane pe batao", "Notify me")}</a>`);
    else if (!playable(m)) acts.push(`<a class="btn btn--ink btn--sm" href="https://instagram.com/makemeproto" target="_blank" rel="noopener">${T("Instagram pe follow karo", "Follow on Instagram")}</a>`);
    acts.push(`<button type="button" class="btn btn--ghost btn--sm" data-share>${T("Link share karo", "Share link")}</button>`);
    $("#mboxActions").innerHTML = acts.join("");
    $$(".mbox__nav", box).forEach((n) => (n.hidden = shown.length < 2));
    if (!box.open) box.showModal();
    history.replaceState(null, "", "#m-" + mediaSlug(m));
  }
  function close() { if (box?.open) box.close(); }
  box?.addEventListener("close", () => { stage.innerHTML = ""; if (/^#m-/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search); });
  box?.addEventListener("click", (e) => {
    if (e.target === box || e.target.closest("[data-close]")) { close(); return; }
    const step = e.target.closest("[data-step]");
    if (step) open(at + Number(step.dataset.step), shown);
    if (e.target.closest("[data-share]")) {
      const url = location.href.split("#")[0] + "#m-" + mediaSlug(shown[at]);
      if (navigator.share) navigator.share({ title: mediaTitle(shown[at]), url }).catch(() => {});
      else navigator.clipboard?.writeText(url).then(() => toast({ kind: "ok", icon: "🔗", title: T("Link copy ho gaya", "Link copied"), timeout: 3000 }));
    }
  });
  box?.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") open(at + 1, shown); if (e.key === "ArrowLeft") open(at - 1, shown); });
  let sx = null;
  box?.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; }, { passive: true });
  box?.addEventListener("touchend", (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 60) open(at + (dx < 0 ? 1 : -1), shown); sx = null; });

  grid?.addEventListener("click", (e) => { const c = e.target.closest(".mcard"); if (c) open(Number(c.dataset.i), shown); });
  vlogList?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-vlog]"); if (!b) return;
    const vlogs = list.filter((m) => m.type === "vlog");
    open(vlogs.indexOf(list[Number(b.dataset.vlog)]), vlogs);
  });

  render();
  addEventListener("mmp:lang", render);
  // a shared link like media.html#m-our-logo-comes-to-life opens that item
  const openFromHash = () => {
    const hit = location.hash.startsWith("#m-") ? list.findIndex((m) => "#m-" + mediaSlug(m) === location.hash) : -1;
    if (hit > -1 && !box?.open) setTimeout(() => open(hit, list), 300);
    return hit > -1;
  };
  const opened = openFromHash();

  // posts published from the MakeMeProto Ops app (photos and videos kept in Google Drive)
  if (!SAMPLE && CONFIG.forms?.endpoint) {
    fetch(CONFIG.forms.endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ form: "gallery" }) })
      .then((r) => r.json())
      .then((res) => {
        const items = (res && res.ok && Array.isArray(res.items) ? res.items : []).filter((m) => m && m.title && MEDIA_TYPES[m.type]);
        // an older backend doesn't know about the logo reel yet: show the built-in one until it's deployed
        const builtIn = res && res.managed ? [] : (window.MEDIA || []).filter((m) => m.builtIn && !items.some((x) => x.id === m.id));
        list = sortMedia(items.concat(builtIn));
        try { localStorage.setItem(GKEY, JSON.stringify(items.concat(builtIn))); } catch (e) { /* full or private */ }
        loading = false;
        render();
        if (!opened) openFromHash();
      })
      .catch(() => { loading = false; render(); });
  }
}

/* =========================================================
   The Proto Post: newsletter sign-up (any form with data-newsletter) and one-click unsubscribe
   ========================================================= */
function initNewsletter() {
  $$("form[data-newsletter]").forEach((form) => {
    const email = $('input[name="email"]', form), hint = $("[data-hint]", form), btn = $('button[type="submit"]', form);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) { setHint(hint, T("Email sahi nahi lag raha.", "That email doesn't look right."), true); email.focus(); return; }
      const fields = { email: v, name: $('input[name="name"]', form)?.value.trim() || "", topics: $$('input[name="topics"]:checked', form).map((c) => c.value).join(", "), language: LANG === "en" ? "English" : "Hinglish" };
      busy(btn, true, T("Ruko…", "One sec…"));
      const res = await sendEntry({ form: "newsletter", fields, website: honeypot(form), label: "The Proto Post", chat: false,
        doneTitle: (ref, r) => r && r.already ? T("Aap pehle se andar ho 💌", "You're already in 💌") : T("Aap andar ho! 💌", "You're in! 💌"),
        wa: waFormat("Newsletter 💌", [["Email", v], ["Name", fields.name || null]], "Please add me to The Proto Post."),
        done: (ref, r) => r && r.already ? T("Aap pehle se subscribed ho 💌 Agla email jaldi!", "You're already subscribed 💌 The next issue is on its way!")
          : T("Welcome! Inbox check karo, ek welcome email bheja hai (spam mein bhi dekh lena).", "Welcome aboard! We've sent you a welcome email (check spam just in case).") });
      busy(btn, false);
      if (res.ok) { setHint(hint, T("Subscribed ✓", "Subscribed ✓")); form.reset(); }
    });
  });

  // media.html?unsubscribe=KEY (from the link in our emails)
  const key = new URLSearchParams(location.search).get("unsubscribe");
  const box = $("#unsubscribe");
  if (!key || !box) return;
  box.hidden = false;
  const yes = $("#unsubYes"), msg = $("#unsubMsg");
  yes.addEventListener("click", async () => {
    busy(yes, true, T("Ruko…", "One sec…"));
    try {
      const r = await postEntry({ form: "unsubscribe", fields: { key }, elapsed: Date.now() - PAGE_START, source: location.hostname || "local file" });
      if (r && r.ok) {
        $(".unsub__actions", box).hidden = true;
        $("h2", box).textContent = T("Unsubscribe ho gaya 💔", "You're unsubscribed 💔");
        msg.textContent = T("Ab koi newsletter email nahi aayega. Jab mann ho, wapas aa jaana!", "You won't get any more newsletter emails. Come back any time!");
        history.replaceState(null, "", location.pathname);
        setTimeout(() => (box.hidden = true), 5000);
      } else { msg.textContent = (r && r.message) || T("Kuch gadbad hui. Humein email karo.", "Something went wrong. Please email us."); busy(yes, false); }
    } catch (e) { msg.textContent = T("Network nahi mila. Dobara try karo.", "No connection. Please try again."); busy(yes, false); }
  });
}

/* =========================================================
   Track order: reference + phone → live status from our sheet (Quotes tab)
   ========================================================= */
const TRACK_STEPS = [
  { icon: "🧾", hi: "Mil gaya", en: "Received" },
  { icon: "✅", hi: "Confirm", en: "Confirmed" },
  { icon: "🧩", hi: "3D model ban raha", en: "3D modeling" },
  { icon: "🖨️", hi: "Print ho raha", en: "Printing" },
  { icon: "📦", hi: "Ready", en: "Ready" },
  { icon: "🚚", hi: "Raste mein", en: "Shipped" },
  { icon: "🎉", hi: "Pahunch gaya", en: "Delivered" },
];
function trackHeadline(r) {
  const n = r.firstName ? r.firstName + ", " : "";
  if (r.shop && r.shop.payment !== "paid" && r.stage === 0 && r.state !== "cancelled") return T(`${n}aapka order payment ka intezaar kar raha hai 💳`, `${n}your order is waiting for payment 💳`);
  if (r.state === "cancelled") return T(`${n}ye order cancel ho gaya hai`, `${n}this order was cancelled`);
  if (r.state === "hold") return T(`${n}aapka order abhi hold pe hai ⏸️`, `${n}your order is on hold ⏸️`);
  if (r.state === "quoted") return T(`${n}aapka quote ready hai 💬`, `${n}your quote is ready 💬`);
  return [
    T(`${n}aapki request humein mil gayi 🧾`, `${n}we've got your request 🧾`),
    T(`${n}aapka order confirm hai ✅`, `${n}your order is confirmed ✅`),
    T(`${n}aapke order ka 3D model ban raha hai 🧩`, `${n}your order is being 3D modeled 🧩`),
    T(`${n}aapka order print ho raha hai 🖨️`, `${n}your order is on the printer 🖨️`),
    T(`${n}aapka order ready hai 📦`, `${n}your order is ready 📦`),
    T(`${n}aapka order raste mein hai 🚚`, `${n}your order is on its way 🚚`),
    T(`${n}order pahunch gaya! 🎉`, `${n}your order was delivered! 🎉`),
  ][Math.max(0, Math.min(6, r.stage))];
}
function trackNext(r) {
  if (r.shop && r.shop.payment !== "paid" && r.stage === 0 && r.state !== "cancelled") return "The online payment wasn't completed. WhatsApp us and we'll send you a payment link.";
  if (r.state === "cancelled") return "If you have any questions, message us on WhatsApp.";
  if (r.state === "hold") return "We'll message you on WhatsApp to sort out the next step.";
  if (r.state === "quoted") return "Confirm the price on WhatsApp and pay the advance, and we'll start printing.";
  return [
    "We're checking your file and will WhatsApp you the final price.",
    "Your order is in the print queue and will be on the printer soon.",
    "We're preparing the 3D model for printing. Next up is the printer.",
    "Once it's printed, we'll check it and pack it.",
    "It's ready for the courier. We'll send you the details.",
    "Use the tracking number on the courier's website to follow it.",
    "How did it turn out? Send us a photo, we love seeing them!",
  ][Math.max(0, Math.min(6, r.stage))];
}

function initTrack() {
  const form = $("#trackForm");
  if (!form) return;
  const ref = $("#tRef"), phone = $("#tPhone"), hint = $("#trackHint"), btn = $("#trackBtn"), out = $("#trackResult");
  let last = null;
  const q = new URLSearchParams(location.search).get("ref");
  if (q) { ref.value = q.toUpperCase().slice(0, 12); setTimeout(() => phone.focus({ preventScroll: true }), 300); }
  ref.addEventListener("input", () => { const p = ref.selectionStart; ref.value = ref.value.toUpperCase().replace(/\s/g, ""); ref.setSelectionRange(p, p); });
  linkPaidReturn(q);

  // the customer's journey: Confirmed → Printing → Quality check → Shipped → Delivered, each with the time it happened
  const DOODLE = {
    confirmed: '<path d="M14 6h20v36l-4-3-4 3-4-3-4 3-4-3z"/><path d="M19 16h10M19 23h10M19 30h6"/>',
    printing: '<path d="M13 7h22v12H13z"/><path d="M18 19h12l-4 9h-4z"/><path d="M24 28v5"/><path d="M15 41c3-3 6 2 9-1s6 2 9-1"/>',
    checked: '<circle cx="21" cy="21" r="11"/><path d="M29 29l10 10"/><path d="M16 18c2-3 6-4 9-2"/>',
    shipped: '<path d="M8 16l16-8 16 8v18l-16 8-16-8z"/><path d="M8 16l16 8 16-8M24 24v18"/><path d="M16 12l16 8"/>',
    delivered: '<path d="M7 22L24 8l17 14"/><path d="M12 18v21h24V18"/><path d="M20 39V28h8v11"/>',
  };
  const doodle = (k) => `<svg class="ts__doodle" viewBox="0 0 48 48" aria-hidden="true">${DOODLE[k]}</svg>`;
  const JOURNEY = [
    { key: ["Confirmed"], stage: 1, d: "confirmed", en: "Confirmed", hi: "Confirm", note: "Booked on our printer!" },
    { key: ["Printing", "3D modeling"], stage: 3, d: "printing", en: "Printing", hi: "Print ho raha", note: "Layer by layer, hot off the nozzle" },
    { key: ["Ready"], stage: 4, d: "checked", en: "Quality check", hi: "Quality check", note: "Checked, cleaned & packed with love" },
    { key: ["Shipped"], stage: 5, d: "shipped", en: "Shipped", hi: "Raste mein", note: "Zooming to you with the courier" },
    { key: ["Delivered"], stage: 6, d: "delivered", en: "Delivered", hi: "Pahunch gaya", note: "It's home. Enjoy it!" },
  ];

  const shortTime = (v) => String(v || "").replace(/ \d{4},.*$/, "").replace(/,.*$/, "");

  // where "How did it turn out?" goes: the product's reviews (with the face picked), else the home page reviews
  function reviewUrl(r, n) {
    if (r.reviewUrl) return r.reviewUrl.replace(/^https:\/\/[^/]+\//, "") + "&rate=" + n;   // the one-link review page: everything in the order at once
    const it = r.shop && (r.shop.items || []).find((x) => x.id);
    return it ? `product.html?id=${encodeURIComponent(it.id)}&n=${encodeURIComponent(it.slug || "")}&rate=${n}&ref=${encodeURIComponent(r.ref)}#reviews`
      : `index.html?rate=${n}&ref=${encodeURIComponent(r.ref)}#feedback`;
  }
  // a little burst of filament confetti when an order is delivered (once per order per visit)
  function confetti(box, ref) {
    if (!box || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const k = "mmp-cheer-" + ref; try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch (e) { /* no storage */ }
    const cols = ["#FF5A1F", "#1FBF8F", "#FFD23F", "#141414", "#E5ECFF", "#FF9BC2"];
    const wrap = document.createElement("div"); wrap.className = "tx__confetti"; wrap.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 46; i++) {
      const b = document.createElement("i");
      b.style.cssText = `left:${Math.random() * 100}%;background:${cols[i % cols.length]};--x:${(Math.random() * 2 - 1) * 90}px;--r:${Math.random() * 720 - 360}deg;animation-delay:${Math.random() * .5}s;width:${6 + Math.random() * 6}px;height:${10 + Math.random() * 10}px;border-radius:${Math.random() > .5 ? "50%" : "2px"}`;
      wrap.appendChild(b);
    }
    box.appendChild(wrap); setTimeout(() => wrap.remove(), 3600);
  }

  // "Share my order story": a 1080×1350 card in our style, shared as an image (or downloaded)
  async function shareStory(r) {
    const stage = Math.max(0, Math.min(6, r.stage)), W = 1080, H = 1350;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d");
    try { await Promise.all(["700 150px Caveat", "800 60px 'Red Hat Display'", "500 34px 'Google Sans'", "700 70px Caveat"].map((f) => document.fonts.load(f))); } catch (e) { /* fonts may be missing */ }
    g.fillStyle = "#141414"; g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(255,255,255,.07)"; for (let x = 18; x < W; x += 36) for (let y = 18; y < H; y += 36) { g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill(); }
    const glow = g.createRadialGradient(W * .85, H * .2, 0, W * .85, H * .2, 600); glow.addColorStop(0, stage === 6 ? "rgba(31,191,143,.45)" : "rgba(255,90,31,.45)"); glow.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    // the picture, as a taped polaroid
    const src = (r.photos || []).length ? r.photos[r.photos.length - 1].thumb : (r.shop && r.shop.items && r.shop.items[0] && r.shop.items[0].thumb) || "";
    let img = null;
    if (src) img = await new Promise((res) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
    g.save(); g.translate(W / 2 + 40, 660); g.rotate(.05);
    g.fillStyle = "#fffdf8"; g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 50; g.shadowOffsetY = 20; g.fillRect(-300, -330, 600, 690); g.shadowColor = "transparent";
    if (img) { const sz = Math.min(img.width, img.height); g.drawImage(img, (img.width - sz) / 2, (img.height - sz) / 2, sz, sz, -270, -300, 540, 540); }
    else { g.fillStyle = "#F4F1EA"; g.fillRect(-270, -300, 540, 540); }
    g.fillStyle = "#141414"; g.font = "700 64px Caveat, cursive"; g.textAlign = "center";
    const cap = (r.shop && r.shop.items && r.shop.items[0] && r.shop.items[0].title) || "My 3D print"; g.fillText(cap.length > 26 ? cap.slice(0, 25) + "…" : cap, 0, 315);
    g.fillStyle = "rgba(255,220,140,.9)"; g.rotate(-.12); g.fillRect(-90, -360, 180, 50);
    g.restore();
    // the big word
    const word = ["Ordered!", "Confirmed!", "Modelling…", "Printing…", "Quality check", "On its way!", "Delivered!"][stage];
    g.save(); g.translate(80, 190); g.rotate(-.05); g.fillStyle = stage === 6 ? "#1FBF8F" : "#FF5A1F"; g.font = "700 150px Caveat, cursive"; g.textAlign = "left"; g.fillText(word, 0, 0); g.restore();
    g.fillStyle = "#e9e4d8"; g.font = "800 46px 'Red Hat Display', sans-serif"; g.textAlign = "left"; g.fillText("My MakeMeProto order", 84, 260);
    // five numbered stickers on a filament line
    const y = 1110, x0 = 180, gap = 180;
    g.strokeStyle = "#3a3a38"; g.lineWidth = 8; g.setLineDash([12, 14]); g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + gap * 4, y); g.stroke(); g.setLineDash([]);
    const at = stage <= 0 ? -1 : [0, 0, 1, 1, 2, 3, 4][stage];
    if (at > 0) { g.strokeStyle = stage === 6 ? "#1FBF8F" : "#FF5A1F"; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + gap * at, y); g.stroke(); }
    ["Confirmed", "Printing", "Checked", "Shipped", "Delivered"].forEach((t, i) => {
      const x = x0 + gap * i, on = i <= at;
      g.fillStyle = on ? (stage === 6 ? "#1FBF8F" : "#FF5A1F") : "#141414"; g.strokeStyle = on ? "#fffdf8" : "#6d6a63"; g.lineWidth = 4;
      g.beginPath(); g.arc(x, y, 42, 0, 7); g.fill(); g.stroke();
      g.fillStyle = on ? "#fff" : "#9a968c"; g.font = "700 56px Caveat, cursive"; g.textAlign = "center"; g.fillText(String(i + 1), x, y + 18);
      g.fillStyle = on ? "#e9e4d8" : "#77736a"; g.font = "700 26px 'Red Hat Display', sans-serif"; g.fillText(t, x, y + 90);
    });
    g.fillStyle = "#FF5A1F"; g.font = "500 34px 'Google Sans', monospace"; g.textAlign = "center"; g.fillText("makemeproto.com", W / 2, H - 60);
    const blob = await new Promise((res) => { try { c.toBlob(res, "image/png"); } catch (e) { res(null); } });
    if (!blob) { toast({ kind: "error", title: "Couldn't make the picture", text: "Please try again.", timeout: 4000 }); return; }
    const file = new File([blob], "my-makemeproto-order.png", { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "My MakeMeProto order", text: word + " Made by MakeMeProto 🧡 makemeproto.com" }); } catch (e) { /* closed */ }
    } else {
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
      toast({ kind: "ok", title: "Picture saved", text: "Share it on Instagram or your WhatsApp status!", timeout: 4500 });
    }
  }

  function render(r) {
    const stopped = r.state === "cancelled" || r.state === "hold";
    const stage = stopped ? 0 : Math.max(0, Math.min(6, r.stage)), times = r.times || {};
    const item = [r.item.quantity && r.item.quantity + " ×", r.item.material, r.item.colour && r.item.colour !== "Not sure" ? r.item.colour : "", r.item.infill && r.item.infill + " infill"].filter(Boolean).join(" · ");
    const sh = r.shop;
    const rows = [
      ["Order placed", r.received],
      ["Expected by", r.expected],
      ...(sh ? [] : [["Item", item], ["Size", r.item.size], ["Website estimate", r.estimate]]),
    ].filter(([, v]) => v);
    const pct = stopped ? 0 : Math.round((Math.max(0, r.stage) / 6) * 100);
    const big = stopped ? (r.state === "hold" ? "⏸️" : "✖️") : ["🧾", "✅", "🧩", "🖨️", "🔍", "🚚", "🎉"][Math.max(0, Math.min(6, r.stage))];
    const live = (r.photos || []).length ? r.photos[r.photos.length - 1] : null;
    const hero = live ? live.thumb : (sh && sh.items && sh.items[0] && sh.items[0].thumb) || "";
    const curIdx = stage <= 0 ? -1 : JOURNEY.findIndex((j) => j.stage >= stage || (stage === 2 && j.stage === 3));
    // the courier box, shown inside the Shipped note
    const courier = `<a class="tj__courier" href="${escHtml(r.courierUrl || "#")}" target="_blank" rel="noopener"><span class="tj__courierlogo" aria-hidden="true">📦</span><span><b>${escHtml(r.courier || "")}</b>${r.tracking ? `<small class="mono">${escHtml(r.tracking)}</small>` : ""}</span><span class="tj__go">${"Track parcel"} →</span></a>`;
    const story = JOURNEY.map((j, i) => {
      const last = i === JOURNEY.length - 1;
      const now = i === curIdx || (stage === 6 && last), done = !now && (curIdx > i || stage === 6);
      const when = j.key.map((k) => times[k]).find(Boolean);
      const cls = done ? "is-done" : now ? "is-now" : "is-soon";
      if (now) return `<li class="ts__step ${cls}"><span class="ts__num">${i + 1}<svg class="ts__scribble" viewBox="0 0 80 80" aria-hidden="true"><path d="M40 6C20 5 6 20 7 40s16 34 34 33 32-15 32-34S56 4 35 9"/></svg></span>
        <div class="ts__card"><span class="ts__blob" aria-hidden="true"></span>${doodle(j.d)}<div class="ts__cardtxt"><b>${T(j.hi, j.en)}</b><p>${escHtml(j.note)}</p>${when ? `<small class="mono">${"since"} ${escHtml(shortTime(when))}</small>` : ""}</div>${j.stage === 5 && r.courier ? courier : ""}
        <span class="ts__here" aria-hidden="true"><svg viewBox="0 0 60 30"><path d="M56 22C40 28 20 24 6 10m0 0 2 9m-2-9 9 1"/></svg>${stage === 6 ? "yay!" : "you are here"}</span></div></li>`;
      return `<li class="ts__step ${cls}"><span class="ts__num">${i + 1}</span><div class="ts__txt"><b>${T(j.hi, j.en)}</b><small class="${done ? "mono" : "hand"}">${done ? (when ? escHtml(shortTime(when)) : "done") : "coming up"}</small></div></li>`;
    }).join("");
    const word = stopped ? (r.state === "hold" ? T("Hold pe hai", "On hold") : T("Cancel ho gaya", "Cancelled"))
      : r.shop && r.shop.payment !== "paid" && stage === 0 ? T("Payment baaki", "Payment pending")
      : [T("Mil gaya!", "Got it!"), T("Confirm!", "Confirmed!"), T("Model ban raha…", "Modelling…"), T("Print ho raha…", "Printing…"), T("Check ho raha", "Quality check"), T("Raste mein!", "On its way!"), T("Pahunch gaya!", "Delivered!")][stage];
    const exp = String(r.expected || "").match(/(\d{1,2})\s+([A-Za-z]{3})/);
    const firstItem = sh && sh.items && sh.items[0];
    out.innerHTML = `<div class="trackres__card tx${stopped ? " is-stopped" : ""}${stage === 6 ? " is-done" : ""}">
      <div class="tx__hero">
        <div class="tx__copy">
          <p class="tx__ref mono">${"Order"} ${escHtml(r.ref)} <button type="button" class="tx__refresh" data-refresh aria-label="${"Refresh"}">↻</button></p>
          <h2 class="tx__word">${escHtml(word)}</h2>
          <p class="tx__line">${escHtml((r.firstName ? r.firstName + ", " : "") + trackNext(r).replace(/^./, (c) => (r.firstName ? c.toLowerCase() : c)))}</p>
        </div>
        ${hero ? `<figure class="tx__polaroid${live ? " is-live" : ""}">${live ? `<span class="tx__livetag mono">${"live"}</span>` : ""}<img src="${escHtml(hero)}" alt="${live ? "Latest photo of your print" : ""}" referrerpolicy="no-referrer"${live && live.full ? ` data-alt="${escHtml(live.full)}" onerror="if(this.dataset.alt){this.src=this.dataset.alt;this.dataset.alt=''}"` : ""}><figcaption>${escHtml(live ? "Fresh from our printer!" : firstItem ? firstItem.title : "Your print")}</figcaption></figure>` : ""}
        ${exp && stage < 6 && !stopped ? `<div class="tx__cal" aria-label="${"Arrives by"} ${escHtml(r.expected)}"><small>${stage >= 5 ? "arrives" : "arrives by"}</small><span class="tx__mon mono">${escHtml(exp[2].toUpperCase())}</span><b>${escHtml(exp[1])}</b></div>` : ""}
        <svg class="tx__squig" viewBox="0 0 200 20" aria-hidden="true"><path d="M2 10c12-12 24 12 36 0s24 12 36 0 24 12 36 0 24 12 36 0 24 12 36 0"/></svg>
      </div>
      ${stopped ? `<p class="trackres__banner">${escHtml(r.status)}</p>` : `<div class="tcard__journey"><p class="tcard__kicker mono">${"Your order's journey"}</p><ol class="ts">${story}</ol></div>`}
      ${sh && sh.payment === "paid" ? mmpGiftCardsHtml(sh.giftCards, r.firstName) + mmpReferHtml(sh.referral) : ""}
      ${r.update ? `<div class="tp__update"><span class="tp__tape" aria-hidden="true"></span><b class="mono">${"Note from us"}</b><p>${escHtml(r.update)}</p></div>` : ""}
      ${(r.photos || []).length ? `<div class="tx__photos"><p class="tx__h hand">${"Fresh from our printer"}</p><div class="tx__strip">${r.photos.slice().reverse().map((ph, i) => `<a href="${escHtml(ph.full)}" target="_blank" rel="noopener" style="--t:${[-3, 2.5, -1.5, 3][i % 4]}deg"><img src="${escHtml(ph.thumb)}" alt="${"Photo of your print"}" loading="lazy"></a>`).join("")}</div></div>` : ""}
      ${stage === 6 ? `<div class="tx__love">
        <p class="tx__h hand">${"How did it turn out?"}</p>
        <div class="tx__faces">${[1, 2, 3, 4, 5].map((n) => `<a href="${escHtml(reviewUrl(r, n))}" aria-label="${n} out of 5">${mmpFace(n)}</a>`).join("")}</div>
        <p class="tx__lovesub">${"Tap a face to leave a review. A photo makes our day!"} <a href="https://g.page/r/Cfby2bEkNkFhEAI/review" target="_blank" rel="noopener">${"Review us on Google"}</a></p>
        ${sh && (sh.items || []).some((x) => x.id) ? `<div class="tx__again"><button type="button" class="xbtn xbtn--accent" data-reorder>${"Order this again"}</button>${sh.items[0].id ? `<a class="xbtn xbtn--swatch" href="product.html?id=${encodeURIComponent(sh.items[0].id)}&n=${encodeURIComponent(sh.items[0].slug || "")}"><span class="xbtn__dots" aria-hidden="true"><i></i><i></i><i></i></span>${"Another colour"}</a>` : ""}</div>` : ""}
      </div>` : ""}
      ${!stopped && stage < 6 ? `<label class="tx__wa"><input type="checkbox" data-wa${r.waUpdates ? " checked" : ""}><span class="tx__switch" aria-hidden="true"></span><span><b>${"Send me updates on WhatsApp"}</b><small>${"We'll message you when it moves to the next step."}</small></span></label>` : ""}
      ${sh ? `<details class="tp__more">
        <summary><span>🛍️ ${"Your order"}</span><b>${inr((sh.amounts || {}).total || 0)}</b></summary>
        <ul class="coitems">${(sh.items || []).map((x) => `<li class="coitem">${x.thumb ? `<img src="${escHtml(x.thumb)}" alt="" loading="lazy">` : `<span class="coitem__none" aria-hidden="true">🛍️</span>`}<div><b>${escHtml(x.title)}</b><small>${[x.option, x.size ? "Head " + x.size : "", x.material, x.colour, x.text ? `${x.textLabel || "Name"}: “${x.text}”` : ""].filter(Boolean).map(escHtml).join(" · ")}</small>${x.note ? `<small class="coitem__note">✏️ ${escHtml(x.note)}</small>` : ""}</div><span class="coitem__q mono">× ${x.qty}</span><b class="coitem__p">${inr(x.total)}</b></li>`).join("")}</ul>
        <p class="csum__row csum__row--save"><span>${sh.payment === "paid" ? "Paid online" : "Payment"}</span><span>${sh.payment === "paid" ? inr(sh.paid) + (sh.method ? " · " + escHtml(sh.method.toUpperCase()) : "") : "Not paid yet"}</span></p>
        ${sh.payment === "paid" && sh.paymentId ? `<p class="csum__row csum__row--muted"><span>Payment ID</span><span class="mono">${escHtml(sh.paymentId)}</span></p>` : ""}
        ${sh.payment === "paid" && sh.paidAt ? `<p class="csum__row csum__row--muted"><span>Paid on</span><span>${escHtml(sh.paidAt)}</span></p>` : ""}
        ${sh.due && sh.payment === "paid" ? `<p class="csum__row"><span>${sh.cod ? "Pay on delivery (cash or UPI)" : "Due before dispatch"}</span><b>${inr(sh.due)}</b></p>` : ""}
      </details>
      ${sh.address ? `<details class="tp__more"><summary><span>📍 ${"Delivering to"}</span><b class="tp__short">${escHtml(String(sh.address).split("\n")[0])}</b></summary><p class="tp__addr">${escHtml(sh.address).replace(/\n/g, "<br>")}</p></details>` : ""}` : ""}
      ${stage >= 5 && !stopped ? `<details class="tp__more tx__ret">
        <summary><span>${"Something wrong? Return or replace"}</span></summary>
        <form class="tx__retform" data-retform novalidate>
          <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
          <p class="tx__retlabel">${"What would you like?"}</p>
          <div class="tx__chips">${["Replacement", "Return & refund", "Repair"].map((x, i) => `<label class="tx__chip"><input type="radio" name="type" value="${x}"${i ? "" : " checked"}><span>${x}</span></label>`).join("")}</div>
          <p class="tx__retlabel">${"What went wrong?"}</p>
          <div class="tx__chips">${["Arrived damaged", "Wrong item or colour", "Doesn't fit", "Not as expected", "Something else"].map((x) => `<label class="tx__chip"><input type="radio" name="reason" value="${escHtml(x)}"><span>${escHtml(x)}</span></label>`).join("")}</div>
          ${sh && (sh.items || []).length > 1 ? `<p class="tx__retlabel">${"Which items?"}</p><div class="tx__chips">${sh.items.map((x) => `<label class="tx__chip"><input type="checkbox" name="item" value="${escHtml(x.title)}" checked><span>${escHtml(x.title)}</span></label>`).join("")}</div>` : ""}
          <label class="field"><span>${"Tell us more"} <em>${"optional"}</em></span><textarea name="details" rows="3" maxlength="800" placeholder="${"e.g. the base cracked in one corner"}"></textarea></label>
          <label class="field tx__retphotos"><span>📷 ${"Photos"} <em>${"up to 4, helps us fix it faster"}</em></span><span class="filepick"><input type="file" name="photos" accept="image/*" multiple data-retphotos><span class="filepick__hint" data-retphotoname>${"Add photos of the problem"}</span></span></label>
          <p class="tx__rethint" data-rethint role="status"></p>
          <button type="submit" class="btn btn--accent btn--block">${"Send request"}</button>
          <p class="tx__retnote">${"We reply on WhatsApp within a day. See our"} <a href="refund.html">${"refund & replacement policy"}</a>.</p>
        </form>
      </details>` : ""}
      ${!sh && rows.length ? `<dl class="trackres__info">${rows.map(([k, v]) => `<div><dt class="mono">${escHtml(k)}</dt><dd>${escHtml(v)}</dd></div>`).join("")}</dl>` : ""}
      <div class="trackres__actions">
        <button type="button" class="xbtn xbtn--sticker" data-share><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg><span>${"Share my order story"}</span></button>
        <a class="xbtn xbtn--wa" href="${waLink(waFormat("Order status 🔍", [["Reference", r.ref], ["Status shown", r.status]], "Hi! I have a question about my order."))}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg><span>${"Ask us on WhatsApp"}</span></a>
        ${r.invoice ? `<button type="button" class="xbtn xbtn--swatch" data-invoice><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5M12 11v6m0 0-3-3m3 3 3-3"/></svg><span>${"Download invoice"}</span></button>` : ""}
        <button type="button" class="xbtn xbtn--link" data-another>${"Track another order"} <span aria-hidden="true">→</span></button>
      </div>
    </div>`;
    if (stage === 6) confetti(out.querySelector(".tx"), r.ref);
    out.hidden = false;
    requestAnimationFrame(() => out.querySelector(".trackres__card")?.classList.add("show"));
    if (r.stage === 6 && !stopped) window.mmpGuide?.cheer?.();
  }

  async function lookup(scroll = true) {
    const r0 = ref.value.trim().toUpperCase(), p0 = phone.value.trim();
    if (!/^[QCJN]-\d{4}-[A-Z0-9]{3}$/.test(r0)) { setHint(hint, "The reference looks like Q-2411-ABC.", true); ref.focus(); return; }
    if (!phoneOk(p0)) { setHint(hint, "Please add the 10-digit mobile number you used for the order.", true); phone.focus(); return; }
    if (!formsOn()) { window.open(waLink(waFormat("Order status 🔍", [["Reference", r0], ["Phone", p0]])), "_blank", "noopener"); return; }
    setHint(hint, "");
    busy(btn, true, "Looking it up…");
    try {
      const r = await postEntry({ form: "track", fields: { ref: r0, phone: p0 }, website: honeypot(form), source: location.hostname || "local file" });
      if (r && r.ok) {
        last = r; lastPhone = p0; render(r); remember(r, p0);
        if (scroll) out.scrollIntoView({ behavior: "smooth", block: "start" });
        history.replaceState(null, "", location.pathname + "?ref=" + encodeURIComponent(r.ref));
      } else {
        out.hidden = true;
        setHint(hint, (r && r.message) || "We couldn't find that order.", true);
      }
    } catch (e) {
      setHint(hint, "No connection. Please try again.", true);
    } finally { busy(btn, false); }
  }

  form.addEventListener("submit", (e) => { e.preventDefault(); lookup(); });

  // "Download invoice": the same PDF the app makes, drawn here (js/invoice.js loads only when asked)
  async function downloadInvoice(btn) {
    const label = btn.querySelector("span"), was = label.textContent;
    label.textContent = "Making your invoice…"; btn.disabled = true;
    try {
      if (!window.mmpInvoicePdf) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "js/invoice.js?v=" + (document.querySelector('script[src*="main.js"]')?.src.split("v=")[1] || "1"); s.onload = res; s.onerror = rej; document.head.appendChild(s); });
      const data = demo ? { ok: true, doc: { type: "Invoice", number: "INV-2026-0042", date: "2026-12-19", customer: "Aarav Shah", phone: "9876543210", ref: last.ref,
          items: [{ name: "Moon lamp · Warm white", qty: 1, rate: 899, was: 1099 }, { name: "Shipping", qty: 1, rate: 99, was: 0 }, { name: "Packaging", qty: 1, rate: 49, was: 0 }, { name: "Gift wrap", qty: 1, rate: 49, was: 0 }],
          subtotal: 1096, discount: 0, gst: 0, total: 1096, customerGstin: "", paid: 1096 }, settings: { gstPct: 0, quoteValidDays: 7, business: { name: "MakeMeProto", address: "Ahmedabad, Gujarat", email: "contact@makemeproto.com" } } }
        : await postEntry({ form: "invoice", fields: { ref: last.ref, phone: lastPhone || phone.value } });
      if (!data || !data.ok) { toast({ kind: "error", title: "Invoice not ready", text: (data && data.message) || "Please try again.", timeout: 5000 }); return; }
      const blob = await window.mmpInvoicePdf(data), name = data.doc.number + ".pdf";
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      toast({ kind: "ok", title: "Invoice downloaded", text: name, timeout: 3500 });
    } catch (err) { toast({ kind: "error", title: "Couldn't make the invoice", text: "Please try again.", timeout: 4500 }); }
    finally { label.textContent = was; btn.disabled = false; }
  }

  // orders tracked on this phone, so next time it's one tap (kept only in this browser)
  let lastPhone = "";
  const SAVED = "mmp-orders";
  const mine = () => { try { return JSON.parse(localStorage.getItem(SAVED) || "[]").filter((x) => x && x.ref && x.phone); } catch (e) { return []; } };
  const keepMine = (list) => { try { localStorage.setItem(SAVED, JSON.stringify(list.slice(0, 8))); } catch (e) { /* no storage */ } };
  // an order just placed at checkout joins the list
  try { const lo = JSON.parse(localStorage.getItem("mmp-last-order") || "null"); if (lo && lo.ref && lo.phone && !mine().some((x) => x.ref === lo.ref)) keepMine([{ ref: lo.ref, phone: lo.phone, at: Date.now() }, ...mine()]); } catch (e) { /* ignore */ }
  function remember(r, ph) {
    const it = r.shop && r.shop.items && r.shop.items[0];
    keepMine([{ ref: r.ref, phone: ph, title: it ? it.title + (r.shop.items.length > 1 ? " + " + (r.shop.items.length - 1) + " more" : "") : (r.item && r.item.material ? "3D print · " + r.item.material : "3D print"),
      thumb: (r.photos || []).length ? r.photos[r.photos.length - 1].thumb : it ? it.thumb || "" : "", status: r.status, at: Date.now() }, ...mine().filter((x) => x.ref !== r.ref)]);
    drawMine();
  }
  const myBox = $("#myOrders");
  function drawMine() {
    if (!myBox) return;
    const list = mine();
    myBox.hidden = !list.length;
    myBox.innerHTML = list.length ? `<p class="myorders__h hand">${list.length === 1 ? "Your order" : "Your orders"}</p><ul class="clines myorders__list">${list.map((x, i) => `<li class="cline${last && last.ref === x.ref ? " is-on" : ""}" style="--tilt:${[-3, 2, -1.5, 3][i % 4]}deg">
        <button type="button" class="cline__media" data-mine="${escHtml(x.ref)}" tabindex="-1" aria-hidden="true">${x.thumb ? `<img class="cline__img" src="${escHtml(x.thumb)}" alt="" loading="lazy">` : `<span class="cline__img cline__img--none">📦</span>`}</button>
        <div class="cline__info">
          <button type="button" class="cline__title myord__title" data-mine="${escHtml(x.ref)}">${escHtml(x.title || "Order " + x.ref)}</button>
          <p class="cline__opts"><span class="mono">${escHtml(x.ref)}</span>${x.status ? ` · ${escHtml(x.status)}` : ""}</p>
          <div class="cline__row"><button type="button" class="cline__remove" data-forget="${escHtml(x.ref)}">${"Remove"}</button></div>
        </div>
        <div class="cline__end"><button type="button" class="myord__open" data-mine="${escHtml(x.ref)}">${"Track"} →</button></div>
      </li>`).join("")}</ul><p class="myorders__or mono">${"or track another"}</p>` : "";
  }
  myBox?.addEventListener("click", (e) => {
    const go = e.target.closest("[data-mine]"), x = e.target.closest("[data-forget]");
    if (x) { keepMine(mine().filter((o) => o.ref !== x.dataset.forget)); drawMine(); return; }
    if (go) { const o = mine().find((m) => m.ref === go.dataset.mine); if (o) { ref.value = o.ref; phone.value = o.phone; lookup(); } }
  });
  drawMine();
  // came back without a reference: open the latest order straight away
  if (!q && !new URLSearchParams(location.search).get("demo") && mine().length && formsOn()) {
    const o = mine()[0]; ref.value = o.ref; phone.value = o.phone; setTimeout(() => lookup(false), 50);
  }
  // TEST site only: track.html?demo=printing (or confirmed, ready, shipped, delivered, hold) shows a sample order
  const demo = new URLSearchParams(location.search).get("demo");
  if (demo && /github\.io$|^localhost$|^127\./.test(location.hostname)) {
    const at = { confirmed: 1, modeling: 2, printing: 3, ready: 4, shipped: 5, delivered: 6, hold: -1 }[demo] ?? 3;
    const all = { Confirmed: "19 Dec 2026, 11:20", "3D modeling": "19 Dec 2026, 16:05", Printing: "20 Dec 2026, 09:40", Ready: "21 Dec 2026, 18:15", Shipped: "22 Dec 2026, 12:30", Delivered: "24 Dec 2026, 15:10" };
    const keep = ["Confirmed", "3D modeling", "Printing", "Ready", "Shipped", "Delivered"].slice(0, Math.max(0, at));
    const label = { 1: "Confirmed", 2: "3D modeling", 3: "Printing", 4: "Ready", 5: "Shipped", 6: "Delivered", "-1": "On hold" }[at];
    last = { ok: true, ref: "Q-2612-DMO", firstName: "Aarav", status: label, stage: at, state: at < 0 ? "hold" : at === 6 ? "delivered" : "active",
      received: "19 Dec 2026", expected: "29 Dec 2026", item: {}, invoice: true, times: Object.fromEntries(keep.map((k) => [k, all[k]])),
      courier: at >= 5 ? "Delhivery" : "", tracking: at >= 5 ? "1490 2231 8876" : "", courierUrl: "https://www.delhivery.com/track/package/149022318876",
      update: at === 3 ? "Your lamp is about 60% printed. Looking lovely in Sage green! 🌿" : "",
      photos: at >= 3 ? [{ thumb: "assets/shop-sample/moon-lamp.jpg", full: "assets/shop-sample/moon-lamp.jpg" }, { thumb: "assets/shop-sample/moon-lamp-2.jpg", full: "assets/shop-sample/moon-lamp-2.jpg" }] : [],
      shop: { payment: "paid", paid: 1148, method: "upi", paidAt: "19 Dec 2026, 11:02", items: [{ id: "P-SAMPLE01", slug: "moon-lamp", title: "Moon lamp", colour: "Warm white", qty: 1, total: 899, thumb: "assets/shop-sample/moon-lamp.jpg" }],
        amounts: { total: 1148 }, address: "Aarav Shah\nB-12, Sunrise Apartments\nBopal, Ahmedabad 380058" } };
    ref.value = last.ref; phone.value = "98765 43210"; render(last);
  }
  // return / replacement request: photos upload first, then the request goes to the Inbox in the app
  let retPhotos = [];
  out.addEventListener("change", async (e) => {
    const fi = e.target.closest("[data-retphotos]");
    if (!fi) return;
    const name = $("[data-retphotoname]", out), files = [...fi.files].slice(0, 4);
    retPhotos = [];
    if (!files.length) { name.textContent = "Add photos of the problem"; return; }
    if (demo) { name.textContent = `📷 ${files.length} ${files.length === 1 ? "photo" : "photos"} added ✓`; return; }
    name.textContent = "Uploading…";
    for (const f of files) {
      try {
        const small = await shrinkPhoto(f);
        const res = await fetch(CONFIG.forms.endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ form: "photo", name: small === f ? f.name : f.name.replace(/\.[^.]+$/, "") + ".jpg", data: await toBase64(small), product: "return " + (last ? last.ref : "") }) }).then((x) => x.json());
        if (res && res.ok) retPhotos.push(res.id);
      } catch (err) { /* skip that one */ }
    }
    name.textContent = retPhotos.length ? `📷 ${retPhotos.length} ${retPhotos.length === 1 ? "photo" : "photos"} added ✓` : "The photos didn't upload. You can send the request anyway.";
  });
  out.addEventListener("submit", async (e) => {
    const f = e.target.closest("[data-retform]");
    if (!f) return;
    e.preventDefault();
    const hint = $("[data-rethint]", f), fd = new FormData(f), btn = $("button[type=submit]", f);
    if (!fd.get("reason")) { setHint(hint, "Please choose what went wrong.", true); return; }
    if (fd.get("reason") === "Something else" && String(fd.get("details") || "").trim().length < 5) { setHint(hint, "Tell us a little about what went wrong.", true); return; }
    setHint(hint, "");
    if (demo) { f.innerHTML = `<p class="tx__retdone"><b>${"Request sent!"}</b> ${"We'll WhatsApp you within a day."}</p>`; return; }
    busy(btn, true, "Sending…");
    try {
      const r = await postEntry({ form: "returnreq", fields: { ref: last.ref, phone: lastPhone || phone.value }, type: fd.get("type"), reason: fd.get("reason"),
        details: String(fd.get("details") || ""), items: fd.getAll("item"), photos: retPhotos, website: fd.get("website") || "" });
      if (r && r.ok) f.innerHTML = `<p class="tx__retdone"><b>${"Request sent!"}</b> ${"We'll WhatsApp you within a day."}${r.ref ? ` <span class="mono">${escHtml(r.ref)}</span>` : ""}</p>`;
      else { busy(btn, false); setHint(hint, (r && r.message) || "That didn't send. Please try again.", true); }
    } catch (err) { busy(btn, false); setHint(hint, "No internet? Please try again.", true); }
  });
  out.addEventListener("change", async (e) => {
    const t = e.target.closest("[data-wa]");
    if (!t || !last) return;
    if (demo) { toast({ kind: "ok", title: t.checked ? "WhatsApp updates on" : "WhatsApp updates off", timeout: 3000 }); return; }
    try {
      const res = await postEntry({ form: "waupdates", fields: { ref: last.ref, phone: lastPhone || phone.value }, on: t.checked });
      if (res && res.ok) toast({ kind: "ok", title: t.checked ? "We'll WhatsApp you updates" : "WhatsApp updates turned off", timeout: 3500 });
      else { t.checked = !t.checked; toast({ kind: "error", title: "That didn't save", text: (res && res.message) || "Please try again.", timeout: 4000 }); }
    } catch (err) { t.checked = !t.checked; toast({ kind: "error", title: "No internet?", text: "Please try again.", timeout: 4000 }); }
  });
  out.addEventListener("click", (e) => {
    if (e.target.closest("[data-share]") && last) { shareStory(last); return; }
    const ib = e.target.closest("[data-invoice]");
    if (ib && last) { downloadInvoice(ib); return; }
    if (e.target.closest("[data-reorder]") && last && last.shop && window.mmpCart) {
      last.shop.items.filter((x) => x.id).forEach((x) => mmpCart.add({ id: x.id, slug: x.slug, title: x.title, thumb: x.thumb, price: Math.round((x.total || 0) / Math.max(1, x.qty || 1)),
        option: x.option || "", size: x.size || "", material: x.material || "", colour: x.colour || "", text: x.text || "", textLabel: x.textLabel || "", qty: x.qty || 1 }));
      location.href = "cart.html"; return;
    }
    if (e.target.closest("[data-refresh]")) { if (demo) return; lookup(false); }
    if (e.target.closest("[data-another]")) { out.hidden = true; ref.value = ""; ref.focus(); form.scrollIntoView({ behavior: "smooth", block: "center" }); history.replaceState(null, "", location.pathname); }
  });
  addEventListener("mmp:lang", () => { if (last && !out.hidden) render(last); });
}

// Back from a payment link we sent on WhatsApp: Razorpay adds these to the address. The backend checks
// Razorpay's signature, records the payment and confirms the order; here we only say how it went.
function linkPaidReturn(ref) {
  const sp = new URLSearchParams(location.search);
  if (!sp.get("razorpay_payment_link_id") || !formsOn()) return;
  const keys = ["razorpay_payment_id", "razorpay_payment_link_id", "razorpay_payment_link_reference_id", "razorpay_payment_link_status", "razorpay_signature"];
  const body = { form: "linkPaid" };
  keys.forEach((k) => { body[k] = sp.get(k) || ""; });
  history.replaceState(null, "", location.pathname + (ref ? "?ref=" + encodeURIComponent(ref.toUpperCase()) : ""));
  const t = toast({ icon: "⏳", title: "Checking your payment…", text: "One moment.", progress: true });
  fetch(CONFIG.forms.endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) })
    .then((x) => x.json())
    .then((r) => {
      if (r && r.ok) t.update({ kind: "ok", icon: "✅", progress: false, title: "Payment received, thank you!",
        text: inr(r.amount) + " for order " + r.ref + "." + (r.confirmed ? " Your order is confirmed." : "") + " Add your phone number below to see your order." });
      else t.update({ kind: "error", icon: "⚠️", progress: false, title: "We couldn't confirm it yet", text: (r && r.message) || "Please WhatsApp us your order number." });
    })
    .catch(() => t.update({ kind: "error", icon: "⚠️", progress: false, title: "No connection", text: "If money was taken, it's safe. Refresh this page to check again, or WhatsApp us." }));
}

/* ---------- Reviews: on each product page and the home page; new ones wait for our approval ---------- */
// ratings as faces instead of stars: 1 😞 · 2 😐 · 3 🙂 · 4 😊 · 5 🤩
const FACES = ["", "😞", "😐", "🙂", "😊", "🤩"];
window.mmpFace = (n) => FACES[Math.max(1, Math.min(5, Math.round(Number(n) || 0)))];
function initReviews() {
  $$("[data-reviews]").forEach((box) => {
    const fromUrl = box.dataset.productParam ? new URLSearchParams(location.search).get(box.dataset.productParam) || "" : "";
    const product = box.dataset.product || fromUrl;
    const list = $("[data-rv-list]", box), sum = $("[data-rv-summary]", box), form = $("[data-rv-form]", box), toggle = $("[data-rv-write]", box);
    const face = (n) => mmpFace(n);
    let rating = 0, data = null, order = "recent", photoId = "";

    // reviews as sticky notes: four paper colours and small tilts, like the notes on the About page
    const NOTES = ["#fff1a8", "#ffd9c7", "#cfeee2", "#e3e0ff"], TILTS = [-2, 1.5, -1, 2, -1.5, 1];
    const tools = $("[data-rv-tools]", box);
    function show(r) {
      if (r) data = r;
      r = data;
      // the home page shows reviews about MakeMeProto itself; product reviews live on their own product page
      let items = ((r && r.ok && r.reviews) || []).filter((x) => product || !x.productId);
      const count = items.length, average = count ? Math.round(items.reduce((s2, x) => s2 + (+x.rating || 0), 0) / count * 10) / 10 : 0;
      if (order === "top") items.sort((a, b) => b.rating - a.rating);
      if (order === "photos") items = items.filter((x) => x.photo).concat(items.filter((x) => !x.photo));
      sum.innerHTML = items.length
        ? `<span class="rv__stamp"><b>${average.toFixed(1)}</b><span class="rv__face" aria-hidden="true">${face(average)}</span><span class="hand">${count} happy ${count === 1 ? "review" : "reviews"}</span></span>`
        : "";
      // sort chips; "With photos" only when a review has one
      if (tools) {
        tools.hidden = !items.length;
        const hasPhotos = items.some((x) => x.photo); const pb = $('[data-rv-sort="photos"]', box); if (pb) pb.hidden = !hasPhotos;
      }
      list.innerHTML = items.length
        ? items.map((x, i) => `<article class="rv__card" style="--n:${NOTES[i % NOTES.length]};--tilt:${TILTS[i % TILTS.length]}deg">
            <p class="rv__head"><span class="rv__face rv__face--card" role="img" aria-label="${x.rating} out of 5">${face(x.rating)}</span>${x.verified ? `<span class="rv__badge">✓ Verified buyer</span>` : ""}</p>
            ${x.photo ? `<a class="rv__pic" href="${escHtml(x.photo.replace(/=w\d+$/, "=w1600"))}" target="_blank" rel="noopener"><img src="${escHtml(x.photo)}" alt="Photo from ${escHtml(x.name)}" loading="lazy"></a>` : ""}
            ${x.text ? `<p class="rv__text"><span class="rv__q rv__q--open" aria-hidden="true">“</span>${escHtml(x.text)}<span class="rv__q rv__q--close" aria-hidden="true">”</span></p>` : ""}
            <p class="rv__by"><span class="hand">— ${escHtml(x.name)}</span><span class="mono">${escHtml(x.date)}</span></p>
            ${!product && x.product ? `<a class="rv__product" href="product.html?id=${encodeURIComponent(x.productId)}">${escHtml(x.product)} →</a>` : ""}
          </article>`).join("")
        : `<article class="rv__card rv__card--empty" style="--n:#fff1a8;--tilt:-1.5deg">
            <p class="hand rv__emptytitle">${product ? "No reviews yet!" : "Be the first one here!"}</p>
            <p class="rv__text">${product ? "Bought this? Tell others how it turned out. It takes a minute." : "Ordered from us? Tell others how it went. It takes a minute."}</p>
          </article>`;
      box.hidden = false;
      slider(items.length);
      // the product page shows the rating under the title, like the big shops
      if (product && items.length) window.dispatchEvent(new CustomEvent("mmp:rating", { detail: { product, average, count } }));
    }
    // reviews swipe sideways like a carousel: arrows, dots, and snap to each note
    function slider(n) {
      let nav = $("[data-rv-nav]", box);
      if (n < 2) { if (nav) nav.hidden = true; list.classList.remove("is-slider"); return; }
      list.classList.add("is-slider");
      if (!nav) {
        nav = document.createElement("div"); nav.className = "rv__nav"; nav.setAttribute("data-rv-nav", "");
        nav.innerHTML = `<button type="button" class="rv__arrow" data-rv-go="-1" aria-label="Previous reviews">‹</button><div class="rv__dots" data-rv-dots></div><button type="button" class="rv__arrow" data-rv-go="1" aria-label="More reviews">›</button>`;
        list.after(nav);
        $$("[data-rv-go]", nav).forEach((b) => b.addEventListener("click", () => {
          const card = list.querySelector(".rv__card"), step = card ? card.getBoundingClientRect().width + 24 : list.clientWidth;
          list.scrollBy({ left: step * Number(b.dataset.rvGo), behavior: "smooth" });
        }));
        list.addEventListener("scroll", () => requestAnimationFrame(paint), { passive: true });
        addEventListener("resize", () => paint(), { passive: true });
      }
      nav.hidden = false;
      const dots = $("[data-rv-dots]", nav);
      dots.innerHTML = Array.from({ length: n }, (_, i) => `<button type="button" class="rv__dot" aria-label="Review ${i + 1}" data-rv-dot="${i}"></button>`).join("");
      $$("[data-rv-dot]", dots).forEach((d) => d.addEventListener("click", () => {
        const c = list.children[Number(d.dataset.rvDot)]; if (c) list.scrollTo({ left: c.offsetLeft - list.offsetLeft - 8, behavior: "smooth" });
      }));
      paint();
      function paint() {
        const cards = [...list.children], mid = list.scrollLeft + list.clientWidth / 2;
        let on = 0, best = Infinity;
        cards.forEach((c, i) => { const d = Math.abs(c.offsetLeft - list.offsetLeft + c.offsetWidth / 2 - mid); if (d < best) { best = d; on = i; } });
        $$("[data-rv-dot]", dots).forEach((d, i) => d.classList.toggle("is-on", i === on));
        const [prev, next] = $$("[data-rv-go]", nav);
        prev.disabled = list.scrollLeft < 8; next.disabled = list.scrollLeft + list.clientWidth >= list.scrollWidth - 8;
      }
    }
    if (formsOn()) {
      fetch(CONFIG.forms.endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ form: "reviews", product }) })
        .then((x) => x.json()).then(show).catch(() => show(null));
    } else show(null);

    $$("[data-rv-sort]", box).forEach((b) => b.addEventListener("click", () => {
      order = b.dataset.rvSort;
      $$("[data-rv-sort]", box).forEach((x) => { const on = x === b; x.classList.toggle("is-on", on); x.setAttribute("aria-pressed", String(on)); });
      show(null); list.scrollTo({ left: 0, behavior: "smooth" });
    }));
    // an optional photo with the review: uploaded first, shown once we approve the review
    const photoIn = $("[data-rv-photo]", form), photoName = $("[data-rv-photoname]", form);
    photoIn?.addEventListener("change", async () => {
      const f = photoIn.files[0]; photoId = "";
      if (!f) { photoName.textContent = "Show us your print in its new home"; return; }
      if (!formsOn()) { photoName.textContent = "Photos can't be added right now."; return; }
      photoName.textContent = "Uploading " + f.name + "…";
      try {
        const small = await shrinkPhoto(f);
        const res = await fetch(CONFIG.forms.endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ form: "photo", name: small === f ? f.name : f.name.replace(/\.[^.]+$/, "") + ".jpg", data: await toBase64(small), product: "review", website: honeypot(form) }) }).then((x) => x.json());
        if (res && res.ok) { photoId = res.id; photoName.textContent = "📷 " + f.name + " added ✓"; } else photoName.textContent = (res && res.message) || "The photo didn't upload.";
      } catch (e) { photoName.textContent = "The photo didn't upload. Please try again."; }
    });
    toggle?.addEventListener("click", () => {
      form.hidden = !form.hidden;
      toggle.setAttribute("aria-expanded", String(!form.hidden));
      if (!form.hidden) $("input[name=name]", form)?.focus();
    });
    const MOODS = ["", "Oops 😕", "Hmm, okay 😐", "Pretty good 🙂", "Nice! 😊", "Loved it! 🤩"], mood = $("[data-rv-mood]", form);
    function paintStars() {
      $$("[data-star]", form).forEach((x) => { const n = Number(x.dataset.star); x.classList.toggle("is-on", n === rating); x.classList.toggle("is-dim", rating > 0 && n !== rating); x.setAttribute("aria-checked", String(n === rating)); });
      if (mood) mood.textContent = MOODS[rating] || "";
    }
    // from the Track page ("How did it turn out?"): open the form with that face picked and the order number filled in
    const sp = new URLSearchParams(location.search), pre = Number(sp.get("rate"));
    let tries = 0;
    if (pre >= 1 && pre <= 5) (function openWhenShown() {
      if (box.hidden && tries++ < 30) { setTimeout(openWhenShown, 300); return; }
      if (form.hidden) toggle?.click();
      $(`[data-star="${pre}"]`, form)?.click();
      const rf = $('input[name="ref"]', form); if (rf && sp.get("ref")) rf.value = sp.get("ref").toUpperCase().slice(0, 12);
      try { const lo = JSON.parse(localStorage.getItem("mmp-orders") || "[]").find((x) => x.ref === sp.get("ref")); if (lo) { const ph = $('input[name="phone"]', form); if (ph && !ph.value) ph.value = lo.phone; } } catch (e) { /* ignore */ }
      form.scrollIntoView({ behavior: "smooth", block: "center" });
    })();
    $$("[data-star]", form).forEach((b) => b.addEventListener("click", () => {
      rating = Number(b.dataset.star);
      paintStars();
      b.classList.remove("is-pop"); void b.offsetWidth; b.classList.add("is-pop");   // a little bounce on the star you tapped
    }));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const hint = $("[data-rv-hint]", form), btn = $("button[type=submit]", form), f = new FormData(form);
      const name = String(f.get("name") || "").trim(), text = String(f.get("text") || "").trim();
      if (name.length < 2) { setHint(hint, "Please add your name.", true); return; }
      if (!rating) { setHint(hint, "Tap a face to rate it.", true); return; }
      if (text.length < 10) { setHint(hint, "Write a few words about it.", true); return; }
      if (!formsOn()) { setHint(hint, "Reviews aren't open right now. Please WhatsApp us instead.", true); return; }
      setHint(hint, ""); busy(btn, true, "Sending…");
      try {
        const res = await fetch(CONFIG.forms.endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({
          form: "review", product, name, rating, text, photo: photoId, ref: String(f.get("ref") || "").trim(), phone: String(f.get("phone") || "").trim(), website: honeypot(form) }) }).then((x) => x.json());
        if (res && res.ok) {
          form.reset(); rating = 0; photoId = ""; paintStars(); if (photoName) photoName.textContent = "Show us your print in its new home";
          form.hidden = true; toggle?.setAttribute("aria-expanded", "false");
          toast({ kind: "ok", icon: "🙏", title: "Thank you for your review!", text: "It will show here once we've read it.", timeout: 8000 });
        } else setHint(hint, (res && res.message) || "That didn't go through. Please try again.", true);
      } catch (err) { setHint(hint, "No connection. Please try again.", true); }
      finally { busy(btn, false); }
    });
  });
}

/* =========================================================
   Festive themes (the app picks one: More → Website → Festive theme)
   Each season changes the colours, the page background, a gentle animation, Proto's outfit,
   a decoration under the menu and a greeting. "auto" follows the calendar below.
   ========================================================= */
const SEASONS = {
  winter:    { hi: ["Sardi aa gayi! Garam chai aur garam prints ☕", "Winter's here! Hot chai, fresh prints ☕"], fx: "snow", garland: "", outfit: "beanie" },
  christmas: { hi: ["Merry Christmas! 🎄 Santa bhi 3D print karwata hai", "Merry Christmas! 🎄 Even Santa orders 3D prints"], fx: "snow", garland: "lights", outfit: "santa", flyer: "santa" },
  newyear:   { hi: ["Happy New Year! 🎉 Naye saal, naye ideas", "Happy New Year! 🎉 New year, new ideas"], fx: "confetti", garland: "bunting", outfit: "party", fireworks: true },
  valentine: { hi: ["Pyaar bhi print hota hai 💝 Couple gifts dekho", "Love, printed 💝 Check out couple gifts"], fx: "hearts", garland: "hearts", outfit: "hearts" },
  holi:      { hi: ["Happy Holi! 🎨 Rang barse, prints barse", "Happy Holi! 🎨 Colours everywhere"], fx: "gulal", garland: "", outfit: "holi" },
  tiranga:   { hi: ["Jai Hind! 🇮🇳 Made in India, printed in India", "Jai Hind! 🇮🇳 Made and printed in India"], fx: "tricolour", garland: "tricolour", outfit: "flag", flyer: "kite" },
  rakhi:     { hi: ["Happy Raksha Bandhan! 🪢 Bhai-behen ke liye gifts", "Happy Raksha Bandhan! 🪢 Gifts for siblings"], fx: "petals", garland: "marigold", outfit: "rakhi" },
  ganesh:    { hi: ["Ganpati Bappa Morya! 🌼", "Ganpati Bappa Morya! 🌼"], fx: "petals", garland: "marigold", outfit: "garland" },
  navratri:  { hi: ["Navratri ki shubhkamnayein! 💃 Garba time", "Happy Navratri! 💃 Garba time"], fx: "sparkle", garland: "marigold", outfit: "dandiya" },
  diwali:    { hi: ["Happy Diwali! 🪔 Roshni aur mithaas bhari ho", "Happy Diwali! 🪔 Light, sweets and good prints"], fx: "diya", garland: "lights", outfit: "diya", fireworks: true },
  eid:       { hi: ["Eid Mubarak! 🌙", "Eid Mubarak! 🌙"], fx: "stars", garland: "lanterns", outfit: "moon", flyer: "lantern" },
};
// "auto": [season, from, to] in India time (mm-dd for every year, or full dates for festivals that move)
const SEASON_CAL = [
  ["newyear", "12-28", "01-03"], ["christmas", "12-15", "12-27"], ["tiranga", "01-20", "01-27"], ["tiranga", "08-10", "08-16"],
  ["valentine", "02-07", "02-15"],
  ["holi", "2027-03-16", "2027-03-23"], ["holi", "2028-03-05", "2028-03-12"],
  ["eid", "2027-03-08", "2027-03-12"], ["eid", "2028-02-25", "2028-02-29"],
  ["rakhi", "2027-08-12", "2027-08-18"], ["rakhi", "2028-08-01", "2028-08-06"],
  ["ganesh", "2027-09-01", "2027-09-14"], ["ganesh", "2028-08-20", "2028-09-02"],
  ["navratri", "2027-09-30", "2027-10-09"], ["navratri", "2028-09-19", "2028-09-28"],
  ["diwali", "2027-10-20", "2027-11-01"], ["diwali", "2028-10-08", "2028-10-20"],
  ["winter", "12-01", "02-28"],
];
function seasonFor(date) {
  const iso = new Date(date.getTime() + 330 * 60000).toISOString().slice(0, 10), md = iso.slice(5);
  for (const [s, a, b] of SEASON_CAL) {
    if (a.length === 10 ? iso >= a && iso <= b : a <= b ? md >= a && md <= b : md >= a || md <= b) return s;
  }
  return "";
}
// what the page looked like last time, read by the tiny script in <head> so the next page paints in the right colours at once
function saveLook(patch) { try { const o = Object.assign(JSON.parse(localStorage.getItem("mmp-look") || "{}"), patch); localStorage.setItem("mmp-look", JSON.stringify(o)); } catch (e) { /* private mode */ } }
function seasonSaved() { let s = ((siteCfg() || {}).season || "").trim(); if (s === "auto") s = seasonFor(new Date()); return SEASONS[s] ? s : ""; }
function seasonNow() {
  let s = ((siteCfg() || {}).season || "").trim();
  // ?season=diwali previews one in this tab (it stays while you click around); ?season=off ends the preview
  const q = /[?&]season=([a-z]+)/.exec(location.search);
  try { if (q) { if (q[1] === "off") sessionStorage.removeItem("mmp-season"); else sessionStorage.setItem("mmp-season", q[1]); } const pv = sessionStorage.getItem("mmp-season"); if (pv) s = pv; } catch (e) { if (q) s = q[1]; }
  if (s === "auto") s = seasonFor(new Date());
  return SEASONS[s] ? s : "";
}

/* Proto's outfits, drawn in his own picture (120 × 110, head top at y 14–26, arms end near x 10 / 110, y 36) */
const OUTFITS = {
  santa: `<path d="M24 22C40 0 70-14 96-12c6 1 8 6 6 10l-4 14z" fill="#D6262E" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/><rect x="18" y="12" width="92" height="14" rx="7" fill="#fff" stroke="var(--ink)" stroke-width="3"/><circle cx="102" cy="-10" r="8" fill="#fff" stroke="var(--ink)" stroke-width="3"/>`,
  beanie: `<path d="M26 22c0-26 18-36 40-36s40 10 40 36z" fill="#3E7BD6" stroke="var(--ink)" stroke-width="3"/><path d="M40-6v24M54-12v30M68-14v32M82-12v30M96-4v22" stroke="rgba(255,255,255,.45)" stroke-width="3"/><rect x="20" y="12" width="92" height="13" rx="6" fill="#fff" stroke="var(--ink)" stroke-width="3"/><circle cx="66" cy="-16" r="8" fill="#fff" stroke="var(--ink)" stroke-width="3"/><path d="M18 84h84v12H18z" fill="#D6262E" stroke="var(--ink)" stroke-width="3"/><path d="M80 94l4 16h12l-4-16" fill="#D6262E" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/><path d="M30 84v12M44 84v12M58 84v12M72 84v12" stroke="rgba(255,255,255,.5)" stroke-width="3"/>`,
  party: `<path d="M46 18 66-26 86 18z" fill="#7A3FE6" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/><path d="M52 6l26-4M57-6l18-3" stroke="#FFD23F" stroke-width="4" stroke-linecap="round"/><circle cx="66" cy="-28" r="6" fill="#FFD23F" stroke="var(--ink)" stroke-width="3"/><path d="M40 18c10 4 42 4 52 0" fill="none" stroke="var(--ink)" stroke-width="3"/>`,
  hearts: `<path d="M48 16c-2-10-8-18-14-24M78 16c2-10 8-18 14-24" fill="none" stroke="var(--ink)" stroke-width="3" stroke-linecap="round"/><path class="sx-bob" d="M34-8c-4-6-14-2-10 6l10 10 10-10c4-8-6-12-10-6z" fill="#E5336B" stroke="var(--ink)" stroke-width="2.5"/><path class="sx-bob sx-bob--2" d="M92-8c-4-6-14-2-10 6l10 10 10-10c4-8-6-12-10-6z" fill="#E5336B" stroke="var(--ink)" stroke-width="2.5"/>`,
  holi: `<circle cx="36" cy="38" r="7" fill="#FF3D8B" opacity=".75"/><circle cx="88" cy="74" r="8" fill="#22B8CF" opacity=".7"/><circle cx="80" cy="34" r="5" fill="#FFC107" opacity=".8"/><circle cx="30" cy="80" r="6" fill="#4CAF50" opacity=".7"/><circle cx="62" cy="22" r="6" fill="#9C27B0" opacity=".7"/>`,
  flag: `<path d="M110 36V-14" stroke="var(--ink)" stroke-width="3" stroke-linecap="round"/><g class="sx-wave"><path d="M110-14h30v10h-30z" fill="#FF9933"/><path d="M110-4h30v10h-30z" fill="#fff"/><path d="M110 6h30v10h-30z" fill="#138808"/><circle cx="125" cy="1" r="3.2" fill="none" stroke="#000080" stroke-width="1.6"/><path d="M110-14h30v30h-30z" fill="none" stroke="var(--ink)" stroke-width="2"/></g>`,
  rakhi: `<path d="M100 44c6 2 12 2 16-1" stroke="#E4572E" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="108" cy="44" r="8" fill="#F2B400" stroke="var(--ink)" stroke-width="2.5"/><circle cx="108" cy="44" r="3.5" fill="#E4572E"/><path d="M104 52l-4 8M112 52l4 8" stroke="#E4572E" stroke-width="3" stroke-linecap="round"/>`,
  garland: `<path d="M60 30v9" stroke="#E4572E" stroke-width="4" stroke-linecap="round"/>${Array.from({ length: 9 }, (_, i) => { const x = 24 + i * 9.2, y = 86 + Math.sin(i / 8 * Math.PI) * 9; return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.6" fill="${i % 2 ? "#FFB000" : "#FF7A00"}" stroke="var(--ink)" stroke-width="1.8"/>`; }).join("")}`,
  dandiya: `<g class="sx-tap"><path d="M110 36 128 4" stroke="#D7266C" stroke-width="5" stroke-linecap="round"/><path d="M114 29l3-5M120 19l3-5" stroke="#F5A300" stroke-width="5"/></g><g class="sx-tap sx-tap--2"><path d="M10 36-8 4" stroke="#D7266C" stroke-width="5" stroke-linecap="round"/><path d="M6 29l-3-5M0 19l-3-5" stroke="#F5A300" stroke-width="5"/></g>`,
  diya: `<path d="M-6 34c2 8 26 8 28 0z" fill="#C8641E" stroke="var(--ink)" stroke-width="2.5" stroke-linejoin="round"/><path class="sx-flame" d="M8 33c-6-4-4-12 0-18 4 6 6 14 0 18z" fill="#FFB000" stroke="#FF6A00" stroke-width="1.5"/>${Array.from({ length: 9 }, (_, i) => { const x = 24 + i * 9.2, y = 86 + Math.sin(i / 8 * Math.PI) * 9; return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.4" fill="${i % 2 ? "#FFB000" : "#FF7A00"}" stroke="var(--ink)" stroke-width="1.8"/>`; }).join("")}`,
  moon: `<g class="sx-bob"><path d="M84-18a14 14 0 1 0 12 22 11 11 0 1 1-12-22z" fill="#F2C94C" stroke="var(--ink)" stroke-width="2.5"/><path d="M102-12l2 5 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1z" fill="#F2C94C" stroke="var(--ink)" stroke-width="1.5"/></g>`,
};

/* the animation: soft shapes drifting over the page, plus each festival's special moment
   (fireworks, Santa's sleigh, a kite…). Built to stay light: shapes are drawn once into small
   sprites and stamped each frame, the canvas works at 1× pixels, phones run at ~30 fps,
   it rests while the page scrolls on phones, and it stops when the tab is hidden. */
function seasonFx(kind, season, fireworks) {
  if (!kind || matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  const cv = document.createElement("canvas"); cv.className = "season-fx"; cv.setAttribute("aria-hidden", "true");
  document.body.appendChild(cv);
  const ctx = cv.getContext("2d", { alpha: true });
  const touch = matchMedia("(hover: none)").matches, small = innerWidth < 700;
  let W = 0, H = 0, raf = 0, stop = false, items = [], bursts = [], rockets = [], last = 0, scrollT = 0;
  const css = getComputedStyle(document.documentElement), acc = css.getPropertyValue("--accent").trim() || "#FF5A1F", mint = css.getPropertyValue("--mint").trim() || "#1FBF8F";
  const PAL = {
    confetti: ["#FF5A1F", "#FFD23F", "#7A3FE6", "#1FBF8F", "#3557FF", "#E5336B"], gulal: ["#FF3D8B", "#FFC107", "#22B8CF", "#4CAF50", "#9C27B0", "#FF7A00"],
    tricolour: ["#FF9933", "#FFFFFF", "#138808"], petals: ["#FF7A00", "#FFB000", "#FF9F1C"], sparkle: ["#FFD23F", "#FF3D8B", "#F5A300", acc], diya: ["#FFB000", "#FF7A00", "#FFD23F"],
    hearts: ["#E5336B", "#FF6F91", "#FF9AB5"], stars: ["#F2C94C", "#FFFFFF", mint], snow: ["#FFFFFF"],
  }[kind] || [acc];
  const N = Math.round(({ snow: 46, confetti: 34, hearts: 14, gulal: 10, tricolour: 28, petals: 22, sparkle: 22, diya: 14, stars: 20 }[kind] || 18) * (small ? .65 : 1));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  // sprites: each shape drawn once, then stamped (much cheaper than gradients every frame)
  const cache = new Map();
  const sprite = (type, color, r) => {
    const key = type + color + r;
    if (cache.has(key)) return cache.get(key);
    const s = Math.ceil(r * (type === "glow" || type === "cloud" ? 2.4 : 1.5)) * 2 + 4, c = document.createElement("canvas"); c.width = c.height = s;
    const g = c.getContext("2d"), m = s / 2; g.translate(m, m); g.fillStyle = color;
    if (type === "dot") { g.beginPath(); g.arc(0, 0, r, 0, 6.28); g.fill(); g.strokeStyle = "rgba(90,120,150,.4)"; g.lineWidth = .8; g.stroke(); }
    else if (type === "heart") { g.beginPath(); g.moveTo(0, r * .45); g.bezierCurveTo(-r * 1.5, -r * .5, -r * .6, -r * 1.6, 0, -r * .55); g.bezierCurveTo(r * .6, -r * 1.6, r * 1.5, -r * .5, 0, r * .45); g.fill(); }
    else if (type === "star") { g.beginPath(); for (let i = 0; i < 8; i++) { const rr = i % 2 ? r * .35 : r, an = i * Math.PI / 4; g.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); } g.closePath(); g.fill(); }
    else if (type === "petal") { g.beginPath(); g.ellipse(0, 0, r, r * .5, 0, 0, 6.28); g.fill(); }
    else if (type === "glow" || type === "cloud") { const k = type === "glow" ? r * 2.2 : r; const gr = g.createRadialGradient(0, 0, 0, 0, 0, k);
      if (type === "glow") { gr.addColorStop(0, "rgba(255,226,120,.95)"); gr.addColorStop(.3, color + "aa"); gr.addColorStop(1, color + "00"); } else { gr.addColorStop(0, color + "50"); gr.addColorStop(1, color + "00"); }
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, k, 0, 6.28); g.fill(); }
    cache.set(key, c); return c;
  };
  const SHAPE = { snow: "dot", hearts: "heart", sparkle: "star", stars: "star", petals: "petal", diya: "glow", gulal: "cloud" }[kind];
  const rises = kind === "hearts" || kind === "diya" || kind === "gulal";
  const make = (fresh) => {
    const r = kind === "gulal" ? Math.round(rnd(22, 40)) : kind === "snow" ? Math.round(rnd(2, 4)) : Math.round(rnd(4, 8));
    return { x: rnd(0, W), y: fresh ? (rises ? H + rnd(10, 60) : rnd(-60, -10)) : rnd(0, H), r,
      vy: (rises ? -1 : 1) * (kind === "snow" ? rnd(.35, .9) : kind === "sparkle" || kind === "stars" ? rnd(.05, .2) : rnd(.5, 1.2)), vx: rnd(-.3, .3), a: rnd(0, 6.28), va: rnd(-.03, .03),
      c: pick(PAL), t: rnd(0, 6.28), life: rnd(.45, 1) };
  };
  const fit = () => { W = innerWidth; H = innerHeight; cv.width = W; cv.height = H; };   // 1× pixels: soft shapes don't need more, and it's 4× less work
  fit(); addEventListener("resize", fit);
  items = Array.from({ length: N }, () => make(false));

  // special moments
  const BURST = ["#FFD23F", "#FF5A1F", "#FF3D8B", "#7A3FE6", "#1FBF8F", "#3557FF", "#FFFFFF"];
  const boom = (x, y, colours, n, speed) => { const c = pick(colours); for (let i = 0; i < n; i++) { const an = (i / n) * 6.28 + rnd(-.1, .1), sp = rnd(.5, 1) * speed;
    bursts.push({ x, y, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, life: 1, c: Math.random() < .25 ? pick(colours) : c, r: rnd(1.6, 2.8) }); } };
  const launch = () => { if (document.hidden || stop) return; rockets.push({ x: rnd(W * .15, W * .85), y: H + 10, vy: -rnd(7, 9.5), tx: rnd(H * .12, H * .4), c: pick(BURST) }); };
  let fwT = 0;
  if (fireworks) { const loop = () => { launch(); if (Math.random() < .4) setTimeout(launch, 350); fwT = setTimeout(loop, rnd(3500, 6500)); }; fwT = setTimeout(loop, 1500); }
  // a tap anywhere leaves a little festive puff where the finger was (it never blocks the tap itself)
  const TAP = { holi: PAL, valentine: ["#E5336B", "#FF8FAB"], diwali: ["#FFD23F", "#FF7A00", "#FFB000"], newyear: BURST, christmas: ["#FFFFFF", "#C8102E", "#1E7B4F"], navratri: PAL, tiranga: ["#FF9933", "#FFFFFF", "#138808"] };
  const onTap = (e) => { if (!TAP[season] || e.target.closest("input,textarea,select,.guide,.pickmenu,.ssort")) return; boom(e.clientX, e.clientY, TAP[season], season === "holi" ? 26 : 14, season === "holi" ? 3.4 : 2.4); };
  document.addEventListener("pointerdown", onTap, { passive: true });

  const onScroll = () => { scrollT = performance.now(); };
  if (touch) addEventListener("scroll", onScroll, { passive: true });
  const frameGap = touch || small ? 32 : 15;   // ~30 fps on phones, ~60 on computers

  const tick = (now) => {
    if (stop) return;
    raf = requestAnimationFrame(tick);
    if (now - last < frameGap) return;
    if (touch && now - scrollT < 160) return;            // rest while the thumb is scrolling: scrolling stays buttery
    const k = Math.min(2.5, (now - last) / 16.7); last = now;
    ctx.clearRect(0, 0, W, H);
    for (const p of items) {
      p.t += .04 * k; p.a += p.va * k; p.y += p.vy * k; p.x += (p.vx + Math.sin(p.t) * (kind === "snow" || kind === "petals" ? .45 : .2)) * k;
      if ((p.vy > 0 && p.y > H + 50) || (p.vy < 0 && p.y < -60) || p.x < -60 || p.x > W + 60) Object.assign(p, make(true));
      if (kind === "confetti" || kind === "tricolour") {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.globalAlpha = .9; ctx.fillStyle = p.c;
        const h = p.r / 2 * Math.abs(Math.cos(p.t)); ctx.fillRect(-p.r / 2, -h / 2, p.r, h);
        if (p.c === "#FFFFFF") { ctx.strokeStyle = "rgba(0,0,0,.15)"; ctx.strokeRect(-p.r / 2, -h / 2, p.r, h); }
        ctx.restore(); continue;
      }
      const sp = sprite(SHAPE, SHAPE === "dot" ? "#FFFFFF" : p.c, p.r);
      ctx.globalAlpha = kind === "hearts" ? .55 * p.life : kind === "sparkle" || kind === "stars" ? .35 + .6 * Math.abs(Math.sin(p.t)) : kind === "diya" ? .5 + .45 * Math.abs(Math.sin(p.t)) : kind === "snow" ? .9 : 1;
      if (SHAPE === "petal") { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.drawImage(sp, -sp.width / 2, -sp.height / 2); ctx.restore(); }
      else ctx.drawImage(sp, p.x - sp.width / 2, p.y - sp.height / 2);
    }
    // rockets and bursts
    for (let i = rockets.length - 1; i >= 0; i--) { const r = rockets[i]; r.y += r.vy * k; r.vy *= Math.pow(.985, k);
      ctx.globalAlpha = 1; ctx.fillStyle = "#FFE08A"; ctx.fillRect(r.x - 1, r.y, 2, 10);
      if (r.y < r.tx || r.vy > -1.5) { rockets.splice(i, 1); boom(r.x, r.y, BURST, small ? 34 : 48, rnd(3.2, 4.4)); } }
    for (let i = bursts.length - 1; i >= 0; i--) { const b = bursts[i]; b.x += b.vx * k; b.y += b.vy * k; b.vy += .045 * k; b.vx *= Math.pow(.985, k); b.life -= .016 * k;
      if (b.life <= 0) { bursts.splice(i, 1); continue; }
      ctx.globalAlpha = b.life; ctx.fillStyle = b.c; ctx.fillRect(b.x - b.r / 2, b.y - b.r / 2, b.r, b.r); }
    ctx.globalAlpha = 1;
  };
  const vis = () => { cancelAnimationFrame(raf); if (!document.hidden && !stop) raf = requestAnimationFrame(tick); };
  document.addEventListener("visibilitychange", vis);
  raf = requestAnimationFrame(tick);
  return () => { stop = true; clearTimeout(fwT); cancelAnimationFrame(raf); removeEventListener("resize", fit); removeEventListener("scroll", onScroll);
    document.removeEventListener("visibilitychange", vis); document.removeEventListener("pointerdown", onTap); cv.remove(); };
}

/* flying visitors: Santa's sleigh at Christmas, a kite on Republic / Independence Day, a lantern for Eid, a rocket at New Year */
const FLYERS = {
  santa: `<svg viewBox="0 0 260 70" aria-hidden="true"><g fill="none" stroke="#2a1a10" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
    <path d="M150 44H104M108 44l-18-6M30 44l40 0"/><g class="fl-legs"><path d="M18 40l-4 12M28 40l4 12M58 40l-4 12M68 40l4 12"/></g>
    <path d="M10 36c4-10 26-10 30 0z" fill="#9b6a3c"/><path d="M50 36c4-10 26-10 30 0z" fill="#9b6a3c"/><path d="M36 28l4-10 4 4M76 28l4-10 4 4" /><circle cx="40" cy="30" r="2.6" fill="#D6262E" stroke="none"/><circle cx="80" cy="30" r="2.6" fill="#D6262E" stroke="none"/></g>
    <path d="M150 50h96c6 0 8-6 4-10l-6-4H160z" fill="#C8102E" stroke="#2a1a10" stroke-width="2.4"/><path d="M146 58h104c6 0 8-4 6-8" fill="none" stroke="#D4A017" stroke-width="3" stroke-linecap="round"/>
    <rect x="198" y="18" width="26" height="22" rx="10" fill="#C8102E" stroke="#2a1a10" stroke-width="2.4"/><circle cx="211" cy="16" r="9" fill="#f6d2b8" stroke="#2a1a10" stroke-width="2.2"/><path d="M203 12c4-12 16-12 18-2l6-4" fill="#C8102E" stroke="#2a1a10" stroke-width="2.2"/><circle cx="228" cy="5" r="3.5" fill="#fff" stroke="#2a1a10" stroke-width="1.6"/><path d="M204 20c2 8 12 8 14 0" fill="#fff" stroke="#2a1a10" stroke-width="1.6"/>
    <rect x="172" y="26" width="18" height="16" rx="2" fill="#1E7B4F" stroke="#2a1a10" stroke-width="2"/><path d="M181 26v16M172 34h18" stroke="#FFD23F" stroke-width="2"/></svg>`,
  kite: `<svg viewBox="0 0 80 130" aria-hidden="true"><path d="M40 4 72 40 40 76 8 40z" fill="#FF9933" stroke="#2a1a10" stroke-width="2.4" stroke-linejoin="round"/><path d="M40 40 72 40 40 76 8 40z" fill="#138808"/><path d="M40 4 72 40H8z" fill="#FF9933"/><path d="M24 40h32" stroke="#fff" stroke-width="8"/><circle cx="40" cy="40" r="5" fill="none" stroke="#000080" stroke-width="2"/><path d="M40 4v72M8 40h64" stroke="#2a1a10" stroke-width="1.6"/><path d="M40 4 72 40 40 76 8 40z" fill="none" stroke="#2a1a10" stroke-width="2.4" stroke-linejoin="round"/><path class="fl-tail" d="M40 76c-8 12 8 20 0 32s8 14 2 20" fill="none" stroke="#2a1a10" stroke-width="1.6"/><path d="M34 92l6 4 6-4M34 110l6 4 6-4" fill="none" stroke="#FF9933" stroke-width="3"/></svg>`,
  lantern: `<svg viewBox="0 0 60 110" aria-hidden="true"><path d="M30 0v14" stroke="#7a5a1a" stroke-width="2"/><path d="M18 14h24l-4 8H22z" fill="#D4A017" stroke="#2a1a10" stroke-width="2"/><path d="M14 22h32c4 20 4 44 0 60H14c-4-16-4-40 0-60z" fill="#128C6E" stroke="#2a1a10" stroke-width="2.4"/><ellipse cx="30" cy="52" rx="9" ry="16" fill="#FFE08A" class="fl-glow"/><path d="M14 82h32l-6 10H20z" fill="#D4A017" stroke="#2a1a10" stroke-width="2"/><path d="M30 92v14" stroke="#D4A017" stroke-width="3" stroke-linecap="round"/></svg>`,
};
function seasonFlyer(type) {
  if (!type || !FLYERS[type] || matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  let t = 0, el = null, dead = false;
  const fly = () => {
    if (dead) return;
    if (!document.hidden) {
      el = document.createElement("div"); el.className = `season-flyer season-flyer--${type}`; el.innerHTML = FLYERS[type];
      el.style.setProperty("--y", Math.round(70 + Math.random() * Math.max(40, innerHeight * .25)) + "px");
      document.body.appendChild(el); el.addEventListener("animationend", () => el && el.remove(), { once: true });
    }
    t = setTimeout(fly, type === "santa" ? 22000 : 28000);
  };
  t = setTimeout(fly, 2500);
  return () => { dead = true; clearTimeout(t); $$(".season-flyer").forEach((e) => e.remove()); };
}

window.mmpSeasonTip = () => null;
function initSeasons() {
  const root = document.documentElement;
  let stopFx = () => {}, cur = null;
  const apply = () => {
    const s = seasonNow();
    if (s === cur) return;
    cur = s; stopFx(); saveLook({ season: seasonSaved() });
    $$(".season-garland, .season-hi").forEach((e) => e.remove());
    $$("#guide .sx-outfit").forEach((e) => e.remove());
    if (!s) { root.removeAttribute("data-season"); window.mmpSeasonTip = () => null; seasonTouches(""); renderFestive(); return; }
    const S = SEASONS[s];
    root.setAttribute("data-season", s);
    ["--accent", "--accent-ink", "--paper", "--paper-2", "--line", "--white"].forEach((v) => root.style.removeProperty(v));   // the season's colours win over a custom colour
    // under the menu: lights, bunting, marigolds…
    const nav = $(".nav");
    if (nav && S.garland) { const g = document.createElement("div"); g.className = `season-garland season-garland--${S.garland}`; g.setAttribute("aria-hidden", "true"); nav.appendChild(g); }
    // Proto dresses up
    const head = $("#guide .guide__head");
    if (head && OUTFITS[S.outfit]) head.insertAdjacentHTML("beforeend", `<g class="sx-outfit sx-${S.outfit}">${OUTFITS[S.outfit]}</g>`);
    // a hand-written greeting on the home page
    const h1 = $(".intro__copy h1, .hero__copy h1");
    if (h1) h1.insertAdjacentHTML("afterend", `<div class="season-hi"><p class="season-hi__t hand" data-hi="${escHtml(S.hi[0])}">${escHtml(S.hi[1])}</p></div>`);
    window.mmpSeasonTip = () => [S.hi[0], S.hi[1]];
    seasonTouches(s); renderFestive();
    const hiEl = $(".season-hi__t"); if (hiEl) { original.set(hiEl, hiEl.innerHTML); if (LANG !== "en") hiEl.innerHTML = hiEl.getAttribute("data-hi"); }
    if ((siteCfg() || {}).seasonFx === false) stopFx = () => {};
    else { const a = seasonFx(S.fx, s, !!S.fireworks), b = seasonFlyer(S.flyer); stopFx = () => { a(); b(); }; }
  };
  apply();
  addEventListener("mmp:site", apply);
}


/* ---------- Festive extras: gift row, "order by" date, festival offer, catch game, tab icon, share card ---------- */
const SEASON_META = {
  winter:    { emoji: "❄️", name: ["Sardi", "Winter"], gifts: ["Sardi ke gifts", "Winter picks"], catchE: "❄️", tags: ["winter", "gift", "lamp"] },
  christmas: { emoji: "🎄", name: ["Christmas", "Christmas"], gifts: ["Christmas gifts", "Christmas gifts"], catchE: "🎁", tags: ["christmas", "xmas", "santa", "gift"], day: ["12-25"] },
  newyear:   { emoji: "🎉", name: ["New Year", "New Year"], gifts: ["Naye saal ke gifts", "New Year gifts"], catchE: "🎉", tags: ["new year", "newyear", "party", "desk"], day: ["01-01"] },
  valentine: { emoji: "💝", name: ["Valentine's", "Valentine's"], gifts: ["Pyaar wale gifts", "Gifts for your person"], catchE: "💖", tags: ["valentine", "love", "couple", "lithophane", "name"], day: ["02-14"] },
  holi:      { emoji: "🎨", name: ["Holi", "Holi"], gifts: ["Holi ke rang", "Colourful picks"], catchE: "🎨", tags: ["holi", "colour", "color"], day: ["2027-03-22", "2028-03-11"] },
  tiranga:   { emoji: "🇮🇳", name: ["Tiranga", "Republic / Independence Day"], gifts: ["Desh ke liye", "Made in India picks"], catchE: "🪁", tags: ["india", "tiranga", "republic", "independence"], day: ["01-26", "08-15"] },
  rakhi:     { emoji: "🪢", name: ["Rakhi", "Raksha Bandhan"], gifts: ["Bhai-behen ke gifts", "Gifts for siblings"], catchE: "🪢", tags: ["rakhi", "raksha", "sibling", "brother", "sister", "name"], day: ["2027-08-17", "2028-08-05"] },
  ganesh:    { emoji: "🌼", name: ["Ganesh Chaturthi", "Ganesh Chaturthi"], gifts: ["Bappa ke liye", "For Bappa"], catchE: "🌼", tags: ["ganesh", "ganpati", "ganesha", "idol", "pooja"], day: ["2027-09-04", "2028-08-23"] },
  navratri:  { emoji: "💃", name: ["Navratri", "Navratri"], gifts: ["Navratri ke gifts", "Navratri picks"], catchE: "🌺", tags: ["navratri", "garba", "dandiya", "durga"], day: ["2027-09-30", "2028-09-19"] },
  diwali:    { emoji: "🪔", name: ["Diwali", "Diwali"], gifts: ["Diwali gifts", "Diwali gifts"], catchE: "🪔", tags: ["diwali", "deepawali", "lamp", "diya", "idol", "festive"], day: ["2026-11-08", "2027-10-29", "2028-10-17"] },
  eid:       { emoji: "🌙", name: ["Eid", "Eid"], gifts: ["Eid ke gifts", "Eid gifts"], catchE: "🌙", tags: ["eid", "ramadan", "lantern", "lamp"], day: ["2027-03-10", "2028-02-27"] },
};
const isoIN = (d) => new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 10);
// the next festival day (yyyy-mm-dd) on or after today, or ""
function seasonDay(s) {
  const m = SEASON_META[s]; if (!m || !m.day) return "";
  const today = isoIN(new Date()), y = +today.slice(0, 4);
  const all = m.day.flatMap((d) => d.length === 10 ? [d] : [`${y}-${d}`, `${y + 1}-${d}`]).filter((d) => d >= today).sort();
  return all[0] || "";
}
const niceDay = (iso) => new Date(iso + "T12:00:00+05:30").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
// "Order by Fri, 29 Oct to get it before Diwali", worked out from the delivery days the app sets
function seasonOrderBy(s) {
  const day = seasonDay(s); if (!day) return null;
  const days = (window.mmpDays && window.mmpDays()) || 10, by = new Date(new Date(day + "T12:00:00+05:30").getTime() - (days + 1) * 86400000);
  const today = isoIN(new Date()), byIso = isoIN(by), nm = SEASON_META[s].name;
  if (today > day) return null;
  const left = Math.round((new Date(byIso + "T12:00:00+05:30") - new Date(today + "T12:00:00+05:30")) / 86400000);
  return byIso >= today
    ? { ok: true, hi: `${nm[0]} se pehle chahiye? ${niceDay(byIso)} tak order karo${left <= 5 ? ` (${left ? left + " din baaki" : "aaj last din"})` : ""}`, en: `Want it before ${nm[1]}? Order by ${niceDay(byIso)}${left <= 5 ? ` (${left ? left + " day" + (left > 1 ? "s" : "") + " left" : "last day"})` : ""}` }
    : { ok: false, hi: `${nm[0]} ke baad pahunchega, phir bhi pyaara gift 🎁`, en: `It'll arrive after ${nm[1]}, still a lovely gift 🎁` };
}
// the festival offer the app picked (a coupon code); its words come from the shop's offers when it's shown there
function seasonOffer() {
  const code = String((siteCfg() || {}).seasonOffer || "").trim().toUpperCase(); if (!code) return null;
  const o = (window.mmpOffers ? mmpOffers() : []).find((x) => String(x.code).toUpperCase() === code);
  return { code, text: o ? o.text : "", min: o ? o.min : 0 };
}
function seasonProducts(s) {
  const m = SEASON_META[s]; if (!m) return [];
  const all = window.mmpLiveProducts || mmpFeed().products || [];
  const hit = (p) => { const hay = [p.title, p.category, ...(p.tags || [])].join(" ").toLowerCase(); return m.tags.some((t) => hay.includes(t)); };
  const strong = all.filter((p) => (p.tags || []).some((t) => m.tags.slice(0, 2).includes(String(t).toLowerCase())));
  return (strong.length >= 2 ? strong : all.filter(hit)).slice(0, 10);
}
const offerChip = (o) => o ? `<div class="sfest__offer"><span class="sfest__code mono">${escHtml(o.code)}</span><span>${escHtml(o.text || T("Festival offer", "Festival offer"))}${o.min ? ` · ₹${o.min}+` : ""}</span><button type="button" class="sfest__use" data-offer="${escHtml(o.code)}">${T("Use karo", "Use")}</button></div>` : "";
const orderByLine = (ob) => ob ? `<p class="sfest__by${ob.ok ? "" : " sfest__by--late"}"><span aria-hidden="true">${ob.ok ? "⏳" : "💌"}</span>${escHtml(T(ob.hi, ob.en))}</p>` : "";

let festiveKey = "";
function renderFestive() {
  const s = document.documentElement.dataset.season || "";
  const ob0 = s ? seasonOrderBy(s) : null, of0 = s ? seasonOffer() : null;
  const key = [s, JSON.stringify(ob0), JSON.stringify(of0), seasonProducts(s).map((p) => p.id + p.price).join(","), LANG, !!$(".season-hi")].join("|");
  if (key === festiveKey && (!s || $(".sfest, .sfest-bar"))) return;   // nothing changed: don't rebuild (no jumping)
  festiveKey = key;
  $$(".sfest, .sfest-bar").forEach((e) => e.remove());
  if (!s) return;
  const m = SEASON_META[s], ob = ob0, offer = of0;
  // home: under the greeting, the date and the offer
  const hi = $(".season-hi");
  if (hi && ob) hi.insertAdjacentHTML("beforeend", `<div class="sfest-bar">${orderByLine(ob)}</div>`);   // on the sticky note, under the greeting
  // a gift row on the home page and the shop
  const list = seasonProducts(s);
  const host = $("#picks") || $("#shopGrid")?.closest("section") || null;
  if (!host || !list.length) return;
  const sec = document.createElement("section");
  sec.className = "section sfest"; sec.setAttribute("aria-label", T(m.gifts[0], m.gifts[1]));
  sec.innerHTML = `<div class="wrap">
    <div class="sfest__head"><h2><span class="sfest__emoji" aria-hidden="true">${m.emoji}</span> ${escHtml(T(m.gifts[0], m.gifts[1]))}</h2>${orderByLine(ob)}</div>
    <div class="recent__strip sfest__strip">${list.map((p, i) => `<a class="rpol" href="${mmpHref(p)}" style="--t:${[-2.5, 2, -1.5, 3, -2, 1.5][i % 6]}deg">
      <span class="rpol__img">${p.thumbs && p.thumbs[0] ? `<img src="${escHtml(mmpLhw(p.thumbs[0], 360))}" alt="" loading="lazy" decoding="async">` : `<span aria-hidden="true">${m.emoji}</span>`}</span>
      <span class="rpol__t hand">${escHtml(p.title)}</span><span class="rpol__p">${inr(p.price)}${p.was > p.price ? ` <s>${inr(p.was)}</s>` : ""}</span></a>`).join("")}
      <a class="rpol rpol--gift" href="gift-cards.html" style="--t:2deg"><span class="rpol__img"><span aria-hidden="true">🎁</span></span><span class="rpol__t hand">${T("Gift card do", "Give a gift card")}</span><span class="rpol__p">${T("₹500 se", "from ₹500")}</span></a>
    </div>
    <div class="sfest__foot">${offerChip(offer)}<button type="button" class="sfest__game" data-season-game>🎮 ${T(`${m.catchE} pakdo, inaam jeeto`, `Catch the ${m.catchE}, win a treat`)}</button></div></div>`;
  host.parentNode.insertBefore(sec, host.id === "picks" ? host : host);
}
window.renderFestive = renderFestive;
addEventListener("mmp:site", renderFestive);
addEventListener("mmp:lang", renderFestive);

/* the catch game: Proto at the bottom, festive things falling; catch 10 in 30 seconds */
function seasonGame() {
  const s = document.documentElement.dataset.season || ""; if (!s) return;
  const m = SEASON_META[s], offer = seasonOffer(), GOAL = 10, TIME = 30;
  const d = document.createElement("div");
  d.className = "v3d sgame"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-label", T("Game", "Game"));
  d.innerHTML = `<div class="v3d__box sgame__box"><div class="v3d__top"><p class="v3d__title hand">🎮 ${T(`${GOAL} ${m.catchE} pakdo`, `Catch ${GOAL} ${m.catchE}`)}</p><button type="button" class="v3d__x" aria-label="${T("Band karo", "Close")}">✕</button></div>
    <div class="sgame__hud"><span>${m.catchE} <b data-score>0</b>/${GOAL}</span><span>⏱️ <b data-time>${TIME}</b>s</span></div>
    <div class="sgame__stage"><canvas></canvas><div class="sgame__msg" data-msg><p class="hand">${T("Ungli ya mouse se Proto ko left-right chalao", "Move Proto left and right with your finger or mouse")}</p><button type="button" class="btn btn--accent" data-go>▶ ${T("Shuru karo", "Start")}</button></div></div></div>`;
  document.body.appendChild(d); document.body.classList.add("v3d-on");
  const cv = $("canvas", d), ctx = cv.getContext("2d"), stage = $(".sgame__stage", d);
  let W = 0, H = 0, px = 0, items = [], score = 0, left = TIME, raf = 0, run = false, lastSpawn = 0, t0 = 0, last = 0;
  const fit = () => { W = stage.clientWidth; H = stage.clientHeight; cv.width = W; cv.height = H; px = px || W / 2; };
  fit();
  const close = () => { run = false; cancelAnimationFrame(raf); d.remove(); document.body.classList.remove("v3d-on"); removeEventListener("resize", fit); };
  $(".v3d__x", d).addEventListener("click", close);
  d.addEventListener("click", (e) => { if (e.target === d) close(); });
  const move = (e) => { const r = cv.getBoundingClientRect(); px = Math.max(30, Math.min(W - 30, e.clientX - r.left)); };
  cv.addEventListener("pointermove", move); cv.addEventListener("pointerdown", move); cv.style.touchAction = "none";
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#FF5A1F";
  const drawProto = () => { const y = H - 46; ctx.save(); ctx.translate(px, y);
    ctx.fillStyle = accent; ctx.strokeStyle = "#141414"; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(-28, -10, 56, 42, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#fff"; [-12, 12].forEach((x) => { ctx.beginPath(); ctx.arc(x, 6, 7, 0, 6.28); ctx.fill(); ctx.stroke(); });
    ctx.fillStyle = "#141414"; [-12, 12].forEach((x) => { ctx.beginPath(); ctx.arc(x + 2, 4, 3, 0, 6.28); ctx.fill(); });
    ctx.beginPath(); ctx.arc(0, 18, 6, 0.2, Math.PI - 0.2); ctx.stroke(); ctx.restore(); };
  const end = (won) => {
    run = false; cancelAnimationFrame(raf);
    const msg = $("[data-msg]", d); msg.hidden = false;
    msg.innerHTML = won
      ? `<p class="sgame__win hand">🎉 ${T("Jeet gaye!", "You did it!")}</p>${offer ? `<p>${T("Aapka inaam:", "Your treat:")}</p><div class="sfest__offer sfest__offer--big"><span class="sfest__code mono">${escHtml(offer.code)}</span><span>${escHtml(offer.text || T("Festival offer", "Festival offer"))}</span><button type="button" class="sfest__use" data-offer="${escHtml(offer.code)}">${T("Use karo", "Use")}</button></div>` : `<p>${T("Proto bahut khush hai 😄", "Proto is very proud 😄")}</p>`}
         <a class="btn btn--ghost btn--sm" href="shop.html">🛍️ ${T("Shop dekho", "See the shop")}</a>`
      : `<p class="hand sgame__win">${T(`${score} pakde! Phir try karo?`, `${score} caught! Try again?`)}</p><button type="button" class="btn btn--accent" data-go>🔁 ${T("Phir se", "Play again")}</button>`;
    const go = $("[data-go]", msg); if (go) go.addEventListener("click", start);
  };
  const tick = (now) => {
    if (!run) return;
    raf = requestAnimationFrame(tick);
    const k = Math.min(2.5, (now - last) / 16.7); last = now;
    left = Math.max(0, TIME - Math.floor((now - t0) / 1000)); $("[data-time]", d).textContent = left;
    if (now - lastSpawn > Math.max(420, 900 - score * 40)) { lastSpawn = now; items.push({ x: 20 + Math.random() * (W - 40), y: -20, v: 2.2 + Math.random() * 1.6 + score * .12, bad: Math.random() < .18 }); }
    ctx.clearRect(0, 0, W, H);
    ctx.font = "30px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji'"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; it.y += it.v * k;
      if (it.y > H - 66 && it.y < H - 26 && Math.abs(it.x - px) < 38) { items.splice(i, 1); if (it.bad) { score = Math.max(0, score - 1); } else score++; $("[data-score]", d).textContent = score; if (score >= GOAL) return end(true); continue; }
      if (it.y > H + 30) { items.splice(i, 1); continue; }
      ctx.fillText(it.bad ? "🧱" : m.catchE, it.x, it.y); }
    drawProto();
    if (left <= 0) end(false);
  };
  function start() { const msg = $("[data-msg]", d); msg.hidden = true; score = 0; items = []; $("[data-score]", d).textContent = 0; t0 = last = performance.now(); lastSpawn = 0; run = true; raf = requestAnimationFrame(tick); }
  $("[data-go]", d).addEventListener("click", start);
  addEventListener("resize", fit);
}
document.addEventListener("click", (e) => { if (e.target.closest("[data-season-game]")) seasonGame(); });

/* small touches: the tab icon and title, Proto's outfit on loaders */
let seasonTitleWas = null;
function seasonTouches(s) {
  const link = document.querySelector("link[rel='icon']");
  if (link && !link.dataset.was) link.dataset.was = link.href;
  if (seasonTitleWas == null) seasonTitleWas = document.title;
  const m = SEASON_META[s];
  if (!m) { if (link) link.href = link.dataset.was; document.title = seasonTitleWas; return; }
  if (link) link.href = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><text x='16' y='26' font-size='26' text-anchor='middle'>${m.emoji}</text></svg>`)}`;
  document.title = m.emoji + " " + seasonTitleWas;
}
window.mmpOutfitSvg = () => { const s = document.documentElement.dataset.season, S = SEASONS[s]; return S && OUTFITS[S.outfit] ? `<g class="sx-outfit" transform="translate(0 10)">${OUTFITS[S.outfit]}</g>` : ""; };

/* after an order: the greeting, and a festive card to share */
window.mmpSeasonThanks = () => {
  const s = document.documentElement.dataset.season || "", S = SEASONS[s], m = SEASON_META[s]; if (!S || !m) return "";
  return `<div class="sthanks"><p class="hand">${escHtml(T(S.hi[0], S.hi[1]))}</p><button type="button" class="btn btn--ghost btn--sm" data-season-card>📸 ${T("Festive card share karo", "Share a festive card")}</button></div>`;
};
async function seasonCard() {
  const s = document.documentElement.dataset.season || "", S = SEASONS[s], m = SEASON_META[s]; if (!S) return;
  const css = getComputedStyle(document.documentElement), acc = css.getPropertyValue("--accent").trim(), paper = css.getPropertyValue("--paper").trim(), ink = css.getPropertyValue("--ink").trim() || "#141414";
  const c = document.createElement("canvas"); c.width = c.height = 1080; const g = c.getContext("2d");
  g.fillStyle = paper; g.fillRect(0, 0, 1080, 1080);
  const gr = g.createRadialGradient(540, 420, 60, 540, 420, 620); gr.addColorStop(0, acc + "33"); gr.addColorStop(1, acc + "00"); g.fillStyle = gr; g.fillRect(0, 0, 1080, 1080);
  g.font = "120px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji'"; g.textAlign = "center"; g.textBaseline = "middle";
  [[140, 160], [940, 200], [180, 900], [920, 880]].forEach(([x, y], i) => { g.globalAlpha = .35; g.font = (70 + i * 10) + "px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji'"; g.fillText(m.emoji, x, y); });
  g.globalAlpha = 1; g.font = "230px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji'"; g.fillText(m.emoji, 540, 360);
  g.fillStyle = ink; g.font = "800 78px Inter, system-ui, sans-serif"; g.fillText("I just ordered from", 540, 600);
  g.fillStyle = acc; g.font = "800 96px Inter, system-ui, sans-serif"; g.fillText("MakeMeProto", 540, 700);
  g.fillStyle = ink; g.font = "500 44px Inter, system-ui, sans-serif"; g.fillText(S.hi[1].replace(/\s*[\u{1F300}-\u{1FAFF}\u2600-\u27BF]\uFE0F?/gu, "").slice(0, 46), 540, 800);
  g.font = "600 40px Inter, system-ui, sans-serif"; g.fillStyle = acc; g.fillText("makemeproto.com", 540, 960);
  const blob = await new Promise((r) => c.toBlob(r, "image/png")), file = new File([blob], "makemeproto-festive.png", { type: "image/png" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], text: "I just ordered from MakeMeProto " + m.emoji + " makemeproto.com" }); return; } catch (e) { if (e && e.name === "AbortError") return; } }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "makemeproto-festive.png"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
document.addEventListener("click", (e) => { if (e.target.closest("[data-season-card]")) seasonCard(); });

/* ---------- Colour theme switcher ---------- */
function initThemer() {
  const root = document.documentElement;
  const box = $("#themer");
  // "custom": one colour picked in the app; the page's tints are mixed from it
  const mix = (hex, base, k) => { const a = parseInt(hex.slice(1), 16), b = parseInt(base.slice(1), 16);
    const ch = (sh) => Math.round(((a >> sh) & 255) * k + ((b >> sh) & 255) * (1 - k));
    return "#" + ((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0"); };
  const CUSTOM_VARS = ["--accent", "--accent-ink", "--paper", "--paper-2", "--line", "--white"];
  const set = (name, announce) => {
    CUSTOM_VARS.forEach((v) => root.style.removeProperty(v));
    const acc = ((siteCfg() || {}).accent || "");
    if (name === "custom" && /^#[0-9a-f]{6}$/i.test(acc) && !seasonNow()) {
      root.removeAttribute("data-theme");
      [["--accent", acc], ["--accent-ink", mix(acc, "#000000", .78)], ["--paper", mix(acc, "#F7F5F0", .06)], ["--paper-2", mix(acc, "#EDE9E1", .12)],
       ["--line", mix(acc, "#DDD8CC", .18)], ["--white", mix(acc, "#FFFDF9", .02)]].forEach(([k, v]) => root.style.setProperty(k, v));
    } else if (name === "filament" || name === "custom") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", name);
    const vars = {}; CUSTOM_VARS.forEach((v) => { const x = root.style.getPropertyValue(v); if (x) vars[v] = x; });
    saveLook({ theme: name, vars: Object.keys(vars).length ? vars : null });
    $$("[data-theme-set]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.themeSet === name)));
    if (announce) window.dispatchEvent(new Event("mmp:theme"));
  };
  let saved = null;
  if (CONFIG.showThemeSwitcher) { try { saved = localStorage.getItem("mmp-theme"); } catch (e) {} }
  const appTheme = (siteCfg() || {}).theme;   // the app picks it (festivals); a visitor's own pick wins only when the switcher is on
  const THEMES = ["filament", "neem", "neela", "gulabi", "jamun", "custom"];
  set(saved || (THEMES.includes(appTheme) ? appTheme : CONFIG.theme), false);
  addEventListener("mmp:site", () => { const t = (siteCfg() || {}).theme; if (!saved && THEMES.includes(t)) set(t, true); });
  if (!box) return;
  if (!CONFIG.showThemeSwitcher) { box.remove(); return; }
  const toggle = $("#themerToggle");
  toggle.addEventListener("click", () => {
    const open = box.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", String(open));
  });
  $$("[data-theme-set]").forEach((b) => b.addEventListener("click", () => {
    set(b.dataset.themeSet, true);
    try { localStorage.setItem("mmp-theme", b.dataset.themeSet); } catch (e) {}
  }));
}

/* ---------- Website settings from the app: home words and picks, Our work, FAQs ---------- */
function initSiteSettings() {
  const page = document.body.dataset.page || "";
  const tag = $(".intro__tag"), tagWas = tag ? { text: tag.innerHTML, hi: tag.getAttribute("data-hi") } : null;
  const lhw = (u, w) => /^https:\/\/lh3\.googleusercontent\.com\//.test(u || "") ? String(u).replace(/=w\d+(-rw)?$/, "") + "=w" + w + "-rw" : u;
  const productHref = (p) => (p.page || p.slug) && (!/\.github\.io$/.test(location.hostname) || /[?&]sample=1\b/.test(location.search)) ? `shop/${encodeURIComponent(p.page || p.slug)}.html` : `product.html?id=${encodeURIComponent(p.id)}`;
  const draw = () => {
    const s = siteCfg();
    const home = (s && s.home) || {};
    // home: the line under the big title, a small offer note, and the picks strip
    if (tag && tagWas) {
      if (home.tagline) { tag.textContent = home.tagline; tag.removeAttribute("data-hi"); }
      else if (tag.textContent !== tagWas.text) { tag.innerHTML = tagWas.text; if (tagWas.hi) tag.setAttribute("data-hi", tagWas.hi); }
    }
    const offer = $("[data-site-offer]");
    if (offer) { offer.hidden = !home.offer; offer.textContent = home.offer ? "🎁 " + home.offer : ""; }
    const picks = $("[data-picks]"), grid = $("[data-picks-grid]");
    if (picks && grid) {
      let list = [];
      try { const c = JSON.parse(localStorage.getItem("mmp-shop") || "null"); list = (c && c.d && c.d.products) || []; } catch (e) { list = []; }
      const chosen = (home.featured || []).map((id) => list.find((p) => p.id === id)).filter(Boolean).slice(0, 8);
      picks.hidden = chosen.length < 2;
      grid.innerHTML = chosen.map((p) => `<a class="pcard" href="${productHref(p)}">
          <span class="pcard__top"><span class="pcard__media pmedia">${p.thumbs && p.thumbs[0]
            ? `<img src="${escHtml(lhw(p.thumbs[0], 400))}" alt="${escHtml(p.title)}" loading="lazy" decoding="async" onload="this.classList.add('is-in')">`
            : `<span class="pmedia__emoji" aria-hidden="true">🎁</span>`}</span></span>
          <span class="pcard__body">
            <span class="pcard__cat mono"><span>${escHtml(p.category || "")}</span></span>
            <span class="pcard__title">${escHtml(p.title)}</span>
            <span class="pcard__row"><span class="pcard__price">${inr(p.price)}</span></span>${p.was > p.price ? `<span class="psave"><s>${inr(p.was)}</s><span class="psave__off">${Math.round((1 - p.price / p.was) * 100)}% off</span></span>` : ""}
          </span>
        </a>`).join("");
    }
    // services: real photos in "What we can make"
    const work = (s && s.work) || [], gal = $("#work .gallery");
    if (gal && work.length) {
      if (!gal.dataset.was) gal.dataset.was = "1";
      gal.innerHTML = work.map((m, i) => `<figure class="tile polaroid tile--photo tile--${"abcdef"[i % 6]}"><a class="tile__art" href="${escHtml(m.url || m.thumb)}" target="_blank" rel="noopener"><img src="${escHtml(m.thumb)}" alt="${escHtml(m.title || "Our work")}" loading="lazy" decoding="async"></a>
        <figcaption><b>${escHtml(m.title || "")}</b>${m.caption ? `<span class="mono">${escHtml(m.caption.length > 60 ? m.caption.slice(0, 57) + "…" : m.caption)}</span>` : ""}</figcaption></figure>`).join("");
      $$("#work .hnote").forEach((n) => { n.style.display = "none"; });   // the "real photos coming soon" note
    }
    // guide: extra questions, each in its topic
    $$("[data-site-faq]").forEach((d) => d.remove());
    ((s && s.faqs) || []).forEach((f) => {
      const group = $(`#faq-${f.topic}`) || $("#faq-order");
      if (!group) return;
      const d = document.createElement("details");
      d.dataset.siteFaq = "";
      d.innerHTML = `<summary>${escHtml(f.q)}</summary><div class="faq__a">${String(f.a).split(/\n+/).filter(Boolean).map((x) => `<p>${escHtml(x)}</p>`).join("")}</div>`;
      group.appendChild(d);
    });
    if (s && s.contact) { applySiteContact(); applyConfig(); }
  };
  draw();
  addEventListener("mmp:site", draw);
  addEventListener("mmp:lang", () => { if (((siteCfg() || {}).home || {}).tagline) draw(); });
  if (page) { /* every page with these spots is handled above */ }
}

/* ---------- Page "prints" as you scroll ---------- */
function initProgress() {
  const bar = $("#progress");
  if (!bar) return;
  const update = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.setProperty("--p", max > 0 ? (scrollY / max).toFixed(4) : 0);
  };
  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", update);
  update();
}

/* ---------- Hero doodles drift with the mouse ---------- */
function initDoodles() {
  // every screen with doodles (and the home collage) drifts with the mouse
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  $$(".doodles").forEach((wrap) => {
    const sec = wrap.parentElement;
    sec.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      const r = sec.getBoundingClientRect();
      sec.style.setProperty("--mx", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      sec.style.setProperty("--my", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
    });
    sec.addEventListener("pointerleave", () => { sec.style.setProperty("--mx", 0); sec.style.setProperty("--my", 0); });
  });
  // phones: a gentle drift from tilting / scrolling instead of the mouse
  if (matchMedia("(hover: none)").matches) {
    addEventListener("scroll", () => {
      $$(".doodles").forEach((wrap) => {
        const sec = wrap.parentElement, r = sec.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight) return;
        sec.style.setProperty("--my", (-(r.top / innerHeight)).toFixed(3));
      });
    }, { passive: true });
  }
}

/* ---------- "Kiske liye?" tabs ---------- */
function initUses() {
  const tabs = $$(".uses__tab");
  if (!tabs.length) return;
  const box = $(".uses"), dots = $$(".uses__dots i");
  let idx = 0, auto = 0, touched = false;
  const select = (tab, focus) => {
    idx = tabs.indexOf(tab);
    tabs.forEach((t, i) => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      $("#" + t.getAttribute("aria-controls")).hidden = !on;
      dots[i]?.classList.toggle("on", on);
    });
    if (focus) tab.focus();
    box.classList.remove("tick"); void box.offsetWidth; if (!touched) box.classList.add("tick");
  };
  const next = (d = 1) => select(tabs[(idx + d + tabs.length) % tabs.length]);
  const stop = () => { touched = true; clearInterval(auto); box.classList.remove("tick"); box.classList.add("touched"); };
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => { stop(); select(t); });
    t.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      stop(); select(tabs[(i + d + tabs.length) % tabs.length], true);
    });
  });
  $("#usesNext")?.addEventListener("click", () => { stop(); next(); });
  dots.forEach((d, i) => d.addEventListener("click", () => { stop(); select(tabs[i]); }));
  // swipe left/right on the panel (phones)
  let sx = null;
  box.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") sx = e.clientX; });
  box.addEventListener("pointerup", (e) => {
    if (sx == null) return;
    const dx = e.clientX - sx; sx = null;
    if (Math.abs(dx) > 50 && !e.target.closest(".uses__tabs")) { stop(); next(dx < 0 ? 1 : -1); }
  });
  // gently show every option once, until the visitor picks one
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  select(tabs[0]);
  if (!reduce && "IntersectionObserver" in window) {
    new IntersectionObserver((en) => {
      clearInterval(auto);
      if (en[0].isIntersecting && !touched) { box.classList.add("tick"); auto = setInterval(() => (touched ? clearInterval(auto) : next()), 3600); }
    }, { threshold: 0.4 }).observe(box);
  }
}

/* ---------- "Kitne ka padega?" examples: same formula as the calculator ---------- */
function initExamples() {
  const paint = () => $$(".ex__price").forEach((el) => {
    el.textContent = priceText(quotePrice(el.dataset.mat, +el.dataset.grams, +el.dataset.qty || 1)).replace(" – ", "–");
  });
  paint();
  document.addEventListener("mmp:pricing", paint);
  $$(".ex__try").forEach((b) => b.addEventListener("click", () => {
    const grams = $("#manualGrams"), material = $("#material");
    material.value = b.dataset.mat;
    grams.value = b.dataset.grams;
    grams.dispatchEvent(new Event("input"));
    $("#quoteForm").scrollIntoView({ behavior: "smooth", block: "start" });
  }));
}

/* ---------- Before / after slider ---------- */
function initCompare() {
  const box = $("#compare");
  if (!box) return;
  const range = $(".compare__range", box);
  const set = (v) => { box.style.setProperty("--pos", v + "%"); box.classList.add("touched"); };
  range.addEventListener("input", () => set(range.value));
  // gentle hint animation once it comes into view
  if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const io = new IntersectionObserver((en) => {
      if (!en[0].isIntersecting) return;
      io.disconnect();
      let t0 = null;
      const step = (now) => {
        if (box.classList.contains("touched")) return;
        t0 ??= now;
        const p = (now - t0) / 1800;
        if (p >= 1) { box.style.setProperty("--pos", "50%"); return; }
        box.style.setProperty("--pos", (50 + Math.sin(p * Math.PI * 2) * 22).toFixed(1) + "%");
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, { threshold: 0.6 });
    io.observe(box);
  }
}

/* ---------- 3D Adda: community help ---------- */
/* ---------- home: the photos in the first screen are real products from the Shop ----------
   A random pick on every visit, from products that have a photo, each from a different category
   when possible. Shows the saved list at once (the Shop page keeps it), then checks the latest:
   the pick only changes if one of the products was removed. If nothing loads, the drawings stay. */
function initHeroProducts() {
  const snaps = $$(".intro__snaps .snap");
  if (!snaps.length) return;
  const KEY = "mmp-shop";
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; } return a; };
  const pick = (list) => {
    const pool = shuffle(list.filter((p) => p.thumbs && p.thumbs.length));
    const out = [], cats = new Set();
    // products picked in the app (More → Website → Home page) come first
    (((siteCfg() || {}).home || {}).featured || []).forEach((id) => { const p = pool.find((x) => x.id === id); if (p && out.length < snaps.length) { out.push(p); cats.add(p.category); } });
    pool.forEach((p) => { if (out.length < snaps.length && !cats.has(p.category)) { out.push(p); cats.add(p.category); } });
    pool.forEach((p) => { if (out.length < snaps.length && !out.includes(p)) out.push(p); });
    return out;
  };
  let chosen = [];
  const render = () => chosen.forEach((p, i) => {
    const a = snaps[i], art = $(".tile__art", a), cap = $(".snap__cap", a);
    a.href = (p.page || p.slug) && (!/\.github\.io$/.test(location.hostname) || /[?&]sample=1\b/.test(location.search)) ? `shop/${encodeURIComponent(p.page || p.slug)}.html` : `product.html?id=${encodeURIComponent(p.id)}`;
    a.classList.add("snap--product");
    art.innerHTML = `<img src="${escHtml(p.thumbs[0])}" alt="${escHtml(p.title)}" decoding="async" fetchpriority="${i ? "auto" : "high"}">`;
    cap.innerHTML = `<b>${escHtml(p.title)}</b><i class="mono">${inr(p.price)}${p.options && p.options.length ? "+" : ""}</i>`;
  });
  const show = (list, fresh) => {
    // keep what's on screen while those products still exist (no swapping as the page loads)
    const ids = new Set((list || []).filter((p) => p.thumbs && p.thumbs.length).map((p) => p.id));
    if (fresh && chosen.length && chosen.every((p) => ids.has(p.id))) {
      chosen = chosen.map((p) => list.find((x) => x.id === p.id));   // latest name, price and photo
      return render();
    }
    const next = pick(list || []);
    if (next.length < snaps.length) return;   // not enough photos yet: keep the drawings
    chosen = next;
    render();
  };
  try { const c = JSON.parse(localStorage.getItem(KEY) || "null"); if (c && c.d && Array.isArray(c.d.products)) show(c.d.products, false); } catch (e) { /* no storage */ }
  if (!(CONFIG.forms && CONFIG.forms.endpoint)) return;
  fetch(CONFIG.forms.endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ form: "products" }) })
    .then((r) => r.json())
    .then((d) => {
      if (!d || !d.ok || !Array.isArray(d.products)) return;
      try { localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), d })); } catch (e) { /* no storage */ }
      dispatchEvent(new Event("mmp:site"));
      show(d.products, true);
    })
    .catch(() => {});
}

function initAdda() {
  const btns = $$(".fix__btn");
  const out = $("#fixOut");
  if (btns.length && out) {
    const show = (b) => {
      btns.forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
      const tpl = $("#" + b.dataset.fix);
      out.innerHTML = tpl.innerHTML;
      out.classList.remove("pop"); void out.offsetWidth; out.classList.add("pop");
    };
    btns.forEach((b) => b.addEventListener("click", () => show(b)));
    show(btns[0]);
  }
  // Join button: invite link if you have one, otherwise a WhatsApp message
  const join = $("#addaJoin");
  if (join && CONFIG.community) { join.href = CONFIG.community; join.target = "_blank"; join.rel = "noopener"; join.removeAttribute("data-wa"); }
  // Ask form → WhatsApp
  const form = $("#addaForm");
  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    const topic = $("#addaTopic").value, q = $("#addaQ").value.trim();
    if (!q) { $("#addaQ").focus(); return; }
    const msg = waFormat("3D Adda question 🙋", [["Topic", topic], ["Question", q]]);
    window.open(waLink(msg), "_blank", "noopener");
  });
}

/* ---------- "Do dost": flip the polaroids and the sticky notes ---------- */
function initMakers() {
  $$(".maker").forEach((m) => {
    const flip = () => m.classList.toggle("is-flipped");
    m.addEventListener("click", (e) => { if (!e.target.closest("a")) flip(); });
    m.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === m) { e.preventDefault(); flip(); } });
  });
  $$(".note__btn").forEach((b) => b.addEventListener("click", () => b.parentElement.classList.toggle("is-flipped")));
}

/* ---------- Floating WhatsApp button: hide it while the hero's WhatsApp button is on screen ---------- */
function initWaFloat() {
  const fl = $(".wa-float"), heroWa = $(".hero__cta [data-wa]");
  if (!fl || !heroWa || !("IntersectionObserver" in window)) return;
  new IntersectionObserver((en) => fl.classList.toggle("is-hidden", en[0].isIntersecting)).observe(heroWa);
}

/* ---------- Proto the guide: dances in the corner, explains each section, shows how the printer works ---------- */
/* On phones Proto stays calm: parked half-hidden at the left edge, one hello per visit, talks again only when tapped,
   never wanders over the menu or the page, and isn't shown on the shopping pages that have their own sticky buttons. */
const protoCalm = () => matchMedia("(hover: none), (max-width: 760px)").matches;
function initGuide() {
  const g = $("#guide");
  if (!g) return;
  const calm = protoCalm();
  if (calm && /^(cart|checkout|ordered|product)$/.test(document.body.dataset.page || "")) { g.remove(); return; }
  if (calm) { g.classList.add("calm"); g.classList.remove("right", "g-drop"); }
  // phones: wherever the visitor last dropped him, he stays (saved for this visit)
  const POS = "mmp-proto-pos";
  if (calm) { try { const p = JSON.parse(sessionStorage.getItem(POS) || "null");
    if (p) { g.classList.add("free", "moved"); g.style.left = Math.min(innerWidth - 60, p.x) + "px"; g.style.top = Math.min(innerHeight - 70, Math.max(64, p.y)) + "px"; g.style.bottom = "auto"; g.style.right = "auto"; }
  } catch (e) { /* private mode */ } }
  const greeted = () => { try { return sessionStorage.getItem("mmp-proto-hi") === "1"; } catch (e) { return false; } };
  const text = $("#guideText"), cta = $("#guideCta"), bubble = $("#guideBubble");
  const P = () => window.mmpPrinter;
  const scrollToPrinter = () => P()?.el.scrollIntoView({ behavior: "smooth", block: "center" });
  // what Proto says in each section: [Hinglish, English, optional button]
  const TIPS = {
    hero: () => P()?.played()
      ? ["Mast! 🎉 Ab apna naam print karke dekho ✍️", "Nice! 🎉 Now print your own name ✍️", { hi: "✍️ Apna naam", en: "✍️ My name", run: () => { scrollToPrinter(); P()?.printName(); } }]
      : (matchMedia("(hover: none)").matches
        ? ["Psst! 👋 Main Proto. Printer pe tap karo, ya ye dabao 👇", "Psst! 👋 I'm Proto. Tap the printer, or tap here 👇"]
        : ["Psst! 👋 Main Proto. Printer pe mouse upar-neeche karo, ya ye dabao 👇", "Psst! 👋 I'm Proto. Move your mouse over the printer, or tap here 👇"]).concat([ { hi: "▶ Print karke dikhao", en: "▶ Show me a print", run: () => { scrollToPrinter(); setTimeout(() => P()?.print(), 400); } }]),
    services: ["Kuch bhi banwana ho, yahan se shuru karo 🛠️", "Whatever you need made, start here 🛠️"],
    make: ["Jo aap pe fit baithe, wahi chuno 👆", "Tap the one that sounds like you 👆"],
    intro: ["Neeche ek printer hai, khud chalake dekho 👇", "There's a printer just below, try it yourself 👇", { hi: "🖨️ Printer dikhao", en: "🖨️ Show me", run: () => $("#play")?.scrollIntoView({ behavior: "smooth" }) }],
    hello: ["WhatsApp sabse fast hai, try karo 💬", "WhatsApp is fastest, give it a try 💬"],
    "page-pricing": ["STL hai? Neeche daalo, price turant ⚡", "Got an STL? Drop it below for an instant price ⚡", { hi: "📂 STL chuno", en: "📂 Choose STL", run: () => $("#stlFile")?.click() }],
    "page-services": ["Apna kaam chuno, baaki hum sambhal lenge 🛠️", "Pick what you need, we'll handle the rest 🛠️"],
    "page-guide": ["Pehli baar print kar rahe ho? Yahan se shuru karo 📒", "First print? Start here 📒"],
    "page-community": ["Printer hai? Adda join karo, free help 🧡", "Got a printer? Join the Adda, free help 🧡"],
    "page-about": ["Hum dono se milo 👋 Polaroid pe tap karo", "Meet us both 👋 Tap a polaroid"],
    "page-careers": ["Pasand ka role chuno, apply karo 💼", "Pick a role and apply 💼"],
    "page-gifts": ["Amount chuno, message likho, ho gaya 🎁", "Pick an amount, add a note, done 🎁"],
    "page-track": ["Reference aur number daalo, main dhoondhta hoon 🔍", "Enter your reference and number, I'll find it 🔍"],
    "page-404": ["Main bhi dhoond raha hoon 🔍 Neeche wale links try karo!", "I'm looking for it too 🔍 Try the links below!"],
    "page-media": ["Koi bhi reel tap karo, yahin chalegi 🎬", "Tap any reel to play it right here 🎬"],
    "page-terms": ["Simple bhasha mein likha hai, padh lo 📜", "Written in plain words, have a read 📜"],
    "page-privacy": ["Aapka data safe hai, kabhi bechte nahi 🔒", "Your data is safe, we never sell it 🔒"],
    "page-contact": ["Form bharo, WhatsApp khul jaayega 💬", "Fill the form and WhatsApp opens 💬"],
    uses: ["Apna type chuno: student, startup, ghar… 👆", "Pick who you are: student, startup, home… 👆"],
    process: ["Sirf 4 steps. Main bhi aise hi bana tha 😎", "Just 4 steps. That's how I was made too 😎"],
    quote: ["STL hai? Daalo, price turant milega ⚡", "Got an STL? Drop it in for an instant price ⚡", { hi: "📂 STL chuno", en: "📂 Choose STL", run: () => $("#stlFile")?.click() }],
    prices: ["Ek keychain bhi sirf ₹300 😉", "Even one keychain is just ₹300 😉"],
    materials: ["Confused? PLA le lo, sabse easy 👍", "Not sure? Go with PLA, it's the easiest 👍"],
    fixer: ["Slider ko drag karo ← → 🔧", "Drag the slider ← → 🔧"],
    work: ["Real photos jaldi aa rahe hain 📸", "Real photos coming soon 📸"],
    makers: ["Polaroid pe tap karo, palat jaayega 🔄", "Tap a polaroid to flip it 🔄"],
    tips: ["Deepak ki diary padho, bahut kaam ki hai 📒", "Read Deepak's diary, it's gold 📒"],
    adda: ["Print fail? Problem chuno, fix dekho 🩺", "Print failed? Pick the problem, see the fix 🩺"],
    reviews: ["Pehla review aapka ho sakta hai ⭐", "The first review could be yours ⭐"],
    faq: ["Sawaal hai? Bindaas pucho 🙋", "Got questions? Ask away 🙋"],
  };
  const pageKey = $("#play") ? "intro" : $(".hero") ? "hero" : "page-" + (document.body.dataset.page || "");
  let shownKey = "", current = pageKey, quiet = false, hideT = 0, lastSaid = 0, dwellT = 0;
  const seen = new Set();
  // reading time: ~0.4 s a word + a calm buffer, between 6 and 15 seconds
  const readMs = (str, hasBtn) => Math.min(15000, Math.max(6000, str.split(/\s+/).length * 420 + 3500 + (hasBtn ? 3000 : 0)));
  function hide() { bubble.classList.remove("show"); window.mmpGuide?.rest(); }
  function say(key, force) {
    const tip = typeof TIPS[key] === "function" ? TIPS[key]() : TIPS[key];
    if (!tip || (quiet && !force)) return;
    if (calm && !force) { if (greeted()) return; try { sessionStorage.setItem("mmp-proto-hi", "1"); } catch (e) { /* private mode */ } }
    const msg = T(tip[0], tip[1]);
    text.textContent = msg;
    const btn = tip[2];
    cta.hidden = !btn;
    if (btn) { cta.textContent = T(btn.hi, btn.en); cta.onclick = () => { btn.run(); hide(); }; }
    window.mmpGuide?.wake();                       // come out of the corner…
    window.mmpGuide?.findSpot();                   // …and stand somewhere empty
    bubble.classList.remove("show"); void bubble.offsetWidth; bubble.classList.add("show");
    window.fitGuideBubble?.();
    g.classList.remove("hop"); void g.offsetWidth; g.classList.add("hop");
    seen.add(key); lastSaid = Date.now(); shownKey = key;
    clearTimeout(hideT);
    hideT = setTimeout(hide, readMs(msg, !!btn));
  }
  // don't keep the bubble open while the hand is busy with it
  bubble.addEventListener("pointerenter", () => clearTimeout(hideT));
  bubble.addEventListener("pointerleave", () => { clearTimeout(hideT); hideT = setTimeout(hide, 3500); });
  TIPS.season = () => window.mmpSeasonTip();
  let seasonSaid = false;
  $("#guideBot").addEventListener("click", () => { quiet = false; if (!seasonSaid && window.mmpSeasonTip()) { seasonSaid = true; say("season", true); return; } say(current, true); });
  $("#guideX").addEventListener("click", () => { quiet = true; hide(); });
  window.addEventListener("mmp:lang", () => { if (bubble.classList.contains("show")) say(current, true); });
  window.addEventListener("mmp:print", () => { g.classList.add("cheer"); hide(); window.mmpGuide?.wake(); });
  window.addEventListener("mmp:done", (e) => {
    g.classList.remove("cheer");
    if (current !== "hero") return;
    if (e.detail.model === "name") return;            // the name-ideas card takes over
    say("hero", true);
  });
  // which section is in the middle of the screen?
  const map = [[".intro", "intro"], ["#play", "hero"], ["#make", "make"], ["#ourwork", "work"], ["#hello", "hello"], ["#services", "services"], ["#uses", "uses"], ["#process", "process"], ["#quote", "quote"],
    ["#prices", "prices"], ["#materials", "materials"], ["#fixer", "fixer"], ["#work", "work"], ["#makers", "makers"],
    ["#tips", "tips"], ["#adda", "adda"], ["#reviews", "reviews"], ["#faq", "faq"], ["#contact", "contact"]];
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        const key = en.target.dataset.guide;
        if (key === current) return;
        current = key;
        if (shownKey === "intro" && key !== "intro" && bubble.classList.contains("show")) hide();   // that tip was about getting here
        g.classList.toggle("away", key === "contact");   // Proto goes "home" to the contact form
        clearTimeout(dwellT);
        if (calm) return;                                  // phones: no tips while scrolling; tap Proto to hear one
        if (key === "contact" || seen.has(key)) return;  // each tip once; tap Proto to hear it again
        // wait until the visitor actually stops on the section, and leave a gap after the last tip
        const wait = Math.max(1800, 5000 - (Date.now() - lastSaid));
        dwellT = setTimeout(() => { if (current === key && !bubble.classList.contains("show")) say(key); }, wait);
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    map.forEach(([sel, key]) => { const el = $(sel); if (el) { el.dataset.guide = key; io.observe(el); } });
  }
  // first tip: on laptops right away; on phones only once the printer is actually on screen
  const frameEl = $(".printer__frame");
  const firstTip = () => setTimeout(() => { if (!seen.has(pageKey) && (calm || current === pageKey)) say(pageKey); }, 2500);
  if (document.body.classList.contains("is-being-born")) addEventListener("mmp:born", () => { if (pageKey !== "hero") firstTip(); }, { once: true });
  else if (pageKey !== "hero") firstTip();
  else if (innerWidth > 860 || !frameEl || !("IntersectionObserver" in window)) setTimeout(() => say("hero"), 3000);
  else {
    const po = new IntersectionObserver((en) => {
      if (!en[0].isIntersecting) return;
      po.disconnect();
      setTimeout(() => { if (current === "hero" && !seen.has("hero")) say("hero"); }, 1200);
    }, { threshold: 0.6 });
    po.observe(frameEl);
  }
}

/* ---------- Proto's personality: greets, leans, winks, sleeps, gets tickled, can be dragged ---------- */
function initGuideFun() {
  const g = $("#guide"), bot = $("#guideBot"), hi = $("#guideHi");
  if (!g || !bot) return;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  let hiT = 0;
  const pop = (hiText, enText, ms = 1600) => {
    if ($("#guideBubble")?.classList.contains("show") && !g.classList.contains("dragging")) return;   // never talk over the tip bubble
    hi.textContent = T(hiText, enText);
    window.fitGuideBubble?.();
    hi.classList.remove("show"); void hi.offsetWidth; hi.classList.add("show");
    clearTimeout(hiT); hiT = setTimeout(() => hi.classList.remove("show"), ms);
  };
  const act = (cls, ms) => { g.classList.remove(cls); void g.offsetWidth; g.classList.add(cls); setTimeout(() => g.classList.remove(cls), ms); };

  /* hello on hover */
  const GREET = [["Namaste! 🙏", "Hello! 👋"], ["Arre, hello! 👋", "Hey there! 😄"], ["Kaise ho? 😄", "How's it going? 😄"], ["Hi hi! ✨", "Hi friend! ✨"]];
  bot.addEventListener("pointerenter", (e) => {
    if (e.pointerType === "touch" || g.classList.contains("sleep")) return;
    g.classList.add("greet");
    const [a, b] = pick(GREET); pop(a, b);
  });
  bot.addEventListener("pointerleave", () => g.classList.remove("greet"));

  /* lean toward the cursor, like he's curious */
  addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    const r = bot.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    g.style.setProperty("--lean", Math.max(-14, Math.min(14, dx / 35)).toFixed(1) + "deg");
    g.classList.toggle("near", Math.hypot(dx, dy) < 170);
  }, { passive: true });

  /* tickle: three quick taps */
  let taps = [];
  bot.addEventListener("click", () => {
    const now = Date.now();
    taps = taps.filter((t) => now - t < 1200); taps.push(now);
    if (taps.length >= 3) { taps = []; act("tickle", 1100); pop("Hehe, gudgudi! 😆", "Hehe, that tickles! 😆", 1800); }
  });

  /* fall asleep when you go quiet, wake up startled */
  let idleT = 0;
  const wake = () => {
    if (g.classList.contains("sleep")) { g.classList.remove("sleep"); act("startle", 700); pop("Oh! Main so nahi raha tha 😳", "Oh! I wasn't sleeping 😳", 2000); }
    clearTimeout(idleT); idleT = setTimeout(() => { g.classList.remove("greet"); g.classList.add("sleep"); }, 25000);
  };
  ["pointermove", "keydown", "scroll", "touchstart"].forEach((ev) => addEventListener(ev, wake, { passive: true }));
  wake();

  /* wobble when you scroll really fast */
  let lastY = scrollY, lastT = performance.now(), wobT = 0;
  addEventListener("scroll", () => {
    const now = performance.now(), v = Math.abs(scrollY - lastY) / Math.max(1, now - lastT);
    lastY = scrollY; lastT = now;
    if (v > 4 && now - wobT > 2500 && !g.classList.contains("away") && !g.classList.contains("calm")) { wobT = now; act("wobble", 900); pop("Woah, dheere! 🌀", "Whoa, slow down! 🌀", 1400); }
  }, { passive: true });

  /* little habits every few seconds: wink, look around, stretch, jump, spin */
  if (!reduce) {
    const HABITS = [["wink", 700], ["look", 1600], ["stretch", 900], ["jump", 700], ["spin", 900]];
    const habit = () => {
      if (!g.classList.contains("sleep") && !g.classList.contains("greet") && !g.classList.contains("dragging") && !document.hidden) {
        const [c, ms] = pick(HABITS); act(c, ms);
      }
      setTimeout(habit, 6000 + Math.random() * 6000);
    };
    setTimeout(habit, 5000);
  }

  /* smart placement: when he talks, stand where the bubble covers the least real content */
  let pinned = false, tuckT = 0;
  const IMPORTANT = ".job,.legal__toc,.faq__chips,.path,.play__title,.homecta__btns,.fixer__steps,.makeit,.snap,.chatmock,.intro__tag,h1,h2,h3,.hero__lead,.hero__nofile,.hero__chips,.section__head p,.section__sub,.eyebrow,.btn,.hero__cta,input,select,textarea,.printer__frame,.shelf,.spools,.printer__readout,.card,.ex,.mat,.uses__panel,.uses__tabs,.quote__result,.drop,.compare,.notebook,.maker,.note,.fix,.tile,summary,.step,.nameideas,.nametag,.review__card,.adda__card,.contact__form";
  function overlap(a, b) { const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); return w > 0 && h > 0 ? w * h : 0; }
  function findSpot() {
    if (pinned || g.classList.contains("calm") || g.classList.contains("dragging") || g.classList.contains("away")) return;
    const els = $$(IMPORTANT).map((e) => e.getBoundingClientRect()).filter((r) => r.bottom > 0 && r.top < innerHeight && r.width > 0);
    const bw = W(), bh = H(), bubW = Math.min(270, innerWidth - bw - 50), bubH = Math.max(110, bub.offsetHeight || 120);
    const cur = g.getBoundingClientRect();
    let best = null;
    const STACK_W = Math.min(240, innerWidth - 28);
    for (const right of [true, false]) {
      for (let y = 80; y <= innerHeight - bh - 20; y += 30) {
        const x = right ? innerWidth - bw - 14 : 14;
        const botR = { left: x, right: x + bw, top: y, bottom: y + bh };
        const layouts = [];
        // bubble beside him
        if (y <= innerHeight - bh - 110) {
          const drop = y < 260, by = drop ? y + 6 : y + bh - 26 - bubH, bx = right ? x - 12 - bubW : x + bw + 12;
          layouts.push({ mode: "beside", r: { left: bx, right: bx + bubW, top: by, bottom: by + bubH } });
        }
        // bubble stacked above or below him, along the screen edge
        const sx = right ? innerWidth - 14 - STACK_W : 14;
        if (y - 10 - bubH > 76) layouts.push({ mode: "above", r: { left: sx, right: sx + STACK_W, top: y - 10 - bubH, bottom: y - 10 } });
        if (y + bh + 10 + bubH < innerHeight - 8) layouts.push({ mode: "below", r: { left: sx, right: sx + STACK_W, top: y + bh + 10, bottom: y + bh + 10 + bubH } });
        for (const L of layouts) {
          let score = 0;
          for (const r of els) score += overlap(L.r, r) + overlap(botR, r) * 2;
          score += Math.abs(y - cur.top) * 3 + (right !== g.classList.contains("right") ? 1200 : 0) + (L.mode === "beside" ? 0 : 400);
          if (!best || score < best.score) best = { score, x, y, right, mode: L.mode };
        }
      }
    }
    if (!best) return;
    g.classList.add("snapping", "moved");
    g.style.right = "auto"; g.style.bottom = "auto";
    g.classList.toggle("right", best.right);
    g.classList.toggle("stack-above", best.mode === "above");
    g.classList.toggle("stack-below", best.mode === "below");
    requestAnimationFrame(() => { g.style.left = best.x + "px"; g.style.top = best.y + "px"; });
    setTimeout(() => { g.classList.remove("snapping"); fit(); }, 520);
  }
  /* when he isn't talking, he tucks half-way into the screen edge so he's out of your way */
  function rest() { clearTimeout(tuckT); tuckT = setTimeout(() => { if (!bub.classList.contains("show") && !g.matches(":hover") && !g.classList.contains("dragging")) g.classList.add("tucked"); }, 3500); }
  function wakeUp() { clearTimeout(tuckT); g.classList.remove("tucked"); }
  window.mmpGuide = { findSpot, rest, wake: wakeUp };
  bot.addEventListener("pointerenter", wakeUp);
  bot.addEventListener("pointerleave", rest);
  bot.addEventListener("focus", wakeUp);
  rest();

  /* keep both speech bubbles fully on screen, whichever side he's on */
  const bub = $("#guideBubble");
  function fit() {
    const r = bot.getBoundingClientRect(), right = g.classList.contains("right");
    const room = right ? r.left - 22 : innerWidth - r.right - 22;          // space beside him
    const stacked = g.classList.contains("stack-above") || g.classList.contains("stack-below");
    bub.style.maxWidth = (stacked ? Math.min(240, innerWidth - 28) : Math.max(150, Math.min(270, room))) + "px";
    g.classList.toggle("g-drop", r.top < 260);                                // near the top: bubble opens downward
    hi.classList.toggle("under", r.top < 60);
    const cx = r.left + r.width / 2, half = hi.offsetWidth / 2;          // unscaled size, so it's exact
    let shift = 0;
    if (cx - half < 6) shift = 6 - (cx - half);
    if (cx + half > innerWidth - 6) shift = innerWidth - 6 - (cx + half);
    hi.style.setProperty("--hx", shift + "px");
  }
  window.fitGuideBubble = fit;
  addEventListener("resize", () => {
    if (g.classList.contains("free")) {           // phones: keep his spot, just keep him on screen
      const r = g.getBoundingClientRect();
      g.style.left = Math.max(4, Math.min(innerWidth - W() - 4, r.left)) + "px"; g.style.top = Math.max(64, Math.min(innerHeight - H() - 8, r.top)) + "px";
    } else if (g.classList.contains("moved")) snap(false);
    fit();
  });

  /* drag him anywhere; he glides to the nearest side */
  let drag = null, justDragged = false;
  const W = () => bot.offsetWidth, H = () => bot.offsetHeight;
  function snap(animate = true) {
    const r = g.getBoundingClientRect();
    const right = r.left + W() / 2 > innerWidth / 2;
    const left = right ? innerWidth - W() - 14 : 14;
    const top = Math.max(80, Math.min(innerHeight - H() - 110, r.top));   // clear of the nav and the WhatsApp button
    g.classList.toggle("right", right);
    if (animate) g.classList.add("snapping");
    requestAnimationFrame(() => { g.style.left = left + "px"; g.style.top = top + "px"; });
    setTimeout(() => { g.classList.remove("snapping"); fit(); }, 520);
  }
  bot.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const r = g.getBoundingClientRect();
    drag = { x: e.clientX, y: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, moved: false, id: e.pointerId };
  });
  addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    if (!drag.moved) {
      drag.moved = true;
      const r = g.getBoundingClientRect();
      g.classList.add("dragging", "moved"); g.classList.remove("snapping", "tucked");
      if (g.classList.contains("calm")) g.classList.add("free");
      g.style.left = r.left + "px"; g.style.top = r.top + "px"; g.style.bottom = "auto"; g.style.right = "auto";
      bub.classList.remove("show");
      pop("Weee! 🎢", "Weee! 🎢", 4000);
      try { bot.setPointerCapture(e.pointerId); } catch (_) {}
    }
    g.style.left = Math.max(4, Math.min(innerWidth - W() - 4, e.clientX - drag.ox)) + "px";
    g.style.top = Math.max(64, Math.min(innerHeight - H() - 8, e.clientY - drag.oy)) + "px";
    if (g.classList.contains("free")) { try { sessionStorage.setItem("mmp-proto-pos", JSON.stringify({ x: parseInt(g.style.left, 10), y: parseInt(g.style.top, 10) })); } catch (_) {} }
    fit();
  });
  addEventListener("pointerup", (e) => {
    if (!drag) return;
    const moved = drag.moved; drag = null;
    if (!moved) return;
    justDragged = true; setTimeout(() => (justDragged = false), 50);
    g.classList.remove("dragging");
    pinned = true;                                   // the visitor chose this place; respect it
    g.classList.remove("stack-above", "stack-below");
    if (g.classList.contains("calm")) {              // phones: he stays exactly where he was dropped
      const r = g.getBoundingClientRect();
      g.classList.toggle("right", r.left + W() / 2 > innerWidth / 2);
      try { sessionStorage.setItem("mmp-proto-pos", JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top) })); } catch (_) {}
      fit();
    } else { snap(true); rest(); }
    act("land", 600); pop("Nayi jagah, mast! 😎", "Nice spot! 😎");
  });
  fit();
  bot.addEventListener("click", (e) => { if (justDragged) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}

/* ---------- Proto the cube: eyes follow you, says hi ---------- */
function initProto() {
  const proto = $("#proto");
  if (!proto) return;
  const pupils = $$(".proto__pupil");
  const bubble = $("#protoBubble");
  const linesHi = ["Hi! Main Proto hoon 👋", "Kya banwana hai? 🤔", "Form bharo na, please! 🙏", "Main bhi 3D printed hoon 😎", "Deepak & Bal Krishan se baat karo!"];
  const linesEn = ["Hi! I'm Proto 👋", "What do you want made? 🤔", "Fill in the form, please! 🙏", "I'm 3D printed too 😎", "Talk to Deepak & Bal Krishan!"];
  let k = 0;
  addEventListener("pointermove", (e) => {
    pupils.forEach((p) => {
      const r = p.parentNode.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1, m = Math.min(4.5, d / 40);
      p.setAttribute("transform", `translate(${(dx / d * m).toFixed(1)} ${(dy / d * m).toFixed(1)})`);
    });
  }, { passive: true });
  const say = () => {
    const lines = LANG === "en" ? linesEn : linesHi;
    k = (k + 1) % lines.length;
    bubble.textContent = lines[k];
    proto.classList.remove("is-bouncing"); void proto.offsetWidth; proto.classList.add("is-bouncing");
  };
  proto.addEventListener("click", say);
  $$("#contactForm input, #contactForm select, #contactForm textarea").forEach((el) =>
    el.addEventListener("focus", () => { proto.classList.add("is-peek"); }));
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((en) => en.forEach((x) => proto.classList.toggle("is-up", x.isIntersecting)),
      { threshold: 0.4 }).observe($("#contactForm"));
  } else proto.classList.add("is-up");
}

/* ---------- Home: glide between screen 1 (intro) and the next screen (usually the printer) on laptops ----------
   Scroll down from the intro → glides to the printer. Scroll up at the printer → glides back to the top.
   Everywhere else the page scrolls normally. Phones and small screens are never touched. */
function initScreens() {
  const play = $("#play"), intro = $(".intro");
  if (!play || !intro) return;
  const fits = matchMedia("(min-width: 861px) and (min-height: 640px) and (pointer: fine)");
  const navH = () => $(".nav")?.offsetHeight || 72;
  // the glide goes to whatever comes right after the intro (the festive gift row or recently viewed when they show, else the printer)
  const nextScreen = () => { let el = intro.nextElementSibling; while (el && (el.hidden || el.tagName !== "SECTION" || !el.offsetHeight)) el = el.nextElementSibling; return el || play; };
  const playTop = () => Math.round(nextScreen().getBoundingClientRect().top + scrollY - navH());
  let busy = false;
  const glide = (y) => {
    busy = true;
    scrollTo({ top: y, behavior: "smooth" });
    const t0 = performance.now();
    const done = () => (Math.abs(scrollY - y) < 2 || performance.now() - t0 > 1000) ? setTimeout(() => { busy = false; settle = true; }, 120) : requestAnimationFrame(done);
    requestAnimationFrame(done);
  };
  // a trackpad swipe keeps sending wheel events (momentum) after we glide: ignore them until the swipe ends
  let lastWheel = 0, settle = false;
  addEventListener("wheel", (e) => {
    if (!fits.matches || e.ctrlKey || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
    const now = performance.now(), gap = now - lastWheel; lastWheel = now;
    const pt = playTop(), y = scrollY;
    if (busy) { e.preventDefault(); settle = true; return; }
    if (settle) { if (gap < 220) { e.preventDefault(); return; } settle = false; }
    if (e.deltaY > 0 && y < pt - 4) { e.preventDefault(); glide(pt); }                  // intro → printer
    else if (e.deltaY < 0 && y > 4 && y <= pt + 4) { e.preventDefault(); glide(0); }    // printer → intro
  }, { passive: false });
  addEventListener("keydown", (e) => {
    if (!fits.matches || busy || e.target.closest("input, textarea, select, [contenteditable]")) return;
    const pt = playTop(), y = scrollY;
    const down = ["PageDown", "ArrowDown", " "].includes(e.key) && !e.shiftKey, up = ["PageUp", "ArrowUp"].includes(e.key) || (e.key === " " && e.shiftKey);
    if (down && y < pt - 4) { e.preventDefault(); glide(pt); }
    else if (up && y > 4 && y <= pt + 4) { e.preventDefault(); glide(0); }
  });
}

/* ---------- First visit: Proto is "born" out of the logo ----------
   The word "makemeproto" appears; the two o's of "proto" fly into place as his eyes while every other
   letter swirls into his body. He opens his eyes for the first time, yawns and stretches, looks around
   at the world, then flies to his corner and becomes the guide.
   Plays once per visitor (localStorage), never with reduced motion, and can always be skipped.
   Replay any time with ?intro in the address. */
function initBirth() {
  let seen = false;
  try { seen = localStorage.getItem("mmp-born") === "1"; } catch (e) {}
  const force = /[?&]intro\b/.test(location.search);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // only on the home page: shop, product and other pages open straight away (and count as seen)
  const home = !document.body.dataset.page || document.body.dataset.page === "index";
  if (!home && !force) { try { localStorage.setItem("mmp-born", "1"); } catch (e) {} return false; }
  if ((seen && !force) || (reduce && !force) || !Element.prototype.animate) return false;
  const remember = () => { try { localStorage.setItem("mmp-born", "1"); } catch (e) {} };

  document.body.classList.add("is-being-born");
  const letters = "makemeproto".split("");
  const eyeIdx = [8, 10];                       // the two o's in "proto"
  const eyeSvg = (x) => `<g class="born__eye" transform="translate(${x} 50)">
      <g class="born__ball"><circle r="10" fill="#fff"/><g class="born__look"><g class="born__track"><circle class="proto__pupil" r="4.5"/><circle class="born__shine" cx="-1.6" cy="-1.8" r="1.5"/></g></g></g>
      <path class="born__shut" d="M-8 0q8 6 16 0"/><path class="born__happy" d="M-8 3q8-10 16 0"/></g>`;
  const ov = document.createElement("div");
  ov.className = "born";
  ov.setAttribute("role", "dialog");
  ov.setAttribute("aria-label", "MakeMeProto intro");
  ov.innerHTML = `
    <div class="born__stage">
      <span class="born__ring" aria-hidden="true"></span>
      <p class="born__word" aria-label="makemeproto">${letters.map((c, i) => `<span class="born__l${i === 4 || i === 5 ? " born__l--me" : ""}${eyeIdx.includes(i) ? " born__l--o" : ""}">${c}${eyeIdx.includes(i) ? '<i class="born__op"></i>' : ""}</span>`).join("")}</p>
      <svg class="born__bot" viewBox="0 0 120 110" aria-hidden="true">
        <ellipse class="born__shadow" cx="60" cy="102" rx="40" ry="4"/>
        <g class="born__jump">
          <g class="born__armL"><path class="born__arm" d="M22 60c-10-4-14-14-12-24"/></g>
          <g class="born__body">
            <path class="proto__side born__side" d="M98 26 112 14v62l-14 14Z"/>
            <path class="proto__top born__top" d="M22 26 36 14h76L98 26Z"/>
            <rect class="proto__front born__front" x="22" y="26" width="76" height="64" rx="6"/>
            <path class="proto__lines" d="M22 46h76M22 66h76"/>
            ${eyeSvg(46)}${eyeSvg(74)}
            <path class="born__brow" d="M37 35q9-5 18 0"/><path class="born__brow" d="M65 35q9-5 18 0"/>
            <circle class="born__blush" cx="33" cy="69" r="5"/><circle class="born__blush" cx="87" cy="69" r="5"/>
            <path class="proto__mouth born__smile" d="M50 72q10 8 20 0"/>
            <ellipse class="born__o" cx="60" cy="75" rx="5" ry="6"/>
            <ellipse class="born__yawn" cx="60" cy="76" rx="9" ry="10"/>
            <g class="born__grin"><path d="M47 69q13 16 26 0Z"/><path class="born__tongue" d="M54 76.4q6 4 12 0q-6-3-12 0Z"/></g>
          </g>
          <g class="born__armR"><path class="born__arm" d="M111 58c10-4 14-14 12-24"/></g>
        </g>
      </svg>
      <p class="born__say hand" aria-live="polite"></p>
    </div>
    <button type="button" class="born__skip">${T("Skip karo ›", "Skip ›")}</button>`;
  document.body.appendChild(ov);

  const $o = (sel) => ov.querySelector(sel), $$o = (sel) => [...ov.querySelectorAll(sel)];
  const stage = $o(".born__stage"), word = $o(".born__word"), spans = $$o(".born__l"), bot = $o(".born__bot"), say = $o(".born__say");
  const jump = $o(".born__jump"), shadow = $o(".born__shadow"), front = $o(".born__front");
  const balls = $$o(".born__ball"), looks = $$o(".born__look"), tracks = $$o(".born__track");
  const shuts = $$o(".born__shut"), happys = $$o(".born__happy"), brows = $$o(".born__brow"), blush = $$o(".born__blush");
  const smile = $o(".born__smile"), mouthO = $o(".born__o"), yawn = $o(".born__yawn"), grin = $o(".born__grin");
  const armL = $o(".born__armL"), armR = $o(".born__armR");
  const anims = [];
  const A = (el, kf, opt) => { const a = el.animate(kf, { fill: "forwards", easing: "cubic-bezier(.3,1.3,.5,1)", ...opt }); anims.push(a); return a; };
  const AA = (els, kf, opt) => els.forEach((el, k) => A(el, typeof kf === "function" ? kf(k) : kf, opt));
  const show = (els, on, ms = 200, delay = 0) => AA([].concat(els), [{ opacity: on ? 0 : 1 }, { opacity: on ? 1 : 0 }], { duration: ms, delay, easing: "ease-out" });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let done = false, alive = false, tracking = false;
  const W = async (ms) => { await wait(ms); if (done) throw 0; };
  const later = (ms, fn) => setTimeout(() => { if (!done) fn(); }, ms);
  const talk = (hi, en) => { say.textContent = T(hi, en); A(say, [{ opacity: 0, transform: "translate(-50%, 10px) scale(.8) rotate(-4deg)" }, { opacity: 1, transform: "translate(-50%, 0) scale(1) rotate(0)" }], { duration: 380 }); };

  // little floating feelings (z, !, ?, hearts, sparkles), placed in Proto's own coordinates
  const fx = (txt, vx, vy, { dx = 0, dy = -50, rot = 0, dur = 1100, size = 1, cls = "" } = {}) => {
    const s = stage.getBoundingClientRect(), b = bot.getBoundingClientRect();
    const e = document.createElement("span");
    e.className = "born__fx hand " + cls; e.textContent = txt; e.setAttribute("aria-hidden", "true");
    e.style.left = b.left - s.left + vx * b.width / 120 + "px"; e.style.top = b.top - s.top + vy * b.height / 110 + "px"; e.style.setProperty("--s", size);
    stage.appendChild(e);
    e.animate([{ opacity: 0, transform: "translate(-50%,-50%) scale(.3)" },
      { opacity: 1, transform: `translate(calc(-50% + ${dx * .3}px), calc(-50% + ${dy * .3}px)) scale(1.15) rotate(${rot / 2}deg)`, offset: .25 },
      { opacity: 0, transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.9) rotate(${rot}deg)` }], { duration: dur, easing: "ease-out" }).onfinish = () => e.remove();
  };

  // eyes follow your mouse once he's awake and curious
  const lookAt = (x, y) => {
    const b = bot.getBoundingClientRect(), dx = x - (b.left + b.width / 2), dy = y - (b.top + b.height * .45), d = Math.hypot(dx, dy) || 1, m = Math.min(3.5, d / 40);
    tracks.forEach((t) => t.setAttribute("transform", `translate(${(dx / d * m).toFixed(2)} ${(dy / d * m).toFixed(2)})`));
  };
  const onMove = (e) => { if (tracking) lookAt(e.clientX, e.clientY); };
  addEventListener("pointermove", onMove);
  // tickle him
  bot.addEventListener("click", () => {
    if (!alive || done) return;
    jump.animate([{ transform: "none" }, { transform: "rotate(-9deg) scale(1.06,.94)", offset: .25 }, { transform: "rotate(8deg)", offset: .5 }, { transform: "rotate(-4deg)", offset: .75 }, { transform: "none" }], { duration: 460, composite: "add" });
    fx(T("Hehe 😆", "Hehe 😆"), 60, -4, { dy: -45, size: .8 });
  });

  async function finish(fast) {
    if (done) return; done = true;
    remember();
    tracking = false; removeEventListener("pointermove", onMove);
    anims.forEach((a) => { try { a.finish(); } catch (e) {} });
    tracks.forEach((t) => t.removeAttribute("transform"));
    const target = $("#guideBot");
    const g = $("#guide");
    if (!fast && target) {
      // spring off the crouch and fly into the guide's corner, leaving sparkles
      const from = bot.getBoundingClientRect(), to = target.getBoundingClientRect();
      const dx = to.left + to.width / 2 - (from.left + from.width / 2), dy = to.top + to.height / 2 - (from.top + from.height / 2);
      say.style.opacity = 0;
      blush.forEach((b) => (b.style.opacity = 0));
      ov.animate([{ backgroundColor: getComputedStyle(ov).backgroundColor }, { backgroundColor: "transparent" }], { duration: 800, fill: "forwards" });
      $$o(".born__skip").forEach((b) => (b.style.opacity = 0));
      jump.animate([{ transform: "scale(1.1,.85)" }, { transform: "scale(.9,1.15)", offset: .25 }, { transform: "none", offset: .6 }, { transform: "none" }], { duration: 950, fill: "forwards" });
      const trail = setInterval(() => fx("✦", 60, 58, { dy: 14, dur: 650, size: .55 }), 70);
      await bot.animate([{ transform: "translate(0,0) scale(1) rotate(0)" }, { transform: `translate(${dx * .45}px, ${dy * .45 - 90}px) scale(.75) rotate(-14deg)`, offset: .5 },
        { transform: `translate(${dx}px, ${dy}px) scale(${to.width / from.width}) rotate(0)` }], { duration: 950, easing: "cubic-bezier(.5,0,.3,1)", fill: "forwards" }).finished;
      clearInterval(trail);
    } else {
      await ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: "forwards" }).finished;
    }
    ov.remove();
    document.body.classList.remove("is-being-born");
    g?.classList.remove("hop"); void g?.offsetWidth; g?.classList.add("hop");
    window.dispatchEvent(new Event("mmp:born"));
  }
  $o(".born__skip").addEventListener("click", () => finish(true));
  setTimeout(() => finish(true), 5000);   // never longer than 5 seconds
  ov.addEventListener("click", (e) => { if (e.target === ov) finish(true); });
  addEventListener("keydown", function k(e) { if (e.key === "Escape") { removeEventListener("keydown", k); finish(true); } });

  // smooth curved flight: keyframes sampled along a quadratic curve
  const curve = (dx, dy, cx, cy, rot, s1, n = 14) => Array.from({ length: n + 1 }, (_, j) => {
    const t = j / n, mt = 1 - t, x = 2 * mt * t * cx + t * t * dx, y = 2 * mt * t * cy + t * t * dy;
    return { transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(rot * t).toFixed(1)}deg) scale(${(1 + (s1 - 1) * t).toFixed(3)})` };
  });

  (async () => { try {
    // 1. the word drops in, letter by letter, with a bit of squash and stretch
    spans.forEach((sp, i) => A(sp, [
      { opacity: 0, transform: "translateY(-70px) scale(.8,1.3)", easing: "cubic-bezier(.55,0,1,.45)" },
      { opacity: 1, transform: "translateY(0) scale(1.3,.7)", offset: .55, easing: "cubic-bezier(.2,.8,.4,1)" },
      { opacity: 1, transform: "translateY(-10px) scale(.92,1.08)", offset: .78, easing: "ease-in-out" },
      { opacity: 1, transform: "none" }], { duration: 560, delay: 55 * i, easing: "linear" }));
    await W(55 * spans.length + 450);

    // 2. something is alive in there: a heartbeat, then the o's open their eyes
    A(word, [{ transform: "none" }, { transform: "scale(1.05)", offset: .14 }, { transform: "none", offset: .3 }, { transform: "scale(1.09)", offset: .45 }, { transform: "none", offset: .7 }, { transform: "none" }], { duration: 850, easing: "ease-out" });
    [0, 360].forEach((d) => A($o(".born__ring"), [{ opacity: .5, transform: "scale(.2)" }, { opacity: 0, transform: "scale(1.6)" }], { duration: 900, delay: d, easing: "ease-out", fill: "none" }));
    await W(650);
    const ops = eyeIdx.map((i) => spans[i].querySelector(".born__op"));
    ops.forEach((p, k) => A(p, [
      { opacity: 0, transform: "none" }, { opacity: 1, transform: "none", offset: .1 },
      { opacity: 1, transform: "translate(-.06em,0)", offset: .25 }, { opacity: 1, transform: "translate(-.06em,0)", offset: .38 },
      { opacity: 1, transform: "translate(.06em,0)", offset: .5 }, { opacity: 1, transform: "translate(.06em,0)", offset: .62 },
      { opacity: 1, transform: `translate(${k ? -.07 : .07}em,.01em)`, offset: .78 }, { opacity: 1, transform: `translate(${k ? -.07 : .07}em,.01em)` }], { duration: 1400, easing: "ease-in-out" }));
    eyeIdx.forEach((i) => A(spans[i], [{ transform: "none" }, { transform: "scaleY(.12)", offset: .5 }, { transform: "none" }], { duration: 220, delay: 170, easing: "ease-in-out" }));
    await W(1100);
    // they spot each other: an excited hop, the rest of the word shivers
    eyeIdx.forEach((i) => A(spans[i], [{ transform: "none" }, { transform: "translateY(-14px) scale(.95,1.08)", offset: .4 }, { transform: "translateY(0) scale(1.1,.9)", offset: .75 }, { transform: "none" }], { duration: 420, easing: "ease-in-out" }));
    spans.forEach((sp, i) => { if (!eyeIdx.includes(i)) A(sp, [{ transform: "none" }, { transform: `rotate(${i % 2 ? 7 : -7}deg)`, offset: .25 }, { transform: `rotate(${i % 2 ? -5 : 5}deg)`, offset: .55 }, { transform: "none" }], { duration: 420, delay: 18 * i, easing: "ease-in-out" }); });
    await W(560);

    // 3. the morph: letters swirl along curves onto Proto's outline, the o's arc up into his eyes
    bot.style.opacity = 1;
    const bb = bot.getBoundingClientRect(), u = bb.width / 120, P = (vx, vy) => [bb.left + vx * u, bb.top + vy * u];
    const dest = { 0: [24, 86], 1: [22, 56], 2: [27, 28], 3: [46, 15], 4: [72, 14], 5: [98, 17], 6: [110, 28], 7: [106, 68], 9: [62, 92] };
    let n = 0;
    spans.forEach((sp, i) => {
      const r = sp.getBoundingClientRect(), e = eyeIdx.indexOf(i);
      if (e >= 0) {
        const ox = r.left + r.width / 2, oy = r.top + r.height * .62, [ex, ey] = P(e ? 74 : 46, 50);
        const dx = ex - ox, dy = ey - oy, sc = 20 * u / (r.height * .55);
        const kf = curve(dx, dy, dx * .35, dy * .35 - 150, e ? 360 : -360, sc), end = kf[kf.length - 1].transform;
        A(sp, kf, { duration: 1150, delay: 120, easing: "cubic-bezier(.45,0,.25,1)" });
        A(sp.querySelector(".born__op"), [{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: 450, easing: "ease-out" });
        // they close like a sleepy newborn's eyes, then hand over to the real ones
        A(sp, [{ transform: end, opacity: 1 }, { transform: `${end} scaleY(.12)`, opacity: 1, offset: .6 }, { transform: `${end} scaleY(.12)`, opacity: 0 }], { duration: 480, delay: 1350, easing: "ease-in-out" });
      } else {
        const ox = r.left + r.width / 2, oy = r.top + r.height * .85, [tx, ty] = P(...dest[i]);
        const dx = tx - ox, dy = ty - oy, k = n++, spin = (k % 2 ? 1 : -1) * (220 + k * 25);
        const kf = curve(dx, dy, dx * .5 + (k % 2 ? 40 : -40), dy * .5 - 70 - Math.abs(dx) * .15, spin, .42), end = kf[kf.length - 1].transform;
        A(sp, kf, { duration: 950, delay: 50 * k, easing: "cubic-bezier(.55,0,.3,1)" });
        A(sp, [{ transform: end, opacity: 1 }, { transform: end.replace(/scale\([^)]*\)$/, "scale(.6)"), opacity: 1, offset: .3 }, { transform: end.replace(/scale\([^)]*\)$/, "scale(0)"), opacity: 0 }],
          { duration: 420, delay: 50 * k + 1050, easing: "ease-in" });
      }
    });
    // the outline draws itself between the letters, then he fills in, folds out his top and side, grows arms
    let len = 280; try { len = front.getTotalLength() || len; } catch (e) {}
    front.style.strokeDasharray = len; front.style.strokeDashoffset = len;
    A(front, [{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 800, delay: 550, easing: "ease-in-out" });
    A(front, [{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 420, delay: 1250, easing: "ease-out" });
    A(front, [{ strokeOpacity: 1 }, { strokeOpacity: 0 }], { duration: 400, delay: 1750, easing: "ease-out" });
    A(shadow, [{ opacity: 0, transform: "scaleX(.2)" }, { opacity: 1, transform: "none" }], { duration: 500, delay: 1100, easing: "ease-out" });
    A($o(".born__top"), [{ transform: "scaleY(0)" }, { transform: "scaleY(1.15)", offset: .7 }, { transform: "none" }], { duration: 380, delay: 1350 });
    A($o(".born__side"), [{ transform: "scaleX(0)" }, { transform: "scaleX(1.15)", offset: .7 }, { transform: "none" }], { duration: 380, delay: 1450 });
    show($o(".born__bot .proto__lines"), true, 300, 1600);
    show(shuts, true, 220, 1650);
    AA($$o(".born__arm"), [{ transform: "scale(0)" }, { transform: "scale(1.2)", offset: .7 }, { transform: "none" }], { duration: 400, delay: 1750 });
    A(jump, [{ transform: "none" }, { transform: "scale(1.08,.9)", offset: .3 }, { transform: "scale(.96,1.05)", offset: .65 }, { transform: "none" }], { duration: 450, delay: 1900, easing: "ease-in-out" });
    await W(2300);

    // 4. fast asleep, snoring softly
    A(mouthO, [{ opacity: 0, transform: "scale(.4)" }, { opacity: 1, transform: "scale(.6)", offset: .15 }, { opacity: 1, transform: "scale(1)", offset: .55 }, { opacity: 1, transform: "scale(.6)" }], { duration: 1200, easing: "ease-in-out" });
    A(jump, [{ transform: "none" }, { transform: "scale(1.02,1.04)", offset: .55 }, { transform: "none" }], { duration: 1200, easing: "ease-in-out" });
    [["z", 0, .75], ["z", 330, 1], ["Z", 660, 1.3]].forEach(([z, d, s]) => later(d, () => fx(z, 98, 16, { dx: 26, dy: -60, rot: 15, dur: 1300, size: s })));
    await W(1250);

    // 5. one eye peeks first… then both flutter open
    show(mouthO, false, 200);
    A(balls[0], [{ opacity: 1, transform: "scaleY(.1)" }, { opacity: 1, transform: "scaleY(.55)", offset: .25 }, { opacity: 1, transform: "scaleY(.55)", offset: .75 }, { opacity: 1, transform: "scaleY(.1)" }], { duration: 850, easing: "ease-in-out" });
    A(shuts[0], [{ opacity: 1 }, { opacity: 0, offset: .2 }, { opacity: 0, offset: .8 }, { opacity: 1 }], { duration: 850 });
    A(looks[0], [{ transform: "none" }, { transform: "translate(-3px,0)", offset: .35 }, { transform: "translate(3px,0)", offset: .6 }, { transform: "none" }], { duration: 850, easing: "ease-in-out" });
    await W(900);
    alive = true;
    AA(balls, [{ opacity: 1, transform: "scaleY(.1)" }, { opacity: 1, transform: "scaleY(.7)", offset: .3 }, { opacity: 1, transform: "scaleY(.25)", offset: .5 }, { opacity: 1, transform: "none" }], { duration: 650, easing: "ease-out" });
    show(shuts, false, 150);
    await W(700);

    // 6. a huge yawn and a stretch (with a tiny tear)
    talk("Uaaaah… 🥱", "Yaaawn… 🥱");
    AA(balls, [{ transform: "none" }, { transform: "scaleY(.12)", offset: .2 }, { transform: "scaleY(.12)", offset: .8 }, { transform: "none" }], { duration: 1400, easing: "ease-in-out" });
    AA(shuts, [{ opacity: 0 }, { opacity: 1, offset: .2 }, { opacity: 1, offset: .8 }, { opacity: 0 }], { duration: 1400 });
    AA(brows, [{ opacity: 0, transform: "none" }, { opacity: 1, transform: "translateY(-3px)", offset: .3 }, { opacity: 1, transform: "translateY(-3px)", offset: .75 }, { opacity: 0, transform: "none" }], { duration: 1400, easing: "ease-in-out" });
    A(yawn, [{ transform: "scale(0)", opacity: 1 }, { transform: "scale(1.3,1.5)", opacity: 1, offset: .5 }, { transform: "scale(1.15,1.3)", opacity: 1, offset: .8 }, { transform: "scale(0)", opacity: 0 }], { duration: 1400, easing: "ease-in-out" });
    A(armL, [{ transform: "rotate(0)" }, { transform: "rotate(30deg)", offset: .5 }, { transform: "rotate(22deg)", offset: .8 }, { transform: "rotate(0)" }], { duration: 1400, easing: "ease-in-out" });
    A(armR, [{ transform: "rotate(0)" }, { transform: "rotate(-30deg)", offset: .5 }, { transform: "rotate(-22deg)", offset: .8 }, { transform: "rotate(0)" }], { duration: 1400, easing: "ease-in-out" });
    A(jump, [{ transform: "none" }, { transform: "scale(.95,1.1)", offset: .45 }, { transform: "scale(.97,1.08)", offset: .72 }, { transform: "scale(1.06,.93)", offset: .88 }, { transform: "none" }], { duration: 1400, easing: "ease-in-out" });
    later(1000, () => fx("💧", 84, 46, { dx: 6, dy: 32, dur: 900, size: .45 }));
    await W(1450);
    // shakes off the sleep
    A(jump, [{ transform: "none" }, { transform: "rotate(-6deg)", offset: .2 }, { transform: "rotate(6deg)", offset: .45 }, { transform: "rotate(-4deg)", offset: .7 }, { transform: "none" }], { duration: 420, easing: "ease-in-out" });
    await W(450);

    // 7. surprise! the world exists
    talk("Arre?! 😮", "Whoa?! 😮");
    AA(balls, [{ transform: "none" }, { transform: "scale(1.3)", offset: .4 }, { transform: "scale(1.18)" }], { duration: 300, easing: "ease-out" });
    AA(brows, [{ opacity: 0, transform: "translateY(3px)" }, { opacity: 1, transform: "translateY(-5px)" }], { duration: 250 });
    A(mouthO, [{ opacity: 0, transform: "scale(.3)" }, { opacity: 1, transform: "scale(1.1)" }], { duration: 260 });
    A(jump, [{ transform: "none" }, { transform: "translateY(-16px) scale(.95,1.06)", offset: .4 }, { transform: "translateY(0) scale(1.05,.95)", offset: .8 }, { transform: "none" }], { duration: 450, easing: "ease-in-out" });
    shadow.animate([{ transform: "none" }, { transform: "scale(.7)", offset: .4 }, { transform: "none", offset: .8 }], { duration: 450 });
    fx("!", 60, -6, { dy: -30, dur: 900, size: 1.6 });
    await W(800);

    // 8. curious: looks around (and follows your mouse from now on)
    tracking = true;
    talk("Ye kya jagah hai? 👀", "Where am I? 👀");
    AA(balls, [{ transform: "scale(1.18)" }, { transform: "none" }], { duration: 300, easing: "ease-out" });
    AA(brows, (k) => [{ transform: "translateY(-5px)" }, { transform: k ? "translateY(-1px) rotate(9deg)" : "translateY(-6px) rotate(-10deg)" }], { duration: 300 });
    A(mouthO, [{ transform: "scale(1.1)" }, { transform: "scale(.6)" }], { duration: 300 });
    AA(looks, [{ transform: "none" }, { transform: "translate(-4px,-1px)", offset: .2 }, { transform: "translate(-4px,-1px)", offset: .45 }, { transform: "translate(4px,-1px)", offset: .65 }, { transform: "translate(4px,-1px)", offset: .85 }, { transform: "none" }], { duration: 1400, easing: "ease-in-out" });
    A(jump, [{ transform: "none" }, { transform: "rotate(-7deg)", offset: .2 }, { transform: "rotate(-7deg)", offset: .45 }, { transform: "rotate(7deg)", offset: .65 }, { transform: "rotate(7deg)", offset: .85 }, { transform: "none" }], { duration: 1400, easing: "ease-in-out" });
    later(250, () => fx("?", 18, 6, { dx: -20, dy: -40, rot: -20 }));
    later(950, () => fx("?", 104, 6, { dx: 20, dy: -40, rot: 20 }));
    await W(1450);

    // 9. …and spots you. Shy, blushing, happy.
    talk("Arre, aap! 🥰", "Oh, hi you! 🥰");
    AA(balls, [{ transform: "none" }, { transform: "scaleY(.1)" }], { duration: 200, easing: "ease-in" });
    show(happys, true, 200, 120);
    show(blush, true, 400);
    show(brows, false, 300);
    show(mouthO, false, 150);
    show(smile, true, 250, 100);
    A(jump, [{ transform: "none" }, { transform: "rotate(-4deg) translateX(-3px)", offset: .25 }, { transform: "rotate(4deg) translateX(3px)", offset: .55 }, { transform: "rotate(-2deg)", offset: .8 }, { transform: "none" }], { duration: 800, easing: "ease-in-out" });
    fx("♥", 24, 12, { dx: -30, dy: -60, rot: -20, size: 1.1, cls: "born__fx--heart" });
    later(260, () => fx("♥", 98, 8, { dx: 30, dy: -55, rot: 20, size: .8, cls: "born__fx--heart" }));
    await W(950);

    // 10. a big wave hello, with a grin and a happy hop
    talk("Namaste! Main Proto 👋", "Hi! I'm Proto 👋");
    show(happys, false, 150);
    AA(balls, [{ transform: "scaleY(.1)" }, { transform: "scale(1.08)", offset: .6 }, { transform: "none" }], { duration: 260 });
    show(smile, false, 120);
    A(grin, [{ opacity: 0, transform: "scaleY(.3)" }, { opacity: 1, transform: "none" }], { duration: 250 });
    A(armR, [{ transform: "rotate(0)" }, { transform: "rotate(35deg)", offset: .18 }, { transform: "rotate(-8deg)", offset: .34 }, { transform: "rotate(35deg)", offset: .5 }, { transform: "rotate(-8deg)", offset: .66 }, { transform: "rotate(35deg)", offset: .82 }, { transform: "rotate(0)" }], { duration: 1300, easing: "ease-in-out" });
    A(jump, [{ transform: "none" }, { transform: "scale(1.06,.92)", offset: .1 }, { transform: "translateY(-26px) scale(.94,1.07)", offset: .28 }, { transform: "translateY(0) scale(1.07,.92)", offset: .45 }, { transform: "none", offset: .56 }, { transform: "none" }], { duration: 1300, easing: "ease-in-out" });
    shadow.animate([{ transform: "none" }, { transform: "none", offset: .1 }, { transform: "scale(.55)", offset: .28 }, { transform: "none", offset: .45 }], { duration: 1300 });
    [[10, 20, -40, -30], [110, 30, 40, -30], [60, -10, 0, -50]].forEach(([x, y, dx, dy], j) => later(350 + j * 140, () => fx("✦", x, y, { dx, dy, size: .9, dur: 900 })));
    await W(1350);

    // 11. off to work: crouch, then fly to his corner (finish)
    talk("Chalo, ghumata hoon! ✨", "Come, I'll show you around! ✨");
    A(grin, [{ opacity: 1 }, { opacity: 0 }], { duration: 150 });
    show(smile, true, 150);
    A(jump, [{ transform: "none" }, { transform: "scale(1.1,.85)" }], { duration: 300, delay: 350, easing: "ease-in" });
    await W(700);
    finish(false);
  } catch (e) { /* skipped */ } })();
  return true;
}

/* ---------- Reveal sections on scroll ---------- */
function initReveal() {
  const items = $$(".play__title, .section__head, .adda__head, .makers__copy, .hero__copy, .contact__info, .fixer__copy, .tips__copy, .review__grid, .card, .step, .mat, .tile, .faq__list details, .why__list li");
  if (!("IntersectionObserver" in window)) return;
  items.forEach((el) => el.classList.add("reveal"));
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
  items.forEach((el) => io.observe(el));
}

// what the app sets for the whole site (Offers & charges): "about 10 days" everywhere, and the bulk orders section
function applyDays() {
  const n = window.mmpDays ? window.mmpDays() : 10;
  if (n !== 10) document.querySelectorAll("[data-days]").forEach((el) => { el.textContent = n; });
  const bulk = window.mmpPromo ? window.mmpPromo().bulk : null;
  if (bulk) {
    $$('a[href="pricing.html#bulk"], #bulk').forEach((el) => { el.hidden = bulk.on === false; });
    const q = $("#bQty"); if (q && bulk.minQty) { q.min = bulk.minQty; q.placeholder = String(Math.max(bulk.minQty, 50)); }
    const h = $("#bulkHint"); if (h && bulk.reply && !h.classList.contains("is-error") && !h.dataset.said) h.textContent = bulk.reply;
  }
}
const bulkMin = () => { const b = window.mmpPromo ? window.mmpPromo().bulk : null; return (b && b.minQty) || 10; };
addEventListener("mmp:lang", () => setTimeout(applyDays, 0));
document.addEventListener("DOMContentLoaded", () => {
  applyConfig();
  applyDays(); setTimeout(applyDays, 4500);   // again once a fresh product list (and its settings) has arrived
  loadPricing();     // last known prices first (if any), so the first paint is already right
  renderPricing();
  initAnalytics();
  initLang();
  initBirth();
  initThemer();
  initSeasons();
  initProgress();
  initDoodles();
  initTopBar();
  initNav();
  initPrinter();
  initQuote();
  initContact(); initBulk();
  initPriceFloat();
  initCareers();
  initGallery();
  initNewsletter();
  initTrack();
  initReviews();
  flushOutbox();
  initScreens();
  initUses();
  initExamples();
  initCompare();
  initAdda();
  initHeroProducts();
  initMakers();
  initGuide();
  initGuideFun();
  initWaFloat();
  initProto();
  initSiteSettings();
  initReveal();
});

/* static "loading" spots in the page get Proto too */
document.addEventListener("DOMContentLoaded", () => $$("[data-loader]").forEach((el) => { el.outerHTML = mmpLoader(el.dataset.loader, el.dataset.mood || "think"); }));

/* ---------- Consent: one checkbox for every form that sends us personal details ----------
   Added automatically to the forms listed in FORMS (also ones drawn later, like checkout). The form can't be sent
   until it's ticked; the message under it says why. Change the wording in one place: TEXT. */
(() => {
  const L = (href, en, hi) => `<a href="${href}" target="_blank" rel="noopener">${T(hi || en, en)}</a>`;
  const TEXT = {
    send: () => T(`Mujhe ${L("terms.html", "Terms")} aur ${L("privacy.html", "Privacy Policy")} manzoor hai.`, `I agree to the ${L("terms.html", "Terms")} and ${L("privacy.html", "Privacy Policy")}.`),
    apply: () => T(`Mujhe ${L("privacy.html#keep", "Privacy Policy")} manzoor hai. Application 12 mahine tak rakhte hain.`, `I agree to the ${L("privacy.html#keep", "Privacy Policy")}. We keep applications for up to 12 months.`),
    subscribe: () => T(`Mahine mein ek email chahiye. ${L("privacy.html#newsletter", "Privacy Policy")} manzoor hai, unsubscribe ek click mein.`, `Send me one email a month. I agree to the ${L("privacy.html#newsletter", "Privacy Policy")}; unsubscribe in one click.`),
    order: () => T(`Mujhe ${L("terms.html", "Terms")}, ${L("refund.html", "Refund policy")} aur ${L("privacy.html", "Privacy Policy")} manzoor hai.`, `I agree to the ${L("terms.html", "Terms")}, ${L("refund.html", "Refund policy")} and ${L("privacy.html", "Privacy Policy")}.`),
    review: () => T(`Mera review aur pehla naam website pe dikh sakta hai. ${L("privacy.html", "Privacy Policy")} manzoor hai.`, `My review and first name can be shown on the website. I agree to the ${L("privacy.html", "Privacy Policy")}.`),
  };
  const FORMS = [
    ["[data-newsletter]", "subscribe"], ["#jobForm", "apply"], ["#contactForm", "send"], ["#addaForm", "send"], ["#bulkForm", "send"],
    ["#orderForm", "order"], ["#cpWa", "order"], ["#pdpForm", "order"], ["[data-rv-form]", "review"],
    ["#priceAlert", "send"], ["[data-retform]", "send"], ["[data-qa-form]", "send"],
  ];
  const TICK = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  function add(form, kind) {
    if (form.querySelector(".consent")) return;
    const btn = form.querySelector('button[type="submit"], button:not([type])');
    const el = document.createElement("label");
    el.className = "consent"; el.dataset.kind = kind;
    el.innerHTML = `<input type="checkbox" name="consent" required><span class="consent__box">${TICK}</span><span class="consent__text">${TEXT[kind]()}</span>`;
    const row = btn && btn.closest(".subscribe__label");
    if (row) row.after(el);                     // newsletter: under the email row
    else if (btn) (btn.closest(".consent-before") || btn).before(el);
    else form.appendChild(el);
    el.querySelector("input").addEventListener("change", () => { el.classList.remove("is-err"); el.querySelector(".consent__err")?.remove(); });
  }
  function scan(root) { FORMS.forEach(([sel, kind]) => { (root.matches?.(sel) ? [root] : []).concat([...(root.querySelectorAll?.(sel) || [])]).forEach((f) => f.tagName === "FORM" && add(f, kind)); }); }
  // a form with an unticked box never reaches its own send code
  document.addEventListener("submit", (e) => {
    const box = e.target.querySelector?.(".consent input");
    if (!box || box.checked) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const el = box.closest(".consent");
    el.classList.remove("is-err"); void el.offsetWidth; el.classList.add("is-err");
    if (!el.querySelector(".consent__err")) el.insertAdjacentHTML("beforeend", `<span class="consent__err" role="alert">${T("Pehle ye box tick karo 👆", "Please tick this box first 👆")}</span>`);
    box.focus({ preventScroll: true }); el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, true);
  addEventListener("mmp:lang", () => $$(".consent").forEach((el) => { const t = el.querySelector(".consent__text"); if (t && TEXT[el.dataset.kind]) t.innerHTML = TEXT[el.dataset.kind](); }));
  const start = () => { scan(document.body); new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => n.nodeType === 1 && scan(n)))).observe(document.body, { childList: true, subtree: true }); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();

/* =========================================================
   Shop extras (shared components): recently viewed, offers on product pages, product questions,
   3D viewer, gift card + referral cards
   ========================================================= */
const mmpFeed = () => { try { const c = JSON.parse(localStorage.getItem("mmp-shop") || "null"); return (c && c.d) || {}; } catch (e) { return {}; } };
const mmpHref = (p) => (p.page || p.slug) && (!/\.github\.io$/.test(location.hostname) || /[?&]sample=1\b/.test(location.search)) ? `shop/${encodeURIComponent(p.page || p.slug)}.html` : `product.html?id=${encodeURIComponent(p.id)}`;
const mmpLhw = (u, w) => /^https:\/\/lh3\.googleusercontent\.com\//.test(u || "") ? String(u).replace(/=w\d+(-rw)?$/, "") + "=w" + w + "-rw" : u;
// one small product card (home picks, recently viewed)
function miniCard(p) {
  return `<a class="pcard" href="${mmpHref(p)}">
    <span class="pcard__top"><span class="pcard__media pmedia">${p.thumbs && p.thumbs[0]
      ? `<img src="${escHtml(mmpLhw(p.thumbs[0], 400))}" alt="${escHtml(p.title)}" loading="lazy" decoding="async" onload="this.classList.add('is-in')">`
      : `<span class="pmedia__emoji" aria-hidden="true">🎁</span>`}</span></span>
    <span class="pcard__body">
      <span class="pcard__cat mono"><span>${escHtml(p.category || "")}</span></span>
      <span class="pcard__title">${escHtml(p.title)}</span>
      <span class="pcard__row"><span class="pcard__price">${inr(p.price)}</span></span>${p.was > p.price ? `<span class="psave"><s>${inr(p.was)}</s><span class="psave__off">${Math.round((1 - p.price / p.was) * 100)}% off</span></span>` : ""}
    </span>
  </a>`;
}

/* ---------- Recently viewed: the last products opened in this browser ---------- */
window.mmpRecent = {
  KEY: "mmp-recent",
  list() { try { const l = JSON.parse(localStorage.getItem(this.KEY) || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; } },
  add(id) { if (!id) return; try { localStorage.setItem(this.KEY, JSON.stringify([id, ...this.list().filter((x) => x !== id)].slice(0, 12))); } catch (e) { /* private mode */ } renderRecent(); },
  clear() { try { localStorage.removeItem(this.KEY); } catch (e) { /* private mode */ } renderRecent(); },
};
function renderRecent() {
  const all = window.mmpLiveProducts || mmpFeed().products || [];
  $$("[data-recent]").forEach((sec) => {
    const skip = sec.dataset.recentSkip || "";
    const items = mmpRecent.list().filter((id) => id !== skip).map((id) => all.find((p) => p.id === id)).filter(Boolean).slice(0, 8);
    sec.hidden = !items.length;
    const grid = $("[data-recent-grid]", sec);
    if (grid) grid.innerHTML = items.map((p, i) => `<a class="rpol" href="${mmpHref(p)}" style="--t:${[-3, 2, -1.5, 3, -2.5, 1.5][i % 6]}deg">
        <span class="rpol__img">${p.thumbs && p.thumbs[0] ? `<img src="${escHtml(mmpLhw(p.thumbs[0], 360))}" alt="" loading="lazy" decoding="async">` : `<span aria-hidden="true">🎁</span>`}</span>
        <span class="rpol__t hand">${escHtml(p.title)}</span>
        <span class="rpol__p">${inr(p.price)}${p.was > p.price ? ` <s>${inr(p.was)}</s>` : ""}</span>
      </a>`).join("");
  });
}
document.addEventListener("DOMContentLoaded", renderRecent);
addEventListener("mmp:site", renderRecent);
document.addEventListener("click", (e) => { if (e.target.closest("[data-recent-clear]")) mmpRecent.clear(); });

/* ---------- Product page extras (called by the shop after it draws the page) ---------- */
window.mmpPdpExtras = (p, box) => {
  mmpRecent.add(p.id); window.mmpEvent("product");
  const trust = $(".pdp__trust", box);
  if (trust && !$("[data-pinbox]", box)) { trust.insertAdjacentHTML("afterend", pinboxHtml("pdp")); initPinbox($("[data-pinbox]", box), [p.id]); }
  const sec = $("[data-recent]"); if (sec) { sec.dataset.recentSkip = p.id; renderRecent(); }
  // offers: coupons the owner chose to show (Ops app → Coupons → "Show on product pages")
  const off = $("[data-offers]", box);
  if (off) {
    const list = (window.mmpOffers ? mmpOffers() : []).filter((o) => !(o.products || []).length || o.products.indexOf(p.id) >= 0);
    const cur = window.mmpCart ? mmpCart.coupon() : "";
    off.innerHTML = list.length ? `<div class="offers"><p class="offers__h hand">${T("Aapke liye offers", "Offers for you")} <svg viewBox="0 0 40 20" aria-hidden="true"><path d="M2 6c10 10 22 12 34 4m0 0-7-1m7 1-3 7"/></svg></p>
      <div class="offers__row">${list.map((o, i) => `<div class="ticket${cur === o.code ? " is-on" : ""}" style="--n:${["#fff1a8", "#d7f4e8", "#ffd9cf", "#e6dcfa"][i % 4]}">
        <span class="ticket__main"><b class="ticket__off">${escHtml(o.text)}</b><small>${[o.min ? T(`₹${o.min}+ ke order pe`, `on orders of ₹${o.min}+`) : T("har order pe", "on any order"), o.once ? T("ek baar", "once each") : ""].filter(Boolean).join(" · ")}</small></span>
        <button type="button" class="ticket__stub" data-offer="${escHtml(o.code)}" aria-label="${T("Code lagao", "Use code")} ${escHtml(o.code)}"><span class="ticket__code mono">${escHtml(o.code)}</span><span class="ticket__tap hand">${T("tap karo", "tap to use")}</span><span class="ticket__stamp hand" aria-hidden="true">${T("lag gaya!", "applied!")}</span></button>
      </div>`).join("")}</div></div>` : "";
  }
  // 3D viewer
  $("[data-view3d]", box)?.addEventListener("click", () => mmpViewer.open({ product: p.id, title: p.title, hex: (p.colours || [])[0] && p.colours[0].hex }));
  // questions
  const qa = $("[data-qa]", box); if (qa) initQA(qa, p);
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-offer]"); if (!b || !window.mmpCart) return;
  mmpCart.setCoupon(b.dataset.offer);
  $$("[data-offer]").forEach((x) => x.closest(".ticket")?.classList.toggle("is-on", x === b));
  toast({ icon: "🏷️", title: `${b.dataset.offer} ${T("lag jaayega", "will be applied")}`, text: T("Checkout pe discount dikhega.", "You'll see the discount at checkout."), timeout: 3500 });
});

const protoMini = (big) => `<svg class="qa__proto${big ? " qa__proto--big" : ""}" viewBox="0 0 120 110" aria-hidden="true"><g><path class="proto__side" d="M98 26 112 14v62l-14 14Z"/><path class="proto__top" d="M22 26 36 14h76L98 26Z"/><rect class="proto__front" x="22" y="26" width="76" height="64" rx="6"/><path class="proto__lines" d="M22 46h76M22 66h76"/><g transform="translate(46 50)"><circle r="10" fill="#fff"/><circle class="proto__pupil" r="4.5"/></g><g transform="translate(74 50)"><circle r="10" fill="#fff"/><circle class="proto__pupil" r="4.5"/></g><path d="M50 70q10 8 20 0" fill="none" stroke="var(--ink)" stroke-width="3" stroke-linecap="round"/>${window.mmpOutfitSvg ? window.mmpOutfitSvg().replace('transform="translate(0 10)"', "") : ""}</g></svg>`;
/* one shared popup (same look as the 3D viewer and the game): mmpSheet(title, html) */
window.mmpSheet = (title, html) => {
  const d = document.createElement("div");
  d.className = "v3d msheet"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-label", title);
  d.innerHTML = `<div class="v3d__box msheet__box"><div class="v3d__top"><p class="v3d__title hand">${title}</p><button type="button" class="v3d__x" aria-label="${T("Band karo", "Close")}">✕</button></div><div class="msheet__body">${html}</div></div>`;
  document.body.appendChild(d); document.body.classList.add("v3d-on");
  const close = () => { d.remove(); document.body.classList.remove("v3d-on"); removeEventListener("keydown", esc); };
  const esc = (e) => { if (e.key === "Escape") close(); };
  addEventListener("keydown", esc);
  $(".v3d__x", d).addEventListener("click", close);
  d.addEventListener("click", (e) => { if (e.target === d) close(); });
  $(".v3d__x", d).focus();
  return d;
};
/* Fit guarantee: how it works, right here (the full rules stay on the refund page) */
document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-fit-info]")) return;
  const steps = [
    ["📏", T("Apna size batao", "Tell us your size"), T("Head ya body ka naap daalo. Hum print se pehle size confirm karte hain.", "Add your head or body measurement. We confirm the size with you before printing.")],
    ["📦", T("Aane pe pehen ke dekho", "Try it on when it arrives"), T("Fit nahi hua? 48 ghante ke andar WhatsApp pe order ID aur photo ya video bhejo.", "Doesn't fit well? WhatsApp us within 48 hours with your order ID and a photo or short video.")],
    ["🛠️", T("Hum free mein theek karenge", "We fix it, free"), T("Padding, strap ya fit adjust karenge, ya sahi size mein dobara print. Koi extra charge nahi.", "We adjust the padding, straps or fit, or reprint it in the right size. No extra cost.")],
  ];
  const tape = `<div class="fitpop__tape" aria-hidden="true"><svg viewBox="0 0 400 44" preserveAspectRatio="none"><rect x="0" y="6" width="400" height="32" rx="4" fill="#FFD23F"/>${Array.from({ length: 41 }, (_, i) => `<path d="M${i * 10} 6v${i % 5 ? 8 : 15}" stroke="#141414" stroke-width="1.4"/>`).join("")}</svg>${["S", "M", "L", "XL"].map((x, i) => `<b style="left:${12 + i * 25}%">${x}</b>`).join("")}<span class="fitpop__proto">${protoMini()}</span></div>`;
  mmpSheet(`✌️ ${T("Fit ki guarantee", "Fit guarantee")}`, `${tape}
    <ol class="fitpop__steps">${steps.map(([ic, h, t], i) => `<li class="fitpop__step" style="--n:${["#fff1a8", "#d7f4e8", "#ffd9cf"][i]};--t:${[-1.2, 1, -.8][i]}deg"><span class="fitpop__num" aria-hidden="true">${ic}</span><div class="fitpop__note"><i class="fitpop__pin" aria-hidden="true"></i><b>${h}</b><p>${t}</p>${i === 1 ? `<span class="fitpop__badge hand" aria-hidden="true">48 ${T("ghante", "hrs")}</span>` : ""}</div></li>`).join("")}</ol>
    <div class="fitpop__foot"><span class="fitpop__stamp" aria-hidden="true"><svg viewBox="0 0 100 100"><defs><path id="fitArc" d="M50 50m-33 0a33 33 0 1 1 66 0a33 33 0 1 1-66 0"/></defs><circle cx="50" cy="50" r="47" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="4 3"/><circle cx="50" cy="50" r="22" fill="none" stroke="currentColor" stroke-width="1.5" opacity=".5"/><text font-size="8.6" font-weight="800" fill="currentColor" dy="3"><textPath href="#fitArc" textLength="200" lengthAdjust="spacing">FIT OR FREE FIX  ★  MAKEMEPROTO  ★</textPath></text></svg><b>✌️</b></span>
      <div class="fitpop__end"><p class="msheet__note">${T("Ye sirf fit ke liye hai. Print ke baad design, colour ya character badalna naya order hoga.", "This covers fit only. A different design, colour or character after printing is a new order.")}</p>
      <div class="msheet__btns"><a class="btn btn--sm btn--wa" href="#" data-wa="${escHtml(T("Hi MakeMeProto, mere order ka fit sahi nahi hai.", "Hi MakeMeProto, my order doesn't fit well."))}">${T("WhatsApp karo", "Message us")}</a><a class="handlink" href="refund.html#fit">${T("Poori policy →", "Full policy →")}</a></div></div></div>`);
  $$(".msheet [data-wa]").forEach((a) => { a.href = waLink(a.dataset.wa); a.target = "_blank"; a.rel = "noopener"; });
});
/* ---------- Product questions: answered ones show here; new ones go to the Ops app (Inbox → Questions) ---------- */
function initQA(sec, p) {
  sec.innerHTML = `<div class="pqa__head"><h2 class="pdp__h">${T("Sawaal aur jawaab", "Questions & answers")}</h2><span class="pqa__count mono" data-qa-count hidden></span></div>
    <div class="pqa__list" data-qa-list>${mmpLoader(T("Sawaal dhoondh raha hoon…", "Finding questions…"), "think", true)}</div>
    <div class="pqa__ask"><span class="pqa__askt"><b class="hand">${T("Kuch aur jaanna hai?", "Still wondering something?")}</b><small>${T("Hum khud jawab dete hain, aksar usi din.", "We answer ourselves, usually the same day.")}</small></span>
      <span class="pqa__btns"><button type="button" class="btn btn--ink btn--sm" data-qa-open aria-expanded="false">✍️ ${T("Sawaal likho", "Write a question")}</button></span></div>
    <form class="pqa__form" data-qa-form hidden novalidate>
      <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
      <label class="field"><span>${T("Aapka sawaal", "Your question")}</span><textarea name="question" rows="3" maxlength="400" required placeholder="${T("Jaise: kitna bhaari hai? Paani mein rakh sakte hain?", "e.g. How heavy is it? Can it hold water?")}"></textarea></label>
      <div class="field-row">
        <label class="field"><span>${T("Aapka naam", "Your name")}</span><input type="text" name="name" maxlength="40" autocomplete="name" required></label>
        <label class="field"><span>WhatsApp <em>(${T("optional, jawab aane pe batayenge", "optional, we'll tell you when it's answered")})</em></span><input type="tel" name="phone" maxlength="15" inputmode="tel" autocomplete="tel" placeholder="98765 43210"></label>
      </div>
      <p class="pqa__hint" data-qa-hint role="status"></p>
      <button type="submit" class="btn btn--accent">📤 ${T("Sawaal bhejo", "Send question")}</button>
    </form>`;
  const list = $("[data-qa-list]", sec), form = $("[data-qa-form]", sec), open = $("[data-qa-open]", sec), hint = $("[data-qa-hint]", sec);
  // one place to ask: the WhatsApp button moves in here, next to "Write a question"
  const wa = $("#pdpAsk");
  if (wa) { wa.className = "btn btn--ghost btn--sm pqa__wa"; const l = $("span", wa); if (l) l.textContent = T("WhatsApp pe poocho", "Ask on WhatsApp"); open.after(wa); }
  const draw = (qs) => {
    const cnt = $("[data-qa-count]", sec); if (cnt) { cnt.hidden = !qs.length; cnt.textContent = qs.length; }
    list.innerHTML = qs.length ? qs.map((q, i) => `<article class="qa">
        <div class="qa__row"><span class="qa__av" style="--n:${["#fff1a8", "#d7f4e8", "#ffd9cf", "#e6dcfa"][i % 4]}" aria-hidden="true">${escHtml((q.name || "?").trim().charAt(0).toUpperCase())}</span>
          <div class="qa__bub"><p>${escHtml(q.q)}</p><small class="mono">${escHtml(q.name)}${q.date ? " · " + escHtml(q.date) : ""}</small></div></div>
        <div class="qa__row qa__row--us"><div class="qa__bub qa__bub--us"><p>${escHtml(q.a)}</p><small class="hand">${T("— MakeMeProto team", "— the MakeMeProto team")}</small></div>${protoMini()}</div>
      </article>`).join("")
      : `<div class="pqa__empty">${protoMini(true)}<p class="hand">${T("Abhi tak koi sawaal nahi. Pehla aap poocho! 🙋", "No questions yet. Be the first to ask! 🙋")}</p></div>`;
  };
  if (CONFIG.forms && CONFIG.forms.endpoint) postEntry({ form: "questions", product: p.id }).then((r) => draw((r && r.ok && r.questions) || [])).catch(() => draw([]));
  else draw([]);
  open.addEventListener("click", () => { form.hidden = !form.hidden; open.setAttribute("aria-expanded", String(!form.hidden)); if (!form.hidden) $("textarea", form).focus(); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(form), question = String(f.get("question") || "").trim(), name = String(f.get("name") || "").trim();
    if (question.length < 8) { setHint(hint, T("Apna sawaal thoda detail mein likho.", "Write your question in a few words."), true); return; }
    if (name.length < 2) { setHint(hint, T("Apna naam likho 🙂", "Please add your name 🙂"), true); return; }
    const btn = $('button[type="submit"]', form); busy(btn, true, T("Bhej rahe hain…", "Sending…"));
    try {
      const r = await postEntry({ form: "ask", product: p.id, question, name, phone: String(f.get("phone") || ""), website: honeypot(form) });
      if (r && r.ok) { form.reset(); form.hidden = true; open.setAttribute("aria-expanded", "false"); toast({ icon: "🙌", title: T("Sawaal mil gaya!", "Question sent!"), text: T("Jawab jald yahan dikhega.", "The answer will show here soon."), timeout: 5000 }); }
      else setHint(hint, (r && r.message) || T("Bhej nahi paaye. Phir se try karo.", "Couldn't send. Please try again."), true);
    } catch (err) { setHint(hint, T("Bhej nahi paaye. Phir se try karo.", "Couldn't send. Please try again."), true); }
    busy(btn, false);
  });
}

/* ---------- 3D viewer: spin a product's model (from the shop) or your own STL (Instant price) ---------- */
window.mmpViewer = (() => {
  const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
  let THREE = null;
  function stlPositions(buf) {
    const dv = new DataView(buf), n = buf.byteLength >= 84 ? dv.getUint32(80, true) : 0;
    if (n && 84 + n * 50 === buf.byteLength) {
      const pos = new Float32Array(n * 9); let o = 84;
      for (let t = 0; t < n; t++) { o += 12; for (let k = 0; k < 9; k++) { pos[t * 9 + k] = dv.getFloat32(o, true); o += 4; } o += 2; }
      return pos;
    }
    const txt = new TextDecoder().decode(new Uint8Array(buf)), out = [], re = /vertex\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/g; let m;
    while ((m = re.exec(txt))) out.push(+m[1], +m[2], +m[3]);
    if (!out.length) throw new Error("empty");
    return new Float32Array(out);
  }
  async function open({ product, buffer, title, hex }) {
    const d = document.createElement("div");
    d.className = "v3d"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-label", T("3D mein dekho", "View in 3D"));
    d.innerHTML = `<div class="v3d__box"><div class="v3d__top"><p class="v3d__title hand">🧊 ${escHtml(title || T("Aapka model", "Your model"))}</p><button type="button" class="v3d__x" aria-label="${T("Band karo", "Close")}">✕</button></div>
      <div class="v3d__stage">${mmpLoader(T("Model laa raha hoon…", "Loading the model…"), "print")}</div>
      <p class="v3d__tip">${T("Ghumane ke liye drag karo · zoom ke liye pinch/scroll", "Drag to turn · pinch or scroll to zoom")}</p></div>`;
    document.body.appendChild(d); document.body.classList.add("v3d-on");
    let stop = false, renderer = null;
    const close = () => { stop = true; renderer?.dispose(); d.remove(); document.body.classList.remove("v3d-on"); removeEventListener("keydown", esc); };
    const esc = (e) => { if (e.key === "Escape") close(); };
    addEventListener("keydown", esc);
    $(".v3d__x", d).addEventListener("click", close);
    d.addEventListener("click", (e) => { if (e.target === d) close(); });
    const stage = $(".v3d__stage", d);
    try {
      if (!buffer) {
        const r = await postEntry({ form: "model", product });
        if (!r || !r.ok || !r.b64) throw new Error("none");
        const bin = atob(r.b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        buffer = u8.buffer;
      }
      THREE = THREE || await import(THREE_URL);
      if (stop) return;
      const pos = stlPositions(buffer), g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.computeVertexNormals(); g.computeBoundingBox();
      const bb = g.boundingBox, c = new THREE.Vector3(), size = new THREE.Vector3(); bb.getCenter(c); bb.getSize(size);
      g.translate(-c.x, -c.y, -c.z); g.rotateX(-Math.PI / 2);   // STL files are usually Z-up
      const r0 = Math.max(size.x, size.y, size.z) || 1;
      stage.innerHTML = "";
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
      stage.appendChild(renderer.domElement);
      const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(35, 1, r0 / 100, r0 * 20);
      const accent = hex || getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#FF5A1F";
      const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: accent, roughness: .55, metalness: .05 }));
      scene.add(mesh, new THREE.HemisphereLight(0xffffff, 0x444444, 1.2));
      const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(1, 2, 1.5); scene.add(sun);
      let rx = .45, ry = .6, dist = r0 * 2.2, drag = null, pinch = 0, last = performance.now();
      const pts = new Map();
      const fit = () => { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); };
      fit(); addEventListener("resize", fit);
      const el = renderer.domElement; el.style.touchAction = "none";
      el.addEventListener("pointerdown", (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); drag = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); });
      el.addEventListener("pointermove", (e) => {
        if (!pts.has(e.pointerId)) return;
        pts.set(e.pointerId, [e.clientX, e.clientY]);
        if (pts.size === 2) { const [a, b] = [...pts.values()], dd = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) dist = Math.max(r0 * .8, Math.min(r0 * 8, dist * pinch / dd)); pinch = dd; return; }
        if (drag) { ry += (e.clientX - drag[0]) * .01; rx = Math.max(-1.4, Math.min(1.4, rx + (e.clientY - drag[1]) * .01)); drag = [e.clientX, e.clientY]; last = performance.now(); }
      });
      const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; if (!pts.size) drag = null; };
      el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
      el.addEventListener("wheel", (e) => { e.preventDefault(); dist = Math.max(r0 * .8, Math.min(r0 * 8, dist * (1 + Math.sign(e.deltaY) * .1))); }, { passive: false });
      const loop = (t) => {
        if (stop) return;
        if (!drag && t - last > 1500) ry += .006;   // turns slowly by itself until touched
        cam.position.set(dist * Math.cos(rx) * Math.sin(ry), dist * Math.sin(rx), dist * Math.cos(rx) * Math.cos(ry)); cam.lookAt(0, 0, 0);
        renderer.render(scene, cam); requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    } catch (e) {
      console.error(e);
      stage.innerHTML = `<p class="v3d__err">${T("3D model khul nahi paaya. Photos dekho, ya WhatsApp pe poocho.", "The 3D model couldn't open. See the photos, or ask us on WhatsApp.")}</p>`;
    }
  }
  return { open };
})();

/* ---------- Gift card and referral cards (order confirmation and Track order) ---------- */
function mmpGiftCardsHtml(list, buyer) {
  if (!list || !list.length) return "";
  return `<section class="gcodes"><h2 class="gcodes__h">🎁 ${T("Aapke gift card", "Your gift cards")}</h2>
    <p class="gcodes__sub">${T("Har card ka code neeche hai. WhatsApp pe bhejo ya copy karo.", "Each card's code is below. Send it on WhatsApp or copy it.")}</p>
    ${list.map((g) => { const msg = `🎁 ${g.to ? `Hi ${g.to}! ` : ""}${g.from || buyer ? `${g.from || buyer} sent you` : "Here's"} a MakeMeProto gift card worth ₹${Number(g.amount).toLocaleString("en-IN")}!${g.message ? `\n\n“${g.message}”` : ""}\n\nYour code: ${g.code}\nUse it at checkout on makemeproto.com (valid till ${g.till}).`;
      return `<div class="gcard"><div class="gcard__face"><span class="gcard__ribbon" aria-hidden="true"></span><span class="gcard__logo">make<b>me</b>proto</span><b class="gcard__amt">₹${Number(g.amount).toLocaleString("en-IN")}</b><span class="gcard__code mono">${escHtml(g.code)}</span>${g.to ? `<span class="gcard__to hand">${T("For", "For")} ${escHtml(g.to)}</span>` : ""}</div>
        <div class="gcard__btns"><a class="btn btn--sm btn--wa" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${T("WhatsApp pe bhejo", "Send on WhatsApp")}</a><button type="button" class="btn btn--sm btn--ghost" data-copy="${escHtml(g.code)}">📋 ${T("Code copy", "Copy code")}</button></div></div>`; }).join("")}
  </section>`;
}
function mmpReferHtml(code) {
  if (!code) return "";
  const msg = `I order my 3D prints from MakeMeProto 🧡 Use my code ${code} and get ₹100 off your first order: ${location.origin.replace(/\/$/, "")}/shop.html`;
  return `<section class="rcard"><span class="rcard__tape" aria-hidden="true"></span><p class="rcard__kick hand">${T("Dost ko batao, dono ko ₹100 🎉", "Tell a friend, you both get ₹100 🎉")}</p>
    <div class="rcard__duo" aria-hidden="true"><span class="rcard__mini" style="--t:-4deg"><small class="mono">${T("aap", "you")}</small><b>₹100</b></span><svg viewBox="0 0 70 34"><path d="M4 22C18 2 48 2 64 18m0 0-8-2m8 2-2-8M66 14C52 32 22 32 6 16"/></svg><span class="rcard__mini" style="--t:4deg;--n:#d7f4e8"><small class="mono">${T("dost", "friend")}</small><b>₹100</b></span></div>
    <p class="rcard__t">${T("Aapka referral code", "Your referral code")}</p><p class="rcard__code mono">${escHtml(code)}</p>
    <p class="rcard__how">${T("Dost ko pehle order pe ₹100 off. Unka order hote hi aapko ₹100 ka code WhatsApp pe.", "Your friend gets ₹100 off their first order. When they order, you get a ₹100 code on WhatsApp.")}</p>
    <div class="rcard__btns"><a class="btn btn--sm btn--wa" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${T("Dost ko bhejo", "Share with a friend")}</a><button type="button" class="btn btn--sm btn--ghost" data-copy="${escHtml(code)}">📋 ${T("Code copy", "Copy code")}</button></div></section>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-copy]"); if (!b) return;
  const t = b.dataset.copy;
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast({ icon: "📋", title: T("Copy ho gaya", "Copied"), text: t, timeout: 2500 }))
    .catch(() => { prompt(T("Copy karo:", "Copy this:"), t); });
});


/* ---------- Pincode: delivery date and charge before checkout (product page, cart; checkout picks it up) ---------- */
const FAR_STATES = ["Andaman and Nicobar Islands", "Lakshadweep", "Ladakh", "Jammu and Kashmir", "Arunachal Pradesh", "Assam", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Sikkim", "Tripura"];
window.mmpPin = {
  KEY: "mmp-pin",
  get() { try { const p = JSON.parse(localStorage.getItem(this.KEY) || "null"); return p && /^[1-9]\d{5}$/.test(p.pin) ? p : null; } catch (e) { return null; } },
  save(p) { try { localStorage.setItem(this.KEY, JSON.stringify(p)); } catch (e) { /* private mode */ } window.dispatchEvent(new CustomEvent("mmp:pin", { detail: p })); },
  // India Post's public lookup (the same one checkout uses): pincode → district and state
  lookup(pin) {
    return fetch("https://api.postalpincode.in/pincode/" + pin).then((r) => r.json()).then((d) => {
      const po = d && d[0] && d[0].Status === "Success" && d[0].PostOffice && d[0].PostOffice[0];
      if (!po) throw new Error("pin");
      return { pin, district: po.District, state: po.State === "Delhi" || /delhi/i.test(po.State) ? "Delhi" : po.State };
    });
  },
  // "arrives by": the delivery days the app sets, plus a little for far-off states
  arrive(state) {
    const base = (window.mmpDays && window.mmpDays()) || 10, extra = FAR_STATES.includes(state) ? 3 : 0;
    const d = new Date(Date.now() + (base + extra) * 86400000);
    return { days: base + extra, date: d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }) };
  },
};
const pinboxHtml = (ctx) => { const p = mmpPin.get();
  return `<div class="pinbox" data-pinbox="${ctx}" role="group">
    <label class="pinbox__l" for="pin-${ctx}"><span aria-hidden="true">📍</span> ${T("Kahan bhejna hai?", "Delivering where?")}</label>
    <div class="ccoupon__form pinbox__row"><input id="pin-${ctx}" class="pinbox__in mono" type="text" inputmode="numeric" maxlength="6" autocomplete="postal-code" placeholder="${T("Pincode", "Pincode")}" value="${p ? p.pin : ""}">
      <button type="button" class="btn btn--ghost btn--sm pinbox__go">${T("Check", "Check")}</button></div>
    <p class="pinbox__out" data-pin-out role="status" aria-live="polite"></p></div>`; };
// what the pincode means for this product: charge + date (asks the shop for the real charge for that state)
async function pinResult(form, ids) {
  const out = $("[data-pin-out]", form), p = mmpPin.get(); if (!p) { out.innerHTML = ""; return; }
  const a = mmpPin.arrive(p.state);
  out.innerHTML = `<span class="pinbox__place">${escHtml(p.district)}, ${escHtml(p.state)}</span>`;
  let ship = "";
  if (ids && CONFIG.forms && CONFIG.forms.endpoint) {
    try {
      const q = await postEntry({ form: "cart", items: ids.map((id) => ({ id, qty: 1 })), state: p.state });
      if (q && q.ok) ship = (q.shipping + (q.packaging || 0)) > 0 ? T(`Delivery ₹${(q.shipping + (q.packaging || 0)).toLocaleString("en-IN")}`, `Delivery ₹${(q.shipping + (q.packaging || 0)).toLocaleString("en-IN")}`) + (q.freeShipAbove > 0 ? T(` · ₹${q.freeShipAbove.toLocaleString("en-IN")}+ pe shipping free`, ` · free shipping over ₹${q.freeShipAbove.toLocaleString("en-IN")}`) : "") : T("Free delivery 🎉", "Free delivery 🎉");
    } catch (e) { /* offline: date only */ }
  }
  out.innerHTML = `<span class="pinbox__ok"><span class="pinbox__ic" aria-hidden="true">🚚</span><span class="pinbox__txt"><b>${T(`${a.date} tak pahunchega`, `Arrives by ${a.date}`)}</b>
    <small>${escHtml(p.district)}, ${escHtml(p.state)} · ${T(`lagbhag ${a.days} din`, `about ${a.days} days`)}${ship ? " · " + ship : ""}</small></span></span>`;
}
function initPinbox(form, ids, onChange) {
  if (!form) return;
  const inp = $(".pinbox__in", form), out = $("[data-pin-out]", form);
  const go = async () => {
    const pin = inp.value.trim();
    if (!/^[1-9]\d{5}$/.test(pin)) { out.innerHTML = `<span class="pinbox__bad">${T("6 number ka pincode daalo", "Enter a 6-digit pincode")}</span>`; return; }
    if ((mmpPin.get() || {}).pin === pin && out.textContent) return;
    out.innerHTML = `<span class="pinbox__wait">${T("Dhoondh raha hoon…", "Checking…")}</span>`;
    try { mmpPin.save(await mmpPin.lookup(pin)); await pinResult(form, ids); onChange && onChange(); }
    catch (err) { out.innerHTML = `<span class="pinbox__bad">${T("Ye pincode nahi mila, ek baar check karo", "Couldn't find that pincode, please check it")}</span>`; }
  };
  inp.addEventListener("input", () => { inp.value = inp.value.replace(/\D/g, "").slice(0, 6); if (inp.value.length === 6) go(); });
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } });   // never submits the order form around it
  $(".pinbox__go", form).addEventListener("click", go);
  if (mmpPin.get()) pinResult(form, ids);
}

/* ---------- Dropdowns: our own picker instead of the phone's built-in popup ----------
   The real <select> stays (it holds the value and keeps forms working); a see-through button on top opens a menu in
   the site's style: a sheet from the bottom on phones, a small card under the field on laptops. */
(() => {
  const EMO = /^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*/u;
  let menu, cur;
  function close() {
    if (!menu || menu.hidden) return;
    menu.hidden = true; menu.classList.remove("is-open"); document.body.classList.remove("ssort-on");
    cur?.btn.setAttribute("aria-expanded", "false");
  }
  function open(sel, btn) {
    if (!menu) {
      menu = document.createElement("div"); menu.className = "ssort pickmenu"; menu.hidden = true; menu.setAttribute("role", "listbox");
      document.body.appendChild(menu);
      menu.addEventListener("click", (e) => {
        const b = e.target.closest("[data-i]"); if (!b || !cur) return;
        cur.sel.selectedIndex = +b.dataset.i; cur.sel.dispatchEvent(new Event("input", { bubbles: true })); cur.sel.dispatchEvent(new Event("change", { bubbles: true }));
        const f = cur.btn; close(); f.focus();
      });
      menu.addEventListener("keydown", (e) => {
        const opts = $$(".ssort__opt", menu), i = opts.indexOf(document.activeElement);
        if (e.key === "ArrowDown") { e.preventDefault(); opts[(i + 1) % opts.length]?.focus(); }
        if (e.key === "ArrowUp") { e.preventDefault(); opts[(i - 1 + opts.length) % opts.length]?.focus(); }
        if (e.key === "Escape" || e.key === "Tab") { const f = cur?.btn; close(); f?.focus(); }
      });
      document.addEventListener("click", (e) => { if (menu && !menu.hidden && !menu.contains(e.target) && !e.target.closest(".pick__btn")) close(); });
      addEventListener("resize", close);
      addEventListener("scroll", () => { if (menu && !menu.hidden && !menu.classList.contains("is-sheet")) close(); }, { passive: true });
    }
    cur = { sel, btn };
    const label = sel.closest("label")?.querySelector(":scope > span")?.textContent.trim() || sel.getAttribute("aria-label") || T("Chuno", "Choose");
    const opts = [...sel.options].map((o, i) => ({ o, i })).filter(({ o }) => !o.hidden && !(o.disabled && o.value === ""));
    menu.setAttribute("aria-label", label);
    menu.innerHTML = `<p class="ssort__h hand">${escHtml(label)}</p><div class="pickmenu__list">` + opts.map(({ o, i }) => {
      const m = o.text.match(EMO), ic = m ? m[1] : "", txt = m ? o.text.slice(m[0].length) : o.text, on = i === sel.selectedIndex && o.value !== "";
      return `<button type="button" role="option" class="ssort__opt${on ? " is-on" : ""}" aria-selected="${on}" data-i="${i}"${o.disabled ? " disabled" : ""}><i class="ssort__tick" aria-hidden="true"></i>${ic ? `<span class="ssort__ic" aria-hidden="true">${ic}</span>` : ""}<span class="ssort__txt">${escHtml(txt)}</span></button>`;
    }).join("") + `</div>`;
    const r = sel.getBoundingClientRect(), phone = innerWidth <= 560;
    menu.classList.toggle("is-sheet", phone);
    if (!phone) { menu.style.top = (r.bottom + scrollY + 6) + "px"; menu.style.left = (r.left + scrollX) + "px"; menu.style.width = r.width + "px"; }
    else { menu.style.top = menu.style.left = menu.style.width = ""; document.body.classList.add("ssort-on"); }
    menu.hidden = false; requestAnimationFrame(() => menu.classList.add("is-open"));
    btn.setAttribute("aria-expanded", "true");
    ($(".ssort__opt.is-on", menu) || $(".ssort__opt", menu))?.focus({ preventScroll: true });
  }
  function add(sel) {
    if (sel.dataset.pick || sel.multiple || sel.id === "shopSort" || sel.closest(".shopbar__sort, .no-pick")) return;
    sel.dataset.pick = "1";
    const wrap = document.createElement("span"); wrap.className = "pick";
    sel.before(wrap); wrap.appendChild(sel);
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "pick__btn"; btn.setAttribute("aria-haspopup", "listbox"); btn.setAttribute("aria-expanded", "false");
    const name = () => (sel.closest("label")?.querySelector(":scope > span")?.textContent.trim() || "") + ": " + (sel.selectedOptions[0]?.text || "");
    btn.setAttribute("aria-label", name());
    sel.addEventListener("change", () => btn.setAttribute("aria-label", name()));
    sel.tabIndex = -1; sel.setAttribute("aria-hidden", "true");
    wrap.appendChild(btn);
    btn.addEventListener("click", (e) => { e.preventDefault(); if (sel.disabled) return; menu && !menu.hidden && cur?.sel === sel ? close() : open(sel, btn); });
    btn.addEventListener("keydown", (e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open(sel, btn); } });
  }
  const scan = (root) => (root.matches?.("select") ? [root] : [...(root.querySelectorAll?.("select") || [])]).forEach(add);
  const start = () => { scan(document.body); new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => n.nodeType === 1 && scan(n)))).observe(document.body, { childList: true, subtree: true }); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();

/* ---------- WhatsApp buttons: every one is the same green button with the WhatsApp logo on the left ---------- */
(() => {
  const ICON = `<svg class="waic" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-2-1.2 7.5 7.5 0 0 1-1.4-1.7c-.1-.2 0-.4.1-.5l.4-.4.2-.4v-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4 15 15 0 0 0 1.5.6 3.6 3.6 0 0 0 1.7.1 2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3Z"/></svg>`;
  const SEL = '.btn[data-wa], a.btn[href*="wa.me"], a.btn[href*="api.whatsapp"], .btn--wa';
  function add(b) {
    if (b.matches(".makeit__chip, .handlink") || b.querySelector("svg.waic, svg") ) return;
    b.insertAdjacentHTML("afterbegin", ICON);
    // a 💬 at the start of the words would be a second icon
    const t = b.querySelector("svg.waic").nextSibling;
    if (t && t.nodeType === 3) t.nodeValue = t.nodeValue.replace(/^\s*💬\s*/u, " ");
  }
  const scan = (root) => (root.matches?.(SEL) ? [root] : [...(root.querySelectorAll?.(SEL) || [])]).forEach(add);
  const start = () => { scan(document.body); new MutationObserver((ms) => ms.forEach((m) => {
    const b = m.target.nodeType === 1 && m.target.closest?.(SEL); if (b) add(b);
    m.addedNodes.forEach((n) => n.nodeType === 1 && scan(n));
  })).observe(document.body, { childList: true, subtree: true }); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  addEventListener("mmp:lang", () => setTimeout(() => scan(document.body), 0));
})();

/* ---------- Emoji: Microsoft's Fluent Flat set everywhere (MIT licence) ----------
   Each emoji in the page is wrapped as <span class="emo"> with its Fluent picture as the background; the character
   stays inside (see-through), so copying text and code that reads textContent still work. Pictures come from jsDelivr's
   fast CDN (one cached file per emoji); HAVE lists the exact file names of the ones the site uses. */
(() => {
  const HAVE = new Set(["1f195", "1f300", "1f31f", "1f331", "1f338", "1f33f", "1f380", "1f381", "1f382", "1f389", "1f38a", "1f393", "1f39e-fe0f", "1f3a2", "1f3a5", "1f3a8", "1f3ac", "1f3e0", "1f3ea", "1f3f7-fe0f", "1f440", "1f446", "1f447", "1f44b", "1f44d", "1f44e", "1f44f", "1f48c", "1f494", "1f499", "1f49a", "1f49b", "1f49c", "1f4a1", "1f4a7", "1f4aa", "1f4ac", "1f4ad", "1f4af", "1f4b0", "1f4b3", "1f4b5", "1f4b8", "1f4bc", "1f4c2", "1f4c5", "1f4c9", "1f4ca", "1f4cc", "1f4cd", "1f4cf", "1f4d0", "1f4d2", "1f4dc", "1f4e4", "1f4e6", "1f4f1", "1f4f2", "1f4f6", "1f4f7", "1f4f8", "1f4f9", "1f4ff", "1f501", "1f504", "1f50c", "1f50d", "1f50e", "1f511", "1f512", "1f514", "1f516", "1f517", "1f525", "1f527", "1f549-fe0f", "1f578-fe0f", "1f58a-fe0f", "1f5a4", "1f5a8-fe0f", "1f5bc-fe0f", "1f5d1-fe0f", "1f600", "1f601", "1f602", "1f603", "1f604", "1f605", "1f606", "1f607", "1f609", "1f60a", "1f60b", "1f60d", "1f60e", "1f60f", "1f610", "1f611", "1f612", "1f613", "1f614", "1f615", "1f616", "1f618", "1f61b", "1f61c", "1f61e", "1f61f", "1f620", "1f621", "1f622", "1f623", "1f624", "1f625", "1f626", "1f627", "1f628", "1f629", "1f62a", "1f62b", "1f62c", "1f62d", "1f62e", "1f62f", "1f630", "1f631", "1f632", "1f633", "1f634", "1f635", "1f636", "1f637", "1f641", "1f642", "1f643", "1f644", "1f645", "1f64b", "1f64c", "1f64f", "1f680", "1f69a", "1f6aa", "1f6cd-fe0f", "1f6d2", "1f6df", "1f6e0-fe0f", "1f90d", "1f910", "1f912", "1f914", "1f915", "1f917", "1f91d", "1f91e", "1f922", "1f923", "1f924", "1f927", "1f929", "1f92a", "1f92b", "1f92d", "1f92e", "1f92f", "1f970", "1f971", "1f973", "1f974", "1f97a", "1f9e1", "1f9e9", "1f9ea", "1f9f2", "1f9f5", "1f9fe", "1fa7a", "1fa94", "1faa7", "1fab4", "1fae5", "2194-fe0f", "23f1-fe0f", "23f3", "23f8-fe0f", "25b6-fe0f", "2615", "2665-fe0f", "267b-fe0f", "26a0-fe0f", "26a1", "2705", "270b", "270c-fe0f", "270d-fe0f", "270f-fe0f", "2716-fe0f", "2728", "274c", "2764-fe0f", "2b06-fe0f", "2b07-fe0f", "2b50"]);
  let RE;
  try { RE = new RegExp("\\p{Extended_Pictographic}(?:\\uFE0F|\\u20E3|[\\u{1F3FB}-\\u{1F3FF}])*(?:\\u200D\\p{Extended_Pictographic}(?:\\uFE0F|[\\u{1F3FB}-\\u{1F3FF}])*)*", "gu"); } catch (e) { return; }
  const CDN = "https://cdn.jsdelivr.net/npm/@lobehub/fluent-emoji-flat@1.1.0/assets/";
  const SKIP = /^(SCRIPT|STYLE|TEXTAREA|INPUT|SELECT|OPTION|CODE|PRE|TITLE|NOSCRIPT|CANVAS)$/;
  const tried = new Map();   // remote names that failed → fall back to the phone's own emoji
  function pick(s) {
    const cps = [...s].map((c) => c.codePointAt(0).toString(16)), a = cps.join("-"), b = cps.filter((x) => x !== "fe0f").join("-");
    for (const n of [a, b, a + "-fe0f"]) if (HAVE.has(n)) return { url: CDN + n + ".svg" };
    const first = cps[0];
    const real = parseInt(first, 16) >= 0x1f000 || s.includes("\uFE0F");
    return real ? { url: CDN + (s.includes("\uFE0F") ? a : a + "-fe0f") + ".svg", alt: CDN + b + ".svg", remote: true } : null;
  }
  function wrap(node) {
    const t = node.nodeValue;
    RE.lastIndex = 0;
    if (!RE.test(t)) return;
    RE.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let at = 0, m, changed = false;
    while ((m = RE.exec(t))) {
      const p = pick(m[0]);
      if (!p) continue;
      changed = true;
      if (m.index > at) frag.appendChild(document.createTextNode(t.slice(at, m.index)));
      const sp = document.createElement("span");
      sp.className = "emo"; sp.textContent = m[0];
      sp.style.setProperty("--e", `url("${p.url}")`);
      if (p.remote) check(sp, p);
      frag.appendChild(sp);
      at = m.index + m[0].length;
    }
    if (!changed) return;
    if (at < t.length) frag.appendChild(document.createTextNode(t.slice(at)));
    const host = node.parentNode;
    host.replaceChild(frag, node);
    emojiLeft(host);
  }
  /* buttons: an emoji always sits on the left of the words ("📤 Send", never "Send 📤") */
  function emojiLeft(el) {
    if (!el.closest || !el.closest(".btn, .xbtn, .pick__btn, button")) return;
    const kids = [...el.childNodes].filter((n) => !(n.nodeType === 3 && !n.nodeValue.trim()));
    const last = kids[kids.length - 1];
    if (kids.length < 2 || !last.classList || !last.classList.contains("emo") || (kids[0].classList && kids[0].classList.contains("emo"))) return;
    const prev = last.previousSibling;
    if (prev && prev.nodeType === 3) prev.nodeValue = prev.nodeValue.replace(/\s+$/, "");
    el.insertBefore(last, el.firstChild);
    last.after(document.createTextNode(" "));
  }
  function check(sp, p) {
    const done = tried.get(p.url);
    if (done === false) { sp.classList.add("emo--off"); return; }
    if (done === true) return;
    const i = new Image();
    i.onload = () => tried.set(p.url, true);
    i.onerror = () => {
      const j = new Image();
      j.onload = () => { sp.style.setProperty("--e", `url("${p.alt}")`); };
      j.onerror = () => { tried.set(p.url, false); sp.classList.add("emo--off"); };
      j.src = p.alt;
    };
    i.src = p.url;
  }
  function scan(root) {
    if (!root) return;
    if (root.nodeType === 3) { const pe = root.parentElement; if (pe && !SKIP.test(pe.nodeName) && !pe.closest(".emo, svg, [contenteditable], .no-emo")) wrap(root); return; }
    if (root.nodeType !== 1 || SKIP.test(root.nodeName) || root.closest(".emo, svg, [contenteditable], .no-emo")) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => {
      const pe = n.parentElement;
      return !pe || SKIP.test(pe.nodeName) || pe.closest(".emo, svg, [contenteditable], .no-emo") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } });
    const list = []; let n;
    while ((n = w.nextNode())) list.push(n);
    list.forEach(wrap);
  }
  let queue = new Set(), busy = false;
  const flush = () => { busy = false; const q = [...queue]; queue = new Set(); q.forEach((x) => x.isConnected && scan(x)); };
  const obs = new MutationObserver((muts) => {
    muts.forEach((m) => { if (m.type === "characterData") queue.add(m.target); else m.addedNodes.forEach((x) => queue.add(x)); });
    if (!busy) { busy = true; requestAnimationFrame(flush); }
  });
  const start = () => { scan(document.body); obs.observe(document.body, { childList: true, subtree: true, characterData: true }); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();

/* install as an app: works offline, and a small "add to home screen" card once the visitor has come back */
(() => {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  addEventListener("load", () => { navigator.serviceWorker.register("sw.js").catch(() => {}); });
  const KEY = "mmp-install", store = (k, v) => { try { v === undefined ? (v = localStorage.getItem(k)) : localStorage.setItem(k, v); return v; } catch (e) { return null; } };
  const visits = +(store("mmp-visits") || 0) + 1; store("mmp-visits", String(visits));
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (standalone || store(KEY) || visits < 2) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);
  let ev = null;
  const show = () => {
    if (document.querySelector(".appcard")) return;
    const d = document.createElement("div"); d.className = "appcard"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", "Add to home screen");
    d.innerHTML = `<img src="assets/app/icon-192.png" alt="" width="44" height="44"><div class="appcard__t"><b>Get the MakeMeProto app</b><span>${ios ? "Tap <b>Share</b> then <b>Add to Home Screen</b>." : "One tap to shop and track orders. Works offline."}</span></div>
      ${ios ? "" : `<button type="button" class="btn btn--accent appcard__go">Install</button>`}<button type="button" class="appcard__x" aria-label="Not now">✕</button>`;
    d.addEventListener("click", async (e) => {
      if (e.target.closest(".appcard__go") && ev) { ev.prompt(); const r = await ev.userChoice.catch(() => null); ev = null; store(KEY, r && r.outcome === "accepted" ? "yes" : "no"); d.remove(); }
      if (e.target.closest(".appcard__x")) { store(KEY, "no"); d.remove(); }
    });
    document.body.appendChild(d);
  };
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); ev = e; setTimeout(show, 6000); });
  addEventListener("appinstalled", () => { store(KEY, "yes"); document.querySelector(".appcard")?.remove(); });
  if (ios) setTimeout(show, 8000);
})();

/* shop funnel steps for the Ops app (Visitors → Shop funnel): each counted once per visit, only on the live site */
window.mmpEvent = (name) => {
  try {
    if (!/(^|\.)makemeproto\.com$/.test(location.hostname) || !navigator.sendBeacon || !(CONFIG.forms && CONFIG.forms.endpoint)) return;
    const k = "mmp-ev-" + name; if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1");
    navigator.sendBeacon(CONFIG.forms.endpoint, new Blob([JSON.stringify({ form: "visit", page: "ev." + name, event: true })], { type: "text/plain" }));
  } catch (e) { /* counting is never worth an error */ }
};
/* visit counts for the Ops app (no cookies, no personal data): page, where the visit came from, first visit today or not.
   Only on the live site, once per page per session. */
(() => {
  try {
    if (!/(^|\.)makemeproto\.com$/.test(location.hostname) || !navigator.sendBeacon || !(typeof CONFIG !== "undefined" && CONFIG.forms && CONFIG.forms.endpoint)) return;
    const page = (document.body.dataset.page || location.pathname.replace(/^\/|\.html$/g, "") || "index").slice(0, 60);
    const seenKey = "mmp-vp-" + page;
    if (sessionStorage.getItem(seenKey)) return;
    sessionStorage.setItem(seenKey, "1");
    const u = new URLSearchParams(location.search);
    let src = "";
    if (!sessionStorage.getItem("mmp-vsrc")) {   // only the first page of a visit says where it came from
      const ref = (() => { try { return document.referrer ? new URL(document.referrer).hostname.replace(/^www\.|^m\.|^l\./, "") : ""; } catch (e) { return ""; } })();
      src = (u.get("utm_source") || u.get("src") || "").toLowerCase().slice(0, 30)
        || (/google\./.test(ref) ? "google" : /instagram/.test(ref) ? "instagram" : /facebook|fb\.com/.test(ref) ? "facebook" : /whatsapp|wa\.me/.test(ref) ? "whatsapp"
        : /linkedin|lnkd/.test(ref) ? "linkedin" : /bing\./.test(ref) ? "bing" : /youtube/.test(ref) ? "youtube" : /justdial|indiamart|tradeindia/.test(ref) ? ref.split(".")[0]
        : ref && !/makemeproto\.com$/.test(ref) ? ref.slice(0, 30) : "direct");
      sessionStorage.setItem("mmp-vsrc", src);
    }
    const today = new Date().toISOString().slice(0, 10);
    const fresh = localStorage.getItem("mmp-vday") !== today;
    if (fresh) localStorage.setItem("mmp-vday", today);
    navigator.sendBeacon(CONFIG.forms.endpoint, new Blob([JSON.stringify({ form: "visit", page, src, fresh, phone: matchMedia("(max-width: 760px)").matches })], { type: "text/plain" }));
  } catch (e) { /* counting is never worth an error */ }
})();

/* ---------- Gift cards page: pick an amount, write a note, add to the cart ---------- */
document.addEventListener("DOMContentLoaded", () => {
  const form = $("#giftForm"); if (!form) return;
  let amt = 1000;
  const chips = $$("[data-amt]", form), custom = $("[data-gift-custom]", form), cin = $('input[name="amount"]', form), hint = $("[data-gift-hint]", form);
  const value = () => amt === "custom" ? Math.round(Number(cin.value) || 0) : amt;
  const OCC = {
    birthday: ["🎂", T("Happy birthday!", "Happy birthday!"), "Happy birthday! Print something fun 🎉"],
    festive: ["🪔", T("Happy Diwali!", "Happy festivities!"), "Wishing you light, sweets and a cool 3D print 🪔"],
    thanks: ["🙏", T("Shukriya!", "Thank you!"), "A small thank you for being awesome 🙏"],
    team: ["💼", T("Team ke liye!", "For the team!"), "Thanks for a great year, team! Pick something for your desk 💼"],
    love: ["💝", T("Bas yun hi", "Just because"), "Saw this and thought of you 💝"],
  };
  let occ = "birthday";
  const stage = $("[data-gift-theme]"), msgBox = $('textarea[name="message"]', form);
  $$("[data-occ]", form).forEach((c) => c.addEventListener("click", () => {
    $$("[data-occ]", form).forEach((x) => { x.classList.toggle("is-on", x === c); x.setAttribute("aria-checked", String(x === c)); });
    occ = c.dataset.occ; stage.dataset.giftTheme = occ;
    msgBox.placeholder = OCC[occ][2];
    stage.classList.remove("is-pop"); void stage.offsetWidth; stage.classList.add("is-pop");
    paint();
  }));
  const paint = () => {
    const v = value();
    $("[data-gift-amt]").textContent = v ? "₹" + v.toLocaleString("en-IN") : "₹—";
    const to = $('input[name="to"]', form).value.trim();
    $("[data-gift-to]").textContent = to ? T("Ke liye: ", "For ") + to : T("Aapke khaas ke liye", "For someone special");
    const m = $('textarea[name="message"]', form).value.trim(), mb = $("[data-gift-msg]");
    mb.textContent = m ? "“" + m + "”" : ""; mb.hidden = !m;
    $("[data-gift-emoji]").textContent = OCC[occ][0]; $("[data-gift-occ]").textContent = OCC[occ][1];
  };
  chips.forEach((c) => c.addEventListener("click", () => {
    chips.forEach((x) => { x.classList.toggle("is-on", x === c); x.setAttribute("aria-checked", String(x === c)); });
    amt = c.dataset.amt === "custom" ? "custom" : Number(c.dataset.amt);
    custom.hidden = amt !== "custom"; if (amt === "custom") cin.focus();
    paint();
  }));
  form.addEventListener("input", paint);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = value();
    if (!(v >= 300 && v <= 50000)) { setHint(hint, T("Amount ₹300 se ₹50,000 ke beech rakho.", "Pick an amount between ₹300 and ₹50,000."), true); return; }
    const f = new FormData(form), qty = Math.max(1, Math.min(50, Math.round(Number(f.get("qty")) || 1)));
    setHint(hint, "");
    mmpCart.add({ id: "giftcard", title: `Gift card ₹${v.toLocaleString("en-IN")}`, category: "Gift card", price: v, amount: v,
      to: String(f.get("to") || "").trim(), from: String(f.get("from") || "").trim(), message: String(f.get("message") || "").trim() || OCC[occ][2], qty });
    toast({ kind: "ok", icon: "🎁", title: T("Cart mein aa gaya", "Added to your cart"), text: `${qty} × ₹${v.toLocaleString("en-IN")}`, timeout: 4000,
      actions: [{ label: T("🛒 Cart dekho", "🛒 View cart"), href: "cart.html" }] });
  });
  paint();
});
