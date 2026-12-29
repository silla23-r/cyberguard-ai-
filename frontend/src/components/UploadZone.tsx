"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  FileCheck,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  UserX,
  X,
  ArrowRight,
  ExternalLink,
  ImagePlus,
  Download,
} from "lucide-react";
import { simulateWhatsAppMessage, blockWhatsAppFraudster } from "@/lib/api";
import { getOrCreateDeviceId } from "@/lib/guardianPush";
import {
  buildWhatsAppScanMessage,
  copyEverythingAndOpenWhatsApp,
  dataUrlsToFiles,
  ImportedPhotoData,
  PreparedPhotoBundle,
  WhatsAppShareOutcome,
} from "@/lib/whatsappShare";
import { AnalysisResponse, UploadMetadata, UploadModality } from "@/lib/types";
import { getTranslation } from "@/lib/translations";

interface UploadZoneProps {
  onAnalyze: (formData: FormData, meta: UploadMetadata) => void;
  isLoading: boolean;
  selectedLang: string;
  onAnalysisResult?: (data: AnalysisResponse, meta: UploadMetadata) => void;
  onOpenFullResult?: () => void;
  photos?: File[];
  onPhotosChange?: (files: File[]) => void;
  preparedPhotoBundle?: PreparedPhotoBundle | null;
}

async function createImageThumbnail(file: File): Promise<string | null> {
  try {
    const objectUrl = URL.createObjectURL(file);
    return await new Promise((resolve) => {
      const img = new window.Image();
      img.onload = () => {
        try {
          const maxDim = 112;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.65));
        } catch {
          resolve(null);
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(null);
      };
      img.src = objectUrl;
    });
  } catch {
    return null;
  }
}

const WA_PRESETS = {
  kyc: "URGENT: Your SBI YONO Account will be blocked today due to pending KYC verification. Please click here immediately to update PAN card: http://sbi-kyc-verify-portal.in/login or call officer at +919876543210",
  electricity:
    "Dear Consumer, Electricity power will be disconnected tonight at 9:30 PM from electricity office because your previous month bill was not updated. Please immediately contact our officer at +919876543210 or pay to bescom@okaxis",
  arrest:
    "CBI OFFICER R.K. SHARMA: A parcel sent to Cambodia under your Aadhaar number contains 5 fake passports and 150 grams of MDMA. Supreme Court has issued an arrest warrant. Do not disconnect this video call or local police will reach your house in 15 minutes.",
  apk: "TRAFFIC NOTICE: Pending e-Challan Rs. 2,000 against vehicle DL-09. Download and open RTO_eChallan_Pay.apk immediately and allow Install Unknown Apps, or share your AnyDesk code with inspector at +919876543210.",
};

