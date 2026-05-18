(() => {
  const STORAGE_KEY = "domner_favorites_v2";
  const LEGACY_STORAGE_KEY = "domner_favorites_v1";

  const NAME_ALIASES = new Map([
    ["mt. fuji", "mount fuji"],
    ["machu pichu", "machu picchu"],
    ["fiordland n.park", "fiordland national park"],
    ["fiordland n. park", "fiordland national park"],
    ["galÃ¡pagos island", "galÃ¡pagos islands"],
  ]);

  function normalizeText(value) {
    return String(value || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
  }

  function normalizeNameForLookup(name) {
    const normalized = normalizeText(name);
    return NAME_ALIASES.get(normalized) ?? normalized;
  }

  function getDestinations() {
    const list = window.DOMNER_DESTINATIONS;
    return Array.isArray(list) ? list : [];
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === "object") {
        const ids = Array.isArray(parsed.ids) ? parsed.ids : [];
        const meta = parsed.meta && typeof parsed.meta === "object" ? parsed.meta : {};
        return {
          ids: ids.map((v) => Number(v)).filter((n) => Number.isFinite(n)),
          meta,
        };
      }
    } catch {
      // fall through
    }

    // Legacy migrate: previous versions stored just an array of ids.
    try {
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      const legacyParsed = legacyRaw ? JSON.parse(legacyRaw) : [];
      const ids = Array.isArray(legacyParsed)
        ? legacyParsed.map((v) => Number(v)).filter((n) => Number.isFinite(n))
        : [];
      const store = { ids, meta: {} };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
      return store;
    } catch {
      return { ids: [], meta: {} };
    }
  }

  function saveStore(store) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  }

  function getFavorites() {
    return new Set(loadStore().ids);
  }

  function isFavorite(id) {
    return getFavorites().has(Number(id));
  }

  function setFavorite(id, shouldFavorite, metaUpdate) {
    const store = loadStore();
    const favorites = new Set(store.ids);
    const numericId = Number(id);
    if (!Number.isFinite(numericId)) return;
    if (shouldFavorite) favorites.add(numericId);
    else favorites.delete(numericId);

    if (shouldFavorite && metaUpdate && typeof metaUpdate === "object") {
      store.meta[String(numericId)] = {
        image: metaUpdate.image || "",
        href: metaUpdate.href || "",
        name: metaUpdate.name || "",
        location: metaUpdate.location || "",
      };
    }
    if (!shouldFavorite) {
      delete store.meta[String(numericId)];
    }

    store.ids = Array.from(favorites);
    saveStore(store);
    window.dispatchEvent(new CustomEvent("domner:favorites-changed", { detail: { id: numericId } }));
  }

  function toggleFavorite(id, metaUpdate) {
    setFavorite(id, !isFavorite(id), metaUpdate);
  }

  function findDestinationIdByName(name) {
    const needle = normalizeNameForLookup(name);
    if (!needle) return null;

    for (const d of getDestinations()) {
      if (normalizeNameForLookup(d.name) === needle) return d.id;
    }
    return null;
  }

  function getCardName(cardEl) {
    const nameEl =
      cardEl.querySelector(".text p") ||
      cardEl.querySelector("h3") ||
      cardEl.querySelector(".iden p") ||
      cardEl.querySelector("p");
    return nameEl ? nameEl.textContent : "";
  }

  function getCardMeta(cardEl) {
    const img = cardEl.querySelector("img");
    const a = cardEl.querySelector("a");
    const textPs = cardEl.querySelectorAll(".text p");
    return {
      image: img ? img.getAttribute("src") || "" : "",
      href: a ? a.getAttribute("href") || "" : "",
      name: textPs[0] ? textPs[0].textContent : getCardName(cardEl),
      location: textPs[1] ? textPs[1].textContent : "",
    };
  }

  function ensureFavButton(cardEl, destinationId) {
    cardEl.dataset.destinationId = String(destinationId);
    cardEl.classList.add("has-fav");

    let btn = cardEl.querySelector("button.fav-toggle");
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = "fav-toggle";
      btn.setAttribute("aria-label", "Toggle favorite");
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleFavorite(destinationId, getCardMeta(cardEl));
        syncFavButton(btn, destinationId);
      });
      cardEl.appendChild(btn);
    }

    syncFavButton(btn, destinationId);
  }

  function syncFavButton(btn, destinationId) {
    const fav = isFavorite(destinationId);
    btn.classList.toggle("is-favorite", fav);
    btn.title = fav ? "Remove from Favorite" : "Add to Favorite";
    btn.textContent = fav ? "♥" : "♡";
  }

  function wireFavoriteToggles() {
    const allCards = document.querySelectorAll(".des-card, .card");
    allCards.forEach((card) => {
      if (card.querySelector("img[alt='Add']")) return; // skip "Add" tile on favorites page
      if (card.matches(".card") && card.querySelector(".iden")) return; // skip country cards on search2

      const name = getCardName(card);
      const destinationId = findDestinationIdByName(name);
      if (!destinationId) return;
      ensureFavButton(card, destinationId);
    });
  }

  function resolveAssetForDestination(destination) {
    const fallbackImage = "Images/Home-p.jpg";
    const store = loadStore();
    const meta = store.meta[String(destination.id)] || {};
    return {
      image: meta.image || fallbackImage,
      href: meta.href || "",
      name: meta.name || destination.name,
      location: meta.location || destination.location,
    };
  }

  function renderFavoritesPage() {
    const container = document.querySelector("[data-favorites-container]");
    if (!container) return;

    const favorites = getFavorites();
    const destinations = getDestinations();
    const favoriteDestinations = destinations.filter((d) => favorites.has(Number(d.id)));

    container.innerHTML = "";

    if (favoriteDestinations.length === 0) {
      const empty = document.createElement("div");
      empty.className = "favorites-empty";
      empty.innerHTML =
        "<p style=\"font-size:20px; font-weight:600; margin-left:10px;\">No favorites yet.</p>" +
        "<p style=\"margin-left:10px; margin-top:-10px; color:#444;\">Go to Category or Search and tap ♡ to save destinations.</p>";
      container.appendChild(empty);
      return;
    }

    for (const d of favoriteDestinations) {
      const { image, href, name, location } = resolveAssetForDestination(d);

      const card = document.createElement("div");
      card.className = "des-card";
      card.innerHTML = `
        <a href="${href}">
          <img src="${image}" alt="${name}">
          <div class="text">
            <p style="font-size: 18px; font-weight: 600;">${name}</p>
            <p style="font-size: 15px; margin-top: -20px; color: #282727;">${location}</p>
            <div class="fav">
              <img src="Images/Heart.png" alt="Heart">
              <p>Favorite</p>
            </div>
          </div>
        </a>
      `;

      container.appendChild(card);

      ensureFavButton(card, d.id);
    }
  }

  function init() {
    wireFavoriteToggles();
    renderFavoritesPage();
    window.addEventListener("domner:favorites-changed", () => {
      wireFavoriteToggles();
      renderFavoritesPage();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  window.DOMNER_FAVORITES = {
    getFavorites,
    isFavorite,
    setFavorite,
    toggleFavorite,
  };
})();
