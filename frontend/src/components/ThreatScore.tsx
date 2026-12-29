"use client";

import React from "react";
import { RiskVerdict } from "@/lib/types";
import { getTranslation } from "@/lib/translations";

interface ThreatScoreProps {
  verdict: RiskVerdict;
  currentLang?: string;
}

function formatHeadline(archetype: string): string {
  const clean = archetype.replace(/_/g, " ").trim().toLowerCase();
  if (!clean) return "Scan verdict";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export const ThreatScore: React.FC<ThreatScoreProps> = ({
  verdict,
  currentLang = "en",
}) => {
  const t = getTranslation(currentLang);
  const isDanger = verdict.severity === "DANGER";
  const isCaution = verdict.severity === "CAUTION";

  const accentColor = isDanger
    ? "#B42318"
    : isCaution
    ? "#B54708"
    : "#027A48";

  const trackColor = isDanger
    ? "#FEE4E2"
    : isCaution
    ? "#FEF0C7"
    : "#D1FADF";

  const clampedScore = Math.max(0, Math.min(100, verdict.risk_score));

  return (
    <section className="border border-[#E4E7EC] rounded-[12px] bg-white p-8 flex flex-wrap gap-8 items-center">
      <div className="min-w-[150px]">
        <div
          className="font-display font-semibold text-[72px] leading-none tracking-[-0.02em] tabular-nums"
          style={{ color: accentColor }}
        >
          {verdict.risk_score}
        </div>
        <div className="text-[13px] text-[#475467] mt-1.5">
          {t.threat.riskScoreLabel}
        </div>
      </div>

      <div className="flex-1 min-w-[260px]">
        <div className="flex items-center gap-2.5 flex-wrap">
          <strong
            className="text-[13px] font-semibold tracking-wide uppercase"
            style={{ color: accentColor }}
          >
            {verdict.severity}
          </strong>
          <span className="text-xs text-[#475467] tabular-nums">
            · {Math.round(verdict.confidence * 100)}% confidence
          </span>
        </div>

        <h1 className="font-display font-semibold text-[30px] leading-[1.2] tracking-[-0.02em] text-[#101828] my-1.5">
          {formatHeadline(verdict.scam_archetype)}
        </h1>

        <p className="text-[#475467] m-0 leading-[1.6] text-[15px]">
          {verdict.actionable_advisory}
        </p>

        <div
          className="h-[6px] rounded-[3px] mt-5 overflow-hidden"
          style={{ backgroundColor: trackColor }}
          role="progressbar"
          aria-valuenow={clampedScore}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-[6px] rounded-[3px] transition-all duration-500"
            style={{ width: `${clampedScore}%`, backgroundColor: accentColor }}
          />
        </div>
      </div>
    </section>
  );
};
