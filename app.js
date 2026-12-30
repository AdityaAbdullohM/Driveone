(() => {
  "use strict";

  const config = window.APP_CONFIG || {};
  const pickButton = document.querySelector("#pick-button");
  const copyAllButton = document.querySelector("#copy-all-button");
  const clearButton = document.querySelector("#clear-button");
  const selectAllButton = document.querySelector("#select-all-button");
  const folderUrlInput = document.querySelector("#folder-url-input");
  const folderScanButton = document.querySelector("#folder-scan-button");
  const installButton = document.querySelector("#install-button");
  const fileList = document.querySelector("#file-list");
  const emptyState = document.querySelector("#empty-state");
  const selectionCount = document.querySelector("#selection-count");
  const statusMessage = document.querySelector("#status-message");

  const files = new Map();
  const selectedFileIds = new Set();
  let tokenClient = null;
  let folderTokenClient = null;
  let accessToken = null;
  let tokenExpiresAt = 0;
  let folderAccessToken = null;
  let folderTokenExpiresAt = 0;
  let pendingFolderId = "";
  let pickerReady = false;
  let deferredInstallPrompt = null;

  function setStatus(message, kind) {
    statusMessage.textContent = message;
    if (kind) {
      statusMessage.dataset.kind = kind;
    } else {
      delete statusMessage.dataset.kind;
    }
  }

  function hasConfiguration() {
    return Boolean(
      config.googleClientId &&
      config.googleApiKey &&
      config.googleProjectNumber
    );
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => reject(new Error("Tidak dapat memuat library Google."));
      document.head.append(script);
    });
  }

  function loadPickerLibrary() {
    return new Promise((resolve, reject) => {
      window.gapi.load("picker", {
        callback: resolve,
        onerror: () => reject(new Error("Google Drive Picker gagal dimuat."))
      });
    });
  }

  async function initializeGoogle() {
    if (!hasConfiguration()) {
      setStatus("Isi Client ID, API key, dan nomor project di config.js terlebih dahulu.", "error");
      return;
    }

    try {
      await Promise.all([
        loadScript("https://accounts.google.com/gsi/client"),
        loadScript("https://apis.google.com/js/api.js")
      ]);
      await loadPickerLibrary();

      tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: config.googleClientId,
        scope: "https://www.googleapis.com/auth/drive.file",
        callback: handleTokenResponse,
        error_callback: (error) => {
          setStatus(error && error.message
            ? `Login Google tidak berhasil: ${error.message}`
            : "Login Google dibatalkan atau gagal. Coba pilih file lagi.", "error");
        }
      });
      folderTokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: config.googleClientId,
        scope: "https://www.googleapis.com/auth/drive.metadata.readonly",
        callback: handleFolderTokenResponse,
        error_callback: (error) => {
          setFolderBusy(false);
          setStatus(error && error.message
            ? `Izin baca metadata folder gagal: ${error.message}`
            : "Permintaan izin folder dibatalkan atau gagal.", "error");
        }
      });
      pickerReady = true;
      pickButton.disabled = false;
      folderScanButton.disabled = false;
      setStatus("Siap. Pilih file lewat Drive atau tempel link folder.");
    } catch (error) {
      setStatus(error.message || "Koneksi Google gagal dimuat. Periksa koneksi lalu muat ulang halaman.", "error");
    }
  }

  function openPicker() {
    if (!pickerReady || !tokenClient) {
      setStatus("Koneksi Google belum siap. Muat ulang halaman dan coba lagi.", "error");
      return;
    }

    if (accessToken && Date.now() < tokenExpiresAt - 60000) {
      showPicker();
      return;
    }

    accessToken = null;
    tokenClient.requestAccessToken({ prompt: "" });
  }

  function handleTokenResponse(response) {
    if (!response || response.error || !response.access_token) {
      setStatus("Izin akses Google Drive tidak berhasil diberikan. Silakan coba lagi.", "error");
      return;
    }

    accessToken = response.access_token;
    tokenExpiresAt = Date.now() + Number(response.expires_in || 3600) * 1000;
    showPicker();
  }

  function showPicker() {
    const pickerWidth = Math.max(300, Math.min(window.innerWidth - 24, 900));
    const pickerHeight = Math.max(400, Math.min(window.innerHeight - 48, 650));
    try {
      const view = new window.google.picker.DocsView(window.google.picker.ViewId.DOCS)
        .setMode(window.google.picker.DocsViewMode.LIST)
        .setIncludeFolders(true);
      const picker = new window.google.picker.PickerBuilder()
        .addView(view)
        .enableFeature(window.google.picker.Feature.MULTISELECT_ENABLED)
        .setOAuthToken(accessToken)
        .setDeveloperKey(config.googleApiKey)
        .setAppId(config.googleProjectNumber)
        .setSize(pickerWidth, pickerHeight)
        .setCallback(handlePickerResponse)
        .build();

      picker.setVisible(true);
    } catch (error) {
      setStatus(`Tidak bisa membuka pemilih Drive: ${error.message}`, "error");
    }
  }

  function parseFolderId(input) {
    let url;
    try {
      url = new URL(input);
    } catch (error) {
      throw new Error("Masukkan link folder Google Drive yang valid.");
    }

    if (url.protocol !== "https:" || url.hostname !== "drive.google.com") {
      throw new Error("Link harus berasal dari https://drive.google.com.");
    }

    const pathMatch = url.pathname.match(/\/drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]+)/);
    const folderId = pathMatch ? pathMatch[1] : url.searchParams.get("id");
    if (!folderId || !/^[a-zA-Z0-9_-]+$/.test(folderId)) {
      throw new Error("ID folder tidak ditemukan di link tersebut.");
    }

    return folderId;
  }

  function setFolderBusy(isBusy) {
    folderUrlInput.disabled = isBusy;
    folderScanButton.disabled = isBusy || !pickerReady;
    folderScanButton.textContent = isBusy ? "Memuat daftar…" : "Tampilkan file folder";
  }

  function openFolderFromInput() {
    if (!pickerReady || !folderTokenClient) {
      setStatus("Koneksi Google belum siap. Muat ulang halaman dan coba lagi.", "error");
      return;
    }

    let folderId;
    try {
      folderId = parseFolderId(folderUrlInput.value.trim());
    } catch (error) {
      setStatus(error.message, "error");
      folderUrlInput.focus();
      return;
    }

    pendingFolderId = folderId;
    if (folderAccessToken && Date.now() < folderTokenExpiresAt - 60000) {
      scanFolder(folderId);
      return;
    }

    folderAccessToken = null;
    setFolderBusy(true);
    setStatus("Google akan meminta izin read-only untuk melihat metadata file Drive.");
    try {
      folderTokenClient.requestAccessToken({ prompt: "" });
    } catch (error) {
      setFolderBusy(false);
      setStatus(`Tidak bisa membuka permintaan izin Google: ${error.message}`, "error");
    }
  }

  function handleFolderTokenResponse(response) {
    if (!response || response.error || !response.access_token) {
      setFolderBusy(false);
      setStatus("Izin baca metadata Drive tidak berhasil diberikan.", "error");
      return;
    }

    folderAccessToken = response.access_token;
    folderTokenExpiresAt = Date.now() + Number(response.expires_in || 3600) * 1000;
    scanFolder(pendingFolderId);
  }

  async function driveApiRequest(path, parameters) {
    const url = new URL(`https://www.googleapis.com/drive/v3/${path}`);
    Object.entries(parameters).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, value);
      }
    });

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${folderAccessToken}` }
    });
    const result = await response.json();
    if (!response.ok) {
      const message = result.error && result.error.message
        ? result.error.message
        : `Drive API merespons dengan status ${response.status}.`;
      throw new Error(message);
    }
    return result;
  }

  async function listFolderPage(folderId, pageToken) {
    const params = {
      q: `'${folderId}' in parents and trashed = false`,
      spaces: "drive",
      pageSize: "1000",
      fields: "nextPageToken,files(id,name,mimeType,webViewLink,shortcutDetails(targetId,targetMimeType))",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
      pageToken
    };
    return driveApiRequest("files", params);
  }

  async function listFolderFiles(folderId) {
    const listedFiles = [];
    let pageToken = "";
    do {
      const page = await listFolderPage(folderId, pageToken);
      listedFiles.push(...(page.files || []));
      pageToken = page.nextPageToken || "";
    } while (pageToken);
    return listedFiles;
  }

  async function collectFolderFiles(folderId, visitedFolders, foundFiles) {
    if (visitedFolders.has(folderId)) {
      return;
    }
    visitedFolders.add(folderId);

    const folderFiles = await listFolderFiles(folderId);
    for (const file of folderFiles) {
      if (file.mimeType === "application/vnd.google-apps.folder") {
        await collectFolderFiles(file.id, visitedFolders, foundFiles);
        continue;
      }

      const shortcutToFolder =
        file.mimeType === "application/vnd.google-apps.shortcut" &&
        file.shortcutDetails &&
        file.shortcutDetails.targetMimeType === "application/vnd.google-apps.folder";
      if (shortcutToFolder && file.shortcutDetails.targetId) {
        await collectFolderFiles(file.shortcutDetails.targetId, visitedFolders, foundFiles);
        continue;
      }

      if (file.id) {
        foundFiles.set(file.id, {
          id: file.id,
          name: file.name || "File tanpa nama",
          url: file.webViewLink ||
            `https://drive.google.com/open?id=${encodeURIComponent(file.id)}`
        });
      }
    }
  }

  async function scanFolder(folderId) {
    setFolderBusy(true);
    setStatus("Memuat daftar file dari folder Drive…");

    try {
      const discoveredFiles = new Map();
      await collectFolderFiles(folderId, new Set(), discoveredFiles);
      let added = 0;
      discoveredFiles.forEach((file, id) => {
        if (!files.has(id)) {
          added += 1;
        }
        files.set(id, file);
      });

      renderFiles();
      setStatus(
        discoveredFiles.size === 0
          ? "Tidak ada file ditemukan. Pastikan link menuju folder yang berisi file dan akun Google Anda memiliki akses."
          : `${discoveredFiles.size} file ditemukan. Centang file yang ingin disalin.`,
        discoveredFiles.size === 0 ? undefined : "success"
      );
    } catch (error) {
      setStatus(`Tidak bisa membaca folder: ${error.message}`, "error");
    } finally {
      pendingFolderId = "";
      setFolderBusy(false);
    }
  }

  function handlePickerResponse(data) {
    const action = data[window.google.picker.Response.ACTION];
    if (action === window.google.picker.Action.CANCEL) {
      return;
    }
    if (action !== window.google.picker.Action.PICKED) {
      return;
    }

    const selected = data[window.google.picker.Response.DOCUMENTS] || [];
    selected.forEach((doc) => {
      const id = doc[window.google.picker.Document.ID];
      if (!id) {
        return;
      }

      const url = doc[window.google.picker.Document.URL] ||
        `https://drive.google.com/open?id=${encodeURIComponent(id)}`;
      const name = doc[window.google.picker.Document.NAME] || "File tanpa nama";
      files.set(id, { id, name, url });
      selectedFileIds.add(id);
    });

    renderFiles();
    if (selected.length === 0) {
      setStatus("Belum ada file yang dipilih.");
    } else {
      setStatus(`${selected.length} file ditambahkan dan dicentang.`, "success");
    }
  }

  function updateSelectionControls() {
    const selectedCount = selectedFileIds.size;
    selectionCount.textContent = files.size === 0
      ? "Belum ada file dimuat"
      : `${files.size} file tersedia · ${selectedCount} dipilih`;
    copyAllButton.disabled = selectedCount === 0;
    selectAllButton.disabled = files.size === 0;
    clearButton.disabled = files.size === 0;
    selectAllButton.textContent =
      selectedCount === files.size && files.size > 0 ? "Batalkan pilihan" : "Pilih semua";
  }

  function renderFiles() {
    fileList.replaceChildren();
    emptyState.hidden = files.size > 0;
    updateSelectionControls();

    files.forEach((file) => {
      const item = document.createElement("li");
      item.className = "file-card";

      const label = document.createElement("label");
      label.className = "file-selection";
      const checkbox = document.createElement("input");
      checkbox.className = "file-checkbox";
      checkbox.type = "checkbox";
      checkbox.checked = selectedFileIds.has(file.id);
      checkbox.setAttribute("aria-label", `Pilih ${file.name}`);
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) {
          selectedFileIds.add(file.id);
        } else {
          selectedFileIds.delete(file.id);
        }
        updateSelectionControls();
      });

      const icon = document.createElement("span");
      icon.className = "file-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = "↗";

      const details = document.createElement("span");
      details.className = "file-details";
      const name = document.createElement("span");
      name.className = "file-name";
      name.textContent = file.name;
      const url = document.createElement("span");
      url.className = "file-url";
      url.textContent = file.url;
      details.append(name, url);

      label.append(checkbox, icon, details);
      item.append(label);
      fileList.append(item);
    });
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) {
      return;
    }

    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.error("Service worker registration failed:", error);
    });
  }

  function getInstallInstructions() {
    if (!window.isSecureContext) {
      return "Untuk memasang aplikasi, buka situs melalui HTTPS atau localhost.";
    }

    const isAppleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    return isAppleMobile
      ? "Untuk memasang di iPhone atau iPad, ketuk Bagikan lalu pilih Tambahkan ke Layar Utama."
      : "Buka menu browser, lalu pilih Pasang aplikasi atau Tambahkan ke layar utama.";
  }

  function initializeInstallButton() {
    const isStandalone = window.matchMedia("(display-mode: standalone)").matches ||
      navigator.standalone === true;
    if (isStandalone) {
      installButton.hidden = true;
      return;
    }

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      deferredInstallPrompt = event;
    });
    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      installButton.hidden = true;
      setStatus("Aplikasi berhasil dipasang.", "success");
    });
    installButton.addEventListener("click", async () => {
      if (!deferredInstallPrompt) {
        setStatus(getInstallInstructions());
        return;
      }

      const installPrompt = deferredInstallPrompt;
      deferredInstallPrompt = null;
      installButton.disabled = true;
      try {
        await installPrompt.prompt();
        const result = await installPrompt.userChoice;
        setStatus(
          result.outcome === "accepted"
            ? "Aplikasi sedang dipasang."
            : "Instalasi belum dilakukan."
        );
      } catch (error) {
        console.error("PWA install prompt failed:", error);
        setStatus(`Tidak bisa membuka instalasi aplikasi: ${error.message}`, "error");
      } finally {
        installButton.disabled = false;
      }
    });
  }

  async function copyLinks(selectedFiles) {
    const text = selectedFiles.map((file) => file.url).join("\n");
    let copied = false;

    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch (error) {
      try {
        copied = copyUsingFallback(text);
      } catch (fallbackError) {
        copied = false;
      }
    }

    if (!copied) {
      setStatus("Tidak bisa menyalin otomatis. Periksa izin clipboard browser atau salin link yang tampil.", "error");
      return;
    }

    setStatus(
      selectedFiles.length === 1
        ? "Link berhasil disalin."
        : `${selectedFiles.length} link berhasil disalin.`,
      "success"
    );
  }

  function copyUsingFallback(text) {
    const temporaryInput = document.createElement("textarea");
    temporaryInput.value = text;
    temporaryInput.setAttribute("readonly", "");
    temporaryInput.style.position = "fixed";
    temporaryInput.style.opacity = "0";
    document.body.append(temporaryInput);
    temporaryInput.select();

    let copied = false;
    try {
      copied = document.execCommand("copy");
    } finally {
      temporaryInput.remove();
    }
    return copied;
  }

  pickButton.addEventListener("click", openPicker);
  folderScanButton.addEventListener("click", openFolderFromInput);
  folderUrlInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      openFolderFromInput();
    }
  });
  selectAllButton.addEventListener("click", () => {
    if (selectedFileIds.size === files.size) {
      selectedFileIds.clear();
    } else {
      files.forEach((file, id) => selectedFileIds.add(id));
    }
    renderFiles();
  });
  copyAllButton.addEventListener("click", () => {
    const selectedFiles = Array.from(selectedFileIds, (id) => files.get(id))
      .filter(Boolean);
    copyLinks(selectedFiles);
  });
  clearButton.addEventListener("click", () => {
    files.clear();
    selectedFileIds.clear();
    renderFiles();
    setStatus("Daftar file sudah dikosongkan.");
  });

  initializeInstallButton();
  registerServiceWorker();
  initializeGoogle();
})();
