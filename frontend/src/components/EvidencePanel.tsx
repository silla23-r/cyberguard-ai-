"use client";

import React from "react";
import { ForensicEvidence, RiskVerdict } from "@/lib/types";
import { getTranslation } from "@/lib/translations";

interface EvidencePanelProps {
  verdict: RiskVerdict;
  evidence: ForensicEvidence;
  currentLang?: string;
}

export const EvidencePanel: React.FC<EvidencePanelProps> = ({
  verdict,
  evidence,
  currentLang = "en",
}) => {
  const t = getTranslation(currentLang);

  const hasIndicators = Boolean(
    evidence.impersonated_brand ||
      evidence.extracted_urls.length > 0 ||
      evidence.upi_vpas.length > 0 ||
      evidence.qr_payload ||
      evidence.apk_analysis ||
      (evidence.remote_access_tools_detected && evidence.remote_access_tools_detected.length > 0) ||
      (evidence.pii_redacted_count && evidence.pii_redacted_count > 0) ||
      evidence.adversarial_injection_detected
  );

  return (
    <section className="border border-[#E4E7EC] rounded-[12px] bg-white p-6">
      <h2 className="font-display font-semibold text-[18px] tracking-[-0.02em] text-[#101828] m-0">
        {t.evidence.evidenceHeading}
      </h2>

      {verdict.reasoning.length === 0 ? (
        <p className="mt-4 text-sm text-[#475467]">{t.evidence.noEvidence}</p>
      ) : (
        <ul className="mt-4 mb-0 pl-[18px] list-disc text-sm text-[#101828] leading-[1.9] space-y-1">
          {verdict.reasoning.map((r, idx) => (
            <li key={idx}>{r}</li>
          ))}
        </ul>
      )}

      {hasIndicators && (
        <div className="border-t border-[#E4E7EC] mt-5 pt-4 space-y-2.5">
          <p className="text-[12px] font-medium text-[#475467]">{t.evidence.flags}</p>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {evidence.impersonated_brand && (
              <span className="px-2.5 py-1 rounded-[6px] bg-[#FAFAFB] border border-[#E4E7EC] text-[#101828] font-mono">
                {t.evidence.detectedBrand}: {evidence.impersonated_brand}
              </span>
            )}
            {evidence.remote_access_tools_detected?.map((tool, i) => (
              <span
                key={`rat-${i}`}
                className="px-2.5 py-1 rounded-[6px] bg-[#FEE4E2]/60 border border-[#FEE4E2] text-[#B42318] font-mono"
              >
                Remote Tool: {tool}
              </span>
            ))}
            {evidence.apk_analysis?.package_name && (
              <span className="px-2.5 py-1 rounded-[6px] bg-[#FAFAFB] border border-[#E4E7EC] text-[#101828] font-mono">
                PKG: {evidence.apk_analysis.package_name}
              </span>
            )}
            {evidence.apk_analysis?.dangerous_permissions?.map((perm, i) => (
              <span
                key={`perm-${i}`}
                className="px-2.5 py-1 rounded-[6px] bg-[#FEE4E2]/60 border border-[#FEE4E2] text-[#B42318] font-mono"
              >
                PERM: {perm}
              </span>
            ))}
            {evidence.apk_analysis?.sha256_hash && (
              <span className="px-2.5 py-1 rounded-[6px] bg-[#FAFAFB] border border-[#E4E7EC] text-[#475467] font-mono">
                APK SHA256: {evidence.apk_analysis.sha256_hash.slice(0, 14)}...
              </span>
            )}
            {evidence.extracted_urls.map((u, i) => (
              <span
                key={i}
                className="px-2.5 py-1 rounded-[6px] bg-[#FAFAFB] border border-[#E4E7EC] text-[#101828] font-mono break-all"
              >
                {t.evidence.urlAnalysis}: {u}
              </span>
            ))}
            {evidence.upi_vpas.map((v, i) => (
              <span
                key={i}
                className="px-2.5 py-1 rounded-[6px] bg-[#FAFAFB] border border-[#E4E7EC] text-[#101828] font-mono"
              >
                {t.evidence.upiAnalysis}: {v}
              </span>
            ))}
            {evidence.qr_payload && (
              <span className="px-2.5 py-1 rounded-[6px] bg-[#FAFAFB] border border-[#E4E7EC] text-[#101828] font-mono">
                QR Code Embedded
              </span>
            )}
            {evidence.pii_redacted_count && evidence.pii_redacted_count > 0 ? (
              <span className="px-2.5 py-1 rounded-[6px] bg-[#FAFAFB] border border-[#E4E7EC] text-[#101828] font-mono">
                DPDP Shield: {evidence.pii_redacted_count} PII Masked
              </span>
            ) : null}
            {evidence.adversarial_injection_detected && (
              <span className="px-2.5 py-1 rounded-[6px] bg-[#FEE4E2]/60 border border-[#FEE4E2] text-[#B42318] font-mono">
                Prompt Injection Blocked
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
