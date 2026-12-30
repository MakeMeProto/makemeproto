/**
 * MakeMeProto website forms → Google Sheet + Google Drive
 * ----------------------------------------------------------------
 * Paste this whole file into a Google Apps Script project (script.google.com)
 * while signed in to the MakeMeProto Google account, then:
 *   1. Run  setup()  once (allow the permissions it asks for).
 *   2. Deploy → New deployment → Web app · Execute as: Me · Who has access: Anyone.
 *   3. Copy the web app URL into CONFIG.forms.endpoint in js/main.js.
 * Full steps: backend/forms/README.md
 */

/* ------------------------- Settings ------------------------- */
const SETTINGS = {
  notifyEmail: "contact@makemeproto.com",   // gets an email for every new entry ("" = no email)
  siteUrl: "https://makemeproto.com",       // used in newsletter emails (welcome + unsubscribe link)
  sendWelcome: true,                        // email new newsletter subscribers a welcome note
  notifyOnSubscribe: false,                 // also email you for every new subscriber
  sheetName: "MakeMeProto · Website forms",
  folderName: "MakeMeProto · Website uploads",

  // Abuse and storage guards
  maxPerMinute: 10,          // whole site, all forms together
  maxPerPhonePerHour: 4,     // same phone number
  maxPerDay: 150,            // whole site, per day
  maxUploadMbPerDay: 400,    // all files together, per day
  stopUploadsAtPct: 85,      // stop saving files when Drive is this full (entries are still saved)
  minSecondsOnForm: 3,       // bots submit instantly

  // How long uploaded files are kept, in days (then moved to Drive trash)
  keepDays: { quote: 120, careers: 365 },

  // Allowed files per form: extension → max MB
  files: {
    quote:   { stl: 100, jpg: 100, jpeg: 100, png: 100, webp: 100, heic: 100 },   // files over 20 MB go straight to Drive (see bigUpload_)
    careers: { pdf: 5, doc: 5, docx: 5, jpg: 5, jpeg: 5, png: 5 },
    contact: {},
    newsletter: {},
  },
  maxFilesPerEntry: 2,
};

const TABS = {
  quote:   ["Received", "Reference", "Status", "Customer name", "WhatsApp number", "Material", "Infill density", "Colour", "Quantity", "Estimated weight", "Dimensions", "Website estimate", "Customer notes", "Attachments", "Submitted from",
            "Customer update", "Courier", "Tracking number", "Expected by", "Photos",   // update…expected and photos are shown to the customer on the Track order page
            "Team note", "Changed by", "Changed at", "Last change",   // for the two of us only: never shown to the customer
            "Order items", "Order amounts", "Delivery address", "Email", "Online payment",   // shop checkout orders (JSON), filled by checkout_
            "Order name", "Their order ID", "Status times", "WhatsApp updates", "Deal"],   // Status times: "Printing · 21 Dec 2026, 14:05" per line, for the tracking timeline; team only: what the order is ("Name lamp – RIYA") and the customer's or marketplace's own order number
  contact: ["Received", "Reference", "Status", "Customer name", "Phone number", "Service required", "Message", "Submitted from"],
  careers: ["Received", "Reference", "Status", "Position", "Applicant name", "Phone number", "Email address", "City", "Portfolio link", "Cover note", "Attachments", "Submitted from"],
  newsletter: ["Subscribed", "Reference", "Status", "Email address", "First name", "Interests", "Language", "Submitted from", "Unsubscribe key"],
};
const HEADER_VERSION = "20-q2";
/* Team only: where a deal stands before (or instead of) an order going ahead. Never shown to the customer. */
const DEALS = ["", "Waiting on customer", "Price not agreed", "Can't make it", "No reply", "Lost"];

/* Order stages the customer sees on the Track order page. Pick one from the Status dropdown in the Quotes tab. */
const ORDER_STATUSES = ["New", "Quote sent", "Confirmed", "3D modeling", "Printing", "Ready", "Shipped", "Delivered", "On hold", "Cancelled", "Refunded"];   // bump when the headers above change; the sheet is updated on the next entry
const TAB_TITLES = { quote: "Quotes", contact: "Contact", careers: "Careers", newsletter: "Subscribers" };
const PREFIX = { quote: "Q", contact: "C", careers: "J", newsletter: "N" };

/* ------------------------- One-time setup ------------------------- */
function setup() {
  const props = PropertiesService.getScriptProperties();
  let ss;
  const sheetId = props.getProperty("SHEET_ID");
  if (sheetId) ss = SpreadsheetApp.openById(sheetId);
  else { ss = SpreadsheetApp.create(SETTINGS.sheetName); props.setProperty("SHEET_ID", ss.getId()); }
  Object.keys(TABS).forEach((form) => {
    let sh = ss.getSheetByName(TAB_TITLES[form]);
    if (!sh) sh = ss.insertSheet(TAB_TITLES[form]);
    if (sh.getLastRow() === 0) {
      sh.appendRow(TABS[form]);
      sh.getRange(1, 1, 1, TABS[form].length).setFontWeight("bold").setBackground("#FFE4D6");
      sh.setFrozenRows(1);
    }
  });
  const first = ss.getSheetByName("Sheet1");
  if (first && ss.getSheets().length > 1) ss.deleteSheet(first);

  if (!props.getProperty("FOLDER_ID")) props.setProperty("FOLDER_ID", DriveApp.createFolder(SETTINGS.folderName).getId());

  // daily clean-up of old uploads
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === "cleanup").forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("cleanup").timeBased().everyDays(1).atHour(3).create();

  Logger.log("Sheet:  " + ss.getUrl());
  Logger.log("Folder: " + DriveApp.getFolderById(props.getProperty("FOLDER_ID")).getUrl());
}

/* ------------------------- Web app ------------------------- */
function doGet() {
  return json_({ ok: true, service: "makemeproto-forms" });
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (body && body.form === "admin") return json_(admin_(body));       // the MakeMeProto Ops app
    if (body && body.form === "track") return json_(track_(body));
    if (body && body.form === "waupdates") return json_(waUpdates_(body));
    if (body && body.form === "returnreq") return json_(returnRequest_(body));
    if (body && body.form === "invoice") return json_(invoice_(body));          // Track page: the order's invoice, drawn as the same PDF the app makes   // Track page: return / replacement request, lands in the app's Inbox   // Track page: "Send me updates on WhatsApp" on / off
    if (body && body.form === "visit") return json_(visit_(body));           // a page view from the live site (counts only), for the app's Visitors screen
    if (body && body.form === "gallery") return json_(gallery_());           // the website's Gallery page
    if (body && body.form === "pricing") return json_(pricing_());           // the website's price calculator and material cards
    if (body && body.form === "products") return json_(products_());         // the website's Shop
    if (body && body.form === "release") return json_(release_(body));       // a new app version from GitHub Actions
    if (body && body.form === "cart") return json_(cartQuote_(body));         // the Shop cart: prices, coupon, shipping (never trusts the browser's prices)
    if (body && body.form === "checkout") return json_(checkout_(body));     // places a Shop order and opens a Razorpay payment for it
    if (body && body.form === "paid") return json_(paymentDone_(body));      // Razorpay says it's paid: check the signature, confirm the order
    if (body && body.form === "linkPaid") return json_(linkPaid_(body));     // a payment link from the app was paid (the customer lands on Track order)
    if (body && body.form === "review") return json_(reviewSubmit_(body));   // a customer review from the website, waits for approval in the app
    if (body && body.form === "reviews") return json_(reviewsPublic_(body)); // approved reviews for a product page or the feedback section
    if (body && body.form === "orderReview") return json_(orderReview_(body));     // the one-link review page: what this order had, to rate it all at once
    if (body && body.form === "orderReviewSend") return json_(orderReviewSend_(body)); // ...and the ratings from it: one review per product, all verified
    if (body && body.form === "ask") return json_(questionSubmit_(body));      // a question on a product page, answered in the app
    if (body && body.form === "questions") return json_(questionsPublic_(body)); // answered questions for a product page
    if (body && body.form === "model") return json_(productModel_(body));      // a product's 3D model (STL) for the website's 3D viewer
    if (body && body.form === "photo") return json_(customerPhoto_(body));
    if (body && body.form === "bigupload") return json_(bigUpload_(body));
    if (body && body.form === "pricealert") return json_(priceAlert_(body));   // "tell me on WhatsApp if the price drops"   // a big STL or photo: the browser uploads it straight to Drive   // a customer's photo for a personalised product (e.g. a lithophane lamp)
    const check = checkEntry(body, SETTINGS);
    if (check.silent) return json_({ ok: true, ref: makeRef(PREFIX[body.form] || "X") });   // a bot: pretend it worked, save nothing
    if (!check.ok) return json_(check);

    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    let limit;
    try { limit = takeQuota_(body, check.uploadBytes); } finally { lock.releaseLock(); }
    if (!limit.ok) return json_(limit);

    if (body.form === "newsletter") return json_(subscribe_(body));
    if (body.form === "unsubscribe") return json_(unsubscribe_(body));

    const ref = makeRef(PREFIX[body.form]);
    const saved = saveFiles_(body, ref, check.files);
    claimBig_(body, ref, check.big || [], saved);
    appendRow_(body, ref, saved);
    if (body.form === "quote" && body.fields && body.fields.product) countProductOrder_(String(body.fields.product));   // ordered from the Shop
    notify_(body, ref, saved);
    return json_({ ok: true, ref: ref, filesSaved: saved.links.length, filesSkipped: saved.skipped });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: "server", message: "Something went wrong on our side." });
  }
}

/* ------------------------- Checks (pure, also unit-tested) ------------------------- */
function checkEntry(b, S) {
  const bad = (error, message) => ({ ok: false, error: error, message: message });
  if (!b || !(TABS[b.form] || b.form === "unsubscribe")) return bad("form", "Unknown form.");
  if (b.website) return { ok: false, silent: true };                       // honeypot field, humans never see it
  const f = b.fields || {};
  if (b.form === "unsubscribe") {                                          // one click from an email link
    return /^[A-Za-z0-9]{16,64}$/.test(String(f.key || "")) ? { ok: true, files: [], uploadBytes: 0 } : bad("key", "This unsubscribe link isn't valid. Please email us and we'll remove you.");
  }
  if (!(Number(b.elapsed) >= S.minSecondsOnForm * 1000)) return bad("fast", "That was quick! Please try again.");
  if (b.form === "newsletter") {
    if (!validEmail(f.email)) return bad("email", "That email doesn't look right.");
    if (countLinks(JSON.stringify(f)) > 0) return bad("spam", "Links aren't allowed here.");
    return { ok: true, files: [], uploadBytes: 0 };
  }
  const name = clean(f.name, 80), phone = digits(f.phone);
  if (!name || name.length < 2) return bad("name", "Please add your name.");
  if (!validPhone(phone)) return bad("phone", "Please add a valid 10-digit mobile number.");
  if (b.form === "careers" && f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(f.email))) return bad("email", "That email doesn't look right.");
  if (/https?:\/\//i.test(String(f.name || "")) || countLinks(JSON.stringify(f)) > 3) return bad("spam", "Too many links.");

  const allowed = S.files[b.form] || {};
  const files = Array.isArray(b.files) ? b.files : [];
  if (files.length > S.maxFilesPerEntry) return bad("files", "Too many files.");
  let uploadBytes = 0;
  const ok = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i] || {};
    const ext = String(file.name || "").toLowerCase().split(".").pop();
    if (!allowed[ext]) return bad("filetype", "This file type isn't allowed: ." + ext);
    const bytes = Math.floor(String(file.data || "").length * 3 / 4);
    if (!bytes) return bad("file", "A file was empty.");
    if (bytes > allowed[ext] * 1048576) return bad("filesize", file.name + " is bigger than " + allowed[ext] + " MB.");
    uploadBytes += bytes;
    ok.push({ name: safeName(file.name), ext: ext, data: file.data, bytes: bytes });
  }
  const big = (Array.isArray(b.big) ? b.big : []).slice(0, S.maxFilesPerEntry).map((x) => ({ id: String(x && x.id || ""), name: safeName(String(x && x.name || "file")) }))
    .filter((x) => /^[\w-]{20,80}$/.test(x.id) && allowed[x.name.toLowerCase().split(".").pop()]);
  if (ok.length + big.length > S.maxFilesPerEntry) return bad("files", "Too many files.");
  return { ok: true, files: ok, big: big, uploadBytes: uploadBytes };
}

// Does the file really look like what its name says? (first bytes of the file)
function looksLike(ext, bytes, totalLength) {
  const b = (i) => (bytes[i] + 256) % 256;
  const ascii = (from, n) => String.fromCharCode.apply(null, Array.prototype.slice.call(bytes, from, from + n).map((x) => (x + 256) % 256));
  switch (ext) {
    case "stl": {
      if (/^\s*solid/i.test(ascii(0, 80)) && /facet|endsolid/i.test(ascii(0, Math.min(bytes.length, 2048)))) return true;
      if (totalLength < 134) return false;
      const tris = b(80) + b(81) * 256 + b(82) * 65536 + b(83) * 16777216;
      return tris > 0 && 84 + tris * 50 === totalLength;
    }
    case "jpg": case "jpeg": return b(0) === 0xFF && b(1) === 0xD8 && b(2) === 0xFF;
    case "png": return b(0) === 0x89 && ascii(1, 3) === "PNG";
    case "webp": return ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP";
    case "heic": return ascii(4, 4) === "ftyp";
    case "pdf": return ascii(0, 5) === "%PDF-";
    case "docx": return b(0) === 0x50 && b(1) === 0x4B && b(2) === 0x03 && b(3) === 0x04;
    case "doc": return b(0) === 0xD0 && b(1) === 0xCF && b(2) === 0x11 && b(3) === 0xE0;
  }
  return false;
}

function clean(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max || 500); }
function digits(v) { return String(v || "").replace(/\D/g, ""); }
function validEmail(v) { const e = String(v || "").trim(); return e.length <= 120 && /^[^\s@<>",;]+@[^\s@<>",;]+\.[a-z]{2,}$/i.test(e); }
function validPhone(p) { return /^(91)?[6-9]\d{9}$/.test(p) || /^\d{11,15}$/.test(p) && !/^91/.test(p); }
function countLinks(s) { return (String(s).match(/https?:\/\//gi) || []).length; }
function safeName(n) { return String(n || "file").replace(/[^\w.\- ]+/g, "_").replace(/\s+/g, " ").slice(-80); }
// Sheets treats text starting with = + - @ as a formula; keep it as plain text
function cell(v) { const s = String(v == null ? "" : v); return /^[=+\-@]/.test(s) ? "'" + s : s; }
function makeRef(prefix) {
  const t = new Date(), pad = (n) => ("0" + n).slice(-2);
  const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
  return prefix + "-" + pad(t.getDate()) + pad(t.getMonth() + 1) + "-" + rand;
}

/* ------------------------- Limits ------------------------- */
function takeQuota_(b, uploadBytes) {
  const cache = CacheService.getScriptCache(), props = PropertiesService.getScriptProperties();
  const minuteKey = "m" + Math.floor(Date.now() / 60000);
  const perMin = Number(cache.get(minuteKey) || 0);
  if (perMin >= SETTINGS.maxPerMinute) return { ok: false, error: "busy", message: "We're getting a lot of requests. Please try again in a minute." };

  const who = b.form === "newsletter" ? String(b.fields.email || "").toLowerCase().trim() : b.form === "unsubscribe" ? String(b.fields.key || "") : digits(b.fields.phone);
  const phoneKey = "p" + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, who)).slice(0, 20);
  const perPhone = Number(cache.get(phoneKey) || 0);
  if (perPhone >= SETTINGS.maxPerPhonePerHour) return { ok: false, error: "phone-limit", message: "You've sent a few already. We'll reply soon, or WhatsApp us." };

  const day = Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyyMMdd");
  const used = JSON.parse(props.getProperty("day") || "{}");
  const today = used.d === day ? used : { d: day, n: 0, mb: 0 };
  if (today.n >= SETTINGS.maxPerDay) return { ok: false, error: "day-limit", message: "We've hit today's limit. Please WhatsApp us instead." };
  const mb = uploadBytes / 1048576;
  b._noFiles = today.mb + mb > SETTINGS.maxUploadMbPerDay;   // over the daily upload budget: save the entry, skip the files

  today.n++; if (!b._noFiles) today.mb += mb;
  props.setProperty("day", JSON.stringify(today));
  cache.put(minuteKey, String(perMin + 1), 120);
  cache.put(phoneKey, String(perPhone + 1), 3600);
  return { ok: true };
}

function driveFull_() {
  try { return DriveApp.getStorageUsed() / DriveApp.getStorageLimit() * 100 >= SETTINGS.stopUploadsAtPct; }
  catch (e) { return false; }
}

/* ------------------------- Saving ------------------------- */
function saveFiles_(b, ref, files) {
  const out = { links: [], files: [], skipped: 0, reason: "" };
  if (!files.length) return out;
  if (b._noFiles || driveFull_()) {
    out.skipped = files.length; out.reason = b._noFiles ? "daily upload limit" : "Drive almost full";
    alertOnce_("Uploads paused: " + out.reason, "New files are not being saved to Drive (" + out.reason + "). Entries still arrive in the sheet. Free up space in Drive or raise the limit in SETTINGS.");
    return out;
  }
  const root = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty("FOLDER_ID"));
  const month = Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM");
  const folder = child_(child_(root, b.form === "careers" ? "Careers" : "Quotes"), month);
  files.forEach((f) => {
    const bytes = Utilities.base64Decode(f.data);
    if (!looksLike(f.ext, bytes.slice(0, 2048), bytes.length)) { out.skipped++; out.reason = "file didn't match its type"; return; }
    const blob = Utilities.newBlob(bytes, mimeFor_(f.ext), ref + " · " + f.name);
    const file = folder.createFile(blob);        // private: only the MakeMeProto account can open it
    file.setDescription(ref + " · " + clean(b.fields.name, 80) + " · " + digits(b.fields.phone));
    out.links.push(file.getUrl());
    out.files.push({ name: f.name, url: file.getUrl(), kb: Math.max(1, Math.round(bytes.length / 1024)) });
  });
  return out;
}

/* Big files (STL or photos up to 100 MB): the backend opens a one-file upload session on its own Drive and the browser
   sends the file straight there, so it never passes through this script (which can't take requests that big).
   The file waits in Quotes/Incoming until the request that names it arrives; unclaimed ones are cleaned up after 2 days. */
const BIG_MAX_MB = 100, BIG_ORIGINS = ["https://makemeproto.com", "https://www.makemeproto.com", "https://amkrys.github.io", "https://makemeproto.github.io"];
function incomingFolder_() {
  const root = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty("FOLDER_ID"));
  return child_(child_(root, "Quotes"), "Incoming");
}
// pure: is this big upload allowed?
function checkBig(b, allowed, maxMb) {
  const name = String(b.name || ""), ext = name.toLowerCase().split(".").pop(), size = Math.round(Number(b.size) || 0);
  if (b.website) return { ok: false, error: "spam", message: "Not allowed." };
  if (!allowed[ext]) return { ok: false, error: "filetype", message: "This file type isn't allowed: ." + ext };
  if (!(size > 0)) return { ok: false, error: "file", message: "The file is empty." };
  if (size > maxMb * 1048576) return { ok: false, error: "filesize", message: "Files can be up to " + maxMb + " MB. Please share a Drive link on WhatsApp instead." };
  if (BIG_ORIGINS.indexOf(String(b.origin || "")) < 0) return { ok: false, error: "origin", message: "Not allowed." };
  return { ok: true, ext: ext, name: safeName(name), size: size };
}
function bigUpload_(b) {
  const c = checkBig(b, SETTINGS.files.quote, BIG_MAX_MB);
  if (!c.ok) return c;
  const cache = CacheService.getScriptCache(), props = PropertiesService.getScriptProperties();
  const mk = "big" + Math.floor(Date.now() / 60000), perMin = Number(cache.get(mk) || 0);
  if (perMin >= 6) return { ok: false, error: "busy", message: "Lots of uploads right now. Please try again in a minute." };
  const day = Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyyMMdd"), used = JSON.parse(props.getProperty("bigday") || "{}");
  const today = used.d === day ? used : { d: day, mb: 0 };
  if (today.mb + c.size / 1048576 > 2000 || driveFull_()) return { ok: false, error: "day-limit", message: "Big uploads are paused for today. Please share a Drive link on WhatsApp." };
  const res = UrlFetchApp.fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true", {
    method: "post", contentType: "application/json; charset=UTF-8", muteHttpExceptions: true,
    headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken(), "X-Upload-Content-Type": mimeFor_(c.ext), "X-Upload-Content-Length": String(c.size), Origin: String(b.origin) },
    payload: JSON.stringify({ name: Utilities.formatDate(new Date(), "Asia/Kolkata", "dd MMM HH:mm") + " · " + c.name, parents: [incomingFolder_().getId()] }) });
  const url = res.getHeaders()["Location"] || res.getHeaders()["location"];
  if (res.getResponseCode() !== 200 || !url) return { ok: false, error: "upload", message: "Couldn't start the upload. Please try again." };
  cache.put(mk, String(perMin + 1), 120);
  today.mb += c.size / 1048576; props.setProperty("bigday", JSON.stringify(today));
  return { ok: true, url: url };
}
// a request names its big files: move them from Incoming into the request's folder and list them with the others
function claimBig_(b, ref, big, saved) {
  if (!big.length) return;
  const inbox = incomingFolder_(), inboxId = inbox.getId();
  const month = Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM");
  const folder = child_(child_(DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty("FOLDER_ID")), "Quotes"), month);
  big.forEach((x) => {
    try {
      const file = DriveApp.getFileById(x.id), parents = file.getParents();
      let inInbox = false; while (parents.hasNext()) if (parents.next().getId() === inboxId) inInbox = true;
      if (!inInbox || file.getSize() > BIG_MAX_MB * 1048576) return;
      file.moveTo(folder); file.setName(ref + " · " + x.name);
      file.setDescription(ref + " · " + clean(b.fields.name, 80) + " · " + digits(b.fields.phone));
      saved.links.push(file.getUrl());
      saved.files.push({ name: x.name, url: file.getUrl(), kb: Math.max(1, Math.round(file.getSize() / 1024)) });
    } catch (e) { /* not found: skip */ }
  });
}
// cleanup: big uploads nobody claimed in 2 days
function cleanIncoming_() {
  try {
    const it = incomingFolder_().getFiles(), cut = Date.now() - 2 * 86400000;
    while (it.hasNext()) { const f = it.next(); if (f.getDateCreated().getTime() < cut) f.setTrashed(true); }
  } catch (e) {}
}

