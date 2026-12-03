import {
  Point2D,
  QuadCorners,
  RotationDegrees,
  ScanAdjustments,
  ScanFilterId,
} from '../types/scanner';

/**
 * Load an image Blob or File into an HTMLImageElement.
 */
export function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/**
 * Convert HTMLCanvasElement to Blob cleanly.
 */
export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType = 'image/jpeg',
  quality = 0.94
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to encode canvas to Blob'));
        }
      },
      mimeType,
      quality
    );
  });
}

/**
 * Default safe fallback corners (slight inset).
 */
export function getDefaultQuad(inset = 0.04): QuadCorners {
  return [
    { x: inset, y: inset },
    { x: 1 - inset, y: inset },
    { x: 1 - inset, y: 1 - inset },
    { x: inset, y: 1 - inset },
  ];
}

/**
 * Order any 4 points clockwise starting from Top-Left: [TL, TR, BR, BL].
 */
export function orderQuadCorners(pts: Point2D[]): QuadCorners {
  if (pts.length !== 4) return getDefaultQuad();

  const cx = pts.reduce((s, p) => s + p.x, 0) / 4;
  const cy = pts.reduce((s, p) => s + p.y, 0) / 4;

  // Sort clockwise by angle around centroid
  const sorted = [...pts].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)
  );

  // Find index with smallest (x + y) => Top-Left
  let tlIdx = 0;
  let minSum = Infinity;
  for (let i = 0; i < 4; i++) {
    const s = sorted[i].x + sorted[i].y;
    if (s < minSum) {
      minSum = s;
      tlIdx = i;
    }
  }

  return [
    sorted[tlIdx],
    sorted[(tlIdx + 1) % 4],
    sorted[(tlIdx + 2) % 4],
    sorted[(tlIdx + 3) % 4],
  ];
}

/**
 * Compute polygon area via shoelace formula.
 */
function polygonArea(pts: Point2D[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    area += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
  }
  return Math.abs(area) * 0.5;
}

/**
 * Andrew's monotone chain convex hull in 2D.
 */
