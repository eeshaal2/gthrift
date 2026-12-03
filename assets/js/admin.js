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
    gate.innerHTML = `<h1>Admins only</h1><p class="muted">Your account doesn't have admin access.</p><a class="btn btn-primary" href="dashboard.html">Go to My account</a>`;
    return;
  }

  /* ---------- helpers ---------- */
  const empty = (cols, msg) => `<tr><td colspan="${cols}" class="empty-row">${msg}</td></tr>`;
  const waNum = (p) => {
    let d = String(p || "").replace(/\D/g, "");
    if (d.startsWith("0")) d = "92" + d.slice(1);
    return d;
  };
  const wa = (p, text) =>
    p ? `<a href="https://wa.me/${waNum(p)}${text ? "?text=" + encodeURIComponent(text) : ""}" target="_blank" rel="noopener">${esc(p)}</a>` : `<span class="muted">—</span>`;
  const safeLinks = (s) =>
    String(s || "").split(/\s+/).filter(Boolean)
      .map((t) => (/^https?:\/\/\S+$/i.test(t) ? `<a href="${esc(t)}" target="_blank" rel="noopener noreferrer">${esc(t.length > 50 ? t.slice(0, 50) + "…" : t)}</a>` : esc(t)))
      .join(" ");
  const select = (attr, id, current, options) =>
    `<select ${attr}="${id}">${options.map((o) => `<option value="${o}" ${o === current ? "selected" : ""}>${GT.LABEL[o] || o}</option>`).join("")}</select>`;
  const avg = (rs) => (rs.length ? (rs.reduce((s, r) => s + r.rating, 0) / rs.length).toFixed(1) : null);

  let listings = [], threads = [], messages = [], orders = [], profiles = [], reviews = [];
  let orderFilter = "current";
  const msgsOf = (tid) => messages.filter((m) => m.enquiry_id === tid);
  const threadById = (id) => threads.find((t) => t.id === Number(id));

  /* ---------- load ---------- */
  async function load() {
    const [l, t, m, o, p, r] = await Promise.all([
      sb.from("listings").select("*, profiles(full_name, whatsapp)").order("created_at", { ascending: false }),
      sb.from("enquiries").select("*, listings(id, title, price, status, seller_id, profiles(full_name, whatsapp)), profiles(full_name, whatsapp)").order("updated_at", { ascending: false }),
      sb.from("messages").select("*").order("created_at"),
      sb.from("orders").select("*, listings(title), seller:profiles!orders_seller_id_fkey(full_name, whatsapp), buyer:profiles!orders_buyer_id_fkey(full_name, whatsapp)").order("created_at", { ascending: false }),
      sb.from("profiles").select("*").order("created_at", { ascending: false }),
      sb.from("reviews").select("*, reviewer:profiles!reviews_reviewer_id_fkey(full_name), reviewee:profiles!reviews_reviewee_id_fkey(full_name)").order("created_at", { ascending: false })
    ]);
    [l, t, m, o, p, r].forEach((x) => x.error && console.error(x.error));
    listings = l.data || [];
    threads = t.data || [];
    messages = m.data || [];
    orders = o.data || [];
    profiles = p.data || [];
    reviews = r.data || [];
    render();
  }

  function render() {
    const done = orders.filter((o) => o.status === "completed");
    $("k-users").textContent = profiles.filter((p) => p.role !== "admin").length;
    $("k-live").textContent = listings.filter((l) => l.status === "approved").length;
    $("k-completed").textContent = done.length;
    $("k-revenue").textContent = GT.pkr(done.reduce((s, o) => s + o.commission, 0));
    $("k-gmv").textContent = GT.pkr(done.reduce((s, o) => s + o.price, 0));
    $("k-buyers").textContent = new Set(done.map((o) => o.buyer_id).filter(Boolean)).size;
    $("k-sellers").textContent = new Set(listings.map((x) => x.seller_id)).size;
    $("k-reviews").textContent = reviews.length;

    renderListingReview();
    renderMessageReview();
    renderThreads();
    renderOrders();
    renderAllListings();
    renderUsers();
    renderReviews();
  }

  function renderListingReview() {
    const pending = listings.filter((l) => l.status === "pending");
    $("c-review").textContent = pending.length;
    $("review").innerHTML = pending.length
      ? pending.map((l) => {
          const imgs = l.images && l.images.length ? l.images : l.image_url ? [l.image_url] : [];
          return `<div class="card pad" style="margin-bottom:1rem">
            <div class="review-grid">
              <div>
                <div class="thumb card" style="aspect-ratio:16/10">${GT.thumb({ image: imgs[0], game: l.game })}</div>
                ${imgs.length > 1 ? `<div class="gallery-thumbs">${imgs.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener" style="flex:none;width:60px;aspect-ratio:16/10;border-radius:6px;overflow:hidden"><img src="${esc(u)}" alt="" style="width:100%;height:100%;object-fit:cover"></a>`).join("")}</div>` : ""}
                <div class="muted small" style="margin-top:.4rem">${imgs.length ? `${imgs.length} image(s) · click to enlarge` : "No images"}</div>
              </div>
              <div>
                <div class="meta">${esc(GT.code(l.id))} · ${esc(l.game)} · ${esc(l.type)} · ${esc(l.platform)}</div>
                <h3 style="margin:.3rem 0">${esc(l.title)} — <span class="price">${GT.pkr(l.price)}</span></h3>
                <p class="muted small" style="white-space:pre-line;margin:.5rem 0">${esc(l.description)}</p>
                ${l.features?.length ? `<p class="small" style="margin:.25rem 0">${l.features.map(esc).join(" · ")}</p>` : ""}
                <dl class="kv small" style="margin:.75rem 0">
                  <dt>Seller</dt><dd>${esc(l.profiles?.full_name)} · ${wa(l.profiles?.whatsapp, `Hi, this is GThrift about your listing "${l.title}"`)}</dd>
                  <dt>Delivery</dt><dd>${esc(l.delivery) || "—"}</dd>
                  <dt>Proof links</dt><dd>${safeLinks(l.screenshots) || '<span class="muted">none</span>'}</dd>
                  <dt>Submitted</dt><dd>${GT.date(l.updated_at)}</dd>
                </dl>
                <div class="field"><input placeholder="Note to seller (required when rejecting)" data-note="${l.id}" maxlength="500"></div>
                <div style="display:flex;gap:.5rem;margin-top:.75rem">
                  <button class="btn btn-primary btn-sm" data-approve="${l.id}">Approve &amp; publish</button>
                  <button class="btn btn-danger btn-sm" data-reject="${l.id}">Reject</button>
                </div>
              </div>
            </div>
          </div>`;
        }).join("")
      : `<div class="card empty">No listings waiting for review 🎉</div>`;
  }

  function renderMessageReview() {
    const pending = messages.filter((m) => m.status === "pending");
    $("c-msgreview").textContent = pending.length;
    $("msgreview").innerHTML = pending.length
      ? pending.map((m) => {
          const t = threadById(m.enquiry_id) || {};
          const L = t.listings || {};
          const prev = msgsOf(m.enquiry_id).filter((x) => x.id !== m.id && x.created_at < m.created_at).slice(-3);
          return `<div class="card pad" style="margin-bottom:1rem">
            <div class="thread-meta" style="margin-bottom:.6rem">
              ${t.intent === "buy" ? GT.pill("paid", "Purchase request") : GT.pill("delivered", "Question")}
              <a href="listing.html?id=${L.id}" target="_blank">${esc(L.title || "Listing")} · ${GT.pkr(L.price)}</a>
              <span>Buyer: <strong style="color:var(--text)">${esc(t.profiles?.full_name || "—")}</strong> ${wa(t.profiles?.whatsapp)}</span>
              <span>Seller: <strong style="color:var(--text)">${esc(L.profiles?.full_name || "—")}</strong> ${wa(L.profiles?.whatsapp)}</span>
            </div>
            ${prev.length ? `<details style="margin-bottom:.6rem"><summary class="muted small" style="cursor:pointer">Earlier in this conversation (${prev.length})</summary><div class="chat" style="margin-top:.5rem">${GT.renderMessages(prev, "admin")}</div></details>` : ""}
            <div class="chat">${GT.renderMessages([m], "admin")}</div>
            <div class="field" style="margin-top:.75rem"><input placeholder="Reason shown to the buyer (required when rejecting)" data-mnote="${m.id}" maxlength="500"></div>
            <div style="display:flex;gap:.5rem;margin-top:.6rem;flex-wrap:wrap">
              <button class="btn btn-primary btn-sm" data-mapprove="${m.id}">Approve &amp; forward to seller</button>
              <button class="btn btn-danger btn-sm" data-mreject="${m.id}">Reject</button>
              <button class="btn btn-ghost btn-sm" data-open-thread="${m.enquiry_id}">Open conversation</button>
            </div>
          </div>`;
        }).join("")
      : `<div class="card empty">No messages waiting for review 🎉</div>`;
  }

  function renderThreads() {
    $("c-threads").textContent = threads.filter((t) => t.status === "open").length;
    $("t-threads").innerHTML = threads.length
      ? threads.map((t) => {
          const [label, cls] = GT.threadState(msgsOf(t.id), "admin", t);
          return `<tr class="clickable-row" data-open-thread="${t.id}">
            <td class="muted">${GT.time(t.updated_at)}</td>
            <td>${esc(t.listings?.title || "—")}<div class="muted">${esc(GT.code(t.listing_id))} · ${GT.pkr(t.listings?.price)}</div></td>
            <td>${esc(t.profiles?.full_name || "—")}</td>
            <td>${esc(t.listings?.profiles?.full_name || "—")}</td>
            <td>${t.intent === "buy" ? "Purchase request" : "Question"}</td>
            <td>${GT.pill(cls, label)}</td>
          </tr>`;
        }).join("")
      : empty(6, "No conversations yet.");
  }

  function renderOrders() {
    const currentOrders = orders.filter((o) => o.status !== "completed");
    const doneOrders = orders.filter((o) => o.status === "completed");
    $("c-orders").textContent = currentOrders.length;
    $("c-current-orders").textContent = currentOrders.length;
    $("c-done-orders").textContent = doneOrders.length;
    const shown = orderFilter === "completed" ? doneOrders : currentOrders;
    $("t-orders").innerHTML = shown.length
      ? shown.map((o) => `<tr>
          <td><strong>${GT.ordCode(o.id)}</strong><div class="muted">${GT.date(o.created_at)}</div></td>
          <td>${esc(o.listings?.title)}<div class="muted">${esc(GT.code(o.listing_id))}</div></td>
          <td>${esc(o.seller?.full_name)}<div>${wa(o.seller?.whatsapp, `Hi, GThrift here about order ${GT.ordCode(o.id)}.`)}</div></td>
          <td>${esc(o.buyer?.full_name || o.buyer_name)}<div>${wa(o.buyer?.whatsapp || o.buyer_whatsapp, `Hi, GThrift here about order ${GT.ordCode(o.id)}.`)}</div></td>
          <td>${GT.pkr(o.price)}</td>
          <td style="color:var(--green)">${GT.pkr(o.commission)}</td>
          <td>${GT.pkr(o.seller_payout)}</td>
          <td>${GT.pill(o.status, GT.orderLabel(o.status, "admin"))}
            ${o.status === "completed" ? "" : select("data-order-status", o.id, o.status, nextOrderStatuses(o.status))}</td>
          <td><input value="${esc(o.payment_ref)}" data-order-ref="${o.id}" placeholder="TID / ref" style="min-width:130px;padding:.4rem .6rem;font-size:.88rem"></td>
          <td><div class="actions">
            <button class="btn btn-ghost btn-xs" data-order-chat="${o.id}" data-audience="seller">Seller</button>
            <button class="btn btn-ghost btn-xs" data-order-chat="${o.id}" data-audience="buyer">Buyer</button>
          </div></td>
        </tr>`).join("")
      : empty(10, orderFilter === "completed" ? "No deals done yet." : "No current dealings.");
  }

  function nextOrderStatuses(status) {
    const next = {
      awaiting_payment: ["item_submitted", "cancelled"],
      item_submitted: ["item_verified", "cancelled"],
      item_verified: ["cancelled"],
      buyer_paid: ["payment_verified", "refunded"],
      payment_verified: ["delivered", "refunded"],
      delivered: ["refunded"],
      buyer_approved: ["completed", "refunded"]
    };
    return [status, ...(next[status] || [])];
  }

  function renderAllListings() {
    $("c-listings").textContent = listings.length;
    $("t-listings").innerHTML = listings.length
      ? listings.map((l) => `<tr>
          <td><div class="row-title"><div class="mini-thumb">${GT.thumb({ image: l.image_url, game: l.game })}</div>
            <div><strong>${esc(l.title)}</strong><div class="muted">${esc(GT.code(l.id))} · ${esc(l.game)}</div></div></div></td>
          <td>${esc(l.profiles?.full_name)}</td>
          <td>${GT.pkr(l.price)}</td>
          <td>${["reserved", "sold"].includes(l.status) ? GT.pill(l.status) : select("data-listing-status", l.id, l.status, ["pending", "approved", "rejected", "removed"])}</td>
          <td class="muted">${GT.date(l.created_at)}</td>
        </tr>`).join("")
      : empty(5, "No listings yet.");
  }

  function renderUsers() {
    $("c-users").textContent = profiles.length;
    const done = orders.filter((o) => o.status === "completed");
    $("t-users").innerHTML = profiles.length
      ? profiles.map((p) => {
          const sr = reviews.filter((r) => r.reviewee_id === p.id && r.direction === "buyer_to_seller");
          const br = reviews.filter((r) => r.reviewee_id === p.id && r.direction === "seller_to_buyer");
          return `<tr>
            <td>${esc(p.full_name) || '<span class="muted">—</span>'}</td>
            <td>${wa(p.whatsapp)}</td>
            <td>${esc(p.city)}</td>
            <td>${listings.filter((l) => l.seller_id === p.id).length}</td>
            <td>${done.filter((o) => o.seller_id === p.id).length}</td>
            <td>${done.filter((o) => o.buyer_id === p.id).length}</td>
            <td>${GT.stars(avg(sr), sr.length)}</td>
            <td>${GT.stars(avg(br), br.length)}</td>
            <td class="muted">${GT.date(p.created_at)}</td>
            <td>${p.role === "admin" ? "<strong>admin</strong>" : "user"}</td>
          </tr>`;
        }).join("")
      : empty(10, "No users yet.");
  }

  function renderReviews() {
    $("c-reviews").textContent = reviews.length;
    $("t-reviews").innerHTML = reviews.length
      ? reviews.map((r) => `<tr>
          <td class="muted">${GT.date(r.created_at)}</td>
          <td>${GT.ordCode(r.order_id)}</td>
          <td>${esc(r.reviewer?.full_name)}<div class="muted">${r.direction === "buyer_to_seller" ? "buyer" : "seller"}</div></td>
          <td>${esc(r.reviewee?.full_name)}<div class="muted">${r.direction === "buyer_to_seller" ? "seller" : "buyer"}</div></td>
          <td>${GT.starIcons(r.rating)}</td>
          <td style="max-width:320px">${esc(r.comment) || '<span class="muted">—</span>'}</td>
          <td><button class="btn btn-danger btn-xs" data-del-review="${r.id}">Delete</button></td>
        </tr>`).join("")
      : empty(7, "No reviews yet. They appear after completed orders.");
  }

  await load();
  gate.hidden = true;
  $("app").hidden = false;

  /* ---------- tabs / header ---------- */
  document.querySelectorAll(".tabs > button[data-tab]").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll(".tabs > button[data-tab]").forEach((x) => x.classList.toggle("active", x === b));
      document.querySelectorAll(".tab-panel").forEach((p) => (p.hidden = p.id !== "tab-" + b.dataset.tab));
    })
  );
  document.querySelectorAll("[data-order-filter]").forEach((b) =>
    b.addEventListener("click", () => {
      orderFilter = b.dataset.orderFilter;
      document.querySelectorAll("[data-order-filter]").forEach((x) => x.classList.toggle("active", x === b));
      renderOrders();
    })
  );
  $("reload").addEventListener("click", load);
  $("signout").addEventListener("click", async () => {
    await sb.auth.signOut();
    location.replace("index.html");
  });
  document.querySelectorAll("dialog [data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));

  const run = async (promise) => {
    const { error } = await promise;
    if (error) alert(error.message);
    await load();
    if (tdlg.open && currentThread) openThread(currentThread.id);
  };

  /* ---------- click actions ---------- */
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-approve],[data-reject],[data-mapprove],[data-mreject],[data-open-thread],[data-msg-approve],[data-msg-reject],[data-del-review],[data-order-chat]");
    if (!t) return;
    const d = t.dataset;
    if (d.approve) {
      const note = document.querySelector(`[data-note="${d.approve}"]`).value.trim();
      run(sb.from("listings").update({ status: "approved", review_note: note }).eq("id", d.approve));
    }
    if (d.reject) {
      const input = document.querySelector(`[data-note="${d.reject}"]`);
      if (!input.value.trim()) { input.focus(); input.placeholder = "Please tell the seller what to fix"; return; }
      run(sb.from("listings").update({ status: "rejected", review_note: input.value.trim() }).eq("id", d.reject));
    }
    if (d.mapprove) run(sb.rpc("moderate_message", { p_id: Number(d.mapprove), p_approve: true, p_note: "" }));
    if (d.mreject) {
      const input = document.querySelector(`[data-mnote="${d.mreject}"]`);
      if (!input.value.trim()) { input.focus(); input.placeholder = "Please tell the buyer why"; return; }
      run(sb.rpc("moderate_message", { p_id: Number(d.mreject), p_approve: false, p_note: input.value.trim() }));
    }
    if (d.msgApprove) run(sb.rpc("moderate_message", { p_id: Number(d.msgApprove), p_approve: true, p_note: "" }));
    if (d.msgReject) {
      const why = prompt("Reason (shown to the sender):", "Contains contact details or breaks our rules");
      if (why !== null) run(sb.rpc("moderate_message", { p_id: Number(d.msgReject), p_approve: false, p_note: why }));
    }
    if (d.openThread) openThread(d.openThread);
    if (d.orderChat) openOrderChat(d.orderChat, d.audience);
    if (d.delReview && confirm("Delete this review permanently?")) run(sb.from("reviews").delete().eq("id", d.delReview));
  });

  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.listingStatus) run(sb.from("listings").update({ status: t.value }).eq("id", t.dataset.listingStatus));
    if (t.dataset.orderStatus) {
      const current = orders.find((o) => o.id === Number(t.dataset.orderStatus));
      if (t.value === "completed" && !confirm("Mark Deal done? Confirm the buyer approved delivery and the seller payout has been sent.")) return load();
      if (t.value === "item_verified" && !confirm("Confirm the seller's item/credentials were verified. The buyer will now be asked to pay GThrift.")) return load();
      if (t.value === "delivered" && !confirm("Confirm the verified item has been sent to the buyer in their private order chat.")) return load();
      if (["cancelled", "refunded"].includes(t.value) && !confirm(`Mark this order as ${t.value}? The listing goes back on sale.`)) return load();
      if (!current) return load();
      run(sb.from("orders").update({ status: t.value }).eq("id", t.dataset.orderStatus));
    }
    if (t.dataset.orderRef) run(sb.from("orders").update({ payment_ref: t.value.trim() }).eq("id", t.dataset.orderRef));
  });

  /* ---------- conversation dialog ---------- */
  const tdlg = $("thread-dlg");
  let currentThread = null;

  function openThread(id) {
    currentThread = threadById(id);
    if (!currentThread) return;
    const t = currentThread;
    const L = t.listings || {};
    const [label, cls] = GT.threadState(msgsOf(t.id), "admin", t);
    $("th-title").textContent = L.title || "Conversation";
    $("th-meta").innerHTML = `${GT.pill(cls, label)}
      <span>${t.intent === "buy" ? "Purchase request" : "Question"}</span>
      <span>${GT.pkr(L.price)} · ${GT.pill(L.status)}</span>
      <span>Buyer: <strong style="color:var(--text)">${esc(t.profiles?.full_name || "—")}</strong> ${wa(t.profiles?.whatsapp)}</span>
      <span>Seller: <strong style="color:var(--text)">${esc(L.profiles?.full_name || "—")}</strong> ${wa(L.profiles?.whatsapp)}</span>
      <a href="listing.html?id=${L.id}" target="_blank">View listing →</a>`;
    $("th-chat").innerHTML = GT.renderMessages(msgsOf(t.id), "admin", { adminTools: true });
    $("th-close").textContent = t.status === "closed" ? "Reopen conversation" : "Close conversation";
    GT.setStatus($("th-form"), "", true);
    if (!tdlg.open) tdlg.showModal();
    $("th-chat").scrollTop = $("th-chat").scrollHeight;
  }

  $("th-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const body = $("th-body").value.trim();
    if (!body) return GT.setStatus(e.target, "Write a message first.", false);
    const { error } = await sb.rpc("send_message", { p_enquiry: currentThread.id, p_body: body });
    if (error) return GT.setStatus(e.target, error.message, false);
    $("th-body").value = "";
    await load();
    openThread(currentThread.id);
  });

  /* ---------- private order conversations ---------- */
  const ocdlg = $("order-chat-dlg");
  const ocform = $("oc-form");
  let orderChatCurrent = null, orderChatAudience = "seller";

  async function openOrderChat(orderId, audience) {
    orderChatCurrent = orders.find((o) => o.id === Number(orderId));
    if (!orderChatCurrent) return;
    orderChatAudience = audience || orderChatAudience || "seller";
    $("oc-title").textContent = `Order ${GT.ordCode(orderChatCurrent.id)} · GThrift`;
    $("oc-meta").innerHTML = `${esc(orderChatCurrent.listings?.title || "Listing")} · ${GT.pkr(orderChatCurrent.price)} · ${GT.pill(orderChatCurrent.status, GT.orderLabel(orderChatCurrent.status, "admin"))}`;
    document.querySelectorAll("[data-order-audience]").forEach((b) =>
      b.classList.toggle("active", b.dataset.orderAudience === orderChatAudience)
    );
    $("oc-chat").innerHTML = `<p class="muted small">Loading private conversation…</p>`;
    $("oc-body").value = "";
    $("oc-image").value = "";
    GT.setStatus(ocform, "", true);
    if (!ocdlg.open) ocdlg.showModal();
    const { data, error } = await sb.from("order_messages").select("*")
      .eq("order_id", orderChatCurrent.id).eq("audience_role", orderChatAudience).order("created_at");
    if (error) {
      $("oc-chat").innerHTML = `<p class="muted small">Couldn't load this conversation: ${esc(error.message)}</p>`;
      return;
    }
    const rendered = [];
    for (const m of data || []) {
      let attachment = "";
      if (m.attachment_path) {
        const signed = await sb.storage.from("order-private").createSignedUrl(m.attachment_path, 300);
        if (signed.error) console.error(signed.error);
        else attachment = `<a href="${esc(signed.data.signedUrl)}" target="_blank" rel="noopener"><img class="order-attachment" src="${esc(signed.data.signedUrl)}" alt="Order chat attachment"></a>`;
      }
      rendered.push(`<div class="msg ${m.sender_id === session.user.id ? "mine" : ""} ${m.sender_role === "admin" ? "team" : ""}">
        <div class="msg-head"><strong>${m.sender_id === session.user.id ? "You" : m.sender_role === "buyer" ? "Buyer" : m.sender_role === "seller" ? "Seller" : "GThrift team"}</strong><span>${GT.time(m.created_at)}</span></div>
        ${m.body ? `<div class="msg-body">${esc(m.body)}</div>` : ""}${attachment}
      </div>`);
    }
    $("oc-chat").innerHTML = rendered.length ? rendered.join("") : `<p class="muted center small">No messages yet.</p>`;
    $("oc-chat").scrollTop = $("oc-chat").scrollHeight;
  }

  document.querySelectorAll("[data-order-audience]").forEach((b) =>
    b.addEventListener("click", () => {
      orderChatAudience = b.dataset.orderAudience;
      if (orderChatCurrent) openOrderChat(orderChatCurrent.id, orderChatAudience);
    })
  );

  ocform.addEventListener("submit", async (e) => {
    e.preventDefault();
    const body = $("oc-body").value.trim();
    const file = $("oc-image").files[0];
    if (!body && !file) return GT.setStatus(ocform, "Write a message or attach an image.", false);
    if (file && (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024)) {
      return GT.setStatus(ocform, "Choose a JPG, PNG, or WebP image up to 5 MB.", false);
    }
    const button = ocform.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      let path = "";
      if (file) {
        const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[file.type];
        path = `${orderChatCurrent.id}/${orderChatAudience}/${session.user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const upload = await sb.storage.from("order-private").upload(path, file, { contentType: file.type, upsert: false });
        if (upload.error) throw upload.error;
      }
      const { error } = await sb.rpc("send_order_message", {
        p_order: orderChatCurrent.id,
        p_audience: orderChatAudience,
        p_body: body,
        p_attachment_path: path
      });
      if (error) throw error;
      const orderId = orderChatCurrent.id;
      await load();
      $("oc-body").value = "";
      $("oc-image").value = "";
      await openOrderChat(orderId, orderChatAudience);
    } catch (error) {
      GT.setStatus(ocform, "Couldn't send: " + error.message, false);
    } finally {
      button.disabled = false;
    }
  });

  $("th-close").addEventListener("click", () =>
    run(sb.from("enquiries").update({ status: currentThread.status === "closed" ? "open" : "closed" }).eq("id", currentThread.id))
  );

  /* ---------- CSV export (for the traction report) ---------- */
  $("export").addEventListener("click", () => {
    const head = ["order", "created", "completed", "listing", "title", "seller", "buyer", "price_pkr", "commission_pkr", "seller_payout_pkr", "status", "payment_ref"];
    const rows = orders.map((o) => [
      GT.ordCode(o.id), o.created_at, o.completed_at || "", GT.code(o.listing_id), o.listings?.title || "",
      o.seller?.full_name || "", o.buyer?.full_name || o.buyer_name, o.price, o.commission, o.seller_payout, o.status, o.payment_ref
    ]);
    const csv = [head, ...rows].map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `gthrift-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  });
})();