function child_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function mimeFor_(ext) {
  return ({ stl: "model/stl", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic",
    pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" })[ext] || "application/octet-stream";
}

function appendRow_(b, ref, saved) {
  const f = b.fields || {}, c = (k, n) => cell(clean(f[k], n || 500));
  const when = Utilities.formatDate(new Date(), "Asia/Kolkata", "dd MMM yyyy, HH:mm");
  const files = saved.links.join("\n") + (saved.skipped ? (saved.links.length ? "\n" : "") + "⚠️ " + saved.skipped + " file(s) not saved: " + saved.reason : "");
  const source = cell(clean(b.source, 80));
  const phone = cell(digits(f.phone));
  const row = {
    quote:   [when, ref, "New", c("name", 80), phone, c("material", 20), c("infill", 10), c("colour", 20), c("quantity", 10), c("weight", 20), c("size", 40), c("estimate", 40), c("notes", 1000), files, source],
    contact: [when, ref, "New", c("name", 80), phone, c("service", 60), c("message", 2000), source],
    careers: [when, ref, "New", c("role", 60), c("name", 80), phone, c("email", 120), c("city", 60), c("portfolio", 300), c("why", 1500), files, source],
  }[b.form];
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  ensureHeaders_(ss);
  ss.getSheetByName(TAB_TITLES[b.form]).appendRow(row);
}

// Keeps the header row in step with TABS (same column order, clearer names)
function ensureHeaders_(ss) {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty("HEADERS") === HEADER_VERSION) return;
  const all = Object.assign({}, TABS, ADMIN_TABS), titles = Object.assign({}, TAB_TITLES, ADMIN_TAB_TITLES);
  Object.keys(all).forEach((form) => {
    const sh = ss.getSheetByName(titles[form]) || ss.insertSheet(titles[form]);
    sh.getRange(1, 1, 1, all[form].length).setValues([all[form]]).setFontWeight("bold").setBackground("#FFE4D6");
    sh.setFrozenRows(1);
    if (form === "quote") {
      sh.getRange(2, 3, Math.max(sh.getMaxRows() - 1, 1), 1).setDataValidation(
        SpreadsheetApp.newDataValidation().requireValueInList(ORDER_STATUSES, true).setAllowInvalid(true).build());
      sh.getRange(1, 16, 1, 4).setBackground("#DFF5EC").setNote("Shown to the customer on the Track order page");
      sh.getRange(1, 21, 1, 4).setBackground("#E8E6FF").setNote("Team only: never shown to the customer");
      sh.getRange(1, 34).setBackground("#E8E6FF").setNote("Team only: where the deal stands. Never shown to the customer");
    }
  });
  try { protectTabs_(ss); } catch (e) { console.error("protect", e); }
  props.setProperty("HEADERS", HEADER_VERSION);
}

function notify_(b, ref, saved) {
  if (!SETTINGS.notifyEmail) return;
  let mail;
  try {
    const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
    const when = Utilities.formatDate(new Date(), "Asia/Kolkata", "EEE d MMM yyyy, h:mm a");
    mail = buildEmail(b, ref, saved, ss.getUrl() + "#gid=" + ss.getSheetByName(TAB_TITLES[b.form]).getSheetId(), when);
    MailApp.sendEmail({ to: SETTINGS.notifyEmail, subject: mail.subject, body: mail.text, htmlBody: mail.html });   // no custom sender name or reply-to: from a Gmail account those look like spoofing to spam filters
  } catch (e) {
    logProblem_("Email (designed) failed for " + ref, e);
    try {   // fall back to a plain email so the alert still arrives
      MailApp.sendEmail(SETTINGS.notifyEmail, (mail && mail.subject) || ("New entry " + ref), (mail && mail.text) || JSON.stringify(b.fields || {}, null, 2));
    } catch (e2) { logProblem_("Email (plain) failed for " + ref, e2); }
  }
}

// Problems go to a "Log" tab in the sheet, so nothing fails silently
function logProblem_(what, err) {
  console.warn(what, err);
  try {
    const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
    const sh = ss.getSheetByName("Log") || ss.insertSheet("Log");
    if (sh.getLastRow() === 0) sh.appendRow(["When", "What", "Details"]);
    sh.appendRow([Utilities.formatDate(new Date(), "Asia/Kolkata", "dd MMM yyyy, HH:mm"), what, String(err && err.message || err)]);
  } catch (e) {}
}

/* Run this from the editor (pick "testEmail" → Run) to check alert emails arrive.
   It sends one sample quote email and shows how many emails you can still send today. */
function testEmail() {
  Logger.log("Emails left today: " + MailApp.getRemainingDailyQuota());
  notify_({ form: "quote", source: "makemeproto.com", fields: { name: "Test Customer", phone: "9876543210", material: "PLA", infill: "20%", colour: "Orange",
    quantity: 1, weight: "50 g", size: "60 × 40 × 30 mm", estimate: "₹300", notes: "This is a test email from testEmail()." } }, "Q-TEST", { links: [], files: [], skipped: 0 });
  Logger.log("Sent to " + SETTINGS.notifyEmail + ". Check the inbox and the spam folder. Problems, if any, are in the sheet's Log tab.");
}

/* ------------------------- The alert email (pure, previewed in tests) ------------------------- */
const MAIL_KIND = {
  quote:   { title: "New quote request", emoji: "🧾", color: "#FF5A1F" },
  contact: { title: "New message",       emoji: "👋", color: "#3557FF" },
  careers: { title: "New job application", emoji: "💼", color: "#7A3FE6" },
};
const MAIL_LABELS = {
  quote:   [["phone", "WhatsApp number"], ["material", "Material"], ["colour", "Colour"], ["quantity", "Quantity"], ["infill", "Infill density"], ["weight", "Estimated weight"], ["size", "Dimensions"], ["file", "STL file"], ["notes", "Customer notes"]],
  contact: [["phone", "Phone number"], ["service", "Service required"], ["message", "Message"]],
  careers: [["phone", "Phone number"], ["email", "Email address"], ["city", "City"], ["portfolio", "Portfolio"], ["why", "Cover note"]],
};

function buildEmail(b, ref, saved, sheetUrl, when) {
  const f = b.fields || {}, kind = MAIL_KIND[b.form], esc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const val = (k, n) => clean(f[k], n || 1500);
  const test = /test|localhost|github\.io|file/i.test(String(b.source));
  const name = val("name", 80), first = name.split(/\s+/)[0] || "there";
  const phone = digits(f.phone), intl = phone.length === 10 ? "91" + phone : phone;
  const pretty = phone.length === 10 ? "+91 " + phone.slice(0, 5) + " " + phone.slice(5) : "+" + phone;
  const hello = {
    quote: `Hi ${first}! 👋 MakeMeProto here. Thanks for your quote request (${ref}). `,
    contact: `Hi ${first}! 👋 MakeMeProto here, replying to your message (${ref}). `,
    careers: `Hi ${first}! 👋 MakeMeProto here. Thanks for applying for ${val("role", 60) || "a role"} (${ref}). `,
  }[b.form];
  const wa = "https://wa.me/" + intl + "?text=" + encodeURIComponent(hello);
  const files = saved.files || [];
  const subject = `${kind.emoji} ${kind.title} · ${name || "someone"} · ${ref}` + (b.form === "quote" && val("estimate") ? ` · ${val("estimate", 40)}` : "") + (test ? " [TEST]" : "");

  // rows of details
  const rows = MAIL_LABELS[b.form].filter(([k]) => val(k)).map(([k, label]) => {
    let v = esc(val(k));
    if (k === "phone") v = `<a href="${wa}" style="color:#0b6a45;text-decoration:none;font-weight:600">${esc(pretty)}</a>`;
    else if (k === "email") v = `<a href="mailto:${esc(val(k))}" style="color:#1a1a1a">${v}</a>`;
    else if (k === "portfolio" && /^https?:\/\//i.test(val(k))) v = `<a href="${esc(val(k))}" style="color:#1a1a1a">${v}</a>`;
    else v = v.replace(/\n/g, "<br>");
    return `<tr><td style="padding:10px 0;border-bottom:1px solid #EFE8DA;width:120px;vertical-align:top;font:600 11px/1.4 Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#8a857a">${label}</td>
      <td style="padding:10px 0;border-bottom:1px solid #EFE8DA;vertical-align:top;font:15px/1.5 Arial,sans-serif;color:#1a1a1a">${v}</td></tr>`;
  }).join("");

  const highlight = b.form === "quote" && val("estimate") ? `
    <tr><td style="padding:0 28px 6px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#141414;border-radius:14px"><tr><td style="padding:18px 20px">
        <div style="font:600 11px/1 Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#a8a296">Website estimate</div>
        <div style="font:800 30px/1.2 Arial,sans-serif;color:#FF5A1F;margin-top:6px">${esc(val("estimate", 40))}</div>
        <div style="font:13px/1.4 Arial,sans-serif;color:#d9d3c7;margin-top:4px">${esc([val("quantity") && val("quantity") + " ×", val("material"), val("infill") && val("infill") + " infill", val("weight")].filter(Boolean).join(" · "))}</div>
      </td></tr></table>
    </td></tr>` : "";

  const fileList = files.length || saved.skipped ? `
    <tr><td style="padding:18px 28px 0">
      <div style="font:600 11px/1 Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#8a857a;margin-bottom:10px">Attachments</div>
      ${files.map((x) => `<a href="${esc(x.url)}" style="display:block;margin:0 0 8px;padding:12px 14px;border:1.5px solid #EFE8DA;border-radius:12px;background:#FBF8F2;text-decoration:none;color:#1a1a1a;font:14px/1.3 Arial,sans-serif">
        📎 <b>${esc(x.name)}</b> <span style="color:#8a857a">· ${x.kb >= 1024 ? (x.kb / 1024).toFixed(1) + " MB" : x.kb + " KB"} · open in Drive →</span></a>`).join("")}
      ${saved.skipped ? `<div style="padding:12px 14px;border-radius:12px;background:#FFF1E8;color:#b4400f;font:14px/1.4 Arial,sans-serif">⚠️ ${saved.skipped} file(s) not saved: ${esc(saved.reason)}</div>` : ""}
    </td></tr>` : "";

  const btn = (href, text, bg, fg) => `<a href="${href}" style="display:inline-block;margin:0 8px 8px 0;padding:13px 20px;border-radius:999px;background:${bg};color:${fg};font:700 14px/1 Arial,sans-serif;text-decoration:none">${text}</a>`;

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:0;background:#F6F1E7">
<div style="display:none;max-height:0;overflow:hidden">${esc(name)} · ${esc(b.form === "quote" ? val("estimate", 40) || "quote request" : b.form === "careers" ? val("role", 60) : val("service", 60))} · ${esc(ref)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F1E7"><tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
    <tr><td style="padding:0 6px 14px;font:800 22px/1 Arial,sans-serif;color:#141414">make<span style="color:#FF5A1F">me</span>proto
      ${test ? `<span style="display:inline-block;vertical-align:middle;margin-left:8px;padding:5px 9px;border-radius:999px;background:#FFE58A;color:#5c4a00;font:700 10px/1 Arial,sans-serif;letter-spacing:.08em">TEST SITE</span>` : ""}</td></tr>
    <tr><td style="background:#ffffff;border-radius:20px;border:1px solid #E8E0CF;overflow:hidden">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr><td style="height:6px;background:${kind.color};font-size:0;line-height:0">&nbsp;</td></tr>
        <tr><td style="padding:26px 28px 18px">
          <div style="display:inline-block;padding:6px 11px;border-radius:999px;background:${kind.color}1A;color:${kind.color};font:700 12px/1 Arial,sans-serif">${kind.emoji} ${kind.title}</div>
          <div style="font:800 26px/1.25 Arial,sans-serif;color:#141414;margin-top:14px">${esc(name) || "New visitor"}</div>
          ${b.form === "careers" && val("role") ? `<div style="font:15px/1.4 Arial,sans-serif;color:#4a4740;margin-top:4px">Applied for the <b>${esc(val("role", 60))}</b> position</div>` : ""}
          <div style="font:13px/1.4 Arial,sans-serif;color:#8a857a;margin-top:6px">Ref <b style="color:#141414;font-family:Consolas,Menlo,monospace">${esc(ref)}</b> · ${esc(when)}</div>
        </td></tr>
        ${highlight}
        <tr><td style="padding:12px 28px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr>
        ${fileList}
        <tr><td style="padding:24px 28px 20px">
          ${btn(wa, "💬 Reply on WhatsApp", "#1FAF5A", "#ffffff")}${btn(esc(sheetUrl), "📊 Open in sheet", "#141414", "#ffffff")}
          <div style="font:12px/1.5 Arial,sans-serif;color:#8a857a;margin-top:6px">“Reply on WhatsApp” opens a chat with ${esc(first)}, with a greeting ready to send.</div>
        </td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:16px 6px;font:12px/1.6 Arial,sans-serif;color:#a39d90">Submitted through the ${({ quote: "quote", contact: "contact", careers: "careers" })[b.form]} form on ${test ? "the test site (" + esc(clean(b.source, 80)) + ")" : "makemeproto.com"}.<br>Once you've replied, update the Status column in the sheet.</td></tr>
  </table>
</td></tr></table></body></html>`;

  const text = [`${kind.emoji} ${kind.title} · ${ref}${test ? " [TEST]" : ""}`, when, "", `${b.form === "careers" ? "Applicant name" : "Customer name"}: ${name}`, b.form === "careers" ? `Position: ${val("role", 60)}` : "",
    ...MAIL_LABELS[b.form].filter(([k]) => val(k)).map(([k, l]) => `${l}: ${k === "phone" ? pretty : val(k)}`),
    b.form === "quote" && val("estimate") ? `Website estimate: ${val("estimate", 40)}` : "",
    files.length ? "\nAttachments:\n" + files.map((x) => `${x.name}: ${x.url}`).join("\n") : "",
    saved.skipped ? `⚠️ ${saved.skipped} file(s) not saved: ${saved.reason}` : "",
    "", `Reply on WhatsApp: ${wa}`, `Open in sheet: ${sheetUrl}`].filter((x) => x !== "").join("\n");
  return { subject, html, text };
}

function alertOnce_(subject, body) {
  if (!SETTINGS.notifyEmail) return;
  const cache = CacheService.getScriptCache(), key = "alert" + subject;
  if (cache.get(key)) return;
  cache.put(key, "1", 21600);
  try { MailApp.sendEmail(SETTINGS.notifyEmail, "⚠️ MakeMeProto forms: " + subject, body); } catch (e) {}
}

/* =========================================================================================
   MakeMeProto Ops app (admin API)
   Only Google accounts listed in Script Properties can use it. Set these in
   Project Settings → Script properties (they are private and never in this public code):
     ADMIN_EMAILS           comma-separated, e.g. you@gmail.com,deepak@gmail.com
     GOOGLE_WEB_CLIENT_ID   the "Web application" OAuth client ID the app signs in with
   ========================================================================================= */
const ADMIN_TABS = {
  expenses:  ["ID", "Date", "Amount (₹)", "Category", "Paid by", "Payment method", "Note", "Added by", "Added at", "Split", "Investment"],
  stock:     ["ID", "Material", "Colour", "Brand", "Spool size (g)", "Remaining (g)", "Low stock at (g)", "Note", "Updated", "Updated by", "Colour (hex)"],
  payments:  ["ID", "Date", "Amount (₹)", "Order ref", "Customer", "Phone", "Type", "Payment method", "Note", "Added by", "Added at", "Cost (₹)"],
  documents: ["Number", "Type", "Date", "Order ref", "Customer", "Phone", "Items", "Subtotal (₹)", "Discount (₹)", "GST (₹)", "Total (₹)", "Created by", "Created at", "Customer GSTIN"],
  tasks:     ["ID", "Task", "Assigned to", "Due", "Status", "Order ref", "Note", "Created by", "Created at", "Done at"],
  jobs:      ["ID", "Job", "Order ref", "Printer", "Spool ID", "Filament (g)", "Print time (h)", "Status", "Position", "Started", "Finished", "Note", "Updated by", "Fail reason"],
  media:     ["ID", "Date", "Type", "Title", "Caption", "File ID", "Kind", "On website", "Instagram", "LinkedIn", "Added by", "Added at", "Pinned"],
  supplies:  ["ID", "Item", "Unit", "Quantity", "Low stock at", "Cost per unit (₹)", "Note", "Updated", "Updated by", "Used per order"],
  printlog:  ["ID", "Date", "Printer", "Type", "Note", "Cost (₹)", "Added by", "Added at"],
  products:  ["ID", "Title", "Category", "Description", "Price (₹)", "Was (₹)", "Materials", "Colours", "Options", "Photos", "Featured", "On website",
              "Position", "Size", "Weight (g)", "Print time (h)", "Ships in", "Personalise label", "Tags", "Orders", "Added by", "Added at", "Updated",
              "Specs", "Customer photo", "In stock", "3D model"],
  coupons:   ["Code", "Type (% or ₹)", "Value", "Min order (₹)", "Max discount (₹)", "Valid till", "Uses left", "Active", "Note", "Times used", "Products (IDs)", "Once per customer", "Show on website"],
  paylinks:  ["ID", "Created", "Order ref", "Amount (₹)", "Type", "Link", "Status", "Created by", "Paid at", "Payment ID", "Razorpay link ID"],
  reviews:   ["ID", "Received", "Status", "Product ID", "Product", "Name", "Phone", "Rating", "Review", "Order ref", "Verified", "Updated by", "Photo"],
  alerts:    ["Received", "Phone", "Name", "Product ID", "Product", "Price then", "Status"],
  questions: ["ID", "Received", "Status", "Product ID", "Product", "Name", "Phone", "Question", "Answer", "Answered by", "Answered at"],
};
const ADMIN_TAB_TITLES = { expenses: "Expenses", stock: "Filament stock", payments: "Payments", documents: "Quotes & invoices",
  tasks: "Tasks", jobs: "Print queue", media: "Media posts", supplies: "Supplies", printlog: "Printer log", products: "Products", coupons: "Coupons",
  paylinks: "Payment links", reviews: "Reviews", alerts: "Price alerts", questions: "Product questions" };
const SERVICE_TYPES = ["Nozzle change", "Bed levelling", "Cleaning", "Lubrication", "Belt tension", "Repair", "Other"];
const ORDER_CHANNELS = ["WhatsApp", "Instagram", "Phone call", "Walk-in", "Email", "Other"];
const EXPENSE_CATEGORIES = ["Filament", "Printer & parts", "Packaging", "Courier", "Marketing", "Software & domains", "Tools", "Other"];
const PAY_METHODS = ["UPI", "Cash", "Card", "Bank transfer", "Other"];
const SETTLE_CATEGORY = "Settle up";   // money moved between people to clear a balance; never counted as spending
const PAYMENT_TYPES = ["Advance", "Full payment", "Balance", "Refund"];
const INBOX_STATUSES = ["New", "Replied", "Done", "Spam"];
const TASK_STATUSES = ["Open", "Done"];
const JOB_STATUSES = ["Queued", "Printing", "Done", "Failed"];
const GALLERY_TYPES = ["reel", "bts", "print", "vlog"];
const GALLERY_FOLDER = "Website gallery";   // inside the uploads folder; never cleaned up automatically
const DEFAULT_OPS_SETTINGS = {
  founders: ["Krishna", "Deepak"],
  printers: ["Printer 1"],
  // One price list for the website calculator and the app. rate = what the customer pays per gram, cost = what the filament costs us.
  materials: [
    { name: "PLA", rate: 5, cost: 2.5, density: 1.24, hex: "#FF5A1F", show: true, strength: 3, heat: 1, flex: 1,
      about: "Easy, accurate, many colours. Best for gifts, models, prototypes and display pieces." },
    { name: "PETG", rate: 6, cost: 3, density: 1.27, hex: "#1FBF8F", show: true, strength: 4, heat: 2, flex: 2,
      about: "Tough and water resistant. Good for brackets, outdoor parts and food-contact containers." },
    { name: "ABS", rate: 6, cost: 3, density: 1.04, hex: "#3B6CFF", show: true, strength: 4, heat: 4, flex: 2,
      about: "Heat resistant and machinable. For car parts, enclosures, jigs and functional parts." },
    { name: "TPU", rate: 8, cost: 4.5, density: 1.21, hex: "#141414", show: true, strength: 3, heat: 2, flex: 5,
      about: "Flexible like rubber. Phone cases, gaskets, grips, bumpers and wearable parts." },
    { name: "Silk PLA", rate: 6, cost: 3.5, density: 1.24, hex: "#C9A227", show: false, strength: 3, heat: 1, flex: 1,
      about: "Shiny, metallic look. Trophies, vases and decor." },
  ],
  // Filament wasted while printing (supports, purge, brim, failed starts) is added to the grams we charge for.
  wasteSmallPct: 30,      // small items waste more, relatively
  wasteLargePct: 25,
  smallUpToG: 100,        // items up to this many grams count as small
  gramsPerHour: 15,       // rough printer speed, for print-time estimates
  machinePerHour: 30,     // ₹ per print hour (electricity + wear), our cost only
  designPerHour: 300,     // ₹ per hour of 3D design work
  minPrice: 300,          // minimum order
  roundTo: 10,
  rates: {},              // filled from materials (₹ per gram it costs us), kept for older app versions
  gstPct: 0,              // 0 until you register for GST
  quoteValidDays: 7,
  business: { name: "MakeMeProto", phone: "", email: "contact@makemeproto.com", address: "Ahmedabad, Gujarat", gstin: "", udyam: "", upi: "", reviewLink: "" },
  emailCustomers: true,   // email the customer when their order is confirmed, shipped or delivered, and when a payment link is paid
  serviceEveryHours: 150,   // remind to service a printer after this many print hours
  // WhatsApp messages the app fills in. {name} {ref} {link} {courier} {tracking} {balance} {upi} {review} {rate} are replaced ({rate}: the order's one-tap review page).
  templates: {
    "New": "Hi {name}! MakeMeProto here, about your request {ref}.",
    "Quote sent": "Hi {name}! Your quote for order {ref} is ready. Delivery takes about 10 days from your advance. Shall we go ahead?",
    "Confirmed": "Hi {name}! Your order {ref} is confirmed. It will reach you in about 10 days.\n\nTrack it any time: {link}",
    "3D modeling": "Hi {name}! Your order {ref} is in 3D modeling: we're preparing your model for printing.\n\nTrack it any time: {link}",
    "Printing": "Hi {name}! Your order {ref} is on the printer now.\n\nTrack it any time: {link}",
    "Ready": "Hi {name}! Your order {ref} is ready. Pickup or delivery?\n\nTrack it any time: {link}",
    "Shipped": "Hi {name}! Your order {ref} is on its way with {courier} (tracking no. {tracking}).\n\nTrack it any time: {link}",
    "Delivered": "Hi {name}! Hope you love your print! 😊 How did it turn out? Rate it in one tap, it takes 30 seconds: {rate}\n\nA photo makes our day 📷 Thank you! – Krishna & Deepak",
    "Payment reminder": "Hi {name}! A gentle reminder from MakeMeProto: ₹{balance} is still due for your order {ref}.\n\nYou can pay by UPI to {upi}.\n\nTrack your order: {link}\n\nThank you! 🙏",
  },
};
const SESSION_DAYS = 30;

function admin_(b) {
  const action = String(b.action || "");
  if (action === "login") return adminLogin_(b);
  const who = adminSession_(b.session);
  if (!who) return { ok: false, error: "auth", message: "Please sign in again." };
  // the role is looked up on every request, so removing someone from the team signs them out straight away
  who.role = roleOf(who.email, ownerEmails_(), teamList_());
  if (!who.role) { PropertiesService.getScriptProperties().deleteProperty(sessionKey_(b.session)); return { ok: false, error: "auth", message: who.email + " no longer has access. Ask an owner." }; }
  if (action === "logout") { PropertiesService.getScriptProperties().deleteProperty(sessionKey_(b.session)); return { ok: true }; }
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  ensureHeaders_(ss);
  const d = b.data || {};
  if (action === "all") return adminAll_(ss, who);
  if (!canDo(who.role, action)) return { ok: false, error: "forbidden", message: "Only an owner can see or change money." };
  return forRole(who.role, action, adminAction_(ss, action, d, who));
}

/* ---- team: owners (ADMIN_EMAILS) see everything; team members, added by an owner in the app, see no money ---- */
const OWNER_ONLY = ["expenses", "addExpense", "updateExpense", "deleteExpense", "payments", "addPayment", "deletePayment",
  "documents", "issueDocument", "saveSettings", "team", "saveTeam", "deleteOrder", "saveCoupon", "deleteCoupon", "saveShop",
  "payLinks", "createPayLink", "cancelPayLink", "saveSite"];
function ownerEmails_() { return String(PropertiesService.getScriptProperties().getProperty("ADMIN_EMAILS") || "").toLowerCase().split(/[,\s]+/).filter(Boolean); }
function teamList_() {
  try { const t = JSON.parse(PropertiesService.getScriptProperties().getProperty("TEAM") || "[]"); return Array.isArray(t) ? t : []; } catch (e) { return []; }
}
// pure: "owner", "team", or "" (no access)
function roleOf(email, owners, team) {
  const e = String(email || "").toLowerCase();
  if (!e) return "";
  if (owners.indexOf(e) >= 0) return "owner";
  return team.some((m) => String(m.email || "").toLowerCase() === e) ? "team" : "";
}
// pure
function canDo(role, action) { return role === "owner" || OWNER_ONLY.indexOf(action) < 0; }
// pure: takes the money out of what a team member gets back
function forRole(role, action, r) {
  if (role === "owner" || !r || !r.ok) return r;
  if (action === "summary") {
    const x = Object.assign({}, r);
    ["monthExpenses", "monthIncome", "monthProfit", "toCollect"].forEach((k) => delete x[k]);
    x.reminders = (r.reminders || []).filter((m) => m.kind !== "money");
    x.recentOrders = (r.recentOrders || []).map((o) => Object.assign({}, o, { estimate: "" }));
    return x;
  }
  if (action === "orders") return Object.assign({}, r, { money: {} });
  return r;
}
function adminTeam_() { return { ok: true, owners: ownerEmails_(), team: teamList_() }; }
// pure
function checkTeam(list, owners) {
  if (!Array.isArray(list)) return { ok: false, error: "team", message: "Nothing to save." };
  const out = [], seen = {};
  for (const m of list.slice(0, 30)) {
    const email = String((m && m.email) || "").toLowerCase().trim(), name = clean(m && m.name, 40);
    if (!email) continue;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "email", message: email + " doesn't look like an email." };
    if (owners.indexOf(email) >= 0 || seen[email]) continue;   // owners are owners already; no duplicates
    seen[email] = true;
    out.push({ email: email, name: name });
  }
  return { ok: true, team: out };
}
function adminSaveTeam_(d) {
  const c = checkTeam(d.team, ownerEmails_());
  if (!c.ok) return c;
  PropertiesService.getScriptProperties().setProperty("TEAM", JSON.stringify(c.team));
  return { ok: true, owners: ownerEmails_(), team: c.team };
}

// Everything the app shows, in one request. The app used to send 14 at once; Google slows those down
// (20+ seconds each) and some failed, leaving screens blank. One failed part doesn't stop the rest.
const ALL_PARTS = ["settings", "summary", "orders", "inbox", "expenses", "stock", "payments", "documents", "tasks", "jobs", "media", "supplies", "printerLog", "products", "appVersion",
  "payLinks", "reviews", "questions"];
function adminAll_(ss, who) {
  const parts = {}, failed = [];
  ALL_PARTS.filter((p) => canDo(who.role, p)).forEach((p) => {
    try {
      const r = forRole(who.role, p, adminAction_(ss, p, {}, who));
      if (r && r.ok) parts[p] = r; else failed.push(p);
    } catch (e) { console.error("all/" + p, e); failed.push(p); }
  });
  return { ok: true, parts: parts, failed: failed, role: who.role };
}

function adminAction_(ss, action, d, who) {
  switch (action) {
    case "me": return { ok: true, email: who.email, name: who.name, role: who.role };
    case "team": return adminTeam_();
    case "saveTeam": return adminSaveTeam_(d);
    case "summary": return adminSummary_(ss);
    case "visits": return adminVisits_(ss);
    case "cfStats": return adminCfStats_(d);
    case "orders": { const orders = withReviews_(ss, rows_(ss, TAB_TITLES.quote, TABS.quote.length, 400).map(orderOut_)); return { ok: true, orders: orders, money: orderMoney_(ss, orders) }; }
    case "updateOrder": return adminUpdateOrder_(ss, d, who);
    case "deleteOrder": return adminDeleteOrder_(ss, d);
    case "inbox": return { ok: true, messages: rows_(ss, TAB_TITLES.contact, TABS.contact.length, 300).map(messageOut_),
      applications: rows_(ss, TAB_TITLES.careers, TABS.careers.length, 300).map(applicationOut_) };
    case "setInboxStatus": return adminInboxStatus_(ss, d);
    case "expenses": return { ok: true, expenses: rows_(ss, ADMIN_TAB_TITLES.expenses, ADMIN_TABS.expenses.length, 2000).map(expenseOut_),
      categories: EXPENSE_CATEGORIES, methods: PAY_METHODS };
    case "addExpense": return adminAddExpense_(ss, d, who);
    case "updateExpense": return adminUpdateExpense_(ss, d, who);
    case "deleteExpense": return adminDeleteById_(ss, ADMIN_TAB_TITLES.expenses, d.id);
    case "stock": return { ok: true, spools: rows_(ss, ADMIN_TAB_TITLES.stock, ADMIN_TABS.stock.length, 500).map(spoolOut_) };
    case "saveSpool": return adminSaveSpool_(ss, d, who);
    case "deleteSpool": return adminDeleteById_(ss, ADMIN_TAB_TITLES.stock, d.id);
    case "settings": return { ok: true, settings: opsSettings_() };
    case "saveSettings": return adminSaveSettings_(d);
    case "payments": return { ok: true, payments: rows_(ss, ADMIN_TAB_TITLES.payments, ADMIN_TABS.payments.length, 3000).map(paymentOut_) };
    case "addPayment": return adminAddPayment_(ss, d, who);
    case "deletePayment": return adminDeleteById_(ss, ADMIN_TAB_TITLES.payments, d.id);
    case "documents": return { ok: true, documents: rows_(ss, ADMIN_TAB_TITLES.documents, ADMIN_TABS.documents.length, 1000).map(documentOut_) };
    case "issueDocument": return adminIssueDocument_(ss, d, who);
    case "tasks": return { ok: true, tasks: rows_(ss, ADMIN_TAB_TITLES.tasks, ADMIN_TABS.tasks.length, 1000).map(taskOut_) };
    case "saveTask": return adminSaveTask_(ss, d, who);
    case "deleteTask": return adminDeleteById_(ss, ADMIN_TAB_TITLES.tasks, d.id);
    case "jobs": return { ok: true, jobs: rows_(ss, ADMIN_TAB_TITLES.jobs, ADMIN_TABS.jobs.length, 500).map(jobOut_) };
    case "saveJob": return adminSaveJob_(ss, d, who);
    case "jobStatus": return adminJobStatus_(ss, d, who);
    case "moveJob": return adminMoveJob_(ss, d);
    case "deleteJob": return adminDeleteById_(ss, ADMIN_TAB_TITLES.jobs, d.id);
    case "media": seedLogoReel_(ss); return { ok: true, media: rows_(ss, ADMIN_TAB_TITLES.media, ADMIN_TABS.media.length, 500).map(mediaOut_).sort(byPinned) };
    case "startUpload": return adminStartUpload_(d);
    case "addMedia": return adminAddMedia_(ss, d, who);
    case "updateMedia": return adminUpdateMedia_(ss, d);
    case "deleteMedia": return adminDeleteMedia_(ss, d);
    case "createOrder": return adminCreateOrder_(ss, d, who);
    case "addOrderPhoto": return adminOrderPhoto_(ss, d, true);
    case "removeOrderPhoto": return adminOrderPhoto_(ss, d, false);
    case "supplies": return { ok: true, supplies: rows_(ss, ADMIN_TAB_TITLES.supplies, ADMIN_TABS.supplies.length, 500).map(supplyOut_) };
    case "saveSupply": return adminSaveSupply_(ss, d, who);
    case "deleteSupply": return adminDeleteById_(ss, ADMIN_TAB_TITLES.supplies, d.id);
    case "printerLog": return { ok: true, log: rows_(ss, ADMIN_TAB_TITLES.printlog, ADMIN_TABS.printlog.length, 1000).map(logOut_) };
    case "addLog": return adminAddLog_(ss, d, who);
    case "deleteLog": return adminDeleteById_(ss, ADMIN_TAB_TITLES.printlog, d.id);
    case "products": return { ok: true, products: rows_(ss, ADMIN_TAB_TITLES.products, ADMIN_TABS.products.length, 1000).map(productOut_).sort(productOrder), categories: shopSettings_().categories.map((x) => x.name) };
    case "saveProduct": return adminSaveProduct_(ss, d, who);
    case "deleteProduct": return adminDeleteProduct_(ss, d);
    case "moveProduct": return adminMoveProduct_(ss, d);
    case "appVersion": return { ok: true, release: appRelease_() };
    case "payLinks": return adminPayLinks_(ss);
    case "createPayLink": return adminCreatePayLink_(ss, d, who);
    case "cancelPayLink": return adminCancelPayLink_(ss, d);
    case "reviews": return { ok: true, reviews: rows_(ss, ADMIN_TAB_TITLES.reviews, ADMIN_TABS.reviews.length, 1000).map(reviewOut_) };
    case "setReviewStatus": return adminReviewStatus_(ss, d, who);
    case "setOrderReviewStatus": return adminReviewOrderStatus_(ss, d, who);
    case "deleteReview": return adminDeleteById_(ss, ADMIN_TAB_TITLES.reviews, d.id);
    case "questions": return { ok: true, questions: rows_(ss, ADMIN_TAB_TITLES.questions, ADMIN_TABS.questions.length, 1000).map(questionOut_) };
    case "answerQuestion": return adminAnswerQuestion_(ss, d, who);
    case "deleteQuestion": { const r = adminDeleteById_(ss, ADMIN_TAB_TITLES.questions, d.id); CacheService.getScriptCache().remove("q:" + String(d.product || "")); return r; }
    case "coupons": return adminCoupons_(ss);
    case "saveCoupon": return adminSaveCoupon_(ss, d);
    case "deleteCoupon": return adminDeleteCoupon_(ss, d);
    case "shop": return { ok: true, settings: shopSettings_() };
    case "saveShop": return adminSaveShop_(d);
    case "site": return adminSite_(ss);
    case "saveSite": return adminSaveSite_(d);
  }
  return { ok: false, error: "action", message: "Unknown action." };
}

/* ---- sign-in: Google ID token → our own 30-day session ---- */
function adminLogin_(b) {
  const props = PropertiesService.getScriptProperties(), cache = CacheService.getScriptCache();
  const tries = Number(cache.get("loginTries") || 0);
  if (tries > 30) return { ok: false, error: "busy", message: "Too many sign-in attempts. Try again in 10 minutes." };
  cache.put("loginTries", String(tries + 1), 600);
  const clientId = String(props.getProperty("GOOGLE_WEB_CLIENT_ID") || "").trim();
  const owners = ownerEmails_();
  const admins = owners.concat(teamList_().map((m) => String(m.email || "").toLowerCase()));
  if (!clientId || !owners.length) return { ok: false, error: "setup", message: "The app isn't set up yet: add ADMIN_EMAILS and GOOGLE_WEB_CLIENT_ID in Script properties." };
  const token = String(b.idToken || "");
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return { ok: false, error: "token", message: "Sign-in failed. Please try again." };
  const res = UrlFetchApp.fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(token), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return { ok: false, error: "token", message: "Google couldn't confirm this sign-in. Please try again." };
  const info = JSON.parse(res.getContentText());
  const check = checkGoogleToken(info, clientId, admins, Date.now());
  if (!check.ok) return check;
  // tidy up expired sessions, then start a new one
  const now = Date.now(), all = props.getProperties();
  Object.keys(all).filter((k) => k.indexOf("S_") === 0).forEach((k) => { try { if (JSON.parse(all[k]).exp < now) props.deleteProperty(k); } catch (e) { props.deleteProperty(k); } });
  const session = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "");
  const exp = now + SESSION_DAYS * 86400000;
  props.setProperty(sessionKey_(session), JSON.stringify({ email: check.email, name: check.name, exp: exp }));
  return { ok: true, session: session, email: check.email, name: check.name, expires: exp, role: roleOf(check.email, owners, teamList_()) };
}

// pure: is this Google token for our app, fresh, verified, and one of our admins?
function checkGoogleToken(info, clientId, admins, now) {
  const email = String(info.email || "").toLowerCase();
  if (info.aud !== clientId) return { ok: false, error: "token", message: "This sign-in is for a different app." };
  if (["accounts.google.com", "https://accounts.google.com"].indexOf(info.iss) < 0) return { ok: false, error: "token", message: "Sign-in failed. Please try again." };
  if (!(Number(info.exp) * 1000 > now)) return { ok: false, error: "token", message: "Sign-in expired. Please try again." };
  if (String(info.email_verified) !== "true") return { ok: false, error: "token", message: "This Google account's email isn't verified." };
  if (admins.indexOf(email) < 0) return { ok: false, error: "not-admin", message: email + " isn't allowed to use MakeMeProto Ops." };
  return { ok: true, email: email, name: String(info.name || info.given_name || email.split("@")[0]) };
}

function sessionKey_(session) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(session || ""));
  return "S_" + bytes.map((x) => ("0" + ((x + 256) % 256).toString(16)).slice(-2)).join("");
}
function adminSession_(session) {
  if (!/^[a-f0-9]{64}$/.test(String(session || ""))) return null;
  const raw = PropertiesService.getScriptProperties().getProperty(sessionKey_(session));
  if (!raw) return null;
  try { const s = JSON.parse(raw); return s.exp > Date.now() ? s : null; } catch (e) { return null; }
}

/* ---- reading and writing rows ---- */
function rows_(ss, title, width, limit) {
  const sh = ss.getSheetByName(title), last = sh ? sh.getLastRow() : 0;
  if (last < 2) return [];
  const first = Math.max(2, last - limit + 1);
  const vals = sh.getRange(first, 1, last - first + 1, width).getValues();
  return vals.map((v, i) => ({ row: first + i, v: v })).filter((r) => r.v.some((x) => x !== "")).reverse();   // newest first
}
function txt_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, "Asia/Kolkata", "dd MMM yyyy, HH:mm").replace(", 00:00", "");
  return String(v == null ? "" : v).trim();
}
function day_(v) { return v instanceof Date ? Utilities.formatDate(v, "Asia/Kolkata", "yyyy-MM-dd") : String(v || "").trim(); }
function pct_(v) { return typeof v === "number" ? Math.round(v * (v <= 1 ? 100 : 1)) + "%" : txt_(v); }
function links_(v) { return String(v || "").split("\n").map((x) => x.trim()).filter((x) => /^https:\/\//.test(x)); }
function findRow_(sh, col, value) {
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const vals = sh.getRange(2, col, last - 1, 1).getValues();
  for (let i = vals.length - 1; i >= 0; i--) if (String(vals[i][0]).trim().toUpperCase() === String(value).trim().toUpperCase()) return i + 2;
  return 0;
}
function shortId_(prefix) { return prefix + "-" + Utilities.getUuid().replace(/-/g, "").slice(0, 8).toUpperCase(); }
function stamp_() { return Utilities.formatDate(new Date(), "Asia/Kolkata", "dd MMM yyyy, HH:mm"); }
// pure: "Deepak (deepak@x.com)" ↔ name and email, so the app can tell whether the other person made a change
function whoLabel(who) { return who.name && who.name !== who.email ? who.name + " (" + who.email + ")" : String(who.email || ""); }
function whoName(v) { const s = String(v || "").trim(), m = s.match(/^(.*?)\s*\(([^()]+@[^()]+)\)$/); return m ? m[1] : s.split("@")[0]; }
function whoEmail(v) { const s = String(v || "").trim(), m = s.match(/\(([^()]+@[^()]+)\)$/); return (m ? m[1] : /@/.test(s) ? s : "").toLowerCase(); }
// mark an order as changed by someone, so the other person gets a notification
// remember when an order reached a status (the Track page shows the dates on its timeline)
function statusTime_(sh, row, status) {
  try {
    const c = sh.getRange(row, 32), now = Utilities.formatDate(new Date(), "Asia/Kolkata", "dd MMM yyyy, HH:mm");
    const lines = String(c.getValue() || "").split("\n").filter((l) => l && l.split(" · ")[0] !== status);
    c.setValue(lines.concat([status + " · " + now]).join("\n"));
  } catch (e) { /* older sheet */ }
}
// pure: "Printing · 21 Dec 2026, 14:05" lines → { Printing: "21 Dec 2026, 14:05" }
function statusTimes(v) {
  const out = {};
  String(v || "").split("\n").forEach((l) => { const i = l.indexOf(" · "); if (i > 0) out[l.slice(0, i).trim()] = l.slice(i + 3).trim(); });
  return out;
}
function markChanged_(sh, row, who, what) {
  const st = String(what || "").match(/^Status → (.+)$/); if (st) statusTime_(sh, row, st[1].trim());
  if (!who || !who.email) return;
  sh.getRange(row, 22, 1, 3).setValues([[cell(whoLabel(who)), new Date(), cell(clean(what, 200))]]);
  sh.getRange(row, 23).setNumberFormat("dd MMM yyyy, HH:mm");
}

// each order's review link (for the WhatsApp ask) and how many stars it got, if the customer has reviewed it
function withReviews_(ss, orders) {
  const secret = reviewSecret_(), by = {};
  rows_(ss, ADMIN_TAB_TITLES.reviews, ADMIN_TABS.reviews.length, 3000).forEach((r) => { const ref = txt_(r.v[9]); if (ref) (by[ref] = by[ref] || []).push(Number(r.v[7]) || 0); });
  orders.forEach((o) => {
    o.reviewUrl = reviewUrl_(o.ref, reviewKey_(o.ref, o.phone, secret));
    const st = by[o.ref] || []; o.reviewed = st.length; o.reviewStars = st.length ? Math.round(st.reduce((a, b) => a + b, 0) / st.length * 10) / 10 : 0;
  });
  return orders;
}
function orderOut_(r) {
  const v = r.v;
  return { row: r.row, received: txt_(v[0]), ref: txt_(v[1]), status: txt_(v[2]) || "New", name: txt_(v[3]), phone: txt_(v[4]),
    material: txt_(v[5]), infill: pct_(v[6]), colour: txt_(v[7]), quantity: txt_(v[8]), weight: txt_(v[9]), size: txt_(v[10]),
    estimate: txt_(v[11]), notes: txt_(v[12]), files: links_(v[13]), filesNote: /⚠️/.test(String(v[13])) ? String(v[13]).split("\n").filter((x) => /⚠️/.test(x)).join(" ") : "",
    source: txt_(v[14]), update: txt_(v[15]), courier: txt_(v[16]), tracking: txt_(v[17]), expected: txt_(v[18]), photos: photoIds(v[19]),
    teamNote: txt_(v[20]), changedBy: whoName(v[21]), changedByEmail: whoEmail(v[21]), changedAt: txt_(v[22]), lastChange: txt_(v[23]),
    email: txt_(v[27]), shop: shopOrderOut(v), title: txt_(v[29]), theirRef: txt_(v[30]), waUpdates: String(v[32] || "") === "Yes", deal: txt_(v[33]) };
}
// pure: a website shop order (cart + checkout) for the app: every item with its size and note, the money and the address
function shopOrderOut(v) {
  const t = shopTrack(v);
  if (!t) return null;
  const a = t.amounts || {};
  return { items: t.items.map((l) => ({ title: String(l.title || ""), thumb: String(l.thumb || ""), option: String(l.option || ""), size: String(l.size || ""),
      material: String(l.material || ""), colour: String(l.colour || ""), text: String(l.text || ""), textLabel: String(l.textLabel || ""), note: String(l.note || ""),
      qty: Number(l.qty) || 1, total: Number(l.total) || 0 })),
    mrp: Number(a.mrp) || 0, subtotal: Number(a.subtotal) || 0, coupon: a.coupon ? String(a.coupon.code || "") : "", couponOff: a.coupon ? Number(a.coupon.off) || 0 : 0,
    shipping: Number(a.shipping) || 0, packaging: Number(a.packaging) || 0, total: Number(a.total) || 0, chose: a.pay === "advance" ? "advance" : a.pay === "cod" ? "cod" : "full",
    paid: t.paid, due: t.due, payment: t.payment, method: t.method, paymentId: t.paymentId, paidAt: t.paidAt, address: t.address };
}
function messageOut_(r) {
  const v = r.v;
  return { kind: "contact", row: r.row, received: txt_(v[0]), ref: txt_(v[1]), status: txt_(v[2]) || "New", name: txt_(v[3]), phone: txt_(v[4]),
    service: txt_(v[5]), message: txt_(v[6]), source: txt_(v[7]) };
}
function applicationOut_(r) {
  const v = r.v;
  return { kind: "careers", row: r.row, received: txt_(v[0]), ref: txt_(v[1]), status: txt_(v[2]) || "New", role: txt_(v[3]), name: txt_(v[4]),
    phone: txt_(v[5]), email: txt_(v[6]), city: txt_(v[7]), portfolio: txt_(v[8]), why: txt_(v[9]), files: links_(v[10]), source: txt_(v[11]) };
}
function expenseOut_(r) {
  const v = r.v;
  return { id: txt_(v[0]), date: day_(v[1]), amount: Number(v[2]) || 0, category: txt_(v[3]), paidBy: txt_(v[4]), method: txt_(v[5]),
    note: txt_(v[6]), addedBy: txt_(v[7]), addedAt: txt_(v[8]), split: txt_(v[9]), investment: txt_(v[10]) === "Yes" };
}
function spoolOut_(r) {
  const v = r.v;
  return { id: txt_(v[0]), material: txt_(v[1]), colour: txt_(v[2]), brand: txt_(v[3]), spoolSize: Number(v[4]) || 0, remaining: Number(v[5]) || 0,
    lowAt: Number(v[6]) || 0, note: txt_(v[7]), updated: txt_(v[8]), updatedBy: txt_(v[9]), colourHex: txt_(v[10]) };
}

/* ---- actions ---- */
function adminSummary_(ss) {
  const orderRows = rows_(ss, TAB_TITLES.quote, TABS.quote.length, 400), orders = orderRows.map(orderOut_);
  const msgs = rows_(ss, TAB_TITLES.contact, TABS.contact.length, 300).map(messageOut_);
  const apps = rows_(ss, TAB_TITLES.careers, TABS.careers.length, 300).map(applicationOut_);
  const today = Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM-dd"), month = today.slice(0, 7);
  const exps = rows_(ss, ADMIN_TAB_TITLES.expenses, ADMIN_TABS.expenses.length, 2000).map(expenseOut_);
  const pays = rows_(ss, ADMIN_TAB_TITLES.payments, ADMIN_TABS.payments.length, 3000).map(paymentOut_);
  const spools = rows_(ss, ADMIN_TAB_TITLES.stock, ADMIN_TABS.stock.length, 500).map(spoolOut_);
  const tasks = rows_(ss, ADMIN_TAB_TITLES.tasks, ADMIN_TABS.tasks.length, 1000).map(taskOut_);
  const jobRows = rows_(ss, ADMIN_TAB_TITLES.jobs, ADMIN_TABS.jobs.length, 500), jobs = jobRows.map(jobOut_);
  const supplies = rows_(ss, ADMIN_TAB_TITLES.supplies, ADMIN_TABS.supplies.length, 500).map(supplyOut_);
  const logRows = rows_(ss, ADMIN_TAB_TITLES.printlog, ADMIN_TABS.printlog.length, 1000);
  const ms = (v) => v instanceof Date ? v.getTime() : (Date.parse(String(v || "")) || 0);
  const service = serviceDue(
    jobRows.filter((r) => String(r.v[7]) === "Done").map((r) => ({ printer: txt_(r.v[3]), hours: Number(r.v[6]) || 0, finished: ms(r.v[10]) })),
    logRows.map((r) => ({ printer: txt_(r.v[2]), date: ms(r.v[1]) })),
    opsSettings_().serviceEveryHours);
  const money = orderMoney_(ss, orders, pays);
  const st = (o) => orderStage(o.status);
  const monthIncome = pays.filter((p) => p.date.slice(0, 7) === month).reduce((n, p) => n + p.amount, 0);
  const monthExpenses = exps.filter((e) => e.date.slice(0, 7) === month && e.category !== SETTLE_CATEGORY).reduce((n, e) => n + e.amount, 0);
  const ages = {};
  orderRows.forEach((r) => { if (r.v[0] instanceof Date) ages[txt_(r.v[1])] = (Date.now() - r.v[0].getTime()) / 86400000; });
  const soon = Utilities.formatDate(new Date(Date.now() + 2 * 86400000), "Asia/Kolkata", "yyyy-MM-dd");
  // days since each order was marked Delivered (from who-changed-what), to ask for a review 2 days later
  const delivered = {};
  orderRows.forEach((r) => { if (String(r.v[2]) === "Delivered" && /^Status → Delivered/.test(String(r.v[23])) && r.v[22] instanceof Date) delivered[txt_(r.v[1])] = (Date.now() - r.v[22].getTime()) / 86400000; });
  try { rows_(ss, ADMIN_TAB_TITLES.reviews, ADMIN_TABS.reviews.length, 3000).forEach((r) => { delete delivered[txt_(r.v[9])]; }); } catch (e) { /* no reviews tab yet */ }   // already reviewed: don't ask again
  const reminders = buildReminders({ orders: orders, ages: ages, money: money, tasks: tasks, spools: spools, today: today, soon: soon, supplies: supplies, service: service, jobs: jobs, delivered: delivered });
  // ready-made stock ran out: the website now says "Made to order"; nudge us to print a few more (once per sell-out)
  try { (products_().products || []).filter((p) => p.stock === 0).slice(0, 5).forEach((p) => reminders.push({ key: "soldout:" + p.id + ":" + (p.orders || 0), kind: "shop", ref: p.id,
    title: p.title + " is sold out", text: "No ready pieces left, so the website shows Made to order (about 10 days). Print a few more to sell them ready to ship." })); } catch (e) { /* shop not set up */ }
  // what changed on orders in the last 3 days, and who did it: the app notifies the other person
  const activity = orderRows.filter((r) => r.v[22] instanceof Date && Date.now() - r.v[22].getTime() < 3 * 86400000)
    .map((r) => ({ key: txt_(r.v[1]) + ":" + r.v[22].getTime(), ref: txt_(r.v[1]), name: txt_(r.v[3]), status: txt_(r.v[2]),
      by: whoName(r.v[21]), byEmail: whoEmail(r.v[21]), at: txt_(r.v[22]), what: txt_(r.v[23]) }))
    .sort((a, b) => b.key.split(":")[1] - a.key.split(":")[1]).slice(0, 20);
  return { ok: true,
    newOrders: orders.filter((o) => o.status === "New").length,
    activeOrders: orders.filter((o) => st(o).state === "active" && st(o).stage >= 1 && st(o).stage <= 5).length,
    newMessages: msgs.filter((m) => m.status === "New").length + apps.filter((a) => a.status === "New").length,
    monthExpenses: monthExpenses,
    monthIncome: monthIncome,
    monthProfit: monthIncome - monthExpenses,
    toCollect: Object.keys(money).reduce((n, k) => n + (money[k].owed ? money[k].balance : 0), 0),
    lowStock: spools.filter((s) => s.lowAt > 0 && s.remaining <= s.lowAt).length + supplies.filter((s) => s.lowAt > 0 && s.quantity <= s.lowAt).length,
    openTasks: tasks.filter((t) => t.status !== "Done").length,
    printing: jobs.filter((j) => j.status === "Printing").length,
    queued: jobs.filter((j) => j.status === "Queued").length,
    reminders: reminders,
    activity: activity,
    recentOrders: orders.slice(0, 10).map((o) => ({ ref: o.ref, name: o.name, received: o.received, estimate: o.estimate, status: o.status })),
    // the newest messages (incl. bulk order enquiries), so the app can ring for new ones too
    recentMessages: msgs.slice(0, 10).map((m) => ({ ref: m.ref, name: m.name, service: m.service, status: m.status })) };
}

/* Money per order: the latest invoice (or quote, or the website estimate) against payments received */
function orderMoney_(ss, orders, pays) {
  pays = pays || rows_(ss, ADMIN_TAB_TITLES.payments, ADMIN_TABS.payments.length, 3000).map(paymentOut_);
  const docs = rows_(ss, ADMIN_TAB_TITLES.documents, ADMIN_TABS.documents.length, 1000).map(documentOut_);
  return orderMoney(orders, docs, pays);
}
// pure
function orderMoney(orders, docs, pays) {
  const out = {};
  const amountOf = (s) => { const n = Number(String(s || "").replace(/[^\d.]/g, "")); return isFinite(n) ? n : 0; };
  orders.forEach((o) => {
    if (!o.ref) return;
    const mine = docs.filter((d) => d.ref === o.ref);   // newest first
    const inv = mine.filter((d) => d.type === "Invoice")[0], quote = mine.filter((d) => d.type === "Quote")[0];
    const total = inv ? inv.total : quote ? quote.total : o.shop ? o.shop.total : amountOf(o.estimate);
    const paid = pays.filter((p) => p.ref === o.ref).reduce((n, p) => n + p.amount, 0);
    const stage = orderStage(o.status);
    const balance = Math.round((total - paid) * 100) / 100;
    out[o.ref] = { total: total, paid: paid, balance: balance, source: inv ? "invoice" : quote ? "quote" : o.shop ? "shop" : "estimate",
      owed: (stage.state === "active" || stage.state === "delivered") && stage.stage >= 1 && balance > 0 && total > 0 };
  });
  return out;
}
// pure: what needs doing, as notification-ready reminders. key is stable so the same reminder isn't sent twice
function buildReminders(x) {
  const out = [], first = (n) => String(n || "the customer").trim().split(/\s+/)[0];
  x.orders.forEach((o) => {
    const age = x.ages[o.ref] || 0;
    const dealShut = !!o.deal && o.deal !== "Waiting on customer";   // tagged as not happening: no nudges
    if (dealShut) return;
    if (o.status === "New" && age >= 1 && !o.deal) out.push({ key: "new:" + o.ref, kind: "order", ref: o.ref, title: "Reply to " + first(o.name), text: o.ref + " has been waiting " + Math.floor(age) + " day" + (age >= 2 ? "s" : "") + "." });
    if (o.deal === "Waiting on customer" && age >= 5 && ["New", "Quote sent"].indexOf(o.status) >= 0) out.push({ key: "deal:" + o.ref, kind: "order", ref: o.ref, title: "Check in with " + first(o.name), text: o.ref + " is still waiting on them. Going ahead, or mark the deal Lost?" });
    if (o.status === "Quote sent" && age >= 3 && !o.deal) out.push({ key: "quote:" + o.ref, kind: "order", ref: o.ref, title: "Follow up with " + first(o.name), text: "No answer yet on the quote for " + o.ref + "." });
    const m = x.money[o.ref];
    if (m && m.owed && /Delivered|Ready|Shipped/.test(o.status)) out.push({ key: "pay:" + o.ref + ":" + m.balance, kind: "money", ref: o.ref, title: "Collect ₹" + Math.round(m.balance) + " from " + first(o.name), text: o.ref + " is " + o.status.toLowerCase() + " but not fully paid." });
  });
  x.orders.forEach((o) => {   // promised dates: late, or due in the next 2 days and not printed yet
    const due = dayOf(o.expected);
    if (!due || ["Confirmed", "3D modeling", "Printing", "Ready", "On hold"].indexOf(o.status) < 0) return;
    if (due < x.today) out.push({ key: "late:" + o.ref + ":" + due, kind: "order", ref: o.ref, title: "Late: " + first(o.name) + "'s order", text: o.ref + " was promised for " + o.expected + " and is still " + o.status.toLowerCase() + "." });
    else if (x.soon && due <= x.soon && o.status !== "Ready") out.push({ key: "soon:" + o.ref + ":" + due, kind: "order", ref: o.ref, title: "Due " + (due === x.today ? "today" : "soon") + ": " + first(o.name) + "'s order", text: o.ref + " is promised for " + o.expected + " and is still " + o.status.toLowerCase() + "." });
  });
  x.orders.forEach((o) => {   // 5 days after delivery (they've used it by then): one tap opens WhatsApp asking for a photo review, plus Google (once, within 3 weeks)
    const d = (x.delivered || {})[o.ref];
    if (o.status === "Delivered" && d >= 5 && d < 21) out.push({ key: "review:" + o.ref, kind: "review", ref: o.ref, title: "Ask " + first(o.name) + " for a review", text: o.ref + " was delivered " + Math.floor(d) + " days ago. Tap to send the one-tap review link on WhatsApp." });
  });
  filamentShort(x.spools, x.jobs || []).forEach((n) => out.push({ key: "short:" + n.spool.id + ":" + n.needed, kind: "stock", ref: n.spool.id,
    title: "Not enough " + n.spool.material + " " + n.spool.colour + " for the queue", text: "Queued prints need " + n.needed + " g, only " + n.spool.remaining + " g left. Buy more before it runs out mid-print." }));
  x.tasks.forEach((t) => {
    if (t.status !== "Done" && t.due && t.due <= x.today) out.push({ key: "task:" + t.id + ":" + t.due, kind: "task", ref: t.id, title: (t.due < x.today ? "Overdue: " : "Due today: ") + t.title, text: t.assignee ? "For " + t.assignee + "." : "" });
  });
  x.spools.forEach((s) => {
    if (s.lowAt > 0 && s.remaining <= s.lowAt) out.push({ key: "stock:" + s.id, kind: "stock", ref: s.id, title: s.material + " " + s.colour + " is running low", text: s.remaining + " g left." });
  });
  (x.supplies || []).forEach((s) => {
    if (s.lowAt > 0 && s.quantity <= s.lowAt) out.push({ key: "supply:" + s.id + ":" + s.quantity, kind: "stock", ref: s.id, title: s.name + " is running low", text: s.quantity + " " + (s.unit || "left") + " left." });
  });
  (x.service || []).forEach((p) => {
    out.push({ key: "service:" + p.printer + ":" + Math.floor(p.hours / 50), kind: "print", ref: p.printer, title: "Service " + p.printer, text: Math.round(p.hours) + " print hours since the last service." });
  });
  return out.slice(0, 30);
}

// pure: "8 Dec 2026", "08 Dec 2026, 10:00" or "2026-12-08" → "2026-12-08" ("" if it isn't a date)
function dayOf(s) {
  s = String(s || "").trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + "-" + m[2] + "-" + m[3];
  m = s.match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})/);
  if (!m) return "";
  const mon = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(m[2].toLowerCase()) + 1;
  return mon ? m[3] + "-" + String(mon).padStart(2, "0") + "-" + String(m[1]).padStart(2, "0") : "";
}
// pure: spools that don't have enough filament for the prints waiting on them
function filamentShort(spools, jobs) {
  const need = {};
  jobs.filter((j) => (j.status === "Queued" || j.status === "Printing") && j.spoolId && j.grams > 0).forEach((j) => { need[j.spoolId] = (need[j.spoolId] || 0) + j.grams; });
  return spools.filter((s) => need[s.id] > s.remaining).map((s) => ({ spool: s, needed: need[s.id] }));
}

function adminUpdateOrder_(ss, d, who) {
  const sh = ss.getSheetByName(TAB_TITLES.quote), row = findRow_(sh, 2, d.ref || "");
  if (!row) return { ok: false, error: "notfound", message: "Order " + d.ref + " wasn't found." };
  let changed = false;
  if (d.status != null) {
    if (ORDER_STATUSES.indexOf(String(d.status)) < 0) return { ok: false, error: "status", message: "Unknown status." };
    changed = String(sh.getRange(row, 3).getValue()) !== String(d.status);
    sh.getRange(row, 3).setValue(String(d.status));
  }
  [["update", 16, 500], ["courier", 17, 60], ["tracking", 18, 80], ["expected", 19, 40]].forEach(([k, col, max]) => {
    if (d[k] != null) sh.getRange(row, col).setValue(cell(clean(d[k], max)));
  });
  // order details the owner can correct in the app; the price goes in "Website estimate", which the money figures read
  [["name", 4, 120], ["phone", 5, 30], ["material", 6, 60], ["quantity", 9, 20], ["weight", 10, 40], ["size", 11, 60], ["estimate", 12, 40], ["notes", 13, 500], ["title", 30, 80], ["theirRef", 31, 40]].forEach(([k, col, max]) => {
    if (d[k] != null) sh.getRange(row, col).setValue(cell(clean(d[k], max)));
  });
  // the day the order came in, when added late or entered wrong; the time of day is kept
  if (d.received != null) {
    const day = orderDay(d.received);
    if (day) {
      // the cell may hold a real date (Sheets turns typed dates into dates) or the text the app wrote
      const cur = sh.getRange(row, 1).getValue();
      const curDate = cur instanceof Date ? cur : new Date(Date.parse(String(cur).split(",")[0]));
      const curDay = isNaN(curDate.getTime()) ? "" : Utilities.formatDate(curDate, "Asia/Kolkata", "yyyy-MM-dd");
      if (curDay !== day) sh.getRange(row, 1).setValue(receivedText(day, cur instanceof Date ? Utilities.formatDate(cur, "Asia/Kolkata", "HH:mm") : String(cur)));
    }
  }
  if (d.email != null) {
    const em = String(d.email).trim();
    if (em && !validEmail(em)) return { ok: false, error: "email", message: "That email doesn't look right." };
    sh.getRange(row, 28).setValue(em.toLowerCase());
  }
  let noteChanged = false;
  if (d.teamNote != null) {
    const note = clean(d.teamNote, 500);
    noteChanged = String(sh.getRange(row, 21).getValue()).trim() !== note;
    if (noteChanged) sh.getRange(row, 21).setValue(cell(note));
  }
  let dealChanged = false;
  if (d.deal != null) {
    if (DEALS.indexOf(String(d.deal)) < 0) return { ok: false, error: "deal", message: "Unknown deal tag." };
    dealChanged = String(sh.getRange(row, 34).getValue()).trim() !== String(d.deal);
    if (dealChanged) sh.getRange(row, 34).setValue(String(d.deal));
  }
  if (changed || noteChanged || dealChanged) markChanged_(sh, row, who, changed ? "Status → " + d.status : dealChanged ? (d.deal ? "Deal: " + d.deal : "Deal tag cleared") : clean(d.teamNote, 500) ? "Note: " + clean(d.teamNote, 160) : "Note cleared");
  // once an order is confirmed, the customer sees a delivery date on Track order: about 10 days, unless one was set by hand
  if (changed && /^(Confirmed|Printing)$/.test(String(d.status)) && !String(sh.getRange(row, 19).getValue()).trim()) {
    sh.getRange(row, 19).setValue(expectedBy(new Date(), DELIVERY_DAYS));
  }
  const order = orderOut_({ row: row, v: sh.getRange(row, 1, 1, TABS.quote.length).getValues()[0] });
  let auto = [];
  if (changed && who) { try { auto = autoForOrder_(ss, order, who); } catch (e) { console.error("auto", e); } }
  let emailed = false;
  if (changed && /^(Confirmed|Shipped|Delivered)$/.test(String(d.status))) {
    try { emailed = customerEmail_(order, String(d.status)); } catch (e) { logProblem_("Status email failed for " + order.ref, e); }
  }
  return { ok: true, order: order, auto: auto, emailed: emailed };
}

// Orders take about this many days to reach the customer, counted from the advance
const DELIVERY_DAYS = 10;
// pure: "8 Dec 2026", [days] after [from]
function expectedBy(from, days) {
  const d = new Date(from.getTime() + days * 86400000);
  return d.getDate() + " " + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()] + " " + d.getFullYear();
}
// pure: "85 g each", "85g", "1.2 kg" → grams per piece
function parseGrams(w) {
  const m = String(w || "").replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(kg|g)?/i);
  if (!m) return 0;
  return Number(m[1]) * (/kg/i.test(m[2] || "") ? 1000 : 1);
}
// pure: the spool an order should print from: same material, colour name matching, most filament left
function matchSpool(spools, material, colour) {
  const mat = String(material || "").trim().toLowerCase(), col = String(colour || "").trim().toLowerCase();
  const same = spools.filter((s) => s.material.toLowerCase() === mat && s.remaining > 0);
  const byColour = col && col !== "not sure" ? same.filter((s) => s.colour.toLowerCase() === col || s.colour.toLowerCase().indexOf(col) >= 0 || col.indexOf(s.colour.toLowerCase()) >= 0) : [];
  const pick = (byColour.length ? byColour : []).sort((a, b) => b.remaining - a.remaining)[0];
  return pick || null;
}
// pure: what the automation should do for an order now in `status`, given what it already did (flags) and its jobs
function autoPlan(status, flags, jobs) {
  const open = jobs.filter((j) => j.status === "Queued" || j.status === "Printing");
  const plan = [];
  const stage = { "Confirmed": 1, "3D modeling": 1, "Printing": 2, "Ready": 3, "Shipped": 4, "Delivered": 4 }[status] || 0;
  if (stage >= 1 && !flags.job && !jobs.length) plan.push("addJob");
  if (stage === 2) plan.push("startJobs");
  if (stage >= 3) plan.push("finishJobs");
  if (stage >= 4 && !flags.packed) plan.push("pack");
  if ((status === "Cancelled" || status === "Refunded") && open.some((j) => j.status === "Queued")) plan.push("dropQueued");
  return plan;
}
function autoForOrder_(ss, o, who) {
  const props = PropertiesService.getScriptProperties(), key = "AUTO_" + o.ref;
  let flags = {};
  try { flags = JSON.parse(props.getProperty(key) || "{}"); } catch (e) { flags = {}; }
  const jobsOf = () => rows_(ss, ADMIN_TAB_TITLES.jobs, ADMIN_TABS.jobs.length, 500).map(jobOut_).filter((j) => j.ref.toUpperCase() === o.ref.toUpperCase());
  const plan = autoPlan(o.status, flags, jobsOf()), done = [];
  plan.forEach((step) => {
    if (step === "addJob") {
      const s = opsSettings_(), spools = rows_(ss, ADMIN_TAB_TITLES.stock, ADMIN_TABS.stock.length, 500).map(spoolOut_);
      const qty = Math.max(1, parseInt(o.quantity, 10) || 1), each = parseGrams(o.weight);
      const price = quotePrice(s, o.material, each, qty, 0, 0), spool = matchSpool(spools, o.material, o.colour);
      const r = adminSaveJob_(ss, { title: (o.name ? o.name + ": " : "") + qty + " × " + [o.material, o.colour !== "Not sure" ? o.colour : ""].filter(Boolean).join(" "),
        ref: o.ref, printer: s.printers[0], spoolId: spool ? spool.id : "", grams: Math.round(price.billedGrams * qty), hours: Math.round(price.hours * 10) / 10,
        note: "Added automatically when the order was confirmed." + (each ? "" : " Add the grams and hours from your slicer.") + (spool ? "" : " Pick the spool.") }, who);
      if (r.ok) { flags.job = r.id; done.push("Added to the print queue" + (spool ? " (" + spool.material + " " + spool.colour + ")" : "")); }
    }
    if (step === "startJobs") jobsOf().filter((j) => j.status === "Queued").forEach((j) => { adminJobStatus_(ss, { id: j.id, status: "Printing" }, who); done.push("Print job started"); });
    if (step === "finishJobs") jobsOf().filter((j) => j.status === "Queued" || j.status === "Printing").forEach((j) => {
      const r = adminJobStatus_(ss, { id: j.id, status: "Done" }, who);
      done.push(r.spool ? "Print job done, " + j.grams + " g taken off the spool" : "Print job done");
    });
    if (step === "pack") {
      const sh = ss.getSheetByName(ADMIN_TAB_TITLES.supplies);
      rows_(ss, ADMIN_TAB_TITLES.supplies, ADMIN_TABS.supplies.length, 500).map((r) => Object.assign(supplyOut_(r), { row: r.row })).filter((u) => u.perOrder > 0).forEach((u) => {
        const left = Math.max(0, u.quantity - u.perOrder);
        sh.getRange(u.row, 4).setValue(left);
        sh.getRange(u.row, 8, 1, 2).setValues([[stamp_(), who.email]]);
        done.push(u.perOrder + " " + u.unit + " " + u.name + " used");
      });
      flags.packed = true;
    }
    if (step === "dropQueued") jobsOf().filter((j) => j.status === "Queued").forEach((j) => { adminDeleteById_(ss, ADMIN_TAB_TITLES.jobs, j.id); done.push("Queued print job removed"); });
  });
  props.setProperty(key, JSON.stringify(flags));
  return done;
}

function adminInboxStatus_(ss, d) {
  const title = d.kind === "careers" ? TAB_TITLES.careers : TAB_TITLES.contact;
  if (INBOX_STATUSES.indexOf(String(d.status)) < 0) return { ok: false, error: "status", message: "Unknown status." };
  const sh = ss.getSheetByName(title), row = findRow_(sh, 2, d.ref || "");
  if (!row) return { ok: false, error: "notfound", message: d.ref + " wasn't found." };
  sh.getRange(row, 3).setValue(String(d.status));
  return { ok: true };
}

// pure: checks an expense before it's saved
function checkExpense(d) {
  const amount = Math.round(Number(d.amount) * 100) / 100;
  if (!(amount > 0 && amount < 10000000)) return { ok: false, error: "amount", message: "Enter an amount above ₹0." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.date || ""))) return { ok: false, error: "date", message: "Pick a date." };
  const settle = String(d.category) === SETTLE_CATEGORY;
  // one from the list, or the team's own (e.g. "Electricity"); "Settle up" is kept for settling balances
  const category = settle ? SETTLE_CATEGORY : clean(d.category, 40);
  if (!category) return { ok: false, error: "category", message: "Pick a category." };
  const paidBy = clean(d.paidBy, 40);
  const sp = checkSplit(d.split);
  if (!sp.ok) return sp;
  if (settle && (!paidBy || sp.parts.length !== 1 || sp.parts[0].name === paidBy))
    return { ok: false, error: "split", message: "Pick who paid and who received the money." };
  return { ok: true, amount: amount, paidBy: paidBy, split: sp.text, category: category };
}
// pure: "Krishna:50|Deepak:50" (percent each). Empty means split equally between the founders.
function checkSplit(v) {
  const text = clean(v, 300);
  if (!text) return { ok: true, text: "", parts: [] };
  const parts = text.split("|").map((x) => { const i = x.lastIndexOf(":"); return { name: clean(x.slice(0, i), 40), pct: Number(x.slice(i + 1)) }; });
  if (parts.some((p) => !p.name || !(p.pct > 0) || p.pct > 100)) return { ok: false, error: "split", message: "Check the split: each share must be above 0%." };
  const sum = parts.reduce((n, p) => n + p.pct, 0);
  if (Math.abs(sum - 100) > 0.5) return { ok: false, error: "split", message: "The shares must add up to 100%." };
  return { ok: true, parts: parts, text: parts.map((p) => p.name + ":" + Math.round(p.pct * 100) / 100).join("|") };
}
function adminAddExpense_(ss, d, who) {
  const c = checkExpense(d);
  if (!c.ok) return c;
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.expenses), id = shortId_("E");
  sh.appendRow([id, String(d.date), c.amount, cell(c.category), cell(c.paidBy || who.name), cell(clean(d.method, 30)), cell(clean(d.note, 200)), who.email, stamp_(), cell(c.split), d.investment ? "Yes" : ""]);
  sh.getRange(sh.getLastRow(), 2).setNumberFormat("dd MMM yyyy");
  return { ok: true, id: id };
}
function adminUpdateExpense_(ss, d, who) {
  const c = checkExpense(d);
  if (!c.ok) return c;
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.expenses), row = d.id ? findRow_(sh, 1, d.id) : 0;
  if (!row) return { ok: false, error: "notfound", message: "That expense wasn't found. It may have been deleted." };
  sh.getRange(row, 2, 1, 6).setValues([[String(d.date), c.amount, cell(c.category), cell(c.paidBy || who.name), cell(clean(d.method, 30)), cell(clean(d.note, 200))]]);
  sh.getRange(row, 2).setNumberFormat("dd MMM yyyy");
  sh.getRange(row, 10, 1, 2).setValues([[cell(c.split), d.investment ? "Yes" : ""]]);
  return { ok: true, id: String(d.id) };
}

// pure: checks a filament spool before it's saved
function checkSpool(d) {
  const material = clean(d.material, 30), colour = clean(d.colour, 40);
  if (!material) return { ok: false, error: "material", message: "Add the material, e.g. PLA." };
  if (!colour) return { ok: false, error: "colour", message: "Add the colour." };
  const n = (x) => Math.max(0, Math.round(Number(x) || 0));
  const size = n(d.spoolSize) || 1000, remaining = Math.min(n(d.remaining), 100000);
  const hex = /^#[0-9A-F]{6}$/i.test(String(d.colourHex || "")) ? String(d.colourHex).toUpperCase() : "";
  return { ok: true, material: material, colour: colour, brand: clean(d.brand, 40), spoolSize: size, remaining: remaining, lowAt: n(d.lowAt), note: clean(d.note, 200), colourHex: hex };
}
function adminSaveSpool_(ss, d, who) {
  const c = checkSpool(d);
  if (!c.ok) return c;
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.stock);
  let row = d.id ? findRow_(sh, 1, d.id) : 0, id = row ? String(d.id) : shortId_("S");
  const values = [id, cell(c.material), cell(c.colour), cell(c.brand), c.spoolSize, c.remaining, c.lowAt, cell(c.note), stamp_(), who.email, c.colourHex];
  if (row) sh.getRange(row, 1, 1, values.length).setValues([values]); else sh.appendRow(values);
  return { ok: true, id: id };
}

function adminDeleteById_(ss, title, id) {
  const sh = ss.getSheetByName(title), row = id ? findRow_(sh, 1, id) : 0;
  if (!row) return { ok: false, error: "notfound", message: "That item wasn't found. It may already be deleted." };
  sh.deleteRow(row);
  return { ok: true };
}

/* ---- settings (rates, printers, business details for invoices) ---- */
function opsSettings_() {
  let saved = {};
  try { saved = JSON.parse(PropertiesService.getScriptProperties().getProperty("OPS_SETTINGS") || "{}"); } catch (e) { saved = {}; }
  return withRates(mergeSettings(DEFAULT_OPS_SETTINGS, saved), saved);
}
// pure: older saved settings had only filament costs ("rates"); carry them over, and keep rates in step with materials
function withRates(s, saved) {
  if (!(saved && Array.isArray(saved.materials)) && saved && saved.rates) {
    s.materials = s.materials.map((m) => saved.rates[m.name] != null ? Object.assign({}, m, { cost: Number(saved.rates[m.name]) || m.cost }) : m);
  }
  s.rates = s.materials.reduce((o, m) => { o[m.name] = m.cost; return o; }, {});
  return s;
}
// pure: the price formula the website and the app share.
// grams = actual filament for ONE piece (from the slicer or the website's STL estimate)
function quotePrice(p, materialName, grams, qty, designHours, extras) {
  const m = (p.materials || []).filter((x) => x.name === materialName)[0] || (p.materials || [])[0] || { rate: 0, cost: 0 };
  const g = Math.max(0, Number(grams) || 0), q = Math.max(1, Math.round(Number(qty) || 1));
  const wastePct = g <= p.smallUpToG ? p.wasteSmallPct : p.wasteLargePct;
  const billed = g * (1 + wastePct / 100);                    // grams we charge for, per piece
  const print = billed * m.rate * q;
  const hours = billed * q / Math.max(1, p.gramsPerHour);
  const design = Math.max(0, Number(designHours) || 0) * p.designPerHour, extra = Math.max(0, Number(extras) || 0);
  const minApplied = print > 0 && print < p.minPrice;
  const total = (minApplied ? p.minPrice : print) + design + extra;
  const rounded = Math.ceil(total / Math.max(1, p.roundTo)) * Math.max(1, p.roundTo);
  const cost = billed * q * m.cost + hours * p.machinePerHour + extra;
  return { material: m.name, wastePct: wastePct, billedGrams: billed, print: print, design: design, extras: extra, minApplied: minApplied,
    total: rounded, hours: hours, cost: cost, profit: rounded - cost };
}
// pure: what the website is allowed to see (no costs)
function publicPricing(s) {
  return { ok: true, materials: s.materials.filter((m) => m.show).map((m) => ({ name: m.name, rate: m.rate, density: m.density, hex: m.hex,
      about: m.about, strength: m.strength, heat: m.heat, flex: m.flex })),
    wasteSmallPct: s.wasteSmallPct, wasteLargePct: s.wasteLargePct, smallUpToG: s.smallUpToG, minPrice: s.minPrice,
    gramsPerHour: s.gramsPerHour, designPerHour: s.designPerHour, roundTo: s.roundTo };
}
function pricing_() {
  const cache = CacheService.getScriptCache(), hit = cache.get("pricing");
  if (hit) return JSON.parse(hit);
  const out = publicPricing(opsSettings_());
  cache.put("pricing", JSON.stringify(out), 300);
  return out;
}
// pure
// WhatsApp texts as they were before delivery became "about 10 days": saved copies that were never edited get the new wording
const OLD_TEMPLATES = {
  "Quote sent": "Hi {name}! Your quote for order {ref} is ready. Shall we go ahead?",
  "Confirmed": "Hi {name}! Your order {ref} is confirmed. We'll start printing soon.\n\nTrack it any time: {link}",
  "Delivered": ["Hi {name}! Hope you love your print! Could you share a photo or a quick Google review? It helps us a lot.",
    "Hi {name}! Hope you love your print! 😊 Could you leave us a quick Google review? It helps a small studio like ours a lot. {review}\n\nAnd if you send us a photo of it in use, we'd love to share it.",
    "Hi {name}! Hope you love it! 😊 Could you leave us a quick Google review? It helps a small studio like ours a lot. {review}\n\nSend us a photo or video of it in use and we'll feature you on @makemeproto 🙌"],
};
function mergeSettings(def, saved) {
  if (saved && saved.templates) {
    saved = Object.assign({}, saved, { templates: Object.assign({}, saved.templates) });
    Object.keys(OLD_TEMPLATES).forEach((k) => { if ([].concat(OLD_TEMPLATES[k]).indexOf(saved.templates[k]) >= 0) delete saved.templates[k]; });
  }
  const out = JSON.parse(JSON.stringify(def));
  Object.keys(saved || {}).forEach((k) => {
    if (!(k in out)) return;
    if (out[k] && typeof out[k] === "object" && !Array.isArray(out[k]) && k !== "rates" && k !== "templates") Object.assign(out[k], saved[k] || {});
    else if (k === "templates") Object.assign(out[k], saved[k] || {});
    else out[k] = saved[k];
  });
  return out;
}
// pure: tidies the settings sent by the app
// The app leaves out any field still at its default value; put those defaults back before checking, so nothing becomes 0 or empty.
const APP_MATERIAL_DEFAULTS = { rate: 5, cost: 2.5, density: 1.24, hex: "#8E8E8E", show: true, strength: 3, heat: 1, flex: 1, about: "" };
const APP_BUSINESS_DEFAULTS = { name: "MakeMeProto", email: "contact@makemeproto.com", address: "Ahmedabad, Gujarat" };
// pure
function fillAppDefaults(d) {
  const D = DEFAULT_OPS_SETTINGS, out = Object.assign({}, d || {});
  ["founders", "printers", "materials", "wasteSmallPct", "wasteLargePct", "smallUpToG", "gramsPerHour", "machinePerHour", "designPerHour",
    "minPrice", "roundTo", "quoteValidDays", "serviceEveryHours"].forEach((k) => { if (out[k] === undefined) out[k] = JSON.parse(JSON.stringify(D[k])); });
  if (out.gstPct === undefined) out.gstPct = 0;
  if (Array.isArray(out.materials)) out.materials = out.materials.map((m) => Object.assign({}, APP_MATERIAL_DEFAULTS, m || {}));
  out.business = Object.assign({}, APP_BUSINESS_DEFAULTS, out.business || {});
  return out;
}
function checkSettings(d) {
  d = fillAppDefaults(d);
  const num = (x, min, max, dflt) => { const n = Number(x); return x !== "" && x != null && isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt; };
  const list = (a, max) => (Array.isArray(a) ? a : []).map((x) => clean(x, 40)).filter(Boolean).slice(0, max);
  const founders = list(d.founders, 6), printers = list(d.printers, 10);
  if (!founders.length) return { ok: false, error: "founders", message: "Add at least one founder name." };
  if (!printers.length) return { ok: false, error: "printers", message: "Add at least one printer." };
  const D = DEFAULT_OPS_SETTINGS, b = d.business || {};
  const seen = {}, materials = (Array.isArray(d.materials) ? d.materials : []).slice(0, 20).map((m) => {
    const name = clean(m && m.name, 30);
    if (!name || seen[name.toLowerCase()]) return null;
    seen[name.toLowerCase()] = true;
    const lvl = (x) => Math.round(num(x, 1, 5, 3));
    return { name: name, rate: num(m.rate, 0, 1000, 0), cost: num(m.cost, 0, 1000, 0), density: num(m.density, 0.5, 3, 1.24),
      hex: /^#[0-9A-F]{6}$/i.test(String(m.hex || "")) ? String(m.hex).toUpperCase() : "#8E8E8E", show: m.show !== false,
      strength: lvl(m.strength), heat: lvl(m.heat), flex: lvl(m.flex), about: clean(m.about, 200) };
  }).filter(Boolean);
  if (Array.isArray(d.materials) && !materials.length) return { ok: false, error: "materials", message: "Keep at least one material." };
  return { ok: true, settings: {
    founders: founders, printers: printers, materials: materials.length ? materials : D.materials,
    wasteSmallPct: num(d.wasteSmallPct, 0, 200, D.wasteSmallPct), wasteLargePct: num(d.wasteLargePct, 0, 200, D.wasteLargePct),
    smallUpToG: Math.round(num(d.smallUpToG, 1, 100000, D.smallUpToG)), gramsPerHour: num(d.gramsPerHour, 1, 1000, D.gramsPerHour),
    machinePerHour: num(d.machinePerHour, 0, 10000, D.machinePerHour), designPerHour: num(d.designPerHour, 0, 100000, D.designPerHour),
    minPrice: num(d.minPrice, 0, 100000, D.minPrice), roundTo: num(d.roundTo, 1, 1000, D.roundTo),
    gstPct: num(d.gstPct, 0, 28, 0), quoteValidDays: Math.round(num(d.quoteValidDays, 1, 90, D.quoteValidDays)),
    serviceEveryHours: Math.round(num(d.serviceEveryHours, 10, 5000, D.serviceEveryHours)),
    emailCustomers: d.emailCustomers !== false,   // older app versions don't send it: stays on
    templates: Object.keys(D.templates).reduce((o, k) => { const t = clean((d.templates || {})[k], 600); o[k] = t || D.templates[k]; return o; }, {}),
    business: { name: clean(b.name, 60) || "MakeMeProto", phone: clean(b.phone, 20), email: clean(b.email, 80), address: clean(b.address, 200),
      gstin: clean(b.gstin, 20).toUpperCase(), udyam: clean(b.udyam, 30).toUpperCase(), upi: clean(b.upi, 60),
      reviewLink: /^https:\/\/\S+$/.test(clean(b.reviewLink, 200)) ? clean(b.reviewLink, 200) : "" } } };
}
function adminSaveSettings_(d) {
  const c = checkSettings(d);
  if (!c.ok) return c;
  PropertiesService.getScriptProperties().setProperty("OPS_SETTINGS", JSON.stringify(c.settings));
  CacheService.getScriptCache().remove("pricing");   // the website picks up new prices straight away
  return { ok: true, settings: opsSettings_() };
}

/* ---- payments ---- */
function paymentOut_(r) {
  const v = r.v;
  return { id: txt_(v[0]), date: day_(v[1]), amount: Number(v[2]) || 0, ref: txt_(v[3]), customer: txt_(v[4]), phone: txt_(v[5]), type: txt_(v[6]),
    method: txt_(v[7]), note: txt_(v[8]), addedBy: txt_(v[9]), addedAt: txt_(v[10]), cost: Number(v[11]) || 0 };
}
// pure
function checkPayment(d) {
  const amount = Math.round(Number(d.amount) * 100) / 100;
  if (!(amount > 0 && amount < 10000000)) return { ok: false, error: "amount", message: "Enter an amount above ₹0." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.date || ""))) return { ok: false, error: "date", message: "Pick a date." };
  if (PAYMENT_TYPES.indexOf(String(d.type)) < 0) return { ok: false, error: "type", message: "Pick advance, full payment, balance or refund." };
  if (!clean(d.ref, 20) && !clean(d.customer, 60)) return { ok: false, error: "who", message: "Pick an order or add the customer's name." };
  // what this sale cost us (filament, time, parts); profit = amount − cost. Never above the amount, none on a refund.
  const cost = String(d.type) === "Refund" ? 0 : Math.min(amount, Math.max(0, Math.round((Number(d.cost) || 0) * 100) / 100));
  return { ok: true, amount: String(d.type) === "Refund" ? -amount : amount, cost: cost };
}
function adminAddPayment_(ss, d, who) {
  const c = checkPayment(d);
  if (!c.ok) return c;
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.payments), id = shortId_("P");
  sh.appendRow([id, String(d.date), c.amount, cell(clean(d.ref, 20).toUpperCase()), cell(clean(d.customer, 60)), digits(d.phone).slice(-10), String(d.type),
    cell(clean(d.method, 30)), cell(clean(d.note, 200)), who.email, stamp_(), c.cost || ""]);
  sh.getRange(sh.getLastRow(), 2).setNumberFormat("dd MMM yyyy");
  return { ok: true, id: id };
}

/* ---- quotes & invoices (the app makes the PDF; this keeps the number and a record) ---- */
function documentOut_(r) {
  const v = r.v;
  return { number: txt_(v[0]), type: txt_(v[1]), date: day_(v[2]), ref: txt_(v[3]), customer: txt_(v[4]), phone: txt_(v[5]), items: txt_(v[6]),
    subtotal: Number(v[7]) || 0, discount: Number(v[8]) || 0, gst: Number(v[9]) || 0, total: Number(v[10]) || 0, createdBy: txt_(v[11]), createdAt: txt_(v[12]), customerGstin: txt_(v[13]) };
}
// pure: works out the totals the same way the app does
function checkDocument(d, gstPct) {
  if (["Quote", "Invoice"].indexOf(String(d.type)) < 0) return { ok: false, error: "type", message: "Pick quote or invoice." };
  const items = (Array.isArray(d.items) ? d.items : []).slice(0, 30).map((i) => ({
    name: clean(i && i.name, 80), qty: Math.round(Number(i && i.qty) * 100) / 100, rate: Math.round(Number(i && i.rate) * 100) / 100 }))
    .filter((i) => i.name && i.qty > 0 && i.qty <= 100000 && i.rate >= 0 && i.rate < 10000000);
  if (!items.length) return { ok: false, error: "items", message: "Add at least one line with a name, quantity and price." };
  if (!clean(d.customer, 60)) return { ok: false, error: "customer", message: "Add the customer's name." };
  const r2 = (n) => Math.round(n * 100) / 100;
  const subtotal = r2(items.reduce((n, i) => n + i.qty * i.rate, 0));
  const discount = Math.min(subtotal, Math.max(0, r2(Number(d.discount) || 0)));
  const gst = r2((subtotal - discount) * (Number(gstPct) || 0) / 100);
  return { ok: true, items: items, subtotal: subtotal, discount: discount, gst: gst, total: r2(subtotal - discount + gst) };
}
function adminIssueDocument_(ss, d, who) {
  const settings = opsSettings_(), c = checkDocument(d, settings.gstPct);
  if (!c.ok) return c;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const props = PropertiesService.getScriptProperties(), year = Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy");
    const key = "DOC_" + d.type + "_" + year, n = Number(props.getProperty(key) || 0) + 1;
    props.setProperty(key, String(n));
    const number = (d.type === "Invoice" ? "INV" : "QT") + "-" + year + "-" + ("000" + n).slice(-4);
    const date = Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM-dd");
    const lines = c.items.map((i) => i.qty + " × " + i.name + " @ ₹" + i.rate).join("\n");
    const sh = ss.getSheetByName(ADMIN_TAB_TITLES.documents);
    sh.appendRow([number, d.type, date, cell(clean(d.ref, 20).toUpperCase()), cell(clean(d.customer, 60)), digits(d.phone).slice(-10), cell(lines),
      c.subtotal, c.discount, c.gst, c.total, who.email, stamp_(), cell(clean(d.customerGstin, 20).toUpperCase())]);
    sh.getRange(sh.getLastRow(), 3).setNumberFormat("dd MMM yyyy");
    return { ok: true, number: number, date: date, subtotal: c.subtotal, discount: c.discount, gst: c.gst, total: c.total, settings: settings };
  } finally { lock.releaseLock(); }
}

/* ---- tasks ---- */
function taskOut_(r) {
  const v = r.v;
  return { id: txt_(v[0]), title: txt_(v[1]), assignee: txt_(v[2]), due: day_(v[3]), status: txt_(v[4]) || "Open", ref: txt_(v[5]), note: txt_(v[6]),
    createdBy: txt_(v[7]), createdAt: txt_(v[8]), doneAt: txt_(v[9]) };
}
// pure
function checkTask(d) {
  const title = clean(d.title, 140);
  if (!title) return { ok: false, error: "title", message: "Write what needs doing." };
  const due = String(d.due || "");
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return { ok: false, error: "due", message: "Pick a due date." };
  const status = TASK_STATUSES.indexOf(String(d.status)) >= 0 ? String(d.status) : "Open";
  return { ok: true, title: title, assignee: clean(d.assignee, 40), due: due, status: status, ref: clean(d.ref, 20).toUpperCase(), note: clean(d.note, 300) };
}
function adminSaveTask_(ss, d, who) {
  const c = checkTask(d);
  if (!c.ok) return c;
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.tasks);
  const row = d.id ? findRow_(sh, 1, d.id) : 0, id = row ? String(d.id) : shortId_("T");
  const prev = row ? sh.getRange(row, 1, 1, ADMIN_TABS.tasks.length).getValues()[0] : null;
  const doneAt = c.status === "Done" ? (prev && prev[9] ? prev[9] : stamp_()) : "";
  const values = [id, cell(c.title), cell(c.assignee), c.due, c.status, cell(c.ref), cell(c.note), prev ? prev[7] : who.email, prev ? prev[8] : stamp_(), doneAt];
  if (row) sh.getRange(row, 1, 1, values.length).setValues([values]); else sh.appendRow(values);
  return { ok: true, id: id };
}

/* ---- print queue ---- */
function jobOut_(r) {
  const v = r.v;
  return { id: txt_(v[0]), title: txt_(v[1]), ref: txt_(v[2]), printer: txt_(v[3]), spoolId: txt_(v[4]), grams: Number(v[5]) || 0, hours: Number(v[6]) || 0,
    status: txt_(v[7]) || "Queued", position: Number(v[8]) || 0, started: txt_(v[9]), finished: txt_(v[10]), note: txt_(v[11]), updatedBy: txt_(v[12]),
    reason: txt_(v[13]), startedMs: v[9] instanceof Date ? v[9].getTime() : 0, finishedDay: day_(v[10]) };
}
// pure
function checkJob(d) {
  const title = clean(d.title, 120);
  if (!title) return { ok: false, error: "title", message: "Name the job, e.g. Name lamp × 2." };
  const grams = Math.max(0, Math.round(Number(d.grams) || 0)), hours = Math.max(0, Math.round((Number(d.hours) || 0) * 10) / 10);
  if (grams > 20000 || hours > 500) return { ok: false, error: "size", message: "That filament or time looks too big." };
  return { ok: true, title: title, ref: clean(d.ref, 20).toUpperCase(), printer: clean(d.printer, 40), spoolId: clean(d.spoolId, 20), grams: grams, hours: hours, note: clean(d.note, 300) };
}
function adminSaveJob_(ss, d, who) {
  const c = checkJob(d);
  if (!c.ok) return c;
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.jobs);
  const row = d.id ? findRow_(sh, 1, d.id) : 0, id = row ? String(d.id) : shortId_("J");
  if (row) {
    sh.getRange(row, 2, 1, 6).setValues([[cell(c.title), cell(c.ref), cell(c.printer), c.spoolId, c.grams, c.hours]]);
    sh.getRange(row, 12, 1, 2).setValues([[cell(c.note), who.email]]);
  } else {
    const all = rows_(ss, ADMIN_TAB_TITLES.jobs, ADMIN_TABS.jobs.length, 500).map(jobOut_);
    const pos = all.reduce((m, j) => Math.max(m, j.position), 0) + 1;
    sh.appendRow([id, cell(c.title), cell(c.ref), cell(c.printer), c.spoolId, c.grams, c.hours, "Queued", pos, "", "", cell(c.note), who.email]);
  }
  return { ok: true, id: id };
}
// pure: what a finished job really used. Defaults to the job's own spool and grams.
function jobUse(job, d) {
  const g = Number(d.grams);
  return {
    grams: d.grams != null && isFinite(g) && g >= 0 ? Math.min(Math.round(g), 100000) : job.grams,
    spoolId: d.spoolId != null ? clean(d.spoolId, 20) : job.spoolId,
  };
}
function adminJobStatus_(ss, d, who) {
  const status = String(d.status);
  if (JOB_STATUSES.indexOf(status) < 0) return { ok: false, error: "status", message: "Unknown status." };
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.jobs), row = d.id ? findRow_(sh, 1, d.id) : 0;
  if (!row) return { ok: false, error: "notfound", message: "That job wasn't found." };
  const job = jobOut_({ row: row, v: sh.getRange(row, 1, 1, ADMIN_TABS.jobs.length).getValues()[0] });
  // trying a failed print again: a fresh job at the end of the queue; the failed one stays as a record of what went wrong
  if (status === "Queued" && job.status === "Failed") {
    const r = adminSaveJob_(ss, { title: job.title, ref: job.ref, printer: d.printer || job.printer, spoolId: job.spoolId, grams: job.grams, hours: job.hours,
      note: clean("Reprint (" + (job.reason || "failed") + ")", 300) }, who);
    if (r.ok) sh.getRange(row, 14).setValue(cell(clean((job.reason || "Other") + " · tried again", 60)));
    return r.ok ? { ok: true, spool: null } : r;
  }
  // when a print ends (done or failed), the app says what was really used: grams and which spool
  const used = jobUse(job, d);
  const takeOff = used.spoolId && used.grams > 0 && ((status === "Done" && job.status !== "Done") || (status === "Failed" && d.grams != null && job.status !== "Failed"));
  sh.getRange(row, 8).setValue(status);
  sh.getRange(row, 13).setValue(who.email);
  if (used.spoolId !== job.spoolId) sh.getRange(row, 5).setValue(used.spoolId);
  if (status === "Failed" && d.grams != null) sh.getRange(row, 12).setValue(cell(clean(("Failed print used " + used.grams + " g. " + job.note).trim(), 300)));
  if (status === "Failed") sh.getRange(row, 14).setValue(cell(clean(d.reason || "Other", 60)));
  let spool = null;
  if (status === "Printing") {
    sh.getRange(row, 10).setValue(new Date()).setNumberFormat("dd MMM yyyy, HH:mm");
    if (job.ref) {   // move the order along so the customer sees it on the Track order page
      const qs = ss.getSheetByName(TAB_TITLES.quote), orow = findRow_(qs, 2, job.ref);
      if (orow && ["New", "Quote sent", "Confirmed"].indexOf(String(qs.getRange(orow, 3).getValue())) >= 0) {
        qs.getRange(orow, 3).setValue("Printing");
        markChanged_(qs, orow, who, "Status → Printing");
      }
    }
  }
  if ((status === "Done" && job.status !== "Done") || (status === "Failed" && job.status !== "Failed")) sh.getRange(row, 11).setValue(new Date()).setNumberFormat("dd MMM yyyy, HH:mm");
  if (takeOff) {   // take the filament off the spool (a failed print used filament too)
    const ss2 = ss.getSheetByName(ADMIN_TAB_TITLES.stock), srow = findRow_(ss2, 1, used.spoolId);
    if (srow) {
      const left = Math.max(0, (Number(ss2.getRange(srow, 6).getValue()) || 0) - used.grams);
      ss2.getRange(srow, 6).setValue(left);
      ss2.getRange(srow, 9, 1, 2).setValues([[stamp_(), who.email]]);
      spool = { id: used.spoolId, remaining: left };
    }
  }
  return { ok: true, spool: spool };
}
function adminMoveJob_(ss, d) {
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.jobs);
  const jobs = rows_(ss, ADMIN_TAB_TITLES.jobs, ADMIN_TABS.jobs.length, 500).map(jobOut_).filter((j) => j.status === "Queued").sort((a, b) => a.position - b.position);
  const i = jobs.findIndex((j) => j.id === d.id), k = i + (Number(d.dir) < 0 ? -1 : 1);
  if (i < 0 || k < 0 || k >= jobs.length) return { ok: true };
  const a = jobs[i], b = jobs[k];
  sh.getRange(a.row || findRow_(sh, 1, a.id), 9).setValue(b.position);
  sh.getRange(b.row || findRow_(sh, 1, b.id), 9).setValue(a.position);
  return { ok: true };
}

/* ---- orders added in the app (WhatsApp, Instagram, calls, walk-ins) ---- */
// pure
function checkNewOrder(d) {
  const name = clean(d.name, 80), phone = digits(d.phone);
  if (!name) return { ok: false, error: "name", message: "Add the customer's name." };
  if (phone && !validPhone(phone)) return { ok: false, error: "phone", message: "That phone number doesn't look right." };
  // one of ORDER_CHANNELS or the team's own ("Other" in the app lets them type it); "·" separates parts of the note, so it's swapped out
  const channel = clean(d.channel, 30).replace(/·/g, "-") || "Other";
  const qty = Math.max(1, Math.min(100000, Math.round(Number(d.quantity) || 1)));
  const est = Number(String(d.estimate || "").replace(/[^\d.]/g, "")) || 0;
  return { ok: true, name: name, phone: phone, channel: channel, quantity: qty, estimate: est > 0 ? "₹" + est : "",
    material: clean(d.material, 20), colour: clean(d.colour, 30), size: clean(d.size, 40), weight: clean(d.weight, 20), notes: clean(d.notes, 1000),
    title: clean(d.title, 80), theirRef: clean(d.theirRef, 40), received: orderDay(d.received),
    email: validEmail(d.email) ? String(d.email).trim().toLowerCase() : "" };
}
// pure: "2026-12-14" → that day as a Date (no later than today, India time); anything else → null (the order is dated now)
function orderDay(v, now) {
  const m = String(v || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const day = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (day.getUTCFullYear() !== Number(m[1]) || day.getUTCMonth() !== Number(m[2]) - 1 || day.getUTCDate() !== Number(m[3])) return null;
  const today = Utilities.formatDate(now || new Date(), "Asia/Kolkata", "yyyy-MM-dd");
  return String(v).trim() > today ? null : String(v).trim();
}
// "2026-12-14" + the time part of an existing "dd MMM yyyy, HH:mm" (or now) → "14 Dec 2026, 15:40", the Received column's format
function receivedText(day, keepTimeFrom) {
  const t = String(keepTimeFrom || "").match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*$/);
  const time = t ? ("0" + t[1]).slice(-2) + ":" + t[2] : Utilities.formatDate(new Date(), "Asia/Kolkata", "HH:mm");
  const p = day.split("-");
  return p[2] + " " + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(p[1]) - 1] + " " + p[0] + ", " + time;
}
function adminCreateOrder_(ss, d, who) {
  const c = checkNewOrder(d);
  if (!c.ok) return c;
  const ref = makeRef("Q"), sh = ss.getSheetByName(TAB_TITLES.quote);
  const now = Utilities.formatDate(new Date(), "Asia/Kolkata", "dd MMM yyyy, HH:mm");
  const when = c.received ? receivedText(c.received, now) : now;   // an order taken earlier can be added with the day it came in
  sh.appendRow([when, ref, "New", cell(c.name), c.phone, cell(c.material), "", cell(c.colour), c.quantity, cell(c.weight), cell(c.size), c.estimate, cell(c.notes), "",
    "Added in the app · " + c.channel + " · " + who.email, "", "", "", "", "", "", "", "", "", "", "", "", cell(c.email), "", cell(c.title), cell(c.theirRef)]);
  markChanged_(sh, sh.getLastRow(), who, "New order added (" + c.channel + ")");
  return { ok: true, order: orderOut_({ row: sh.getLastRow(), v: sh.getRange(sh.getLastRow(), 1, 1, TABS.quote.length).getValues()[0] }) };
}

/* ---- order photos (shown to the customer on the Track order page) ---- */
// pure: file ids kept one per line in the Photos column
function photoIds(v) { return String(v || "").split(/[\s,]+/).map((x) => x.trim()).filter((x) => /^[\w-]{20,}$/.test(x)); }
function orderPhotoFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty("ORDER_PHOTO_FOLDER_ID");
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* deleted: make a new one */ } }
  const f = child_(DriveApp.getFolderById(props.getProperty("FOLDER_ID")), "Order photos");
  props.setProperty("ORDER_PHOTO_FOLDER_ID", f.getId());
  return f;
}
/* Owner only. Removes an order row with its print jobs and tasks; its photos and the customer's files go to the Drive trash (30 days to undo).
   An order with payments recorded is kept, so the money reports stay right: delete those payments first. */
function adminDeleteOrder_(ss, d) {
  const ref = String(d.ref || "").trim();
  const sh = ss.getSheetByName(TAB_TITLES.quote), row = ref ? findRow_(sh, 2, ref) : 0;
  if (!row) return { ok: false, error: "notfound", message: "Order " + ref + " wasn't found. It may already be deleted." };
  const pay = ss.getSheetByName(ADMIN_TAB_TITLES.payments);
  if (pay && rowsWithRef_(pay, 4, ref).length) return { ok: false, error: "haspayments", message: "Order " + ref + " has payments recorded. Delete those payments first, then the order." };
  [[ADMIN_TAB_TITLES.jobs, 3], [ADMIN_TAB_TITLES.tasks, 6]].forEach(([title, col]) => {
    const t = ss.getSheetByName(title);
    if (t) rowsWithRef_(t, col, ref).sort((a, b) => b - a).forEach((r) => t.deleteRow(r));
  });
  const v = sh.getRange(row, 1, 1, TABS.quote.length).getValues()[0];
  const fileIds = photoIds(v[19]).concat(links_(v[13]).map(driveId).filter(Boolean));
  fileIds.forEach((id) => { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* already gone */ } });
  sh.deleteRow(row);
  return { ok: true };
}
function rowsWithRef_(sh, col, ref) {
  const last = sh.getLastRow(), out = [];
  if (last < 2) return out;
  sh.getRange(2, col, last - 1, 1).getValues().forEach((x, i) => { if (String(x[0]).trim().toUpperCase() === ref.toUpperCase()) out.push(i + 2); });
  return out;
}
// pure: the Drive file ID in a ".../file/d/<id>/view" or "...?id=<id>" link
function driveId(url) { const m = String(url || "").match(/\/d\/([\w-]{10,})|[?&]id=([\w-]{10,})/); return m ? (m[1] || m[2]) : ""; }

function adminOrderPhoto_(ss, d, add) {
  const sh = ss.getSheetByName(TAB_TITLES.quote), row = findRow_(sh, 2, d.ref || "");
  if (!row) return { ok: false, error: "notfound", message: "Order " + d.ref + " wasn't found." };
  const cellRange = sh.getRange(row, 20), ids = photoIds(cellRange.getValue()), fileId = String(d.fileId || "");
  if (add) {
    let file;
    try { file = DriveApp.getFileById(fileId); } catch (e) { return { ok: false, error: "file", message: "The upload didn't finish. Try again." }; }
    const folderId = orderPhotoFolder_().getId(), parents = file.getParents();
    let inFolder = false;
    while (parents.hasNext()) if (parents.next().getId() === folderId) inFolder = true;
    if (!inFolder) return { ok: false, error: "file", message: "That file isn't in the order photos folder." };
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    if (ids.indexOf(fileId) < 0) ids.push(fileId);
  } else {
    const i = ids.indexOf(fileId);
    if (i >= 0) { ids.splice(i, 1); try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) { /* gone */ } }
  }
  cellRange.setValue(ids.slice(-12).join("\n"));
  return { ok: true, photos: ids };
}

/* ---- supplies (LEDs, magnets, boxes, packaging…) ---- */
function supplyOut_(r) {
  const v = r.v;
  return { id: txt_(v[0]), name: txt_(v[1]), unit: txt_(v[2]), quantity: Number(v[3]) || 0, lowAt: Number(v[4]) || 0, cost: Number(v[5]) || 0,
    note: txt_(v[6]), updated: txt_(v[7]), updatedBy: txt_(v[8]), perOrder: Number(v[9]) || 0 };
}
// pure
function checkSupply(d) {
  const name = clean(d.name, 60);
  if (!name) return { ok: false, error: "name", message: "Name the item, e.g. Warm white LED strip." };
  const n = (x) => Math.max(0, Math.round((Number(x) || 0) * 100) / 100);
  return { ok: true, name: name, unit: clean(d.unit, 20) || "pcs", quantity: Math.min(n(d.quantity), 1000000), lowAt: n(d.lowAt), cost: n(d.cost), note: clean(d.note, 200),
    perOrder: Math.min(n(d.perOrder), 1000) };
}
function adminSaveSupply_(ss, d, who) {
  const c = checkSupply(d);
  if (!c.ok) return c;
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.supplies);
  const row = d.id ? findRow_(sh, 1, d.id) : 0, id = row ? String(d.id) : shortId_("U");
  const values = [id, cell(c.name), cell(c.unit), c.quantity, c.lowAt, c.cost, cell(c.note), stamp_(), who.email, c.perOrder];
  if (row) sh.getRange(row, 1, 1, values.length).setValues([values]); else sh.appendRow(values);
  return { ok: true, id: id };
}

/* ---- printer log (servicing, repairs) ---- */
function logOut_(r) {
  const v = r.v;
  return { id: txt_(v[0]), date: day_(v[1]), printer: txt_(v[2]), type: txt_(v[3]), note: txt_(v[4]), cost: Number(v[5]) || 0, addedBy: txt_(v[6]), addedAt: txt_(v[7]) };
}
// pure
function checkLog(d) {
  const printer = clean(d.printer, 40);
  if (!printer) return { ok: false, error: "printer", message: "Pick the printer." };
  // one of SERVICE_TYPES or the team's own (typed after picking "Other" in the app)
  const type = clean(d.type, 40);
  if (!type) return { ok: false, error: "type", message: "Pick what was done." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.date || ""))) return { ok: false, error: "date", message: "Pick a date." };
  return { ok: true, printer: printer, type: type, date: String(d.date), note: clean(d.note, 300), cost: Math.max(0, Math.round((Number(d.cost) || 0) * 100) / 100) };
}
function adminAddLog_(ss, d, who) {
  const c = checkLog(d);
  if (!c.ok) return c;
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.printlog), id = shortId_("L");
  sh.appendRow([id, c.date, cell(c.printer), cell(c.type), cell(c.note), c.cost, who.email, stamp_()]);
  sh.getRange(sh.getLastRow(), 2).setNumberFormat("dd MMM yyyy");
  return { ok: true, id: id };
}
// pure: printers that have printed more than [every] hours since their last log entry
function serviceDue(doneJobs, logs, every) {
  const printers = {};
  doneJobs.forEach((j) => { if (j.printer) printers[j.printer] = true; });
  return Object.keys(printers).map((p) => {
    const last = logs.filter((l) => l.printer === p).reduce((m, l) => Math.max(m, l.date || 0), 0);
    const hours = doneJobs.filter((j) => j.printer === p && (j.finished || 0) > last).reduce((n, j) => n + j.hours, 0);
    return { printer: p, hours: hours };
  }).filter((x) => x.hours >= every);
}

/* ---- app releases: GitHub Actions sends each signed APK here; the app checks for updates ---- */
function release_(b) {
  const key = PropertiesService.getScriptProperties().getProperty("RELEASE_KEY");
  if (!key || String(b.key || "") !== key) return { ok: false, error: "auth", message: "Not allowed." };
  const code = Math.round(Number(b.versionCode) || 0);
  if (!(code > 0) || !b.apk) return { ok: false, error: "release", message: "Missing version or APK." };
  const props = PropertiesService.getScriptProperties();
  let folder;
  const fid = props.getProperty("RELEASE_FOLDER_ID");
  try { folder = fid ? DriveApp.getFolderById(fid) : null; } catch (e) { folder = null; }
  if (!folder) { folder = child_(DriveApp.getFolderById(props.getProperty("FOLDER_ID")), "App releases"); props.setProperty("RELEASE_FOLDER_ID", folder.getId()); }
  const name = "makemeproto-ops-" + clean(b.versionName, 20) + ".apk";
  const file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(String(b.apk)), "application/vnd.android.package-archive", name));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  const info = { versionCode: code, versionName: clean(b.versionName, 20), notes: clean(b.notes, 1000), fileId: file.getId(), size: file.getSize(), date: stamp_() };
  props.setProperty("APP_RELEASE", JSON.stringify(info));
  // keep the last three APKs, bin older ones
  const all = [], it = folder.getFiles();
  while (it.hasNext()) all.push(it.next());
  all.sort((a, b2) => b2.getDateCreated() - a.getDateCreated()).slice(3).forEach((f) => f.setTrashed(true));
  return { ok: true, release: info };
}
function appRelease_() {
  try {
    const info = JSON.parse(PropertiesService.getScriptProperties().getProperty("APP_RELEASE") || "null");
    if (!info) return null;
    info.url = "https://drive.usercontent.google.com/download?id=" + info.fileId + "&export=download&confirm=t";
    return info;
  } catch (e) { return null; }
}

/* ---- media posts (website gallery; the app shares to Instagram and LinkedIn itself) ---- */
function galleryFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty("GALLERY_FOLDER_ID");
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* deleted: make a new one */ } }
  const f = child_(DriveApp.getFolderById(props.getProperty("FOLDER_ID")), GALLERY_FOLDER);
  props.setProperty("GALLERY_FOLDER_ID", f.getId());
  return f;
}
function mediaOut_(r) {
  const v = r.v, fileId = txt_(v[5]), kind = txt_(v[6]) || "image";
  const m = { id: txt_(v[0]), date: day_(v[1]), type: txt_(v[2]), title: txt_(v[3]), caption: txt_(v[4]), fileId: fileId, kind: kind,
    website: txt_(v[7]) === "Yes", instagram: txt_(v[8]), linkedin: txt_(v[9]), addedBy: txt_(v[10]), addedAt: txt_(v[11]), pinned: txt_(v[12]) === "Yes" };
  return Object.assign(m, mediaLinks(fileId, kind, SETTINGS.siteUrl));
}
// pure: where a post's file plays from. "site:<path>" is a file that lives in the website itself (like the logo reel);
// anything else is a Google Drive file id.
function mediaLinks(fileId, kind, siteUrl) {
  if (!fileId) return { url: "", thumb: "" };
  if (fileId.indexOf("site:") === 0) {
    const url = siteUrl.replace(/\/?$/, "/") + fileId.slice(5).replace(/^\/+/, "");
    return { url: url, thumb: kind === "video" ? siteUrl.replace(/\/?$/, "/") + "assets/og/thumb.png" : url };
  }
  return { url: kind === "video" ? "https://drive.google.com/file/d/" + fileId + "/preview" : "https://lh3.googleusercontent.com/d/" + fileId + "=w1600",
    thumb: "https://drive.google.com/thumbnail?id=" + fileId + "&sz=w800" };
}
// The animated-logo reel used to be built into the website; it's now an ordinary post the app manages.
// Added once (a deleted reel stays deleted).
const LOGO_REEL = { id: "M-LOGOREEL", date: "2026-11-20", type: "bts", title: "Our logo comes to life ✨",
  caption: "Filament out of the nozzle, and makemeproto is born. Our new animated logo.",
  fileId: "site:assets/brand/makemeproto-logo-animated-4k.mp4", kind: "video" };
function seedLogoReel_(ss) {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty("LOGO_REEL_ADDED")) return;
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.media);
  if (!sh) return;
  if (!findRow_(sh, 1, LOGO_REEL.id)) {
    sh.appendRow([LOGO_REEL.id, LOGO_REEL.date, LOGO_REEL.type, LOGO_REEL.title, LOGO_REEL.caption, LOGO_REEL.fileId, LOGO_REEL.kind, "Yes", "", "", "website", stamp_(), ""]);
    sh.getRange(sh.getLastRow(), 2).setNumberFormat("yyyy-mm-dd");
  }
  props.setProperty("LOGO_REEL_ADDED", "1");
  CacheService.getScriptCache().remove("gallery");
}
// pure
function checkUpload(d) {
  const mime = String(d.mime || "").toLowerCase(), size = Number(d.size) || 0;
  const isVideo = /^video\/(mp4|quicktime|webm|3gpp)$/.test(mime), isImage = /^image\/(jpeg|png|webp|heic|heif)$/.test(mime);
  if (d.folder === "products" && /\.stl$/i.test(String(d.name || ""))) {   // a product's 3D model for the website viewer
    if (!(size > 0) || size > 15 * 1048576) return { ok: false, error: "size", message: "That 3D model is too big. The limit is 15 MB." };
    return { ok: true, mime: "model/stl", size: size, name: safeName(d.name) };
  }
  if (!isVideo && !isImage) return { ok: false, error: "type", message: "Pick a photo (JPG, PNG, WebP, HEIC) or a video (MP4, MOV, WebM)." };
  const maxMb = isVideo ? 300 : 25;
  if (!(size > 0) || size > maxMb * 1048576) return { ok: false, error: "size", message: "That file is too big. The limit is " + maxMb + " MB for " + (isVideo ? "videos" : "photos") + "." };
  return { ok: true, mime: mime, size: size, name: safeName(d.name || (isVideo ? "video.mp4" : "photo.jpg")) };
}
function adminStartUpload_(d) {
  const c = checkUpload(d);
  if (!c.ok) return c;
  if (driveFull_()) return { ok: false, error: "drive", message: "Google Drive is almost full. Free up some space first." };
  const folder = d.folder === "orders" ? orderPhotoFolder_() : d.folder === "products" ? productFolder_() : galleryFolder_();
  const stampName = Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM-dd HHmm") + " " + c.name;
  const res = UrlFetchApp.fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id", {
    method: "post", contentType: "application/json; charset=UTF-8", muteHttpExceptions: true,
    headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken(), "X-Upload-Content-Type": c.mime, "X-Upload-Content-Length": String(c.size) },
    payload: JSON.stringify({ name: stampName, mimeType: c.mime, parents: [folder.getId()] }),
  });
  const h = res.getHeaders(), url = h.Location || h.location;
  if (res.getResponseCode() !== 200 || !url) { console.error(res.getContentText()); return { ok: false, error: "upload", message: "Couldn't start the upload. Try again." }; }
  return { ok: true, uploadUrl: url, chunk: 4 * 1024 * 1024 };   // the app sends the file straight to Drive in 4 MB pieces
}
function adminAddMedia_(ss, d, who) {
  const type = GALLERY_TYPES.indexOf(String(d.type)) >= 0 ? String(d.type) : "print";
  const title = clean(d.title, 100);
  if (!title) return { ok: false, error: "title", message: "Add a title." };
  let file;
  try { file = DriveApp.getFileById(String(d.fileId || "")); } catch (e) { return { ok: false, error: "file", message: "The upload didn't finish. Try again." }; }
  const folderId = galleryFolder_().getId(), parents = file.getParents();
  let inFolder = false;
  while (parents.hasNext()) if (parents.next().getId() === folderId) inFolder = true;
  if (!inFolder) return { ok: false, error: "file", message: "That file isn't in the gallery folder." };
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);   // so the website can show it
  const kind = /^video\//.test(file.getMimeType()) ? "video" : "image";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || "")) ? String(d.date) : Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM-dd");
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.media), id = shortId_("M");
  sh.appendRow([id, date, type, cell(title), cell(clean(d.caption, 2000)), file.getId(), kind, d.website ? "Yes" : "No", "", "", who.email, stamp_()]);
  sh.getRange(sh.getLastRow(), 2).setNumberFormat("dd MMM yyyy");
  CacheService.getScriptCache().remove("gallery");
  return { ok: true, id: id };
}
function adminUpdateMedia_(ss, d) {
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.media), row = d.id ? findRow_(sh, 1, d.id) : 0;
  if (!row) return { ok: false, error: "notfound", message: "That post wasn't found." };
  if (d.title != null && clean(d.title, 100)) sh.getRange(row, 4).setValue(cell(clean(d.title, 100)));
  if (d.caption != null) sh.getRange(row, 5).setValue(cell(clean(d.caption, 2000)));
  if (d.type != null && GALLERY_TYPES.indexOf(String(d.type)) >= 0) sh.getRange(row, 3).setValue(String(d.type));
  if (d.website != null) sh.getRange(row, 8).setValue(d.website ? "Yes" : "No");
  if (d.pinned != null) sh.getRange(row, 13).setValue(d.pinned ? "Yes" : "");
  if (d.instagram != null) sh.getRange(row, 9).setValue(d.instagram ? stamp_() : "");
  if (d.linkedin != null) sh.getRange(row, 10).setValue(d.linkedin ? stamp_() : "");
  CacheService.getScriptCache().remove("gallery");
  return { ok: true };
}
function adminDeleteMedia_(ss, d) {
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.media), row = d.id ? findRow_(sh, 1, d.id) : 0;
  if (!row) return { ok: false, error: "notfound", message: "That post wasn't found." };
  const fileId = String(sh.getRange(row, 6).getValue() || "");
  // a website file (site:…) stays in the website; only Drive files go to the trash
  if (fileId && fileId.indexOf("site:") !== 0) { try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) { /* already gone */ } }
  sh.deleteRow(row);
  CacheService.getScriptCache().remove("gallery");
  return { ok: true };
}
// public: what the website's Gallery page shows (cached for 5 minutes)
function gallery_() {
  const cache = CacheService.getScriptCache(), hit = cache.get("gallery");
  if (hit) return JSON.parse(hit);
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.media);
  if (sh) seedLogoReel_(ss);
  const items = !sh ? [] : rows_(ss, ADMIN_TAB_TITLES.media, ADMIN_TABS.media.length, 300).map(mediaOut_).filter((m) => m.website && m.fileId).sort(byPinned).slice(0, 120)
    .map((m) => galleryItem(m));
  // managed: every post (the logo reel included) is in the app now, so the website shows only these
  const out = { ok: true, items: items, managed: true };
  try { cache.put("gallery", JSON.stringify(out), 300); } catch (e) { /* too big to cache */ }
  return out;
}
// pure: pinned posts first, then newest first
function byPinned(a, b) { return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || String(b.date).localeCompare(String(a.date)); }
// pure: the shape the website's gallery code expects
function galleryItem(m) {
  const item = { id: m.id, type: m.type, title: m.title, titleEn: m.title, caption: m.caption, captionEn: m.caption, date: m.date, pinned: !!m.pinned };
  const site = String(m.fileId).indexOf("site:") === 0;
  if (m.kind === "video") { if (site) item.video = m.url; else { item.drive = m.fileId; item.poster = m.thumb; } }
  else { item.image = m.url; item.poster = m.thumb; }
  return item;
}

/* ------------------------- Track order ------------------------- */
// Which step of the tracker a Status is on (works with the dropdown values and similar words)
// pure: a tracking link for the couriers we use
function courierLink(courier, number) {
  const c = String(courier || "").toLowerCase(), n = encodeURIComponent(String(number || "").trim());
  if (!n) return "";
  if (/delhivery/.test(c)) return "https://www.delhivery.com/track-v2/package/" + n;
  if (/dtdc/.test(c)) return "https://www.dtdc.in/trace.asp?strCnno=" + n;
  if (/blue ?dart/.test(c)) return "https://www.bluedart.com/web/guest/trackdartresult?trackFor=0&trackNo=" + n;
  if (/india ?post|speed ?post/.test(c)) return "https://www.indiapost.gov.in/_layouts/15/dop.portal.tracking/trackconsignment.aspx";
  if (/xpress ?bees/.test(c)) return "https://www.xpressbees.com/shipment/tracking?awbNo=" + n;
  if (/ekart/.test(c)) return "https://ekartlogistics.com/shipmenttrack/" + n;
  if (/shiprocket/.test(c)) return "https://shiprocket.co/tracking/" + n;
  if (/professional/.test(c)) return "https://www.tpcindia.com/Tracking2014.aspx?id=" + n;
  return "https://www.google.com/search?q=" + encodeURIComponent(courier + " tracking " + number);
}
function orderStage(status) {
  const t = String(status || "").toLowerCase();
  if (/cancel|refund/.test(t)) return { stage: -1, state: "cancelled" };   // Refunded: stopped, the page still shows "Status: Refunded"
  if (/hold|paused|waiting/.test(t)) return { stage: -1, state: "hold" };
  if (/deliver|picked up|collected|complete|done/.test(t)) return { stage: 6, state: "delivered" };
  if (/ship|dispatch|courier|out for/.test(t)) return { stage: 5, state: "active" };
  if (/ready|quality|packed|packing/.test(t)) return { stage: 4, state: "active" };
  if (/print|production|making/.test(t)) return { stage: 3, state: "active" };
  if (/3d|model/.test(t)) return { stage: 2, state: "active" };
  if (/confirm|paid|advance|accepted/.test(t)) return { stage: 1, state: "active" };
  return { stage: 0, state: /quote sent|quoted/.test(t) ? "quoted" : "active" };
}

function checkTrack(b) {
  const f = (b && b.fields) || {}, ref = String(f.ref || "").trim().toUpperCase(), phone = digits(f.phone);
  if (b.website) return { ok: false, silent: true };
  if (!/^[QCJN]-\d{4}-[A-Z0-9]{3}$/.test(ref)) return { ok: false, error: "ref", message: "That reference doesn't look right. It looks like Q-2411-ABC." };
  if (!/^Q/.test(ref)) return { ok: false, error: "not-order", message: "This reference is for a message or application, not an order. Order references start with Q." };
  if (!validPhone(phone)) return { ok: false, error: "phone", message: "Please add the mobile number you used for this order." };
  return { ok: true, ref: ref, phone: phone.slice(-10) };
}

function track_(b) {
  const c = checkTrack(b);
  if (c.silent) return { ok: false, error: "notfound", message: "We couldn't find an order with these details." };
  if (!c.ok) return c;
  const cache = CacheService.getScriptCache();
  const failKey = "tf" + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, c.phone)).slice(0, 20);
  const fails = Number(cache.get(failKey) || 0);
  if (fails >= 8) return { ok: false, error: "slow-down", message: "Too many tries. Please wait an hour, or WhatsApp us your reference." };
  const minuteKey = "t" + Math.floor(Date.now() / 60000), perMin = Number(cache.get(minuteKey) || 0);
  if (perMin >= 40) return { ok: false, error: "busy", message: "Lots of people are tracking right now. Please try again in a minute." };
  cache.put(minuteKey, String(perMin + 1), 120);

  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  ensureHeaders_(ss);
  const sh = ss.getSheetByName(TAB_TITLES.quote), last = sh.getLastRow();
  const rows = last > 1 ? sh.getRange(2, 1, last - 1, TABS.quote.length).getValues() : [];
  const row = rows.find((r) => String(r[1]).trim().toUpperCase() === c.ref && digits(r[4]).slice(-10) === c.phone);
  if (!row) {
    cache.put(failKey, String(fails + 1), 3600);
    return { ok: false, error: "notfound", message: "We couldn't find an order with this reference and phone number. Check both, or WhatsApp us." };
  }
  const fmt = (v) => v instanceof Date ? Utilities.formatDate(v, "Asia/Kolkata", "EEE d MMM yyyy") : String(v == null ? "" : v).trim();
  const st = orderStage(row[2]);
  return {
    ok: true, ref: c.ref, firstName: String(row[3]).trim().split(/\s+/)[0] || "",
    status: String(row[2] || "New"), stage: st.stage, state: st.state,
    received: fmt(row[0]),
    // Sheets turns "30%" into 0.3, so show it as a percentage again
    item: { material: fmt(row[5]), infill: typeof row[6] === "number" ? Math.round(row[6] * (row[6] <= 1 ? 100 : 1)) + "%" : fmt(row[6]), colour: fmt(row[7]), quantity: fmt(row[8]), weight: fmt(row[9]), size: fmt(row[10]) },
    estimate: fmt(row[11]),
    update: fmt(row[15]), courier: fmt(row[16]), tracking: fmt(row[17]), expected: fmt(row[18]),
    photos: photoIds(row[19]).map((id) => ({ thumb: "https://drive.google.com/thumbnail?id=" + id + "&sz=w600", full: "https://lh3.googleusercontent.com/d/" + id + "=w1600" })),
    times: statusTimes(row[31]), courierUrl: courierLink(fmt(row[16]), fmt(row[17])), waUpdates: String(row[32] || "") === "Yes",
    invoice: hasInvoice_(ss, c.ref, row),
    shop: shopTrack(row),
    reviewUrl: st.stage === 6 ? reviewUrl_(c.ref, reviewKey_(c.ref, row[4])) : "",
  };
}

// "Send me updates on WhatsApp" from the Track page: needs the same reference + phone as tracking. The app shows it on the order.
function waUpdates_(b) {
  const c = checkTrack(b);
  if (!c.ok) return { ok: false, error: "notfound", message: "We couldn't find that order." };
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  ensureHeaders_(ss);
  const sh = ss.getSheetByName(TAB_TITLES.quote), last = sh.getLastRow();
  const refs = last > 1 ? sh.getRange(2, 1, last - 1, 5).getValues() : [];
  const i = refs.findIndex((r) => String(r[1]).trim().toUpperCase() === c.ref && digits(r[4]).slice(-10) === c.phone);
  if (i < 0) return { ok: false, error: "notfound", message: "We couldn't find that order." };
  const on = b.on === true || b.on === "true";
  sh.getRange(i + 2, 33).setValue(on ? "Yes" : "");
  return { ok: true, on: on };
}

// pure: "2 × Moon lamp (was ₹1099) @ ₹899" lines back into items, like the app's DocItem.fromStored
function docItems(lines) {
  return String(lines || "").split("\n").map((l) => {
    const m = l.match(/^\s*([\d.]+)\s*×\s*(.*?)\s*@\s*₹\s*([\d.]+)\s*$/);
    if (!m) return null;
    const w = m[2].match(/^(.*?)\s*\(was\s*₹\s*([\d.]+)\)\s*$/);
    return { name: w ? w[1] : m[2], qty: Number(m[1]), rate: Number(m[3]), was: w ? Number(w[2]) : 0 };
  }).filter(Boolean);
}
// pure: a paid website order as invoice lines (shipping, packaging and gift wrap are lines too; the coupon is the discount)
function shopInvoiceLines(items, amounts) {
  const out = (items || []).map((l) => {
    const qty = Number(l.qty) || 1, rate = Math.round((Number(l.total) || 0) / qty * 100) / 100, mrp = Number(l.mrp) || 0;
    const name = [l.title, l.option, l.colour].filter(Boolean).join(" · ").slice(0, 70);
    return { name: mrp > rate ? name + " (was ₹" + mrp + ")" : name, qty: qty, rate: rate };
  });
  const a = amounts || {};
  if (a.shipping) out.push({ name: "Shipping", qty: 1, rate: Number(a.shipping) });
  if (a.packaging) out.push({ name: "Packaging", qty: 1, rate: Number(a.packaging) });
  if (a.giftWrap) out.push({ name: "Gift wrap", qty: 1, rate: Number(a.giftWrap) });
  return { items: out, discount: a.coupon && a.coupon.off ? Number(a.coupon.off) : 0 };
}
// can the Track page offer "Download invoice"? an invoice from the app, or a paid website order (issued on first download when GST is off)
function hasInvoice_(ss, ref, row) {
  try {
    if (rows_(ss, ADMIN_TAB_TITLES.documents, ADMIN_TABS.documents.length, 2000).some((d) => String(d.v[3]).trim().toUpperCase() === ref && String(d.v[1]) === "Invoice")) return true;
    const shop = shopTrack(row);
    return !!(shop && shop.payment === "paid" && !(opsSettings_().gstPct > 0));
  } catch (e) { return false; }
}
function invoice_(b) {
  const t = checkTrack(b);
  if (!t.ok) return { ok: false, error: "notfound", message: "We couldn't find that order." };
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  ensureHeaders_(ss);
  const sh = ss.getSheetByName(TAB_TITLES.quote), last = sh.getLastRow();
  const rows = last > 1 ? sh.getRange(2, 1, last - 1, TABS.quote.length).getValues() : [];
  const row = rows.find((r) => String(r[1]).trim().toUpperCase() === t.ref && digits(r[4]).slice(-10) === t.phone);
  if (!row) return { ok: false, error: "notfound", message: "We couldn't find that order." };
  const settings = opsSettings_();
  let doc = rows_(ss, ADMIN_TAB_TITLES.documents, ADMIN_TABS.documents.length, 2000).map(documentOut_).filter((d) => d.ref === t.ref && d.type === "Invoice")[0];
  const shop = shopTrack(row);
  if (!doc && shop && shop.payment === "paid" && !(settings.gstPct > 0)) {
    // a paid website order with no invoice yet: issue one now (same numbering as the app). With GST on, the team issues it from the app.
    let items = null; try { items = JSON.parse(String(row[24] || "")); } catch (e) { items = null; }
    const inv = shopInvoiceLines(items, shop.amounts);
    const issued = adminIssueDocument_(ss, { type: "Invoice", ref: t.ref, customer: String(row[3] || "Customer"), phone: t.phone, items: inv.items, discount: inv.discount }, { email: "website" });
    if (!issued.ok) return issued;
    doc = rows_(ss, ADMIN_TAB_TITLES.documents, ADMIN_TABS.documents.length, 50).map(documentOut_).filter((d) => d.number === issued.number)[0];
  }
  if (!doc) return { ok: false, error: "none", message: "Your invoice isn't ready yet. We'll share it with you once the order is confirmed." };
  const paid = rows_(ss, ADMIN_TAB_TITLES.payments, ADMIN_TABS.payments.length, 3000).map(paymentOut_).filter((p) => p.ref === t.ref).reduce((n, p) => n + p.amount, 0) || (shop ? shop.paid : 0);
  const bz = settings.business || {};
  return { ok: true, doc: { type: doc.type, number: doc.number, date: doc.date, customer: doc.customer, phone: doc.phone, ref: doc.ref, items: docItems(doc.items),
    subtotal: doc.subtotal, discount: doc.discount, gst: doc.gst, total: doc.total, customerGstin: doc.customerGstin, paid: paid },
    settings: { gstPct: settings.gstPct || 0, quoteValidDays: settings.quoteValidDays || 7,
      business: { name: bz.name, phone: bz.phone, email: bz.email, address: bz.address, gstin: bz.gstin, udyam: bz.udyam } } };
}

// pure: tidy a return / replacement request from the Track page
const RETURN_TYPES = ["Replacement", "Return & refund", "Repair"], RETURN_REASONS = ["Arrived damaged", "Wrong item or colour", "Doesn't fit", "Not as expected", "Something else"];
function checkReturn(b) {
  if (String(b.website || "").trim()) return { ok: false, silent: true };
  const type = String(b.type || ""), reason = String(b.reason || "");
  if (RETURN_TYPES.indexOf(type) < 0) return { ok: false, error: "type", message: "Choose replacement, return or repair." };
  if (RETURN_REASONS.indexOf(reason) < 0) return { ok: false, error: "reason", message: "Choose what went wrong." };
  const details = clean(b.details, 800);
  if (reason === "Something else" && details.length < 5) return { ok: false, error: "details", message: "Tell us a little about what went wrong." };
  const items = (Array.isArray(b.items) ? b.items : []).map((x) => clean(x, 80)).filter(Boolean).slice(0, 20);
  const photos = (Array.isArray(b.photos) ? b.photos : []).map(String).filter((x) => /^[A-Za-z0-9_-]{20,80}$/.test(x)).slice(0, 4);
  return { ok: true, type: type, reason: reason, details: details, items: items, photos: photos };
}
function returnRequest_(b) {
  const t = checkTrack(b);
  if (!t.ok) return { ok: false, error: "notfound", message: "We couldn't find that order." };
  const c = checkReturn(b);
  if (c.silent) return { ok: true };
  if (!c.ok) return c;
  const cache = CacheService.getScriptCache(), key = "rr" + t.phone, n = Number(cache.get(key) || 0);
  if (n >= 3) return { ok: false, error: "slow-down", message: "We already have your request. We'll WhatsApp you soon." };
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  ensureHeaders_(ss);
  const sh = ss.getSheetByName(TAB_TITLES.quote), last = sh.getLastRow();
  const rows = last > 1 ? sh.getRange(2, 1, last - 1, 21).getValues() : [];
  const i = rows.findIndex((r) => String(r[1]).trim().toUpperCase() === t.ref && digits(r[4]).slice(-10) === t.phone);
  if (i < 0) return { ok: false, error: "notfound", message: "We couldn't find that order." };
  cache.put(key, String(n + 1), 3600);
  const name = String(rows[i][3] || "").trim();
  const message = "🔁 " + c.type + " request for order " + t.ref + "\nReason: " + c.reason +
    (c.items.length ? "\nItems: " + c.items.join(", ") : "") + (c.details ? "\nDetails: " + c.details : "") +
    (c.photos.length ? "\nPhotos:\n" + c.photos.map(photoUrl).join("\n") : "");
  const ref = makeRef("C"), when = Utilities.formatDate(new Date(), "Asia/Kolkata", "dd MMM yyyy, HH:mm");
  ss.getSheetByName(TAB_TITLES.contact).appendRow([when, ref, "New", cell(name), cell(t.phone), c.type, cell(message), "Track page · " + t.ref]);
  // a line on the order too, so whoever opens it sees the request
  const note = String(rows[i][20] || "");
  sh.getRange(i + 2, 21).setValue(cell((note ? note + "\n" : "") + when + ": customer asked for " + c.type.toLowerCase() + " (" + c.reason + "), see " + ref));
  notify_({ form: "contact", source: "Track page", fields: { name: name, phone: t.phone, service: c.type + " request", message: message } }, ref, { links: [], files: [], skipped: 0 });
  return { ok: true, ref: ref };
}

/* ------------------------- The Proto Post (newsletter) ------------------------- */
function subscribersSheet_() {
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  ensureHeaders_(ss);
  return ss.getSheetByName(TAB_TITLES.newsletter);
}

// where links in the emails should point: the page the visitor signed up on (test site or live), otherwise the live site
function siteBase_(b) {
  const base = String(b.base || "");
  return /^https:\/\/(makemeproto\.(com|in)|(amkrys|makemeproto)\.github\.io)\//.test(base) ? base : SETTINGS.siteUrl.replace(/\/?$/, "/");
}

function subscribe_(b) {
  const f = b.fields || {}, email = String(f.email).trim(), lower = email.toLowerCase();
  const sh = subscribersSheet_(), last = sh.getLastRow();
  const when = Utilities.formatDate(new Date(), "Asia/Kolkata", "dd MMM yyyy, HH:mm");
  if (last > 1) {
    const rows = sh.getRange(2, 1, last - 1, TABS.newsletter.length).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][3]).toLowerCase().trim() !== lower) continue;
      if (/^Subscribed/.test(String(rows[i][2]))) return { ok: true, ref: rows[i][1], already: true };
      sh.getRange(i + 2, 3).setValue("Subscribed again · " + when);          // they had unsubscribed and came back
      if (SETTINGS.sendWelcome) welcome_(b, email, clean(f.name, 60), rows[i][8]);
      return { ok: true, ref: rows[i][1], again: true };
    }
  }
  const ref = makeRef(PREFIX.newsletter), key = Utilities.getUuid().replace(/-/g, "");
  sh.appendRow([when, ref, "Subscribed", cell(email), cell(clean(f.name, 60)), cell(clean(f.topics, 200)), cell(clean(f.language, 20)), cell(clean(b.source, 80)), key]);
  if (SETTINGS.sendWelcome) welcome_(b, email, clean(f.name, 60), key);
  if (SETTINGS.notifyOnSubscribe && SETTINGS.notifyEmail) {
    try { MailApp.sendEmail(SETTINGS.notifyEmail, "💌 New subscriber · " + email, email + (f.name ? " (" + clean(f.name, 60) + ")" : "") + "\nInterests: " + (clean(f.topics, 200) || "none")); } catch (e) { logProblem_("Subscriber alert failed", e); }
  }
  return { ok: true, ref: ref };
}

function unsubscribe_(b) {
  const key = String(b.fields.key), sh = subscribersSheet_(), last = sh.getLastRow();
  if (last > 1) {
    const keys = sh.getRange(2, 9, last - 1, 1).getValues();
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i][0]) !== key) continue;
      sh.getRange(i + 2, 3).setValue("Unsubscribed · " + Utilities.formatDate(new Date(), "Asia/Kolkata", "dd MMM yyyy, HH:mm"));
      return { ok: true };
    }
  }
  return { ok: false, error: "key", message: "We couldn't find this subscription. Please email us and we'll remove you." };
}

function welcome_(b, email, name, key) {
  try {
    const base = siteBase_(b), mail = buildWelcome(name, base, base + "media.html?unsubscribe=" + key);
    MailApp.sendEmail({ to: email, subject: mail.subject, body: mail.text, htmlBody: mail.html });
  } catch (e) { logProblem_("Welcome email failed for " + email, e); }
}

function buildWelcome(name, base, unsubUrl) {
  const esc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const hi = name ? "Hi " + esc(name) + "," : "Hi there,";
  const perks = [["🖨️", "New prints", "and the stories behind them"], ["🎥", "New reels and vlogs", "before anyone else"], ["💡", "One practical tip", "on 3D printing or design"], ["🎁", "Early offers", "just for subscribers"]];
  const btn = (href, text, bg, fg) => `<a href="${href}" style="display:inline-block;margin:0 8px 8px 0;padding:13px 20px;border-radius:999px;background:${bg};color:${fg};font:700 14px/1 Arial,sans-serif;text-decoration:none">${text}</a>`;
  const social = socialRow_(base);
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:0;background:#F6F1E7">
<div style="display:none;max-height:0;overflow:hidden">One email a month from our 3D printing workshop in Ahmedabad.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F1E7"><tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
    <tr><td style="padding:0 6px 14px;font:800 22px/1 Arial,sans-serif;color:#141414">make<span style="color:#FF5A1F">me</span>proto</td></tr>
    <tr><td style="background:#ffffff;border-radius:20px;border:1px solid #E8E0CF;overflow:hidden">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr><td style="height:6px;background:#FF5A1F;font-size:0;line-height:0">&nbsp;</td></tr>
        <tr><td style="padding:28px 28px 8px">
          <div style="display:inline-block;padding:6px 11px;border-radius:999px;background:#FF5A1F1A;color:#FF5A1F;font:700 12px/1 Arial,sans-serif">💌 The Proto Post</div>
          <div style="font:800 28px/1.2 Arial,sans-serif;color:#141414;margin-top:14px">Welcome to the workshop!</div>
          <p style="font:16px/1.6 Arial,sans-serif;color:#3a3a38;margin:14px 0 0">${hi}<br>Thanks for subscribing. We're two friends with a 3D printer in Ahmedabad, and once a month we'll send you what we've been making.</p>
        </td></tr>
        <tr><td style="padding:12px 28px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          ${perks.map(([e, t, d]) => `<tr><td style="width:44px;padding:8px 0;vertical-align:top"><div style="width:36px;height:36px;border-radius:10px;background:#FBF3E6;text-align:center;font:18px/36px Arial,sans-serif">${e}</div></td>
            <td style="padding:8px 0 8px 10px;font:15px/1.45 Arial,sans-serif;color:#1a1a1a"><b>${t}</b> <span style="color:#6d6a63">${d}</span></td></tr>`).join("")}
        </table></td></tr>
        <tr><td style="padding:22px 28px 8px">${btn(base + "media.html", "🎬 Watch our latest reels", "#141414", "#ffffff")}${btn(base + "pricing.html", "⚡ Get an instant price", "#FF5A1F", "#ffffff")}</td></tr>
        <tr><td style="padding:4px 28px 26px;font:14px/1.6 Arial,sans-serif;color:#6d6a63">Got something you want printed? Just reply to this email.<br>Krishna &amp; Deepak, MakeMeProto</td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:22px 6px 4px">${social}</td></tr>
    <tr><td style="padding:10px 6px 16px;font:12px/1.6 Arial,sans-serif;color:#a39d90">MakeMeProto · 3D design and printing · Ahmedabad, Gujarat<br>You're receiving this because you subscribed to The Proto Post on makemeproto.com.<br>
      <a href="${esc(unsubUrl)}" style="color:#a39d90">Unsubscribe in one click</a> · <a href="${base}privacy.html#newsletter" style="color:#a39d90">Privacy Policy</a></td></tr>
  </table>
</td></tr></table></body></html>`;
  const text = `${name ? "Hi " + name : "Hi there"},\n\nWelcome to The Proto Post! Thanks for subscribing. Once a month we'll send you new prints, new reels and vlogs, one practical 3D tip and early offers.\n\nWatch our latest reels: ${base}media.html\nGet an instant price: ${base}pricing.html\n\nBal & Deepak, MakeMeProto\n\nFollow us:\nLinkedIn: ${SOCIAL.linkedin}\nInstagram: ${SOCIAL.instagram}\nEmail: ${SOCIAL.email}\n\nUnsubscribe in one click: ${unsubUrl}`;
  return { subject: "Welcome to The Proto Post 💌", html, text };
}

/* The same LinkedIn, Instagram and email links as the website footer, for every email a customer receives */
const SOCIAL = { linkedin: "https://www.linkedin.com/company/makemeproto", instagram: "https://instagram.com/makemeproto", email: "contact@makemeproto.com" };
function socialRow_(base) {
  const icon = (href, img, alt) => `<a href="${href}" style="display:inline-block;margin-right:10px;text-decoration:none"><img src="${base}assets/email/${img}.png" width="32" height="32" alt="${alt}" style="display:block;border:0;border-radius:50%"></a>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0"><tr>
    <td style="padding-right:6px">${icon(SOCIAL.linkedin, "linkedin", "LinkedIn")}</td>
    <td style="padding-right:6px">${icon(SOCIAL.instagram, "instagram", "Instagram")}</td>
    <td style="padding-right:12px">${icon("mailto:" + SOCIAL.email, "email", "Email")}</td>
    <td style="font:13px/1.4 Arial,sans-serif;color:#6d6a63">Follow along: <a href="${SOCIAL.instagram}" style="color:#141414;font-weight:700;text-decoration:none">@makemeproto</a></td>
  </tr></table>`;
}

/* Run from the editor: logs every active subscriber's email, comma-separated, ready to paste into BCC or a mailing tool */
function exportSubscribers() {
  const sh = subscribersSheet_(), last = sh.getLastRow();
  const emails = last > 1 ? sh.getRange(2, 1, last - 1, TABS.newsletter.length).getValues().filter((r) => /^Subscribed/.test(String(r[2]))).map((r) => r[3]) : [];
  Logger.log(emails.length + " active subscribers:\n" + emails.join(", "));
}

/* ------------------------- Daily clean-up ------------------------- */
function cleanup() {
  const id = PropertiesService.getScriptProperties().getProperty("FOLDER_ID");
  if (!id) return;
  cleanIncoming_();
  const root = DriveApp.getFolderById(id);
  [["Quotes", SETTINGS.keepDays.quote], ["Careers", SETTINGS.keepDays.careers]].forEach(([name, days]) => {
    const it = root.getFoldersByName(name);
    if (!it.hasNext()) return;
    const cutoff = Date.now() - days * 86400000;
    const months = it.next().getFolders();
    while (months.hasNext()) {
      const files = months.next().getFiles();
      while (files.hasNext()) { const f = files.next(); if (f.getDateCreated().getTime() < cutoff && !f.isStarred()) f.setTrashed(true); }
    }
  });
  try { backupSheet_(); } catch (e) { logProblem_("Daily backup failed", e); }
  if (driveFull_()) alertOnce_("Drive almost full", "Your Google Drive is over " + SETTINGS.stopUploadsAtPct + "% full, so website uploads are paused. Star files you want to keep, delete old ones, or empty the trash.");
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

if (typeof module !== "undefined") module.exports = { checkNewOrder, photoIds, checkSupply, checkLog, serviceDue, checkGoogleToken, checkExpense, checkSpool, checkSettings, mergeSettings, checkPayment, checkDocument, checkTask, checkJob, checkUpload, orderMoney, buildReminders, galleryItem, DEFAULT_OPS_SETTINGS, orderStage, checkTrack, buildEmail, buildWelcome, validEmail, checkEntry, looksLike, validPhone, cell, safeName, makeRef, SETTINGS };

/* =========================================================================================
   Shop: products managed in the app, shown on the website's Shop page.
   Ordering goes through the normal order form (a "quote" row), then WhatsApp.
   ========================================================================================= */
const SHOP_CATEGORIES = ["Home decor", "Lamps", "Gifts", "Desk & office", "Keychains", "Planters", "Toys & games", "Tools & parts"];
function productFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty("PRODUCT_FOLDER_ID");
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* deleted: make a new one */ } }
  const f = child_(DriveApp.getFolderById(props.getProperty("FOLDER_ID")), "Shop photos");
  props.setProperty("PRODUCT_FOLDER_ID", f.getId());
  return f;
}
// pure: "Name #HEX @n" per line ↔ [{name, hex, photo}]; photo = which product photo (1-10) shows this colour, 0 = none
function parseColours(v) {
  return String(v || "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^(.*?)\s*(#[0-9A-Fa-f]{6})?\s*(?:@(\d{1,2}))?$/);
    const n = m[3] ? Number(m[3]) : 0;
    return { name: clean(m[1], 30), hex: m[2] ? m[2].toUpperCase() : "", photo: n >= 1 && n <= 10 ? n : 0 };
  }).filter((c) => c.name).slice(0, 24);
}
function colourLine(c) { return (c.name + " " + (c.hex || "")).trim() + (c.photo ? " @" + c.photo : ""); }
// pure: "Label: value" per line ↔ [{k, v}], the product's specifications table
function parseSpecs(v) {
  return String(v || "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const i = l.indexOf(":");
    return i > 0 ? { k: clean(l.slice(0, i), 40), v: clean(l.slice(i + 1), 160) } : null;
  }).filter((x) => x && x.k && x.v).slice(0, 20);
}
// pure: "Name +₹" per line ↔ [{name, add}]  e.g. "Large (12 cm) +150"
function parseOptions(v) {
  return String(v || "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^(.*?)\s*(?:\+\s*₹?\s*(\d+(?:\.\d+)?))?$/);
    return { name: clean(m[1], 40), add: m[2] ? Number(m[2]) : 0 };
  }).filter((o) => o.name).slice(0, 12);
}
function slugify(t) { return String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "product"; }
function productOut_(r) {
  const v = r.v, photos = photoIds(v[9]), num = (x) => Number(x) || 0;
  return { id: txt_(v[0]), title: txt_(v[1]), slug: slugify(txt_(v[1])), category: txt_(v[2]), description: txt_(v[3]), price: num(v[4]), was: num(v[5]),
    materials: String(v[6] || "").split(",").map((x) => x.trim()).filter(Boolean), colours: parseColours(v[7]), options: parseOptions(v[8]),
    photos: photos, images: photos.map((p) => "https://lh3.googleusercontent.com/d/" + p + "=w1400"), thumbs: photos.map((p) => "https://lh3.googleusercontent.com/d/" + p + "=w600"),
    featured: txt_(v[10]) === "Yes", website: txt_(v[11]) !== "No", position: num(v[12]), size: txt_(v[13]), grams: num(v[14]), hours: num(v[15]),
    ships: txt_(v[16]), personalise: txt_(v[17]), tags: String(v[18] || "").split(",").map((x) => x.trim()).filter(Boolean), orders: num(v[19]),
    addedBy: txt_(v[20]), added: day_(v[21]) || txt_(v[21]), updated: txt_(v[22]), specs: parseSpecs(v[23]), photoUpload: txt_(v[24]) === "Yes",
    stock: v[25] === "" || v[25] == null ? null : Math.max(0, Math.round(Number(v[25]) || 0)), model: /^[\w-]{20,}$/.test(txt_(v[26])) ? txt_(v[26]) : "" };
}
// pure: featured first, then by position, then newest
function productOrder(a, b) {
  return (b.featured - a.featured) || (a.position - b.position) || String(b.id).localeCompare(String(a.id));
}
// pure: what the website may see (no who-added, no hidden products)
function publicProducts(list) {
  return list.filter((p) => p.website && p.title && p.price > 0).sort(productOrder).map((p) => ({
    id: p.id, slug: p.slug, page: p.page || p.slug, title: p.title, category: p.category, description: p.description, price: p.price, was: p.was > p.price ? p.was : 0,
    materials: p.materials, colours: p.colours, options: p.options, images: p.images, thumbs: p.thumbs, featured: p.featured, size: p.size,
    grams: p.grams, hours: p.hours, ships: p.ships, personalise: p.personalise, tags: p.tags, orders: p.orders, added: p.added,
    specs: p.specs || [], photoUpload: !!p.photoUpload, stock: p.stock == null ? null : p.stock, week: weekOrders_(p.id), model: !!p.model }));
}
// pure: each product's own web page name (shop/<page>.html): its slug, or slug-<last 4 of id> when an earlier product has the same slug
function pageNames(list) {
  const seen = {};
  return list.map((p) => { const base = p.slug || "product"; const page = seen[base] ? base + "-" + String(p.id || "").slice(-4).toLowerCase() : base; seen[base] = 1; return Object.assign({}, p, { page: page }); });
}
function products_() {
  const cache = CacheService.getScriptCache(), hit = cache.get("products");
  if (hit) { const h = JSON.parse(hit); h.promo = Object.assign({}, h.promo, { paused: pausedNow(shopSettings_().paused, new Date()) }); return applyDeal(h, shopSettings_().deal, new Date()); }
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  const set = shopSettings_();
  const hiddenCats = (set.categories || []).filter((x) => x.hidden).map((x) => x.name);
  const out = { ok: true, categories: (set.categories || []).filter((x) => !x.hidden).map((x) => x.name),
    products: applySale(publicProducts(pageNames(rows_(ss, ADMIN_TAB_TITLES.products, ADMIN_TABS.products.length, 1000).map(productOut_))).filter((p) => hiddenCats.indexOf(p.category) < 0), set.salePct),
    promo: publicPromo(set) };
  try { out.site = publicSite(siteSettings_(), siteWorkMedia_(ss), new Date()); } catch (e) { console.error("site", e); }
  try { out.offers = publicOffers(rows_(ss, ADMIN_TAB_TITLES.coupons, ADMIN_TABS.coupons.length, 500).map((r) => couponOut(r.v)), new Date()); } catch (e) { console.error("offers", e); }
  try { cache.put("products", JSON.stringify(out), 300); } catch (e) { /* too big to cache */ }
  return applyDeal(out, set.deal, new Date());
}
// pure: tidy what the app sends
function checkProduct(d) {
  const num = (x, max) => { const n = Number(x); return isFinite(n) && n > 0 ? Math.min(max, Math.round(n * 100) / 100) : 0; };
  const title = clean(d.title, 80), price = num(d.price, 1000000);
  if (!title) return { ok: false, error: "title", message: "Add a product name." };
  if (!(price > 0)) return { ok: false, error: "price", message: "Add a price." };
  const list = (a, max, n) => (Array.isArray(a) ? a : String(a || "").split(",")).map((x) => clean(x, n)).filter(Boolean).slice(0, max);
  const colours = (Array.isArray(d.colours) ? d.colours : []).map((c) => { const n = Math.round(Number(c && c.photo) || 0);
    return { name: clean(c && c.name, 30), hex: /^#[0-9A-F]{6}$/i.test(String(c && c.hex || "")) ? String(c.hex).toUpperCase() : "", photo: n >= 1 && n <= 10 ? n : 0 }; }).filter((c) => c.name).slice(0, 24);
  const specs = (Array.isArray(d.specs) ? d.specs : []).map((x) => ({ k: clean(x && x.k, 40).replace(/:/g, ""), v: clean(x && x.v, 160).replace(/\n/g, " ") })).filter((x) => x.k && x.v).slice(0, 20);
  const options = (Array.isArray(d.options) ? d.options : []).map((o) => ({ name: clean(o && o.name, 40), add: num(o && o.add, 100000) })).filter((o) => o.name).slice(0, 12);
  const photos = (Array.isArray(d.photos) ? d.photos : []).map((x) => String(x || "").trim()).filter((x) => /^[\w-]{20,}$/.test(x)).slice(0, 10);
  return { ok: true, p: { id: clean(d.id, 20), title: title, category: clean(d.category, 40) || "Gifts", description: clean(d.description, 3000), price: price,
    was: num(d.was, 1000000) > price ? num(d.was, 1000000) : 0, materials: list(d.materials, 10, 30), colours: colours, options: options, photos: photos,
    featured: !!d.featured, website: d.website !== false, size: clean(d.size, 60), grams: num(d.grams, 100000), hours: num(d.hours, 1000),
    ships: clean(d.ships, 40) || "About 10 days", personalise: clean(d.personalise, 60), tags: list(d.tags, 12, 30), specs: specs, photoUpload: !!d.photoUpload,
    stock: d.stock === "" || d.stock == null ? null : Math.max(0, Math.min(9999, Math.round(Number(d.stock) || 0))),
    model: /^[\w-]{20,}$/.test(String(d.model || "")) ? String(d.model) : "" } };
}
// pure: a price-alert request from the website
function checkAlert(b) {
  if (String(b.website || "").trim()) return { ok: false, silent: true };
  const phone = digits(b.phone).slice(-10);
  if (!/^[6-9]\d{9}$/.test(phone)) return { ok: false, error: "phone", message: "Please add a valid 10-digit WhatsApp number." };
  const ids = (Array.isArray(b.products) ? b.products : []).map((x) => clean(x, 30)).filter((x) => /^P-[A-Z0-9]{4,12}$/.test(x)).slice(0, 30);
  if (!ids.length) return { ok: false, error: "products", message: "Save a design first." };
  return { ok: true, phone: phone, name: clean(b.name, 40), ids: ids };
}
function priceAlert_(b) {
  const c = checkAlert(b);
  if (c.silent) return { ok: true, count: 0 };
  if (!c.ok) return c;
  const cache = CacheService.getScriptCache(), mk = "pa" + Math.floor(Date.now() / 60000), n = Number(cache.get(mk) || 0);
  if (n >= 20) return { ok: false, error: "busy", message: "Please try again in a minute." };
  cache.put(mk, String(n + 1), 120);
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  ensureHeaders_(ss);
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.alerts), prods = shopProducts_();
  const have = rows_(ss, ADMIN_TAB_TITLES.alerts, ADMIN_TABS.alerts.length, 5000).filter((r) => digits(r.v[1]).slice(-10) === c.phone && String(r.v[6]) === "Waiting").map((r) => String(r.v[3]));
  let added = 0;
  c.ids.forEach((id) => { const p = prods.find((x) => x.id === id); if (!p || have.indexOf(id) >= 0) return; sh.appendRow([stamp_(), c.phone, cell(c.name), id, cell(p.title), p.price, "Waiting"]); added++; });
  return { ok: true, count: added };
}
// a product's price went down: tell the owner who's waiting, with one-tap WhatsApp messages
function priceDropped_(ss, p, oldPrice) {
  try {
    const sh = ss.getSheetByName(ADMIN_TAB_TITLES.alerts); if (!sh) return;
    const rows = rows_(ss, ADMIN_TAB_TITLES.alerts, ADMIN_TABS.alerts.length, 5000).filter((r) => String(r.v[3]) === p.id && String(r.v[6]) === "Waiting" && Number(r.v[5]) > p.price);
    if (!rows.length) return;
    const link = SETTINGS.siteUrl.replace(/\/?$/, "/") + "product.html?id=" + encodeURIComponent(p.id);
    const lines = rows.map((r) => { const first = String(r.v[2] || "").split(/\s+/)[0];
      const msg = "Hi" + (first ? " " + first : "") + "! Good news: " + p.title + " is now ₹" + p.price + " (was ₹" + r.v[5] + ") on MakeMeProto. " + link;
      return (first || "Customer") + " (" + r.v[1] + "): https://wa.me/91" + digits(r.v[1]).slice(-10) + "?text=" + encodeURIComponent(msg); });
    rows.forEach((r) => sh.getRange(r.row, 7).setValue("Price dropped " + stamp_()));
    if (SETTINGS.notifyEmail) MailApp.sendEmail(SETTINGS.notifyEmail, "📉 " + p.title + " is now ₹" + p.price + ": " + rows.length + " customer" + (rows.length === 1 ? "" : "s") + " asked to be told",
      "These customers asked to be told on WhatsApp when the price drops (was ₹" + oldPrice + "). Tap each link to send the message:\n\n" + lines.join("\n\n"));
  } catch (e) { console.error("price alert", e); }
}
function adminSaveProduct_(ss, d, who) {
  const c = checkProduct(d || {});
  if (!c.ok) return c;
  const p = c.p;
  ensureHeaders_(ss);
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.products);
  // photos must be ours (uploaded to the Shop photos folder); make them viewable so the website can show them
  const folderId = productFolder_().getId();
  p.photos = p.photos.filter((id) => {
    try {
      const f = DriveApp.getFileById(id), parents = f.getParents();
      let ok = false;
      while (parents.hasNext()) if (parents.next().getId() === folderId) ok = true;
      if (ok) f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      return ok;
    } catch (e) { return false; }
  });
  const values = [p.title, p.category, p.description, p.price, p.was || "", p.materials.join(", "),
    p.colours.map(colourLine).join("\n"), p.options.map((o) => o.name + (o.add ? " +" + o.add : "")).join("\n"),
    p.photos.join("\n"), p.featured ? "Yes" : "No", p.website ? "Yes" : "No"].map(cell);
  const tail = [p.size, p.grams || "", p.hours || "", p.ships, p.personalise, p.tags.join(", ")].map(cell);
  const more = [p.specs.map((x) => x.k + ": " + x.v).join("\n"), p.photoUpload ? "Yes" : "No", p.stock == null ? "" : p.stock].map(cell);
  // the 3D model must be ours too (uploaded to the Shop photos folder); it stays private, the website gets it through productModel_
  if (p.model) { try { const f = DriveApp.getFileById(p.model), ps = f.getParents(); let ok = false; while (ps.hasNext()) if (ps.next().getId() === folderId) ok = true; if (!ok) p.model = ""; } catch (e) { p.model = ""; } }
  let row = p.id ? findRow_(sh, 1, p.id) : 0, id = p.id;
  if (row) {
    const before = sh.getRange(row, 10).getValue(), oldPrice = Number(sh.getRange(row, 5).getValue()) || 0;
    sh.getRange(row, 2, 1, 11).setValues([values]);
    if (oldPrice && p.price < oldPrice) priceDropped_(ss, Object.assign({}, p, { id: p.id }), oldPrice);
    sh.getRange(row, 14, 1, 6).setValues([tail]);
    const oldModel = String(sh.getRange(row, 27).getValue() || "");
    sh.getRange(row, 23, 1, 5).setValues([[stamp_() + " · " + who.name].concat(more, [p.model])]);
    if (oldModel && oldModel !== p.model) { try { DriveApp.getFileById(oldModel).setTrashed(true); } catch (e) { /* gone */ } }
    // photos taken off the product go to the bin
    photoIds(before).filter((x) => p.photos.indexOf(x) < 0).forEach((x) => { try { DriveApp.getFileById(x).setTrashed(true); } catch (e) { /* gone */ } });
  } else {
    id = shortId_("P");
    const position = sh.getLastRow();   // new products go to the end
    sh.appendRow([id].concat(values, [position], tail, [0, who.email, stamp_(), ""], more, [p.model]));
    row = sh.getLastRow();
  }
  CacheService.getScriptCache().remove("products");
  return { ok: true, product: productOut_({ row: row, v: sh.getRange(row, 1, 1, ADMIN_TABS.products.length).getValues()[0] }) };
}
function adminDeleteProduct_(ss, d) {
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.products), row = sh && d.id ? findRow_(sh, 1, d.id) : 0;
  if (!row) return { ok: false, error: "notfound", message: "That product wasn't found." };
  photoIds(sh.getRange(row, 10).getValue()).forEach((x) => { try { DriveApp.getFileById(x).setTrashed(true); } catch (e) { /* gone */ } });
  sh.deleteRow(row);
  CacheService.getScriptCache().remove("products");
  return { ok: true };
}
// moves a product up (-1) or down (+1) in the shop order
function adminMoveProduct_(ss, d) {
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.products);
  const list = rows_(ss, ADMIN_TAB_TITLES.products, ADMIN_TABS.products.length, 1000).map(productOut_).sort(productOrder);
  const i = list.findIndex((p) => p.id === d.id), j = i + (Number(d.dir) < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= list.length) return { ok: true };
  const moved = list.splice(i, 1)[0];
  list.splice(j, 0, moved);
  list.forEach((p, k) => { const row = findRow_(sh, 1, p.id); if (row) sh.getRange(row, 13).setValue(k + 1); });
  CacheService.getScriptCache().remove("products");
  return { ok: true };
}
// how many orders a product got in the last 7 days (for "12 ordered this week" on the website)
function weekOrders_(id) {
  try { if (!weekOrders_.w) weekOrders_.w = JSON.parse(PropertiesService.getScriptProperties().getProperty("WEEK_ORDERS") || "{}"); } catch (e) { weekOrders_.w = {}; }
  return (weekOrders_.w[id] || []).filter((t) => Date.now() - t < 7 * 86400000).length;
}
function countProductOrder_(id) {
  try {
    const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
    const sh = ss.getSheetByName(ADMIN_TAB_TITLES.products), row = sh ? findRow_(sh, 1, id) : 0;
    if (!row) return;
    const c = sh.getRange(row, 20);
    c.setValue((Number(c.getValue()) || 0) + 1);
    const st = sh.getRange(row, 26), left = st.getValue();   // a ready-made piece sold: one less in stock
    if (left !== "" && Number(left) > 0) st.setValue(Number(left) - 1);
    const props = PropertiesService.getScriptProperties(), w = JSON.parse(props.getProperty("WEEK_ORDERS") || "{}"), now = Date.now();
    w[id] = (w[id] || []).filter((t) => now - t < 7 * 86400000).concat([now]);
    props.setProperty("WEEK_ORDERS", JSON.stringify(w));
    CacheService.getScriptCache().remove("products");
  } catch (e) { console.error("product count", e); }
}



