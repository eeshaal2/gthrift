/* GThrift — "My account": buying, selling, messages, reviews */
(async function () {
  const $ = (id) => document.getElementById(id);
  const esc = GT.esc;
  const gate = $("gate");

  if (!GT.dbEnabled) {
    gate.innerHTML = `<h1>Accounts aren't switched on yet</h1><p class="muted">Add your Supabase keys in <code>assets/js/config.js</code>.</p>`;
    return;
  }

  let sb, session;
  try {
    sb = await GT.db();
    session = await GT.session();
  } catch (e) {
    gate.innerHTML = `<h1>Couldn't connect</h1><p class="muted">Check your internet connection and refresh.</p>`;
    return;
  }
  if (!session) return location.replace("login.html?next=dashboard.html");
  const uid = session.user.id;
  const empty = (cols, msg) => `<tr><td colspan="${cols}" class="empty-row">${msg}</td></tr>`;

  let profile = null, listings = [], threads = [], messages = [], orders = [], reviews = [];

  /* ---------- load ---------- */
  async function loadProfile() {
    const { data } = await sb.from("profiles").select("*").eq("id", uid).maybeSingle();
    profile = data || { full_name: "", whatsapp: "", city: "", role: "user" };
    $("hello").textContent = "Hi, " + (profile.full_name.split(" ")[0] || "there") + " 👋";
    $("pf-email").value = session.user.email;
    $("pf-name").value = profile.full_name;
    $("pf-phone").value = profile.whatsapp;
    $("pf-city").value = profile.city;
  }

  async function loadThreads() {
    const t = await sb.from("my_threads").select("*").order("updated_at", { ascending: false });
    if (t.error) console.error(t.error);
    threads = t.data || [];
    if (threads.length) {
      const m = await sb.from("messages").select("*").in("enquiry_id", threads.map((x) => x.id)).order("created_at");
      if (m.error) console.error(m.error);
      messages = m.data || [];
    } else messages = [];
    renderThreads();
  }
  const msgsOf = (tid) => messages.filter((m) => m.enquiry_id === tid);

  function renderThreads() {
    let attention = 0;
    $("t-messages").innerHTML = threads.length
      ? threads
          .map((t) => {
            const [label, cls] = GT.threadState(msgsOf(t.id), t.my_role, t);
            if (["New reply", "Needs your reply"].includes(label)) attention++;
            return `<tr class="clickable-row" data-thread="${t.id}">
              <td><div class="row-title"><div class="mini-thumb">${GT.thumb({ image: t.listing_image, game: t.listing_game })}</div>
                <div><strong>${esc(t.listing_title)}</strong><div class="muted">${esc(GT.code(t.listing_id))} · ${GT.pkr(t.listing_price)}</div></div></div></td>
              <td>${esc(t.other_name || "—")}<div class="muted">${t.my_role === "buyer" ? "Seller" : "Buyer"}</div></td>
              <td>${t.my_role === "buyer" ? (t.intent === "buy" ? "Buying" : "Your question") : t.intent === "buy" ? "Purchase request" : "Buyer question"}</td>
              <td>${GT.pill(cls, label)}
                ${t.my_role === "seller" && t.intent === "buy" && t.status === "seller_pending"
                  ? `<div class="actions" style="margin-top:.4rem"><button class="btn btn-primary btn-xs" data-purchase-response="accept" data-enquiry="${t.id}">Accept</button><button class="btn btn-danger btn-xs" data-purchase-response="decline" data-enquiry="${t.id}">Decline</button></div>`
                  : ""}
              </td>
              <td class="muted">${GT.time(t.updated_at)}</td>
            </tr>`;
          })
          .join("")
      : empty(5, `No messages yet. Find something on <a href="listings.html">Browse</a> and ask the seller a question.`);
    $("c-messages").textContent = threads.length;
    $("st-msgs").textContent = attention;
  }

  async function loadListings() {
    const { data, error } = await sb.from("listings").select("*").eq("seller_id", uid).order("created_at", { ascending: false });
    if (error) console.error(error);
    listings = data || [];
    $("c-listings").textContent = listings.filter((l) => l.status !== "removed").length;
    $("st-live").textContent = listings.filter((l) => l.status === "approved").length;
    const LBL = { pending: "Waiting for review", approved: "Live", rejected: "Changes needed", reserved: "Order in progress" };
    $("t-listings").innerHTML = listings.length
      ? listings
          .map((l) => {
            const pub = ["approved", "reserved", "sold"].includes(l.status);
            const locked = ["reserved", "sold"].includes(l.status);
            return `<tr>
              <td><div class="row-title"><div class="mini-thumb">${GT.thumb({ image: l.image_url, game: l.game })}</div>
                <div><strong>${esc(l.title)}</strong><div class="muted">${esc(GT.code(l.id))} · ${esc(l.game)} · ${(l.images || []).length} image(s)</div></div></div></td>
              <td>${GT.pkr(l.price)}</td>
              <td>${GT.pill(l.status, LBL[l.status])}${l.review_note ? `<div class="muted" style="margin-top:.35rem;max-width:240px">Note: ${esc(l.review_note)}</div>` : ""}</td>
              <td class="muted">${GT.date(l.updated_at)}</td>
              <td><div class="actions">
                ${pub ? `<a class="btn btn-ghost btn-xs" href="listing.html?id=${l.id}" target="_blank">View</a>` : ""}
                ${!locked ? `<button class="btn btn-ghost btn-xs" data-edit="${l.id}">${l.status === "removed" ? "Edit &amp; relist" : "Edit"}</button>` : ""}
                ${!locked && l.status !== "removed" ? `<button class="btn btn-danger btn-xs" data-withdraw="${l.id}">Withdraw</button>` : ""}
              </div></td>
            </tr>`;
          })
          .join("")
      : empty(5, `You haven't listed anything yet. <button class="link-btn" data-new>Sell your first item →</button>`);
  }

  async function loadOrders() {
    const { data, error } = await sb.from("my_orders").select("*").order("created_at", { ascending: false });
    if (error) console.error(error);
    orders = data || [];
    const buys = orders.filter((o) => o.my_role === "buyer");
    const sales = orders.filter((o) => o.my_role === "seller");
    $("c-purchases").textContent = buys.length;
    $("c-sales").textContent = sales.length;
    $("st-bought").textContent = buys.filter((o) => o.status === "completed").length;
    $("st-earn").textContent = GT.pkr(sales.filter((o) => o.status === "completed").reduce((s, o) => s + (o.seller_payout || 0), 0));
    const reviewBtn = (o) =>
      o.status !== "completed" ? "" : o.i_reviewed
        ? `<span class="muted small">Reviewed ✓</span>`
        : `<button class="btn btn-primary btn-xs" data-review="${o.id}">Rate ${o.my_role === "buyer" ? "seller" : "buyer"}</button>`;

    $("t-purchases").innerHTML = buys.length
      ? buys.map((o) => `<tr>
            <td><strong>${GT.ordCode(o.id)}</strong></td>
            <td><a href="listing.html?id=${o.listing_id}">${esc(o.listing_title)}</a></td>
            <td>${esc(o.other_name || "—")}</td>
            <td>${GT.pkr(o.price)}</td>
            <td>${GT.pill(o.status, GT.orderLabel(o.status, o.my_role))}</td>
            <td class="muted">${GT.date(o.completed_at || o.created_at)}</td>
            <td><div class="actions">
              <button class="btn btn-ghost btn-xs" data-order-chat="${o.id}">Chat GThrift</button>
              ${o.status === "item_verified" ? `<button class="btn btn-primary btn-xs" data-paid="${o.id}">I’ve paid</button>` : ""}
              ${o.status === "delivered" ? `<button class="btn btn-primary btn-xs" data-delivery-ok="${o.id}">Confirm received</button>` : ""}
              ${reviewBtn(o)}
            </div></td></tr>`).join("")
      : empty(7, `No purchases yet. <a href="listings.html">Browse items →</a>`);

    $("t-sales").innerHTML = sales.length
      ? sales.map((o) => `<tr>
            <td><strong>${GT.ordCode(o.id)}</strong></td>
            <td>${esc(o.listing_title)}<div class="muted">${esc(GT.code(o.listing_id))}</div></td>
            <td>${esc(o.other_name || "—")}</td>
            <td>${GT.pkr(o.price)}</td>
            <td class="muted">− ${GT.pkr(o.commission)}</td>
            <td><strong style="color:var(--green)">${GT.pkr(o.seller_payout)}</strong></td>
            <td>${GT.pill(o.status, GT.orderLabel(o.status, o.my_role))}</td>
            <td><div class="actions"><button class="btn btn-ghost btn-xs" data-order-chat="${o.id}">Chat GThrift</button>${reviewBtn(o)}</div></td></tr>`).join("")
      : empty(8, "No sales yet.");
  }

  async function loadReviews() {
    const { data, error } = await sb.from("my_reviews").select("*").order("created_at", { ascending: false });
    if (error) console.error(error);
    reviews = data || [];
    $("c-reviews").textContent = reviews.length;
    const avg = (dir) => {
      const r = reviews.filter((x) => x.direction === dir);
      return r.length ? GT.stars((r.reduce((s, x) => s + x.rating, 0) / r.length).toFixed(1), r.length) : GT.stars(null);
    };
    $("rt-seller").innerHTML = avg("buyer_to_seller");
    $("rt-buyer").innerHTML = avg("seller_to_buyer");
    $("review-list").innerHTML = reviews.length
      ? reviews.map((r) => `<div class="review-item">${GT.starIcons(r.rating)}
          <strong class="small">${esc(r.reviewer_name || "User")}</strong>
          <span class="muted small">· as ${r.direction === "buyer_to_seller" ? "your buyer" : "your seller"} · ${esc(r.listing_title)} · ${GT.date(r.created_at)}</span>
          ${r.comment ? `<p class="muted small" style="margin:.35rem 0 0">${esc(r.comment)}</p>` : ""}</div>`).join("")
      : `<p class="muted" style="margin:0">No reviews yet. After each completed order, buyers and sellers can rate each other.</p>`;
  }

  await loadProfile();
  if (profile.role === "admin") return location.replace("admin.html");
  await Promise.all([loadThreads(), loadListings(), loadOrders(), loadReviews()]);
  gate.hidden = true;
  $("app").hidden = false;

  /* ---------- tabs ---------- */
  const showTab = (name) => {
    document.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("active", x.dataset.tab === name));
    document.querySelectorAll(".tab-panel").forEach((p) => (p.hidden = p.id !== "tab-" + name));
  };
  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));

  $("signout").addEventListener("click", async () => {
    await sb.auth.signOut();
    location.replace("index.html");
  });

  document.querySelectorAll("dialog [data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));

  /* ---------- profile ---------- */
  $("profile-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const { error } = await sb.from("profiles")
      .update({ full_name: $("pf-name").value.trim(), whatsapp: $("pf-phone").value.trim(), city: $("pf-city").value.trim() })
      .eq("id", uid);
    GT.setStatus(f, error ? "Couldn't save: " + error.message : "Profile saved.", !error);
    if (!error) loadProfile();
  });

  /* ---------- conversations ---------- */
  const tdlg = $("thread-dlg");
  let current = null;

  function openThread(tid) {
    current = threads.find((t) => t.id === Number(tid));
    if (!current) return;
    const t = current;
    const msgs = msgsOf(t.id);
    const [label, cls] = GT.threadState(msgs, t.my_role, t);
    $("th-title").textContent = t.listing_title;
    $("th-meta").innerHTML = `
      ${GT.pill(cls, label)}
      <span>${t.my_role === "buyer" ? "Seller" : "Buyer"}: <strong style="color:var(--text)">${esc(t.other_name || "—")}</strong> ${GT.stars(t.other_rating, t.other_review_count)}</span>
      <span>${GT.pkr(t.listing_price)}</span>
      <a href="listing.html?id=${t.listing_id}" target="_blank">View listing →</a>`;
    $("th-chat").innerHTML = GT.renderMessages(msgs, t.my_role);
    const closed = t.status === "closed";
    $("th-form").hidden = closed;
    $("th-closed").hidden = !closed && t.status !== "ordered";
    $("th-closed").innerHTML = closed
      ? "This conversation has been closed by GThrift."
      : t.my_role === "buyer"
      ? `An order has been created. Check <strong>Purchases</strong> for its status. GThrift will send payment details on WhatsApp.`
      : `An order has been created. Check <strong>Sales</strong> for its status.`;
    $("th-hint").textContent = t.my_role === "buyer" ? "GThrift reviews your message before the seller sees it." : "Your reply goes straight to the buyer. Don't share personal contact details.";
    GT.setStatus($("th-form"), "", true);
    if (!tdlg.open) tdlg.showModal();
    const chat = $("th-chat");
    chat.scrollTop = chat.scrollHeight;
  }

  $("th-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const btn = f.querySelector("[type=submit]");
    btn.disabled = true;
    const { error } = await sb.rpc("send_message", { p_enquiry: current.id, p_body: $("th-body").value });
    btn.disabled = false;
    if (error) return GT.setStatus(f, error.message, false);
    if (current.my_role === "buyer") GT.notifyTeam("New buyer message to review", { Listing: current.listing_title, Message: $("th-body").value });
    $("th-body").value = "";
    await loadThreads();
    openThread(current.id);
  });

  /* ---------- reviews ---------- */
  const rdlg = $("review-dlg");
  let reviewOrder = null, stars = 0;
  const paintStars = () => $("rv-stars").querySelectorAll("button").forEach((b) => b.classList.toggle("on", Number(b.dataset.star) <= stars));
  $("rv-stars").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { stars = Number(b.dataset.star); paintStars(); }));

  function openReview(oid) {
    reviewOrder = orders.find((o) => o.id === Number(oid));
    if (!reviewOrder) return;
    stars = 0;
    paintStars();
    $("rv-comment").value = "";
    GT.setStatus($("review-form"), "", true);
    const who = reviewOrder.my_role === "buyer" ? "seller" : "buyer";
    $("rv-title").textContent = `Rate the ${who}`;
    $("rv-sub").textContent = `${GT.ordCode(reviewOrder.id)} · ${reviewOrder.listing_title} · ${reviewOrder.other_name || ""}`;
    rdlg.showModal();
  }

  $("review-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    if (!stars) return GT.setStatus(f, "Please choose 1 to 5 stars.", false);
    const { error } = await sb.rpc("submit_review", { p_order: reviewOrder.id, p_rating: stars, p_comment: $("rv-comment").value });
    if (error) return GT.setStatus(f, error.message, false);
    rdlg.close();
    await loadOrders();
  });

  /* ---------- listing editor (multiple screenshots) ---------- */
  const dlg = $("editor");
  const form = $("listing-form");
  const MAX_IMGS = 8, MAX_BYTES = 3 * 1024 * 1024;
  let editing = null;
  let imgs = []; // { url } existing or { file, preview } new

  const feeHint = () => {
    const p = Number($("l-price").value) || 0;
    const fee = Math.round(p * GT.rate);
    $("l-fee").textContent = p ? `If it sells: GThrift fee ${GT.pkr(fee)} (${GT.pct}), you receive ${GT.pkr(p - fee)}.` : "";
  };
  $("l-price").addEventListener("input", feeHint);

  function renderImgs() {
    $("img-grid").innerHTML = imgs
      .map((im, i) => `<div class="img-tile"><img src="${esc(im.url || im.preview)}" alt="">
          ${i === 0 ? `<span class="cover">Cover</span>` : ""}
          <button type="button" class="rm" data-rm="${i}" aria-label="Remove image">×</button></div>`)
      .join("");
  }
  $("img-grid").addEventListener("click", (e) => {
    const b = e.target.closest("[data-rm]");
    if (!b) return;
    imgs.splice(Number(b.dataset.rm), 1);
    renderImgs();
  });
  $("l-images").addEventListener("change", () => {
    const files = [...$("l-images").files];
    $("l-images").value = "";
    let skipped = 0;
    for (const f of files) {
      if (imgs.length >= MAX_IMGS || f.size > MAX_BYTES || !/^image\/(jpeg|png|webp)$/.test(f.type)) { skipped++; continue; }
      imgs.push({ file: f, preview: URL.createObjectURL(f) });
    }
    renderImgs();
    GT.setStatus(form, skipped ? `${skipped} file(s) skipped: max ${MAX_IMGS} images, 3 MB each, JPG/PNG/WebP only.` : "", !skipped);
  });

  function openEditor(l) {
    editing = l || null;
    form.reset();
    GT.setStatus(form, "", true);
    imgs = l ? (l.images && l.images.length ? l.images : l.image_url ? [l.image_url] : []).map((url) => ({ url })) : [];
    renderImgs();
    $("ed-title").textContent = l ? "Edit listing" : "Sell an item";
    $("ed-submit").textContent = l ? "Save & send for review" : "Submit for review";
    $("ed-rereview").hidden = !(l && l.status === "approved");
    $("ed-note").hidden = !(l && l.review_note);
    $("ed-note").textContent = l && l.review_note ? "Reviewer note: " + l.review_note : "";
    $("ed-checks").hidden = !!l;
    $("ed-checks").querySelectorAll("input").forEach((i) => (i.required = !l));
    if (l) {
      $("l-game").value = l.game;
      $("l-type").value = l.type;
      $("l-title").value = l.title;
      $("l-platform").value = l.platform;
      $("l-delivery").value = l.delivery;
      $("l-price").value = l.price;
      $("l-desc").value = l.description;
      $("l-features").value = (l.features || []).join("\n");
      $("l-shots").value = l.screenshots;
    }
    feeHint();
    dlg.showModal();
  }

  $("new-btn").addEventListener("click", () => openEditor());
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-edit],[data-withdraw],[data-new],[data-thread],[data-review],[data-purchase-response],[data-order-chat],[data-paid],[data-delivery-ok]");
    if (!t) return;
    if (t.dataset.new !== undefined) openEditor();
    if (t.dataset.edit) openEditor(listings.find((l) => String(l.id) === t.dataset.edit));
    if (t.dataset.withdraw) withdraw(t.dataset.withdraw);
    if (t.dataset.thread) openThread(t.dataset.thread);
    if (t.dataset.review) openReview(t.dataset.review);
    if (t.dataset.purchaseResponse) respondToPurchase(t.dataset.enquiry, t.dataset.purchaseResponse);
    if (t.dataset.orderChat) openOrderChat(t.dataset.orderChat);
    if (t.dataset.paid) markPaid(t.dataset.paid);
    if (t.dataset.deliveryOk) confirmDelivery(t.dataset.deliveryOk);
  });

  async function respondToPurchase(enquiryId, response) {
    const accept = response === "accept";
    const { error } = await sb.rpc("respond_to_purchase_request", {
      p_enquiry: Number(enquiryId), p_accept: accept
    });
    if (error) return alert(error.message);
    await Promise.all([loadThreads(), loadOrders()]);
    if (accept) showTab("sales");
    showPendingPurchasePrompt();
  }

  const purchaseDlg = $("purchase-request-dlg");
  function showPendingPurchasePrompt() {
    const request = threads.find((t) => t.my_role === "seller" && t.intent === "buy" && t.status === "seller_pending");
    if (!request || purchaseDlg.open) return;
    purchaseDlg.dataset.enquiry = request.id;
    $("pr-meta").textContent = `${request.listing_title} · ${GT.pkr(request.listing_price)} · Buyer: ${request.other_name || "GThrift user"}`;
    purchaseDlg.showModal();
  }
  $("pr-accept").addEventListener("click", async () => {
    const id = purchaseDlg.dataset.enquiry;
    purchaseDlg.close();
    await respondToPurchase(id, "accept");
  });
  $("pr-decline").addEventListener("click", async () => {
    const id = purchaseDlg.dataset.enquiry;
    purchaseDlg.close();
    await respondToPurchase(id, "decline");
  });
  showPendingPurchasePrompt();

  async function markPaid(orderId) {
    if (!confirm("Confirm that you have paid GThrift? Attach the transaction screenshot in your private order chat first.")) return;
    const { error } = await sb.rpc("buyer_mark_paid", { p_order: Number(orderId) });
    if (error) return alert(error.message);
    await loadOrders();
  }

  async function confirmDelivery(orderId) {
    if (!confirm("Confirm that the item/credentials were received and work as agreed?")) return;
    const { error } = await sb.rpc("buyer_confirm_delivery", { p_order: Number(orderId) });
    if (error) return alert(error.message);
    await loadOrders();
  }

  const ocdlg = $("order-chat-dlg");
  const ocform = $("oc-form");
  let orderChatCurrent = null;

  async function openOrderChat(orderId) {
    const order = orders.find((o) => o.id === Number(orderId));
    if (!order) return;
    orderChatCurrent = order;
    $("oc-title").textContent = `GThrift chat · ${GT.ordCode(order.id)}`;
    $("oc-meta").innerHTML = `${esc(order.listing_title)} · ${GT.pkr(order.price)} · ${GT.pill(order.status, GT.orderLabel(order.status, order.my_role))}`;
    $("oc-chat").innerHTML = `<p class="muted small">Loading private conversation…</p>`;
    $("oc-body").value = "";
    $("oc-image").value = "";
    GT.setStatus(ocform, "", true);
    if (!ocdlg.open) ocdlg.showModal();
    const { data, error } = await sb.from("order_messages").select("*")
      .eq("order_id", order.id).eq("audience_role", order.my_role).order("created_at");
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
      rendered.push(`<div class="msg ${m.sender_id === uid ? "mine" : ""} ${m.sender_role === "admin" ? "team" : ""}">
        <div class="msg-head"><strong>${m.sender_id === uid ? "You" : m.sender_role === "admin" ? "GThrift team" : "You"}</strong><span>${GT.time(m.created_at)}</span></div>
        ${m.body ? `<div class="msg-body">${esc(m.body)}</div>` : ""}${attachment}
      </div>`);
    }
    $("oc-chat").innerHTML = rendered.length ? rendered.join("") : `<p class="muted center small">No messages yet. Send a private message to GThrift.</p>`;
    $("oc-chat").scrollTop = $("oc-chat").scrollHeight;
  }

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
        path = `${orderChatCurrent.id}/${orderChatCurrent.my_role}/${uid}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const upload = await sb.storage.from("order-private").upload(path, file, { contentType: file.type, upsert: false });
        if (upload.error) throw upload.error;
      }
      const { error } = await sb.rpc("send_order_message", {
        p_order: orderChatCurrent.id,
        p_audience: orderChatCurrent.my_role,
        p_body: body,
        p_attachment_path: path
      });
      if (error) throw error;
      const orderId = orderChatCurrent.id;
      await loadOrders();
      $("oc-body").value = "";
      $("oc-image").value = "";
      await openOrderChat(orderId);
    } catch (error) {
      GT.setStatus(ocform, "Couldn't send: " + error.message, false);
    } finally {
      button.disabled = false;
    }
  });

  async function withdraw(id) {
    if (!confirm("Withdraw this listing? Buyers will no longer see it. You can relist it later.")) return;
    const { error } = await sb.from("listings").update({ status: "removed" }).eq("id", id);
    if (error) alert(error.message);
    loadListings();
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    if (!imgs.length) return GT.setStatus(form, "Please add at least one screenshot so buyers can see the item.", false);
    const btn = $("ed-submit");
    btn.disabled = true;
    try {
      const urls = [];
      for (let i = 0; i < imgs.length; i++) {
        const im = imgs[i];
        if (im.url) { urls.push(im.url); continue; }
        GT.setStatus(form, `Uploading image ${i + 1} of ${imgs.length}…`, true);
        const ext = (im.file.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
        const path = `${uid}/${Date.now()}-${i}.${ext}`;
        const up = await sb.storage.from("listing-images").upload(path, im.file, { contentType: im.file.type, upsert: false });
        if (up.error) throw up.error;
        const url = sb.storage.from("listing-images").getPublicUrl(path).data.publicUrl;
        im.url = url; // don't re-upload if saving fails later
        urls.push(url);
      }
      GT.setStatus(form, "Saving…", true);
      const row = {
        game: $("l-game").value.trim(),
        type: $("l-type").value,
        title: $("l-title").value.trim(),
        platform: $("l-platform").value.trim(),
        delivery: $("l-delivery").value.trim(),
        price: Math.round(Number($("l-price").value)),
        description: $("l-desc").value.trim(),
        features: $("l-features").value.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 12),
        screenshots: $("l-shots").value.trim(),
        images: urls
      };
      const res = editing
        ? await sb.from("listings").update({ ...row, status: "pending" }).eq("id", editing.id)
        : await sb.from("listings").insert(row);
      if (res.error) throw res.error;
      GT.notifyTeam(editing ? "Listing edited — needs review" : "New listing — needs review", {
        Seller: profile.full_name, Title: row.title, Game: row.game, Price: GT.pkr(row.price)
      });
      dlg.close();
      if (location.hash === "#new") history.replaceState(null, "", location.pathname);
      await loadListings();
      showTab("listings");
    } catch (err) {
      console.error(err);
      GT.setStatus(form, "Couldn't save: " + (err.message || "please try again."), false);
    } finally {
      btn.disabled = false;
    }
  });

  /* ---------- deep links ---------- */
  const q = new URLSearchParams(location.search);
  if (location.hash === "#new") openEditor();
  if (q.get("thread")) openThread(q.get("thread"));
  else if (!threads.length && !orders.length && listings.length) showTab("listings");
})();
