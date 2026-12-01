/* ============================================================
   GThrift — listings
   Add a listing here only after it has passed review (see rules.html).
   Fields:
     id          unique, used in the URL (listing.html?id=...)
     title       short product title
     game        game name (used for filtering)
     type        "In-game item" | "Game key" | "Top-up" | "Account"
     platform    e.g. "Steam", "PC", "Mobile"
     price       price in PKR (number)
     delivery    how the item is handed over
     description longer text
     features    list of key points
     image       optional URL or path, e.g. "assets/img/listings/gt-001.jpg"
     seller      { name, since, completedSales }  — completedSales must be real
     status      "available" | "reserved" | "sold"
     listedOn    "YYYY-MM-DD"
     sample      true = demo listing, shown with a "Sample" badge.
                 DELETE all sample listings once real ones are live.
   ============================================================ */
window.GTHRIFT_LISTINGS = [
  {
    id: "gt-001",
    title: "AK-47 | Redline (Field-Tested)",
    game: "Counter-Strike 2",
    type: "In-game item",
    platform: "Steam",
    price: 5200,
    delivery: "Steam trade offer",
    description:
      "Classic Redline skin in Field-Tested wear. Tradable now, no trade hold. Inspect link and float value shared on request before you pay.",
    features: ["Float: 0.21", "No stickers", "Tradable immediately", "Inspect link available"],
    image: "",
    seller: { name: "Hamza K.", since: "2026-11", completedSales: 0 },
    status: "available",
    listedOn: "2026-11-28",
    sample: true
  },
  {
    id: "gt-002",
    title: "AWP | Atheris (Minimal Wear)",
    game: "Counter-Strike 2",
    type: "In-game item",
    platform: "Steam",
    price: 2400,
    delivery: "Steam trade offer",
    description: "Minimal Wear Atheris with clean scope. Good budget AWP skin.",
    features: ["Float: 0.11", "Tradable immediately"],
    image: "",
    seller: { name: "Ali R.", since: "2026-11", completedSales: 0 },
    status: "available",
    listedOn: "2026-11-27",
    sample: true
  },
  {
    id: "gt-003",
    title: "Inscribed Immortal Bundle — Invoker",
    game: "Dota 2",
    type: "In-game item",
    platform: "Steam",
    price: 3800,
    delivery: "Steam trade offer",
    description:
      "Full Invoker immortal set, inscribed gem included. Screenshot from inventory provided in listing review.",
    features: ["Full set", "Inscribed gem", "Tradable"],
    image: "",
    seller: { name: "Usman T.", since: "2026-11", completedSales: 0 },
    status: "available",
    listedOn: "2026-11-26",
    sample: true
  },
  {
    id: "gt-004",
    title: "Tempered AK-47 skin",
    game: "Rust",
    type: "In-game item",
    platform: "Steam",
    price: 1500,
    delivery: "Steam trade offer",
    description: "Popular AK skin for Rust. Tradable on Steam.",
    features: ["Tradable", "Original owner"],
    image: "",
    seller: { name: "Sara M.", since: "2026-11", completedSales: 0 },
    status: "available",
    listedOn: "2026-11-25",
    sample: true
  },
  {
    id: "gt-005",
    title: "Unused Steam key — indie bundle leftover",
    game: "Various (Steam)",
    type: "Game key",
    platform: "Steam",
    price: 900,
    delivery: "Key sent via GThrift after payment confirmation",
    description:
      "Unredeemed key from a legitimately purchased bundle. Purchase proof checked during listing review.",
    features: ["Unredeemed", "Purchase proof checked", "Global region"],
    image: "",
    seller: { name: "Bilal A.", since: "2026-11", completedSales: 0 },
    status: "available",
    listedOn: "2026-11-24",
    sample: true
  },
  {
    id: "gt-006",
    title: "Team Captain hat (Unusual effect)",
    game: "Team Fortress 2",
    type: "In-game item",
    platform: "Steam",
    price: 7500,
    delivery: "Steam trade offer",
    description: "Unusual Team Captain with a common effect. Great entry unusual.",
    features: ["Unusual effect", "Tradable", "Clean history"],
    image: "",
    seller: { name: "Zain H.", since: "2026-11", completedSales: 0 },
    status: "reserved",
    listedOn: "2026-11-22",
    sample: true
  }
];