/* =========================================================
   Shop checkout: cart → prices from our own product list → Razorpay → confirmed order
   The browser only says what and how many; every price, discount and total is worked out here.
   Razorpay keys live in Script properties (Project settings → Script properties):
     RZP_KEY_ID      rzp_test_… or rzp_live_…   (the public key id)
     RZP_KEY_SECRET  the secret that goes with it (never in this file, never in the website)
   A test key is refused on the live site, so test payments can only happen on the test sites.
   ========================================================= */
// Defaults. The owners change shipping, packaging, the sale and the welcome banner from the app (More → Shop settings).
const SHOP = {
  shipping: 299,      // flat delivery charge per order, all India (₹)
  packaging: 99,      // packaging charge per order (₹)
  freeShipAbove: 0,   // orders at or above this (after coupon) ship free; 0 = never
  // shipping by region, never more than SHOP.shipping. PLACEHOLDER amounts: edit these, states not listed pay SHOP.shipping
  shipBands: [
    { name: "Gujarat", states: ["Gujarat"], amount: 99 },
    { name: "Nearby states", states: ["Rajasthan", "Maharashtra", "Madhya Pradesh", "Chhattisgarh", "Goa", "Delhi", "Haryana", "Daman and Diu", "Dadra and Nagar Haveli and Daman and Diu"], amount: 199 }
  ],
  advancePct: 50,     // a customer may pay this share now and the rest before dispatch
  salePct: 0,         // store-wide sale: % off every product that has no discount of its own
  banner: { on: false, title: "Welcome offer 🎉", text: "10% off your first order", code: "" },
  couponBox: true,    // show the coupon box on the website; the ops app turns it off when there are no coupons
  maxQty: 99,         // per line
  maxLines: 20,
  deliveryDays: 10,   // "about N days" on the website and "Expected by" for a paid order (the app sets it)
  online: true,       // online payment at checkout; off = customers order on WhatsApp only
  paused: { on: false, text: "", until: "" },   // a break: no new orders, a strip on every page says when we're back
  qtyTiers: [],       // bulk discounts in the cart: [{ min: 5, pct: 5 }, { min: 10, pct: 10 }]
  tierBy: "item",     // "item": pieces of one product; "cart": all pieces in the cart
  bulk: { on: true, minQty: 10, reply: "We reply on WhatsApp with a price, usually the same day." },   // the Bulk & corporate section on Pricing
  giftWrapOn: true,   // offer gift wrap at checkout (its price is giftWrap)
  giftBox: { on: false, price: 149 },   // a premium gift box, instead of the wrap
  freeGift: { on: false, above: 1499, text: "a free name keychain" },   // a free gift on orders at or above this (after discounts)
  express: { on: false, price: 199, days: 5 },   // faster delivery for an extra charge
  minOnline: 0,       // online payment only from this order total (₹); 0 = any amount
  cardButtons: "both",   // shop cards: "both" (Add to cart + Buy now), "cart", "buy" or "none" (tap the card to open it)
  categories: [],     // the shop's categories in order: [{ name, hidden }]; empty = SHOP_CATEGORIES
  headSizes: [        // the size chart for masks and helmets (head circumference)
    { k: "S", cm: "54–55 cm" }, { k: "M", cm: "56–57 cm" }, { k: "L", cm: "58–59 cm" }, { k: "XL", cm: "60–62 cm" },
  ],
};
function shopSettings_() {
  let saved = {};
  try { saved = JSON.parse(PropertiesService.getScriptProperties().getProperty("SHOP_SETTINGS") || "{}"); } catch (e) { saved = {}; }
  const s = Object.assign({}, SHOP, saved, { banner: Object.assign({}, SHOP.banner, saved.banner || {}), paused: Object.assign({}, SHOP.paused, saved.paused || {}),
    bulk: Object.assign({}, SHOP.bulk, saved.bulk || {}), giftBox: Object.assign({}, SHOP.giftBox, saved.giftBox || {}),
    freeGift: Object.assign({}, SHOP.freeGift, saved.freeGift || {}), express: Object.assign({}, SHOP.express, saved.express || {}) });
  if (!Array.isArray(s.categories) || !s.categories.length) s.categories = SHOP_CATEGORIES.map((n) => ({ name: n, hidden: false }));
  // older saves kept one deal; now it's a list of deals (live or lined up)
  if (!Array.isArray(s.deals)) s.deals = saved.deal ? [saved.deal] : [];
  s.deal = liveDeal(s.deals, new Date());
  return s;
}
// pure: the deal showing right now (started, not ended); the one ending soonest wins if two overlap
function liveDeal(deals, now) {
  const t = now.getTime();
  return (deals || []).filter((d) => d && d.id && new Date(d.starts || 0).getTime() <= t && new Date(d.ends).getTime() > t)
    .sort((a, b) => new Date(a.ends) - new Date(b.ends))[0] || null;
}
// pure: is the shop taking orders? (a break ends by itself on its "until" day)
function pausedNow(p, now) {
  if (!p || !p.on) return null;
  if (p.until) { const end = new Date(p.until + "T23:59:59+05:30"); if (!isNaN(end) && now > end) return null; }
  return { text: p.text || "", until: p.until || "" };
}
// pure: deal of the day from the app: a product id, a lower price and when it ends (at most 7 days ahead)
function checkDeal(x, now) {
  if (!x || !x.id) return null;
  now = now || new Date();
  const id = String(x.id).trim(), price = Math.round(Number(x.price) || 0), ends = new Date(String(x.ends || ""));
  const starts = x.starts ? new Date(String(x.starts)) : new Date(now.getTime() - 60000);
  if (!/^P-[A-Z0-9]{4,12}$/.test(id) || !(price > 0) || isNaN(ends.getTime()) || isNaN(starts.getTime())) return null;
  if (ends <= starts || ends.getTime() < now.getTime() - 86400000) return null;          // ended more than a day ago: drop it
  if (starts.getTime() > now.getTime() + 60 * 86400000) return null;                    // at most 60 days ahead
  if (ends.getTime() - starts.getTime() > 7 * 86400000 + 60000) return null;            // one deal runs at most 7 days
  return { id: id, price: price, starts: starts.toISOString(), ends: ends.toISOString(), label: clean(x.label, 30) };
}
// pure: put the live deal on its product (price drops, old price shown struck out) and tell the website when it ends
function applyDeal(out, deal, now) {
  if (!out || !out.products || !deal || !deal.id || !(new Date(deal.ends) > now)) return out;
  const p = out.products.find((x) => x.id === deal.id);
  if (!p || !(deal.price < p.price)) return out;
  const was = Math.max(p.was || 0, p.price);
  return Object.assign({}, out, {
    products: out.products.map((x) => (x.id === deal.id ? Object.assign({}, x, { price: deal.price, was: was, deal: { ends: deal.ends } }) : x)),
    promo: Object.assign({}, out.promo || {}, { deal: { id: p.id, slug: p.slug, page: p.page, title: p.title, thumb: (p.thumbs || [])[0] || (p.images || [])[0] || "", price: deal.price, was: was, ends: deal.ends, label: deal.label || "" } }) });
}
// pure: tidy what the app sends for the shop settings
function checkShopSettings(d) {
  d = d || {};
  const money = (x, max) => Math.max(0, Math.min(max, Math.round(Number(x) || 0)));
  const b = d.banner || {}, code = String(b.code || "").trim().toUpperCase();
  if (code && !/^[A-Z0-9]{3,20}$/.test(code)) return { ok: false, error: "code", message: "The banner coupon code can only have letters and numbers (3 to 20)." };
  const adv = Math.round(Number(d.advancePct));
  if (!(adv >= 10 && adv <= 100)) return { ok: false, error: "advance", message: "Advance must be between 10% and 100%." };
  const sale = Number(d.salePct) || 0;
  if (sale < 0 || sale > 90) return { ok: false, error: "sale", message: "The store-wide sale must be between 0% and 90%." };
  // shipping bands by state, from the app; a band is never more than the shipping cap
  const shipCap = money(d.shipping, 5000);
  const bands = Array.isArray(d.shipBands) ? d.shipBands.slice(0, 10).map((x) => ({ name: clean(x && x.name, 40) || "Band",
    states: (Array.isArray(x && x.states) ? x.states : []).map((st) => clean(st, 60)).filter(Boolean).slice(0, 40), amount: money(x && x.amount, shipCap) }))
    .filter((x) => x.states.length) : undefined;
  const deals = (Array.isArray(d.deals) ? d.deals : d.deal ? [d.deal] : []).slice(0, 20).map((x) => checkDeal(x)).filter(Boolean)
    .sort((a, b) => new Date(a.starts) - new Date(b.starts));
  const days = Math.round(Number(d.deliveryDays) || SHOP.deliveryDays);
  if (!(days >= 2 && days <= 60)) return { ok: false, error: "days", message: "Delivery time must be between 2 and 60 days." };
  const p = d.paused || {}, until = String(p.until || "").trim();
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) return { ok: false, error: "until", message: "Pick the day you're back." };
  const sizes = Array.isArray(d.headSizes) ? d.headSizes.slice(0, 8).map((x) => ({ k: clean(x && x.k, 6), cm: clean(x && x.cm, 24) })).filter((x) => x.k && x.cm) : SHOP.headSizes;
  const tiers = (Array.isArray(d.qtyTiers) ? d.qtyTiers : []).slice(0, 5).map((x) => ({ min: Math.round(Number(x && x.min) || 0), pct: Math.round(Number(x && x.pct) || 0) }))
    .filter((x) => x.min >= 2 && x.min <= 999 && x.pct >= 1 && x.pct <= 50).sort((a, b) => a.min - b.min);
  const maxQty = Math.round(Number(d.maxQty) || SHOP.maxQty), maxLines = Math.round(Number(d.maxLines) || SHOP.maxLines);
  if (!(maxQty >= 1 && maxQty <= 999)) return { ok: false, error: "maxQty", message: "Pieces per item must be between 1 and 999." };
  if (!(maxLines >= 1 && maxLines <= 50)) return { ok: false, error: "maxLines", message: "Different items per order must be between 1 and 50." };
  const bk = d.bulk || {}, gb = d.giftBox || {}, fg = d.freeGift || {}, ex = d.express || {};
  const exDays = Math.round(Number(ex.days) || 5);
  if (ex.on && !(exDays >= 1 && exDays < days)) return { ok: false, error: "express", message: "Express delivery must be faster than the normal " + days + " days." };
  if (fg.on && !clean(fg.text, 60)) return { ok: false, error: "gift", message: "Say what the free gift is." };
  // categories: names in order, some hidden; renamed ones move their products too (done in adminSaveShop_)
  const seenCat = {};
  const cats = (Array.isArray(d.categories) ? d.categories : []).slice(0, 30).map((x) => ({ name: clean(x && x.name, 40), hidden: !!(x && x.hidden) }))
    .filter((x) => x.name && !seenCat[x.name.toLowerCase()] && (seenCat[x.name.toLowerCase()] = 1));
  return { ok: true, settings: { qtyTiers: tiers, tierBy: d.tierBy === "cart" ? "cart" : "item", maxQty: maxQty, maxLines: maxLines,
    bulk: { on: bk.on !== false, minQty: Math.max(2, Math.min(10000, Math.round(Number(bk.minQty) || 10))), reply: clean(bk.reply, 120) || SHOP.bulk.reply },
    giftWrapOn: d.giftWrapOn !== false, giftBox: { on: !!gb.on, price: money(gb.price, 5000) },
    freeGift: { on: !!fg.on, above: money(fg.above, 1000000), text: clean(fg.text, 60) || SHOP.freeGift.text },
    express: { on: !!ex.on, price: money(ex.price, 5000), days: exDays }, minOnline: money(d.minOnline, 100000),
    cardButtons: ["both", "cart", "buy", "none"].indexOf(d.cardButtons) >= 0 ? d.cardButtons : "both",
    categories: cats.length ? cats : undefined,
    deals: deals, deliveryDays: days, online: d.online !== false, headSizes: sizes.length ? sizes : SHOP.headSizes,
    paused: { on: !!p.on, text: clean(p.text, 120), until: until },
    shipping: shipCap, packaging: money(d.packaging, 5000), freeShipAbove: money(d.freeShipAbove, 1000000), giftWrap: d.giftWrap == null ? 49 : money(d.giftWrap, 1000),
    cod: d.cod === true, codAdvance: d.codAdvance == null ? 99 : Math.max(1, money(d.codAdvance, 5000)), codMax: d.codMax == null ? 5000 : money(d.codMax, 100000),
    advancePct: adv, salePct: Math.round(sale), couponBox: d.couponBox !== false, shipBands: bands, banner: { on: !!b.on, title: clean(b.title, 40) || SHOP.banner.title, text: clean(b.text, 90) || SHOP.banner.text, code: code } } };
}
function adminSaveShop_(d) {
  const c = checkShopSettings(d);
  if (!c.ok) return c;
  // a renamed category: its products move with it
  const ren = d && d.renames && typeof d.renames === "object" ? d.renames : {};
  const pairs = Object.keys(ren).map((k) => [clean(k, 40), clean(ren[k], 40)]).filter((x) => x[0] && x[1] && x[0] !== x[1]).slice(0, 30);
  if (pairs.length) {
    const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
    const sh = ss.getSheetByName(ADMIN_TAB_TITLES.products), last = sh ? sh.getLastRow() : 0;
    if (last >= 2) {
      const col = sh.getRange(2, 3, last - 1, 1), v = col.getValues();
      let changed = false;
      v.forEach((r) => { const hit = pairs.find((x) => x[0] === String(r[0]).trim()); if (hit) { r[0] = hit[1]; changed = true; } });
      if (changed) col.setValues(v);
    }
  }
  PropertiesService.getScriptProperties().setProperty("SHOP_SETTINGS", JSON.stringify(c.settings));
  CacheService.getScriptCache().remove("products");   // the website shows new sale prices and the banner straight away
  return { ok: true, settings: shopSettings_() };
}
// pure: a store-wide sale. Products with their own discount (was > price) keep it; the rest get pct% off, with the old price shown struck out.
function applySale(list, pct) {
  pct = Math.max(0, Math.min(90, Number(pct) || 0));
  if (!pct) return list;
  return list.map((p) => p.was > p.price ? p : Object.assign({}, p, { was: p.price, price: Math.max(1, Math.round(p.price * (100 - pct) / 100)), sale: pct }));
}
/* =========================================================
   Website settings the app manages (More → Website):
   colour theme, home page words and picks, Our work photos, extra FAQs, holidays, contact details.
   Saved in Script property SITE_SETTINGS; the website gets them with the product list (products_ → site).
   ========================================================= */
