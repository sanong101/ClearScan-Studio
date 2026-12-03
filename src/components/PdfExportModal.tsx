import React, { useMemo, useState } from 'react';
import { FileDown, X } from 'lucide-react';
import {
  PdfExportOptions,
  PdfMarginPreset,
  PdfOrientation,
  PdfPageSize,
  PdfQualityPreset,
  ScanDocument,
  ScannedPage,
} from '../types/scanner';
import {
  estimatePdfSizeBytes,
  formatBytes,
  generateHighResPdfBlob,
  getQualityPresetInfo,
  triggerBlobDownload,
} from '../lib/pdfExporter';

interface PdfExportModalProps {
  document: ScanDocument;
  pages: ScannedPage[];
  onClose: () => void;
}

export const PdfExportModal: React.FC<PdfExportModalProps> = ({
  document: doc,
  pages,
  onClose,
}) => {
  const [fileName, setFileName] = useState(doc.title || 'เอกสารสแกน');
  const [pageSize, setPageSize] = useState<PdfPageSize>('a4');
  const [orientation, setOrientation] = useState<PdfOrientation>('auto');
  const [margin, setMargin] = useState<PdfMarginPreset>('narrow');
  const [quality, setQuality] = useState<PdfQualityPreset>('ultra');

  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const estimatedBytes = useMemo(
    () => estimatePdfSizeBytes(pages, quality),
    [pages, quality]
  );

  const qualityInfo = getQualityPresetInfo(quality);

  const handleExport = async () => {
    setIsExporting(true);
    setErrorMsg(null);
    setProgress({ current: 0, total: pages.length });

    try {
      const options: PdfExportOptions = {
        fileName: fileName.trim() || 'document',
        pageSize,
        orientation,
        margin,
        quality,
      };
      const pdfBlob = await generateHighResPdfBlob(pages, options, (cur, tot) => {
        setProgress({ current: cur, total: tot });
      });

      const safeName = (fileName.trim() || 'document').replace(/[\\/:*?"<>|]/g, '_');
      triggerBlobDownload(pdfBlob, `${safeName}.pdf`);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างสร้างไฟล์ PDF'
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ตั้งค่าการส่งออกไฟล์ PDF ความละเอียดสูง"
    >
      <div className="bg-white rounded-2xl w-full max-w-lg border border-slate-200 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              ส่งออกเป็นไฟล์ PDF ความละเอียดสูง
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {pages.length} หน้า · ประมาณ {formatBytes(estimatedBytes)} · {qualityInfo.dpiNote}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isExporting}
            aria-label="ปิดหน้าต่าง"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Settings Form */}
        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-slate-700">ชื่อไฟล์ PDF</span>
            <div className="flex items-center">
              <input
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                className="flex-1 min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-l-lg focus:outline-none focus:border-teal-600 text-slate-900"
              />
              <span className="min-h-[42px] px-3 flex items-center bg-slate-100 border border-l-0 border-slate-300 rounded-r-lg text-xs font-mono-tabular text-slate-600">
                .pdf
              </span>
            </div>
          </label>

          {/* Quality Selection */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-700 block">
              ระดับความละเอียด (Resolution)
            </span>
            <div className="grid grid-cols-1 gap-2">
              {(
                [
                  {
                    id: 'ultra',
                    title: 'ความละเอียดสูงสุด (Ultra HD)',
                    sub: '300+ DPI · คมชัดระดับงานพิมพ์และเอกสารราชการ',
                  },
                  {
                    id: 'high',
                    title: 'คุณภาพสูงมาตรฐาน (High)',
                    sub: '250–300 DPI · สมดุลระหว่างความคมชัดและขนาดไฟล์',
                  },
                  {
                    id: 'compact',
                    title: 'ขนาดเล็ก (Compact)',
                    sub: '180–200 DPI · เหมาะสำหรับส่งอีเมลหรืออัปโหลดเว็บ',
                  },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setQuality(item.id)}
                  className={`text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                    quality === item.id
                      ? 'border-teal-600 bg-teal-50/50'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900">{item.title}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{item.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Page Size & Orientation */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-700 block">
                ขนาดหน้ากระดาษ
              </span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(e.target.value as PdfPageSize)}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-teal-600"
              >
                <option value="a4">A4 (210 × 297 มม.)</option>
                <option value="auto">อัตโนมัติตามสัดส่วนภาพ</option>
                <option value="letter">Letter (8.5 × 11 นิ้ว)</option>
                <option value="legal">Legal (8.5 × 14 นิ้ว)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-700 block">
                การวางแนวหน้า
              </span>
              <select
                value={orientation}
                onChange={(e) => setOrientation(e.target.value as PdfOrientation)}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-teal-600"
              >
                <option value="auto">อัตโนมัติตามเอกสารแต่ละหน้า</option>
                <option value="portrait">แนวตั้ง (Portrait)</option>
                <option value="landscape">แนวนอน (Landscape)</option>
              </select>
            </div>
          </div>

          {/* Margins */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-slate-700 block">
              ระยะขอบกระดาษ
            </span>
            <div className="grid grid-cols-3 gap-2 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'none', label: 'เต็มหน้า (0 มม.)' },
                  { id: 'narrow', label: 'ขอบแคบ (6 มม.)' },
                  { id: 'standard', label: 'มาตรฐาน (14 มม.)' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMargin(m.id)}
                  className={`py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    margin === m.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          {isExporting && progress && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-slate-600 tabular-nums">
                <span>กำลังประมวลผลหน้า {progress.current} จาก {progress.total}</span>
                <span>
                  {Math.round((progress.current / Math.max(1, progress.total)) * 100)}%
                </span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-600 transition-all duration-150"
                  style={{
                    width: `${(progress.current / Math.max(1, progress.total)) * 100}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isExporting}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium cursor-pointer"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={isExporting}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            <span>{isExporting ? 'กำลังสร้าง PDF...' : 'ดาวน์โหลด PDF'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
