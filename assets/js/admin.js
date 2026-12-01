/* GThrift — admin panel */
(async function () {
  const $ = (id) => document.getElementById(id);
  const esc = GT.esc;
  const gate = $("gate");

  if (!GT.dbEnabled) {
    gate.innerHTML = `<h1>Database not configured</h1><p class="muted">Add your Supabase keys in <code>assets/js/config.js</code>.</p>`;
    return;
  }
  const sb = await GT.db();
  const session = await GT.session();
  if (!session) return location.replace("login.html?next=admin.html");
  const me = await GT.profile();
  if (!me || me.role !== "admin") {
    gate.innerHTML = `<h1>Admins only</h1><p class="muted">Your account doesn't have admin access. See the README for how to make an account an admin.</p><a class="btn btn-primary" href="dashboard.html">Go to seller dashboard</a>`;
    return;
  }

  /* ---------- helpers ---------- */
  const LABEL = {
    pending: "Pending", approved: "Live", rejected: "Rejected", reserved: "Reserved", sold: "Sold", removed: "Withdrawn",
    awaiting_payment: "Awaiting payment", paid: "Paid", delivered: "Delivered", completed: "Completed", cancelled: "Cancelled",
    refunded: "Refunded", new: "New", contacted: "Contacted", ordered: "Ordered", closed: "Closed"
  };
  const pill = (s) => `<span class="pill ${esc(s)}">${esc(LABEL[s] || s)}</span>`;
  const date = (s) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
  const empty = (cols, msg) => `<tr><td colspan="${cols}" class="empty-row">${msg}</td></tr>`;
  const ordCode = (id) => "ORD-" + String(id).padStart(4, "0");
  // Pakistani numbers: 03001234567 → 923001234567
  const waNum = (p) => {
    let d = String(p || "").replace(/\D/g, "");
    if (d.startsWith("0")) d = "92" + d.slice(1);
    return d;
  };
  const wa = (p, text) => (p ? `<a href="https://wa.me/${waNum(p)}${text ? "?text=" + encodeURIComponent(text) : ""}" target="_blank" rel="noopener">${esc(p)}</a>` : `<span class="muted">—</span>`);
  // Only render http(s) links from user input
  const safeLinks = (s) =>
    String(s || "")
      .split(/\s+/)
      .filter(Boolean)
      .map((t) => (/^https?:\/\/\S+$/i.test(t) ? `<a href="${esc(t)}" target="_blank" rel="noopener noreferrer">${esc(t.length > 50 ? t.slice(0, 50) + "…" : t)}</a>` : esc(t)))
      .join(" ");
  const select = (attr, id, current, options) =>
    `<select ${attr}="${id}">${options.map((o) => `<option value="${o}" ${o === current ? "selected" : ""}>${LABEL[o] || o}</option>`).join("")}</select>`;

  let listings = [], enquiries = [], orders = [], profiles = [];

  /* ---------- load ---------- */
  async function load() {
    const [l, e, o, p] = await Promise.all([
      sb.from("listings").select("*, profiles(full_name, whatsapp)").order("created_at", { ascending: false }),
      sb.from("enquiries").select("*, listings(title, price, status, seller_id)").order("created_at", { ascending: false }),
      sb.from("orders").select("*, listings(title), profiles(full_name, whatsapp)").order("created_at", { ascending: false }),
      sb.from("profiles").select("*").order("created_at", { ascending: false })
    ]);
    [l, e, o, p].forEach((r) => r.error && console.error(r.error));
    listings = l.data || [];
    enquiries = e.data || [];
    orders = o.data || [];
    profiles = p.data || [];
    render();
  }

  function render() {
    const done = orders.filter((o) => o.status === "completed");
    $("k-sellers").textContent = profiles.filter((p) => p.role !== "admin").length;
    $("k-live").textContent = listings.filter((l) => l.status === "approved").length;
    $("k-completed").textContent = done.length;
    $("k-revenue").textContent = GT.pkr(done.reduce((s, o) => s + o.commission, 0));
    $("k-gmv").textContent = GT.pkr(done.reduce((s, o) => s + o.price, 0));
    $("k-buyers").textContent = new Set(done.map((o) => waNum(o.buyer_whatsapp) || o.buyer_name.toLowerCase())).size;
    $("k-new").textContent = enquiries.filter((e) => e.status === "new").length;

    // Review queue
    const pending = listings.filter((l) => l.status === "pending");
    $("c-review").textContent = pending.length;
    $("review").innerHTML = pending.length
      ? pending
          .map(
            (l) => `<div class="card pad" style="margin-bottom:1rem">
              <div class="review-grid">
                <div class="thumb card" style="aspect-ratio:16/10">${GT.thumb({ image: l.image_url, game: l.game, title: l.title })}</div>
                <div>
                  <div class="meta">${esc(GT.code(l.id))} · ${esc(l.game)} · ${esc(l.type)} · ${esc(l.platform)}</div>
                  <h3 style="margin:.3rem 0">${esc(l.title)} — <span class="price">${GT.pkr(l.price)}</span></h3>
                  <p class="muted small" style="white-space:pre-line;margin:.5rem 0">${esc(l.description)}</p>
                  ${l.features?.length ? `<p class="small" style="margin:.25rem 0">${l.features.map(esc).join(" · ")}</p>` : ""}
                  <dl class="kv small" style="margin:.75rem 0">
                    <dt>Seller</dt><dd>${esc(l.profiles?.full_name)} · ${wa(l.profiles?.whatsapp, `Hi, this is GThrift about your listing "${l.title}"`)}</dd>
                    <dt>Delivery</dt><dd>${esc(l.delivery) || "—"}</dd>
                    <dt>Proof links</dt><dd>${safeLinks(l.screenshots) || '<span class="muted">none, ask the seller</span>'}</dd>
                    <dt>Submitted</dt><dd>${date(l.updated_at)}</dd>
                  </dl>
                  <div class="field"><input placeholder="Note to seller (required when rejecting)" data-note="${l.id}" maxlength="500"></div>
                  <div class="actions" style="display:flex;gap:.5rem;margin-top:.75rem">
                    <button class="btn btn-primary btn-sm" data-approve="${l.id}">Approve &amp; publish</button>
                    <button class="btn btn-danger btn-sm" data-reject="${l.id}">Reject</button>
                  </div>
                </div>
              </div>
            </div>`
          )
          .join("")
      : `<div class="card empty">Nothing to review 🎉</div>`;

    // Enquiries
    $("c-enquiries").textContent = enquiries.filter((e) => e.status === "new").length;
    $("t-enquiries").innerHTML = enquiries.length
      ? enquiries
          .map(
            (e) => `<tr>
              <td class="muted">${date(e.created_at)}</td>
              <td>${e.listing_id ? `<a href="listing.html?id=${e.listing_id}" target="_blank">${esc(e.listings?.title || GT.code(e.listing_id))}</a><div class="muted">${esc(GT.code(e.listing_id))} · ${GT.pkr(e.listings?.price)}</div>` : '<span class="muted">deleted</span>'}</td>
              <td>${esc(e.buyer_name)}<div>${wa(e.buyer_whatsapp, `Hi ${e.buyer_name}, this is GThrift about your enquiry on ${e.listings?.title || "our listing"}.`)}</div><div class="muted">${esc(e.intent)}</div></td>
              <td style="max-width:280px">${esc(e.message) || '<span class="muted">—</span>'}</td>
              <td>${select("data-enq-status", e.id, e.status, ["new", "contacted", "ordered", "closed"])}</td>
              <td>${e.listing_id && e.listings?.status === "approved" && e.status !== "ordered" ? `<button class="btn btn-primary btn-xs" data-make-order="${e.id}">Create order</button>` : ""}</td>
            </tr>`
          )
          .join("")
      : empty(6, "No enquiries yet.");

    // Orders
    $("c-orders").textContent = orders.filter((o) => !["completed", "cancelled", "refunded"].includes(o.status)).length;
    $("t-orders").innerHTML = orders.length
      ? orders
          .map(
            (o) => `<tr>
              <td><strong>${ordCode(o.id)}</strong><div class="muted">${date(o.created_at)}</div></td>
              <td>${esc(o.listings?.title)}<div class="muted">${esc(GT.code(o.listing_id))}</div></td>
              <td>${esc(o.profiles?.full_name)}<div>${wa(o.profiles?.whatsapp, `Hi, GThrift here about order ${ordCode(o.id)}.`)}</div></td>
              <td>${esc(o.buyer_name)}<div>${wa(o.buyer_whatsapp, `Hi ${o.buyer_name}, GThrift here about order ${ordCode(o.id)}.`)}</div></td>
              <td>${GT.pkr(o.price)}</td>
              <td style="color:var(--green)">${GT.pkr(o.commission)}</td>
              <td>${GT.pkr(o.seller_payout)}</td>
              <td>${select("data-order-status", o.id, o.status, ["awaiting_payment", "paid", "delivered", "completed", "cancelled", "refunded"])}</td>
              <td><input value="${esc(o.payment_ref)}" data-order-ref="${o.id}" placeholder="TID / ref" style="min-width:130px;padding:.4rem .6rem;font-size:.88rem"></td>
            </tr>`
          )
          .join("")
      : empty(9, "No orders yet. Create one from an enquiry.");

    // All listings
    $("c-listings").textContent = listings.length;
    $("t-listings").innerHTML = listings.length
      ? listings
          .map(
            (l) => `<tr>
              <td><div class="row-title"><div class="mini-thumb">${GT.thumb({ image: l.image_url, game: l.game })}</div>
                <div><strong>${esc(l.title)}</strong><div class="muted">${esc(GT.code(l.id))} · ${esc(l.game)}</div></div></div></td>
              <td>${esc(l.profiles?.full_name)}</td>
              <td>${GT.pkr(l.price)}</td>
              <td>${["reserved", "sold"].includes(l.status) ? pill(l.status) : select("data-listing-status", l.id, l.status, ["pending", "approved", "rejected", "removed"])}</td>
              <td class="muted">${date(l.created_at)}</td>
            </tr>`
          )
          .join("")
      : empty(5, "No listings yet.");

    // Sellers
    $("c-sellers").textContent = profiles.length;
    $("t-sellers").innerHTML = profiles.length
      ? profiles
          .map((p) => {
            const n = listings.filter((l) => l.seller_id === p.id).length;
            const s = done.filter((o) => o.seller_id === p.id).length;
            return `<tr><td>${esc(p.full_name) || '<span class="muted">—</span>'}</td><td>${wa(p.whatsapp)}</td><td>${esc(p.city)}</td><td>${n}</td><td>${s}</td><td class="muted">${date(p.created_at)}</td><td>${p.role === "admin" ? "<strong>admin</strong>" : "seller"}</td></tr>`;
          })
          .join("")
      : empty(7, "No sellers yet.");
  }

  await load();
  gate.hidden = true;
  $("app").hidden = false;

  /* ---------- tabs ---------- */
  document.querySelectorAll(".tabs button").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("active", x === b));
      document.querySelectorAll(".tab-panel").forEach((p) => (p.hidden = p.id !== "tab-" + b.dataset.tab));
    })
  );
  $("reload").addEventListener("click", load);
  $("signout").addEventListener("click", async () => {
    await sb.auth.signOut();
    location.replace("index.html");
  });

  /* ---------- actions ---------- */
  const run = async (promise) => {
    const { error } = await promise;
    if (error) alert(error.message);
    await load();
  };

  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-approve],[data-reject],[data-make-order]");
    if (!t) return;
    if (t.dataset.approve) {
      const note = document.querySelector(`[data-note="${t.dataset.approve}"]`).value.trim();
      run(sb.from("listings").update({ status: "approved", review_note: note }).eq("id", t.dataset.approve));
    }
    if (t.dataset.reject) {
      const input = document.querySelector(`[data-note="${t.dataset.reject}"]`);
      if (!input.value.trim()) {
        input.focus();
        input.placeholder = "Please tell the seller what to fix";
        return;
      }
      run(sb.from("listings").update({ status: "rejected", review_note: input.value.trim() }).eq("id", t.dataset.reject));
    }
    if (t.dataset.makeOrder) openOrder(enquiries.find((x) => String(x.id) === t.dataset.makeOrder));
  });

  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.enqStatus) run(sb.from("enquiries").update({ status: t.value }).eq("id", t.dataset.enqStatus));
    if (t.dataset.listingStatus) run(sb.from("listings").update({ status: t.value }).eq("id", t.dataset.listingStatus));
    if (t.dataset.orderStatus) {
      if (["cancelled", "refunded"].includes(t.value) && !confirm(`Mark this order as ${t.value}? The listing goes back on sale.`)) return load();
      run(sb.from("orders").update({ status: t.value }).eq("id", t.dataset.orderStatus));
    }
    if (t.dataset.orderRef) run(sb.from("orders").update({ payment_ref: t.value.trim() }).eq("id", t.dataset.orderRef));
  });

  /* ---------- create order ---------- */
  const dlg = $("order-dlg");
  const oform = $("order-form");
  let current = null;
  dlg.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => dlg.close()));
  const feeHint = () => {
    const p = Number($("od-price").value) || 0;
    const fee = Math.round(p * GT.rate);
    $("od-fee").textContent = `GThrift fee ${GT.pkr(fee)} · seller receives ${GT.pkr(p - fee)}`;
  };
  $("od-price").addEventListener("input", feeHint);

  function openOrder(enq) {
    current = enq;
    oform.reset();
    GT.setStatus(oform, "", true);
    $("od-summary").innerHTML = `Listing <strong>${esc(GT.code(enq.listing_id))}</strong>: ${esc(enq.listings?.title)}. Creating the order reserves the listing so nobody else can buy it.`;
    $("od-buyer").value = enq.buyer_name;
    $("od-phone").value = enq.buyer_whatsapp;
    $("od-price").value = enq.listings?.price || "";
    feeHint();
    dlg.showModal();
  }

  oform.addEventListener("submit", async (e) => {
    e.preventDefault();
    const { error } = await sb.from("orders").insert({
      listing_id: current.listing_id,
      enquiry_id: current.id,
      seller_id: current.listings.seller_id,
      buyer_name: $("od-buyer").value.trim(),
      buyer_whatsapp: $("od-phone").value.trim(),
      price: Math.round(Number($("od-price").value)),
      commission_rate: GT.rate,
      payment_ref: $("od-ref").value.trim(),
      notes: $("od-notes").value.trim()
    });
    if (error) return GT.setStatus(oform, error.message, false);
    dlg.close();
    await load();
    document.querySelector('[data-tab="orders"]').click();
  });

  /* ---------- CSV export (for the traction report) ---------- */
  $("export").addEventListener("click", () => {
    const head = ["order", "created", "completed", "listing", "title", "seller", "buyer", "price_pkr", "commission_pkr", "seller_payout_pkr", "status", "payment_ref"];
    const rows = orders.map((o) => [
      ordCode(o.id), o.created_at, o.completed_at || "", GT.code(o.listing_id), o.listings?.title || "", o.profiles?.full_name || "",
      o.buyer_name, o.price, o.commission, o.seller_payout, o.status, o.payment_ref
    ]);
    const csv = [head, ...rows].map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `gthrift-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  });
})();
