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
  const CART = "mmp-cart", WISH = "mmp-wish", SHOP = "mmp-shop";
  const esc = (v) => escHtml(v);
  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: lives for this page only */ } dispatchEvent(new Event("mmp:cart")); };
  const keyOf = (x) => [x.id, x.option || "", x.material || "", x.colour || "", x.text || ""].join("|").toLowerCase();
  const MAX_QTY = 99;

  const api = {
    items: () => read(CART, []).filter((x) => x && x.id && x.qty > 0),
    count: () => api.items().reduce((n, x) => n + x.qty, 0),
    subtotal: () => api.items().filter((x) => !x.gone).reduce((n, x) => n + x.price * x.qty, 0),
    /** item: { id, slug, title, thumb, category, price (one piece), option, material, colour, hex, text, textLabel, qty } */
    add(item) {
      const list = api.items(), key = keyOf(item), found = list.find((x) => x.key === key);
      if (found) found.qty = Math.min(MAX_QTY, found.qty + (item.qty || 1));
      else list.push({ ...item, key, qty: Math.min(MAX_QTY, item.qty || 1), added: Date.now() });
      save(CART, list);
      return key;
    },
    setQty(key, qty) {
      const list = api.items(), x = list.find((y) => y.key === key);
      if (!x) return;
      x.qty = Math.max(1, Math.min(MAX_QTY, qty));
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
    wish: () => read(WISH, []),
    hasWish: (id) => api.wish().includes(id),
    toggleWish(id) {
      const list = api.wish(), on = !list.includes(id);
      save(WISH, on ? [id, ...list] : list.filter((x) => x !== id));
      return on;
    },
  };
  window.mmpCart = api;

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
  const productUrl = (x) => `product.html?id=${encodeURIComponent(x.id)}&n=${encodeURIComponent(x.slug || "")}`;
  const details = (x) => [x.option, x.material, x.colour, x.text ? `${x.textLabel || T("Naam", "Name")}: “${x.text}”` : ""].filter(Boolean).map(esc).join(" · ");
  const thumb = (x, cls) => x.thumb ? `<img class="${cls}" src="${esc(x.thumb)}" alt="" loading="lazy" decoding="async">` : `<span class="${cls} ${cls}--none" aria-hidden="true">🛍️</span>`;
  const qtyBox = (x) => `<div class="qty qty--sm"><button type="button" data-q="-1" data-key="${esc(x.key)}" aria-label="${T("Kam", "Less")}"${x.qty <= 1 ? " disabled" : ""}>−</button><output>${x.qty}</output><button type="button" data-q="1" data-key="${esc(x.key)}" aria-label="${T("Zyada", "More")}"${x.qty >= MAX_QTY ? " disabled" : ""}>+</button></div>`;
  const removeBtn = (x, label) => `<button type="button" class="cline__remove" data-remove="${esc(x.key)}">${label ? T("Hatao", "Remove") : `<span aria-hidden="true">✕</span><span class="sr-only">${T("Hatao", "Remove")} ${esc(x.title)}</span>`}</button>`;
  const shipNote = () => CONFIG.shipping != null ? (CONFIG.shipping ? inr(CONFIG.shipping) : T("Free", "Free")) : T("Checkout pe", "At checkout");

  function line(x, big) {
    const price = x.gone ? `<span class="cline__gone">${T("Ab shop mein nahi", "No longer in the shop")}</span>` : `<b class="cline__price">${inr(x.price * x.qty)}</b>${x.qty > 1 ? `<small class="cline__each mono">${inr(x.price)} ${T("har ek", "each")}</small>` : ""}`;
    return `<li class="cline${big ? " cline--big" : ""}${x.gone ? " is-gone" : ""}">
      <a class="cline__media" href="${productUrl(x)}" tabindex="-1" aria-hidden="true">${thumb(x, "cline__img")}</a>
      <div class="cline__info">
        <a class="cline__title" href="${productUrl(x)}">${esc(x.title)}</a>
        ${details(x) ? `<p class="cline__opts">${details(x)}</p>` : ""}
        ${x.was && !x.gone && x.was !== x.price ? `<p class="cline__changed">${T("Price update hua", "Price updated")}: <s>${inr(x.was)}</s> → ${inr(x.price)}</p>` : ""}
        <div class="cline__row">${x.gone ? "" : qtyBox(x)}${removeBtn(x, big)}</div>
      </div>
      <div class="cline__end">${price}</div>
    </li>`;
  }
  // + / − and remove, for the drawer and the cart page
  function bindLines(root) {
    root.addEventListener("click", (e) => {
      const q = e.target.closest("[data-q]"), r = e.target.closest("[data-remove]");
      if (q) { const x = api.items().find((y) => y.key === q.dataset.key); if (x) api.setQty(x.key, x.qty + +q.dataset.q); }
      if (r) {
        const removed = api.remove(r.dataset.remove);
        if (removed) toast({ icon: "🗑️", title: T("Cart se hata diya", "Removed from cart"), text: removed.item.title, timeout: 6000,
          actions: [{ label: T("Wapas lao", "Undo"), primary: true, onClick: () => api.restore(removed) }] });
      }
    });
  }

  /* ---------- nav: heart and cart, with counts ---------- */
  function badges() {
    const n = api.count(), w = api.wish().length;
    $$("[data-cart-count]").forEach((b) => { b.textContent = n > 99 ? "99+" : n; b.hidden = !n; });
    $$("[data-wish-count]").forEach((b) => { b.textContent = w > 99 ? "99+" : w; b.hidden = !w; });
    $("#navCart")?.setAttribute("aria-label", `${T("Cart", "Cart")}: ${n} ${n === 1 ? T("item", "item") : T("items", "items")}`);
    $("#navWish")?.setAttribute("aria-label", `${T("Wishlist", "Wishlist")}: ${w}`);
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
        <h2 class="cdrawer__title" id="cdrawerTitle">${T("Aapka cart", "Your cart")} <span class="mono">${n}</span></h2>
        <button type="button" class="cdrawer__x" data-close aria-label="${T("Band karo", "Close")}">✕</button>
      </div>
      ${items.length ? `<ul class="clines">${items.map((x) => line(x)).join("")}</ul>
      <div class="cdrawer__foot">
        <p class="csum__row"><span>${T("Subtotal", "Subtotal")}</span><b>${inr(api.subtotal())}</b></p>
        <p class="csum__row csum__row--muted"><span>${T("Shipping", "Shipping")}</span><span>${shipNote()}</span></p>
        <a href="cart.html" class="btn btn--accent btn--block">${T("Cart dekho aur order karo", "View cart & order")} →</a>
        <button type="button" class="btn btn--ghost btn--block" data-close>${T("Aur shopping karo", "Keep shopping")}</button>
      </div>` : `<div class="cempty cempty--small"><p class="cempty__emoji" aria-hidden="true">🛒</p><p class="cempty__title hand">${T("Cart khaali hai", "Your cart is empty")}</p><a href="shop.html" class="btn btn--accent">🛍️ ${T("Shop dekho", "Browse the shop")}</a></div>`}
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
    if (document.body.dataset.page !== "wishlist") toast({ icon: on ? "💛" : "🤍", title: on ? T("Wishlist mein save ho gaya", "Saved to your wishlist") : T("Wishlist se hata diya", "Removed from your wishlist"),
      timeout: 3500, actions: on ? [{ label: T("Wishlist dekho", "View wishlist"), href: "wishlist.html", newTab: false }] : [] });
  });

  /* =========================================================
     cart.html
     ========================================================= */
  function initCartPage() {
    const box = $("#cartPage");
    if (!box) return;
    let name = "", phone = "";
    try { const me = read("mmp-me", null); if (me) { name = me.name || ""; phone = me.phone || ""; } } catch (e) { /* none */ }

    function render() {
      const items = api.items(), n = api.count(), live = items.filter((x) => !x.gone), sub = api.subtotal();
      const ship = CONFIG.shipping != null && live.length ? CONFIG.shipping : null;
      if ($("#cpName")) { name = $("#cpName").value; phone = $("#cpPhone").value; }
      box.setAttribute("aria-busy", "false");
      if (!items.length) {
        box.innerHTML = `<div class="cempty"><p class="cempty__emoji" aria-hidden="true">🛒</p><h2 class="cempty__title hand">${T("Cart abhi khaali hai", "Your cart is empty")}</h2>
          <p>${T("Shop se kuch pasand aaya? \"Add to cart\" dabao, woh yahan aa jayega.", "Found something you like in the Shop? Tap \"Add to cart\" and it shows up here.")}</p>
          <div class="cempty__actions"><a href="shop.html" class="btn btn--accent">🛍️ ${T("Shop dekho", "Browse the shop")}</a>${api.wish().length ? `<a href="wishlist.html" class="btn btn--ghost">💛 ${T("Wishlist dekho", "See your wishlist")} (${api.wish().length})</a>` : ""}</div></div>`;
        return;
      }
      box.innerHTML = `<div class="cpage">
        <div class="cpage__list">
          <div class="cpage__listhead"><p class="mono">${n} ${n === 1 ? T("item", "item") : T("items", "items")}</p><button type="button" class="cline__remove" id="cpClear">${T("Cart khaali karo", "Empty cart")}</button></div>
          <ul class="clines clines--big">${items.map((x) => line(x, true)).join("")}</ul>
          <a href="shop.html" class="handlink cpage__more">← ${T("Aur shopping karo", "Keep shopping")}</a>
        </div>
        <aside class="csum" aria-label="${T("Order summary", "Order summary")}">
          <h2 class="csum__title">${T("Order summary", "Order summary")}</h2>
          <p class="csum__row"><span>${T("Subtotal", "Subtotal")} (${live.reduce((a, x) => a + x.qty, 0)})</span><b>${inr(sub)}</b></p>
          <p class="csum__row csum__row--muted"><span>${T("Shipping", "Shipping")}</span><span>${shipNote()}</span></p>
          <p class="csum__row csum__row--total"><span>${T("Total", "Total")}</span><b>${inr(sub + (ship || 0))}</b></p>
          ${items.some((x) => x.gone) ? `<p class="csum__warn">${T("Kuch items ab shop mein nahi hain; woh order mein nahi jayenge.", "Some items are no longer in the shop and won't be ordered.")}</p>` : ""}
          ${CONFIG.checkout ? `<a href="checkout.html" class="btn btn--accent btn--block csum__go">🔒 ${T("Checkout karo", "Checkout securely")} →</a><p class="csum__or mono">${T("ya", "or")}</p>` : ""}
          <form class="csum__wa" id="cpWa" novalidate>
            <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
            <p class="csum__walabel">${CONFIG.checkout ? T("WhatsApp pe order karo", "Order on WhatsApp instead") : T("WhatsApp pe order karo: pehle baat, phir payment", "Order on WhatsApp: chat first, pay after we confirm")}</p>
            <label class="field"><span>${T("Aapka naam", "Your name")}</span><input type="text" id="cpName" autocomplete="name" maxlength="80" required value="${esc(name)}"></label>
            <label class="field"><span>WhatsApp</span><input type="tel" id="cpPhone" autocomplete="tel" inputmode="tel" maxlength="16" placeholder="98765 43210" required value="${esc(phone)}"></label>
            <button type="submit" class="btn ${CONFIG.checkout ? "btn--ghost" : "btn--accent"} btn--block" id="cpWaBtn" ${live.length ? "" : "disabled"}>
              <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Z"/></svg>
              ${T("WhatsApp pe order bhejo", "Send order on WhatsApp")}
            </button>
            <p class="pdp__hint" id="cpHint" aria-live="polite"></p>
          </form>
          <ul class="csum__trust">
            <li><b>🖨️</b>${T("Order pe fresh print", "Printed fresh for you")}</li>
            <li><b>📦</b>${T("~10 din mein delivery, poore India mein", "Delivered across India in about 10 days")}</li>
            <li><b>🛟</b><a href="refund.html">${T("Damage ya fit issue? Free fix", "Damaged or doesn't fit? Fixed free")}</a></li>
          </ul>
        </aside>
      </div>`;
      $("#cpClear").addEventListener("click", () => {
        const before = api.items();
        api.clear();
        toast({ icon: "🗑️", title: T("Cart khaali ho gaya", "Cart emptied"), timeout: 6000, actions: [{ label: T("Wapas lao", "Undo"), primary: true, onClick: () => save(CART, before) }] });
      });
      $("#cpWa").addEventListener("submit", orderOnWhatsApp);
    }

    async function orderOnWhatsApp(e) {
      e.preventDefault();
      const hint = $("#cpHint"), nm = $("#cpName").value.trim(), ph = $("#cpPhone").value.trim();
      const say = (m) => { hint.textContent = m; hint.classList.add("is-error"); };
      hint.classList.remove("is-error"); hint.textContent = "";
      if (nm.length < 2) { say(T("Apna naam daalo.", "Please add your name.")); $("#cpName").focus(); return; }
      if (!phoneOk(ph)) { say(T("10 digit ka WhatsApp number daalo.", "Please add a valid 10-digit WhatsApp number.")); $("#cpPhone").focus(); return; }
      try { localStorage.setItem("mmp-me", JSON.stringify({ name: nm, phone: ph })); } catch (err) { /* no storage */ }
      const items = api.items().filter((x) => !x.gone), sub = api.subtotal(), qty = items.reduce((a, x) => a + x.qty, 0);
      const lines = items.map((x, i) => `${i + 1}. ${x.title}${details(x) ? " (" + [x.option, x.material, x.colour, x.text ? `${x.textLabel || "Name"}: ${x.text}` : ""].filter(Boolean).join(", ") + ")" : ""} × ${x.qty} = ${inr(x.price * x.qty)}`);
      const ids = [...new Set(items.map((x) => x.id))];
      const message = (ref) => waFormat("Shop order 🛍️", [...(ref ? [["Ref", ref]] : []), ["Items", "\n" + lines.join("\n")], ["Total", inr(sub) + (CONFIG.shipping ? ` + ${inr(CONFIG.shipping)} shipping` : "")], ["Name", nm]], location.origin + location.pathname.replace(/[^/]*$/, "") + "cart.html");
      const win = window.open("", "_blank");
      const btn = $("#cpWaBtn"); btn.classList.add("is-disabled");
      let ref = "";
      try {
        const res = await postEntry({ form: "quote", website: $('#cpWa input[name="website"]').value, elapsed: Date.now() - PAGE_START, source: location.hostname || "local file",
          base: location.href.split(/[?#]/)[0].replace(/[^/]*$/, ""), lang: LANG, files: [],
          fields: { name: nm, phone: ph, product: ids.length === 1 ? ids[0] : "", material: [...new Set(items.map((x) => x.material).filter(Boolean))].join(", "),
            colour: [...new Set(items.map((x) => x.colour).filter(Boolean))].join(", "), quantity: String(qty), estimate: inr(sub),
            notes: [`🛒 Cart order, ${items.length} ${items.length === 1 ? "item" : "items"}:`, ...lines, `Subtotal shown: ${inr(sub)}`].join("\n") } });
        if (res && res.ok) ref = res.ref || "";
      } catch (err) { /* WhatsApp still works without the saved copy */ }
      btn.classList.remove("is-disabled");
      const wa = waLink(message(ref));
      if (win && !win.closed) win.location.href = wa; else location.href = wa;
      if (ref) api.clear();
      toast({ kind: "ok", icon: "✅", title: ref ? `${T("Order mil gaya", "Order received")} · ${ref}` : T("WhatsApp khul raha hai", "Opening WhatsApp"),
        text: T("WhatsApp pe message bhej do, hum jaldi confirm karenge.", "Send the message on WhatsApp and we'll confirm shortly."), timeout: 14000,
        actions: [...(ref ? [{ label: T("Order track karo", "Track order"), href: "track.html?ref=" + encodeURIComponent(ref), newTab: false }] : []), { label: "WhatsApp", href: wa, primary: true }] });
      window.mmpGuide?.cheer?.();
    }

    bindLines(box);
    addEventListener("mmp:cart", render);
    addEventListener("mmp:lang", render);
    render();
    refresh();
  }

  document.addEventListener("DOMContentLoaded", () => {
    $("#navCart")?.addEventListener("click", (e) => { if (document.body.dataset.page === "cart") return; e.preventDefault(); openDrawer(); });
    addEventListener("mmp:cart", () => { badges(); renderDrawer(); });
    addEventListener("mmp:lang", () => { badges(); renderDrawer(); });
    // another tab changed the cart
    addEventListener("storage", (e) => { if (e.key === CART || e.key === WISH) dispatchEvent(new Event("mmp:cart")); });
    badges();
    if (document.body.dataset.page === "cart") initCartPage();
  });
})();