function convexHull(points: Point2D[]): Point2D[] {
  if (points.length <= 3) return points;
  const sorted = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));

  const cross = (o: Point2D, a: Point2D, b: Point2D) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Point2D[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Point2D[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/**
 * Decimate a convex polygon down to 4 vertices by iteratively removing
 * the vertex whose removal minimizes area loss.
 */
function simplifyHullToQuad(hull: Point2D[]): Point2D[] {
  const pts = [...hull];
  while (pts.length > 4) {
    let minArea = Infinity;
    let removeIdx = 0;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const curr = pts[i];
      const next = pts[(i + 1) % n];
      const triArea =
        Math.abs(
          prev.x * (curr.y - next.y) +
            curr.x * (next.y - prev.y) +
            next.x * (prev.y - curr.y)
        ) * 0.5;
      if (triArea < minArea) {
        minArea = triArea;
        removeIdx = i;
      }
    }
    pts.splice(removeIdx, 1);
  }
  return pts;
}

/**
 * Automatic document quadrilateral detection.
 * Combines bright/low-saturation paper scoring, Otsu thresholding,
 * largest connected component filtering, and rotation-invariant convex hull decimation.
 */
export function detectDocumentQuad(img: HTMLImageElement): QuadCorners {
  const maxDim = 280;
  const scale = Math.min(maxDim / img.naturalWidth, maxDim / img.naturalHeight, 1);
  const w = Math.max(32, Math.round(img.naturalWidth * scale));
  const h = Math.max(32, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return getDefaultQuad();

  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const total = w * h;

  // Compute paper-likelihood score (bright + low chroma) and Sobel edge awareness
  const score = new Uint8Array(total);
  const hist = new Int32Array(256);

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const chroma = maxC - minC;
    const val = Math.max(0, Math.min(255, Math.round(lum * 0.85 + (255 - chroma) * 0.15)));
    score[i] = val;
    hist[val]++;
  }

  // Otsu threshold to separate foreground document paper from background desk
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0;
  let wB = 0;
  let maxVar = 0;
  let threshold = 140;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      threshold = t;
    }
  }

  // Create binary mask & find largest connected bright region via BFS
  const mask = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    mask[i] = score[i] >= threshold ? 1 : 0;
  }

  const visited = new Uint8Array(total);
  let bestPixels: number[] = [];
  const queue = new Int32Array(total);

  for (let i = 0; i < total; i++) {
    if (mask[i] === 1 && visited[i] === 0) {
      let head = 0;
      let tail = 0;
      queue[tail++] = i;
      visited[i] = 1;
      const comp: number[] = [];

      while (head < tail) {
        const curr = queue[head++];
        comp.push(curr);
        const x = curr % w;
        const y = (curr / w) | 0;

        if (x > 0) {
          const n = curr - 1;
          if (mask[n] === 1 && visited[n] === 0) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
        if (x < w - 1) {
          const n = curr + 1;
          if (mask[n] === 1 && visited[n] === 0) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
        if (y > 0) {
          const n = curr - w;
          if (mask[n] === 1 && visited[n] === 0) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
        if (y < h - 1) {
          const n = curr + w;
          if (mask[n] === 1 && visited[n] === 0) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
      }

      if (comp.length > bestPixels.length) {
        bestPixels = comp;
      }
    }
  }

  const coverage = bestPixels.length / total;
  if (coverage < 0.12 || coverage > 0.94) {
    return getDefaultQuad(0.03);
  }

  // Extract boundary pixels of the largest component
  const inBest = new Uint8Array(total);
  for (const idx of bestPixels) inBest[idx] = 1;

  const boundary: Point2D[] = [];
  for (const idx of bestPixels) {
    const x = idx % w;
    const y = (idx / w) | 0;
    const isEdge =
      x === 0 ||
      x === w - 1 ||
      y === 0 ||
      y === h - 1 ||
      inBest[idx - 1] === 0 ||
      inBest[idx + 1] === 0 ||
      inBest[idx - w] === 0 ||
      inBest[idx + w] === 0;
    if (isEdge) {
      boundary.push({ x: x / (w - 1), y: y / (h - 1) });
    }
  }

  if (boundary.length < 16) {
    return getDefaultQuad(0.03);
  }

  const hull = convexHull(boundary);
  if (hull.length < 4) {
    return getDefaultQuad(0.03);
  }

  const quad = simplifyHullToQuad(hull);
  const area = polygonArea(quad);

  if (area < 0.12 || area > 0.95) {
    return getDefaultQuad(0.03);
  }

  return orderQuadCorners(
    quad.map((p) => ({
      x: Math.max(0.005, Math.min(0.995, p.x)),
      y: Math.max(0.005, Math.min(0.995, p.y)),
    }))
  );
}

/**
 * Solve 8x8 linear system Ax = b via Gaussian elimination with partial pivoting.
 */
function solveLinear8(A: number[][], b: number[]): number[] {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = row;
      }
    }

    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col] || 1e-10;
    for (let j = col; j <= n; j++) {
      M[col][j] /= pivot;
    }

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Compute 3x3 inverse perspective homography mapping destination (u, v) -> source (x, y).
 */
function computeHomography(
  dstW: number,
  dstH: number,
  srcPts: [
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
  ]
): number[] {
  const dstPts = [
    { x: 0, y: 0 },
    { x: dstW - 1, y: 0 },
    { x: dstW - 1, y: dstH - 1 },
    { x: 0, y: dstH - 1 },
  ];

  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const u = dstPts[i].x;
    const v = dstPts[i].y;
    const x = srcPts[i].x;
    const y = srcPts[i].y;

    A.push([u, v, 1, 0, 0, 0, -x * u, -x * v]);
    b.push(x);

    A.push([0, 0, 0, u, v, 1, -y * u, -y * v]);
    b.push(y);
  }

  const h = solveLinear8(A, b);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

/**
 * Calculate natural output dimensions from the quadrilateral side lengths.
 */
export function computeWarpedDimensions(
  srcW: number,
  srcH: number,
  corners: QuadCorners,
  maxOutputDim = 3200
): { width: number; height: number } {
  const p = corners.map((c) => ({ x: c.x * srcW, y: c.y * srcH }));
  const topW = Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y);
  const botW = Math.hypot(p[2].x - p[3].x, p[2].y - p[3].y);
  const leftH = Math.hypot(p[3].x - p[0].x, p[3].y - p[0].y);
  const rightH = Math.hypot(p[2].x - p[1].x, p[2].y - p[1].y);

  let width = Math.max(120, Math.round(Math.max(topW, botW)));
  let height = Math.max(120, Math.round(Math.max(leftH, rightH)));

  const longest = Math.max(width, height);
  if (longest > maxOutputDim) {
    const scale = maxOutputDim / longest;
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }

  return { width, height };
}