const SITE_THEMES = ["filament", "neem", "neela", "gulabi", "jamun", "custom"];   // orange, green, blue, pink, purple (css/style.css), or "custom" with accent
const SITE_SEASONS = ["off", "auto", "winter", "christmas", "newyear", "valentine", "holi", "tiranga", "rakhi", "ganesh", "navratri", "diwali", "eid"];   // festive themes (js/main.js SEASONS)
const FAQ_TOPICS = ["order", "price", "files", "quality", "delivery"];    // the groups on the Guide page
const SITE = {
  theme: "filament", themeUntil: "", accent: "",   // a festive colour; after themeUntil the site goes back to orange. accent: #RRGGBB for "custom"
  season: "off", seasonUntil: "", seasonFx: true, seasonOffer: "",   // seasonOffer: a coupon code shown with the festive greeting and won in the catch game   // festive theme: colours, background, animation and Proto's outfit; "auto" follows the calendar
  home: { tagline: "", offer: "", featured: [] },   // tagline replaces the line under "Think it. Design it. Print it."; offer is a small note under the buttons
  work: [],                                    // Media post IDs shown in "What we can make" on the Services page
  faqs: [],                                    // [{ topic, q, a }] added to the Guide page FAQs
  holidays: [],                                // [{ from: "2026-11-01", to: "2026-11-05", label: "Diwali" }]: closed, delivery dates skip them
  // the thin bar at the very top of every page. link: bulk | shop | pricing | contact, a page like "gift-cards.html", or an https:// address
  // tag: the price tag · title: the big line · mark: the words in it shown in orange · points: up to 4 chips
  bar: { on: true, tag: "₹3/g", title: "Bulk prints at the lowest price in town", mark: "the lowest price",
    points: ["Most affordable, premium quality", "10+ pieces", "Your logo or name", "Pan-India delivery"], cta: "Get a bulk quote", link: "bulk" },
  contact: { whatsapp: "918487072210", phone: "+91 84870 72210", phone2: "916376364161", email: "contact@makemeproto.com",
    hours: "Mon–Sat, 10 am – 7 pm", address: "", instagram: "makemeproto" },
};
function siteSettings_() {
  let saved = {};
  try { saved = JSON.parse(PropertiesService.getScriptProperties().getProperty("SITE_SETTINGS") || "{}"); } catch (e) { saved = {}; }
  return Object.assign({}, SITE, saved, { home: Object.assign({}, SITE.home, saved.home || {}), contact: Object.assign({}, SITE.contact, saved.contact || {}),
    bar: Object.assign({}, SITE.bar, saved.bar || {}) });
}
// pure: tidy what the app sends
function checkSite(d) {
  d = d || {};
  const day = (x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || "")) ? String(x) : "";
  const digits = (x) => String(x || "").replace(/\D/g, "").slice(0, 15);
  const accent = /^#[0-9A-F]{6}$/i.test(String(d.accent || "")) ? String(d.accent).toUpperCase() : "";
  let theme = SITE_THEMES.indexOf(String(d.theme)) >= 0 ? String(d.theme) : "filament";
  if (theme === "custom" && !accent) return { ok: false, error: "accent", message: "Pick a colour for the custom theme." };
  const home = d.home || {}, c = d.contact || {};
  const featured = (Array.isArray(home.featured) ? home.featured : []).map((x) => clean(x, 20)).filter(Boolean).slice(0, 8);
  const work = (Array.isArray(d.work) ? d.work : []).map((x) => clean(x, 30)).filter(Boolean).slice(0, 12);
  const faqs = (Array.isArray(d.faqs) ? d.faqs : []).map((f) => ({ topic: FAQ_TOPICS.indexOf(String(f && f.topic)) >= 0 ? String(f.topic) : "order",
    q: clean(f && f.q, 160).replace(/\n/g, " "), a: clean(f && f.a, 1200) })).filter((f) => f.q && f.a).slice(0, 30);
  const holidays = (Array.isArray(d.holidays) ? d.holidays : []).map((h) => { const from = day(h && h.from), to = day(h && h.to) || from;
    return { from: from, to: to < from ? from : to, label: clean(h && h.label, 40) }; }).filter((h) => h.from).sort((a, b) => a.from < b.from ? -1 : 1).slice(0, 30);
  const whatsapp = digits(c.whatsapp), phone2 = digits(c.phone2), email = clean(c.email, 120).toLowerCase();
  if (!/^\d{10,15}$/.test(whatsapp)) return { ok: false, error: "whatsapp", message: "Add the WhatsApp number with the country code, like 91 84870 72210." };
  if (phone2 && !/^\d{10,15}$/.test(phone2)) return { ok: false, error: "phone2", message: "The second number needs the country code too, or leave it empty." };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "email", message: "That email doesn't look right." };
  const season = SITE_SEASONS.indexOf(String(d.season)) >= 0 ? String(d.season) : "off";
  const b = d.bar || {}, one = (x, n) => clean(x, n).replace(/\n/g, " ");
  const link = String(b.link || "bulk").trim();
  if (!/^(bulk|shop|pricing|contact|[a-z0-9-]+\.html(#[\w-]+)?|https:\/\/\S+)$/i.test(link)) return { ok: false, error: "barLink", message: "The banner link should be one of the pages or start with https://" };
  const bar = { on: b.on !== false, tag: one(b.tag, 12), title: one(b.title, 60), mark: one(b.mark, 40),
    points: (Array.isArray(b.points) ? b.points : []).map((x) => one(x, 34)).filter(Boolean).slice(0, 4), cta: one(b.cta, 30), link: link.slice(0, 200) };
  if (bar.on && !bar.title && !bar.tag) return { ok: false, error: "bar", message: "Write something for the top banner, or turn it off." };
  return { ok: true, settings: { bar: bar, theme: theme, themeUntil: theme === "filament" ? "" : day(d.themeUntil), accent: theme === "custom" ? accent : "",
    season: season, seasonUntil: season === "off" || season === "auto" ? "" : day(d.seasonUntil), seasonFx: d.seasonFx !== false,
    seasonOffer: clean(d.seasonOffer, 30).toUpperCase().replace(/[^A-Z0-9_-]/g, ""),
    home: { tagline: clean(home.tagline, 160).replace(/\n/g, " "), offer: clean(home.offer, 90).replace(/\n/g, " "), featured: featured },
    work: work, faqs: faqs, holidays: holidays,
    contact: { whatsapp: whatsapp, phone: clean(c.phone, 30) || "+" + whatsapp, phone2: phone2, email: email, hours: clean(c.hours, 80),
      address: clean(c.address, 200).replace(/\n/g, ", "), instagram: clean(c.instagram, 40).replace(/^@/, "").replace(/[^\w.]/g, "") } } };
}
// pure: the theme showing today (a festive theme ends after its date)
function themeNow(set, now) {
  if (!set.themeUntil) return set.theme || "filament";
  return Utilities_day(now) > set.themeUntil ? "filament" : set.theme;
}
// pure: yyyy-mm-dd in India time
function Utilities_day(d) { return new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 10); }
// pure: what the website may know. media: [{ id, thumb, url, title, caption, kind }] for Our work
function publicSite(set, media, now) {
  const today = Utilities_day(now);
  const byId = {}; (media || []).forEach((m) => { byId[m.id] = m; });
  const theme = themeNow(set, now);
  const season = set.season && set.season !== "off" && !(set.seasonUntil && today > set.seasonUntil) ? set.season : "";
  return { theme: theme, accent: theme === "custom" ? set.accent || "" : "", season: season, seasonFx: set.seasonFx !== false, seasonOffer: season ? set.seasonOffer || "" : "", home: set.home,
    work: (set.work || []).map((id) => byId[id]).filter((m) => m && m.kind !== "video" && m.thumb).map((m) => ({ thumb: m.thumb, url: m.url, title: m.title, caption: m.caption })),
    faqs: set.faqs || [], holidays: (set.holidays || []).filter((h) => h.to >= today), contact: set.contact,
    bar: set.bar && set.bar.on !== false ? { on: true, tag: set.bar.tag, title: set.bar.title, mark: set.bar.mark, points: set.bar.points || [], cta: set.bar.cta, link: set.bar.link } : { on: false } };
}
// pure: a date n days after start, not counting closed days (holidays: [{ from, to }])
function addDaysSkipping(start, n, holidays) {
  const closed = (iso) => (holidays || []).some((h) => iso >= h.from && iso <= (h.to || h.from));
  let d = new Date(start.getTime()), left = Math.max(0, Math.round(Number(n) || 0)), guard = 0;
  while (left > 0 && guard++ < 400) { d = new Date(d.getTime() + 86400000); if (!closed(Utilities_day(d))) left--; }
  return d;
}
// the Media posts the app can pick for Our work: website photos
function siteWorkMedia_(ss) {
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.media);
  if (!sh) return [];
  return rows_(ss, ADMIN_TAB_TITLES.media, ADMIN_TABS.media.length, 500).map(mediaOut_).filter((m) => m.kind !== "video");
}
function adminSite_(ss) {
  return { ok: true, settings: siteSettings_(), themes: SITE_THEMES, topics: FAQ_TOPICS,
    media: siteWorkMedia_(ss).map((m) => ({ id: m.id, title: m.title, thumb: m.thumb, website: m.website })) };
}
function adminSaveSite_(d) {
  if (d && d.settings && !d.settings.bar) d.settings.bar = siteSettings_().bar;   // an older app that doesn't know the top banner: keep it as it is
  const c = checkSite(d && d.settings);
  if (!c.ok) return c;
  PropertiesService.getScriptProperties().setProperty("SITE_SETTINGS", JSON.stringify(c.settings));
  CacheService.getScriptCache().remove("products");   // the website picks it up on the next visit
  return { ok: true, settings: siteSettings_() };
}

