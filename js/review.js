/* =========================================================
   review.html?o=Q-2412-ABC&k=…  One link per order (sent on WhatsApp, by email and from Track order).
   The customer taps a face for each thing they bought, picks a few words, adds a photo if they like,
   and sends it once. Every product gets its own verified review; we approve them in the app.
   Then, for everyone, an optional "also post it on Google" that copies their words first.
   ========================================================= */
(function () {
  const box = document.getElementById("orderReview");
  if (!box) return;
  const sp = new URLSearchParams(location.search);
  const o = String(sp.get("o") || "").toUpperCase(), k = String(sp.get("k") || ""), pre = Number(sp.get("rate")) || 0;
  const post = (body) => fetch(CONFIG.forms.endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) }).then((x) => x.json());
  const MOODS = ["", "Oops!", "Hmm, okay", "Pretty good", "Nice!", "Loved it!"];
  const LABELS = ["", "Not happy", "Okay-ish", "Good", "Very good", "Loved it"];
  const GOOD = ["Great quality", "Looks just like the photos", "Well packed", "Fast delivery", "Good value", "Perfect gift", "Friendly team"];
  const BAD = ["Took too long", "Not what I expected", "Arrived damaged", "Size was off", "Colour was off", "Hard to reach you"];
  const face = (n) => (window.mmpFace ? mmpFace(n) : "★");

  function fail(msg) {
    box.removeAttribute("aria-busy");
    box.innerHTML = `<div class="orv__card orv__card--msg"><p class="orv__big" aria-hidden="true">🤔</p><h1 class="orv__h">Hmm, that didn't open</h1><p>${escHtml(msg)}</p>
      <p class="orv__actions"><a class="btn btn--accent" href="${escHtml(waLink("Review link|Hi! My review link for order " + o + " didn't open."))}" target="_blank" rel="noopener">💬 WhatsApp us</a><a class="btn btn--ghost" href="track.html${o ? "?ref=" + encodeURIComponent(o) : ""}">Track my order</a></p></div>`;
  }
  if (!o || !k) { fail("This review link isn't complete. Please open it again from our WhatsApp message."); return; }
  if (!formsOn()) { fail("Reviews aren't open right now. Please WhatsApp us instead."); return; }

  post({ form: "orderReview", o, k }).then((r) => (r && r.ok ? show(r) : fail((r && r.message) || "Please try again."))).catch(() => fail("No connection. Please check your internet and try again."));

  function show(r) {
    box.removeAttribute("aria-busy");
    const todo = r.items.filter((it) => r.done.indexOf(it.key) < 0);
    if (!todo.length) { thanks(r, { already: true }); return; }
    const many = r.items.length > 1;
    const rating = {}; todo.forEach((it) => { rating[it.key] = pre >= 1 && pre <= 5 ? pre : 0; });
    let photoId = "";
    box.innerHTML = `
      <div class="orv__head">
        <p class="orv__ref mono">Order ${escHtml(r.ref)}</p>
        <h1 class="orv__h">How did it turn out${r.firstName ? ", " + escHtml(r.firstName) : ""}?</h1>
        <p class="orv__sub">${many ? "Tap a face for each one. That's it, really." : "Tap a face. That's it, really."} <span class="hand">30 seconds ⏱️</span></p>
      </div>
      <form class="orv__card" novalidate>
        <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
        <ul class="orv__items">${r.items.map((it, i) => {
          const done = r.done.indexOf(it.key) >= 0;
          return `<li class="orv__item${done ? " is-done" : ""}" style="--tilt:${[-1.2, 1, -.6, 1.4][i % 4]}deg">
            ${it.thumb ? `<img class="orv__thumb" src="${escHtml(it.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="orv__thumb orv__thumb--none" aria-hidden="true">🧩</span>`}
            <div class="orv__what"><b>${escHtml(it.title)}</b>${it.option ? `<small>${escHtml(it.option)}</small>` : ""}</div>
            ${done ? `<p class="orv__done hand">Reviewed ✓ thank you!</p>` : `<div class="orv__rate">
              <div class="rv__pick" role="radiogroup" aria-label="Rate ${escHtml(it.title)}" data-item="${escHtml(it.key)}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" role="radio" aria-checked="false" data-star="${n}" aria-label="${LABELS[n]}">${face(n)}</button>`).join("")}</div>
              <span class="hand rv__mood" data-mood aria-live="polite"></span></div>`}
          </li>`; }).join("")}</ul>
        <div class="orv__more" data-more hidden>
          <p class="orv__q" data-chipq>What did you like? <em>Tap any</em></p>
          <div class="orv__chips" data-chips></div>
          <label class="field"><span>Anything else? <em>(optional)</em></span><textarea name="text" rows="3" maxlength="600" placeholder="The print, the packing, the delivery… in your own words"></textarea></label>
          <label class="field rv__photo"><span>📷 Add a photo <em>(optional, it makes our day)</em></span>
            <span class="filepick"><input type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/heic,.heic" data-photo><span class="filepick__hint" data-photoname>Show us your print in its new home</span></span>
          </label>
          <p class="orv__note">Shown as <b>${escHtml(r.name)}</b> with a <b>✓ Verified buyer</b> stamp. Your phone number is never shown.</p>
          <p class="rv__hint" data-hint role="status"></p>
          <button type="submit" class="btn btn--accent btn--block orv__send">Send my review</button>
        </div>
      </form>`;
    const form = $("form", box), more = $("[data-more]", form), chipsBox = $("[data-chips]", form), chipQ = $("[data-chipq]", form);
    const picked = new Set();
    let chipSet = "";
    function paint() {
      $$(".rv__pick", form).forEach((g) => {
        const v = rating[g.dataset.item] || 0;
        $$("[data-star]", g).forEach((b) => { const n = Number(b.dataset.star); b.classList.toggle("is-on", n === v); b.classList.toggle("is-dim", v > 0 && n !== v); b.setAttribute("aria-checked", String(n === v)); });
        const m = g.parentElement.querySelector("[data-mood]"); if (m) m.textContent = MOODS[v] || "";
      });
      const vals = Object.values(rating).filter(Boolean);
      more.hidden = !vals.length;
      // happy: "what did you like?"; any low face: "what went wrong?" (so we can fix it)
      const low = vals.some((v) => v <= 3), set = low ? "bad" : "good";
      if (vals.length && set !== chipSet) {
        chipSet = set; picked.clear();
        chipQ.innerHTML = low ? "What went wrong? <em>Tap any, we'll make it right</em>" : "What did you like? <em>Tap any</em>";
        chipsBox.innerHTML = (low ? BAD.concat(["Great quality", "Well packed"]) : GOOD).map((t) => `<button type="button" class="schip" aria-pressed="false">${escHtml(t)}</button>`).join("");
        $$(".schip", chipsBox).forEach((c) => c.addEventListener("click", () => {
          const t = c.textContent, on = !picked.has(t);
          on ? picked.add(t) : picked.delete(t);
          c.classList.toggle("is-on", on); c.setAttribute("aria-pressed", String(on));
        }));
      }
    }
    $$(".rv__pick [data-star]", form).forEach((b) => b.addEventListener("click", () => {
      rating[b.closest(".rv__pick").dataset.item] = Number(b.dataset.star);
      paint();
      b.classList.remove("is-pop"); void b.offsetWidth; b.classList.add("is-pop");
    }));
    paint();

    const photoIn = $("[data-photo]", form), photoName = $("[data-photoname]", form);
    photoIn.addEventListener("change", async () => {
      const f = photoIn.files[0]; photoId = "";
      if (!f) { photoName.textContent = "Show us your print in its new home"; return; }
      photoName.textContent = "Uploading " + f.name + "…";
      try {
        const small = await shrinkPhoto(f);
        const res = await post({ form: "photo", name: small === f ? f.name : f.name.replace(/\.[^.]+$/, "") + ".jpg", data: await toBase64(small), product: "review", website: honeypot(form) });
        if (res && res.ok) { photoId = res.id; photoName.textContent = "📷 " + f.name + " added ✓"; photoName.classList.add("on"); } else photoName.textContent = (res && res.message) || "The photo didn't upload.";
      } catch (e) { photoName.textContent = "The photo didn't upload. Please try again."; }
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const hint = $("[data-hint]", form), btn = $("button[type=submit]", form);
      const items = Object.keys(rating).filter((key) => rating[key]).map((key) => ({ key, rating: rating[key] }));
      if (!items.length) { setHint(hint, "Tap a face first.", true); return; }
      const text = String(new FormData(form).get("text") || "").trim(), tags = [...picked];
      setHint(hint, ""); busy(btn, true, "Sending…");
      try {
        const res = await post({ form: "orderReviewSend", o, k, items, text, tags, photo: photoId, website: honeypot(form) });
        if (res && res.ok) thanks(r, { average: res.average || avg(items), text: [text, tags.join(", ")].filter(Boolean).join("\n"), already: res.already });
        else setHint(hint, (res && res.message) || "That didn't go through. Please try again.", true);
      } catch (err) { setHint(hint, "No connection. Please try again.", true); }
      finally { busy(btn, false); }
    });
  }
  const avg = (items) => items.reduce((n, x) => n + x.rating, 0) / items.length;

  function thanks(r, x) {
    const a = x.average || 5, happy = a >= 4;
    box.removeAttribute("aria-busy");
    box.innerHTML = `<div class="orv__card orv__card--thanks">
      <p class="orv__big orv__bounce" aria-hidden="true">${x.already ? "💛" : face(a)}</p>
      <h1 class="orv__h">${x.already ? "You've already reviewed this order" : "Thank you" + (r.firstName ? ", " + escHtml(r.firstName) : "") + "! 🙏"}</h1>
      <p>${x.already ? "Thank you, it means a lot to a small studio like ours." : happy ? "That made our day. Your review shows on our website once we've read it." : "Thank you for telling us. We read every review, and we'll WhatsApp you to make it right."}</p>
      ${r.google ? `<div class="orv__google">
        <p class="hand orv__fav">One tiny favour?</p>
        <p>Post the same words on Google too. ${x.text ? "We've got them ready to paste." : ""}</p>
        <button type="button" class="btn btn--ghost orv__gbtn" data-g><svg class="gicon" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7Z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1Z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z"/></svg><span>${x.text ? "Copy &amp; open Google" : "Open Google reviews"}</span></button>
        <p class="orv__gtip" data-gtip hidden>Copied ✓ Just paste it there and tap Post.</p>
      </div>` : ""}
      <p class="orv__actions"><a class="btn btn--accent" href="shop.html">🛍️ Back to the shop</a><a class="btn btn--ghost" href="track.html?ref=${encodeURIComponent(r.ref)}">My order</a></p>
    </div>`;
    $("[data-g]", box)?.addEventListener("click", async () => {
      if (x.text) { try { await navigator.clipboard.writeText(x.text); const t = $("[data-gtip]", box); if (t) t.hidden = false; } catch (e) { /* no clipboard: they can still type it */ } }
      window.open(r.google, "_blank", "noopener");
    });
  }
})();
