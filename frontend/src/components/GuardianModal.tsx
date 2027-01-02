"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileDown,
  KeyRound,
  Pause,
  PhoneCall,
  Play,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { copyEverythingAndOpenWhatsApp } from "@/lib/whatsappShare";
import {
  approveInviteLink,
  bulkAddMembers,
  FamilyMember,
  fetchFamilyMembers,
  fetchGuardianAlerts,
  fetchGuardianStatus,
  fetchInvitePreview,
  getBrowserPushSubscriptionJson,
  getOrCreateDeviceId,
  getSavedGuardianLinks,
  getWebSocketUrl,
  GuardianAlertRecord,
  GuardianStatusResponse,
  InvitePreviewResponse,
  isContactPickerSupported,
  normalizePhoneInput,
  pickDeviceContacts,
  PickedContact,
  refreshMemberInvite,
  registerGuardianWebPush,
  removeMember,
  revokeGuardianPair,
  SavedGuardianLink,
  toggleGuardianPause,
  triggerTestGuardianAlert,
  updateDeviceSettings,
  updateMember,
  verifyMemberOtp,
} from "@/lib/guardianPush";

interface GuardianModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: "protect" | "guardian";
  initialTargetDeviceId?: string;
  initialPairToken?: string;
  onStatusChange?: (status: GuardianStatusResponse) => void;
}

interface ActiveInvitePanel {
  member_id: string;
  name: string;
  phone: string;
  mode: "qr" | "otp";
  invite_url: string | null;
  qr_data_url: string | null;
  expires_at: string | null;
  delivered_via_twilio?: boolean;
  delivery_reason?: string;
  dev_otp_preview?: string;
}

const RELATIONS = ["Family", "Son", "Daughter", "Father", "Mother", "Spouse", "Brother", "Sister", "Friend"];

