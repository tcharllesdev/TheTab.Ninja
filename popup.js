const FALLBACK_ICON_SVG =
  "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHZpZXdCb3g9IjAgMCAzMiAzMiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iNCIgZmlsbD0iIzQ1NmJmNiIvPgo8cGF0aCBkPSJNOCAxMkgxNlY4SDE4VjEySDI0VjE0SDI0VjIwSDI0VjI0SDhWMjBIOFYxNEg4VjEyWiIgZmlsbD0id2hpdGUiLz4KPC9zdmc+";

const LAST_COLLECTION_KEY = "popupLastCollectionId";

document.addEventListener("DOMContentLoaded", () => {
  const els = {
    activeSpaceLabel: document.getElementById("activeSpaceLabel"),
    openHomeBtn: document.getElementById("openHomeBtn"),
    openNewHomeTabBtn: document.getElementById("openNewHomeTabBtn"),
    tabPreviewCard: document.getElementById("tabPreviewCard"),
    tabFavicon: document.getElementById("tabFavicon"),
    bookmarkTitleInput: document.getElementById("bookmarkTitleInput"),
    tabUrlDisplay: document.getElementById("tabUrlDisplay"),
    tabBadges: document.getElementById("tabBadges"),
    homeContextCard: document.getElementById("homeContextCard"),
    homeStats: document.getElementById("homeStats"),
    pickerSection: document.getElementById("pickerSection"),
    popupBreadcrumbSpace: document.getElementById("popupBreadcrumbSpace"),
    popupBreadcrumbCollection: document.getElementById("popupBreadcrumbCollection"),
    collectionSearchInput: document.getElementById("collectionSearchInput"),
    clearSearchBtn: document.getElementById("clearSearchBtn"),
    collectionsList: document.getElementById("collectionsList"),
    popupFooter: document.getElementById("popupFooter"),
    closeTabToggle: document.getElementById("closeTabToggle"),
    inlineError: document.getElementById("inlineError"),
    saveTabButton: document.getElementById("saveTabButton"),
    saveBtnText: document.getElementById("saveBtnText"),
    successOverlay: document.getElementById("successOverlay"),
    successTitle: document.getElementById("successTitle"),
    successSubtitle: document.getElementById("successSubtitle"),
    successHomeBtn: document.getElementById("successHomeBtn"),
  };

  const state = {
    data: loadBookmarkData(),
    currentTab: null,
    selectedCollectionId: null, // where Enter and the button save to
    chosenCollectionId: null, // last explicit choice, restored when the search is cleared
    focusedIndex: -1,
    visibleEntries: [],
    closeTimerId: null,
    hasSaved: false,
  };

  applyTheme(state.data);
  const activeSpace = resolveActiveSpace(state.data);
  els.activeSpaceLabel.textContent = `Space: ${activeSpace}`;
  els.closeTabToggle.checked = Boolean(state.data.closeWhenSaveTab);

  // Wire mandatory Home buttons
  els.openHomeBtn.addEventListener("click", openExtensionHome);
  els.openNewHomeTabBtn.addEventListener("click", openExtensionHome);
  els.successHomeBtn.addEventListener("click", openExtensionHome);

  // Persist close-tab toggle changes immediately
  els.closeTabToggle.addEventListener("change", () => {
    updateStoredData((data) => {
      data.closeWhenSaveTab = els.closeTabToggle.checked;
    });
  });

  // Search & clear controls
  els.collectionSearchInput.addEventListener("input", handleSearchChange);

  els.clearSearchBtn.addEventListener("click", () => {
    els.collectionSearchInput.value = "";
    handleSearchChange();
    els.collectionSearchInput.focus();
  });

  // On the whole popup, so that the keys work wherever the last click was
  document.addEventListener("keydown", handleKeydown);
  // Clicking a collection keeps the cursor in the field being typed in
  els.collectionsList.addEventListener("mousedown", (event) => {
    if (event.target.closest(".collection-item")) event.preventDefault();
  });
  els.bookmarkTitleInput.addEventListener("input", clearInlineError);
  els.saveTabButton.addEventListener("click", handlePrimarySave);

  // Query active tab
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const activeTab = tabs && tabs[0] ? tabs[0] : null;
    state.currentTab = activeTab;

    if (!activeTab || isExtensionHomeUrl(activeTab.url)) {
      renderHomeContextState();
      return;
    }

    renderCurrentTabPreview(activeTab);
    preselectInitialCollection();
    renderCollections();
    els.collectionSearchInput.focus();
  });

  function openExtensionHome() {
    if (state.closeTimerId) {
      clearTimeout(state.closeTimerId);
      state.closeTimerId = null;
    }
    chrome.tabs.create({ url: chrome.runtime.getURL("bm.html"), active: true }, () => {
      window.close();
    });
  }

  function renderHomeContextState() {
    els.tabPreviewCard.hidden = true;
    els.pickerSection.hidden = true;
    els.popupFooter.hidden = true;
    els.homeContextCard.hidden = false;
    els.openNewHomeTabBtn.hidden = false;

    const activeCollections = getActiveCollections();
    const totalBookmarks = activeCollections.reduce((sum, col) => {
      const count = (col.bookmarks || []).filter((b) => !b.deleted).length;
      return sum + count;
    }, 0);
    const activeSpacesCount = getActiveSpacesCount(state.data);

    els.homeStats.replaceChildren(
      createStatChip(`${activeSpacesCount} ${activeSpacesCount === 1 ? "Space" : "Spaces"}`),
      createStatChip(`${activeCollections.length} ${activeCollections.length === 1 ? "Collection" : "Collections"}`),
      createStatChip(`${totalBookmarks} ${totalBookmarks === 1 ? "Bookmark" : "Bookmarks"}`)
    );
  }

  function renderCurrentTabPreview(tab) {
    const safeIcon = getSafeIconUrl(tab.favIconUrl, tab.url);
    els.tabFavicon.src = safeIcon;
    els.tabFavicon.onerror = () => {
      els.tabFavicon.onerror = null;
      els.tabFavicon.src = FALLBACK_ICON_SVG;
    };

    els.bookmarkTitleInput.value = (tab.title || "").trim() || formatDisplayUrl(tab.url);
    els.tabUrlDisplay.textContent = formatDisplayUrl(tab.url);
    els.tabUrlDisplay.title = tab.url || "";

    const matchingCollections = getCollectionsContainingUrl(tab.url);
    els.tabBadges.replaceChildren();
    if (matchingCollections.length > 0) {
      const names = matchingCollections.slice(0, 2).map((c) => c.name || "Unnamed");
      const extra = matchingCollections.length > 2 ? ` +${matchingCollections.length - 2}` : "";
      const pill = document.createElement("span");
      pill.className = "status-pill is-saved";
      pill.textContent = `Already saved in: ${names.join(", ")}${extra}`;
      els.tabBadges.appendChild(pill);
      els.tabBadges.hidden = false;
    } else {
      els.tabBadges.hidden = true;
    }
  }

  function getActiveCollections() {
    return (state.data.collections || []).filter((c) => !c.deleted);
  }

  function getSortedCollections() {
    const collections = getActiveCollections();
    const lastId = localStorage.getItem(LAST_COLLECTION_KEY);

    return [...collections].sort((a, b) => {
      const aInSpace = Array.isArray(a.spaces) && a.spaces.includes(activeSpace);
      const bInSpace = Array.isArray(b.spaces) && b.spaces.includes(activeSpace);

      if (a.id === lastId && b.id !== lastId) return -1;
      if (b.id === lastId && a.id !== lastId) return 1;
      if (aInSpace && !bInSpace) return -1;
      if (!aInSpace && bInSpace) return 1;

      const posA = typeof a.position === "number" ? a.position : Number.MAX_SAFE_INTEGER;
      const posB = typeof b.position === "number" ? b.position : Number.MAX_SAFE_INTEGER;
      if (posA !== posB) return posA - posB;

      return (a.name || "").localeCompare(b.name || "");
    });
  }

  function preselectInitialCollection() {
    const sorted = getSortedCollections();
    if (sorted.length === 0) {
      state.selectedCollectionId = null;
      return;
    }

    const lastId = localStorage.getItem(LAST_COLLECTION_KEY);
    const lastMatch = sorted.find((c) => c.id === lastId);
    state.selectedCollectionId = lastMatch ? lastMatch.id : sorted[0].id;
    state.chosenCollectionId = state.selectedCollectionId;
  }

  // While searching, the first result is the selected one, so Enter saves where the list shows
  function handleSearchChange() {
    clearInlineError();
    const query = els.collectionSearchInput.value;
    els.clearSearchBtn.hidden = query.length === 0;
    if (query.trim()) {
      state.focusedIndex = 0;
    } else {
      state.focusedIndex = -1;
      state.selectedCollectionId = state.chosenCollectionId;
    }
    renderCollections();
  }

  function renderCollections() {
    const query = els.collectionSearchInput.value.trim();
    const normalizedQuery = normalizeText(query);
    const words = normalizedQuery.split(/\s+/);
    const hasAllWords = (text) => words.every((word) => text.includes(word));
    const sorted = getSortedCollections();

    // Best match first: exact name, part of the name, then space name
    const getMatchRank = (col) => {
      const name = normalizeText(col.name).trim();
      if (name === normalizedQuery) return 0;
      if (hasAllWords(name)) return 1;
      const spaceMatch = Array.isArray(col.spaces)
        ? col.spaces.some((sp) => hasAllWords(normalizeText(String(sp))))
        : false;
      return spaceMatch ? 2 : Infinity;
    };
    const filtered = normalizedQuery
      ? sorted
          .filter((col) => getMatchRank(col) < Infinity)
          .sort((a, b) => getMatchRank(a) - getMatchRank(b))
      : sorted;

    const exactMatch = sorted.some(
      (col) => (col.name || "").trim().toLowerCase() === query.toLowerCase()
    );

    const entries = filtered.map((col) => ({ type: "existing", collection: col }));
    if (query.length > 0 && !exactMatch) {
      entries.push({ type: "create", name: query });
    }

    state.visibleEntries = entries;

    if (state.focusedIndex >= entries.length) {
      state.focusedIndex = entries.length - 1;
    }
    syncSelectionWithFocus();

    els.collectionsList.replaceChildren();

    if (entries.length === 0) {
      const emptyEl = document.createElement("div");
      emptyEl.className = "empty-list-msg";
      emptyEl.textContent =
        sorted.length === 0
          ? "No collections yet. Type a name above to create one."
          : "No matching collections.";
      els.collectionsList.appendChild(emptyEl);
      updateSaveButtonState();
      return;
    }

    const currentUrl = state.currentTab ? state.currentTab.url : "";

    entries.forEach((entry, index) => {
      if (entry.type === "create") {
        els.collectionsList.appendChild(createNewCollectionRow(entry.name, index));
      } else {
        els.collectionsList.appendChild(
          createCollectionRow(entry.collection, index, currentUrl)
        );
      }
    });

    updateSaveButtonState();
  }

  function createCollectionRow(collection, index, currentUrl) {
    const isSelected = collection.id === state.selectedCollectionId;
    const isFocused = index === state.focusedIndex;
    const activeBookmarks = (collection.bookmarks || []).filter((b) => !b.deleted);
    const hasCurrentUrl =
      Boolean(currentUrl) && activeBookmarks.some((b) => b.url === currentUrl);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "collection-item";
    button.tabIndex = -1; // reached with the arrow keys
    if (isSelected) button.classList.add("is-selected");
    if (isFocused) button.classList.add("is-focused");
    button.setAttribute("role", "option");
    button.setAttribute("aria-selected", String(isSelected));

    const left = document.createElement("div");
    left.className = "collection-item-left";
    left.appendChild(createFolderSvg());

    const nameEl = document.createElement("span");
    nameEl.className = "collection-name";
    nameEl.textContent = collection.name || "Unnamed";
    left.appendChild(nameEl);

    if (hasCurrentUrl) {
      const dot = document.createElement("span");
      dot.className = "saved-dot";
      dot.title = "Current tab is already in this collection";
      left.appendChild(dot);
    }

    const right = document.createElement("div");
    right.className = "collection-item-right";

    const spaces = Array.isArray(collection.spaces) && collection.spaces.length > 0
      ? collection.spaces
      : ["Bookmarks"];
    const primarySpace = spaces.includes(activeSpace) ? activeSpace : spaces[0];
    const spaceTag = document.createElement("span");
    spaceTag.className = "space-tag";
    spaceTag.textContent = spaces.length > 1 ? `${primarySpace} +${spaces.length - 1}` : primarySpace;
    right.appendChild(spaceTag);

    const countTag = document.createElement("span");
    countTag.className = "count-tag";
    countTag.textContent = String(activeBookmarks.length);
    right.appendChild(countTag);

    if (isSelected) {
      right.appendChild(createCheckSvg());
    }

    button.append(left, right);

    button.addEventListener("click", () => {
      clearInlineError();
      state.focusedIndex = index;
      renderCollections();
      state.chosenCollectionId = collection.id;
    });

    button.addEventListener("dblclick", () => {
      state.selectedCollectionId = collection.id;
      saveToExistingCollection(collection);
    });

    return button;
  }

  function createNewCollectionRow(name, index) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "collection-item is-create";
    button.tabIndex = -1; // reached with the arrow keys
    if (index === state.focusedIndex) button.classList.add("is-focused");
    button.setAttribute("role", "option");

    const left = document.createElement("div");
    left.className = "collection-item-left";
    left.appendChild(createPlusSvg());

    const nameEl = document.createElement("span");
    nameEl.className = "collection-name";
    nameEl.textContent = `Create "${name}"`;
    left.appendChild(nameEl);

    const right = document.createElement("div");
    right.className = "collection-item-right";
    const spaceTag = document.createElement("span");
    spaceTag.className = "space-tag";
    spaceTag.textContent = `in ${activeSpace}`;
    right.appendChild(spaceTag);

    button.append(left, right);

    button.addEventListener("click", () => {
      createAndSaveCollection(name);
    });

    return button;
  }

  function handleKeydown(event) {
    // isComposing: the key belongs to an accent or character still being typed
    if (els.pickerSection.hidden || state.hasSaved || event.isComposing) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      moveFocus(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter") {
      if (event.target.closest("button")) return; // a focused button does its own action
      event.preventDefault();
      handlePrimarySave();
    } else if (event.key === "Escape" && els.collectionSearchInput.value.length > 0) {
      event.preventDefault();
      els.collectionSearchInput.value = "";
      handleSearchChange();
    }
  }

  // Starts from the selected collection, so that the first key press already moves
  function moveFocus(step) {
    const count = state.visibleEntries.length;
    if (count === 0) return;

    const current =
      state.focusedIndex >= 0
        ? state.focusedIndex
        : state.visibleEntries.findIndex(
            (entry) => entry.collection?.id === state.selectedCollectionId
          );
    state.focusedIndex =
      current < 0 && step < 0 ? count - 1 : (current + step + count) % count;
    renderCollections();
    state.chosenCollectionId = state.selectedCollectionId;
    scrollFocusedIntoView();
  }

  function syncSelectionWithFocus() {
    const entry = state.visibleEntries[state.focusedIndex];
    if (entry && entry.type === "existing") {
      state.selectedCollectionId = entry.collection.id;
    }
  }

  function scrollFocusedIntoView() {
    const focusedEl = els.collectionsList.querySelector(".is-focused");
    if (focusedEl) {
      focusedEl.scrollIntoView({ block: "nearest" });
    }
  }

  function updateSaveButtonState() {
    const query = els.collectionSearchInput.value.trim();
    const selected = getActiveCollections().find(
      (c) => c.id === state.selectedCollectionId
    );
    const focusedEntry =
      state.focusedIndex >= 0 ? state.visibleEntries[state.focusedIndex] : null;

    if (focusedEntry && focusedEntry.type === "create") {
      els.saveTabButton.disabled = false;
      els.saveBtnText.textContent = `Create & save to "${focusedEntry.name}"`;
      if (els.popupBreadcrumbSpace) els.popupBreadcrumbSpace.textContent = activeSpace;
      if (els.popupBreadcrumbCollection) els.popupBreadcrumbCollection.textContent = `${focusedEntry.name} (new)`;
      return;
    }

    if (selected) {
      els.saveTabButton.disabled = false;
      els.saveBtnText.textContent = `Save to "${selected.name || "Unnamed"}"`;
      const spaces = Array.isArray(selected.spaces) && selected.spaces.length > 0
        ? selected.spaces
        : ["Bookmarks"];
      const primarySpace = spaces.includes(activeSpace) ? activeSpace : spaces[0];
      if (els.popupBreadcrumbSpace) els.popupBreadcrumbSpace.textContent = primarySpace;
      if (els.popupBreadcrumbCollection) els.popupBreadcrumbCollection.textContent = selected.name || "Unnamed";
      return;
    }

    if (query.length > 0) {
      els.saveTabButton.disabled = false;
      els.saveBtnText.textContent = `Create & save to "${query}"`;
      if (els.popupBreadcrumbSpace) els.popupBreadcrumbSpace.textContent = activeSpace;
      if (els.popupBreadcrumbCollection) els.popupBreadcrumbCollection.textContent = `${query} (new)`;
      return;
    }

    els.saveTabButton.disabled = true;
    els.saveBtnText.textContent = "Select or create a collection";
    if (els.popupBreadcrumbSpace) els.popupBreadcrumbSpace.textContent = activeSpace;
    if (els.popupBreadcrumbCollection) els.popupBreadcrumbCollection.textContent = "Select collection…";
  }

  function handlePrimarySave() {
    if (!state.currentTab || !state.currentTab.url) {
      showInlineError("No active webpage tab found to save.");
      return;
    }

    const title = els.bookmarkTitleInput.value.trim();
    if (!title) {
      showInlineError("Please enter a bookmark title.");
      els.bookmarkTitleInput.focus();
      return;
    }

    const focusedEntry =
      state.focusedIndex >= 0 ? state.visibleEntries[state.focusedIndex] : null;
    if (focusedEntry && focusedEntry.type === "create") {
      createAndSaveCollection(focusedEntry.name);
      return;
    }

    const selected = getActiveCollections().find(
      (c) => c.id === state.selectedCollectionId
    );
    if (selected) {
      saveToExistingCollection(selected);
      return;
    }

    const query = els.collectionSearchInput.value.trim();
    if (query.length > 0) {
      createAndSaveCollection(query);
      return;
    }

    showInlineError("Select an existing collection or type a name to create one.");
    els.collectionSearchInput.focus();
  }

  function createAndSaveCollection(rawName) {
    const name = rawName.trim();
    if (!name) return;

    const existing = getActiveCollections().find(
      (c) => (c.name || "").trim().toLowerCase() === name.toLowerCase()
    );
    if (existing) {
      saveToExistingCollection(existing);
      return;
    }

    // One place before the first, so that the other collections do not have to change
    const firstPosition = Math.min(
      1,
      ...state.data.collections.map((col) => col.position || 0)
    );

    saveToExistingCollection({
      id: generateUUID(),
      name,
      isOpen: true,
      lastModified: Date.now(),
      deleted: false,
      position: firstPosition - 1,
      bookmarks: [],
      spaces: [activeSpace],
    });
  }

  function saveToExistingCollection(collection) {
    if (state.hasSaved || !state.currentTab || !state.currentTab.url) return;

    const title =
      els.bookmarkTitleInput.value.trim() ||
      state.currentTab.title ||
      formatDisplayUrl(state.currentTab.url);

    const isSaved = updateStoredData((data) => {
      let target = data.collections.find((c) => c.id === collection.id);
      if (!target) {
        target = { ...collection, bookmarks: [] };
        data.collections.push(target);
      }
      if (!Array.isArray(target.bookmarks)) {
        target.bookmarks = [];
      }
      target.bookmarks.push({
        id: generateUUID(),
        parentCollection: target.id,
        title,
        url: state.currentTab.url,
        description: "",
        icon: getSafeIconUrl(state.currentTab.favIconUrl, state.currentTab.url),
        lastModified: Date.now(),
        deleted: false,
        position: target.bookmarks.length,
      });
    });

    if (!isSaved) {
      showInlineError(
        dataLoadFailed
          ? "Not saved: your stored bookmarks could not be read."
          : "Not saved: the browser storage is full."
      );
      return;
    }

    state.hasSaved = true;
    localStorage.setItem(LAST_COLLECTION_KEY, collection.id);
    showSuccessAndFinish(collection.name || "Collection");
  }

  // Changes what is stored right now, not the copy read when the popup opened: a sync may
  // have finished in between. Returns false when it could not be saved.
  function updateStoredData(change) {
    const data = loadBookmarkData();
    change(data);
    if (!persistData(data)) return false;
    state.data = data;
    return true;
  }

  function showSuccessAndFinish(collectionName) {
    const shouldCloseTab = Boolean(els.closeTabToggle.checked);
    els.successTitle.textContent = shouldCloseTab ? "Tab moved!" : "Tab saved!";
    els.successSubtitle.textContent = shouldCloseTab
      ? `Saved to "${collectionName}" and closing this tab.`
      : `Added to "${collectionName}".`;
    els.successOverlay.hidden = false;

    const delayMs = shouldCloseTab ? 800 : 950;
    state.closeTimerId = setTimeout(() => {
      if (shouldCloseTab && state.currentTab && typeof state.currentTab.id === "number") {
        chrome.tabs.remove(state.currentTab.id, () => {
          if (chrome.runtime.lastError) {
            console.warn("Could not close tab:", chrome.runtime.lastError.message);
          }
          window.close();
        });
      } else {
        window.close();
      }
    }, delayMs);
  }

  function getCollectionsContainingUrl(url) {
    if (!url) return [];
    return getActiveCollections().filter((col) =>
      (col.bookmarks || []).some((b) => !b.deleted && b.url === url)
    );
  }

  function showInlineError(message) {
    els.inlineError.textContent = message;
    els.inlineError.hidden = false;
  }

  function clearInlineError() {
    if (!els.inlineError.hidden) {
      els.inlineError.hidden = true;
      els.inlineError.textContent = "";
    }
  }
});

