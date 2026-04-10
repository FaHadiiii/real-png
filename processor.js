/**
 * processor.js
 * Pure image processing functions. No DOM access. Runs inside a Web Worker.
 */

export async function loadImageData(blob) {
  try {
    const imgBitmap = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(imgBitmap.width, imgBitmap.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(imgBitmap, 0, 0);

    const imageData = ctx.getImageData(0, 0, imgBitmap.width, imgBitmap.height);
    return { canvas, ctx, imageData, width: imgBitmap.width, height: imgBitmap.height };
  } catch (err) {
    throw new Error('Image failed to load: ' + err.message);
  }
}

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

    if (maxDiff <= tolerance && r > 120) {
      mask[i] = 1;
    }
  }

  return mask;
}

export function floodFill(candidateMask, width, height) {
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);
  let startIdx = cy * width + cx;

  if (!candidateMask[startIdx]) {
    startIdx = findNearestCandidate(candidateMask, width, height, cx, cy);
    if (startIdx === -1) {
      return new Uint8Array(width * height);
    }
  }

  const visited = new Uint8Array(width * height);
  const result  = new Uint8Array(width * height);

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

function findNearestCandidate(mask, width, height, cx, cy) {
  const maxRadius = Math.min(width, height) / 4;
  for (let r = 1; r < maxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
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

// Separable dilation — O(W × H × radius)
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

export async function applyMaskAndExport(canvas, ctx, imageData, mask, shouldCrop = false) {
  const { data } = imageData;

  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) {
      data[i * 4 + 3] = 0; // alpha = 0 → fully transparent
    }
  }

  ctx.putImageData(imageData, 0, 0);

  if (shouldCrop) {
    return cropToContent(canvas, imageData);
  }

  return canvas.convertToBlob({ type: 'image/png' });
}

async function cropToContent(canvas, imageData) {
  const { data, width, height } = imageData;
  let minX = width,
    minY = height,
    maxX = 0,
    maxY = 0;
  let found = false;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }

  // If entirely transparent, just return original canvas as blob
  if (!found) return canvas.convertToBlob({ type: 'image/png' });

  const cropWidth = maxX - minX + 1;
  const cropHeight = maxY - minY + 1;

  const croppedCanvas = new OffscreenCanvas(cropWidth, cropHeight);
  const croppedCtx = croppedCanvas.getContext('2d');

  // Draw the original canvas onto the smaller cropped one
  croppedCtx.drawImage(
    canvas,
    minX,
    minY,
    cropWidth,
    cropHeight,
    0,
    0,
    cropWidth,
    cropHeight,
  );

  return croppedCanvas.convertToBlob({ type: 'image/png' });
}
