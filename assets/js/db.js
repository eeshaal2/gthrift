/* GThrift — database layer (Supabase). Load after main.js.
   When Supabase isn't configured, everything falls back to listings-data.js. */
(function () {
  const C = window.GTHRIFT_CONFIG || {};
  const GT = window.GT;
  GT.dbEnabled = !!(C.supabaseUrl && C.supabaseAnonKey);

  let clientPromise = null;
  GT.db = function () {
    if (!GT.dbEnabled) return Promise.resolve(null);
    if (!clientPromise) {
      clientPromise = new Promise((resolve, reject) => {
        if (window.supabase) return resolve();
        const s = document.createElement("script");
        s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js";
        s.onload = resolve;
        s.onerror = () => reject(new Error("Could not load Supabase"));
        document.head.appendChild(s);
      }).then(() => window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey));
    }
    return clientPromise;
  };

  GT.code = (id) => (/^\d+$/.test(String(id)) ? "GT-" + String(id).padStart(4, "0") : String(id).toUpperCase());

  // Database row (public_listings) → shape used by GT.card / listing page
  GT.fromRow = (r) => ({
    id: String(r.id),
    code: GT.code(r.id),
    title: r.title,
    game: r.game,
    type: r.type,
    platform: r.platform || "",
    price: r.price,
    delivery: r.delivery,
    description: r.description,
    features: r.features || [],
    image: r.image_url || "",
    images: (r.images && r.images.length ? r.images : r.image_url ? [r.image_url] : []),
    seller: {
      name: r.seller_name || "GThrift seller",
      since: (r.seller_since || "").slice(0, 7),
      completedSales: r.seller_completed_sales || 0,
      rating: r.seller_rating,
      reviewCount: r.seller_review_count || 0
    },
    status: r.status === "approved" ? "available" : r.status,
    listedOn: (r.approved_at || r.created_at || "").slice(0, 10),
    sample: false
  });

  GT.loadListings = async function () {
    const sb = await GT.db();
    if (!sb) return window.GTHRIFT_LISTINGS || [];
    const { data, error } = await sb.from("public_listings").select("*").order("approved_at", { ascending: false });
    if (error) {
      console.error(error);
      return [];
    }
    return data.map(GT.fromRow);
  };

  GT.loadListing = async function (id) {
    const sb = await GT.db();
    if (!sb) return (window.GTHRIFT_LISTINGS || []).find((l) => l.id === id) || null;
    if (!/^\d+$/.test(id || "")) return null;
    const { data, error } = await sb.from("public_listings").select("*").eq("id", id).maybeSingle();
    if (error) console.error(error);
    return data ? GT.fromRow(data) : null;
  };

  GT.session = async function () {
    const sb = await GT.db();
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return data.session;
  };

  GT.profile = async function () {
    const sb = await GT.db();
    const s = await GT.session();
    if (!sb || !s) return null;
    const { data } = await sb.from("profiles").select("*").eq("id", s.user.id).maybeSingle();
    return data;
  };

  // Where a signed-in user belongs: admins → admin panel, sellers → dashboard
  GT.homeFor = (profile) => (profile && profile.role === "admin" ? "admin.html" : "dashboard.html");

  // Show "Dashboard" / "Admin panel" in the nav once signed in
  if (GT.dbEnabled) {
    GT.profile()
      .then((p) => {
        if (!p) return;
        document.querySelectorAll("[data-account-link]").forEach((a) => {
          a.textContent = p.role === "admin" ? "Admin panel" : "My account";
          a.href = GT.homeFor(p);
        });
      })
      .catch(() => {});
  }
})();
