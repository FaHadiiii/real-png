# Checkerboard → Real Transparent PNG — Full Implementation Guide

## Overview

Build a browser-only web app (HTML + CSS + JS, zero backend) that:
- Accepts one or multiple images via drag-and-drop or file picker
- Detects checkerboard-patterned transparent areas in each image
- Converts them to real PNG files with a true alpha channel (transparency)
- For a single image: direct PNG download
- For multiple images: downloads a ZIP archive

**External dependencies (CDN only):**
- `JSZip 3.10.1` — for zipping multiple output PNGs

---

## Project File Structure

```
project/
├── index.html        ← markup, layout, CDN script tags
├── style.css         ← all visual styles
├── app.js            ← UI logic, event wiring, download handling
├── worker.js         ← Web Worker entry point
└── processor.js      ← pure image-processing functions (used by worker)
```

---

## File 1 — `index.html`

### Full markup

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Checkerboard → Transparent PNG</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>

  <div class="app">

    <header class="header">
      <h1>Checkerboard → Real Transparency</h1>
      <p>Upload images with a checkerboard pattern. Get PNGs with true alpha transparency.</p>
    </header>

    <!-- Drop zone -->
    <div id="drop-zone" class="drop-zone">
      <div class="drop-icon"></div>
      <p class="drop-label">
        Drop images here or
        <label for="file-input" class="browse-link">browse</label>
      </p>
      <p class="drop-sub">JPEG · PNG · WEBP — single or multiple files</p>
      <input type="file" id="file-input" accept="image/*" multiple hidden>
    </div>

    <!-- Tolerance control — hidden until files are added -->
    <div class="controls" id="controls" hidden>
      <div class="control-row">
        <label for="tolerance">
          Detection tolerance
          <span class="tooltip" title="How aggressively to detect checkerboard pixels. Raise this for blurry or JPEG-compressed images.">?</span>
        </label>
        <span id="tolerance-val" class="control-value">30</span>
      </div>
      <input type="range" id="tolerance" min="5" max="80" value="30">
      <p class="hint">Low = precise &nbsp;|&nbsp; High = loose (for JPEG-compressed images)</p>
    </div>

    <!-- File queue list — hidden until files are added -->
    <ul class="file-list" id="file-list"></ul>

    <!-- Action buttons — hidden until files are added -->
    <div class="action-bar" id="action-bar" hidden>
      <button id="process-btn" class="btn-primary">Convert all</button>
      <button id="clear-btn" class="btn-ghost">Clear</button>
    </div>

    <!-- Progress — hidden until processing starts -->
    <div class="progress-wrap" id="progress-wrap" hidden>
      <div class="progress-track">
        <div class="progress-bar" id="progress-bar"></div>
      </div>
      <span id="progress-label" class="progress-label">Processing…</span>
    </div>

    <!-- Download — hidden until processing completes -->
    <div class="download-area" id="download-area" hidden>
      <button id="download-btn" class="btn-primary">Download result</button>
      <span id="download-hint" class="download-hint"></span>
    </div>

  </div>

  <!-- JSZip from CDN (must load before app.js) -->
  <script src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"></script>
  <!-- app.js loaded as ES module so it can import processor.js if needed -->
  <script src="app.js" type="module"></script>

</body>
</html>
```

### Element ID reference

| ID | Purpose |
|----|---------|
| `drop-zone` | Clickable/droppable upload area |
| `file-input` | Hidden `<input type="file" multiple>` |
| `controls` | Tolerance slider section (hidden by default) |
| `tolerance` | Range input, min 5 max 80 default 30 |
| `tolerance-val` | Live readout of slider value |
| `file-list` | `<ul>` populated with one `<li>` per queued file |
| `action-bar` | Holds Convert and Clear buttons (hidden by default) |
| `process-btn` | Triggers processing of all queued files |
| `clear-btn` | Resets entire UI state |
| `progress-wrap` | Progress bar container (hidden by default) |
| `progress-bar` | The `<div>` whose `width` CSS property is animated 0→100% |
| `progress-label` | Text like "Processing 2 of 5…" |
| `download-area` | Download button + hint text (hidden by default) |
| `download-btn` | Triggers download (single PNG or ZIP) |
| `download-hint` | E.g. "3 PNGs ready as ZIP" |

---

## File 2 — `style.css`

### Required styles (implement these — design the rest freely)

```css
/* ── Layout ─────────────────────────────────────── */
.app {
  max-width: 640px;
  margin: 48px auto;
  padding: 0 24px;
  font-family: sans-serif;
}

