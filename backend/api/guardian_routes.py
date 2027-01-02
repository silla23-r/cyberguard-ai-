"""
FastAPI Router for CyberGuard AI Family Circle (Multi-Member Guardian Alerts).

Features:
- Bulk add unlimited family members from phone contacts or manual entry
- Dual mutual-consent paths:
  1. Free QR Code / Magic-Link approval (works immediately without Twilio)
  2. SMS / WhatsApp 6-digit OTP via Twilio (with real delivery diagnostics)
- Explicit dev-only flag for on-screen OTP preview (never silently exposed in production)
- Scoped owner_token / guardian_token authentication on sensitive endpoints
- Multi-device Web Push subscriptions & unified test/live fan-out alerts
"""
import base64
import io
import logging
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

from fastapi import APIRouter, Header, HTTPException, Query
from pydantic import BaseModel, Field

from api.websocket import ws_manager
from config import settings
from services.guardian_notifier import (
    dispatch_test_alert,
    get_vapid_public_key,
    send_twilio_message_with_status,
)
from services.guardian_store import (
    approve_invite_token,
    ensure_protected_device,
    get_invite_preview,
    get_member_by_id,
    get_protected_device,
    is_valid_guardian_token,
    is_valid_owner_token,
    list_guardian_alerts,
    list_guardian_members,
    normalize_phone_e164,
    refresh_member_challenge,
    remove_guardian_member,
    revoke_guardian,
    save_member_push_subscription,
    set_guardian_paused,
    update_guardian_member,
    update_protected_device_settings,
    upsert_guardian_member,
    verify_member_otp,
    verify_pairing_otp,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/guardian", tags=["Guardian Alerts"])


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _dev_otp_preview_allowed() -> bool:
    env = (settings.ENVIRONMENT or "").strip().lower()
    return env == "development" and bool(getattr(settings, "GUARDIAN_DEV_OTP_PREVIEW", False))


def _clean_param(value: Any) -> str:
    """Safely unwraps optional FastAPI Header/Query defaults when route functions are invoked directly in tests."""
    return value.strip() if isinstance(value, str) else ""


def _invite_base_url(frontend_origin: Optional[str] = None) -> str:
    configured = (getattr(settings, "FRONTEND_PUBLIC_URL", "") or "").strip()
    if configured:
        return configured.rstrip("/")
    origin = _clean_param(frontend_origin)
    if origin:
        return origin.rstrip("/")
    return (settings.SERVER_PUBLIC_URL or "http://localhost:3000").rstrip("/")


def _build_invite_url(pair_token: Optional[str], frontend_origin: Optional[str] = None) -> Optional[str]:
    if not pair_token:
        return None
    base = _invite_base_url(frontend_origin)
    return f"{base}/?pair={quote(pair_token)}"


def _make_qr_data_url(text: str) -> Optional[str]:
    if not text:
        return None
    try:
        import qrcode

        qr = qrcode.QRCode(version=1, box_size=6, border=2)
        qr.add_data(text)
        qr.make(fit=True)
        img = qr.make_image(fill_color="#101828", back_color="white")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return f"data:image/png;base64,{b64}"
    except Exception as exc:
        logger.warning(f"QR generation failed: {exc}")
        return None


def _extract_bearer(authorization: Optional[str]) -> str:
    raw = _clean_param(authorization)
    if not raw:
        return ""
    parts = raw.split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return raw


def _require_owner(
    device_id: str,
    x_owner_token: Optional[str],
    authorization: Optional[str] = None,
) -> Dict[str, Any]:
    device = get_protected_device(device_id)
    if not device:
        raise HTTPException(status_code=404, detail="Protected device not found.")
    token = _clean_param(x_owner_token) or _extract_bearer(authorization)
    if not is_valid_owner_token(device_id, token):
        raise HTTPException(status_code=401, detail="Valid X-Owner-Token is required for this action.")
    return device


def _require_owner_or_guardian(
    device_id: str,
    x_owner_token: Optional[str],
    x_guardian_token: Optional[str],
    authorization: Optional[str] = None,
) -> Tuple[str, Optional[Dict[str, Any]]]:
    device = get_protected_device(device_id)
    if not device:
        raise HTTPException(status_code=404, detail="Protected device not found.")
    own_tok = _clean_param(x_owner_token) or _extract_bearer(authorization)
    grd_tok = _clean_param(x_guardian_token) or _extract_bearer(authorization)
    if not (device.get("owner_token_hash") or ""):
        return "owner", None
    if own_tok and is_valid_owner_token(device_id, own_tok):
        return "owner", None
    if grd_tok:
        member = is_valid_guardian_token(device_id, grd_tok)
        if member:
            return "guardian", member
    raise HTTPException(status_code=401, detail="Valid owner or guardian token is required.")


async def _dispatch_otp_via_twilio(phone: str, otp: str, protected_label: str) -> Tuple[bool, str, str]:
    """Tries Twilio WhatsApp then SMS and returns (delivered, channel, diagnostic_reason)."""
    msg = (
        f"CyberGuard AI Consent OTP: {otp}. Share this 6-digit code with {protected_label} "
        "to join their Family Circle and receive real-time scam alerts."
    )
    wa_ok, wa_reason = await send_twilio_message_with_status(phone, msg, use_whatsapp=True)
    if wa_ok:
        return True, "whatsapp", "Sent via Twilio WhatsApp."

    sms_ok, sms_reason = await send_twilio_message_with_status(phone, msg, use_whatsapp=False)
    if sms_ok:
        return True, "sms", "Sent via Twilio SMS."

    return False, "none", f"WhatsApp: {wa_reason} | SMS: {sms_reason}"


async def _notify_circle_updated(device_id: str, event: str, member_id: Optional[str] = None) -> None:
    try:
        await ws_manager.broadcast_step(
            f"guardian:{device_id}",
            {"type": event, "device_id": device_id, "member_id": member_id},
        )
    except Exception:
        pass


def _serialize_member_for_owner(member: Dict[str, Any], frontend_origin: Optional[str] = None) -> Dict[str, Any]:
    pair_token = member.get("pair_token")
    invite_url = _build_invite_url(pair_token, frontend_origin) if pair_token else None
    return {
        "member_id": member["member_id"],
        "device_id": member["device_id"],
        "name": member["name"],
        "relation": member.get("relation", "Family"),
        "phone": member["phone"],
        "status": member["status"],
        "consent_method": member.get("consent_method", "qr_link"),
        "alert_threshold": member.get("alert_threshold", "CAUTION"),
        "push_count": int(member.get("push_count") or 0),
        "push_enabled": bool(member.get("push_enabled")),
        "invite_active": bool(member.get("invite_active")),
        "invite_url": invite_url,
        "pair_token": pair_token if member.get("invite_active") else None,
        "challenge_expires_at": member.get("challenge_expires_at"),
        "created_at": member.get("created_at"),
    }


# ---------------------------------------------------------------------------
# Request Schemas
# ---------------------------------------------------------------------------

class ContactMemberInput(BaseModel):
    name: str
    phone: str
    relation: str = "Family"
    alert_threshold: str = "CAUTION"


class BulkAddMembersRequest(BaseModel):
    device_id: str
    protected_label: str = "Mom"
    protected_phone: str = ""
    share_raw_context: bool = True
    contacts: List[ContactMemberInput] = Field(min_length=1, max_length=50)
    send_otp: bool = False
    frontend_origin: Optional[str] = None


class DeviceSettingsRequest(BaseModel):
    device_id: str
    protected_label: Optional[str] = None
    protected_phone: Optional[str] = None
    share_raw_context: Optional[bool] = None
    is_paused: Optional[bool] = None


class RefreshInviteRequest(BaseModel):
    send_otp: bool = False
    frontend_origin: Optional[str] = None


class UpdateMemberRequest(BaseModel):
    status: Optional[str] = None
    alert_threshold: Optional[str] = None
    name: Optional[str] = None
    relation: Optional[str] = None


class VerifyMemberOtpRequest(BaseModel):
    otp_code: str


class ApproveInviteRequest(BaseModel):
    subscription: Optional[Dict[str, Any]] = None
    user_agent: str = ""


class PairRequest(BaseModel):
    device_id: str
    guardian_phone: str
    guardian_name: str = "Family Guardian"
    protected_label: str = "Mom"
    protected_phone: str = ""
    share_raw_context: bool = True
    frontend_origin: Optional[str] = None


class PairVerifyRequest(BaseModel):
    device_id: str
    otp_code: str


class PauseToggleRequest(BaseModel):
    device_id: str
    paused: bool


class PushSubscribeRequest(BaseModel):
    device_id: str
    member_id: Optional[str] = None
    subscription: Dict[str, Any]
    user_agent: str = ""


# ---------------------------------------------------------------------------
# Public / VAPID
# ---------------------------------------------------------------------------

@router.get("/vapid-public-key")
async def vapid_public_key():
    """Returns the VAPID P-256 public key for PWA Service Worker push subscription."""
    return {"public_key": get_vapid_public_key()}


# ---------------------------------------------------------------------------
# Family Circle Multi-Member Endpoints
# ---------------------------------------------------------------------------

@router.post("/members/bulk-add")
async def bulk_add_family_members(
    req: BulkAddMembersRequest,
    x_owner_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    """Adds 1 or many family members (e.g., from device contacts) and issues per-member QR/OTP invites."""
    if not req.device_id.strip():
        raise HTTPException(status_code=400, detail="device_id is required.")

    existing_device = get_protected_device(req.device_id)
    if existing_device and existing_device.get("owner_token_hash"):
        tok = _clean_param(x_owner_token) or _extract_bearer(authorization)
        if not is_valid_owner_token(req.device_id, tok):
            raise HTTPException(status_code=401, detail="Valid X-Owner-Token is required to add members.")

    device, new_owner_token = ensure_protected_device(
        device_id=req.device_id,
        protected_label=req.protected_label,
        protected_phone=normalize_phone_e164(req.protected_phone) if req.protected_phone.strip() else "",
        share_raw_context=req.share_raw_context,
        issue_owner_token=True,
    )

    added: List[Dict[str, Any]] = []
    errors: List[Dict[str, str]] = []
    allow_dev_otp = _dev_otp_preview_allowed()

    for contact in req.contacts:
        norm_phone = normalize_phone_e164(contact.phone)
        if not norm_phone:
            errors.append({"name": contact.name, "phone": contact.phone, "error": "Invalid phone number (use E.164 like +919876543210)."})
            continue

        member, challenge = upsert_guardian_member(
            device_id=req.device_id,
            name=contact.name,
            phone=norm_phone,
            relation=contact.relation,
            alert_threshold=contact.alert_threshold,
            consent_method="otp" if req.send_otp else "qr_link",
            issue_challenge=True,
        )

        invite_url = _build_invite_url(challenge["pair_token"] if challenge else None, req.frontend_origin)
        qr_data_url = _make_qr_data_url(invite_url) if invite_url else None

        delivery_info: Dict[str, Any] = {
            "otp_requested": req.send_otp,
            "delivered_via_twilio": False,
            "channel": "none",
            "reason": "",
        }
        if req.send_otp and challenge:
            delivered, channel, reason = await _dispatch_otp_via_twilio(
                norm_phone, challenge["otp_code"], device["protected_label"]
            )
            delivery_info["delivered_via_twilio"] = delivered
            delivery_info["channel"] = channel
            delivery_info["reason"] = reason
            if not delivered and allow_dev_otp:
                delivery_info["dev_otp_preview"] = challenge["otp_code"]

        added.append(
            {
                "member_id": member["member_id"],
                "name": member["name"],
                "relation": member["relation"],
                "phone": member["phone"],
                "status": member["status"],
                "alert_threshold": member["alert_threshold"],
                "pair_token": challenge["pair_token"] if challenge else None,
                "invite_url": invite_url,
                "qr_data_url": qr_data_url,
                "expires_at": challenge["expires_at"] if challenge else None,
                "delivery": delivery_info,
            }
        )

    if not added and errors:
        raise HTTPException(status_code=400, detail=errors[0]["error"])

    await _notify_circle_updated(req.device_id, "guardian_circle_updated")

    response: Dict[str, Any] = {
        "status": "ok",
        "device_id": req.device_id,
        "added": added,
        "errors": errors,
        "dev_otp_preview_enabled": allow_dev_otp,
    }
    if new_owner_token:
        response["owner_token"] = new_owner_token
    return response


@router.get("/members/{device_id}")
async def get_family_members(
    device_id: str,
    frontend_origin: Optional[str] = Query(default=None),
    x_owner_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    """Returns all Family Circle members and device settings (requires owner token)."""
    device = _require_owner(device_id, x_owner_token, authorization)
    raw_members = list_guardian_members(device_id)
    members = [_serialize_member_for_owner(m, frontend_origin) for m in raw_members]
    return {
        "device_id": device["device_id"],
        "protected_label": device["protected_label"],
        "protected_phone": device["protected_phone"],
        "share_raw_context": bool(device["share_raw_context"]),
        "is_paused": bool(device["is_paused"]),
        "members": members,
        "active_count": sum(1 for m in members if m["status"] == "active"),
        "total_count": len(members),
        "push_count": sum(m["push_count"] for m in members),
    }


@router.patch("/device")
async def patch_protected_device(
    req: DeviceSettingsRequest,
    x_owner_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    _require_owner(req.device_id, x_owner_token, authorization)
    phone = None
    if req.protected_phone is not None:
        phone = normalize_phone_e164(req.protected_phone) if req.protected_phone.strip() else ""
    updated = update_protected_device_settings(
        device_id=req.device_id,
        protected_label=req.protected_label,
        protected_phone=phone,
        share_raw_context=req.share_raw_context,
        is_paused=req.is_paused,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Device not found.")
    return {
        "device_id": updated["device_id"],
        "protected_label": updated["protected_label"],
        "protected_phone": updated["protected_phone"],
        "share_raw_context": bool(updated["share_raw_context"]),
        "is_paused": bool(updated["is_paused"]),
    }


@router.post("/members/{member_id}/invite")
async def refresh_member_invite(
    member_id: str,
    req: RefreshInviteRequest,
    x_owner_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    """Generates a fresh 10-minute QR/magic-link invite (and optionally sends/resends Twilio OTP)."""
    member = get_member_by_id(member_id)
    if not member:
        raise HTTPException(status_code=404, detail="Family member not found.")
    device = _require_owner(member["device_id"], x_owner_token, authorization)

    refreshed = refresh_member_challenge(member_id)
    if not refreshed:
        raise HTTPException(status_code=404, detail="Family member not found.")
    member_row, challenge = refreshed
    invite_url = _build_invite_url(challenge["pair_token"], req.frontend_origin)
    qr_data_url = _make_qr_data_url(invite_url) if invite_url else None

    result: Dict[str, Any] = {
        "member_id": member_row["member_id"],
        "device_id": member_row["device_id"],
        "name": member_row["name"],
        "phone": member_row["phone"],
        "pair_token": challenge["pair_token"],
        "invite_url": invite_url,
        "qr_data_url": qr_data_url,
        "expires_at": challenge["expires_at"],
        "expires_in_minutes": 10,
        "delivered_via_twilio": False,
        "delivery_channel": "none",
        "delivery_reason": "",
    }
    if req.send_otp:
        delivered, channel, reason = await _dispatch_otp_via_twilio(
            member_row["phone"], challenge["otp_code"], device["protected_label"]
        )
        result["delivered_via_twilio"] = delivered
        result["delivery_channel"] = channel
        result["delivery_reason"] = reason
        if not delivered and _dev_otp_preview_allowed():
            result["dev_otp_preview"] = challenge["otp_code"]

    return result


@router.post("/members/{member_id}/verify-otp")
async def verify_family_member_otp(member_id: str, req: VerifyMemberOtpRequest):
    """Verifies a member's 6-digit consent OTP and activates alerts for that member."""
    res = verify_member_otp(member_id, req.otp_code)
    if not res:
        raise HTTPException(status_code=400, detail="Invalid, expired, or locked 6-digit Consent OTP.")
    member, guardian_token = res
    await _notify_circle_updated(member["device_id"], "guardian_member_updated", member["member_id"])
    return {
        "status": "active",
        "member_id": member["member_id"],
        "device_id": member["device_id"],
        "name": member["name"],
        "guardian_token": guardian_token,
    }


@router.patch("/members/{member_id}")
async def patch_family_member(
    member_id: str,
    req: UpdateMemberRequest,
    x_owner_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    member = get_member_by_id(member_id)
    if not member:
        raise HTTPException(status_code=404, detail="Family member not found.")
    _require_owner(member["device_id"], x_owner_token, authorization)

    updated = update_guardian_member(
        member_id=member_id,
        status=req.status,
        alert_threshold=req.alert_threshold,
        name=req.name,
        relation=req.relation,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Family member not found.")
    await _notify_circle_updated(updated["device_id"], "guardian_member_updated", updated["member_id"])
    return {
        "member_id": updated["member_id"],
        "device_id": updated["device_id"],
        "name": updated["name"],
        "relation": updated["relation"],
        "status": updated["status"],
        "alert_threshold": updated["alert_threshold"],
    }


@router.delete("/members/{member_id}")
async def delete_family_member(
    member_id: str,
    x_owner_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    member = get_member_by_id(member_id)
    if not member:
        raise HTTPException(status_code=404, detail="Family member not found.")
    _require_owner(member["device_id"], x_owner_token, authorization)
    device_id = remove_guardian_member(member_id)
    if device_id:
        await _notify_circle_updated(device_id, "guardian_member_updated", member_id)
    return {"status": "removed", "member_id": member_id}


# ---------------------------------------------------------------------------
# Guardian Phone QR / Magic-Link Approval Flow (Mutual Consent, Zero Twilio!)
# ---------------------------------------------------------------------------

@router.get("/invite/{pair_token}")
async def preview_invite_link(pair_token: str):
    """Public non-sensitive invite preview rendered on the Guardian's phone."""
    preview = get_invite_preview(pair_token)
    if not preview:
        raise HTTPException(status_code=404, detail="Invite link not found or already used.")
    return {
        "pair_token": preview["pair_token"],
        "device_id": preview["device_id"],
        "member_id": preview["member_id"],
        "member_name": preview["member_name"],
        "relation": preview["relation"],
        "protected_label": preview["protected_label"],
        "alert_threshold": preview["alert_threshold"],
        "share_raw_context": preview["share_raw_context"],
        "expired": preview["expired"],
        "expires_at": preview["expires_at"],
    }


@router.post("/invite/{pair_token}/approve")
async def approve_invite_link(pair_token: str, req: ApproveInviteRequest):
    """Guardian approves pairing from their own phone and optionally attaches Web Push immediately."""
    res = approve_invite_token(pair_token)
    if not res:
        raise HTTPException(status_code=400, detail="Invite link is invalid, expired, or already used.")
    member, guardian_token = res

    push_saved = False
    if req.subscription:
        push_saved = save_member_push_subscription(
            member_id=member["member_id"],
            device_id=member["device_id"],
            subscription=req.subscription,
            user_agent=req.user_agent,
        )

    await _notify_circle_updated(member["device_id"], "guardian_member_updated", member["member_id"])
    return {
        "status": "active",
        "device_id": member["device_id"],
        "member_id": member["member_id"],
        "member_name": member["name"],
        "guardian_token": guardian_token,
        "push_enabled": push_saved,
    }


# ---------------------------------------------------------------------------
# Web Push Subscription, Status, Alerts, Pause, Test, Revoke
# ---------------------------------------------------------------------------

@router.post("/push/subscribe")
async def subscribe_guardian_push(
    req: PushSubscribeRequest,
    x_owner_token: Optional[str] = Header(default=None),
    x_guardian_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    """Registers a Guardian phone/browser's Web Push subscription (supports multiple devices per member)."""
    role, authed_member = _require_owner_or_guardian(
        req.device_id, x_owner_token, x_guardian_token, authorization
    )

    target_member_id = req.member_id
    if role == "guardian" and authed_member:
        target_member_id = authed_member["member_id"]
    elif not target_member_id:
        members = [m for m in list_guardian_members(req.device_id) if m["status"] in ("active", "paused")]
        if members:
            target_member_id = members[0]["member_id"]

    if not target_member_id:
        raise HTTPException(status_code=404, detail="No verified Family Circle member found for subscription.")

    ok = save_member_push_subscription(
        member_id=target_member_id,
        device_id=req.device_id,
        subscription=req.subscription,
        user_agent=req.user_agent,
    )
    if not ok:
        raise HTTPException(status_code=404, detail="Member not found or consent not yet verified.")
    await _notify_circle_updated(req.device_id, "guardian_member_updated", target_member_id)
    return {"status": "subscribed", "device_id": req.device_id, "member_id": target_member_id}


@router.get("/status/{device_id}")
async def get_pairing_status(
    device_id: str,
    x_owner_token: Optional[str] = Header(default=None),
    x_guardian_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    """Returns summary status for header indicator and modal state."""
    device = get_protected_device(device_id)
    if not device:
        return {"paired": False, "active_count": 0, "total_count": 0, "push_count": 0}

    members = list_guardian_members(device_id)
    active_members = [m for m in members if m["status"] == "active"]
    verified_members = [m for m in members if m["status"] in ("active", "paused")]

    # Allow minimal non-sensitive status even without token (so header dot works cleanly);
    # only expose names/phones when caller presents a valid owner/guardian token (or legacy unowned row).
    has_token_lock = bool(device.get("owner_token_hash"))
    authed = not has_token_lock
    if has_token_lock:
        own_tok = _clean_param(x_owner_token) or _extract_bearer(authorization)
        grd_tok = _clean_param(x_guardian_token) or _extract_bearer(authorization)
        if own_tok and is_valid_owner_token(device_id, own_tok):
            authed = True
        elif grd_tok and is_valid_guardian_token(device_id, grd_tok):
            authed = True

    base: Dict[str, Any] = {
        "paired": len(verified_members) > 0,
        "device_id": device["device_id"],
        "is_paused": bool(device["is_paused"]),
        "active_count": len(active_members),
        "total_count": len(members),
        "push_count": sum(int(m.get("push_count") or 0) for m in verified_members),
        "push_enabled": any(m.get("push_enabled") for m in verified_members),
    }
    if authed:
        base["protected_label"] = device["protected_label"]
        base["protected_phone"] = device["protected_phone"]
        base["share_raw_context"] = bool(device["share_raw_context"])
        if verified_members:
            base["guardian_name"] = (
                verified_members[0]["name"]
                if len(verified_members) == 1
                else f"{len(verified_members)} Family Members"
            )
            base["guardian_phone"] = verified_members[0]["phone"]
    return base


@router.post("/pause")
async def toggle_guardian_pause(
    req: PauseToggleRequest,
    x_owner_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    """Pauses or resumes alerts for the entire Family Circle."""
    device = get_protected_device(req.device_id)
    if device and device.get("owner_token_hash"):
        tok = _clean_param(x_owner_token) or _extract_bearer(authorization)
        if not is_valid_owner_token(req.device_id, tok):
            raise HTTPException(status_code=401, detail="Valid X-Owner-Token is required.")
    ok = set_guardian_paused(req.device_id, req.paused)
    if not ok:
        raise HTTPException(status_code=404, detail="Active Family Circle not found.")
    return {"status": "paused" if req.paused else "active", "is_paused": req.paused}


@router.delete("/pair/{device_id}")
async def unlink_guardian(
    device_id: str,
    x_owner_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    """One-tap permanent consent revocation and purge of all Family Circle records."""
    device = get_protected_device(device_id)
    if device and device.get("owner_token_hash"):
        tok = _clean_param(x_owner_token) or _extract_bearer(authorization)
        if not is_valid_owner_token(device_id, tok):
            raise HTTPException(status_code=401, detail="Valid X-Owner-Token is required.")
    revoke_guardian(device_id)
    return {"status": "revoked"}


@router.get("/alerts/{device_id}")
async def get_recent_alerts(
    device_id: str,
    x_owner_token: Optional[str] = Header(default=None),
    x_guardian_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    """Fetches recent alerts dispatched for the linked protected device (auth-protected)."""
    device = get_protected_device(device_id)
    if not device:
        return {"device_id": device_id, "alerts": []}
    if device.get("owner_token_hash"):
        _require_owner_or_guardian(device_id, x_owner_token, x_guardian_token, authorization)
    alerts = list_guardian_alerts(device_id)
    return {"device_id": device_id, "alerts": alerts}


@router.post("/test-alert/{device_id}")
async def trigger_test_guardian_alert(
    device_id: str,
    member_id: Optional[str] = Query(default=None),
    x_owner_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    """Sends a harmless verification alert via the unified fan-out (WebSocket + Push + WA + SMS)."""
    device = get_protected_device(device_id)
    if device and device.get("owner_token_hash"):
        tok = _clean_param(x_owner_token) or _extract_bearer(authorization)
        if not is_valid_owner_token(device_id, tok):
            raise HTTPException(status_code=401, detail="Valid X-Owner-Token is required.")
    result = await dispatch_test_alert(device_id, member_id=member_id)
    if not result:
        raise HTTPException(status_code=404, detail="No active (unpaused) verified Family Circle member found.")
    return result


# ---------------------------------------------------------------------------
# Backwards-Compatible Single-Guardian Endpoints
# ---------------------------------------------------------------------------

@router.post("/pair/request")
async def request_guardian_pair(req: PairRequest):
    """Legacy single-member OTP pairing adapter backed by the new Family Circle store."""
    norm_phone = normalize_phone_e164(req.guardian_phone)
    if not req.device_id.strip() or not norm_phone:
        raise HTTPException(
            status_code=400,
            detail="device_id and a valid guardian_phone (e.g. +919876543210) are required.",
        )

    device, owner_token = ensure_protected_device(
        device_id=req.device_id,
        protected_label=req.protected_label,
        protected_phone=normalize_phone_e164(req.protected_phone) if req.protected_phone.strip() else "",
        share_raw_context=req.share_raw_context,
        issue_owner_token=False,
    )
    member, challenge = upsert_guardian_member(
        device_id=req.device_id,
        name=req.guardian_name,
        phone=norm_phone,
        relation="Guardian",
        consent_method="otp",
        issue_challenge=True,
    )
    otp = challenge["otp_code"] if challenge else ""
    delivered, channel, diag_reason = await _dispatch_otp_via_twilio(
        norm_phone, otp, device["protected_label"]
    )
    if not delivered:
        sid = (settings.TWILIO_ACCOUNT_SID or "").strip()
        if not sid or sid == "your_twilio_sid_here":
            delivery_reason = (
                "Twilio SMS/WhatsApp credentials are not configured on this server. "
                "Use the QR Code / Invite Link for free Web Push pairing (no Twilio required)."
            )
        else:
            delivery_reason = (
                f"Twilio delivery did not succeed ({diag_reason}). "
                "Use the QR Code / Invite Link or check your Twilio Sandbox / SMS number."
            )
    else:
        delivery_reason = f"sent_via_twilio_{channel}"

    invite_url = _build_invite_url(challenge["pair_token"] if challenge else None, req.frontend_origin)
    response: Dict[str, Any] = {
        "status": "otp_issued",
        "member_id": member["member_id"],
        "invite_url": invite_url,
        "qr_data_url": _make_qr_data_url(invite_url) if invite_url else None,
        "delivered_via_twilio": delivered,
        "delivery_reason": delivery_reason,
        "expires_in_minutes": 10,
    }
    if owner_token:
        response["owner_token"] = owner_token
    # Only expose OTP preview when explicitly enabled in local development!
    if not delivered and _dev_otp_preview_allowed():
        response["demo_otp_preview"] = otp
    return response


@router.post("/pair/verify")
async def verify_guardian_pair(req: PairVerifyRequest):
    """Legacy single-member OTP verification adapter."""
    if not verify_pairing_otp(req.device_id, req.otp_code):
        raise HTTPException(status_code=400, detail="Invalid, expired, or locked 6-digit Consent OTP.")
    device = get_protected_device(req.device_id)
    members = [m for m in list_guardian_members(req.device_id) if m["status"] == "active"]
    await _notify_circle_updated(req.device_id, "guardian_member_updated")
    return {
        "status": "paired",
        "device_id": req.device_id,
        "protected_label": device["protected_label"] if device else "Mom",
        "guardian_name": members[-1]["name"] if members else "Family Guardian",
    }