/**
 * Perform full-resolution perspective rectification with bilinear interpolation
 * and optional 90-degree rotation.
 */
export function warpDocumentPerspective(
  img: HTMLImageElement,
  corners: QuadCorners,
  rotation: RotationDegrees = 0,
  maxOutputDim = 3200
): HTMLCanvasElement {
  const srcW = img.naturalWidth;
  const srcH = img.naturalHeight;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) throw new Error('Unable to create source canvas context');

  srcCtx.drawImage(img, 0, 0, srcW, srcH);
  const srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;

  const { width: dstW, height: dstH } = computeWarpedDimensions(
    srcW,
    srcH,
    corners,
    maxOutputDim
  );

  const srcPts: [
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
  ] = [
    { x: corners[0].x * (srcW - 1), y: corners[0].y * (srcH - 1) },
    { x: corners[1].x * (srcW - 1), y: corners[1].y * (srcH - 1) },
    { x: corners[2].x * (srcW - 1), y: corners[2].y * (srcH - 1) },
    { x: corners[3].x * (srcW - 1), y: corners[3].y * (srcH - 1) },
  ];

  const H = computeHomography(dstW, dstH, srcPts);
  const h0 = H[0],
    h1 = H[1],
    h2 = H[2],
    h3 = H[3],
    h4 = H[4],
    h5 = H[5],
    h6 = H[6],
    h7 = H[7];

  const outCanvas = document.createElement('canvas');
  outCanvas.width = dstW;
  outCanvas.height = dstH;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!outCtx) throw new Error('Unable to create output canvas context');

  const outImg = outCtx.createImageData(dstW, dstH);
  const dstData = outImg.data;
  const maxX = srcW - 1;
  const maxY = srcH - 1;

  for (let v = 0; v < dstH; v++) {
    const v1 = h1 * v + h2;
    const v4 = h4 * v + h5;
    const v7 = h7 * v + 1;
    let dstIdx = v * dstW * 4;

    for (let u = 0; u < dstW; u++) {
      const denom = h6 * u + v7;
      const sx = (h0 * u + v1) / denom;
      const sy = (h3 * u + v4) / denom;

      const cx = sx < 0 ? 0 : sx > maxX ? maxX : sx;
      const cy = sy < 0 ? 0 : sy > maxY ? maxY : sy;

      const x0 = cx | 0;
      const y0 = cy | 0;
      const x1 = x0 < maxX ? x0 + 1 : maxX;
      const y1 = y0 < maxY ? y0 + 1 : maxY;

      const fx = cx - x0;
      const fy = cy - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = (y0 * srcW + x1) * 4;
      const i01 = (y1 * srcW + x0) * 4;
      const i11 = (y1 * srcW + x1) * 4;

      dstData[dstIdx] =
        srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      dstData[dstIdx + 1] =
        srcData[i00 + 1] * w00 +
        srcData[i10 + 1] * w10 +
        srcData[i01 + 1] * w01 +
        srcData[i11 + 1] * w11;
      dstData[dstIdx + 2] =
        srcData[i00 + 2] * w00 +
        srcData[i10 + 2] * w10 +
        srcData[i01 + 2] * w01 +
        srcData[i11 + 2] * w11;
      dstData[dstIdx + 3] = 255;

      dstIdx += 4;
    }
  }

  outCtx.putImageData(outImg, 0, 0);

  if (rotation === 0) return outCanvas;

  const rotCanvas = document.createElement('canvas');
  const swap = rotation === 90 || rotation === 270;
  rotCanvas.width = swap ? dstH : dstW;
  rotCanvas.height = swap ? dstW : dstH;
  const rotCtx = rotCanvas.getContext('2d');
  if (!rotCtx) return outCanvas;

  rotCtx.save();
  rotCtx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
  rotCtx.rotate((rotation * Math.PI) / 180);
  rotCtx.drawImage(outCanvas, -dstW / 2, -dstH / 2);
  rotCtx.restore();

  return rotCanvas;
}

/**
 * Estimate smooth paper background illumination map (local dilation + blur)
 * at downsampled resolution for fast uneven-shadow removal.
 */
