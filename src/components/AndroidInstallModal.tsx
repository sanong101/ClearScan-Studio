import React, { useState } from 'react';
import { Check, Copy, Download, Smartphone, X } from 'lucide-react';

interface AndroidInstallModalProps {
  isInstallable: boolean;
  isIOS: boolean;
  onInstallNativePrompt: () => Promise<boolean>;
  onClose: () => void;
}

export const AndroidInstallModal: React.FC<AndroidInstallModalProps> = ({
  isInstallable,
  isIOS,
  onInstallNativePrompt,
  onClose,
}) => {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const currentUrl =
    typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ติดตั้งแอปลงโทรศัพท์ Android"
    >
      <div className="bg-white rounded-2xl w-full max-w-lg border border-slate-200 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-teal-600" />
            <h2 className="text-base font-bold text-slate-900">
              ติดตั้งแอปลงโทรศัพท์ Android
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[76vh] overflow-y-auto text-sm text-slate-700">
          {isInstallable && (
            <div className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 space-y-3">
              <div className="font-semibold text-slate-900">
                ติดตั้งทันที (แนะนำ — ไม่ต้องโหลดไฟล์ APK)
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                แอปนี้รองรับระบบ PWA เต็มรูปแบบ สามารถติดตั้งลงหน้าจอมือถือ Android
                เพื่อเปิดใช้งานแบบเต็มจอและทำงานออฟไลน์ได้ทันที
              </p>
              <button
                type="button"
                onClick={async () => {
                  const ok = await onInstallNativePrompt();
                  if (ok) onClose();
                }}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>ติดตั้งลงมือถือทันที</span>
              </button>
            </div>
          )}

          {isIOS ? (
            <div className="space-y-2 p-4 rounded-xl border border-slate-200">
              <div className="font-semibold text-slate-900 text-xs">
                สำหรับ iPhone / iPad (Safari)
              </div>
              <ol className="list-decimal list-inside space-y-1 text-xs text-slate-600 leading-relaxed">
                <li>แตะปุ่ม <strong>แชร์ (Share)</strong> ที่แถบเครื่องมือ Safari</li>
                <li>เลือก <strong>เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)</strong></li>
              </ol>
            </div>
          ) : (
            <div className="space-y-2.5 p-4 rounded-xl border border-slate-200">
              <div className="font-semibold text-slate-900 text-xs">
                วิธีที่ 1: ติดตั้งลงมือถือ Android ผ่าน Chrome (ทำงานเหมือนแอปจริง)
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-600 leading-relaxed">
                <li>เปิดลิงก์แอปนี้บนเบราว์เซอร์ <strong>Google Chrome</strong> ในมือถือ Android</li>
                <li>แตะปุ่มเมนู <strong>จุด 3 จุด (⋮)</strong> มุมขวาบนของ Chrome</li>
                <li>เลือก <strong>ติดตั้งแอป (Install app)</strong> หรือ <strong>เพิ่มลงหน้าจอหลัก</strong></li>
              </ol>
            </div>
          )}

          <div className="space-y-2.5 p-4 rounded-xl border border-slate-200 bg-slate-50/70">
            <div className="font-semibold text-slate-900 text-xs">
              วิธีที่ 2: แปลงเป็นไฟล์ .APK เพื่อนำไปติดตั้ง (ผ่าน PWABuilder / Capacitor)
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              เนื่องจากระบบพัฒนาเว็บนี้ไม่มี Android SDK สำหรับคอมไพล์ไฟล์{' '}
              <span className="font-mono-tabular">.apk</span> โดยตรง
              คุณสามารถสร้างไฟล์ APK ได้ฟรีภายใน 1 นาทีโดย:
            </p>
            <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-600 leading-relaxed">
              <li>
                คัดลอก URL ของแอปนี้ (ควรใช้ Shared App URL ที่เผยแพร่แล้ว) ไปวางที่{' '}
                <span className="font-mono-tabular font-semibold text-slate-800">
                  pwabuilder.com
                </span>{' '}
                แล้วเลือก Package for Store → Android เพื่อดาวน์โหลดไฟล์{' '}
                <span className="font-mono-tabular">.apk</span>
              </li>
              <li>
                หรือดาวน์โหลดซอร์สโค้ดไปรันคำสั่ง{' '}
                <span className="font-mono-tabular bg-slate-200/70 px-1.5 py-0.5 rounded text-slate-800">
                  npx cap add android
                </span>{' '}
                แล้ว Build APK ใน Android Studio (เตรียมไฟล์{' '}
                <span className="font-mono-tabular">capacitor.config.json</span> ไว้ให้แล้ว)
              </li>
            </ol>

            {currentUrl && (
              <div className="pt-2 flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={currentUrl}
                  className="flex-1 min-h-[36px] px-2.5 py-1 text-xs font-mono-tabular bg-white border border-slate-200 rounded-lg text-slate-600"
                />
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-teal-600" />
                      <span>คัดลอกแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>คัดลอก URL</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            เข้าใจแล้ว
          </button>
        </div>
      </div>
    </div>
  );
};
