/* GThrift — shared site script: header, footer, helpers, forms, fee calculator */
(function () {
  const C = window.GTHRIFT_CONFIG || {};
  const RATE = typeof C.commissionRate === "number" ? C.commissionRate : 0.08;
  const PCT = Math.round(RATE * 1000) / 10 + "%";

  /* ---------- helpers ---------- */
  const GT = (window.GT = {});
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
          ${hasDb ? `<a href="login.html" data-account-link class="${["login", "dashboard", "admin"].includes(page) ? "active" : ""}">Seller login</a>` : ""}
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
          <p class="muted">${GT.esc(C.tagline || "")}. Buy and sell eligible gaming items in PKR, with clear fees and local support.</p>
        </div>
        <div>
          <h4>Marketplace</h4>
          <a href="listings.html">Browse listings</a>
          <a href="sell.html">Sell an item</a>
          ${hasDb ? `<a href="login.html" data-account-link>Seller login</a>` : ""}
          <a href="how-it-works.html">How it works</a>
          <a href="pricing.html">Fees</a>
        </div>
        <div>
          <h4>Support</h4>
          <a href="rules.html">Rules &amp; policies</a>
          <a href="rules.html#complaints">Complaints &amp; refunds</a>
          <a href="contact.html">Contact us</a>
          <a href="${GT.waLink("Hi GThrift, I need help with")}" target="_blank" rel="noopener">WhatsApp</a>
        </div>
        <div>
          <h4>Get in touch</h4>
          <a href="${GT.waLink("Hi GThrift!")}" target="_blank" rel="noopener">WhatsApp: +${GT.esc(C.whatsappNumber)}</a>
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
