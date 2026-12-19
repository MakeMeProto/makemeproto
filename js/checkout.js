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
  const steps = (at) => `<ol class="costeps" aria-label="${T("Checkout steps", "Checkout steps")}">${[T("Cart", "Cart"), T("Address", "Address"), T("Payment", "Payment"), T("Ho gaya", "Done")]
    .map((l, i) => `<li class="${i < at ? "is-done" : i === at ? "is-now" : ""}"${i === at ? ' aria-current="step"' : ""}><span aria-hidden="true">${i < at ? "✓" : i + 1}</span>${l}</li>`).join("")}</ol>`;
  const itemRow = (x) => `<li class="coitem">
      ${x.thumb ? `<img src="${esc(x.thumb)}" alt="" loading="lazy">` : `<span class="coitem__none" aria-hidden="true">🛍️</span>`}
      <div><b>${esc(x.title)}</b><small>${[x.option, x.size ? `${T("Head", "Head")} ${x.size}` : "", x.material, x.colour, x.text ? `${x.textLabel || T("Naam", "Name")}: “${x.text}”` : ""].filter(Boolean).map(esc).join(" · ")}</small>${x.note ? `<small class="coitem__note">✏️ ${esc(x.note)}</small>` : ""}</div>
      <span class="coitem__q mono">× ${x.qty}</span><b class="coitem__p">${inr(x.total != null ? x.total : x.price * x.qty)}</b></li>`;

  /* =========================================================
     checkout.html
     ========================================================= */
  function initCheckout() {
    const box = $("#checkout");
    const api = window.mmpCart;
    let quote = null, couponMsg = null, pay = "full", busyPay = false, pending = null, asked = 0;
    const me = read("mmp-me", {}) || {}, saved = read(ADDR, {}) || {};
    const f = { name: saved.name || me.name || "", phone: saved.phone || me.phone || "", email: saved.email || "", line1: saved.line1 || "", line2: saved.line2 || "", landmark: saved.landmark || "",
      city: saved.city || "", state: saved.state || "", pincode: saved.pincode || "", agree: false };

    function grab() {
      $$("[data-f]", box).forEach((el) => { f[el.dataset.f] = el.type === "checkbox" ? el.checked : el.value; });
      const r = $('input[name="pay"]:checked', box); if (r) pay = r.value;
    }
    function ask() {
      const n = ++asked;
      api.quote().then((q) => {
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
        box.innerHTML = `${steps(0)}<div class="cempty"><p class="cempty__emoji" aria-hidden="true">🛒</p><h2 class="cempty__title hand">${T("Cart khaali hai", "Your cart is empty")}</h2><div class="cempty__actions"><a href="shop.html" class="btn btn--accent">🛍️ ${T("Shop dekho", "Browse the shop")}</a></div></div>`;
        return;
      }
      if (!quote) { box.innerHTML = `${steps(1)}<div class="coload"><span class="spinner" aria-hidden="true"></span>${T("Price check kar rahe hain…", "Checking prices…")}</div>`; return; }
      const q = quote.failed ? api.localQuote() : quote, online = !!quote.online;
      // test mode only: fill empty boxes with sample details so the whole flow can be tried quickly
      if (quote.testMode && !f._test) {
        f._test = true;
        const demo = { name: "Test Customer", phone: "98765 43210", email: "", line1: "B-12, Test Apartments", line2: "Bopal Road, Bopal", landmark: "Test order, please ignore", city: "Ahmedabad", state: "Gujarat", pincode: "380058" };
        Object.keys(demo).forEach((k) => { if (!f[k]) f[k] = demo[k]; });
        f.agree = true;
      }
      const full = q.total, adv = q.advance || Math.ceil(q.total / 2), rest = full - adv;
      const lines = (quote.lines && quote.lines.length ? quote.lines : items);
      box.innerHTML = `${steps(1)}
      <div class="cpage copage">
        <div class="copage__main">
          ${quote.testMode ? `<div class="conotice conotice--test">🧪 <div><b>${T("Test mode: koi asli paisa nahi katega", "Test mode: no real money is taken")}</b><p>${T("Sample details bhar diye hain. Sasta test chahiye to coupon", "We filled in sample details. For a cheap test, use coupon")} <b class="mono">TESTBIG</b> (90% off). ${T("Razorpay mein <b>Netbanking</b> chuno, koi bhi bank, phir <b>Success</b> dabao.", "In Razorpay, choose <b>Netbanking</b>, pick any bank, then tap <b>Success</b>.")}</p></div></div>` : ""}
          ${!online ? `<div class="conotice">💳 <div><b>${quote.failed ? T("Server se baat nahi ho payi", "We couldn't reach our server") : T("Online payment jaldi aa raha hai", "Online payment is coming soon")}</b><p>${T("Abhi apna cart WhatsApp pe order karo. Hum confirm karke payment link bhejenge.", "For now, please order your cart on WhatsApp. We'll confirm and send you a payment link.")}</p><a href="cart.html" class="btn btn--accent btn--sm">${T("Cart se WhatsApp order", "Order from cart on WhatsApp")} →</a></div></div>` : ""}
          <form id="coForm" novalidate>
            <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
            <section class="cocard">
              <h2 class="cocard__h"><span class="cocard__n hand" aria-hidden="true">1</span>${T("Contact", "Contact details")}<span class="cocard__hint hand" aria-hidden="true">${T("taaki WhatsApp kar sakein 📱", "so we can WhatsApp you 📱")}</span></h2>
              <div class="field-row">
                <label class="field"><span>${T("Poora naam", "Full name")}</span><input type="text" data-f="name" autocomplete="name" maxlength="80" required value="${esc(f.name)}"></label>
                <label class="field"><span>${T("Mobile (WhatsApp)", "Mobile (WhatsApp)")}</span><input type="tel" data-f="phone" autocomplete="tel" inputmode="tel" maxlength="16" placeholder="98765 43210" required value="${esc(f.phone)}"></label>
              </div>
              <label class="field"><span>Email <em>${T("receipt ke liye, optional", "for your receipt, optional")}</em></span><input type="email" data-f="email" autocomplete="email" inputmode="email" maxlength="120" placeholder="you@example.com" value="${esc(f.email)}"></label>
            </section>
            <section class="cocard">
              <h2 class="cocard__h"><span class="cocard__n hand" aria-hidden="true">2</span>${T("Delivery address", "Delivery address")}<span class="cocard__hint hand" aria-hidden="true">${T("kahan bhejna hai? 📦", "where is it headed? 📦")}</span></h2>
              <div class="field-row">
                <label class="field"><span>Pincode <em id="pinNote"></em></span><input type="text" data-f="pincode" id="coPin" autocomplete="postal-code" inputmode="numeric" maxlength="6" pattern="[1-9][0-9]{5}" required value="${esc(f.pincode)}" placeholder="380058"></label>
                <label class="field"><span>${T("Shehar", "City")}</span><input type="text" data-f="city" id="coCity" autocomplete="address-level2" maxlength="60" required value="${esc(f.city)}"></label>
              </div>
              <label class="field"><span>${T("State", "State")}</span><select data-f="state" id="coState" autocomplete="address-level1" required><option value="">${T("State chuno", "Choose a state")}</option>${STATES.map((st) => `<option${st === f.state ? " selected" : ""}>${st}</option>`).join("")}</select></label>
              <label class="field"><span>${T("Ghar / flat number, building", "House / flat no., building")}</span><input type="text" data-f="line1" autocomplete="address-line1" maxlength="120" required value="${esc(f.line1)}" placeholder="${T("Jaise: B-12, Sunrise Apartments", "e.g. B-12, Sunrise Apartments")}"></label>
              <label class="field"><span>${T("Gali / area / colony", "Street, area, locality")}</span><input type="text" data-f="line2" autocomplete="address-line2" maxlength="120" required value="${esc(f.line2)}" placeholder="${T("Jaise: Bopal Road, Bopal", "e.g. Bopal Road, Bopal")}"></label>
              <label class="field"><span>Landmark <em>optional</em></span><input type="text" data-f="landmark" maxlength="80" value="${esc(f.landmark)}" placeholder="${T("Jaise: Iscon mandir ke paas", "e.g. near Iscon temple")}"></label>
            </section>
            <section class="cocard">
              <h2 class="cocard__h"><span class="cocard__n hand" aria-hidden="true">3</span>${T("Kitna abhi pay karna hai?", "How much to pay now?")}<span class="cocard__hint hand" aria-hidden="true">${T("aapki marzi 😉", "your call 😉")}</span></h2>
              <div class="copay" role="radiogroup">
                <label class="copay__opt"><input type="radio" name="pay" value="full"${pay === "full" ? " checked" : ""}><span class="copay__box"><i class="copay__tick hand" aria-hidden="true">✓ ${T("chuna", "picked")}</i><b>${T("Poora payment", "Pay in full")} · ${inr(full)}</b><small>${T("Ek baar pay karo, tension khatam", "One payment and you're done")}</small></span></label>
                <label class="copay__opt"><input type="radio" name="pay" value="advance"${pay === "advance" ? " checked" : ""}><span class="copay__box"><i class="copay__tick hand" aria-hidden="true">✓ ${T("chuna", "picked")}</i><b>${q.advancePct || 50}% ${T("advance", "advance")} · ${inr(adv)}</b><small>${T(`Baaki ${inr(rest)} dispatch se pehle`, `The other ${inr(rest)} before dispatch`)}</small></span></label>
              </div>
              <label class="coagree"><input type="checkbox" data-f="agree"${f.agree ? " checked" : ""}><span>${T("Mujhe pata hai har piece order pe banta hai, aur", "I understand every piece is made to order, and I accept the")} <a href="refund.html" target="_blank" rel="noopener">${T("refund & cancellation policy", "refund & cancellation policy")}</a>${T(" manzoor hai.", ".")}</span></label>
              <p class="pdp__hint" id="coHint" aria-live="polite"></p>
              <button type="submit" class="btn btn--accent btn--block copay__go" id="coPay"${online ? "" : " disabled"}>🔒 ${T("Pay karo", "Pay")} <span id="coAmt">${inr(pay === "advance" ? adv : full)}</span></button>
              <p class="csum__secure">${T("Razorpay se safe payment: UPI, card, netbanking, wallets", "Secured by Razorpay: UPI, cards, netbanking, wallets")}${quote.testMode ? ` · <b>TEST MODE</b>` : ""}</p>
            </section>
          </form>
        </div>
        <aside class="csum" aria-label="${T("Order summary", "Order summary")}">
          <div class="receipt">
          <p class="receipt__kicker mono"><span aria-hidden="true">🧾</span> ${T("MakeMeProto · aapki receipt", "MakeMeProto · your receipt")}</p>
          <div class="csum__head"><h2 class="csum__title">${T("Order summary", "Order summary")}</h2><a href="cart.html" class="cline__remove">${T("Badlo", "Edit cart")}</a></div>
          <ul class="coitems">${lines.map(itemRow).join("")}</ul>
          ${api.couponHtml(quote.failed ? null : quote, couponMsg)}
          ${api.breakdownHtml(q)}
          </div>
          <ul class="csum__trust">
            <li><b>📦</b>${T("~10 din mein delivery, poore India mein", "Delivered across India in about 10 days")}</li>
            <li><b>🛟</b>${T("Damage ya fit issue? 48 ghante mein batao, free fix", "Damaged or doesn't fit? Tell us within 48 hours, fixed free")}</li>
          </ul>
        </aside>
      </div>
      <div class="cobar" id="coBar"><div class="pdpbar__price"><span class="mono">${T("Abhi pay", "Pay now")}</span><b id="coBarAmt">${inr(pay === "advance" ? adv : full)}</b></div><button type="button" class="btn btn--accent pdpbar__go" id="coBarGo"${online ? "" : " disabled"}>🔒 ${T("Pay karo", "Pay")}</button></div>`;
      document.body.classList.add("cobar-on");
      bind(full, adv);
    }

    function bind(full, adv) {
      const form = $("#coForm");
      form.addEventListener("change", (e) => {
        if (e.target.name === "pay") { pay = e.target.value; $("#coAmt").textContent = inr(pay === "advance" ? adv : full); $("#coBarAmt").textContent = inr(pay === "advance" ? adv : full); }
      });
      form.addEventListener("submit", (e) => { e.preventDefault(); payNow(); });
      $("#coBarGo").addEventListener("click", payNow);
      const pin = $("#coPin");
      pin.addEventListener("input", () => { pin.value = pin.value.replace(/\D/g, "").slice(0, 6); if (pin.value.length === 6) lookupPin(pin.value); });
    }
    // fills city and state from the pincode (India Post's public data); typing them by hand always works too
    let pinAsked = "";
    function lookupPin(code) {
      if (pinAsked === code) return;
      pinAsked = code;
      const note = $("#pinNote"); note.textContent = T("dhoondh rahe…", "looking up…");
      fetch("https://api.postalpincode.in/pincode/" + code).then((r) => r.json()).then((d) => {
        const po = d && d[0] && d[0].Status === "Success" && d[0].PostOffice && d[0].PostOffice[0];
        if (!po) { note.textContent = T("pincode check karo", "check the pincode"); note.classList.add("is-error"); return; }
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
      if (f.name.trim().length < 2) return say(T("Apna poora naam daalo.", "Please add your full name."), '[data-f="name"]');
      if (!phoneOk(f.phone)) return say(T("10 digit ka mobile number daalo.", "Please add a valid 10-digit mobile number."), '[data-f="phone"]');
      if (f.email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(f.email.trim())) return say(T("Email sahi nahi lag raha.", "That email doesn't look right."), '[data-f="email"]');
      if (!/^[1-9]\d{5}$/.test(f.pincode)) return say(T("6 digit ka pincode daalo.", "Please add a valid 6-digit pincode."), "#coPin");
      if (!f.city.trim()) return say(T("Shehar ka naam daalo.", "Please add your city."), "#coCity");
      if (!f.state) return say(T("State chuno.", "Please choose your state."), "#coState");
      if (f.line1.trim().length < 3) return say(T("Ghar / flat number aur building daalo.", "Please add your house / flat number and building."), '[data-f="line1"]');
      if (f.line2.trim().length < 3) return say(T("Gali / area daalo.", "Please add your street or area."), '[data-f="line2"]');
      if (!f.agree) return say(T("Refund policy wala box tick karo.", "Please tick the box to accept the refund policy."), '[data-f="agree"]');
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
      // the same order can be retried after closing the payment window, as long as nothing changed
      const sig = JSON.stringify([api.lines(), api.coupon(), customer, address, pay]);
      setBusy(true, T("Payment khol rahe hain…", "Opening payment…"));
      try {
        if (!pending || pending.sig !== sig) {
          const r = await postEntry({ form: "checkout", items: api.lines(), coupon: api.coupon(), customer, address, pay, agree: true, expectTotal: quote.total,
            website: $('#coForm input[name="website"]').value, source: location.hostname || "local file", base: api.base(), lang: LANG });
          if (!r || !r.ok) {
            setBusy(false);
            if (r && r.error === "changed") { toast({ kind: "error", icon: "🔄", title: T("Cart badal gaya", "Your cart changed"), text: r.message, timeout: 8000 }); quote = null; render(); ask(); return; }
            $("#coHint").textContent = (r && r.message) || T("Kuch gadbad hui. Dobara try karo.", "Something went wrong. Please try again."); $("#coHint").classList.add("is-error"); return;
          }
          pending = { sig, r };
        }
        await loadRzp();
        openRzp(pending.r, customer);
      } catch (e) {
        setBusy(false);
        $("#coHint").textContent = T("Payment page nahi khula. Internet check karke dobara try karo.", "The payment page didn't open. Check your connection and try again."); $("#coHint").classList.add("is-error");
      }
    }

    function openRzp(r, customer) {
      const rz = new window.Razorpay({
        key: r.keyId, amount: r.amount, currency: r.currency, order_id: r.order,
        name: "MakeMeProto", description: `${T("Order", "Order")} ${r.ref}`, image: api.base() + "assets/og/thumb.png",
        prefill: { name: customer.name, email: customer.email || undefined, contact: customer.phone.replace(/\D/g, "").slice(-10) },
        notes: { ref: r.ref }, theme: { color: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#FF5A1F" },
        modal: { ondismiss: () => { if (!busyPay) return; setBusy(false); toast({ icon: "💳", title: T("Payment poora nahi hua", "Payment not completed"), text: T("Koi paisa nahi kata. Jab chaho dobara Pay dabao.", "Nothing was charged. Tap Pay whenever you're ready."), timeout: 7000 }); } },
        handler: (resp) => verify(r, customer, resp),
      });
      rz.on("payment.failed", (e) => {
        toast({ kind: "error", icon: "⚠️", title: T("Payment fail ho gaya", "Payment failed"), text: (e && e.error && e.error.description) || T("Dobara try karo ya doosra method chuno.", "Please try again or use another method."), timeout: 9000 });
      });
      setBusy(true, T("Payment chal raha hai…", "Waiting for payment…"));
      rz.open();
    }

    async function verify(r, customer, resp) {
      setBusy(true, T("Payment confirm kar rahe hain…", "Confirming payment…"));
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
      api.clear(); api.setCoupon(""); pending = null;
      location.href = `order-success.html?ref=${encodeURIComponent(r.ref)}${ok ? "" : "&check=1"}${!ok && msg ? "&m=" + encodeURIComponent(msg) : ""}`;
    }

    api.bindCoupon(box, (msg, q) => { couponMsg = msg; if (q) { quote = q; render(); } else if (msg) render(); else { quote = null; render(); ask(); } });
    addEventListener("mmp:lang", render);
    addEventListener("mmp:cart", () => { if (!busyPay) { pending = null; ask(); } });
    render();
    ask();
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
        box.innerHTML = `<div class="okhero">${u.get("check") ? `<p class="okhero__emoji" aria-hidden="true">⏳</p><h1>${T("Payment check ho raha hai", "We're confirming your payment")}</h1><p>${esc(u.get("m") || T("Kabhi kabhi isme ek-do minute lagte hain. Agar paisa kata hai, aapka order safe hai.", "This can take a minute or two. If money was taken, your order is safe."))}</p>`
          : `<p class="okhero__emoji" aria-hidden="true">🎉</p><h1>${T("Order ho gaya!", "Order placed!")}</h1>`}
          <p class="okhero__ref mono">${T("Order number", "Order number")} <b>${esc(ref)}</b></p>
          <div class="cempty__actions"><a href="track.html?ref=${encodeURIComponent(ref)}" class="btn btn--accent">🔍 ${T("Order track karo", "Track order")}</a><a href="${waLink(waFormat("Order " + ref, [["Reference", ref]], "Hi! I just placed an order on the website."))}" class="btn btn--ghost" target="_blank" rel="noopener">💬 WhatsApp</a></div></div>`;
        return;
      }
      const s = r.shop, a = s.amounts || {}, first = r.firstName || "";
      const paid = s.payment === "paid";
      const confetti = Array.from({ length: 22 }, (_, i) => `<i style="--x:${(i * 47 + 3) % 100}%;--d:${(i % 7) * .14}s;--c:${["var(--accent)", "#1FBF8F", "#ffd84d", "#5b8cff", "var(--ink)"][i % 5]};--r:${(i * 61) % 360}deg"></i>`).join("");
      box.innerHTML = `${steps(4)}
      <div class="okhero">
        ${paid ? `<div class="okconfetti" aria-hidden="true">${confetti}</div>` : ""}
        <div class="okhero__tick" aria-hidden="true"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg></div>
        <p class="okhero__yay hand">${paid ? `Yay${first ? ", " + esc(first) : ""}! 🎉` : "⏳"}</p>
        <h1 class="okhero__title">${paid ? T(`Aapka order <span class="squiggle">ho gaya</span>.`, `Your order is <span class="squiggle">placed</span>.`) : T(`Order mil gaya, <span class="squiggle">payment</span> check ho raha hai`, `Order received, <span class="squiggle">confirming</span> payment`)}</h1>
        <p class="okhero__ref"><span class="mono">${T("Order number", "Order number")}</span><b class="mono">${esc(r.ref)}</b></p>
        <p class="okhero__sub">${s.paid ? `${T("Paid", "Paid")} <b>${inr(s.paid)}</b>${s.method ? ` · ${esc(s.method.toUpperCase())}` : ""}` : ""}${s.due ? ` · ${T("Dispatch se pehle", "Before dispatch")} <b>${inr(s.due)}</b>` : ""}${r.expected ? ` · ${T("Pahunchega", "Expected by")} <b>${esc(r.expected)}</b>` : ""}</p>
      </div>
      <div class="cpage okpage">
        <div class="okpage__main">
        <div class="cpage__list">
          <h2 class="okpage__h">${T("Aapka order", "Your order")}</h2>
          <ul class="coitems">${(s.items || []).map(itemRow).join("")}</ul>
          <p class="oksign hand">${T("Do makers ko support karne ke liye thank you 🧡", "Thanks for backing two makers 🧡")}</p>
        </div>
        <div class="oknext">
          <h2 class="oknext__h">${T("Ab aage kya?", "What happens next")}<span class="cocard__hint hand" aria-hidden="true">${T("har step pe WhatsApp update 📲", "WhatsApp updates at every step 📲")}</span></h2>
          <ol class="oknotes">
            <li class="oknote is-now" style="--n:#fff1a8;--tilt:-2deg"><i class="oknote__here hand" aria-hidden="true">${T("aap yahan ho!", "you're here!")}</i><span aria-hidden="true">✅</span><b class="hand">${T("Confirm", "Confirmed")}</b>${T("Payment mil gaya, order print queue mein.", "Payment received, your order joins the print queue.")}</li>
            <li class="oknote" style="--n:#ffd9c7;--tilt:1.5deg"><span aria-hidden="true">🖨️</span><b class="hand">${T("Print", "Printing")}</b>${T("Fresh print aur hand finish. Hum WhatsApp pe photo bhejenge.", "Printed fresh and hand-finished. We send you photos on WhatsApp.")}</li>
            <li class="oknote" style="--n:#d7f3e6;--tilt:-1deg"><span aria-hidden="true">🚚</span><b class="hand">${T("Dispatch", "Shipped")}</b>${T("Courier tracking number Track order pe dikhega.", "The courier tracking number shows on Track order.")}</li>
            <li class="oknote" style="--n:#e3e9ff;--tilt:2deg"><span aria-hidden="true">🎉</span><b class="hand">${T("Delivery", "Delivered")}</b>${T("~10 din mein aapke ghar. Unboxing video bana lena!", "At your door in about 10 days. Record a quick unboxing video!")}</li>
          </ol>
        </div>
        </div>
        <aside class="csum">
          <div class="receipt">
          <p class="receipt__kicker mono"><span aria-hidden="true">🧾</span> ${T("Payment receipt", "Payment receipt")}</p>
          <h2 class="csum__title">${T("Payment", "Payment")}</h2>
          <div class="cbreak">
            <p class="csum__row"><span>${T("Subtotal", "Subtotal")}</span><span>${inr(a.subtotal || 0)}</span></p>
            ${a.coupon ? `<p class="csum__row csum__row--save"><span>${T("Coupon", "Coupon")} <b class="mono">${esc(a.coupon.code)}</b></span><span>−${inr(a.coupon.off)}</span></p>` : ""}
            <p class="csum__row"><span>${T("Shipping", "Shipping")}</span><span>${a.shipping ? inr(a.shipping) : T("Free", "Free")}</span></p>
            ${a.packaging ? `<p class="csum__row"><span>${T("Packaging", "Packaging")}</span><span>${inr(a.packaging)}</span></p>` : ""}
            <p class="csum__row csum__row--total"><span>${T("Total", "Total")}</span><b>${inr(a.total || 0)}</b></p>
            <p class="csum__row csum__row--save"><span>${T("Paid", "Paid")}</span><span>${inr(s.paid)}</span></p>
            ${s.due ? `<p class="csum__row"><span><b>${T("Dispatch se pehle", "Due before dispatch")}</b></span><b>${inr(s.due)}</b></p>` : ""}
          </div>
          ${s.address ? `<div class="okaddr"><h3>${T("Delivery address", "Delivering to")}</h3><p>${esc(s.address).replace(/\n/g, "<br>")}</p></div>` : ""}
          </div>
          <a href="track.html?ref=${encodeURIComponent(r.ref)}" class="btn btn--accent btn--block">🔍 ${T("Order track karo", "Track order")}</a>
          <a href="shop.html" class="btn btn--ghost btn--block">${T("Aur shopping karo", "Continue shopping")}</a>
          <p class="csum__secure">${T("Confirmation email bhi aa gaya hoga. Sawaal? WhatsApp", "A confirmation email is on its way. Questions? WhatsApp")} <a href="${waLink(waFormat("Order " + r.ref, [["Reference", r.ref]], "Hi! I have a question about my order."))}" target="_blank" rel="noopener">${CONFIG.phoneText}</a></p>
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
