(() => {
  "use strict";

  const config = window.APP_CONFIG || {};
  const pickButton = document.querySelector("#pick-button");
  const copyAllButton = document.querySelector("#copy-all-button");
  const clearButton = document.querySelector("#clear-button");
  const fileList = document.querySelector("#file-list");
  const emptyState = document.querySelector("#empty-state");
  const selectionCount = document.querySelector("#selection-count");
  const statusMessage = document.querySelector("#status-message");

  const files = new Map();
  let tokenClient = null;
  let accessToken = null;
  let tokenExpiresAt = 0;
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
    const picker = new window.google.picker.PickerBuilder()
      .addView(window.google.picker.ViewId.DOCS)
      .enableFeature(window.google.picker.Feature.MULTISELECT_ENABLED)
      .setOAuthToken(accessToken)
      .setDeveloperKey(config.googleApiKey)
      .setAppId(config.googleProjectNumber)
      .setSize(pickerWidth, pickerHeight)
      .setCallback(handlePickerResponse)
      .build();

    picker.setVisible(true);
  }

  function handlePickerResponse(data) {
    if (data[window.google.picker.Response.ACTION] !== window.google.picker.Action.PICKED) {
      return;
    }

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
  copyAllButton.addEventListener("click", () => copyLinks(Array.from(files.values())));
  clearButton.addEventListener("click", () => {
    files.clear();
    renderFiles();
    setStatus("Daftar file sudah dikosongkan.");
  });

  initializeGoogle();
})();