// pure: what the website may know about offers
function publicPromo(set) {
  return { salePct: set.salePct || 0, shipping: set.shipping, packaging: set.packaging, freeShipAbove: set.freeShipAbove || 0, giftWrap: set.giftWrap == null ? 49 : set.giftWrap,
    banner: set.banner && set.banner.on ? { title: set.banner.title, text: set.banner.text, code: set.banner.code } : null,
    paused: pausedNow(set.paused, new Date()), deliveryDays: set.deliveryDays || SHOP.deliveryDays, headSizes: set.headSizes || SHOP.headSizes,
    qtyTiers: set.qtyTiers || [], tierBy: set.tierBy || "item", maxQty: set.maxQty || SHOP.maxQty, maxLines: set.maxLines || SHOP.maxLines,
    bulk: set.bulk || SHOP.bulk, freeGift: set.freeGift && set.freeGift.on ? { above: set.freeGift.above, text: set.freeGift.text } : null,
    express: set.express && set.express.on ? { price: set.express.price, days: set.express.days } : null, minOnline: set.minOnline || 0,
    cardButtons: set.cardButtons || "both" };
}

// pure: one coupon row → object
function couponOut(v) {
  const type = /%/.test(String(v[1])) || /percent/i.test(String(v[1])) ? "%" : "₹";   // "Gift card" counts as ₹ (its value is the balance left)
  const till = v[5] instanceof Date ? v[5] : (String(v[5] || "").trim() ? new Date(v[5]) : null);
  return { code: String(v[0] || "").trim().toUpperCase(), type: type, value: Number(v[2]) || 0, min: Number(v[3]) || 0, max: Number(v[4]) || 0,
    till: till && !isNaN(till) ? till : null, uses: String(v[6] == null ? "" : v[6]).trim() === "" ? null : Number(v[6]) || 0, active: !/^(no|false|0|off)$/i.test(String(v[7] == null ? "" : v[7]).trim()),
    note: String(v[8] || ""), used: Number(v[9]) || 0, products: String(v[10] || "").split(/[\s,]+/).map((x) => x.trim()).filter(Boolean),
    once: /^(yes|true|1|on)$/i.test(String(v[11] == null ? "" : v[11]).trim()), show: /^(yes|true|1|on)$/i.test(String(v[12] == null ? "" : v[12]).trim()),
    gift: /gift/i.test(String(v[1])) };
}
// pure: coupons the owner chose to show on product pages (active, not expired, not used up; never gift cards or referral codes)
function publicOffers(list, today) {
  return list.filter((c) => c.code && c.show && c.active && !c.gift && c.value > 0 && (c.uses === null || c.uses > 0) && (!c.till || new Date(c.till).setHours(23, 59, 59, 999) >= today.getTime()))
    .slice(0, 6).map((c) => ({ code: c.code, text: c.type === "%" ? c.value + "% off" + (c.max > 0 ? " (up to ₹" + Math.round(c.max) + ")" : "") : "₹" + Math.round(c.value) + " off",
      min: c.min || 0, products: c.products || [], once: !!c.once }));
}
// pure: what a coupon takes off a subtotal (₹), or why it can't be used
function applyCoupon(c, subtotal, today, cartTotal) {
  if (!c) return { ok: false, off: 0, message: "That coupon code isn't valid." };
  if (!c.active || !(c.value > 0)) return { ok: false, off: 0, message: "That coupon isn't active any more." };
  if (c.till) { const end = new Date(c.till); end.setHours(23, 59, 59, 999); if (today > end) return { ok: false, off: 0, message: "That coupon has expired." }; }
  if (c.uses !== null && c.uses <= 0) return { ok: false, off: 0, message: "That coupon has been used up." };
  const base = cartTotal == null ? subtotal : cartTotal;
  if (base < c.min) return { ok: false, off: 0, message: "Add items worth ₹" + Math.round(c.min - base) + " more to use this coupon (min order ₹" + Math.round(c.min) + ")." };
  let off = c.type === "%" ? Math.round(subtotal * Math.min(c.value, 100) / 100) : Math.round(c.value);
  if (c.type === "%" && c.max > 0) off = Math.min(off, Math.round(c.max));
  off = Math.min(off, subtotal);
  if (c.gift) return { ok: true, off: off, message: "Gift card: ₹" + off + " off" + (c.value - off > 0 ? " (₹" + Math.round(c.value - off) + " stays on the card)" : "") };
  return { ok: true, off: off, message: c.type === "%" ? c.value + "% off" + (c.max > 0 ? " (up to ₹" + Math.round(c.max) + ")" : "") : "₹" + Math.round(c.value) + " off" };
}
const GIFT_ID = "giftcard", GIFT_MIN = 300, GIFT_MAX = 50000;   // gift cards: any amount in this range
const REFER_OFF = 100, REFER_MIN = 399;                           // refer a friend: ₹100 off for the friend (orders from ₹399) and ₹100 back for the referrer
// pure: the cart, priced from our product list. items: [{ id, option, size, material, colour, text, note, qty }]
function priceCart(items, products, coupon, shop, today, gift, opts) {
  opts = opts || {};
  const lines = [], problems = [];
  (Array.isArray(items) ? items : []).slice(0, shop.maxLines).forEach((x) => {
    if (String(x && x.id || "") === GIFT_ID) {   // a gift card: its price is the amount the buyer picked
      const amount = Math.round(Number(x.amount) || 0), qty = Math.max(1, Math.min(10, Math.round(Number(x.qty) || 1)));
      if (!(amount >= GIFT_MIN && amount <= GIFT_MAX)) { problems.push({ id: GIFT_ID, message: "Gift cards are from ₹" + GIFT_MIN + " to ₹" + GIFT_MAX.toLocaleString("en-IN") }); return; }
      lines.push({ id: GIFT_ID, gift: true, title: "MakeMeProto gift card ₹" + amount.toLocaleString("en-IN"), slug: "", thumb: "", option: "", material: "", colour: "", size: "", text: "", textLabel: "",
        note: "", photo: "", to: clean(x.to, 40), from: clean(x.from, 40), message: clean(x.message, 160).replace(/https?:\/\/\S+/gi, ""), amount: amount, qty: qty, unit: amount, mrp: amount, total: amount * qty });
      return;
    }
    const p = products.find((y) => y.id === String(x && x.id || ""));
    const qty = Math.max(1, Math.min(shop.maxQty, Math.round(Number(x && x.qty) || 1)));
    if (!p) { problems.push({ id: String(x && x.id || ""), message: "No longer in the shop" }); return; }
    const opt = (p.options || []).find((o) => o.name === String(x.option || "")) || null;
    if (x.option && !opt) { problems.push({ id: p.id, message: "That size isn't available any more" }); return; }
    const add = opt ? opt.add || 0 : 0, unit = p.price + add, mrp = (p.was > p.price ? p.was : p.price) + add;
    const colour = (p.colours || []).find((c) => c.name === String(x.colour || ""));
    lines.push({ id: p.id, title: p.title, slug: p.slug, thumb: (p.thumbs || [])[0] || "", option: opt ? opt.name : "",
      material: (p.materials || []).indexOf(String(x.material || "")) >= 0 ? String(x.material) : "", colour: colour ? colour.name : "",
      size: clean(x.size, 40), text: p.personalise ? clean(x.text, 40) : "", textLabel: p.personalise || "", note: clean(x.note, 300),
      photo: p.photoUpload && /^[\w-]{20,80}$/.test(String(x.photo || "")) ? String(x.photo) : "",
      qty: qty, unit: unit, mrp: mrp, total: unit * qty });
    if (p.photoUpload && !lines[lines.length - 1].photo) problems.push({ id: p.id, message: "Add your photo for " + p.title });
  });
  const subtotal = lines.reduce((a, l) => a + l.total, 0), mrpTotal = lines.reduce((a, l) => a + l.mrp * l.qty, 0);
  const things = lines.filter((l) => !l.gift), giftOnly = lines.length > 0 && !things.length, giftCards = subtotal - things.reduce((a, l) => a + l.total, 0);
  // bulk discount: the best tier for each line's pieces (or for all pieces in the cart); gift cards never count
  const tiers = (shop.qtyTiers || []).slice().sort((a, b) => b.min - a.min), cartPcs = things.reduce((a, l) => a + l.qty, 0);
  let bulkOff = 0, bulkPct = 0;
  things.forEach((l) => { const n = shop.tierBy === "cart" ? cartPcs : l.qty, t = tiers.find((x) => n >= x.min);
    if (t) { l.bulkPct = t.pct; l.bulkOff = Math.round(l.total * t.pct / 100); bulkOff += l.bulkOff; bulkPct = Math.max(bulkPct, t.pct); } });
  const lowest = (shop.qtyTiers || []).slice().sort((a, b) => a.min - b.min);
  const nextTier = shop.tierBy === "cart" ? lowest.find((x) => cartPcs < x.min) : null;
  // a coupon for some products only takes off their share of the cart
  const only = coupon && coupon.c && coupon.c.products && coupon.c.products.length ? coupon.c.products : null;
  // coupons and gift cards can't be used to buy gift cards
  const eligible = only ? things.filter((l) => only.indexOf(l.id) >= 0).reduce((a, l) => a + l.total, 0) : subtotal - giftCards;
  let cp = null;
  if (coupon && only && coupon.c && !eligible && lines.length) {
    const names = only.map((id) => (products.find((y) => y.id === id) || {}).title).filter(Boolean).slice(0, 3);
    cp = { ok: false, off: 0, message: "This coupon works only on " + (names.length ? names.join(", ") : "selected products") + "." };
  } else if (coupon && giftOnly) cp = { ok: false, off: 0, message: "Coupons and gift cards can't be used to buy gift cards." };
  else if (coupon) cp = applyCoupon(coupon.c, eligible, today, subtotal - giftCards);
  if (cp && cp.ok && only) cp.message += " on selected products";
  const couponOff = cp && cp.ok ? Math.min(cp.off, subtotal - giftCards - bulkOff) : 0;
  if (cp && cp.ok) cp.off = couponOff;
  const afterOff = subtotal - bulkOff - couponOff;
  const freeShip = shop.freeShipAbove > 0 && afterOff >= shop.freeShipAbove;
  // gift cards are sent as a code, so a cart of only gift cards has no shipping, packaging or extras
  const shipping = things.length && !freeShip ? shop.shipping : 0, packaging = things.length ? shop.packaging : 0;
  // gift wrap (+₹ from the shop settings) and a free printed message card
  const boxOn = !!(shop.giftBox && shop.giftBox.on), wrapOn = shop.giftWrapOn !== false;
  const g = gift && things.length ? { box: boxOn && !!gift.box, wrap: wrapOn && !!gift.wrap && !(boxOn && gift.box), message: clean(gift.message, 160).replace(/https?:\/\/\S+/gi, "") } : { box: false, wrap: false, message: "" };
  const giftWrap = g.wrap ? (shop.giftWrap == null ? 49 : shop.giftWrap) : 0, giftBox = g.box ? shop.giftBox.price || 0 : 0;
  const ex = shop.express && shop.express.on && opts.express && things.length ? shop.express : null, express = ex ? ex.price || 0 : 0;
  const fg = shop.freeGift && shop.freeGift.on && things.length ? { text: shop.freeGift.text, above: shop.freeGift.above, earned: afterOff >= shop.freeGift.above, more: Math.max(0, shop.freeGift.above - afterOff) } : null;
  const total = Math.max(0, afterOff + shipping + packaging + giftWrap + giftBox + express);
  return { lines: lines, problems: problems, count: lines.reduce((a, l) => a + l.qty, 0), mrp: mrpTotal, subtotal: subtotal, saved: mrpTotal - subtotal,
    coupon: coupon ? { code: coupon.code, ok: !!(cp && cp.ok), off: couponOff, message: cp ? cp.message : "" } : null,
    shipping: shipping, packaging: packaging, giftWrap: giftWrap, giftWrapPrice: shop.giftWrap == null ? 49 : shop.giftWrap, gift: g, freeShipAbove: shop.freeShipAbove || 0, total: total,
    bulk: bulkOff ? { off: bulkOff, pct: bulkPct } : null, nextTier: nextTier ? { min: nextTier.min, pct: nextTier.pct, more: nextTier.min - cartPcs } : null,
    giftWrapOn: wrapOn, giftBox: giftBox, giftBoxPrice: boxOn ? shop.giftBox.price || 0 : null, freeGift: fg,
    express: express, expressOffer: shop.express && shop.express.on ? { price: shop.express.price, days: shop.express.days, picked: !!ex } : null, deliveryDays: ex ? ex.days : shop.deliveryDays || 10, advance: Math.ceil(total * shop.advancePct / 100), advancePct: shop.advancePct,
    // cash on delivery: a small token now, the rest to the courier (only up to codMax, and when the advance is less than the total)
    giftOnly: giftOnly, giftCards: giftCards,
    cod: shop.cod && !giftCards && total > (shop.codAdvance || 99) && total <= (shop.codMax || 5000) ? { now: shop.codAdvance || 99, later: total - (shop.codAdvance || 99) } : null };
}
function photoUrl(id) { return "https://drive.google.com/file/d/" + id + "/view"; }
/* A customer's photo for a personalised product, sent from the product page before checkout.
   Saved privately (only the MakeMeProto account can open it) under Customer photos/<month>; the browser keeps only the file id. */
