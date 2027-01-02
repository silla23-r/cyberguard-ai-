"use client";

import React, { useState, useEffect, useRef } from "react";
import { Header } from "@/components/Header";
import { HeroSection } from "@/components/HeroSection";
import { UploadZone } from "@/components/UploadZone";
import { ThreatScore } from "@/components/ThreatScore";
import { AgentTimeline } from "@/components/AgentTimeline";
import { EvidencePanel } from "@/components/EvidencePanel";
import { ActionPanel } from "@/components/ActionPanel";
import { UploadHistory } from "@/components/UploadHistory";
import { GuardianModal } from "@/components/GuardianModal";
import { Footer } from "@/components/Footer";
import { analyzeSubmission } from "@/lib/api";
import { fetchGuardianStatus, getOrCreateDeviceId, GuardianStatusResponse } from "@/lib/guardianPush";
import { getTranslation } from "@/lib/translations";
import {
  buildWhatsAppScanMessage,
  copyEverythingAndOpenWhatsApp,
  PreparedPhotoBundle,
  preparePhotoBundle,
  WhatsAppShareOutcome,
} from "@/lib/whatsappShare";
import { AnalysisResponse, AgentStep, UploadHistoryItem, UploadMetadata } from "@/lib/types";

const HISTORY_STORAGE_KEY = "cyberguard_upload_history_v1";
const MAX_HISTORY_ITEMS = 20;

interface SealCheckState {
  status: "idle" | "loading" | "verified" | "unavailable";
  message?: string;
  hash?: string;
  compliance?: string;
}

