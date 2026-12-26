/* =========================================================
   Checkout (checkout.html) and order placed (order-success.html)
   Cart → contact + address → pay full or advance with Razorpay → our server checks the
   payment signature and confirms the order → order placed page → Track order.
   Prices, coupon and totals always come from our server (form "cart"), never from this page.
   Uses main.js ($, $$, T, inr, escHtml, postEntry, toast, phoneOk, waLink, waFormat, CONFIG, LANG) and cart.js (mmpCart).
   ========================================================= */
(() => {
  const esc = (v) => escHtml(v);
  const ADDR = "mmp-address", LAST = "mmp-last-order";
  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* no storage */ } };
  const STATES = ["Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat",
    "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha",
    "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"];
  const steps = (at) => `<ol class="costeps" aria-label="Checkout steps">${["Cart", "Address", "Payment", "Done"]
    .map((l, i) => `<li class="${i < at ? "is-done" : i === at ? "is-now" : ""}"${i === at ? ' aria-current="step"' : ""}><span aria-hidden="true">${i < at ? "✓" : i + 1}</span>${l}</li>`).join("")}</ol>`;
  const itemRow = (x) => `<li class="coitem">
      ${x.thumb ? `<img src="${esc(x.thumb)}" alt="" loading="lazy">` : `<span class="coitem__none" aria-hidden="true">🛍️</span>`}
      <div><b>${esc(x.title)}</b><small>${[x.option, x.size ? `Head ${x.size}` : "", x.material, x.colour, x.text ? `${x.textLabel || "Name"}: “${x.text}”` : "", x.photo ? "📷 Your photo added" : ""].filter(Boolean).map(esc).join(" · ")}</small>${x.note ? `<small class="coitem__note">✏️ ${esc(x.note)}</small>` : ""}</div>
      <span class="coitem__q mono">× ${x.qty}</span><b class="coitem__p">${inr(x.total != null ? x.total : x.price * x.qty)}</b></li>`;

  /* =========================================================
     checkout.html
     ========================================================= */
  function initCheckout() {
    const box = $("#checkout");
    if (box && window.mmpCart && mmpCart.count && mmpCart.count() > 0 && window.mmpEvent) window.mmpEvent("checkout");
    const api = window.mmpCart;
    let quote = null, couponMsg = null, pay = "full", busyPay = false, pending = null, asked = 0;
    // "idle" | "open" (Razorpay window open) | "verifying" (payment taken, confirming it): leaving is blocked unless idle
    let payState = "idle", rzInstance = null;
    const ADDRS = "mmp-addresses";
    const me = read("mmp-me", {}) || {}, saved = read(ADDR, {}) || {};
    const f = { name: saved.name || me.name || "", phone: saved.phone || me.phone || "", email: saved.email || "", line1: saved.line1 || "", line2: saved.line2 || "", landmark: saved.landmark || "",
      city: saved.city || "", state: saved.state || "", pincode: saved.pincode || "", agree: false };
    const pinGuess = (window.mmpPin && mmpPin.get()) || null;   // the pincode they checked on a product or the cart
    if (pinGuess && !f.pincode) { f.pincode = pinGuess.pin; f.state = f.state || pinGuess.state; f.city = f.city || pinGuess.district; }

    // saved addresses (people who ordered before this list existed have their last one)
    const allAddrs = () => { const l = (read(ADDRS, []) || []).filter((a) => a && a.line1 && a.pincode); return l.length ? l : saved.line1 && saved.pincode ? [saved] : []; };
    // one tap to use a saved address
    function addrChips() {
      const list = allAddrs();
      if (!list.length) return "";
      const same = (a) => a.line1 === f.line1 && a.pincode === f.pincode;
      return `<div class="coaddr"><p class="coaddr__h">${"Your saved addresses"}</p><div class="coaddr__list">${list.map((a, i) => `<button type="button" class="coaddr__item${same(a) ? " is-on" : ""}" data-addr="${i}" aria-pressed="${same(a)}">
          <b>${esc(a.name || "")}</b><span>${esc([a.line1, a.line2].filter(Boolean).join(", "))}</span><small>${esc([a.city, a.pincode].filter(Boolean).join(" "))}</small></button>`).join("")}
        <button type="button" class="coaddr__item coaddr__new" data-addr="new"><b>+ ${"New address"}</b><span>${"Type a different one"}</span></button></div></div>`;
    }
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-addr]");
      if (!b) return;
      grab();
      const list = allAddrs();
      const a = b.dataset.addr === "new" ? { line1: "", line2: "", landmark: "", city: "", state: f.state, pincode: "" } : list[+b.dataset.addr];
      if (!a) return;
      ["name", "phone", "email", "line1", "line2", "landmark", "city", "state", "pincode"].forEach((k) => {
        if (!(k in a)) return; f[k] = a[k] || ""; const el = $(`[data-f="${k}"]`, box); if (el) el.value = f[k];
      });
      $$("[data-addr]", box).forEach((x) => { const on = x === b && b.dataset.addr !== "new"; x.classList.toggle("is-on", on); x.setAttribute("aria-pressed", on); });
      pending = null; if (b.dataset.addr === "new") $("#coPin", box)?.focus(); else ask();
    });
    function grab() {
      $$("[data-f]", box).forEach((el) => { f[el.dataset.f] = el.type === "checkbox" ? el.checked : el.value; });
      const r = $('input[name="pay"]:checked', box); if (r) pay = r.value;
    }
    function ask() {
      const n = ++asked;
      const st = ($("#coState", box) || {}).value || "";
      api.quote(undefined, st).then((q) => {
        if (n !== asked) return;
        if (q && api.coupon() && !(q.coupon && q.coupon.ok)) { couponMsg = { text: q.coupon ? q.coupon.message : "", bad: true, code: api.coupon() }; api.setCoupon(""); return; }
        quote = q || { failed: true }; render();
      });
    }

    function render() {
      if ($("[data-f]", box)) grab();
      box.setAttribute("aria-busy", "false");
      const items = api.items().filter((x) => !x.gone);
      if (!items.length) {
        box.innerHTML = `${steps(0)}${api.empty({ title: "Your cart is empty", text: "Add a design to your cart first, then come back here to pay." })}`;
        return;
      }
      if (!quote) { box.innerHTML = `${steps(1)}${typeof mmpLoader === "function" ? mmpLoader("Checking prices…", "print") : "Checking prices…"}`; return; }
      const q = quote.failed ? api.localQuote() : quote, online = !!quote.online;
      // test mode only: fill empty boxes with sample details so the whole flow can be tried quickly
      if (quote.testMode && !f._test) {
        f._test = true;
        const demo = { name: "Test Customer", phone: "98765 43210", email: "", line1: "B-12, Test Apartments", line2: "Bopal Road, Bopal", landmark: "Test order, please ignore", city: "Ahmedabad", state: "Gujarat", pincode: "380058" };
        Object.keys(demo).forEach((k) => { if (!f[k]) f[k] = demo[k]; });
        f.agree = true;
      }
      if (pay === "cod" && !q.cod) pay = "full";
      if (q.giftCards) pay = "full";   // gift cards are paid in full
      const full = q.total, adv = q.advance || Math.ceil(q.total / 2), rest = full - adv, gift = api.gift();
      const nowAmt = () => pay === "advance" ? adv : pay === "cod" && q.cod ? q.cod.now : full;
      const lines = (quote.lines && quote.lines.length ? quote.lines : items);
      box.innerHTML = `${steps(1)}
      <div class="cpage copage">
        <div class="copage__main">
          ${quote.testMode ? `<div class="conotice conotice--test">🧪 <div><b>Test mode: no real money is taken</b><p>We filled in sample details. For a cheap test, use coupon <b class="mono">TESTBIG</b> (90% off). In Razorpay, choose <b>Netbanking</b>, pick any bank, then tap <b>Success</b>.</p></div></div>` : ""}
          ${!online && quote.minOnline ? `<div class="conotice">💳 <div><b>Online payment starts at ${inr(quote.minOnline)}</b><p>Add a little more to your cart, or order it on WhatsApp and we'll send you a payment link.</p><a href="cart.html" class="btn btn--wa btn--sm">Order from cart on WhatsApp →</a></div></div>`
            : !online && quote.paused ? `<div class="conotice">☕ <div><b>We're on a short break</b><p>${esc(quote.paused.text || "We're not taking new orders right now.")}${quote.paused.until ? ` Orders open again on ${new Date(quote.paused.until + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "long" })}.` : ""} Your cart stays saved.</p></div></div>`
            : !online ? `<div class="conotice">💳 <div><b>${quote.failed ? "We couldn't reach our server" : "Online payment is off right now"}</b><p>For now, please order your cart on WhatsApp. We'll confirm and send you a payment link.</p><a href="cart.html" class="btn btn--wa btn--sm">Order from cart on WhatsApp →</a></div></div>` : ""}
          <form id="coForm" novalidate>
            <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
            <section class="cocard">
              <h2 class="cocard__h"><span class="cocard__n hand" aria-hidden="true">1</span>Contact details<span class="cocard__hint hand" aria-hidden="true">${T("taaki WhatsApp kar sakein 📱", "so we can WhatsApp you 📱")}</span></h2>
              <div class="field-row">
                <label class="field"><span>Full name</span><input type="text" data-f="name" autocomplete="name" maxlength="80" required value="${esc(f.name)}"></label>
                <label class="field"><span>Mobile (WhatsApp)</span><input type="tel" data-f="phone" autocomplete="tel" inputmode="tel" maxlength="16" placeholder="98765 43210" required value="${esc(f.phone)}"></label>
              </div>
              <label class="field"><span>Email <em>for your receipt, optional</em></span><input type="email" data-f="email" autocomplete="email" inputmode="email" maxlength="120" placeholder="you@example.com" value="${esc(f.email)}"></label>
            </section>
            <section class="cocard">
              <h2 class="cocard__h"><span class="cocard__n hand" aria-hidden="true">2</span>Delivery address<span class="cocard__hint hand" aria-hidden="true">${T("kahan bhejna hai? 📦", "where is it headed? 📦")}</span></h2>
              ${addrChips()}
              <div class="field-row">
                <label class="field"><span>Pincode <em id="pinNote"></em></span><input type="text" data-f="pincode" id="coPin" autocomplete="postal-code" inputmode="numeric" maxlength="6" pattern="[1-9][0-9]{5}" required value="${esc(f.pincode)}" placeholder="380058"></label>
                <label class="field"><span>City</span><input type="text" data-f="city" id="coCity" autocomplete="address-level2" maxlength="60" required value="${esc(f.city)}"></label>
              </div>
              <label class="field"><span>State</span><select data-f="state" id="coState" autocomplete="address-level1" required><option value="">Choose a state</option>${STATES.map((st) => `<option${st === f.state ? " selected" : ""}>${st}</option>`).join("")}</select></label>
              <label class="field"><span>House / flat no., building</span><input type="text" data-f="line1" autocomplete="address-line1" maxlength="120" required value="${esc(f.line1)}" placeholder="e.g. B-12, Sunrise Apartments"></label>
              <label class="field"><span>Street, area, locality</span><input type="text" data-f="line2" autocomplete="address-line2" maxlength="120" required value="${esc(f.line2)}" placeholder="e.g. Bopal Road, Bopal"></label>
              <label class="field"><span>Landmark <em>optional</em></span><input type="text" data-f="landmark" maxlength="80" value="${esc(f.landmark)}" placeholder="e.g. near Iscon temple"></label>
            </section>
            <section class="cocard cogift">
              <h2 class="cocard__h"><span class="cocard__n hand" aria-hidden="true">🎁</span>Sending it as a gift?<span class="cocard__hint hand" aria-hidden="true">${T("lamps aur idols ke liye perfect", "perfect for lamps & idols")}</span></h2>
              ${q.giftWrapOn !== false ? `<label class="cogift__opt"><input type="checkbox" id="coWrap"${gift.wrap && !(gift.box && q.giftBoxPrice != null) ? " checked" : ""}><span class="cogift__box"><span class="cogift__ribbon" aria-hidden="true">🎀</span><span><b>Gift wrap it · ${q.giftWrapPrice ? "+" + inr(q.giftWrapPrice) : "free"}</b><small>Kraft paper, twine and a MakeMeProto sticker. No prices inside.</small></span></span></label>` : ""}
              ${q.giftBoxPrice != null ? `<label class="cogift__opt"><input type="checkbox" id="coBox"${gift.box ? " checked" : ""}><span class="cogift__box"><span class="cogift__ribbon" aria-hidden="true">🎁</span><span><b>Premium gift box · ${q.giftBoxPrice ? "+" + inr(q.giftBoxPrice) : "free"}</b><small>A sturdy box with tissue and a ribbon, ready to hand over. No prices inside.</small></span></span></label>` : ""}
              <label class="field cogift__card"><span>💌 Printed message card <em>free, optional</em></span><textarea id="coGiftMsg" rows="2" maxlength="160" placeholder="Happy Diwali, Maa! Love, Aarav">${esc(gift.message)}</textarea><small class="cogift__count mono" id="coGiftCount">${gift.message.length}/160</small></label>
            </section>
            ${q.expressOffer ? `<section class="cocard cogift">
              <h2 class="cocard__h"><span class="cocard__n hand" aria-hidden="true">⚡</span>Need it sooner?</h2>
              <label class="cogift__opt"><input type="checkbox" id="coExpress"${q.expressOffer.picked ? " checked" : ""}><span class="cogift__box"><span class="cogift__ribbon" aria-hidden="true">🚀</span><span><b>Express delivery · +${inr(q.expressOffer.price)}</b><small>Printed first and at your door in about ${q.expressOffer.days} days, instead of ${window.mmpDays()}.</small></span></span></label>
            </section>` : ""}
            <section class="cocard">
              <h2 class="cocard__h"><span class="cocard__n hand" aria-hidden="true">3</span>How much to pay now?<span class="cocard__hint hand" aria-hidden="true">${T("aapki marzi 😉", "your call 😉")}</span></h2>
              <div class="copay" role="radiogroup">
                <label class="copay__opt"><input type="radio" name="pay" value="full"${pay === "full" ? " checked" : ""}><span class="copay__box"><i class="copay__tick hand" aria-hidden="true">✓ picked</i><b>Pay in full · ${inr(full)}</b><small>One payment and you're done</small></span></label>
                ${q.giftCards ? "" : `<label class="copay__opt"><input type="radio" name="pay" value="advance"${pay === "advance" ? " checked" : ""}><span class="copay__box"><i class="copay__tick hand" aria-hidden="true">✓ picked</i><b>${q.advancePct || 50}% advance · ${inr(adv)}</b><small>The other ${inr(rest)} before dispatch</small></span></label>`}
                ${q.cod ? `<label class="copay__opt copay__opt--cod"><input type="radio" name="pay" value="cod"${pay === "cod" ? " checked" : ""}><span class="copay__box"><i class="copay__tick hand" aria-hidden="true">✓ picked</i><b>Cash on delivery · ${inr(q.cod.now)} now</b><small>Pay the other ${inr(q.cod.later)} in cash or UPI to the courier</small></span></label>` : ""}
              </div>
              <label class="consent coagree" data-kind="checkout"><input type="checkbox" name="consent" data-f="agree"${f.agree ? " checked" : ""}><span class="consent__box"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="consent__text">Every piece is made to order. I agree to the <a href="terms.html" target="_blank" rel="noopener">Terms</a>, <a href="refund.html" target="_blank" rel="noopener">Refund & cancellation policy</a> and <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>
              <p class="pdp__hint" id="coHint" aria-live="polite"></p>
              <button type="submit" class="btn btn--accent btn--block copay__go" id="coPay"${online ? "" : " disabled"}>🔒 Pay <span id="coAmt">${inr(nowAmt())}</span></button>
              <p class="csum__secure">Secured by Razorpay: UPI, cards, netbanking, wallets${quote.testMode ? ` · <b>TEST MODE</b>` : ""}</p>
            </section>
          </form>
        </div>
        <aside class="csum" aria-label="Order summary">
          <div class="receipt">
          <p class="receipt__kicker mono"><span aria-hidden="true">🧾</span> ${T("MakeMeProto · aapki receipt", "MakeMeProto · your receipt")}</p>
          <div class="csum__head"><h2 class="csum__title">Order summary</h2><a href="cart.html" class="cline__remove">Edit cart</a></div>
          <ul class="coitems">${lines.map(itemRow).join("")}</ul>
          ${api.couponHtml(quote.failed ? null : quote, couponMsg)}
          ${api.breakdownHtml(q)}
          </div>
          <ul class="csum__trust">
            <li><b>📦</b>Delivered across India in about ${q.deliveryDays || window.mmpDays()} days</li>
            <li><b>🛟</b>Damaged or doesn't fit? Tell us within 48 hours, fixed free</li>
          </ul>
        </aside>
      </div>
      <div class="cobar" id="coBar"><div class="pdpbar__price"><span class="mono">Pay now</span><b id="coBarAmt">${inr(nowAmt())}</b></div><button type="button" class="btn btn--accent pdpbar__go" id="coBarGo"${online ? "" : " disabled"}>🔒 Pay</button></div>`;
      document.body.classList.add("cobar-on");
      bind(full, adv);
    }

    function bind(full, adv) {
      const form = $("#coForm");
      form.addEventListener("change", (e) => {
        if (e.target.id === "coState") ask();
        if (e.target.name === "pay") { pay = e.target.value; const v = pay === "advance" ? adv : pay === "cod" && quote && quote.cod ? quote.cod.now : full; $("#coAmt").textContent = inr(v); $("#coBarAmt").textContent = inr(v); }
      });
      form.addEventListener("submit", (e) => { e.preventDefault(); payNow(); });
      // gift: the wrap changes the total, so ask the server again; the card text is saved as it's typed
      $("#coWrap")?.addEventListener("change", (e) => { api.setGift({ ...api.gift(), wrap: e.target.checked, box: e.target.checked ? false : api.gift().box }); pending = null; ask(); });
      $("#coBox")?.addEventListener("change", (e) => { api.setGift({ ...api.gift(), box: e.target.checked, wrap: e.target.checked ? false : api.gift().wrap }); pending = null; ask(); });
      $("#coExpress")?.addEventListener("change", (e) => { api.setExpress(e.target.checked); pending = null; ask(); });
      const msg = $("#coGiftMsg"); let msgT = 0;
      msg.addEventListener("input", () => {
        $("#coGiftCount").textContent = msg.value.length + "/160"; pending = null;
        clearTimeout(msgT); const had = !!api.gift().message;
        api.setGift({ ...api.gift(), message: msg.value });
        if (had !== !!msg.value.trim()) msgT = setTimeout(ask, 600);
      });
      $("#coBarGo").addEventListener("click", payNow);
      const pin = $("#coPin");
      pin.addEventListener("input", () => { pin.value = pin.value.replace(/\D/g, "").slice(0, 6); if (pin.value.length === 6) lookupPin(pin.value); });
    }
    // fills city and state from the pincode (India Post's public data); typing them by hand always works too
    let pinAsked = "";
    function lookupPin(code) {
      if (pinAsked === code) return;
      pinAsked = code;
      const note = $("#pinNote"); note.textContent = "looking up…";
      fetch("https://api.postalpincode.in/pincode/" + code).then((r) => r.json()).then((d) => {
        const po = d && d[0] && d[0].Status === "Success" && d[0].PostOffice && d[0].PostOffice[0];
        if (!po) { note.textContent = "check the pincode"; note.classList.add("is-error"); return; }
        note.classList.remove("is-error"); note.textContent = "✓ " + po.District;
        const city = $("#coCity"), st = $("#coState");
        if (!city.value) city.value = po.District;
        const match = STATES.find((x) => x.toLowerCase() === String(po.State).toLowerCase());
        if (match && !st.value) st.value = match;
      }).catch(() => { note.textContent = ""; });
    }

    function check() {
      grab();
      const hint = $("#coHint"), say = (m, sel) => { hint.textContent = m; hint.classList.add("is-error"); const el = sel && $(sel, box); if (el) { el.focus(); el.scrollIntoView({ behavior: "smooth", block: "center" }); } return false; };
      hint.classList.remove("is-error"); hint.textContent = "";
      if (f.name.trim().length < 2) return say("Please add your full name.", '[data-f="name"]');
      if (!phoneOk(f.phone)) return say("Please add a valid 10-digit mobile number.", '[data-f="phone"]');
      if (f.email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(f.email.trim())) return say("That email doesn't look right.", '[data-f="email"]');
      if (!/^[1-9]\d{5}$/.test(f.pincode)) return say("Please add a valid 6-digit pincode.", "#coPin");
      if (!f.city.trim()) return say("Please add your city.", "#coCity");
      if (!f.state) return say("Please choose your state.", "#coState");
      if (f.line1.trim().length < 3) return say("Please add your house / flat number and building.", '[data-f="line1"]');
      if (f.line2.trim().length < 3) return say("Please add your street or area.", '[data-f="line2"]');
      if (!f.agree) return say("Please tick the box to accept the refund policy.", '[data-f="agree"]');
      return true;
    }

    const loadRzp = () => window.Razorpay ? Promise.resolve() : new Promise((res, rej) => {
      const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js"; s.onload = res; s.onerror = () => rej(new Error("rzp")); document.head.appendChild(s);
    });
    function setBusy(on, label) {
      busyPay = on;
      [$("#coPay"), $("#coBarGo")].forEach((b) => { if (!b) return; b.disabled = on; b.classList.toggle("is-disabled", on); if (on) { b.dataset.l = b.dataset.l || b.innerHTML; b.textContent = label; } else if (b.dataset.l) { b.innerHTML = b.dataset.l; delete b.dataset.l; } });
    }

    async function payNow() {
      if (busyPay || !check()) return;
      const customer = { name: f.name.trim(), phone: f.phone.trim(), email: f.email.trim() };
      const address = { line1: f.line1.trim(), line2: f.line2.trim(), landmark: f.landmark.trim(), city: f.city.trim(), state: f.state, pincode: f.pincode };
      keep(ADDR, { ...customer, ...address }); keep("mmp-me", { name: customer.name, phone: customer.phone });
      // saved addresses: up to 5, newest first, kept only in this browser
      const k = (a) => (a.line1 + "|" + a.pincode).toLowerCase().replace(/\s+/g, " ");
      keep(ADDRS, [{ ...customer, ...address }, ...(read(ADDRS, []) || []).filter((a) => a && k(a) !== k(address))].slice(0, 5));
      // the same order can be retried after closing the payment window, as long as nothing changed
      const sig = JSON.stringify([api.lines(), api.coupon(), customer, address, pay, api.gift(), api.express()]);
      setBusy(true, "Opening payment…");
      try {
        if (!pending || pending.sig !== sig) {
          const r = await postEntry({ form: "checkout", items: api.lines(), coupon: api.coupon(), customer, address, pay, gift: api.gift(), express: api.express(), agree: true, expectTotal: quote.total,
            website: $('#coForm input[name="website"]').value, source: location.hostname || "local file", base: api.base(), lang: LANG });
          if (!r || !r.ok) {
            setBusy(false);
            if (r && r.error === "changed") { toast({ kind: "error", icon: "🔄", title: "Your cart changed", text: r.message, timeout: 8000 }); quote = null; render(); ask(); return; }
            $("#coHint").textContent = (r && r.message) || "Something went wrong. Please try again."; $("#coHint").classList.add("is-error"); return;
          }
          pending = { sig, r };
        }
        await loadRzp();
        openRzp(pending.r, customer);
      } catch (e) {
        setBusy(false);
        $("#coHint").textContent = "The payment page didn't open. Check your connection and try again."; $("#coHint").classList.add("is-error");
      }
    }

    function openRzp(r, customer) {
      const rz = new window.Razorpay({
        key: r.keyId, amount: r.amount, currency: r.currency, order_id: r.order,
        name: "MakeMeProto", description: `Order ${r.ref}`, image: api.base() + "assets/og/thumb.png",
        prefill: { name: customer.name, email: customer.email || undefined, contact: "+91" + customer.phone.replace(/\D/g, "").slice(-10) },
        notes: { ref: r.ref }, theme: { color: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#FF5A1F" },
        modal: { ondismiss: () => { if (payState !== "open") return; cancelPayment(true, true); } },
        handler: (resp) => verify(r, customer, resp),
      });
      rz.on("payment.failed", (e) => {
        toast({ kind: "error", icon: "⚠️", title: "Payment failed", text: (e && e.error && e.error.description) || "Please try again or use another method.", timeout: 9000 });
      });
      rzInstance = rz;
      payState = "open";
      history.pushState({ mmpPay: 1 }, "", location.href);   // so Back asks first instead of leaving
      setBusy(true, "Waiting for payment…");
      rz.open();
    }

    // stops a payment that is still open: nothing is charged, the order isn't placed
    function cancelPayment(popState, notify) {
      payState = "idle";
      try { if (rzInstance) rzInstance.close(); } catch (e) {}
      rzInstance = null;
      setBusy(false);
      if (popState && history.state && history.state.mmpPay) history.back();
      if (notify) toast({ icon: "💳", title: "Payment cancelled", text: "Nothing was charged. Tap Pay whenever you're ready.", timeout: 7000 });
    }

    // the question shown when someone tries to leave during a payment
    function askLeave(onLeave) {
      if (document.getElementById("mmpLeave")) return;
      const canCancel = !!onLeave, o = document.createElement("div");
      o.id = "mmpLeave"; o.setAttribute("role", "alertdialog"); o.setAttribute("aria-modal", "true");
      o.style.cssText = "position:fixed;inset:0;z-index:100000;background:rgba(20,20,20,.55);display:flex;align-items:center;justify-content:center;padding:16px";
      const btn = "border:0;border-radius:999px;padding:12px 18px;font:700 15px system-ui,sans-serif;cursor:pointer";
      o.innerHTML = `<div style="background:#fffdf8;color:#141414;border-radius:18px;max-width:380px;width:100%;padding:24px;font:15px/1.5 system-ui,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.3)">
        <h2 style="margin:0 0 8px;font-size:20px">${canCancel ? "Cancel your payment?" : "Confirming your payment…"}</h2>
        <p style="margin:0 0 18px;color:#555">${canCancel ? "Your order isn't placed until payment goes through. Nothing has been charged." : "Please don't close or leave this page. This takes a few seconds."}</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end">
          <button type="button" id="mmpStay" style="${btn};background:#FF5A1F;color:#fff">${canCancel ? "Keep paying" : "OK, I'll wait"}</button>
          ${canCancel ? `<button type="button" id="mmpCancel" style="${btn};background:transparent;color:#141414;box-shadow:inset 0 0 0 1.5px #141414">Cancel payment</button>` : ""}
        </div></div>`;
      document.body.appendChild(o);
      const close = () => o.remove();
      o.querySelector("#mmpStay").addEventListener("click", close);
      const cancel = o.querySelector("#mmpCancel");
      if (cancel) cancel.addEventListener("click", () => { close(); onLeave(); });
    }

    // leaving the page: refresh, closing the tab, a link, or Back
    addEventListener("beforeunload", (e) => { if (payState !== "idle") { e.preventDefault(); e.returnValue = ""; } });
    document.addEventListener("click", (e) => {
      if (payState === "idle") return;
      const a = e.target.closest && e.target.closest("a[href]");
      if (!a || a.id === "mmpCancel" || a.id === "mmpStay") return;
      e.preventDefault(); e.stopPropagation();
      const go = () => { location.href = a.href; };
      if (payState === "open") askLeave(() => { cancelPayment(false, false); go(); });
      else askLeave(null);
    }, true);
    addEventListener("popstate", () => {
      if (payState === "idle") return;
      history.pushState({ mmpPay: 1 }, "", location.href);
      if (payState === "open") askLeave(() => { cancelPayment(false, false); history.go(-2); });
      else askLeave(null);
    });

    async function verify(r, customer, resp) {
      payState = "verifying";
      setBusy(true, "Confirming payment…");
      const last = { ref: r.ref, phone: customer.phone };
      keep(LAST, last);
      let ok = false, msg = "";
      for (let i = 0; i < 3 && !ok; i++) {
        try {
          const v = await postEntry({ form: "paid", ref: r.ref, phone: customer.phone, base: api.base(), ...resp });
          ok = !!(v && v.ok); msg = v && v.message;
          if (!ok && v && v.error !== "capture") break;
        } catch (e) { await new Promise((w) => setTimeout(w, 1500)); }
      }
      api.clear(); api.setCoupon(""); api.setGift(null); api.setExpress(false); pending = null;
      payState = "idle";
      location.href = `order-success.html?ref=${encodeURIComponent(r.ref)}${ok ? "" : "&check=1"}${!ok && msg ? "&m=" + encodeURIComponent(msg) : ""}`;
    }

    api.bindCoupon(box, (msg, q) => { couponMsg = msg; if (q) { quote = q; render(); } else if (msg) render(); else { quote = null; render(); ask(); } });
    addEventListener("mmp:lang", render);
    addEventListener("mmp:cart", () => { if (!busyPay) { pending = null; ask(); } });
    render();
    ask();
    // get Razorpay's script and the success page ready before the customer taps Pay
    loadRzp().catch(() => {});
    const pf = document.createElement("link"); pf.rel = "prefetch"; pf.href = "order-success.html"; document.head.appendChild(pf);
  }

  /* =========================================================
     order-success.html: the order, as Track order sees it
     ========================================================= */
  function initOrdered() {
    const box = $("#ordered"), u = new URLSearchParams(location.search), ref = (u.get("ref") || "").toUpperCase();
    const last = read(LAST, {}) || {}, phone = last.ref === ref ? last.phone : (read("mmp-me", {}) || {}).phone || "";
    let r = null;
    function render() {
      box.setAttribute("aria-busy", "false");
      if (!r || !r.shop) {
        box.innerHTML = `<div class="okhero">${u.get("check") ? `<p class="okhero__emoji" aria-hidden="true">⏳</p><h1>We're confirming your payment</h1><p>${esc(u.get("m") || "This can take a minute or two. If money was taken, your order is safe.")}</p>`
          : `<p class="okhero__emoji" aria-hidden="true">🎉</p><h1>Order placed!</h1>`}
          <p class="okhero__ref mono">Order number <b>${esc(ref)}</b></p>
          <div class="cempty__actions"><a href="track.html?ref=${encodeURIComponent(ref)}" class="btn btn--accent">🔍 Track order</a><a href="${waLink(waFormat("Order " + ref, [["Reference", ref]], "Hi! I just placed an order on the website."))}" class="btn btn--ghost" target="_blank" rel="noopener">💬 WhatsApp</a></div></div>`;
        return;
      }
      const s = r.shop, a = s.amounts || {}, first = r.firstName || "";
      const paid = s.payment === "paid";
      if (paid && window.mmpEvent) window.mmpEvent("paid");
      const confetti = Array.from({ length: 22 }, (_, i) => `<i style="--x:${(i * 47 + 3) % 100}%;--d:${(i % 7) * .14}s;--c:${["var(--accent)", "#1FBF8F", "#ffd84d", "#5b8cff", "var(--ink)"][i % 5]};--r:${(i * 61) % 360}deg"></i>`).join("");
      box.innerHTML = `${steps(4)}
      <div class="okhero">
        ${paid ? `<div class="okconfetti" aria-hidden="true">${confetti}</div>` : ""}
        <div class="okhero__tick" aria-hidden="true"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg></div>
        <p class="okhero__yay hand">${paid ? `Yay${first ? ", " + esc(first) : ""}! 🎉` : "⏳"}</p>
        <h1 class="okhero__title">${paid ? `Your order is <span class="squiggle">placed</span>.` : `Order received, <span class="squiggle">confirming</span> payment`}</h1>
        <p class="okhero__ref"><span class="mono">Order number</span><b class="mono">${esc(r.ref)}</b></p>
        <p class="okhero__sub">${s.paid ? `Paid <b>${inr(s.paid)}</b>${s.method ? ` · ${esc(s.method.toUpperCase())}` : ""}` : ""}${s.due ? ` · Before dispatch <b>${inr(s.due)}</b>` : ""}${r.expected ? ` · Expected by <b>${esc(r.expected)}</b>` : ""}</p>
      </div>
      <div class="cpage okpage">
        <div class="okpage__main">
        <div class="cpage__list">
          <h2 class="okpage__h">Your order</h2>
          <ul class="coitems">${(s.items || []).map(itemRow).join("")}</ul>
          <p class="oksign hand">${T("Do makers ko support karne ke liye thank you 🧡", "Thanks for backing two makers 🧡")}</p>
        </div>
        <div class="oknext">
          <h2 class="oknext__h">What happens next<span class="cocard__hint hand" aria-hidden="true">${T("har step pe WhatsApp update 📲", "WhatsApp updates at every step 📲")}</span></h2>
          <ol class="oknotes">
            <li class="oknote is-now" style="--n:#fff1a8;--tilt:-2deg"><i class="oknote__here hand" aria-hidden="true">${T("aap yahan ho!", "you're here!")}</i><span aria-hidden="true">✅</span><b class="hand">Confirmed</b>Payment received, your order joins the print queue.</li>
            <li class="oknote" style="--n:#ffd9c7;--tilt:1.5deg"><span aria-hidden="true">🖨️</span><b class="hand">Printing</b>Printed fresh and hand-finished. We send you photos on WhatsApp.</li>
            <li class="oknote" style="--n:#d7f3e6;--tilt:-1deg"><span aria-hidden="true">🚚</span><b class="hand">Shipped</b>The courier tracking number shows on Track order.</li>
            <li class="oknote" style="--n:#e3e9ff;--tilt:2deg"><span aria-hidden="true">🎉</span><b class="hand">Delivered</b>${T(`~${window.mmpDays()} din mein aapke ghar. Unboxing video bana lena!`, `At your door in about ${window.mmpDays()} days. Record a quick unboxing video!`)}</li>
          </ol>
          ${paid ? mmpGiftCardsHtml(s.giftCards, first) + mmpReferHtml(s.referral) : ""}
          ${window.mmpSeasonThanks ? window.mmpSeasonThanks() : ""}
        </div>
        </div>
        <aside class="csum">
          <div class="receipt">
          <p class="receipt__kicker mono"><span aria-hidden="true">🧾</span> Payment receipt</p>
          <h2 class="csum__title">Payment</h2>
          <div class="cbreak">
            <p class="csum__row"><span>Subtotal</span><span>${inr(a.subtotal || 0)}</span></p>
            ${a.coupon ? `<p class="csum__row csum__row--save"><span>Coupon <b class="mono">${esc(a.coupon.code)}</b></span><span>−${inr(a.coupon.off)}</span></p>` : ""}
            <p class="csum__row"><span>Shipping</span><span>${a.shipping ? inr(a.shipping) : "Free"}</span></p>
            ${a.packaging ? `<p class="csum__row"><span>Packaging</span><span>${inr(a.packaging)}</span></p>` : ""}
            <p class="csum__row csum__row--total"><span>Total</span><b>${inr(a.total || 0)}</b></p>
            <p class="csum__row csum__row--save"><span>Paid</span><span>${inr(s.paid)}</span></p>
            ${s.paymentId ? `<p class="csum__row csum__row--muted"><span>Payment ID</span><span class="mono">${esc(s.paymentId)}</span></p>` : ""}
            ${s.paidAt ? `<p class="csum__row csum__row--muted"><span>Paid on</span><span>${esc(s.paidAt)}</span></p>` : ""}
            ${s.due ? `<p class="csum__row"><span><b>Due before dispatch</b></span><b>${inr(s.due)}</b></p>` : ""}
          </div>
          ${s.address ? `<div class="okaddr"><h3>Delivering to</h3><p>${esc(s.address).replace(/\n/g, "<br>")}</p></div>` : ""}
          </div>
          <a href="track.html?ref=${encodeURIComponent(r.ref)}" class="btn btn--accent btn--block">🔍 Track order</a>
          <a href="shop.html" class="btn btn--ghost btn--block">Continue shopping</a>
          <p class="csum__secure">A confirmation email is on its way. Questions? WhatsApp <a href="${waLink(waFormat("Order " + r.ref, [["Reference", r.ref]], "Hi! I have a question about my order."))}" target="_blank" rel="noopener">${CONFIG.phoneText}</a></p>
        </aside>
      </div>`;
      setTimeout(() => $(".okhero", box)?.classList.add("is-in"), 80);
      if (s.payment === "paid") setTimeout(() => window.mmpGuide?.cheer?.(), 600);
    }
    if (!/^Q-\d{4}-[A-Z0-9]{3}$/.test(ref)) { location.replace("shop.html"); return; }
    addEventListener("mmp:lang", render);
    if (!phone) { render(); return; }
    const look = (n) => postEntry({ form: "track", fields: { ref, phone }, source: location.hostname || "local file" }).then((x) => {
      r = x && x.ok ? x : null; render();
      // payment confirmed a moment after the page opened: look again a few times
      if (r && r.shop && r.shop.payment !== "paid" && n < 4) setTimeout(() => look(n + 1), 4000);
    }).catch(() => render());
    look(0);
  }

  window.mmpCheckout = () => (document.body.dataset.page === "checkout" ? initCheckout() : initOrdered());
})();
