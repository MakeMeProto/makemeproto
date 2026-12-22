/* =========================================================
   Invoice PDF on the Track page: the same A4 invoice the Ops app makes (ui/docs/Pdf.kt), drawn
   with the same sizes, colours and layout on a canvas, then saved as a PDF with clickable footer links.
   window.mmpInvoicePdf(data) → Promise<Blob>, where data is what the backend's "invoice" form returns.
   ========================================================= */
(() => {
  const W = 595, H = 842, M = 40, FOOTER = 48, S = 3;   // A4 in points; drawn 3× for sharp text
  const orange = "#FF5A1F", ink = "#141414", ink2 = "#3A3A38", muted = "#6D6A63", line = "#E3DCCD", paper = "#F4F1EA",
    paperLight = "#FAF8F3", cream = "#F4F1EA", green = "#1F9D6B", greenSoft = "#DFF5EC", white = "#FFFFFF";
  const BRAND = { PHONE: "+91 84870 72210", EMAIL: "contact@makemeproto.com", TAGLINE: "Socho. Design Karo. Print Karo." };
  const SANS = "Roboto, 'Red Hat Text', Arial, sans-serif", HAND = "Kalam, Caveat, cursive";
  // the app's footer badges (res/drawable/ic_brand_*.xml), as SVG
  const badge = (bg, inner, pivot) => `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24">${bg}<g transform="translate(12 ${pivot[1]}) scale(${pivot[0]}) translate(-12 -${pivot[1]})">${inner}</g></svg>`;
  const ICONS = [
    ["makemeproto.com", "https://makemeproto.com", badge('<circle cx="12" cy="12" r="12" fill="#141414"/>',
      '<circle cx="12" cy="12" r="9" fill="none" stroke="#FF5A1F" stroke-width="2.2"/><ellipse cx="12" cy="12" rx="4" ry="9" fill="none" stroke="#fff" stroke-width="2"/><path d="M3.6 9H20.4M3.6 15H20.4" stroke="#fff" stroke-width="2" stroke-linecap="round"/>', [0.55, 12])],
    ["@makemeproto", "https://instagram.com/makemeproto", badge('<defs><linearGradient id="g" x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FEDA75"/><stop offset=".3" stop-color="#FA7E1E"/><stop offset=".6" stop-color="#D62976"/><stop offset=".85" stop-color="#962FBF"/><stop offset="1" stop-color="#4F5BD5"/></linearGradient></defs><circle cx="12" cy="12" r="12" fill="url(#g)"/>',
      '<rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="#fff" stroke-width="2.2"/><circle cx="12" cy="12" r="4.2" fill="none" stroke="#fff" stroke-width="2.2"/><circle cx="17.4" cy="6.6" r="1.3" fill="#fff"/>', [0.58, 12])],
    ["makemeproto", "https://www.facebook.com/makemeproto", badge('<circle cx="12" cy="12" r="12" fill="#1877F2"/>',
      '<path fill="#fff" d="M15.12,5.32H17V2.14A26.11,26.11 0,0 0,14.26 2C11.54,2 9.68,3.66 9.68,6.7v2.62H6.61v3.56h3.07V22h3.68v-9.12h3.06l0.46,-3.56h-3.52V7.05C13.36,6 13.64,5.32 15.12,5.32Z"/>', [0.62, 13])],
    ["makemeproto", "https://www.linkedin.com/company/makemeproto", badge('<circle cx="12" cy="12" r="12" fill="#0A66C2"/>',
      '<path fill="#fff" d="M4.98,3.5a2.5,2.5 0,1 1,0 5,2.5 2.5,0 0,1 0,-5ZM3,9.5h4V21H3V9.5Zm7,0h3.8v1.6h0.06c0.53,-1 1.84,-2.06 3.79,-2.06 4.05,0 4.8,2.67 4.8,6.13V21h-4v-5.1c0,-1.22 -0.02,-2.79 -1.7,-2.79 -1.7,0 -1.96,1.33 -1.96,2.7V21h-4V9.5Z"/>', [0.5, 12])],
  ];
  const img = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  const script = (src) => new Promise((res, rej) => { if (window.jspdf) return res(); const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  async function fonts() {
    if (!document.querySelector("link[data-inv-fonts]")) {
      const l = document.createElement("link"); l.rel = "stylesheet"; l.dataset.invFonts = "1";
      l.href = "https://fonts.googleapis.com/css2?family=Roboto:wght@400;700&family=Kalam:wght@700&display=swap"; document.head.appendChild(l);
    }
    try { await Promise.all(["400 12px Roboto", "700 12px Roboto", "700 13px Kalam"].map((f) => document.fonts.load(f))); } catch (e) { /* fall back to the site fonts */ }
  }

  // number formats as in the app: ₹1,250 (no paise), "12.5", "+91 98765 43210"
  const rupee = (n) => (n < 0 ? "-" : "") + "₹" + Math.round(Math.abs(n)).toLocaleString("en-IN");
  const plain = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, ""));
  const prettyPhone = (p) => { const d = String(p || "").replace(/\D/g, ""); return d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : d.length === 12 && d.startsWith("91") ? `+91 ${d.slice(2, 7)} ${d.slice(7)}` : d ? "+" + d : p; };
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const fmtDate = (dt) => `${dt.getDate()} ${MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
  const pct = (part, whole) => (whole <= 0 ? "0%" : plain(Math.round(part / whole * 1000) / 10) + "%");
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (n) => (n < 20 ? ones[n] : tens[Math.floor(n / 10)] + (n % 10 ? " " + ones[n % 10] : ""));
  const words = (n) => {
    const parts = []; let x = n;
    const crore = Math.floor(x / 1e7); x %= 1e7; const lakh = Math.floor(x / 1e5); x %= 1e5; const th = Math.floor(x / 1000); x %= 1000; const hu = Math.floor(x / 100); const rest = x % 100;
    if (crore) parts.push(words(crore) + " Crore"); if (lakh) parts.push(two(lakh) + " Lakh"); if (th) parts.push(two(th) + " Thousand"); if (hu) parts.push(ones[hu] + " Hundred"); if (rest) parts.push(two(rest));
    return parts.join(" ");
  };
  const rupeesInWords = (amount) => { const t = Math.round(amount * 100), r = Math.floor(t / 100), p = t % 100; return "Rupees " + (r ? words(r) : "Zero") + (p ? " and " + words(p) + " Paise" : "") + " Only"; };
  const gstSplit = (p, gst, ours, theirs) => { const o = String(ours || "").trim().slice(0, 2) || "24", t = String(theirs || "").trim().slice(0, 2);
    return t.length === 2 && t !== o ? [[`IGST (${plain(p)}%)`, gst]] : [[`CGST (${plain(p / 2)}%)`, gst / 2], [`SGST (${plain(p / 2)}%)`, gst - gst / 2]]; };

  window.mmpInvoicePdf = async function (data) {
    await Promise.all([fonts(), script("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js")]);
    const logo = await img("assets/pdf-logo.png");
    const icons = await Promise.all(ICONS.map((x) => img("data:image/svg+xml;charset=utf-8," + encodeURIComponent(x[2]))));
    const d = data.doc, st = data.settings || {}, b = st.business || {};
    const items = (d.items || []).map((i) => ({ ...i, amount: i.qty * i.rate, hasOffer: i.was > i.rate && i.rate >= 0, saving: i.was > i.rate ? (i.was - i.rate) * i.qty : 0 }));
    const isQuote = d.type === "Quote", isTax = !isQuote && d.gst > 0 && String(b.gstin || "").trim();
    const gstLines = d.gst > 0 ? gstSplit(st.gstPct || 0, d.gst, b.gstin, d.customerGstin) : [];
    const date = (() => { const m = String(d.date || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(); })();
    const paid = Number(d.paid) || 0, due = Math.max(0, d.total - paid);

    // drawing helpers, the same names as Pdf.kt
    let c = null;
    const font = (size, bold, face) => `${bold ? 700 : 400} ${size}px ${face || SANS}`;
    const text = (t, x, y, size, color, o = {}) => {
      c.font = font(size, o.bold, o.face); c.fillStyle = color; c.textAlign = o.align || "left";
      try { c.letterSpacing = o.spacing ? `${o.spacing * size}px` : "0px"; } catch (e) { /* older browsers */ }
      c.fillText(t, x, y);
      try { c.letterSpacing = "0px"; } catch (e) { /* ignore */ }
    };
    const measure = (t, size, bold, face) => { c.font = font(size, bold, face); return c.measureText(t).width; };
    const rect = (x1, y1, x2, y2, color) => { c.fillStyle = color; c.fillRect(x1, y1, x2 - x1, y2 - y1); };
    const rrect = (x1, y1, x2, y2, r, color) => { c.fillStyle = color; c.beginPath(); c.roundRect(x1, y1, x2 - x1, y2 - y1, r); c.fill(); };
    const hline = (x1, y, x2, color, w) => { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y); c.lineTo(x2, y); c.stroke(); };
    const wrap = (t, size, bold, width, maxLines = 99) => {
      const out = [];
      String(t || "").split("\n").forEach((para) => {
        let cur = "";
        para.split(" ").filter(Boolean).forEach((word) => {
          const next = cur ? cur + " " + word : word;
          if (measure(next, size, bold) <= width) cur = next;
          else {
            if (cur) out.push(cur);
            let w = word;
            while (measure(w, size, bold) > width && w.length > 1) { let n = w.length; while (n > 1 && measure(w.slice(0, n), size, bold) > width) n--; out.push(w.slice(0, n)); w = w.slice(n); }
            cur = w;
          }
        });
        if (cur) out.push(cur);
      });
      if (out.length > maxLines) { const keep = out.slice(0, maxLines); let l = keep[keep.length - 1]; while (l && measure(l + "…", size, bold) > width) l = l.slice(0, -1); keep[keep.length - 1] = l + "…"; return keep; }
      return out;
    };
    const fit = (t, size, bold, width) => { if (measure(t, size, bold) <= width) return t; while (t && measure(t + "…", size, bold) > width) t = t.slice(0, -1); return t + "…"; };
    const struck = (t, x, y, size, color, align) => {
      text(t, x, y, size, color, { align });
      const w = measure(t, size), left = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
      hline(left - 1, y - size * 0.32, left + w + 1, color, 0.9);
    };

    // lay out the rows first, so we know how many pages there are
    const colItem = M + 30, colQty = W - M - 190, colRate = W - M - 100;
    const probe = document.createElement("canvas").getContext("2d"); c = probe;
    const rows = items.map((it) => wrap(it.name, 10.5, true, colQty - colItem - 56, 3));
    const rowH = rows.map((r, i) => 14 + Math.max(r.length, items[i].hasOffer ? 2 : 1) * 13.5);
    const offers = items.reduce((n, i) => n + i.saving, 0), saved = offers + d.discount;
    const totalRows = 1 + (offers > 0 ? 2 : 0) + (d.discount > 0 ? 1 : 0) + gstLines.length;
    const closing = Math.max(18 + totalRows * 18 + 46 + (saved > 0 ? 30 : 0) + (!isQuote && paid > 0 ? 42 : 0), 18 + 26 + 3 * 14 + 20) + 12;
    const firstTop = 286, nextTop = 92, bottom = H - FOOTER - 28;
    const pages = [[]]; let y = firstTop;
    rowH.forEach((h, i) => { if (y + h > bottom) { pages.push([]); y = nextTop; } pages[pages.length - 1].push(i); y += h; });
    const ownPage = y + closing > bottom, pageCount = pages.length + (ownPage ? 1 : 0);

    const canvases = [], links = [];
    const newPage = () => {
      const cv = document.createElement("canvas"); cv.width = W * S; cv.height = H * S;
      c = cv.getContext("2d"); c.scale(S, S); c.textBaseline = "alphabetic";
      rect(0, 0, W, H, white);
      if (!canvases.length) header(); else smallHeader();
      canvases.push(cv);
      footer(canvases.length);
    };
    function header() {
      rect(0, 132, W, 136, orange);
      if (logo) { const h = 40, w = h * logo.width / logo.height; c.drawImage(logo, M, 30, w, h); } else text(b.name || "MakeMeProto", M, 62, 26, ink, { bold: true });
      text(BRAND.TAGLINE, M + 2, 100, 13, orange, { face: HAND, bold: true });
      text(isQuote ? "QUOTATION" : isTax ? "TAX INVOICE" : "INVOICE", W - M, 58, 24, ink, { bold: true, align: "right", spacing: 0.1 });
      text(d.number, W - M, 78, 12, orange, { bold: true, align: "right" });
      text(`Date  ${fmtDate(date)}`, W - M, 97, 9.5, muted, { align: "right" });
      if (isQuote) { const v = new Date(date); v.setDate(v.getDate() + (st.quoteValidDays || 7)); text(`Valid till  ${fmtDate(v)}`, W - M, 111, 9.5, muted, { align: "right" }); }
      const top = 156, cardW = 300;
      rrect(M, top, M + cardW, top + 104, 12, paper);
      rect(M, top + 14, M + 3, top + 90, orange);
      text(isQuote ? "PREPARED FOR" : "BILLED TO", M + 16, top + 22, 7.5, muted, { bold: true, spacing: 0.12 });
      text(fit(d.customer || "", 16, true, cardW - 32), M + 16, top + 46, 16, ink, { bold: true });
      let cy = top + 66;
      if (d.phone) { text(prettyPhone(d.phone), M + 16, cy, 10.5, ink2); cy += 15; }
      if (d.customerGstin) { text(`GSTIN ${d.customerGstin}`, M + 16, cy, 9.5, ink2, { bold: true }); cy += 14; }
      if (d.ref) text(`Order ${d.ref}`, M + 16, cy, 9.5, muted);
      const fx = M + cardW + 24, width = W - M - fx;
      text("FROM", fx, top + 22, 7.5, muted, { bold: true, spacing: 0.12 });
      text(b.name || "MakeMeProto", fx, top + 42, 12, ink, { bold: true });
      let fy = top + 58;
      [b.address || "Ahmedabad, Gujarat", b.phone ? prettyPhone(b.phone) : BRAND.PHONE, b.email || BRAND.EMAIL, b.gstin ? `GSTIN ${b.gstin}` : "", b.udyam ? `MSME · ${b.udyam}` : ""]
        .filter(Boolean).forEach((t) => { text(fit(t, 9.5, false, width), fx, fy, 9.5, ink2); fy += 14; });
    }
    function smallHeader() {
      rect(0, 64, W, 67, orange);
      if (logo) { const h = 24, w = h * logo.width / logo.height; c.drawImage(logo, M, 20, w, h); }
      text(`${isQuote ? "Quotation" : "Invoice"} ${d.number} · continued`, W - M, 38, 10, ink, { bold: true, align: "right" });
    }
    function tableHead(top) {
      rrect(M, top, W - M, top + 26, 7, ink);
      const o = (a) => ({ bold: true, align: a, spacing: 0.1 });
      text("#", M + 12, top + 17, 8, cream, o("left")); text("ITEM", colItem, top + 17, 8, cream, o("left"));
      text("QTY", colQty, top + 17, 8, cream, o("right")); text("RATE", colRate, top + 17, 8, cream, o("right")); text("AMOUNT", W - M - 12, top + 17, 8, cream, o("right"));
      return top + 28;
    }
    function footer(page) {
      const top = H - FOOTER;
      rect(0, top, W, H, paper); rect(0, top, W, top + 3, orange);
      const icon = 16, gap = 30, ws = ICONS.map((x) => icon + 6 + measure(x[0], 9.5));
      let x = (W - (ws.reduce((a, v) => a + v, 0) + gap * (ICONS.length - 1))) / 2; const y = top + 29;
      ICONS.forEach((it, i) => {
        if (icons[i]) c.drawImage(icons[i], x, y - icon + 4, icon, icon);
        text(it[0], x + icon + 6, y, 9.5, ink);
        links.push({ page, x: x - 2, y: y - icon + 2, w: ws[i] + 4, h: icon + 4, url: it[1] });
        x += ws[i] + gap;
      });
      if (pageCount > 1) text(`${page} / ${pageCount}`, W - M, y, 8, muted, { align: "right" });
    }

    newPage(); y = firstTop; let zebra = 0;
    pages.forEach((idx, pi) => {
      if (pi > 0) { newPage(); y = nextTop; }
      y = tableHead(y);
      idx.forEach((i) => {
        const it = items[i], h = rowH[i];
        if (zebra++ % 2 === 1) rect(M, y, W - M, y + h, paperLight);
        text(String(i + 1), M + 12, y + 18, 9.5, muted);
        rows[i].forEach((t, li) => text(t, colItem, y + 18 + li * 13.5, li ? 10 : 10.5, li ? ink2 : ink, { bold: !li }));
        text(plain(it.qty), colQty, y + 18, 10.5, ink, { align: "right" });
        text(rupee(it.rate), colRate, y + 18, 10.5, ink, { align: "right" });
        text(rupee(it.amount), W - M - 12, y + 18, 10.5, ink, { bold: true, align: "right" });
        if (it.hasOffer) { struck(rupee(it.was), colRate, y + 31.5, 9, muted, "right"); text(`Save ${rupee(it.saving)}`, W - M - 12, y + 31.5, 8.5, green, { bold: true, align: "right" }); }
        y += h; hline(M, y, W - M, line, 0.6);
      });
    });
    if (ownPage) { newPage(); y = nextTop; }

    y += 18;
    const tx = W - M - 230; let ty = y;
    const total = (label, value, color = ink, strike = false) => {
      const vw = measure(value, 10.5, !strike);
      text(fit(label, 10.5, false, (W - M - 12) - (tx + 12) - vw - 16), tx + 12, ty + 12, 10.5, muted);
      if (strike) struck(value, W - M - 12, ty + 12, 10.5, color, "right"); else text(value, W - M - 12, ty + 12, 10.5, color, { bold: true, align: "right" });
      ty += 18;
    };
    if (offers > 0) { total("Price before offers", rupee(d.subtotal + offers), muted, true); total("Offer savings", "− " + rupee(offers), green); }
    total("Subtotal", rupee(d.subtotal));
    if (d.discount > 0) total(`Discount (${pct(d.discount, d.subtotal)} off)`, "− " + rupee(d.discount), green);
    gstLines.forEach(([l, v]) => total(l, rupee(v)));
    ty += 4;
    rrect(tx, ty, W - M, ty + 34, 8, orange);
    text(isQuote ? "Total" : "Invoice total", tx + 12, ty + 22, 12, white, { bold: true });
    text(rupee(d.total), W - M - 12, ty + 23, 16, white, { bold: true, align: "right" });
    ty += 42;
    if (saved > 0) {
      rrect(tx, ty - 2, W - M, ty + 20, 11, greenSoft);
      text(`You save ${rupee(saved)} (${pct(saved, d.subtotal + offers)} off)`, (tx + W - M) / 2, ty + 12.5, 9.5, green, { bold: true, align: "center" });
      ty += 30;
    }
    if (!isQuote && paid > 0) {
      total("Paid", rupee(paid));
      text("Balance due", tx + 12, ty + 13, 11.5, ink, { bold: true });
      text(rupee(due), W - M - 12, ty + 13, 12.5, due > 0 ? orange : green, { bold: true, align: "right" });
      ty += 23;
    }
    text("AMOUNT IN WORDS", M, y + 10, 7.5, muted, { bold: true, spacing: 0.12 });
    let wy = y + 26;
    wrap(rupeesInWords(d.total), 10.5, true, tx - M - 30, 3).forEach((t) => { text(t, M, wy, 10.5, ink, { bold: true }); wy += 14; });
    if (!isQuote && !(st.gstPct > 0)) text("Not registered under GST", M, wy + 6, 8, muted);

    // into a PDF, page by page, with the footer links clickable
    const pdf = new window.jspdf.jsPDF({ unit: "pt", format: [W, H], compress: true });
    canvases.forEach((cv, i) => {
      if (i) pdf.addPage([W, H]);
      pdf.addImage(cv.toDataURL("image/jpeg", 0.93), "JPEG", 0, 0, W, H, undefined, "FAST");
      links.filter((l) => l.page === i + 1).forEach((l) => pdf.link(l.x, l.y, l.w, l.h, { url: l.url }));
    });
    pdf.setProperties({ title: `${d.type} ${d.number}`, author: b.name || "MakeMeProto" });
    return pdf.output("blob");
  };
})();