const PHOTO_EXT = { jpg: 1, jpeg: 1, png: 1, webp: 1, heic: 1 };
function checkPhoto(b, maxMb) {
  const name = String(b.name || "photo.jpg"), ext = name.toLowerCase().split(".").pop(), data = String(b.data || "");
  if (b.website) return { ok: false, error: "spam", silent: true };
  if (!PHOTO_EXT[ext]) return { ok: false, error: "filetype", message: "Please choose a photo (JPG, PNG, WEBP or HEIC)." };
  if (!data || !/^[A-Za-z0-9+/=\s]+$/.test(data)) return { ok: false, error: "file", message: "That photo didn't come through. Please try again." };
  const bytes = Math.floor(data.replace(/\s/g, "").length * 3 / 4);
  if (bytes > maxMb * 1048576) return { ok: false, error: "filesize", message: "That photo is bigger than " + maxMb + " MB." };
  return { ok: true, ext: ext, name: safeName(name), bytes: bytes };
}
function customerPhoto_(b) {
  const c = checkPhoto(b, 12);
  if (c.silent) return { ok: true, id: "x".repeat(28) };
  if (!c.ok) return c;
  const cache = CacheService.getScriptCache(), props = PropertiesService.getScriptProperties();
  const mk = "ph" + Math.floor(Date.now() / 60000), perMin = Number(cache.get(mk) || 0);
  if (perMin >= 12) return { ok: false, error: "busy", message: "Lots of uploads right now. Please try again in a minute." };
  const day = Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyyMMdd"), used = JSON.parse(props.getProperty("photoday") || "{}");
  const today = used.d === day ? used : { d: day, mb: 0 };
  if (today.mb + c.bytes / 1048576 > 300 || driveFull_()) return { ok: false, error: "day-limit", message: "Photo uploads are paused for today. Please send your photo on WhatsApp after ordering." };
  const raw = Utilities.base64Decode(String(b.data).replace(/\s/g, ""));
  if (!looksLike(c.ext, raw.slice(0, 2048), raw.length)) return { ok: false, error: "file", message: "That file doesn't look like a photo." };
  cache.put(mk, String(perMin + 1), 120);
  today.mb += raw.length / 1048576; props.setProperty("photoday", JSON.stringify(today));
  const root = DriveApp.getFolderById(props.getProperty("FOLDER_ID"));
  const folder = child_(child_(root, "Customer photos"), Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM"));
  const file = folder.createFile(Utilities.newBlob(raw, mimeFor_(c.ext), Utilities.formatDate(new Date(), "Asia/Kolkata", "dd MMM HH:mm") + " · " + clean(b.product, 40) + " · " + c.name));
  return { ok: true, id: file.getId() };
}
// pure: the customer and address at checkout
function checkCheckout(b) {
  const c = b.customer || {}, a = b.address || {}, bad = (error, message) => ({ ok: false, error: error, message: message });
  const name = clean(c.name, 80), phone = digits(c.phone), email = String(c.email || "").trim();
  if (!name || name.length < 2) return bad("name", "Please add your full name.");
  if (!validPhone(phone)) return bad("phone", "Please add a valid 10-digit mobile number.");
  if (email && !validEmail(email)) return bad("email", "That email doesn't look right.");
  const addr = { line1: clean(a.line1, 120), line2: clean(a.line2, 120), landmark: clean(a.landmark, 80), city: clean(a.city, 60), state: clean(a.state, 40), pincode: digits(a.pincode) };
  if (addr.line1.length < 3) return bad("line1", "Please add your house / flat number and building.");
  if (addr.line2.length < 3) return bad("line2", "Please add your street or area.");
  if (!addr.city) return bad("city", "Please add your city.");
  if (!addr.state) return bad("state", "Please pick your state.");
  if (!/^[1-9]\d{5}$/.test(addr.pincode)) return bad("pincode", "Please add a valid 6-digit pincode.");
  if (["full", "advance", "cod"].indexOf(String(b.pay)) < 0) return bad("pay", "Choose how much to pay now.");
  if (!b.agree) return bad("agree", "Please accept the refund & cancellation policy.");
  return { ok: true, customer: { name: name, phone: phone, email: email }, address: addr, pay: String(b.pay) };
}
function addressText(a, name, phone) {
  return [name, a.line1, a.line2, a.landmark ? "Near " + a.landmark : "", a.city + ", " + a.state + " " + a.pincode, phone ? "Phone " + phone : ""].filter(Boolean).join("\n");
}
// pure: the shop part of a Quotes row, for Track order (nothing for orders that didn't come from the checkout)
function shopTrack(row) {
  const parse = (v) => { try { return JSON.parse(String(v || "")); } catch (e) { return null; } };
  const items = parse(row[24]), amounts = parse(row[25]), pay = parse(row[28]) || {};
  if (!Array.isArray(items)) return null;
  const paid = Number(pay.paid) || 0, total = Number(amounts && amounts.total) || 0;
  return { items: items.map((l) => ({ id: l.id || "", slug: l.slug || "", title: l.title, thumb: l.thumb, option: l.option, size: l.size, material: l.material, colour: l.colour, text: l.text, textLabel: l.textLabel, note: l.note, qty: l.qty, total: l.total })),
    amounts: amounts, cod: !!(amounts && amounts.pay === "cod"), address: String(row[26] || ""), paid: paid, due: Math.max(0, total - paid), payment: pay.status || "pending", method: pay.method || "", giftCards: pay.status === "paid" && Array.isArray(pay.giftCards) ? pay.giftCards : [], referral: pay.status === "paid" ? String(pay.referral || "") : "", paymentId: String(pay.id || ""), paidAt: String(pay.at || "") };
}

function rzpKeys_() {
  const p = PropertiesService.getScriptProperties();
  return { id: String(p.getProperty("RZP_KEY_ID") || "").trim(), secret: String(p.getProperty("RZP_KEY_SECRET") || "").trim() };
}
// online payment works when both keys are set; a test key only on the test sites
function onlinePay_(b) {
  const set = shopSettings_();
  if (set.online === false || pausedNow(set.paused, new Date())) return { on: false };
  const k = rzpKeys_();
  if (!k.id || !k.secret) return { on: false };
  const test = /^rzp_test_/.test(k.id), live = /^https:\/\/(www\.)?makemeproto\.(com|in)\//.test(String(b.base || ""));
  if (test && live) return { on: false };
  return { on: true, keyId: k.id, test: test };
}
function rzp_(method, path, payload) {
  const k = rzpKeys_(), opts = { method: method, muteHttpExceptions: true, headers: { Authorization: "Basic " + Utilities.base64Encode(k.id + ":" + k.secret) } };
  if (payload) { opts.contentType = "application/json"; opts.payload = JSON.stringify(payload); }
  const res = UrlFetchApp.fetch("https://api.razorpay.com/v1" + path, opts), code = res.getResponseCode();
  let body = {}; try { body = JSON.parse(res.getContentText()); } catch (e) { /* not JSON */ }
  return { ok: code >= 200 && code < 300, code: code, body: body };
}
// Test coupons: work only while Razorpay test keys are set, so they can never reach a real order
const TEST_COUPONS = [
  ["TEST10", "%", 10, 500, 300, "", "", "yes", "Test: 10% off, up to ₹300, on ₹500+"],
  ["TEST200", "₹", 200, 999, 0, "", "", "yes", "Test: ₹200 off on ₹999+"],
  ["TESTBIG", "%", 90, 0, 0, "", "", "yes", "Test: 90% off, for a cheap test payment"],
];
// While testing, show a sample shipping and packaging charge until the real ones are set in SHOP
function shopCfg_(test) { const s = shopSettings_(); return test && !s.shipping && !s.packaging ? Object.assign({}, s, { shipping: 99, packaging: 49 }) : s; }
function couponFor_(ss, code) {
  code = String(code || "").trim().toUpperCase().slice(0, 30);
  if (!code) return null;
  if (/^rzp_test_/.test(rzpKeys_().id)) { const t = TEST_COUPONS.find((v) => v[0] === code); if (t) return { code: code, c: couponOut(t), row: 0 }; }
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.coupons), last = sh ? sh.getLastRow() : 0;
  if (last < 2) return { code: code, c: null, row: 0 };
  const vals = sh.getRange(2, 1, last - 1, ADMIN_TABS.coupons.length).getValues();
  const i = vals.findIndex((v) => String(v[0]).trim().toUpperCase() === code);
  return { code: code, c: i >= 0 ? couponOut(vals[i]) : null, row: i >= 0 ? i + 2 : 0 };
}
function shopProducts_() { const r = products_(); return (r && r.products) || []; }
// has this phone number already paid for an order with this coupon?
function usedCoupon_(ss, code, phone) {
  const sh = ss.getSheetByName(TAB_TITLES.quote), last = sh ? sh.getLastRow() : 0;
  if (last < 2) return false;
  const v = sh.getRange(2, 1, last - 1, TABS.quote.length).getValues();
  return v.some((r) => {
    if (digits(r[4]).slice(-10) !== String(phone).slice(-10)) return false;
    try { const pay = JSON.parse(String(r[28] || "")); return pay && pay.status === "paid" && String(pay.coupon || "").toUpperCase() === code; } catch (e) { return false; }
  });
}

