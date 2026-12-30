/* =========================================================
   Cart and wishlist, on every page.
   Both live in this browser (localStorage), so no sign-in is needed.
   - window.mmpCart: add / change / remove items, wishlist on/off
   - the cart and heart buttons in the nav, with counts
   - the cart drawer that slides in after "Add to cart"
   - cart.html: the full cart, with "Order on WhatsApp" (checkout with online payment comes next)
   Prices are checked again against the live product list, so an old cart never shows an old price.
   Uses helpers from main.js: $, $$, T, inr, escHtml, waLink, waFormat, postEntry, toast, phoneOk, CONFIG, LANG.
   ========================================================= */
(() => {
  const CART = "mmp-cart", WISH = "mmp-wish", SHOP = "mmp-shop", LATER = "mmp-later";
  // what the app sets for the whole site (Offers & charges): delivery days, head sizes, a break
  window.mmpOffers = () => { if (window.mmpLiveOffers) return window.mmpLiveOffers; try { const c = JSON.parse(localStorage.getItem(SHOP) || "null"); return (c && c.d && c.d.offers) || []; } catch (e) { return []; } };
  window.mmpPromo = () => { try { const c = JSON.parse(localStorage.getItem(SHOP) || "null"); return (c && c.d && c.d.promo) || {}; } catch (e) { return {}; } };
  // days to the customer's door: the app's delivery time, plus any closed days (More → Website → Holidays) that fall inside it
  window.mmpDays = () => {
    let n = Math.round(Number(window.mmpPromo().deliveryDays) || 10); n = n >= 2 && n <= 60 ? n : 10;
    let site = null; try { const c = JSON.parse(localStorage.getItem(SHOP) || "null"); site = c && c.d && c.d.site; } catch (e) { site = null; }
    const hol = (site && site.holidays) || [];
    if (!hol.length) return n;
    const iso = (d) => new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 10);
    let left = n, total = 0, t = Date.now();
    while (left > 0 && total < 120) { t += 86400000; total++; const day = iso(new Date(t)); if (!hol.some((h) => day >= h.from && day <= (h.to || h.from))) left--; }
    return total;
  };
  window.mmpHeadSizes = () => { const s = window.mmpPromo().headSizes; return Array.isArray(s) && s.length ? s : (typeof CONFIG !== "undefined" && CONFIG.headSizes) || []; };
  const esc = (v) => escHtml(v);
  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: lives for this page only */ } dispatchEvent(new Event("mmp:cart")); };
  const keyOf = (x) => [x.id, x.option || "", x.material || "", x.colour || "", x.text || "", x.size || "", x.note || "", x.photo || "", x.amount || "", x.to || "", x.message || ""].join("|").toLowerCase();
  // pieces per item: the app sets it (Offers & charges → Checkout limits)
  const maxQty = () => { try { const c = JSON.parse(localStorage.getItem("mmp-shop") || "null"), n = c && c.d && c.d.promo && c.d.promo.maxQty; return n >= 1 && n <= 999 ? n : 99; } catch (e) { return 99; } };

  const api = {
    items: () => read(CART, []).filter((x) => x && x.id && x.qty > 0),
    count: () => api.items().reduce((n, x) => n + x.qty, 0),
    subtotal: () => api.items().filter((x) => !x.gone).reduce((n, x) => n + x.price * x.qty, 0),
    /** item: { id, slug, title, thumb, category, price (one piece), option, material, colour, hex, text, textLabel, photo (Drive id of the customer's photo), photoName, qty } */
    add(item) {
      window.mmpEvent && window.mmpEvent("cart");
      const list = api.items(), key = keyOf(item), found = list.find((x) => x.key === key);
      if (found) found.qty = Math.min(maxQty(), found.qty + (item.qty || 1));
      else list.push({ ...item, key, qty: Math.min(maxQty(), item.qty || 1), added: Date.now() });
      save(CART, list);
      return key;
    },
    setQty(key, qty) {
      const list = api.items(), x = list.find((y) => y.key === key);
      if (!x) return;
      x.qty = Math.max(1, Math.min(maxQty(), qty));
      save(CART, list);
    },
    remove(key) {
      const list = api.items(), i = list.findIndex((y) => y.key === key);
      if (i < 0) return null;
      const [gone] = list.splice(i, 1);
      save(CART, list);
      return { item: gone, at: i };
    },
    restore(removed) {
      if (!removed) return;
      const list = api.items();
      list.splice(Math.min(removed.at, list.length), 0, removed.item);
      save(CART, list);
    },
    clear: () => save(CART, []),
    // "Save for later": out of the cart, kept in this browser, one tap to bring back
    saved: () => read(LATER, []).filter((x) => x && x.id),
    saveForLater(key) {
      const list = api.items(), i = list.findIndex((y) => y.key === key);
      if (i < 0) return;
      const [x] = list.splice(i, 1);
      localStorage.setItem(LATER, JSON.stringify([x, ...api.saved().filter((y) => y.key !== key)].slice(0, 30)));
      save(CART, list);
    },
    moveToCart(key) {
      const later = api.saved(), x = later.find((y) => y.key === key);
      if (!x) return;
      localStorage.setItem(LATER, JSON.stringify(later.filter((y) => y.key !== key)));
      api.add({ ...x, qty: x.qty || 1 });
    },
    dropSaved(key) { localStorage.setItem(LATER, JSON.stringify(api.saved().filter((y) => y.key !== key))); dispatchEvent(new Event("mmp:cart")); },
    wish: () => read(WISH, []),
    hasWish: (id) => api.wish().includes(id),
    toggleWish(id) {
      const list = api.wish(), on = !list.includes(id);
      save(WISH, on ? [id, ...list] : list.filter((x) => x !== id));
      return on;
    },
  };
  window.mmpCart = api;

  /* one empty state for the cart page, checkout and wishlist, the same as the cart side sheet's
     (the shop's own "Crowd favourites" cards show below it on cart and wishlist) */
  const EMPTY_ICONS = {
    bag: '<path d="M5 8h14l-1.2 11.1a2 2 0 0 1-2 1.9H8.2a2 2 0 0 1-2-1.9L5 8Z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>',
  };
  api.empty = ({ icon = "bag", title, word = "empty", text = "", wish = true, compact = false }) => {
    const w = api.wish().length;
    const second = icon === "heart"
      ? `<a href="shop.html?gift=1" class="btn btn--ghost">🎁 ${"Try the gift finder"}</a>`
      : wish && w ? `<a href="wishlist.html" class="btn btn--ghost">💛 ${"See your wishlist"} (${w})</a>`
      : `<a href="pricing.html#quote" class="btn btn--ghost">✏️ ${"Get a custom print"}</a>`;
    const t = String(title), i = t.lastIndexOf(word), head = i >= 0 ? `${esc(t.slice(0, i))}<span>${esc(word)}</span>${esc(t.slice(i + word.length))}` : esc(t);
    // the same card in the cart side sheet, on the cart page, at checkout and on the wishlist
    return `<div class="cempty ${compact ? "cempty--small" : "cempty--page"}"><span class="cempty__badge" aria-hidden="true"><span class="cempty__emoji">${icon === "heart" ? "💛" : "🛒"}</span></span>
      <${compact ? "p" : "h2"} class="cempty__title hand">${head}</${compact ? "p" : "h2"}>${text ? `<p class="cempty__text">${text}</p>` : ""}
      <div class="cempty__actions"><a href="shop.html" class="btn btn--accent">🛍️ ${"Browse the shop"}</a>${second}</div></div>`;
  };

  /* ---------- deal of the day: a card with a live countdown, on the home and shop pages ---------- */
  let dealTimer = 0;
  window.mmpDeal = (deal) => {
    const slots = [...document.querySelectorAll("[data-deal]")];
    if (!slots.length) return;
    clearInterval(dealTimer);
    const ends = deal && new Date(deal.ends).getTime();
    if (!deal || !(ends > Date.now())) { slots.forEach((el) => { el.hidden = true; el.innerHTML = ""; }); return; }
    const off = deal.was > deal.price ? Math.round((1 - deal.price / deal.was) * 100) : 0;
    const url = deal.slug && (!/\.github\.io$/.test(location.hostname) || /[?&]sample=1\b/.test(location.search)) ? `shop/${encodeURIComponent(deal.page || deal.slug)}.html${/[?&]sample=1\b/.test(location.search) ? "?sample=1" : ""}` : `product.html?id=${encodeURIComponent(deal.id)}${/[?&]sample=1\b/.test(location.search) ? "&sample=1" : ""}`;
    slots.forEach((el) => {
      el.hidden = false;
      el.innerHTML = `<a class="deal" href="${url}">
        <span class="deal__tag mono">${esc(deal.label || "Deal of the day")}</span>
        <span class="deal__pic">${deal.thumb ? `<img src="${esc(deal.thumb)}" alt="" loading="lazy">` : ""}</span>
        <span class="deal__info">
          <b class="deal__title">${esc(deal.title)}</b>
          <span class="deal__price"><b>${inr(deal.price)}</b>${deal.was > deal.price ? `<span class="psave"><s>${inr(deal.was)}</s>${off ? `<span class="psave__off">${off}% off</span>` : ""}</span>` : ""}</span>
          <span class="deal__clock" aria-label="${"Ends in"}"><small class="hand">${"ends in"}</small><span data-dc="h">00</span><em>:</em><span data-dc="m">00</span><em>:</em><span data-dc="s">00</span></span>
        </span>
        <span class="deal__go btn btn--accent">${"Grab it"} →</span>
      </a>`;
    });
    const tick = () => {
      const left = Math.max(0, ends - Date.now()), pad = (n) => String(n).padStart(2, "0");
      if (!left) { window.mmpDeal(null); return; }
      const h = Math.floor(left / 3600000), m = Math.floor(left / 60000) % 60, sec = Math.floor(left / 1000) % 60;
      document.querySelectorAll("[data-dc=h]").forEach((x) => (x.textContent = pad(h)));
      document.querySelectorAll("[data-dc=m]").forEach((x) => (x.textContent = pad(m)));
      document.querySelectorAll("[data-dc=s]").forEach((x) => (x.textContent = pad(sec)));
    };
    tick(); dealTimer = setInterval(tick, 1000);
  };

  /* ---------- live prices: the same product list the Shop uses ---------- */
  let fetching = null;
  function products() {
    const cached = read(SHOP, null), list = cached && cached.d && Array.isArray(cached.d.products) ? cached.d.products : null;
    const fresh = cached && Date.now() - (cached.t || 0) < 10 * 60 * 1000;
    if (list && fresh) return Promise.resolve(list);
    if (!CONFIG.forms || !CONFIG.forms.endpoint) return Promise.resolve(list);
    fetching = fetching || fetch(CONFIG.forms.endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ form: "products" }) })
      .then((r) => r.json()).then((d) => {
        if (!d || !d.ok || !Array.isArray(d.products)) return list;
        try { localStorage.setItem(SHOP, JSON.stringify({ t: Date.now(), d })); } catch (e) { /* no storage */ }
        dispatchEvent(new Event("mmp:site"));
        return d.products;
      }).catch(() => list);
    return fetching;
  }
  // brings every cart line up to date: price, photo, name; marks lines whose product left the shop
  function refresh() {
    if (!api.items().length) return Promise.resolve(false);
    return products().then((list) => {
      if (!list) return false;
      let changed = false;
      const items = api.items().map((x) => {
        if (x.id === "giftcard") return x;   // gift cards aren't shop products; their price is the amount picked
        const p = list.find((y) => y.id === x.id);
        if (!p) { if (!x.gone) changed = true; return { ...x, gone: true }; }
        const opt = (p.options || []).find((o) => o.name === x.option);
        const price = p.price + (opt ? opt.add || 0 : 0);
        const next = { ...x, gone: false, price, title: p.title, slug: p.slug || x.slug, thumb: (p.thumbs || p.images || [])[0] || x.thumb, was: x.price !== price ? x.price : x.was };
        if (next.price !== x.price || next.gone !== !!x.gone || next.title !== x.title || next.thumb !== x.thumb) changed = true;
        return next;
      });
      if (changed) save(CART, items);
      return changed;
    });
  }

  /* ---------- shared bits ---------- */
  const productUrl = (x) => x.id === "giftcard" ? "gift-cards.html" : (x.page || x.slug) && (!/\.github\.io$/.test(location.hostname) || /[?&]sample=1\b/.test(location.search)) ? `shop/${encodeURIComponent(x.page || x.slug)}.html` : `product.html?id=${encodeURIComponent(x.id)}`;
  const details = (x) => x.id === "giftcard" ? [x.to ? `For ${x.to}` : "", x.message ? `“${x.message}”` : "", "Code sent after payment"].filter(Boolean).map(esc).join(" · ") : [x.option, x.size ? `${"Head"} ${x.size}` : "", x.material, x.colour, x.text ? `${x.textLabel || "Name"}: “${x.text}”` : "", x.photo ? "📷 Your photo added" : ""].filter(Boolean).map(esc).join(" · ");
  const thumb = (x, cls) => x.id === "giftcard" ? `<span class="${cls} ${cls}--none ${cls}--gift" aria-hidden="true">🎁</span>` : x.thumb ? `<img class="${cls}" src="${esc(x.thumb)}" alt="" loading="lazy" decoding="async">` : `<span class="${cls} ${cls}--none" aria-hidden="true">🛍️</span>`;
  const qtyBox = (x) => `<div class="qty qty--sm"><button type="button" data-q="-1" data-key="${esc(x.key)}" aria-label="${"Less"}"${x.qty <= 1 ? " disabled" : ""}>−</button><output>${x.qty}</output><button type="button" data-q="1" data-key="${esc(x.key)}" aria-label="${"More"}"${x.qty >= maxQty() ? " disabled" : ""}>+</button></div>`;
  const removeBtn = (x, label) => `<button type="button" class="cline__remove" data-remove="${esc(x.key)}">${label ? "Remove" : `<span aria-hidden="true">✕</span><span class="sr-only">${"Remove"} ${esc(x.title)}</span>`}</button>`;
  const shipNote = () => CONFIG.shipping != null ? (CONFIG.shipping ? inr(CONFIG.shipping) : "Free") : "At checkout";

  // the "Saved for later" list under the cart
  const laterHtml = () => {
    const list = api.saved();
    if (!list.length) return "";
    return `<section class="clater"><h3 class="clater__h">${"Saved for later"} <span class="mono">(${list.length})</span></h3>
      <ul class="clines clines--big clater__list">${list.map((x, i) => `<li class="cline" style="--tilt:${[2, -2.5, 1.5, -3][i % 4]}deg">
        <a class="cline__media" href="${productUrl(x)}" tabindex="-1" aria-hidden="true">${thumb(x, "cline__img")}</a>
        <div class="cline__info"><a class="cline__title" href="${productUrl(x)}">${esc(x.title)}</a>${details(x) ? `<p class="cline__opts">${details(x)}</p>` : ""}
          <div class="cline__row"><button type="button" class="btn btn--ghost btn--sm" data-move="${esc(x.key)}">${"Move to cart"}</button><button type="button" class="cline__remove" data-drop="${esc(x.key)}">${"Remove"}</button></div></div>
        <div class="cline__end"><b class="cline__price">${inr(x.price * (x.qty || 1))}</b></div></li>`).join("")}</ul></section>`;
  };
  function line(x, big) {
    const price = x.gone ? `<span class="cline__gone">${"No longer in the shop"}</span>` : `<b class="cline__price">${inr(x.price * x.qty)}</b>${x.qty > 1 ? `<small class="cline__each mono">${inr(x.price)} ${"each"}</small>` : ""}`;
    return `<li style="--tilt:${[-3, 2, -1.5, 3][Math.abs(api.items().findIndex((y) => y.key === x.key)) % 4]}deg" class="cline${big ? " cline--big" : ""}${x.gone ? " is-gone" : ""}">
      <a class="cline__media" href="${productUrl(x)}" tabindex="-1" aria-hidden="true">${thumb(x, "cline__img")}</a>
      <div class="cline__info">
        <a class="cline__title" href="${productUrl(x)}">${esc(x.title)}</a>
        ${details(x) ? `<p class="cline__opts">${details(x)}</p>` : ""}
        ${x.note ? `<p class="cline__note"><span class="cline__notehead mono">${"Your note"}</span>${esc(x.note)}</p>` : ""}
        ${x.was && !x.gone && x.was !== x.price ? `<p class="cline__changed">${"Price updated"}: <s>${inr(x.was)}</s> → ${inr(x.price)}</p>` : ""}
        <div class="cline__row">${x.gone ? "" : qtyBox(x)}${big && !x.gone ? `<button type="button" class="cline__later" data-later="${esc(x.key)}">${"Save for later"}</button>` : ""}${removeBtn(x, big)}</div>
      </div>
      <div class="cline__end">${price}</div>
    </li>`;
  }
  // + / − and remove, for the drawer and the cart page
  function bindLines(root) {
    root.addEventListener("click", (e) => {
      const q = e.target.closest("[data-q]"), r = e.target.closest("[data-remove]");
      const later = e.target.closest("[data-later]"), mv = e.target.closest("[data-move]"), dr = e.target.closest("[data-drop]");
      if (later) { api.saveForLater(later.dataset.later); toast({ icon: "🔖", title: "Saved for later", text: "It's just below your cart.", timeout: 3500 }); return; }
      if (mv) { api.moveToCart(mv.dataset.move); toast({ icon: "🛒", title: "Moved to cart", timeout: 3000 }); return; }
      if (dr) { api.dropSaved(dr.dataset.drop); return; }
      if (q) { const x = api.items().find((y) => y.key === q.dataset.key); if (x) api.setQty(x.key, x.qty + +q.dataset.q); }
      if (r) {
        const removed = api.remove(r.dataset.remove);
        if (removed) toast({ icon: "🗑️", title: "Removed from cart", text: removed.item.title, timeout: 6000,
          actions: [{ label: "Undo", primary: true, onClick: () => api.restore(removed) }] });
      }
    });
  }

  /* ---------- nav: heart and cart, with counts ---------- */
  function badges() {
    const n = api.count(), w = api.wish().length;
    $$("[data-cart-count]").forEach((b) => { b.textContent = n > 99 ? "99+" : n; b.hidden = !n; });
    $$("[data-wish-count]").forEach((b) => { b.textContent = w > 99 ? "99+" : w; b.hidden = !w; });
    $("#navCart")?.setAttribute("aria-label", `${"Cart"}: ${n} ${n === 1 ? "item" : "items"}`);
    $("#navWish")?.setAttribute("aria-label", `${"Wishlist"}: ${w}`);
    $$("[data-wish]").forEach((b) => { const on = api.hasWish(b.dataset.wish); b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", on); });
  }

  /* ---------- the drawer ---------- */
  let drawer = null, lastFocus = null;
  function buildDrawer() {
    drawer = document.createElement("aside");
    drawer.className = "cdrawer"; drawer.id = "cartDrawer";
    drawer.setAttribute("role", "dialog"); drawer.setAttribute("aria-modal", "true"); drawer.setAttribute("aria-labelledby", "cdrawerTitle"); drawer.hidden = true;
    document.body.appendChild(drawer);
    drawer.addEventListener("click", (e) => { if (e.target === drawer || e.target.closest("[data-close]")) closeDrawer(); });
    bindLines(drawer);
  }
  function renderDrawer() {
    if (!drawer || drawer.hidden) return;
    const items = api.items(), n = api.count();
    drawer.innerHTML = `<div class="cdrawer__panel">
      <div class="cdrawer__head">
        <h2 class="cdrawer__title" id="cdrawerTitle">${"Your cart"} <span class="mono">${n}</span></h2>
        <button type="button" class="cdrawer__x" data-close aria-label="${"Close"}">✕</button>
      </div>
      ${items.length ? `<ul class="clines">${items.map((x) => line(x)).join("")}</ul>
      <div class="cdrawer__foot">
        <p class="csum__row"><span>${"Subtotal"}</span><b>${inr(api.subtotal())}</b></p>
        <p class="csum__row csum__row--muted"><span>${"Shipping"}</span><span>${shipNote()}</span></p>
        <a href="${CONFIG.checkout ? "checkout.html" : "cart.html"}" class="btn btn--accent btn--block">${CONFIG.checkout ? "Checkout" : "View cart & order"} →</a>
        ${CONFIG.checkout ? `<a href="cart.html" class="btn btn--ghost btn--block">${"View cart"}</a>` : `<button type="button" class="btn btn--ghost btn--block" data-close>${"Keep shopping"}</button>`}
      </div>` : api.empty({ title: "Your cart is empty", text: "Tap \"Add to cart\" on any design and it shows up here.", compact: true })}
    </div>`;
  }
  function openDrawer() {
    if (!drawer) buildDrawer();
    lastFocus = document.activeElement;
    drawer.hidden = false;
    renderDrawer();
    document.body.classList.add("drawer-open");
    requestAnimationFrame(() => { drawer.classList.add("is-open"); $(".cdrawer__x", drawer)?.focus(); });
    refresh();
  }
  function closeDrawer() {
    if (!drawer || drawer.hidden) return;
    drawer.classList.remove("is-open");
    document.body.classList.remove("drawer-open");
    setTimeout(() => { drawer.hidden = true; }, 300);
    lastFocus?.focus?.();
  }
  api.openDrawer = openDrawer;
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && drawer && !drawer.hidden) closeDrawer();
    if (e.key === "Tab" && drawer && !drawer.hidden) {   // keep keyboard focus inside the open drawer
      const f = $$("a[href], button:not([disabled])", drawer);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });

  /* ---------- hearts anywhere: <button data-wish="product id"> ---------- */
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-wish]");
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const on = api.toggleWish(b.dataset.wish);
    b.classList.remove("pop"); void b.offsetWidth; if (on) b.classList.add("pop");
    if (document.body.dataset.page !== "wishlist") toast({ icon: on ? "💛" : "🤍", title: on ? "Saved to your wishlist" : "Removed from your wishlist",
      timeout: 3500, actions: on ? [{ label: "View wishlist", href: "wishlist.html", newTab: false }] : [] });
  });

  /* ---------- prices from our server: discounts, coupon, shipping, packaging, total ---------- */
  const COUPON = "mmp-coupon";
  api.coupon = () => String(read(COUPON, "") || "");
  api.setCoupon = (code) => save(COUPON, String(code || "").trim().toUpperCase());
  const lineFor = (x) => ({ id: x.id, option: x.option || "", size: x.size || "", material: x.material || "", colour: x.colour || "", text: x.text || "", note: x.note || "", photo: x.photo || "", qty: x.qty,
    ...(x.id === "giftcard" ? { amount: x.amount, to: x.to || "", from: x.from || "", message: x.message || "" } : {}) });
  api.lines = () => api.items().filter((x) => !x.gone).map(lineFor);
  api.base = () => location.href.split(/[?#]/)[0].replace(/[^/]*$/, "");
  // the state for shipping: the one passed in (checkout), else the one this browser saved last time
  const savedAddrState = () => { try { return JSON.parse(localStorage.getItem("mmp-address") || "{}").state || ""; } catch (e) { return ""; } };
  const savedState = () => { try { return (JSON.parse(localStorage.getItem("mmp-address") || "{}").state || "") || ((window.mmpPin && mmpPin.get()) || {}).state || ""; } catch (e) { return ""; } };
  // gift wrap and a printed message card, chosen at checkout (kept in this browser until the order is placed)
  const GIFT = "mmp-gift";
  api.gift = () => { const g = read(GIFT, null) || {}; return { wrap: !!g.wrap, box: !!g.box, message: String(g.message || "").slice(0, 160) }; };
  api.setGift = (g) => save(GIFT, g && (g.wrap || g.box || g.message) ? { wrap: !!g.wrap, box: !!g.box, message: String(g.message || "").slice(0, 160) } : null);
  // express delivery, picked at checkout
  api.express = () => !!read("mmp-express", false);
  api.setExpress = (on) => save("mmp-express", on ? true : null);
  api.quote = (coupon, state) => {
    const st = state || savedState();
    return (CONFIG.forms && CONFIG.forms.endpoint)
      ? postEntry({ form: "cart", items: api.lines(), coupon: coupon == null ? api.coupon() : coupon, state: st, gift: api.gift(), express: api.express(), base: api.base() })
          .then((q) => (q && q.ok ? Object.assign(q, { stateKnown: !!st }) : null)).catch(() => null)
      : Promise.resolve(null);
  };
  // the same numbers worked out here, for when the server can't be reached
  api.localQuote = () => {
    const live = api.items().filter((x) => !x.gone), subtotal = live.reduce((a, x) => a + x.price * x.qty, 0);
    return { local: true, count: live.reduce((a, x) => a + x.qty, 0), mrp: subtotal, subtotal, saved: 0, coupon: null, shipping: null, packaging: null, total: subtotal, online: false };
  };
  const money = (n) => (n ? inr(n) : "Free");
  // a small ⓘ next to a label; tapping it shows a short note (see the click handler below)
  const tip = (text) => `<button type="button" class="cinfo" data-tip="${esc(text)}" aria-label="${"More info"}" aria-expanded="false">i</button>`;
  const shipTip = (q) => [q.stateKnown === false && q.shipping ? "The exact amount for your state is shown at checkout." : "Couriered to your door anywhere in India.",
    q.freeShipAbove > 0 ? `Orders above ${inr(q.freeShipAbove)} ship free.` : ""].filter(Boolean).join(" ");
  api.breakdownHtml = (q) => `<div class="cbreak">
      <p class="csum__row"><span>${"Price"} (${q.count} ${q.count === 1 ? "item" : "items"})</span><span>${inr(q.mrp)}</span></p>
      ${q.saved > 0 ? `<p class="csum__row csum__row--save"><span>${"Discount on MRP"}${tip("The discount on the product itself, already taken off the price.")}</span><span>−${inr(q.saved)}</span></p>` : ""}
      ${q.bulk ? `<p class="csum__row csum__row--save"><span>${`Bulk discount (${q.bulk.pct}%)`}${tip("Taken off automatically because you're buying more pieces.")}</span><span>−${inr(q.bulk.off)}</span></p>` : ""}
      ${q.coupon && q.coupon.ok ? `<p class="csum__row csum__row--save"><span>${"Coupon"} <b class="mono">${esc(q.coupon.code)}</b></span><span>−${inr(q.coupon.off)}</span></p>` : ""}
      <p class="csum__row"><span>${"Shipping"}${q.shipping == null ? "" : tip(shipTip(q))}</span><span>${q.shipping == null ? "At checkout" : q.stateKnown === false && q.shipping ? `up to ${inr(q.shipping)}` : money(q.shipping)}</span></p>
      ${q.packaging ? `<p class="csum__row"><span>${"Packaging"}${tip("Bubble wrap and a sturdy box, so your print reaches you in one piece.")}</span><span>${inr(q.packaging)}</span></p>` : ""}
      ${q.giftWrap ? `<p class="csum__row"><span>${"Gift wrap"}</span><span>${inr(q.giftWrap)}</span></p>` : ""}
      ${q.giftBox ? `<p class="csum__row"><span>${"Gift box"}</span><span>${inr(q.giftBox)}</span></p>` : ""}
      ${q.express ? `<p class="csum__row"><span>${"Express delivery"}${tip(`Printed first and at your door in about ${q.deliveryDays} days.`)}</span><span>${inr(q.express)}</span></p>` : ""}
      ${q.freeGift && q.freeGift.earned ? `<p class="csum__row csum__row--save"><span>🎁 ${esc(q.freeGift.text)}</span><span>Free</span></p>` : ""}
      ${q.gift && q.gift.message ? `<p class="csum__row csum__row--muted"><span>${"Message card"}</span><span>Free</span></p>` : ""}
      <p class="csum__row csum__row--total"><span>${"Total amount"}</span><b>${inr(q.total)}</b></p>
      ${q.saved + (q.bulk ? q.bulk.off : 0) + (q.coupon && q.coupon.ok ? q.coupon.off : 0) > 0 ? `<p class="csave">🎉 ${"You save"} <b>${inr(q.saved + (q.bulk ? q.bulk.off : 0) + (q.coupon && q.coupon.ok ? q.coupon.off : 0))}</b>${" on this order"}</p>` : ""}
      ${q.freeGift && !q.freeGift.earned && q.freeGift.more > 0 ? `<p class="cnudge">🎁 ${`Add ${inr(q.freeGift.more)} more to get ${esc(q.freeGift.text)}${/free/i.test(q.freeGift.text) ? "" : " free"}`}</p>` : ""}
      ${q.nextTier ? `<p class="cnudge">📦 ${`Add ${q.nextTier.more} more ${q.nextTier.more === 1 ? "piece" : "pieces"} to save ${q.nextTier.pct}%`}</p>` : ""}
    </div>`;
  api.couponHtml = (q, msg) => {
    const code = api.coupon(), on = q && q.coupon && q.coupon.ok;
    if (q && q.couponBox === false && !on) return "";   // no live coupons: no coupon box
    return `<div class="ccoupon">
      ${on ? `<div class="ccoupon__on"><span aria-hidden="true">🏷️</span><div><b class="mono">${esc(code)}</b><small>${esc(q.coupon.message)} · −${inr(q.coupon.off)}</small></div><button type="button" class="cline__remove" data-coupon-off>${"Remove"}</button></div>`
        : `<form class="ccoupon__form" data-coupon-form novalidate><label class="sr-only" for="couponIn">${"Coupon or gift card code"}</label>
            <input id="couponIn" class="mono" type="text" maxlength="30" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${"Coupon or gift card code"}" value="${esc(msg && msg.code || "")}">
            <button type="submit" class="btn btn--ghost btn--sm">${"Apply"}</button></form>`}
      ${q && q.testMode && !on ? `<p class="ccoupon__test"><span>🧪 ${"Test coupons"}:</span>${["TEST10", "TEST200", "TESTBIG"].map((c) => `<button type="button" class="ccoupon__chip mono" data-try="${c}">${c}</button>`).join("")}</p>` : ""}
      ${msg && msg.text ? `<p class="ccoupon__msg${msg.bad ? " is-error" : ""}">${esc(msg.text)}</p>` : ""}
    </div>`;
  };
  // coupon apply / remove inside a box; done(msg) re-draws with the result
  api.bindCoupon = (root, done) => {
    root.addEventListener("submit", async (e) => {
      const f = e.target.closest("[data-coupon-form]"); if (!f) return;
      e.preventDefault();
      const code = $("input", f).value.trim().toUpperCase();
      if (!code) { done({ text: "Enter a coupon code.", bad: true }); return; }
      const btn = $("button", f); btn.disabled = true; btn.textContent = "…";
      const q = await api.quote(code);
      if (!q) { done({ text: "Couldn't check that right now. Please try again.", bad: true, code }); return; }
      if (q.coupon && q.coupon.ok) { api.setCoupon(code); toast({ kind: "ok", icon: "🏷️", title: `${code} ${"applied"}`, text: `${q.coupon.message} · −${inr(q.coupon.off)}`, timeout: 4000 }); done(null, q); }
      else done({ text: (q.coupon && q.coupon.message) || "That coupon can't be used.", bad: true, code });
    });
    root.addEventListener("click", (e) => {
      if (e.target.closest("[data-coupon-off]")) { api.setCoupon(""); done(null); return; }
      const t = e.target.closest("[data-try]"), form = $("[data-coupon-form]", root);
      if (t && form) { $("input", form).value = t.dataset.try; form.requestSubmit(); }
    });
  };

  /* =========================================================
     cart.html
     ========================================================= */
  function initCartPage() {
    const box = $("#cartPage");
    if (!box) return;
    let name = "", phone = "", quote = null, couponMsg = null, asked = 0, waOpen = null;   // null: the person hasn't opened or closed the WhatsApp box
    try { const me = read("mmp-me", null); if (me) { name = me.name || ""; phone = me.phone || ""; } } catch (e) { /* none */ }

    function ask() {
      const n = ++asked;
      api.quote().then((q) => {
        if (n !== asked) return;
        quote = q;
        // a coupon that stopped working (expired, cart too small) is dropped with a note
        if (q && api.coupon() && !(q.coupon && q.coupon.ok)) { couponMsg = { text: q.coupon ? q.coupon.message : "", bad: true, code: api.coupon() }; api.setCoupon(""); return; }
        render();
      });
    }

    function render() {
      const items = api.items(), n = api.count(), live = items.filter((x) => !x.gone);
      const q = quote || api.localQuote();
      if ($("#cpName")) { name = $("#cpName").value; phone = $("#cpPhone").value; }
      box.setAttribute("aria-busy", "false");
      if (!items.length) {
        box.innerHTML = api.empty({ title: "Your cart is empty", text: "Tap \"Add to cart\" on any design and it shows up here." }) + laterHtml();
        return;
      }
      const online = !!(quote && quote.online);
      box.innerHTML = `<div class="cpage">
        <div class="cpage__list">
          <div class="cpage__listhead"><p class="mono">${n} ${n === 1 ? "item" : "items"}</p><button type="button" class="cline__remove" id="cpClear">${"Empty cart"}</button></div>
          <ul class="clines clines--big">${items.map((x) => line(x, true)).join("")}</ul>
          <a href="shop.html" class="handlink cpage__more"><svg viewBox="0 0 28 18" aria-hidden="true" style="transform:scaleX(-1)"><path d="M2 9h22m0 0-7-6m7 6-7 6"/></svg>${"Keep shopping"}</a>
          ${laterHtml()}
        </div>
        <aside class="csum" aria-label="${"Price details"}">
          <div class="receipt">
          <p class="receipt__kicker mono"><span aria-hidden="true">🧾</span> ${T("MakeMeProto · aapki receipt", "MakeMeProto · your receipt")}</p>
          <h2 class="csum__title">${"Price details"}</h2>
          ${api.couponHtml(quote, couponMsg)}
          ${typeof pinboxHtml === "function" && !savedAddrState() ? pinboxHtml("cart") : ""}
          ${api.breakdownHtml(q)}
          ${quote && quote.problems && quote.problems.length || items.some((x) => x.gone) ? `<p class="csum__warn">${"Some items are no longer in the shop and won't be ordered."}</p>` : ""}
          ${online ? `<a href="checkout.html" class="btn btn--accent btn--block csum__go">${"Place order"} →</a>
            <p class="csum__secure">🔒 ${"Secure payment by Razorpay: UPI, cards, netbanking"}${quote.testMode ? ` · <b>${"TEST mode"}</b>` : ""}</p>`
            : quote && quote.minOnline ? `<p class="csum__soon">💳 ${`Online payment is for orders of ${inr(quote.minOnline)} or more. Add a little more, or order on WhatsApp below.`}</p>`
            : quote && quote.paused ? `<p class="csum__soon">☕ ${esc(quote.paused.text || "We're on a short break and not taking new orders right now.")}${quote.paused.until ? ` ${`Orders open again on ${new Date(quote.paused.until + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "long" })}.`}` : ""} ${"Your cart stays saved."}</p>`
            : quote ? `<p class="csum__soon">💳 ${"Online payment is off right now. Order on WhatsApp and we'll send a payment link."}</p>` : ""}
          </div>
          <details class="csum__wa" id="cpWaBox"${(waOpen === null ? !online : waOpen) ? " open" : ""}>
            <summary>${online ? "Or order on WhatsApp" : "Order on WhatsApp: chat first, pay after we confirm"}</summary>
            <form id="cpWa" novalidate>
              <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
              <label class="field"><span>${"Your name"}</span><input type="text" id="cpName" autocomplete="name" maxlength="80" required value="${esc(name)}"></label>
              <label class="field"><span>WhatsApp</span><input type="tel" id="cpPhone" autocomplete="tel" inputmode="tel" maxlength="16" placeholder="98765 43210" required value="${esc(phone)}"></label>
              <button type="submit" class="btn btn--wa btn--block" id="cpWaBtn" ${live.length ? "" : "disabled"}>
                <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Z"/></svg>
                ${"Send order on WhatsApp"}
              </button>
              <p class="pdp__hint" id="cpHint" aria-live="polite"></p>
            </form>
          </details>
          <ul class="csum__trust">
            <li><b>🖨️</b>${"Printed fresh for you"}</li>
            <li><b>📦</b>${`Delivered across India in about ${window.mmpDays()} days`}</li>
            <li><b>🛟</b><a href="refund.html">${"Damaged or doesn't fit? Fixed free"}</a></li>
          </ul>
        </aside>
      </div>`;
      if (typeof initPinbox === "function") initPinbox($('[data-pinbox="cart"]', box), null, () => ask());
      $("#cpClear").addEventListener("click", () => {
        const before = api.items();
        api.clear();
        toast({ icon: "🗑️", title: "Cart emptied", timeout: 6000, actions: [{ label: "Undo", primary: true, onClick: () => save(CART, before) }] });
      });
      $("#cpWa").addEventListener("submit", orderOnWhatsApp);
      $("#cpWaBox").addEventListener("toggle", (e) => { waOpen = e.target.open; });
    }

    async function orderOnWhatsApp(e) {
      e.preventDefault();
      const hint = $("#cpHint"), nm = $("#cpName").value.trim(), ph = $("#cpPhone").value.trim();
      const say = (m) => { hint.textContent = m; hint.classList.add("is-error"); };
      hint.classList.remove("is-error"); hint.textContent = "";
      if (nm.length < 2) { say("Please add your name."); $("#cpName").focus(); return; }
      if (!phoneOk(ph)) { say("Please add a valid 10-digit WhatsApp number."); $("#cpPhone").focus(); return; }
      try { localStorage.setItem("mmp-me", JSON.stringify({ name: nm, phone: ph })); } catch (err) { /* no storage */ }
      const items = api.items().filter((x) => !x.gone), q = quote || api.localQuote(), qty = items.reduce((a, x) => a + x.qty, 0);
      const lines = items.map((x, i) => `${i + 1}. ${x.title}${[x.option, x.size && "Head " + x.size, x.material, x.colour, x.text && `${x.textLabel || "Name"}: ${x.text}`].filter(Boolean).map((y) => " · " + y).join("")} × ${x.qty} = ${inr(x.price * x.qty)}${x.note ? "\n   ✏️ " + x.note : ""}${x.photo ? "\n   📷 Photo: https://drive.google.com/file/d/" + x.photo + "/view" : ""}`);
      const ids = [...new Set(items.map((x) => x.id))];
      const totalLine = inr(q.total) + (q.coupon && q.coupon.ok ? ` (coupon ${q.coupon.code} −${inr(q.coupon.off)})` : "");
      const message = (ref) => waFormat("Shop order 🛍️", [...(ref ? [["Ref", ref]] : []), ["Items", "\n" + lines.join("\n")], ["Total", totalLine], ["Name", nm]], api.base() + "cart.html");
      const win = window.open("", "_blank");
      const btn = $("#cpWaBtn"); btn.classList.add("is-disabled");
      let ref = "";
      try {
        const res = await postEntry({ form: "quote", website: $('#cpWa input[name="website"]').value, elapsed: Date.now() - PAGE_START, source: location.hostname || "local file",
          base: api.base(), lang: LANG, files: [],
          fields: { name: nm, phone: ph, product: ids.length === 1 ? ids[0] : "", material: [...new Set(items.map((x) => x.material).filter(Boolean))].join(", "),
            colour: [...new Set(items.map((x) => x.colour).filter(Boolean))].join(", "), quantity: String(qty), estimate: inr(q.total), size: [...new Set(items.map((x) => x.size).filter(Boolean))].join(", "),
            notes: [`🛒 Cart order on WhatsApp, ${items.length} ${items.length === 1 ? "item" : "items"}:`, ...lines, `Total shown: ${totalLine}`].join("\n") } });
        if (res && res.ok) ref = res.ref || "";
      } catch (err) { /* WhatsApp still works without the saved copy */ }
      btn.classList.remove("is-disabled");
      const wa = waLink(message(ref));
      if (win && !win.closed) win.location.href = wa; else location.href = wa;
      if (ref) { api.clear(); api.setCoupon(""); }
      toast({ kind: "ok", icon: "✅", title: ref ? `${"Order received"} · ${ref}` : "Opening WhatsApp",
        text: "Send the message on WhatsApp and we'll confirm shortly.", timeout: 14000,
        actions: [...(ref ? [{ label: "Track order", href: "track.html?ref=" + encodeURIComponent(ref), newTab: false }] : []), { label: "WhatsApp", href: wa, primary: true }] });
      window.mmpGuide?.cheer?.();
    }

    bindLines(box);
    api.bindCoupon(box, (msg, q) => { couponMsg = msg; if (q) { quote = q; render(); } else if (msg) render(); else ask(); });
    let t;
    addEventListener("mmp:cart", () => { render(); clearTimeout(t); t = setTimeout(ask, 350); });
    addEventListener("mmp:lang", render);
    render();
    refresh().then(ask);
  }

  /* ---------- welcome offer / sale strip at the top of every page (set in the app: Offers & charges) ---------- */
  function initPromo() {
    const page = document.body.dataset.page;
    if (page === "checkout" || page === "ordered") return;
    const HIDE = "mmp-promo-x";
    let shown = null;
    const draw = (promo) => {
      if (!promo) return;
      const b = promo.banner, sale = promo.salePct || 0, brk = promo.paused;
      if (!b && !sale && !brk) { shown?.remove(); shown = null; return; }
      const id = brk ? `p:${brk.until}:${brk.text}` : b ? `b:${b.code}:${b.text}` : `s:${sale}`;
      const hid = read(HIDE, null);
      if (!brk && hid && hid.id === id && Date.now() - hid.t < 3 * 864e5) return;
      const back = brk && brk.until ? new Date(brk.until + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "";
      const html = brk
        ? `<span class="promobar__title hand">${"On a short break ☕"}</span><span class="promobar__text">${esc(brk.text || "We're not taking new orders right now.")}${back ? ` · ${`Orders open again on ${back}`}` : ""}</span>`
        : b
        ? `<span class="promobar__title hand">${esc(b.title)}</span><span class="promobar__text">${esc(b.text)}${sale ? ` · ${`plus ${sale}% off the shop`}` : ""}</span>
           ${b.code ? `<button type="button" class="promobar__code mono" data-promo-code="${esc(b.code)}" title="${"Copy the code"}">${esc(b.code)}<small>${"tap to use"}</small></button>` : ""}`
        : `<span class="promobar__title hand">${T("Sale chal rahi hai! 🏷️", "Sale is on! 🏷️")}</span><span class="promobar__text">${sale}% off everything in the shop</span>
           ${page !== "shop" ? `<a class="promobar__go" href="shop.html">${"Shop now"} →</a>` : ""}`;
      if (!shown) {
        shown = document.createElement("div");
        shown.className = "promobar";
        shown.setAttribute("role", "region");
        shown.setAttribute("aria-label", "Offer");
        document.body.prepend(shown);
        shown.addEventListener("click", (e) => {
          const c = e.target.closest("[data-promo-code]");
          if (c) {
            const code = c.dataset.promoCode;
            try { navigator.clipboard?.writeText(code); } catch (err) { /* no clipboard */ }
            api.setCoupon(code);
            toast({ kind: "ok", icon: "🏷️", title: `${code} copied`, text: "It's added to your cart automatically at checkout.", timeout: 4500,
              actions: page === "shop" ? [] : [{ label: "Shop now", href: "shop.html", primary: true }] });
            return;
          }
          if (e.target.closest("[data-promo-x]")) { save(HIDE, { id, t: Date.now() }); shown.remove(); shown = null; }
        });
      }
      shown.innerHTML = `<div class="promobar__in">${html}</div><button type="button" class="promobar__x" data-promo-x aria-label="${"Close"}">✕</button>`;
    };
    const cached = read(SHOP, null);
    draw(cached && cached.d && cached.d.promo);
    // home and shop fetch the list themselves; everywhere else, check for a fresh one
    const fresh = cached && Date.now() - (cached.t || 0) < 10 * 60 * 1000;
    if (!fresh && page !== "index" && page !== "shop" && page !== "product") products().then(() => { const c = read(SHOP, null); draw(c && c.d && c.d.promo); });
    else setTimeout(() => { const c = read(SHOP, null); draw(c && c.d && c.d.promo); }, 4000);
    addEventListener("mmp:lang", () => { const c = read(SHOP, null); draw(c && c.d && c.d.promo); });
    // deal of the day: from the same product list (shop.js shows the sample one on the test site)
    if (/[?&]sample=1\b/.test(location.search)) return;
    const testDeal = /github\.io$|^localhost$/.test(location.hostname) && /[?&]dealdemo=1\b/.test(location.search)
      ? { id: "P-SAMPLE01", slug: "moon-lamp", title: "Moon lamp", thumb: "assets/shop-sample/moon-lamp.jpg", price: 699, was: 1099, ends: new Date(Date.now() + 5.5 * 3600e3).toISOString() } : null;
    const dealNow = () => { const c = read(SHOP, null); window.mmpDeal(testDeal || (c && c.d && c.d.promo && c.d.promo.deal)); };
    dealNow(); setTimeout(dealNow, 4000);
  }

  // ⓘ notes in the price details: one open at a time; tap again, tap elsewhere or Esc closes it
  const closeTips = (except) => document.querySelectorAll(".cinfo[aria-expanded=true]").forEach((b) => { if (b !== except) { b.setAttribute("aria-expanded", "false"); b.nextElementSibling?.classList.contains("cinfo__pop") && b.nextElementSibling.remove(); } });
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".cinfo");
    if (!b) { if (!e.target.closest(".cinfo__pop")) closeTips(); return; }
    e.preventDefault(); e.stopPropagation();
    const open = b.getAttribute("aria-expanded") === "true";
    closeTips(b);
    if (open) { b.setAttribute("aria-expanded", "false"); b.nextElementSibling?.remove(); return; }
    const pop = document.createElement("span");
    pop.className = "cinfo__pop"; pop.setAttribute("role", "tooltip"); pop.textContent = b.dataset.tip;
    b.after(pop); b.setAttribute("aria-expanded", "true");
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeTips(); });

  document.addEventListener("DOMContentLoaded", () => {
    $("#navCart")?.addEventListener("click", (e) => { if (document.body.dataset.page === "cart") return; e.preventDefault(); openDrawer(); });
    addEventListener("mmp:cart", () => { badges(); renderDrawer(); });
    addEventListener("mmp:lang", () => { badges(); renderDrawer(); });
    // another tab changed the cart
    addEventListener("storage", (e) => { if (e.key === CART || e.key === WISH) dispatchEvent(new Event("mmp:cart")); });
    badges();
    initPromo();
    if (document.body.dataset.page === "cart") initCartPage();
    if (document.body.dataset.page === "checkout" || document.body.dataset.page === "ordered") window.mmpCheckout?.();
  });
})();
