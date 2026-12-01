/* ============================================================
   GThrift — site configuration
   Edit these values before you deploy. Nothing else needs to change.
   ============================================================ */
window.GTHRIFT_CONFIG = {
  brand: "GThrift",
  tagline: "Pakistan's thrift store for gaming items",

  // Platform commission charged to the seller on a completed sale (0.08 = 8%).
  commissionRate: 0.08,

  // WhatsApp number in international format, digits only (e.g. 923001234567).
  // TODO: replace with your team's real WhatsApp number.
  whatsappNumber: "923000000000",

  // Public support email shown on the site.
  // TODO: replace with your team's real email.
  email: "support@example.com",

  // Free form-to-email service: get a key at https://web3forms.com (takes 1 minute,
  // just enter your email). When set, every form on the site is emailed to you.
  // When left empty, forms open WhatsApp with the message pre-filled instead.
  web3formsKey: "",

  // Supabase (seller accounts, dashboard, admin panel). From your Supabase project:
  // Project Settings → API → "Project URL" and the "anon public" key.
  // The anon key is safe to put here; the database rules in supabase/schema.sql protect the data.
  // While these are empty, the site uses the static listings in listings-data.js instead.
  supabaseUrl: "",
  supabaseAnonKey: "",

  // Social links (leave "" to hide).
  social: {
    facebook: "",
    instagram: "",
    tiktok: "",
    discord: ""
  }
};
