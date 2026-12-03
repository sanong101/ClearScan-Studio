export interface Point2D {
  /** Normalized 0..1 relative to source image width */
  x: number;
  /** Normalized 0..1 relative to source image height */
  y: number;
}

/** Ordered [topLeft, topRight, bottomRight, bottomLeft] */
export type QuadCorners = [Point2D, Point2D, Point2D, Point2D];

export type ScanFilterId = 'original' | 'magic' | 'grayscale' | 'bw' | 'photo';

export interface ScanAdjustments {
  brightness: number; // -50 .. +50, default 0
  contrast: number;   // -50 .. +50, default 0
  sharpness: number;  // 0 .. 100, default 35
}

export type RotationDegrees = 0 | 90 | 180 | 270;

export interface ScannedPage {
  id: string;
  documentId: string;
  order: number;
  createdAt: number;
  updatedAt: number;
  /** Original uncropped image blob (full resolution) */
  originalBlob: Blob;
  /** Processed high-resolution output blob */
  processedBlob: Blob;
  /** Fast preview thumbnail blob */
  thumbnailBlob: Blob;
  originalWidth: number;
  originalHeight: number;
  outputWidth: number;
  outputHeight: number;
  corners: QuadCorners;
  filter: ScanFilterId;
  adjustments: ScanAdjustments;
  rotation: RotationDegrees;
}

export interface ScanDocument {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  pageIds: string[];
  coverThumbnailUrl?: string;
}

export type PdfPageSize = 'auto' | 'a4' | 'letter' | 'legal';
export type PdfOrientation = 'auto' | 'portrait' | 'landscape';
export type PdfMarginPreset = 'none' | 'narrow' | 'standard';
export type PdfQualityPreset = 'ultra' | 'high' | 'compact';

export interface PdfExportOptions {
  fileName: string;
  pageSize: PdfPageSize;
  orientation: PdfOrientation;
  margin: PdfMarginPreset;
  quality: PdfQualityPreset;
}

export interface FilterPresetMeta {
  id: ScanFilterId;
  label: string;
  shortLabel: string;
  description: string;
}

export const SCAN_FILTERS: FilterPresetMeta[] = [
  {
    id: 'magic',
    label: 'สีคมชัด (Clear Color)',
    shortLabel: 'สีคมชัด',
    description: 'ลบเงากระดาษให้ขาวสะอาด พร้อมคงสีตัวอักษรและตราประทับให้สดชัด',
  },
  {
    id: 'bw',
    label: 'เอกสารขาวดำ (B&W)',
    shortLabel: 'ขาวดำคมชัด',
    description: 'ตัดพื้นหลังอัตโนมัติ ตัวหนังสือดำสนิทเหมือนเครื่องสแกนเลเซอร์',
  },
  {
    id: 'grayscale',
    label: 'โทนเทา (Grayscale)',
    shortLabel: 'โทนเทา',
    description: 'ไล่ระดับสีเทานุ่มนวล เหมาะกับเอกสารที่มีรูปภาพและข้อความ',
  },
  {
    id: 'photo',
    label: 'ภาพถ่าย (Photo)',
    shortLabel: 'ภาพถ่าย',
    description: 'รักษาโทนสีธรรมชาติ เพิ่มความสว่างและความคมชัดอย่างนุ่มนวล',
  },
  {
    id: 'original',
    label: 'ต้นฉบับ (Original)',
    shortLabel: 'ต้นฉบับ',
    description: 'คงสีเดิมจากภาพที่ตัดมุมแล้ว โดยไม่ปรับแต่งโทนสีเพิ่มเติม',
  },
];

export const DEFAULT_ADJUSTMENTS: ScanAdjustments = {
  brightness: 0,
  contrast: 0,
  sharpness: 35,
};
