"use client";

import React from "react";
import { LANGUAGES } from "@/lib/constants";
import { getTranslation } from "@/lib/translations";

interface HeaderProps {
  currentLang: string;
  onLangChange: (lang: string) => void;
  guardianPaired?: boolean;
  onOpenGuardian?: () => void;
  onNavigateScan?: () => void;
  onNavigateHistory?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentLang,
  onLangChange,
  guardianPaired = false,
  onOpenGuardian,
  onNavigateScan,
  onNavigateHistory,
}) => {
  const t = getTranslation(currentLang);

  return (
    <header className="bg-white border-b border-[#E4E7EC] px-4 sm:px-8 py-3.5 flex flex-wrap items-center gap-4 sm:gap-6 sticky top-0 z-50">
      <button
        type="button"
        onClick={onNavigateScan}
        className="font-display font-bold text-[19px] tracking-[-0.02em] text-[#101828] mr-auto bg-transparent border-0 p-0 cursor-pointer hover:opacity-80 transition text-left"
      >
        CyberGuard AI
      </button>

      <nav className="flex items-center gap-6 text-sm flex-wrap">
        <button
          type="button"
          onClick={onNavigateScan}
          className="text-[#1D4ED8] hover:text-[#1E3A8A] font-medium bg-transparent border-0 p-0 cursor-pointer transition"
        >
          {t.nav.scan}
        </button>
        <button
          type="button"
          onClick={onNavigateHistory}
          className="text-[#1D4ED8] hover:text-[#1E3A8A] font-medium bg-transparent border-0 p-0 cursor-pointer transition"
        >
          {t.nav.history}
        </button>
        {onOpenGuardian && (
          <button
            type="button"
            onClick={onOpenGuardian}
            className="inline-flex items-center gap-1.5 text-[#1D4ED8] hover:text-[#1E3A8A] font-medium bg-transparent border-0 p-0 cursor-pointer transition"
          >
            <span>{t.nav.guardian}</span>
            {guardianPaired && (
              <span
                className="w-2 h-2 rounded-full bg-[#027A48]"
                title="Guardian Protection Active"
              />
            )}
          </button>
        )}
      </nav>

      <select
        value={currentLang}
        onChange={(e) => onLangChange(e.target.value)}
        aria-label="Language"
        className="min-h-[44px] px-2.5 rounded-[8px] font-medium text-sm cursor-pointer bg-white text-[#101828] border border-[#D0D5DD] hover:border-[#98A2B3] focus:outline-none focus:border-[#1D4ED8] transition"
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} className="bg-white text-[#101828]">
            {l.label}
          </option>
        ))}
      </select>

      <a
        href="tel:1930"
        className="font-semibold text-sm text-[#1D4ED8] hover:text-[#1E3A8A] transition whitespace-nowrap"
      >
        {t.header.helpline}
      </a>
    </header>
  );
};
