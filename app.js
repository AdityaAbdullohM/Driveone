(() => {
  "use strict";

  const config = window.APP_CONFIG || {};
  const pickButton = document.querySelector("#pick-button");
  const copyAllButton = document.querySelector("#copy-all-button");
  const clearButton = document.querySelector("#clear-button");
  const folderUrlInput = document.querySelector("#folder-url-input");
  const folderScanButton = document.querySelector("#folder-scan-button");
  const fileList = document.querySelector("#file-list");
  const emptyState = document.querySelector("#empty-state");
  const selectionCount = document.querySelector("#selection-count");
  const statusMessage = document.querySelector("#status-message");

  const files = new Map();
  let tokenClient = null;
  let accessToken = null;
  let tokenExpiresAt = 0;
  let pendingPickerFolderId = "";
  let pickerReady = false;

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
      pickerReady = true;
      pickButton.disabled = false;
      folderScanButton.disabled = false;
      setStatus("Siap. Pilih file yang ingin disalin link-nya.");
    } catch (error) {
      setStatus(error.message || "Koneksi Google gagal dimuat. Periksa koneksi lalu muat ulang halaman.", "error");
    }
  }

  function openPicker() {
    if (!pickerReady || !tokenClient) {
      setStatus("Koneksi Google belum siap. Muat ulang halaman dan coba lagi.", "error");
      return;
    }

    pendingPickerFolderId = "";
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
    showPicker(pendingPickerFolderId);
  }

  function showPicker(folderId) {
    const pickerWidth = Math.max(300, Math.min(window.innerWidth - 24, 900));
    const pickerHeight = Math.max(400, Math.min(window.innerHeight - 48, 650));
    try {
      const view = new window.google.picker.DocsView(window.google.picker.ViewId.DOCS)
        .setMode(window.google.picker.DocsViewMode.LIST)
        .setIncludeFolders(true);
      if (folderId) {
        view.setParent(folderId);
      }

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
      if (folderId) {
        setFolderBusy(true);
        setStatus("Pilih beberapa file di folder, lalu konfirmasi sekali.");
      }
    } catch (error) {
      setFolderBusy(false);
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
    folderScanButton.textContent = isBusy ? "Membuka Drive…" : "Buka folder & pilih file";
  }

  function openFolderFromInput() {
    if (!pickerReady || !tokenClient) {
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

    pendingPickerFolderId = folderId;
    if (accessToken && Date.now() < tokenExpiresAt - 60000) {
      showPicker(folderId);
      return;
    }

    accessToken = null;
    setFolderBusy(true);
    setStatus("Menghubungkan ke Drive untuk membuka folder…");
    try {
      tokenClient.requestAccessToken({ prompt: "" });
    } catch (error) {
      setFolderBusy(false);
      setStatus(`Tidak bisa membuka permintaan izin Google: ${error.message}`, "error");
    }
  }

  function handlePickerResponse(data) {
    const action = data[window.google.picker.Response.ACTION];
    if (action === window.google.picker.Action.CANCEL) {
      const cameFromFolder = Boolean(pendingPickerFolderId);
      pendingPickerFolderId = "";
      setFolderBusy(false);
      if (cameFromFolder) {
        setStatus("Pemilihan file dari folder dibatalkan.");
      }
      return;
    }
    if (action !== window.google.picker.Action.PICKED) {
      return;
    }

    pendingPickerFolderId = "";
    setFolderBusy(false);
    const selected = data[window.google.picker.Response.DOCUMENTS] || [];
    let added = 0;
    selected.forEach((doc) => {
      const id = doc[window.google.picker.Document.ID];
      if (!id) {
        return;
      }

      const url = doc[window.google.picker.Document.URL] ||
        `https://drive.google.com/open?id=${encodeURIComponent(id)}`;
      const name = doc[window.google.picker.Document.NAME] || "File tanpa nama";
      if (!files.has(id)) {
        added += 1;
      }
      files.set(id, { id, name, url });
    });

    renderFiles();
    if (selected.length === 0) {
      setStatus("Belum ada file yang dipilih.");
    } else {
      setStatus(`${added} file baru ditambahkan. Total ${files.size} file terpilih.`, "success");
    }
  }

  function renderFiles() {
    fileList.replaceChildren();
    emptyState.hidden = files.size > 0;
    copyAllButton.disabled = files.size === 0;
    clearButton.disabled = files.size === 0;
    selectionCount.textContent = files.size === 0
      ? "Belum ada file dipilih"
      : `${files.size} file dipilih`;

    files.forEach((file) => {
      const item = document.createElement("li");
      item.className = "file-card";

      const icon = document.createElement("span");
      icon.className = "file-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = "↗";

      const details = document.createElement("div");
      details.className = "file-details";
      const name = document.createElement("p");
      name.className = "file-name";
      name.textContent = file.name;
      const url = document.createElement("p");
      url.className = "file-url";
      url.textContent = file.url;
      details.append(name, url);

      const copyButton = document.createElement("button");
      copyButton.className = "copy-one-button";
      copyButton.type = "button";
      copyButton.textContent = "Salin";
      copyButton.setAttribute("aria-label", `Salin link ${file.name}`);
      copyButton.addEventListener("click", () => copyLinks([file]));

      item.append(icon, details, copyButton);
      fileList.append(item);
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
  copyAllButton.addEventListener("click", () => copyLinks(Array.from(files.values())));
  clearButton.addEventListener("click", () => {
    files.clear();
    renderFiles();
    setStatus("Daftar file sudah dikosongkan.");
  });

  initializeGoogle();
})();
