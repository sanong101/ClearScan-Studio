import React, { useCallback, useEffect, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { DocumentLibrary } from './components/DocumentLibrary';
import { DocumentWorkspace } from './components/DocumentWorkspace';
import { PageEditorModal } from './components/PageEditorModal';
import { CameraCaptureModal } from './components/CameraCaptureModal';
import { PdfExportModal } from './components/PdfExportModal';
import { AndroidInstallModal } from './components/AndroidInstallModal';
import { usePWAInstall } from './hooks/usePWAInstall';
import { Smartphone, WifiOff } from 'lucide-react';
import {
  DEFAULT_ADJUSTMENTS,
  RotationDegrees,
  ScanDocument,
  ScanFilterId,
  ScannedPage,
} from './types/scanner';
import {
  detectDocumentQuad,
  loadImageFromBlob,
  processPagePipeline,
} from './lib/scannerEngine';
import {
  deleteDocumentAndPages,
  deletePage,
  getAllDocuments,
  getAllPages,
  saveDocument,
  savePage,
  savePages,
} from './lib/storage';

export default function App() {
  const [documents, setDocuments] = useState<ScanDocument[]>([]);
  const [pagesByDoc, setPagesByDoc] = useState<Record<string, ScannedPage[]>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessingBatch, setIsProcessingBatch] = useState(false);

  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);

  const [showCameraModal, setShowCameraModal] = useState(false);
  const [cameraTargetDocId, setCameraTargetDocId] = useState<string | null>(null);
  const [editingPageState, setEditingPageState] = useState<{
    page: ScannedPage;
    initialTab: 'crop' | 'enhance';
  } | null>(null);
  const [pdfExportDocId, setPdfExportDocId] = useState<string | null>(null);
  const [showAndroidModal, setShowAndroidModal] = useState(false);

  const { isInstallable, isInstalled, isIOS, isOnline, install } =
    usePWAInstall();

  const globalFileInputRef = useRef<HTMLInputElement | null>(null);

  // Hydrate documents and pages from IndexedDB on startup
  const loadLibrary = useCallback(async () => {
    setIsLoading(true);
    try {
      const [docs, allPages] = await Promise.all([
        getAllDocuments(),
        getAllPages(),
      ]);
      const grouped: Record<string, ScannedPage[]> = {};
      for (const p of allPages) {
        if (!grouped[p.documentId]) grouped[p.documentId] = [];
        grouped[p.documentId].push(p);
      }
      for (const key of Object.keys(grouped)) {
        grouped[key].sort((a, b) => a.order - b.order);
      }
      setDocuments(docs);
      setPagesByDoc(grouped);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  const activeDoc = documents.find((d) => d.id === activeDocId) ?? null;
  const activePages = activeDoc ? pagesByDoc[activeDoc.id] ?? [] : [];

  // Process incoming image blobs (from camera or file picker) with auto edge detection + Clear Color
  const ingestBlobsIntoDocument = useCallback(
    async (blobs: Blob[], targetDocId: string | null) => {
      if (blobs.length === 0) return;
      setIsProcessingBatch(true);

      try {
        const now = Date.now();
        let docToUse: ScanDocument;

        if (targetDocId) {
          const existing = documents.find((d) => d.id === targetDocId);
          if (existing) {
            docToUse = { ...existing, updatedAt: now };
          } else {
            docToUse = {
              id: targetDocId,
              title: `เอกสารสแกน ${new Intl.DateTimeFormat('th-TH', {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              }).format(new Date(now))}`,
              createdAt: now,
              updatedAt: now,
              pageIds: [],
            };
          }
        } else {
          docToUse = {
            id: crypto.randomUUID(),
            title: `เอกสารสแกน ${new Intl.DateTimeFormat('th-TH', {
              day: '2-digit',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            }).format(new Date(now))}`,
            createdAt: now,
            updatedAt: now,
            pageIds: [],
          };
        }

        const existingPages = pagesByDoc[docToUse.id] ?? [];
        const startOrder =
          existingPages.length > 0
            ? Math.max(...existingPages.map((p) => p.order)) + 1
            : 0;

        const createdPages: ScannedPage[] = [];

        for (let i = 0; i < blobs.length; i++) {
          const originalBlob = blobs[i];
          const img = await loadImageFromBlob(originalBlob);
          const detectedCorners = detectDocumentQuad(img);

          const result = await processPagePipeline({
            originalBlob,
            corners: detectedCorners,
            filter: 'magic',
            adjustments: { ...DEFAULT_ADJUSTMENTS },
            rotation: 0,
            maxOutputDim: 3200,
          });

          const pageId = crypto.randomUUID();
          createdPages.push({
            id: pageId,
            documentId: docToUse.id,
            order: startOrder + i,
            createdAt: now + i,
            updatedAt: now + i,
            originalBlob,
            processedBlob: result.processedBlob,
            thumbnailBlob: result.thumbnailBlob,
            originalWidth: result.originalWidth,
            originalHeight: result.originalHeight,
            outputWidth: result.outputWidth,
            outputHeight: result.outputHeight,
            corners: detectedCorners,
            filter: 'magic',
            adjustments: { ...DEFAULT_ADJUSTMENTS },
            rotation: 0,
          });
        }

        const mergedPages = [...existingPages, ...createdPages];
        docToUse.pageIds = mergedPages.map((p) => p.id);
        docToUse.updatedAt = Date.now();

        await Promise.all([saveDocument(docToUse), savePages(createdPages)]);

        setDocuments((prev) => {
          const rest = prev.filter((d) => d.id !== docToUse.id);
          return [docToUse, ...rest];
        });
        setPagesByDoc((prev) => ({
          ...prev,
          [docToUse.id]: mergedPages,
        }));

        setActiveDocId(docToUse.id);
        setSelectedPageId(createdPages[0]?.id ?? null);

        // If user scanned a single page into a brand new doc, let them jump straight into workspace (or open crop if needed)
      } finally {
        setIsProcessingBatch(false);
      }
    },
    [documents, pagesByDoc]
  );

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[], targetDocId: string | null = null) => {
      const files = Array.from(fileList).filter((f) =>
        f.type.startsWith('image/')
      );
      if (files.length === 0) return;
      await ingestBlobsIntoDocument(files, targetDocId);
    },
    [ingestBlobsIntoDocument]
  );

  const handleRenameDocument = async (newTitle: string) => {
    if (!activeDoc) return;
    const updated: ScanDocument = {
      ...activeDoc,
      title: newTitle,
      updatedAt: Date.now(),
    };
    await saveDocument(updated);
    setDocuments((prev) =>
      prev.map((d) => (d.id === updated.id ? updated : d))
    );
  };

  const handleDeleteDocument = async (docId: string) => {
    await deleteDocumentAndPages(docId);
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
    setPagesByDoc((prev) => {
      const next = { ...prev };
      delete next[docId];
      return next;
    });
    if (activeDocId === docId) {
      setActiveDocId(null);
      setSelectedPageId(null);
    }
  };

  const handleSaveEditedPage = async (updatedPage: ScannedPage) => {
    await savePage(updatedPage);
    setPagesByDoc((prev) => {
      const list = (prev[updatedPage.documentId] ?? []).map((p) =>
        p.id === updatedPage.id ? updatedPage : p
      );
      return { ...prev, [updatedPage.documentId]: list };
    });

    const doc = documents.find((d) => d.id === updatedPage.documentId);
    if (doc) {
      const updatedDoc = { ...doc, updatedAt: Date.now() };
      await saveDocument(updatedDoc);
      setDocuments((prev) =>
        prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d))
      );
    }
  };

  const handleQuickFilterPage = async (
    page: ScannedPage,
    filter: ScanFilterId
  ) => {
    setIsProcessingBatch(true);
    try {
      const result = await processPagePipeline({
        originalBlob: page.originalBlob,
        corners: page.corners,
        filter,
        adjustments: page.adjustments,
        rotation: page.rotation,
        maxOutputDim: 3200,
      });
      await handleSaveEditedPage({
        ...page,
        filter,
        updatedAt: Date.now(),
        processedBlob: result.processedBlob,
        thumbnailBlob: result.thumbnailBlob,
        outputWidth: result.outputWidth,
        outputHeight: result.outputHeight,
      });
    } finally {
      setIsProcessingBatch(false);
    }
  };

  const handleRotatePage90 = async (page: ScannedPage) => {
    setIsProcessingBatch(true);
    try {
      const nextRot = ((page.rotation + 90) % 360) as RotationDegrees;
      const result = await processPagePipeline({
        originalBlob: page.originalBlob,
        corners: page.corners,
        filter: page.filter,
        adjustments: page.adjustments,
        rotation: nextRot,
        maxOutputDim: 3200,
      });
      await handleSaveEditedPage({
        ...page,
        rotation: nextRot,
        updatedAt: Date.now(),
        processedBlob: result.processedBlob,
        thumbnailBlob: result.thumbnailBlob,
        outputWidth: result.outputWidth,
        outputHeight: result.outputHeight,
      });
    } finally {
      setIsProcessingBatch(false);
    }
  };

  const handleApplyStyleToAll = async (sourcePage: ScannedPage) => {
    const pages = pagesByDoc[sourcePage.documentId] ?? [];
    if (pages.length <= 1) return;

    setIsProcessingBatch(true);
    try {
      const updatedPages: ScannedPage[] = [];
      for (const p of pages) {
        if (p.id === sourcePage.id) {
          updatedPages.push(p);
          continue;
        }
        const result = await processPagePipeline({
          originalBlob: p.originalBlob,
          corners: p.corners,
          filter: sourcePage.filter,
          adjustments: { ...sourcePage.adjustments },
          rotation: p.rotation,
          maxOutputDim: 3200,
        });
        updatedPages.push({
          ...p,
          filter: sourcePage.filter,
          adjustments: { ...sourcePage.adjustments },
          updatedAt: Date.now(),
          processedBlob: result.processedBlob,
          thumbnailBlob: result.thumbnailBlob,
          outputWidth: result.outputWidth,
          outputHeight: result.outputHeight,
        });
      }

      await savePages(updatedPages);
      setPagesByDoc((prev) => ({
        ...prev,
        [sourcePage.documentId]: updatedPages,
      }));
    } finally {
      setIsProcessingBatch(false);
    }
  };

  const handleMovePage = async (pageId: string, direction: 'up' | 'down') => {
    if (!activeDoc) return;
    const list = [...(pagesByDoc[activeDoc.id] ?? [])];
    const idx = list.findIndex((p) => p.id === pageId);
    if (idx === -1) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= list.length) return;

    const tmp = list[idx];
    list[idx] = list[swapIdx];
    list[swapIdx] = tmp;

    const reordered = list.map((p, i) => ({ ...p, order: i }));
    await savePages(reordered);

    const updatedDoc: ScanDocument = {
      ...activeDoc,
      pageIds: reordered.map((p) => p.id),
      updatedAt: Date.now(),
    };
    await saveDocument(updatedDoc);

    setPagesByDoc((prev) => ({ ...prev, [activeDoc.id]: reordered }));
    setDocuments((prev) =>
      prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d))
    );
  };

  const handleDeletePage = async (pageId: string) => {
    if (!activeDoc) return;
    await deletePage(pageId);
    const remaining = (pagesByDoc[activeDoc.id] ?? [])
      .filter((p) => p.id !== pageId)
      .map((p, i) => ({ ...p, order: i }));

    await savePages(remaining);
    const updatedDoc: ScanDocument = {
      ...activeDoc,
      pageIds: remaining.map((p) => p.id),
      updatedAt: Date.now(),
    };
    await saveDocument(updatedDoc);

    setPagesByDoc((prev) => ({ ...prev, [activeDoc.id]: remaining }));
    setDocuments((prev) =>
      prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d))
    );

    if (selectedPageId === pageId) {
      setSelectedPageId(remaining[0]?.id ?? null);
    }
  };

  const exportDoc = pdfExportDocId
    ? documents.find((d) => d.id === pdfExportDocId) ?? null
    : null;
  const exportPages = exportDoc ? pagesByDoc[exportDoc.id] ?? [] : [];

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-slate-900">
      {/* Hidden global file input triggered from TopBar */}
      <input
        ref={globalFileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleUploadFiles(e.target.files, activeDoc ? activeDoc.id : null);
            e.target.value = '';
          }
        }}
      />

      <TopBar
        activeView={activeDoc ? 'workspace' : 'library'}
        hasActiveDocument={Boolean(activeDoc)}
        canExportPdf={activePages.length > 0}
        isStandaloneInstalled={isInstalled}
        onNavigateLibrary={() => {
          setActiveDocId(null);
          setSelectedPageId(null);
        }}
        onOpenCamera={() => {
          setCameraTargetDocId(activeDoc ? activeDoc.id : null);
          setShowCameraModal(true);
        }}
        onTriggerUpload={() => globalFileInputRef.current?.click()}
        onOpenAndroidInstall={() => setShowAndroidModal(true)}
        onPrimaryAction={() => {
          if (activeDoc && activePages.length > 0) {
            setPdfExportDocId(activeDoc.id);
          } else {
            setCameraTargetDocId(null);
            setShowCameraModal(true);
          }
        }}
      />

      {/* Mobile-visible Android Install Bar (since TopBar nav links collapse on small mobile screens) */}
      {!isInstalled && !activeDoc && (
        <div className="bg-white border-b border-slate-200 px-4 py-2.5 flex items-center justify-between gap-3 md:hidden">
          <div className="flex items-center gap-2 text-xs text-slate-700 min-w-0">
            <Smartphone className="w-4 h-4 text-teal-600 shrink-0" />
            <span className="truncate font-medium">
              ติดตั้งแอปลงมือถือ Android ใช้งานแบบออฟไลน์
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              if (isInstallable) {
                install();
              } else {
                setShowAndroidModal(true);
              }
            }}
            className="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            ติดตั้งแอป
          </button>
        </div>
      )}

      {/* Global batch processing banner */}
      {isProcessingBatch && (
        <div className="bg-teal-600 text-white text-xs sm:text-sm font-medium py-2 px-4 text-center">
          กำลังตรวจจับขอบเอกสารและประมวลผลภาพความละเอียดสูง...
        </div>
      )}

      {activeDoc ? (
        <DocumentWorkspace
          document={activeDoc}
          pages={activePages}
          selectedPageId={selectedPageId}
          isProcessingBatch={isProcessingBatch}
          onSelectPage={(id) => setSelectedPageId(id)}
          onBackToLibrary={() => {
            setActiveDocId(null);
            setSelectedPageId(null);
          }}
          onRenameDocument={handleRenameDocument}
          onOpenCameraForDoc={() => {
            setCameraTargetDocId(activeDoc.id);
            setShowCameraModal(true);
          }}
          onAddFilesToDoc={(files) => handleUploadFiles(files, activeDoc.id)}
          onOpenPageEditor={(page, initialTab) =>
            setEditingPageState({ page, initialTab })
          }
          onQuickFilterPage={handleQuickFilterPage}
          onRotatePage90={handleRotatePage90}
          onApplyStyleToAll={handleApplyStyleToAll}
          onMovePage={handleMovePage}
          onDeletePage={handleDeletePage}
          onOpenPdfExport={() => setPdfExportDocId(activeDoc.id)}
        />
      ) : (
        <DocumentLibrary
          documents={documents}
          pagesByDoc={pagesByDoc}
          isLoading={isLoading}
          onOpenDocument={(docId) => {
            setActiveDocId(docId);
            setSelectedPageId(pagesByDoc[docId]?.[0]?.id ?? null);
          }}
          onOpenCamera={() => {
            setCameraTargetDocId(null);
            setShowCameraModal(true);
          }}
          onUploadFiles={(files) => handleUploadFiles(files, null)}
          onQuickExportPdf={(docId) => setPdfExportDocId(docId)}
          onDeleteDocument={handleDeleteDocument}
        />
      )}

      {/* Camera Modal */}
      {showCameraModal && (
        <CameraCaptureModal
          onClose={() => setShowCameraModal(false)}
          onConfirmCaptures={(blobs) => {
            setShowCameraModal(false);
            ingestBlobsIntoDocument(blobs, cameraTargetDocId);
          }}
          onFallbackFileUpload={(files) => {
            handleUploadFiles(files, cameraTargetDocId);
          }}
        />
      )}

      {/* 4-Corner Perspective & Filter Editor Modal */}
      {editingPageState && (
        <PageEditorModal
          page={editingPageState.page}
          initialTab={editingPageState.initialTab}
          onClose={() => setEditingPageState(null)}
          onSavePage={handleSaveEditedPage}
        />
      )}

      {/* High-Res PDF Export Modal */}
      {exportDoc && exportPages.length > 0 && (
        <PdfExportModal
          document={exportDoc}
          pages={exportPages}
          onClose={() => setPdfExportDocId(null)}
        />
      )}

      {/* Android / PWA Install & APK Packaging Modal */}
      {showAndroidModal && (
        <AndroidInstallModal
          isInstallable={isInstallable}
          isIOS={isIOS}
          onInstallNativePrompt={install}
          onClose={() => setShowAndroidModal(false)}
        />
      )}

      {/* Offline Status Banner */}
      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>โหมดออฟไลน์ — ใช้งานเอกสารที่บันทึกไว้ได้ตามปกติ</span>
        </div>
      )}
    </div>
  );
}