/* ── Drop zone ──────────────────────────────────── */
.drop-zone {
  border: 2px dashed #ccc;
  border-radius: 12px;
  padding: 48px 32px;
  text-align: center;
  cursor: pointer;
  transition: background 0.2s, border-color 0.2s;
  user-select: none;
}

/* Applied by JS when a file is dragged over */
.drop-zone.dragover {
  background: rgba(0, 160, 120, 0.06);
  border-color: #1D9E75;
}

.browse-link {
  color: #1D9E75;
  cursor: pointer;
  text-decoration: underline;
}

/* ── File list items ────────────────────────────── */
.file-list {
  list-style: none;
  padding: 0;
  margin: 16px 0 0;
}

.file-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 8px;
  background: #f5f5f5;
  margin-bottom: 6px;
  font-size: 14px;
}

.file-item .file-name {
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.file-item .file-size {
  color: #888;
  font-size: 12px;
}

.file-item .status {
  font-size: 12px;
  color: #888;
  min-width: 90px;
  text-align: right;
}

/* Status state classes applied by JS */
.file-item.done   { opacity: 0.6; }
.file-item.error  { border: 1px solid #f87171; background: #fff5f5; }

/* ── Controls ───────────────────────────────────── */
.controls {
  margin-top: 20px;
}

.control-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}

.control-value {
  font-weight: 600;
  color: #1D9E75;
}

input[type="range"] {
  width: 100%;
  accent-color: #1D9E75;
}

.hint {
  font-size: 12px;
  color: #aaa;
  margin-top: 4px;
}

/* ── Action bar ─────────────────────────────────── */
.action-bar {
  display: flex;
  gap: 10px;
  margin-top: 20px;
}

.btn-primary {
  padding: 10px 24px;
  background: #1D9E75;
  color: #fff;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  font-size: 14px;
  font-weight: 600;
}

.btn-primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-ghost {
  padding: 10px 24px;
  background: transparent;
  color: #555;
  border: 1px solid #ccc;
  border-radius: 8px;
  cursor: pointer;
  font-size: 14px;
}

/* ── Progress ───────────────────────────────────── */
.progress-wrap {
  margin-top: 20px;
}

.progress-track {
  height: 4px;
  background: #e5e5e5;
  border-radius: 4px;
  overflow: hidden;
}

.progress-bar {
  height: 100%;
  background: #1D9E75;
  border-radius: 4px;
  width: 0%;
  transition: width 0.25s ease;
}

.progress-label {
  display: block;
  font-size: 12px;
  color: #888;
  margin-top: 6px;
  text-align: center;
}

/* ── Download area ──────────────────────────────── */
.download-area {
  margin-top: 24px;
  display: flex;
  align-items: center;
  gap: 14px;
}

.download-hint {
  font-size: 13px;
  color: #888;
}
```

---

## File 3 — `processor.js`

This file contains **pure functions only** — no DOM, no globals. It is imported by `worker.js`.

### Important: OffscreenCanvas vs regular Canvas

- Inside a **Web Worker**: use `new OffscreenCanvas(w, h)` and `canvas.convertToBlob()`
- On the **main thread**: use `document.createElement('canvas')` and `canvas.toBlob()`

`processor.js` is always run inside a Worker, so use `OffscreenCanvas` throughout.

---

### Full `processor.js`

```js
// processor.js
// Pure image processing functions. No DOM access. Runs inside a Web Worker.

/**
 * STEP 1 — Load an image Blob onto an OffscreenCanvas and return pixel data.
 *
 * @param {Blob} blob - The image file as a Blob
 * @returns {Promise<{canvas, ctx, imageData, width, height}>}
 */
export function loadImageData(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();

    img.onload = () => {
      const canvas = new OffscreenCanvas(img.width, img.height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);

      const imageData = ctx.getImageData(0, 0, img.width, img.height);
      resolve({ canvas, ctx, imageData, width: img.width, height: img.height });
    };

    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(new Error('Image failed to load: ' + e.message));
    };

    img.src = url;
  });
}


