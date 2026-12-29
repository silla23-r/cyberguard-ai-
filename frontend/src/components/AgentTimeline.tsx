"use client";

import React from "react";
import { Activity, CheckCircle2, Loader2, AlertCircle } from "lucide-react";
import { AgentStep } from "@/lib/types";

interface AgentTimelineProps {
  steps: AgentStep[];
}

export const AgentTimeline: React.FC<AgentTimelineProps> = ({ steps }) => {
  return (
    <section className="border border-[#E4E7EC] rounded-[12px] bg-white p-6 space-y-3">
      <h2 className="font-display font-semibold text-[16px] tracking-[-0.02em] text-[#101828] flex items-center gap-2 m-0">
        <Activity className="w-4 h-4 text-[#475467]" />
        <span>Verification pipeline</span>
      </h2>
      <div className="space-y-2">
        {steps.map((s, idx) => (
          <div
            key={idx}
            className="flex items-start gap-2.5 text-xs py-2.5 px-3 rounded-[8px] bg-[#FAFAFB] border border-[#E4E7EC]"
          >
            {s.status === "completed" && (
              <CheckCircle2 className="w-4 h-4 text-[#027A48] mt-0.5 shrink-0" />
            )}
            {s.status === "running" && (
              <Loader2 className="w-4 h-4 text-[#1D4ED8] animate-spin mt-0.5 shrink-0" />
            )}
            {s.status === "failed" && (
              <AlertCircle className="w-4 h-4 text-[#B42318] mt-0.5 shrink-0" />
            )}
            <div className="leading-relaxed">
              <span className="font-medium text-[#101828]">{s.agent_name}</span>
              <span className="text-[#475467] ml-1.5">{s.message}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
