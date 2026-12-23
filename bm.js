//const extId = 'ekincidnpifabcbbchcapcahaoeoccgp' //test
const extId = "bnmjmbmlfohkaghofdaadenippkgpmab"; //1.08
//https://wallpapersden.com/

let bookmarkManagerData = {
  collections: [],
  openInNewTab: false,
  chromeWindowStates: {},
  darkMode: false,
  leftPaneOpen: true,
  rightPaneOpen: true,
  closeWhenSaveTab: false,
  activeLeftTab: "spaces",
  zenMode: false,
  spaces: ["Bookmarks"], // Default space that cannot be removed
  currentSpace: "Bookmarks",
  collectionSortOrder: "userdefined", // New setting for collection sorting
  autoBackup: {
    enabled: true, // Default enabled
    frequency: "daily", // daily, weekly, disabled
    keepDays: 7, // Keep backups for 7 days
    lastBackup: null, // Timestamp of last backup
    customFolderName: null, // Subfolder name in Downloads (e.g., "MyBackups")
    useCustomFolder: false, // Whether to use custom subfolder
  },
  githubConfig: {
    username: "",
    repo: "",
    pat: "",
    filepath: "bookmarks.json",
  },
};

let draggedItem = null;
let placeholder = null;

// How long deleted items stay recorded, so that other computers learn about the deletion
const DELETED_RECORD_LIFETIME_MS = 180 * 24 * 60 * 60 * 1000;

let dataLoadFailed = false; // true: the stored data could not be read and must not be overwritten
let lastSaveFailed = false; // true: the page has changes that are not in localStorage