/**
 * STEP 2 — Build a candidate mask of all near-grayscale (checkerboard-like) pixels.
 *
 * A checkerboard pixel has nearly equal R, G, B values (it is near-gray) and is bright.
 * The wall or frame background is warm-toned (R >> B), so it is NOT near-gray.
 *
 * Formula:
 *   max(|R-G|, |G-B|, |R-B|) <= tolerance  AND  R > 120
 *
 * @param {ImageData} imageData
 * @param {number} tolerance - Channel difference threshold (recommended: 20–40)
 * @returns {Uint8Array} mask - 1 = candidate pixel, 0 = not
 */
export function buildCandidateMask(imageData, tolerance = 30) {
  const { data, width, height } = imageData;
  const mask = new Uint8Array(width * height);

  for (let i = 0; i < width * height; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];

    const maxDiff = Math.max(
      Math.abs(r - g),
      Math.abs(g - b),
      Math.abs(r - b)
    );

    // Must be near-grayscale AND bright enough (avoids matching dark near-gray shadows)
    if (maxDiff <= tolerance && r > 120) {
      mask[i] = 1;
    }
  }

  return mask;
}


/**
 * STEP 3 — BFS flood fill from the image centre.
 *
 * The entire candidate mask may include irrelevant near-gray areas (frame ornaments,
 * small neutral regions elsewhere). Flood fill isolates only the connected region
 * that contains the image centre — which is almost always inside the transparent area.
 *
 * If the centre pixel is not a candidate (unusual), a spiral search finds the nearest
 * candidate pixel to use as the seed instead.
 *
 * @param {Uint8Array} candidateMask
 * @param {number} width
 * @param {number} height
 * @returns {Uint8Array} result mask - 1 = inside the connected transparent region
 */
export function floodFill(candidateMask, width, height) {
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);
  let startIdx = cy * width + cx;

  // If centre is not a candidate, spiral outward to find a nearby candidate
  if (!candidateMask[startIdx]) {
    startIdx = findNearestCandidate(candidateMask, width, height, cx, cy);
    if (startIdx === -1) {
      // No candidates found at all — return empty mask
      return new Uint8Array(width * height);
    }
  }

  const visited = new Uint8Array(width * height);
  const result  = new Uint8Array(width * height);

  // BFS queue — using a plain array as a queue with a head pointer
  // is much faster than array.shift() for large images
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  queue[tail++] = startIdx;
  visited[startIdx] = 1;

  while (head < tail) {
    const idx = queue[head++];
    result[idx] = 1;

    const x = idx % width;
    const y = Math.floor(idx / width);

    // Check all 4-connected neighbours (up, down, left, right)
    // Bounds-check before accessing to avoid wrapping artifacts
    if (x > 0) {
      const n = idx - 1;
      if (!visited[n] && candidateMask[n]) { visited[n] = 1; queue[tail++] = n; }
    }
    if (x < width - 1) {
      const n = idx + 1;
      if (!visited[n] && candidateMask[n]) { visited[n] = 1; queue[tail++] = n; }
    }
    if (y > 0) {
      const n = idx - width;
      if (!visited[n] && candidateMask[n]) { visited[n] = 1; queue[tail++] = n; }
    }
    if (y < height - 1) {
      const n = idx + width;
      if (!visited[n] && candidateMask[n]) { visited[n] = 1; queue[tail++] = n; }
    }
  }

  return result;
}

/**
 * Spiral search from (cx, cy) outward to find the nearest candidate pixel.
 * Used as fallback when the exact centre is not a candidate.
 *
 * @returns {number} pixel index, or -1 if none found
 */
function findNearestCandidate(mask, width, height, cx, cy) {
  const maxRadius = Math.min(width, height) / 4;
  for (let r = 1; r < maxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        // Only check the perimeter of the current radius square
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const idx = y * width + x;
        if (mask[idx]) return idx;
      }
    }
  }
  return -1;
}