function formatCountdown(expiresAt: string | null): string {
  if (!expiresAt) return "";
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (Number.isNaN(ms) || ms <= 0) return "Expired";
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function isLocalhostUrl(url: string | null): boolean {
  if (!url) return false;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(url);
}

export const GuardianModal: React.FC<GuardianModalProps> = ({
  isOpen,
  onClose,
  initialTab = "protect",
  initialTargetDeviceId = "",
  initialPairToken = "",
  onStatusChange,
}) => {
  const [tab, setTab] = useState<"protect" | "guardian">(initialTab);
  const [ownDeviceId, setOwnDeviceId] = useState("");
  const [circlePaused, setCirclePaused] = useState(false);

  // Device profile settings
  const [protectedLabel, setProtectedLabel] = useState("Mom");
  const [protectedPhone, setProtectedPhone] = useState("");
  const [shareRawContext, setShareRawContext] = useState(true);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [contactsSupported, setContactsSupported] = useState(false);

  // Staging list (from Contact Picker) + inline manual add form
  const [stagedContacts, setStagedContacts] = useState<PickedContact[]>([]);
  const [manualName, setManualName] = useState("");
  const [manualPhone, setManualPhone] = useState("");
  const [manualRelation, setManualRelation] = useState("Son");
  const [manualThreshold, setManualThreshold] = useState<"CAUTION" | "DANGER">("CAUTION");

  // Active invite / OTP panel
  const [activeInvite, setActiveInvite] = useState<ActiveInvitePanel | null>(null);
  const [otpInput, setOtpInput] = useState("");
  const [countdownText, setCountdownText] = useState("");

  // Busy & status feedback
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Guardian Phone tab state
  const [savedLinks, setSavedLinks] = useState<SavedGuardianLink[]>([]);
  const [targetDeviceId, setTargetDeviceId] = useState(initialTargetDeviceId);
  const [alerts, setAlerts] = useState<GuardianAlertRecord[]>([]);
  const [pushSubscribed, setPushSubscribed] = useState(false);

  // Invite approval flow (when opened from ?pair=TOKEN)
  const [pairToken, setPairToken] = useState(initialPairToken);
  const [invitePreview, setInvitePreview] = useState<InvitePreviewResponse | null>(null);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteApproved, setInviteApproved] = useState(false);

  const loadOwnerState = useCallback(
    async (devId: string) => {
      if (!devId) return;
      try {
        const [st, circle] = await Promise.all([
          fetchGuardianStatus(devId),
          fetchFamilyMembers(devId),
        ]);
        onStatusChange?.(st);
        setCirclePaused(Boolean(st.is_paused));
        if (circle) {
          setProtectedLabel(circle.protected_label || "Mom");
          setProtectedPhone(circle.protected_phone || "");
          setShareRawContext(Boolean(circle.share_raw_context));
          setCirclePaused(Boolean(circle.is_paused));
          setMembers(circle.members || []);
        } else {
          setMembers([]);
        }
      } catch {
        // Ignore transient fetch errors on modal open
      }
    },
    [onStatusChange]
  );

  const refreshAlerts = useCallback(async (devId: string) => {
    if (!devId.trim()) {
      setAlerts([]);
      return;
    }
    const list = await fetchGuardianAlerts(devId.trim());
    setAlerts(list);
  }, []);

  // Init on modal open
  useEffect(() => {
    if (!isOpen) return;
    setContactsSupported(isContactPickerSupported());
    const id = getOrCreateDeviceId();
    setOwnDeviceId(id);
    const links = getSavedGuardianLinks();
    setSavedLinks(links);

    if (initialTargetDeviceId) {
      setTargetDeviceId(initialTargetDeviceId);
    } else if (links.length > 0 && !targetDeviceId) {
      // Never default to ownDeviceId — prefer a real linked protected device
      setTargetDeviceId(links[0].device_id);
    }

    setPairToken(initialPairToken);
    setInviteApproved(false);
    setInvitePreview(null);
    setTab(initialPairToken ? "guardian" : initialTab);
    setErrorMsg(null);
    setFeedback(null);

    if (id) loadOwnerState(id);
  }, [isOpen, initialTab, initialTargetDeviceId, initialPairToken, loadOwnerState]);

  // Load invite preview when pairToken is present
  useEffect(() => {
    if (!isOpen || !pairToken) return;
    let active = true;
    setInviteLoading(true);
    setErrorMsg(null);
    fetchInvitePreview(pairToken)
      .then((preview) => {
        if (active) setInvitePreview(preview);
      })
      .catch((err) => {
        if (active) setErrorMsg(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setInviteLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, pairToken]);

  // Refresh alerts on Guardian tab
  useEffect(() => {
    if (isOpen && tab === "guardian" && !pairToken && targetDeviceId.trim()) {
      refreshAlerts(targetDeviceId.trim());
    }
  }, [isOpen, tab, pairToken, targetDeviceId, refreshAlerts]);

  // Live WebSocket listener for member approvals & incoming alerts
  useEffect(() => {
    if (!isOpen) return;
    const watchId = tab === "protect" ? ownDeviceId : targetDeviceId.trim();
    if (!watchId || typeof WebSocket === "undefined") return;

    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(getWebSocketUrl(watchId));
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === "guardian_member_updated" || msg.type === "guardian_circle_updated") {
            if (ownDeviceId) loadOwnerState(ownDeviceId);
          } else if (msg.type === "guardian_alert" && tab === "guardian" && targetDeviceId.trim()) {
            refreshAlerts(targetDeviceId.trim());
          }
        } catch {
          // ignore non-JSON messages
        }
      };
    } catch {
      // ignore WS failure; polling fallback handles pending invites
    }
    return () => {
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, [isOpen, tab, ownDeviceId, targetDeviceId, loadOwnerState, refreshAlerts]);

  // Countdown + fallback polling while an invite panel is open
  useEffect(() => {
    if (!isOpen || !activeInvite?.expires_at) {
      setCountdownText("");
      return;
    }
    setCountdownText(formatCountdown(activeInvite.expires_at));
    const tick = setInterval(() => {
      setCountdownText(formatCountdown(activeInvite.expires_at));
    }, 1000);
    const poll = setInterval(() => {
      if (ownDeviceId) loadOwnerState(ownDeviceId);
    }, 5000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [isOpen, activeInvite, ownDeviceId, loadOwnerState]);

  // Auto-close invite panel once that member becomes active
  useEffect(() => {
    if (!activeInvite) return;
    const match = members.find((m) => m.member_id === activeInvite.member_id);
    if (match && match.status === "active") {
      setFeedback(`${match.name} approved and is now active in your Family Circle.`);
      setActiveInvite(null);
      setOtpInput("");
    }
  }, [members, activeInvite]);

  if (!isOpen) return null;

  const copyText = (key: string, value: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handlePickFromContacts = async () => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      const picked = await pickDeviceContacts();
      if (picked.length === 0) {
        setFeedback("No contacts with phone numbers were selected.");
        return;
      }
      setStagedContacts((prev) => {
        const seen = new Set(prev.map((p) => p.phone));
        const next = [...prev];
        for (const c of picked) {
          if (!seen.has(c.phone)) {
            seen.add(c.phone);
            next.push(c);
          }
        }
        return next;
      });
      setFeedback(`Loaded ${picked.length} contact(s). Review below and click Add to Family Circle.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCommitContacts = async (contactsToAdd: PickedContact[], sendOtp: boolean) => {
    setErrorMsg(null);
    setFeedback(null);
    if (contactsToAdd.length === 0) return;

    const normalized: PickedContact[] = [];
    for (const c of contactsToAdd) {
      const norm = normalizePhoneInput(c.phone);
      if (!norm) {
        setErrorMsg(`Invalid phone number for ${c.name}: "${c.phone}". Use country code like +919876543210.`);
        return;
      }
      normalized.push({ ...c, name: c.name.trim() || "Family Member", phone: norm });
    }

    setBusy(true);
    try {
      const res = await bulkAddMembers({
        device_id: ownDeviceId,
        protected_label: protectedLabel.trim() || "Mom",
        protected_phone: protectedPhone.trim(),
        share_raw_context: shareRawContext,
        contacts: normalized,
        send_otp: sendOtp,
      });
      setStagedContacts([]);
      setManualName("");
      setManualPhone("");
      await loadOwnerState(ownDeviceId);

      const first = res.added[0];
      if (first) {
        setActiveInvite({
          member_id: first.member_id,
          name: first.name,
          phone: first.phone,
          mode: sendOtp ? "otp" : "qr",
          invite_url: first.invite_url,
          qr_data_url: first.qr_data_url,
          expires_at: first.expires_at,
          delivered_via_twilio: first.delivery.delivered_via_twilio,
          delivery_reason: first.delivery.reason,
          dev_otp_preview: first.delivery.dev_otp_preview,
        });
      }

      if (sendOtp) {
        const deliveredCount = res.added.filter((a) => a.delivery.delivered_via_twilio).length;
        setFeedback(
          deliveredCount === res.added.length
            ? `Added ${res.added.length} member(s) and sent OTP via WhatsApp/SMS.`
            : `Added ${res.added.length} member(s). ${deliveredCount} OTP sent via Twilio — use the QR Invite Link for free pairing.`
        );
      } else {
        setFeedback(`Added ${res.added.length} member(s). Share their QR code or invite link so they can approve on their phone.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleManualAdd = async (e: React.FormEvent, sendOtp: boolean) => {
    e.preventDefault();
    if (!manualName.trim() || !manualPhone.trim()) {
      setErrorMsg("Enter the contact's name and phone number.");
      return;
    }
    await handleCommitContacts(
      [{ name: manualName, phone: manualPhone, relation: manualRelation, alert_threshold: manualThreshold }],
      sendOtp
    );
  };

  const handleOpenInvite = async (member: FamilyMember, mode: "qr" | "otp", sendOtp: boolean) => {
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await refreshMemberInvite(member.member_id, sendOtp);
      setActiveInvite({
        member_id: res.member_id,
        name: res.name,
        phone: res.phone,
        mode,
        invite_url: res.invite_url,
        qr_data_url: res.qr_data_url,
        expires_at: res.expires_at,
        delivered_via_twilio: res.delivered_via_twilio,
        delivery_reason: res.delivery_reason,
        dev_otp_preview: res.dev_otp_preview,
      });
      setOtpInput("");
      if (sendOtp) {
        setFeedback(
          res.delivered_via_twilio
            ? `6-digit OTP sent to ${res.name} (${res.delivery_channel}).`
            : `Twilio delivery failed (${res.delivery_reason}). Use the QR Code tab to pair for free.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyMemberOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInvite) return;
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await verifyMemberOtp(activeInvite.member_id, otpInput.trim());
      setActiveInvite(null);
      setOtpInput("");
      await loadOwnerState(ownDeviceId);
      setFeedback(`${activeInvite.name} verified and active in your Family Circle.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMemberPause = async (member: FamilyMember) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const next = member.status === "paused" ? "active" : "paused";
      await updateMember(member.member_id, { status: next });
      await loadOwnerState(ownDeviceId);
      setFeedback(`${member.name} ${next === "paused" ? "paused" : "resumed"}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMemberThreshold = async (member: FamilyMember) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const next = member.alert_threshold === "CAUTION" ? "DANGER" : "CAUTION";
      await updateMember(member.member_id, { alert_threshold: next });
      await loadOwnerState(ownDeviceId);
      setFeedback(`${member.name} will now receive ${next === "DANGER" ? "DANGER only" : "CAUTION + DANGER"} alerts.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (member: FamilyMember) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await removeMember(member.member_id);
      if (activeInvite?.member_id === member.member_id) setActiveInvite(null);
      await loadOwnerState(ownDeviceId);
      setFeedback(`Removed ${member.name} from your Family Circle.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDevicePrefs = async (nextShareRaw: boolean) => {
    setShareRawContext(nextShareRaw);
    if (members.length === 0) return;
    try {
      await updateDeviceSettings({
        device_id: ownDeviceId,
        protected_label: protectedLabel.trim() || "Mom",
        protected_phone: protectedPhone.trim(),
        share_raw_context: nextShareRaw,
      });
      setFeedback("Privacy setting saved.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggleCirclePause = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const nextPaused = !circlePaused;
      await toggleGuardianPause(ownDeviceId, nextPaused);
      await loadOwnerState(ownDeviceId);
      setFeedback(nextPaused ? "All Family Circle alerts paused." : "Family Circle alerts resumed.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeAll = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await revokeGuardianPair(ownDeviceId);
      setMembers([]);
      setActiveInvite(null);
      setCirclePaused(false);
      onStatusChange?.({ paired: false, active_count: 0, total_count: 0, push_count: 0 });
      setFeedback("Family Circle revoked and all records deleted.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSendTestAlert = async (memberId?: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await triggerTestGuardianAlert(ownDeviceId, memberId);
      const count = Array.isArray(res.members) ? res.members.length : 1;
      setFeedback(`Test alert dispatched to ${count} member(s) via ${res.channels.join(", ")}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleApproveInviteOnPhone = async () => {
    if (!pairToken) return;
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      let subJson: Record<string, unknown> | null = null;
      try {
        subJson = await getBrowserPushSubscriptionJson();
      } catch (pushErr) {
        // Still allow approval even if browser blocks push (e.g., HTTP/non-supported)
        setFeedback(pushErr instanceof Error ? pushErr.message : "Push skipped; alerts will still appear in this inbox.");
      }
      const res = await approveInviteLink(
        pairToken,
        subJson,
        invitePreview?.protected_label || "Family Member"
      );
      setInviteApproved(true);
      setPushSubscribed(Boolean(res.push_enabled));
      setSavedLinks(getSavedGuardianLinks());
      setTargetDeviceId(res.device_id);
      setFeedback(
        res.push_enabled
          ? `Approved! This phone will now receive instant Web Push scam alerts for ${invitePreview?.protected_label || "this device"}.`
          : `Approved! Alerts will appear here (enable HTTPS + notifications for background Web Push).`
      );
      refreshAlerts(res.device_id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubscribeGuardianPhone = async () => {
    const trimmed = targetDeviceId.trim();
    if (!trimmed) return;
    // Allow pasting a full invite URL (?pair=...) directly
    if (trimmed.includes("pair=")) {
      try {
        const parsed = new URL(trimmed);
        const tok = parsed.searchParams.get("pair");
        if (tok) {
          setPairToken(tok);
          return;
        }
      } catch {
        // fall through
      }
    }
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await registerGuardianWebPush(trimmed);
      setPushSubscribed(true);
      setFeedback(`This phone is now subscribed to instant Web Push alerts for ${trimmed}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const activeCount = members.filter((m) => m.status === "active").length;

  return (
    <div className="fixed inset-0 z-50 bg-[#101828]/40 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white border border-[#E4E7EC] rounded-[12px] shadow-[0_12px_32px_rgba(16,24,40,0.12)] w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E4E7EC] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-[8px] bg-[#101828] flex items-center justify-center text-white shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-sm font-semibold text-[#101828]">
                Family Circle Protection
              </h3>
              <p className="text-xs text-[#475467]">
                Add unlimited contacts · Mutual consent via QR link or OTP
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-[8px] text-[#475467] hover:text-[#101828] hover:bg-[#FAFAFB] transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-4">
          <div className="flex gap-1 border-b border-[#E4E7EC] pb-3">
            <button
              type="button"
              onClick={() => {
                setTab("protect");
                setPairToken("");
              }}
              className={`min-h-[38px] px-4 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer ${
                tab === "protect"
                  ? "bg-[#101828] text-white"
                  : "bg-transparent text-[#475467] hover:text-[#101828] hover:bg-[#FAFAFB]"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Family Circle ({activeCount}/{members.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("guardian")}
              className={`min-h-[38px] px-4 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer ${
                tab === "guardian"
                  ? "bg-[#101828] text-white"
                  : "bg-transparent text-[#475467] hover:text-[#101828] hover:bg-[#FAFAFB]"
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Guardian Phone &amp; Alerts</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-sm">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
              {errorMsg}
            </div>
          )}
          {feedback && (
            <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-300 text-xs text-zinc-900">
              {feedback}
            </div>
          )}

          {/* TAB 1: FAMILY CIRCLE */}
          {tab === "protect" && (
            <div className="space-y-4">
              {/* Device Info & Privacy Bar */}
              <div className="p-3.5 rounded-lg bg-zinc-50 border border-zinc-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      This Device ID
                    </p>
                    <p className="text-xs font-mono font-semibold text-zinc-900 mt-0.5">
                      {ownDeviceId}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyText("dev", ownDeviceId)}
                      className="text-xs px-2.5 py-1.5 rounded-md bg-white border border-zinc-200 hover:border-zinc-400 text-zinc-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedKey === "dev" ? "Copied" : "Copy ID"}</span>
                    </button>
                    {members.length > 0 && (
                      <>
                        <button
                          type="button"
                          disabled={busy || activeCount === 0}
                          onClick={() => handleSendTestAlert()}
                          className="text-xs px-2.5 py-1.5 rounded-md bg-[#1D4ED8] hover:bg-[#1E3A8A] text-white font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Bell className="w-3.5 h-3.5" />
                          <span>Test All</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleToggleCirclePause}
                          className="text-xs px-2.5 py-1.5 rounded-md bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <BellOff className="w-3.5 h-3.5" />
                          <span>{circlePaused ? "Resume" : "Pause"}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleRevokeAll}
                          title="Delete entire Family Circle"
                          className="text-xs p-1.5 rounded-md bg-red-50 hover:bg-red-100 border border-red-200 text-red-900 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-zinc-200/80">
                  <input
                    value={protectedLabel}
                    onChange={(e) => setProtectedLabel(e.target.value)}
                    placeholder="Your label (e.g. Mom)"
                    aria-label="Protected label"
                    className="bg-white border border-zinc-300 rounded-md px-2.5 py-1.5 text-xs text-zinc-900 outline-none focus:border-zinc-900"
                  />
                  <input
                    value={protectedPhone}
                    onChange={(e) => setProtectedPhone(e.target.value)}
                    placeholder="Callback number (optional, +91...)"
                    aria-label="Callback number"
                    className="bg-white border border-zinc-300 rounded-md px-2.5 py-1.5 text-xs text-zinc-900 outline-none focus:border-zinc-900"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-zinc-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={shareRawContext}
                    onChange={(e) => handleSaveDevicePrefs(e.target.checked)}
                    className="accent-zinc-900"
                  />
                  <span>Include suspicious message text inside alerts (recommended)</span>
                </label>
              </div>

              {/* Add Contacts Section */}
              <div className="p-4 rounded-lg border border-zinc-200 bg-white space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-[#101828] flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4 text-[#1D4ED8]" />
                    Add Family Members
                  </h4>
                  <button
                    type="button"
                    onClick={handlePickFromContacts}
                    className="text-xs px-3 py-1.5 rounded-[8px] bg-[#101828] hover:bg-[#1D2939] text-white font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Pick from Contacts</span>
                  </button>
                </div>

                {!contactsSupported && (
                  <p className="text-[11px] text-zinc-500">
                    Tip: &ldquo;Pick from Contacts&rdquo; opens your native phonebook on Chrome/Edge for Android (HTTPS). Add members manually below on desktop or iOS.
                  </p>
                )}

                {/* Staged contacts from Contact Picker */}
                {stagedContacts.length > 0 && (
                  <div className="p-3 rounded-lg bg-blue-50/60 border border-blue-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#101828]">
                        Selected Contacts ({stagedContacts.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setStagedContacts([])}
                        className="text-[11px] text-zinc-600 hover:text-zinc-900 cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="space-y-2 max-h-44 overflow-y-auto">
                      {stagedContacts.map((c, idx) => (
                        <div key={`${c.phone}-${idx}`} className="grid grid-cols-12 gap-1.5 items-center">
                          <input
                            value={c.name}
                            onChange={(e) => {
                              const next = [...stagedContacts];
                              next[idx] = { ...next[idx], name: e.target.value };
                              setStagedContacts(next);
                            }}
                            className="col-span-4 bg-white border border-zinc-300 rounded px-2 py-1 text-xs"
                          />
                          <input
                            value={c.phone}
                            onChange={(e) => {
                              const next = [...stagedContacts];
                              next[idx] = { ...next[idx], phone: e.target.value };
                              setStagedContacts(next);
                            }}
                            className="col-span-4 bg-white border border-zinc-300 rounded px-2 py-1 text-xs font-mono"
                          />
                          <select
                            value={c.relation}
                            onChange={(e) => {
                              const next = [...stagedContacts];
                              next[idx] = { ...next[idx], relation: e.target.value };
                              setStagedContacts(next);
                            }}
                            className="col-span-3 bg-white border border-zinc-300 rounded px-1.5 py-1 text-xs"
                          >
                            {RELATIONS.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => setStagedContacts(stagedContacts.filter((_, i) => i !== idx))}
                            className="col-span-1 text-zinc-400 hover:text-red-700 flex justify-center cursor-pointer"
                            aria-label="Remove staged contact"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleCommitContacts(stagedContacts, false)}
                        className="flex-1 min-h-[36px] px-3 rounded-[8px] bg-[#1D4ED8] hover:bg-[#1E3A8A] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                      >
                        Add &amp; Get QR Invite Links
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleCommitContacts(stagedContacts, true)}
                        className="min-h-[36px] px-3 rounded-[8px] bg-white border border-zinc-300 hover:bg-zinc-50 text-zinc-800 text-xs font-medium cursor-pointer disabled:opacity-50"
                      >
                        Add &amp; Send OTP
                      </button>
                    </div>
                  </div>
                )}

                {/* Manual add form */}
                <form onSubmit={(e) => handleManualAdd(e, false)} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="Name (e.g. Rohan)"
                    className="sm:col-span-3 bg-white border border-zinc-300 rounded-md px-2.5 py-1.5 text-xs outline-none focus:border-zinc-900"
                  />
                  <input
                    value={manualPhone}
                    onChange={(e) => setManualPhone(e.target.value)}
                    placeholder="+919876543210"
                    className="sm:col-span-4 bg-white border border-zinc-300 rounded-md px-2.5 py-1.5 text-xs font-mono outline-none focus:border-zinc-900"
                  />
                  <select
                    value={manualRelation}
                    onChange={(e) => setManualRelation(e.target.value)}
                    aria-label="Relation"
                    className="sm:col-span-2 bg-white border border-zinc-300 rounded-md px-2 py-1.5 text-xs outline-none"
                  >
                    {RELATIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <select
                    value={manualThreshold}
                    onChange={(e) => setManualThreshold(e.target.value as "CAUTION" | "DANGER")}
                    aria-label="Alert threshold"
                    className="sm:col-span-3 bg-white border border-zinc-300 rounded-md px-2 py-1.5 text-xs outline-none"
                  >
                    <option value="CAUTION">CAUTION + DANGER</option>
                    <option value="DANGER">DANGER only</option>
                  </select>
                  <div className="sm:col-span-12 flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="flex-1 min-h-[38px] px-3 rounded-[8px] bg-[#1D4ED8] hover:bg-[#1E3A8A] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Add &amp; Create QR Invite (Free)</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={(e) => handleManualAdd(e, true)}
                      className="min-h-[38px] px-3 rounded-[8px] bg-white border border-zinc-300 hover:bg-zinc-50 text-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Add &amp; Send SMS/WA OTP</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Active Invite QR / OTP Panel */}
              {activeInvite && (
                <div className="p-4 rounded-lg border-2 border-[#1D4ED8]/30 bg-blue-50/40 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#101828]">
                        Pair {activeInvite.name} ({activeInvite.phone})
                      </p>
                      <p className="text-[11px] text-zinc-600">
                        Waiting for mutual consent · {countdownText && `Expires in ${countdownText}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveInvite(null)}
                      className="p-1 text-zinc-500 hover:text-zinc-900 cursor-pointer"
                      aria-label="Close invite panel"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Mode switch */}
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setActiveInvite({ ...activeInvite, mode: "qr" })}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                        activeInvite.mode === "qr" ? "bg-[#101828] text-white" : "bg-white border border-zinc-200 text-zinc-700"
                      }`}
                    >
                      QR Code / Link (Free)
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveInvite({ ...activeInvite, mode: "otp" })}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                        activeInvite.mode === "otp" ? "bg-[#101828] text-white" : "bg-white border border-zinc-200 text-zinc-700"
                      }`}
                    >
                      SMS / WhatsApp OTP
                    </button>
                  </div>

                  {activeInvite.mode === "qr" ? (
                    <div className="flex flex-col sm:flex-row gap-4 items-center">
                      {activeInvite.qr_data_url && (
                        <img
                          src={activeInvite.qr_data_url}
                          alt="Scan on guardian phone"
                          className="w-32 h-32 rounded-lg border border-zinc-200 bg-white p-1 shrink-0"
                        />
                      )}
                      <div className="flex-1 space-y-2 w-full">
                        <p className="text-xs text-zinc-700">
                          Scan this QR code or send the link to <strong>{activeInvite.name}</strong>. When they tap <strong>Approve</strong> on their phone, alerts activate automatically here.
                        </p>
                        {activeInvite.invite_url && (
                          <div className="flex items-center gap-1.5">
                            <input
                              readOnly
                              value={activeInvite.invite_url}
                              className="flex-1 bg-white border border-zinc-300 rounded px-2 py-1.5 text-[11px] font-mono text-zinc-700 outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => copyText("inv", activeInvite.invite_url!)}
                              className="px-2.5 py-1.5 rounded bg-[#1D4ED8] text-white text-xs font-medium shrink-0 cursor-pointer"
                            >
                              {copiedKey === "inv" ? "Copied" : "Copy"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                copyEverythingAndOpenWhatsApp({
                                  text: `Hi ${activeInvite.name}, please tap this link to join ${protectedLabel}'s CyberGuard Family Circle and receive real-time scam alerts: ${activeInvite.invite_url}`,
                                })
                              }
                              className="px-2.5 py-1.5 rounded bg-white border border-zinc-300 text-xs font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
                            >
                              <ExternalLink className="w-3 h-3 text-[#027A48]" />
                              <span>WhatsApp</span>
                            </button>
                          </div>
                        )}
                        {isLocalhostUrl(activeInvite.invite_url) && (
                          <div className="flex items-start gap-1.5 p-2 rounded bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>
                              Link uses <code>localhost</code>, which another phone cannot open. Set <code>FRONTEND_PUBLIC_URL</code> to your HTTPS deployed URL or ngrok tunnel.
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {activeInvite.delivery_reason && (
                        <p className="text-[11px] text-zinc-700 bg-white border border-zinc-200 rounded p-2">
                          {activeInvite.delivered_via_twilio
                            ? "OTP delivered via Twilio WhatsApp/SMS."
                            : `Twilio did not deliver: ${activeInvite.delivery_reason}`}
                        </p>
                      )}
                      {activeInvite.dev_otp_preview && (
                        <div className="p-2.5 rounded bg-amber-50 border border-amber-300 text-xs text-amber-950 font-mono">
                          DEV-ONLY OTP Preview: <strong>{activeInvite.dev_otp_preview}</strong>
                        </div>
                      )}
                      <form onSubmit={handleVerifyMemberOtp} className="flex flex-wrap gap-2">
                        <input
                          value={otpInput}
                          onChange={(e) => setOtpInput(e.target.value)}
                          maxLength={6}
                          placeholder="6-digit OTP"
                          required
                          className="flex-1 min-w-[140px] bg-white border border-zinc-300 rounded-md px-3 py-2 text-sm font-mono tracking-widest outline-none focus:border-zinc-900"
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="px-4 py-2 rounded-[8px] bg-[#1D4ED8] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                        >
                          Verify OTP
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            const m = members.find((x) => x.member_id === activeInvite.member_id);
                            if (m) handleOpenInvite(m, "otp", true);
                          }}
                          className="px-3 py-2 rounded-[8px] bg-white border border-zinc-300 text-zinc-700 text-xs font-medium cursor-pointer disabled:opacity-50"
                        >
                          Resend OTP
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              )}

              {/* Members List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-zinc-700">
                    Family Circle Members ({members.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() => loadOwnerState(ownDeviceId)}
                    className="text-[11px] text-zinc-600 hover:text-zinc-900 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Refresh</span>
                  </button>
                </div>

                {members.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-5 text-center border border-dashed border-zinc-300 rounded-lg bg-zinc-50">
                    No members yet. Pick contacts from your phonebook or add someone above.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {members.map((m) => (
                      <div
                        key={m.member_id}
                        className="p-3 rounded-lg border border-zinc-200 bg-white flex flex-wrap items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-semibold text-[#101828]">{m.name}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-600">
                              {m.relation}
                            </span>
                            {m.status === "active" && (
                              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                {m.push_enabled ? `Active · Push (${m.push_count})` : "Active · SMS/WA"}
                              </span>
                            )}
                            {m.status === "pending" && (
                              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                Pending Consent
                              </span>
                            )}
                            {m.status === "paused" && (
                              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-600 border border-zinc-200">
                                Paused
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-mono text-zinc-500 mt-0.5">{m.phone}</p>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleMemberThreshold(m)}
                            title="Switch alert severity threshold"
                            className="text-[11px] px-2 py-1 rounded border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-700 cursor-pointer"
                          >
                            {m.alert_threshold === "DANGER" ? "DANGER only" : "CAUTION+"}
                          </button>

                          {m.status === "pending" ? (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleOpenInvite(m, "qr", false)}
                                className="text-[11px] px-2.5 py-1 rounded bg-[#1D4ED8] text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <QrCode className="w-3 h-3" />
                                <span>QR Link</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleOpenInvite(m, "otp", true)}
                                className="text-[11px] px-2.5 py-1 rounded bg-white border border-zinc-300 text-zinc-700 font-medium cursor-pointer"
                              >
                                OTP
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={busy || m.status !== "active"}
                                onClick={() => handleSendTestAlert(m.member_id)}
                                className="text-[11px] px-2 py-1 rounded border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                              >
                                <Bell className="w-3 h-3" />
                                <span>Test</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleToggleMemberPause(m)}
                                title={m.status === "paused" ? "Resume member" : "Pause member"}
                                className="p-1.5 rounded border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 cursor-pointer"
                              >
                                {m.status === "paused" ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRemoveMember(m)}
                            title="Remove member"
                            className="p-1.5 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: GUARDIAN PHONE & ALERTS */}
          {tab === "guardian" && (
            <div className="space-y-4">
              {/* Dedicated QR / Magic-Link Consent Approval View */}
              {pairToken && (
                <div className="p-4 rounded-lg border-2 border-[#1D4ED8]/40 bg-blue-50/40 space-y-3">
                  {inviteLoading ? (
                    <p className="text-xs text-zinc-600">Loading invite details...</p>
                  ) : inviteApproved ? (
                    <div className="space-y-2">
                      <p className="text-sm font-semibold text-emerald-800 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        You joined {invitePreview?.protected_label || "the"} Family Circle!
                      </p>
                      <p className="text-xs text-zinc-700">
                        Alerts for <strong>{invitePreview?.device_id}</strong> will appear below and via Web Push if supported by this browser.
                      </p>
                    </div>
                  ) : invitePreview ? (
                    <>
                      <div className="space-y-1">
                        <h4 className="text-sm font-semibold text-[#101828]">
                          Accept Family Circle Invite
                        </h4>
                        <p className="text-xs text-zinc-700">
                          <strong>{invitePreview.protected_label}</strong> ({invitePreview.device_id}) invited{" "}
                          <strong>{invitePreview.member_name}</strong> ({invitePreview.relation}) to receive real-time{" "}
                          <strong>{invitePreview.alert_threshold === "DANGER" ? "DANGER" : "CAUTION & DANGER"}</strong> scam alerts.
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          Raw message context: {invitePreview.share_raw_context ? "Included" : "Hidden for privacy"}.
                        </p>
                      </div>
                      {invitePreview.expired ? (
                        <p className="text-xs text-red-700 font-medium">
                          This invite link has expired. Ask them to generate a new QR link.
                        </p>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleApproveInviteOnPhone}
                          className="w-full min-h-[44px] px-4 rounded-[8px] bg-[#1D4ED8] hover:bg-[#1E3A8A] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {busy ? "Activating..." : "Approve & Enable Phone Alerts"}
                        </button>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-red-700">Invite link is invalid or already used.</p>
                  )}
                </div>
              )}

              {/* Saved Linked Devices */}
              {savedLinks.length > 0 && (
                <div className="flex flex-wrap gap-1.5 items-center">
                  <span className="text-[11px] text-zinc-500 mr-1">Watching:</span>
                  {savedLinks.map((l) => (
                    <button
                      key={l.device_id}
                      type="button"
                      onClick={() => {
                        setTargetDeviceId(l.device_id);
                        setPairToken("");
                      }}
                      className={`text-xs px-2.5 py-1 rounded-full border cursor-pointer ${
                        targetDeviceId === l.device_id
                          ? "bg-[#101828] text-white border-[#101828]"
                          : "bg-white text-zinc-700 border-zinc-300"
                      }`}
                    >
                      {l.protected_label} ({l.device_id})
                    </button>
                  ))}
                </div>
              )}

              <div className="p-3.5 rounded-lg bg-zinc-50 border border-zinc-200 space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={targetDeviceId}
                    onChange={(e) => setTargetDeviceId(e.target.value)}
                    placeholder="Protected Device ID (DEV-XXXXXX) or paste invite link"
                    className="flex-1 bg-white border border-zinc-300 rounded-md px-3 py-2 text-xs font-mono text-zinc-900 outline-none focus:border-zinc-900"
                  />
                  <button
                    type="button"
                    disabled={busy || !targetDeviceId.trim()}
                    onClick={handleSubscribeGuardianPhone}
                    className="px-4 py-2 rounded-[8px] bg-[#1D4ED8] hover:bg-[#1E3A8A] text-white text-xs font-medium shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {pushSubscribed ? "Push Active" : "Enable Phone Push"}
                  </button>
                </div>
                <div className="flex items-center justify-between text-xs text-zinc-500">
                  <span>Triggers VAPID Web Push even when the browser is closed (requires HTTPS).</span>
                  <button
                    type="button"
                    onClick={() => refreshAlerts(targetDeviceId)}
                    className="inline-flex items-center gap-1 text-zinc-700 hover:text-zinc-900 font-medium cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Refresh</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                {alerts.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-5 text-center border border-zinc-200 rounded-lg bg-zinc-50">
                    {targetDeviceId
                      ? `No alerts recorded yet for ${targetDeviceId}.`
                      : "Scan a family member's QR invite link or paste their Device ID above to view alerts."}
                  </p>
                ) : (
                  alerts.map((al) => {
                    const p = al.payload;
                    const isDanger = al.severity === "DANGER";
                    return (
                      <div
                        key={al.alert_id}
                        className={`p-4 rounded-lg border space-y-2.5 ${
                          isDanger ? "bg-red-50/50 border-red-200" : "bg-white border-zinc-200"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <ShieldAlert className={`w-4 h-4 ${isDanger ? "text-red-700" : "text-zinc-700"}`} />
                            <span className="text-xs font-semibold text-zinc-900">
                              {p.protected_user_label} — {al.scam_archetype.replace(/_/g, " ")}
                            </span>
                          </div>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded tabular-nums ${
                              isDanger
                                ? "bg-red-100 text-red-900 border border-red-200"
                                : "bg-amber-50 text-amber-800 border border-amber-200"
                            }`}
                          >
                            {al.risk_score}/100 · {al.severity}
                          </span>
                        </div>

                        {p.raw_context && (
                          <p className="text-xs text-zinc-700 bg-white p-2.5 rounded border border-zinc-200/80 whitespace-pre-wrap">
                            {p.raw_context}
                          </p>
                        )}

                        {Array.isArray(p.member_results) && p.member_results.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5 text-[11px]">
                            {p.member_results.map((mr) => (
                              <span
                                key={mr.member_id}
                                className="px-2 py-0.5 rounded bg-zinc-100 border border-zinc-200 text-zinc-700"
                              >
                                {mr.name}: {mr.channels.join(", ")}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
                            {al.delivery_channels.map((ch) => (
                              <span key={ch} className="px-2 py-0.5 rounded bg-zinc-100 border border-zinc-200 text-zinc-700">
                                {ch}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {p.protected_phone && (
                            <a
                              href={`tel:${p.protected_phone}`}
                              className="px-3 py-1.5 rounded-md bg-zinc-900 text-white text-xs font-medium inline-flex items-center gap-1.5"
                            >
                              <PhoneCall className="w-3.5 h-3.5" />
                              <span>Call {p.protected_user_label}</span>
                            </a>
                          )}
                          <a
                            href="tel:1930"
                            className="px-3 py-1.5 rounded-md bg-red-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                          >
                            <PhoneCall className="w-3.5 h-3.5" />
                            <span>Dial 1930</span>
                          </a>
                          {p.report_pdf_url && (
                            <a
                              href={p.report_pdf_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-1.5 rounded-md bg-white border border-zinc-200 text-zinc-800 text-xs font-medium inline-flex items-center gap-1.5"
                            >
                              <FileDown className="w-3.5 h-3.5" />
                              <span>PDF Report</span>
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