// Function to validate and clean favicon URLs
function getSafeIconUrl(iconUrl) {
  // Return fallback immediately if no URL provided
  if (!iconUrl || iconUrl === "default-icon.png") {
    return "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHZpZXdCb3g9IjAgMCAzMiAzMiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iNCIgZmlsbD0iIzQ1NmJmNiIvPgo8cGF0aCBkPSJNOCAxMkgxNlY4SDE4VjEySDI0VjE0SDI0VjIwSDI0VjI0SDhWMjBIOFYxNEg4VjEyWiIgZmlsbD0id2hpdGUiLz4KPC9zdmc+";
  }

  // If it's already a data URL, return as is
  if (iconUrl.startsWith("data:")) {
    return iconUrl;
  }

  // Check for problematic URLs that commonly cause 404s
  const problematicPatterns = [
    "faviconV2?client=SOCIAL",
    "t0.gstatic.com/faviconV2",
    "t1.gstatic.com/faviconV2",
    "t2.gstatic.com/faviconV2",
    "t3.gstatic.com/faviconV2",
    "faviconV2?client=SOCIAL&type=FAVICON",
    "fallback_opts=TYPE,SIZE,URL",
  ];

  // If URL contains problematic patterns, replace with safe Google favicon service
  for (const pattern of problematicPatterns) {
    if (iconUrl.includes(pattern)) {
      try {
        // Extract domain from the problematic URL
        const urlMatch = iconUrl.match(/url=([^&]+)/);
        if (urlMatch) {
          const decodedUrl = decodeURIComponent(urlMatch[1]);
          const domain = new URL(decodedUrl).hostname;
          return `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
        }
      } catch (e) {
        // If URL parsing fails, return fallback
        return "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHZpZXdCb3g9IjAgMCAzMiAzMiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iNCIgZmlsbD0iIzQ1NmJmNiIvPgo8cGF0aCBkPSJNOCAxMkgxNlY4SDE4VjEySDI0VjE0SDI0VjIwSDI0VjI0SDhWMjBIOFYxNEg4VjEyWiIgZmlsbD0id2hpdGUiLz4KPC9zdmc+";
      }
    }
  }

  // Return the original URL if it seems safe
  return iconUrl;
}

// Function to clean up existing problematic favicon URLs in collections
function cleanupFaviconUrls(collections) {
  return collections.map((collection) => ({
    ...collection,
    bookmarks: collection.bookmarks.map((bookmark) => ({
      ...bookmark,
      icon: getSafeIconUrl(bookmark.icon),
    })),
  }));
}

// Force cleanup of all existing favicon URLs in current data
function forceCleanupAllFaviconUrls() {
  let hasChanges = false;

  if (
    bookmarkManagerData.collections &&
    Array.isArray(bookmarkManagerData.collections)
  ) {
    bookmarkManagerData.collections = bookmarkManagerData.collections.map(
      (collection) => {
        const cleanedBookmarks = collection.bookmarks.map((bookmark) => {
          const originalIcon = bookmark.icon;
          const cleanedIcon = getSafeIconUrl(bookmark.icon);

          if (originalIcon !== cleanedIcon) {
            hasChanges = true;
            console.log(
              "Cleaned favicon URL:",
              originalIcon,
              "->",
              cleanedIcon,
            );
          }

          return {
            ...bookmark,
            icon: cleanedIcon,
          };
        });

        return {
          ...collection,
          bookmarks: cleanedBookmarks,
        };
      },
    );
  }

  if (hasChanges) {
    console.log("Favicon URLs cleaned and saved to localStorage");
  }
}

// Global error handling for resource loading
window.addEventListener(
  "error",
  function (e) {
    // Check if it's an image loading error (favicon, background images, etc.)
    if (e.target && e.target.tagName === "IMG") {
      // Check if it's a problematic favicon URL
      const src = e.target.src;
      if (
        src &&
        (src.includes("faviconV2") ||
          src.includes("t2.gstatic.com") ||
          src.includes("t1.gstatic.com") ||
          src.includes("t3.gstatic.com"))
      ) {
        console.debug("Blocked problematic favicon URL:", src);
      }

      // Suppress error from console for image loading failures
      e.preventDefault();
      e.stopPropagation();

      // If it doesn't already have a fallback, set a generic one
      if (!e.target.dataset.fallbackApplied) {
        e.target.dataset.fallbackApplied = "true";
        e.target.src =
          "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHZpZXdCb3g9IjAgMCAzMiAzMiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iNCIgZmlsbD0iIzk5OTk5OSIvPgo8cGF0aCBkPSJNMTAgMTBIMjJWMTJIMTBWMTBaTTEwIDE1SDIyVjE3SDEwVjE1Wk0xMCAyMEgyMlYyMkgxMFYyMFoiIGZpbGw9IndoaXRlIi8+Cjwvc3ZnPg==";
      }
      return false;
    }
  },
  true,
); // Use capture phase to catch before it bubbles

// Suppress unhandled promise rejection warnings for favicon fetches
window.addEventListener("unhandledrejection", function (e) {
  // Check if it's a favicon-related error
  if (
    e.reason &&
    e.reason.message &&
    (e.reason.message.includes("favicon") ||
      e.reason.message.includes("Favicon fetch timeout") ||
      e.reason.message.includes("icon"))
  ) {
    // Suppress the error from console
    e.preventDefault();
    console.debug("Favicon fetch failed (suppressed):", e.reason.message);
  }
});

// Global applyFilter function for use by both search box and zen search
// Implements unified Cross-Space global search with breadcrumbs
// Case and accents make no difference in a search
function normalizeText(text) {
  return (text || "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

const WEB_SEARCHES = {
  "?": { name: "Google", url: "https://www.google.com/search?q=" },
  "!": { name: "ChatGPT", url: "https://chatgpt.com/?q=" },
};

// "?cats" searches the web. Returns undefined for a normal search.
function getWebSearch(searchTerm) {
  const target = WEB_SEARCHES[searchTerm[0]];
  return target && { ...target, query: searchTerm.slice(1).trim() };
}

const SEARCH_ICON = '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>';
const FOLDER_ICON =
  '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>';

// Shown in the place of the collections
function showMessage(text, icon = SEARCH_ICON) {
  const message = document.createElement("div");
  message.className = "search-empty-state";
  message.innerHTML = `
    <div>
      <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">
        ${icon}
      </svg>
    </div>
    <p></p>
  `;
  message.querySelector("p").textContent = text;
  document.getElementById("collections").replaceChildren(message);
}

function applyFilter(searchTerm) {
  const collectionsContainer = document.getElementById("collections");
  if (!collectionsContainer) return;

  const trimmed = (searchTerm || "").trim();

  const clearSearchBtn = document.getElementById("clearSearchBtn");
  if (clearSearchBtn) {
    clearSearchBtn.style.display = trimmed.length > 0 ? "flex" : "none";
  }

  // If search is empty, restore current space's normal view
  if (!trimmed) {
    renderCollections(true);
    return;
  }

  const webSearch = getWebSearch(trimmed);
  if (webSearch) {
    showMessage(
      webSearch.query
        ? `Press Enter to search ${webSearch.name} for "${webSearch.query}".`
        : `Type what you want to search on ${webSearch.name}.`,
    );
    return;
  }

  const isCollectionSearch = trimmed.startsWith("#");

  // "|" separates alternatives. Each one is a list of words that can be in any order.
  const alternatives = trimmed
    .split("|")
    .map((term) => normalizeText(term).trim().replace(/^[#%]/, "").trim())
    .filter((term) => term.length > 0)
    .map((term) => term.split(/\s+/));

  if (alternatives.length === 0) {
    renderCollections(true);
    return;
  }

  const isMatch = (text) => {
    const normalized = normalizeText(text);
    return alternatives.some((words) =>
      words.every((word) => normalized.includes(word)),
    );
  };

  const allCollections = (bookmarkManagerData.collections || []).filter(
    (c) => !c.deleted,
  );

  let totalMatchedTabs = 0;
  const matchedCollectionResults = [];

  allCollections.forEach((collection) => {
    const colSpaces =
      collection.spaces &&
      Array.isArray(collection.spaces) &&
      collection.spaces.length > 0
        ? collection.spaces
        : ["Bookmarks"];

    // 1. Check if collection name matches
    const nameMatches = isMatch(collection.name);

    // 2. Check if any space name matches (unless searching only collections with #)
    const spaceMatches = !isCollectionSearch && colSpaces.some(isMatch);

    // 3. Check bookmarks (unless searching only collections with #)
    let matchedBookmarkIds = null;
    let hasMatchingBookmarks = false;

    if (!isCollectionSearch) {
      const activeBookmarks = (collection.bookmarks || []).filter(
        (b) => !b.deleted,
      );
      const matchedBms = activeBookmarks.filter((b) =>
        isMatch(`${b.title || ""} ${b.url || ""} ${b.description || ""}`),
      );

      if (matchedBms.length > 0) {
        hasMatchingBookmarks = true;
        matchedBookmarkIds = new Set(matchedBms.map((b) => b.id));
      }
    }

    if (nameMatches || spaceMatches || hasMatchingBookmarks) {
      // If collection name or space matched, but bookmarks didn't specifically match,
      // matchedBookmarkIds is null (signals createCollectionElement to show all bookmarks).
      // Otherwise, show only the matched bookmarks.
      const activeBookmarks = (collection.bookmarks || []).filter(
        (b) => !b.deleted,
      );
      const finalMatchedIds =
        (nameMatches || spaceMatches) && !hasMatchingBookmarks
          ? null
          : matchedBookmarkIds;

      const tabCount = finalMatchedIds
        ? finalMatchedIds.size
        : activeBookmarks.length;
      totalMatchedTabs += tabCount;

      matchedCollectionResults.push({
        collection,
        matchedBookmarkIds: finalMatchedIds,
      });
    }
  });

  // Sort matching results: collections belonging to currentSpace first, then alphabetically
  const currentSpace = bookmarkManagerData.currentSpace || "Bookmarks";
  matchedCollectionResults.sort((a, b) => {
    const aInCurrent =
      a.collection.spaces && a.collection.spaces.includes(currentSpace);
    const bInCurrent =
      b.collection.spaces && b.collection.spaces.includes(currentSpace);
    if (aInCurrent && !bInCurrent) return -1;
    if (!aInCurrent && bInCurrent) return 1;
    return (a.collection.name || "").localeCompare(b.collection.name || "");
  });

  // Render search results
  collectionsContainer.innerHTML = "";

  if (matchedCollectionResults.length === 0) {
    showMessage(
      `No collections or bookmarks found matching "${trimmed}".`,
    );
    updateTopBarForSearch(trimmed, 0, 0);
  } else {
    matchedCollectionResults.forEach(({ collection, matchedBookmarkIds }) => {
      const colEl = createCollectionElement(collection, {
        isSearch: true,
        matchedBookmarkIds,
      });
      collectionsContainer.appendChild(colEl);
    });

    updateTopBarForSearch(
      trimmed,
      matchedCollectionResults.length,
      totalMatchedTabs,
    );
  }
}

// Global funktion för att sätta bakgrundsbild
function setBackground(imageName, type = "predefined") {
  document.body.classList.toggle("has-wallpaper", imageName !== "wp_none.png");
  if (type === "custom") {
    // För anpassade bilder, imageName är redan en data URL
    document.body.style.backgroundImage = `url("${imageName}")`;
  } else if (imageName === "wp_none.png") {
    document.body.style.backgroundImage = "none";
  } else {
    document.body.style.backgroundImage = `url("large_${imageName}")`;
  }
}

// Ensure it's also available on window for consistency
window.setBackground = setBackground;

/*document.addEventListener('DOMContentLoaded', () => {
    const backgroundSelect = document.getElementById('backgroundSelect');
    const savedBackground = localStorage.getItem('backgroundImage');

    if (savedBackground && backgroundSelect) {
        backgroundSelect.value = savedBackground;
        setBackground(savedBackground);
    }

    backgroundSelect.addEventListener('change', (event) => {
        const selectedBackground = event.target.value;
        setBackground(selectedBackground);
        localStorage.setItem('backgroundImage', selectedBackground);
    });

    const manifestData = chrome.runtime.getManifest();
    const version = manifestData.version;
    const versionDisplay = document.getElementById('versionDisplay');
    versionDisplay.textContent = `Version: ${version}`;
});*/

window.addEventListener("storage", (event) => {
  if (event.key === "bookmarkManagerData") {
    // Another tab changed something: show it here too
    reloadFromLocalStorage();
    renderSpaces();
    renderCollections();
  }
});

document.addEventListener("DOMContentLoaded", () => {
  const manifestData = chrome.runtime.getManifest();
  const version = manifestData.version;
  const versionDisplay = document.getElementById("versionDisplay");
  versionDisplay.textContent = `TheTab.ninja version: ${version}`;

  const backgroundThumbnailsContainer = document.getElementById(
    "backgroundThumbnails",
  );
  // Lista med filnamn för dina bakgrundsbilder (se till att de finns i 'images/' mappen)
  const backgroundImages = [
    "wp_none.png",
    "wp_img01.png",
    "wp_img02.png",
    "wp_img03.png",
    "wp_img05.png",
    "wp_img16.png",
    "wp_img07.png",
    "wp_img08.png",
    "wp_img09.png",
    "wp_img10.png",
    "wp_img11.png",
    "wp_img12.png",
    "wp_img13.png",
    "wp_img14.png",
    "wp_img15.png",
  ];
  const savedBackground = localStorage.getItem("backgroundImage");
  let selectedThumbnail = null; // Variabel för att hålla reda på den valda miniatyren

  document
    .getElementById("toggleLeftPane")
    .addEventListener("click", function () {
      togglePane("leftPane");
    });

  document
    .getElementById("toggleRightPane")
    .addEventListener("click", function () {
      togglePane("rightPane");
    });

  // Mobile pane toggle functionality
  const mobileLeftToggle = document.getElementById("mobileLeftPaneToggle");
  const mobileRightToggle = document.getElementById("mobileRightPaneToggle");

  if (mobileLeftToggle) {
    mobileLeftToggle.addEventListener("click", function () {
      const leftPane = document.getElementById("leftPane");
      leftPane.classList.toggle("open");
    });
  }

  if (mobileRightToggle) {
    mobileRightToggle.addEventListener("click", function () {
      const rightPane = document.getElementById("rightPane");
      rightPane.classList.toggle("open");
    });
  }

  // Close mobile panes when clicking outside on mobile
  document.addEventListener("click", function (e) {
    if (window.innerWidth <= 768) {
      const leftPane = document.getElementById("leftPane");
      const rightPane = document.getElementById("rightPane");

      if (
        leftPane.classList.contains("open") &&
        !leftPane.contains(e.target) &&
        !mobileLeftToggle.contains(e.target)
      ) {
        leftPane.classList.remove("open");
      }

      if (
        rightPane.classList.contains("open") &&
        !rightPane.contains(e.target) &&
        !mobileRightToggle.contains(e.target)
      ) {
        rightPane.classList.remove("open");
      }
    }
  });

  // Funktion för att markera en miniatyr som vald
  function selectThumbnail(thumbnailElement) {
    // Avmarkera tidigare vald miniatyr (om det finns någon)
    if (selectedThumbnail) {
      selectedThumbnail.classList.remove("selected");
    }
    thumbnailElement.classList.add("selected");
    selectedThumbnail = thumbnailElement;
  }

  // Generera miniatyrer och lägg till event listeners
  backgroundImages.forEach((imageName) => {
    const thumbnailImg = document.createElement("img");
    thumbnailImg.src = `${imageName}`; // Sökväg till miniatyrbilden
    thumbnailImg.alt =
      imageName === "wp_none.png" ? "No background image" : "Background image";
    thumbnailImg.className = "background-thumbnail";
    thumbnailImg.dataset.imageName = imageName; // Lagra bildnamnet i data-attributet

    // Markera som vald om det är den sparade bakgrunden
    if (savedBackground === imageName) {
      selectThumbnail(thumbnailImg);
      setBackground(imageName); // Sätt bakgrundsbilden direkt vid start

      // Uppdatera custom background data för att markera att predefined är aktivt
      const customData = loadCustomBackgrounds();
      customData.activeBackground = "predefined";
      customData.activeImageId = null;
      saveCustomBackgrounds(customData);
    }

    thumbnailImg.addEventListener("click", () => {
      const imageName = thumbnailImg.dataset.imageName;
      setBackground(imageName);
      localStorage.setItem("backgroundImage", imageName);

      // Uppdatera custom background data för att markera att predefined är aktivt
      const customData = loadCustomBackgrounds();
      customData.activeBackground = "predefined";
      customData.activeImageId = null;
      saveCustomBackgrounds(customData);

      selectThumbnail(thumbnailImg); // Markera den klickade miniatyren som vald

      // Avmarkera alla custom thumbnails
      document
        .querySelectorAll(".custom-thumbnail")
        .forEach((thumb) => {
          thumb.classList.remove("selected");
        });
    });

    backgroundThumbnailsContainer.appendChild(thumbnailImg);
  });

  // Om ingen sparad bakgrund, välj den första som standard och markera dess thumbnail
  if (!savedBackground && backgroundImages.length > 0) {
    const defaultImageName = backgroundImages[0];
    const defaultThumbnail = backgroundThumbnailsContainer.querySelector(
      `.background-thumbnail[data-image-name="${defaultImageName}"]`,
    );
    if (defaultThumbnail) {
      selectThumbnail(defaultThumbnail);
      setBackground(defaultImageName);
      localStorage.setItem("backgroundImage", defaultImageName);

      // Sätt även custom background data till predefined
      const customData = loadCustomBackgrounds();
      customData.activeBackground = "predefined";
      customData.activeImageId = null;
      saveCustomBackgrounds(customData);
    }
  }

  // Initiera anpassade bakgrundsbilder
  initCustomBackgrounds();
});

// Datastruktur och funktioner för anpassade bakgrundsbilder
function loadCustomBackgrounds() {
  const stored = localStorage.getItem("customBackgroundImages");
  if (stored) {
    try {
      return JSON.parse(stored);
    } catch (e) {
      console.error("Error parsing custom backgrounds:", e);
    }
  }

  return {
    activeBackground: "predefined",
    activeImageId: null,
    customImages: {},
  };
}

function saveCustomBackgrounds(data) {
  localStorage.setItem("customBackgroundImages", JSON.stringify(data));
}

function initCustomBackgrounds() {
  const customData = loadCustomBackgrounds();
  renderCustomBackgroundThumbnails();

  // Kontrollera om en anpassad bakgrund ska användas
  if (customData.activeBackground === "custom" && customData.activeImageId) {
    const customImage = customData.customImages[customData.activeImageId];
    if (customImage) {
      setBackground(customImage.dataUrl, "custom");
      updateThumbnailSelection(customImage.id, "custom");
    }
  }
}

function renderCustomBackgroundThumbnails() {
  const customData = loadCustomBackgrounds();
  const container = document.getElementById("customBackgroundThumbnails");
  if (!container) return;

  container.innerHTML = "";

  // Lägg till uppladdningsknapp
  const uploadButton = document.createElement("div");
  uploadButton.className = "custom-upload-button";
  uploadButton.innerHTML = `
        <div class="upload-icon">+</div>
        <div class="upload-text">Add</div>
        <input type="file" id="customBackgroundUpload" accept="image/jpeg,image/png" style="display: none;">
    `;

  uploadButton.addEventListener("click", () => {
    document.getElementById("customBackgroundUpload").click();
  });

  const fileInput = uploadButton.querySelector("#customBackgroundUpload");
  fileInput.addEventListener("change", handleCustomBackgroundUpload);

  container.appendChild(uploadButton);

  // Rendera befintliga anpassade bilder
  Object.values(customData.customImages).forEach((image) => {
    const thumbnail = createCustomThumbnail(image);
    container.appendChild(thumbnail);
  });
}

function createCustomThumbnail(image) {
  const thumbnail = document.createElement("div");
  thumbnail.className = "background-thumbnail custom-thumbnail";
  thumbnail.dataset.imageId = image.id;

  thumbnail.innerHTML = `
        <img>
        <div class="custom-thumbnail-overlay">
            <button class="remove-custom-bg" title="Remove">×</button>
        </div>
    `;
  thumbnail.querySelector("img").src = image.dataUrl;
  thumbnail.querySelector("img").alt = image.name;

  // Event listener för att sätta bakgrund (klick på bilden)
  thumbnail.addEventListener("click", (e) => {
    if (!e.target.classList.contains("remove-custom-bg")) {
      console.log("Klickade på anpassad bakgrund:", image.id);
      setCustomBackground(image.id);
    }
  });

  // Event listener för att ta bort bild (klick på X)
  const removeButton = thumbnail.querySelector(".remove-custom-bg");
  if (removeButton) {
    removeButton.addEventListener("click", (e) => {
      console.log("Klickade på ta bort knapp:", image.id);
      e.stopPropagation();
      removeCustomBackground(image.id);
    });
  }

  return thumbnail;
}

async function handleCustomBackgroundUpload(event) {
  const file = event.target.files[0];
  if (!file) return;

  // Validera filtyp
  if (!file.type.match(/image\/(jpeg|png)/)) {
    alert("Only JPEG and PNG files can be used.");
    return;
  }

  if (file.size > 20 * 1024 * 1024) {
    alert("The file is too large. The limit is 20 MB.");
    return;
  }

  try {
    // Komprimera och konvertera bilden
    const compressedDataUrl = await compressImage(file);

    // Spara den anpassade bakgrundsbilden
    const customData = loadCustomBackgrounds();

    // Kontrollera max antal bilder (5)
    if (Object.keys(customData.customImages).length >= 5) {
      alert(
        "You can have up to 5 custom background images. Remove one first.",
      );
      return;
    }

    const imageId = "custom_" + Date.now();
    const imageName = file.name.replace(/\.[^/.]+$/, ""); // Ta bort filändelsen

    customData.customImages[imageId] = {
      id: imageId,
      name: imageName,
      dataUrl: compressedDataUrl,
      uploadDate: Date.now(),
    };

    saveCustomBackgrounds(customData);
    renderCustomBackgroundThumbnails();
    if (customData.activeBackground === "custom") {
      updateThumbnailSelection(customData.activeImageId, "custom");
    }

    // Återställ file input
    event.target.value = "";

    console.log("Anpassad bakgrundsbild uppladdad:", imageName);
  } catch (error) {
    console.error("Fel vid bilduppladdning:", error);
    alert("The image could not be saved. Try another one.");
  }
}

// Sharp enough for a full screen, small enough for five of them to fit in localStorage
const MAX_WALLPAPER_LENGTH = 540 * 1024; // characters of the data URL, about 400 KB

function compressImage(file, maxWidth = 1920) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    img.onload = function () {
      // Beräkna nya dimensioner
      let { width, height } = img;

      if (width > maxWidth) {
        height = (height * maxWidth) / width;
        width = maxWidth;
      }

      canvas.width = width;
      canvas.height = height;

      // Rita bilden på canvas
      ctx.drawImage(img, 0, 0, width, height);

      // Konvertera till data URL med komprimering
      let quality = 0.85;
      let dataUrl = canvas.toDataURL("image/jpeg", quality);
      while (dataUrl.length > MAX_WALLPAPER_LENGTH && quality > 0.45) {
        quality -= 0.15;
        dataUrl = canvas.toDataURL("image/jpeg", quality);
      }
      if (dataUrl.length > MAX_WALLPAPER_LENGTH && maxWidth > 800) {
        compressImage(file, maxWidth * 0.75).then(resolve, reject);
        return;
      }
      resolve(dataUrl);
    };

    img.onerror = function () {
      reject(new Error("Kunde inte ladda bilden"));
    };

    // Läs filen som data URL
    const reader = new FileReader();
    reader.onload = function (e) {
      img.src = e.target.result;
    };
    reader.onerror = function () {
      reject(new Error("Kunde inte läsa filen"));
    };
    reader.readAsDataURL(file);
  });
}

function setCustomBackground(imageId) {
  console.log("setCustomBackground called for:", imageId);
  const customData = loadCustomBackgrounds();
  const image = customData.customImages[imageId];

  if (!image) {
    console.error("Anpassad bakgrundsbild hittades inte:", imageId);
    return;
  }

  // Uppdatera aktiv bakgrund
  customData.activeBackground = "custom";
  customData.activeImageId = imageId;
  saveCustomBackgrounds(customData);

  // Sätt bakgrundsbilden
  setBackground(image.dataUrl, "custom");

  // Uppdatera localStorage för kompatibilitet
  localStorage.setItem("backgroundImage", "custom_" + imageId);

  updateThumbnailSelection(imageId, "custom");
}

function removeCustomBackground(imageId) {
  console.log("removeCustomBackground called for:", imageId);

  if (!confirm("Remove this background image?")) {
    console.log("User cancelled removal");
    return;
  }

  try {
    const customData = loadCustomBackgrounds();

    // Kontrollera att bilden finns
    if (!customData.customImages[imageId]) {
      console.error("Bilden hittades inte:", imageId);
      alert("The image was not found.");
      return;
    }

    // Ta bort bilden
    delete customData.customImages[imageId];
    console.log("Bild borttagen från data:", imageId);

    // Om detta var den aktiva bakgrundsbilden, växla till standard
    if (
      customData.activeBackground === "custom" &&
      customData.activeImageId === imageId
    ) {
      customData.activeBackground = "predefined";
      customData.activeImageId = null;

      setBackground("wp_none.png");
      localStorage.setItem("backgroundImage", "wp_none.png");
      console.log("Bytte till standard bakgrundsbild");
    }

    saveCustomBackgrounds(customData);
    renderCustomBackgroundThumbnails();
    if (customData.activeBackground === "custom") {
      updateThumbnailSelection(customData.activeImageId, "custom");
    } else {
      updateThumbnailSelection(localStorage.getItem("backgroundImage"));
    }

    console.log("Anpassad bakgrundsbild borttagen framgångsrikt:", imageId);
  } catch (error) {
    console.error("Fel vid borttagning av bakgrundsbild:", error);
    alert("The background image could not be removed.");
  }
}

function updateThumbnailSelection(imageId, type) {
  // Avmarkera alla thumbnails
  document.querySelectorAll(".background-thumbnail").forEach((thumb) => {
    thumb.classList.remove("selected");
  });

  // Markera rätt thumbnail
  if (type === "custom") {
    const customThumbnail = document.querySelector(
      `[data-image-id="${imageId}"]`,
    );
    if (customThumbnail) {
      customThumbnail.classList.add("selected");
    }
  } else {
    const predefinedThumbnail = document.querySelector(
      `[data-image-name="${imageId}"]`,
    );
    if (predefinedThumbnail) {
      predefinedThumbnail.classList.add("selected");
    }
  }
}

// Funktion för att validera GitHub-konfigurationen
function isGitHubConfigValid() {
  const { username, repo, pat } = bookmarkManagerData.githubConfig;
  return username && repo && pat;
}

// Funktion för att hämta data från GitHub via background.js
async function fetchFromGitHub() {
  try {
    const response = await chrome.runtime.sendMessage({
      action: "fetchFromGitHub",
      config: bookmarkManagerData.githubConfig,
    });

    if (response.error) {
      throw new Error(response.error);
    }

    return response; // { content, baseCommit }
  } catch (error) {
    console.error("Error in fetchFromGitHub:", error);
    throw error;
  }
}

// Funktion för att pusha till GitHub via background.js
async function pushToGitHub(content, baseCommit) {
  // Skicka data inklusive raderade bokmärken/collections (exkluderar PAT för säkerhet)
  const response = await chrome.runtime.sendMessage({
    action: "pushToGitHub",
    config: bookmarkManagerData.githubConfig,
    content: content, // ✅ Inkludera data (PAT exkluderad via sanitizeDataForSync)
    baseCommit: baseCommit,
  });

  if (!response || !response.success) {
    const error = new Error(response?.error || "The upload was not confirmed");
    error.conflict = Boolean(response?.conflict);
    throw error;
  }
}

// Funktion för att rensa data för säker synkronisering (exkludera PAT)
function sanitizeDataForSync(data) {
  const sanitized = { ...data };

  // Ta bort PAT från githubConfig om den finns
  if (sanitized.githubConfig) {
    sanitized.githubConfig = {
      ...sanitized.githubConfig,
      pat: undefined, // Exkludera PAT från synkronisering
    };
    // Ta bort undefined properties
    delete sanitized.githubConfig.pat;
  }

  return sanitized;
}

// Variabel för att spåra om synkronisering pågår
let isSyncing = false;

// Huvudfunktion för synkronisering
async function synchronizeWithGitHub() {
  if (!isGitHubConfigValid()) {
    alert("Please configure GitHub settings first");
    return;
  }

  if (isSyncing) {
    console.log("Sync already in progress");
    return;
  }

  const syncBtn = document.getElementById("syncFooterBtn");
  if (syncBtn) syncBtn.classList.add("syncing");
  isSyncing = true;

  try {
    const pushedData = await mergeAndPush();

    // Merge once more instead of overwriting: anything saved during the upload is kept
    bookmarkManagerData = mergeWithRemote(pushedData);
    const isSaved = saveToLocalStorage();
    renderCollections();
    renderSpaces(); // Uppdatera spaces-listan efter sync
    if (!isSaved) return;

    // Show success popup
    const successPopup = document.getElementById("syncSuccessPopup");
    if (successPopup) {
      successPopup.classList.add("show");
      setTimeout(() => {
        successPopup.classList.remove("show");
      }, 3000);
    }

    // Check if this is the first successful sync and show notification
    checkAndShowFirstSyncNotification();
  } catch (error) {
    console.error("Sync error:", error);
    alert(`Sync failed: ${error.message}`);
  } finally {
    isSyncing = false;
    if (syncBtn) syncBtn.classList.remove("syncing");
  }
}

// Downloads, merges and uploads. Starts over when another computer synced in between.
async function mergeAndPush(attempt = 1) {
  const { content, baseCommit } = await fetchFromGitHub();
  const remoteData = {
    ...content,
    collections: (content?.collections || []).map(enrichCollection),
    spaces: content?.spaces || [],
  };
  renameEverythingSpace(remoteData);

  const mergedData = mergeWithRemote(remoteData);
  try {
    await pushToGitHub(sanitizeDataForSync(mergedData), baseCommit);
    return mergedData;
  } catch (error) {
    if (!error.conflict || attempt === 3) throw error;
    return mergeAndPush(attempt + 1);
  }
}

// Combines a remote copy with the local data as it is right now, not as it was when the sync began
function mergeWithRemote(remoteData) {
  if (!lastSaveFailed) reloadFromLocalStorage();
  if (dataLoadFailed) {
    throw new Error("the bookmarks saved on this computer could not be read");
  }

  const mergedData = {
    ...bookmarkManagerData,
    collections: mergeDatasets(
      bookmarkManagerData.collections,
      remoteData.collections,
    ),
    spaces: mergeSpaces(bookmarkManagerData.spaces, remoteData.spaces),
    lastSynced: Date.now(),
  };
  activateMissingSpaces(mergedData);

  const activeSpaces = getActiveSpaceNames(mergedData.spaces);
  if (!activeSpaces.includes(mergedData.currentSpace)) {
    mergedData.currentSpace = activeSpaces.includes(remoteData.currentSpace)
      ? remoteData.currentSpace
      : activeSpaces[0];
  }
  return mergedData;
}

// Newest edit wins. The order has a date of its own, so reordering on one computer
// never undoes a rename or a deletion made on another.
function mergeVersions(local, remote) {
  const newest = remote.lastModified > local.lastModified ? remote : local;
  const localOrderDate = local.positionModified || 0;
  const remoteOrderDate = remote.positionModified || 0;
  if (localOrderDate === remoteOrderDate) return newest;

  const { position, positionModified } =
    remoteOrderDate > localOrderDate ? remote : local;
  return { ...newest, position, positionModified };
}

function mergeDatasets(localCollections, remoteCollections) {
  // Local first, so that it wins when both sides have the same date
  const allCollections = [...localCollections, ...remoteCollections];

  const bookmarks = new Map();
  allCollections.forEach((collection) => {
    collection.bookmarks.forEach((bookmark) => {
      const version = { ...bookmark, parentCollection: collection.id };
      const known = bookmarks.get(bookmark.id);
      bookmarks.set(
        bookmark.id,
        known ? mergeVersions(known, version) : version,
      );
    });
  });

  // Deleting a collection does not count if something was saved in it afterwards on another
  // computer: that deletion is left out and the other version stays.
  const activeIds = new Set(
    allCollections.filter((c) => !c.deleted).map((c) => c.id),
  );
  const lastSaves = new Map();
  bookmarks.forEach(({ deleted, lastModified, parentCollection: id }) => {
    if (!deleted) {
      lastSaves.set(id, Math.max(lastSaves.get(id) || 0, lastModified));
    }
  });
  const isOutdatedDeletion = ({ id, deleted, lastModified }) =>
    deleted && activeIds.has(id) && lastSaves.get(id) > lastModified;

  const collections = new Map();
  allCollections
    .filter((collection) => !isOutdatedDeletion(collection))
    .forEach((collection) => {
      const known = collections.get(collection.id);
      collections.set(collection.id, {
        ...(known ? mergeVersions(known, collection) : collection),
        isOpen: (known || collection).isOpen, // each computer keeps its own view
        bookmarks: [],
      });
    });

  // Deleted items stay recorded (and hidden) for a while. Without the record, the next
  // computer to sync would bring them back.
  const oldestRecord = Date.now() - DELETED_RECORD_LIFETIME_MS;
  const isExpired = (item) => item.deleted && item.lastModified < oldestRecord;
  bookmarks.forEach((bookmark) => {
    const collection = collections.get(bookmark.parentCollection);
    if (!isExpired(bookmark) && !isExpired(collection)) {
      collection.bookmarks.push(bookmark);
    }
  });

  // The deleted ones go last, so that the others keep their on-screen index
  collections.forEach((collection) =>
    collection.bookmarks.sort(
      (a, b) => a.deleted - b.deleted || (a.position || 0) - (b.position || 0),
    ),
  );
  return Array.from(collections.values());
}

function mergeSpaces(localSpaces, remoteSpaces) {
  // Merge spaces like collections - using the same logic as mergeDatasets
  const allSpaces = [...localSpaces, ...remoteSpaces].map(enrichSpace);
  const spaceMap = new Map();

  // Build up spaces based on latest version
  for (const space of allSpaces) {
    const existing = spaceMap.get(space.name) || {
      name: space.name,
      deleted: false,
      lastModified: 0,
    };

    // Use the version with the latest timestamp
    const shouldUseIncoming = space.lastModified > existing.lastModified;
    spaceMap.set(space.name, {
      name: shouldUseIncoming ? space.name : existing.name,
      deleted: shouldUseIncoming ? space.deleted : existing.deleted,
      lastModified: Math.max(existing.lastModified, space.lastModified),
    });
  }

  // Convert back to array and ensure Bookmarks is always present and not deleted
  const mergedSpaces = Array.from(spaceMap.values());

  // Ensure at least one active space exists
  let activeMergedSpaces = mergedSpaces.filter((s) => !s.deleted);
  if (activeMergedSpaces.length === 0) {
    let everythingSpace = mergedSpaces.find((s) => s.name === "Bookmarks");
    if (!everythingSpace) {
      everythingSpace = {
        name: "Bookmarks",
        deleted: false,
        lastModified: Date.now(),
      };
      mergedSpaces.push(everythingSpace);
    } else {
      everythingSpace.deleted = false;
    }
  }

  return mergedSpaces;
}

function mergeProperty(current, incoming) {
  return current === incoming ? current : current || incoming;
}

// Hjälpfunktion för att hämta senaste bookmark-versionen
function getLatestBookmark(local, remote) {
  if (!local) return remote?.deleted ? null : remote;
  if (!remote) return local?.deleted ? null : local;

  // Prioritera icke-raderade versioner ENDAST om de är nyare
  if (local.deleted && !remote.deleted) {
    return local.lastModified > remote.lastModified ? local : remote;
  }
  if (!local.deleted && remote.deleted) {
    return remote.lastModified > local.lastModified ? remote : local;
  }

  // Annars välj senaste versionen
  return local.lastModified > remote.lastModified ? local : remote;
}

// Hjälpfunktion för att generera unika ID:n
function generateUUID() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
    var r = (Math.random() * 16) | 0,
      v = c == "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Hjälpfunktion för att generera unikt kollektionsnamn
function generateUniqueCollectionName(baseName) {
  if (!baseName || baseName.trim() === "") {
    baseName = "New Collection";
  }

  let name = baseName;
  let counter = 2;

  // Kontrollera om namnet redan existerar
  while (
    bookmarkManagerData.collections.some(
      (c) => !c.deleted && c.name.toLowerCase() === name.toLowerCase(),
    )
  ) {
    name = `${baseName}${counter}`;
    counter++;
  }

  return name;
}

// Funktion för att skapa en ny Collection från Tab Group
function createCollectionFromTabGroup(tabGroupData) {
  // Säkerställ att vi har valid data
  if (!tabGroupData) {
    throw new Error("No tab group data provided");
  }

  // Generera unikt namn baserat på datatyp
  let baseName;
  if (tabGroupData.title && tabGroupData.title.trim() !== "") {
    // Chrome Group data har title-fältet
    baseName = tabGroupData.title;
  } else if (tabGroupData.windowId) {
    // Chrome Window data har windowId men inte title
    baseName = `Chrome Window ${tabGroupData.windowId}`;
  } else {
    baseName = "Tab Group";
  }
  const collectionName = generateUniqueCollectionName(baseName);

  const tabsToSave = (tabGroupData.tabs || []).filter(isSavableTab);

  // Skapa nya bokmärken från tabbar
  const bookmarks = tabsToSave.map((tab, position) => ({
    id: generateUUID(),
    title: tab.title || "Untitled",
    url: tab.url,
    description: "",
    icon: tab.favIconUrl || "default-icon.png",
    lastModified: Date.now(),
    deleted: false,
    position: position,
  }));

  // Kontrollera att vi faktiskt har några bokmärken att lägga till
  if (bookmarks.length === 0) {
    console.warn("No valid tabs found in tab group, creating empty collection");
  }

  // Skapa ny Collection
  const currentSpace = bookmarkManagerData.currentSpace || "Bookmarks";
  const newCollection = {
    id: generateUUID(),
    name: collectionName,
    isOpen: true,
    lastModified: Date.now(),
    deleted: false,
    position: bookmarkManagerData.collections.length,
    bookmarks: bookmarks,
    spaces: [currentSpace],
  };

  // Lägg till i collections array
  bookmarkManagerData.collections.push(newCollection);

  saveAndCloseTabs(tabsToSave);

  return newCollection;
}

// Saves first and only then closes the tabs. If the save fails, they stay open.
function saveAndCloseTabs(tabs) {
  if (!saveToLocalStorage() || !bookmarkManagerData.closeWhenSaveTab) return;

  tabs.forEach((tab) => {
    const tabId = tab.tabId || tab.id;
    if (tabId) chrome.tabs.remove(tabId);
  });
}

// What goes into exports and backups: no GitHub token and nothing that was deleted
function getExportData() {
  const isActive = (item) => !item.deleted;
  return {
    ...sanitizeDataForSync(bookmarkManagerData),
    collections: bookmarkManagerData.collections
      .filter(isActive)
      .map((collection) => ({
        ...collection,
        bookmarks: collection.bookmarks.filter(isActive),
      })),
    spaces: bookmarkManagerData.spaces.filter(isActive),
  };
}

function exportBookmarks() {
  const dataStr = JSON.stringify(getExportData(), null, 2);
  const dataBlob = new Blob([dataStr], { type: "application/json" });
  const url = URL.createObjectURL(dataBlob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "bookmarks.json";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// Swaps every collection for the given ones and keeps the result valid for the next sync:
// what leaves is recorded as deleted, and what replaces a local version counts as edited now.
function replaceAllCollections(newCollections) {
  const now = Date.now();
  const current = bookmarkManagerData.collections;
  const currentIds = new Set(
    current.flatMap((c) => [c.id, ...c.bookmarks.map((b) => b.id)]),
  );
  const newBookmarkIds = new Set(
    newCollections.flatMap((c) => c.bookmarks.map((b) => b.id)),
  );
  const dateChange = (item) =>
    currentIds.has(item.id)
      ? { ...item, lastModified: now, positionModified: now }
      : item;

  const result = new Map();
  newCollections.forEach((collection) => {
    result.set(collection.id, {
      ...dateChange(collection),
      bookmarks: collection.bookmarks.map(dateChange),
    });
  });
  current.forEach((old) => {
    const replacement = result.get(old.id);
    if (!replacement) {
      result.set(old.id, {
        ...old,
        bookmarks: [],
        deleted: true,
        lastModified: now,
      });
      return;
    }
    old.bookmarks
      .filter((bookmark) => !newBookmarkIds.has(bookmark.id))
      .forEach((bookmark) => {
        replacement.bookmarks.push({
          ...bookmark,
          deleted: true,
          lastModified: now,
        });
      });
  });

  bookmarkManagerData.collections = Array.from(result.values());
  dataLoadFailed = false; // The user chose to replace what is stored
}

function deleteAllCollections() {
  showDeleteConfirmation(
    "Delete All Collections",
    "Are you sure you want to reset ALL collections to default?",
    "All existing collections and bookmarks will be permanently replaced.",
    () => {
      const defaultCollection = enrichCollection({
        ...createDefaultCollection(),
        spaces: [bookmarkManagerData.currentSpace || "Bookmarks"],
      });
      replaceAllCollections([defaultCollection]);
      saveToLocalStorage();
      renderCollections();
    },
  );
}

function importBookmarksFromFile(file) {
  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const importedData = JSON.parse(e.target.result);

      // Validera att filen har rätt struktur
      if (!importedData || !Array.isArray(importedData.collections)) {
        throw new Error("Invalid file format: Missing collections array");
      }

      // Berika importerade data
      renameEverythingSpace(importedData);
      const importedCollections = importedData.collections
        .filter((collection) => !collection.deleted)
        .map(enrichCollection)
        .map((collection) => ({
          ...collection,
          bookmarks: collection.bookmarks.filter((b) => !b.deleted),
        }));
      if (importedCollections.length === 0) {
        throw new Error("This file has no collections");
      }

      const countCollections = (count) =>
        `${count} ${count === 1 ? "collection" : "collections"}`;
      const currentCount = bookmarkManagerData.collections.filter(
        (c) => !c.deleted,
      ).length;

      showDeleteConfirmation(
        "Import Collections",
        `Replace your current ${countCollections(currentCount)} with the ${countCollections(importedCollections.length)} from this file?`,
        "Everything you have now will be removed. Create a backup first if you want to keep it.",
        () => {
          replaceAllCollections(importedCollections);
          importSpaces(importedData, importedCollections);
          const isSaved = saveToLocalStorage();
          renderSpaces();
          renderCollections();
          if (isSaved) alert("Bookmarks imported successfully!");
        },
        null,
        "Replace",
      );
    } catch (error) {
      console.error("Error importing bookmarks:", error);
      alert(`Error importing bookmarks: ${error.message}`);
    }
  };
  reader.onerror = function (error) {
    console.error("File read error:", error);
    alert("Error reading file. Please try again.");
  };
  reader.readAsText(file);
}

function importSpaces(importedData, importedCollections) {
  getActiveSpaceNames((importedData.spaces || []).map(enrichSpace)).forEach(
    (name) => activateSpace(bookmarkManagerData.spaces, name),
  );
  activateMissingSpaces(bookmarkManagerData);

  // Show a space that has something from the file
  const activeSpaces = getActiveSpaceNames(bookmarkManagerData.spaces);
  bookmarkManagerData.currentSpace = [
    importedData.currentSpace,
    ...importedCollections[0].spaces,
  ].find((name) => activeSpaces.includes(name));
}

async function importTobyBookmarks() {
  const fileInput = document.getElementById("importTobyFile");
  const file = fileInput.files[0];

  if (file) {
    const reader = new FileReader();
    reader.onload = async function (e) {
      try {
        const importedData = JSON.parse(e.target.result);
        let listsToImport = [];

        // Kontrollera version och extrahera listorna därefter
        if (importedData.version === 3 && Array.isArray(importedData.lists)) {
          // Hantera Version 3 format
          listsToImport = importedData.lists;
          console.log("Importing Toby v3 format");
        } else if (
          importedData.version === 4 &&
          Array.isArray(importedData.groups)
        ) {
          // Hantera Version 4 format
          // Slå samman listor från alla grupper
          importedData.groups.forEach((group) => {
            if (Array.isArray(group.lists)) {
              listsToImport = listsToImport.concat(group.lists);
            }
          });
          console.log("Importing Toby v4 format");
        } else {
          throw new Error(
            "Unsupported file format or version. Expected Toby v3 or v4.",
          );
        }

        if (listsToImport.length === 0 && importedData.version === 4) {
          // Detta kan hända om version 4 filen har en tom groups-array eller grupper utan listor
          console.warn("No lists found to import from Toby v4 file.");
          // Du kan välja att visa ett meddelande till användaren här eller bara fortsätta utan att importera något
        }

        // Om inga listor hittades alls efter att ha försökt båda versionerna
        if (listsToImport.length === 0) {
          alert("No bookmark lists found in the imported file.");
          return;
        }

        const newCollections = await Promise.all(
          listsToImport.map(async (list) => {
            // Säkerställ att 'list' faktiskt är ett objekt och har en 'title'
            if (
              typeof list !== "object" ||
              list === null ||
              typeof list.title === "undefined"
            ) {
              console.warn("Skipping invalid list item:", list);
              return null; // Hoppa över ogiltiga listobjekt
            }

            const newCollection = enrichCollection({
              name: list.title,
              isOpen: true, // Du kan bestämma defaultvärde här
              bookmarks: [],
              spaces: [bookmarkManagerData.currentSpace || "Bookmarks"],
            });

            if (Array.isArray(list.cards)) {
              newCollection.bookmarks = await Promise.all(
                list.cards.map(async (card) => {
                  // Säkerställ att 'card' är ett objekt
                  if (typeof card !== "object" || card === null) {
                    console.warn("Skipping invalid card item:", card);
                    return null; // Hoppa över ogiltiga kortobjekt
                  }
                  return enrichBookmark({
                    title:
                      card.customTitle || card.title || "Untitled Bookmark", // Fallback för titel
                    url: card.url || "#", // Fallback för URL
                    description:
                      card.customDescription || card.description || "",
                    icon:
                      card.favIconUrl ||
                      (card.url
                        ? await getFavicon(card.url)
                        : "default-icon.png"), // Använd befintlig favIconUrl om den finns
                  });
                }),
              );
              newCollection.bookmarks = newCollection.bookmarks.filter(
                (b) => b !== null,
              ); // Ta bort null-värden (från överhoppade kort)
            }
            return newCollection;
          }),
        );

        const validNewCollections = newCollections.filter((c) => c !== null); // Ta bort null-värden (från överhoppade listor)

        if (validNewCollections.length > 0) {
          bookmarkManagerData.collections = [
            ...bookmarkManagerData.collections,
            ...validNewCollections,
          ];

          renderCollections();
          if (saveToLocalStorage()) alert("Bookmarks imported successfully!");
        } else if (listsToImport.length > 0) {
          // Om det fanns listor men inga blev giltiga samlingar
          alert(
            "Bookmarks imported, but some items might have been invalid and were skipped.",
          );
        } else {
          // Detta fall bör redan ha hanterats ovan, men som en extra säkerhet
          alert("No valid bookmarks found to import.");
        }
      } catch (error) {
        console.error("Error importing bookmarks:", error);
        alert(
          "Error importing bookmarks. Please check the file format. Details: " +
            error.message,
        );
      }
    };
    reader.readAsText(file);
  }
}

// Uppdaterad funktion för att spara till localStorage
// Returns false when the data was not saved
function saveToLocalStorage() {
  if (dataLoadFailed) return false;

  try {
    localStorage.setItem(
      "bookmarkManagerData",
      JSON.stringify(bookmarkManagerData),
    );
    lastSaveFailed = false;
    console.log("Saved data to localStorage");
    return true;
  } catch (error) {
    console.error("Error saving to local storage:", error);
    lastSaveFailed = true;
    warnStorageFull();
    return false;
  }
}

// One action can save more than once. The timer groups those into a single warning.
let isStorageWarningOpen = false;
function warnStorageFull() {
  if (isStorageWarningOpen) return;
  isStorageWarningOpen = true;
  setTimeout(() => (isStorageWarningOpen = false), 0);
  alert(
    "Your last change was NOT saved: the browser storage is full.\n\n" +
      "Export your collections now (Settings > Data & Backup) to keep a copy, " +
      "then remove custom background images (Settings > Appearance) to free up space.",
  );
}

// Automatic backup. It runs here because only the page can read localStorage,
// so the file always has the current data.
async function createBackupIfDue() {
  if (dataLoadFailed || !isBackupDue(bookmarkManagerData.autoBackup)) return;

  // A tab that was asleep can be behind the others. Read the stored data again, or saving
  // the backup date below would bring the old bookmarks back.
  if (!lastSaveFailed) reloadFromLocalStorage();
  const previousBackup = bookmarkManagerData.autoBackup.lastBackup;
  if (!isBackupDue(bookmarkManagerData.autoBackup)) return;

  // Marked before the file is created, so that another open tab does not create a second one
  bookmarkManagerData.autoBackup.lastBackup = new Date().toISOString();
  saveToLocalStorage();

  try {
    const response = await chrome.runtime.sendMessage({
      action: "createAutomaticBackup",
      data: getExportData(),
    });
    if (!response?.success) {
      throw new Error(response?.error || "The backup was not confirmed");
    }
  } catch (error) {
    console.error("Automatic backup failed, trying again later:", error);
    bookmarkManagerData.autoBackup.lastBackup = previousBackup;
    saveToLocalStorage();
  }
}

function isBackupDue({ frequency, lastBackup }) {
  if (frequency !== "daily" && frequency !== "weekly") return false;
  if (!lastBackup) return true;

  const now = new Date();
  const last = new Date(lastBackup);
  return frequency === "daily"
    ? now.toDateString() !== last.toDateString()
    : now - last >= 7 * 24 * 60 * 60 * 1000;
}

// First Sync Success Notification Functions
function checkAndShowFirstSyncNotification() {
  // Check if the notification has already been shown
  const hasShownFirstSync = localStorage.getItem(
    "hasShownFirstSyncNotification",
  );

  if (!hasShownFirstSync) {
    // Mark as shown to prevent future displays
    localStorage.setItem("hasShownFirstSyncNotification", "true");

    // Show the notification after a short delay
    setTimeout(() => {
      showFirstSyncNotification();
    }, 1000);
  }
}

function showFirstSyncNotification() {
  const notification = document.getElementById("firstSyncNotification");
  if (!notification) return;

  // Show the notification with animation
  notification.classList.add("show");

  // Allow clicking to dismiss early
  const handleClick = () => {
    hideFirstSyncNotification();
    notification.removeEventListener("click", handleClick);
  };
  notification.addEventListener("click", handleClick);

  // Auto-hide after 6 seconds
  setTimeout(() => {
    hideFirstSyncNotification();
    notification.removeEventListener("click", handleClick);
  }, 10000);
}

function hideFirstSyncNotification() {
  const notification = document.getElementById("firstSyncNotification");
  if (!notification) return;

  // Hide with animation
  notification.classList.remove("show");
}

// Uppdaterad funktion för att ladda från localStorage
function loadFromLocalStorage() {
  let isDataReady = false;
  try {
    const data = localStorage.getItem("bookmarkManagerData");
    let parsedData = null;

    if (data) {
      parsedData = JSON.parse(data);

      // Enrich collections and bookmarks
      if (Array.isArray(parsedData.collections)) {
        parsedData.collections = parsedData.collections.map(enrichCollection);

        // Clean up problematic favicon URLs
        parsedData.collections = cleanupFaviconUrls(parsedData.collections);
      }

      const existingPat = bookmarkManagerData.githubConfig?.pat;

      // Hantera den nya datastrukturen
      const loadedData = {
        ...bookmarkManagerData, // Behåll standardvärden
        ...parsedData, // Överskrid med sparade värden
        githubConfig: {
          ...bookmarkManagerData.githubConfig, // Behåll standard githubConfig
          ...(parsedData.githubConfig || {}), // Överskrid med sparade githubConfig värden
          pat: existingPat || parsedData.githubConfig?.pat || "", // Behåll existerande PAT
        },
      };

      renameEverythingSpace(loadedData);

      // Säkerställ att leftPaneOpen och rightPaneOpen har värden
      loadedData.leftPaneOpen =
        parsedData.leftPaneOpen !== undefined ? parsedData.leftPaneOpen : true;
      loadedData.rightPaneOpen =
        parsedData.rightPaneOpen !== undefined
          ? parsedData.rightPaneOpen
          : true;
      bookmarkManagerData = loadedData;
    } else {
      // Lägg till standardcollection vid första start
      const defaultCollection = enrichCollection(createDefaultCollection());
      bookmarkManagerData.collections.push(defaultCollection);
      bookmarkManagerData.autoBackup.lastBackup = new Date().toISOString(); // Nothing to back up yet
      saveToLocalStorage();
    }
    isDataReady = true;
    dataLoadFailed = false;

    document.getElementById("openInNewTab").checked =
      bookmarkManagerData.openInNewTab;
    document.getElementById("closeWhenSaveTab").checked =
      bookmarkManagerData.closeWhenSaveTab;
    document.getElementById("darkMode").checked = bookmarkManagerData.darkMode;
    document.getElementById("collectionSortOrder").value =
      bookmarkManagerData.collectionSortOrder || "userdefined";

    if (bookmarkManagerData.darkMode) {
      document.body.classList.add("dark-mode");
    } else {
      document.body.classList.remove("dark-mode");
    }

    applyPaneStates();
    console.log("Loaded data from localStorage");
  } catch (error) {
    console.error("Error loading from local storage:", error);
    // The stored copy is still there. Saving now would replace it with an empty list.
    if (!isDataReady && !dataLoadFailed) {
      dataLoadFailed = true;
      alert(
        "Your saved bookmarks could not be read. They are still stored and were not changed, " +
          "but this page will not save anything.\n\n" +
          "To recover them, import a backup file in Settings > Data & Backup.",
      );
    }
  }
}

// Takes over what another tab saved. Each tab stays in the space it is showing.
function reloadFromLocalStorage() {
  const { currentSpace } = bookmarkManagerData;
  loadFromLocalStorage();
  if (getActiveSpaceNames(bookmarkManagerData.spaces).includes(currentSpace)) {
    bookmarkManagerData.currentSpace = currentSpace;
  }
}

// MIGRATION: Rename "Everything" (older versions and files) to "Bookmarks"
function renameEverythingSpace(data) {
  if (data.spaces) {
    data.spaces.forEach((space, index) => {
      if (typeof space === "string" && space === "Everything") {
        data.spaces[index] = "Bookmarks";
      } else if (typeof space === "object" && space.name === "Everything") {
        space.name = "Bookmarks";
      }
    });

    // Deduplicate spaces by name
    let seenSpaceNames = new Set();
    data.spaces = data.spaces.filter((space) => {
      let spaceName = typeof space === "string" ? space : space.name;
      if (seenSpaceNames.has(spaceName)) {
        return false;
      }
      seenSpaceNames.add(spaceName);
      return true;
    });
  }
  if (data.currentSpace === "Everything") {
    data.currentSpace = "Bookmarks";
  }
  if (data.collections) {
    data.collections.forEach((collection) => {
      if (collection.spaces && Array.isArray(collection.spaces)) {
        const idx = collection.spaces.indexOf("Everything");
        if (idx !== -1) {
          collection.spaces[idx] = "Bookmarks";
        }

        // If collection is in Bookmarks AND other spaces, remove it from Bookmarks
        if (collection.spaces.length > 1) {
          const bookmarksIdx = collection.spaces.indexOf("Bookmarks");
          if (bookmarksIdx !== -1) {
            collection.spaces.splice(bookmarksIdx, 1);
          }
        }
      }
    });
  }
}

function getIconSvg(paths) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

const ICONS = {
  open: getIconSvg(
    '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  ),
  add: getIconSvg('<path d="M5 12h14"/><path d="M12 5v14"/>'),
  more: getIconSvg(
    '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  ),
  edit: getIconSvg(
    '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  ),
  delete: getIconSvg(
    '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  ),
};

// Uppdaterad renderCollections funktion
// Function to get sort comparator based on current sort order
// Changing a bookmark does not change the date of its collection. Otherwise saving a link here
// would count as a newer edit and undo a rename made on another computer.
function getLastChange(collection) {
  return Math.max(
    ...[collection, ...collection.bookmarks].map(
      (item) => Number(item.lastModified) || 0,
    ),
  );
}

function getSortComparator() {
  const sortOrder = bookmarkManagerData.collectionSortOrder || "userdefined";

  switch (sortOrder) {
    case "name-az":
      return (a, b) => a.name.localeCompare(b.name);
    case "name-za":
      return (a, b) => b.name.localeCompare(a.name);
    case "modified-new":
      return (a, b) => getLastChange(b) - getLastChange(a); // newest first (higher timestamp first)
    case "modified-old":
      return (a, b) => getLastChange(a) - getLastChange(b); // oldest first (lower timestamp first)
    case "userdefined":
    default:
      return (a, b) => (a.position || 0) - (b.position || 0);
  }
}

function updateTopBarInfo(currentSpace, collectionsInSpace) {
  const spaceTitleEl = document.getElementById("currentSpaceTitle");
  const collectionsCountEl = document.getElementById(
    "currentSpaceCollectionsCount",
  );
  const tabsCountEl = document.getElementById("currentSpaceTabsCount");

  if (spaceTitleEl) {
    spaceTitleEl.textContent = currentSpace;
  }

  const collectionsCount = collectionsInSpace.length;
  if (collectionsCountEl) {
    collectionsCountEl.textContent = `${collectionsCount} ${
      collectionsCount === 1 ? "Collection" : "Collections"
    }`;
  }

  const totalTabs = collectionsInSpace.reduce((sum, collection) => {
    const activeBookmarks = Array.isArray(collection.bookmarks)
      ? collection.bookmarks.filter((b) => !b.deleted).length
      : 0;
    return sum + activeBookmarks;
  }, 0);

  if (tabsCountEl) {
    tabsCountEl.textContent = `${totalTabs} ${
      totalTabs === 1 ? "tab" : "tabs"
    }`;
  }
}

function updateTopBarForSearch(query, collectionsCount, tabsCount) {
  const spaceTitleEl = document.getElementById("currentSpaceTitle");
  const collectionsCountEl = document.getElementById(
    "currentSpaceCollectionsCount",
  );
  const tabsCountEl = document.getElementById("currentSpaceTabsCount");

  if (spaceTitleEl) {
    spaceTitleEl.textContent = `Search: "${query}"`;
  }
  if (collectionsCountEl) {
    collectionsCountEl.textContent = `${collectionsCount} ${
      collectionsCount === 1 ? "Collection" : "Collections"
    }`;
  }
  if (tabsCountEl) {
    tabsCountEl.textContent = `${tabsCount} ${
      tabsCount === 1 ? "tab" : "tabs"
    }`;
  }
}

// The collections of the current space, in the order they are shown
function getVisibleCollections() {
  return bookmarkManagerData.collections
    .filter(
      (c) => !c.deleted && c.spaces?.includes(bookmarkManagerData.currentSpace),
    )
    .sort(getSortComparator());
}

function renderCollections(forceNormal = false) {
  const searchBox = document.getElementById("searchBox");
  const activeSearch = searchBox ? searchBox.value.trim() : "";
  if (!forceNormal && activeSearch) {
    applyFilter(activeSearch);
    return;
  }

  const collectionsContainer = document.getElementById("collections");
  if (!collectionsContainer) return;
  collectionsContainer.innerHTML = "";

  const currentSpace = bookmarkManagerData.currentSpace || "Bookmarks";

  const sortedCollections = getVisibleCollections();

  updateTopBarInfo(currentSpace, sortedCollections);

  if (sortedCollections.length === 0) {
    showMessage(
      'This space is empty. Click "+ New collection", or drag a window or a tab group here.',
      FOLDER_ICON,
    );
    return;
  }

  sortedCollections.forEach((collection) => {
    const collectionElement = createCollectionElement(collection, {
      isSearch: false,
    });
    collectionsContainer.appendChild(collectionElement);
  });
}

function createCollectionElement(collection, options = {}) {
  const isSearch = !!options.isSearch;
  const matchedBookmarkIds = options.matchedBookmarkIds || null;

  const collectionElement = document.createElement("div");
  collectionElement.className = `collection ${isSearch || collection.isOpen ? "is-open" : ""}`;
  collectionElement.setAttribute(
    "draggable",
    !isSearch && bookmarkManagerData.collectionSortOrder === "userdefined",
  );
  collectionElement.dataset.collectionId = collection.id;

  // Breadcrumb for search mode (identifying Space > Collection with quick jump)
  if (isSearch) {
    const breadcrumb = document.createElement("div");
    breadcrumb.className = "collection-breadcrumb search-breadcrumb";

    const spaces =
      collection.spaces &&
      Array.isArray(collection.spaces) &&
      collection.spaces.length > 0
        ? collection.spaces
        : ["Bookmarks"];

    spaces.forEach((spaceName, index) => {
      if (index > 0) {
        const comma = document.createElement("span");
        comma.className = "breadcrumb-separator";
        comma.textContent = ", ";
        breadcrumb.appendChild(comma);
      }
      const spaceSpan = document.createElement("span");
      spaceSpan.className = "breadcrumb-space";
      spaceSpan.textContent = spaceName;
      spaceSpan.title = `Switch to "${spaceName}" space`;
      spaceSpan.addEventListener("click", (e) => {
        e.stopPropagation();
        selectSpace(spaceName);

        setTimeout(() => {
          const targetCol = document.querySelector(
            `.collection[data-collection-id="${collection.id}"]`,
          );
          if (targetCol) {
            targetCol.scrollIntoView({ behavior: "smooth", block: "center" });
            targetCol.classList.add("collection-highlight-flash");
            setTimeout(
              () => targetCol.classList.remove("collection-highlight-flash"),
              1500,
            );
          }
        }, 120);
      });
      breadcrumb.appendChild(spaceSpan);
    });

    const separator = document.createElement("span");
    separator.className = "breadcrumb-separator";
    separator.textContent = ">";
    breadcrumb.appendChild(separator);

    const collectionSpan = document.createElement("span");
    collectionSpan.className = "breadcrumb-collection";
    collectionSpan.textContent = collection.name;
    collectionSpan.title = "Jump to this collection";
    collectionSpan.addEventListener("click", (e) => {
      e.stopPropagation();
      const currentSpace = bookmarkManagerData.currentSpace || "Bookmarks";
      const targetSpace =
        collection.spaces && collection.spaces.includes(currentSpace)
          ? currentSpace
          : (collection.spaces && collection.spaces[0]) || "Bookmarks";

      selectSpace(targetSpace);

      setTimeout(() => {
        const targetCol = document.querySelector(
          `.collection[data-collection-id="${collection.id}"]`,
        );
        if (targetCol) {
          targetCol.scrollIntoView({ behavior: "smooth", block: "center" });
          targetCol.classList.add("collection-highlight-flash");
          setTimeout(
            () => targetCol.classList.remove("collection-highlight-flash"),
            1500,
          );
        }
      }, 120);
    });
    breadcrumb.appendChild(collectionSpan);

    collectionElement.appendChild(breadcrumb);
  }

  // Collection Header
  const header = document.createElement("div");
  header.className = "collection-header";

  // Drag Handle - only show for userdefined sorting when not searching
  const dragHandle = document.createElement("span");
  dragHandle.className = "drag-handle";
  dragHandle.textContent = "☰";
  dragHandle.setAttribute(
    "draggable",
    !isSearch && bookmarkManagerData.collectionSortOrder === "userdefined",
  );
  if (isSearch || bookmarkManagerData.collectionSortOrder !== "userdefined") {
    dragHandle.style.display = "none";
  }

  // Title Area
  const titleArea = document.createElement("div");
  titleArea.className = "collection-title-area";

  // Collection Title
  const title = document.createElement("h2");
  title.textContent = collection.name;
  title.title = collection.name;

  // Spaces indicator (shown only in normal mode when collection belongs to multiple spaces)
  if (!isSearch && collection.spaces && collection.spaces.length > 1) {
    const spacesIndicator = document.createElement("span");
    spacesIndicator.className = "spaces-indicator";
    spacesIndicator.style.cssText = `
      font-size: 12px; 
      color: ${document.body.classList.contains("dark-mode") ? "#999" : "#666"}; 
      margin-left: 10px;
      font-weight: normal;
    `;
    const visibleSpaces = collection.spaces.filter((s) => s !== "Bookmarks");
    if (visibleSpaces.length > 0) {
      spacesIndicator.textContent = `(${visibleSpaces.join(", ")})`;
      title.appendChild(spacesIndicator);
    }
  }

  // Toggle Button
  const toggleBtn = document.createElement("button");
  toggleBtn.className = "toggle-collection";
  toggleBtn.title = "Open/close collection";
  toggleBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-down-icon lucide-chevron-down"><path d="m6 9 6 6 6-6"/></svg>`;

  // Action Buttons
  const actions = document.createElement("div");
  actions.className = "collection-actions";

  const createActionButton = (className, icon, label) => {
    const button = document.createElement("button");
    button.className = `collection-button ${className}`;
    button.title = label;
    button.setAttribute("aria-label", label);
    button.innerHTML = icon;
    actions.appendChild(button);
    return button;
  };

  createActionButton(
    "openall-collection",
    ICONS.open,
    "Open all bookmarks",
  ).addEventListener("click", () => launchAllTabs(collection.id));

  createActionButton(
    "add-bookmark",
    ICONS.add,
    "Create bookmark",
  ).addEventListener("click", () => addBookmark(collection.id));

  const menuButton = createActionButton(
    "collection-menu",
    ICONS.more,
    "More actions",
  );
  menuButton.setAttribute("aria-haspopup", "menu");
  let wasMenuOpen = false; // the browser closes the menu before the click arrives
  menuButton.addEventListener("pointerdown", () => {
    wasMenuOpen = menuButton.getAttribute("aria-expanded") === "true";
  });
  menuButton.addEventListener("click", () => {
    if (!wasMenuOpen) openCollectionMenu(menuButton, collection.id, isSearch);
    wasMenuOpen = false;
  });

  // Build header
  titleArea.appendChild(dragHandle);
  titleArea.appendChild(title);
  titleArea.appendChild(toggleBtn);
  header.appendChild(titleArea);
  header.appendChild(actions);

  // Bookmarks Wrapper
  const bookmarksWrapper = document.createElement("div");
  bookmarksWrapper.className = "bookmarks-wrapper";

  const bookmarksContainer = document.createElement("div");
  bookmarksContainer.className = "bookmarks";
  bookmarksWrapper.appendChild(bookmarksContainer);

  // Filter bookmarks: non-deleted, and if matchedBookmarkIds is set, only matching ones
  const activeBookmarks = (collection.bookmarks || [])
    .filter((b) => !b.deleted)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

  const bookmarksToRender = matchedBookmarkIds
    ? activeBookmarks.filter((b) => matchedBookmarkIds.has(b.id))
    : activeBookmarks;

  bookmarksToRender.forEach((bookmark) => {
    const bookmarkElement = createBookmarkElement(bookmark, collection.id);
    if (bookmarkElement) {
      bookmarksContainer.appendChild(bookmarkElement);
    }
  });

  // Empty state if no bookmarks
  if (bookmarksContainer.children.length === 0) {
    const emptyMsg = document.createElement("div");
    emptyMsg.className = "empty-collection-message";
    emptyMsg.textContent = isSearch
      ? "No matching bookmarks in this collection"
      : "Drag bookmarks or tabs here";
    emptyMsg.dataset.collectionId = collection.id;
    bookmarksContainer.appendChild(emptyMsg);
  }

  // Event Listeners
  toggleBtn.addEventListener("click", () => toggleCollection(collection.id));

  // Assemble
  collectionElement.appendChild(header);
  collectionElement.appendChild(bookmarksWrapper);

  addCollectionDragListeners(collectionElement);

  return collectionElement;
}

function openCollectionMenu(button, collectionId, isSearch) {
  const visible = getVisibleCollections();
  const index = visible.findIndex((c) => c.id === collectionId);
  const canMove =
    !isSearch && bookmarkManagerData.collectionSortOrder === "userdefined";

  const groups = [
    [
      ["launch-collection", "Open as tab group", launchCollection],
      ["fetch-alltabs", "Save all open tabs here", fetchAllTabs],
    ],
    [
      ["edit-collection", "Edit collection", editCollection],
      ["edit-spaces", "Manage spaces", editCollectionSpaces],
    ],
    canMove
      ? [
          ["move-up", "Move up", (id) => moveCollection(id, -1), index <= 0],
          [
            "move-down",
            "Move down",
            (id) => moveCollection(id, 1),
            index === visible.length - 1,
          ],
        ]
      : [],
    [["delete-collection", "Delete collection", deleteCollection]],
  ];

  const menu = document.createElement("div");
  menu.className = "action-menu";
  menu.popover = "auto"; // closes with Esc or a click outside, and is never cut by the page
  menu.setAttribute("role", "menu");

  groups.forEach((group) => {
    group.forEach(([className, label, action, isDisabled], position) => {
      const item = document.createElement("button");
      item.className = `action-menu-item ${className}`;
      item.classList.toggle("starts-group", position === 0);
      item.setAttribute("role", "menuitem");
      item.textContent = label;
      item.disabled = !!isDisabled;
      item.addEventListener("click", () => {
        menu.hidePopover();
        action(collectionId);
        // Moving draws the collections again: keep the focus on the same one
        if (document.activeElement === document.body) {
          document
            .querySelector(
              `.collection[data-collection-id="${collectionId}"] .collection-menu`,
            )
            ?.focus();
        }
      });
      menu.appendChild(item);
    });
  });

  menu.addEventListener("keydown", (e) => {
    e.stopPropagation(); // Esc also has a meaning in zen mode
    if (e.key === "Tab") {
      e.preventDefault();
      menu.hidePopover();
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const items = [...menu.querySelectorAll("button:not(:disabled)")];
    const next = items.indexOf(document.activeElement) + step;
    items[(next + items.length) % items.length].focus();
  });

  const collectionsContainer = document.getElementById("collections");
  const close = () => menu.hidePopover();
  collectionsContainer.addEventListener("scroll", close);
  menu.addEventListener("toggle", (e) => {
    button.setAttribute("aria-expanded", e.newState === "open");
    if (e.newState !== "closed") return;
    collectionsContainer.removeEventListener("scroll", close);
    menu.remove();
  });

  document.body.appendChild(menu);
  menu.showPopover();

  // Below the button, or above it when there is no room
  const anchor = button.getBoundingClientRect();
  const { width, height } = menu.getBoundingClientRect();
  const isAbove = anchor.bottom + 4 + height > window.innerHeight;
  menu.style.left = `${Math.max(8, anchor.right - width)}px`;
  menu.style.top = `${Math.max(8, isAbove ? anchor.top - 4 - height : anchor.bottom + 4)}px`;
  menu.querySelector("button:not(:disabled)").focus();
}

function launchAllTabs(collectionId) {
  const collection = bookmarkManagerData.collections.find(
    (c) => c.id === collectionId,
  );
  if (collection) {
    // Filtrera bort raderade bokmärken och samla URL:er
    const urls = collection.bookmarks
      .filter((bookmark) => !bookmark.deleted)
      .map((bookmark) => normalizeUrl(bookmark.url))
      .filter(Boolean);

    // Öppna varje URL i en ny flik
    urls.forEach((url) => {
      chrome.tabs.create({ url: url });
    });
  } else {
    console.error(`Collection med id ${collectionId} hittades inte.`);
  }
}

function createButton(className, text, tooltipText) {
  const button = document.createElement("button");
  button.className = `collection-button ${className}`;
  button.textContent = text;
  if (tooltipText) {
    button.title = tooltipText;
  }
  return button;
}

async function fetchAllTabs(collectionId) {
  try {
    chrome.runtime.sendMessage({ action: "getTabs" }, (response) => {
      if (response && response.length > 0) {
        let allTabs = [];
        response.forEach((windowData) => {
          allTabs = allTabs.concat(windowData.tabs);
        });
        const collection = bookmarkManagerData.collections.find(
          (c) => c.id === collectionId,
        );
        if (!collection) {
          console.error("Collection not found:", collectionId);
          return;
        }
        const tabsToSave = allTabs.filter(isSavableTab);
        tabsToSave.forEach((tab) => {
          const newBookmark = {
            id: generateUUID(),
            title: tab.title,
            url: tab.url,
            description: "",
            icon: tab.favIconUrl || "default-icon.png",
            lastModified: Date.now(),
            deleted: false,
            position: collection.bookmarks.length,
          };
          collection.bookmarks.push(newBookmark);
        });
        saveAndCloseTabs(tabsToSave);
        renderCollections();
      }
    });
  } catch (error) {
    console.error("Error in fetchAllTabs:", error);
  }
}

// Uppdaterad createBookmarkElement funktion
function createBookmarkElement(bookmark, collectionId) {
  if (bookmark.deleted) return null; // ❌ Filtrera här
  const bookmarkElement = document.createElement("a");
  bookmarkElement.className = "bookmark";
  const url = normalizeUrl(bookmark.url);
  if (url) bookmarkElement.href = url;
  if (bookmarkManagerData.openInNewTab) bookmarkElement.target = "_blank";
  bookmarkElement.setAttribute("draggable", "true");
  bookmarkElement.dataset.collectionId = collectionId;
  bookmarkElement.dataset.bookmarkId = bookmark.id;

  const bookmarkIcon = document.createElement("img");

  // Validate and clean favicon URL before using it
  let iconSrc = getSafeIconUrl(bookmark.icon);
  bookmarkIcon.src = iconSrc;
  bookmarkIcon.alt = "";
  bookmarkIcon.draggable = false; // the card is what gets dragged

  // Handle favicon loading errors gracefully
  bookmarkIcon.onerror = function () {
    // Fallback to a generic icon if loading fails
    this.src =
      "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHZpZXdCb3g9IjAgMCAzMiAzMiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iNCIgZmlsbD0iIzQ1NmJmNiIvPgo8cGF0aCBkPSJNOCAxMkgxNlY4SDE4VjEySDI0VjE0SDI0VjIwSDI0VjI0SDhWMjBIOFYxNEg4VjEyWiIgZmlsbD0id2hpdGUiLz4KPC9zdmc+";
    this.onerror = null; // Prevent infinite loops
  };

  const bookmarkTitle = document.createElement("h3");
  bookmarkTitle.textContent = bookmark.title;
  bookmarkTitle.title = bookmark.title;

  const bookmarkDescription = document.createElement("p");
  bookmarkDescription.textContent = bookmark.description || "";
  bookmarkDescription.title = bookmark.description || "";

  const editIcon = document.createElement("span");
  editIcon.className = "edit-icon";
  editIcon.title = "Edit bookmark";
  editIcon.innerHTML = ICONS.edit;

  const deleteIcon = document.createElement("span");
  deleteIcon.className = "delete-icon";
  deleteIcon.title = "Delete bookmark";
  deleteIcon.innerHTML = ICONS.delete;

  const bookmarkText = document.createElement("div");
  bookmarkText.className = "bookmark-text";
  bookmarkText.appendChild(bookmarkTitle);
  bookmarkText.appendChild(bookmarkDescription);

  bookmarkElement.appendChild(bookmarkIcon);
  bookmarkElement.appendChild(bookmarkText);
  bookmarkElement.appendChild(editIcon);
  bookmarkElement.appendChild(deleteIcon);

  bookmarkElement.addEventListener("dragstart", dragStartBookmark);
  bookmarkElement.addEventListener("dragover", dragOverBookmark);

  editIcon.addEventListener("click", (e) => {
    e.preventDefault(); // the icon is inside the link
    e.stopPropagation();
    editBookmark(collectionId, bookmark.id);
  });

  deleteIcon.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    deleteBookmark(collectionId, bookmark.id);
  });

  // Chrome does not follow links to its own pages (chrome://) or to local files
  if (url && !/^https?:/i.test(url)) {
    bookmarkElement.addEventListener("click", (e) => {
      e.preventDefault();
      chrome.tabs.create({ url });
    });
  }

  // Lägg till hover-effekter
  bookmarkElement.addEventListener("dragover", function (e) {
    this.style.transform = "scale(1.02)";
    this.style.zIndex = "1000";
  });

  bookmarkElement.addEventListener("dragleave", function (e) {
    this.style.transform = "scale(1)";
    this.style.zIndex = "auto";
  });

  // Uppdaterad dragstart-effekt
  bookmarkElement.addEventListener("dragstart", function (e) {
    this.style.opacity = "0.5";
    this.style.transform = "scale(0.95)";
    // ... resten av befintlig kod ...
  });

  bookmarkElement.addEventListener("dragend", function (e) {
    this.style.opacity = "1";
    this.style.transform = "scale(1)";
    this.style.zIndex = "auto";
    // ... resten av befintlig kod ...
  });

  return bookmarkElement;
}

function findFavicon(url, callback) {
  // Se till att URL:en inte har en avslutande snedstreck
  const baseUrl = url.replace(/\/$/, "");

  // Definiera potentiella favicon-sökvägar
  const potentialFavicons = [
    `${baseUrl}/favicon.ico`,
    `${baseUrl}/favicon.png`,
    `${baseUrl}/favicon.gif`,
    `${baseUrl}/favicon.jpg`,
    `${baseUrl}/favicon.svg`,
    `${baseUrl}/apple-touch-icon.png`, // För Apple-enheter
    `${baseUrl}/android-chrome-192x192.png`, // För Android-enheter
    `${baseUrl}/mstile-150x150.png`, // För Windows Tiles
  ];

  let found = false;

  // Funktion för att testa nästa favicon-URL
  function testNext() {
    if (potentialFavicons.length === 0) {
      callback(null); // Ingen favicon hittades
      return;
    }

    const faviconUrl = potentialFavicons.shift();
    const img = new Image();

    img.onload = function () {
      if (!found) {
        found = true;
        callback(faviconUrl); // Favicon hittad
      }
    };

    img.onerror = function () {
      if (!found) {
        testNext(); // Testa nästa URL
      }
    };

    img.src = faviconUrl;
  }

  // Starta testprocessen
  testNext();
}

function getFavicon(url) {
  const extensionId = extId; // Ersätt med ditt extension-ID
  return new Promise((resolve, reject) => {
    // Timeout för att undvika långa väntetider
    const timeout = setTimeout(() => {
      reject(new Error("Favicon fetch timeout"));
    }, 5000);

    chrome.runtime.sendMessage({ action: "fetchFavicon", url }, (response) => {
      clearTimeout(timeout);

      if (chrome.runtime.lastError) {
        // Fallback to embedded SVG icon on communication error
        const fallbackUrl =
          "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHZpZXdCb3g9IjAgMCAzMiAzMiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iNCIgZmlsbD0iIzQ1NmJmNiIvPgo8cGF0aCBkPSJNOCAxMkgxNlY4SDE4VjEySDI0VjE0SDI0VjIwSDI0VjI0SDhWMjBIOFYxNEg4VjEyWiIgZmlsbD0id2hpdGUiLz4KPC9zdmc+";
        resolve(fallbackUrl);
        return;
      }

      if (response && response.faviconUrl) {
        resolve(response.faviconUrl);
      } else {
        // Fallback to embedded SVG icon if no response
        const fallbackUrl =
          "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHZpZXdCb3g9IjAgMCAzMiAzMiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iNCIgZmlsbD0iIzQ1NmJmNiIvPgo8cGF0aCBkPSJNOCAxMkgxNlY4SDE4VjEySDI0VjE0SDI0VjIwSDI0VjI0SDhWMjBIOFYxNEg4VjEyWiIgZmlsbD0id2hpdGUiLz4KPC9zdmc+";
        resolve(fallbackUrl);
      }
    });
  });
}

function getFavicon_old2(cardUrl) {
  try {
    findFavicon(cardUrl, function (faviconUrl) {
      if (faviconUrl) {
        return faviconUrl;
      } else {
        console.log("Ingen favicon hittades i submapp vi försöker igen.");
        const url = new URL(cardUrl);

        // Construct base URL for the website
        const baseUrl = url.protocol + "//" + url.hostname;
        findFavicon(baseUrl, function (faviconUrl) {
          if (faviconUrl) {
            return faviconUrl;
          } else {
            console.log("Ingen favicon hittades för den angivna URL:en.");
            console.log(
              `https://www.google.com/s2/favicons?domain=${cardUrl}&sz=32`,
            );
            return `https://www.google.com/s2/favicons?domain=${cardUrl}&sz=32`;
          }
        });
      }
    });

    // Parse the given URL
    const url = new URL(cardUrl);

    // Construct base URL for the website
    const baseUrl = url.protocol + "//" + url.hostname;
    console.log("Base URL:", baseUrl);
    // Return the assumed favicon location
    return baseUrl + "/favicon.ico";
  } catch (error) {
    console.error("Invalid URL provided:", cardUrl);
    return `https://www.google.com/s2/favicons?domain=${cardUrl}&sz=32`;
  }
}

async function getFaviconOld(url) {
  try {
    const domain = new URL(url).hostname;
    const faviconUrl = `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
    const response = await fetch(faviconUrl);
    if (response.ok) {
      return faviconUrl;
    }
  } catch (error) {
    console.error("Error fetching favicon:", error);
  }
  return "default-icon.png";
}
// Helper function to enrich a single bookmark
function enrichBookmark(bookmark) {
  return {
    ...bookmark,
    parentCollection: bookmark.parentCollection || generateUUID(), // Behåll befintligt eller generera nytt
    id: bookmark.id || generateUUID(),
    lastModified: bookmark.lastModified || Date.now(),
    deleted: bookmark.deleted || false,
  };
}

// Helper function to enrich a single collection
function enrichCollection(collection) {
  return {
    id: generateUUID(),
    name: "New Collection",
    isOpen: true,
    lastModified: Date.now(),
    deleted: false,
    position: 0,
    bookmarks: [],
    spaces: ["Bookmarks"], // Default: tillhör Bookmarks space (bakåtkompatibilitet)
    ...collection,
    // Ensure lastModified is a valid number (for old collections that might not have it)
    lastModified:
      collection.lastModified && Number(collection.lastModified)
        ? Number(collection.lastModified)
        : Date.now(),
    bookmarks: (collection.bookmarks || []).map(enrichBookmark),
    // Säkerställ att spaces alltid är en array och innehåller minst Bookmarks
    spaces:
      Array.isArray(collection.spaces) && collection.spaces.length > 0
        ? collection.spaces
        : ["Bookmarks"],
  };
}

// HELPER FUNCTION TO ENRICH A SINGLE SPACE
function enrichSpace(space) {
  // Om spacet är en gammal sträng, konvertera det först
  if (typeof space === "string") {
    space = { name: space };
  }

  // Säkerställ att alla fält finns och har rätt typ
  return {
    name: space.name || "Unnamed Space", // Fallback
    deleted: space.deleted || false,
    // Without a date it counts as the oldest. With today's date, the default space of a new
    // install would bring back one that was deleted on another computer.
    lastModified: Number(space.lastModified) || 0,
  };
}

function formatDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0"); // Månader är 0-indexerade
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Uppdaterad funktion för att lägga till en ny samling
function addCollection() {
  const modal = document.getElementById("addCollectionModal");
  const nameInput = document.getElementById("newCollectionNameInput");
  const breadcrumbSpace = document.getElementById("breadcrumbSpaceName");
  const breadcrumbCollection = document.getElementById(
    "breadcrumbCollectionName",
  );

  if (!modal || !nameInput) return;

  const currentSpace = bookmarkManagerData.currentSpace || "Bookmarks";
  if (breadcrumbSpace) {
    breadcrumbSpace.textContent = currentSpace;
  }

  nameInput.value = "";
  if (breadcrumbCollection) {
    breadcrumbCollection.textContent = "";
  }

  modal.style.display = "block";
  setTimeout(() => {
    nameInput.focus();
  }, 50);
}

function closeAddCollectionModal() {
  const modal = document.getElementById("addCollectionModal");
  if (modal) {
    modal.style.display = "none";
  }
}

function confirmAddCollection() {
  const nameInput = document.getElementById("newCollectionNameInput");
  if (!nameInput) return;

  const name = nameInput.value.trim();
  if (!name) {
    nameInput.focus();
    return;
  }

  // One place before the first, so that the other collections do not have to change
  const firstPosition = Math.min(
    1,
    ...bookmarkManagerData.collections.map((c) => c.position || 0),
  );

  const currentSpace = bookmarkManagerData.currentSpace || "Bookmarks";
  const newCollection = {
    id: generateUUID(),
    name: name,
    isOpen: true,
    lastModified: Date.now(),
    deleted: false,
    position: firstPosition - 1,
    bookmarks: [],
    spaces: [currentSpace],
  };
  bookmarkManagerData.collections.push(newCollection);
  renderCollections();
  saveToLocalStorage();
  closeAddCollectionModal();
}

function initializeAddCollectionModal() {
  const modal = document.getElementById("addCollectionModal");
  const nameInput = document.getElementById("newCollectionNameInput");
  const breadcrumbCollection = document.getElementById(
    "breadcrumbCollectionName",
  );
  const closeBtn = document.getElementById("closeAddCollectionModal");
  const cancelBtn = document.getElementById("cancelAddCollectionBtn");
  const confirmBtn = document.getElementById("confirmAddCollectionBtn");

  if (nameInput) {
    nameInput.addEventListener("input", (e) => {
      if (breadcrumbCollection) {
        breadcrumbCollection.textContent = e.target.value;
      }
    });

    nameInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        confirmAddCollection();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeAddCollectionModal();
      }
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener("click", closeAddCollectionModal);
  }

  if (cancelBtn) {
    cancelBtn.addEventListener("click", closeAddCollectionModal);
  }

  if (confirmBtn) {
    confirmBtn.addEventListener("click", confirmAddCollection);
  }

  if (modal) {
    window.addEventListener("click", (event) => {
      if (event.target === modal) {
        closeAddCollectionModal();
      }
    });
  }
}

// The edit windows call these when saving instead of keeping the object from when they were
// opened: a sync in between replaces the data, and a change to the old object would be lost.
// "google.com" becomes "https://google.com". Returns "" when it cannot be an address.
function normalizeUrl(input) {
  const text = (input || "").trim();
  const hasProtocol =
    /^([a-z][a-z\d+.-]*:\/\/|(about|blob|data|javascript|mailto|tel|view-source):)/i;
  const isLocal = /^(localhost|\d+(\.\d+){3})([:/?#]|$)/i;

  const url = hasProtocol.test(text)
    ? text
    : `${isLocal.test(text) ? "http" : "https"}://${text.replace(/^\/\//, "")}`;
  // Chrome accepts spaces in the site name, but no site has them
  const hasSpaceInHost = /^[a-z][a-z\d+.-]*:\/\/[^/?#]*\s/i.test(url);
  return URL.canParse(url) && !hasSpaceInHost ? url : "";
}

// Pages that make sense as a bookmark: not chrome://, not this or other extensions
function isSavableTab(tab) {
  return /^(https?|file):/i.test(tab.url || "");
}

function findCollection(collectionId) {
  return bookmarkManagerData.collections.find((c) => c.id === collectionId);
}

function findBookmark(bookmarkId) {
  return bookmarkManagerData.collections
    .flatMap((c) => c.bookmarks)
    .find((b) => b.id === bookmarkId);
}

function getPrimarySpaceForCollection(collection) {
  const currentSpace = bookmarkManagerData.currentSpace || "Bookmarks";
  if (Array.isArray(collection?.spaces) && collection.spaces.length > 0) {
    if (collection.spaces.includes(currentSpace)) {
      return currentSpace;
    }
    return collection.spaces[0];
  }
  return currentSpace;
}

function createStandardModal({ title, contentClass = "add-collection-modal-content", onClose }) {
  const modal = document.createElement("div");
  modal.className = "modal";
  modal.style.display = "block";

  const modalContent = document.createElement("div");
  modalContent.className = `modal-content ${contentClass}`;

  const closeBtn = document.createElement("span");
  closeBtn.className = "close-modal";
  closeBtn.innerHTML = "&times;";

  const modalBody = document.createElement("div");
  modalBody.className = "add-collection-modal-body";

  const section = document.createElement("div");
  section.className = "settings-section";
  section.style.marginBottom = "0";

  const heading = document.createElement("h3");
  heading.textContent = title;
  section.appendChild(heading);

  modalBody.appendChild(section);
  modalContent.appendChild(closeBtn);
  modalContent.appendChild(modalBody);
  modal.appendChild(modalContent);

  let isClosed = false;
  function closeModal() {
    if (isClosed) return;
    isClosed = true;
    document.removeEventListener("keydown", handleEscKey);
    if (modal.parentNode) {
      modal.parentNode.removeChild(modal);
    }
    if (typeof onClose === "function") {
      onClose();
    }
  }

  function handleEscKey(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      closeModal();
    }
  }

  closeBtn.addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) {
      closeModal();
    }
  });
  document.addEventListener("keydown", handleEscKey);

  document.body.appendChild(modal);

  return { modal, modalContent, section, closeModal };
}

function createModalBreadcrumb({ space, collection, bookmark }) {
  const breadcrumb = document.createElement("div");
  breadcrumb.className = "collection-breadcrumb";

  const spaceSpan = document.createElement("span");
  spaceSpan.className = "breadcrumb-space";
  spaceSpan.textContent = space || "Bookmarks";
  breadcrumb.appendChild(spaceSpan);

  let collectionSpan = null;
  if (collection !== undefined) {
    const sep1 = document.createElement("span");
    sep1.className = "breadcrumb-separator";
    sep1.textContent = ">";
    breadcrumb.appendChild(sep1);

    collectionSpan = document.createElement("span");
    collectionSpan.className = "breadcrumb-collection";
    collectionSpan.textContent = collection;
    breadcrumb.appendChild(collectionSpan);
  }

  let bookmarkSpan = null;
  if (bookmark !== undefined) {
    const sep2 = document.createElement("span");
    sep2.className = "breadcrumb-separator";
    sep2.textContent = ">";
    breadcrumb.appendChild(sep2);

    bookmarkSpan = document.createElement("span");
    bookmarkSpan.className = "breadcrumb-bookmark";
    bookmarkSpan.textContent = bookmark;
    breadcrumb.appendChild(bookmarkSpan);
  }

  return { breadcrumb, spaceSpan, collectionSpan, bookmarkSpan };
}

// Uppdaterad funktion för att redigera en samling
function editCollection(collectionId) {
  const collection = bookmarkManagerData.collections.find(
    (c) => c.id === collectionId,
  );
  if (!collection) return;

  const { section, closeModal } = createStandardModal({
    title: "Edit Collection",
  });

  const { breadcrumb, collectionSpan } = createModalBreadcrumb({
    space: getPrimarySpaceForCollection(collection),
    collection: collection.name || "",
  });
  section.appendChild(breadcrumb);

  const formGroup = document.createElement("div");
  formGroup.className = "form-group";

  const label = document.createElement("label");
  label.className = "form-label";
  label.setAttribute("for", "editCollectionNameInput");
  label.textContent = "Name";

  const input = document.createElement("input");
  input.type = "text";
  input.id = "editCollectionNameInput";
  input.className = "form-input";
  input.placeholder = "Collection name...";
  input.value = collection.name || "";

  input.addEventListener("input", () => {
    input.classList.remove("input-error");
    if (collectionSpan) {
      collectionSpan.textContent = input.value;
    }
  });

  formGroup.appendChild(label);
  formGroup.appendChild(input);
  section.appendChild(formGroup);

  const actions = document.createElement("div");
  actions.className = "add-collection-actions";

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn btn-secondary";
  cancelBtn.textContent = "Cancel";

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "btn btn-primary";
  saveBtn.textContent = "Save";

  actions.appendChild(cancelBtn);
  actions.appendChild(saveBtn);
  section.appendChild(actions);

  function saveCollection() {
    const newName = input.value.trim();
    if (!newName) {
      input.classList.add("input-error");
      input.focus();
      return;
    }
    const currentCollection = findCollection(collectionId);
    if (newName !== currentCollection.name) {
      currentCollection.name = newName;
      currentCollection.lastModified = Date.now();
      saveToLocalStorage();
      renderCollections();
    }
    closeModal();
  }

  cancelBtn.addEventListener("click", closeModal);
  saveBtn.addEventListener("click", saveCollection);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      saveCollection();
    }
  });

  setTimeout(() => {
    input.focus();
    input.select();
  }, 50);
}