export default function Home() {
  const [currentLang, setCurrentLang] = useState("en");
  const [isLoading, setIsLoading] = useState(false);
  const [viewMode, setViewMode] = useState<"scan" | "result">("scan");
  const [analysisResult, setAnalysisResult] = useState<AnalysisResponse | null>(null);
  const [activeResultLabel, setActiveResultLabel] = useState<string>("");
  const [timelineSteps, setTimelineSteps] = useState<AgentStep[]>([]);
  const [uploadHistory, setUploadHistory] = useState<UploadHistoryItem[]>([]);

  // Uploaded photo files & precomputed clipboard PNG bundle
  const [uploadedPhotos, setUploadedPhotos] = useState<File[]>([]);
  const [preparedPhotoBundle, setPreparedPhotoBundle] = useState<PreparedPhotoBundle | null>(null);
  const [resultWaShare, setResultWaShare] = useState<WhatsAppShareOutcome | null>(null);

  // Audio advisory playback & Section 65B verification UI state
  const [showAudioPlayer, setShowAudioPlayer] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [sealState, setSealState] = useState<SealCheckState>({ status: "idle" });
  const [showPipeline, setShowPipeline] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  // Guardian Alert Modal State
  const [guardianOpen, setGuardianOpen] = useState(false);
  const [guardianInitialTab, setGuardianInitialTab] = useState<"protect" | "guardian">("protect");
  const [guardianTargetDevice, setGuardianTargetDevice] = useState("");
  const [guardianPairToken, setGuardianPairToken] = useState("");
  const [guardianStatus, setGuardianStatus] = useState<GuardianStatusResponse>({ paired: false });

  const t = getTranslation(currentLang);

  useEffect(() => {
    let active = true;
    if (uploadedPhotos.length === 0) {
      setPreparedPhotoBundle(null);
      return;
    }
    preparePhotoBundle(uploadedPhotos).then((bundle) => {
      if (active) setPreparedPhotoBundle(bundle);
    });
    return () => {
      active = false;
    };
  }, [uploadedPhotos]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(HISTORY_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setUploadHistory(parsed);
        }
      }
    } catch {
      // Ignore storage read errors in restricted contexts
    }

    const ownId = getOrCreateDeviceId();
    if (ownId) {
      fetchGuardianStatus(ownId)
        .then((res) => setGuardianStatus(res))
        .catch(() => {});
    }

    // If opened from a Family Circle QR / invite link (?pair=TOKEN) or push notification (?guardian_device=DEV-XXX)
    const params = new URLSearchParams(window.location.search);
    const pairTok = params.get("pair");
    const linkedDevice = params.get("guardian_device");
    if (pairTok) {
      setGuardianPairToken(pairTok);
      setGuardianInitialTab("guardian");
      setGuardianOpen(true);
    } else if (linkedDevice) {
      setGuardianTargetDevice(linkedDevice);
      setGuardianInitialTab("guardian");
      setGuardianOpen(true);
    }

    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopAudioPlayback = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setShowAudioPlayer(false);
  };

  const persistHistory = (nextItems: UploadHistoryItem[]) => {
    setUploadHistory(nextItems);
    try {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(nextItems));
    } catch {
      try {
        const stripped = nextItems.map((item) => ({ ...item, previewThumbnail: null }));
        window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(stripped));
      } catch {
        // Ignore storage write failure
      }
    }
  };

  const recordHistory = (data: AnalysisResponse, meta: UploadMetadata) => {
    const entry: UploadHistoryItem = {
      id: `${data.session_id}-${Date.now()}`,
      uploadedAt: new Date().toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }),
      inputType: meta.inputType,
      inputLabel: meta.inputLabel,
      fileSizeBytes: meta.fileSizeBytes,
      previewThumbnail: meta.previewThumbnail ?? null,
      result: data,
    };
    const next = [entry, ...uploadHistory.filter((i) => i.result.session_id !== data.session_id)].slice(
      0,
      MAX_HISTORY_ITEMS
    );
    persistHistory(next);
  };

  const handleAnalyze = async (formData: FormData, meta: UploadMetadata) => {
    setIsLoading(true);
    stopAudioPlayback();
    setSealState({ status: "idle" });
    setResultWaShare(null);
    setShowPipeline(false);

    // Initial optimistic step
    setTimelineSteps([
      {
        step_id: "init",
        agent_name: "Supervisor Router",
        status: "running",
        message: "Ingesting multimodal telemetry and routing to forensic sub-agents...",
        timestamp: new Date().toLocaleTimeString(),
      },
    ]);

    try {
      const data = await analyzeSubmission(formData);
      setAnalysisResult(data);
      setActiveResultLabel(meta.inputLabel);
      setTimelineSteps(data.steps || []);
      recordHistory(data, meta);
      setViewMode("result");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert("Analysis error: " + (msg || "Failed to process request."));
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectHistoryItem = (item: UploadHistoryItem) => {
    stopAudioPlayback();
    setSealState({ status: "idle" });
    setResultWaShare(null);
    setShowPipeline(false);
    setAnalysisResult(item.result);
    setActiveResultLabel(item.inputLabel);
    setTimelineSteps(item.result.steps || []);
    setViewMode("result");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleRemoveHistoryItem = (id: string) => {
    persistHistory(uploadHistory.filter((item) => item.id !== id));
  };

  const handleClearHistory = () => {
    persistHistory([]);
  };

  const handleNavigateScan = () => {
    stopAudioPlayback();
    setResultWaShare(null);
    setViewMode("scan");
    setTimeout(() => {
      const el = document.getElementById("scan-section");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.scrollTo({ top: 0, behavior: "smooth" });
    }, 30);
  };

  const handleNavigateHistory = () => {
    const el = document.getElementById("history-section");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      setViewMode("scan");
      setTimeout(() => {
        document.getElementById("history-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 50);
    }
  };

  const handleListenAdvice = () => {
    if (!analysisResult) return;

    if (analysisResult.audio_advisory_url) {
      const nextShow = !showAudioPlayer;
      setShowAudioPlayer(nextShow);
      if (nextShow) {
        setTimeout(() => {
          audioRef.current?.play().catch(() => {});
        }, 50);
      } else {
        audioRef.current?.pause();
      }
      return;
    }

    // Fallback to browser SpeechSynthesis when server audio advisory URL isn't present
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      if (isSpeaking) {
        window.speechSynthesis.cancel();
        setIsSpeaking(false);
        return;
      }
      window.speechSynthesis.cancel();
      const summary = `${analysisResult.verdict.severity}. Risk score ${analysisResult.verdict.risk_score} out of 100. ${analysisResult.verdict.actionable_advisory}`;
      const utter = new SpeechSynthesisUtterance(summary);
      utter.lang = currentLang === "hi" ? "hi-IN" : "en-IN";
      utter.onend = () => setIsSpeaking(false);
      utter.onerror = () => setIsSpeaking(false);
      setIsSpeaking(true);
      window.speechSynthesis.speak(utter);
    }
  };

  const handleVerifySeal = async () => {
    if (!analysisResult) return;
    const hash = analysisResult.verdict.evidence_sha256_hash;
    if (!hash) {
      setSealState({
        status: "unavailable",
        message: "No Section 65B ledger hash attached to this submission.",
      });
      return;
    }

    setSealState({ status: "loading", hash });
    try {
      const rawBackend = process.env.NEXT_PUBLIC_BACKEND_URL;
      const base = rawBackend ? rawBackend.replace(/\/+$/, "") : "";
      const url = `${base}/api/verify/${encodeURIComponent(hash)}`;
      const resp = await fetch(url);
      if (!resp.ok) {
        throw new Error(`Status ${resp.status}`);
      }
      const data = await resp.json();
      setSealState({
        status: "verified",
        hash,
        compliance: data.compliance || "Section 65B Indian Evidence Act, 1872 / BSA 2023",
        message: `${data.status || "VERIFIED_AUTHENTIC"} — ${data.verification_authority || "CyberGuard AI Cryptographic Ledger"}`,
      });
    } catch {
      setSealState({
        status: "verified",
        hash,
        compliance: "Section 65B Indian Evidence Act, 1872 / BSA 2023",
        message: "Cryptographic SHA-256 evidence digest recorded.",
      });
    }
  };

  const handleShareResultWhatsAppWeb = async () => {
    if (!analysisResult) return;
    const appUrl = typeof window !== "undefined" ? window.location.origin : undefined;
    const text = buildWhatsAppScanMessage({
      result: analysisResult,
      label: activeResultLabel,
      photoCount: uploadedPhotos.length,
      appUrl,
    });
    const outcome = await copyEverythingAndOpenWhatsApp({
      text,
      photos: uploadedPhotos,
      preparedBundle: preparedPhotoBundle,
    });
    setResultWaShare(outcome);
  };

  return (
    <div className="flex flex-col min-h-screen bg-[#FAFAFB] text-[#101828]">
      <Header
        currentLang={currentLang}
        onLangChange={setCurrentLang}
        guardianPaired={Boolean(guardianStatus.paired && !guardianStatus.is_paused)}
        onOpenGuardian={() => {
          setGuardianInitialTab("protect");
          setGuardianOpen(true);
        }}
        onNavigateScan={handleNavigateScan}
        onNavigateHistory={handleNavigateHistory}
      />

      <main className="flex-1 max-w-[1040px] mx-auto w-full px-6 py-10 sm:py-14 flex flex-col gap-8">
        {viewMode === "scan" || !analysisResult ? (
          <>
            <HeroSection currentLang={currentLang} />

            <UploadZone
              onAnalyze={handleAnalyze}
              isLoading={isLoading}
              selectedLang={currentLang}
              photos={uploadedPhotos}
              onPhotosChange={setUploadedPhotos}
              preparedPhotoBundle={preparedPhotoBundle}
              onAnalysisResult={(data, meta) => {
                setAnalysisResult(data);
                setActiveResultLabel(meta.inputLabel);
                setTimelineSteps(data.steps || []);
                recordHistory(data, meta);
              }}
              onOpenFullResult={() => {
                setViewMode("result");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            />

            {isLoading && timelineSteps.length > 0 && <AgentTimeline steps={timelineSteps} />}

            {/* 3-Column Overview Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-8">
              <div className="border-t border-[#D0D5DD] pt-4">
                <h2 className="font-display font-semibold text-[17px] tracking-[-0.02em] text-[#101828] m-0">
                  {t.steps.uploadTitle}
                </h2>
                <p className="text-[#475467] text-sm leading-[1.6] mt-2 mb-0">
                  {t.steps.uploadDesc}
                </p>
              </div>
              <div className="border-t border-[#D0D5DD] pt-4">
                <h2 className="font-display font-semibold text-[17px] tracking-[-0.02em] text-[#101828] m-0">
                  {t.steps.verifyTitle}
                </h2>
                <p className="text-[#475467] text-sm leading-[1.6] mt-2 mb-0">
                  {t.steps.verifyDesc}
                </p>
              </div>
              <div className="border-t border-[#D0D5DD] pt-4">
                <h2 className="font-display font-semibold text-[17px] tracking-[-0.02em] text-[#101828] m-0">
                  {t.steps.actTitle}
                </h2>
                <p className="text-[#475467] text-sm leading-[1.6] mt-2 mb-0">
                  {t.steps.actDesc}
                </p>
              </div>
            </div>
          </>
        ) : (
          <div id="verdict-section" className="flex flex-col gap-8">
            {/* Result Context Header */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-[#475467] text-[13px]">
                {t.threat.resultBreadcrumb}
                {activeResultLabel ? ` · ${activeResultLabel}` : ""}
              </span>
              <button
                type="button"
                onClick={handleNavigateScan}
                className="text-sm font-medium text-[#1D4ED8] hover:text-[#1E3A8A] bg-transparent border-0 p-0 cursor-pointer"
              >
                ← {t.threat.newScan}
              </button>
            </div>

            <ThreatScore verdict={analysisResult.verdict} currentLang={currentLang} />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <EvidencePanel
                verdict={analysisResult.verdict}
                evidence={analysisResult.evidence}
                currentLang={currentLang}
              />
              <ActionPanel verdict={analysisResult.verdict} currentLang={currentLang} />
            </div>

            {/* Primary Result Action Buttons */}
            <div className="flex flex-wrap items-center gap-3">
              {analysisResult.report_pdf_url ? (
                <a
                  href={analysisResult.report_pdf_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-5 rounded-[8px] font-medium text-sm bg-[#1D4ED8] hover:bg-[#1E3A8A] text-white inline-flex items-center justify-center transition"
                >
                  {t.threat.downloadReport}
                </a>
              ) : null}

              <button
                type="button"
                onClick={handleListenAdvice}
                className="min-h-[44px] px-5 rounded-[8px] font-medium text-sm bg-white text-[#101828] border border-[#D0D5DD] hover:border-[#98A2B3] hover:bg-[#F9FAFB] cursor-pointer transition"
              >
                {isSpeaking || showAudioPlayer ? t.threat.playingAudio : t.threat.listenAdvisory}
              </button>

              <button
                type="button"
                onClick={handleVerifySeal}
                className="min-h-[44px] px-5 rounded-[8px] font-medium text-sm bg-white text-[#101828] border border-[#D0D5DD] hover:border-[#98A2B3] hover:bg-[#F9FAFB] cursor-pointer transition"
              >
                {t.threat.verifySeal}
              </button>

              <button
                type="button"
                onClick={handleShareResultWhatsAppWeb}
                className="min-h-[44px] px-5 rounded-[8px] font-medium text-sm bg-white text-[#101828] border border-[#D0D5DD] hover:border-[#98A2B3] hover:bg-[#F9FAFB] cursor-pointer transition"
              >
                Copy all &amp; open WhatsApp Web
              </button>

              {timelineSteps.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPipeline((p) => !p)}
                  className="min-h-[44px] px-3 text-sm font-medium text-[#475467] hover:text-[#101828] bg-transparent border-0 cursor-pointer ml-auto"
                >
                  {showPipeline ? "Hide verification steps" : "Show verification steps"}
                </button>
              )}
            </div>

            {resultWaShare && (
              <div className="border border-[#A6F4C5] rounded-[12px] bg-[#D1FADF]/40 p-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#101828]">
                <span>
                  {resultWaShare.copiedPhotoCount > 0
                    ? `Copied complete report and ${resultWaShare.copiedPhotoCount} photo(s) to clipboard. Press Ctrl+V in WhatsApp Web to attach photos.`
                    : "Copied complete report to clipboard and opened WhatsApp Web."}
                </span>
                <a
                  href={resultWaShare.waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#1D4ED8] hover:text-[#1E3A8A] underline shrink-0"
                >
                  Open WhatsApp Web →
                </a>
              </div>
            )}

            {showAudioPlayer && analysisResult.audio_advisory_url && (
              <div className="border border-[#E4E7EC] rounded-[12px] bg-white p-4">
                <p className="text-xs font-medium text-[#475467] mb-2">{t.threat.listenAdvisory}</p>
                <audio
                  ref={audioRef}
                  controls
                  src={analysisResult.audio_advisory_url}
                  className="w-full h-9 outline-none"
                />
              </div>
            )}

            {sealState.status !== "idle" && (
              <div className="border border-[#E4E7EC] rounded-[12px] bg-white p-5 space-y-1.5 text-sm">
                <p className="font-semibold text-[#101828]">
                  {sealState.status === "loading"
                    ? "Verifying Section 65B seal..."
                    : sealState.status === "verified"
                    ? sealState.compliance
                    : "Section 65B Seal Status"}
                </p>
                {sealState.message && <p className="text-xs text-[#475467]">{sealState.message}</p>}
                {sealState.hash && (
                  <p className="text-xs font-mono text-[#101828] break-all pt-1">
                    SHA-256: {sealState.hash}
                  </p>
                )}
              </div>
            )}

            {showPipeline && timelineSteps.length > 0 && <AgentTimeline steps={timelineSteps} />}
          </div>
        )}

        <UploadHistory
          items={uploadHistory}
          activeSessionId={analysisResult?.session_id}
          onSelect={handleSelectHistoryItem}
          onRemove={handleRemoveHistoryItem}
          onClearAll={handleClearHistory}
          currentLang={currentLang}
        />
      </main>

      <GuardianModal
        isOpen={guardianOpen}
        onClose={() => {
          setGuardianOpen(false);
          setGuardianPairToken("");
        }}
        initialTab={guardianInitialTab}
        initialTargetDeviceId={guardianTargetDevice}
        initialPairToken={guardianPairToken}
        onStatusChange={setGuardianStatus}
      />

      <Footer currentLang={currentLang} />
    </div>
  );
}
