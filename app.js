// app.js
const appContainer = document.querySelector(".app");
const dropZone = document.getElementById("drop-zone");
const fileInput = document.getElementById("file-input");
const fileList = document.getElementById("file-list");
const controls = document.getElementById("controls");
const actionBar = document.getElementById("action-bar");
const clearBtn = document.getElementById("clear-btn");
const toleranceEl = document.getElementById("tolerance");
const tolValEl = document.getElementById("tolerance-val");
const progressWrap = document.getElementById("progress-wrap");
const progressBar = document.getElementById("progress-bar");
const progressLbl = document.getElementById("progress-label");
const downloadArea = document.getElementById("download-area");
const downloadBtn = document.getElementById("download-btn");
const cropCheck = document.getElementById("auto-crop");
const processedCountBadge = document.getElementById("processed-count");

const modalOverlay = document.getElementById("modal-overlay");
const modalConfirmBtn = document.getElementById("modal-confirm");
const modalCancelBtn = document.getElementById("modal-cancel");

let files = []; // Array<{file: File, previewUrl: string, resultUrl: string|null, status: string}>
let isProcessing = false;

toleranceEl.addEventListener("input", () => {
  tolValEl.textContent = toleranceEl.value;
});

toleranceEl.addEventListener("change", () => {
  if (files.length > 0) {
    // Reset statuses and clear results for re-processing
    files.forEach((fObj) => {
      if (fObj.resultUrl) URL.revokeObjectURL(fObj.resultUrl);
      fObj.resultUrl = null;
      fObj.resultBlob = null;
      fObj.status = "QUEUED";
    });

    renderFileList();
    startProcessing();
  }
});

cropCheck.addEventListener("change", () => {
  if (files.length > 0) {
    // Reset statuses and clear results for re-processing
    files.forEach((fObj) => {
      if (fObj.resultUrl) URL.revokeObjectURL(fObj.resultUrl);
      fObj.resultUrl = null;
      fObj.resultBlob = null;
      fObj.status = "QUEUED";
    });

    renderFileList();
    startProcessing();
  }
});

dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZone.classList.add("dragover");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("dragover");
});

dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropZone.classList.remove("dragover");
  addFiles([...e.dataTransfer.files]);
});

dropZone.addEventListener("click", (e) => {
  if (e.target.tagName !== "LABEL") fileInput.click();
});

fileInput.addEventListener("change", () => {
  if (fileInput.files.length) addFiles([...fileInput.files]);
  fileInput.value = "";
});

function addFiles(newFiles) {
  const images = newFiles.filter((f) => f.type.startsWith("image/"));
  if (!images.length) return;

  const filesWithPreviews = images.map((f) => ({
    file: f,
    previewUrl: URL.createObjectURL(f),
    resultUrl: null,
    resultBlob: null,
    status: "QUEUED"
  }));

  files.push(...filesWithPreviews);
  renderFileList();

  controls.hidden = false;
  downloadArea.hidden = true;

  // Auto-process
  startProcessing();
}

function renderFileList() {
  fileList.innerHTML = "";
  updateProcessedCount();
  files.forEach((fObj, i) => {
    const f = fObj.file;
    const li = document.createElement("li");
    li.className = "file-item" + (fObj.status === "DONE" ? " done" : fObj.status === "ERROR" ? " error" : "");
    li.dataset.index = i;
    
    const afterContent = fObj.resultUrl 
      ? `<img src="${fObj.resultUrl}" alt="Result"><span class="label">AFTER</span>`
      : `<div class="placeholder">AWAITING PROCESSING...</div><span class="label">AFTER</span>`;

    li.innerHTML = `
      <div class="previews">
        <div class="preview-box before">
          <img src="${fObj.previewUrl}" alt="Original">
          <span class="label">BEFORE</span>
        </div>
        <div class="preview-box after" id="preview-after-${i}">
          ${afterContent}
        </div>
      </div>
      <div class="file-info">
        <span class="file-name" title="${f.name}">${f.name}</span>
        <span class="file-size">${formatSize(f.size)}</span>
        <button class="remove-btn" onclick="removeFile(${i})">
          <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          </svg>
        </button>
      </div>
    `;
    fileList.appendChild(li);
  });
}

window.removeFile = function (index) {
  if (files[index]) {
    URL.revokeObjectURL(files[index].previewUrl);
    if (files[index].resultUrl) URL.revokeObjectURL(files[index].resultUrl);
  }

  files.splice(index, 1);
  renderFileList();

  if (files.length === 0) {
    clearBtn.click();
  } else {
    showDownload();
  }
};

