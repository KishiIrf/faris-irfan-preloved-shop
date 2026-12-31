/* ============================================================
   FARIS IRFAN'S Preloved Shop — Catalog & Store Configuration
   All base prices are stored in MYR (RM).
   ============================================================ */

window.FIRF_CONFIG = {
  storeName: "FARIS IRFAN'S Preloved Shop",
  freeShippingThresholdMYR: 150,
  currencies: {
    MYR: { symbol: "RM", rate: 1, label: "MYR (RM)" },
    SGD: { symbol: "S$", rate: 0.30, label: "SGD (S$)" },
    USD: { symbol: "$", rate: 0.22, label: "USD ($)" }
  },
  shippingOptions: [
    {
      id: "standard",
      name: "Standard Courier",
      eta: "2–4 working days (J&T / PosLaju)",
      costMYR: 8,
      freeOverThreshold: true
    },
    {
      id: "express",
      name: "Express Next-Day",
      eta: "Next working day dispatch",
      costMYR: 15,
      freeOverThreshold: false
    },
    {
      id: "pickup",
      name: "Self-Pickup / Meetup",
      eta: "Arrange time after confirmation",
      costMYR: 0,
      freeOverThreshold: false
    }
  ],
  promoCodes: {
    FIRST10: {
      type: "percent",
      value: 10,
      minMYR: 0,
      description: "10% off your order"
    },
    PRELOVED15: {
      type: "fixed",
      value: 15,
      minMYR: 120,
      description: "RM15 off orders over RM120"
    }
  },
  fpxBanks: [
    "Maybank2u",
    "CIMB Clicks",
    "Public Bank",
    "RHB Now",
    "Hong Leong Connect",
    "Bank Islam",
    "AmBank Online",
    "BSN myBSN"
  ]
};

window.FIRF_PRODUCTS = [
  {
    id: "firf-001",
    name: "90s Washed Indigo Denim Jacket",
    brand: "Heritage Archive",
    era: "1990s",
    category: "Outerwear",
    size: "L (Boxy Fit)",
    condition: "Excellent",
    conditionScore: 9.0,
    priceMYR: 128,
    originalPriceMYR: 340,
    stock: 1,
    featuredRank: 1,
    dropDate: "2026-12-30",
    image: "assets/item-denim-jacket.jpg",
    description: "Classic mid-weight indigo trucker jacket with authentic honey-comb fading along the sleeves and vintage brass shank buttons. Softened naturally over decades without thinning.",
    flawNote: "Gentle vintage fade along collar fold and cuffs. Zero rips, stains, or missing buttons.",
    measurements: {
      Chest: "23 in (58 cm)",
      Length: "25.5 in (65 cm)",
      Shoulder: "20 in (51 cm)",
      Material: "100% Cotton Denim"
    }
  },
  {
    id: "firf-002",
    name: "Heavyweight Sage Pocket Tee",
    brand: "Workwear Co.",
    era: "Early 2000s",
    category: "Tops",
    size: "M (Relaxed)",
    condition: "Like New",
    conditionScore: 9.5,
    priceMYR: 48,
    originalPriceMYR: 125,
    stock: 2,
    featuredRank: 4,
    dropDate: "2026-12-29",
    image: "assets/item-sage-tee.jpg",
    description: "Crisp sun-washed sage cotton pocket tee in a thick 260gsm jersey. Holds a clean boxy drape that pairs effortlessly with raw denim or wide-leg cargos.",
    flawNote: "Freshly laundered and steamed. No pilling, pinholes, or stretched neckline.",
    measurements: {
      Chest: "21.5 in (54.5 cm)",
      Length: "28 in (71 cm)",
      Shoulder: "19 in (48 cm)",
      Material: "100% Heavy Cotton"
    }
  },
  {
    id: "firf-004",
    name: "Olive Wide-Leg Twill Cargo Pants",
    brand: "Utility Dept.",
    era: "Late 90s",
    category: "Bottoms",
    size: "32W x 30L",
    condition: "Excellent",
    conditionScore: 8.8,
    priceMYR: 84,
    originalPriceMYR: 220,
    stock: 1,
    featuredRank: 3,
    dropDate: "2026-12-27",
    image: "assets/item-cargo-pants.jpg",
    description: "Relaxed straight-wide cargo trousers in brushed olive cotton twill with gusseted side pockets and adjustable ankle tabs. Structured silhouette that softens with every wear.",
    flawNote: "Very faint crease mark near left hem; invisible when worn. All snaps work cleanly.",
    measurements: {
      Waist: "32 in (81 cm)",
      Inseam: "30 in (76 cm)",
      "Leg Opening": "9.2 in (23.5 cm)",
      Material: "100% Cotton Twill"
    }
  },
  {
    id: "firf-006",
    name: "Cream & Forest Retro Suede Runners",
    brand: "Court Classic",
    era: "Archive Reissue",
    category: "Footwear",
    size: "EU 42 / UK 8",
    condition: "Excellent",
    conditionScore: 9.0,
    priceMYR: 118,
    originalPriceMYR: 360,
    stock: 1,
    featuredRank: 2,
    dropDate: "2026-12-28",
    image: "assets/item-retro-sneakers.jpg",
    description: "Low-profile vintage running silhouette combining cream nylon mesh, deep forest green suede overlays, and a grippy honey gum outsole. Sanitized and ready straight out of the box.",
    flawNote: "Minimal tread wear on outer heels; suede brushed and conditioned. Fresh cotton laces installed.",
    measurements: {
      Size: "EU 42 / US 9 / UK 8",
      Insole: "27 cm",
      Outsole: "Natural Gum Rubber",
      Material: "Suede & Mesh Upper"
    }
  },
  {
    id: "firf-007",
    name: "Terracotta Corduroy Dad Cap",
    brand: "Sunday Goods",
    era: "2010s",
    category: "Accessories",
    size: "Adjustable",
    condition: "Like New",
    conditionScore: 9.8,
    priceMYR: 36,
    originalPriceMYR: 95,
    stock: 3,
    featuredRank: 6,
    dropDate: "2026-12-25",
    image: "assets/item-corduroy-cap.jpg",
    description: "Unstructured six-panel dad cap crafted in plush wide-wale terracotta corduroy with a classic curved brim and brushed brass strap adjuster.",
    flawNote: "Practically unworn deadstock condition. Sweatband spotless.",
    measurements: {
      Fit: "55–61 cm Adjustable",
      Brim: "2.8 in (7 cm)",
      Closure: "Brass Buckle Strap",
      Material: "100% Cotton Corduroy"
    }
  },
  {
    id: "firf-008",
    name: "Geometric Mustard Silk Twill Scarf",
    brand: "Maison Archive",
    era: "1980s",
    category: "Accessories",
    size: "68 × 68 cm",
    condition: "Vintage Gem",
    conditionScore: 9.2,
    priceMYR: 54,
    originalPriceMYR: 185,
    stock: 1,
    featuredRank: 5,
    dropDate: "2026-12-29",
    image: "assets/item-silk-scarf.jpg",
    description: "Mid-century inspired geometric silk twill neckerchief in mustard gold, deep navy, and warm cream. Style it at the neck, tied onto a bag handle, or as a headscarf.",
    flawNote: "Hand-rolled edges intact with soft luminous sheen. No snags or color bleed.",
    measurements: {
      Width: "68 cm (26.8 in)",
      Length: "68 cm (26.8 in)",
      Edge: "Hand-Rolled Hem",
      Material: "100% Silk Twill"
    }
  }
];
