import { jsPDF } from 'jspdf';
import { PdfExportOptions, ScannedPage } from '../types/scanner';
import { loadImageFromBlob } from './scannerEngine';

const PAGE_DIMENSIONS_MM: Record<'a4' | 'letter' | 'legal', [number, number]> = {
  a4: [210, 297],
  letter: [215.9, 279.4],
  legal: [215.9, 355.6],
};

const MARGIN_MM: Record<PdfExportOptions['margin'], number> = {
  none: 0,
  narrow: 6,
  standard: 14,
};

const QUALITY_CONFIG: Record<
  PdfExportOptions['quality'],
  { jpegQuality: number; maxDim: number; label: string; dpiNote: string }
> = {
  ultra: {
    jpegQuality: 0.96,
    maxDim: 3200,
    label: 'ความละเอียดสูงสุด (Ultra HD)',
    dpiNote: '300+ DPI',
  },
  high: {
    jpegQuality: 0.88,
    maxDim: 2480,
    label: 'คุณภาพสูง (High)',
    dpiNote: '250–300 DPI',
  },
  compact: {
    jpegQuality: 0.72,
    maxDim: 1654,
    label: 'ขนาดกะทัดรัด (Compact)',
    dpiNote: '180–200 DPI',
  },
};

export function getQualityPresetInfo(quality: PdfExportOptions['quality']) {
  return QUALITY_CONFIG[quality];
}

async function encodePageForPdf(
  blob: Blob,
  maxDim: number,
  jpegQuality: number
): Promise<{ dataUrl: string; width: number; height: number; byteLength: number }> {
  const img = await loadImageFromBlob(blob);
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  const scale = longest > maxDim ? maxDim / longest : 1;
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);

  const dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
  // Approximate decoded binary size from base64 length
  const base64Len = dataUrl.length - 'data:image/jpeg;base64,'.length;
  const byteLength = Math.round((base64Len * 3) / 4);

  return { dataUrl, width: w, height: h, byteLength };
}

function resolvePageBox(
  pageW: number,
  pageH: number,
  options: PdfExportOptions
): { pdfW: number; pdfH: number; orient: 'p' | 'l' } {
  const isImgLandscape = pageW > pageH;

  if (options.pageSize === 'auto') {
    // Scale proportionally to standard A4 short/long axis (210mm base)
    const orient: 'p' | 'l' =
      options.orientation === 'auto'
        ? isImgLandscape
          ? 'l'
          : 'p'
        : options.orientation === 'landscape'
          ? 'l'
          : 'p';

    const aspect = pageW / Math.max(1, pageH);
    const margin = MARGIN_MM[options.margin];
    if (orient === 'p') {
      const pdfW = 210;
      const contentW = pdfW - margin * 2;
      const contentH = contentW / aspect;
      return { pdfW, pdfH: Math.max(60, contentH + margin * 2), orient };
    } else {
      const pdfW = 297;
      const contentW = pdfW - margin * 2;
      const contentH = contentW / aspect;
      return { pdfW, pdfH: Math.max(60, contentH + margin * 2), orient };
    }
  }

  const [baseW, baseH] = PAGE_DIMENSIONS_MM[options.pageSize];
  const orient: 'p' | 'l' =
    options.orientation === 'auto'
      ? isImgLandscape
        ? 'l'
        : 'p'
      : options.orientation === 'landscape'
        ? 'l'
        : 'p';

  return orient === 'p'
    ? { pdfW: baseW, pdfH: baseH, orient }
    : { pdfW: baseH, pdfH: baseW, orient };
}

export async function generateHighResPdfBlob(
  pages: ScannedPage[],
  options: PdfExportOptions,
  onProgress?: (current: number, total: number) => void
): Promise<Blob> {
  if (pages.length === 0) {
    throw new Error('ไม่มีหน้าเอกสารสำหรับสร้างไฟล์ PDF');
  }

  const qCfg = QUALITY_CONFIG[options.quality];
  const margin = MARGIN_MM[options.margin];

  let pdf: jsPDF | null = null;

  for (let i = 0; i < pages.length; i++) {
    onProgress?.(i + 1, pages.length);
    const page = pages[i];
    const encoded = await encodePageForPdf(
      page.processedBlob,
      qCfg.maxDim,
      qCfg.jpegQuality
    );

    const { pdfW, pdfH, orient } = resolvePageBox(
      encoded.width,
      encoded.height,
      options
    );

    if (!pdf) {
      pdf = new jsPDF({
        orientation: orient,
        unit: 'mm',
        format: [pdfW, pdfH],
        compress: true,
      });
    } else {
      pdf.addPage([pdfW, pdfH], orient);
    }

    const availW = Math.max(10, pdfW - margin * 2);
    const availH = Math.max(10, pdfH - margin * 2);
    const imgAspect = encoded.width / encoded.height;
    const boxAspect = availW / availH;

    let drawW = availW;
    let drawH = availH;
    if (imgAspect > boxAspect) {
      drawW = availW;
      drawH = availW / imgAspect;
    } else {
      drawH = availH;
      drawW = availH * imgAspect;
    }

    const offsetX = margin + (availW - drawW) / 2;
    const offsetY = margin + (availH - drawH) / 2;

    pdf.addImage(encoded.dataUrl, 'JPEG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');
  }

  if (!pdf) {
    throw new Error('Failed to assemble PDF');
  }

  return pdf.output('blob');
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function estimatePdfSizeBytes(
  pages: ScannedPage[],
  quality: PdfExportOptions['quality']
): number {
  const ratio = quality === 'ultra' ? 1.02 : quality === 'high' ? 0.62 : 0.34;
  const rawSum = pages.reduce((acc, p) => acc + p.processedBlob.size, 0);
  return Math.max(12_000, Math.round(rawSum * ratio + pages.length * 4096));
}