function editCollectionSpaces(collectionId) {
  const collection = bookmarkManagerData.collections.find(
    (c) => c.id === collectionId,
  );
  if (!collection) return;

  migrateSpacesToObjectFormat();
  const availableSpaces =
    bookmarkManagerData.spaces
      .filter((space) => !space.deleted)
      .map((space) => space.name) || ["Bookmarks"];
  const currentSpaces =
    Array.isArray(collection.spaces) && collection.spaces.length > 0
      ? collection.spaces
      : ["Bookmarks"];

  const { section, closeModal } = createStandardModal({
    title: "Manage Spaces",
  });

  const formatSpacesLabel = (spacesList) =>
    spacesList.length > 0 ? spacesList.join(", ") : "Bookmarks";

  const { breadcrumb, spaceSpan } = createModalBreadcrumb({
    space: formatSpacesLabel(currentSpaces),
    collection: collection.name || "",
  });
  section.appendChild(breadcrumb);

  const formGroup = document.createElement("div");
  formGroup.className = "form-group";

  const label = document.createElement("label");
  label.className = "form-label";
  label.textContent = "Select spaces for this collection";
  formGroup.appendChild(label);

  const spacesListEl = document.createElement("div");
  spacesListEl.className = "modal-spaces-list";

  const checkboxes = [];
  availableSpaces.forEach((spaceName) => {
    const isChecked = currentSpaces.includes(spaceName);
    const optionLabel = document.createElement("label");
    optionLabel.className = `modal-space-option${isChecked ? " is-checked" : ""}`;

    const nameSpan = document.createElement("span");
    nameSpan.textContent = spaceName;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = spaceName;
    checkbox.checked = isChecked;

    checkbox.addEventListener("change", () => {
      optionLabel.classList.toggle("is-checked", checkbox.checked);
      const selected = checkboxes
        .filter((cb) => cb.checked)
        .map((cb) => cb.value);
      if (spaceSpan) {
        spaceSpan.textContent = formatSpacesLabel(selected);
      }
    });

    optionLabel.appendChild(nameSpan);
    optionLabel.appendChild(checkbox);
    spacesListEl.appendChild(optionLabel);
    checkboxes.push(checkbox);
  });

  formGroup.appendChild(spacesListEl);
  section.appendChild(formGroup);

  const actions = document.createElement("div");
  actions.className = "add-collection-actions";

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn btn-secondary";
  cancelBtn.textContent = "Cancel";

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "btn btn-primary";
  saveBtn.textContent = "Save";

  actions.appendChild(cancelBtn);
  actions.appendChild(saveBtn);
  section.appendChild(actions);

  function saveSpaces() {
    let selectedSpaces = checkboxes
      .filter((cb) => cb.checked)
      .map((cb) => cb.value);
    if (selectedSpaces.length === 0) {
      selectedSpaces = [bookmarkManagerData.currentSpace || "Bookmarks"];
    }
    const currentCollection = findCollection(collectionId);
    currentCollection.spaces = selectedSpaces;
    currentCollection.lastModified = Date.now();
    saveToLocalStorage();
    renderCollections();
    closeModal();
  }

  cancelBtn.addEventListener("click", closeModal);
  saveBtn.addEventListener("click", saveSpaces);
}

