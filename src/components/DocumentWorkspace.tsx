import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Camera,
  Check,
  Crop,
  Download,
  FileDown,
  ImagePlus,
  Layers,
  Pencil,
  RotateCw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  SCAN_FILTERS,
  ScanDocument,
  ScannedPage,
  ScanFilterId,
} from '../types/scanner';
import { formatBytes, triggerBlobDownload } from '../lib/pdfExporter';

interface DocumentWorkspaceProps {
  document: ScanDocument;
  pages: ScannedPage[];
  selectedPageId: string | null;
  isProcessingBatch: boolean;
  onSelectPage: (pageId: string) => void;
  onBackToLibrary: () => void;
  onRenameDocument: (newTitle: string) => void;
  onOpenCameraForDoc: () => void;
  onAddFilesToDoc: (files: FileList | File[]) => void;
  onOpenPageEditor: (page: ScannedPage, initialTab: 'crop' | 'enhance') => void;
  onQuickFilterPage: (page: ScannedPage, filter: ScanFilterId) => void;
  onRotatePage90: (page: ScannedPage) => void;
  onApplyStyleToAll: (sourcePage: ScannedPage) => void;
  onMovePage: (pageId: string, direction: 'up' | 'down') => void;
  onDeletePage: (pageId: string) => void;
  onOpenPdfExport: () => void;
}

