/* ============================================================
   FARIS IRFAN'S Preloved Shop — Interactive Storefront & Checkout
   Pure client-side state persisted in localStorage.
   ============================================================ */

(function () {
  "use strict";

  const STORAGE_KEYS = {
    state: "firf_preloved_state_v1"
  };

  const CONFIG = window.FIRF_CONFIG;
  const BASE_PRODUCTS = window.FIRF_PRODUCTS;

  const DEFAULT_STATE = {
    currency: "MYR",
    category: "All",
    condition: "All",
    sort: "featured",
    search: "",
    wishlistOnly: false,
    wishlist: [],
    cart: [], // [{ id, qty, selected }]
    promoCode: null,
    shippingMethod: "standard",
    soldMap: {}, // { [productId]: soldQty }
    orders: []
  };

  let state = loadState();

  // Ephemeral checkout UI state
  let checkout = {
    step: 1, // 1: Shipping, 2: Payment, 3: Receipt, "processing": spinner
    paymentMethod: "card", // card | fpx | qr | cod
    buyNowItem: null, // Optional single-item bypass { id, qty }
    qrRef: "",
    qrSecondsLeft: 300,
    qrTimerId: null,
    lastOrder: null,
    form: {
      fullName: "",
      email: "",
      phone: "",
      address: "",
      city: "",
      stateRegion: "",
      postalCode: "",
      note: "",
      cardNumber: "",
      cardName: "",
      cardExpiry: "",
      cardCvv: "",
      fpxBank: CONFIG.fpxBanks[0]
    },
    errors: {}
  };

  let activeDetailId = null;
  let activeDetailQty = 1;
  let activeDetailView = "full"; // full | neck | texture
  let activeOverlay = null; // itemModal | checkoutModal | bagDrawer | ordersDrawer | null

  // DOM Cache
  const els = {};

  function cacheElements() {
    const ids = [
      "currencySelect",
      "openOrdersBtn",
      "ordersCountBadge",
      "wishlistFilterBtn",
      "wishlistCountBadge",
      "openBagBtn",
      "bagCountBadge",
      "heroQuickBagBtn",
      "heroBagCount",
      "statAvailable",
      "catalogCountLabel",
      "categoryTabs",
      "searchInput",
      "conditionFilter",
      "sortSelect",
      "activeFilterBar",
      "activeFilterText",
      "clearFiltersBtn",
      "productGrid",
      "catalogEmptyState",
      "emptyResetBtn",
      "footerOrdersBtn",
      "footerBagBtn",
      "footerResetDemoBtn",
      "yearNow",
      "selectionBar",
      "selectionBarCount",
      "selectionBarTotal",
      "selectionBarBagBtn",
      "selectionBarBuyBtn",
      "globalBackdrop",
      "itemModal",
      "itemModalContent",
      "bagDrawer",
      "bagDrawerSubtitle",
      "bagSelectAllRow",
      "bagSelectAllCheckbox",
      "clearBagBtn",
      "bagDrawerBody",
      "bagDrawerFooter",
      "promoInput",
      "applyPromoBtn",
      "promoMessage",
      "bagShippingSelect",
      "bagSelectedCount",
      "bagSubtotal",
      "bagDiscountRow",
      "bagPromoTag",
      "removePromoBtn",
      "bagDiscount",
      "bagShippingCost",
      "bagTotal",
      "freeShipProgress",
      "proceedCheckoutBtn",
      "checkoutModal",
      "checkoutStepper",
      "checkoutBody",
      "ordersDrawer",
      "ordersDrawerBody",
      "toastRegion"
    ];
    ids.forEach((id) => {
      els[id] = document.getElementById(id);
    });
  }

  /* ---------- Helpers ---------- */
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.state);
      if (!raw) return structuredCloneSafe(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        ...structuredCloneSafe(DEFAULT_STATE),
        ...parsed,
        soldMap: parsed.soldMap || {},
        wishlist: Array.isArray(parsed.wishlist) ? parsed.wishlist : [],
        cart: Array.isArray(parsed.cart) ? parsed.cart : [],
        orders: Array.isArray(parsed.orders) ? parsed.orders : []
      };
    } catch {
      return structuredCloneSafe(DEFAULT_STATE);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEYS.state, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }

  function structuredCloneSafe(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatMoney(amountMYR) {
    const cur = CONFIG.currencies[state.currency] || CONFIG.currencies.MYR;
    const converted = amountMYR * cur.rate;
    return `${cur.symbol}${converted.toFixed(2)}`;
  }

  function formatMoneyCompact(amountMYR) {
    const cur = CONFIG.currencies[state.currency] || CONFIG.currencies.MYR;
    const converted = amountMYR * cur.rate;
    return `${cur.symbol}${Number.isInteger(converted) ? converted : converted.toFixed(2)}`;
  }

  function getProduct(id) {
    return BASE_PRODUCTS.find((p) => p.id === id) || null;
  }

  function getRemainingStock(id) {
    const product = getProduct(id);
    if (!product) return 0;
    const sold = Number(state.soldMap[id] || 0);
    return Math.max(0, product.stock - sold);
  }

  function getCartEntry(id) {
    return state.cart.find((c) => c.id === id) || null;
  }

  function normalizeCartAgainstStock() {
    state.cart = state.cart
      .map((entry) => {
        const rem = getRemainingStock(entry.id);
        if (rem <= 0) return null;
        return {
          id: entry.id,
          qty: Math.min(Math.max(1, Number(entry.qty || 1)), rem),
          selected: entry.selected !== false
        };
      })
      .filter(Boolean);
  }

  function getCheckoutItems() {
    if (checkout.buyNowItem) {
      const product = getProduct(checkout.buyNowItem.id);
      const rem = getRemainingStock(checkout.buyNowItem.id);
      if (product && rem > 0) {
        return [
          {
            product,
            qty: Math.min(checkout.buyNowItem.qty, rem)
          }
        ];
      }
      return [];
    }
    return state.cart
      .filter((entry) => entry.selected && getRemainingStock(entry.id) > 0)
      .map((entry) => ({
        product: getProduct(entry.id),
        qty: Math.min(entry.qty, getRemainingStock(entry.id))
      }))
      .filter((item) => item.product);
  }

  function computeTotals(items, shippingId, promoCode) {
    const subtotalMYR = items.reduce((sum, item) => sum + item.product.priceMYR * item.qty, 0);
    let discountMYR = 0;
    let appliedPromo = null;

    if (promoCode && CONFIG.promoCodes[promoCode] && subtotalMYR > 0) {
      const promo = CONFIG.promoCodes[promoCode];
      if (subtotalMYR >= promo.minMYR) {
        appliedPromo = { code: promoCode, ...promo };
        if (promo.type === "percent") {
          discountMYR = (subtotalMYR * promo.value) / 100;
        } else {
          discountMYR = Math.min(promo.value, subtotalMYR);
        }
      }
    }

    const afterDiscountMYR = Math.max(0, subtotalMYR - discountMYR);
    const shippingOpt =
      CONFIG.shippingOptions.find((s) => s.id === shippingId) || CONFIG.shippingOptions[0];

    let shippingMYR = shippingOpt.costMYR;
    if (items.length === 0) {
      shippingMYR = 0;
    } else if (
      shippingOpt.freeOverThreshold &&
      afterDiscountMYR >= CONFIG.freeShippingThresholdMYR
    ) {
      shippingMYR = 0;
    }

    const totalMYR = afterDiscountMYR + shippingMYR;
    const itemCount = items.reduce((sum, item) => sum + item.qty, 0);

    return {
      itemCount,
      subtotalMYR,
      discountMYR,
      appliedPromo,
      shippingOpt,
      shippingMYR,
      totalMYR
    };
  }

  function showToast(message, type = "default") {
    const el = document.createElement("div");
    el.className = `toast ${type === "success" ? "toast-success" : type === "error" ? "toast-error" : ""}`;
    el.textContent = message;
    els.toastRegion.appendChild(el);
    window.setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.2s ease";
      window.setTimeout(() => el.remove(), 220);
    }, 2800);
  }

  function generateOrderId() {
    const year = new Date().getFullYear();
    const num = Math.floor(1000 + Math.random() * 9000);
    return `FIRF-${year}-${num}`;
  }

  function generateQrRef() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let ref = "DN";
    for (let i = 0; i < 8; i++) {
      ref += chars[Math.floor(Math.random() * chars.length)];
    }
    return ref;
  }

  function formatCardNumber(val) {
    const digits = val.replace(/\D/g, "").slice(0, 16);
    return digits.replace(/(\d{4})(?=\d)/g, "$1 ").trim();
  }

  function detectCardBrand(num) {
    const d = num.replace(/\D/g, "");
    if (/^4/.test(d)) return "VISA";
    if (/^(5[1-5]|2[2-7])/.test(d)) return "MASTERCARD";
    if (/^3[47]/.test(d)) return "AMEX";
    return "CARD";
  }

  function formatExpiry(val) {
    const d = val.replace(/\D/g, "").slice(0, 4);
    if (d.length >= 3) return `${d.slice(0, 2)}/${d.slice(2)}`;
    return d;
  }

  /* ---------- Overlays ---------- */
  function openOverlay(name) {
    closeAllOverlays(false);
    activeOverlay = name;
    els.globalBackdrop.hidden = false;
    els[name].hidden = false;
    document.body.classList.add("no-scroll");
  }

  function closeAllOverlays(stopTimer = true) {
    if (stopTimer) stopQrTimer();
    ["itemModal", "checkoutModal", "bagDrawer", "ordersDrawer"].forEach((id) => {
      if (els[id]) els[id].hidden = true;
    });
    els.globalBackdrop.hidden = true;
    document.body.classList.remove("no-scroll");
    activeOverlay = null;
    if (checkout.step === 3 && checkout.lastOrder) {
      checkout.buyNowItem = null;
    }
  }

  function stopQrTimer() {
    if (checkout.qrTimerId) {
      clearInterval(checkout.qrTimerId);
      checkout.qrTimerId = null;
    }
  }

  function startQrTimer() {
    stopQrTimer();
    checkout.qrSecondsLeft = 300;
    checkout.qrTimerId = setInterval(() => {
      checkout.qrSecondsLeft -= 1;
      if (checkout.qrSecondsLeft <= 0) {
        checkout.qrSecondsLeft = 300;
        checkout.qrRef = generateQrRef();
      }
      const timerEl = document.getElementById("qrCountdown");
      if (timerEl) {
        const mins = String(Math.floor(checkout.qrSecondsLeft / 60)).padStart(2, "0");
        const secs = String(checkout.qrSecondsLeft % 60).padStart(2, "0");
        timerEl.textContent = `${mins}:${secs}`;
      }
    }, 1000);
  }

  /* ---------- Render Header & Chrome ---------- */
  function renderHeaderAndChrome() {
    els.currencySelect.value = state.currency;

    // Free shipping announcement labels
    document.querySelectorAll("[data-free-ship-label]").forEach((node) => {
      node.textContent = formatMoneyCompact(CONFIG.freeShippingThresholdMYR);
    });

    // Hero collage dynamic prices
    document.querySelectorAll("[data-hero-price]").forEach((node) => {
      const p = getProduct(node.dataset.heroPrice);
      if (p) {
        const rem = getRemainingStock(p.id);
        node.textContent = rem === 0 ? "Sold" : formatMoneyCompact(p.priceMYR);
      }
    });

    const bagQtyTotal = state.cart.reduce((sum, entry) => sum + entry.qty, 0);
    els.bagCountBadge.textContent = String(bagQtyTotal);
    els.heroBagCount.textContent = String(bagQtyTotal);

    const wishCount = state.wishlist.length;
    els.wishlistCountBadge.textContent = String(wishCount);
    els.wishlistCountBadge.hidden = wishCount === 0;
    els.wishlistFilterBtn.classList.toggle("is-active", state.wishlistOnly);
    els.wishlistFilterBtn.setAttribute("aria-pressed", String(state.wishlistOnly));

    const orderCount = state.orders.length;
    els.ordersCountBadge.textContent = String(orderCount);
    els.ordersCountBadge.hidden = orderCount === 0;

    const availableCount = BASE_PRODUCTS.filter((p) => getRemainingStock(p.id) > 0).length;
    els.statAvailable.textContent = String(availableCount);

    // Floating quick selection bar (shows when items are selected in cart and no overlay open)
    const selectedEntries = state.cart.filter((e) => e.selected && getRemainingStock(e.id) > 0);
    const selItems = selectedEntries
      .map((e) => ({ product: getProduct(e.id), qty: e.qty }))
      .filter((i) => i.product);
    const selCount = selItems.reduce((sum, i) => sum + i.qty, 0);
    const selSubtotal = selItems.reduce((sum, i) => sum + i.product.priceMYR * i.qty, 0);

    if (selCount > 0 && !activeOverlay) {
      els.selectionBar.hidden = false;
      els.selectionBarCount.textContent = `${selCount} item${selCount === 1 ? "" : "s"} selected`;
      els.selectionBarTotal.textContent = formatMoney(selSubtotal);
    } else {
      els.selectionBar.hidden = true;
    }
  }

  /* ---------- Render Catalog ---------- */
  function getFilteredProducts() {
    const query = state.search.trim().toLowerCase();
    let list = BASE_PRODUCTS.filter((p) => {
      if (state.category !== "All" && p.category !== state.category) return false;
      if (state.condition !== "All" && p.condition !== state.condition) return false;
      if (state.wishlistOnly && !state.wishlist.includes(p.id)) return false;
      if (query) {
        const hay = `${p.name} ${p.brand} ${p.category} ${p.size} ${p.era} ${p.description} ${p.condition}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    switch (state.sort) {
      case "price-asc":
        list.sort((a, b) => a.priceMYR - b.priceMYR);
        break;
      case "price-desc":
        list.sort((a, b) => b.priceMYR - a.priceMYR);
        break;
      case "newest":
        list.sort((a, b) => b.dropDate.localeCompare(a.dropDate));
        break;
      default:
        list.sort((a, b) => a.featuredRank - b.featuredRank);
    }
    return list;
  }

  function renderCatalog() {
    // Sync category tabs
    els.categoryTabs.querySelectorAll(".tab").forEach((tab) => {
      const active = tab.dataset.category === state.category;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });

    els.conditionFilter.value = state.condition;
    els.sortSelect.value = state.sort;
    if (els.searchInput.value !== state.search) {
      els.searchInput.value = state.search;
    }

    const filtered = getFilteredProducts();
    els.catalogCountLabel.textContent = `Showing ${filtered.length} of ${BASE_PRODUCTS.length} item${BASE_PRODUCTS.length === 1 ? "" : "s"}`;

    const hasFilters =
      state.category !== "All" ||
      state.condition !== "All" ||
      state.search.trim() !== "" ||
      state.wishlistOnly;

    if (hasFilters) {
      const parts = [];
      if (state.wishlistOnly) parts.push("Saved items");
      if (state.category !== "All") parts.push(state.category);
      if (state.condition !== "All") parts.push(state.condition);
      if (state.search.trim()) parts.push(`"${state.search.trim()}"`);
      els.activeFilterText.textContent = `Filtered by: ${parts.join(" • ")}`;
      els.activeFilterBar.hidden = false;
    } else {
      els.activeFilterBar.hidden = true;
    }

    if (filtered.length === 0) {
      els.productGrid.innerHTML = "";
      els.catalogEmptyState.hidden = false;
      return;
    }

    els.catalogEmptyState.hidden = true;
    els.productGrid.innerHTML = filtered
      .map((p) => {
        const rem = getRemainingStock(p.id);
        const soldOut = rem === 0;
        const entry = getCartEntry(p.id);
        const inBag = Boolean(entry);
        const saved = state.wishlist.includes(p.id);

        const stockBadge = soldOut
          ? `<span class="pill pill-sold">Sold Out</span>`
          : inBag
          ? `<span class="pill pill-selected">✓ Selected (${entry.qty})</span>`
          : rem === 1
          ? `<span class="pill pill-stock">1-of-1</span>`
          : `<span class="pill pill-stock">${rem} left</span>`;

        return `
          <article class="product-card ${soldOut ? "is-sold" : ""} ${inBag && !soldOut ? "is-in-bag" : ""}" data-id="${escapeHtml(p.id)}">
            <div class="product-media" data-action="view" data-id="${escapeHtml(p.id)}" role="button" tabindex="0" aria-label="View details for ${escapeHtml(p.name)}">
              <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" loading="lazy" />
              <div class="card-badges">
                <span class="pill pill-condition">${escapeHtml(p.condition)} • ${p.conditionScore.toFixed(1)}</span>
                ${stockBadge}
              </div>
              <button type="button" class="wish-btn ${saved ? "is-saved" : ""}" data-action="wish" data-id="${escapeHtml(p.id)}" aria-label="${saved ? "Remove from saved" : "Save item"}" aria-pressed="${saved}">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
                </svg>
              </button>
            </div>
            <div class="product-body">
              <div class="product-meta">
                <span>${escapeHtml(p.brand)}</span>
                <span>${escapeHtml(p.era)}</span>
              </div>
              <h3 class="product-title" data-action="view" data-id="${escapeHtml(p.id)}">${escapeHtml(p.name)}</h3>
              <p class="product-size-line">Size ${escapeHtml(p.size)} • ${escapeHtml(p.category)}</p>
              <div class="product-price-row">
                <span class="price-now">${formatMoney(p.priceMYR)}</span>
                <span class="price-was">${formatMoney(p.originalPriceMYR)}</span>
              </div>
              <div class="product-actions">
                <button type="button" class="btn btn-select ${soldOut ? "btn-secondary" : inBag ? "btn-selected-state" : "btn-primary"}" data-action="quick-select" data-id="${escapeHtml(p.id)}" ${soldOut ? "disabled" : ""}>
                  ${soldOut ? "Sold Out" : inBag ? "In Bag ✓" : "Select Item"}
                </button>
                <button type="button" class="btn btn-ghost btn-view" data-action="view" data-id="${escapeHtml(p.id)}">
                  View
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  /* ---------- Item Detail Modal ---------- */
  function openItemDetail(id) {
    const product = getProduct(id);
    if (!product) return;
    activeDetailId = id;
    activeDetailQty = 1;
    activeDetailView = "full";
    renderItemDetail();
    openOverlay("itemModal");
  }

  function renderItemDetail() {
    const p = getProduct(activeDetailId);
    if (!p) return;
    const rem = getRemainingStock(p.id);
    const soldOut = rem === 0;
    const entry = getCartEntry(p.id);
    const existingQty = entry ? entry.qty : 0;
    const maxCanAdd = Math.max(0, rem - existingQty);
    const savingsPct = Math.round(((p.originalPriceMYR - p.priceMYR) / p.originalPriceMYR) * 100);
    const saved = state.wishlist.includes(p.id);
    const zoomClass =
      activeDetailView === "neck" ? "zoom-neck" : activeDetailView === "texture" ? "zoom-texture" : "";

    const specsHtml = Object.entries(p.measurements)
      .map(
        ([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`
      )
      .join("");

    els.itemModalContent.innerHTML = `
      <div class="detail-gallery">
        <div class="detail-main-image ${zoomClass}" id="detailMainImgWrap">
          <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" />
        </div>
        <div class="detail-thumbs" role="group" aria-label="Image inspection angles">
          <button type="button" class="thumb-btn ${activeDetailView === "full" ? "is-active" : ""}" data-detail-view="full">
            <img src="${escapeHtml(p.image)}" alt="Full view" />
            <span class="thumb-label">Full</span>
          </button>
          <button type="button" class="thumb-btn zoom-neck ${activeDetailView === "neck" ? "is-active" : ""}" data-detail-view="neck">
            <img src="${escapeHtml(p.image)}" alt="Upper detail zoom" />
            <span class="thumb-label">Detail</span>
          </button>
          <button type="button" class="thumb-btn zoom-texture ${activeDetailView === "texture" ? "is-active" : ""}" data-detail-view="texture">
            <img src="${escapeHtml(p.image)}" alt="Fabric texture zoom" />
            <span class="thumb-label">Fabric</span>
          </button>
        </div>
      </div>

      <div class="detail-info">
        <div class="detail-meta-row">
          <span class="pill pill-condition">${escapeHtml(p.condition)} • ${p.conditionScore.toFixed(1)}/10</span>
          <span class="pill ${soldOut ? "pill-sold" : "pill-stock"}">${soldOut ? "Sold Out" : rem === 1 ? "Only 1 available" : `${rem} in stock`}</span>
          <button type="button" class="text-link" data-detail-wish="${escapeHtml(p.id)}">${saved ? "♥ Saved" : "♡ Save"}</button>
        </div>

        <div>
          <p class="eyebrow" style="margin-bottom:6px">${escapeHtml(p.brand)} • ${escapeHtml(p.era)} • ${escapeHtml(p.category)}</p>
          <h2 id="itemModalTitle">${escapeHtml(p.name)}</h2>
        </div>

        <div class="detail-price-box">
          <span class="price-now">${formatMoney(p.priceMYR)}</span>
          <span class="price-was">${formatMoney(p.originalPriceMYR)}</span>
          <span class="savings-tag">Save ${savingsPct}% vs retail</span>
        </div>

        <p class="detail-desc">${escapeHtml(p.description)}</p>

        <div class="condition-meter">
          <div class="condition-meter-top">
            <strong>Condition Grade</strong>
            <span>${p.conditionScore.toFixed(1)} / 10 (${escapeHtml(p.condition)})</span>
          </div>
          <div class="meter-track">
            <div class="meter-fill" style="width:${(p.conditionScore / 10) * 100}%"></div>
          </div>
          <p class="flaw-note"><strong>Honest Note:</strong> ${escapeHtml(p.flawNote)}</p>
        </div>

        <dl class="specs-grid">${specsHtml}</dl>

        <div class="select-controls-row">
          <div>
            <span class="field-group-label">Size</span>
            <span class="size-chip">${escapeHtml(p.size)}</span>
          </div>
          <div>
            <span class="field-group-label">Quantity</span>
            <div class="qty-stepper">
              <button type="button" data-detail-qty="-1" ${activeDetailQty <= 1 || soldOut ? "disabled" : ""} aria-label="Decrease quantity">−</button>
              <span id="detailQtyVal">${activeDetailQty}</span>
              <button type="button" data-detail-qty="1" ${activeDetailQty >= rem || soldOut ? "disabled" : ""} aria-label="Increase quantity">+</button>
            </div>
          </div>
          ${existingQty > 0 && !soldOut ? `<span style="font-size:0.78rem;color:var(--sage);font-weight:600;align-self:flex-end;margin-bottom:8px;">Already ${existingQty} in your bag</span>` : ""}
        </div>

        <div class="detail-cta-row">
          <button type="button" class="btn btn-secondary btn-lg" id="detailAddBtn" ${soldOut || maxCanAdd === 0 ? "disabled" : ""}>
            ${soldOut ? "Sold Out" : maxCanAdd === 0 ? "Max in Bag" : "Add to Bag"}
          </button>
          <button type="button" class="btn btn-primary btn-lg" id="detailBuyNowBtn" ${soldOut ? "disabled" : ""}>
            ${soldOut ? "Unavailable" : "Buy Now"}
          </button>
        </div>
      </div>
    `;

    // Bind detail controls
    els.itemModalContent.querySelectorAll("[data-detail-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeDetailView = btn.dataset.detailView;
        renderItemDetail();
      });
    });

    els.itemModalContent.querySelector("[data-detail-wish]").addEventListener("click", () => {
      toggleWishlist(p.id);
      renderItemDetail();
    });

    els.itemModalContent.querySelectorAll("[data-detail-qty]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const delta = Number(btn.dataset.detailQty);
        activeDetailQty = Math.min(Math.max(1, activeDetailQty + delta), Math.max(1, rem));
        renderItemDetail();
      });
    });

    const addBtn = document.getElementById("detailAddBtn");
    if (addBtn) {
      addBtn.addEventListener("click", () => {
        addToBag(p.id, activeDetailQty);
        renderItemDetail();
      });
    }

    const buyNowBtn = document.getElementById("detailBuyNowBtn");
    if (buyNowBtn) {
      buyNowBtn.addEventListener("click", () => {
        checkout.buyNowItem = { id: p.id, qty: activeDetailQty };
        startCheckout();
      });
    }
  }

  /* ---------- Bag & Wishlist Actions ---------- */
  function toggleWishlist(id) {
    const idx = state.wishlist.indexOf(id);
    if (idx === -1) {
      state.wishlist.push(id);
      showToast("Saved to your wishlist", "success");
    } else {
      state.wishlist.splice(idx, 1);
      showToast("Removed from saved items");
    }
    saveState();
    renderAll();
  }

  function addToBag(id, qty = 1, openDrawerAfter = false) {
    const rem = getRemainingStock(id);
    if (rem <= 0) {
      showToast("Sorry, this piece is sold out.", "error");
      return;
    }
    const existing = getCartEntry(id);
    const product = getProduct(id);
    if (existing) {
      if (existing.qty >= rem) {
        existing.selected = true;
        saveState();
        renderAll();
        showToast(`You already selected all ${rem} available of this item.`);
        if (openDrawerAfter) openBagDrawer();
        return;
      }
      existing.qty = Math.min(existing.qty + qty, rem);
      existing.selected = true;
    } else {
      state.cart.push({ id, qty: Math.min(qty, rem), selected: true });
    }
    saveState();
    renderAll();
    showToast(`Selected "${product.name}"`, "success");
    if (openDrawerAfter) openBagDrawer();
  }

  function openBagDrawer() {
    renderBagDrawer();
    openOverlay("bagDrawer");
  }

  function renderBagDrawer() {
    normalizeCartAgainstStock();
    const totalCount = state.cart.reduce((sum, e) => sum + e.qty, 0);
    els.bagDrawerSubtitle.textContent = `${totalCount} item${totalCount === 1 ? "" : "s"} in your bag`;

    if (state.cart.length === 0) {
      els.bagSelectAllRow.hidden = true;
      els.bagDrawerFooter.hidden = true;
      els.bagDrawerBody.innerHTML = `
        <div class="drawer-empty">
          <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M6 7h12l1 13H5L6 7Z"/>
            <path d="M9 7V5a3 3 0 0 1 6 0v2"/>
          </svg>
          <h3>Your bag is empty</h3>
          <p>Browse our curated preloved finds and select the pieces you love.</p>
          <button type="button" class="btn btn-primary" data-close-drawer="bagDrawer">Start Browsing</button>
        </div>
      `;
      els.bagDrawerBody.querySelector("[data-close-drawer]").addEventListener("click", () => {
        closeAllOverlays();
      });
      return;
    }

    const allSelected = state.cart.every((e) => e.selected);
    els.bagSelectAllRow.hidden = false;
    els.bagSelectAllCheckbox.checked = allSelected;
    els.bagDrawerFooter.hidden = false;

    els.bagDrawerBody.innerHTML = state.cart
      .map((entry) => {
        const p = getProduct(entry.id);
        const rem = getRemainingStock(entry.id);
        return `
          <div class="bag-item ${entry.selected ? "is-selected" : "is-unchecked"}" data-bag-id="${escapeHtml(p.id)}">
            <input type="checkbox" class="bag-item-check" data-bag-action="toggle" data-id="${escapeHtml(p.id)}" ${entry.selected ? "checked" : ""} aria-label="Select ${escapeHtml(p.name)} for checkout" />
            <div class="bag-item-img">
              <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" />
            </div>
            <div class="bag-item-info">
              <h3>${escapeHtml(p.name)}</h3>
              <p class="bag-item-meta">${escapeHtml(p.size)} • ${escapeHtml(p.condition)}</p>
              <div class="bag-item-bottom">
                <span class="bag-item-price">${formatMoney(p.priceMYR * entry.qty)}</span>
                <div class="qty-stepper" style="height:30px;">
                  <button type="button" data-bag-action="dec" data-id="${escapeHtml(p.id)}" aria-label="Decrease quantity">−</button>
                  <span style="min-width:22px;font-size:0.8rem;">${entry.qty}</span>
                  <button type="button" data-bag-action="inc" data-id="${escapeHtml(p.id)}" ${entry.qty >= rem ? "disabled" : ""} aria-label="Increase quantity">+</button>
                </div>
              </div>
              <button type="button" class="remove-btn" data-bag-action="remove" data-id="${escapeHtml(p.id)}" style="margin-top:6px;">Remove</button>
            </div>
          </div>
        `;
      })
      .join("");

    // Bind bag item controls
    els.bagDrawerBody.querySelectorAll("[data-bag-action]").forEach((el) => {
      const action = el.dataset.bagAction;
      const id = el.dataset.id;
      if (action === "toggle") {
        el.addEventListener("change", () => {
          const entry = getCartEntry(id);
          if (entry) entry.selected = el.checked;
          saveState();
          renderAll();
        });
      } else {
        el.addEventListener("click", () => {
          const entry = getCartEntry(id);
          if (!entry) return;
          const rem = getRemainingStock(id);
          if (action === "inc") {
            entry.qty = Math.min(entry.qty + 1, rem);
          } else if (action === "dec") {
            if (entry.qty > 1) {
              entry.qty -= 1;
            } else {
              state.cart = state.cart.filter((c) => c.id !== id);
            }
          } else if (action === "remove") {
            state.cart = state.cart.filter((c) => c.id !== id);
          }
          saveState();
          renderAll();
        });
      }
    });

    // Summary calculations for SELECTED items
    const selectedItems = state.cart
      .filter((e) => e.selected)
      .map((e) => ({ product: getProduct(e.id), qty: e.qty }))
      .filter((i) => i.product);

    const totals = computeTotals(selectedItems, state.shippingMethod, state.promoCode);
    els.bagShippingSelect.value = state.shippingMethod;
    els.bagSelectedCount.textContent = String(totals.itemCount);
    els.bagSubtotal.textContent = formatMoney(totals.subtotalMYR);

    if (totals.appliedPromo && totals.discountMYR > 0) {
      els.bagDiscountRow.hidden = false;
      els.bagPromoTag.textContent = totals.appliedPromo.code;
      els.bagDiscount.textContent = `-${formatMoney(totals.discountMYR)}`;
    } else {
      els.bagDiscountRow.hidden = true;
    }

    els.bagShippingCost.textContent = totals.shippingMYR === 0 ? "Free" : formatMoney(totals.shippingMYR);
    els.bagTotal.textContent = formatMoney(totals.totalMYR);

    // Free shipping hint
    const afterDiscount = Math.max(0, totals.subtotalMYR - totals.discountMYR);
    if (selectedItems.length === 0) {
      els.freeShipProgress.textContent = "Check at least one item to proceed to payment.";
      els.proceedCheckoutBtn.disabled = true;
      els.proceedCheckoutBtn.textContent = "Select Items to Buy";
    } else {
      els.proceedCheckoutBtn.disabled = false;
      els.proceedCheckoutBtn.textContent = `Buy Selected • ${formatMoney(totals.totalMYR)}`;
      if (state.shippingMethod === "pickup") {
        els.freeShipProgress.textContent = "Self-pickup selected — no shipping fee!";
      } else if (state.shippingMethod === "standard") {
        const diff = CONFIG.freeShippingThresholdMYR - afterDiscount;
        els.freeShipProgress.textContent =
          diff <= 0
            ? "You unlocked FREE standard shipping!"
            : `Add ${formatMoney(diff)} more for free standard shipping.`;
      } else {
        els.freeShipProgress.textContent = "Next working day dispatch across Malaysia.";
      }
    }
  }

  function applyPromoCode() {
    const code = els.promoInput.value.trim().toUpperCase();
    els.promoMessage.hidden = false;
    if (!code) {
      els.promoMessage.textContent = "Please enter a promo code.";
      els.promoMessage.className = "promo-message is-error";
      return;
    }
    const promo = CONFIG.promoCodes[code];
    if (!promo) {
      els.promoMessage.textContent = `Code "${code}" not recognized. Try FIRST10 or PRELOVED15.`;
      els.promoMessage.className = "promo-message is-error";
      return;
    }
    const selectedItems = state.cart
      .filter((e) => e.selected)
      .map((e) => ({ product: getProduct(e.id), qty: e.qty }))
      .filter((i) => i.product);
    const subtotal = selectedItems.reduce((s, i) => s + i.product.priceMYR * i.qty, 0);
    if (subtotal < promo.minMYR) {
      els.promoMessage.textContent = `${code} requires a minimum order of ${formatMoney(promo.minMYR)}.`;
      els.promoMessage.className = "promo-message is-error";
      return;
    }
    state.promoCode = code;
    els.promoMessage.textContent = `Applied ${code}: ${promo.description}`;
    els.promoMessage.className = "promo-message is-success";
    els.promoInput.value = "";
    saveState();
    renderBagDrawer();
    showToast(`Promo code ${code} applied!`, "success");
  }

  /* ---------- Checkout & Payment ---------- */
  function startCheckout() {
    const items = getCheckoutItems();
    if (items.length === 0) {
      showToast("Please select at least one item to buy.", "error");
      return;
    }
    checkout.step = 1;
    checkout.errors = {};
    checkout.lastOrder = null;
    if (!checkout.qrRef) checkout.qrRef = generateQrRef();
    renderCheckout();
    openOverlay("checkoutModal");
  }

  function updateStepper() {
    const currentStep = checkout.step === "processing" ? 2 : checkout.step;
    els.checkoutStepper.querySelectorAll(".step").forEach((li) => {
      const n = Number(li.dataset.step);
      li.classList.toggle("is-active", n === currentStep);
      li.classList.toggle("is-done", n < currentStep);
    });
  }

  function buildCheckoutSidebarHtml(items, totals) {
    const listHtml = items
      .map(
        ({ product, qty }) => `
        <div class="mini-item">
          <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" />
          <div>
            <strong>${escapeHtml(product.name)}</strong>
            <span>${escapeHtml(product.size)} × ${qty}</span>
          </div>
          <div class="mini-item-price">${formatMoney(product.priceMYR * qty)}</div>
        </div>
      `
      )
      .join("");

    return `
      <aside class="checkout-sidebar">
        <h4>Order Summary (${totals.itemCount})</h4>
        <div class="mini-items-list">${listHtml}</div>
        <dl class="summary-lines">
          <div>
            <dt>Subtotal</dt>
            <dd>${formatMoney(totals.subtotalMYR)}</dd>
          </div>
          ${
            totals.discountMYR > 0
              ? `<div><dt>Promo (${escapeHtml(totals.appliedPromo.code)})</dt><dd class="discount-value">-${formatMoney(totals.discountMYR)}</dd></div>`
              : ""
          }
          <div>
            <dt>Shipping (${escapeHtml(totals.shippingOpt.name)})</dt>
            <dd>${totals.shippingMYR === 0 ? "Free" : formatMoney(totals.shippingMYR)}</dd>
          </div>
          <div class="summary-total">
            <dt>Total Due</dt>
            <dd>${formatMoney(totals.totalMYR)}</dd>
          </div>
        </dl>
      </aside>
    `;
  }

  function renderCheckout() {
    updateStepper();
    if (checkout.step === "processing") {
      stopQrTimer();
      els.checkoutBody.innerHTML = `
        <div class="processing-view">
          <div class="spinner" aria-hidden="true"></div>
          <h3>Confirming your payment...</h3>
          <p>Verifying order details with ${escapeHtml(getPaymentLabel(checkout.paymentMethod))}. Please hold on.</p>
        </div>
      `;
      return;
    }

    if (checkout.step === 3 && checkout.lastOrder) {
      stopQrTimer();
      renderReceiptView(checkout.lastOrder);
      return;
    }

    const items = getCheckoutItems();
    const totals = computeTotals(items, state.shippingMethod, state.promoCode);
    if (checkout.step === 1) {
      stopQrTimer();
      renderShippingStep(items, totals);
    } else {
      renderPaymentStep(items, totals);
    }
  }

  function renderShippingStep(items, totals) {
    const f = checkout.form;
    const err = checkout.errors;
    const isPickup = state.shippingMethod === "pickup";

    const shipOptionsHtml = CONFIG.shippingOptions
      .map((opt) => {
        const afterDisc = Math.max(0, totals.subtotalMYR - totals.discountMYR);
        const free = opt.freeOverThreshold && afterDisc >= CONFIG.freeShippingThresholdMYR;
        const priceLabel = opt.costMYR === 0 || free ? "Free" : formatMoney(opt.costMYR);
        const active = state.shippingMethod === opt.id;
        return `
          <label class="radio-card ${active ? "is-active" : ""}">
            <div class="radio-card-left">
              <input type="radio" name="shippingMethod" value="${escapeHtml(opt.id)}" ${active ? "checked" : ""} />
              <div>
                <strong>${escapeHtml(opt.name)}</strong>
                <span>${escapeHtml(opt.eta)}</span>
              </div>
            </div>
            <span class="radio-card-price">${priceLabel}</span>
          </label>
        `;
      })
      .join("");

    els.checkoutBody.innerHTML = `
      <div class="checkout-grid">
        <form class="checkout-main" id="shippingForm" novalidate>
          <h3>Buyer &amp; Delivery Details</h3>
          <p class="checkout-main-sub">Where should FARIS IRFAN'S Preloved Shop send your order?</p>

          <div class="form-grid">
            <div class="form-field full ${err.fullName ? "has-error" : ""}">
              <label for="coFullName">Full Name *</label>
              <input id="coFullName" type="text" placeholder="e.g. Aina Sofea" value="${escapeHtml(f.fullName)}" autocomplete="name" />
              ${err.fullName ? `<span class="field-error">${escapeHtml(err.fullName)}</span>` : ""}
            </div>

            <div class="form-field ${err.email ? "has-error" : ""}">
              <label for="coEmail">Email Address *</label>
              <input id="coEmail" type="email" placeholder="aina@example.com" value="${escapeHtml(f.email)}" autocomplete="email" />
              ${err.email ? `<span class="field-error">${escapeHtml(err.email)}</span>` : ""}
            </div>

            <div class="form-field ${err.phone ? "has-error" : ""}">
              <label for="coPhone">Phone Number *</label>
              <input id="coPhone" type="tel" placeholder="012-345 6789" value="${escapeHtml(f.phone)}" autocomplete="tel" />
              ${err.phone ? `<span class="field-error">${escapeHtml(err.phone)}</span>` : ""}
            </div>

            <div class="form-field full">
              <label>Delivery Method</label>
              <div class="shipping-options-grid">${shipOptionsHtml}</div>
            </div>

            ${
              isPickup
                ? `
                  <div class="form-field full ${err.address ? "has-error" : ""}">
                    <label for="coAddress">Preferred Meetup Point / Time *</label>
                    <input id="coAddress" type="text" placeholder="e.g. KL Sentral / Saturday afternoon" value="${escapeHtml(f.address)}" />
                    ${err.address ? `<span class="field-error">${escapeHtml(err.address)}</span>` : ""}
                  </div>
                `
                : `
                  <div class="form-field full ${err.address ? "has-error" : ""}">
                    <label for="coAddress">Street Address *</label>
                    <input id="coAddress" type="text" placeholder="No. 18, Jalan Melur 4" value="${escapeHtml(f.address)}" autocomplete="street-address" />
                    ${err.address ? `<span class="field-error">${escapeHtml(err.address)}</span>` : ""}
                  </div>

                  <div class="form-field ${err.city ? "has-error" : ""}">
                    <label for="coCity">City *</label>
                    <input id="coCity" type="text" placeholder="Shah Alam" value="${escapeHtml(f.city)}" autocomplete="address-level2" />
                    ${err.city ? `<span class="field-error">${escapeHtml(err.city)}</span>` : ""}
                  </div>

                  <div class="form-field ${err.postalCode ? "has-error" : ""}">
                    <label for="coPostal">Postcode *</label>
                    <input id="coPostal" type="text" placeholder="40000" value="${escapeHtml(f.postalCode)}" autocomplete="postal-code" />
                    ${err.postalCode ? `<span class="field-error">${escapeHtml(err.postalCode)}</span>` : ""}
                  </div>

                  <div class="form-field full">
                    <label for="coState">State / Region</label>
                    <input id="coState" type="text" placeholder="Selangor" value="${escapeHtml(f.stateRegion)}" autocomplete="address-level1" />
                  </div>
                `
            }

            <div class="form-field full">
              <label for="coNote">Order Note (optional)</label>
              <textarea id="coNote" placeholder="Leave at guardhouse, gift wrap note, etc.">${escapeHtml(f.note)}</textarea>
            </div>
          </div>

          <div class="checkout-actions">
            <button type="button" class="btn btn-ghost" id="coBackToBagBtn">
              ${checkout.buyNowItem ? "Cancel" : "← Back to Bag"}
            </button>
            <button type="submit" class="btn btn-primary btn-lg">Continue to Payment →</button>
          </div>
        </form>

        ${buildCheckoutSidebarHtml(items, totals)}
      </div>
    `;

    // Sync inputs live
    const syncField = (id, key) => {
      const node = document.getElementById(id);
      if (node) {
        node.addEventListener("input", () => {
          checkout.form[key] = node.value;
        });
      }
    };
    syncField("coFullName", "fullName");
    syncField("coEmail", "email");
    syncField("coPhone", "phone");
    syncField("coAddress", "address");
    syncField("coCity", "city");
    syncField("coPostal", "postalCode");
    syncField("coState", "stateRegion");
    syncField("coNote", "note");

    els.checkoutBody.querySelectorAll('input[name="shippingMethod"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        state.shippingMethod = radio.value;
        saveState();
        renderCheckout();
      });
    });

    document.getElementById("coBackToBagBtn").addEventListener("click", () => {
      if (checkout.buyNowItem) {
        checkout.buyNowItem = null;
        closeAllOverlays();
      } else {
        openBagDrawer();
      }
    });

    document.getElementById("shippingForm").addEventListener("submit", (e) => {
      e.preventDefault();
      if (validateShipping()) {
        checkout.step = 2;
        checkout.errors = {};
        renderCheckout();
      } else {
        renderCheckout();
      }
    });
  }

  function validateShipping() {
    const f = checkout.form;
    const err = {};
    if (!f.fullName.trim()) err.fullName = "Please enter your full name.";
    if (!f.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) {
      err.email = "Please enter a valid email address.";
    }
    if (!f.phone.trim() || f.phone.replace(/\D/g, "").length < 8) {
      err.phone = "Please enter a valid phone number.";
    }
    if (!f.address.trim()) {
      err.address =
        state.shippingMethod === "pickup"
          ? "Please share a preferred meetup point."
          : "Please enter your delivery address.";
    }
    if (state.shippingMethod !== "pickup") {
      if (!f.city.trim()) err.city = "City is required.";
      if (!f.postalCode.trim()) err.postalCode = "Postcode is required.";
    }
    checkout.errors = err;
    return Object.keys(err).length === 0;
  }

  function getPaymentLabel(method) {
    switch (method) {
      case "card":
        return "Credit / Debit Card";
      case "fpx":
        return `FPX (${checkout.form.fpxBank})`;
      case "qr":
        return "DuitNow QR / E-Wallet";
      case "cod":
        return "Cash on Delivery";
      default:
        return "Payment";
    }
  }

  function generateQrSvg() {
    // Crisp deterministic decorative QR-like pattern (clearly labeled as demo)
    const size = 21;
    let rects = "";
    const isFinder = (r, c) =>
      (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);

    const drawFinder = (sr, sc) => {
      rects += `<rect x="${sc}" y="${sr}" width="7" height="7" rx="0.8" fill="#231F1A"/>`;
      rects += `<rect x="${sc + 1}" y="${sr + 1}" width="5" height="5" rx="0.4" fill="#FFFFFF"/>`;
      rects += `<rect x="${sc + 2}" y="${sr + 2}" width="3" height="3" rx="0.3" fill="#231F1A"/>`;
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    let seed = 4219;
    for (let i = 0; i < checkout.qrRef.length; i++) {
      seed = (seed * 31 + checkout.qrRef.charCodeAt(i)) % 99991;
    }

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (isFinder(r, c)) continue;
        if (r === 7 && (c < 8 || c >= size - 8)) continue;
        if (c === 7 && (r < 8 || r >= size - 8)) continue;
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        if ((seed % 10) < 5) {
          rects += `<rect x="${c}" y="${r}" width="0.92" height="0.92" rx="0.15" fill="#231F1A"/>`;
        }
      }
    }
    return `<svg viewBox="0 0 ${size} ${size}" width="136" height="136" role="img" aria-label="Demo DuitNow QR code">${rects}</svg>`;
  }

  function renderPaymentStep(items, totals) {
    const f = checkout.form;
    const err = checkout.errors;
    const method = checkout.paymentMethod;

    const methodTabs = [
      { id: "card", title: "Card", sub: "Visa / Mastercard", icon: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>` },
      { id: "fpx", title: "FPX Banking", sub: "Local online bank", icon: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M2 18h20M12 3l9 5H3l9-5Z"/></svg>` },
      { id: "qr", title: "DuitNow QR", sub: "Scan & pay e-wallet", icon: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2"/></svg>` },
      { id: "cod", title: "Cash on Delivery", sub: "Pay when received", icon: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>` }
    ];

    let panelHtml = "";
    if (method === "card") {
      stopQrTimer();
      const maskedDisplay = f.cardNumber ? f.cardNumber : "•••• •••• •••• ••••";
      panelHtml = `
        <div class="card-preview-wrap">
          <div class="card-visual" id="cardVisual">
            <div class="card-face card-front">
              <div class="card-top">
                <div class="card-chip"></div>
                <span class="card-brand-label" id="cardBrandDisplay">${detectCardBrand(f.cardNumber)}</span>
              </div>
              <div class="card-number-display" id="cardNumberDisplay">${escapeHtml(maskedDisplay)}</div>
              <div class="card-bottom">
                <div>
                  <small>Card Holder</small>
                  <strong id="cardNameDisplay">${escapeHtml(f.cardName || f.fullName || "YOUR NAME")}</strong>
                </div>
                <div>
                  <small>Expires</small>
                  <strong id="cardExpiryDisplay">${escapeHtml(f.cardExpiry || "MM/YY")}</strong>
                </div>
              </div>
            </div>
            <div class="card-face card-back">
              <div class="card-stripe"></div>
              <div class="card-cvv-area">
                <span>CVV</span>
                <strong id="cardCvvDisplay">${escapeHtml(f.cardCvv || "•••")}</strong>
              </div>
            </div>
          </div>
        </div>

        <div class="form-grid">
          <div class="form-field full ${err.cardNumber ? "has-error" : ""}">
            <label for="coCardNumber">Card Number *</label>
            <input id="coCardNumber" type="text" inputmode="numeric" placeholder="4532 8910 2345 6789" value="${escapeHtml(f.cardNumber)}" maxlength="19" autocomplete="cc-number" />
            ${err.cardNumber ? `<span class="field-error">${escapeHtml(err.cardNumber)}</span>` : ""}
          </div>
          <div class="form-field full ${err.cardName ? "has-error" : ""}">
            <label for="coCardName">Name on Card *</label>
            <input id="coCardName" type="text" placeholder="${escapeHtml(f.fullName || "Name on card")}" value="${escapeHtml(f.cardName || f.fullName)}" autocomplete="cc-name" />
            ${err.cardName ? `<span class="field-error">${escapeHtml(err.cardName)}</span>` : ""}
          </div>
          <div class="form-field ${err.cardExpiry ? "has-error" : ""}">
            <label for="coCardExpiry">Expiry (MM/YY) *</label>
            <input id="coCardExpiry" type="text" inputmode="numeric" placeholder="08/29" value="${escapeHtml(f.cardExpiry)}" maxlength="5" autocomplete="cc-exp" />
            ${err.cardExpiry ? `<span class="field-error">${escapeHtml(err.cardExpiry)}</span>` : ""}
          </div>
          <div class="form-field ${err.cardCvv ? "has-error" : ""}">
            <label for="coCardCvv">CVV *</label>
            <input id="coCardCvv" type="text" inputmode="numeric" placeholder="123" value="${escapeHtml(f.cardCvv)}" maxlength="4" autocomplete="cc-csc" />
            ${err.cardCvv ? `<span class="field-error">${escapeHtml(err.cardCvv)}</span>` : ""}
          </div>
        </div>
      `;
    } else if (method === "fpx") {
      stopQrTimer();
      panelHtml = `
        <div class="info-panel">
          <div class="form-field">
            <label for="coFpxBank">Select Your Bank (FPX)</label>
            <select id="coFpxBank">
              ${CONFIG.fpxBanks
                .map(
                  (bank) => `<option value="${escapeHtml(bank)}" ${f.fpxBank === bank ? "selected" : ""}>${escapeHtml(bank)}</option>`
                )
                .join("")}
            </select>
          </div>
          <p style="margin:12px 0 0;font-size:0.83rem;">
            You will simulate an instant FPX authorization to <strong>FARIS IRFAN'S Preloved Shop</strong> for <strong>${formatMoney(totals.totalMYR)}</strong>. No bank credentials are requested in demo mode.
          </p>
        </div>
      `;
    } else if (method === "qr") {
      const mins = String(Math.floor(checkout.qrSecondsLeft / 60)).padStart(2, "0");
      const secs = String(checkout.qrSecondsLeft % 60).padStart(2, "0");
      panelHtml = `
        <div class="qr-panel">
          <div class="qr-frame">
            <span class="qr-badge">DuitNow QR (Demo)</span>
            ${generateQrSvg()}
          </div>
          <div class="qr-details">
            <h4>Scan with any banking or e-wallet app</h4>
            <p>Supports Touch 'n Go eWallet, MAE, GrabPay, Boost, and all Malaysian banking apps. Transfer exactly <strong>${formatMoney(totals.totalMYR)}</strong>, then click <em>I've Paid — Confirm Order</em>.</p>
            <div class="qr-meta-box">
              <span class="qr-ref">Ref: ${escapeHtml(checkout.qrRef)}</span>
              <button type="button" class="text-link" id="copyQrRefBtn">Copy Ref</button>
              <span class="qr-timer">Expires in <span id="qrCountdown">${mins}:${secs}</span></span>
            </div>
          </div>
        </div>
      `;
      startQrTimer();
    } else {
      stopQrTimer();
      panelHtml = `
        <div class="info-panel">
          <p style="margin:0 0 8px;"><strong>Cash on Delivery / Meetup Payment</strong></p>
          <p style="margin:0;font-size:0.84rem;">
            Prepare <strong>${formatMoney(totals.totalMYR)}</strong> in cash or instant transfer when your parcel arrives or during self-pickup. Your selected pieces will be reserved immediately.
          </p>
        </div>
      `;
    }

    const payBtnLabel =
      method === "qr"
        ? `I've Paid — Confirm (${formatMoney(totals.totalMYR)})`
        : method === "cod"
        ? `Place Order (${formatMoney(totals.totalMYR)})`
        : `Pay ${formatMoney(totals.totalMYR)}`;

    els.checkoutBody.innerHTML = `
      <div class="checkout-grid">
        <form class="checkout-main" id="paymentForm" novalidate>
          <h3>Choose Payment Method</h3>
          <p class="checkout-main-sub">All checkout flows are simulated locally — no real funds leave your account.</p>

          <div class="payment-methods" role="tablist" aria-label="Payment methods">
            ${methodTabs
              .map(
                (t) => `
                <button type="button" class="pay-tab ${method === t.id ? "is-active" : ""}" data-pay-method="${t.id}" role="tab" aria-selected="${method === t.id}">
                  <span class="pay-tab-icon">${t.icon}</span>
                  <span>
                    <strong>${escapeHtml(t.title)}</strong>
                    <small>${escapeHtml(t.sub)}</small>
                  </span>
                </button>
              `
              )
              .join("")}
          </div>

          ${panelHtml}

          <p class="secure-note">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="11" width="18" height="10" rx="2"/>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
            </svg>
            Simulated encrypted checkout • Instant receipt generated after payment
          </p>

          <div class="checkout-actions">
            <button type="button" class="btn btn-ghost" id="coBackShippingBtn">← Back to Shipping</button>
            <button type="submit" class="btn btn-accent btn-lg">${payBtnLabel}</button>
          </div>
        </form>

        ${buildCheckoutSidebarHtml(items, totals)}
      </div>
    `;

    // Bind payment tab switching
    els.checkoutBody.querySelectorAll("[data-pay-method]").forEach((btn) => {
      btn.addEventListener("click", () => {
        checkout.paymentMethod = btn.dataset.payMethod;
        checkout.errors = {};
        renderCheckout();
      });
    });

    // Bind method-specific live handlers
    if (method === "card") {
      if (!checkout.form.cardName && checkout.form.fullName) {
        checkout.form.cardName = checkout.form.fullName;
      }
      const numEl = document.getElementById("coCardNumber");
      const nameEl = document.getElementById("coCardName");
      const expEl = document.getElementById("coCardExpiry");
      const cvvEl = document.getElementById("coCardCvv");
      const cardVisual = document.getElementById("cardVisual");

      numEl.addEventListener("input", () => {
        numEl.value = formatCardNumber(numEl.value);
        checkout.form.cardNumber = numEl.value;
        document.getElementById("cardNumberDisplay").textContent =
          numEl.value || "•••• •••• •••• ••••";
        document.getElementById("cardBrandDisplay").textContent = detectCardBrand(numEl.value);
      });
      nameEl.addEventListener("input", () => {
        checkout.form.cardName = nameEl.value;
        document.getElementById("cardNameDisplay").textContent =
          nameEl.value || checkout.form.fullName || "YOUR NAME";
      });
      expEl.addEventListener("input", () => {
        expEl.value = formatExpiry(expEl.value);
        checkout.form.cardExpiry = expEl.value;
        document.getElementById("cardExpiryDisplay").textContent = expEl.value || "MM/YY";
      });
      cvvEl.addEventListener("input", () => {
        cvvEl.value = cvvEl.value.replace(/\D/g, "").slice(0, 4);
        checkout.form.cardCvv = cvvEl.value;
        document.getElementById("cardCvvDisplay").textContent = cvvEl.value || "•••";
      });
      cvvEl.addEventListener("focus", () => cardVisual.classList.add("is-flipped"));
      cvvEl.addEventListener("blur", () => cardVisual.classList.remove("is-flipped"));
    } else if (method === "fpx") {
      document.getElementById("coFpxBank").addEventListener("change", (e) => {
        checkout.form.fpxBank = e.target.value;
      });
    } else if (method === "qr") {
      document.getElementById("copyQrRefBtn").addEventListener("click", () => {
        copyText(checkout.qrRef, `Copied reference ${checkout.qrRef}`);
      });
    }

    document.getElementById("coBackShippingBtn").addEventListener("click", () => {
      checkout.step = 1;
      checkout.errors = {};
      renderCheckout();
    });

    document.getElementById("paymentForm").addEventListener("submit", (e) => {
      e.preventDefault();
      if (method === "card" && !validateCard()) {
        renderCheckout();
        return;
      }
      completePayment(items, totals);
    });
  }

  function validateCard() {
    const f = checkout.form;
    const err = {};
    const digits = f.cardNumber.replace(/\D/g, "");
    if (digits.length < 13 || digits.length > 16) {
      err.cardNumber = "Enter a valid 13–16 digit card number (any demo digits work).";
    }
    if (!f.cardName.trim()) {
      err.cardName = "Please enter the cardholder name.";
    }
    if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(f.cardExpiry)) {
      err.cardExpiry = "Use MM/YY format (e.g. 08/29).";
    }
    if (f.cardCvv.replace(/\D/g, "").length < 3) {
      err.cardCvv = "Enter a 3 or 4 digit CVV.";
    }
    checkout.errors = err;
    return Object.keys(err).length === 0;
  }

  function completePayment(items, totals) {
    checkout.step = "processing";
    renderCheckout();

    window.setTimeout(() => {
      const paymentDetail =
        checkout.paymentMethod === "card"
          ? `${detectCardBrand(checkout.form.cardNumber)} •••• ${checkout.form.cardNumber.replace(/\D/g, "").slice(-4)}`
          : checkout.paymentMethod === "fpx"
          ? `FPX Online Banking • ${checkout.form.fpxBank}`
          : checkout.paymentMethod === "qr"
          ? `DuitNow QR • Ref ${checkout.qrRef}`
          : "Cash on Delivery / Meetup";

      const order = {
        id: generateOrderId(),
        createdAt: new Date().toISOString(),
        status: checkout.paymentMethod === "cod" ? "Reserved (COD)" : "Paid",
        paymentMethod: checkout.paymentMethod,
        paymentDetail,
        customer: {
          fullName: checkout.form.fullName.trim(),
          email: checkout.form.email.trim(),
          phone: checkout.form.phone.trim(),
          address: checkout.form.address.trim(),
          city: checkout.form.city.trim(),
          stateRegion: checkout.form.stateRegion.trim(),
          postalCode: checkout.form.postalCode.trim(),
          note: checkout.form.note.trim()
        },
        shippingName: totals.shippingOpt.name,
        shippingMYR: totals.shippingMYR,
        subtotalMYR: totals.subtotalMYR,
        discountMYR: totals.discountMYR,
        promoCode: totals.appliedPromo ? totals.appliedPromo.code : null,
        totalMYR: totals.totalMYR,
        items: items.map(({ product, qty }) => ({
          id: product.id,
          name: product.name,
          size: product.size,
          qty,
          priceMYR: product.priceMYR,
          image: product.image
        }))
      };

      // Deduct inventory
      order.items.forEach((item) => {
        state.soldMap[item.id] = Number(state.soldMap[item.id] || 0) + item.qty;
      });

      // Remove purchased items from cart (if not Buy Now, or adjust stock)
      if (!checkout.buyNowItem) {
        state.cart = state.cart.filter((c) => !c.selected);
      }
      normalizeCartAgainstStock();

      // Clear single-use promo after purchase
      state.promoCode = null;
      state.orders.unshift(order);
      checkout.lastOrder = order;
      checkout.buyNowItem = null;
      checkout.qrRef = generateQrRef();
      checkout.step = 3;

      saveState();
      renderAll();
      renderCheckout();
      showToast(`Order ${order.id} confirmed!`, "success");
    }, 1250);
  }

  function renderReceiptView(order) {
    const dt = new Date(order.createdAt);
    const formattedDate = dt.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });

    const addressLines = [
      order.customer.address,
      [order.customer.postalCode, order.customer.city].filter(Boolean).join(" "),
      order.customer.stateRegion
    ]
      .filter(Boolean)
      .join(", ");

    const itemsHtml = order.items
      .map(
        (item) => `
        <div class="receipt-item-row">
          <div>
            <strong>${escapeHtml(item.name)}</strong>
            <span>Size ${escapeHtml(item.size)} × ${item.qty}</span>
          </div>
          <strong>${formatMoney(item.priceMYR * item.qty)}</strong>
        </div>
      `
      )
      .join("");

    els.checkoutBody.innerHTML = `
      <div class="receipt-view">
        <div class="receipt-banner">
          <div class="success-circle" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20 6 9 17l-5-5"/>
            </svg>
          </div>
          <h3>Thank you, ${escapeHtml(order.customer.fullName.split(" ")[0])}!</h3>
          <p>Your preloved order is confirmed and saved in <strong>My Orders</strong>.</p>
        </div>

        <div class="receipt-card">
          <dl class="receipt-meta-grid">
            <div>
              <dt>Order Reference</dt>
              <dd>${escapeHtml(order.id)}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd style="color:var(--sage);">${escapeHtml(order.status)}</dd>
            </div>
            <div>
              <dt>Date &amp; Time</dt>
              <dd>${escapeHtml(formattedDate)}</dd>
            </div>
            <div>
              <dt>Payment Method</dt>
              <dd>${escapeHtml(order.paymentDetail)}</dd>
            </div>
            <div>
              <dt>Buyer</dt>
              <dd>${escapeHtml(order.customer.fullName)} (${escapeHtml(order.customer.phone)})</dd>
            </div>
            <div>
              <dt>${order.shippingName.includes("Pickup") ? "Meetup Details" : "Ship To"}</dt>
              <dd>${escapeHtml(addressLines)}</dd>
            </div>
          </dl>

          <div class="receipt-items">${itemsHtml}</div>

          <dl class="summary-lines" style="border-top:0;padding-top:0;">
            <div>
              <dt>Subtotal</dt>
              <dd>${formatMoney(order.subtotalMYR)}</dd>
            </div>
            ${
              order.discountMYR > 0
                ? `<div><dt>Discount (${escapeHtml(order.promoCode)})</dt><dd class="discount-value">-${formatMoney(order.discountMYR)}</dd></div>`
                : ""
            }
            <div>
              <dt>Shipping (${escapeHtml(order.shippingName)})</dt>
              <dd>${order.shippingMYR === 0 ? "Free" : formatMoney(order.shippingMYR)}</dd>
            </div>
            <div class="summary-total">
              <dt>${order.paymentMethod === "cod" ? "Amount Due on Delivery" : "Total Paid"}</dt>
              <dd>${formatMoney(order.totalMYR)}</dd>
            </div>
          </dl>
        </div>

        <div class="receipt-actions">
          <button type="button" class="btn btn-secondary" id="printReceiptBtn">Print / Save Receipt</button>
          <button type="button" class="btn btn-ghost" id="receiptViewOrdersBtn">View My Orders</button>
          <button type="button" class="btn btn-primary" id="receiptContinueBtn">Continue Shopping</button>
        </div>
      </div>
    `;

    document.getElementById("printReceiptBtn").addEventListener("click", () => {
      window.print();
    });
    document.getElementById("receiptViewOrdersBtn").addEventListener("click", () => {
      openOrdersDrawer();
    });
    document.getElementById("receiptContinueBtn").addEventListener("click", () => {
      closeAllOverlays();
    });
  }

  /* ---------- Orders Drawer ---------- */
  function openOrdersDrawer() {
    renderOrdersDrawer();
    openOverlay("ordersDrawer");
  }

  function renderOrdersDrawer() {
    if (state.orders.length === 0) {
      els.ordersDrawerBody.innerHTML = `
        <div class="drawer-empty">
          <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M6 3h12l2 4v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7l2-4Z"/>
            <path d="M4 7h16"/>
          </svg>
          <h3>No orders yet</h3>
          <p>When you complete a checkout, your itemized receipts will appear here.</p>
          <button type="button" class="btn btn-primary" data-close-drawer="ordersDrawer">Browse Finds</button>
        </div>
      `;
      els.ordersDrawerBody.querySelector("[data-close-drawer]").addEventListener("click", () => {
        closeAllOverlays();
      });
      return;
    }

    els.ordersDrawerBody.innerHTML = state.orders
      .map((order) => {
        const dt = new Date(order.createdAt).toLocaleDateString(undefined, {
          year: "numeric",
          month: "short",
          day: "numeric"
        });
        const summary = order.items.map((i) => `${i.qty}× ${i.name}`).join(", ");
        return `
          <div class="order-card">
            <div class="order-card-head">
              <div>
                <strong>${escapeHtml(order.id)}</strong>
                <span>${escapeHtml(dt)} • ${escapeHtml(order.paymentDetail)}</span>
              </div>
              <span class="order-status-pill">${escapeHtml(order.status)}</span>
            </div>
            <p class="order-card-items">${escapeHtml(summary)}</p>
            <div class="order-card-foot">
              <strong>${formatMoney(order.totalMYR)}</strong>
              <button type="button" class="text-link" data-view-order="${escapeHtml(order.id)}">View Receipt</button>
            </div>
          </div>
        `;
      })
      .join("");

    els.ordersDrawerBody.querySelectorAll("[data-view-order]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = state.orders.find((o) => o.id === btn.dataset.viewOrder);
        if (found) {
          checkout.lastOrder = found;
          checkout.step = 3;
          renderCheckout();
          openOverlay("checkoutModal");
        }
      });
    });
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => showToast(successMsg, "success"))
        .catch(() => showToast(text));
    } else {
      showToast(successMsg, "success");
    }
  }

  function resetFilters() {
    state.category = "All";
    state.condition = "All";
    state.sort = "featured";
    state.search = "";
    state.wishlistOnly = false;
    saveState();
    renderAll();
  }

  function resetDemoStore() {
    if (!window.confirm("Reset demo store? This restores all sold-out items and clears your bag & order history.")) {
      return;
    }
    state = structuredCloneSafe(DEFAULT_STATE);
    saveState();
    renderAll();
    showToast("Demo store reset — all items back in stock!", "success");
  }

  /* ---------- Full Render ---------- */
  function renderAll() {
    normalizeCartAgainstStock();
    renderHeaderAndChrome();
    renderCatalog();
    if (activeOverlay === "bagDrawer") {
      renderBagDrawer();
    } else if (activeOverlay === "ordersDrawer") {
      renderOrdersDrawer();
    }
  }

  /* ---------- Events ---------- */
  function bindEvents() {
    els.yearNow.textContent = String(new Date().getFullYear());

    els.currencySelect.addEventListener("change", () => {
      state.currency = els.currencySelect.value;
      saveState();
      renderAll();
      if (activeOverlay === "itemModal") renderItemDetail();
      if (activeOverlay === "checkoutModal") renderCheckout();
    });

    // Nav quick category links
    document.querySelectorAll("[data-nav-cat]").forEach((link) => {
      link.addEventListener("click", () => {
        state.category = link.dataset.navCat;
        state.wishlistOnly = false;
        saveState();
        renderAll();
      });
    });

    // Hero collage clickable items
    document.querySelectorAll("[data-hero-item]").forEach((card) => {
      card.addEventListener("click", () => {
        openItemDetail(card.dataset.heroItem);
      });
    });

    // Category tabs
    els.categoryTabs.querySelectorAll(".tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        state.category = tab.dataset.category;
        saveState();
        renderCatalog();
      });
    });

    els.searchInput.addEventListener("input", () => {
      state.search = els.searchInput.value;
      renderCatalog();
    });

    els.conditionFilter.addEventListener("change", () => {
      state.condition = els.conditionFilter.value;
      renderCatalog();
    });

    els.sortSelect.addEventListener("change", () => {
      state.sort = els.sortSelect.value;
      renderCatalog();
    });

    els.clearFiltersBtn.addEventListener("click", resetFilters);
    els.emptyResetBtn.addEventListener("click", resetFilters);

    els.wishlistFilterBtn.addEventListener("click", () => {
      state.wishlistOnly = !state.wishlistOnly;
      renderAll();
      document.getElementById("catalog").scrollIntoView({ behavior: "smooth", block: "start" });
    });

    els.openBagBtn.addEventListener("click", openBagDrawer);
    els.heroQuickBagBtn.addEventListener("click", openBagDrawer);
    els.footerBagBtn.addEventListener("click", openBagDrawer);
    els.selectionBarBagBtn.addEventListener("click", openBagDrawer);

    els.selectionBarBuyBtn.addEventListener("click", () => {
      checkout.buyNowItem = null;
      startCheckout();
    });

    els.openOrdersBtn.addEventListener("click", openOrdersDrawer);
    els.footerOrdersBtn.addEventListener("click", openOrdersDrawer);
    els.footerResetDemoBtn.addEventListener("click", resetDemoStore);

    // Promo chips copy
    document.querySelectorAll("[data-copy-code]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = btn.dataset.copyCode;
        els.promoInput.value = code;
        copyText(code, `Copied "${code}" — paste or apply it in your bag!`);
      });
    });

    // Product grid delegation
    els.productGrid.addEventListener("click", (e) => {
      const target = e.target.closest("[data-action]");
      if (!target) return;
      const action = target.dataset.action;
      const id = target.dataset.id;
      if (action === "view") {
        openItemDetail(id);
      } else if (action === "wish") {
        e.stopPropagation();
        toggleWishlist(id);
      } else if (action === "quick-select") {
        e.stopPropagation();
        const existing = getCartEntry(id);
        if (existing) {
          openBagDrawer();
        } else {
          addToBag(id, 1, false);
        }
      }
    });

    els.productGrid.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const target = e.target.closest('.product-media[data-action="view"]');
      if (!target) return;
      e.preventDefault();
      openItemDetail(target.dataset.id);
    });

    // Bag controls
    els.bagSelectAllCheckbox.addEventListener("change", () => {
      const checked = els.bagSelectAllCheckbox.checked;
      state.cart.forEach((entry) => {
        entry.selected = checked;
      });
      saveState();
      renderAll();
    });

    els.clearBagBtn.addEventListener("click", () => {
      state.cart = [];
      state.promoCode = null;
      els.promoMessage.hidden = true;
      saveState();
      renderAll();
      showToast("Bag cleared");
    });

    els.applyPromoBtn.addEventListener("click", applyPromoCode);
    els.promoInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        applyPromoCode();
      }
    });

    els.removePromoBtn.addEventListener("click", () => {
      state.promoCode = null;
      els.promoMessage.hidden = true;
      saveState();
      renderBagDrawer();
      showToast("Promo code removed");
    });

    els.bagShippingSelect.addEventListener("change", () => {
      state.shippingMethod = els.bagShippingSelect.value;
      saveState();
      renderBagDrawer();
    });

    els.proceedCheckoutBtn.addEventListener("click", () => {
      checkout.buyNowItem = null;
      startCheckout();
    });

    // Overlay close triggers
    els.globalBackdrop.addEventListener("click", () => closeAllOverlays());
    document.querySelectorAll("[data-close-modal], [data-close-drawer]").forEach((btn) => {
      btn.addEventListener("click", () => closeAllOverlays());
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && activeOverlay) {
        closeAllOverlays();
      }
    });
  }

  /* ---------- Init ---------- */
  function init() {
    cacheElements();
    bindEvents();
    renderAll();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