// Uppdaterad toggleCollection funktion
function toggleCollection(collectionId) {
  const collection = bookmarkManagerData.collections.find(
    (c) => c.id === collectionId,
  );
  if (collection) {
    collection.isOpen = !collection.isOpen;

    const collectionElement = document.querySelector(
      `.collection[data-collection-id="${collectionId}"]`,
    );
    if (collectionElement) {
      collectionElement.classList.toggle("is-open", collection.isOpen);
    }

    saveToLocalStorage();
  }
}

// Uppdaterad funktion för att ta bort en samling
function deleteCollection(collectionId) {
  const collection = bookmarkManagerData.collections.find(
    (c) => c.id === collectionId,
  );
  if (!collection) return;

  const activeBookmarksCount = (collection.bookmarks || []).filter(
    (b) => !b.deleted,
  ).length;
  const subtitle =
    activeBookmarksCount > 0
      ? `${activeBookmarksCount} bookmark(s) in this collection will also be removed.`
      : "This action cannot be undone.";

  showDeleteConfirmation(
    "Delete Collection",
    `Are you sure you want to delete "${collection.name}"?`,
    subtitle,
    () => {
      const currentCollection = findCollection(collectionId);
      currentCollection.deleted = true;
      currentCollection.lastModified = Date.now();
      saveToLocalStorage();
      renderCollections();
    },
    {
      space: getPrimarySpaceForCollection(collection),
      collection: collection.name || "",
    },
  );
}

