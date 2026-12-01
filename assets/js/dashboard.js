/* GThrift — seller dashboard */
(async function () {
  const $ = (id) => document.getElementById(id);
  const esc = GT.esc;
  const gate = $("gate");

  if (!GT.dbEnabled) {
    gate.innerHTML = `<h1>Seller accounts aren't switched on yet</h1><p class="muted">Add your Supabase keys in <code>assets/js/config.js</code>.</p>`;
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

  const STATUS_LABEL = {
    pending: "Waiting for review", approved: "Live", rejected: "Changes needed", reserved: "Order in progress",
    sold: "Sold", removed: "Withdrawn", awaiting_payment: "Awaiting payment", paid: "Paid", delivered: "Delivered",
    completed: "Completed", cancelled: "Cancelled", refunded: "Refunded", new: "New", contacted: "Contacted", ordered: "Ordered", closed: "Closed"
  };
  const pill = (s) => `<span class="pill ${esc(s)}">${esc(STATUS_LABEL[s] || s)}</span>`;
  const date = (s) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
  const empty = (cols, msg) => `<tr><td colspan="${cols}" class="empty-row">${msg}</td></tr>`;

  let profile = null;
  let listings = [];

  /* ---------- load ---------- */
  async function loadProfile() {
    const { data } = await sb.from("profiles").select("*").eq("id", uid).maybeSingle();
    profile = data || { full_name: "", whatsapp: "", city: "", role: "seller" };
    $("hello").textContent = "Hi, " + (profile.full_name.split(" ")[0] || "seller") + " 👋";
    $("pf-email").value = session.user.email;
    $("pf-name").value = profile.full_name;
    $("pf-phone").value = profile.whatsapp;
    $("pf-city").value = profile.city;
  }

  async function loadListings() {
    const { data, error } = await sb.from("listings").select("*").eq("seller_id", uid).order("created_at", { ascending: false });
    if (error) console.error(error);
    listings = data || [];
    $("c-listings").textContent = listings.filter((l) => l.status !== "removed").length;
    $("st-live").textContent = listings.filter((l) => l.status === "approved").length;
    $("st-pending").textContent = listings.filter((l) => l.status === "pending").length;

    $("t-listings").innerHTML = listings.length
      ? listings
          .map((l) => {
            const pub = ["approved", "reserved", "sold"].includes(l.status);
            const locked = ["reserved", "sold"].includes(l.status);
            const thumbData = { image: l.image_url, game: l.game, title: l.title };
            return `<tr>
              <td><div class="row-title"><div class="mini-thumb">${GT.thumb(thumbData)}</div>
                <div><strong>${esc(l.title)}</strong><div class="muted">${esc(GT.code(l.id))} · ${esc(l.game)} · ${esc(l.type)}</div></div></div></td>
              <td>${GT.pkr(l.price)}</td>
              <td>${pill(l.status)}${l.review_note ? `<div class="muted" style="margin-top:.35rem;max-width:240px">Note: ${esc(l.review_note)}</div>` : ""}</td>
              <td class="muted">${date(l.updated_at)}</td>
              <td><div class="actions">
                ${pub ? `<a class="btn btn-ghost btn-xs" href="listing.html?id=${l.id}" target="_blank">View</a>` : ""}
                ${!locked ? `<button class="btn btn-ghost btn-xs" data-edit="${l.id}">${l.status === "removed" ? "Edit &amp; relist" : "Edit"}</button>` : ""}
                ${!locked && l.status !== "removed" ? `<button class="btn btn-danger btn-xs" data-withdraw="${l.id}">Withdraw</button>` : ""}
              </div></td>
            </tr>`;
          })
          .join("")
      : empty(5, `You haven't listed anything yet. <button class="link-btn" data-new>Add your first listing →</button>`);
  }

  async function loadEnquiries() {
    const { data, error } = await sb.from("my_enquiries").select("*").order("created_at", { ascending: false });
    if (error) console.error(error);
    const rows = data || [];
    $("c-enquiries").textContent = rows.length;
    $("t-enquiries").innerHTML = rows.length
      ? rows
          .map(
            (e) => `<tr>
              <td class="muted">${date(e.created_at)}</td>
              <td>${esc(e.listing_title)}<div class="muted">${esc(GT.code(e.listing_id))}</div></td>
              <td>${esc(e.buyer_name)}<div class="muted">${esc(e.intent)}</div></td>
              <td style="max-width:320px">${esc(e.message) || '<span class="muted">—</span>'}</td>
              <td>${pill(e.status)}</td>
            </tr>`
          )
          .join("")
      : empty(5, "No enquiries yet. Share your listing link in gaming groups to get buyers looking.");
  }

  async function loadOrders() {
    const { data, error } = await sb.from("my_orders").select("*").order("created_at", { ascending: false });
    if (error) console.error(error);
    const rows = data || [];
    $("c-orders").textContent = rows.length;
    const done = rows.filter((o) => o.status === "completed");
    $("st-sold").textContent = done.length;
    $("st-earn").textContent = GT.pkr(done.reduce((s, o) => s + o.seller_payout, 0));
    $("t-orders").innerHTML = rows.length
      ? rows
          .map(
            (o) => `<tr>
              <td><strong>ORD-${String(o.id).padStart(4, "0")}</strong></td>
              <td>${esc(o.listing_title)}<div class="muted">${esc(GT.code(o.listing_id))}</div></td>
              <td>${GT.pkr(o.price)}</td>
              <td class="muted">− ${GT.pkr(o.commission)}</td>
              <td><strong style="color:var(--green)">${GT.pkr(o.seller_payout)}</strong></td>
              <td>${pill(o.status)}</td>
              <td class="muted">${date(o.completed_at || o.created_at)}</td>
            </tr>`
          )
          .join("")
      : empty(7, "No orders yet.");
  }

  async function refresh() {
    await Promise.all([loadListings(), loadEnquiries(), loadOrders()]);
  }

  await loadProfile();
  if (profile.role === "admin") return location.replace("admin.html");
  await refresh();
  gate.hidden = true;
  $("app").hidden = false;

  /* ---------- tabs ---------- */
  document.querySelectorAll(".tabs button").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("active", x === b));
      document.querySelectorAll(".tab-panel").forEach((p) => (p.hidden = p.id !== "tab-" + b.dataset.tab));
    })
  );

  /* ---------- sign out ---------- */
  $("signout").addEventListener("click", async () => {
    await sb.auth.signOut();
    location.replace("index.html");
  });

  /* ---------- profile ---------- */
  $("profile-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const { error } = await sb
      .from("profiles")
      .update({ full_name: $("pf-name").value.trim(), whatsapp: $("pf-phone").value.trim(), city: $("pf-city").value.trim() })
      .eq("id", uid);
    GT.setStatus(f, error ? "Couldn't save: " + error.message : "Profile saved.", !error);
    if (!error) loadProfile();
  });

  /* ---------- listing editor ---------- */
  const dlg = $("editor");
  const form = $("listing-form");
  let editing = null;
  let imageFile = null;

  const feeHint = () => {
    const p = Number($("l-price").value) || 0;
    const fee = Math.round(p * GT.rate);
    $("l-fee").textContent = p ? `If it sells: GThrift fee ${GT.pkr(fee)} (${GT.pct}), you receive ${GT.pkr(p - fee)}.` : "";
  };
  $("l-price").addEventListener("input", feeHint);

  $("l-image").addEventListener("change", () => {
    const f = $("l-image").files[0];
    imageFile = null;
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) {
      $("l-image").value = "";
      return GT.setStatus(form, "That image is larger than 3 MB. Please choose a smaller one.", false);
    }
    imageFile = f;
    $("l-image-preview").src = URL.createObjectURL(f);
    $("l-image-preview").hidden = false;
  });

  function openEditor(l) {
    editing = l || null;
    imageFile = null;
    form.reset();
    GT.setStatus(form, "", true);
    $("ed-title").textContent = l ? "Edit listing" : "New listing";
    $("ed-submit").textContent = l ? "Save & send for review" : "Submit for review";
    $("ed-rereview").hidden = !(l && l.status === "approved");
    $("ed-note").hidden = !(l && l.review_note);
    $("ed-note").textContent = l && l.review_note ? "Reviewer note: " + l.review_note : "";
    $("ed-checks").hidden = !!l;
    $("ed-checks").querySelectorAll("input").forEach((i) => (i.required = !l));
    $("l-image-preview").hidden = !(l && l.image_url);
    if (l && l.image_url) $("l-image-preview").src = l.image_url;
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

  dlg.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => dlg.close()));
  $("new-btn").addEventListener("click", () => openEditor());
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-edit],[data-withdraw],[data-new]");
    if (!t) return;
    if (t.dataset.new !== undefined) openEditor();
    if (t.dataset.edit) openEditor(listings.find((l) => String(l.id) === t.dataset.edit));
    if (t.dataset.withdraw) withdraw(t.dataset.withdraw);
  });
  if (location.hash === "#new") openEditor();

  async function withdraw(id) {
    if (!confirm("Withdraw this listing? Buyers will no longer see it. You can relist it later.")) return;
    const { error } = await sb.from("listings").update({ status: "removed" }).eq("id", id);
    if (error) alert(error.message);
    loadListings();
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const btn = $("ed-submit");
    btn.disabled = true;
    GT.setStatus(form, "Saving…", true);
    try {
      let image_url = editing ? editing.image_url : null;
      if (imageFile) {
        const ext = (imageFile.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
        const path = `${uid}/${Date.now()}.${ext}`;
        const up = await sb.storage.from("listing-images").upload(path, imageFile, { contentType: imageFile.type, upsert: false });
        if (up.error) throw up.error;
        image_url = sb.storage.from("listing-images").getPublicUrl(path).data.publicUrl;
      }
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
        image_url
      };
      const res = editing
        ? await sb.from("listings").update({ ...row, status: "pending" }).eq("id", editing.id)
        : await sb.from("listings").insert(row);
      if (res.error) throw res.error;
      GT.notifyTeam(editing ? "Listing edited — needs review" : "New listing — needs review", {
        Seller: profile.full_name, WhatsApp: profile.whatsapp, Title: row.title, Game: row.game, Price: GT.pkr(row.price)
      });
      dlg.close();
      if (location.hash === "#new") history.replaceState(null, "", location.pathname);
      await loadListings();
    } catch (err) {
      console.error(err);
      GT.setStatus(form, "Couldn't save: " + (err.message || "please try again."), false);
    } finally {
      btn.disabled = false;
    }
  });
})();
