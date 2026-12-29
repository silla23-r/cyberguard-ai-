"use client";

import React from "react";
import { Image as ImageIcon, Mic, Package, FileText, MessageCircle, Layers, Trash2, X } from "lucide-react";
import { UploadHistoryItem, UploadModality } from "@/lib/types";
import { getTranslation } from "@/lib/translations";

interface UploadHistoryProps {
  items: UploadHistoryItem[];
  activeSessionId?: string | null;
  onSelect: (item: UploadHistoryItem) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  currentLang?: string;
}

function formatBytes(bytes?: number): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function renderModalityIcon(type: UploadModality) {
  switch (type) {
    case "image":
      return <ImageIcon className="w-4 h-4 text-[#475467]" />;
    case "audio":
      return <Mic className="w-4 h-4 text-[#475467]" />;
    case "apk":
      return <Package className="w-4 h-4 text-[#475467]" />;
    case "whatsapp":
      return <MessageCircle className="w-4 h-4 text-[#475467]" />;
    case "multimodal":
      return <Layers className="w-4 h-4 text-[#475467]" />;
    case "text":
    default:
      return <FileText className="w-4 h-4 text-[#475467]" />;
  }
}

export const UploadHistory: React.FC<UploadHistoryProps> = ({
  items,
  activeSessionId,
  onSelect,
  onRemove,
  onClearAll,
  currentLang = "en",
}) => {
  const t = getTranslation(currentLang);

  return (
    <section
      id="history-section"
      className="border border-[#E4E7EC] rounded-[12px] bg-white p-6 space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="font-display font-semibold text-[18px] tracking-[-0.02em] text-[#101828] m-0">
            {t.history.heading}
          </h2>
          <span className="text-[12px] font-medium px-2 py-0.5 rounded-full bg-[#FAFAFB] text-[#475467] border border-[#E4E7EC] tabular-nums">
            {items.length}
          </span>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="text-xs font-medium text-[#475467] hover:text-[#101828] inline-flex items-center gap-1.5 transition cursor-pointer bg-transparent border-0 p-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t.history.clearAll}</span>
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-[#475467] py-4 px-4 rounded-[8px] bg-[#FAFAFB] border border-[#E4E7EC]">
          {t.history.empty}
        </p>
      ) : (
        <div className="space-y-2">
          {items.map((item) => {
            const verdict = item.result.verdict;
            const isSelected = activeSessionId === item.result.session_id;
            const sizeLabel = formatBytes(item.fileSizeBytes);
            const severityBadgeClass =
              verdict.severity === "DANGER"
                ? "bg-[#FEE4E2] text-[#B42318]"
                : verdict.severity === "CAUTION"
                ? "bg-[#FEF0C7] text-[#B54708]"
                : "bg-[#D1FADF] text-[#027A48]";

            return (
              <div
                key={item.id}
                onClick={() => onSelect(item)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(item);
                  }
                }}
                className={`group flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-[8px] border transition cursor-pointer ${
                  isSelected
                    ? "border-[#1D4ED8] bg-blue-50/30"
                    : "border-[#E4E7EC] bg-white hover:border-[#D0D5DD] hover:bg-[#FAFAFB]"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {item.previewThumbnail ? (
                    <img
                      src={item.previewThumbnail}
                      alt={item.inputLabel}
                      className="w-10 h-10 rounded-[6px] border border-[#E4E7EC] object-cover shrink-0 bg-[#FAFAFB]"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-[6px] bg-[#FAFAFB] border border-[#E4E7EC] flex items-center justify-center shrink-0">
                      {renderModalityIcon(item.inputType)}
                    </div>
                  )}

                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <p className="text-sm font-medium text-[#101828] truncate">
                        {item.inputLabel}
                      </p>
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#FAFAFB] border border-[#E4E7EC] text-[#475467] shrink-0">
                        {item.inputType}
                      </span>
                      {sizeLabel && (
                        <span className="text-[11px] font-mono text-[#475467] shrink-0 hidden md:inline">
                          {sizeLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#475467] truncate">
                      <span>{item.uploadedAt}</span>
                      <span className="mx-1.5 text-[#D0D5DD]">·</span>
                      <span>{verdict.scam_archetype.replace(/_/g, " ")}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span
                    className={`text-[12px] px-2.5 py-0.5 rounded-full font-semibold tabular-nums ${severityBadgeClass}`}
                  >
                    {verdict.risk_score}/100 · {verdict.severity}
                  </span>

                  <span className="text-xs font-medium text-[#1D4ED8] group-hover:text-[#1E3A8A]">
                    {t.history.viewItem}
                  </span>

                  <button
                    type="button"
                    aria-label="Remove history entry"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(item.id);
                    }}
                    className="p-1 rounded text-[#475467] hover:text-[#101828] hover:bg-[#E4E7EC]/60 transition cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
