// worker.js
import {
  loadImageData,
  buildCandidateMask,
  floodFill,
  dilate,
  applyMaskAndExport
} from './processor.js';

self.onmessage = async (e) => {
  const { id, blob, tolerance, dilateRadius } = e.data;

  try {
    self.postMessage({ id, progress: 10 });
    const { canvas, ctx, imageData, width, height } = await loadImageData(blob);

    self.postMessage({ id, progress: 30 });
    const candidates = buildCandidateMask(imageData, tolerance);

    self.postMessage({ id, progress: 50 });
    const filled = floodFill(candidates, width, height);

    self.postMessage({ id, progress: 70 });
    const dilated = dilate(filled, width, height, dilateRadius);

    self.postMessage({ id, progress: 90 });
    const pngBlob = await applyMaskAndExport(
      canvas,
      ctx,
      imageData,
      dilated,
      e.data.shouldCrop
    );


    self.postMessage({ id, progress: 100, result: pngBlob });

  } catch (err) {
    self.postMessage({ id, error: err.message || String(err) });
  }
};
