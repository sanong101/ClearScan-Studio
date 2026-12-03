import React from 'react';

interface TopBarProps {
  activeView: 'library' | 'workspace';
  hasActiveDocument: boolean;
  canExportPdf: boolean;
  isStandaloneInstalled: boolean;
  onNavigateLibrary: () => void;
  onOpenCamera: () => void;
  onTriggerUpload: () => void;
  onOpenAndroidInstall: () => void;
  onPrimaryAction: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  hasActiveDocument,
  canExportPdf,
  isStandaloneInstalled,
  onNavigateLibrary,
  onOpenCamera,
  onTriggerUpload,
  onOpenAndroidInstall,
  onPrimaryAction,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={onNavigateLibrary}
          className="text-lg font-bold tracking-tight text-slate-900 hover:text-teal-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 rounded"
        >
          ClearScan Studio
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="เมนูหลัก"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
        >
          <button
            type="button"
            onClick={onNavigateLibrary}
            className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
              activeView === 'library'
                ? 'text-slate-900 border-teal-600'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            คลังเอกสาร
          </button>
          <button
            type="button"
            onClick={onOpenCamera}
            className="py-1 whitespace-nowrap shrink-0 border-b-2 border-transparent hover:text-slate-900 transition-colors cursor-pointer"
          >
            ถ่ายภาพสแกน
          </button>
          <button
            type="button"
            onClick={onTriggerUpload}
            className="py-1 whitespace-nowrap shrink-0 border-b-2 border-transparent hover:text-slate-900 transition-colors cursor-pointer"
          >
            นำเข้ารูปภาพ
          </button>
          {!isStandaloneInstalled && (
            <button
              type="button"
              onClick={onOpenAndroidInstall}
              className="py-1 whitespace-nowrap shrink-0 border-b-2 border-transparent hover:text-slate-900 transition-colors cursor-pointer"
            >
              ติดตั้งบนมือถือ
            </button>
          )}
          {hasActiveDocument && (
            <button
              type="button"
              onClick={onPrimaryAction}
              disabled={!canExportPdf}
              className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                activeView === 'workspace'
                  ? 'text-slate-900 border-teal-600'
                  : 'border-transparent hover:text-slate-900'
              } disabled:opacity-40`}
            >
              ส่งออก PDF
            </button>
          )}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onPrimaryAction}
            className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 active:scale-[0.98] rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
          >
            {activeView === 'workspace' && canExportPdf
              ? 'ส่งออกเป็น PDF'
              : 'สแกนเอกสารใหม่'}
          </button>
        </div>
      </div>
    </header>
  );
};