function buildIlluminationMap(
  srcData: Uint8ClampedArray,
  w: number,
  h: number
): { bgR: Float32Array; bgG: Float32Array; bgB: Float32Array; mw: number; mh: number } {
  const scale = Math.min(120 / Math.max(w, h), 1);
  const mw = Math.max(16, Math.round(w * scale));
  const mh = Math.max(16, Math.round(h * scale));
  const mTotal = mw * mh;

  const dsR = new Float32Array(mTotal);
  const dsG = new Float32Array(mTotal);
  const dsB = new Float32Array(mTotal);

  for (let my = 0; my < mh; my++) {
    const sy = Math.min(h - 1, Math.round((my / (mh - 1)) * (h - 1)));
    for (let mx = 0; mx < mw; mx++) {
      const sx = Math.min(w - 1, Math.round((mx / (mw - 1)) * (w - 1)));
      const si = (sy * w + sx) * 4;
      const mi = my * mw + mx;
      dsR[mi] = srcData[si];
      dsG[mi] = srcData[si + 1];
      dsB[mi] = srcData[si + 2];
    }
  }

  // 7x7 morphological dilation (captures local paper white level ignoring dark text)
  const rad = 4;
  const dilR = new Float32Array(mTotal);
  const dilG = new Float32Array(mTotal);
  const dilB = new Float32Array(mTotal);

  for (let y = 0; y < mh; y++) {
    const y0 = Math.max(0, y - rad);
    const y1 = Math.min(mh - 1, y + rad);
    for (let x = 0; x < mw; x++) {
      const x0 = Math.max(0, x - rad);
      const x1 = Math.min(mw - 1, x + rad);
      let maxR = 0;
      let maxG = 0;
      let maxB = 0;
      for (let yy = y0; yy <= y1; yy++) {
        for (let xx = x0; xx <= x1; xx++) {
          const ii = yy * mw + xx;
          if (dsR[ii] > maxR) maxR = dsR[ii];
          if (dsG[ii] > maxG) maxG = dsG[ii];
          if (dsB[ii] > maxB) maxB = dsB[ii];
        }
      }
      const mi = y * mw + x;
      dilR[mi] = maxR;
      dilG[mi] = maxG;
      dilB[mi] = maxB;
    }
  }

  // Smooth box blur over dilated background
  const bgR = new Float32Array(mTotal);
  const bgG = new Float32Array(mTotal);
  const bgB = new Float32Array(mTotal);
  const bRad = 3;

  for (let y = 0; y < mh; y++) {
    const y0 = Math.max(0, y - bRad);
    const y1 = Math.min(mh - 1, y + bRad);
    for (let x = 0; x < mw; x++) {
      const x0 = Math.max(0, x - bRad);
      const x1 = Math.min(mw - 1, x + bRad);
      let sumR = 0,
        sumG = 0,
        sumB = 0,
        cnt = 0;
      for (let yy = y0; yy <= y1; yy++) {
        for (let xx = x0; xx <= x1; xx++) {
          const ii = yy * mw + xx;
          sumR += dilR[ii];
          sumG += dilG[ii];
          sumB += dilB[ii];
          cnt++;
        }
      }
      const mi = y * mw + x;
      bgR[mi] = Math.max(45, sumR / cnt);
      bgG[mi] = Math.max(45, sumG / cnt);
      bgB[mi] = Math.max(45, sumB / cnt);
    }
  }

  return { bgR, bgG, bgB, mw, mh };
}

/**
 * Sample bilinear from illumination map.
 */
function sampleMap(map: Float32Array, mw: number, mh: number, nx: number, ny: number): number {
  const gx = nx * (mw - 1);
  const gy = ny * (mh - 1);
  const x0 = gx | 0;
  const y0 = gy | 0;
  const x1 = x0 < mw - 1 ? x0 + 1 : x0;
  const y1 = y0 < mh - 1 ? y0 + 1 : y0;
  const fx = gx - x0;
  const fy = gy - y0;

  return (
    map[y0 * mw + x0] * (1 - fx) * (1 - fy) +
    map[y0 * mw + x1] * fx * (1 - fy) +
    map[y1 * mw + x0] * (1 - fx) * fy +
    map[y1 * mw + x1] * fx * fy
  );
}

/**
 * Apply ClearScanner-grade enhancement filter + brightness/contrast/sharpness.
 * Mutates/returns a new canvas so the caller keeps clean separation.
 */