// Case and accents make no difference in a search
function normalizeText(text) {
  return (text || "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

let dataLoadFailed = false; // true: the stored data could not be read and must not be overwritten

function loadBookmarkData() {
  const defaults = {
    collections: [],
    openInNewTab: false,
    chromeWindowStates: {},
    darkMode:
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches,
    leftPaneOpen: true,
    rightPaneOpen: true,
    closeWhenSaveTab: false,
    activeLeftTab: "spaces",
    zenMode: false,
    spaces: ["Bookmarks"],
    currentSpace: "Bookmarks",
    collectionSortOrder: "userdefined",
    autoBackup: {
      enabled: true,
      frequency: "daily",
      keepDays: 7,
      lastBackup: null,
      customFolderName: null,
      useCustomFolder: false,
    },
    githubConfig: {
      username: "",
      repo: "",
      pat: "",
      filepath: "bookmarks.json",
    },
  };

  try {
    const raw = localStorage.getItem("bookmarkManagerData");
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    dataLoadFailed = false;
    if (!parsed || typeof parsed !== "object") return defaults;
    return {
      ...defaults,
      ...parsed,
      collections: Array.isArray(parsed.collections) ? parsed.collections : [],
      spaces: Array.isArray(parsed.spaces) && parsed.spaces.length > 0 ? parsed.spaces : ["Bookmarks"],
    };
  } catch (error) {
    console.error("Failed to parse bookmarkManagerData:", error);
    dataLoadFailed = true;
    return defaults;
  }
}

function persistData(data) {
  if (dataLoadFailed) return false;

  try {
    localStorage.setItem("bookmarkManagerData", JSON.stringify(data));
    return true;
  } catch (error) {
    console.error("Failed to save bookmarkManagerData to localStorage:", error);
    return false;
  }
}

function applyTheme(data) {
  document.body.classList.toggle("dark-mode", Boolean(data.darkMode));
}

function resolveActiveSpace(data) {
  let candidate = data.currentSpace || "Bookmarks";
  if (candidate === "Everything") {
    candidate = "Bookmarks";
  }

  const activeSpaceNames = (data.spaces || [])
    .map((space) => {
      if (typeof space === "string") {
        return space === "Everything" ? "Bookmarks" : space;
      }
      if (space && !space.deleted && space.name) {
        return space.name === "Everything" ? "Bookmarks" : space.name;
      }
      return null;
    })
    .filter(Boolean);

  if (activeSpaceNames.includes(candidate)) {
    return candidate;
  }
  return activeSpaceNames[0] || "Bookmarks";
}

function getActiveSpacesCount(data) {
  const count = (data.spaces || []).filter((space) =>
    typeof space === "string" ? Boolean(space) : Boolean(space && !space.deleted)
  ).length;
  return Math.max(1, count);
}

function isExtensionHomeUrl(url) {
  if (!url) return false;
  const homeUrl = chrome.runtime.getURL("bm.html");
  return url.startsWith(homeUrl) || url.startsWith("chrome://newtab");
}

function formatDisplayUrl(rawUrl) {
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl);
    const cleanPath = parsed.pathname === "/" ? "" : parsed.pathname;
    return `${parsed.hostname}${cleanPath}`;
  } catch {
    return rawUrl;
  }
}

