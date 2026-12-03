import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crop,
  Maximize2,
  RotateCcw,
  RotateCw,
  ScanLine,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  DEFAULT_ADJUSTMENTS,
  Point2D,
  QuadCorners,
  RotationDegrees,
  SCAN_FILTERS,
  ScanAdjustments,
  ScanFilterId,
  ScannedPage,
} from '../types/scanner';
import {
  applyScanFilter,
  detectDocumentQuad,
  getDefaultQuad,
  loadImageFromBlob,
  processPagePipeline,
  warpDocumentPerspective,
} from '../lib/scannerEngine';

interface PageEditorModalProps {
  page: ScannedPage;
  initialTab: 'crop' | 'enhance';
  onClose: () => void;
  onSavePage: (updatedPage: ScannedPage) => Promise<void>;
}

export const PageEditorModal: React.FC<PageEditorModalProps> = ({
  page,
  initialTab,
  onClose,
  onSavePage,
}) => {
  const [activeTab, setActiveTab] = useState<'crop' | 'enhance'>(initialTab);
  const [corners, setCorners] = useState<QuadCorners>(page.corners);
  const [filter, setFilter] = useState<ScanFilterId>(page.filter);
  const [adjustments, setAdjustments] = useState<ScanAdjustments>(page.adjustments);
  const [rotation, setRotation] = useState<RotationDegrees>(page.rotation);

  const [srcImage, setSrcImage] = useState<HTMLImageElement | null>(null);
  const [srcUrl, setSrcUrl] = useState<string | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Dragging state for 4-corner quad
  const cropBoxRef = useRef<HTMLDivElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [activeHandle, setActiveHandle] = useState<number | null>(null); // 0..3 corners

  // Load original image for interactive cropping & preview rendering
  useEffect(() => {
    let mounted = true;
    const url = URL.createObjectURL(page.originalBlob);
    setSrcUrl(url);

    loadImageFromBlob(page.originalBlob).then((img) => {
      if (mounted) setSrcImage(img);
    });

    return () => {
      mounted = false;
      URL.revokeObjectURL(url);
    };
  }, [page.originalBlob]);

  // Fast medium-res warped canvas cache when switching to 'enhance' tab
  const warpedPreviewCanvas = useMemo(() => {
    if (!srcImage || activeTab !== 'enhance') return null;
    return warpDocumentPerspective(srcImage, corners, rotation, 1080);
  }, [srcImage, corners, rotation, activeTab]);

  // Apply filter & adjustments live onto warped preview canvas
  useEffect(() => {
    if (!warpedPreviewCanvas || activeTab !== 'enhance') return;
    const filtered = applyScanFilter(warpedPreviewCanvas, filter, adjustments);
    setPreviewDataUrl(filtered.toDataURL('image/jpeg', 0.9));
  }, [warpedPreviewCanvas, filter, adjustments, activeTab]);

  // Draw magnifying loupe when dragging a corner handle
  useEffect(() => {
    if (activeHandle === null || !srcImage || !loupeCanvasRef.current) return;
    const canvas = loupeCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = corners[activeHandle];
    const size = 112;
    canvas.width = size;
    canvas.height = size;

    const srcX = pt.x * srcImage.naturalWidth;
    const srcY = pt.y * srcImage.naturalHeight;
    const sampleRadius = Math.max(24, Math.min(srcImage.naturalWidth, srcImage.naturalHeight) * 0.065);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(
      srcImage,
      srcX - sampleRadius,
      srcY - sampleRadius,
      sampleRadius * 2,
      sampleRadius * 2,
      0,
      0,
      size,
      size
    );

    // Precision crosshair
    ctx.strokeStyle = '#14b8a6';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 5, 0, Math.PI * 2);
    ctx.stroke();
  }, [activeHandle, corners, srcImage]);

  const updateCornerFromPointer = useCallback(
    (clientX: number, clientY: number, handleIdx: number) => {
      const box = cropBoxRef.current;
      if (!box) return;
      const rect = box.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const nx = Math.max(0.004, Math.min(0.996, (clientX - rect.left) / rect.width));
      const ny = Math.max(0.004, Math.min(0.996, (clientY - rect.top) / rect.height));

      setCorners((prev) => {
        const next: QuadCorners = [
          { ...prev[0] },
          { ...prev[1] },
          { ...prev[2] },
          { ...prev[3] },
        ];
        next[handleIdx] = { x: nx, y: ny };
        return next;
      });
    },
    []
  );

  useEffect(() => {
    if (activeHandle === null) return;

    const onPointerMove = (e: PointerEvent) => {
      e.preventDefault();
      updateCornerFromPointer(e.clientX, e.clientY, activeHandle);
    };
    const onPointerUp = () => {
      setActiveHandle(null);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [activeHandle, updateCornerFromPointer]);

  const handleAutoDetect = () => {
    if (!srcImage) return;
    setCorners(detectDocumentQuad(srcImage));
  };

  const handleFullFrame = () => {
    setCorners(getDefaultQuad(0.005));
  };

  const handleRotate90 = () => {
    setRotation((prev) => (((prev + 90) % 360) as RotationDegrees));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const result = await processPagePipeline({
        originalBlob: page.originalBlob,
        corners,
        filter,
        adjustments,
        rotation,
        maxOutputDim: 3200,
      });

      await onSavePage({
        ...page,
        updatedAt: Date.now(),
        corners,
        filter,
        adjustments,
        rotation,
        processedBlob: result.processedBlob,
        thumbnailBlob: result.thumbnailBlob,
        originalWidth: result.originalWidth,
        originalHeight: result.originalHeight,
        outputWidth: result.outputWidth,
        outputHeight: result.outputHeight,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const polygonPointsPercent = corners
    .map((p) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`)
    .join(' ');

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="แก้ไขมุมมองและฟิลเตอร์เอกสาร"
    >
      <div className="bg-white rounded-2xl w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 bg-white shrink-0">
          <div className="flex items-center gap-2 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('crop')}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'crop'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Crop className="w-4 h-4 text-teal-600" />
              <span>1. ปรับขอบ 4 มุม</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('enhance')}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'enhance'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 text-teal-600" />
              <span>2. ฟิลเตอร์และสี</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">ยกเลิก</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{isSaving ? 'กำลังประมวลผล...' : 'บันทึกความละเอียดสูง'}</span>
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
          {/* Dark Inspection Canvas */}
          <div className="flex-1 min-h-0 bg-[#0F172A] relative flex items-center justify-center p-4 sm:p-8 overflow-hidden select-none">
            {activeTab === 'crop' ? (
              srcUrl && srcImage ? (
                <div
                  ref={cropBoxRef}
                  className="relative inline-block max-w-full max-h-full"
                  style={{
                    aspectRatio: `${srcImage.naturalWidth} / ${srcImage.naturalHeight}`,
                    maxHeight: '100%',
                  }}
                >
                  <img
                    src={srcUrl}
                    alt="ต้นฉบับสำหรับตัดขอบ 4 มุม"
                    draggable={false}
                    referrerPolicy="no-referrer"
                    className="block w-full h-full object-contain pointer-events-none select-none"
                  />

                  {/* SVG Darkened Outside Mask + Crisp Quad Border */}
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                  >
                    <defs>
                      <mask id="doc-quad-mask">
                        <rect x="0" y="0" width="100" height="100" fill="white" />
                        <polygon points={polygonPointsPercent} fill="black" />
                      </mask>
                    </defs>
                    <rect
                      x="0"
                      y="0"
                      width="100"
                      height="100"
                      fill="rgba(2, 6, 23, 0.58)"
                      mask="url(#doc-quad-mask)"
                    />
                    <polygon
                      points={polygonPointsPercent}
                      fill="none"
                      stroke="#14b8a6"
                      strokeWidth="0.45"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>

                  {/* 4 Interactive Corner Handles (44x44px hitboxes) */}
                  {corners.map((pt: Point2D, idx: number) => (
                    <button
                      key={idx}
                      type="button"
                      aria-label={`มุมที่ ${idx + 1}`}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setActiveHandle(idx);
                      }}
                      style={{
                        left: `${pt.x * 100}%`,
                        top: `${pt.y * 100}%`,
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing focus:outline-none group"
                    >
                      <span
                        className={`w-5 h-5 rounded-full border-2 border-white shadow-md transition-transform ${
                          activeHandle === idx
                            ? 'bg-teal-400 scale-125'
                            : 'bg-teal-600 group-hover:scale-110'
                        }`}
                      />
                    </button>
                  ))}

                  {/* Precision Zoom Loupe while dragging */}
                  {activeHandle !== null && (
                    <div
                      className={`absolute top-3 ${
                        corners[activeHandle].x < 0.5 ? 'right-3' : 'left-3'
                      } w-28 h-28 rounded-full overflow-hidden border-2 border-teal-400 shadow-2xl pointer-events-none bg-slate-900 z-20`}
                    >
                      <canvas ref={loupeCanvasRef} className="w-full h-full block" />
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-slate-400 text-sm">กำลังโหลดภาพต้นฉบับ...</div>
              )
            ) : previewDataUrl ? (
              <img
                src={previewDataUrl}
                alt="ตัวอย่างหลังปรับฟิลเตอร์"
                referrerPolicy="no-referrer"
                className="max-w-full max-h-full object-contain bg-white shadow-2xl"
              />
            ) : (
              <div className="text-slate-400 text-sm">กำลังปรับมุมมองภาพ...</div>
            )}
          </div>

          {/* Right Control Sidebar */}
          <aside className="w-full lg:w-80 border-t lg:border-t-0 lg:border-l border-slate-200 bg-white p-5 overflow-y-auto shrink-0 space-y-6">
            {activeTab === 'crop' ? (
              <>
                <div className="space-y-1.5">
                  <h2 className="text-sm font-bold text-slate-900">
                    ปรับแก้ความเอียงและตัดขอบ
                  </h2>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    ลากจุดสีเขียวทั้ง 4 มุมให้ตรงกับมุมกระดาษ ระบบจะดึงภาพให้ตรงเป็นสี่เหลี่ยมมุมฉากอัตโนมัติ
                  </p>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={handleAutoDetect}
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ScanLine className="w-4 h-4 text-teal-600" />
                    <span>ตรวจจับขอบ 4 มุมอัตโนมัติ</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleFullFrame}
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Maximize2 className="w-4 h-4 text-slate-600" />
                    <span>ขยายกรอบเต็มภาพ</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRotate90}
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RotateCw className="w-4 h-4 text-slate-600" />
                    <span>หมุนเอกสาร 90° ({rotation}°)</span>
                  </button>
                </div>

                <div className="pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setActiveTab('enhance')}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    ถัดไป: เลือกฟิลเตอร์ความคมชัด
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">
                      โหมดฟิลเตอร์สแกน
                    </h2>
                    <button
                      type="button"
                      onClick={handleRotate90}
                      className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>หมุน {rotation}°</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {SCAN_FILTERS.map((preset) => {
                      const active = filter === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setFilter(preset.id)}
                          className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                            active
                              ? 'border-teal-600 bg-teal-50/50'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900">
                            {preset.label}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                            {preset.description}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Fine-Tune Sliders */}
                <div className="pt-4 border-t border-slate-200 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-900">
                      ปรับแต่งเพิ่มเติม
                    </h3>
                    <button
                      type="button"
                      onClick={() => setAdjustments(DEFAULT_ADJUSTMENTS)}
                      className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>รีเซ็ต</span>
                    </button>
                  </div>

                  <label className="block space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-700 font-medium">ความสว่าง</span>
                      <span className="font-mono-tabular text-slate-500">
                        {adjustments.brightness > 0
                          ? `+${adjustments.brightness}`
                          : adjustments.brightness}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-40}
                      max={40}
                      step={2}
                      value={adjustments.brightness}
                      onChange={(e) =>
                        setAdjustments((prev) => ({
                          ...prev,
                          brightness: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-teal-600 cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-700 font-medium">ความคมชัด (Contrast)</span>
                      <span className="font-mono-tabular text-slate-500">
                        {adjustments.contrast > 0
                          ? `+${adjustments.contrast}`
                          : adjustments.contrast}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-40}
                      max={40}
                      step={2}
                      value={adjustments.contrast}
                      onChange={(e) =>
                        setAdjustments((prev) => ({
                          ...prev,
                          contrast: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-teal-600 cursor-pointer"
                    />
                  </label>

                  {filter !== 'bw' && (
                    <label className="block space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-700 font-medium">ความคมเส้น (Sharpness)</span>
                        <span className="font-mono-tabular text-slate-500">
                          {adjustments.sharpness}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={adjustments.sharpness}
                        onChange={(e) =>
                          setAdjustments((prev) => ({
                            ...prev,
                            sharpness: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-teal-600 cursor-pointer"
                      />
                    </label>
                  )}
                </div>
              </>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
};