/**
 * STEP 4 — Morphological dilation of the flood-fill mask.
 *
 * JPEG encoding blends pixels along hard edges. A pixel right on the border
 * between checkerboard and frame may have intermediate values that the candidate
 * mask misses. Expanding the mask outward by `radius` pixels catches those
 * blended fringe pixels, giving a clean edge with no leftover colour fringe.
 *
 * Recommended radius: 2–4. Use 2 for clean PNGs, 4 for heavy JPEG compression.
 *
 * @param {Uint8Array} mask
 * @param {number} width
 * @param {number} height
 * @param {number} radius - dilation distance in pixels
 * @returns {Uint8Array} dilated mask
 */
export function dilate(mask, width, height, radius = 3) {
  const output = new Uint8Array(width * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue;

      // Mark a square neighbourhood of size (2*radius+1) around every set pixel
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(height - 1, y + radius);
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);

      for (let ny = y0; ny <= y1; ny++) {
        for (let nx = x0; nx <= x1; nx++) {
          output[ny * width + nx] = 1;
        }
      }
    }
  }

  return output;
}


/**
 * STEP 5 — Apply the mask as transparency and export a PNG Blob.
 *
 * For every pixel where mask[i] === 1, the alpha channel is set to 0 (fully transparent).
 * The result is written back to the canvas and exported as a PNG Blob.
 *
 * PNG is the only common web image format with a true alpha channel.
 * Always output PNG regardless of the input format.
 *
 * @param {OffscreenCanvas} canvas
 * @param {CanvasRenderingContext2D} ctx
 * @param {ImageData} imageData
 * @param {Uint8Array} mask
 * @returns {Promise<Blob>} PNG Blob
 */
export async function applyMaskAndExport(canvas, ctx, imageData, mask) {
  const { data } = imageData;

  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) {
      data[i * 4 + 3] = 0; // alpha = 0 → fully transparent
    }
  }

  ctx.putImageData(imageData, 0, 0);

  // OffscreenCanvas uses convertToBlob (not toBlob)
  return canvas.convertToBlob({ type: 'image/png' });
}
```

---

## File 4 — `worker.js`

The Web Worker entry point. Imports `processor.js`, receives one message per image, runs all five steps in sequence, and posts back progress events plus the final PNG Blob.

```js
// worker.js
import {
  loadImageData,
  buildCandidateMask,
  floodFill,
  dilate,
  applyMaskAndExport
} from './processor.js';

/**
 * Expected incoming message shape:
 * {
 *   id: number,          // file index in the queue (for UI status updates)
 *   blob: Blob,          // the image file
 *   tolerance: number,   // grayscale detection threshold (5–80)
 *   dilateRadius: number // dilation radius in pixels (2–5)
 * }
 *
 * Outgoing messages:
 *   { id, progress: number }          — 0–100 progress update
 *   { id, result: Blob }              — final PNG Blob on success
 *   { id, error: string }             — error message on failure
 */
self.onmessage = async (e) => {
  const { id, blob, tolerance, dilateRadius } = e.data;

  try {
    // Step 1
    self.postMessage({ id, progress: 10 });
    const { canvas, ctx, imageData, width, height } = await loadImageData(blob);

    // Step 2
    self.postMessage({ id, progress: 30 });
    const candidates = buildCandidateMask(imageData, tolerance);

    // Step 3
    self.postMessage({ id, progress: 50 });
    const filled = floodFill(candidates, width, height);

    // Step 4
    self.postMessage({ id, progress: 70 });
    const dilated = dilate(filled, width, height, dilateRadius);

    // Step 5
    self.postMessage({ id, progress: 90 });
    const pngBlob = await applyMaskAndExport(canvas, ctx, imageData, dilated);

    self.postMessage({ id, progress: 100, result: pngBlob });

  } catch (err) {
    self.postMessage({ id, error: err.message || String(err) });
  }
};
```

---

## File 5 — `app.js`

Full UI wiring. Manages file queue, spawns Workers, updates progress, collects results, triggers download.

```js
// app.js
// Runs on main thread. All DOM access is here.

