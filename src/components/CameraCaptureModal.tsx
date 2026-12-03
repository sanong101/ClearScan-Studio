import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Grid3X3,
  ImagePlus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { canvasToBlob } from '../lib/scannerEngine';

interface CapturedShot {
  id: string;
  blob: Blob;
  previewUrl: string;
}

interface CameraCaptureModalProps {
  onClose: () => void;
  onConfirmCaptures: (blobs: Blob[]) => void;
  onFallbackFileUpload: (files: FileList | File[]) => void;
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  onClose,
  onConfirmCaptures,
  onFallbackFileUpload,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [flashEffect, setFlashEffect] = useState(false);
  const [shots, setShots] = useState<CapturedShot[]>([]);
  const [resolutionLabel, setResolutionLabel] = useState<string>('');

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const startCamera = useCallback(
    async (deviceId?: string) => {
      stopStream();
      setIsInitializing(true);
      setCameraError(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('เบราว์เซอร์นี้ไม่รองรับการเข้าถึงกล้องโดยตรง กรุณาใช้วิธีนำเข้ารูปภาพแทน');
        setIsInitializing(false);
        return;
      }

      try {
        const videoConstraints: MediaTrackConstraints = deviceId
          ? {
              deviceId: { exact: deviceId },
              width: { ideal: 3840 },
              height: { ideal: 2160 },
            }
          : {
              facingMode: { ideal: 'environment' },
              width: { ideal: 3840 },
              height: { ideal: 2160 },
            };

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const track = stream.getVideoTracks()[0];
        const settings = track.getSettings();
        if (settings.width && settings.height) {
          setResolutionLabel(`${settings.width} × ${settings.height}`);
        }

        const allDevices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = allDevices.filter((d) => d.kind === 'videoinput');
        setDevices(videoDevices);
        if (!deviceId && settings.deviceId) {
          setSelectedDeviceId(settings.deviceId);
        }
      } catch (err) {
        const message =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'ไม่ได้รับอนุญาตให้เข้าถึงกล้อง กรุณาอนุญาตการใช้กล้องในเบราว์เซอร์หรือนำเข้ารูปภาพจากเครื่อง'
            : 'ไม่พบกล้องหรือกล้องถูกใช้งานอยู่ กรุณานำเข้ารูปภาพจากเครื่องแทน';
        setCameraError(message);
      } finally {
        setIsInitializing(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    startCamera();
    return () => {
      stopStream();
    };
  }, [startCamera, stopStream]);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      shots.forEach((s) => URL.revokeObjectURL(s.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCapture = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    setFlashEffect(true);
    setTimeout(() => setFlashEffect(false), 160);

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await canvasToBlob(canvas, 'image/jpeg', 0.96);
    const previewUrl = URL.createObjectURL(blob);

    setShots((prev) => [
      ...prev,
      { id: crypto.randomUUID(), blob, previewUrl },
    ]);
  };

  const handleRemoveShot = (id: string) => {
    setShots((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((s) => s.id !== id);
    });
  };

  const handleSwitchCamera = () => {
    if (devices.length < 2) return;
    const idx = devices.findIndex((d) => d.deviceId === selectedDeviceId);
    const next = devices[(idx + 1) % devices.length];
    setSelectedDeviceId(next.deviceId);
    startCamera(next.deviceId);
  };

  const handleFinish = () => {
    if (shots.length === 0) return;
    const blobs = shots.map((s) => s.blob);
    stopStream();
    onConfirmCaptures(blobs);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="กล้องสแกนเอกสาร"
    >
      <div className="bg-[#0B1120] text-white rounded-2xl w-full max-w-5xl h-[92vh] flex flex-col overflow-hidden border border-slate-800 shadow-2xl">
        {/* Top Control Bar */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <h2 className="text-sm sm:text-base font-semibold text-white">
              กล้องสแกนเอกสาร
            </h2>
            {resolutionLabel && (
              <span className="text-xs font-mono-tabular text-slate-400 hidden sm:inline">
                {resolutionLabel}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                showGrid
                  ? 'border-teal-500 bg-teal-500/15 text-teal-300'
                  : 'border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Grid3X3 className="w-4 h-4" />
              <span className="hidden sm:inline">เส้นเล็งเอกสาร</span>
            </button>

            {devices.length > 1 && (
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span className="hidden sm:inline">สลับกล้อง</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                stopStream();
                onClose();
              }}
              aria-label="ปิดกล้อง"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Viewfinder */}
        <div className="flex-1 min-h-0 relative bg-black flex items-center justify-center overflow-hidden">
          {cameraError ? (
            <div className="max-w-md mx-auto p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-slate-800 text-slate-300 flex items-center justify-center mx-auto">
                <Camera className="w-6 h-6" />
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">{cameraError}</p>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => startCamera()}
                  className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-semibold text-white cursor-pointer"
                >
                  ลองเปิดกล้องอีกครั้ง
                </button>
                <label className="min-h-[40px] px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer">
                  <ImagePlus className="w-4 h-4" />
                  <span>นำเข้ารูปภาพแทน</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        stopStream();
                        onFallbackFileUpload(e.target.files);
                        onClose();
                      }
                    }}
                  />
                </label>
              </div>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-contain"
              />

              {isInitializing && (
                <div className="absolute inset-0 bg-slate-950/75 flex items-center justify-center text-sm text-slate-300">
                  กำลังเปิดกล้องความละเอียดสูง...
                </div>
              )}

              {/* Alignment Grid Overlay */}
              {showGrid && !isInitializing && (
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-6 sm:p-10">
                  <div className="w-full max-w-md aspect-[1/1.414] max-h-full border border-teal-400/50 rounded-lg relative">
                    <div className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-teal-400 rounded-tl" />
                    <div className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-teal-400 rounded-tr" />
                    <div className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-teal-400 rounded-bl" />
                    <div className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-teal-400 rounded-br" />
                  </div>
                </div>
              )}

              {/* Shutter flash feedback */}
              {flashEffect && (
                <div className="absolute inset-0 bg-white/75 pointer-events-none" />
              )}
            </>
          )}
        </div>

        {/* Bottom Shutter + Batch Strip */}
        <div className="px-4 sm:px-6 py-4 border-t border-slate-800 bg-[#0F172A] flex flex-col sm:flex-row items-center justify-between gap-4 shrink-0">
          {/* Captured shots thumbnail strip */}
          <div className="flex items-center gap-2 overflow-x-auto max-w-full sm:max-w-[55%] py-1">
            {shots.length === 0 ? (
              <span className="text-xs text-slate-400">
                กดปุ่มถ่ายภาพเพื่อสแกนทีละหน้า (รองรับถ่ายต่อเนื่องหลายหน้า)
              </span>
            ) : (
              shots.map((shot, idx) => (
                <div
                  key={shot.id}
                  className="relative w-12 h-16 rounded-md overflow-hidden border border-slate-700 shrink-0 group bg-slate-900"
                >
                  <img
                    src={shot.previewUrl}
                    alt={`หน้าที่ถ่าย ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveShot(shot.id)}
                    aria-label="ลบภาพนี้"
                    className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <span className="absolute bottom-0.5 right-1 text-[10px] font-mono-tabular text-white drop-shadow">
                    {idx + 1}
                  </span>
                </div>
              ))
            )}
          </div>

          {/* Shutter & Confirm buttons */}
          <div className="flex items-center gap-4 shrink-0">
            {!cameraError && (
              <button
                type="button"
                onClick={handleCapture}
                disabled={isInitializing}
                aria-label="ถ่ายภาพเอกสาร"
                className="w-16 h-16 rounded-full border-4 border-white bg-teal-600 hover:bg-teal-500 active:scale-95 transition-all flex items-center justify-center shadow-lg disabled:opacity-40 cursor-pointer"
              >
                <Camera className="w-6 h-6 text-white" />
              </button>
            )}

            <button
              type="button"
              onClick={handleFinish}
              disabled={shots.length === 0}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-sm font-bold inline-flex items-center gap-2 disabled:opacity-35 cursor-pointer whitespace-nowrap"
            >
              <Check className="w-4 h-4 text-teal-600" />
              <span>นำเข้า {shots.length} หน้า</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
