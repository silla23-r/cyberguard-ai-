"use client";

import React from "react";
import { getTranslation } from "@/lib/translations";

interface HeroSectionProps {
  currentLang?: string;
}

export const HeroSection: React.FC<HeroSectionProps> = ({ currentLang = "en" }) => {
  const t = getTranslation(currentLang);

  return (
    <section className="text-center flex flex-col gap-4 items-center">
      <h1 className="font-display font-bold text-[#101828] text-[clamp(34px,5vw,52px)] leading-[1.1] tracking-[-0.02em] max-w-[760px] m-0">
        {t.hero.title}
      </h1>
      <p className="text-[#475467] text-[17px] leading-[1.6] max-w-[560px] m-0">
        {t.hero.desc}
      </p>
    </section>
  );
};