/* ---- coupons, managed from the app ---- */
function couponJson_(c, row) {
  const d = c.till ? Utilities.formatDate(c.till, "Asia/Kolkata", "yyyy-MM-dd") : "";
  return { code: c.code, type: c.gift ? "gift" : c.type, value: c.value, min: c.min, max: c.max, till: d, uses: c.uses, active: c.active, note: c.note, used: c.used, products: c.products, once: c.once, show: c.show };
}
function adminCoupons_(ss) {
  ensureHeaders_(ss);
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.coupons), last = sh.getLastRow();
  const list = last < 2 ? [] : sh.getRange(2, 1, last - 1, ADMIN_TABS.coupons.length).getValues().filter((v) => String(v[0]).trim()).map((v) => couponJson_(couponOut(v)));
  return { ok: true, coupons: list };
}
// pure: tidy what the app sends for one coupon
function checkCoupon(d) {
  d = d || {};
  const code = String(d.code || "").trim().toUpperCase(), bad = (error, message) => ({ ok: false, error: error, message: message });
  if (!/^[A-Z0-9]{3,20}$/.test(code)) return bad("code", "Use 3 to 20 letters or numbers for the code, like WELCOME10.");
  const type = d.type === "%" ? "%" : d.type === "gift" ? "gift" : "₹", value = Math.round(Number(d.value) || 0);
  if (!(value > 0)) return bad("value", "Add how much the coupon takes off.");
  if (type === "%" && value > 90) return bad("value", "A % coupon can take off at most 90%.");
  const till = String(d.till || "").trim();
  if (till && !/^\d{4}-\d{2}-\d{2}$/.test(till)) return bad("till", "Pick a valid end date.");
  const uses = d.uses === null || d.uses === "" || d.uses === undefined ? "" : Math.max(0, Math.round(Number(d.uses) || 0));
  const products = (Array.isArray(d.products) ? d.products : []).map((x) => String(x || "").trim()).filter((x) => /^[\w-]{1,20}$/.test(x)).slice(0, 50);
  return { ok: true, row: [code, type === "%" ? "%" : type === "gift" ? "Gift card" : "₹", value, Math.max(0, Math.round(Number(d.min) || 0)) || "", type === "%" ? Math.max(0, Math.round(Number(d.max) || 0)) || "" : "",
    till, uses, d.active === false ? "No" : "Yes", clean(d.note, 120), null, products.join(", "), d.once ? "Yes" : "", d.show && type !== "gift" ? "Yes" : ""] };
}
function adminSaveCoupon_(ss, d) {
  const c = checkCoupon(d);
  if (!c.ok) return c;
  ensureHeaders_(ss);
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.coupons), code = c.row[0], original = String(d.original || "").trim().toUpperCase();
  const rowOf = (x) => { const last = sh.getLastRow(); if (last < 2 || !x) return 0;
    const i = sh.getRange(2, 1, last - 1, 1).getValues().findIndex((v) => String(v[0]).trim().toUpperCase() === x); return i < 0 ? 0 : i + 2; };
  if (TEST_COUPONS.some((t) => t[0] === code)) return { ok: false, error: "code", message: code + " is kept for testing. Pick another code." };
  const at = rowOf(original || code), clash = rowOf(code);
  if (clash && clash !== at) return { ok: false, error: "code", message: code + " already exists." };
  if (!original && at) return { ok: false, error: "code", message: code + " already exists." };
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    if (at) { c.row[9] = sh.getRange(at, 10).getValue() || 0; sh.getRange(at, 1, 1, c.row.length).setValues([c.row.map(cell)]); }
    else { c.row[9] = 0; sh.appendRow(c.row.map(cell)); }
  } finally { lock.releaseLock(); }
  const r = rowOf(code);
  return { ok: true, coupon: couponJson_(couponOut(sh.getRange(r, 1, 1, ADMIN_TABS.coupons.length).getValues()[0])) };
}
function adminDeleteCoupon_(ss, d) {
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.coupons), code = String(d && d.code || "").trim().toUpperCase(), last = sh ? sh.getLastRow() : 0;
  if (last < 2 || !code) return { ok: false, error: "notfound", message: "That coupon wasn't found." };
  const i = sh.getRange(2, 1, last - 1, 1).getValues().findIndex((v) => String(v[0]).trim().toUpperCase() === code);
  if (i < 0) return { ok: false, error: "notfound", message: "That coupon wasn't found." };
  sh.deleteRow(i + 2);
  return { ok: true };
}

// Show the coupon box only when the owner allows it and a coupon is live (test mode always shows it, with the test coupons)
function couponBoxOn_(ss, set, test) {
  if (set.couponBox === false) return false;
  if (test) return true;
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.coupons), last = sh ? sh.getLastRow() : 0;
  if (last < 2) return false;
  return sh.getRange(2, 1, last - 1, ADMIN_TABS.coupons.length).getValues().some((v) => {
    const c = couponOut(v);
    return !!c.code && c.active && (!c.till || c.till.getTime() >= Date.now() - 86400000);
  });
}
// the delivery charge for one state: its band if it has one, never more than the cap (SHOP.shipping)
function shipFor_(cfg, state) {
  const band = (cfg.shipBands || []).find((x) => (x.states || []).indexOf(String(state || "")) >= 0);
  const amt = band ? Math.min(Number(band.amount) || 0, Number(cfg.shipping) || 0) : Number(cfg.shipping) || 0;
  return Object.assign({}, cfg, { shipping: amt });
}
function cartQuote_(b) {
  try {
    const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
    ensureHeaders_(ss);
    const pay = onlinePay_(b);
    const priced = priceCart(b.items, shopProducts_(), couponFor_(ss, b.coupon), shipFor_(shopCfg_(pay.test), b.state), new Date(), b.gift, { express: !!b.express });
    const set = shopSettings_(), below = set.minOnline > 0 && priced.total < set.minOnline;
    return Object.assign({ ok: true, online: pay.on && !below, testMode: !!pay.test, paused: pausedNow(set.paused, new Date()), minOnline: below ? set.minOnline : 0, couponBox: couponBoxOn_(ss, shopSettings_(), pay.test) }, priced);
  } catch (e) { console.error(e); return { ok: false, error: "server", message: "Couldn't load prices. Please try again." }; }
}

function checkout_(b) {
  if (b.website) return { ok: false, error: "spam", message: "Please try again." };
  const c = checkCheckout(b);
  if (!c.ok) return c;
  const pay = onlinePay_(b);
  if (!pay.on) return pausedNow(shopSettings_().paused, new Date()) ? { ok: false, error: "paused", message: "We're on a short break and not taking new orders right now. Please check back soon." }
    : { ok: false, error: "offline", message: "Online payment isn't available right now. Please order on WhatsApp." };
  const cache = CacheService.getScriptCache(), key = "co" + c.customer.phone.slice(-10), n = Number(cache.get(key) || 0);
  if (n >= 8) return { ok: false, error: "slow-down", message: "Too many tries. Please wait a while or order on WhatsApp." };
  cache.put(key, String(n + 1), 3600);

  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  ensureHeaders_(ss);
  const cp = couponFor_(ss, b.coupon);
  const priced = priceCart(b.items, shopProducts_(), cp, shipFor_(shopCfg_(pay.test), (c.address || {}).state), new Date(), b.gift, { express: !!b.express });
  const minOnline = shopSettings_().minOnline || 0;
  if (minOnline > 0 && priced.total < minOnline) return { ok: false, error: "min", message: "Online payment is for orders of ₹" + minOnline + " or more. Add a little more, or order on WhatsApp." };
  if (!priced.lines.length) return { ok: false, error: "empty", message: "Your cart is empty or its items are no longer in the shop." };
  if (priced.problems.length) return { ok: false, error: "changed", message: "Some items in your cart changed. Please check your cart again.", problems: priced.problems };
  if (b.coupon && !(priced.coupon && priced.coupon.ok)) return { ok: false, error: "coupon", message: (priced.coupon && priced.coupon.message) || "That coupon can't be used." };
  if (cp && cp.c && cp.c.once && priced.coupon && priced.coupon.ok && usedCoupon_(ss, cp.code, c.customer.phone))
    return { ok: false, error: "coupon", message: cp.code + " can be used once per customer, and this number has used it already." };
  if (Number(b.expectTotal) && Math.round(Number(b.expectTotal)) !== Math.round(priced.total)) return { ok: false, error: "changed", message: "Prices changed since you opened checkout. Please check the new total." };
  if (c.pay === "cod" && !priced.cod) return { ok: false, error: "cod", message: "Cash on delivery isn't available for this order. Please pay online." };
  if (c.pay !== "full" && priced.giftCards) return { ok: false, error: "pay", message: "Orders with a gift card are paid in full." };
  if (cp && cp.c && referralOwner(cp.c) && referralOwner(cp.c) === c.customer.phone.slice(-10)) return { ok: false, error: "coupon", message: "That's your own referral code. Share it with a friend instead 🙂" };
  const amount = c.pay === "advance" ? priced.advance : c.pay === "cod" ? priced.cod.now : priced.total;
  if (!(amount >= 1)) return { ok: false, error: "amount", message: "This order total can't be paid online." };

  const ref = makeRef("Q");
  const order = rzp_("post", "/orders", { amount: Math.round(amount * 100), currency: "INR", receipt: ref, notes: { ref: ref, phone: c.customer.phone.slice(-10), pay: c.pay } });
  if (!order.ok || !order.body.id) { logProblem_("Razorpay order failed for " + ref, JSON.stringify(order.body).slice(0, 400)); return { ok: false, error: "gateway", message: "The payment page couldn't open. Please try again in a minute." }; }

  const when = Utilities.formatDate(new Date(), "Asia/Kolkata", "dd MMM yyyy, HH:mm");
  const L = priced.lines, uniq = (k) => [...new Set(L.map((l) => l[k]).filter(Boolean))].join(", ");
  const notes = ["🛒 Website checkout, " + L.length + (L.length === 1 ? " item:" : " items:")].concat(L.map((l, i) => (i + 1) + ". " + l.title + (l.gift ? " (gift card for " + (l.to || "them") + (l.message ? ", message: “" + l.message + "”" : "") + ")" : "") +
    [l.option, l.size && "Head " + l.size, l.material, l.colour, l.text && (l.textLabel || "Name") + ": " + l.text].filter(Boolean).map((x) => " · " + x).join("") +
    " × " + l.qty + " = ₹" + l.total + (l.note ? "\n   ✏️ " + l.note : "") + (l.photo ? "\n   📷 Photo: " + photoUrl(l.photo) : ""))).join("\n") +
    (priced.gift.wrap ? "\n🎁 Gift wrap (+₹" + priced.giftWrap + ")" : "") + (priced.gift.box ? "\n🎁 GIFT BOX (+₹" + priced.giftBox + ")" : "") +
    (priced.bulk ? "\n📦 Bulk discount " + priced.bulk.pct + "% (−₹" + priced.bulk.off + ")" : "") + (priced.express ? "\n⚡ EXPRESS DELIVERY: about " + priced.deliveryDays + " days (+₹" + priced.express + ")" : "") +
    (priced.freeGift && priced.freeGift.earned ? "\n🎉 FREE GIFT to include: " + priced.freeGift.text : "") + (priced.gift.message ? "\n💌 Message card: “" + priced.gift.message + "”" : "") +
    (c.pay === "cod" ? "\n💵 CASH ON DELIVERY: ₹" + priced.cod.now + " paid online, collect ₹" + priced.cod.later + " from the customer on delivery" : "");
  const amounts = { mrp: priced.mrp, subtotal: priced.subtotal, saved: priced.saved, coupon: priced.coupon && priced.coupon.ok ? { code: priced.coupon.code, off: priced.coupon.off } : null,
    shipping: priced.shipping, packaging: priced.packaging, giftWrap: priced.giftWrap, gift: priced.gift.wrap || priced.gift.box || priced.gift.message ? priced.gift : null, total: priced.total, payNow: amount, pay: c.pay,
    giftBox: priced.giftBox, bulk: priced.bulk, express: priced.express, days: priced.deliveryDays, freeGift: priced.freeGift && priced.freeGift.earned ? priced.freeGift.text : "" };
  const sh = ss.getSheetByName(TAB_TITLES.quote);
  const row = [when, ref, "New", cell(c.customer.name), cell(c.customer.phone), cell(uniq("material")), "", cell(uniq("colour")), String(priced.count), "", cell(uniq("size")),
    "₹" + priced.total, cell(notes), "", cell(clean(b.source, 80) + " · checkout"), "Waiting for your online payment.", "", "", "", "",
    "", "Website", when, "Checkout started (₹" + amount + " to pay)",
    JSON.stringify(L), JSON.stringify(amounts), cell(addressText(c.address, c.customer.name, c.customer.phone)), cell(c.customer.email),
    JSON.stringify({ status: "pending", order: order.body.id, amount: amount, coupon: amounts.coupon ? amounts.coupon.code : "" })];
  sh.appendRow(row);
  return { ok: true, ref: ref, keyId: pay.keyId, order: order.body.id, amount: Math.round(amount * 100), currency: "INR", testMode: !!pay.test };
}

function paymentDone_(b) {
  const ref = String(b.ref || "").trim().toUpperCase(), phone = digits(b.phone).slice(-10);
  const oid = String(b.razorpay_order_id || ""), pid = String(b.razorpay_payment_id || ""), sig = String(b.razorpay_signature || "");
  if (!/^Q-\d{4}-[A-Z0-9]{3}$/.test(ref) || !oid || !pid || !sig) return { ok: false, error: "bad", message: "Payment details are missing." };
  const k = rzpKeys_();
  if (!k.secret) return { ok: false, error: "offline", message: "Payments aren't set up." };
  const expect = Utilities.computeHmacSha256Signature(oid + "|" + pid, k.secret).map((x) => ("0" + ((x + 256) % 256).toString(16)).slice(-2)).join("");
  if (expect !== sig) { logProblem_("Bad payment signature for " + ref, pid); return { ok: false, error: "signature", message: "We couldn't verify this payment. If money was taken, WhatsApp us your order number." }; }

  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
    const sh = ss.getSheetByName(TAB_TITLES.quote), rowN = findRow_(sh, 2, ref);
    if (!rowN) return { ok: false, error: "notfound", message: "Order not found." };
    const v = sh.getRange(rowN, 1, 1, TABS.quote.length).getValues()[0];
    if (digits(v[4]).slice(-10) !== phone) return { ok: false, error: "notfound", message: "Order not found." };
    let pay = {}; try { pay = JSON.parse(String(v[28] || "{}")); } catch (e) { pay = {}; }
    if (pay.order !== oid) return { ok: false, error: "order", message: "This payment doesn't belong to this order." };
    if (pay.status === "paid") return { ok: true, ref: ref, already: true };

    let p = rzp_("get", "/payments/" + encodeURIComponent(pid));
    if (p.ok && p.body.status === "authorized") p = rzp_("post", "/payments/" + encodeURIComponent(pid) + "/capture", { amount: p.body.amount, currency: "INR" });
    if (p.ok && Math.round(Number(p.body.amount)) !== Math.round(Number(pay.amount) * 100)) { logProblem_("Payment amount mismatch for " + ref, p.body.amount + " vs " + pay.amount); return { ok: false, error: "amount", message: "The amount paid doesn't match this order. WhatsApp us your order number and we'll sort it out." }; }
    if (!p.ok || p.body.status !== "captured" || p.body.order_id !== oid) { logProblem_("Payment not captured for " + ref, JSON.stringify(p.body).slice(0, 400)); return { ok: false, error: "capture", message: "Your payment is still processing. We'll confirm it on WhatsApp shortly." }; }

    const paid = Math.round(p.body.amount) / 100, method = String(p.body.method || "online");
    let amounts = {}; try { amounts = JSON.parse(String(v[25] || "{}")); } catch (e) { amounts = {}; }
    const due = Math.max(0, (Number(amounts.total) || paid) - paid);
    const now = new Date(), when = Utilities.formatDate(now, "Asia/Kolkata", "dd MMM yyyy, HH:mm");
    const by = addDaysSkipping(now, Number(amounts.days) || shopSettings_().deliveryDays || SHOP.deliveryDays, siteSettings_().holidays);   // closed days don't count
    sh.getRange(rowN, 3).setValue("Confirmed"); statusTime_(sh, rowN, "Confirmed");
    sh.getRange(rowN, 16).setValue("Payment of ₹" + paid + " received" + (due ? " (₹" + due + " to pay before dispatch)" : "") + ". Thank you! We'll start printing your order soon.");
    sh.getRange(rowN, 19).setValue(Utilities.formatDate(by, "Asia/Kolkata", "d MMM yyyy"));
    sh.getRange(rowN, 22, 1, 3).setValues([["Website", when, "Paid online ₹" + paid + " (" + method + ")"]]);
    sh.getRange(rowN, 29).setValue(JSON.stringify(Object.assign(pay, { status: "paid", paid: paid, id: pid, method: method, at: when })));

    const ps = ss.getSheetByName(ADMIN_TAB_TITLES.payments);
    ps.appendRow([shortId_("P"), Utilities.formatDate(now, "Asia/Kolkata", "yyyy-MM-dd"), paid, ref, cell(String(v[3])), digits(v[4]).slice(-10),
      due ? "Advance" : "Full payment", "Razorpay · " + method, "Online checkout · " + pid, "website", stamp_(), ""]);
    ps.getRange(ps.getLastRow(), 2).setNumberFormat("dd MMM yyyy");

    let items = []; try { items = JSON.parse(String(v[24] || "[]")); } catch (e) { items = []; }
    const extra = afterPaid_(ss, { ref: ref, name: String(v[3]), phone: phone, email: String(v[27] || ""), coupon: pay.coupon, couponOff: amounts.coupon ? Number(amounts.coupon.off) || 0 : 0, items: items });
    if (extra.giftCards.length || extra.referral) sh.getRange(rowN, 29).setValue(JSON.stringify(Object.assign(pay, { status: "paid", paid: paid, id: pid, method: method, at: when, giftCards: extra.giftCards, referral: extra.referral })));
    items.filter((l) => l.id !== GIFT_ID).forEach((l) => countProductOrder_(String(l.id)));
    shopOrderEmails_(ss, { ref: ref, name: String(v[3]), phone: String(v[4]), email: String(v[27] || ""), items: items, amounts: amounts, paid: paid, due: due,
      method: method, address: String(v[26] || ""), expected: Utilities.formatDate(by, "Asia/Kolkata", "EEE d MMM yyyy"), base: siteBase_(b) });
    return { ok: true, ref: ref, paid: paid, due: due, giftCards: extra.giftCards, referral: extra.referral };
  } finally { lock.releaseLock(); }
}

/* ---- after a website order is paid: use up its coupon or gift card, make gift card codes, give the customer a referral code,
   and reward whoever referred them ---- */
// pure: the phone a referral code belongs to ("" when it isn't one)
function referralOwner(c) { const m = String(c && c.note || "").match(/^Referral code of (\d{10})/); return m ? m[1] : ""; }
// pure: a short code nobody can guess, e.g. GIFT7KQ2M9XH (no 0/O/1/I)
function randomCode(prefix, n) { const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let s = String(prefix || ""); for (let i = 0; i < n; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
function couponCodes_(cs) { const last = cs.getLastRow(); return last < 2 ? [] : cs.getRange(2, 1, last - 1, ADMIN_TABS.coupons.length).getValues(); }
function afterPaid_(ss, o) {
  const cs = ss.getSheetByName(ADMIN_TAB_TITLES.coupons), out = { giftCards: [], referral: "" };
  const all = couponCodes_(cs), taken = (code) => all.some((v) => String(v[0]).trim().toUpperCase() === code);
  const newCode = (prefix, n) => { let c; do c = randomCode(prefix, n); while (taken(c)); all.push([c]); return c; };
  const inMonths = (m) => { const d = new Date(); d.setMonth(d.getMonth() + m); return Utilities.formatDate(d, "Asia/Kolkata", "yyyy-MM-dd"); };
  try {
    // 1. the coupon or gift card used on this order
    if (o.coupon) { const cp = couponFor_(ss, o.coupon); if (cp && cp.row && cp.c) {
      if (cp.c.gift) { const left = Math.max(0, cp.c.value - o.couponOff); cs.getRange(cp.row, 3).setValue(left); if (!left) cs.getRange(cp.row, 8).setValue("No"); }
      else if (cp.c.uses !== null) cs.getRange(cp.row, 7).setValue(Math.max(0, cp.c.uses - 1));
      cs.getRange(cp.row, 10).setValue((Number(cs.getRange(cp.row, 10).getValue()) || 0) + 1);
      // 2. a friend used a referral code: ₹100 back for the person who shared it
      const owner = referralOwner(cp.c);
      if (owner && owner !== o.phone) {
        const reward = newCode("THANKS", 6);
        cs.appendRow([reward, "₹", REFER_OFF, "", "", inMonths(6), 1, "Yes", "Referral reward for " + owner + " (friend " + clean(o.name, 30) + ", " + o.ref + ")", 0, "", "Yes", ""].map(cell));
        try { if (SETTINGS.notifyEmail) MailApp.sendEmail(SETTINGS.notifyEmail, "🎁 Referral reward: send " + reward + " to " + owner,
          clean(o.name, 30) + " ordered (" + o.ref + ") with " + cp.code + ". Send the person who referred them their ₹" + REFER_OFF + " code:\n\nhttps://wa.me/91" + owner + "?text=" +
          encodeURIComponent("Thank you for sharing MakeMeProto! 🎉 Your friend just ordered, so here's ₹" + REFER_OFF + " off your next order: " + reward + " (valid 6 months).")); } catch (e) { /* quota */ }
      }
    } }
    // 3. gift cards bought: one code per card, valid a year, the value is the balance
    (o.items || []).filter((l) => l.id === GIFT_ID).forEach((l) => { for (let i = 0; i < (Number(l.qty) || 1); i++) {
      const code = newCode("GIFT", 8);
      cs.appendRow([code, "Gift card", Number(l.amount) || Number(l.unit) || 0, "", "", inMonths(12), "", "Yes", "Gift card from " + clean(o.name, 30) + " (" + o.ref + ")" + (l.to ? " for " + l.to : ""), 0, "", "", ""].map(cell));
      out.giftCards.push({ code: code, amount: Number(l.amount) || Number(l.unit) || 0, to: l.to || "", from: l.from || "", message: l.message || "", till: inMonths(12) });
    } });
    // 4. every paying customer gets their own referral code (the same one each time)
    const mine = all.find((v) => v.length > 8 && referralOwner(couponOut(v)) === o.phone);
    if (mine) out.referral = String(mine[0]).trim().toUpperCase();
    else {
      const base = String(o.name || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 6) || "FRIEND";
      let code = base + String(Math.floor(10 + Math.random() * 90)); while (taken(code)) code = base + String(Math.floor(10 + Math.random() * 90));
      all.push([code]);
      cs.appendRow([code, "₹", REFER_OFF, REFER_MIN, "", "", "", "Yes", "Referral code of " + o.phone + " (" + clean(o.name, 30) + ")", 0, "", "Yes", ""].map(cell));
      out.referral = code;
    }
  } catch (e) { console.error("afterPaid", e); logProblem_("After-payment extras failed for " + o.ref, String(e)); }
  return out;
}

// one email to us, one to the customer (if they gave an email)
function shopOrderEmails_(ss, o) {
  const rupee = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
  const lines = o.items.map((l) => "• " + l.title + [l.option, l.size && "Head " + l.size, l.colour, l.text && (l.textLabel || "Name") + ": " + l.text].filter(Boolean).map((x) => " · " + x).join("") +
    " × " + l.qty + " = " + rupee(l.total) + (l.note ? "\n  Note: " + l.note : "")).join("\n");
  const a = o.amounts || {}, money = ["Subtotal: " + rupee(a.subtotal || 0), a.coupon ? "Coupon " + a.coupon.code + ": −" + rupee(a.coupon.off) : "", a.shipping ? "Shipping: " + rupee(a.shipping) : "",
    a.packaging ? "Packaging: " + rupee(a.packaging) : "", "Total: " + rupee(a.total || o.paid), "Paid now: " + rupee(o.paid) + " (" + o.method + ")", o.due ? "To pay before dispatch: " + rupee(o.due) : ""].filter(Boolean).join("\n");
  try {
    if (SETTINGS.notifyEmail) MailApp.sendEmail(SETTINGS.notifyEmail, "🛒 New paid order " + o.ref + " · " + rupee(o.paid),
      "New website order, paid online.\n\nOrder: " + o.ref + "\nCustomer: " + o.name + " · " + o.phone + (o.email ? " · " + o.email : "") + "\n\n" + lines + "\n\n" + money + "\n\nDeliver to:\n" + o.address + "\n\nExpected by: " + o.expected + "\nSheet: " + ss.getUrl());
  } catch (e) { logProblem_("Order email to us failed for " + o.ref, e); }
  if (!o.email) return;
  try {
    const track = o.base + "track.html?ref=" + encodeURIComponent(o.ref);
    const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
    const first = esc(o.name.split(/\s+/)[0] || "there");
    const rows = o.items.map((l) => `<tr><td style="padding:10px 0;border-bottom:1px dashed #d9d3c6"><b>${esc(l.title)}</b><br><span style="color:#6d6a63;font-size:13px">${esc([l.option, l.size && "Head " + l.size, l.colour, l.text && (l.textLabel || "Name") + ": " + l.text].filter(Boolean).join(" · "))}${l.note ? "<br>Note: " + esc(l.note) : ""}</span></td><td style="padding:10px 0;border-bottom:1px dashed #d9d3c6;text-align:right;white-space:nowrap">× ${l.qty}<br><b>${rupee(l.total)}</b></td></tr>`).join("");
    const html = `<div style="background:#F4F1EA;padding:24px 12px;font:15px/1.5 Arial,sans-serif;color:#141414"><div style="max-width:560px;margin:0 auto;background:#fffdf8;border:1px solid #d9d3c6;border-radius:18px;padding:28px">
      <p style="margin:0 0 4px;font:700 13px monospace;color:#c73f0c;letter-spacing:.1em">ORDER ${esc(o.ref)}</p>
      <h1 style="margin:0 0 8px;font-size:26px">Thank you, ${first}! 🎉</h1>
      <p style="margin:0 0 18px;color:#3a3a38">We've received your payment of <b>${rupee(o.paid)}</b>. Your order is confirmed and will be printed fresh for you in Ahmedabad. Expected by <b>${esc(o.expected)}</b>.</p>
      <table style="width:100%;border-collapse:collapse">${rows}</table>
      <p style="margin:16px 0 0;white-space:pre-line;color:#3a3a38">${esc(money)}</p>
      <p style="margin:16px 0 0;white-space:pre-line;color:#3a3a38"><b>Delivering to</b>\n${esc(o.address)}</p>
      <p style="margin:24px 0 0"><a href="${track}" style="display:inline-block;background:#FF5A1F;color:#fffdf8;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:999px">Track your order</a></p>
      <p style="margin:20px 0 0;font-size:13px;color:#6d6a63">Questions? WhatsApp us on +91 84870 72210 or reply to contact@makemeproto.com.<br>Damaged or doesn't fit? Tell us within 48 hours and we fix it free.</p>
    </div></div>`;
    MailApp.sendEmail({ to: o.email, subject: "Your MakeMeProto order " + o.ref + " is confirmed 🎉", body: "Thank you, " + o.name + "! Your order " + o.ref + " is confirmed.\n\n" + lines + "\n\n" + money + "\n\nTrack it: " + track, htmlBody: html });
  } catch (e) { logProblem_("Order email to customer failed for " + o.ref, e); }
}

/* =========================================================
   Payment links: the app sends a Razorpay link for an advance or a balance.
   The customer pays, lands on Track order, and the payment records itself
   (the app also asks Razorpay about open links, in case they closed the page).
   ========================================================= */
const PAYLINK_DAYS = 15;   // a link stops working after this many days
const PAYLINK_TYPES = ["Advance", "Balance", "Full payment"];
function payLinkOut_(r) {
  const v = r.v;
  return { id: txt_(v[0]), created: txt_(v[1]), ref: txt_(v[2]), amount: Number(v[3]) || 0, type: txt_(v[4]), url: txt_(v[5]),
    status: txt_(v[6]) || "created", by: whoName(v[7]), paidAt: txt_(v[8]), paymentId: txt_(v[9]) };
}
// pure
function checkPayLink(d) {
  const ref = String(d.ref || "").trim().toUpperCase(), amount = Math.round(Number(d.amount) * 100) / 100, type = String(d.type || "");
  if (!/^Q-\d{4}-[A-Z0-9]{3}$/.test(ref)) return { ok: false, error: "ref", message: "Pick the order first." };
  if (!(amount >= 1 && amount <= 500000)) return { ok: false, error: "amount", message: "Enter an amount between ₹1 and ₹5,00,000." };
  if (PAYLINK_TYPES.indexOf(type) < 0) return { ok: false, error: "type", message: "Pick Advance, Balance or Full payment." };
  return { ok: true, ref: ref, amount: amount, type: type };
}
// pure: Razorpay's signature for a payment link redirect
function payLinkSignedText(linkId, referenceId, status, paymentId) { return linkId + "|" + referenceId + "|" + status + "|" + paymentId; }
function hmacHex_(text, secret) { return Utilities.computeHmacSha256Signature(text, secret).map((x) => ("0" + ((x + 256) % 256).toString(16)).slice(-2)).join(""); }

function adminCreatePayLink_(ss, d, who) {
  const c = checkPayLink(d);
  if (!c.ok) return c;
  const k = rzpKeys_();
  if (!k.id || !k.secret) return { ok: false, error: "offline", message: "Razorpay isn't set up yet." };
  const sh = ss.getSheetByName(TAB_TITLES.quote), row = findRow_(sh, 2, c.ref);
  if (!row) return { ok: false, error: "notfound", message: "Order " + c.ref + " wasn't found." };
  const v = sh.getRange(row, 1, 1, TABS.quote.length).getValues()[0];
  if (/^(Cancelled|Refunded)$/.test(String(v[2]))) return { ok: false, error: "status", message: "This order is " + v[2] + ", so it can't take a payment." };
  const id = shortId_("L"), phone = digits(v[4]).slice(-10), email = validEmail(v[27]) ? String(v[27]).trim() : "";
  const customer = { name: String(v[3] || "Customer").slice(0, 80) };
  if (/^[6-9]\d{9}$/.test(phone)) customer.contact = "+91" + phone;
  if (email) customer.email = email;
  const r = rzp_("post", "/payment_links", {
    amount: Math.round(c.amount * 100), currency: "INR", accept_partial: false,
    description: c.type + " for MakeMeProto order " + c.ref, customer: customer,
    notify: { sms: false, email: false }, reminder_enable: false, reference_id: id,
    expire_by: Math.floor(Date.now() / 1000) + PAYLINK_DAYS * 86400,
    callback_url: SETTINGS.siteUrl.replace(/\/?$/, "/") + "track.html?ref=" + encodeURIComponent(c.ref), callback_method: "get",
    notes: { ref: c.ref, type: c.type } });
  if (!r.ok || !r.body.short_url) {
    logProblem_("Payment link failed for " + c.ref, JSON.stringify(r.body).slice(0, 400));
    return { ok: false, error: "gateway", message: (r.body && r.body.error && r.body.error.description) || "Razorpay didn't make the link. Try again." };
  }
  const ls = ss.getSheetByName(ADMIN_TAB_TITLES.paylinks);
  ls.appendRow([id, stamp_(), c.ref, c.amount, c.type, r.body.short_url, "created", whoLabel(who), "", "", r.body.id]);
  return { ok: true, link: payLinkOut_({ row: ls.getLastRow(), v: ls.getRange(ls.getLastRow(), 1, 1, ADMIN_TABS.paylinks.length).getValues()[0] }) };
}
// every open link, after asking Razorpay about the ones still waiting (a payment records itself here if the customer closed the page)
function adminPayLinks_(ss) {
  const open = rows_(ss, ADMIN_TAB_TITLES.paylinks, ADMIN_TABS.paylinks.length, 300).filter((r) => String(r.v[6]) === "created").slice(0, 15);
  open.forEach((r) => { try { syncPayLink_(ss, r.row); } catch (e) { console.error("paylink sync", e); } });
  return { ok: true, links: rows_(ss, ADMIN_TAB_TITLES.paylinks, ADMIN_TABS.paylinks.length, 300).map(payLinkOut_) };
}
function syncPayLink_(ss, row) {
  const ls = ss.getSheetByName(ADMIN_TAB_TITLES.paylinks), v = ls.getRange(row, 1, 1, ADMIN_TABS.paylinks.length).getValues()[0];
  if (!v[10] || String(v[6]) !== "created") return String(v[6]);
  const r = rzp_("get", "/payment_links/" + encodeURIComponent(v[10]));
  if (!r.ok) return "created";
  const st = String(r.body.status || "");
  if (st === "paid") {
    const p = (r.body.payments || []).filter((x) => x.status === "captured")[0];
    if (p) recordLinkPaid_(ss, row, String(p.payment_id));
    return "paid";
  }
  if (st === "expired" || st === "cancelled") ls.getRange(row, 7).setValue(st);
  return st || "created";
}
function adminCancelPayLink_(ss, d) {
  const ls = ss.getSheetByName(ADMIN_TAB_TITLES.paylinks), row = ls && d.id ? findRow_(ls, 1, d.id) : 0;
  if (!row) return { ok: false, error: "notfound", message: "That link wasn't found." };
  if (syncPayLink_(ss, row) === "paid") return { ok: false, error: "paid", message: "The customer has already paid this link. The payment is now in Money." };
  const v = ls.getRange(row, 1, 1, ADMIN_TABS.paylinks.length).getValues()[0];
  if (String(v[6]) === "created") {
    const r = rzp_("post", "/payment_links/" + encodeURIComponent(v[10]) + "/cancel");
    if (!r.ok) return { ok: false, error: "gateway", message: (r.body && r.body.error && r.body.error.description) || "Razorpay didn't cancel the link. Try again." };
    ls.getRange(row, 7).setValue("cancelled");
  }
  return adminPayLinks_(ss);
}
// the customer comes back from Razorpay to Track order with these in the address; the signature proves Razorpay sent them
function linkPaid_(b) {
  const pid = String(b.razorpay_payment_id || ""), lid = String(b.razorpay_payment_link_id || ""), rid = String(b.razorpay_payment_link_reference_id || "");
  const st = String(b.razorpay_payment_link_status || ""), sig = String(b.razorpay_signature || "");
  if (!pid || !lid || !rid || !sig) return { ok: false, error: "bad", message: "Payment details are missing." };
  const k = rzpKeys_();
  if (!k.secret) return { ok: false, error: "offline", message: "Payments aren't set up." };
  if (hmacHex_(payLinkSignedText(lid, rid, st, pid), k.secret) !== sig) { logProblem_("Bad payment link signature", pid); return { ok: false, error: "signature", message: "We couldn't check this payment. If money was taken, WhatsApp us your order number." }; }
  if (st !== "paid") return { ok: false, error: "status", message: "The payment wasn't completed. You can try the same link again." };
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  const ls = ss.getSheetByName(ADMIN_TAB_TITLES.paylinks), row = ls ? findRow_(ls, 1, rid) : 0;
  if (!row || String(ls.getRange(row, 11).getValue()) !== lid) return { ok: false, error: "notfound", message: "We couldn't find this payment link. WhatsApp us your order number." };
  return recordLinkPaid_(ss, row, pid);
}
// once per link: the payment goes into Payments, a New or Quote-sent order becomes Confirmed, and everyone is told
function recordLinkPaid_(ss, row, pid) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const ls = ss.getSheetByName(ADMIN_TAB_TITLES.paylinks), v = ls.getRange(row, 1, 1, ADMIN_TABS.paylinks.length).getValues()[0];
    const ref = String(v[2]);
    if (String(v[6]) === "paid") return { ok: true, already: true, ref: ref, amount: Number(v[3]) || 0 };
    const p = rzp_("get", "/payments/" + encodeURIComponent(pid));
    if (!p.ok || p.body.status !== "captured") return { ok: false, error: "capture", message: "Your payment is still processing. We'll confirm it on WhatsApp shortly." };
    if (Math.round(Number(p.body.amount)) !== Math.round(Number(v[3]) * 100)) {
      logProblem_("Payment link amount mismatch for " + ref, p.body.amount + " vs " + v[3]);
      return { ok: false, error: "amount", message: "The amount paid doesn't match. WhatsApp us your order number and we'll sort it out." };
    }
    const paid = Math.round(Number(p.body.amount)) / 100, method = String(p.body.method || "online");
    const sh = ss.getSheetByName(TAB_TITLES.quote), orow = findRow_(sh, 2, ref);
    const o = orow ? sh.getRange(orow, 1, 1, TABS.quote.length).getValues()[0] : null;
    const ps = ss.getSheetByName(ADMIN_TAB_TITLES.payments);
    ps.appendRow([shortId_("P"), Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM-dd"), paid, ref, cell(o ? String(o[3]) : ""), o ? digits(o[4]).slice(-10) : "",
      String(v[4]) || "Advance", "Razorpay · " + method, "Payment link · " + pid, "payment link", stamp_(), ""]);
    ps.getRange(ps.getLastRow(), 2).setNumberFormat("dd MMM yyyy");
    ls.getRange(row, 7).setValue("paid");
    ls.getRange(row, 9, 1, 2).setValues([[stamp_(), pid]]);
    let confirmed = false;
    if (orow) {
      if (/^(New|Quote sent)$/.test(String(o[2]))) {
        sh.getRange(orow, 3).setValue("Confirmed"); statusTime_(sh, orow, "Confirmed");
        sh.getRange(orow, 16).setValue("Payment of ₹" + paid + " received. Thank you! We'll start on your order soon.");
        if (!String(o[18]).trim()) sh.getRange(orow, 19).setValue(expectedBy(new Date(), DELIVERY_DAYS));
        confirmed = true;
      }
      sh.getRange(orow, 22, 1, 3).setValues([["Payment link", stamp_(), "Paid ₹" + paid + " online (" + method + ")" + (confirmed ? " · Status → Confirmed" : "")]]);
    }
    try { if (SETTINGS.notifyEmail) MailApp.sendEmail(SETTINGS.notifyEmail, "💸 ₹" + paid + " paid for " + ref + " (payment link)",
      (o ? String(o[3]) + " paid ₹" + paid + " by " + method + " for order " + ref + "." : "₹" + paid + " paid for " + ref + ".") + (confirmed ? "\nThe order is now Confirmed." : "") + "\n\nRazorpay payment: " + pid); } catch (e) { /* email quota */ }
    if (orow) {
      try { customerEmail_(orderOut_({ row: orow, v: sh.getRange(orow, 1, 1, TABS.quote.length).getValues()[0] }), "paid", { paid: paid, confirmed: confirmed }); }
      catch (e) { logProblem_("Payment email to customer failed for " + ref, e); }
    }
    return { ok: true, ref: ref, amount: paid, confirmed: confirmed };
  } finally { lock.releaseLock(); }
}

