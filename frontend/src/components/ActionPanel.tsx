"use client";

import React from "react";
import { RiskVerdict } from "@/lib/types";
import { getTranslation } from "@/lib/translations";

interface ActionPanelProps {
  verdict: RiskVerdict;
  currentLang?: string;
}

export const ActionPanel: React.FC<ActionPanelProps> = ({
  verdict,
  currentLang = "en",
}) => {
  const t = getTranslation(currentLang);

  return (
    <section className="border border-[#E4E7EC] rounded-[12px] bg-white p-6 flex flex-col justify-between gap-5">
      <div>
        <h2 className="font-display font-semibold text-[18px] tracking-[-0.02em] text-[#101828] m-0">
          {t.actions.actionsHeading}
        </h2>

        <ul className="mt-4 mb-0 pl-[18px] list-disc text-sm text-[#101828] leading-[1.9] space-y-1">
          {verdict.safety_checklist.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      </div>

      <div className="border-t border-[#E4E7EC] pt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#475467]">
        <span>{t.actions.emergencySub}</span>
        <div className="flex items-center gap-3 font-medium">
          <a href="tel:1930" className="text-[#1D4ED8] hover:text-[#1E3A8A] font-semibold">
            {t.actions.dialHelpline}
          </a>
          <span aria-hidden="true" className="text-[#D0D5DD]">·</span>
          <a
            href="https://cybercrime.gov.in"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#1D4ED8] hover:text-[#1E3A8A]"
          >
            {t.actions.nationalPortal}
          </a>
        </div>
      </div>
    </section>
  );
};