export const DocumentWorkspace: React.FC<DocumentWorkspaceProps> = ({
  document: doc,
  pages,
  selectedPageId,
  isProcessingBatch,
  onSelectPage,
  onBackToLibrary,
  onRenameDocument,
  onOpenCameraForDoc,
  onAddFilesToDoc,
  onOpenPageEditor,
  onQuickFilterPage,
  onRotatePage90,
  onApplyStyleToAll,
  onMovePage,
  onDeletePage,
  onOpenPdfExport,
}) => {
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(doc.title);
  const [thumbMap, setThumbMap] = useState<Record<string, string>>({});
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [confirmDeletePageId, setConfirmDeletePageId] = useState<string | null>(null);

  useEffect(() => {
    setDraftTitle(doc.title);
  }, [doc.title]);

  const activePage =
    pages.find((p) => p.id === selectedPageId) ?? pages[0] ?? null;

  // Manage thumbnail URLs for page strip
  useEffect(() => {
    const next: Record<string, string> = {};
    for (const p of pages) {
      next[p.id] = URL.createObjectURL(p.thumbnailBlob);
    }
    setThumbMap(next);
    return () => {
      Object.values(next).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [pages]);

  // Manage full-resolution preview URL for selected page
  useEffect(() => {
    if (!activePage) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(activePage.processedBlob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [activePage]);

  const commitTitle = () => {
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== doc.title) {
      onRenameDocument(trimmed);
    } else {
      setDraftTitle(doc.title);
    }
    setIsEditingTitle(false);
  };

  const totalBytes = pages.reduce((acc, p) => acc + p.processedBlob.size, 0);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* Contextual Sub-header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToLibrary}
            className="min-h-[40px] min-w-[40px] px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 inline-flex items-center justify-center gap-1.5 text-sm font-medium shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">คลังเอกสาร</span>
          </button>

          <div className="min-w-0 flex-1">
            {isEditingTitle ? (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitTitle();
                    if (e.key === 'Escape') {
                      setDraftTitle(doc.title);
                      setIsEditingTitle(false);
                    }
                  }}
                  autoFocus
                  className="min-h-[36px] px-2.5 py-1 text-base font-semibold text-slate-900 border border-teal-600 rounded-lg focus:outline-none w-full max-w-sm"
                />
                <button
                  type="button"
                  onClick={commitTitle}
                  className="min-h-[36px] px-3 rounded-lg bg-teal-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>บันทึก</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                  {doc.title}
                </h1>
                <button
                  type="button"
                  onClick={() => setIsEditingTitle(true)}
                  title="เปลี่ยนชื่อเอกสาร"
                  aria-label="เปลี่ยนชื่อเอกสาร"
                  className="min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded cursor-pointer shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <div className="text-xs text-slate-500 flex items-center gap-1.5 tabular-nums">
              <span>{pages.length} หน้า</span>
              <span aria-hidden="true">·</span>
              <span>รวม {formatBytes(totalBytes)}</span>
              {activePage && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">
                    {activePage.outputWidth} × {activePage.outputHeight} px
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Document-level actions */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenCameraForDoc}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-4 h-4 text-teal-600" />
            <span>เพิ่มหน้าจากกล้อง</span>
          </button>

          <label className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer">
            <ImagePlus className="w-4 h-4 text-teal-600" />
            <span>เพิ่มรูปภาพ</span>
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onAddFilesToDoc(e.target.files);
                  e.target.value = '';
                }
              }}
            />
          </label>

          <button
            type="button"
            onClick={onOpenPdfExport}
            disabled={pages.length === 0 || isProcessingBatch}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            <span>ส่งออก PDF ({pages.length} หน้า)</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Left Page List + Right High-Res Inspector */}
      {pages.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
          <p className="text-sm text-slate-600 mb-4">
            เอกสารนี้ยังไม่มีหน้าสแกน กรุณาถ่ายภาพหรือนำเข้ารูปภาพเพื่อเพิ่มหน้าแรก
          </p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={onOpenCameraForDoc}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-semibold cursor-pointer"
            >
              ถ่ายภาพสแกน
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Rail: Multi-Page Sequence Strip */}
          <aside className="lg:col-span-4 xl:col-span-3 bg-white border border-slate-200 rounded-xl p-3 space-y-3 lg:max-h-[calc(100vh-190px)] lg:overflow-y-auto">
            <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-100">
              <span className="text-xs font-semibold text-slate-700">
                ลำดับหน้าเอกสาร
              </span>
              <span className="text-xs text-slate-400 tabular-nums">
                {pages.length} หน้า
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-2.5">
              {pages.map((page, index) => {
                const isSelected = activePage?.id === page.id;
                const filterMeta = SCAN_FILTERS.find((f) => f.id === page.filter);
                return (
                  <div
                    key={page.id}
                    className={`rounded-lg border p-2 transition-colors flex flex-col lg:flex-row items-center gap-3 ${
                      isSelected
                        ? 'border-teal-600 bg-teal-50/40'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectPage(page.id)}
                      className="w-full lg:w-16 h-24 lg:h-20 bg-slate-100 rounded overflow-hidden flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      {thumbMap[page.id] && (
                        <img
                          src={thumbMap[page.id]}
                          alt={`หน้า ${index + 1}`}
                          referrerPolicy="no-referrer"
                          className="max-w-full max-h-full object-contain"
                        />
                      )}
                    </button>

                    <div className="w-full min-w-0 flex-1 flex flex-col justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSelectPage(page.id)}
                        className="text-left cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-slate-900 tabular-nums">
                          หน้า {String(index + 1).padStart(2, '0')}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {filterMeta?.shortLabel ?? page.filter} · {formatBytes(page.processedBlob.size)}
                        </div>
                      </button>

                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => onMovePage(page.id, 'up')}
                            disabled={index === 0}
                            title="เลื่อนขึ้น"
                            aria-label="เลื่อนหน้าขึ้น"
                            className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-25 rounded hover:bg-slate-100 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onMovePage(page.id, 'down')}
                            disabled={index === pages.length - 1}
                            title="เลื่อนลง"
                            aria-label="เลื่อนหน้าลง"
                            className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-25 rounded hover:bg-slate-100 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {confirmDeletePageId === page.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeletePageId(null);
                                onDeletePage(page.id);
                              }}
                              className="px-2 py-0.5 text-[11px] font-semibold text-white bg-red-600 rounded cursor-pointer"
                            >
                              ลบ
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePageId(null)}
                              className="px-1.5 py-0.5 text-[11px] text-slate-600 cursor-pointer"
                            >
                              ไม่
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePageId(page.id)}
                            title="ลบหน้านี้"
                            aria-label={`ลบหน้า ${index + 1}`}
                            className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Right Pane: High-Res Document Page Canvas + Instant Tools */}
          {activePage && (
            <section className="lg:col-span-8 xl:col-span-9 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              {/* Tool Bar */}
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenPageEditor(activePage, 'crop')}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Crop className="w-3.5 h-3.5 text-teal-600" />
                    <span>ปรับขอบ 4 มุม</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenPageEditor(activePage, 'enhance')}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-teal-600" />
                    <span>แต่งแสงและความคมชัด</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onRotatePage90(activePage)}
                    disabled={isProcessingBatch}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <RotateCw className="w-3.5 h-3.5 text-slate-600" />
                    <span>หมุน 90°</span>
                  </button>

                  {pages.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onApplyStyleToAll(activePage)}
                      disabled={isProcessingBatch}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Layers className="w-3.5 h-3.5 text-slate-600" />
                      <span>ใช้ฟิลเตอร์นี้กับทุกหน้า</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const pageNum = pages.findIndex((p) => p.id === activePage.id) + 1;
                    triggerBlobDownload(
                      activePage.processedBlob,
                      `${doc.title}_page_${pageNum}.jpg`
                    );
                  }}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>บันทึกภาพ JPG</span>
                </button>
              </div>

              {/* High-Contrast Inspection Canvas */}
              <div className="bg-[#111827] p-4 sm:p-8 flex items-center justify-center min-h-[420px] lg:min-h-[540px] relative">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={`ตัวอย่างเอกสาร ${doc.title}`}
                    referrerPolicy="no-referrer"
                    className="max-h-[62vh] max-w-full object-contain bg-white shadow-2xl"
                  />
                ) : (
                  <div className="text-slate-400 text-sm">กำลังโหลดตัวอย่าง...</div>
                )}

                {isProcessingBatch && (
                  <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center">
                    <div className="bg-white text-slate-900 px-5 py-3 rounded-xl text-sm font-semibold shadow-lg">
                      กำลังประมวลผลความละเอียดสูง...
                    </div>
                  </div>
                )}
              </div>

              {/* Quick Filter Bar (ClearScanner instant presets) */}
              <div className="px-4 py-3 border-t border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-600 shrink-0">
                  โหมดฟิลเตอร์สแกน:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {SCAN_FILTERS.map((preset) => {
                    const active = activePage.filter === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={isProcessingBatch}
                        onClick={() => onQuickFilterPage(activePage, preset.id)}
                        className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-teal-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {preset.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </main>
  );
};