/* ---- emails to the customer about their order (only when they gave an email and the owners haven't turned these off) ---- */
// pure: subject, heading and message for one kind of update
function customerEmailText(o, kind, x) {
  const first = String(o.name || "").trim().split(/\s+/)[0] || "there", rupee = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
  x = x || {};
  if (kind === "paid") return { subject: "Payment received for your MakeMeProto order " + o.ref, head: "Thank you, " + first + "! 🙏",
    text: "We've received your payment of " + rupee(x.paid || 0) + " for order " + o.ref + "." + (x.confirmed ? " Your order is confirmed" + (o.expected ? " and expected by " + o.expected : "") + "." : "") };
  if (kind === "Confirmed") return { subject: "Your MakeMeProto order " + o.ref + " is confirmed 🎉", head: "Your order is confirmed, " + first + "!",
    text: "We'll start on it soon." + (o.expected ? " Expected by " + o.expected + "." : "") };
  if (kind === "Printing") return { subject: "Your MakeMeProto order " + o.ref + " is on the printer 🖨️", head: "It's printing, " + first + "!",
    text: "Your order is on the printer now, layer by layer." + (o.expected ? " Still on track for " + o.expected + "." : "") };
  if (kind === "Ready") return { subject: "Your MakeMeProto order " + o.ref + " passed quality check ✅", head: "Quality checked and packed, " + first + "!",
    text: "We've cleaned up your print, checked it against your order and packed it with care. It ships next." };
  if (kind === "Shipped") return { subject: "Your MakeMeProto order " + o.ref + " is on its way 🚚", head: "It's on its way, " + first + "!",
    text: o.courier ? "Shipped with " + o.courier + (o.tracking ? ", tracking number " + o.tracking : "") + "." : "Your order has been shipped." };
  if (kind === "Delivered") return { subject: "Your MakeMeProto order " + o.ref + " was delivered 😊", head: "Hope you love it, " + first + "!",
    text: "Your order has been delivered. Thank you for choosing MakeMeProto." };
  return null;
}
function customerEmail_(o, kind, x) {
  const to = String(o.email || "").trim();
  if (!validEmail(to)) return false;
  const st = opsSettings_();
  if (st.emailCustomers === false) return false;
  if (MailApp.getRemainingDailyQuota() < 5) return false;
  const t = customerEmailText(o, kind, x);
  if (!t) return false;
  const esc = (v) => String(v).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
  const track = SETTINGS.siteUrl.replace(/\/?$/, "/") + "track.html?ref=" + encodeURIComponent(o.ref);
  const review = kind === "Delivered" ? reviewUrl_(o.ref, reviewKey_(o.ref, o.phone)) : "";
  const note = kind !== "paid" && o.update ? o.update : "";
  const html = `<div style="background:#F4F1EA;padding:24px 12px;font:15px/1.5 Arial,sans-serif;color:#141414"><div style="max-width:560px;margin:0 auto;background:#fffdf8;border:1px solid #d9d3c6;border-radius:18px;padding:28px 24px">
      <p style="margin:0 0 4px;font:700 13px monospace;color:#c73f0c;letter-spacing:.1em">ORDER ${esc(o.ref)}</p>
      <h1 style="margin:0 0 8px;font-size:24px">${esc(t.head)}</h1>
      <p style="margin:0 0 14px;color:#3a3a38">${esc(t.text)}</p>
      ${note ? `<p style="margin:0 0 14px;padding:12px 14px;background:#F4F1EA;border-radius:12px;color:#3a3a38;white-space:pre-line">${esc(note)}</p>` : ""}
      ${review ? `<p style="margin:0 0 14px;color:#3a3a38">If you have a minute, a quick review helps a small studio like ours a lot: <a href="${esc(review)}" style="color:#c73f0c;font-weight:700">rate your order in one tap</a>.</p>` : ""}
      <p style="margin:18px 0 0"><a href="${track}" style="display:inline-block;background:#FF5A1F;color:#fffdf8;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:999px">Track your order</a></p>
      <p style="margin:20px 0 0;font-size:13px;color:#6d6a63">Questions? WhatsApp us on +91 84870 72210 or reply to this email.</p>
    </div></div>`;
  MailApp.sendEmail({ to: to, subject: t.subject, name: "MakeMeProto", replyTo: SETTINGS.notifyEmail || undefined,
    body: t.head + "\n\n" + t.text + (note ? "\n\n" + note : "") + (review ? "\n\nRate your order in one tap: " + review : "") + "\n\nTrack your order: " + track, htmlBody: html });
  return true;
}

/* ---- reviews: customers write them on the website, the team approves them in the app ---- */
const REVIEW_STATUSES = ["Pending", "Approved", "Hidden"];
function reviewOut_(r) {
  const v = r.v;
  return { id: txt_(v[0]), received: txt_(v[1]), status: txt_(v[2]) || "Pending", productId: txt_(v[3]), product: txt_(v[4]), name: txt_(v[5]),
    phone: txt_(v[6]), rating: Number(v[7]) || 0, text: txt_(v[8]), ref: txt_(v[9]), verified: String(v[10]) === "Yes", by: whoName(v[11]), photo: txt_(v[12]) };
}
// pure
function checkReview(b) {
  if (String(b.website || "").trim()) return { ok: false, silent: true };   // the hidden field only bots fill in
  const name = clean(b.name, 40), text = clean(b.text, 600), rating = Math.round(Number(b.rating));
  if (name.length < 2) return { ok: false, error: "name", message: "Add your name." };
  if (!(rating >= 1 && rating <= 5)) return { ok: false, error: "rating", message: "Pick 1 to 5 stars." };
  if (text.length < 10) return { ok: false, error: "text", message: "Write a few words about it (at least 10 letters)." };
  if (/https?:\/\/|www\./i.test(text)) return { ok: false, error: "text", message: "Please leave out links." };
  const phone = digits(b.phone).slice(-10), ref = String(b.ref || "").trim().toUpperCase();
  return { ok: true, name: name, text: text, rating: rating, phone: /^[6-9]\d{9}$/.test(phone) ? phone : "",
    ref: /^Q-\d{4}-[A-Z0-9]{3}$/.test(ref) ? ref : "", productId: clean(b.product, 30), photo: /^[\w-]{20,80}$/.test(String(b.photo || "")) ? String(b.photo) : "" };
}
// pure: "Riya Sharma" → "Riya S."
function publicName(n) { const p = String(n || "").trim().split(/\s+/).filter(Boolean); return p.length > 1 ? p[0] + " " + p[p.length - 1][0].toUpperCase() + "." : p[0] || "Customer"; }
function reviewSubmit_(b) {
  const c = checkReview(b);
  if (c.silent) return { ok: true };
  if (!c.ok) return c;
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  ensureHeaders_(ss);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const waiting = rows_(ss, ADMIN_TAB_TITLES.reviews, ADMIN_TABS.reviews.length, 300).filter((r) => String(r.v[2]) === "Pending");
    if (waiting.length >= 30) return { ok: false, error: "busy", message: "We have a lot of reviews to read right now. Please try again tomorrow." };
    let title = "";
    if (c.productId) {
      const p = rows_(ss, ADMIN_TAB_TITLES.products, ADMIN_TABS.products.length, 1000).filter((r) => String(r.v[0]) === c.productId)[0];
      if (!p) return { ok: false, error: "product", message: "That product wasn't found." };
      title = String(p.v[1]);
    }
    // "Verified buyer" when the order number and phone match one of our orders that wasn't cancelled
    let verified = false;
    if (c.ref && c.phone) {
      const q = ss.getSheetByName(TAB_TITLES.quote), row = findRow_(q, 2, c.ref);
      if (row) { const v = q.getRange(row, 1, 1, 5).getValues()[0]; verified = digits(v[4]).slice(-10) === c.phone && !/^(Cancelled|Refunded)$/.test(String(v[2])); }
    }
    const rs = ss.getSheetByName(ADMIN_TAB_TITLES.reviews);
    rs.appendRow([shortId_("R"), stamp_(), "Pending", c.productId, cell(title), cell(c.name), c.phone, c.rating, cell(c.text), c.ref, verified ? "Yes" : "", "", c.photo]);
    try { if (SETTINGS.notifyEmail) MailApp.sendEmail(SETTINGS.notifyEmail, "⭐ New " + c.rating + "-star review" + (title ? " for " + title : "") + ", waiting for approval",
      c.name + (verified ? " (verified buyer, " + c.ref + ")" : "") + " wrote:\n\n" + c.text + "\n\nApprove or hide it in the MakeMeProto Ops app → Inbox → Reviews."); } catch (e) { /* email quota */ }
    return { ok: true };
  } finally { lock.releaseLock(); }
}
function reviewsPublic_(b) {
  const pid = clean(b.product, 30), key = "reviews:" + (pid || "all"), cache = CacheService.getScriptCache(), hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  const all = rows_(ss, ADMIN_TAB_TITLES.reviews, ADMIN_TABS.reviews.length, 2000).map(reviewOut_).filter((r) => r.status === "Approved");
  const list = pid ? all.filter((r) => r.productId === pid) : all;
  const avg = list.length ? Math.round(list.reduce((s, r) => s + r.rating, 0) / list.length * 10) / 10 : 0;
  const dist = [5, 4, 3, 2, 1].map((n) => list.filter((r) => r.rating === n).length);   // for the rating bars
  const out = { ok: true, count: list.length, average: avg, dist: dist, reviews: list.slice(-60).reverse().map((r) => ({ name: publicName(r.name), rating: r.rating, text: r.text,
    date: String(r.received).split(",")[0], verified: r.verified, product: r.product, productId: r.productId,
    photo: r.photo ? "https://lh3.googleusercontent.com/d/" + r.photo + "=w900" : "" })) };
  try { cache.put(key, JSON.stringify(out), 120); } catch (e) { /* too big to cache */ }
  return out;
}
/* ---- one review link per order: review.html?o=REF&k=KEY. The customer rates everything they bought on one page,
   each product gets its own verified review, and nothing needs typing twice. The key is made from the order and phone,
   so only the person we sent the link to can use it. ---- */
function reviewSecret_() {
  const p = PropertiesService.getScriptProperties(); let s = p.getProperty("REVIEW_SECRET");
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty("REVIEW_SECRET", s); }
  return s;
}
function reviewKey_(ref, phone, secret) {
  const p = digits(phone).slice(-10); ref = String(ref || "").trim().toUpperCase();
  if (!ref || p.length < 10) return "";
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(ref + "|" + p, secret || reviewSecret_())).replace(/[^A-Za-z0-9]/g, "").slice(0, 12);
}
function reviewUrl_(ref, key) { return key ? SETTINGS.siteUrl.replace(/\/?$/, "/") + "review.html?o=" + encodeURIComponent(ref) + "&k=" + key : ""; }
// pure: what an order is made of, as things to rate (a website order: each product once; anything else: the print itself)
function reviewItems(row) {
  const t = shopTrack(row), seen = {}, out = [];
  (t ? t.items : []).forEach((l) => {
    const title = String(l.title || "").trim().slice(0, 80), key = String(l.id || title);
    if (!title || seen[key]) return; seen[key] = 1;
    out.push({ key: key, id: String(l.id || ""), title: title, thumb: String(l.thumb || ""), option: [l.option, l.colour].filter(Boolean).join(" · ") });
  });
  if (!out.length) {
    const ph = photoIds(row[19])[0];
    out.push({ key: "print", id: "", title: String(row[29] || "").trim().slice(0, 80) || "Your custom 3D print", thumb: ph ? "https://drive.google.com/thumbnail?id=" + ph + "&sz=w300" : "",
      option: [row[5], row[7]].map((x) => String(x || "").trim()).filter(Boolean).join(" · ") });
  }
  return out.slice(0, 12);
}
// pure: which of the order's things already have a review
function reviewedKeys(items, reviews, ref) {
  const mine = reviews.filter((r) => r.ref === ref);
  return items.filter((it) => mine.some((r) => (it.id ? r.productId === it.id : !r.productId && r.product === it.title))).map((it) => it.key);
}
// pure: the ratings sent from the review page, checked
function checkOrderReview(b, items) {
  if (String(b.website || "").trim()) return { ok: false, silent: true };
  const byKey = {}; items.forEach((it) => { byKey[it.key] = it; });
  const rated = (Array.isArray(b.items) ? b.items : []).map((x) => ({ it: byKey[String(x && x.key)], rating: Math.round(Number(x && x.rating)) }))
    .filter((x) => x.it && x.rating >= 1 && x.rating <= 5);
  if (!rated.length) return { ok: false, error: "rating", message: "Tap a face for at least one thing." };
  const tags = (Array.isArray(b.tags) ? b.tags : []).map((t) => clean(t, 30)).filter(Boolean).slice(0, 6);
  let text = clean(b.text, 600);
  if (/https?:\/\/|www\./i.test(text)) return { ok: false, error: "text", message: "Please leave out links." };
  if (tags.length) text = (text ? text + "\n" : "") + tags.join(" · ");
  return { ok: true, rated: rated, text: text, photo: /^[\w-]{20,80}$/.test(String(b.photo || "")) ? String(b.photo) : "", name: clean(b.name, 40) };
}
function orderForReview_(b) {
  const ref = String(b.o || "").trim().toUpperCase(), key = String(b.k || "").trim();
  if (!/^Q-\d{4}-[A-Z0-9]{3}$/.test(ref) || !/^[A-Za-z0-9]{12}$/.test(key)) return { err: { ok: false, error: "link", message: "This review link isn't complete. Please open it again from our WhatsApp message." } };
  const cache = CacheService.getScriptCache(), mk = "orv" + Math.floor(Date.now() / 60000), n = Number(cache.get(mk) || 0);
  if (n >= 60) return { err: { ok: false, error: "busy", message: "Lots of people here right now. Please try again in a minute." } };
  cache.put(mk, String(n + 1), 120);
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  ensureHeaders_(ss);
  const sh = ss.getSheetByName(TAB_TITLES.quote), row = findRow_(sh, 2, ref);
  const v = row ? sh.getRange(row, 1, 1, TABS.quote.length).getValues()[0] : null;
  if (!v || reviewKey_(ref, v[4]) !== key) return { err: { ok: false, error: "link", message: "We couldn't open this review link. Please WhatsApp us and we'll send a new one." } };
  if (/^(Cancelled|Refunded)$/.test(String(v[2]))) return { err: { ok: false, error: "closed", message: "This order was cancelled, so there's nothing to review." } };
  return { ss: ss, ref: ref, v: v, items: reviewItems(v) };
}
function orderReview_(b) {
  const o = orderForReview_(b);
  if (o.err) return o.err;
  const reviews = rows_(o.ss, ADMIN_TAB_TITLES.reviews, ADMIN_TABS.reviews.length, 3000).map(reviewOut_);
  const st = opsSettings_();
  return { ok: true, ref: o.ref, firstName: String(o.v[3]).trim().split(/\s+/)[0] || "", name: publicName(o.v[3]),
    items: o.items, done: reviewedKeys(o.items, reviews, o.ref), google: (st.business && st.business.reviewLink) || "" };
}
function orderReviewSend_(b) {
  const o = orderForReview_(b);
  if (o.err) return o.err;
  const c = checkOrderReview(b, o.items);
  if (c.silent) return { ok: true, count: 0 };
  if (!c.ok) return c;
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const rs = o.ss.getSheetByName(ADMIN_TAB_TITLES.reviews);
    const reviews = rows_(o.ss, ADMIN_TAB_TITLES.reviews, ADMIN_TABS.reviews.length, 3000).map(reviewOut_);
    if (reviews.filter((r) => r.status === "Pending").length >= 80) return { ok: false, error: "busy", message: "We have a lot of reviews to read right now. Please try again tomorrow." };
    const done = reviewedKeys(o.items, reviews, o.ref), name = c.name.length >= 2 ? c.name : String(o.v[3]).trim().slice(0, 40), phone = digits(o.v[4]).slice(-10);
    const fresh = c.rated.filter((x) => done.indexOf(x.it.key) < 0);
    if (!fresh.length) return { ok: true, count: 0, already: true, google: (opsSettings_().business || {}).reviewLink || "" };
    // the photo goes with the first product; the text with each (it's about the whole order)
    fresh.forEach((x, i) => rs.appendRow([shortId_("R"), stamp_(), "Pending", x.it.id, cell(x.it.title), cell(name), phone, x.rating, cell(c.text), o.ref, "Yes", "", i === 0 ? c.photo : ""]));
    const avg = Math.round(fresh.reduce((n, x) => n + x.rating, 0) / fresh.length * 10) / 10;
    try { if (SETTINGS.notifyEmail) MailApp.sendEmail(SETTINGS.notifyEmail, "⭐ " + name.split(" ")[0] + " reviewed order " + o.ref + " (" + avg + " avg), waiting for approval",
      fresh.map((x) => x.rating + "★ " + x.it.title).join("\n") + (c.text ? "\n\n" + c.text : "") + "\n\nApprove them all at once in the MakeMeProto Ops app → Inbox → Reviews."); } catch (e) { /* email quota */ }
    return { ok: true, count: fresh.length, average: avg, google: (opsSettings_().business || {}).reviewLink || "" };
  } finally { lock.releaseLock(); }
}
// the app: approve or hide every review from one order at once
function adminReviewOrderStatus_(ss, d, who) {
  if (REVIEW_STATUSES.indexOf(String(d.status)) < 0) return { ok: false, error: "status", message: "Unknown status." };
  const ref = String(d.ref || "").trim().toUpperCase(), rs = ss.getSheetByName(ADMIN_TAB_TITLES.reviews);
  if (!ref || !rs) return { ok: false, error: "notfound", message: "No reviews for that order." };
  const rows = rows_(ss, ADMIN_TAB_TITLES.reviews, ADMIN_TABS.reviews.length, 3000).filter((r) => String(r.v[9]).toUpperCase() === ref && String(r.v[2]) === "Pending");
  const keys = ["reviews:all"];
  rows.forEach((r) => {
    rs.getRange(r.row, 3).setValue(String(d.status)); rs.getRange(r.row, 12).setValue(whoLabel(who));
    const ph = String(r.v[12] || "");
    if (ph) try { DriveApp.getFileById(ph).setSharing(String(d.status) === "Approved" ? DriveApp.Access.ANYONE_WITH_LINK : DriveApp.Access.PRIVATE, DriveApp.Permission.VIEW); } catch (e) { /* gone */ }
    keys.push("reviews:" + String(r.v[3] || ""));
  });
  CacheService.getScriptCache().removeAll(keys);
  return { ok: true, count: rows.length, reviews: rows_(ss, ADMIN_TAB_TITLES.reviews, ADMIN_TABS.reviews.length, 1000).map(reviewOut_) };
}
function adminReviewStatus_(ss, d, who) {
  if (REVIEW_STATUSES.indexOf(String(d.status)) < 0) return { ok: false, error: "status", message: "Unknown status." };
  const rs = ss.getSheetByName(ADMIN_TAB_TITLES.reviews), row = rs && d.id ? findRow_(rs, 1, d.id) : 0;
  if (!row) return { ok: false, error: "notfound", message: "That review wasn't found." };
  rs.getRange(row, 3).setValue(String(d.status));
  rs.getRange(row, 12).setValue(whoLabel(who));
  // a review photo is private until the review is approved; then anyone with the link can see it (the website shows it)
  const ph = String(rs.getRange(row, 13).getValue() || "");
  if (ph) try { DriveApp.getFileById(ph).setSharing(String(d.status) === "Approved" ? DriveApp.Access.ANYONE_WITH_LINK : DriveApp.Access.PRIVATE, DriveApp.Permission.VIEW); } catch (e) { /* gone */ }
  CacheService.getScriptCache().removeAll(["reviews:all", "reviews:" + String(rs.getRange(row, 4).getValue() || "")]);
  return { ok: true, review: reviewOut_({ row: row, v: rs.getRange(row, 1, 1, ADMIN_TABS.reviews.length).getValues()[0] }) };
}

/* ---- product questions: asked on a product page, answered in the app (Inbox → Questions), shown once answered ---- */
function questionOut_(r) {
  const v = r.v;
  return { id: txt_(v[0]), received: txt_(v[1]), status: txt_(v[2]) || "New", productId: txt_(v[3]), product: txt_(v[4]), name: txt_(v[5]), phone: txt_(v[6]),
    question: txt_(v[7]), answer: txt_(v[8]), answeredBy: txt_(v[9]), answeredAt: txt_(v[10]) };
}
// pure: tidy a question from the website
function checkQuestion(b) {
  if (String(b.website || "").trim()) return { ok: false, silent: true };
  const q = clean(b.question, 400), name = clean(b.name, 40), phone = digits(b.phone).slice(-10), pid = clean(b.product, 30);
  if (!pid) return { ok: false, error: "product", message: "Open a product to ask about it." };
  if (q.length < 8) return { ok: false, error: "question", message: "Write your question (at least a few words)." };
  if (/https?:\/\/|www\./i.test(q)) return { ok: false, error: "question", message: "Please leave out links." };
  if (name.length < 2) return { ok: false, error: "name", message: "Add your name." };
  return { ok: true, question: q, name: name, phone: /^[6-9]\d{9}$/.test(phone) ? phone : "", productId: pid };
}
function questionSubmit_(b) {
  const c = checkQuestion(b);
  if (c.silent) return { ok: true };
  if (!c.ok) return c;
  const cache = CacheService.getScriptCache(), mk = "ask" + Math.floor(Date.now() / 60000), n = Number(cache.get(mk) || 0);
  if (n >= 10) return { ok: false, error: "busy", message: "Please try again in a minute." };
  cache.put(mk, String(n + 1), 120);
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  ensureHeaders_(ss);
  const p = rows_(ss, ADMIN_TAB_TITLES.products, ADMIN_TABS.products.length, 1000).filter((r) => String(r.v[0]) === c.productId)[0];
  if (!p) return { ok: false, error: "product", message: "That product wasn't found." };
  const waiting = rows_(ss, ADMIN_TAB_TITLES.questions, ADMIN_TABS.questions.length, 500).filter((r) => String(r.v[2]) === "New");
  if (waiting.length >= 40) return { ok: false, error: "busy", message: "We have a lot of questions to answer right now. Please WhatsApp us instead." };
  ss.getSheetByName(ADMIN_TAB_TITLES.questions).appendRow([shortId_("Q"), stamp_(), "New", c.productId, cell(String(p.v[1])), cell(c.name), c.phone, cell(c.question), "", "", ""]);
  try { if (SETTINGS.notifyEmail) MailApp.sendEmail(SETTINGS.notifyEmail, "❓ New question about " + String(p.v[1]), c.name + " asked:\n\n" + c.question + "\n\nAnswer it in the MakeMeProto Ops app → Inbox → Questions."); } catch (e) { /* quota */ }
  return { ok: true };
}
function questionsPublic_(b) {
  const pid = clean(b.product, 30), key = "q:" + pid, cache = CacheService.getScriptCache(), hit = cache.get(key);
  if (!pid) return { ok: true, questions: [] };
  if (hit) return JSON.parse(hit);
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  const list = rows_(ss, ADMIN_TAB_TITLES.questions, ADMIN_TABS.questions.length, 2000).map(questionOut_)
    .filter((q) => q.productId === pid && q.status === "Answered" && q.answer).reverse().slice(0, 30)
    .map((q) => ({ q: q.question, a: q.answer, name: publicName(q.name), date: String(q.answeredAt || q.received).split(",")[0] }));
  const out = { ok: true, questions: list };
  try { cache.put(key, JSON.stringify(out), 300); } catch (e) { /* too big */ }
  return out;
}
function adminAnswerQuestion_(ss, d, who) {
  const sh = ss.getSheetByName(ADMIN_TAB_TITLES.questions), row = sh && d.id ? findRow_(sh, 1, d.id) : 0;
  if (!row) return { ok: false, error: "notfound", message: "That question wasn't found." };
  const answer = clean(d.answer, 1000), status = ["New", "Answered", "Hidden"].indexOf(String(d.status)) >= 0 ? String(d.status) : (answer ? "Answered" : "New");
  if (status === "Answered" && !answer) return { ok: false, error: "answer", message: "Write the answer first." };
  sh.getRange(row, 3).setValue(status);
  sh.getRange(row, 9, 1, 3).setValues([[cell(answer), whoLabel(who), answer ? stamp_() : ""]]);
  CacheService.getScriptCache().remove("q:" + String(sh.getRange(row, 4).getValue() || ""));
  return { ok: true, question: questionOut_({ row: row, v: sh.getRange(row, 1, 1, ADMIN_TABS.questions.length).getValues()[0] }) };
}

/* ---- a product's 3D model for the website's viewer (the file stays private in Drive; only products on the website) ---- */
function productModel_(b) {
  const id = clean(b.product, 30), p = shopProducts_().find((x) => x.id === id);
  if (!p || !p.model) return { ok: false, error: "notfound", message: "No 3D model for this product." };
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  const row = rows_(ss, ADMIN_TAB_TITLES.products, ADMIN_TABS.products.length, 1000).filter((r) => String(r.v[0]) === id)[0];
  const fid = row ? String(row.v[26] || "") : "";
  if (!fid) return { ok: false, error: "notfound", message: "No 3D model for this product." };
  try { return { ok: true, name: "model.stl", b64: Utilities.base64Encode(DriveApp.getFileById(fid).getBlob().getBytes()) }; }
  catch (e) { console.error("model", e); return { ok: false, error: "notfound", message: "The 3D model couldn't be loaded." }; }
}

/* ---- keeping the data safe ---- */
const BACKUP_DAYS = 30;   // daily copies of the sheet are kept this long (starred copies are kept for good)
// a full copy of the sheet every day (run by the 3 am clean-up), into "Backups" next to the website uploads
function backupSheet_() {
  const props = PropertiesService.getScriptProperties(), id = props.getProperty("SHEET_ID"), root = props.getProperty("FOLDER_ID");
  if (!id || !root) return "";
  const parent = DriveApp.getFolderById(root), it = parent.getFoldersByName("Backups");
  const folder = it.hasNext() ? it.next() : parent.createFolder("Backups");
  const name = SETTINGS.sheetName + " · backup " + Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM-dd");
  if (!folder.getFilesByName(name).hasNext()) DriveApp.getFileById(id).makeCopy(name, folder);
  const cutoff = Date.now() - BACKUP_DAYS * 86400000, files = folder.getFiles();
  while (files.hasNext()) { const f = files.next(); if (f.getDateCreated().getTime() < cutoff && !f.isStarred()) f.setTrashed(true); }
  return folder.getUrl();
}
// run once from the editor to make today's backup straight away and see where backups go
function backupNow() { Logger.log("Backups: " + backupSheet_()); }
// orders and money are changed through the app; anyone editing these tabs by hand gets a warning first (the app is unaffected)
function protectTabs_(ss) {
  [TAB_TITLES.quote, ADMIN_TAB_TITLES.payments, ADMIN_TAB_TITLES.expenses, ADMIN_TAB_TITLES.paylinks].forEach((t) => {
    const sh = ss.getSheetByName(t);
    if (sh && !sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) sh.protect().setDescription("Change orders and money in the MakeMeProto Ops app").setWarningOnly(true);
  });
}


/* ---------- Visitors: one row per day in the "Visits" tab, counts only (no names, no IPs) ---------- */
const VISITS_TAB = "Visits";
const VISITS_HEAD = ["Date", "Page views", "Visitors", "Phone visitors", "Pages", "Sources"];
// pure: add one page view to a day's counts
function addVisit(day, v) {
  const ev = /^ev\./.test(v.page);   // shop funnel steps ride along in pages, but aren't page views
  const out = { views: (day.views || 0) + (ev ? 0 : 1), visitors: (day.visitors || 0) + (v.fresh ? 1 : 0), phone: (day.phone || 0) + (v.fresh && v.phone ? 1 : 0),
    pages: Object.assign({}, day.pages || {}), sources: Object.assign({}, day.sources || {}) };
  if (Object.keys(out.pages).length < 80 || out.pages[v.page]) out.pages[v.page] = (out.pages[v.page] || 0) + 1;
  if (v.src && (Object.keys(out.sources).length < 40 || out.sources[v.src])) out.sources[v.src] = (out.sources[v.src] || 0) + 1;
  return out;
}
function cleanKey_(x, n) { return String(x || "").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, n); }
function visit_(b) {
  const v = { page: cleanKey_(b.page, 60) || "index", src: cleanKey_(b.src, 30), fresh: b.fresh === true, phone: b.phone === true };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(4000)) return { ok: true };   // busy: dropping one count is fine
  try {
    const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
    let sh = ss.getSheetByName(VISITS_TAB);
    if (!sh) { sh = ss.insertSheet(VISITS_TAB); sh.getRange(1, 1, 1, VISITS_HEAD.length).setValues([VISITS_HEAD]).setFontWeight("bold"); sh.setFrozenRows(1); }
    const today = Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM-dd"), last = sh.getLastRow();
    let row = last >= 2 && String(sh.getRange(last, 1).getDisplayValue()) === today ? last : 0;
    let day = {};
    if (row) { const r = sh.getRange(row, 1, 1, VISITS_HEAD.length).getValues()[0]; day = { views: Number(r[1]) || 0, visitors: Number(r[2]) || 0, phone: Number(r[3]) || 0, pages: parseJson_(r[4]), sources: parseJson_(r[5]) }; }
    else row = last + 1;
    const d = addVisit(day, v);
    sh.getRange(row, 1, 1, VISITS_HEAD.length).setNumberFormat("@").setValues([[today, String(d.views), String(d.visitors), String(d.phone), JSON.stringify(d.pages), JSON.stringify(d.sources)]]);
  } catch (e) { console.error("visit", e); } finally { lock.releaseLock(); }
  return { ok: true };
}
function parseJson_(x) { try { const o = JSON.parse(String(x || "{}")); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }
/* ---- Cloudflare Web Analytics for the app's Visitors screen ----
   Script properties (Project settings → Script properties):
     CF_API_TOKEN    a Cloudflare API token with "Account · Account Analytics · Read"
     CF_ACCOUNT_ID   optional: found by itself when the token can see one account
     CF_SITE_TAG     optional: found by itself from the site token on makemeproto.com
   The numbers are kept for 10 minutes so the app doesn't call Cloudflare on every refresh. */
const CF_SITE_TOKEN = "be87442c7b0c4a959c4370581505190e";   // the token in js/main.js (CONFIG.analytics.cloudflareToken)

function cf_(method, path, payload) {
  const token = PropertiesService.getScriptProperties().getProperty("CF_API_TOKEN");
  const opts = { method: method, muteHttpExceptions: true, contentType: "application/json", headers: { Authorization: "Bearer " + token } };
  if (payload) opts.payload = JSON.stringify(payload);
  const res = UrlFetchApp.fetch("https://api.cloudflare.com/client/v4" + path, opts);
  let body = {}; try { body = JSON.parse(res.getContentText()); } catch (e) { /* not JSON */ }
  return { code: res.getResponseCode(), body: body };
}

// pure: the date range Cloudflare is asked about, for the last n days (today included), in UTC
function cfRange(days, now) {
  const n = [1, 7, 30].indexOf(Number(days)) >= 0 ? Number(days) : 7;
  const end = new Date(now.getTime()), start = new Date(now.getTime() - (n - 1) * 86400000);
  const day = (d) => d.toISOString().slice(0, 10);
  return { days: n, from: day(start), to: day(end) };
}

// pure: turns Cloudflare's groups into { name: count } lists, biggest first
function cfRank(groups, key, limit) {
  return (groups || []).map((g) => ({ name: String((g.dimensions || {})[key] || ""), views: Number(g.count) || 0, visits: Number((g.sum || {}).visits) || 0 }))
    .filter((x) => x.name).sort((a, b) => b.visits - a.visits || b.views - a.views).slice(0, limit || 10);
}

function adminCfStats_(d) {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty("CF_API_TOKEN")) return { ok: true, connected: false, message: "Cloudflare isn't connected yet. Add CF_API_TOKEN in the Apps Script project settings." };
  const r = cfRange(d && d.days, new Date());
  const cache = CacheService.getScriptCache(), ck = "cf:" + r.days + ":" + r.to;
  const hit = cache.get(ck); if (hit) return JSON.parse(hit);

  let account = props.getProperty("CF_ACCOUNT_ID");
  if (!account) {
    const a = cf_("get", "/accounts?per_page=5");
    const list = (a.body && a.body.result) || [];
    if (a.code !== 200 || !list.length) return { ok: false, error: "cloudflare", message: "The Cloudflare token can't see an account. Add CF_ACCOUNT_ID too." };
    account = list[0].id; props.setProperty("CF_ACCOUNT_ID", account);
  }
  let site = props.getProperty("CF_SITE_TAG");
  if (!site) {
    const l = cf_("get", "/accounts/" + account + "/rum/site_info/list?per_page=50");
    const sites = (l.body && l.body.result) || [];
    const mine = sites.find((x) => x.site_token === CF_SITE_TOKEN) || sites.find((x) => /makemeproto/i.test(String(x.host || (x.ruleset || {}).zone_name || "")));
    if (!mine) return { ok: false, error: "cloudflare", message: "Couldn't find makemeproto.com in Cloudflare Web Analytics. Add CF_SITE_TAG." };
    site = mine.site_tag; props.setProperty("CF_SITE_TAG", site);
  }

  // the filter is written into the query (no typed variables), so it doesn't depend on Cloudflare's input type names
  const ask = (noBots) => {
    const filter = '{ AND: [{ datetime_geq: "' + r.from + 'T00:00:00Z", datetime_leq: "' + new Date().toISOString().replace(/\.\d+Z$/, "Z") + '" }, { siteTag: ' +
      JSON.stringify(String(site)) + ' }' + (noBots ? ', { bot: 0 }' : '') + '] }';
    const groups = (alias, dims, limit) => alias + ': rumPageloadEventsAdaptiveGroups(limit: ' + limit + ', filter: ' + filter + ', orderBy: [sum_visits_DESC]) { count sum { visits }' +
      (dims ? ' dimensions { ' + dims + ' }' : '') + ' }';
    const query = 'query($account: string) { viewer { accounts(filter: { accountTag: $account }) { ' +
      [groups("total", "", 1), groups("byDay", "date", 40), groups("pages", "requestPath", 15), groups("countries", "countryName", 10),
       groups("referrers", "refererHost", 10), groups("devices", "deviceType", 5), groups("browsers", "userAgentBrowser", 6)].join(" ") + ' } } }';
    return cf_("post", "/graphql", { query: query, variables: { account: account } });
  };
  let q = ask(true);
  if (q.body && q.body.errors && /\bbot\b/i.test(JSON.stringify(q.body.errors))) q = ask(false);   // older schemas have no bot filter
  const errs = q.body && q.body.errors;
  if (q.code !== 200 || (errs && errs.length) || !q.body.data) {
    logProblem_("Cloudflare stats failed", JSON.stringify(errs || q.body).slice(0, 400));
    return { ok: false, error: "cloudflare", message: (errs && errs[0] && errs[0].message) || "Cloudflare didn't answer. Try again in a minute." };
  }
  const acc = ((q.body.data.viewer || {}).accounts || [])[0] || {};
  const tot = (acc.total || [])[0] || {};
  const out = { ok: true, connected: true, days: r.days, from: r.from, to: r.to,
    visits: Number((tot.sum || {}).visits) || 0, views: Number(tot.count) || 0,
    byDay: (acc.byDay || []).map((g) => ({ date: g.dimensions.date, visits: Number((g.sum || {}).visits) || 0, views: Number(g.count) || 0 })).sort((a, b) => a.date < b.date ? -1 : 1),
    pages: cfRank(acc.pages, "requestPath", 15), countries: cfRank(acc.countries, "countryName", 10), referrers: cfRank(acc.referrers, "refererHost", 10),
    devices: cfRank(acc.devices, "deviceType", 5), browsers: cfRank(acc.browsers, "userAgentBrowser", 6) };
  try { cache.put(ck, JSON.stringify(out), 600); } catch (e) { /* too big to cache */ }
  return out;
}

function adminVisits_(ss) {
  const sh = ss.getSheetByName(VISITS_TAB), last = sh ? sh.getLastRow() : 0;
  if (last < 2) return { ok: true, days: [] };
  const first = Math.max(2, last - 59);
  const days = sh.getRange(first, 1, last - first + 1, VISITS_HEAD.length).getDisplayValues().map((r) => ({ date: r[0], views: Number(r[1]) || 0, visitors: Number(r[2]) || 0,
    phone: Number(r[3]) || 0, pages: parseJson_(r[4]), sources: parseJson_(r[5]) })).reverse();
  return { ok: true, days: days };
}
