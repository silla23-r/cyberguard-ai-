"use client";

import React, { useState, useRef } from "react";
import {
  FileCheck,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  UserX,
  X,
  ArrowRight,
} from "lucide-react";
import { simulateWhatsAppMessage, blockWhatsAppFraudster } from "@/lib/api";
import { getOrCreateDeviceId } from "@/lib/guardianPush";
import { AnalysisResponse, UploadMetadata, UploadModality } from "@/lib/types";
import { getTranslation } from "@/lib/translations";

interface UploadZoneProps {
  onAnalyze: (formData: FormData, meta: UploadMetadata) => void;
  isLoading: boolean;
  selectedLang: string;
  onAnalysisResult?: (data: AnalysisResponse, meta: UploadMetadata) => void;
  onOpenFullResult?: () => void;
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
}) => {
  const t = getTranslation(selectedLang);
  const [activeTab, setActiveTab] = useState<"image" | "audio" | "apk" | "text" | "whatsapp">("image");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [apkFile, setApkFile] = useState<File | null>(null);
  const [textInput, setTextInput] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  // WhatsApp Simulator State
  const [waInput, setWaInput] = useState("");
  const [waSending, setWaSending] = useState(false);
  const [waChat, setWaChat] = useState<{ userText: string; botReply: string; isDanger: boolean } | null>(null);
  const [isBlocked, setIsBlocked] = useState(false);
  const [blocking, setBlocking] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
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
    const dropped = e.dataTransfer.files?.[0];
    if (!dropped) return;
    if (target === "image") setImageFile(dropped);
    else if (target === "audio") setAudioFile(dropped);
    else if (target === "apk") setApkFile(dropped);
  };

  const handleSubmit = async () => {
    if (!imageFile && !audioFile && !apkFile && !textInput.trim()) {
      alert("Please upload a screenshot, audio file, APK file, or paste a message.");
      return;
    }

    const formData = new FormData();
    if (imageFile) formData.append("image", imageFile);
    if (audioFile) formData.append("audio", audioFile);
    if (apkFile) formData.append("apk_file", apkFile);
    if (textInput.trim()) formData.append("text", textInput.trim());
    formData.append("language", selectedLang);
    const deviceId = getOrCreateDeviceId();
    if (deviceId) formData.append("device_id", deviceId);

    const attachedNames: string[] = [];
    if (imageFile) attachedNames.push(imageFile.name);
    if (audioFile) attachedNames.push(audioFile.name);
    if (apkFile) attachedNames.push(apkFile.name);

    const modalCount =
      (imageFile ? 1 : 0) + (audioFile ? 1 : 0) + (apkFile ? 1 : 0) + (textInput.trim() ? 1 : 0);
    let inputType: UploadModality = "text";
    if (modalCount > 1) {
      inputType = "multimodal";
    } else if (apkFile) {
      inputType = "apk";
    } else if (imageFile) {
      inputType = "image";
    } else if (audioFile) {
      inputType = "audio";
    }

    const trimmedText = textInput.trim();
    const textSnippet = trimmedText.length > 72 ? trimmedText.slice(0, 72) + "..." : trimmedText;
    const inputLabel = attachedNames.length > 0 ? attachedNames.join(" + ") : textSnippet || "Submission";
    const totalBytes =
      (imageFile?.size || 0) + (audioFile?.size || 0) + (apkFile?.size || 0) || undefined;
    const previewThumbnail = imageFile ? await createImageThumbnail(imageFile) : null;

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
    setWaSending(true);
    try {
      const res = await simulateWhatsAppMessage(
        waInput.trim(),
        selectedLang,
        getOrCreateDeviceId()
      );
      const isDanger = (res.verdict?.risk_score || 0) >= 40 || res.verdict?.severity === "DANGER";
      setWaChat({
        userText: waInput.trim(),
        botReply: res.whatsapp_rendered_reply || "Threat analysis completed.",
        isDanger,
      });

      if (onAnalysisResult && res.verdict) {
        const analysisPayload: AnalysisResponse = {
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
        };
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

  const tabClass = (active: boolean) =>
    `min-h-[44px] px-5 rounded-[8px] font-medium text-sm border-0 cursor-pointer transition ${
      active
        ? "bg-[#101828] text-white"
        : "bg-transparent text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB]"
    }`;

  const renderDropzone = ({
    prompt,
    hint,
    file,
    onClear,
    onPick,
    target,
  }: {
    prompt: string;
    hint: string;
    file: File | null;
    onClear: () => void;
    onPick: () => void;
    target: "image" | "audio" | "apk";
  }) => (
    <div
      onClick={onPick}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => handleDrop(e, target)}
      className={`border border-dashed rounded-[8px] py-14 px-6 text-center flex flex-col gap-3 items-center justify-center cursor-pointer transition ${
        isDragging ? "border-[#1D4ED8] bg-blue-50/40" : "border-[#98A2B3] bg-white hover:bg-[#FAFAFB]"
      }`}
    >
      <strong className="font-semibold text-[#101828] text-[15px]">{prompt}</strong>
      <span className="text-[#475467] text-[13px]">{hint}</span>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onPick();
        }}
        className="min-h-[44px] px-5 rounded-[8px] font-medium text-sm bg-white text-[#101828] border border-[#D0D5DD] hover:border-[#98A2B3] hover:bg-[#F9FAFB] cursor-pointer transition mt-1"
      >
        {file ? t.upload.changeFile : t.upload.chooseFile}
      </button>

      {file && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-1 inline-flex items-center gap-2 px-3 py-1.5 rounded-[8px] bg-[#FAFAFB] border border-[#E4E7EC] text-xs font-mono text-[#101828]"
        >
          <FileCheck className="w-4 h-4 text-[#027A48] shrink-0" />
          <span className="truncate max-w-[240px]">{file.name}</span>
          <button
            type="button"
            aria-label="Remove file"
            onClick={onClear}
            className="text-[#475467] hover:text-[#101828] p-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );

  return (
    <section
      id="scan-section"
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

      {/* Tab 1: Image / QR */}
      {activeTab === "image" && (
        <>
          <input
            type="file"
            ref={fileInputRef}
            accept="image/*"
            className="hidden"
            onChange={(e) => setImageFile(e.target.files?.[0] || null)}
          />
          {renderDropzone({
            prompt: t.upload.dropImagePrompt,
            hint: t.upload.dropImageHint,
            file: imageFile,
            onClear: () => setImageFile(null),
            onPick: () => fileInputRef.current?.click(),
            target: "image",
          })}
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
          {renderDropzone({
            prompt: t.upload.dropAudioPrompt,
            hint: t.upload.dropAudioHint,
            file: audioFile,
            onClear: () => setAudioFile(null),
            onPick: () => audioInputRef.current?.click(),
            target: "audio",
          })}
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
          {renderDropzone({
            prompt: t.upload.dropApkPrompt,
            hint: t.upload.dropApkHint,
            file: apkFile,
            onClear: () => setApkFile(null),
            onPick: () => apkInputRef.current?.click(),
            target: "apk",
          })}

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

      {/* Tab 5: WhatsApp Bot Simulator */}
      {activeTab === "whatsapp" && (
        <div className="flex flex-col gap-3 p-1">
          <div className="flex items-center justify-between px-3.5 py-3 bg-[#FAFAFB] border border-[#E4E7EC] rounded-[8px] gap-3">
            <div>
              <p className="font-semibold text-sm text-[#101828]">{t.upload.waTitle}</p>
              <p className="text-xs text-[#475467] mt-0.5">{t.upload.waSubtitle}</p>
            </div>
            <span className="text-[11px] px-2.5 py-1 rounded-[6px] bg-white border border-[#E4E7EC] text-[#475467] font-mono hidden sm:inline-block shrink-0">
              /api/whatsapp/webhook
            </span>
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

          <button
            type="button"
            onClick={handleWhatsAppSend}
            disabled={waSending}
            className="w-full min-h-[44px] px-5 rounded-[8px] font-medium text-sm bg-[#1D4ED8] hover:bg-[#1E3A8A] text-white border-0 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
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
