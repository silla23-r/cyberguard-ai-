const DEVICE_ID_KEY = "cyberguard_device_id_v1";
const OWNER_TOKEN_KEY = "cyberguard_owner_token_v1";
const GUARDIAN_LINKS_KEY = "cyberguard_guardian_links_v1";

function getBackendBase(): string {
  const raw = process.env.NEXT_PUBLIC_BACKEND_URL;
  return raw ? raw.replace(/\/+$/, "") : "";
}

function apiUrl(path: string): string {
  const base = getBackendBase();
  return base ? `${base}${path}` : path;
}

export function getWebSocketUrl(deviceId: string): string {
  if (typeof window === "undefined") return "";
  const base = getBackendBase();
  if (base) {
    const wsBase = base.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:");
    return `${wsBase}/ws/guardian:${encodeURIComponent(deviceId)}`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/ws/guardian:${encodeURIComponent(deviceId)}`;
}

export function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "";
  try {
    let existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (!existing) {
      const rand = Math.random().toString(36).slice(2, 10).toUpperCase();
      existing = `DEV-${rand}`;
      window.localStorage.setItem(DEVICE_ID_KEY, existing);
    }
    return existing;
  } catch {
    return "DEV-LOCAL";
  }
}

export function getOwnerToken(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(OWNER_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setOwnerToken(token: string): void {
  if (typeof window === "undefined" || !token) return;
  try {
    window.localStorage.setItem(OWNER_TOKEN_KEY, token);
  } catch {
    // ignore storage errors
  }
}

export function clearOwnerToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(OWNER_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export interface SavedGuardianLink {
  device_id: string;
  member_id: string;
  member_name: string;
  protected_label: string;
  guardian_token: string;
}

export function getSavedGuardianLinks(): SavedGuardianLink[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(GUARDIAN_LINKS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGuardianLink(link: SavedGuardianLink): void {
  if (typeof window === "undefined") return;
  try {
    const existing = getSavedGuardianLinks().filter((l) => l.device_id !== link.device_id);
    window.localStorage.setItem(GUARDIAN_LINKS_KEY, JSON.stringify([link, ...existing]));
  } catch {
    // ignore
  }
}

export function getGuardianTokenForDevice(deviceId: string): string {
  const match = getSavedGuardianLinks().find((l) => l.device_id === deviceId);
  return match?.guardian_token || "";
}

function authHeaders(opts?: { owner?: boolean; guardianDeviceId?: string }): HeadersInit {
  const headers: Record<string, string> = {};
  if (opts?.owner) {
    const tok = getOwnerToken();
    if (tok) headers["X-Owner-Token"] = tok;
  }
  if (opts?.guardianDeviceId) {
    const gtok = getGuardianTokenForDevice(opts.guardianDeviceId);
    if (gtok) headers["X-Guardian-Token"] = gtok;
  }
  return headers;
}

// ---------------------------------------------------------------------------
// Phone Normalization & Native Contact Picker API
// ---------------------------------------------------------------------------

export function normalizePhoneInput(raw: string, defaultCountryCode = "+91"): string {
  let cleaned = (raw || "").trim().replace(/[\s\-().]/g, "");
  if (!cleaned) return "";
  if (cleaned.startsWith("whatsapp:")) cleaned = cleaned.slice("whatsapp:".length);
  if (cleaned.startsWith("00") && cleaned.length > 4) {
    cleaned = `+${cleaned.slice(2)}`;
  } else if (!cleaned.startsWith("+")) {
    const digits = cleaned.replace(/\D/g, "");
    if (digits.length === 10 && /^[6-9]/.test(digits) && defaultCountryCode === "+91") {
      cleaned = `+91${digits}`;
    } else if (digits.length === 11 && digits.startsWith("0") && defaultCountryCode === "+91") {
      cleaned = `+91${digits.slice(1)}`;
    } else if (digits.length === 12 && digits.startsWith("91") && defaultCountryCode === "+91") {
      cleaned = `+${digits}`;
    } else if (digits) {
      cleaned = `${defaultCountryCode}${digits}`;
    } else {
      return "";
    }
  } else {
    cleaned = `+${cleaned.slice(1).replace(/\D/g, "")}`;
  }
  return /^\+[1-9]\d{6,14}$/.test(cleaned) ? cleaned : "";
}

export interface PickedContact {
  name: string;
  phone: string;
  relation: string;
  alert_threshold: "CAUTION" | "DANGER";
}

interface NavigatorWithContacts extends Navigator {
  contacts?: {
    select: (
      properties: string[],
      options?: { multiple?: boolean }
    ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
  };
}

export function isContactPickerSupported(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  return "contacts" in navigator && typeof (navigator as NavigatorWithContacts).contacts?.select === "function";
}

export async function pickDeviceContacts(): Promise<PickedContact[]> {
  if (!isContactPickerSupported()) {
    throw new Error(
      "Contact Picker is only supported on Chrome/Edge for Android over HTTPS. Use the Add Member form below."
    );
  }
  const nav = navigator as NavigatorWithContacts;
  const selected = await nav.contacts!.select(["name", "tel"], { multiple: true });
  const results: PickedContact[] = [];
  const seen = new Set<string>();

  for (const c of selected || []) {
    const name = (c.name && c.name[0]) ? c.name[0].trim() : "Family Member";
    const rawTel = (c.tel && c.tel[0]) ? c.tel[0].trim() : "";
    const norm = normalizePhoneInput(rawTel);
    const phone = norm || rawTel;
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    results.push({ name, phone, relation: "Family", alert_threshold: "CAUTION" });
  }
  return results;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface GuardianStatusResponse {
  paired: boolean;
  device_id?: string;
  protected_label?: string;
  protected_phone?: string;
  guardian_name?: string;
  guardian_phone?: string;
  share_raw_context?: boolean;
  is_paused?: boolean;
  push_enabled?: boolean;
  active_count?: number;
  total_count?: number;
  push_count?: number;
}

export interface FamilyMember {
  member_id: string;
  device_id: string;
  name: string;
  relation: string;
  phone: string;
  status: "pending" | "active" | "paused";
  consent_method: string;
  alert_threshold: "CAUTION" | "DANGER";
  push_count: number;
  push_enabled: boolean;
  invite_active: boolean;
  invite_url: string | null;
  pair_token: string | null;
  challenge_expires_at: string | null;
  created_at: string;
}

export interface FamilyCircleResponse {
  device_id: string;
  protected_label: string;
  protected_phone: string;
  share_raw_context: boolean;
  is_paused: boolean;
  members: FamilyMember[];
  active_count: number;
  total_count: number;
  push_count: number;
}

export interface BulkAddedMember {
  member_id: string;
  name: string;
  relation: string;
  phone: string;
  status: string;
  alert_threshold: "CAUTION" | "DANGER";
  pair_token: string | null;
  invite_url: string | null;
  qr_data_url: string | null;
  expires_at: string | null;
  delivery: {
    otp_requested: boolean;
    delivered_via_twilio: boolean;
    channel: string;
    reason: string;
    dev_otp_preview?: string;
  };
}

export interface InvitePreviewResponse {
  pair_token: string;
  device_id: string;
  member_id: string;
  member_name: string;
  relation: string;
  protected_label: string;
  alert_threshold: string;
  share_raw_context: boolean;
  expired: boolean;
  expires_at: string;
}

export interface RefreshInviteResponse {
  member_id: string;
  device_id: string;
  name: string;
  phone: string;
  pair_token: string;
  invite_url: string | null;
  qr_data_url: string | null;
  expires_at: string;
  expires_in_minutes: number;
  delivered_via_twilio: boolean;
  delivery_channel: string;
  delivery_reason: string;
  dev_otp_preview?: string;
}

export interface GuardianAlertRecord {
  alert_id: string;
  device_id: string;
  session_id: string;
  severity: "SAFE" | "CAUTION" | "DANGER";
  risk_score: number;
  scam_archetype: string;
  delivery_channels: string[];
  created_at: string;
  payload: {
    alert_id: string;
    protected_user_label: string;
    protected_phone?: string;
    guardian_name?: string;
    severity: string;
    risk_score: number;
    scam_archetype: string;
    modality?: string;
    raw_context?: string;
    top_reasons?: string[];
    member_results?: Array<{
      member_id: string;
      name: string;
      relation: string;
      channels: string[];
    }>;
    indicators?: {
      urls?: string[];
      upi_vpas?: string[];
      phone_numbers?: string[];
      remote_tools?: string[];
      apk_package?: string | null;
      apk_permissions?: string[];
    };
    verify_url?: string | null;
    report_pdf_url?: string | null;
  };
}

// ---------------------------------------------------------------------------
// API Helpers
// ---------------------------------------------------------------------------

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function uint8ArraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export async function getBrowserPushSubscriptionJson(): Promise<Record<string, unknown> | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    return null;
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Notification permission was denied. Enable notifications in browser settings.");
  }

  const registration = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;

  const keyResp = await fetch(apiUrl("/api/guardian/vapid-public-key"));
  if (!keyResp.ok) throw new Error("Could not retrieve server VAPID public key.");
  const { public_key: publicKey } = await keyResp.json();
  const applicationServerKey = urlBase64ToUint8Array(publicKey);

  let subscription = await registration.pushManager.getSubscription();
  if (subscription && subscription.options?.applicationServerKey) {
    const existingKey = new Uint8Array(subscription.options.applicationServerKey);
    if (!uint8ArraysEqual(existingKey, applicationServerKey)) {
      await subscription.unsubscribe();
      subscription = null;
    }
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
    });
  }
  return subscription.toJSON() as Record<string, unknown>;
}

export async function fetchGuardianStatus(deviceId: string): Promise<GuardianStatusResponse> {
  const resp = await fetch(apiUrl(`/api/guardian/status/${encodeURIComponent(deviceId)}`), {
    headers: authHeaders({ owner: true, guardianDeviceId: deviceId }),
  });
  if (!resp.ok) throw new Error(`Status check failed (${resp.status})`);
  return resp.json();
}

export async function fetchFamilyMembers(deviceId: string): Promise<FamilyCircleResponse | null> {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const resp = await fetch(
    apiUrl(`/api/guardian/members/${encodeURIComponent(deviceId)}?frontend_origin=${encodeURIComponent(origin)}`),
    { headers: authHeaders({ owner: true }) }
  );
  if (resp.status === 404 || resp.status === 401) return null;
  if (!resp.ok) throw new Error(`Failed to load family members (${resp.status})`);
  return resp.json();
}

export async function bulkAddMembers(payload: {
  device_id: string;
  protected_label: string;
  protected_phone: string;
  share_raw_context: boolean;
  contacts: PickedContact[];
  send_otp: boolean;
}): Promise<{
  status: string;
  device_id: string;
  owner_token?: string;
  added: BulkAddedMember[];
  errors: Array<{ name: string; phone: string; error: string }>;
  dev_otp_preview_enabled: boolean;
}> {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const resp = await fetch(apiUrl("/api/guardian/members/bulk-add"), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders({ owner: true }) },
    body: JSON.stringify({ ...payload, frontend_origin: origin }),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.detail || `Failed to add contacts (${resp.status})`);
  }
  const data = await resp.json();
  if (data.owner_token) setOwnerToken(data.owner_token);
  return data;
}

export async function updateDeviceSettings(payload: {
  device_id: string;
  protected_label?: string;
  protected_phone?: string;
  share_raw_context?: boolean;
  is_paused?: boolean;
}) {
  const resp = await fetch(apiUrl("/api/guardian/device"), {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...authHeaders({ owner: true }) },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.detail || `Failed to update device settings (${resp.status})`);
  }
  return resp.json();
}

export async function refreshMemberInvite(memberId: string, sendOtp: boolean): Promise<RefreshInviteResponse> {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const resp = await fetch(apiUrl(`/api/guardian/members/${encodeURIComponent(memberId)}/invite`), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders({ owner: true }) },
    body: JSON.stringify({ send_otp: sendOtp, frontend_origin: origin }),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.detail || `Failed to generate invite (${resp.status})`);
  }
  return resp.json();
}

export async function verifyMemberOtp(memberId: string, otpCode: string) {
  const resp = await fetch(apiUrl(`/api/guardian/members/${encodeURIComponent(memberId)}/verify-otp`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ otp_code: otpCode }),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.detail || `OTP verification failed (${resp.status})`);
  }
  return resp.json();
}

export async function updateMember(
  memberId: string,
  patch: { status?: "active" | "paused"; alert_threshold?: "CAUTION" | "DANGER"; name?: string; relation?: string }
) {
  const resp = await fetch(apiUrl(`/api/guardian/members/${encodeURIComponent(memberId)}`), {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...authHeaders({ owner: true }) },
    body: JSON.stringify(patch),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.detail || `Failed to update member (${resp.status})`);
  }
  return resp.json();
}

export async function removeMember(memberId: string) {
  const resp = await fetch(apiUrl(`/api/guardian/members/${encodeURIComponent(memberId)}`), {
    method: "DELETE",
    headers: authHeaders({ owner: true }),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.detail || `Failed to remove member (${resp.status})`);
  }
  return resp.json();
}

export async function fetchInvitePreview(pairToken: string): Promise<InvitePreviewResponse> {
  const resp = await fetch(apiUrl(`/api/guardian/invite/${encodeURIComponent(pairToken)}`));
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.detail || `Invite link not found or expired (${resp.status})`);
  }
  return resp.json();
}

export async function approveInviteLink(
  pairToken: string,
  subscription: Record<string, unknown> | null,
  protectedLabelHint = "Family Member"
) {
  const resp = await fetch(apiUrl(`/api/guardian/invite/${encodeURIComponent(pairToken)}/approve`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      subscription,
      user_agent: typeof navigator !== "undefined" ? navigator.userAgent : "",
    }),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.detail || `Approval failed (${resp.status})`);
  }
  const data = await resp.json();
  if (data.guardian_token) {
    saveGuardianLink({
      device_id: data.device_id,
      member_id: data.member_id,
      member_name: data.member_name,
      protected_label: protectedLabelHint,
      guardian_token: data.guardian_token,
    });
  }
  return data;
}

export async function toggleGuardianPause(deviceId: string, paused: boolean) {
  const resp = await fetch(apiUrl("/api/guardian/pause"), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders({ owner: true }) },
    body: JSON.stringify({ device_id: deviceId, paused }),
  });
  if (!resp.ok) throw new Error(`Failed to toggle pause (${resp.status})`);
  return resp.json();
}

export async function revokeGuardianPair(deviceId: string) {
  const resp = await fetch(apiUrl(`/api/guardian/pair/${encodeURIComponent(deviceId)}`), {
    method: "DELETE",
    headers: authHeaders({ owner: true }),
  });
  if (!resp.ok) throw new Error(`Failed to revoke pairing (${resp.status})`);
  clearOwnerToken();
  return resp.json();
}

export async function fetchGuardianAlerts(deviceId: string): Promise<GuardianAlertRecord[]> {
  const resp = await fetch(apiUrl(`/api/guardian/alerts/${encodeURIComponent(deviceId)}`), {
    headers: authHeaders({ owner: true, guardianDeviceId: deviceId }),
  });
  if (!resp.ok) return [];
  const data = await resp.json();
  return Array.isArray(data.alerts) ? data.alerts : [];
}

export async function triggerTestGuardianAlert(deviceId: string, memberId?: string) {
  const q = memberId ? `?member_id=${encodeURIComponent(memberId)}` : "";
  const resp = await fetch(apiUrl(`/api/guardian/test-alert/${encodeURIComponent(deviceId)}${q}`), {
    method: "POST",
    headers: authHeaders({ owner: true }),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.detail || `Test alert failed (${resp.status})`);
  }
  return resp.json();
}

export async function registerGuardianWebPush(deviceId: string, memberId?: string): Promise<void> {
  const subJson = await getBrowserPushSubscriptionJson();
  if (!subJson) {
    throw new Error("Web Push notifications are not supported by this browser.");
  }
  const saveResp = await fetch(apiUrl("/api/guardian/push/subscribe"), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders({ owner: true, guardianDeviceId: deviceId }) },
    body: JSON.stringify({
      device_id: deviceId,
      member_id: memberId,
      subscription: subJson,
      user_agent: typeof navigator !== "undefined" ? navigator.userAgent : "",
    }),
  });
  if (!saveResp.ok) {
    const err = await saveResp.json().catch(() => ({}));
    throw new Error(err.detail || "Could not link phone push subscription to this device.");
  }
}