// Uppdaterad funktion för att lägga till ett bokmärke
async function addBookmark(collectionId) {
  const collection = bookmarkManagerData.collections.find(
    (c) => c.id === collectionId,
  );
  if (!collection) return;

  const { section, closeModal } = createStandardModal({
    title: "Create Bookmark",
    contentClass: "bookmark-modal-content",
  });

  const { breadcrumb, bookmarkSpan } = createModalBreadcrumb({
    space: getPrimarySpaceForCollection(collection),
    collection: collection.name || "",
    bookmark: "New bookmark",
  });
  section.appendChild(breadcrumb);

  // Title field
  const titleGroup = document.createElement("div");
  titleGroup.className = "form-group";
  const titleLabel = document.createElement("label");
  titleLabel.className = "form-label";
  titleLabel.setAttribute("for", "bookmarkTitleInput");
  titleLabel.textContent = "Title";
  const titleInput = document.createElement("input");
  titleInput.type = "text";
  titleInput.id = "bookmarkTitleInput";
  titleInput.className = "form-input";
  titleInput.placeholder = "Bookmark title...";
  titleGroup.appendChild(titleLabel);
  titleGroup.appendChild(titleInput);

  // URL field
  const urlGroup = document.createElement("div");
  urlGroup.className = "form-group";
  const urlLabel = document.createElement("label");
  urlLabel.className = "form-label";
  urlLabel.setAttribute("for", "bookmarkUrlInput");
  urlLabel.textContent = "URL";
  const urlInput = document.createElement("input");
  urlInput.type = "url";
  urlInput.id = "bookmarkUrlInput";
  urlInput.className = "form-input";
  urlInput.value = "https://";
  urlInput.placeholder = "https://example.com";
  urlGroup.appendChild(urlLabel);
  urlGroup.appendChild(urlInput);

  // Description field
  const descGroup = document.createElement("div");
  descGroup.className = "form-group";
  const descLabelRow = document.createElement("div");
  descLabelRow.className = "form-label-row";
  const descLabel = document.createElement("label");
  descLabel.className = "form-label";
  descLabel.setAttribute("for", "bookmarkDescInput");
  descLabel.textContent = "Description (optional)";
  const charCount = document.createElement("span");
  charCount.className = "form-char-count";
  charCount.textContent = "0/55";
  descLabelRow.appendChild(descLabel);
  descLabelRow.appendChild(charCount);

  const descInput = document.createElement("textarea");
  descInput.id = "bookmarkDescInput";
  descInput.className = "form-input form-textarea";
  descInput.maxLength = 55;
  descInput.placeholder = "Short description (max 55 characters)...";
  descGroup.appendChild(descLabelRow);
  descGroup.appendChild(descInput);

  section.appendChild(titleGroup);
  section.appendChild(urlGroup);
  section.appendChild(descGroup);

  const actions = document.createElement("div");
  actions.className = "add-collection-actions";

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn btn-secondary";
  cancelBtn.textContent = "Cancel";

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "btn btn-primary";
  saveBtn.textContent = "Create";

  actions.appendChild(cancelBtn);
  actions.appendChild(saveBtn);
  section.appendChild(actions);

  titleInput.addEventListener("input", () => {
    titleInput.classList.remove("input-error");
    if (bookmarkSpan) {
      bookmarkSpan.textContent = titleInput.value.trim() || "New bookmark";
    }
  });

  urlInput.addEventListener("input", () => {
    urlInput.classList.remove("input-error");
  });

  descInput.addEventListener("input", () => {
    charCount.textContent = `${descInput.value.length}/55`;
  });

  async function saveBookmark() {
    const newTitle = titleInput.value.trim();
    const newUrl = normalizeUrl(urlInput.value);
    const newDescription = descInput.value.trim();

    if (!newTitle || !newUrl) {
      if (!newTitle) {
        titleInput.classList.add("input-error");
        titleInput.focus();
      } else {
        urlInput.classList.add("input-error");
        urlInput.focus();
      }
      return;
    }

    saveBtn.textContent = "Creating...";
    saveBtn.disabled = true;

    try {
      const icon = await getFavicon(newUrl);
      const currentCollection = findCollection(collectionId);
      const newBookmark = {
        id: generateUUID(),
        parentCollection: collectionId,
        title: newTitle,
        url: newUrl,
        description: newDescription,
        icon: icon,
        lastModified: Date.now(),
        deleted: false,
        position: currentCollection.bookmarks.length,
      };

      currentCollection.bookmarks.push(newBookmark);
      saveToLocalStorage();
      renderCollections();
      closeModal();
    } catch (error) {
      console.error("Error creating bookmark:", error);
      saveBtn.textContent = "Create";
      saveBtn.disabled = false;
      urlInput.classList.add("input-error");
      urlInput.focus();
      handleBookmarkError(error);
    }
  }

  cancelBtn.addEventListener("click", closeModal);
  saveBtn.addEventListener("click", saveBookmark);

  [titleInput, urlInput].forEach((el) => {
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        saveBookmark();
      }
    });
  });

  descInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      saveBookmark();
    }
  });

  setTimeout(() => {
    titleInput.focus();
  }, 50);
}

function handleBookmarkError(error) {
  console.error("Bookmark Error:", error);
  const errorMessage = error.message || "An unknown error occurred";

  const errorDiv = document.createElement("div");
  errorDiv.className = "error-message";
  errorDiv.textContent = `Error: ${errorMessage}`;

  document.body.appendChild(errorDiv);
  setTimeout(() => errorDiv.remove(), 5000);
}

// Uppdaterad funktion för att redigera ett bokmärke
async function editBookmark(collectionId, bookmarkId) {
  const collection = bookmarkManagerData.collections.find(
    (c) => c.id === collectionId,
  );
  if (!collection) return;

  const bookmark = collection.bookmarks.find((b) => b.id === bookmarkId);
  if (!bookmark) return;

  const { section, closeModal } = createStandardModal({
    title: "Edit Bookmark",
    contentClass: "bookmark-modal-content",
  });

  const { breadcrumb, bookmarkSpan } = createModalBreadcrumb({
    space: getPrimarySpaceForCollection(collection),
    collection: collection.name || "",
    bookmark: bookmark.title || "",
  });
  section.appendChild(breadcrumb);

  // Title field
  const titleGroup = document.createElement("div");
  titleGroup.className = "form-group";
  const titleLabel = document.createElement("label");
  titleLabel.className = "form-label";
  titleLabel.setAttribute("for", "bookmarkTitleInput");
  titleLabel.textContent = "Title";
  const titleInput = document.createElement("input");
  titleInput.type = "text";
  titleInput.id = "bookmarkTitleInput";
  titleInput.className = "form-input";
  titleInput.value = bookmark.title || "";
  titleInput.placeholder = "Bookmark title...";
  titleGroup.appendChild(titleLabel);
  titleGroup.appendChild(titleInput);

  // URL field
  const urlGroup = document.createElement("div");
  urlGroup.className = "form-group";
  const urlLabel = document.createElement("label");
  urlLabel.className = "form-label";
  urlLabel.setAttribute("for", "bookmarkUrlInput");
  urlLabel.textContent = "URL";
  const urlInput = document.createElement("input");
  urlInput.type = "url";
  urlInput.id = "bookmarkUrlInput";
  urlInput.className = "form-input";
  urlInput.value = bookmark.url || "";
  urlInput.placeholder = "https://example.com";
  urlGroup.appendChild(urlLabel);
  urlGroup.appendChild(urlInput);

  // Description field
  const initialDesc = bookmark.description || "";
  const descGroup = document.createElement("div");
  descGroup.className = "form-group";
  const descLabelRow = document.createElement("div");
  descLabelRow.className = "form-label-row";
  const descLabel = document.createElement("label");
  descLabel.className = "form-label";
  descLabel.setAttribute("for", "bookmarkDescInput");
  descLabel.textContent = "Description (optional)";
  const charCount = document.createElement("span");
  charCount.className = "form-char-count";
  charCount.textContent = `${initialDesc.length}/55`;
  descLabelRow.appendChild(descLabel);
  descLabelRow.appendChild(charCount);

  const descInput = document.createElement("textarea");
  descInput.id = "bookmarkDescInput";
  descInput.className = "form-input form-textarea";
  descInput.maxLength = 55;
  descInput.value = initialDesc;
  descInput.placeholder = "Short description (max 55 characters)...";
  descGroup.appendChild(descLabelRow);
  descGroup.appendChild(descInput);

  section.appendChild(titleGroup);
  section.appendChild(urlGroup);
  section.appendChild(descGroup);

  const actions = document.createElement("div");
  actions.className = "add-collection-actions";

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn btn-secondary";
  cancelBtn.textContent = "Cancel";

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "btn btn-primary";
  saveBtn.textContent = "Save";

  actions.appendChild(cancelBtn);
  actions.appendChild(saveBtn);
  section.appendChild(actions);

  titleInput.addEventListener("input", () => {
    titleInput.classList.remove("input-error");
    if (bookmarkSpan) {
      bookmarkSpan.textContent = titleInput.value.trim() || bookmark.title || "";
    }
  });

  urlInput.addEventListener("input", () => {
    urlInput.classList.remove("input-error");
  });

  descInput.addEventListener("input", () => {
    charCount.textContent = `${descInput.value.length}/55`;
  });

  async function saveBookmark() {
    const newTitle = titleInput.value.trim();
    const newUrl = normalizeUrl(urlInput.value);
    const newDescription = descInput.value.trim();

    if (!newTitle || !newUrl) {
      if (!newTitle) {
        titleInput.classList.add("input-error");
        titleInput.focus();
      } else {
        urlInput.classList.add("input-error");
        urlInput.focus();
      }
      return;
    }

    saveBtn.textContent = "Saving...";
    saveBtn.disabled = true;

    try {
      let newIcon = bookmark.icon;
      if (newUrl !== bookmark.url) {
        newIcon = await getFavicon(newUrl);
      }

      Object.assign(findBookmark(bookmarkId), {
        title: newTitle,
        url: newUrl,
        description: newDescription,
        icon: newIcon,
        lastModified: Date.now(),
      });

      saveToLocalStorage();
      renderCollections();
      closeModal();
    } catch (error) {
      console.error("Error saving bookmark:", error);
      saveBtn.textContent = "Save";
      saveBtn.disabled = false;
      urlInput.classList.add("input-error");
      urlInput.focus();
    }
  }

  cancelBtn.addEventListener("click", closeModal);
  saveBtn.addEventListener("click", saveBookmark);

  [titleInput, urlInput].forEach((el) => {
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        saveBookmark();
      }
    });
  });

  descInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      saveBookmark();
    }
  });

  setTimeout(() => {
    titleInput.focus();
    titleInput.select();
  }, 50);
}

// Uppdaterad funktion för att ta bort ett bokmärke
function deleteBookmark(collectionId, bookmarkId) {
  const collection = bookmarkManagerData.collections.find(
    (c) => c.id === collectionId,
  );
  if (!collection) return;

  const bookmark = collection.bookmarks.find((b) => b.id === bookmarkId);
  if (!bookmark) return;

  showDeleteConfirmation(
    "Delete Bookmark",
    `Are you sure you want to delete "${bookmark.title}"?`,
    "This action cannot be undone.",
    () => {
      const currentBookmark = findBookmark(bookmarkId);
      currentBookmark.deleted = true;
      currentBookmark.lastModified = Date.now();
      saveToLocalStorage();
      renderCollections();
    },
    {
      space: getPrimarySpaceForCollection(collection),
      collection: collection.name || "",
      bookmark: bookmark.title || "",
    },
  );
}

function showDeleteConfirmation(
  title,
  message,
  subtitle,
  onConfirm,
  breadcrumbConfig = null,
  confirmLabel = "Delete",
) {
  const { section, closeModal } = createStandardModal({
    title,
  });

  if (breadcrumbConfig) {
    const { breadcrumb } = createModalBreadcrumb(breadcrumbConfig);
    section.appendChild(breadcrumb);
  }

  const dangerBox = document.createElement("div");
  dangerBox.className = "modal-danger-box";

  const msgEl = document.createElement("p");
  msgEl.className = "modal-danger-message";
  msgEl.textContent = message;
  dangerBox.appendChild(msgEl);

  if (subtitle) {
    const subEl = document.createElement("p");
    subEl.className = "modal-danger-subtitle";
    subEl.textContent = subtitle;
    dangerBox.appendChild(subEl);
  }

  section.appendChild(dangerBox);

  const actions = document.createElement("div");
  actions.className = "add-collection-actions";

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn btn-secondary";
  cancelBtn.textContent = "Cancel";

  const confirmBtn = document.createElement("button");
  confirmBtn.type = "button";
  confirmBtn.className = "btn btn-danger";
  confirmBtn.textContent = confirmLabel;

  actions.appendChild(cancelBtn);
  actions.appendChild(confirmBtn);
  section.appendChild(actions);

  function handleConfirm() {
    closeModal();
    if (onConfirm) onConfirm();
  }

  cancelBtn.addEventListener("click", closeModal);
  confirmBtn.addEventListener("click", handleConfirm);

  setTimeout(() => {
    cancelBtn.focus();
  }, 50);
}

function launchCollection(collectionId) {
  const collection = bookmarkManagerData.collections.find(
    (c) => c.id === collectionId,
  );
  if (collection) {
    const urls = collection.bookmarks
      .filter((b) => !b.deleted)
      .map((bookmark) => normalizeUrl(bookmark.url))
      .filter(Boolean);
    const extensionId = extId; // Ersätt med ditt extension-ID

    chrome.runtime.sendMessage(
      {
        action: "launchCollection",
        urls: urls,
        collectionName: collection.name,
      },
      (response) => {
        if (chrome.runtime.lastError) {
          console.error(
            "Error launching collection:",
            chrome.runtime.lastError,
          );
          alert(
            "Error launching collection. Make sure the extension is installed and active.",
          );
        } else if (response && response.success) {
          console.log("Collection launched successfully");
        } else {
          console.error("Failed to launch collection");
          alert("Failed to launch collection. Please try again.");
        }
      },
    );
  }
}

// The order has its own date. Changing lastModified here would make every item look edited,
// and the next sync would undo renames and deletions made on other computers.
function renumberPositions(items) {
  const now = Date.now();
  items.forEach((item, index) => {
    item.position = index;
    item.positionModified = now;
  });
}

// Puts an item right before another one, or last when there is no other one
function placeItem(items, item, nextId) {
  const others = items.filter((other) => other !== item);
  // Deleted ones are not on screen: they go last
  others.sort(
    (a, b) => a.deleted - b.deleted || (a.position || 0) - (b.position || 0),
  );
  let index = others.findIndex((other) =>
    nextId ? other.id === nextId : other.deleted,
  );
  if (index === -1) index = others.length;
  others.splice(index, 0, item);
  renumberPositions(others);
  return others;
}

function moveCollection(collectionId, direction) {
  const visible = getVisibleCollections();
  const index = visible.findIndex((c) => c.id === collectionId);
  if (index === -1 || !visible[index + direction]) return;

  bookmarkManagerData.collections = placeItem(
    bookmarkManagerData.collections,
    visible[index],
    visible[direction < 0 ? index - 1 : index + 2]?.id,
  );
  saveToLocalStorage();
  renderCollections();
}

// Uppdaterad dragStartCollection funktion
function dragStartCollection(e) {
  const collectionElement = this.closest(".collection");
  if (collectionElement) {
    const collectionId = collectionElement.dataset.collectionId;

    draggedItem = {
      type: "collection",
      element: collectionElement,
      collectionId: collectionId,
    };
    setTimeout(() => collectionElement.classList.add("dragging"), 0);
    e.dataTransfer.effectAllowed = "copyMove"; // Tillåt både copy och move för spaces drop
    e.dataTransfer.setData("text/plain", collectionId);
    e.dataTransfer.setData(
      "application/json",
      JSON.stringify({ type: "collection", id: collectionId }),
    );

    // Visa drop-zones för spaces om spaces-fliken är aktiv
    console.log("Starting collection drag, calling showSpaceDropZones"); // Debug log
    showSpaceDropZones();
  } else {
    console.warn("Collection element not found for drag start");
  }
}

// Uppdaterad dragStartBookmark funktion
function dragStartBookmark(e) {
  console.debug("dragStartBookmark initiated!");
  const bookmarkElement = this;
  const collectionId =
    bookmarkElement.closest(".collection").dataset.collectionId;
  const bookmarkId = bookmarkElement.dataset.bookmarkId;

  draggedItem = {
    type: "bookmark",
    element: bookmarkElement,
    collectionId: collectionId,
    bookmarkId: bookmarkId,
  };
  setTimeout(() => bookmarkElement.classList.add("dragging"), 0);
  e.dataTransfer.effectAllowed = "move";
}

// Shows where the dragged item will land
function showPlaceholder(parent, nextElement) {
  if (!placeholder) {
    placeholder = document.createElement("div");
    placeholder.className = "placeholder";
  }
  if (draggedItem.type === "bookmark") {
    placeholder.style.height = `${draggedItem.element.offsetHeight}px`;
  }
  parent.insertBefore(placeholder, nextElement);
}