export function applyScanFilter(
  warpedCanvas: HTMLCanvasElement,
  filter: ScanFilterId,
  adjustments: ScanAdjustments
): HTMLCanvasElement {
  const w = warpedCanvas.width;
  const h = warpedCanvas.height;
  const total = w * h;

  const srcCtx = warpedCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) return warpedCanvas;
  const srcImg = srcCtx.getImageData(0, 0, w, h);
  const src = srcImg.data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!outCtx) return warpedCanvas;

  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const brightOffset = adjustments.brightness * 1.4;
  const contrastFactor = Math.pow((100 + adjustments.contrast) / 100, 1.35);

  if (filter === 'original') {
    for (let i = 0; i < total * 4; i += 4) {
      dst[i] = clamp255((src[i] - 128) * contrastFactor + 128 + brightOffset);
      dst[i + 1] = clamp255((src[i + 1] - 128) * contrastFactor + 128 + brightOffset);
      dst[i + 2] = clamp255((src[i + 2] - 128) * contrastFactor + 128 + brightOffset);
      dst[i + 3] = 255;
    }
  } else if (filter === 'photo') {
    // Vivid document photo mode: gentle highlight lift + crisp contrast + subtle saturation boost
    for (let i = 0; i < total * 4; i += 4) {
      let r = src[i];
      let g = src[i + 1];
      let b = src[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      r = lum + (r - lum) * 1.15;
      g = lum + (g - lum) * 1.15;
      b = lum + (b - lum) * 1.15;

      dst[i] = clamp255((r - 128) * (contrastFactor * 1.08) + 128 + brightOffset + 6);
      dst[i + 1] = clamp255((g - 128) * (contrastFactor * 1.08) + 128 + brightOffset + 6);
      dst[i + 2] = clamp255((b - 128) * (contrastFactor * 1.08) + 128 + brightOffset + 6);
      dst[i + 3] = 255;
    }
  } else if (filter === 'magic' || filter === 'grayscale') {
    const { bgR, bgG, bgB, mw, mh } = buildIlluminationMap(src, w, h);
    const isGray = filter === 'grayscale';

    for (let y = 0; y < h; y++) {
      const ny = h > 1 ? y / (h - 1) : 0;
      for (let x = 0; x < w; x++) {
        const nx = w > 1 ? x / (w - 1) : 0;
        const i = (y * w + x) * 4;

        const lr = sampleMap(bgR, mw, mh, nx, ny);
        const lg = sampleMap(bgG, mw, mh, nx, ny);
        const lb = sampleMap(bgB, mw, mh, nx, ny);

        // Shadow division normalization -> snow white paper
        let nr = (src[i] / lr) * 255;
        let ng = (src[i + 1] / lg) * 255;
        let nb = (src[i + 2] / lb) * 255;

        // Clean paper threshold push (values near white snap cleanly to white, dark ink deepens)
        if (isGray) {
          let lum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
          // Stretch levels [35..238] -> [0..255]
          lum = ((lum - 35) / (238 - 35)) * 255;
          lum = (lum - 128) * contrastFactor + 128 + brightOffset;
          const v = clamp255(lum);
          dst[i] = v;
          dst[i + 1] = v;
          dst[i + 2] = v;
        } else {
          // Magic Color: stretch levels while preserving color ratios
          nr = ((nr - 24) / (236 - 24)) * 255;
          ng = ((ng - 24) / (236 - 24)) * 255;
          nb = ((nb - 24) / (236 - 24)) * 255;

          const lum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
          // Mild color vibrancy boost on ink/stamps
          const sat = lum > 220 ? 1.0 : 1.22;
          nr = lum + (nr - lum) * sat;
          ng = lum + (ng - lum) * sat;
          nb = lum + (nb - lum) * sat;

          dst[i] = clamp255((nr - 128) * (contrastFactor * 1.06) + 128 + brightOffset);
          dst[i + 1] = clamp255((ng - 128) * (contrastFactor * 1.06) + 128 + brightOffset);
          dst[i + 2] = clamp255((nb - 128) * (contrastFactor * 1.06) + 128 + brightOffset);
        }
        dst[i + 3] = 255;
      }
    }
  } else if (filter === 'bw') {
    // Bradley-Roth integral-image adaptive thresholding for crisp laser-like B&W
    const gray = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      const si = i * 4;
      gray[i] = 0.299 * src[si] + 0.587 * src[si + 1] + 0.114 * src[si + 2];
    }

    const integral = new Float64Array(total);
    for (let y = 0; y < h; y++) {
      let rowSum = 0;
      const rowOffset = y * w;
      for (let x = 0; x < w; x++) {
        rowSum += gray[rowOffset + x];
        integral[rowOffset + x] = (y > 0 ? integral[(y - 1) * w + x] : 0) + rowSum;
      }
    }

    const s = Math.max(12, Math.round(Math.min(w, h) / 18));
    const halfS = (s / 2) | 0;
    // User brightness/contrast shifts the adaptive threshold sensitivity smoothly
    const tBias = 0.12 - adjustments.brightness * 0.0014 + adjustments.contrast * 0.0008;

    for (let y = 0; y < h; y++) {
      const y1 = Math.max(0, y - halfS);
      const y2 = Math.min(h - 1, y + halfS);
      for (let x = 0; x < w; x++) {
        const x1 = Math.max(0, x - halfS);
        const x2 = Math.min(w - 1, x + halfS);
        const count = (x2 - x1 + 1) * (y2 - y1 + 1);

        const a = y1 > 0 && x1 > 0 ? integral[(y1 - 1) * w + (x1 - 1)] : 0;
        const b = y1 > 0 ? integral[(y1 - 1) * w + x2] : 0;
        const c = x1 > 0 ? integral[y2 * w + (x1 - 1)] : 0;
        const d = integral[y2 * w + x2];
        const mean = (d - b - c + a) / count;

        const gVal = gray[y * w + x];
        const ratio = gVal / Math.max(1, mean);
        // Smooth anti-aliased edge transition around threshold for razor-sharp readable glyphs
        const thresh = 1 - tBias;
        let outVal = 255;
        if (ratio < thresh - 0.04) {
          outVal = 12;
        } else if (ratio < thresh + 0.02) {
          const frac = (ratio - (thresh - 0.04)) / 0.06;
          outVal = Math.round(12 + frac * (255 - 12));
        }

        const di = (y * w + x) * 4;
        dst[di] = outVal;
        dst[di + 1] = outVal;
        dst[di + 2] = outVal;
        dst[di + 3] = 255;
      }
    }
  }

  // Optional Unsharp Mask sharpening (for non-bw modes or when sharpness > 0)
  if (adjustments.sharpness > 0 && filter !== 'bw') {
    const amount = (adjustments.sharpness / 100) * 0.85;
    const copy = new Uint8ClampedArray(dst);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = (y * w + x) * 4;
        const top = ((y - 1) * w + x) * 4;
        const bot = ((y + 1) * w + x) * 4;
        const lft = (y * w + (x - 1)) * 4;
        const rgt = (y * w + (x + 1)) * 4;

        for (let c = 0; c < 3; c++) {
          const blur =
            (copy[top + c] + copy[bot + c] + copy[lft + c] + copy[rgt + c] + copy[idx + c]) *
            0.2;
          dst[idx + c] = clamp255(copy[idx + c] + (copy[idx + c] - blur) * amount);
        }
      }
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

