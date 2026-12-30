/* =========================================================
   The Proto Shop: listing (shop.html) and product page (product.html)
   Products are managed in the MakeMeProto Ops app and loaded live.
   Ordering: "Add to cart" (cart.js keeps the cart and wishlist), or "Order on WhatsApp":
   the order is saved (so it shows up in the app and on Track order), then WhatsApp opens filled in.
   Uses helpers from main.js: $, $$, T, inr, escHtml, waLink, waFormat, postEntry, toast, phoneOk, CONFIG, LANG.
   ========================================================= */
(() => {
  const KEY = "mmp-shop";
  const PAGE = document.body.dataset.page;
  if (PAGE !== "shop" && PAGE !== "product" && PAGE !== "wishlist" && PAGE !== "cart") return;

  const CAT_ICON = { "Home decor": "🏠", Lamps: "💡", Gifts: "🎁", "Desk & office": "🖊️", Keychains: "🔑", Planters: "🪴", "Toys & games": "🧩", "Tools & parts": "🔧" };
  const icon = (cat) => CAT_ICON[cat] || "✨";
  const esc = (v) => escHtml(v);
  const priceOf = (p) => p.price;
  const off = (p) => (p.was > p.price ? Math.round((1 - p.price / p.was) * 100) : 0);
  // every product has its own page for Google: shop/<name>.html (made by tools/build-products.py); product.html?id=… still works
  const productUrl = (p) => (p.page || p.slug) && (!/\.github\.io$/.test(location.hostname) || /[?&]sample=1\b/.test(location.search)) ? `shop/${encodeURIComponent(p.page || p.slug)}.html${/[?&]sample=1\b/.test(location.search) ? "?sample=1" : ""}`
    : `product.html?id=${encodeURIComponent(p.id)}${/[?&]sample=1\b/.test(location.search) ? "&sample=1" : ""}`;
  const colourKey = (c) => String(c.name || "").trim().toLowerCase();
  // delivery always says about 10 days: a product note promising less is not shown
  const DELIVERY_DAYS = 10;
  const ships = (p) => {
    const n = String(p.ships || "").match(/\d+/g);
    return n && n.every((x) => +x >= DELIVERY_DAYS) ? esc(p.ships) : `Delivered in about ${DELIVERY_DAYS} days`;
  };

  /* ---------- data: last known list at once, then the latest ---------- */
  let products = null, categories = [], promo = {};
  // test sites only: ?sample=1 shows sample products so the design can be checked before real ones exist
  const SAMPLE = /\.github\.io$|^localhost$|^127\./.test(location.hostname) && /[?&]sample=1\b/.test(location.search);
  const request = SAMPLE
    ? new Promise((res) => { const s = document.createElement("script"); s.src = "js/shop-sample.js"; s.onload = () => res(window.MMP_SHOP_SAMPLE); s.onerror = () => res(null); document.head.appendChild(s); })
    : (CONFIG.forms && CONFIG.forms.endpoint)
    ? fetch(CONFIG.forms.endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ form: "products" }) })
      .then((r) => r.json()).catch(() => null)
    : Promise.resolve(null);

  function load(onData) {
    let cached = null;
    try { if (!SAMPLE) cached = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { /* no storage */ }
    if (cached && Array.isArray(cached.d && cached.d.products)) { products = cached.d.products; categories = cached.d.categories || []; promo = cached.d.promo || {}; onData(false); }
    request.then((d) => {
      if (!d || !d.ok || !Array.isArray(d.products)) { if (!products) { products = []; onData(true, true); } return; }
      const same = JSON.stringify(d.products) === JSON.stringify(products) && (d.promo && d.promo.cardButtons) === promo.cardButtons;
      products = d.products; categories = d.categories || []; promo = d.promo || {}; window.mmpLiveOffers = d.offers || []; window.mmpLiveProducts = products; window.renderRecent?.(); window.renderFestive?.();
      if (window.mmpDeal) mmpDeal(d.promo && d.promo.deal);
      try { if (!SAMPLE) { localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), d })); dispatchEvent(new Event("mmp:site")); } } catch (e) { /* no storage */ }
      if (!same || !cached) onData(true);
    });
  }

  /* ---------- shared bits ---------- */
  // Google photo links can be asked for at any width, as WebP: small phones get small, light pictures
  const lh = (u, w) => /^https:\/\/lh3\.googleusercontent\.com\//.test(u || "") ? String(u).replace(/=w\d+(-rw)?$/, "") + "=w" + w + "-rw" : u;
  const srcset = (u, ws) => /^https:\/\/lh3\.googleusercontent\.com\//.test(u || "") ? ` srcset="${ws.map((w) => esc(lh(u, w)) + " " + w + "w").join(", ")}"` : "";
  window.mmpLh = lh;
  let eager = 0;   // the first few cards on screen load right away; the rest wait until scrolled to
  function media(p, cls, big) {
    const list = big ? p.images : p.thumbs;
    if (!list || !list.length) return `<span class="${cls} pmedia--none"><span class="pmedia__emoji" aria-hidden="true">${icon(p.category)}</span></span>`;
    const first = eager++ < 4;
    const second = !big && list[1] ? `<img class="pmedia__alt" src="${esc(lh(list[1], 400))}" alt="" loading="lazy" decoding="async">` : "";
    return `<span class="${cls}"><img src="${esc(lh(list[0], 400))}"${srcset(list[0], [300, 400, 600])} sizes="(max-width: 560px) 46vw, (max-width: 1000px) 30vw, 280px" alt="${esc(p.title)}" loading="${first ? "eager" : "lazy"}"${first ? ' fetchpriority="high"' : ""} decoding="async" onload="this.classList.add('is-in')">${second}</span>`;
  }
  function dot(c) {
    return `<i class="cdot" style="--c:${esc(c.hex || "#8E8E8E")}" title="${esc(c.name)}"></i>`;
  }
  const HEART = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-7.5-10.4A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.7c0 5.8-7.5 10.4-7.5 10.4Z"/></svg>`;
  const heart = (p, cls) => { const on = !!window.mmpCart?.hasWish(p.id); return `<button type="button" class="wish ${cls || ""}${on ? " is-on" : ""}" data-wish="${esc(p.id)}" aria-pressed="${on}" aria-label="${"Save to wishlist"}: ${esc(p.title)}">${HEART}</button>`; };
  // the card is a link, so its heart sits beside it (a button inside a link isn't allowed)
  // product cards: Add to cart + Buy now right on the card. Products that need a choice first (a name, a photo, a head size) open their page.
  const CARD_P = new Map();
  const needsChoice = (p) => !!(p.photoUpload || p.personalise || /\b(mask|helmet|cowl|headgear|crown)\b/i.test([p.title, p.category, ...(p.tags || [])].join(" ")));
  const CART_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M5 8h14l-1.2 11.1a2 2 0 0 1-2 1.9H8.2a2 2 0 0 1-2-1.9L5 8Z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/></svg>`;
  const BOLT_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12L13 2Z"/></svg>`;
  const PEN_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>`;
  // big black "Add to cart" (adds straight away, or opens the customise sheet when a name, photo or head size is needed)
  // + a small orange button: Buy now, or Customise for made-to-order designs
  const cardBtns = (p) => {
    const show = ["both", "cart", "buy", "none"].includes(promo.cardButtons) ? promo.cardButtons : "both";
    if (show === "none") return "";
    const add = `<button type="button" class="pcard__add" data-quick="add" data-id="${esc(p.id)}" aria-label="${"Add to cart"}: ${esc(p.title)}">${CART_SVG}<span>${"Add"}<i class="pcard__addmore"> ${"to cart"}</i></span></button>`;
    const buy = needsChoice(p)
      ? `<button type="button" class="pcard__buy" data-quick="custom" data-id="${esc(p.id)}" aria-label="${"Customise"} ${esc(p.title)}" title="${"Customise"}">${PEN_SVG}<span class="pcard__buylab">${"Customise"}</span></button>`
      : `<button type="button" class="pcard__buy" data-quick="buy" data-id="${esc(p.id)}" aria-label="${"Buy now"}: ${esc(p.title)}" title="${"Buy now"}">${BOLT_SVG}<span class="pcard__buylab">${"Buy now"}</span></button>`;
    return `<span class="pcard__btns${show === "both" ? "" : " is-one"}">${show === "buy" ? "" : add}${show === "cart" ? "" : buy}</span>`;
  };
  // which buttons the cards show is set in the app (Offers & charges → Shop cards): both, only one, or none (tap the card to open it)
  const card = (p) => { CARD_P.set(p.id, p); const b = cardBtns(p); return `<div class="pcardw${b ? " has-btns" : ""}">${cardLink(p)}${heart(p, "wish--card")}${b}</div>`; };
  // quick look: long-press a card and it grows into a small sheet (photo, price, colour, add to cart). A normal tap opens the page.
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // the customise / quick-look sheet: photos, price, size, colour and, when the design needs it, the name, photo or head size.
  // Opens from a card's "Add to cart" when a choice is needed, from the small pen button, or by long-pressing a card.
  const isWearable = (x) => /\b(mask|helmet|cowl|headgear|crown)\b/i.test([x.title, x.category, ...(x.tags || [])].join(" "));
  function quickView(p, card, how) {
    let opt = (p.options || [])[0] || null, col = (p.colours || [])[0] || null, at = 0, qty = 1, txt = "", photo = null, head = "", headCm = "", err = "";
    const imgs = p.images && p.images.length ? p.images : p.thumbs || [];
    const SIZES = window.mmpHeadSizes ? window.mmpHeadSizes() : (typeof CONFIG !== "undefined" && CONFIG.headSizes) || [];
    const wear = isWearable(p) && SIZES.length;
    const d = document.createElement("dialog"); d.className = "qv" + (calm ? "" : " is-morph");
    const price = () => p.price + (opt && opt.add || 0);
    const short = (p.description || "").replace(/\s+/g, " ").trim();
    const custom = !!(p.personalise || p.photoUpload || wear);
    const draw = () => {
      d.innerHTML = `<div class="qv__box">
        <span class="qv__grab" aria-hidden="true"></span>
        <div class="qv__pics">${imgs.map((u, i) => `<img src="${esc(window.mmpLh ? mmpLh(u, 700) : u)}" alt="${i ? "" : esc(p.title)}" loading="${i ? "lazy" : "eager"}" decoding="async">`).join("") || `<span class="pmedia pmedia--none"><span class="pmedia__emoji">${icon(p.category)}</span></span>`}</div>
        ${imgs.length > 1 ? `<span class="qv__dots" role="group" aria-label="${"Photos"}">${imgs.map((_, i) => `<button type="button" class="${i === at ? "is-on" : ""}" data-qdot="${i}" aria-label="${"Photo"} ${i + 1}"></button>`).join("")}</span>` : ""}
        <div class="qv__body">
          <div class="qv__head"><div>${custom ? `<p class="qv__kicker hand">${"make it yours"} ✏️</p>` : ""}<h2 class="qv__title">${esc(p.title)}</h2>${short && !custom ? `<p class="qv__short">${esc(short)}</p>` : ""}</div>
            <p class="qv__price"><b>${inr(price() * qty)}</b>${p.was > p.price ? `<span class="psave"><s>${inr((p.was + (opt && opt.add || 0)) * qty)}</s><span class="psave__off">${off(p)}% off</span></span>` : ""}</p></div>
          ${(p.options || []).length > 1 ? `<div class="qv__field"><p class="qv__lab">${"Size"}</p><div class="qv__opts" role="group" aria-label="${"Size"}">${p.options.map((o, i) => `<button type="button" class="ochip${o === opt ? " is-on" : ""}" data-qopt="${i}" aria-pressed="${o === opt}">${esc(o.name)}${o.add ? ` <small>+${inr(o.add)}</small>` : ""}</button>`).join("")}</div></div>` : ""}
          ${(p.colours || []).length > 1 ? `<div class="qv__field"><p class="qv__lab">${"Colour"}: <b>${esc(col ? col.name : "")}</b></p><div class="qv__cols" role="group" aria-label="${"Colour"}">${p.colours.map((c, i) => `<button type="button" class="oswatch${c === col ? " is-on" : ""}" data-qcol="${i}" aria-pressed="${c === col}" title="${esc(c.name)}"><i class="cdot" style="--c:${esc(c.hex || "#8E8E8E")}"></i><span class="sr-only">${esc(c.name)}</span></button>`).join("")}</div></div>` : ""}
          ${p.personalise ? `<label class="field qv__field"><span class="qv__lab">${esc(p.personalise)}</span><input type="text" data-qtext maxlength="40" value="${esc(txt)}" placeholder="${"e.g. Aarav"}" autocomplete="off"></label>` : ""}
          ${p.photoUpload ? `<div class="qv__field"><p class="qv__lab">${"Your photo"}</p>
            <label class="qv__photo${photo && photo.id ? " is-done" : ""}">${photo && photo.thumb ? `<img src="${photo.thumb}" alt="">` : `<span class="qv__photoicon" aria-hidden="true">📷</span>`}
              <span>${photo && photo.busy ? "Uploading…" : photo && photo.id ? `${"Added"} ✓ <small>${esc(photo.name || "")}</small>` : `${"Choose a photo"}<small>${"JPG or PNG · we check it before printing"}</small>`}</span>
              <input type="file" accept="image/*" data-qphoto hidden></label></div>` : ""}
          ${wear ? `<div class="qv__field"><p class="qv__lab">${"Head size"}</p><div class="qv__opts" role="radiogroup" aria-label="${"Head size"}">${SIZES.map((h) => `<button type="button" class="ochip${head === h.k ? " is-on" : ""}" data-qhead="${esc(h.k)}" role="radio" aria-checked="${head === h.k}">${esc(h.k)} <small>${esc(h.cm)}</small></button>`).join("")}<button type="button" class="ochip${head === "custom" ? " is-on" : ""}" data-qhead="custom" role="radio" aria-checked="${head === "custom"}">${"Custom cm"}</button></div>
            ${head === "custom" ? `<label class="field"><span class="sr-only">${"Head circumference (cm)"}</span><input type="number" data-qcm inputmode="decimal" min="40" max="75" step="0.5" value="${esc(headCm)}" placeholder="${"Head size in cm, e.g. 57"}"></label>` : ""}</div>` : ""}
          <div class="qv__row"><p class="qv__lab">${"Quantity"}</p><span class="qty"><button type="button" data-qqty="-1" aria-label="${"Less"}">−</button><output>${qty}</output><button type="button" data-qqty="1" aria-label="${"More"}">+</button></span></div>
          ${err ? `<p class="qv__err" role="alert">${esc(err)}</p>` : ""}
          <div class="qv__cta"><button type="button" class="btn btn--ink" data-qgo="add">${CART_SVG}<span>${"Add to cart"}</span></button><button type="button" class="btn btn--accent" data-qgo="buy">${BOLT_SVG}<span>${"Buy now"}</span></button></div>
          <a class="qv__more" href="${productUrl(p)}">${"See full details"} →</a>
        </div></div>`;
      const pics = $(".qv__pics", d);
      if (pics) {
        pics.scrollLeft = at * pics.clientWidth;
        pics.addEventListener("scroll", () => { const i = Math.round(pics.scrollLeft / pics.clientWidth); if (i !== at) { at = i; d.querySelectorAll(".qv__dots button").forEach((x, k) => x.classList.toggle("is-on", k === at)); } }, { passive: true });
        // mouse: drag left or right to change photo (fingers already swipe natively)
        let mx = null;
        pics.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") { mx = e.clientX; e.preventDefault(); } });
        pics.addEventListener("pointerup", (e) => { if (mx == null) return; const dx = e.clientX - mx; mx = null; if (Math.abs(dx) > 30) goTo(at + (dx < 0 ? 1 : -1)); });
        pics.addEventListener("pointerleave", () => { mx = null; });
      }
    };
    const goTo = (i) => { const pics = $(".qv__pics", d); if (!pics || !imgs.length) return; at = Math.max(0, Math.min(imgs.length - 1, i)); pics.scrollTo({ left: at * pics.clientWidth, behavior: "smooth" }); };
    async function upload(file) {
      if (!file) return;
      if (!/^image\//.test(file.type) && !/\.(heic|heif)$/i.test(file.name)) { err = "Please choose a photo."; draw(); return; }
      photo = { busy: true, name: file.name }; err = ""; draw();
      try {
        let blob = file, name = file.name, thumb = "";
        try {
          const bmp = await createImageBitmap(file), k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
          const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
          blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9)); name = name.replace(/\.[^.]+$/, "") + ".jpg";
          const t = document.createElement("canvas"), tk = 160 / Math.max(c.width, c.height); t.width = Math.round(c.width * tk); t.height = Math.round(c.height * tk);
          t.getContext("2d").drawImage(c, 0, 0, t.width, t.height); thumb = t.toDataURL("image/jpeg", 0.75);
        } catch (e) { /* the browser can't read it: send the original */ }
        if (blob.size > 12 * 1048576) throw new Error("That photo is bigger than 12 MB. Please choose a smaller one.");
        const res = SAMPLE ? { ok: true, id: "sample-photo-0000000000000000" } : await postEntry({ form: "photo", name, data: await toBase64(blob), product: p.id, website: "" });
        if (!res || !res.ok) throw new Error((res && res.message) || "The photo didn't upload. Please try again.");
        photo = { id: res.id, name: file.name, thumb };
      } catch (e) { photo = null; err = e.message || "The photo didn't upload. Please try again."; }
      draw();
    }
    const check = () => {
      if (p.personalise && !txt.trim()) return `Please fill in "${p.personalise}".`;
      if (p.photoUpload && !(photo && photo.id)) return photo && photo.busy ? "Your photo is still uploading. One moment…" : "Please add your photo.";
      if (wear) { const cm = Number(headCm); if (!head || (head === "custom" && !(cm >= 40 && cm <= 75))) return head === "custom" ? "Please enter your head size in cm (40 to 75)." : "Please choose your head size."; }
      return "";
    };
    const headLabel = () => head === "custom" ? (headCm ? `${headCm} cm` : "") : (() => { const h = SIZES.find((x) => x.k === head); return h ? `${h.k} (${h.cm})` : ""; })();
    // the card grows into the sheet, and shrinks back into it on close
    const from = () => {
      const c = card && card.getBoundingClientRect(), t = $(".qv__box", d).getBoundingClientRect();
      if (!c || !c.width || !t.width) return null;
      return `translate(${c.left - t.left}px, ${c.top - t.top}px) scale(${c.width / t.width}, ${c.height / t.height})`;
    };
    const morph = (open) => {
      const box = $(".qv__box", d), m = !calm && from();
      if (!m || !box.animate) return Promise.resolve();
      const r = getComputedStyle(box).borderRadius || "24px";
      const k = [{ transform: m, borderRadius: "22px", opacity: open ? .6 : .2 }, { transform: "none", borderRadius: r, opacity: 1 }];
      if (!open) k.reverse();
      const body = $(".qv__body", d);
      body && body.animate([{ opacity: open ? 0 : 1 }, { opacity: open ? 1 : 0 }], { duration: open ? 260 : 140, delay: open ? 140 : 0, fill: open ? "backwards" : "forwards" });
      if (card) card.style.visibility = "hidden";
      const an = box.animate(k, { duration: open ? 380 : 260, easing: open ? "cubic-bezier(.2,.9,.25,1)" : "cubic-bezier(.4,0,.8,.4)", fill: open ? "none" : "forwards" });
      return an.finished.catch(() => {});
    };
    let closing = false;
    const shut = async () => { if (closing) return; closing = true; d.classList.add("is-closing"); await morph(false); d.close(); };
    draw();
    d.addEventListener("cancel", (e) => { e.preventDefault(); shut(); });
    d.addEventListener("input", (e) => {
      if (e.target.matches("[data-qtext]")) txt = e.target.value;
      if (e.target.matches("[data-qcm]")) headCm = e.target.value;
    });
    d.addEventListener("change", (e) => { if (e.target.matches("[data-qphoto]")) upload(e.target.files && e.target.files[0]); });
    d.addEventListener("click", (e) => {
      if (e.target === d) { shut(); return; }
      const dot = e.target.closest("[data-qdot]"); if (dot) { goTo(+dot.dataset.qdot); return; }
      const o = e.target.closest("[data-qopt]"), c = e.target.closest("[data-qcol]"), q = e.target.closest("[data-qqty]"), h = e.target.closest("[data-qhead]"), go = e.target.closest("[data-qgo]");
      if (o) { opt = p.options[+o.dataset.qopt]; draw(); }
      if (c) { col = p.colours[+c.dataset.qcol]; if (col && col.photo > 0 && imgs[col.photo - 1]) at = col.photo - 1; draw(); }
      if (q) { qty = Math.min(99, Math.max(1, qty + +q.dataset.qqty)); draw(); }
      if (h) { head = h.dataset.qhead; err = ""; draw(); if (head === "custom") $("[data-qcm]", d)?.focus(); }
      if (go && window.mmpCart) {
        err = check();
        if (err) { draw(); const el = $(".qv__err", d); el && el.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
        mmpCart.add({ id: p.id, slug: p.slug || "", title: p.title, category: p.category, thumb: (p.thumbs || p.images || [])[0] || "", price: price(),
          option: opt ? opt.name : "", material: (p.materials || []).length > 1 ? p.materials[0] : "", colour: col ? col.name : "", hex: col ? col.hex || "" : "",
          text: txt.trim(), textLabel: p.personalise || "", size: wear ? headLabel() : "", note: "", photo: photo && photo.id || "", photoName: photo && photo.name || "", qty });
        if (go.dataset.qgo === "buy") { location.href = "checkout.html"; return; }
        d.close(); mmpCart.openDrawer();
      }
    });
    // swipe the sheet down to close it
    let y0 = null;
    d.addEventListener("touchstart", (e) => { y0 = e.target.closest(".qv__pics, input, label") ? null : e.touches[0].clientY; }, { passive: true });
    d.addEventListener("touchend", (e) => { if (y0 != null && e.changedTouches[0].clientY - y0 > 80 && $(".qv__box", d).scrollTop <= 0) shut(); y0 = null; }, { passive: true });
    d.addEventListener("close", () => { if (card) card.style.visibility = ""; d.remove(); });
    document.body.appendChild(d); d.showModal(); morph(true).then(() => { d.classList.remove("is-morph"); if (custom) $("[data-qtext]", d)?.focus({ preventScroll: true }); });
  }
  // long-press: hold a card for about half a second (no menu, no text selection); moving or scrolling cancels it
  (() => {
    let t = null, x0 = 0, y0 = 0, held = null, fired = false;
    const stop = () => { clearTimeout(t); t = null; held && held.classList.remove("is-press"); held = null; };
    document.addEventListener("pointerdown", (e) => {
      const card = e.target.closest(".pcardw .pcard");
      if (!card || e.button > 0 || e.target.closest(".wish, [data-quick]")) return;
      const p = CARD_P.get(card.dataset.id); if (!p) return;
      fired = false; x0 = e.clientX; y0 = e.clientY; held = card;
      t = setTimeout(() => { card.classList.remove("is-press"); fired = true; t = null; held = null; if (document.querySelector("dialog.qv")) return; navigator.vibrate && navigator.vibrate(12); quickView(p, card); }, 450);
      setTimeout(() => held === card && card.classList.add("is-press"), 120);
    });
    document.addEventListener("pointermove", (e) => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) stop(); }, { passive: true });
    ["pointerup", "pointercancel", "scroll"].forEach((n) => addEventListener(n, () => t && stop(), { passive: true, capture: true }));
    addEventListener("pointerup", () => { if (fired) setTimeout(() => { fired = false; }, 350); }, { passive: true, capture: true });
    // the tap that ends a long-press must not open the page
    document.addEventListener("click", (e) => { if (fired && e.target.closest(".pcardw .pcard")) { e.preventDefault(); e.stopPropagation(); fired = false; } }, true);
    // Chrome on Android turns a long-press into its own link menu: take that same moment to open the quick look instead
    addEventListener("contextmenu", (e) => {
      const card = e.target.closest && e.target.closest(".pcardw .pcard");
      if (!card) return;
      e.preventDefault(); e.stopPropagation();
      if (document.querySelector("dialog.qv")) return;
      const p = CARD_P.get(card.dataset.id); if (!p) return;
      clearTimeout(t); t = null; card.classList.remove("is-press"); held = null; fired = true;
      navigator.vibrate && navigator.vibrate(12); quickView(p, card);
    }, true);
  })();
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-quick]");
    if (!b) return;
    e.preventDefault();
    const p = CARD_P.get(b.dataset.id);
    if (!p) return;
    if (!window.mmpCart) { location.href = productUrl(p); return; }
    if (needsChoice(p) || b.dataset.quick === "custom") { quickView(p, b.closest(".pcardw")?.querySelector(".pcard"), { buy: false }); return; }
    const opt = (p.options || [])[0], col = (p.colours || [])[0];
    mmpCart.add({ id: p.id, slug: p.slug || "", title: p.title, category: p.category, thumb: (p.thumbs || p.images || [])[0] || "", price: p.price + (opt && opt.add || 0),
      option: opt ? opt.name : "", material: (p.materials || []).length > 1 ? p.materials[0] : "", colour: col ? col.name : "", hex: col ? col.hex || "" : "", text: "", textLabel: "", size: "", note: "", photo: "", photoName: "", qty: 1 });
    if (b.dataset.quick === "buy") { location.href = "checkout.html"; return; }
    b.classList.add("is-done"); setTimeout(() => b.classList.remove("is-done"), 1200);
    mmpCart.openDrawer();
  });
  function cardLink(p) {
    const pct = off(p), cols = p.colours || [], from = (p.options || []).some((o) => o.add > 0);
    const meta = p.stock > 0 && p.stock <= 5 ? `⚡ Only ${p.stock} left` : p.week >= 2 ? `🔥 ${p.week} this week` : p.orders > 0 ? `🔥 ${p.orders} ${p.orders === 1 ? "order" : "orders"}` : p.stock > 0 ? "⚡ Ready to ship" : p.stock === 0 ? "🖨️ Made to order" : `🚚 ${ships(p)}`;
    return `<a class="pcard" draggable="false" href="${productUrl(p)}" data-id="${esc(p.id)}">
      <span class="pcard__top">
        ${media(p, "pcard__media pmedia")}
        ${p.featured ? `<span class="pcard__sticker hand"><span class="pcard__stickerpre">${T("Sabka ", "Crowd ")}</span>favourite ⭐</span>` : ""}
        ${p.photoUpload ? `<span class="pcard__custom">📷 ${"your photo"}</span>` : p.personalise ? `<span class="pcard__custom">✏️ ${"add a name"}</span>` : ""}
      </span>
      <span class="pcard__body">
        <span class="pcard__cat mono"><span>${esc(p.category)}</span></span>
        <span class="pcard__title">${esc(p.title)}</span>
        <span class="pcard__row">
          <span class="pcard__price">${from && LANG === "en" ? `<small>from</small>` : ""}${inr(p.price)}${from && LANG !== "en" ? `<small>se shuru</small>` : ""}</span>
          <span class="pcard__dots">${cols.slice(0, 3).map(dot).join("")}${cols.length > 3 ? `<b>+${cols.length - 3}</b>` : ""}</span>
        </span>
        ${pct ? `<span class="psave"><s>${inr(p.was)}</s><span class="psave__off">${pct}% off</span></span>` : ""}
        <span class="pcard__meta">${meta}</span>
      </span>
    </a>`;
  }
  // the last tile: for anything not in the shop
  const customTile = () => `<a class="pcard pcard--custom" href="pricing.html#quote">
      <span class="pcard__customin">
        <span class="pcard__emoji" aria-hidden="true">💭</span>
        <span class="pcard__title hand">${T("Jo chahiye woh nahi mila?", "Can't find what you need?")}</span>
        <span class="pcard__ask">${"Send us your idea and we'll design and print it."}</span>
        <span class="btn btn--accent btn--sm">⚡ ${"Custom price"}</span>
      </span>
    </a>`;
  const giftTile = () => `<a class="pcard pcard--custom pcard--gift" href="gift-cards.html">
      <span class="pcard__customin">
        <span class="pcard__emoji" aria-hidden="true">🎁</span>
        <span class="pcard__title hand">${T("Kya dena hai, pata nahi?", "Not sure what to gift?")}</span>
        <span class="pcard__ask">${T("Gift card do, ₹500 se. Wo khud chunenge.", "Give a gift card from ₹500. They pick the print.")}</span>
        <span class="btn btn--ink btn--sm">🎁 ${T("Gift card", "Gift card")}</span>
      </span>
    </a>`;
  const skeletons = (n) => Array.from({ length: n }, () => `<span class="pcard pcard--skel" aria-hidden="true"><span class="pcard__top"><span class="pcard__media skel"></span></span><span class="pcard__body"><span class="skel skel--line" style="width:40%"></span><span class="skel skel--line"></span><span class="skel skel--line" style="width:55%"></span></span></span>`).join("");

  /* =========================================================
     Listing
     ========================================================= */
  function initListing() {
    const grid = $("#shopGrid"), cats = $("#shopCats"), search = $("#shopSearch"), sort = $("#shopSort");
    const panel = $("#shopFilters"), fBtn = $("#shopFiltersBtn");
    const S = { q: "", cat: "all", mats: new Set(), cols: new Set(), min: "", max: "", sale: false, custom: false, ready: false, sort: "featured" };
    const PRESETS = [{ k: "u499", lbl: () => "Under ₹499", min: "", max: 499 }, { k: "u999", lbl: () => "Under ₹999", min: "", max: 999 }, { k: "999-1999", lbl: () => "₹999 – ₹1,999", min: 999, max: 1999 }, { k: "2000", lbl: () => "₹2,000+", min: 2000, max: "" }];

    // state ↔ address bar, so a filtered list can be shared
    function readUrl() {
      const u = new URLSearchParams(location.search);
      S.q = u.get("q") || ""; S.cat = u.get("cat") || "all"; S.sort = u.get("sort") || "featured";
      S.mats = new Set((u.get("mat") || "").split(",").filter(Boolean)); S.cols = new Set((u.get("col") || "").split(",").filter(Boolean));
      S.min = u.get("min") || ""; S.max = u.get("max") || ""; S.sale = u.get("sale") === "1"; S.custom = u.get("custom") === "1"; S.ready = u.get("ready") === "1";
    }
    function writeUrl() {
      const u = new URLSearchParams();
      if (SAMPLE) u.set("sample", "1");
      if (S.q) u.set("q", S.q); if (S.cat !== "all") u.set("cat", S.cat); if (S.sort !== "featured") u.set("sort", S.sort);
      if (S.mats.size) u.set("mat", [...S.mats].join(",")); if (S.cols.size) u.set("col", [...S.cols].join(","));
      if (S.min) u.set("min", S.min); if (S.max) u.set("max", S.max); if (S.sale) u.set("sale", "1"); if (S.custom) u.set("custom", "1"); if (S.ready) u.set("ready", "1");
      history.replaceState(null, "", location.pathname + (u.toString() ? "?" + u : "") + location.hash);
    }

    const words = (p) => [p.title, p.category, p.description, ...(p.tags || []), ...(p.materials || []), ...(p.colours || []).map((c) => c.name)].join(" ").toLowerCase();
    // search that forgives typos and understands Hinglish: "lamp ke liye gift", "kichain", "ganpati murti"
    const FILLER = new Set("ke ka ki ko liye lie ek wala wali wale chahiye chaiye mujhe mere mera meri hai h kuch koi aur and for a an the of to my me with in mein se please pls plz".split(" "));
    const SYN = {
      keychain: "keychain key chain keyring kichain keychan keychian kechain chabi chaabi chabhi challa",
      lamp: "lamp lamps batti lampshade nightlamp lithophane",
      ganesh: "ganesh ganesha ganpati ganapati ganeshji vinayak bappa murti idol idols moorti",
      gift: "gift gifts tohfa tohfaa uphaar present surprise",
      mask: "mask masks mukhota helmet cowl",
      planter: "planter planters pot gamla gamle plant",
      stand: "stand holder rack organiser organizer",
      phone: "phone mobile smartphone",
      name: "name naam personalised personalized custom",
      photo: "photo pic picture tasveer tasvir photograph",
      toy: "toy toys khilona khilone dino dinosaur",
      decor: "decor decoration sajawat showpiece home",
      cheap: "cheap sasta saste sasti budget",
    };
    const SYNMAP = new Map();
    Object.entries(SYN).forEach(([k, v]) => v.split(" ").forEach((w) => SYNMAP.set(w, k === "cheap" ? "" : v)));
    const near = (a, b) => {   // typo distance, capped: 1 for short words, 2 for long ones
      if (Math.abs(a.length - b.length) > 2) return 9;
      let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
      for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
      return prev[b.length];
    };
    const terms = (q) => q.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w && !FILLER.has(w));
    const cheap = (q) => terms(q).some((w) => SYN.cheap.split(" ").includes(w));
    function hit(w, text, toks) {
      const alts = (SYNMAP.has(w) ? SYNMAP.get(w) : w).split(" ").filter(Boolean);
      if (!alts.length) return true;   // a word like "sasta" only changes the order
      // whole words (or their start, for plurals like lamp → lamps), so "lamp" doesn't find "planter"
      if (alts.some((a) => toks.some((t) => t === a || (a.length >= 4 && t.startsWith(a))))) return true;
      if (w.length >= 5 && text.includes(w)) return true;
      const lim = w.length >= 7 ? 2 : w.length >= 3 ? 1 : 0;
      return lim > 0 && toks.some((t) => t.length >= Math.max(3, w.length) - 1 && (w.length > 3 || t.length === 4) && near(w, t) <= lim);
    }
    function qMatch(p, q) {
      const ws = terms(q); if (!ws.length) return true;
      const text = words(p), toks = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      return ws.every((w) => hit(w, text, toks));
    }
    function matches(p, skipCat) {
      if (!skipCat && S.cat !== "all" && p.category !== S.cat) return false;
      if (S.q && !qMatch(p, S.q)) return false;
      if (S.mats.size && !(p.materials || []).some((m) => S.mats.has(m))) return false;
      if (S.cols.size && !(p.colours || []).some((c) => S.cols.has(colourKey(c)))) return false;
      if (S.min !== "" && priceOf(p) < Number(S.min)) return false;
      if (S.max !== "" && priceOf(p) > Number(S.max)) return false;
      if (S.sale && !off(p)) return false;
      if (S.custom && !p.personalise && !p.photoUpload) return false;
      if (S.ready && !(p.stock > 0)) return false;
      return true;
    }
    const sorters = {
      featured: () => 0,   // the server already sends them in the order set in the app
      popular: (a, b) => (b.orders || 0) - (a.orders || 0),
      new: (a, b) => String(b.added || "").localeCompare(String(a.added || "")) || String(b.id).localeCompare(String(a.id)),
      low: (a, b) => priceOf(a) - priceOf(b),
      high: (a, b) => priceOf(b) - priceOf(a),
    };
    // one-tap filters in the category row (they are the same filters as the panel, just closer)
    const QUICK = [
      { k: "u499", lbl: "Under ₹499", has: (p) => priceOf(p) <= 499, on: () => String(S.max) === "499" && S.min === "", set: (v) => { S.min = ""; S.max = v ? 499 : ""; } },
      { k: "u999", lbl: "Under ₹999", has: (p) => priceOf(p) <= 999, on: () => String(S.max) === "999" && S.min === "", set: (v) => { S.min = ""; S.max = v ? 999 : ""; } },
      { k: "sale", lbl: "On sale", has: (p) => !!off(p), on: () => S.sale, set: (v) => { S.sale = v; } },
      { k: "ready", lbl: "Ready to ship", has: (p) => p.stock > 0, on: () => S.ready, set: (v) => { S.ready = v; } },
      { k: "custom", lbl: "Personalised", has: (p) => !!(p.personalise || p.photoUpload), on: () => S.custom, set: (v) => { S.custom = v; } },
    ];
    const filterCount = () => S.mats.size + S.cols.size + (S.min !== "" || S.max !== "" ? 1 : 0) + (S.sale ? 1 : 0) + (S.custom ? 1 : 0) + (S.ready ? 1 : 0);

    function buildFilters() {
      const all = products || [];
      // categories that have products, in the app's order, then any others
      const used = [...new Set(all.map((p) => p.category))];
      const order = [...categories.filter((c) => used.includes(c)), ...used.filter((c) => !categories.includes(c))];
      const quick = QUICK.filter((x) => all.some(x.has)).map((x) => { const on = x.on(); return `<button type="button" class="mfilter__btn mfilter__btn--q${on ? " is-on" : ""}" data-qf="${x.k}" aria-pressed="${on}">${x.lbl}</button>`; }).join("");
      cats.innerHTML = `<button type="button" class="mfilter__btn mfilter__btn--gift" data-gift>🎁 ${"Gift finder"}</button>`
        + [["all", `🛍️ ${"Everything"}`], ...order.map((c) => [c, `${icon(c)} ${esc(c)}`])]
        .map(([k, lbl]) => `<button type="button" class="mfilter__btn${S.cat === k ? " is-on" : ""}" data-cat="${esc(k)}" aria-pressed="${S.cat === k}">${lbl} <b>${k === "all" ? all.length : all.filter((p) => p.category === k).length}</b></button>`).join("")
        + (quick ? `<span class="shop__catsep" aria-hidden="true"></span>${quick}` : "");
  
      const mats = [...new Set(all.flatMap((p) => p.materials || []))];
      $("#fMaterial").hidden = !mats.length;
      $("#fMaterial .sfilters__chips").innerHTML = mats.map((m) => `<button type="button" class="schip${S.mats.has(m) ? " is-on" : ""}" data-mat="${esc(m)}" aria-pressed="${S.mats.has(m)}">${esc(m)}</button>`).join("");
      const colours = new Map();
      all.forEach((p) => (p.colours || []).forEach((c) => { const k = colourKey(c); if (k && !colours.has(k)) colours.set(k, c); }));
      $("#fColour").hidden = !colours.size;
      $("#fColour .sfilters__swatches").innerHTML = [...colours].map(([k, c]) => `<button type="button" class="sswatch${S.cols.has(k) ? " is-on" : ""}" data-col="${esc(k)}" aria-pressed="${S.cols.has(k)}" title="${esc(c.name)}"><i class="cdot" style="--c:${esc(c.hex || "#8E8E8E")}"></i><span class="sr-only">${esc(c.name)}</span></button>`).join("");
      $("#fColourPicked").textContent = S.cols.size ? [...S.cols].map((k) => colours.get(k)?.name || k).join(", ") : "Tap a colour";
      $("#fPricePresets").innerHTML = PRESETS.map((x) => { const on = String(S.min) === String(x.min) && String(S.max) === String(x.max); return `<button type="button" class="schip${on ? " is-on" : ""}" data-preset="${x.k}" aria-pressed="${on}">${x.lbl()}</button>`; }).join("");
      $("#fMin").value = S.min; $("#fMax").value = S.max; $("#fSale").checked = S.sale; $("#fCustom").checked = S.custom; if ($("#fReady")) $("#fReady").checked = S.ready;
      search.value = S.q; sort.value = S.sort; sort.dispatchEvent(new Event("labelsync"));
      const n = filterCount(), badge = $("#shopFilterCount");
      badge.hidden = !n; badge.textContent = n;
    }

    function activeChips() {
      const chips = [];
      if (S.q) chips.push([`“${esc(S.q)}”`, () => { S.q = ""; }]);
      S.mats.forEach((m) => chips.push([esc(m), () => S.mats.delete(m)]));
      S.cols.forEach((k) => chips.push([esc(k[0].toUpperCase() + k.slice(1)), () => S.cols.delete(k)]));
      if (S.min !== "" || S.max !== "") chips.push([`${S.min !== "" ? inr(S.min) : "₹0"} – ${S.max !== "" ? inr(S.max) : "∞"}`, () => { S.min = ""; S.max = ""; }]);
      if (S.sale) chips.push(["On sale", () => { S.sale = false; }]);
      if (S.custom) chips.push(["Personalised", () => { S.custom = false; }]);
      if (S.ready) chips.push(["Ready to ship", () => { S.ready = false; }]);
      $("#shopActive").innerHTML = chips.map(([l], i) => `<button type="button" class="achip" data-i="${i}">${l} <span aria-hidden="true">✕</span><span class="sr-only">${"remove"}</span></button>`).join("");
      $$("#shopActive .achip").forEach((b) => b.addEventListener("click", () => { chips[+b.dataset.i][1](); update(); }));
    }

    function render() {
      grid.setAttribute("aria-busy", "false");
      const list = (products || []).filter((p) => matches(p)).slice().sort(S.q && cheap(S.q) && S.sort === "featured" ? sorters.low : sorters[S.sort] || sorters.featured);
      $("#shopCount").innerHTML = products ? `<b>${list.length}</b> ${LANG === "en" ? (list.length === 1 ? "design" : "designs") : (list.length === 1 ? "design mila" : "designs mile")}` : "";
      if (!products) { grid.innerHTML = skeletons(8); return; }
      if (!products.length) {
        grid.innerHTML = `<div class="pgrid__empty"><p class="pgrid__emoji" aria-hidden="true">🖨️</p><h3>${"The shop opens soon!"}</h3><p>${"We're printing the first designs. Meanwhile, send us your own idea."}</p><a href="pricing.html#quote" class="btn btn--accent">⚡ ${"Custom print price"}</a></div>`;
        return;
      }
      shown = list; upto = STEP; eager = 0;
      grid.innerHTML = list.length ? list.slice(0, upto).map(card).join("") + (list.length <= upto ? customTile() + giftTile() : `<span class="pgrid__more" id="shopMore" aria-hidden="true"><span class="spinner"></span></span>`)
        : `<div class="pgrid__empty"><p class="pgrid__emoji" aria-hidden="true">🔍</p><h3>${"Nothing matches"}</h3><p>${"Try fewer filters, or tell us what you're looking for."}</p><button type="button" class="btn btn--ghost" data-clear>${"Clear filters"}</button></div>`;
      $("[data-clear]", grid)?.addEventListener("click", clearAll);
      activeChips(); watchMore();
    }
    const STEP = 12; let shown = [], upto = 0;
    function more() {
      const m = $("#shopMore", grid); if (!m || upto >= shown.length) return;
      const next = shown.slice(upto, upto + STEP); upto += next.length;
      m.insertAdjacentHTML("beforebegin", next.map(card).join(""));
      if (upto >= shown.length) m.outerHTML = customTile() + giftTile();
    }
    // load the next cards when the end of the list is within about a screen (also after a fast fling past it)
    let moreBusy = false;
    function watchMore() {
      if (moreBusy) return; moreBusy = true;
      requestAnimationFrame(() => { moreBusy = false; const m = $("#shopMore", grid); if (m && m.getBoundingClientRect().top < innerHeight + 900) { more(); watchMore(); } });
    }
    addEventListener("scroll", watchMore, { passive: true });
    const up = document.createElement("button");
    up.type = "button"; up.className = "totop"; up.setAttribute("aria-label", "Back to top"); up.hidden = true;
    up.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>`;
    up.addEventListener("click", () => scrollTo({ top: 0, behavior: "smooth" }));
    document.body.appendChild(up);
    let upOn = false;
    addEventListener("scroll", () => { const on = scrollY > innerHeight * 1.5; if (on !== upOn) { upOn = on; up.hidden = false; up.classList.toggle("is-on", on); } }, { passive: true });
    function update() { writeUrl(); buildFilters(); render(); }
    function clearAll() { Object.assign(S, { q: "", mats: new Set(), cols: new Set(), min: "", max: "", sale: false, custom: false, ready: false }); update(); }

    // events (delegated: the buttons are rebuilt on every change)
    cats.addEventListener("click", (e) => {
      const b = e.target.closest("[data-cat]"), q = e.target.closest("[data-qf]"), g = e.target.closest("[data-gift]");
      if (b) { S.cat = b.dataset.cat; update(); toTop(); }
      if (q) { const x = QUICK.find((y) => y.k === q.dataset.qf); x.set(!x.on()); update(); toTop(); }
      if (g) giftFinder();
    });
    // after a filter tap, bring the top of the list back into view (only if we're below it)
    const toTop = () => { const r = $(".shop__main").getBoundingClientRect(); if (r.top < 0) scrollTo({ top: scrollY + r.top - (cats.offsetHeight + navH() + 8), behavior: "smooth" }); };
    const navH = () => ($(".nav") || {}).offsetHeight || 0;
    const setNav = () => document.documentElement.style.setProperty("--navh", navH() + "px");
    setNav(); addEventListener("resize", setNav, { passive: true });
    // the row gets a soft shadow once it is stuck under the header
    if ("IntersectionObserver" in window) {
      const pin = document.createElement("span"); pin.className = "shop__catspin"; cats.before(pin);
      new IntersectionObserver(([e]) => cats.classList.toggle("is-stuck", !e.isIntersecting && e.boundingClientRect.top < navH() + 10), { rootMargin: `-${navH() + 1}px 0px 0px 0px` }).observe(pin);
    }

    // 7. gift finder: who, budget, occasion, then the best matches
    const GIFT = {
      who: [["friend", "👫 Friend", "keychain desk fun cute gift figure stand"], ["partner", "💞 Partner", "love couple heart photo name lamp lithophane personalised"], ["kid", "🧒 Kid", "toy kids fun figure game dino animal puzzle"],
        ["parent", "👨‍👩‍👧 Parent", "photo home decor planter lamp frame name"], ["colleague", "💼 Colleague", "desk organiser stand pen holder phone office"], ["me", "🙋 Myself", ""]],
      budget: [["499", "Under ₹499", 0, 499], ["999", "₹500 – ₹999", 500, 999], ["1999", "₹1,000 – ₹1,999", 1000, 1999], ["any", "Any budget", 0, Infinity]],
      when: [["bday", "🎂 Birthday", "name personalised photo gift cute"], ["anniv", "💍 Anniversary", "love couple photo lamp lithophane heart"], ["fest", "🪔 Festival", "diya decor lamp home light festive"],
        ["thanks", "🙏 Thank you", "desk planter keychain stand"], ["just", "✨ Just because", ""]],
    };
    function giftFinder() {
      const pick = {}; let step = 0;
      const d = document.createElement("dialog"); d.className = "gift";
      const steps = [["who", "Who is it for?"], ["budget", "What's the budget?"], ["when", "What's the occasion?"]];
      const results = () => {
        const [, , lo, hi] = GIFT.budget.find((x) => x[0] === pick.budget);
        const kw = [GIFT.who.find((x) => x[0] === pick.who)[2], GIFT.when.find((x) => x[0] === pick.when)[2]].join(" ").split(/\s+/).filter(Boolean);
        const score = (p) => { const w = words(p); return kw.reduce((n, k) => n + (w.includes(k) ? 2 : 0), 0) + (p.personalise || p.photoUpload ? (pick.when === "bday" || pick.when === "anniv" ? 2 : 1) : 0) + Math.min(3, (p.orders || 0) / 10); };
        return (products || []).filter((p) => priceOf(p) >= lo && priceOf(p) <= hi).map((p) => [p, score(p)]).sort((a, b) => b[1] - a[1]).slice(0, 6).map((x) => x[0]);
      };
      const draw = () => {
        const done = step >= steps.length, list = done ? results() : [];
        d.innerHTML = `<div class="gift__box">
          <button type="button" class="gift__x" aria-label="${"Close"}">✕</button>
          <p class="gift__eyebrow hand">${"gift finder"} 🎁</p>
          <div class="gift__steps" aria-hidden="true">${steps.map((_, i) => `<i class="${i < step ? "is-done" : i === step ? "is-on" : ""}"></i>`).join("")}</div>
          ${done ? `<h2 class="gift__h">${list.length ? "Our picks for you" : "Nothing in that budget yet"}</h2>
            ${list.length ? `<div class="gift__list">${list.map((p) => `<a class="gift__item" href="${productUrl(p)}">${media(p, "gift__img pmedia")}<b>${esc(p.title)}</b><span>${inr(priceOf(p))}</span></a>`).join("")}</div>` : `<p class="gift__none">${"Try another budget, or tell us your idea and we'll print it."}</p>`}
            <div class="gift__foot"><button type="button" class="btn btn--ghost" data-gback>${"Start again"}</button><button type="button" class="btn btn--ink" data-gall>${"Show all in this budget"}</button></div>`
          : `<h2 class="gift__h">${steps[step][1]}</h2><div class="gift__opts">${GIFT[steps[step][0]].map((o) => `<button type="button" class="gift__opt" data-g="${o[0]}">${o[1]}</button>`).join("")}</div>
            ${step ? `<button type="button" class="gift__back" data-gprev>← ${"Back"}</button>` : ""}`}
        </div>`;
      };
      draw();
      d.addEventListener("click", (e) => {
        if (e.target === d || e.target.closest(".gift__x")) { d.close(); return; }
        const o = e.target.closest("[data-g]");
        if (o) { pick[steps[step][0]] = o.dataset.g; step++; draw(); }
        if (e.target.closest("[data-gprev]")) { step--; draw(); }
        if (e.target.closest("[data-gback]")) { step = 0; draw(); }
        if (e.target.closest("[data-gall]")) {
          const [, , lo, hi] = GIFT.budget.find((x) => x[0] === pick.budget);
          clearAll(); S.cat = "all"; S.min = lo ? lo : ""; S.max = hi === Infinity ? "" : hi; S.sort = "popular"; update(); d.close(); toTop();
        }
      });
      d.addEventListener("close", () => d.remove());
      document.body.appendChild(d); d.showModal();
    }
    if (new URLSearchParams(location.search).get("gift") === "1") setTimeout(() => products && products.length && giftFinder(), 600);

    panel.addEventListener("click", (e) => {
      const m = e.target.closest("[data-mat]"), c = e.target.closest("[data-col]"), pr = e.target.closest("[data-preset]");
      if (m) { S.mats.has(m.dataset.mat) ? S.mats.delete(m.dataset.mat) : S.mats.add(m.dataset.mat); update(); }
      if (c) { S.cols.has(c.dataset.col) ? S.cols.delete(c.dataset.col) : S.cols.add(c.dataset.col); update(); }
      if (pr) { const x = PRESETS.find((y) => y.k === pr.dataset.preset), on = String(S.min) === String(x.min) && String(S.max) === String(x.max); S.min = on ? "" : x.min; S.max = on ? "" : x.max; update(); }
    });
    let qt;
    search.addEventListener("input", () => { clearTimeout(qt); qt = setTimeout(() => { S.q = search.value.trim(); writeUrl(); render(); }, 180); });
    // suggestions under the search box: products with a photo and price, as you type
    const sugBox = document.createElement("ul");
    sugBox.className = "ssug"; sugBox.id = "shopSug"; sugBox.setAttribute("role", "listbox"); sugBox.hidden = true;
    search.closest(".shopbar__search").appendChild(sugBox);
    search.setAttribute("role", "combobox"); search.setAttribute("aria-controls", "shopSug"); search.setAttribute("aria-expanded", "false"); search.setAttribute("aria-autocomplete", "list");
    let sugAt = -1, sugList = [];
    const mark = (t, q) => { const i = t.toLowerCase().indexOf(q.toLowerCase()); return i < 0 ? esc(t) : esc(t.slice(0, i)) + "<mark>" + esc(t.slice(i, i + q.length)) + "</mark>" + esc(t.slice(i + q.length)); };
    function suggest() {
      const q = search.value.trim();
      if (q.length < 2 || !products) { sugBox.hidden = true; search.setAttribute("aria-expanded", "false"); return; }
      const ql = q.toLowerCase();
      const score = (p) => { const t = p.title.toLowerCase(); return t.startsWith(ql) ? 3 : t.split(/\s+/).some((w) => w.startsWith(ql)) ? 2 : t.includes(ql) ? 1.5 : [p.category, ...(p.tags || [])].join(" ").toLowerCase().includes(ql) ? 1 : qMatch(p, q) ? .8 : 0; };
      sugList = products.map((p) => [p, score(p)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1] || (b[0].orders || 0) - (a[0].orders || 0)).slice(0, 6).map((x) => x[0]);
      sugAt = -1;
      sugBox.innerHTML = sugList.map((p, i) => `<li role="option" id="ssug${i}"><a href="${productUrl(p)}" class="ssug__item"><img src="${esc((p.thumbs || p.images || [])[0] || "")}" alt="" loading="lazy"><span class="ssug__t"><span>${mark(p.title, q)}</span><small>${esc(p.category || "")}</small></span><b class="ssug__p">${inr(p.price)}</b></a></li>`).join("")
        + `<li role="option" id="ssug${sugList.length}"><button type="button" class="ssug__all">${sugList.length ? "See all results for" : "No match yet. Search all for"} “${esc(q)}” →</button></li>`;
      sugBox.hidden = false; search.setAttribute("aria-expanded", "true");
    }
    const moveSug = (d) => {
      const items = $$("li", sugBox); if (!items.length) return;
      sugAt = (sugAt + d + items.length) % items.length;
      items.forEach((li, i) => li.classList.toggle("is-on", i === sugAt));
      search.setAttribute("aria-activedescendant", "ssug" + sugAt);
    };
    search.addEventListener("input", suggest);
    search.addEventListener("focus", suggest);
    search.addEventListener("keydown", (e) => {
      if (sugBox.hidden) return;
      if (e.key === "ArrowDown") { e.preventDefault(); moveSug(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); moveSug(-1); }
      else if (e.key === "Escape") { sugBox.hidden = true; }
      else if (e.key === "Enter") {
        e.preventDefault();
        const on = $$("li", sugBox)[sugAt];
        if (on && on.querySelector("a")) location.href = on.querySelector("a").href;
        else { sugBox.hidden = true; S.q = search.value.trim(); writeUrl(); render(); search.blur(); }
      }
    });
    sugBox.addEventListener("click", (e) => { if (e.target.closest(".ssug__all")) { sugBox.hidden = true; S.q = search.value.trim(); writeUrl(); render(); grid.scrollIntoView({ behavior: "smooth", block: "start" }); } });
    search.addEventListener("blur", () => setTimeout(() => { sugBox.hidden = true; search.setAttribute("aria-expanded", "false"); }, 180));
    sort.addEventListener("change", () => { S.sort = sort.value; update(); });
    // our own sort menu (the phone's built-in picker doesn't match the site); the <select> stays as the value holder
    const sortWrap = sort.closest(".shopbar__sort");
    const sortBtn = document.createElement("button");
    sortBtn.type = "button"; sortBtn.className = "ssort__btn"; sortBtn.setAttribute("aria-haspopup", "listbox"); sortBtn.setAttribute("aria-expanded", "false");
    sort.tabIndex = -1; sort.setAttribute("aria-hidden", "true");
    sortWrap.appendChild(sortBtn);
    const sortMenu = document.createElement("div");
    sortMenu.className = "ssort"; sortMenu.hidden = true; sortMenu.setAttribute("role", "listbox"); sortMenu.setAttribute("aria-label", "Sort by");
    document.body.appendChild(sortMenu);
    const SORT_ICONS = { featured: "✨", popular: "🔥", new: "🆕", low: "⬆️", high: "⬇️" };
    const labelSort = () => { const o = [...sort.options].find((x) => x.value === sort.value); sortBtn.setAttribute("aria-label", "Sort: " + (o ? o.text : "")); sortBtn.innerHTML = `<span class="ssort__cur">${esc(o ? o.text : "Sort")}</span>`; };
    labelSort();
    const closeSort = () => { sortMenu.hidden = true; sortMenu.classList.remove("is-open"); sortBtn.setAttribute("aria-expanded", "false"); document.body.classList.remove("ssort-on"); };
    const openSort = () => {
      sortMenu.innerHTML = `<p class="ssort__h hand">${"Sort by"}</p>` + [...sort.options].map((o) => `<button type="button" role="option" class="ssort__opt${o.value === sort.value ? " is-on" : ""}" aria-selected="${o.value === sort.value}" data-sort="${o.value}"><i class="ssort__tick" aria-hidden="true"></i><span class="ssort__ic" aria-hidden="true">${SORT_ICONS[o.value] || "•"}</span><span class="ssort__txt">${esc(o.text)}</span></button>`).join("");
      const r = sortWrap.getBoundingClientRect(), phone = innerWidth <= 560;
      sortMenu.classList.toggle("is-sheet", phone);
      if (!phone) { sortMenu.style.top = (r.bottom + scrollY + 8) + "px"; sortMenu.style.left = Math.max(12, Math.min(r.right - 260, innerWidth - 272)) + scrollX + "px"; }
      else { sortMenu.style.top = ""; sortMenu.style.left = ""; document.body.classList.add("ssort-on"); }
      sortMenu.hidden = false; requestAnimationFrame(() => sortMenu.classList.add("is-open"));
      sortBtn.setAttribute("aria-expanded", "true");
      $(".ssort__opt.is-on", sortMenu)?.focus();
    };
    sortBtn.addEventListener("click", () => (sortMenu.hidden ? openSort() : closeSort()));
    sortMenu.addEventListener("click", (e) => {
      const b = e.target.closest("[data-sort]"); if (!b) return;
      sort.value = b.dataset.sort; sort.dispatchEvent(new Event("change")); labelSort(); closeSort(); sortBtn.focus();
    });
    sortMenu.addEventListener("keydown", (e) => {
      const opts = $$(".ssort__opt", sortMenu), i = opts.indexOf(document.activeElement);
      if (e.key === "ArrowDown") { e.preventDefault(); opts[(i + 1) % opts.length].focus(); }
      if (e.key === "ArrowUp") { e.preventDefault(); opts[(i - 1 + opts.length) % opts.length].focus(); }
      if (e.key === "Escape") { closeSort(); sortBtn.focus(); }
    });
    document.addEventListener("click", (e) => { if (!sortMenu.hidden && !sortMenu.contains(e.target) && !sortWrap.contains(e.target)) closeSort(); });
    addEventListener("resize", () => { if (!sortMenu.hidden) closeSort(); });
    sort.addEventListener("change", labelSort); sort.addEventListener("labelsync", labelSort);
    const num = (el, k) => el.addEventListener("change", () => { S[k] = el.value === "" ? "" : String(Math.max(0, Math.round(+el.value))); update(); });
    num($("#fMin"), "min"); num($("#fMax"), "max");
    $("#fSale").addEventListener("change", (e) => { S.sale = e.target.checked; update(); });
    $("#fCustom").addEventListener("change", (e) => { S.custom = e.target.checked; update(); });
    $("#fReady")?.addEventListener("change", (e) => { S.ready = e.target.checked; update(); });
    $("#shopClear").addEventListener("click", clearAll);

    // phones: filters open as a sheet from the bottom
    const open = (on) => { panel.classList.toggle("is-open", on); fBtn.setAttribute("aria-expanded", on); document.body.classList.toggle("sheet-open", on); };
    fBtn.addEventListener("click", () => open(true));
    $("#shopFiltersClose").addEventListener("click", () => open(false));
    $("#shopFiltersDone").addEventListener("click", () => { open(false); grid.scrollIntoView({ behavior: "smooth", block: "start" }); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && panel.classList.contains("is-open")) open(false); });

    addEventListener("mmp:lang", () => { buildFilters(); render(); });
    readUrl(); buildFilters(); render();
    load(() => { buildFilters(); render(); });
  }

  /* =========================================================
     Product page
     ========================================================= */
  function initProduct() {
    const box = $("#pdp"), params = new URLSearchParams(location.search), id = document.body.dataset.productId || params.get("id") || "";
    $$('#navLinks a[href="shop.html"]').forEach((a) => a.setAttribute("aria-current", "page"));
    let p = null, sel = {}, img = 0, shown = false, barIo = null, rating = null, descOpen = false;
    addEventListener("mmp:rating", (e) => { if (p && e.detail.product === p.id) { rating = e.detail; rerender(); } });

    function choose() {
      sel = { option: (p.options || [])[0] || null, material: (p.materials || [])[0] || "", colour: (p.colours || [])[0] || null, qty: 1, text: "", head: "", headCm: "", note: "", photo: null };
      showColour();
    }
    // a colour can have its own photo (set in the app): picking the colour shows it
    function showColour() {
      const n = sel.colour && sel.colour.photo, imgs = p.images || [];
      if (n && imgs[n - 1]) img = n - 1;
    }
    // …and the other way: a photo that belongs to a colour picks that colour
    function goImg(i) {
      const n = (p.images || []).length; if (!n) return;
      img = (i + n) % n;
      const c = (p.colours || []).find((x) => x.photo === img + 1);
      if (c) sel.colour = c;
      paintPick();
    }
    // photo + colour change in place (no full redraw, so nothing flickers or jumps)
    function paintPick() {
      const el = $("#pdpImg"), imgs = p.images || [];
      const want = imgs[img] ? lh(imgs[img], 900) : "";
      if (el && want && el.getAttribute("src") !== want) {
        el.classList.add("is-swap");
        const next = new Image(); next.onload = next.onerror = () => { el.removeAttribute("srcset"); el.src = want; el.classList.remove("is-swap"); }; next.src = want;
      }
      box.querySelectorAll(".pdp__thumb").forEach((t, i) => t.classList.toggle("is-on", i === img));
      box.querySelectorAll(".pdp__dot").forEach((t, i) => t.classList.toggle("is-on", i === img));

      box.querySelectorAll("[data-col]").forEach((b) => { const on = p.colours[+b.dataset.col] === sel.colour; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); });
      const lab = box.querySelector(".ogroup__swatches")?.closest(".ogroup")?.querySelector(".ogroup__label b"); if (lab && sel.colour) lab.textContent = sel.colour.name;
    }

    // honest nudges: real stock and real orders from the last 7 days
    function nudges() {
      const n = [];
      if (p.stock > 0 && p.stock <= 5) n.push(`<span class="pnudge pnudge--hot">⚡ Only ${p.stock} left ready to ship</span>`);
      else if (p.stock > 5) n.push(`<span class="pnudge pnudge--hot">⚡ Ready to ship</span>`);
      else if (p.stock === 0) n.push(`<span class="pnudge">🖨️ ${"Made to order: we print yours fresh"}</span>`);
      if (p.week >= 2) n.push(`<span class="pnudge">🔥 ${p.week} people ordered this week</span>`);
      return n.length ? `<p class="pnudges">${n.join("")}</p>` : "";
    }
    // the product's height in cm, from its specs ("Height: 22 cm") or its size ("22 × 14 cm", height first)
    function sizeCm() {
      const sp = (p.specs || []).find((x) => /height|tall/i.test(x.k));
      const m = String(sp ? sp.v : p.size || "").replace(",", ".").match(/(\d+(?:\.\d+)?)\s*(mm|cm)?/i);
      if (!m) return 0;
      const v = Number(m[1]) / (/mm/i.test(m[2] || "") ? 10 : 1);
      return v >= 2 && v <= 200 ? v : 0;
    }
    // size guide: the product on a ruler, drawn to scale, with its height in big friendly numbers
    function sizeGuide() {
      const h = sizeCm(); if (!h) return;
      const top = Math.max(5, Math.ceil(h / 5) * 5 + 5), perCm = 260 / top, px = (cm) => Math.round(cm * perCm);
      const phones = h / 15;   // a phone is about 15 cm tall: an easy thing to picture
      const ticks = Array.from({ length: top + 1 }, (_, i) => i).map((i) => `<i class="sizeg__tick${i % 5 ? "" : " is-big"}" style="bottom:${px(i)}px">${i % 5 || !i ? "" : `<b>${i}</b>`}</i>`).join("");
      const d = document.createElement("dialog"); d.className = "sizeg sizeg--v2";
      d.innerHTML = `<form method="dialog" class="sizeg__box">
        <button class="sizeg__x" aria-label="Close">✕</button>
        <p class="sizeg__kicker mono">${"Size guide"}</p>
        <div class="sizeg__big"><b>${h}</b><span>cm<small>${"tall"}</small></span></div>
        <div class="sizeg__stage2">
          <div class="sizeg__ruler2">${ticks}</div>
          <figure class="sizeg__prod2" style="height:${px(h)}px"><img src="${esc((p.images || [])[img] || (p.images || [])[0] || "")}" alt="${esc(p.title)}">
            <span class="sizeg__arrow" aria-hidden="true"><span>${h} cm</span></span></figure>
        </div>
        <p class="sizeg__fun hand">${phones < 0.7 ? "smaller than your phone 📱" : phones <= 1.25 ? "about as tall as your phone 📱" : `about ${Math.round(phones * 2) / 2} phones tall 📱`}</p>
        ${p.size ? `<p class="sizeg__note">${"Full size"}: <b>${esc(p.size)}</b>. ${"Drawn to scale; each print can vary by a few millimetres."}</p>` : `<p class="sizeg__note">${"Drawn to scale; each print can vary by a few millimetres."}</p>`}
      </form>`;
      document.body.appendChild(d); d.addEventListener("close", () => d.remove()); d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
      d.showModal();
    }
    // the description: plain paragraphs, and lines like "WARM LIGHT: soft glow..." or "• ..." become a feature list
    function descHtml() {
      const lines = String(p.description || "").split(/\n+/).map((x) => x.trim()).filter(Boolean);
      const isBullet = (l) => /^[-•*]\s+/.test(l) || /^[A-Z0-9][A-Z0-9 &/'’+-]{2,40}:\s/.test(l);
      const paras = lines.filter((l) => !isBullet(l)), bul = lines.filter(isBullet).map((l) => l.replace(/^[-•*]\s+/, ""));
      const KEEP = { led: "LED", "3d": "3D", pla: "PLA", petg: "PETG", usb: "USB", uv: "UV", e27: "E27", diy: "DIY" };
      const nice = (h) => h.toLowerCase().replace(/^./, (c) => c.toUpperCase()).replace(/\b[a-z0-9]+\b/g, (w) => KEEP[w] || w);
      const li = (l) => { const m = l.match(/^([^:]{3,42}):\s+(.+)$/); return m && m[1] === m[1].toUpperCase() ? `<li><b>${esc(nice(m[1]))}</b> ${esc(m[2])}</li>` : `<li>${esc(l)}</li>`; };
      const long = paras.join(" ").length > 220 || bul.length > 3;
      return `<h2 class="pdp__h">${"About this design"}</h2><div class="pdp__lead${descOpen ? " is-open" : ""}">
        ${paras.length ? `<p id="pdpDesc">${paras.map(esc).join("<br><br>")}</p>` : ""}
        ${bul.length ? `<ul class="pdp__feat" id="pdpFeat">${bul.map(li).join("")}</ul>` : ""}
        ${long ? `<button type="button" class="pdp__more-btn" id="pdpDescMore" aria-expanded="${descOpen}" aria-controls="${paras.length ? "pdpDesc" : "pdpFeat"}">${descOpen ? "Show less" : "Read more"}</button>` : ""}</div>`;
    }
    // sizes from the specs: "Height: 28.2 cm", "Width: 16 cm", "Base diameter: 10 cm", "Shade height: 20 cm"...
    function dims() {
      const cm = (v) => { const m = String(v || "").replace(",", ".").match(/(\d+(?:\.\d+)?)\s*(mm|cm|m\b)?/i); if (!m) return 0;
        const u = (m[2] || "cm").toLowerCase(); return Math.round(Number(m[1]) / (u === "mm" ? 10 : u === "m" ? 0.01 : 1) * 10) / 10; };
      const get = (re, not) => { const x = (p.specs || []).find((s) => re.test(s.k) && !(not && not.test(s.k))); return x ? cm(x.v) : 0; };
      return { h: get(/^(total\s+)?height|^tall/i), w: get(/width|^(top\s+|upper\s+)?diameter/i, /base/i), d: get(/depth|length/i), base: get(/base.*(diameter|width)/i),
        top: get(/(shade|upper|top).*height/i), bottom: get(/(base|bottom|stand).*height/i) };
    }
    // "16 × 15 cm", height first: for the size button and the specifications
    function sizeLine() {
      const d = dims(), n = (v) => String(v).replace(/\.0$/, "");
      return [d.h, d.w, d.d].filter(Boolean).map(n).join(" × ") + " cm";
    }
    // a drawing of the product with its sizes marked around the photo
    function dimsHtml() {
      const d = dims(); if (!d.h && !d.w) return "";
      const n = (v) => `${String(v).replace(/\.0$/, "")} cm`;
      const photo = (p.images || [])[0];
      const chips = [d.d && `${"Depth"} <b>${n(d.d)}</b>`, p.grams && `${"Weight"} <b>${Math.round(p.grams)} g</b>`].filter(Boolean);
      return `<section class="pdp__sec pdim" id="pdpDims"><h2 class="pdp__h">${"Product dimensions"}</h2>
        <figure class="pdim__fig">
          ${d.w ? `<span class="pdim__w"><i></i><em>${n(d.w)}</em></span>` : ""}
          ${d.h ? `<span class="pdim__h"><i></i><em>${n(d.h)}</em></span>` : ""}
          ${d.top || d.bottom ? `<span class="pdim__parts">${d.top ? `<span style="flex:${d.top}"><i></i><em>${n(d.top)}</em></span>` : ""}${d.bottom ? `<span style="flex:${d.bottom}"><i></i><em>${n(d.bottom)}</em></span>` : ""}</span>` : ""}
          ${photo ? `<img src="${esc(lh(photo, 700))}" alt="${esc(p.title)}: size" loading="lazy">` : `<span class="pdim__ph" aria-hidden="true">📐</span>`}
          ${d.base ? `<span class="pdim__b"><i></i><em>${n(d.base)} ${"base"}</em></span>` : ""}
        </figure>
        <p class="pdim__note">${chips.length ? chips.join(" · ") + " · " : ""}${"each print can vary by a few millimetres."}</p></section>`;
    }
    // the specifications table: what the app filled in, then the basics every product has
    function specRows() {
      const DIM = /^(height|width|depth|length|diameter|base diameter|base height|top part height|shade height)$/i;
      const rows = (p.specs || []).filter((x) => !DIM.test(x.k.trim())).map((x) => [x.k, x.v]);
      const has = (k) => rows.some((r) => r[0].toLowerCase() === k.toLowerCase());
      const add = (k, v) => { if (v && !has(k)) rows.push([k, v]); };
      const d = dims();
      if (d.h || d.w) rows.unshift(["Size", `${sizeLine()} (${[d.h && "H", d.w && "W", d.d && "D"].filter(Boolean).join(" × ")})`]);
      add("Material", (p.materials || []).join(", "));
      add("Colours", (p.colours || []).map((c) => c.name).join(", "));
      add("Size", p.size);
      add("Weight", p.grams ? `${Math.round(p.grams)} g` : "");
      add("Personalised", p.photoUpload ? "Printed from your photo" : p.personalise ? p.personalise : "");
      add("Brand", "MakeMeProto");
      add("Made in", `${CONFIG.city || "Ahmedabad"}, India (3D printed to order)`);
      return rows;
    }
    // the customer's photo, for products printed from a photo
    function photoBox() {
      const ph = sel.photo;
      return `<div class="ogroup pphoto${ph && ph.error ? " is-bad" : ""}" id="pdpPhotoBox">
        <p class="ogroup__label">📷 ${"Your photo"} <small class="pphoto__req">${"needed to order"}</small></p>
        <label class="pphoto__drop${ph && ph.thumb ? " has-photo" : ""}">
          <input type="file" id="pdpPhoto" accept="image/*" class="sr-only">
          ${ph && ph.thumb ? `<img src="${esc(ph.thumb)}" alt="${"Your photo"}">` : `<span class="pphoto__icon" aria-hidden="true">🖼️</span>`}
          <span class="pphoto__txt">${ph && ph.busy ? "Uploading your photo…" : ph && ph.id ? `<b>${"Photo added"} ✓</b><small>${esc(ph.name || "")} · ${"tap to change"}</small>` : `<b>${"Upload a photo"}</b><small>${"JPG or PNG, up to 12 MB"}</small>`}</span>
        </label>
        <p class="pphoto__tip">${ph && ph.error ? esc(ph.error) : "Bright, clear photos with a simple background print best. We check every photo and confirm with you on WhatsApp before printing."}</p>
      </div>`;
    }
    async function uploadPhoto(file) {
      if (!file) return;
      if (!/^image\//.test(file.type) && !/\.(heic|heif)$/i.test(file.name)) { sel.photo = { error: "Please choose a photo." }; rerender(); return; }
      sel.photo = { busy: true, name: file.name }; rerender();
      try {
        // shrink big photos on the phone first (faster upload); HEIC and others the browser can't read go as they are
        let blob = file, name = file.name, thumb = "";
        try {
          const bmp = await createImageBitmap(file), k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
          const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
          blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9)); name = name.replace(/\.[^.]+$/, "") + ".jpg";
          const t = document.createElement("canvas"), tk = 240 / Math.max(c.width, c.height); t.width = Math.round(c.width * tk); t.height = Math.round(c.height * tk);
          t.getContext("2d").drawImage(c, 0, 0, t.width, t.height); thumb = t.toDataURL("image/jpeg", 0.75);
        } catch (e) { /* the browser can't read it: send the original */ }
        if (blob.size > 12 * 1048576) throw new Error("That photo is bigger than 12 MB. Please choose a smaller one.");
        const res = SAMPLE ? { ok: true, id: "sample-photo-0000000000000000" } : await postEntry({ form: "photo", name, data: await toBase64(blob), product: p.id, website: $('#pdpForm input[name="website"]')?.value || "" });
        if (!res || !res.ok) throw new Error((res && res.message) || "The photo didn't upload. Please try again.");
        sel.photo = { id: res.id, name: file.name, thumb };
      } catch (e) { sel.photo = { error: e.message || "The photo didn't upload. Please try again." }; }
      rerender();
    }
    const unit = () => p.price + (sel.option ? sel.option.add || 0 : 0);
    const total = () => unit() * sel.qty;

    // masks, helmets and other things worn on the head need a head size
    const wearable = (x) => /\b(mask|helmet|cowl|headgear|crown)\b/i.test([x.title, x.category, ...(x.tags || [])].join(" "));
    const SIZES = window.mmpHeadSizes ? window.mmpHeadSizes() : CONFIG.headSizes || [];
    function headPicker() {
      const custom = sel.head === "custom";
      return `<div class="ogroup headsize" id="pdpHead">
        <div class="headsize__top"><p class="ogroup__label">${"Choose your head size"}${sel.head && !custom ? `: <b>${esc(SIZES.find((h) => h.k === sel.head)?.cm || "")}</b>` : ""}</p>
          <button type="button" class="headsize__how" id="pdpHow" aria-expanded="false" aria-controls="pdpHowBox">📏 ${"How to measure"}</button></div>
        <div class="ogroup__chips" role="radiogroup" aria-label="${"Head size"}">${SIZES.map((h) => `<button type="button" class="ochip headsize__chip${sel.head === h.k ? " is-on" : ""}" data-head="${esc(h.k)}" role="radio" aria-checked="${sel.head === h.k}"><b>${esc(h.k)}</b><small>${esc(h.cm)}</small></button>`).join("")}
          <button type="button" class="ochip headsize__chip${custom ? " is-on" : ""}" data-head="custom" role="radio" aria-checked="${custom}"><b>${"Custom"}</b><small>${"in cm"}</small></button></div>
        ${custom ? `<label class="field headsize__cm"><span>${"Head circumference (cm)"}</span><input type="number" id="pdpHeadCm" inputmode="decimal" min="40" max="75" step="0.5" value="${esc(sel.headCm)}" placeholder="57"></label>` : ""}
        <div class="headsize__box" id="pdpHowBox" hidden>
          <svg viewBox="0 0 120 90" aria-hidden="true"><ellipse cx="60" cy="50" rx="34" ry="36" class="hs-head"/><path d="M24 44c10 8 62 8 72 0" class="hs-tape"/><path d="M96 44l8-4M96 44l8 4" class="hs-tape"/><text x="60" y="84" class="hs-txt">cm</text></svg>
          <ol><li>${"Take a soft measuring tape (the tailor kind)."}</li><li>${"Wrap it around your head, just above the eyebrows and ears, at the widest part."}</li><li>${"Snug, not tight. Pick the size that matches the cm."}</li></ol>
          <p>${"Between two sizes? Pick the bigger one. We confirm the fit with you on WhatsApp before printing."}</p>
        </div>
      </div>`;
    }
    const headLabel = () => sel.head === "custom" ? (sel.headCm ? `${sel.headCm} cm` : "") : (() => { const h = SIZES.find((x) => x.k === sel.head); return h ? `${h.k} (${h.cm})` : ""; })();

    function seo() {
      document.title = `${p.title}: 3D Printed ${p.category || "Design"} | MakeMeProto`;
      const desc = (p.description || `${p.title}, 3D printed in Ahmedabad.`).replace(/\s+/g, " ").slice(0, 155);
      $('meta[name="description"]')?.setAttribute("content", desc);
      // each product is its own page for Google: its address, not the blank product.html
      const own = "https://makemeproto.com/" + productUrl(p).replace(/[?&]sample=1$/, "");
      let can = $('link[rel="canonical"]');
      if (!can) { can = document.createElement("link"); can.rel = "canonical"; document.head.appendChild(can); }
      can.href = own;
      let ogu = $('meta[property="og:url"]');
      if (!ogu) { ogu = document.createElement("meta"); ogu.setAttribute("property", "og:url"); document.head.appendChild(ogu); }
      ogu.setAttribute("content", own);
      let ld = $("#productLd");
      if (!ld) { ld = document.createElement("script"); ld.type = "application/ld+json"; ld.id = "productLd"; document.head.appendChild(ld); }
      ld.textContent = JSON.stringify({ "@context": "https://schema.org", "@type": "Product", name: p.title, description: desc, image: p.images, sku: p.id, category: p.category,
        brand: { "@type": "Brand", name: "MakeMeProto" },
        offers: { "@type": "Offer", priceCurrency: "INR", price: p.price, availability: p.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/MadeToOrder", url: own,
          seller: { "@id": "https://makemeproto.com/#business" }, shippingDetails: { "@type": "OfferShippingDetails", shippingDestination: { "@type": "DefinedRegion", addressCountry: "IN" } } } });
    }

    function chips(list, cur, attr, label) {
      return list.map((x, i) => {
        const name = typeof x === "string" ? x : x.name, on = (typeof x === "string" ? x : x.name) === (typeof cur === "string" ? cur : cur && cur.name);
        return `<button type="button" class="ochip${on ? " is-on" : ""}" data-${attr}="${i}" aria-pressed="${on}">${esc(name)}${x.add ? ` <small>+${inr(x.add)}</small>` : ""}</button>`;
      }).join("");
    }

    function render() {
      if (!p) return;
      const pct = off(p), imgs = p.images || [];
      $("#pdpCrumbs").innerHTML = `<a href="shop.html">Shop</a><span aria-hidden="true">/</span><a href="shop.html?cat=${encodeURIComponent(p.category)}">${esc(p.category)}</a><span aria-hidden="true">/</span><span aria-current="page">${esc(p.title)}</span>`;
      box.setAttribute("aria-busy", "false");
      box.innerHTML = `
        <div class="pdp__gallery">
          <div class="pdp__main">
            ${imgs.length ? `<img id="pdpImg" src="${esc(lh(imgs[img] || imgs[0], 900))}"${srcset(imgs[img] || imgs[0], [600, 900, 1400])} sizes="(max-width: 760px) 100vw, 50vw" alt="${esc(p.title)}" fetchpriority="high" decoding="async">` : `<span class="pmedia pmedia--none pdp__none"><span class="pmedia__emoji" aria-hidden="true">${icon(p.category)}</span></span>`}
            ${p.featured ? `<span class="pcard__sticker pcard__sticker--big hand">${"Crowd favourite ⭐"}</span>` : ""}
            ${heart(p, "wish--photo")}
            <button type="button" class="pdp__sharefab" id="pdpShare" aria-label="${T("Share karo", "Share")}" title="${T("Share karo", "Share")}"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg></button>
            ${p.model ? `<button type="button" class="pdp__3d" data-view3d="${esc(p.id)}"><span class="pdp__3dcube" aria-hidden="true">🧊</span> ${T("3D mein ghumao", "Spin in 3D")}</button>` : ""}
          </div>
          ${imgs.length > 1 ? `<span class="pdp__dots" role="group" aria-label="${"Photos"}">${imgs.map((_, i) => `<button type="button" class="pdp__dot${i === img ? " is-on" : ""}" data-dot="${i}" aria-label="${"Photo"} ${i + 1}"></button>`).join("")}</span>` : ""}
          ${imgs.length > 1 ? `<div class="pdp__thumbs" role="group" aria-label="${"Photos"}">${(p.thumbs || imgs).map((t, i) => `<button type="button" class="pdp__thumb${i === img ? " is-on" : ""}" data-img="${i}" aria-label="${"Photo"} ${i + 1}"><img src="${esc(t)}" alt="" loading="lazy"></button>`).join("")}</div>` : ""}
        </div>

        <div class="pdp__info">
          <p class="pcard__cat mono">${icon(p.category)} ${esc(p.category)}</p>
          <h1 class="pdp__title">${esc(p.title)}</h1>
          ${rating ? `<a class="pdp__rating" href="#reviews"><span class="pdp__rate">${rating.average.toFixed(1)} ${window.mmpFace ? mmpFace(rating.average) : "★"}</span><span>${rating.count} ${rating.count === 1 ? "review" : "reviews"}</span></a>` : ""}
          <p class="pdp__price"><span id="pdpUnit">${inr(unit())}</span>${p.was > p.price ? `<span class="psave"><s>${inr(p.was + (sel.option ? sel.option.add || 0 : 0))}</s><span class="psave__off">${pct}% off</span></span>` : ""}</p>
          ${(() => { const pr = window.mmpPromo ? window.mmpPromo() : {}, t = (pr.qtyTiers || []).slice().sort((a, b) => a.min - b.min);
            return t.length ? `<p class="pdp__tiers">📦 ${t.map((x) => `${x.min}+ ${pr.tierBy === "cart" ? "pieces in cart" : "pieces"}: ${x.pct}% off`).join(" · ")}</p>` : ""; })()}
          ${pct ? `<p class="pdp__deal hand">${"On sale right now! 🎉"}</p>` : ""}
          <div data-offers></div>
          ${nudges()}
          ${wearable(p) || /\b(spare|replacement|part|parts|gear|clip|knob|bracket)\b/i.test([p.title, p.category, ...(p.tags || [])].join(" ")) ? `<button type="button" class="fitg" data-fit-info><span class="fitg__tape" aria-hidden="true"></span><span class="fitg__t"><b class="hand">${T("Fit ki guarantee ✌️", "Fit guaranteed ✌️")}</b><span>${T("Fit nahi hua? Hum free mein theek karenge ya dobara print karenge.", "Doesn't fit? We refit it or reprint it, free.")}</span><u>${T("Kaise kaam karta hai →", "How it works →")}</u></span><svg class="fitg__tapem" viewBox="0 0 90 60" aria-hidden="true"><rect x="4" y="22" width="56" height="34" rx="8"/><circle cx="32" cy="39" r="9"/><path d="M60 30h26v14H60"/><path d="M66 30v5M72 30v8M78 30v5M84 30v8"/></svg></button>` : ""}

          <form class="pdp__form" id="pdpForm" novalidate>
            <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
            ${(p.options || []).length ? `<div class="ogroup"><p class="ogroup__label">${"Choose a size"}</p><div class="ogroup__chips">${chips(p.options, sel.option, "opt")}</div></div>` : ""}
            ${(p.materials || []).length > 1 ? `<div class="ogroup"><p class="ogroup__label">${"Choose a material"}</p><div class="ogroup__chips">${chips(p.materials, sel.material, "mat")}</div></div>` : ""}
            ${(p.colours || []).length ? `<div class="ogroup"><p class="ogroup__label">${"Colour"}: <b>${esc(sel.colour ? sel.colour.name : "")}</b></p><div class="ogroup__swatches">${p.colours.map((c, i) => `<button type="button" class="oswatch${sel.colour === c ? " is-on" : ""}" data-col="${i}" aria-pressed="${sel.colour === c}" title="${esc(c.name)}"><i class="cdot" style="--c:${esc(c.hex || "#8E8E8E")}"></i><span class="sr-only">${esc(c.name)}</span></button>`).join("")}</div></div>` : ""}
            ${dims().h || dims().w ? `<button type="button" class="pdp__sizebtn" id="pdpSize">📏 ${sizeLine()} · ${"see dimensions"}</button>` : sizeCm() ? `<button type="button" class="pdp__sizebtn" id="pdpSize">📏 ${"Size guide: how big is it?"}</button>` : ""}
            ${p.photoUpload ? photoBox() : ""}
            ${p.personalise ? `<label class="field ogroup"><span>✏️ ${esc(p.personalise)}</span><input type="text" id="pdpText" maxlength="40" value="${esc(sel.text)}" placeholder="${"e.g. Aarav"}"></label>` : ""}
            ${wearable(p) ? headPicker() : ""}
            <details class="pdp__note"${sel.note ? " open" : ""}>
              <summary>✏️ ${"Custom request? Add a note"} <small>${"optional"}</small></summary>
              <label class="field"><span class="sr-only">${"Note for us"}</span><textarea id="pdpNote" maxlength="300" rows="3" placeholder="${"e.g. matte finish, thinner straps, black mesh on the eyes…"}">${esc(sel.note)}</textarea><small class="pdp__count mono"><span id="pdpNoteN">${sel.note.length}</span>/300</small></label>
            </details>
            <div class="ogroup ogroup--row">
              <p class="ogroup__label">${"Quantity"}</p>
              <div class="qty"><button type="button" data-qty="-1" aria-label="${"Less"}">−</button><output id="pdpQty">${sel.qty}</output><button type="button" data-qty="1" aria-label="${"More"}">+</button></div>
            </div>
            <div class="pdp__buy">
              <div class="pdp__total"><span class="mono">${"Total"}</span><b id="pdpTotal">${inr(total())}</b></div>
              <div class="pdp__cta pdp__cta--two">
                <button type="button" class="btn btn--ink pdp__add" id="pdpAdd">
                  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M5 8h14l-1.2 11.1a2 2 0 0 1-2 1.9H8.2a2 2 0 0 1-2-1.9L5 8Z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/></svg>
                  ${"Add to cart"}
                </button>
                <button type="button" class="btn btn--accent pdp__now" id="pdpNow"><svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/></svg>${"Buy now"}</button>
              </div>
              <p class="pdp__hint" id="pdpHint" aria-live="polite"></p>
              <details class="pdp__wa">
                <summary><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Z"/></svg>${"Prefer to order on WhatsApp?"}</summary>
                <p class="pdp__nudge hand">${"Chat first, pay later 🤝"}</p>
                <div class="field-row">
                  <label class="field"><span>${"Your name"}</span><input type="text" id="pdpName" autocomplete="name" maxlength="80" required></label>
                  <label class="field"><span>WhatsApp</span><input type="tel" id="pdpPhone" autocomplete="tel" inputmode="tel" maxlength="16" placeholder="98765 43210" required></label>
                </div>
                <button type="submit" class="btn btn--wa btn--block pdp__order">${"Send order on WhatsApp"}</button>
                <p class="pdp__hint" id="pdpWaHint" aria-live="polite"></p>
              </details>
              <ul class="pdp__trust">
                <li><b>🖨️</b>${"Printed to order"}</li>
                <li><b>📦</b>${`At your door in ~${window.mmpDays ? window.mmpDays() : 10} days`}</li>
                <li><b>🛟</b>${"Damaged or doesn't fit? Fixed free"}</li>
              </ul>
            </div>
          </form>
          <div class="pdp__about">
          ${p.description ? descHtml() : ""}
          </div>

          <div class="pdp__more">
            ${dimsHtml()}
            <section class="pdp__sec"><h2 class="pdp__h">${"Specifications"}</h2>
              <table class="pspec${specRows().length > 7 ? " is-folded" : ""}" id="pdpSpecs"><tbody>${specRows().map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</tbody></table>
              ${specRows().length > 7 ? `<button type="button" class="pdp__more-btn" id="pdpSpecMore" aria-expanded="false" aria-controls="pdpSpecs">${"Show all"} ${specRows().length} ${"details"}</button>` : ""}
            </section>
            <section class="pdp__sec pqa" data-qa="${esc(p.id)}"></section>
            <div class="pdp__actions">
              <a class="btn btn--ink pdp__askbtn" id="pdpAsk" href="#" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg><span>${"Ask a question"}</span></a>
            </div>
          </div>
        </div>`;
      // phones: a bar with the total and the order button, while the real button is off screen
      let bar = $("#pdpBar");
      if (!bar) { bar = document.createElement("div"); bar.id = "pdpBar"; bar.className = "pdpbar"; document.body.appendChild(bar); }
      bar.innerHTML = `<div class="pdpbar__price"><span class="mono">${"Total"}</span><b id="pdpBarTotal">${inr(total())}</b></div><button type="button" class="btn btn--ink pdpbar__add" aria-label="${"Add to cart"}"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M5 8h14l-1.2 11.1a2 2 0 0 1-2 1.9H8.2a2 2 0 0 1-2-1.9L5 8Z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/></svg></button><button type="button" class="btn btn--accent pdpbar__go">${BOLT_SVG}<span>${"Buy now"}</span></button>`;
      $(".pdpbar__add", bar).addEventListener("click", () => addToCart(false));
      $(".pdpbar__go", bar).addEventListener("click", () => addToCart(true));
      if ("IntersectionObserver" in window) {
        barIo?.disconnect();
        barIo = new IntersectionObserver((es) => es.forEach((e) => {
          const show = !e.isIntersecting; bar.classList.toggle("is-on", show); document.body.classList.toggle("pdpbar-on", show);
        }));
        barIo.observe($(".pdp__buy", box));
      }
      $("#pdpAsk").href = waLink(waFormat("Shop question", [["Product", `${p.title} (${p.id})`], ["Link", location.href.split("#")[0]], ["Question", ""]]));
      bind();
      window.mmpPdpExtras?.(p, box);
    }

    // full-screen photo viewer: swipe between photos, tap (or pinch) to zoom in, drag to look around
    function viewer(start) {
      const imgs = p.images || []; if (!imgs.length) return;
      let at = start, zoom = 1, ox = 0, oy = 0;
      const d = document.createElement("dialog"); d.className = "pview";
      d.innerHTML = `<button class="pview__x" aria-label="${"Close"}">✕</button><div class="pview__stage"><img class="pview__img" alt="${esc(p.title)}"></div>
        ${imgs.length > 1 ? `<button class="pview__nav pview__nav--prev" aria-label="${"Previous photo"}">‹</button><button class="pview__nav pview__nav--next" aria-label="${"Next photo"}">›</button>` : ""}
        <p class="pview__count mono"></p><p class="pview__hint hand">${"Pinch or double-tap to zoom"}</p>`;
      document.body.appendChild(d);
      const im = $(".pview__img", d), stage = $(".pview__stage", d);
      const apply = () => { im.style.transform = `translate(${ox}px, ${oy}px) scale(${zoom})`; d.classList.toggle("is-zoomed", zoom > 1); };
      const show = (i) => { at = (i + imgs.length) % imgs.length; zoom = 1; ox = oy = 0; apply(); im.src = lh(imgs[at], 1600); $(".pview__count", d).textContent = imgs.length > 1 ? `${at + 1} / ${imgs.length}` : ""; };
      show(at);
      $(".pview__x", d).addEventListener("click", () => d.close());
      $(".pview__nav--prev", d)?.addEventListener("click", () => show(at - 1));
      $(".pview__nav--next", d)?.addEventListener("click", () => show(at + 1));
      d.addEventListener("close", () => { d.remove(); goImg(at); });
      d.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") show(at - 1); if (e.key === "ArrowRight") show(at + 1); });
      // pointers: one finger drags (or swipes when not zoomed), two fingers pinch, a tap toggles zoom
      const pts = new Map(); let pinch0 = 0, zoom0 = 1, down = null, moved = false, lastTap = 0; const opened = Date.now();
      stage.addEventListener("pointerdown", (e) => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); down = { x: e.clientX, y: e.clientY, ox, oy }; moved = false;
        if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = zoom; } });
      stage.addEventListener("pointermove", (e) => {
        if (!pts.has(e.pointerId)) return;
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pts.size === 2) { const [a, b] = [...pts.values()]; zoom = Math.min(4, Math.max(1, zoom0 * Math.hypot(a.x - b.x, a.y - b.y) / (pinch0 || 1))); if (zoom === 1) { ox = oy = 0; } apply(); moved = true; return; }
        const dx = e.clientX - down.x, dy = e.clientY - down.y;
        if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
        if (zoom > 1) { ox = down.ox + dx; oy = down.oy + dy; apply(); }
      });
      const up = (e) => {
        if (!pts.has(e.pointerId)) return;
        const single = pts.size === 1; pts.delete(e.pointerId);
        if (!single || !down) return;
        const dx = e.clientX - down.x;
        if (!moved) { // double-tap: zoom in where tapped, or back out (a single tap does nothing, so it always opens at normal size)
          const now = Date.now(), dbl = now - lastTap < 320 && now - opened > 400; lastTap = now;
          if (!dbl) return;
          lastTap = 0;
          if (zoom > 1) { zoom = 1; ox = oy = 0; } else { const r = stage.getBoundingClientRect(); zoom = 2.5; ox = (r.left + r.width / 2 - e.clientX) * 1.5; oy = (r.top + r.height / 2 - e.clientY) * 1.5; }
          apply(); $(".pview__hint", d).hidden = true;
        } else if (zoom === 1 && Math.abs(dx) > 50 && imgs.length > 1) show(at + (dx < 0 ? 1 : -1));
      };
      stage.addEventListener("pointerup", up); stage.addEventListener("pointercancel", up);
      d.showModal();
    }

    // re-draw, keeping what the visitor already typed
    function rerender() {
      const k = $("#pdpName") ? { name: $("#pdpName").value, phone: $("#pdpPhone").value, text: $("#pdpText") ? $("#pdpText").value : sel.text, wa: $(".pdp__wa")?.open } : null;
      render();
      if (k) { $("#pdpName").value = k.name; $("#pdpPhone").value = k.phone; sel.text = k.text; if ($("#pdpText")) $("#pdpText").value = k.text; if (k.wa) $(".pdp__wa").open = true; }
    }
    // update just the numbers (keeps typing focus)
    function refreshTotals() {
      $("#pdpUnit").textContent = inr(unit());
      $("#pdpTotal").textContent = inr(total());
      if ($("#pdpBarTotal")) $("#pdpBarTotal").textContent = inr(total());
      $("#pdpQty").textContent = sel.qty;

    }

    function bind() {
      const f = $("#pdpForm");
      box.querySelectorAll("[data-step]").forEach((b) => b.addEventListener("click", () => goImg(img + +b.dataset.step)));
      box.querySelectorAll("[data-img]").forEach((b) => b.addEventListener("click", () => goImg(+b.dataset.img)));
      f.querySelectorAll("[data-opt]").forEach((b) => b.addEventListener("click", () => { sel.option = p.options[+b.dataset.opt]; rerender(); }));
      f.querySelectorAll("[data-mat]").forEach((b) => b.addEventListener("click", () => { sel.material = p.materials[+b.dataset.mat]; rerender(); }));
      f.querySelectorAll("[data-col]").forEach((b) => b.addEventListener("click", () => { sel.colour = p.colours[+b.dataset.col]; showColour(); paintPick(); }));
      $("#pdpPhoto")?.addEventListener("change", (e) => uploadPhoto(e.target.files && e.target.files[0]));
      $("#pdpSpecMore")?.addEventListener("click", (e) => { const t = $("#pdpSpecs"); const open = t.classList.toggle("is-folded") === false;
        e.currentTarget.textContent = open ? "Show less" : `Show all ${specRows().length} details`; e.currentTarget.setAttribute("aria-expanded", String(open)); });
      $("#pdpSize")?.addEventListener("click", () => { const d = $("#pdpDims"); if (d) d.scrollIntoView({ behavior: "smooth", block: "start" }); else sizeGuide(); });
      $("#pdpDescMore")?.addEventListener("click", (e) => {
        descOpen = !descOpen;
        e.currentTarget.closest(".pdp__lead").classList.toggle("is-open", descOpen);
        e.currentTarget.textContent = descOpen ? "Show less" : "Read more"; e.currentTarget.setAttribute("aria-expanded", String(descOpen));
      });
      f.querySelectorAll("[data-qty]").forEach((b) => b.addEventListener("click", () => { sel.qty = Math.min(99, Math.max(1, sel.qty + +b.dataset.qty)); refreshTotals(); }));
      $("#pdpText")?.addEventListener("input", (e) => { sel.text = e.target.value; });
      f.querySelectorAll("[data-head]").forEach((b) => b.addEventListener("click", () => { sel.head = b.dataset.head; rerender(); if (sel.head === "custom") $("#pdpHeadCm")?.focus(); }));
      $("#pdpHeadCm")?.addEventListener("input", (e) => { sel.headCm = e.target.value; });
      $("#pdpHow")?.addEventListener("click", (e) => { const box = $("#pdpHowBox"), open = box.hidden; box.hidden = !open; e.currentTarget.setAttribute("aria-expanded", open); });
      $("#pdpNote")?.addEventListener("input", (e) => { sel.note = e.target.value; $("#pdpNoteN").textContent = e.target.value.length; });
      // swipe between photos on phones
      const main = $(".pdp__main", box);
      let x0 = null, y0 = null, dragged = false;
      const startAt = (x, y) => { x0 = x; y0 = y; dragged = false; };
      const endAt = (x, y) => {
        if (x0 == null) return; const dx = x - x0, dy = y - y0; x0 = null;
        if ((p.images || []).length > 1 && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { dragged = true; slide(dx < 0 ? 1 : -1); goImg(img + (dx < 0 ? 1 : -1)); }
      };
      main.addEventListener("touchstart", (e) => startAt(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
      main.addEventListener("touchend", (e) => endAt(e.changedTouches[0].clientX, e.changedTouches[0].clientY));
      main.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") { startAt(e.clientX, e.clientY); e.preventDefault(); } });
      main.addEventListener("pointerup", (e) => { if (e.pointerType === "mouse") endAt(e.clientX, e.clientY); });
      main.querySelector("img")?.addEventListener("click", () => { if (dragged) { dragged = false; return; } viewer(img); });
      // a little slide so the change of photo is visible
      const slide = (dir) => { const im = $("#pdpImg"); if (!im || !im.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return; im.animate([{ transform: `translateX(${dir * 40}px)`, opacity: .35 }, { transform: "none", opacity: 1 }], { duration: 260, easing: "cubic-bezier(.2,.9,.25,1)" }); };
      box.querySelectorAll("[data-dot]").forEach((b) => b.addEventListener("click", () => { const i = +b.dataset.dot; if (i !== img) { slide(i > img ? 1 : -1); goImg(i); } }));
      $("#pdpShare").addEventListener("click", async () => {
        const url = location.href.split("#")[0];
        try { if (navigator.share) await navigator.share({ title: p.title, text: `${p.title} · MakeMeProto`, url }); else { await navigator.clipboard.writeText(url); toast({ icon: "🔗", title: "Link copied", timeout: 2500 }); } } catch (e) { /* cancelled */ }
      });
      f.addEventListener("submit", order);
      $("#pdpAdd").addEventListener("click", () => addToCart(false));
      $("#pdpNow").addEventListener("click", () => addToCart(true));
      try { const me = JSON.parse(localStorage.getItem("mmp-me") || "null"); if (me) { if (!$("#pdpName").value) $("#pdpName").value = me.name || ""; if (!$("#pdpPhone").value) $("#pdpPhone").value = me.phone || ""; } } catch (e) { /* no storage */ }
    }

    // the cart keeps one line per product + choices; adding the same again raises the quantity
    function addToCart(buyNow) {
      const hint = $("#pdpHint"), text = ($("#pdpText")?.value || "").trim();
      hint.classList.remove("is-error"); hint.textContent = "";
      if (p.personalise && !text) {
        hint.textContent = `Please fill in "${p.personalise}" first.`; hint.classList.add("is-error");
        $("#pdpText").scrollIntoView({ behavior: "smooth", block: "center" }); $("#pdpText").focus({ preventScroll: true }); return;
      }
      if (p.photoUpload && !(sel.photo && sel.photo.id)) {
        hint.textContent = sel.photo && sel.photo.busy ? "Your photo is still uploading. One moment…" : "Please upload your photo first.";
        hint.classList.add("is-error"); $("#pdpPhotoBox").scrollIntoView({ behavior: "smooth", block: "center" }); $("#pdpPhotoBox").classList.remove("shake"); void $("#pdpPhotoBox").offsetWidth; $("#pdpPhotoBox").classList.add("shake"); return;
      }
      if (wearable(p) && SIZES.length) {
        const cm = Number(sel.headCm);
        if (!sel.head || (sel.head === "custom" && !(cm >= 40 && cm <= 75))) {
          hint.textContent = sel.head === "custom" ? "Please enter your head size in cm (40 to 75)." : "Please choose your head size first.";
          hint.classList.add("is-error"); $("#pdpHead").scrollIntoView({ behavior: "smooth", block: "center" }); $("#pdpHead").classList.remove("shake"); void $("#pdpHead").offsetWidth; $("#pdpHead").classList.add("shake"); return;
        }
      }
      if (!window.mmpCart) return;
      mmpCart.add({ id: p.id, slug: p.slug || "", title: p.title, category: p.category, thumb: (p.thumbs || p.images || [])[0] || "", price: unit(),
        option: sel.option ? sel.option.name : "", material: (p.materials || []).length > 1 ? sel.material : "", colour: sel.colour ? sel.colour.name : "", hex: sel.colour ? sel.colour.hex || "" : "",
        text, textLabel: p.personalise || "", size: wearable(p) ? headLabel() : "", note: (sel.note || "").trim().slice(0, 300),
        photo: p.photoUpload && sel.photo ? sel.photo.id : "", photoName: p.photoUpload && sel.photo ? sel.photo.name || "" : "", qty: sel.qty });
      if (buyNow) { location.href = "checkout.html"; return; }
      mmpCart.openDrawer();
      sel.qty = 1; sel.note = ""; sel.photo = null; refreshTotals(); rerender();
    }

    async function order(e) {
      e.preventDefault();
      const hint = $("#pdpWaHint"), name = $("#pdpName").value.trim(), phone = $("#pdpPhone").value.trim(), text = ($("#pdpText")?.value || "").trim();
      const say = (m) => { hint.textContent = m; hint.classList.add("is-error"); };
      hint.classList.remove("is-error"); hint.textContent = "";
      if (name.length < 2) { say("Please add your name."); $("#pdpName").focus(); return; }
      if (!phoneOk(phone)) { say("Please add a valid 10-digit WhatsApp number."); $("#pdpPhone").focus(); return; }
      if (p.personalise && !text) { say(`Please fill in "${p.personalise}".`); $("#pdpText").focus(); return; }
      try { localStorage.setItem("mmp-me", JSON.stringify({ name, phone })); } catch (err) { /* no storage */ }

      const link = location.href.split("#")[0];
      const rows = [["Product", p.title], ["Code", p.id], ["Option", sel.option ? sel.option.name : null], ["Material", sel.material || null], ["Colour", sel.colour ? sel.colour.name : null],
        [p.personalise || "Personalise", text || null], ["Head size", wearable(p) ? headLabel() || null : null],
        ["Photo", p.photoUpload ? (sel.photo && sel.photo.id ? "Uploaded on the website ✓" : "I'll send it here") : null], ["Note", (sel.note || "").trim() || null], ["Quantity", sel.qty], ["Price", `${inr(unit())} × ${sel.qty} = ${inr(total())}`], ["Name", name]];
      const message = (ref) => waFormat("Shop order 🛍️", ref ? [["Ref", ref], ...rows] : rows, link);
      // open the WhatsApp tab now (inside the click, so it isn't blocked), fill it in once the order is saved
      const win = window.open("", "_blank");
      const btn = $(".pdp__order"); btn.classList.add("is-disabled");
      let ref = "";
      try {
        if (SAMPLE) throw new Error("sample products are never saved as orders");
        const res = await postEntry({ form: "quote", website: $('#pdpForm input[name="website"]').value, elapsed: Date.now() - PAGE_START, source: location.hostname || "local file",
          base: location.href.split(/[?#]/)[0].replace(/[^/]*$/, ""), lang: LANG, files: [],
          fields: { name, phone, product: p.id, material: sel.material, colour: sel.colour ? sel.colour.name : "", quantity: String(sel.qty), estimate: inr(total()),
            size: sel.option ? sel.option.name : p.size || "", weight: p.grams ? `${Math.round(p.grams)} g each` : "",
            notes: [`🛍️ Shop: ${p.title} (${p.id})`, sel.option ? `Option: ${sel.option.name}` : "", text ? `${p.personalise}: ${text}` : "",
              p.photoUpload ? (sel.photo && sel.photo.id ? `📷 Photo: https://drive.google.com/file/d/${sel.photo.id}/view` : "📷 Photo: customer will send on WhatsApp") : "", `Price shown: ${inr(unit())} × ${sel.qty} = ${inr(total())}`, link].filter(Boolean).join("\n") } });
        if (res && res.ok) ref = res.ref || "";
      } catch (err) { /* WhatsApp still works without the saved copy */ }
      btn.classList.remove("is-disabled");
      const wa = waLink(message(ref));
      if (win && !win.closed) win.location.href = wa; else location.href = wa;
      toast({ kind: "ok", icon: "✅", title: ref ? `${"Order received"} · ${ref}` : "Opening WhatsApp",
        text: "Send the message on WhatsApp and we'll confirm shortly.", timeout: 14000,
        actions: [...(ref ? [{ label: "Track order", href: "track.html?ref=" + encodeURIComponent(ref), newTab: false }] : []), { label: "WhatsApp", href: wa, primary: true }] });
      window.mmpGuide?.cheer?.();
    }

    function related() {
      const others = (products || []).filter((x) => x.id !== p.id);
      const list = [...others.filter((x) => x.category === p.category), ...others.filter((x) => x.category !== p.category)].slice(0, 4);
      $("#related").hidden = !list.length;
      $("#relatedGrid").innerHTML = list.map(card).join("");
    }

    function show(final, failed) {
      const found = (products || []).find((x) => x.id === id) || (products || []).find((x) => params.get("n") && (x.page === params.get("n") || x.slug === params.get("n")));
      if (!found) {
        if (!final) return;   // wait for the live list
        box.setAttribute("aria-busy", "false");
        box.innerHTML = `<div class="pgrid__empty pdp__missing"><p class="pgrid__emoji" aria-hidden="true">${failed ? "📶" : "🤔"}</p><h1>${failed ? "Couldn't load this" : "This product isn't available"}</h1><p>${failed ? "Check your connection and try again." : "It may have been taken off the shop."}</p><a href="shop.html" class="btn btn--accent">🛍️ ${"Browse the shop"}</a></div>`;
        return;
      }
      const changed = !p || JSON.stringify(found) !== JSON.stringify(p);
      if (!changed) return;
      const keepSel = p && p.id === found.id;
      p = found;
      if (!keepSel || !shown) choose();
      else {   // live data changed while open: keep choices that still exist
        sel.option = (p.options || []).find((o) => sel.option && o.name === sel.option.name) || (p.options || [])[0] || null;
        sel.colour = (p.colours || []).find((c) => sel.colour && c.name === sel.colour.name) || (p.colours || [])[0] || null;
        if (!(p.materials || []).includes(sel.material)) sel.material = (p.materials || [])[0] || "";
        showColour();   // fresh data may carry the colour's photo
      }
      img = Math.min(img, Math.max(0, (p.images || []).length - 1));
      shown = true; seo(); rerender(); related();
    }
    addEventListener("mmp:lang", () => { if (p) { rerender(); related(); } });
    load(show);
  }

  /* =========================================================
     Wishlist (wishlist.html): the saved designs, from the live list
     ========================================================= */
  function initWishlist() {
    const grid = $("#wishGrid");
    // a wishlist someone shared: wishlist.html?list=ID1,ID2&by=Riya (read-only, with "save these to mine")
    const U = new URLSearchParams(location.search);
    const shared = (U.get("list") || "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 40);
    const by = (U.get("by") || "").replace(/[<>]/g, "").slice(0, 30);
    const top = document.createElement("div"); top.className = "wshare"; $("#wishCount").before(top);
    function paintTop(ids) {
      if (shared.length) {
        top.innerHTML = `<div class="wshare__card"><p class="wshare__h">${by ? `${esc(by)}'s wishlist` : "A friend's wishlist"} 💛</p><p class="wshare__p">${"Planning a gift? Any of these will make them smile."}</p>
          <div class="wshare__btns"><button type="button" class="btn btn--ink" data-wsave>${"Save these to my wishlist"}</button><a class="btn btn--ghost" href="wishlist.html">${"See my own wishlist"}</a></div></div>`;
        return;
      }
      top.innerHTML = ids.length ? `<button type="button" class="btn btn--ghost wshare__go" data-wshare><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3m0 0L7 8m5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>${"Share my wishlist"}</button>` : "";
    }
    top.addEventListener("click", async (e) => {
      if (e.target.closest("[data-wsave]") && window.mmpCart) {
        const mine = mmpCart.wish(); shared.filter((id) => !mine.includes(id)).forEach((id) => mmpCart.toggleWish(id));
        e.target.closest("[data-wsave]").textContent = "Saved ✓";
      }
      if (e.target.closest("[data-wshare]")) {
        let name = ""; try { name = (JSON.parse(localStorage.getItem("mmp-me") || "{}").name || "").split(" ")[0]; } catch (x) {}
        const url = new URL("wishlist.html", location.href); url.search = "";
        url.searchParams.set("list", mmpCart.wish().join(",")); if (name) url.searchParams.set("by", name);
        const text = "My MakeMeProto wishlist 💛 3D printed gifts I'd love:";
        try { if (navigator.share) { await navigator.share({ title: "My wishlist", text, url: url.href }); return; } } catch (x) { if (x && x.name === "AbortError") return; }
        open("https://wa.me/?text=" + encodeURIComponent(text + " " + url.href), "_blank", "noopener");
      }
    });
    function render(final) {
      const ids = shared.length ? shared : window.mmpCart ? mmpCart.wish() : [];
      paintTop(ids);
      const list = ids.map((id) => (products || []).find((p) => p.id === id)).filter(Boolean);
      $("#wishCount").textContent = ids.length ? `${ids.length} ${ids.length === 1 ? (shared.length ? "design" : "saved design") : (shared.length ? "designs" : "saved designs")}` : "";
      grid.setAttribute("aria-busy", "false");
      if (!products && ids.length) { grid.innerHTML = skeletons(Math.min(ids.length, 4)); return; }
      grid.classList.toggle("is-empty", !list.length);
      if (!list.length) {
        if (!shared.length) favourites();
        grid.innerHTML = window.mmpCart ? mmpCart.empty({ icon: "heart", title: ids.length && final ? "Your saved designs are no longer in the shop" : "Your wishlist is empty",
          text: "Tap the ♡ on any design and it shows up here." })
          : `<div class="pgrid__empty"><h3>${"Your wishlist is empty"}</h3><a href="shop.html" class="btn btn--accent">${"Browse the shop"}</a></div>`;
        return;
      }
      grid.innerHTML = list.map(card).join("");
      if ($("#related")) $("#related").hidden = true;
    }
    addEventListener("mmp:cart", () => render(true));
    addEventListener("mmp:lang", () => render(true));
    render(false);
    load((final) => render(final));
    // "Notify me on WhatsApp if the price drops": sends the saved ids; the shop tells us when one gets cheaper
    const form = $("#priceAlert"), hint = $("#priceAlertHint");
    if (!form) return;
    const sync = () => { form.hidden = !!shared.length || !(window.mmpCart && mmpCart.wish().length); };
    addEventListener("mmp:cart", sync); sync();
    const SENT = "mmp_alert_sent";
    try { const prev = JSON.parse(localStorage.getItem(SENT) || "null"); if (prev && prev.phone) { form.phone.value = prev.phone; form.name.value = prev.name || ""; } } catch (e) {}
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const phone = form.phone.value.trim(), name = form.name.value.trim(), ids = mmpCart.wish();
      const d = phone.replace(/\D/g, "");
      if (!/^(91)?[6-9]\d{9}$/.test(d)) { hint.textContent = "Please enter a 10-digit WhatsApp number."; hint.className = "palert__hint is-bad"; form.phone.focus(); return; }
      const btn = form.querySelector("button[type=submit]"); btn.disabled = true; hint.className = "palert__hint"; hint.textContent = "Saving your alert…";
      try {
        const r = await fetch(CONFIG.forms.endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ form: "pricealert", name, phone, products: ids, website: form.website.value }) }).then((x) => x.json());
        if (r && r.ok) {
          hint.textContent = `✅ Done! We'll WhatsApp you if ${ids.length === 1 ? "this design gets" : "any of these " + ids.length + " designs get"} cheaper.`;
          try { localStorage.setItem(SENT, JSON.stringify({ phone, name })); } catch (e2) {}
          form.classList.add("is-done");
        } else { hint.textContent = (r && r.message) || "That didn't work. Please try again."; hint.className = "palert__hint is-bad"; }
      } catch (err) { hint.textContent = "No internet? Please try again."; hint.className = "palert__hint is-bad"; }
      btn.disabled = false;
    });
  }

  // cart and wishlist: when they're empty, the shop's own cards ("Crowd favourites") show below, the same as on a product page
  function favourites(skip) {
    const sec = $("#related"), grid = $("#relatedGrid");
    if (!sec || !grid) return;
    const list = (products || []).filter((p) => !(skip || []).includes(p.id)).slice().sort((a, b) => (b.orders || 0) - (a.orders || 0)).slice(0, 4);
    sec.hidden = !list.length;
    if (list.length) { eager = 4; grid.innerHTML = list.map(card).join(""); }
  }
  function initCart() {
    const sync = () => { const empty = !(window.mmpCart && mmpCart.items().filter((x) => !x.gone).length); if (empty) favourites(); else if ($("#related")) $("#related").hidden = true; };
    addEventListener("mmp:cart", sync);
    load(() => sync());
  }
  document.addEventListener("DOMContentLoaded", () => (PAGE === "shop" ? initListing() : PAGE === "wishlist" ? initWishlist() : PAGE === "cart" ? initCart() : initProduct()));
})();
