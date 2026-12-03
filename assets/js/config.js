/* ============================================================
   GThrift — site configuration
   Edit these values before you deploy. Nothing else needs to change.
   ============================================================ */
const localDemo = ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
window.GTHRIFT_CONFIG = {
  brand: "GThrift",
  tagline: "Pakistan's thrift store for gaming items",

  // Platform commission charged to the seller on a completed sale (0.08 = 8%).
  commissionRate: 0.08,

  // WhatsApp number in international format, digits only (e.g. 923001234567).
  whatsappNumber: "923330522006",

  // Public support email shown on the site. Leave "" to hide it until you have one.
  email: "",

  // Free form-to-email service: get a key at https://web3forms.com (takes 1 minute,
  // just enter your email). When set, every form on the site is emailed to you.
  // When left empty, forms open WhatsApp with the message pre-filled instead.
  web3formsKey: "",

  // Supabase (seller accounts, dashboard, admin panel). From your Supabase project:
  // Project URL and the publishable (or "anon public") key — never the secret/service_role key.
  // The publishable key is safe to put here; the database rules in supabase/schema.sql protect the data.
  // While these are empty, the site uses the static listings in listings-data.js instead.
  supabaseUrl: localDemo ? "" : "https://wowcgagqkmjsnwigivtu.supabase.co",
  supabaseAnonKey: localDemo ? "" : "sb_publishable_2QvBHW7q4AoaIG0pZ7QD3A_fp_w9wC1",

  // Social links (leave "" to hide).
  social: {
    facebook: "",
    instagram: "https://www.instagram.com/gthrift_23?gwpx=MXF2d2VvbHpuYzZhOQ==",
    tiktok: "",
    discord: ""
  }
};