// ── DOM refs ─────────────────────────────────────────────────────────────────
const dropZone     = document.getElementById('drop-zone');
const fileInput    = document.getElementById('file-input');
const fileList     = document.getElementById('file-list');
const controls     = document.getElementById('controls');
const actionBar    = document.getElementById('action-bar');
const processBtn   = document.getElementById('process-btn');
const clearBtn     = document.getElementById('clear-btn');
const toleranceEl  = document.getElementById('tolerance');
const tolValEl     = document.getElementById('tolerance-val');
const progressWrap = document.getElementById('progress-wrap');
const progressBar  = document.getElementById('progress-bar');
const progressLbl  = document.getElementById('progress-label');
const downloadArea = document.getElementById('download-area');
const downloadBtn  = document.getElementById('download-btn');
const downloadHint = document.getElementById('download-hint');

// ── State ─────────────────────────────────────────────────────────────────────
let files   = [];  // Array<File>  — queued image files
let results = [];  // Array<{name: string, blob: Blob}> — processed outputs

// ── Tolerance slider ──────────────────────────────────────────────────────────
toleranceEl.addEventListener('input', () => {
  tolValEl.textContent = toleranceEl.value;
});

// ── Drag and drop ─────────────────────────────────────────────────────────────
dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('dragover');
});

dropZone.addEventListener('dragleave', () => {
  dropZone.classList.remove('dragover');
});

dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  addFiles([...e.dataTransfer.files]);
});

// Click on drop zone opens the file picker
dropZone.addEventListener('click', (e) => {
  // Avoid double-trigger when clicking the browse <label>
  if (e.target.tagName !== 'LABEL') fileInput.click();
});

fileInput.addEventListener('change', () => {
  if (fileInput.files.length) addFiles([...fileInput.files]);
  fileInput.value = ''; // reset so same file can be re-added
});

// ── File queue management ─────────────────────────────────────────────────────

function addFiles(newFiles) {
  const images = newFiles.filter(f => f.type.startsWith('image/'));
  if (!images.length) return;

  files.push(...images);
  renderFileList();

  // Show controls and action bar now that files exist
  controls.hidden  = false;
  actionBar.hidden = false;
  downloadArea.hidden = true;
}

function renderFileList() {
  fileList.innerHTML = '';
  files.forEach((f, i) => {
    const li = document.createElement('li');
    li.className = 'file-item';
    li.dataset.index = i;
    li.innerHTML = `
      <span class="file-name" title="${f.name}">${f.name}</span>
      <span class="file-size">${formatSize(f.size)}</span>
      <span class="status" id="status-${i}">queued</span>
    `;
    fileList.appendChild(li);
  });
}

// ── Processing ────────────────────────────────────────────────────────────────

processBtn.addEventListener('click', async () => {
  if (!files.length) return;

  results = [];
  processBtn.disabled = true;
  progressWrap.hidden = false;
  downloadArea.hidden = true;

  const tolerance    = parseInt(toleranceEl.value, 10);
  // Automatically increase dilation radius for looser tolerance settings
  const dilateRadius = tolerance > 50 ? 5 : tolerance > 35 ? 4 : 3;

  for (let i = 0; i < files.length; i++) {
    setStatus(i, 'processing…');
    setProgress(
      Math.round((i / files.length) * 100),
      `Processing ${i + 1} of ${files.length}…`
    );

    try {
      const pngBlob = await processInWorker(files[i], tolerance, dilateRadius, i);
      const outName = stripExtension(files[i].name) + '_transparent.png';
      results.push({ name: outName, blob: pngBlob });
      setStatus(i, '✓ done', 'done');
    } catch (err) {
      console.error(`Failed: ${files[i].name}`, err);
      setStatus(i, '✗ error', 'error');
    }
  }

  setProgress(100, 'All done!');
  processBtn.disabled = false;
  showDownload();
});

clearBtn.addEventListener('click', () => {
  files   = [];
  results = [];
  fileList.innerHTML  = '';
  controls.hidden     = true;
  actionBar.hidden    = true;
  progressWrap.hidden = true;
  downloadArea.hidden = true;
  setProgress(0, '');
});

