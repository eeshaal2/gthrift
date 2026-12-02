/* GThrift — shared site script: header, footer, helpers, forms, fee calculator */
(function () {
  const C = window.GTHRIFT_CONFIG || {};
  const RATE = typeof C.commissionRate === "number" ? C.commissionRate : 0.08;
  const PCT = Math.round(RATE * 1000) / 10 + "%";

  /* ---------- icon set (use: <svg class="ico"><use href="#i-tag"/></svg>) ---------- */
  const ICONS = {
    tag: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.7 9a1 1 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.7a1.2 1.2 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    percent: '<line x1="19" x2="5" y1="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    star: '<path d="M11.5 2.3a.5.5 0 0 1 1 0l2.3 4.7a2 2 0 0 0 1.5 1.1l5.2.8a.5.5 0 0 1 .3.9l-3.8 3.7a2 2 0 0 0-.6 1.8l.9 5.2a.5.5 0 0 1-.8.6l-4.6-2.5a2 2 0 0 0-1.9 0L5.4 21.1a.5.5 0 0 1-.8-.6l.9-5.2a2 2 0 0 0-.6-1.8L1.2 9.8a.5.5 0 0 1 .3-.9l5.2-.8A2 2 0 0 0 8.2 7z"/>',
    wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    gamepad: '<line x1="6" x2="10" y1="12" y2="12"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="15" x2="15.01" y1="13" y2="13"/><line x1="18" x2="18.01" y1="11" y2="11"/><rect width="20" height="12" x="2" y="6" rx="2"/>',
    zap: '<path d="M4 14a1 1 0 0 1-.8-1.6l9.9-10.2a.5.5 0 0 1 .9.5l-1.9 6A1 1 0 0 0 13 10h7a1 1 0 0 1 .8 1.6l-9.9 10.2a.5.5 0 0 1-.9-.5l1.9-6A1 1 0 0 0 11 14z"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9"/><path d="M16 3.1a4 4 0 0 1 0 7.8"/>',
    mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    box: '<path d="M11 21.7a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7z"/><path d="M12 22V12"/><path d="m3.3 7 8.7 5 8.7-5"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'
  };
  document.body.insertAdjacentHTML(
    "afterbegin",
    `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${Object.entries(ICONS)
      .map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 24 24">${v}</symbol>`)
      .join("")}</svg>`
  );

  /* ---------- helpers ---------- */
  const GT = (window.GT = {});
  GT.icon = (name, cls = "") => `<svg class="ico ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  GT.rate = RATE;
  GT.pct = PCT;
  GT.pkr = (n) => "Rs. " + Math.round(Number(n) || 0).toLocaleString("en-PK");
  GT.esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  GT.waLink = (text) =>
    "https://wa.me/" + String(C.whatsappNumber || "").replace(/\D/g, "") + "?text=" + encodeURIComponent(text);
  GT.initials = (s) =>
    String(s || "?")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase();

  // Deterministic hue per game so thumbnails look consistent
  GT.hue = (s) => {
    let h = 0;
    for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return h;
  };

  GT.thumb = (l) => {
    if (l.image) return `<img src="${GT.esc(l.image)}" alt="${GT.esc(l.title)}" loading="lazy">`;
    const h = GT.hue(l.game);
    return `<div class="thumb-ph" style="--h:${h}"><span>${GT.esc(GT.initials(l.game))}</span><small>${GT.esc(l.game)}</small></div>`;
  };

  GT.statusBadge = (st) =>
    st === "sold"
      ? `<span class="badge badge-sold">Sold</span>`
      : st === "reserved"
      ? `<span class="badge badge-reserved">Reserved</span>`
      : `<span class="badge badge-ok">Available</span>`;

  GT.card = (l) => `
    <a class="card listing-card" href="listing.html?id=${encodeURIComponent(l.id)}">
      <div class="thumb">${GT.thumb(l)}
        <div class="thumb-badges">${l.sample ? `<span class="badge badge-sample">Sample</span>` : ""}${GT.statusBadge(l.status)}</div>
      </div>
      <div class="card-body">
        <div class="meta"><span>${GT.esc(l.game)}</span><span class="dot">•</span><span>${GT.esc(l.type)}</span></div>
        <h3>${GT.esc(l.title)}</h3>
        <div class="card-foot">
          <strong class="price">${GT.pkr(l.price)}</strong>
          <span class="muted small">${GT.esc(l.platform)}</span>
        </div>
      </div>
    </a>`;

  /* ---------- header / footer ---------- */
  const page = (location.pathname.split("/").pop() || "index.html").replace(".html", "") || "index";
  const nav = [
    ["listings", "Browse"],
    ["sell", "Sell"],
    ["how-it-works", "How it works"],
    ["pricing", "Fees"],
    ["rules", "Rules"],
    ["contact", "Contact"]
  ];
  const logo = `<img src="assets/img/logo.svg" alt="" width="34" height="34"><span>G<b>Thrift</b></span>`;

  const hasDb = !!(C.supabaseUrl && C.supabaseAnonKey);
  const header = document.getElementById("site-header");
  if (header) {
    header.innerHTML = `
      <div class="container nav">
        <a class="brand" href="index.html" aria-label="GThrift home">${logo}</a>
        <button class="nav-toggle" aria-label="Open menu" aria-expanded="false"><span></span><span></span><span></span></button>
        <nav class="nav-links">
          ${nav
            .map(([href, label]) => `<a href="${href}.html" class="${page === href || (page === "listing" && href === "listings") ? "active" : ""}">${label}</a>`)
            .join("")}
          ${hasDb ? `<a href="login.html" data-account-link class="${["login", "dashboard", "admin"].includes(page) ? "active" : ""}">Sign in</a>` : ""}
          <a class="btn btn-primary btn-sm" href="sell.html">List an item</a>
        </nav>
      </div>`;
    const t = header.querySelector(".nav-toggle");
    t.addEventListener("click", () => {
      const open = header.classList.toggle("open");
      t.setAttribute("aria-expanded", open);
    });
  }

  const footer = document.getElementById("site-footer");
  if (footer) {
    const s = C.social || {};
    const socials = Object.entries(s)
      .filter(([, url]) => url)
      .map(([k, url]) => `<a href="${GT.esc(url)}" target="_blank" rel="noopener">${k[0].toUpperCase() + k.slice(1)}</a>`)
      .join("");
    footer.innerHTML = `
      <div class="container footer-grid">
        <div>
          <a class="brand" href="index.html">${logo}</a>
          <p class="muted">${GT.esc(C.tagline || "")}.</p>
        </div>
        <div>
          <h4>Marketplace</h4>
          <a href="listings.html">Browse listings</a>
          <a href="sell.html">Sell an item</a>
          ${hasDb ? `<a href="login.html" data-account-link>Sign in / My account</a>` : ""}
          <a href="how-it-works.html">How it works</a>
          <a href="pricing.html">Fees</a>
        </div>
        <div>
          <h4>Support</h4>
          <a href="rules.html">Rules &amp; policies</a>
          <a href="rules.html#complaints">Complaints &amp; refunds</a>
          <a href="contact.html">Contact us</a>
        </div>
        <div>
          <h4>Get in touch</h4>
          <a href="${GT.waLink("Hi GThrift!")}" target="_blank" rel="noopener">Chat on WhatsApp</a>
          ${C.email ? `<a href="mailto:${GT.esc(C.email)}">${GT.esc(C.email)}</a>` : ""}
          ${socials}
        </div>
      </div>
      <div class="container footer-bottom">
        <span>© ${new Date().getFullYear()} GThrift. All prices in Pakistani Rupees.</span>
        <span>We only list items that can be traded under the publisher's rules.</span>
      </div>`;
  }

  /* ---------- fee calculators ---------- */
  document.querySelectorAll("[data-fee-calc]").forEach((box) => {
    const input = box.querySelector("input");
    const out = (k) => box.querySelector(`[data-out="${k}"]`);
    const render = () => {
      const p = Math.max(0, Number(input.value) || 0);
      const fee = Math.round(p * RATE);
      out("price").textContent = GT.pkr(p);
      out("fee").textContent = GT.pkr(fee);
      out("net").textContent = GT.pkr(p - fee);
    };
    input.addEventListener("input", render);
    render();
  });
  document.querySelectorAll("[data-pct]").forEach((el) => (el.textContent = PCT));

  /* ---------- forms ---------- */
  // Any <form data-gt-form="Subject"> is sent by email (Web3Forms) when a key is configured,
  // otherwise it opens WhatsApp with the message pre-filled.
  GT.formToText = (subject, data) =>
    `*${subject}*\n` +
    Object.entries(data)
      .filter(([k, v]) => v && !["botcheck", "access_key", "subject", "from_name"].includes(k))
      .map(([k, v]) => `${k}: ${v}`)
      .join("\n");

  // Shows a message under a form
  GT.setStatus = (form, msg, ok) => {
    const status = form.querySelector(".form-status");
    if (!status) return;
    status.textContent = msg;
    status.className = "form-status " + (ok ? "ok" : "err");
  };

  // Sends a plain message to the team (email if Web3Forms is set up, else WhatsApp)
  GT.notifyTeam = async (subject, data) => {
    if (!C.web3formsKey) return false;
    try {
      const res = await fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ access_key: C.web3formsKey, subject: `GThrift: ${subject}`, from_name: "GThrift website", ...data })
      });
      return (await res.json()).success;
    } catch (e) {
      return false;
    }
  };

  GT.wireForms = (root) => root.querySelectorAll("form[data-gt-form]:not([data-wired])").forEach((form) => {
    form.dataset.wired = "1";
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const fd = new FormData(form);
      if (fd.get("botcheck")) return; // honeypot
      const subject = form.dataset.gtForm;
      const data = Object.fromEntries(fd.entries());
      const btn = form.querySelector('[type="submit"]');
      const setStatus = (msg, ok) => GT.setStatus(form, msg, ok);

      // A page can take over submission (e.g. save to the database) by setting form.gtHandler
      if (form.gtHandler) {
        btn.disabled = true;
        try {
          await form.gtHandler(data, setStatus);
        } finally {
          btn.disabled = false;
        }
        return;
      }

      if (!C.web3formsKey) {
        window.open(GT.waLink(GT.formToText(subject, data)), "_blank", "noopener");
        setStatus("WhatsApp opened with your message. Press send there and we'll reply soon.", true);
        return;
      }

      btn.disabled = true;
      const old = btn.textContent;
      btn.textContent = "Sending…";
      try {
        const res = await fetch("https://api.web3forms.com/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ access_key: C.web3formsKey, subject: `GThrift: ${subject}`, from_name: "GThrift website", ...data })
        });
        const json = await res.json();
        if (!json.success) throw new Error(json.message || "Failed");
        form.reset();
        form.dispatchEvent(new Event("gt-reset"));
        setStatus(form.dataset.success || "Thanks! We received your message and will contact you soon.", true);
      } catch (err) {
        setStatus("Couldn't send right now. Please try again, or message us on WhatsApp.", false);
      } finally {
        btn.disabled = false;
        btn.textContent = old;
      }
    });
  });
  GT.wireForms(document);
})();
