"use client";

import React from "react";
import { getTranslation } from "@/lib/translations";

interface FooterProps {
  currentLang?: string;
}

export const Footer: React.FC<FooterProps> = ({ currentLang = "en" }) => {
  const t = getTranslation(currentLang);

  return (
    <footer className="border-t border-[#E4E7EC] bg-white py-6 text-xs text-[#475467]">
      <div className="max-w-[1040px] mx-auto px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-center sm:text-left">
        <p>{t.footer.desc}</p>
        <p className="text-[#475467] shrink-0">{t.footer.legal}</p>
      </div>
    </footer>
  );
};