// The element that comes right after the placeholder, not counting the dragged one
function getElementAfterPlaceholder(parent, selector) {
  if (placeholder?.parentNode !== parent) return undefined;
  let next = placeholder.nextElementSibling;
  while (next && (next === draggedItem.element || !next.matches(selector))) {
    next = next.nextElementSibling;
  }
  return next;
}

// Uppdaterad dragEnd funktion
function dragEnd(e) {
  if (draggedItem && draggedItem.element) {
    draggedItem.element.classList.remove("dragging");
  }
  placeholder?.remove();
  placeholder = null;

  // Dölj space drop-zones
  hideSpaceDropZones();

  if (draggedItem) {
    draggedItem = null;
    fetchChromeTabs(); // the list waits while something is being dragged
  }
}

// Uppdaterad dragOverCollection funktion
function dragOverCollection(e) {
  if (!draggedItem) {
    return;
  }

  // Låt Chrome Groups och Windows bubbla vidare till rätt handler
  if (
    draggedItem.type === "chromeTabGroup" ||
    draggedItem.type === "chromeWindow" ||
    draggedItem.type === "chromeTab"
  ) {
    e.stopPropagation();
    e.preventDefault(); // Tillåt drop av tab-grupper
    return;
  }

  if (draggedItem.type !== "collection") {
    return;
  }

  e.preventDefault();
  e.dataTransfer.dropEffect = "move";

  // Hitta collections container
  const collectionsContainer = document.getElementById("collections");
  const collections = Array.from(
    collectionsContainer.querySelectorAll(".collection:not(.dragging)"),
  );

  // Beräkna Y-position för muspekaren relativt till collections container
  const mouseY = e.clientY;

  // Hitta närmaste collection baserat på musposition
  let closestCollection = null;
  let closestOffset = Number.NEGATIVE_INFINITY;
  let shouldPlaceBefore = true;

  collections.forEach((collection) => {
    const rect = collection.getBoundingClientRect();
    const centerY = rect.top + rect.height / 2;
    const offset = mouseY - centerY;

    // Uppdatera closest om vi hittar en collection som är närmare
    if (offset <= 0 && offset > closestOffset) {
      closestOffset = offset;
      closestCollection = collection;
      shouldPlaceBefore = true;
    } else if (offset > 0 && -offset > closestOffset) {
      closestOffset = -offset;
      closestCollection = collection;
      shouldPlaceBefore = false;
    }
  });

  if (!closestCollection) return; // it is the only one

  showPlaceholder(
    collectionsContainer,
    shouldPlaceBefore ? closestCollection : closestCollection.nextSibling,
  );
}

// Uppdaterad dropCollection funktion
function dropCollection(e) {
  e.preventDefault();

  if (!draggedItem || draggedItem.type !== "collection") {
    return;
  }

  const next = getElementAfterPlaceholder(this, ".collection");
  const collection = findCollection(draggedItem.collectionId);
  if (collection && next !== undefined) {
    bookmarkManagerData.collections = placeItem(
      bookmarkManagerData.collections,
      collection,
      next?.dataset.collectionId,
    );
    saveToLocalStorage();
  }

  dragEnd();
  renderCollections();
}

function dragOverBookmarkContainer(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";
  if (
    draggedItem &&
    (draggedItem.type === "bookmark" ||
      draggedItem.type === "chromeTab" ||
      draggedItem.type === "chromeWindow" ||
      draggedItem.type === "chromeTabGroup")
  ) {
    this.classList.add("drag-over");
  }
  // Over the free area of a collection: it goes last
  if (draggedItem?.type === "bookmark" && placeholder?.parentNode !== this) {
    showPlaceholder(this, null);
  }
}

function dragLeaveBookmarkContainer(e) {
  this.classList.remove("drag-over");
}

function dragOverBookmark(e) {
  if (!draggedItem) return;
  e.preventDefault();
  if (draggedItem.type !== "bookmark") return;

  // The cards are side by side, so the half of the card the pointer is on decides
  const rect = this.getBoundingClientRect();
  const isBefore = e.clientX < rect.left + rect.width / 2;
  showPlaceholder(this.parentElement, isBefore ? this : this.nextSibling);
}

// Uppdaterad dropBookmarkContainer funktion
function dropBookmarkContainer(e) {
  e.preventDefault();
  this.classList.remove("drag-over");

  // A collection being moved is handled by dropCollection
  if (draggedItem && draggedItem.type !== "collection") {
    const collectionElement = this.closest(".collection");
    const collectionId = collectionElement.dataset.collectionId;
    const collection = bookmarkManagerData.collections.find(
      (c) => c.id === collectionId,
    );
    if (!collection) return;

    if (
      draggedItem.type === "chromeTabGroup" ||
      draggedItem.type === "chromeWindow"
    ) {
      const tabsToSave = (draggedItem.data.tabs || []).filter(isSavableTab);
      tabsToSave.forEach((tab) => {
        const newBookmark = {
          id: generateUUID(),
          title: tab.title,
          url: tab.url,
          description: "",
          icon: tab.favIconUrl || "default-icon.png",
          lastModified: Date.now(),
          deleted: false,
          position: collection.bookmarks.length,
        };
        collection.bookmarks.push(newBookmark);
      });
      saveAndCloseTabs(tabsToSave);
      dragEnd();
      renderCollections();
      return;
    }

    if (draggedItem.type === "chromeTab") {
      if (draggedItem.data.url === chrome.runtime.getURL("bm.html")) {
        dragEnd();
        return;
      }
      const newBookmark = {
        id: generateUUID(),
        title: draggedItem.data.title,
        url: draggedItem.data.url,
        description: "",
        icon: draggedItem.data.icon || "default-icon.png",
        lastModified: Date.now(),
        deleted: false,
        position: collection.bookmarks.length,
      };
      collection.bookmarks.push(newBookmark);
      saveAndCloseTabs([draggedItem.data]);
    } else if (draggedItem.type === "bookmark") {
      const fromCollection = findCollection(draggedItem.collectionId);
      const movedBookmark = findBookmark(draggedItem.bookmarkId);
      if (fromCollection && movedBookmark) {
        const next = getElementAfterPlaceholder(this, ".bookmark");
        // A new place in the same collection is not an edit, only its order changes
        if (fromCollection !== collection) {
          fromCollection.bookmarks = fromCollection.bookmarks.filter(
            (b) => b !== movedBookmark,
          );
          movedBookmark.parentCollection = collectionId;
          movedBookmark.lastModified = Date.now();
        }
        collection.bookmarks = placeItem(
          collection.bookmarks,
          movedBookmark,
          next?.dataset.bookmarkId,
        );
      }
    }
    saveToLocalStorage();
    dragEnd();
    renderCollections();
  }
}

// Ny funktion för att skapa Chrome-flik element
function createChromeTabElement(tab, windowId) {
  const tabDiv = document.createElement("div");
  tabDiv.className = "tab";
  tabDiv.draggable = true;
  tabDiv.dataset.windowId = windowId;
  tabDiv.dataset.tabId = tab.id;

  const tabIcon = document.createElement("img");

  // Validate and clean favicon URL before using it
  let iconSrc = getSafeIconUrl(tab.favIconUrl);
  tabIcon.src = iconSrc;

  // Handle tab favicon loading errors gracefully
  tabIcon.onerror = function () {
    // Fallback to a generic tab icon if loading fails
    this.src =
      "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHZpZXdCb3g9IjAgMCAzMiAzMiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iNCIgZmlsbD0iIzY2NjY2NiIvPgo8cGF0aCBkPSJNMTAgMTBIMjJWMTJIMTBWMTBaTTEwIDE1SDIyVjE3SDEwVjE1Wk0xMCAyMEgyMlYyMkgxMFYyMFoiIGZpbGw9IndoaXRlIi8+Cjwvc3ZnPg==";
    this.onerror = null; // Prevent infinite loops
  };

  tabDiv.appendChild(tabIcon);

  const tabTitle = document.createElement("span");
  tabTitle.className = "tab-title";
  tabTitle.textContent = tab.title;
  tabTitle.title = tab.url;
  tabDiv.appendChild(tabTitle);

  tabDiv.addEventListener("dragstart", (e) => {
    e.stopPropagation();
    draggedItem = {
      type: "chromeTab",
      data: {
        title: tab.title,
        url: tab.url,
        icon: tab.favIconUrl,
        windowId: windowId,
        tabId: tab.id,
      },
    };
    e.dataTransfer.setData("text/plain", "chromeTab");
  });

  // Skicka ett meddelande till background.js vid klick
  tabDiv.addEventListener("click", () => {
    //if (!draggedItem) {
    chrome.runtime.sendMessage({
      action: "switchToTab",
      tabId: tab.id,
      windowId: windowId,
    });
    //}
  });

  return tabDiv;
}

// Funktion för att visa reservinnehåll
function displayFallbackContent(contentDiv) {
  const fallbackDiv = document.createElement("div");
  fallbackDiv.className = "window is-open";
  fallbackDiv.innerHTML = `
        <div class="window-box">
            <h2 class="window-title">Chrome Tabs Not Available</h2>
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-down-icon lucide-chevron-down toggle-window"><path d="m6 9 6 6 6-6"></path></svg>
        </div>
        <div class="tabs-wrapper">
          <div class="tabs-list">
              <div class="tab" draggable="true">
                  <img src="https://www.google.com/chrome/static/images/chrome-logo.svg" alt="Chrome Web Store" width="16" height="16">
                  <span class="tab-title" title="https://chromewebstore.google.com/category/extensions?utm_source=ext_app_menu">Install the TheTab.Ninja extension for tab-info</span>
              </div>
          </div>
        </div>
    `;

  fallbackDiv.querySelector(".tab").addEventListener("dragstart", (e) => {
    draggedItem = {
      type: "chromeTab",
      data: {
        title: "Install the TheTab.Ninja extension for tab-info",
        url: "https://chromewebstore.google.com/category/extensions?utm_source=ext_app_menu",
        icon: "https://www.google.com/chrome/static/images/chrome-logo.svg",
      },
    };
    e.dataTransfer.setData("text/plain", "chromeTab");
  });

  contentDiv.appendChild(fallbackDiv);
}

// Updates the list when a tab changes, and only while this page can be seen
function watchChromeTabs() {
  const update = debounce(() => {
    if (!document.hidden) fetchChromeTabs();
  }, 150);

  const { tabs, tabGroups } = chrome;
  [
    tabs.onCreated,
    tabs.onRemoved,
    tabs.onMoved,
    tabs.onAttached,
    tabs.onUpdated,
    tabs.onReplaced,
    tabGroups.onUpdated,
  ].forEach((event) => event.addListener(update));
  document.addEventListener("visibilitychange", update);
}

let shownChromeTabs = null;

// Uppdaterad fetchChromeTabs funktion
async function fetchChromeTabs() {
  try {
    chrome.runtime.sendMessage({ action: "getTabs" }, (response) => {
      // Rebuilding the list would cancel a drag. dragEnd() calls this again.
      if (draggedItem) return;

      // Nothing to do when the tabs are the same as the ones on screen
      const content = JSON.stringify(response);
      if (content === shownChromeTabs) return;
      shownChromeTabs = content;

      const contentDiv = document.getElementById("content");
      contentDiv.innerHTML = "";

      if (response && response.length > 0) {
        response.forEach((windowData, windowIndex) => {
          const windowDiv = document.createElement("div");
          windowDiv.className = "window";

          windowDiv.setAttribute("draggable", true);
          windowDiv.addEventListener("dragstart", function (e) {
            // Sätt draggedItem med typ "chromeWindow" och skicka med fönstrets data
            draggedItem = {
              type: "chromeWindow",
              data: windowData,
            };
            e.dataTransfer.setData("text/plain", "chromeWindow");
          });

          const windowBox = document.createElement("div");
          windowBox.className = "window-box";

          const windowTitle = document.createElement("h2");
          windowTitle.className = "window-title";
          const tabCount = windowData.tabs.length;
          windowTitle.textContent = `Window ${windowIndex + 1} (${tabCount} ${tabCount === 1 ? "tab" : "tabs"})`;

          const svgIcon = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "svg",
          );
          svgIcon.setAttribute("width", "24");
          svgIcon.setAttribute("height", "24");
          svgIcon.setAttribute("viewBox", "0 0 24 24");
          svgIcon.setAttribute("fill", "none");
          svgIcon.setAttribute("stroke", "currentColor");
          svgIcon.setAttribute("stroke-width", "1.25");
          svgIcon.setAttribute("stroke-linecap", "round");
          svgIcon.setAttribute("stroke-linejoin", "round");
          svgIcon.setAttribute(
            "class",
            "lucide lucide-chevron-down-icon lucide-chevron-down toggle-window",
          );
          svgIcon.innerHTML = '<path d="m6 9 6 6 6-6"></path>';

          windowBox.appendChild(windowTitle);
          windowBox.appendChild(svgIcon);

          const tabsWrapper = document.createElement("div");
          tabsWrapper.className = "tabs-wrapper";

          const tabsList = document.createElement("div");
          tabsList.className = "tabs-list";
          const isOpen =
            (bookmarkManagerData.chromeWindowStates &&
              bookmarkManagerData.chromeWindowStates[windowData.windowId]) !==
            false; // Standard: öppen
          if (isOpen) {
            windowDiv.classList.add("is-open");
          }

          const groups = windowData.groups || [];
          const groupMap = {};
          groups.forEach((group) => {
            groupMap[group.groupId] = group;
          });

          const groupedTabs = {};
          const ungroupedTabs = [];

          windowData.tabs.forEach((tab) => {
            if (tab.groupId && tab.groupId !== -1) {
              if (!groupedTabs[tab.groupId]) {
                groupedTabs[tab.groupId] = [];
              }
              groupedTabs[tab.groupId].push(tab);
            } else {
              ungroupedTabs.push(tab);
            }
          });

          for (const groupId in groupedTabs) {
            const groupTabs = groupedTabs[groupId];
            const groupInfo = groupMap[groupId];

            const groupContainer = document.createElement("div");
            groupContainer.className = "tab-group-container";
            groupContainer.draggable = true;

            const groupDragHandle = document.createElement("div");
            groupDragHandle.className = "group-drag-handle";
            groupDragHandle.textContent =
              groupInfo && groupInfo.title ? groupInfo.title : "Tab Group"; // Exempelikon

            groupContainer.addEventListener("dragstart", function (e) {
              e.stopPropagation(); // Hindra att händelsen når underliggande element
              draggedItem = {
                type: "chromeTabGroup",
                data: {
                  title: groupInfo.title,
                  tabs: groupTabs,
                },
              };
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", "chromeTabGroup");
            });

            const groupHeader = document.createElement("div");
            groupHeader.className = "group-header";
            groupHeader.appendChild(groupDragHandle);

            if (groupInfo && groupInfo.color) {
              const colorMapping = {
                blue: "rgba(66, 133, 244, 0.2)",
                red: "rgba(219, 68, 55, 0.2)",
                yellow: "rgba(244, 180, 0, 0.2)",
                green: "rgba(15, 157, 88, 0.2)",
                pink: "rgba(234, 67, 53, 0.2)",
                purple: "rgba(155, 81, 224, 0.2)",
                cyan: "rgba(0, 188, 212, 0.2)",
                orange: "rgba(255, 152, 0, 0.2)",
              };
              const bgColor =
                colorMapping[groupInfo.color] || "rgba(0,0,0,0.1)";
              groupContainer.style.backgroundColor = bgColor;
            } else {
              groupContainer.style.backgroundColor = "rgba(0,0,0,0.1)";
            }

            const groupTitle = document.createElement("div");
            groupTitle.className = "group-title";
            //groupTitle.textContent = groupInfo && groupInfo.title ? groupInfo.title : 'Tab Group';
            //groupContainer.draggable = true;
            groupHeader.appendChild(groupTitle);
            groupContainer.appendChild(groupHeader);

            const groupTabsContainer = document.createElement("div");
            groupTabsContainer.className = "group-tabs";

            groupTabs.forEach((tabData) => {
              const tabDiv = createChromeTabElement(
                {
                  id: tabData.tabId,
                  title: tabData.title,
                  url: tabData.url,
                  favIconUrl: tabData.favIconUrl,
                },
                windowData.windowId,
              );
              groupTabsContainer.appendChild(tabDiv);
            });

            groupContainer.appendChild(groupTabsContainer);
            tabsList.appendChild(groupContainer);

            groupTitle.addEventListener("click", () => {
              if (groupTabsContainer.style.display === "none") {
                groupTabsContainer.style.display = "block";
              } else {
                groupTabsContainer.style.display = "none";
              }
            });
          }

          ungroupedTabs.className = "ungrouped-tabs";
          ungroupedTabs.forEach((tabData) => {
            const tabDiv = createChromeTabElement(
              {
                id: tabData.tabId,
                title: tabData.title,
                url: tabData.url,
                favIconUrl: tabData.favIconUrl,
              },
              windowData.windowId,
            );
            tabsList.appendChild(tabDiv);
          });

          tabsWrapper.appendChild(tabsList);
          windowDiv.appendChild(windowBox);
          windowDiv.appendChild(tabsWrapper);
          contentDiv.appendChild(windowDiv);

          windowBox.addEventListener("click", () => {
            const isCurrentlyOpen = windowDiv.classList.contains("is-open");
            if (!isCurrentlyOpen) {
              windowDiv.classList.add("is-open");
            } else {
              windowDiv.classList.remove("is-open");
            }

            bookmarkManagerData.chromeWindowStates[windowData.windowId] =
              !isCurrentlyOpen;
            saveToLocalStorage();
          });
        });
      }
    });
  } catch (error) {
    console.error("Error:", error);
  }
}

// Uppdaterad togglePane funktion
function togglePane(paneId) {
  const pane = document.getElementById(paneId);
  const isOpen = !pane.classList.contains("closed");

  // Toggle the closed class which triggers CSS transitions
  pane.classList.toggle("closed");

  // Update the data state
  if (paneId === "leftPane") {
    bookmarkManagerData.leftPaneOpen = !isOpen;
  } else if (paneId === "rightPane") {
    bookmarkManagerData.rightPaneOpen = !isOpen;
  }

  saveToLocalStorage();
}

function createDefaultCollection() {
  return {
    name: "Kodar.Ninja",
    isOpen: true,
    bookmarks: [
      {
        title: "ThrustMe!",
        url: "https://kodarninja.itch.io/thrustme",
        description:
          "🚀Thrust Me is a thrilling space adventure with danger and treasure!🌟🕹️",
        icon: "https://kodarninja.itch.io/favicon.ico",
        id: "8c3c7744-9e1c-48f5-8e95-251a2effef80",
        deleted: false,
        lastModified: 1737456756973,
        position: 0,
      },
      {
        title: "TheFile.Ninja",
        url: "https://thefile.ninja/",
        description:
          "A superfast, future-ready file manager powered by Everything.",
        icon: "https://thefile.ninja/favicon.ico",
        id: "2b9eea23-644a-4def-b94a-b4fc8fc6cddb",
        deleted: false,
        lastModified: 1737456756973,
        position: 5,
      },
      {
        title: "Labs.Kodar.Ninja",
        url: "https://labs.kodar.ninja/",
        description: "All my projects and experiments at one place.",
        icon: "https://thefile.ninja/favicon.ico",
        id: "2b9eea24-144a-4dff-b94a-b4fc8fc6cddb",
        deleted: false,
        lastModified: 1737456756973,
        position: 6,
      },
      {
        id: "1b82111d-5f1b-43d0-b188-a5cdaac95ced",
        title: "kodar.ninja - itch.io",
        url: "https://kodarninja.itch.io/",
        description: "",
        icon: "https://kodarninja.itch.io/favicon.ico",
        lastModified: 1737456756973,
        deleted: false,
        position: 14,
      },
    ],
    id: "b7fea125-d5be-4068-84a5-040f57c70637",
    deleted: false,
    lastModified: 1737525179502,
    position: 0,
  };
}

// Uppdaterad applyPaneStates funktion
function applyPaneStates() {
  const leftPane = document.getElementById("leftPane");
  const rightPane = document.getElementById("rightPane");

  if (!bookmarkManagerData.leftPaneOpen) {
    leftPane.classList.add("closed");
  }

  if (!bookmarkManagerData.rightPaneOpen) {
    rightPane.classList.add("closed");
  }
}

document
  .getElementById("addCollection")
  .addEventListener("click", addCollection);
document.getElementById("closeWhenSaveTab").addEventListener("change", (e) => {
  bookmarkManagerData.closeWhenSaveTab = e.target.checked;
  saveToLocalStorage();
});

document
  .getElementById("importTobyFile")
  .addEventListener("change", importTobyBookmarks);

/*function setupGlobalDragListeners() {
    document.addEventListener('dragstart', (e) => {
        console.log('Global dragstart event:', e.target);
    }, true);

    document.addEventListener('dragend', (e) => {
        console.log('Global dragend event:', e.target);
        if (!draggedItem) {
            console.warn('draggedItem was null at dragend');
        }
    }, true);

    document.addEventListener('drop', (e) => {
        console.log('Global drop event:', e.target);
        if (!draggedItem) {
            console.warn('draggedItem was null at drop');
        }
    }, true);
}

// Anropa denna funktion när sidan laddas
document.addEventListener('DOMContentLoaded', setupGlobalDragListeners);
*/
// Funktion för att lägga till drag-and-drop lyssnare på samlingar
function addCollectionDragListeners(collectionElement) {
  const dragHandle = collectionElement.querySelector(".drag-handle");
  if (dragHandle) {
    dragHandle.addEventListener("dragstart", dragStartCollection);
  }

  // Lägg till dragover på collection containern
  const collectionsContainer = document.getElementById("collections");
  if (collectionsContainer && !collectionsContainer._hasListeners) {
    collectionsContainer.addEventListener("dragover", dragOverCollection);
    collectionsContainer.addEventListener("drop", dropCollection);
    collectionsContainer._hasListeners = true;
  }

  const bookmarksContainer = collectionElement.querySelector(".bookmarks");
  if (bookmarksContainer) {
    bookmarksContainer.addEventListener("dragover", dragOverBookmarkContainer);
    bookmarksContainer.addEventListener(
      "dragleave",
      dragLeaveBookmarkContainer,
    );
    bookmarksContainer.addEventListener("drop", dropBookmarkContainer);
  }
}