/**
 * Create a fast preview thumbnail canvas from a processed canvas.
 */
export async function createThumbnailBlob(
  canvas: HTMLCanvasElement,
  maxThumbDim = 480
): Promise<Blob> {
  const scale = Math.min(maxThumbDim / canvas.width, maxThumbDim / canvas.height, 1);
  const tw = Math.max(40, Math.round(canvas.width * scale));
  const th = Math.max(40, Math.round(canvas.height * scale));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = tw;
  thumbCanvas.height = th;
  const ctx = thumbCanvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, tw, th);
  }
  return canvasToBlob(thumbCanvas, 'image/jpeg', 0.84);
}

/**
 * Full pipeline: load source blob -> warp perspective -> apply filter -> produce blobs & metadata.
 */
export async function processPagePipeline(params: {
  originalBlob: Blob;
  corners: QuadCorners;
  filter: ScanFilterId;
  adjustments: ScanAdjustments;
  rotation: RotationDegrees;
  maxOutputDim?: number;
}): Promise<{
  processedBlob: Blob;
  thumbnailBlob: Blob;
  originalWidth: number;
  originalHeight: number;
  outputWidth: number;
  outputHeight: number;
}> {
  const img = await loadImageFromBlob(params.originalBlob);
  const warped = warpDocumentPerspective(
    img,
    params.corners,
    params.rotation,
    params.maxOutputDim ?? 3200
  );
  const filtered = applyScanFilter(warped, params.filter, params.adjustments);
  const processedBlob = await canvasToBlob(filtered, 'image/jpeg', 0.95);
  const thumbnailBlob = await createThumbnailBlob(filtered, 520);

  return {
    processedBlob,
    thumbnailBlob,
    originalWidth: img.naturalWidth,
    originalHeight: img.naturalHeight,
    outputWidth: filtered.width,
    outputHeight: filtered.height,
  };
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}