// ── Worker bridge ─────────────────────────────────────────────────────────────

/**
 * Spawns a Worker for a single file, forwards progress to the UI,
 * and resolves with the output PNG Blob.
 *
 * A new Worker is created per file and terminated immediately after use.
 * This avoids shared-state bugs and keeps memory usage bounded.
 */
function processInWorker(file, tolerance, dilateRadius, id) {
  return new Promise((resolve, reject) => {
    const worker = new Worker('./worker.js', { type: 'module' });

    worker.postMessage({ id, blob: file, tolerance, dilateRadius });

    worker.onmessage = (e) => {
      const { progress, result, error } = e.data;

      if (typeof progress === 'number') {
        // Optional: update a per-file progress indicator here
        // e.g. setFileProgress(id, progress);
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
      reject(new Error(e.message || 'Worker error'));
    };
  });
}

// ── Download ──────────────────────────────────────────────────────────────────

downloadBtn.addEventListener('click', async () => {
  if (!results.length) return;

  if (results.length === 1) {
    // Single file: direct PNG download
    triggerDownload(results[0].blob, results[0].name);
  } else {
    // Multiple files: bundle into a ZIP
    downloadBtn.disabled = true;
    downloadBtn.textContent = 'Preparing ZIP…';

    const zip = new JSZip(); // JSZip loaded from CDN as a global
    results.forEach(r => zip.file(r.name, r.blob));

    // Use STORE (no compression) because PNGs are already compressed internally.
    // DEFLATE on top of PNG data wastes CPU and rarely reduces size.
    const zipBlob = await zip.generateAsync({
      type: 'blob',
      compression: 'STORE'
    });

    triggerDownload(zipBlob, 'transparent_images.zip');
    downloadBtn.disabled = false;
    downloadBtn.textContent = 'Download result';
  }
});

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoke after a short delay to ensure the download starts
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function setStatus(index, text, stateClass = '') {
  const li = document.querySelector(`.file-item[data-index="${index}"]`);
  const el = document.getElementById(`status-${index}`);
  if (el) el.textContent = text;
  if (li && stateClass) li.classList.add(stateClass);
}

function setProgress(pct, label) {
  progressBar.style.width = pct + '%';
  if (label) progressLbl.textContent = label;
}

function showDownload() {
  const successful = results.length;
  const failed     = files.length - successful;

  downloadArea.hidden = false;
  downloadBtn.textContent = successful === 1
    ? 'Download PNG'
    : `Download ZIP (${successful} files)`;

  downloadHint.textContent = failed > 0
    ? `${successful} succeeded, ${failed} failed`
    : successful === 1
      ? 'Your transparent PNG is ready'
      : `${successful} PNGs ready as a ZIP archive`;
}

function formatSize(bytes) {
  if (bytes < 1024)       return bytes + ' B';
  if (bytes < 1048576)    return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1048576).toFixed(1) + ' MB';
}