// Initialiseringskod
document.addEventListener("DOMContentLoaded", () => {
  loadFromLocalStorage();

  // Migrate spaces to object format after loading
  migrateSpacesToObjectFormat();

  // Force cleanup of all existing favicon URLs
  forceCleanupAllFaviconUrls();

  // Clean up and re-save any problematic favicon URLs that might still exist
  saveToLocalStorage();

  renderCollections();
  fetchChromeTabs();
  watchChromeTabs();
  document.addEventListener("dragend", dragEnd);

  // Initialize spaces functionality
  initializeSpaces();

  document
    .getElementById("addCollection")
    .addEventListener("click", addCollection);

  document.getElementById("openInNewTab").addEventListener("change", (e) => {
    bookmarkManagerData.openInNewTab = e.target.checked;
    saveToLocalStorage();
    renderCollections();
  });

  // Ny uppdaterad dark mode event listener
  document.getElementById("darkMode").addEventListener("change", (e) => {
    bookmarkManagerData.darkMode = e.target.checked;
    if (e.target.checked) {
      document.body.classList.add("dark-mode");
    } else {
      document.body.classList.remove("dark-mode");
    }
    saveToLocalStorage();
  });

  // Zen mode event listener
  document.getElementById("zenMode").addEventListener("change", (e) => {
    // Disable zen mode on mobile devices
    if (window.innerWidth <= 768) {
      e.target.checked = false;
      alert(
        "Zen mode is not available on mobile devices for optimal user experience.",
      );
      return;
    }

    bookmarkManagerData.zenMode = e.target.checked;
    if (e.target.checked) {
      document.body.classList.add("zen-mode");
      startZenMode();
    } else {
      document.body.classList.remove("zen-mode");
      stopZenMode();
    }
    saveToLocalStorage();
  });

  // Initialize zen mode if enabled (but not on mobile)
  if (bookmarkManagerData.zenMode && window.innerWidth > 768) {
    document.getElementById("zenMode").checked = true;
    document.body.classList.add("zen-mode");
    startZenMode();
  } else if (window.innerWidth <= 768) {
    // Disable zen mode on mobile
    document.getElementById("zenMode").checked = false;
    bookmarkManagerData.zenMode = false;
    document.body.classList.remove("zen-mode");
  }

  // Monitor window resize to disable zen mode on mobile
  window.addEventListener("resize", () => {
    if (window.innerWidth <= 768 && bookmarkManagerData.zenMode) {
      document.getElementById("zenMode").checked = false;
      bookmarkManagerData.zenMode = false;
      document.body.classList.remove("zen-mode");
      stopZenMode();
      saveToLocalStorage();
    }
  });

  document.getElementById("importFile").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (file) {
      importBookmarksFromFile(file);
    } else {
      alert("No file selected.");
    }
    e.target.value = ""; // Lets the same file be chosen again after a cancel
  });

  document
    .getElementById("exportButton")
    .addEventListener("click", exportBookmarks);
  document
    .getElementById("importTobyFile")
    .addEventListener("change", importTobyBookmarks);
  document
    .getElementById("deleteAllButton")
    .addEventListener("click", deleteAllCollections);
  document
    .getElementById("cleanupFaviconsButton")
    .addEventListener("click", function () {
      forceCleanupAllFaviconUrls();
      saveToLocalStorage();
      renderCollections();
      alert("Favicon URLs have been cleaned up and fixed!");
    });

  // Backup settings event listeners
  document.getElementById("backupFrequency").addEventListener("change", (e) => {
    bookmarkManagerData.autoBackup.frequency = e.target.value;
    bookmarkManagerData.autoBackup.enabled = e.target.value !== "disabled";
    updateBackupSettingsVisibility();
    saveToLocalStorage();
  });

  document.getElementById("backupRetention").addEventListener("change", (e) => {
    bookmarkManagerData.autoBackup.keepDays = parseInt(e.target.value);
    saveToLocalStorage();
  });

  document
    .getElementById("manualBackupButton")
    .addEventListener("click", async () => {
      const button = document.getElementById("manualBackupButton");
      const originalText = button.textContent;
      button.textContent = "Creating backup...";
      button.disabled = true;

      try {
        const response = await chrome.runtime.sendMessage({
          action: "createManualBackup",
          data: getExportData(),
        });

        if (response.success) {
          button.textContent = "Backup created!";
          setTimeout(() => {
            button.textContent = originalText;
            button.disabled = false;
          }, 2000);
        } else {
          throw new Error(response.error || "Failed to create backup");
        }
      } catch (error) {
        alert("Error creating backup: " + error.message);
        button.textContent = originalText;
        button.disabled = false;
      }
    });

  // Backup folder selection
  document
    .getElementById("selectBackupFolder")
    .addEventListener("click", () => {
      const currentFolder =
        bookmarkManagerData.autoBackup.customFolderName || "TheTabNinja";

      const { section, closeModal } = createStandardModal({
        title: "Backup Subfolder",
      });

      const { breadcrumb, collectionSpan } = createModalBreadcrumb({
        space: "Downloads",
        collection: currentFolder,
      });
      section.appendChild(breadcrumb);

      const formGroup = document.createElement("div");
      formGroup.className = "form-group";

      const label = document.createElement("label");
      label.className = "form-label";
      label.setAttribute("for", "backupSubfolderInput");
      label.textContent = "Subfolder name (inside Downloads)";

      const input = document.createElement("input");
      input.type = "text";
      input.id = "backupSubfolderInput";
      input.className = "form-input";
      input.value = currentFolder;
      input.placeholder = "TheTabNinja";

      input.addEventListener("input", () => {
        input.classList.remove("input-error");
        if (collectionSpan) {
          collectionSpan.textContent = input.value.trim() || "TheTabNinja";
        }
      });

      formGroup.appendChild(label);
      formGroup.appendChild(input);
      section.appendChild(formGroup);

      const actions = document.createElement("div");
      actions.className = "add-collection-actions";

      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "btn btn-secondary";
      cancelBtn.textContent = "Cancel";

      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "btn btn-primary";
      saveBtn.textContent = "Save";

      actions.appendChild(cancelBtn);
      actions.appendChild(saveBtn);
      section.appendChild(actions);

      function saveFolder() {
        const folderName = input.value.trim();
        if (!folderName) {
          input.classList.add("input-error");
          input.focus();
          return;
        }
        bookmarkManagerData.autoBackup.useCustomFolder = true;
        bookmarkManagerData.autoBackup.customFolderName = folderName;
        const pathEl = document.getElementById("backupFolderPath");
        if (pathEl) {
          pathEl.textContent = `Downloads/${folderName}`;
        }
        saveToLocalStorage();
        closeModal();
      }

      cancelBtn.addEventListener("click", closeModal);
      saveBtn.addEventListener("click", saveFolder);
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          saveFolder();
        }
      });

      setTimeout(() => {
        input.focus();
        input.select();
      }, 50);
    });

  // Open backup folder button
  document
    .getElementById("openBackupFolder")
    .addEventListener("click", () => chrome.downloads.showDefaultFolder());

  // GitHub settings event listeners
  document.getElementById("githubUsername").addEventListener("change", (e) => {
    bookmarkManagerData.githubConfig.username = e.target.value;
    saveToLocalStorage();
  });

  document.getElementById("githubRepo").addEventListener("change", (e) => {
    bookmarkManagerData.githubConfig.repo = e.target.value;
    saveToLocalStorage();
  });

  document.getElementById("githubPat").addEventListener("change", (e) => {
    bookmarkManagerData.githubConfig.pat = e.target.value;
    saveToLocalStorage();
  });

  // Help button event listener
  document.getElementById("helpButton").addEventListener("click", function () {
    if (bookmarkManagerData.openInNewTab) {
      window.open("tabninja_help.html", "_blank");
    } else {
      window.location.href = "tabninja_help.html";
    }
  });

  // Collection sort order event listener
  document
    .getElementById("collectionSortOrder")
    .addEventListener("change", (e) => {
      bookmarkManagerData.collectionSortOrder = e.target.value;
      saveToLocalStorage();
      renderCollections();
    });

  // Debug function to verify spaces sync
  window.debugSpacesSync = function () {
    const collections = bookmarkManagerData.collections.filter(
      (c) => !c.deleted,
    );
    console.log("Collections with spaces:");
    collections.forEach((c) => {
      console.log(
        `Collection "${c.name}": spaces=${JSON.stringify(c.spaces)}, lastModified=${new Date(c.lastModified).toISOString()}`,
      );
    });
  };

  // Debug function to check lastModified values and sorting
  window.debugSorting = function () {
    const collections = bookmarkManagerData.collections.filter(
      (c) => !c.deleted,
    );
    console.log("Collections sorting debug:");
    console.log("Current sort order:", bookmarkManagerData.collectionSortOrder);
    collections.forEach((c) => {
      console.log(
        `"${c.name}": lastModified=${c.lastModified} (${new Date(c.lastModified).toISOString()}), position=${c.position}`,
      );
    });

    const sorted = [...collections].sort(getSortComparator());
    console.log("Sorted order:");
    sorted.forEach((c, i) => {
      console.log(
        `${i + 1}. "${c.name}": lastModified=${c.lastModified} (${new Date(c.lastModified).toISOString()})`,
      );
    });

    // Test if timestamps are actually numbers
    console.log("Timestamp validation:");
    collections.forEach((c) => {
      console.log(
        `"${c.name}": typeof lastModified = ${typeof c.lastModified}, isNaN = ${isNaN(c.lastModified)}, Number(lastModified) = ${Number(c.lastModified)}`,
      );
    });
  };

  // Footer buttons functionality
  initializeFooterButtons();
  initializeAddCollectionModal();

  // Visibility function removed.

  function updateBackupSettingsVisibility() {
    const enabled = bookmarkManagerData.autoBackup.frequency !== "disabled";
    const retentionSection = document.getElementById("backupRetentionSection");
    const folderSection = document.getElementById("backupFolderSection");

    if (retentionSection) {
      retentionSection.style.display = enabled ? "block" : "none";
    }
    if (folderSection) {
      folderSection.style.display = enabled ? "block" : "none";
    }
  }

  function loadBackupSettings() {
    const backupFrequency = document.getElementById("backupFrequency");
    const backupRetention = document.getElementById("backupRetention");
    const backupFolderPath = document.getElementById("backupFolderPath");

    if (backupFrequency) {
      backupFrequency.value = bookmarkManagerData.autoBackup.frequency;
    }
    if (backupRetention) {
      backupRetention.value =
        bookmarkManagerData.autoBackup.keepDays.toString();
    }
    if (backupFolderPath) {
      const folderDisplay =
        bookmarkManagerData.autoBackup.useCustomFolder &&
        bookmarkManagerData.autoBackup.customFolderName
          ? `Downloads/${bookmarkManagerData.autoBackup.customFolderName}`
          : "Downloads";
      backupFolderPath.textContent = folderDisplay;
    }

    updateBackupSettingsVisibility();
  }

  // Initialisera GitHub-fälten och sync-knappens synlighet
  document.getElementById("githubUsername").value =
    bookmarkManagerData.githubConfig.username || "";
  document.getElementById("githubRepo").value =
    bookmarkManagerData.githubConfig.repo || "";
  document.getElementById("githubPat").value =
    bookmarkManagerData.githubConfig.pat || "";

  // Load backup settings
  loadBackupSettings();

  createBackupIfDue();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) createBackupIfDue();
  });

  const searchBox = document.getElementById("searchBox");
  if (searchBox) {
    setTimeout(() => {
      console.log("Focusing on search box");
      searchBox.focus();
    }, 100); // En fördröjning på 100 millisekunder (justera vid behov)
  }

  document.getElementById("searchBox").addEventListener("input", function () {
    const searchTerm = this.value.trim();
    applyFilter(searchTerm);
  });

  // "?" and "!" search the web when Enter is pressed
  document
    .getElementById("searchBox")
    .addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        const webSearch = getWebSearch(this.value.trim());
        if (!webSearch?.query) return;

        event.preventDefault();
        window.open(
          webSearch.url + encodeURIComponent(webSearch.query),
          bookmarkManagerData.openInNewTab ? "_blank" : "_self",
        );
        this.value = "";
        applyFilter("");
      } else if (event.key === "Escape") {
        this.value = "";
        applyFilter("");
        this.blur();
        event.preventDefault();
      }
    });

  const clearSearchBtn = document.getElementById("clearSearchBtn");
  if (clearSearchBtn) {
    clearSearchBtn.addEventListener("click", function () {
      const searchBox = document.getElementById("searchBox");
      if (searchBox) {
        searchBox.value = "";
        searchBox.focus();
      }
      this.style.display = "none";
      applyFilter("");
    });
  }

  // Quick keyboard shortcut: '/' to focus search when not in an input
  document.addEventListener("keydown", function (e) {
    if (
      e.key === "/" &&
      document.activeElement &&
      document.activeElement.tagName !== "INPUT" &&
      document.activeElement.tagName !== "TEXTAREA" &&
      !document.activeElement.isContentEditable &&
      !document.body.classList.contains("zen-mode")
    ) {
      const searchBox = document.getElementById("searchBox");
      if (searchBox) {
        e.preventDefault();
        searchBox.focus();
        searchBox.select();
      }
    }
  });

  // applyFilter function moved to global scope

  // Global drop-hanterare för att skapa nya Collections från Tab Groups
  document.addEventListener("dragover", (e) => {
    // Förhindra standard drop-beteende för att möjliggöra custom drop
    const creatableTypes = ["chromeTabGroup", "chromeWindow"];

    if (draggedItem && creatableTypes.includes(draggedItem.type)) {
      // Hitta den närmaste collectionen. Om det inte finns någon (dvs. vi är över den tomma ytan),
      // eller om vi är över en annan del av sidan som inte är en specifik släppzon,
      // så tillåter vi släppet här.
      const closestCollection = e.target.closest(".collection");

      // Om muspekaren INTE är över en befintlig collection,
      // betyder det att vi är över "arbetsytan".
      if (!closestCollection) {
        // TALA OM FÖR WEBLÄSAREN ATT SLÄPP ÄR TILLÅTET
        e.preventDefault();

        // Ge visuell feedback (valfritt men bra UX)
        e.dataTransfer.dropEffect = "copy";
      }
      // Om vi ÄR över en collection, gör vi ingenting här.
      // Då kommer den specifika lyssnaren på .collection att hantera det,
      // tack vare `stopPropagation()` som vi lade till tidigare.
    }
  });

  document.addEventListener("drop", (e) => {
    // Kontrollera om det är en Tab Group som droppas
    if (
      draggedItem &&
      (draggedItem.type === "chromeTabGroup" ||
        draggedItem.type === "chromeWindow")
    ) {
      // Kontrollera om droppet skedde utanför en Collection
      const closestCollection = e.target.closest(".collection");
      const closestBookmarksContainer = e.target.closest(".bookmarks");

      // Om vi inte är över en Collection eller bookmarks container, skapa ny Collection
      if (!closestCollection && !closestBookmarksContainer) {
        e.preventDefault();

        try {
          // Skapa ny Collection från Tab Group data
          const newCollection = createCollectionFromTabGroup(draggedItem.data);

          // Uppdatera UI
          renderCollections();
          saveToLocalStorage();

          console.log(
            "Created new collection from tab group:",
            newCollection.name,
          );

          // Visuell feedback - blink den nya kollektionen
          setTimeout(() => {
            const newCollectionElement = document.querySelector(
              `[data-collection-id="${newCollection.id}"]`,
            );
            if (newCollectionElement) {
              newCollectionElement.style.transition =
                "background-color 0.3s ease";
              newCollectionElement.style.backgroundColor =
                "rgba(76, 175, 80, 0.3)";
              setTimeout(() => {
                newCollectionElement.style.backgroundColor = "";
              }, 1000);
            }
          }, 100);
        } catch (error) {
          console.error("Error creating collection from tab group:", error);
        }

        dragEnd();
      }
      // Om droppet skedde över en Collection eller bookmarks container,
      // låt event:et bubblande upp till den specifika drop-handleren
      // (dvs. gör inget här, dropBookmarkContainer kommer att hantera det)
    }
  });
});

// Footer buttons functionality
function initializeFooterButtons() {
  // Settings Modal Logic
  const settingsBtn = document.getElementById("settingsFooterBtn");
  const settingsModal = document.getElementById("settingsModal");
  const closeModal = document.querySelector(".close-modal");

  if (settingsBtn && settingsModal) {
    settingsBtn.addEventListener("click", () => {
      settingsModal.style.display = "block";
    });
  }

  if (closeModal && settingsModal) {
    closeModal.addEventListener("click", () => {
      settingsModal.style.display = "none";
    });
  }

  // Settings Tab Navigation & Live Breadcrumb
  if (settingsModal) {
    const settingsTabs = settingsModal.querySelectorAll(".settings-tab");
    const settingsPanels = settingsModal.querySelectorAll(".settings-panel");
    const breadcrumbCurrent = document.getElementById(
      "settingsBreadcrumbCurrent",
    );

    settingsTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const targetTab = tab.dataset.settingsTab;
        const targetLabel =
          tab.dataset.settingsLabel || tab.textContent.trim();

        settingsTabs.forEach((t) => {
          const isActive = t === tab;
          t.classList.toggle("active", isActive);
          t.setAttribute("aria-selected", isActive ? "true" : "false");
        });

        settingsPanels.forEach((panel) => {
          panel.classList.toggle(
            "active",
            panel.dataset.settingsPanel === targetTab,
          );
        });

        if (breadcrumbCurrent) {
          breadcrumbCurrent.textContent = targetLabel;
        }
      });
    });
  }

  // Close modal when clicking outside or pressing Escape
  window.addEventListener("click", (event) => {
    if (event.target == settingsModal) {
      settingsModal.style.display = "none";
    }
  });

  document.addEventListener("keydown", (event) => {
    if (
      event.key === "Escape" &&
      settingsModal &&
      settingsModal.style.display === "block"
    ) {
      settingsModal.style.display = "none";
    }
  });

  // Sync Button Logic
  const syncBtn = document.getElementById("syncFooterBtn");
  if (syncBtn) {
    syncBtn.addEventListener("click", synchronizeWithGitHub);
  }

  // Help Button Logic
  const helpBtn = document.getElementById("helpFooterBtn");
  if (helpBtn) {
    helpBtn.addEventListener("click", function () {
      if (bookmarkManagerData.openInNewTab) {
        window.open("tabninja_help.html", "_blank");
      } else {
        window.location.href = "tabninja_help.html";
      }
    });
  }
}

// Add activeLeftTab to the data structure
if (!bookmarkManagerData.activeLeftTab) {
  bookmarkManagerData.activeLeftTab = "spaces";
}

// Funktion som startar konfetti-animationen
function startConfetti(options = {}) {
  const {
    particleCount = 100,
    duration = 300,
    origin = { x: 0.5, y: 0.6 },
  } = options;

  // Skapa och konfigurera canvas
  const canvas = document.createElement("canvas");
  canvas.style.position = "fixed";
  canvas.style.top = "0";
  canvas.style.left = "0";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.pointerEvents = "none";
  canvas.style.zIndex = "9999";
  document.body.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  // Skapa partiklar
  const particles = [];
  for (let i = 0; i < particleCount; i++) {
    particles.push(createParticle(origin, canvas.width, canvas.height));
  }

  let startTime = null;

  function animate(timestamp) {
    if (!startTime) startTime = timestamp;
    const elapsed = timestamp - startTime;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Beräkna en faktor som är hög i början (t.ex. 2) och minskar linjärt till 1 mot slutet.
    const maxFactor = 2; // Ändra detta värde för att starta ännu snabbare
    const factor = 1 + (maxFactor - 1) * (1 - elapsed / duration);

    // Uppdatera och rita varje partikel med den dynamiska faktorn
    particles.forEach((p) => {
      p.x += p.vx * factor;
      p.y += p.vy * factor;
      p.vy += 0.05; // gravitation
      p.rotation += p.rotationSpeed;
      p.opacity = Math.max(0, p.opacity - 0.005);

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = `rgba(${p.color.r}, ${p.color.g}, ${p.color.b}, ${p.opacity})`;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
    });

    if (elapsed < duration) {
      requestAnimationFrame(animate);
    } else {
      document.body.removeChild(canvas);
    }
  }

  requestAnimationFrame(animate);
}

// Hjälpfunktion för att skapa en partikel
function createParticle(origin, width, height) {
  const x = origin.x * width;
  const y = origin.y * height;
  const angle = Math.random() * 2 * Math.PI;
  const speed = Math.random() * 4 + 2;
  const vx = Math.cos(angle) * speed;
  const vy = Math.sin(angle) * speed;
  const size = Math.random() * 8 + 4;
  const colors = [
    { r: 239, g: 71, b: 111 }, // röd
    { r: 255, g: 209, b: 102 }, // gul
    { r: 6, g: 214, b: 160 }, // grön
    { r: 17, g: 138, b: 178 }, // blå
  ];
  const color = colors[Math.floor(Math.random() * colors.length)];

  return {
    x: x,
    y: y,
    vx: vx,
    vy: vy,
    size: size,
    rotation: Math.random() * 2 * Math.PI,
    rotationSpeed: (Math.random() - 0.5) * 0.2,
    color: color,
    opacity: 1,
  };
}

// Använd event listeners på knappen
const supportButton = document.getElementById("supportButton");
let confettiTimeout;

supportButton.addEventListener("mouseenter", function (e) {
  // Beräkna muspositionen som en normaliserad koordinat
  const origin = {
    x: e.clientX / window.innerWidth,
    y: e.clientY / window.innerHeight,
  };

  confettiTimeout = setTimeout(() => {
    startConfetti({ particleCount: 100, duration: 3000, origin: origin });
  }, 1000);
});

supportButton.addEventListener("mouseleave", function () {
  clearTimeout(confettiTimeout);
});

// Add activeLeftTab to the data structure
// if (!bookmarkManagerData.activeLeftTab) {
//   bookmarkManagerData.activeLeftTab = "spaces";
// }

// Spaces Management Functions
function renderSpaces() {
  const spacesList = document.getElementById("spacesList");
  if (!spacesList) return;

  spacesList.innerHTML = "";

  // Ensure spaces are in object format
  migrateSpacesToObjectFormat();

  // Filter out deleted spaces
  const activeSpaces = bookmarkManagerData.spaces.filter(
    (space) => !space.deleted,
  );

  activeSpaces.forEach((spaceObj) => {
    const spaceName = spaceObj.name;
    const spaceItem = document.createElement("div");
    spaceItem.className = "space-item";
    if (spaceName === bookmarkManagerData.currentSpace) {
      spaceItem.classList.add("active");
    }

    const nameElement = document.createElement("span");
    nameElement.className = "space-name";
    nameElement.textContent = spaceName;
    nameElement.title = spaceName;
    spaceItem.appendChild(nameElement);

    if (activeSpaces.length > 1) {
      const deleteButton = document.createElement("button");
      deleteButton.className = "delete-space-btn";
      deleteButton.title = "Delete space";
      deleteButton.textContent = "×";
      spaceItem.appendChild(deleteButton);
    }

    // Add click listener for space selection
    spaceItem.addEventListener("click", (e) => {
      if (!e.target.classList.contains("delete-space-btn")) {
        selectSpace(spaceName);
      }
    });

    // Add delete listener if delete button exists
    const deleteBtn = spaceItem.querySelector(".delete-space-btn");
    if (deleteBtn) {
      deleteBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteSpace(spaceName);
      });
    }

    spacesList.appendChild(spaceItem);
  });
}

function addSpace() {
  const newSpaceNameInput = document.getElementById("newSpaceName");
  const spaceName = newSpaceNameInput.value.trim();

  if (!spaceName) {
    alert("Please enter a space name");
    return;
  }

  if (spaceName.length > 30) {
    alert("Space name must be 30 characters or less");
    return;
  }

  // Ensure spaces are in object format
  migrateSpacesToObjectFormat();

  // Check if space already exists (including deleted ones)
  const existingSpace = bookmarkManagerData.spaces.find(
    (s) => s.name === spaceName,
  );
  if (existingSpace && !existingSpace.deleted) {
    alert("A space with this name already exists");
    return;
  }
  activateSpace(bookmarkManagerData.spaces, spaceName);
  saveToLocalStorage();

  // Clear input and re-render
  newSpaceNameInput.value = "";
  renderSpaces();
}