function getSafeIconUrl(iconUrl, pageUrl) {
  const problematicPatterns = [
    "faviconV2?client=SOCIAL",
    "t0.gstatic.com/faviconV2",
    "t1.gstatic.com/faviconV2",
    "t2.gstatic.com/faviconV2",
    "t3.gstatic.com/faviconV2",
    "faviconV2?client=SOCIAL&type=FAVICON",
    "fallback_opts=TYPE,SIZE,URL",
  ];

  if (iconUrl && iconUrl !== "default-icon.png") {
    if (iconUrl.startsWith("data:")) return iconUrl;
    const isProblematic = problematicPatterns.some((p) => iconUrl.includes(p));
    if (!isProblematic) return iconUrl;
  }

  if (pageUrl) {
    try {
      const parsed = new URL(pageUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return `https://www.google.com/s2/favicons?domain=${parsed.hostname}&sz=32`;
      }
    } catch {
      // ignore invalid URL
    }
  }

  return FALLBACK_ICON_SVG;
}

function createStatChip(label) {
  const chip = document.createElement("span");
  chip.className = "stat-chip";
  chip.textContent = label;
  return chip;
}

function createFolderSvg() {
  return createSvg("14", [
    {
      tag: "path",
      attrs: {
        d: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
      },
    },
  ], "collection-icon");
}

function createCheckSvg() {
  return createSvg("14", [
    { tag: "path", attrs: { d: "M20 6 9 17l-5-5" } },
  ], "check-icon");
}

function createPlusSvg() {
  return createSvg("14", [
    { tag: "path", attrs: { d: "M5 12h14" } },
    { tag: "path", attrs: { d: "M12 5v14" } },
  ], "collection-icon");
}

function createSvg(size, children, className) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", size);
  svg.setAttribute("height", size);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  if (className) svg.setAttribute("class", className);

  children.forEach((child) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", child.tag);
    Object.entries(child.attrs).forEach(([k, v]) => el.setAttribute(k, v));
    svg.appendChild(el);
  });

  return svg;
}

function generateUUID() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