function stripExtension(filename) {
  return filename.replace(/\.[^/.]+$/, '');
}
```

---

## Algorithm Deep Dive

### Why the checkerboard is detectable

A checkerboard transparency indicator uses two colours:
- White: approximately `(255, 255, 255)`
- Light grey: approximately `(192, 192, 192)`

Both are **achromatic** — their R, G, and B channels are equal. The rest of the image (a warm wall, a dark frame, a coloured vase) has a colour cast where channels differ noticeably. This channel-equality property is what makes the checkerboard detectable without any hardcoded colour values.

JPEG compression adds noise: a pixel that was `(192, 192, 192)` may become `(194, 189, 191)` after encoding. The tolerance parameter accounts for this — it defines the maximum allowed channel spread before a pixel is rejected as non-grayscale.

### Why flood fill instead of a global threshold

A global threshold (mark all near-gray pixels transparent) would also catch:
- Gray parts of a picture frame's decorative border
- Near-neutral sky in a background image
- Any other coincidentally gray area in the image

Flood fill from the centre restricts the result to only the **connected** near-gray region that contains the centre of the image. As long as the transparent area is roughly centred (true for 99% of framing images), this is reliable.

### Why dilation is necessary

After JPEG encoding, the 1–3 pixels along the hard edge between checkerboard and frame become a blend of both colours. These blended pixels have a colour cast — they are neither purely gray nor purely warm-brown. The candidate mask misses them, leaving a 1–3 pixel fringe of semi-gray colour around the hole. Dilation expands the flood-fill mask outward by 2–4 pixels, swallowing that fringe and producing a clean edge.

### Tolerance vs dilation radius guide

| Image type | Tolerance | Dilation radius |
|---|---|---|
| Clean original PNG | 15–20 | 2 |
| Lightly compressed JPEG | 25–35 | 3 |
| Heavily compressed JPEG | 40–55 | 4–5 |
| Very aggressive JPEG or downscaled | 60–75 | 5 |

---

## Edge Cases to Handle

### Centre pixel is not inside the transparent area

Cause: transparent area is not centred (e.g. a portrait-mode image with the frame pushed to one side).

Solution: implement `findNearestCandidate()` — a spiral search outward from centre that finds the nearest candidate pixel to use as the flood-fill seed. Already included in `processor.js`.

### Multiple disconnected transparent areas

Cause: image has two separate holes (e.g. a diptych frame with two openings).

Solution: run two flood fills from two seed points. After the first fill, scan the candidate mask for remaining unfilled candidates and run BFS again from the largest remaining cluster. Union both result masks before applying.

### Transparent area touching image edge

Cause: the frame extends to the image boundary — the flood fill would spill out of bounds.

Solution: the bounds checks in the BFS (`x > 0`, `x < width - 1`, etc.) prevent out-of-bounds access. The fill naturally stops at the edge without wrapping.

### Input is a PNG with real transparency already

No problem — `ctx.drawImage` renders the image normally onto an opaque canvas, so existing transparency is composited against white and the pixels become white/light gray. The algorithm detects those and makes them transparent again.

### Very large images (5000×5000 +)

The dilation step is O(W × H × radius²). On a 5000×4000 image with radius 4, that is ~320 million iterations. This takes a few seconds but runs in a Worker so the UI stays responsive.

For performance-critical use cases, replace the naive dilation with two separable passes (one horizontal, one vertical):

```js
// Separable dilation — O(W × H × radius) instead of O(W × H × radius²)
export function dilate(mask, width, height, radius = 3) {
  // Pass 1: horizontal
  const temp = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue;
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);
      for (let nx = x0; nx <= x1; nx++) temp[y * width + nx] = 1;
    }
  }
  // Pass 2: vertical
  const output = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!temp[y * width + x]) continue;
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(height - 1, y + radius);
      for (let ny = y0; ny <= y1; ny++) output[ny * width + x] = 1;
    }
  }
  return output;
}
```

---

## Running Locally

Web Workers and ES modules require files to be served over HTTP — they do not work when opened as `file://` paths.

**Option 1 — Python (no install)**
```bash
cd project/
python3 -m http.server 8080
# Open http://localhost:8080
```

**Option 2 — Node.js (if installed)**
```bash
npx serve .
```

**Option 3 — VS Code Live Server extension**

Right-click `index.html` → "Open with Live Server"

---

## Checklist Before Shipping

- [ ] `index.html` loads JSZip from CDN before `app.js`
- [ ] `app.js` uses `type="module"` on its `<script>` tag
- [ ] `worker.js` imports from `./processor.js` with a relative path
- [ ] `OffscreenCanvas` is used in `processor.js` (not `document.createElement`)
- [ ] `canvas.convertToBlob()` is used in the Worker (not `canvas.toBlob()`)
- [ ] BFS queue uses a typed array with a `head` pointer (not `Array.shift()`)
- [ ] Dilation radius scales with tolerance in `app.js`
- [ ] ZIP uses `compression: 'STORE'` (not `'DEFLATE'`)
- [ ] Download `<a>` is appended to body, clicked, then immediately removed
- [ ] `URL.revokeObjectURL` is called after download (with a timeout)
- [ ] Files are served over HTTP, not opened as `file://`