function getActiveSpaceNames(spaces) {
  return spaces.filter((space) => !space.deleted).map((space) => space.name);
}

// Creates the space, or brings it back if it was deleted
function activateSpace(spaces, name) {
  const space = spaces.find((s) => s.name === name);
  if (!space) {
    spaces.push({ name, deleted: false, lastModified: Date.now() });
  } else if (space.deleted) {
    space.deleted = false;
    space.lastModified = Date.now();
  }
}

// A collection is only shown inside an active space. When it has none (deleted on another
// computer, missing in an imported file), bring one back instead of hiding the collection.
function activateMissingSpaces(data) {
  const activeSpaces = getActiveSpaceNames(data.spaces);
  data.collections
    .filter((collection) => !collection.deleted)
    .filter((c) => !c.spaces.some((name) => activeSpaces.includes(name)))
    .forEach((collection) => activateSpace(data.spaces, collection.spaces[0]));
}

// Migration function to convert spaces from string array to object array
function migrateSpacesToObjectFormat() {
  if (!Array.isArray(bookmarkManagerData.spaces)) {
    bookmarkManagerData.spaces = ["Bookmarks"];
  }

  const needsMigration = bookmarkManagerData.spaces.some(
    (space) => typeof space === "string",
  );
  if (needsMigration) {
    bookmarkManagerData.spaces = bookmarkManagerData.spaces.map(enrichSpace);
  }
}

function deleteSpace(spaceName) {
  // Check active spaces (non-deleted)
  const activeSpaces = bookmarkManagerData.spaces.filter((s) => !s.deleted);

  // Prevent deleting the very last space
  if (activeSpaces.length <= 1) {
    alert("Cannot delete the last remaining space in the system.");
    return;
  }

  // Conta quantas coleções estão exclusivamente dentro deste space
  const exclusiveCollectionsCount = bookmarkManagerData.collections.filter(
    (c) =>
      !c.deleted &&
      c.spaces &&
      c.spaces.length === 1 &&
      c.spaces[0] === spaceName,
  ).length;

  const subtitleMsg =
    exclusiveCollectionsCount > 0
      ? `Warning: ${exclusiveCollectionsCount} collection(s) exclusively inside this space will also be deleted.`
      : "This action cannot be undone.";

  showDeleteConfirmation(
    "Delete Space",
    `Are you sure you want to delete the space "${spaceName}"?`,
    subtitleMsg,
    () => {
      // Ensure spaces are in object format
      migrateSpacesToObjectFormat();

      // Soft delete the space
      const spaceObj = bookmarkManagerData.spaces.find(
        (s) => s.name === spaceName,
      );
      if (spaceObj) {
        spaceObj.deleted = true;
        spaceObj.lastModified = Date.now();
      }

      // If this was the current space, switch to next available active space
      if (bookmarkManagerData.currentSpace === spaceName) {
        const remainingSpaces = bookmarkManagerData.spaces.filter(
          (s) => !s.deleted && s.name !== spaceName,
        );
        bookmarkManagerData.currentSpace =
          remainingSpaces.length > 0 ? remainingSpaces[0].name : "Bookmarks";
      }

      // Remove this space from all collections that use it
      bookmarkManagerData.collections.forEach((collection) => {
        if (
          !collection.deleted &&
          collection.spaces &&
          Array.isArray(collection.spaces)
        ) {
          const spaceIndex = collection.spaces.indexOf(spaceName);
          if (spaceIndex > -1) {
            collection.spaces.splice(spaceIndex, 1);

            if (collection.spaces.length === 0) {
              collection.deleted = true;
            }

            collection.lastModified = Date.now();
          }
        }
      });

      saveToLocalStorage();
      renderSpaces();
      renderCollections();
    },
    { space: spaceName },
  );
}

function selectSpace(spaceName) {
  const searchBox = document.getElementById("searchBox");
  const zenSearchBox = document.getElementById("zenSearchBox");
  if (searchBox) searchBox.value = "";
  if (zenSearchBox) zenSearchBox.value = "";

  bookmarkManagerData.currentSpace = spaceName;
  saveToLocalStorage();
  renderSpaces();

  // Filter and re-render collections based on selected space (force normal mode)
  renderCollections(true);
}

function initializeSpaces() {
  // Ensure spaces array exists and has Bookmarks
  if (
    !bookmarkManagerData.spaces ||
    !Array.isArray(bookmarkManagerData.spaces)
  ) {
    bookmarkManagerData.spaces = ["Bookmarks"];
  }

  // Migrate to object format
  migrateSpacesToObjectFormat();

  // Ensure at least one active space exists
  const activeSpacesForInit = bookmarkManagerData.spaces.filter(
    (s) => !s.deleted,
  );
  if (activeSpacesForInit.length === 0) {
    let everythingSpace = bookmarkManagerData.spaces.find(
      (s) => s.name === "Bookmarks",
    );
    if (!everythingSpace) {
      bookmarkManagerData.spaces.unshift({
        name: "Bookmarks",
        deleted: false,
        lastModified: Date.now(),
      });
    } else {
      everythingSpace.deleted = false;
    }
  }

  activateMissingSpaces(bookmarkManagerData);

  // Ensure currentSpace is set and exists
  const activeSpaceNames = getActiveSpaceNames(bookmarkManagerData.spaces);
  if (
    !bookmarkManagerData.currentSpace ||
    !activeSpaceNames.includes(bookmarkManagerData.currentSpace)
  ) {
    bookmarkManagerData.currentSpace = activeSpaceNames[0];
  }

  // Add event listeners
  const addSpaceBtn = document.getElementById("addSpaceBtn");
  const newSpaceNameInput = document.getElementById("newSpaceName");

  if (addSpaceBtn) {
    addSpaceBtn.addEventListener("click", addSpace);
  }

  if (newSpaceNameInput) {
    newSpaceNameInput.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        addSpace();
      }
    });

    // Enable/disable add button based on input
    newSpaceNameInput.addEventListener("input", (e) => {
      const addBtn = document.getElementById("addSpaceBtn");
      if (addBtn) {
        addBtn.disabled = !e.target.value.trim();
      }
    });
  }

  // Render spaces
  renderSpaces();
}

// Collection to Space Drag & Drop Functions
function showSpaceDropZones() {
  // Check if spaces-tab exists (it was removed in refactor, so we can just check if we are in a state where drag is allowed)
  // For now, always allow showing drop zones if we have space items
  // const spacesTab = document.getElementById("spaces-tab");
  // if (!spacesTab || !spacesTab.classList.contains("active")) {
  //   return; // Visa bara drop-zones om spaces-fliken är aktiv
  // }

  console.log("Showing space drop zones"); // Debug log

  const spaceItems = document.querySelectorAll(".space-item");
  console.log("Found space items:", spaceItems.length); // Debug log

  spaceItems.forEach((spaceItem) => {
    // Lägg till drop-zone indikator och event listeners
    spaceItem.classList.add("drop-zone-active");
    spaceItem.addEventListener("dragenter", spaceDragEnter);
    spaceItem.addEventListener("dragover", spaceDragOver);
    spaceItem.addEventListener("drop", spaceDropHandler);
    spaceItem.addEventListener("dragleave", spaceDragLeave);
  });
}

function hideSpaceDropZones() {
  console.log("Hiding space drop zones"); // Debug log

  const spaceItems = document.querySelectorAll(".space-item");
  spaceItems.forEach((spaceItem) => {
    spaceItem.classList.remove("drop-zone-active", "drag-over");
    spaceItem.removeEventListener("dragenter", spaceDragEnter);
    spaceItem.removeEventListener("dragover", spaceDragOver);
    spaceItem.removeEventListener("drop", spaceDropHandler);
    spaceItem.removeEventListener("dragleave", spaceDragLeave);
  });
}

function spaceDragEnter(e) {
  if (draggedItem && draggedItem.type === "collection") {
    e.preventDefault();
    console.log("Drag enter on space:", this.textContent); // Debug log
  }
}

function spaceDragOver(e) {
  console.log("Drag over space - effectAllowed:", e.dataTransfer.effectAllowed); // Debug log

  if (draggedItem && draggedItem.type === "collection") {
    e.preventDefault();
    e.stopPropagation(); // Förhindra event bubbling
    e.dataTransfer.dropEffect = "copy"; // Matchar nu copyMove effectAllowed
    this.classList.add("drag-over");
    console.log(
      "✅ Drop allowed - dropEffect set to copy, target:",
      this.textContent.trim(),
    ); // Debug log
    return false; // Extra säkerhet för att indikera att drop är tillåtet
  } else {
    e.dataTransfer.dropEffect = "none"; // Förhindra drop om det inte är en collection
    console.log("❌ Drop not allowed - wrong drag type"); // Debug log
  }
}

function spaceDragLeave(e) {
  // Kontrollera att vi verkligen lämnar elementet och inte bara ett child-element
  if (!this.contains(e.relatedTarget)) {
    this.classList.remove("drag-over");
  }
}

function spaceDropHandler(e) {
  console.log("Drop handler called!"); // Debug log
  e.preventDefault();
  e.stopPropagation();
  this.classList.remove("drag-over");

  if (!draggedItem || draggedItem.type !== "collection") {
    console.log("Invalid drop - no draggedItem or wrong type"); // Debug log
    return;
  }

  // Hitta vilket space som collection droppades på
  const spaceNameElement = this.querySelector(".space-name");
  if (!spaceNameElement) return;

  const targetSpaceName = spaceNameElement.textContent.trim();
  const collectionId = draggedItem.collectionId;

  dragEnd();

  // Hitta collection och lägg till space om det inte redan finns
  const collection = bookmarkManagerData.collections.find(
    (c) => c.id === collectionId,
  );
  if (collection) {
    if (!collection.spaces) {
      collection.spaces = ["Bookmarks"];
    }

    if (!collection.spaces.includes(targetSpaceName)) {
      collection.spaces.push(targetSpaceName);
      collection.lastModified = Date.now();
      saveToLocalStorage();
      renderCollections();

      // Visa bekräftelse
      const feedback = document.createElement("div");
      feedback.style.cssText = `
                position: fixed;
                top: 20px;
                right: 20px;
                background: #4CAF50;
                color: white;
                padding: 12px 20px;
                border-radius: 6px;
                z-index: 10000;
                font-size: 14px;
                box-shadow: 0 4px 12px rgba(0,0,0,0.2);
            `;
      feedback.textContent = `"${collection.name}" added to "${targetSpaceName}"`;
      document.body.appendChild(feedback);

      setTimeout(() => {
        if (feedback.parentNode) {
          feedback.parentNode.removeChild(feedback);
        }
      }, 3000);
    } else {
      // Visa att space redan finns
      const feedback = document.createElement("div");
      feedback.style.cssText = `
                position: fixed;
                top: 20px;
                right: 20px;
                background: #FF9800;
                color: white;
                padding: 12px 20px;
                border-radius: 6px;
                z-index: 10000;
                font-size: 14px;
                box-shadow: 0 4px 12px rgba(0,0,0,0.2);
            `;
      feedback.textContent = `"${collection.name}" already in "${targetSpaceName}"`;
      document.body.appendChild(feedback);

      setTimeout(() => {
        if (feedback.parentNode) {
          feedback.parentNode.removeChild(feedback);
        }
      }, 2000);
    }
  }
}

// Zen Mode Functions
let zenDateTimeInterval = null;
let zenScrollListener = null;
let zenSearchListener = null;
let zenKeyboardListener = null;
let zenClickListener = null;
let zenUserHasScrolled = false; // Flagga för att spåra manuell scroll

function startZenMode() {
  // Reset scroll flag
  zenUserHasScrolled = false;

  // Start the date/time update
  updateZenDateTime();
  zenDateTimeInterval = setInterval(updateZenDateTime, 1000);

  // Add scroll listener with debouncing
  zenScrollListener = debounce(handleZenScroll, 50);
  window.addEventListener("scroll", zenScrollListener, { passive: true });

  // Add search listener
  zenSearchListener = handleZenSearch;
  const searchBox = document.getElementById("searchBox");
  if (searchBox) {
    searchBox.addEventListener("input", zenSearchListener);
  }

  // Add input listener for zen search box - transfer to main search and exit zen
  const zenSearchBox = document.getElementById("zenSearchBox");
  if (zenSearchBox) {
    zenSearchBox.addEventListener("input", function (event) {
      const searchValue = event.target.value;
      const mainSearchBox = document.getElementById("searchBox");

      console.log("Zen search input:", searchValue);

      // Transfer text to main search box
      mainSearchBox.value = searchValue;

      // If user typed something, immediately exit zen mode
      if (searchValue.trim().length > 0) {
        console.log("Exiting zen mode and transferring to main search");

        // Exit zen mode completely
        document.body.classList.remove("zen-mode");
        stopZenMode();

        // Trigger search in main search box
        mainSearchBox.dispatchEvent(new Event("input", { bubbles: true }));

        // Focus main search box
        setTimeout(() => {
          mainSearchBox.focus();
          mainSearchBox.setSelectionRange(
            searchValue.length,
            searchValue.length,
          );
          console.log("Focused main search box");
        }, 100);
      }
    });

    // Auto focus on zen search box initially
    setTimeout(() => {
      zenSearchBox.focus();
      console.log("Zen search box focused");
    }, 200);
  }

  // Add global keyboard handler for zen mode
  zenKeyboardListener = handleZenKeyboard;
  document.addEventListener("keydown", zenKeyboardListener);

  // Add click handler for auto-refocus
  zenClickListener = handleZenClick;
  document.addEventListener("click", zenClickListener);

  // Show the zen date/time display
  const zenDateTime = document.getElementById("zenDateTime");
  if (zenDateTime) {
    zenDateTime.style.display = "flex";
  }
}

function stopZenMode() {
  // Reset scroll flag
  zenUserHasScrolled = false;

  // Clear the date/time interval
  if (zenDateTimeInterval) {
    clearInterval(zenDateTimeInterval);
    zenDateTimeInterval = null;
  }

  // Remove scroll listener
  if (zenScrollListener) {
    window.removeEventListener("scroll", zenScrollListener);
    zenScrollListener = null;
  }

  // Remove search listener
  if (zenSearchListener) {
    const searchBox = document.getElementById("searchBox");
    if (searchBox) {
      searchBox.removeEventListener("input", zenSearchListener);
    }

    const zenSearchBox = document.getElementById("zenSearchBox");
    if (zenSearchBox) {
      zenSearchBox.removeEventListener("input", zenSearchListener);
    }

    zenSearchListener = null;
  }

  // Remove keyboard listener
  if (zenKeyboardListener) {
    document.removeEventListener("keydown", zenKeyboardListener);
    zenKeyboardListener = null;
  }

  // Remove click listener
  if (zenClickListener) {
    document.removeEventListener("click", zenClickListener);
    zenClickListener = null;
  }

  // Hide the zen date/time display
  const zenDateTime = document.getElementById("zenDateTime");
  if (zenDateTime) {
    zenDateTime.style.display = "none";
  }

  // Reset collections margin and classes
  const collections = document.getElementById("collections");
  if (collections) {
    collections.style.marginTop = "";
  }
  document.body.classList.remove("scrolled", "searching");
}

function updateZenDateTime() {
  const now = new Date();
  const timeElement = document.querySelector(".zen-time");
  const dateElement = document.querySelector(".zen-date");

  if (timeElement && dateElement) {
    const timeOptions = {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    };
    const dateOptions = {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    };

    timeElement.textContent = now.toLocaleTimeString([], timeOptions);
    dateElement.textContent = now.toLocaleDateString([], dateOptions);
  }
}

function handleZenScroll() {
  const scrollPosition =
    window.pageYOffset || document.documentElement.scrollTop;
  const collections = document.getElementById("collections");

  if (scrollPosition > 50) {
    // User has scrolled, set flag and remove offset
    zenUserHasScrolled = true;
    if (collections) {
      collections.style.marginTop = "0";
    }
    document.body.classList.add("scrolled");
  } else {
    // User is near top
    const searchBox = document.getElementById("searchBox");
    const isSearching = searchBox && searchBox.value.trim().length > 0;

    // Only restore offset if not searching and user hasn't manually scrolled
    if (
      document.body.classList.contains("zen-mode") &&
      collections &&
      !isSearching &&
      !zenUserHasScrolled
    ) {
      collections.style.marginTop = "100vh";
    }

    // Keep 'scrolled' class if user has manually scrolled (to keep clock hidden)
    if (!zenUserHasScrolled) {
      document.body.classList.remove("scrolled");
    }
  }
}

function handleZenSearch(event) {
  console.log("handleZenSearch called with value:", event.target.value);
  const searchValue = event.target.value.trim();
  const collections = document.getElementById("collections");
  const mainSearchBox = document.getElementById("searchBox");

  if (searchValue.length > 0) {
    // Transfer search value to main search box
    if (mainSearchBox) {
      mainSearchBox.value = searchValue;
    }

    // Apply the actual filter
    applyFilter(searchValue);

    // User is searching, remove the offset and add searching class
    if (collections) {
      collections.style.marginTop = "0";
    }
    document.body.classList.add("searching");

    // Focus main search box and hide zen search box
    if (mainSearchBox) {
      setTimeout(() => {
        mainSearchBox.focus();
      }, 100);
    }
  } else {
    // Search is empty, restore offset if zen mode is active and user is at top
    const scrollPosition =
      window.pageYOffset || document.documentElement.scrollTop;
    document.body.classList.remove("searching");

    // Clear main search box too
    if (mainSearchBox) {
      mainSearchBox.value = "";
    }

    // Apply empty filter
    applyFilter("");

    // Only restore zen offset if user never scrolled AND they're at the top
    if (
      document.body.classList.contains("zen-mode") &&
      scrollPosition <= 50 &&
      collections &&
      !zenUserHasScrolled
    ) {
      collections.style.marginTop = "100vh";
      // Remove scrolled class only if user never manually scrolled
      document.body.classList.remove("scrolled");
    }
  }
}

// Debounce function för att förhindra för många scroll events
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

// Global keyboard handler for zen mode
function handleZenKeyboard(event) {
  // Only handle in zen mode
  if (!document.body.classList.contains("zen-mode")) return;
  console.log("ZEN KEYBOARD EVENT:", event.key);

  // Skip if user is typing in an input field or other interactive element
  const activeElement = document.activeElement;
  const isInInput =
    activeElement &&
    (activeElement.tagName === "INPUT" ||
      activeElement.tagName === "TEXTAREA" ||
      activeElement.isContentEditable);

  // Handle Escape key - return to zen initial screen
  if (event.key === "Escape") {
    console.log(
      "ESC pressed in zen mode! (unique:",
      Date.now(),
      ") isSearching:",
      document.body.classList.contains("searching"),
      "hasScrolled:",
      zenUserHasScrolled,
    );
    console.log(
      "ESC pressed in zen mode! (unique:",
      Date.now(),
      ") isSearching:",
      document.body.classList.contains("searching"),
      "hasScrolled:",
      zenUserHasScrolled,
    );
    event.preventDefault();

    // If user has scrolled down to collections or is searching, return to zen initial screen
    const isSearching = document.body.classList.contains("searching");
    const hasScrolled = zenUserHasScrolled;

    if (isSearching || hasScrolled) {
      console.log(
        "ENTERING SCROLL BRANCH! isSearching:",
        isSearching,
        "hasScrolled:",
        hasScrolled,
      );
      // Clear search
      const mainSearchBox = document.getElementById("searchBox");
      const zenSearchBox = document.getElementById("zenSearchBox");
      if (mainSearchBox) mainSearchBox.value = "";
      if (zenSearchBox) zenSearchBox.value = "";

      // Remove searching class and reset scroll flag
      document.body.classList.remove("searching");
      zenUserHasScrolled = false;

      // Scroll back to top to show zen initial screen
      console.log("SCROLLING TO TOP!");

      // Force zen initial screen by setting collections margin
      const collections = document.getElementById("collections");
      if (collections) {
        collections.style.marginTop = "100vh";
        console.log("Set collections marginTop to 100vh");

        // Remove scrolled class to show clock again
        document.body.classList.remove("scrolled");
        console.log("Removed scrolled class to show clock");
      }
      window.scrollTo({ top: 0, behavior: "smooth" });

      // Focus zen search box after scroll completes
      setTimeout(() => {
        if (zenSearchBox) {
          zenSearchBox.focus();
        }
      }, 500);
    } else {
      // If already at zen initial screen, just clear and focus zen search box
      const zenSearchBox = document.getElementById("zenSearchBox");
      if (zenSearchBox) {
        zenSearchBox.value = "";
        zenSearchBox.focus();
        // Trigger input event to clear filters
        zenSearchBox.dispatchEvent(new Event("input", { bubbles: true }));
      }

      // Remove searching class
      document.body.classList.remove("searching");
    }
    return;
  }

  // Handle alphanumeric keys - auto focus search box
  const isAlphanumeric = /^[a-zA-Z0-9 #%|]$/.test(event.key);
  if (isAlphanumeric && !isInInput) {
    event.preventDefault();
    const searchBox = getActiveZenSearchBox();
    if (searchBox) {
      searchBox.focus();
      // Insert the typed character
      searchBox.value = event.key;
      // Trigger input event to apply filter
      searchBox.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
}

// Click handler for zen mode auto-refocus
function handleZenClick(event) {
  // Only handle in zen mode
  if (!document.body.classList.contains("zen-mode")) return;
  console.log("ZEN KEYBOARD EVENT:", event.key);

  const target = event.target;

  // List of interactive elements that should keep focus
  const interactiveElements = [
    "INPUT",
    "TEXTAREA",
    "BUTTON",
    "A",
    "SELECT",
    "OPTION",
  ];

  // Check if clicked element or its parents are interactive
  let element = target;
  let isInteractive = false;

  while (element && element !== document.body) {
    if (
      interactiveElements.includes(element.tagName) ||
      element.isContentEditable ||
      element.classList.contains("pane-toggle") ||
      element.classList.contains("collection-button") ||
      element.classList.contains("modal-content") ||
      element.classList.contains("modal")
    ) {
      isInteractive = true;
      break;
    }
    element = element.parentElement;
  }

  // If clicked on non-interactive element, refocus search box
  if (!isInteractive) {
    setTimeout(() => {
      const searchBox = getActiveZenSearchBox();
      if (searchBox) {
        searchBox.focus();
      }
    }, 10);
  }
}

// Helper function to get the appropriate search box for current zen state
function getActiveZenSearchBox() {
  const isScrolled =
    document.body.classList.contains("scrolled") ||
    document.body.classList.contains("searching");

  if (isScrolled) {
    // User has scrolled/searched, use main search box
    return document.getElementById("searchBox");
  } else {
    // User is on initial zen screen, use zen search box
    return document.getElementById("zenSearchBox");
  }
}

// Helper function to clear search and maintain focus
function clearZenSearch() {
  const searchBox = getActiveZenSearchBox();
  if (searchBox) {
    searchBox.value = "";
    searchBox.focus();
    // Trigger input event to clear filters
    searchBox.dispatchEvent(new Event("input", { bubbles: true }));
  }

  // Remove searching class
  document.body.classList.remove("searching");
}