export const UploadZone: React.FC<UploadZoneProps> = ({
  onAnalyze,
  isLoading,
  selectedLang,
  onAnalysisResult,
  onOpenFullResult,
  photos,
  onPhotosChange,
  preparedPhotoBundle,
}) => {
  const t = getTranslation(selectedLang);
  const [activeTab, setActiveTab] = useState<"image" | "audio" | "apk" | "text" | "whatsapp">("image");
  const [localImageFiles, setLocalImageFiles] = useState<File[]>([]);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [apkFile, setApkFile] = useState<File | null>(null);
  const [textInput, setTextInput] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  const imageFiles = photos ?? localImageFiles;
  const updateImageFiles = (next: File[]) => {
    setLocalImageFiles(next);
    onPhotosChange?.(next);
  };

  // WhatsApp Simulator + Direct WhatsApp Web Share State
  const [waInput, setWaInput] = useState("");
  const [waSending, setWaSending] = useState(false);
  const [waChat, setWaChat] = useState<{
    userText: string;
    botReply: string;
    isDanger: boolean;
    result?: AnalysisResponse;
  } | null>(null);
  const [isBlocked, setIsBlocked] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [waShareFeedback, setWaShareFeedback] = useState<WhatsAppShareOutcome | null>(null);
  const [waSharing, setWaSharing] = useState(false);
  const [importedBanner, setImportedBanner] = useState<{
    photoCount: number;
    hasText: boolean;
    sourceChat?: string;
  } | null>(null);

  useEffect(() => {
    const applyImported = (payload: {
      text?: string;
      photos?: ImportedPhotoData[];
      sourceChat?: string;
    }) => {
      const importedText = String(payload.text || "").trim();
      const importedPhotos = Array.isArray(payload.photos) ? dataUrlsToFiles(payload.photos) : [];
      if (!importedText && importedPhotos.length === 0) return;

      if (importedText) {
        setWaInput(importedText);
        setTextInput(importedText);
      }
      if (importedPhotos.length > 0) {
        updateImageFiles(importedPhotos);
      }
      setActiveTab(importedPhotos.length > 0 && !importedText ? "image" : "whatsapp");
      setImportedBanner({
        photoCount: importedPhotos.length,
        hasText: Boolean(importedText),
        sourceChat: payload.sourceChat || undefined,
      });
    };

    const onWindowMessage = (event: MessageEvent) => {
      if (typeof window === "undefined" || event.origin !== window.location.origin) return;
      const d = event.data;
      if (d && d.source === "cyberguard-extension" && d.type === "CG_WA_IMPORT" && d.payload) {
        applyImported(d.payload);
        try {
          window.postMessage(
            { source: "cyberguard-webapp", type: "CG_WA_IMPORT_ACK" },
            window.location.origin
          );
        } catch {
          // Ignore ack failure
        }
      }
    };

    window.addEventListener("message", onWindowMessage);

    try {
      const params = new URLSearchParams(window.location.search);
      const qText = params.get("wa_text");
      if (qText) {
        applyImported({ text: qText });
      }
      window.postMessage(
        { source: "cyberguard-webapp", type: "CG_WEBAPP_READY" },
        window.location.origin
      );
    } catch {
      // Ignore query/bridge startup errors
    }

    return () => {
      window.removeEventListener("message", onWindowMessage);
    };
  }, []);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const waPhotoInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const apkInputRef = useRef<HTMLInputElement>(null);
  const [loadingApkPreset, setLoadingApkPreset] = useState<string | null>(null);

  const handleBlockFraudster = async () => {
    if (!waChat) return;
    setBlocking(true);
    try {
      await blockWhatsAppFraudster("whatsapp:+919876543210", waChat.userText);
      setIsBlocked(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert("Block action error: " + msg);
    } finally {
      setBlocking(false);
    }
  };

  const handleSelectApkPreset = async (filename: string) => {
    setLoadingApkPreset(filename);
    try {
      const resp = await fetch(`/samples/${filename}`);
      if (!resp.ok) {
        throw new Error(`Could not load sample APK (${resp.status})`);
      }
      const blob = await resp.blob();
      const file = new File([blob], filename, {
        type: "application/vnd.android.package-archive",
      });
      setApkFile(file);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert("Sample APK load error: " + msg);
    } finally {
      setLoadingApkPreset(null);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>, target: "image" | "audio" | "apk") => {
    e.preventDefault();
    setIsDragging(false);
    const droppedList = Array.from(e.dataTransfer.files || []);
    if (droppedList.length === 0) return;
    if (target === "image") {
      updateImageFiles([...imageFiles, ...droppedList.filter((f) => f.type.startsWith("image/"))]);
    } else if (target === "audio") {
      setAudioFile(droppedList[0]);
    } else if (target === "apk") {
      setApkFile(droppedList[0]);
    }
  };

  const handleSubmit = async () => {
    const primaryImage = imageFiles[0] || null;
    if (!primaryImage && !audioFile && !apkFile && !textInput.trim()) {
      alert("Please upload a screenshot, audio file, APK file, or paste a message.");
      return;
    }

    const formData = new FormData();
    if (primaryImage) formData.append("image", primaryImage);
    if (audioFile) formData.append("audio", audioFile);
    if (apkFile) formData.append("apk_file", apkFile);
    if (textInput.trim()) formData.append("text", textInput.trim());
    formData.append("language", selectedLang);
    const deviceId = getOrCreateDeviceId();
    if (deviceId) formData.append("device_id", deviceId);

    const attachedNames: string[] = [];
    if (imageFiles.length === 1) attachedNames.push(imageFiles[0].name);
    else if (imageFiles.length > 1) attachedNames.push(`${imageFiles[0].name} (+${imageFiles.length - 1} photos)`);
    if (audioFile) attachedNames.push(audioFile.name);
    if (apkFile) attachedNames.push(apkFile.name);

    const modalCount =
      (primaryImage ? 1 : 0) + (audioFile ? 1 : 0) + (apkFile ? 1 : 0) + (textInput.trim() ? 1 : 0);
    let inputType: UploadModality = "text";
    if (modalCount > 1) {
      inputType = "multimodal";
    } else if (apkFile) {
      inputType = "apk";
    } else if (primaryImage) {
      inputType = "image";
    } else if (audioFile) {
      inputType = "audio";
    }

    const trimmedText = textInput.trim();
    const textSnippet = trimmedText.length > 72 ? trimmedText.slice(0, 72) + "..." : trimmedText;
    const inputLabel = attachedNames.length > 0 ? attachedNames.join(" + ") : textSnippet || "Submission";
    const totalPhotoBytes = imageFiles.reduce((acc, f) => acc + f.size, 0);
    const totalBytes = totalPhotoBytes + (audioFile?.size || 0) + (apkFile?.size || 0) || undefined;
    const previewThumbnail = primaryImage ? await createImageThumbnail(primaryImage) : null;

    onAnalyze(formData, {
      inputType,
      inputLabel,
      fileSizeBytes: totalBytes,
      previewThumbnail,
    });
  };

  const handleWhatsAppSend = async () => {
    if (!waInput.trim()) {
      alert("Please enter or select a message to forward to the WhatsApp bot.");
      return;
    }

    setIsBlocked(false);
    setWaShareFeedback(null);
    setWaSending(true);
    try {
      const res = await simulateWhatsAppMessage(
        waInput.trim(),
        selectedLang,
        getOrCreateDeviceId()
      );
      const isDanger = (res.verdict?.risk_score || 0) >= 40 || res.verdict?.severity === "DANGER";
      const analysisPayload: AnalysisResponse | undefined = res.verdict
        ? {
            session_id: "WA-" + Date.now().toString(36).toUpperCase(),
            verdict: res.verdict,
            evidence: res.evidence || {
              extracted_urls: [],
              upi_vpas: [],
              phone_numbers: [],
              urgency_signals: [],
            },
            threat_intel: {
              is_domain_suspicious: false,
              virustotal_malicious_count: 0,
              is_blacklisted_domain: false,
              upi_vpa_suspicious: false,
              upi_vpa_reasons: [],
              redirect_chains: [],
            },
            coercion: undefined,
            report_pdf_url: res.report_pdf_url,
            audio_advisory_url: res.audio_advisory_url,
            steps: res.steps || [],
          }
        : undefined;

      setWaChat({
        userText: waInput.trim(),
        botReply: res.whatsapp_rendered_reply || "Threat analysis completed.",
        isDanger,
        result: analysisPayload,
      });

      if (onAnalysisResult && analysisPayload) {
        const msgText = waInput.trim();
        onAnalysisResult(analysisPayload, {
          inputType: "whatsapp",
          inputLabel: msgText.length > 72 ? msgText.slice(0, 72) + "..." : msgText,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert("WhatsApp bot error: " + msg);
    } finally {
      setWaSending(false);
    }
  };

  const handleOpenWhatsAppWeb = async () => {
    const messageBody = waInput.trim() || waChat?.userText || textInput.trim();
    const hasContent = Boolean(messageBody || imageFiles.length > 0 || waChat);

    setWaSharing(true);
    try {
      const appUrl = typeof window !== "undefined" ? window.location.origin : undefined;
      const fullText = hasContent
        ? buildWhatsAppScanMessage({
            messageText: messageBody,
            botReply: waChat?.botReply,
            result: waChat?.result || null,
            photoCount: imageFiles.length,
            appUrl,
          })
        : "";

      const outcome = await copyEverythingAndOpenWhatsApp({
        text: fullText,
        photos: imageFiles,
        preparedBundle: preparedPhotoBundle,
      });
      setWaShareFeedback(outcome);
    } finally {
      setWaSharing(false);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const pastedImages: File[] = [];
    for (const item of items) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const f = item.getAsFile();
        if (f) pastedImages.push(f);
      }
    }
    if (pastedImages.length > 0) {
      updateImageFiles([...imageFiles, ...pastedImages]);
    }
  };

  const tabClass = (active: boolean) =>
    `min-h-[44px] px-5 rounded-[8px] font-medium text-sm border-0 cursor-pointer transition ${
      active
        ? "bg-[#101828] text-white"
        : "bg-transparent text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB]"
    }`;

  return (
    <section
      id="scan-section"
      onPaste={handlePaste}
      className="border border-[#E4E7EC] rounded-[12px] bg-white p-3 flex flex-col gap-3 shadow-[0_12px_32px_rgba(16,24,40,0.06)]"
    >
      {/* Tab Pills */}
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Evidence type">
        <button type="button" role="tab" aria-selected={activeTab === "image"} onClick={() => setActiveTab("image")} className={tabClass(activeTab === "image")}>
          {t.upload.tabImage}
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "audio"} onClick={() => setActiveTab("audio")} className={tabClass(activeTab === "audio")}>
          {t.upload.tabAudio}
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "apk"} onClick={() => setActiveTab("apk")} className={tabClass(activeTab === "apk")}>
          {t.upload.tabApk}
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "text"} onClick={() => setActiveTab("text")} className={tabClass(activeTab === "text")}>
          {t.upload.tabText}
        </button>
        <button type="button" role="tab" aria-selected={activeTab === "whatsapp"} onClick={() => setActiveTab("whatsapp")} className={tabClass(activeTab === "whatsapp")}>
          {t.upload.tabWhatsapp}
        </button>
      </div>

      {/* Tab 1: Image / QR (supports single or multiple photos) */}
      {activeTab === "image" && (
        <>
          <input
            type="file"
            ref={fileInputRef}
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const selected = Array.from(e.target.files || []);
              if (selected.length > 0) updateImageFiles(selected);
            }}
          />
          <div
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => handleDrop(e, "image")}
            className={`border border-dashed rounded-[8px] py-14 px-6 text-center flex flex-col gap-3 items-center justify-center cursor-pointer transition ${
              isDragging ? "border-[#1D4ED8] bg-blue-50/40" : "border-[#98A2B3] bg-white hover:bg-[#FAFAFB]"
            }`}
          >
            <strong className="font-semibold text-[#101828] text-[15px]">{t.upload.dropImagePrompt}</strong>
            <span className="text-[#475467] text-[13px]">{t.upload.dropImageHint}</span>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              className="min-h-[44px] px-5 rounded-[8px] font-medium text-sm bg-white text-[#101828] border border-[#D0D5DD] hover:border-[#98A2B3] hover:bg-[#F9FAFB] cursor-pointer transition mt-1"
            >
              {imageFiles.length > 0 ? t.upload.changeFile : t.upload.chooseFile}
            </button>

            {imageFiles.length > 0 && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="mt-2 flex flex-wrap items-center justify-center gap-2"
              >
                {imageFiles.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[8px] bg-[#FAFAFB] border border-[#E4E7EC] text-xs font-mono text-[#101828]"
                  >
                    <FileCheck className="w-4 h-4 text-[#027A48] shrink-0" />
                    <span className="truncate max-w-[200px]">{f.name}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${f.name}`}
                      onClick={() => updateImageFiles(imageFiles.filter((_, i) => i !== idx))}
                      className="text-[#475467] hover:text-[#101828] p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Tab 2: Call recording */}
      {activeTab === "audio" && (
        <>
          <input
            type="file"
            ref={audioInputRef}
            accept="audio/*"
            className="hidden"
            onChange={(e) => setAudioFile(e.target.files?.[0] || null)}
          />
          <div
            onClick={() => audioInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => handleDrop(e, "audio")}
            className={`border border-dashed rounded-[8px] py-14 px-6 text-center flex flex-col gap-3 items-center justify-center cursor-pointer transition ${
              isDragging ? "border-[#1D4ED8] bg-blue-50/40" : "border-[#98A2B3] bg-white hover:bg-[#FAFAFB]"
            }`}
          >
            <strong className="font-semibold text-[#101828] text-[15px]">{t.upload.dropAudioPrompt}</strong>
            <span className="text-[#475467] text-[13px]">{t.upload.dropAudioHint}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                audioInputRef.current?.click();
              }}
              className="min-h-[44px] px-5 rounded-[8px] font-medium text-sm bg-white text-[#101828] border border-[#D0D5DD] hover:border-[#98A2B3] hover:bg-[#F9FAFB] cursor-pointer transition mt-1"
            >
              {audioFile ? t.upload.changeFile : t.upload.chooseFile}
            </button>
            {audioFile && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="mt-1 inline-flex items-center gap-2 px-3 py-1.5 rounded-[8px] bg-[#FAFAFB] border border-[#E4E7EC] text-xs font-mono text-[#101828]"
              >
                <FileCheck className="w-4 h-4 text-[#027A48] shrink-0" />
                <span className="truncate max-w-[240px]">{audioFile.name}</span>
                <button
                  type="button"
                  aria-label="Remove audio file"
                  onClick={() => setAudioFile(null)}
                  className="text-[#475467] hover:text-[#101828] p-0.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* Tab 3: Android APK / File */}
      {activeTab === "apk" && (
        <div className="flex flex-col gap-3">
          <input
            type="file"
            ref={apkInputRef}
            accept=".apk,application/vnd.android.package-archive"
            className="hidden"
            onChange={(e) => setApkFile(e.target.files?.[0] || null)}
          />
          <div
            onClick={() => apkInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => handleDrop(e, "apk")}
            className={`border border-dashed rounded-[8px] py-14 px-6 text-center flex flex-col gap-3 items-center justify-center cursor-pointer transition ${
              isDragging ? "border-[#1D4ED8] bg-blue-50/40" : "border-[#98A2B3] bg-white hover:bg-[#FAFAFB]"
            }`}
          >
            <strong className="font-semibold text-[#101828] text-[15px]">{t.upload.dropApkPrompt}</strong>
            <span className="text-[#475467] text-[13px]">{t.upload.dropApkHint}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                apkInputRef.current?.click();
              }}
              className="min-h-[44px] px-5 rounded-[8px] font-medium text-sm bg-white text-[#101828] border border-[#D0D5DD] hover:border-[#98A2B3] hover:bg-[#F9FAFB] cursor-pointer transition mt-1"
            >
              {apkFile ? t.upload.changeFile : t.upload.chooseFile}
            </button>
            {apkFile && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="mt-1 inline-flex items-center gap-2 px-3 py-1.5 rounded-[8px] bg-[#FAFAFB] border border-[#E4E7EC] text-xs font-mono text-[#101828]"
              >
                <FileCheck className="w-4 h-4 text-[#027A48] shrink-0" />
                <span className="truncate max-w-[240px]">{apkFile.name}</span>
                <button
                  type="button"
                  aria-label="Remove APK file"
                  onClick={() => setApkFile(null)}
                  className="text-[#475467] hover:text-[#101828] p-0.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 px-1">
            <span className="text-xs text-[#475467] font-medium">{t.upload.apkPresetsLabel}</span>
            {[
              { filename: "RTO_eChallan_Pay.apk", label: t.upload.apkPresetRto },
              { filename: "SBI_YONO_KYC_Update.apk", label: t.upload.apkPresetSbi },
              { filename: "PM_Kisan_Subsidy_Form.apk", label: t.upload.apkPresetKisan },
              { filename: "FedEx_Parcel_Helper.apk", label: t.upload.apkPresetFedex },
              { filename: "legit_calculator_sample.apk", label: t.upload.apkPresetSafe },
            ].map((sample) => {
              const isSelected = apkFile?.name === sample.filename;
              const isBusy = loadingApkPreset === sample.filename;
              return (
                <button
                  key={sample.filename}
                  type="button"
                  disabled={Boolean(loadingApkPreset)}
                  onClick={() => handleSelectApkPreset(sample.filename)}
                  className={`text-xs px-3 py-1.5 rounded-[8px] border transition cursor-pointer disabled:opacity-50 ${
                    isSelected
                      ? "bg-[#101828] border-[#101828] text-white font-medium"
                      : "bg-white hover:bg-[#F9FAFB] border-[#D0D5DD] hover:border-[#98A2B3] text-[#101828]"
                  }`}
                >
                  {isBusy ? `${sample.label}...` : sample.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 4: Message */}
      {activeTab === "text" && (
        <div className="flex flex-col gap-2.5 p-2">
          <textarea
            rows={5}
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder={t.upload.pastePlaceholder}
            className="w-full bg-white border border-[#D0D5DD] focus:border-[#1D4ED8] rounded-[8px] p-3.5 text-sm text-[#101828] placeholder-[#98A2B3] focus:outline-none transition"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475467]">
            <span>Paste SMS, WhatsApp text, payment request note, or threat transcript.</span>
            <button
              type="button"
              onClick={() => setTextInput(WA_PRESETS.kyc)}
              className="text-[#1D4ED8] hover:text-[#1E3A8A] font-medium cursor-pointer bg-transparent border-0 p-0"
            >
              Insert sample SBI KYC SMS
            </button>
          </div>
        </div>
      )}

      {/* Tab 5: WhatsApp Bot & Direct WhatsApp Web Share */}
      {activeTab === "whatsapp" && (
        <div className="flex flex-col gap-3 p-1">
          <div className="flex flex-wrap items-center justify-between px-3.5 py-3 bg-[#FAFAFB] border border-[#E4E7EC] rounded-[8px] gap-3">
            <div>
              <p className="font-semibold text-sm text-[#101828]">{t.upload.waTitle}</p>
              <p className="text-xs text-[#475467] mt-0.5">{t.upload.waSubtitle}</p>
            </div>
            <button
              type="button"
              onClick={handleOpenWhatsAppWeb}
              disabled={waSharing}
              className="min-h-[38px] px-3.5 rounded-[8px] bg-white border border-[#D0D5DD] hover:border-[#98A2B3] hover:bg-[#F9FAFB] text-[#101828] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#027A48]" />
              <span>{waSharing ? "Preparing..." : "Open WhatsApp Web"}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#475467] font-medium">{t.upload.waPresetsLabel}</span>
            <button
              type="button"
              onClick={() => setWaInput(WA_PRESETS.kyc)}
              className="text-xs px-3 py-1.5 rounded-[8px] bg-white hover:bg-[#F9FAFB] border border-[#D0D5DD] text-[#101828] cursor-pointer transition"
            >
              {t.upload.waPresetKyc}
            </button>
            <button
              type="button"
              onClick={() => setWaInput(WA_PRESETS.electricity)}
              className="text-xs px-3 py-1.5 rounded-[8px] bg-white hover:bg-[#F9FAFB] border border-[#D0D5DD] text-[#101828] cursor-pointer transition"
            >
              {t.upload.waPresetElectricity}
            </button>
            <button
              type="button"
              onClick={() => setWaInput(WA_PRESETS.arrest)}
              className="text-xs px-3 py-1.5 rounded-[8px] bg-white hover:bg-[#F9FAFB] border border-[#D0D5DD] text-[#101828] cursor-pointer transition"
            >
              {t.upload.waPresetArrest}
            </button>
            <button
              type="button"
              onClick={() => setWaInput(WA_PRESETS.apk)}
              className="text-xs px-3 py-1.5 rounded-[8px] bg-white hover:bg-[#F9FAFB] border border-[#D0D5DD] text-[#101828] cursor-pointer transition"
            >
              {t.upload.waPresetApk}
            </button>
          </div>

          <textarea
            rows={3}
            value={waInput}
            onChange={(e) => setWaInput(e.target.value)}
            placeholder={t.upload.waPlaceholder}
            className="w-full bg-white border border-[#D0D5DD] focus:border-[#1D4ED8] rounded-[8px] p-3.5 text-sm text-[#101828] placeholder-[#98A2B3] focus:outline-none transition"
          />

          {/* Optional Photos to attach & copy alongside message for WhatsApp Web */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 bg-[#FAFAFB] border border-[#E4E7EC] rounded-[8px]">
            <input
              type="file"
              ref={waPhotoInputRef}
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                const picked = Array.from(e.target.files || []);
                if (picked.length > 0) updateImageFiles([...imageFiles, ...picked]);
              }}
            />
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => waPhotoInputRef.current?.click()}
                className="min-h-[34px] px-3 rounded-[6px] bg-white border border-[#D0D5DD] hover:border-[#98A2B3] text-[#101828] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <ImagePlus className="w-3.5 h-3.5 text-[#475467]" />
                <span>Attach photos</span>
              </button>
              {imageFiles.length === 0 ? (
                <span className="text-xs text-[#475467]">
                  No photos attached (any screenshots added will copy with the message)
                </span>
              ) : (
                imageFiles.map((f, idx) => (
                  <span
                    key={`wa-img-${f.name}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-white border border-[#E4E7EC] text-xs font-mono text-[#101828]"
                  >
                    <span className="truncate max-w-[140px]">{f.name}</span>
                    <button
                      type="button"
                      onClick={() => updateImageFiles(imageFiles.filter((_, i) => i !== idx))}
                      aria-label={`Remove ${f.name}`}
                      className="text-[#475467] hover:text-[#101828] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleWhatsAppSend}
              disabled={waSending}
              className="min-h-[44px] px-5 rounded-[8px] font-medium text-sm bg-[#1D4ED8] hover:bg-[#1E3A8A] text-white border-0 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
            >
              {waSending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t.upload.waAnalyzingBtn}</span>
                </>
              ) : (
                <span>{t.upload.waSendBtn}</span>
              )}
            </button>

            <button
              type="button"
              onClick={handleOpenWhatsAppWeb}
              disabled={waSharing}
              className="min-h-[44px] px-5 rounded-[8px] font-medium text-sm bg-white text-[#101828] border border-[#D0D5DD] hover:border-[#98A2B3] hover:bg-[#F9FAFB] flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
            >
              <ExternalLink className="w-4 h-4 text-[#027A48]" />
              <span>Copy all &amp; open WhatsApp Web</span>
            </button>
          </div>

          {importedBanner && (
            <div className="p-3 rounded-[8px] bg-blue-50/60 border border-[#BFDBFE] text-xs text-[#101828] flex flex-wrap items-center justify-between gap-2">
              <span>
                Imported{" "}
                {[
                  importedBanner.hasText ? "copied message" : null,
                  importedBanner.photoCount > 0 ? `${importedBanner.photoCount} photo(s)` : null,
                ]
                  .filter(Boolean)
                  .join(" & ")}{" "}
                from WhatsApp Web{importedBanner.sourceChat ? ` (${importedBanner.sourceChat})` : ""}.
              </span>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isLoading}
                className="min-h-[34px] px-3.5 rounded-[6px] bg-[#1D4ED8] hover:bg-[#1E3A8A] text-white font-medium text-xs cursor-pointer transition disabled:opacity-60"
              >
                {isLoading ? "Scanning..." : "Scan imported evidence now"}
              </button>
            </div>
          )}

          {waShareFeedback && (
            <div className="p-3 rounded-[8px] bg-[#D1FADF]/40 border border-[#A6F4C5] text-xs text-[#101828] flex flex-wrap items-center justify-between gap-2">
              <span>
                {waShareFeedback.copiedPhotoCount > 0
                  ? `Copied entire message and ${waShareFeedback.copiedPhotoCount} photo(s) to clipboard. Press Ctrl+V in WhatsApp Web to attach photos.`
                  : waShareFeedback.copiedText
                  ? "Copied entire message to clipboard and redirected to WhatsApp Web."
                  : "Opened WhatsApp Web directly."}
              </span>
              <a
                href={waShareFeedback.waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#1D4ED8] hover:text-[#1E3A8A] underline shrink-0"
              >
                Open WhatsApp Web →
              </a>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[8px] bg-[#FAFAFB] border border-[#E4E7EC] text-[12px] text-[#475467]">
            <span>
              Want Ctrl+C inside WhatsApp Web to jump straight back here? Install our Chrome extension (unzip &amp; Load Unpacked in <code className="text-[#101828]">chrome://extensions</code>).
            </span>
            <a
              href="/cyberguard-whatsapp-extension.zip"
              download
              className="inline-flex items-center gap-1.5 font-medium text-[#1D4ED8] hover:text-[#1E3A8A] shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Extension</span>
            </a>
          </div>

          {waChat && (
            <div className="rounded-[8px] bg-[#FAFAFB] border border-[#E4E7EC] p-4 space-y-3.5 max-h-[440px] overflow-y-auto">
              <div className="flex justify-end">
                <div className="max-w-[85%] bg-[#101828] text-white p-3 rounded-[8px] text-xs sm:text-sm">
                  <p className="whitespace-pre-wrap leading-relaxed">{waChat.userText}</p>
                </div>
              </div>

              <div className="flex justify-start">
                <div className="max-w-[95%] bg-white text-[#101828] p-3.5 rounded-[8px] border border-[#E4E7EC] text-xs sm:text-sm">
                  <div className="flex items-center gap-1.5 text-[#101828] font-semibold text-xs pb-2 border-b border-[#E4E7EC] mb-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    <span>CyberGuard AI Responder</span>
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#475467]">
                    {waChat.botReply}
                  </pre>
                </div>
              </div>

              {waChat.isDanger && !isBlocked && (
                <div className="p-3.5 bg-[#FEE4E2]/50 border border-[#FEE4E2] rounded-[8px] flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <ShieldAlert className="w-4 h-4 text-[#B42318] shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-[#B42318]">{t.upload.waDangerBadge}</p>
                      <p className="text-[11px] text-[#475467]">Break scammer contact loop and log evidence</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleBlockFraudster}
                    disabled={blocking}
                    className="w-full sm:w-auto min-h-[38px] px-3.5 rounded-[8px] bg-[#B42318] hover:opacity-90 text-white font-medium text-xs flex items-center justify-center gap-1.5 transition shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {blocking ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{t.upload.waBlockingBtn}</span>
                      </>
                    ) : (
                      <>
                        <UserX className="w-3.5 h-3.5" />
                        <span>{t.upload.waBlockBtn}</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {isBlocked && (
                <div className="p-3 bg-[#D1FADF]/60 border border-[#A6F4C5] rounded-[8px] flex items-center gap-2 text-xs text-[#027A48] font-medium">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>{t.upload.waBlockedBadge}</span>
                </div>
              )}

              {onOpenFullResult && (
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={onOpenFullResult}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1D4ED8] hover:text-[#1E3A8A] bg-transparent border-0 p-0 cursor-pointer"
                  >
                    <span>Open full scan result</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Primary Action Button */}
      {activeTab !== "whatsapp" && (
        <button
          type="button"
          onClick={handleSubmit}
          disabled={isLoading}
          className="min-h-[44px] px-5 rounded-[8px] font-medium text-sm bg-[#1D4ED8] hover:bg-[#1E3A8A] text-white border-0 w-full flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{t.upload.scanningButton}</span>
            </>
          ) : (
            <span>{t.upload.scanButton}</span>
          )}
        </button>
      )}
    </section>
  );
};
