import React, { useEffect, useState } from 'react';
import {
  Camera,
  FileDown,
  FileText,
  FolderOpen,
  ImagePlus,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { ScanDocument, ScannedPage } from '../types/scanner';
import { formatBytes } from '../lib/pdfExporter';

interface DocumentLibraryProps {
  documents: ScanDocument[];
  pagesByDoc: Record<string, ScannedPage[]>;
  isLoading: boolean;
  onOpenDocument: (docId: string) => void;
  onOpenCamera: () => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onQuickExportPdf: (docId: string) => void;
  onDeleteDocument: (docId: string) => void;
}

export const DocumentLibrary: React.FC<DocumentLibraryProps> = ({
  documents,
  pagesByDoc,
  isLoading,
  onOpenDocument,
  onOpenCamera,
  onUploadFiles,
  onQuickExportPdf,
  onDeleteDocument,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'pages'>('recent');
  const [isDragging, setIsDragging] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});

  // Create & clean up object URLs for first-page cover thumbnails
  useEffect(() => {
    const urls: Record<string, string> = {};
    for (const doc of documents) {
      const pages = pagesByDoc[doc.id];
      if (pages && pages.length > 0) {
        urls[doc.id] = URL.createObjectURL(pages[0].thumbnailBlob);
      }
    }
    setThumbUrls(urls);
    return () => {
      Object.values(urls).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [documents, pagesByDoc]);

  const filteredDocs = documents
    .filter((d) =>
      d.title.toLowerCase().includes(searchQuery.trim().toLowerCase())
    )
    .sort((a, b) => {
      if (sortBy === 'name') return a.title.localeCompare(b.title, 'th');
      if (sortBy === 'pages') {
        const pa = pagesByDoc[a.id]?.length ?? 0;
        const pb = pagesByDoc[b.id]?.length ?? 0;
        return pb - pa;
      }
      return b.updatedAt - a.updatedAt;
    });

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files);
    }
  };

  const formatDate = (ts: number) => {
    return new Intl.DateTimeFormat('th-TH', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Studio Capture & Dropzone Section */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-2xl border transition-colors p-6 sm:p-8 bg-white ${
          isDragging
            ? 'border-teal-600 bg-teal-50/40'
            : 'border-slate-200'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              สแกนเอกสารความละเอียดสูง และรวมเป็นไฟล์ PDF
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              ถ่ายภาพด้วยกล้องหรือนำเข้าไฟล์ภาพเอกสารหลายหน้า ระบบจะตรวจจับขอบ 4 มุมอัตโนมัติ
              ปรับพื้นหลังกระดาษให้ขาวสะอาดคมชัด และส่งออกเป็น PDF ความละเอียดระดับงานพิมพ์
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenCamera}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold inline-flex items-center gap-2.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Camera className="w-4 h-4" />
              <span>เปิดกล้องสแกน</span>
            </button>

            <label className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center gap-2.5 transition-colors cursor-pointer whitespace-nowrap shrink-0">
              <ImagePlus className="w-4 h-4" />
              <span>นำเข้ารูปภาพ</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onUploadFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
            </label>
          </div>
        </div>

        {/* Subtle drag-and-drop prompt strip */}
        <div className="mt-6 pt-5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-slate-500">
          <div className="flex items-center gap-2">
            <UploadCloud className="w-4 h-4 text-teal-600 shrink-0" />
            <span>
              ลากและวางไฟล์ภาพเอกสาร (JPG, PNG, WebP) ลงในกรอบนี้ได้ทันที — รองรับการเลือกหลายหน้าพร้อมกัน
            </span>
          </div>
          <div className="font-mono-tabular text-xs text-slate-400 shrink-0">
            300+ DPI · Perspective Warp · Local Privacy
          </div>
        </div>
      </section>

      {/* Library Controls + Grid */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-baseline gap-3">
            <h2 className="text-lg font-semibold text-slate-900">เอกสารของคุณ</h2>
            <span className="text-sm text-slate-500 tabular-nums">
              {documents.length} รายการ
            </span>
          </div>

          {documents.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ค้นหาชื่อเอกสาร..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSortBy('recent')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sortBy === 'recent'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ล่าสุด
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy('name')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sortBy === 'name'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ชื่อเอกสาร
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy('pages')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sortBy === 'pages'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  จำนวนหน้า
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Loading skeleton */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden animate-pulse"
              >
                <div className="aspect-[3/4] bg-slate-100" />
                <div className="p-4 space-y-2">
                  <div className="h-4 bg-slate-200 rounded w-3/4" />
                  <div className="h-3 bg-slate-100 rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : documents.length === 0 ? (
          /* Clean Empty State */
          <div className="bg-white border border-slate-200 rounded-2xl p-10 sm:p-14 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mb-4">
              <FileText className="w-7 h-7" />
            </div>
            <h3 className="text-base font-semibold text-slate-900 mb-1.5">
              ยังไม่มีเอกสารที่สแกนไว้
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto mb-6">
              เริ่มต้นด้วยการถ่ายภาพเอกสารด้วยกล้อง หรือนำเข้ารูปภาพจากเครื่องของคุณ
              เอกสารทั้งหมดจะถูกบันทึกไว้ในเบราว์เซอร์อย่างปลอดภัย
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenCamera}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>ถ่ายภาพสแกน</span>
              </button>
              <label className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer">
                <ImagePlus className="w-4 h-4" />
                <span>เลือกไฟล์จากเครื่อง</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      onUploadFiles(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />
              </label>
            </div>
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            ไม่พบเอกสารที่ตรงกับคำค้นหา “{searchQuery}”
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {filteredDocs.map((doc) => {
              const pages = pagesByDoc[doc.id] ?? [];
              const totalBytes = pages.reduce(
                (acc, p) => acc + p.processedBlob.size,
                0
              );
              const thumbUrl = thumbUrls[doc.id];

              return (
                <article
                  key={doc.id}
                  className="group bg-white border border-slate-200 hover:border-slate-300 rounded-xl overflow-hidden flex flex-col transition-colors"
                >
                  {/* Thumbnail Preview */}
                  <button
                    type="button"
                    onClick={() => onOpenDocument(doc.id)}
                    className="relative aspect-[4/3] bg-slate-100 overflow-hidden flex items-center justify-center p-3 cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                  >
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={doc.title}
                        referrerPolicy="no-referrer"
                        className="max-h-full max-w-full object-contain shadow-sm bg-white transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <FileText className="w-10 h-10 text-slate-300" />
                    )}
                  </button>

                  {/* Card Info (Zero-Pill unboxed metadata) */}
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3 border-t border-slate-100">
                    <div>
                      <button
                        type="button"
                        onClick={() => onOpenDocument(doc.id)}
                        className="text-left w-full font-semibold text-sm text-slate-900 hover:text-teal-700 truncate block cursor-pointer"
                        title={doc.title}
                      >
                        {doc.title}
                      </button>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 tabular-nums truncate">
                        <span>{pages.length} หน้า</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatBytes(totalBytes)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{formatDate(doc.updatedAt)}</span>
                      </div>
                    </div>

                    {/* Action Row */}
                    {confirmDeleteId === doc.id ? (
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <span className="text-xs text-red-600 font-medium">
                          ยืนยันการลบ?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            ยกเลิก
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDeleteDocument(doc.id);
                            }}
                            className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                          >
                            ลบเลย
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => onOpenDocument(doc.id)}
                          className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          <span>เปิดแก้ไข</span>
                        </button>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onQuickExportPdf(doc.id)}
                            disabled={pages.length === 0}
                            title="ส่งออกเป็น PDF"
                            className="min-h-[36px] px-2.5 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-50 rounded-md inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                            <span>PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(doc.id)}
                            title="ลบเอกสาร"
                            aria-label={`ลบ ${doc.title}`}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
};