async function startProcessing() {
  if (!files.length || isProcessing) return;

  isProcessing = true;
  try {
    const tolerance = parseInt(toleranceEl.value, 10);
    const dilateRadius = tolerance > 50 ? 5 : tolerance > 35 ? 4 : 3;
    const shouldCrop = cropCheck.checked;

    for (let i = 0; i < files.length; i++) {
      const fObj = files[i];
      if (fObj.status === "DONE") continue;

      setStatus(i, "PROCESSING…");
    setProgress(
      Math.round((i / files.length) * 100),
      `PROCESSING ${i + 1} OF ${files.length}…`,
    );

    try {
      const pngBlob = await processInWorker(
        fObj.file,
        tolerance,
        dilateRadius,
        i,
        shouldCrop,
      );
      const resultUrl = URL.createObjectURL(pngBlob);

      fObj.resultUrl = resultUrl;
      fObj.resultBlob = pngBlob;
      fObj.status = "DONE";

      // Update result preview
      const afterBox = document.getElementById("preview-after-" + i);
      if (afterBox) {
        afterBox.innerHTML = `<img src="${resultUrl}" alt="Result"><span class="label">AFTER</span>`;
      }

      setStatus(i, "✓ DONE", "done");
    updateProcessedCount();
  } catch (err) {
      console.error(`Failed: ${fObj.file.name}`, err);
      fObj.status = "ERROR";
      setStatus(i, "✗ ERROR", "error");
    }
  }

    setProgress(100, "ALL DONE!");
    showDownload();
  } finally {
    isProcessing = false;
    progressWrap.hidden = true;
    fileList.hidden = false;
    fileList.classList.remove("hidden-list");
  }
}

clearBtn.addEventListener("click", async () => {
  if (files.length === 0) return;
  
  const confirmed = await showCustomConfirm("ARE YOU SURE YOU WANT TO DELETE ALL IMAGES?");
  if (!confirmed) return;
  
  // Revoke URLs to prevent leaks
  files.forEach((f) => {
    URL.revokeObjectURL(f.previewUrl);
    if (f.resultUrl) URL.revokeObjectURL(f.resultUrl);
  });

  files = [];
  fileList.innerHTML = "";
  controls.hidden = true;
  progressWrap.hidden = true;
  downloadArea.hidden = true;
  setProgress(0, "");
  updateProcessedCount();
});

function processInWorker(file, tolerance, dilateRadius, id, shouldCrop) {
  return new Promise((resolve, reject) => {
    const worker = new Worker("./worker.js", { type: "module" });

    worker.postMessage({ id, blob: file, tolerance, dilateRadius, shouldCrop });

    worker.onmessage = (e) => {
      const { progress, result, error } = e.data;

      if (typeof progress === "number") {
        // Optional progress can be updated here
      }

      if (error) {
        worker.terminate();
        reject(new Error(error));
      } else if (result) {
        worker.terminate();
        resolve(result);
      }
    };

    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message || "Worker error"));
    };
  });
}

downloadBtn.addEventListener("click", async () => {
  const successfulResults = files.filter(f => f.status === "DONE");
  if (!successfulResults.length) return;

  if (successfulResults.length === 1) {
    const res = successfulResults[0];
    const outName = stripExtension(res.file.name) + "_transparent.png";
    triggerDownload(res.resultBlob, outName);
  } else {
    downloadBtn.disabled = true;
    downloadBtn.textContent = "PREPARING ZIP…";

    const zip = new JSZip();
    successfulResults.forEach((res) => {
      const outName = stripExtension(res.file.name) + "_transparent.png";
      zip.file(outName, res.resultBlob);
    });

    const zipBlob = await zip.generateAsync({
      type: "blob",
      compression: "STORE",
    });

    triggerDownload(zipBlob, "transparent_images.zip");
    downloadBtn.disabled = false;
    downloadBtn.textContent = "DOWNLOAD RESULT";
  }
});

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function setStatus(index, text, stateClass = "") {
  const li = document.querySelector(`.file-item[data-index="${index}"]`);
  const el = document.getElementById(`status-${index}`);
  if (el) el.textContent = text;
  if (li && stateClass) li.classList.add(stateClass);
}

function setProgress(pct, label) {
  progressBar.style.width = pct + "%";
  if (label) progressLbl.textContent = label;
}

function showDownload() {
  const successful = files.filter(f => f.status === "DONE").length;

  if (successful > 0) {
    downloadArea.hidden = false;
    downloadBtn.textContent =
      successful === 1 ? "DOWNLOAD PNG" : `DOWNLOAD ZIP (${successful} FILES)`;
  } else {
    downloadArea.hidden = true;
  }
}

function formatSize(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / 1048576).toFixed(1) + " MB";
}

function stripExtension(filename) {
  return filename.replace(/\.[^/.]+$/, "");
}

function updateProcessedCount() {
  const total = files.length;
  const done = files.filter(f => f.status === "DONE").length;
  processedCountBadge.textContent = `PROCESSED: ${done} / ${total}`;
  
  clearBtn.disabled = total === 0;
  
  // Toggle empty state for mobile layouts
  if (total === 0) {
    appContainer.classList.add("is-empty");
  } else {
    appContainer.classList.remove("is-empty");
  }
}

function showCustomConfirm(message) {
  return new Promise((resolve) => {
    document.getElementById("modal-message").textContent = message;
    modalOverlay.hidden = false;

    const onConfirm = () => {
      cleanup();
      resolve(true);
    };

    const onCancel = () => {
      cleanup();
      resolve(false);
    };

    const cleanup = () => {
      modalConfirmBtn.removeEventListener("click", onConfirm);
      modalCancelBtn.removeEventListener("click", onCancel);
      modalOverlay.hidden = true;
    };

    modalConfirmBtn.addEventListener("click", onConfirm);
    modalCancelBtn.addEventListener("click", onCancel);
  });
}

// Initialize!
updateProcessedCount();
