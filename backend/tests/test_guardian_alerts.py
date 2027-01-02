"""
Unit and integration tests for CyberGuard AI Real-Time Guardian Alert System.
Covers SQLite consent OTP pairing, RFC 8291 Web Push encryption, false-positive
dampening, critical threat escalation, Twilio fallback, and API route handlers.
"""
import base64
import json
import os
import sys
from pathlib import Path

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from api.guardian_routes import (
    ApproveInviteRequest,
    BulkAddMembersRequest,
    ContactMemberInput,
    PairRequest,
    PairVerifyRequest,
    PauseToggleRequest,
    UpdateMemberRequest,
    approve_invite_link,
    bulk_add_family_members,
    delete_family_member,
    get_family_members,
    get_pairing_status,
    get_recent_alerts,
    patch_family_member,
    preview_invite_link,
    request_guardian_pair,
    toggle_guardian_pause,
    unlink_guardian,
    verify_guardian_pair,
)
from fastapi import HTTPException
from config import settings
from models.schemas import (
    ApkInspectionResult,
    CoercionAnalysis,
    ForensicEvidence,
    RiskVerdict,
    ScamArchetype,
)
from services.guardian_notifier import (
    dispatch_guardian_alert,
    encrypt_web_push_payload,
    send_twilio_message_with_status,
    should_dispatch_guardian_alert,
)
from services.guardian_store import (
    approve_invite_token,
    create_pairing_otp,
    get_active_guardian,
    list_guardian_alerts,
    list_member_subscriptions,
    normalize_phone_e164,
    revoke_guardian,
    save_guardian_push_subscription,
    save_member_push_subscription,
    set_guardian_paused,
    upsert_guardian_member,
    verify_pairing_otp,
)


def _run_coro_sync(coro):
    try:
        while True:
            coro.send(None)
    except StopIteration as stop:
        return stop.value


@pytest.fixture
def isolated_guardian_db(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "GUARDIAN_DB_PATH", tmp_path / "guardian_test.db")
    monkeypatch.setattr(settings, "DATA_DIR", tmp_path)
    return tmp_path


def test_consent_otp_pairing_pause_and_revoke(isolated_guardian_db):
    dev_id = "DEV-MOM-01"
    otp = create_pairing_otp(
        device_id=dev_id,
        guardian_phone="+919876543210",
        protected_label="Mom",
        guardian_name="Rohan",
        protected_phone="+919111122222",
        share_raw_context=True,
    )
    assert len(otp) == 6
    assert get_active_guardian(dev_id) is None  # Not verified yet

    # Wrong OTP rejected
    assert verify_pairing_otp(dev_id, "000000") is False
    assert get_active_guardian(dev_id) is None

    # Correct OTP verifies pairing
    assert verify_pairing_otp(dev_id, otp) is True
    active = get_active_guardian(dev_id)
    assert active is not None
    assert active["protected_label"] == "Mom"
    assert active["share_raw_context"] == 1

    # Pausing suspends active dispatch without deleting consent record
    assert set_guardian_paused(dev_id, True) is True
    assert get_active_guardian(dev_id) is None
    assert set_guardian_paused(dev_id, False) is True
    assert get_active_guardian(dev_id) is not None

    # Revoke deletes completely
    revoke_guardian(dev_id)
    assert get_active_guardian(dev_id) is None


def test_false_positive_dampening_and_critical_bypass(isolated_guardian_db):
    dev_id = "DEV-MOM-02"

    # 1. Safe verdict -> never alerts
    safe_verdict = RiskVerdict(
        risk_score=0,
        severity="SAFE",
        confidence=0.95,
        scam_archetype=ScamArchetype.LEGITIMATE_SAFE,
        actionable_advisory="Safe",
    )
    assert should_dispatch_guardian_alert(dev_id, ForensicEvidence(), safe_verdict, None) == (False, False)

    # 2. Official allowlisted bank domain flagged lightly -> suppressed
    caution_verdict = RiskVerdict(
        risk_score=35,
        severity="CAUTION",
        confidence=0.82,
        scam_archetype=ScamArchetype.UNKNOWN_SUSPICIOUS,
        actionable_advisory="Check domain",
    )
    official_ev = ForensicEvidence(extracted_urls=["https://sbi.co.in/login"])
    assert should_dispatch_guardian_alert(dev_id, official_ev, caution_verdict, None) == (False, False)

    # 3. Weak CAUTION without IOC or coercion -> suppressed
    assert should_dispatch_guardian_alert(dev_id, ForensicEvidence(), caution_verdict, None) == (False, False)

    # 4. Actionable CAUTION -> first alerts, duplicate within 15m suppressed
    caution_ev = ForensicEvidence(upi_vpas=["ramesh.bill@okaxis"])
    assert should_dispatch_guardian_alert(dev_id, caution_ev, caution_verdict, None) == (True, False)
    assert should_dispatch_guardian_alert(dev_id, caution_ev, caution_verdict, None) == (False, False)

    # 5. Critical DANGER APK trojan -> always bypasses cooldown & triggers escalation
    apk_ev = ForensicEvidence(
        apk_analysis=ApkInspectionResult(
            is_valid_apk=True,
            filename="RTO_eChallan.apk",
            sms_interception_risk=True,
            accessibility_abuse_risk=True,
        ),
        upi_vpas=["ramesh.bill@okaxis"],
    )
    danger_verdict = RiskVerdict(
        risk_score=95,
        severity="DANGER",
        confidence=0.95,
        scam_archetype=ScamArchetype.APK_TROJAN_MALWARE,
        actionable_advisory="Do not install",
    )
    assert should_dispatch_guardian_alert(dev_id, apk_ev, danger_verdict, None) == (True, True)


def test_rfc8291_web_push_encryption_roundtrip(isolated_guardian_db):
    ua_priv = ec.generate_private_key(ec.SECP256R1())
    ua_pub_bytes = ua_priv.public_key().public_bytes(
        serialization.Encoding.X962,
        serialization.PublicFormat.UncompressedPoint,
    )
    auth_secret = os.urandom(16)

    subscription = {
        "endpoint": "https://fcm.googleapis.com/fcm/send/demo-token-123",
        "keys": {
            "p256dh": base64.urlsafe_b64encode(ua_pub_bytes).rstrip(b"=").decode("ascii"),
            "auth": base64.urlsafe_b64encode(auth_secret).rstrip(b"=").decode("ascii"),
        },
    }
    sample_payload = json.dumps({"alert_id": "ALRT-1", "risk_score": 95}).encode("utf-8")

    body, headers = encrypt_web_push_payload(subscription, sample_payload, urgency="high")
    assert headers["Content-Encoding"] == "aes128gcm"
    assert headers["Authorization"].startswith("vapid t=")
    assert ", k=" in headers["Authorization"]

    # Decrypt body as client browser push agent to verify cryptographic accuracy
    salt = body[:16]
    idlen = body[20]
    as_pub_bytes = body[21 : 21 + idlen]
    ciphertext = body[21 + idlen :]

    as_pub = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), as_pub_bytes)
    shared = ua_priv.exchange(ec.ECDH(), as_pub)
    ikm = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=auth_secret,
        info=b"WebPush: info\x00" + ua_pub_bytes + as_pub_bytes,
    ).derive(shared)
    cek = HKDF(
        algorithm=hashes.SHA256(),
        length=16,
        salt=salt,
        info=b"Content-Encoding: aes128gcm\x00",
    ).derive(ikm)
    nonce = HKDF(
        algorithm=hashes.SHA256(),
        length=12,
        salt=salt,
        info=b"Content-Encoding: nonce\x00",
    ).derive(ikm)
    plaintext = AESGCM(cek).decrypt(nonce, ciphertext, None)
    assert plaintext.endswith(b"\x02")
    assert json.loads(plaintext[:-1].decode("utf-8"))["alert_id"] == "ALRT-1"


def test_dispatch_cascade_and_privacy_toggle(isolated_guardian_db, monkeypatch):
    dev_id = "DEV-MOM-03"
    otp = create_pairing_otp(
        device_id=dev_id,
        guardian_phone="+919876543210",
        protected_label="Mom",
        share_raw_context=True,
    )
    assert verify_pairing_otp(dev_id, otp) is True
    save_guardian_push_subscription(
        dev_id,
        {"endpoint": "https://push.example/1", "keys": {"p256dh": "x", "auth": "y"}},
    )

    twilio_calls = []

    async def _fake_push(sub_json, payload, is_critical):
        return False  # Simulate push failure to force WhatsApp -> SMS cascade

    async def _fake_twilio(to_number, body, use_whatsapp=True):
        twilio_calls.append((use_whatsapp, body))
        # Fail WhatsApp, succeed SMS
        return not use_whatsapp

    monkeypatch.setattr("services.guardian_notifier._send_web_push", _fake_push)
    monkeypatch.setattr("services.guardian_notifier.send_twilio_message", _fake_twilio)

    ev = ForensicEvidence(
        remote_access_tools_detected=["AnyDesk"],
        phone_numbers=["+919999988888"],
    )
    verdict = RiskVerdict(
        risk_score=90,
        severity="DANGER",
        confidence=0.95,
        scam_archetype=ScamArchetype.REMOTE_ACCESS_SCAM,
        reasoning=["AnyDesk screen share demanded (+40 pts)"],
        actionable_advisory="Hang up immediately",
    )

    alert = _run_coro_sync(
        dispatch_guardian_alert(
            device_id=dev_id,
            session_id="CG-TST99",
            raw_unredacted_text="Install AnyDesk now or CBI will arrest you",
            evidence=ev,
            verdict=verdict,
            coercion=CoercionAnalysis(coercion_score=50),
            modality="whatsapp",
            report_pdf_url="/api/reports/test.pdf",
        )
    )
    assert alert is not None
    assert "Install AnyDesk now" in alert["raw_context"]
    assert twilio_calls[0][0] is True   # Attempted WhatsApp first
    assert twilio_calls[1][0] is False  # Escalated to SMS fallback

    logged = list_guardian_alerts(dev_id)
    assert len(logged) == 1
    assert "twilio_sms" in logged[0]["delivery_channels"]


def test_twilio_sms_number_diagnostic_when_unset(monkeypatch):
    monkeypatch.setattr(settings, "TWILIO_ACCOUNT_SID", "")
    monkeypatch.setattr(settings, "TWILIO_AUTH_TOKEN", "")
    ok_missing, reason_missing = _run_coro_sync(
        send_twilio_message_with_status("+919876543210", "OTP", use_whatsapp=True)
    )
    assert ok_missing is False
    assert "not configured" in reason_missing

    monkeypatch.setattr(settings, "TWILIO_ACCOUNT_SID", "AC_dummy_sid")
    monkeypatch.setattr(settings, "TWILIO_AUTH_TOKEN", "dummy_token")
    monkeypatch.setattr(settings, "TWILIO_SMS_NUMBER", "")
    ok_sms, reason_sms = _run_coro_sync(
        send_twilio_message_with_status("+919876543210", "OTP", use_whatsapp=False)
    )
    assert ok_sms is False
    assert "TWILIO_SMS_NUMBER not configured" in reason_sms


def test_guardian_routes_consent_lifecycle(isolated_guardian_db, monkeypatch):
    async def _noop_twilio(*args, **kwargs):
        return False, "not configured"

    monkeypatch.setattr("api.guardian_routes.send_twilio_message_with_status", _noop_twilio)
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "GUARDIAN_DEV_OTP_PREVIEW", True)
    monkeypatch.setattr(settings, "TWILIO_ACCOUNT_SID", "")
    dev_id = "DEV-ROUTE-01"

    # In production, OTP preview MUST NOT be leaked even if GUARDIAN_DEV_OTP_PREVIEW=True
    req_res = _run_coro_sync(
        request_guardian_pair(
            PairRequest(
                device_id=dev_id,
                guardian_phone="+919876543210",
                protected_label="Mom",
                share_raw_context=True,
            )
        )
    )
    assert req_res["status"] == "otp_issued"
    assert req_res["delivered_via_twilio"] is False
    assert "not configured" in req_res["delivery_reason"]
    assert "demo_otp_preview" not in req_res

    # In explicit dev mode with GUARDIAN_DEV_OTP_PREVIEW=True, preview IS included
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    req_dev = _run_coro_sync(
        request_guardian_pair(
            PairRequest(
                device_id=dev_id,
                guardian_phone="+919876543210",
                protected_label="Mom",
                share_raw_context=True,
            )
        )
    )
    otp = req_dev["demo_otp_preview"]

    ver_res = _run_coro_sync(verify_guardian_pair(PairVerifyRequest(device_id=dev_id, otp_code=otp)))
    assert ver_res["status"] == "paired"

    st = _run_coro_sync(get_pairing_status(dev_id))
    assert st["paired"] is True
    assert st["is_paused"] is False

    p_res = _run_coro_sync(toggle_guardian_pause(PauseToggleRequest(device_id=dev_id, paused=True)))
    assert p_res["is_paused"] is True

    alerts_res = _run_coro_sync(get_recent_alerts(dev_id))
    assert alerts_res["alerts"] == []

    rev_res = _run_coro_sync(unlink_guardian(dev_id))
    assert rev_res["status"] == "revoked"
    st_after = _run_coro_sync(get_pairing_status(dev_id))
    assert st_after["paired"] is False


def test_family_circle_bulk_contacts_auth_and_qr_approval(isolated_guardian_db, monkeypatch):
    dev_id = "DEV-CIRCLE-01"

    # Phone normalization
    assert normalize_phone_e164("98765 43210") == "+919876543210"
    assert normalize_phone_e164("09876543210") == "+919876543210"
    assert normalize_phone_e164("+1 (415) 523-8886") == "+14155238886"
    assert normalize_phone_e164("bad-phone") == ""

    # Bulk add 3 contacts from phonebook
    res = _run_coro_sync(
        bulk_add_family_members(
            BulkAddMembersRequest(
                device_id=dev_id,
                protected_label="Mom",
                protected_phone="9111122222",
                share_raw_context=True,
                send_otp=False,
                contacts=[
                    ContactMemberInput(name="Rohan", phone="98765 43210", relation="Son", alert_threshold="CAUTION"),
                    ContactMemberInput(name="Priya", phone="+919876543211", relation="Daughter", alert_threshold="DANGER"),
                    ContactMemberInput(name="Dad", phone="09876543212", relation="Spouse", alert_threshold="CAUTION"),
                ],
            )
        )
    )
    owner_token = res["owner_token"]
    assert owner_token.startswith("own_")
    assert len(res["added"]) == 3

    # Listing members without owner_token must fail with 401
    with pytest.raises(HTTPException) as exc:
        _run_coro_sync(get_family_members(dev_id, x_owner_token="wrong"))
    assert exc.value.status_code == 401

    # Listing with valid owner_token returns all 3
    circle = _run_coro_sync(get_family_members(dev_id, x_owner_token=owner_token))
    assert circle["total_count"] == 3
    assert circle["active_count"] == 0

    # Approve first member (Rohan) via QR invite token + attach two push subscriptions (phone + laptop)
    rohan_tok = res["added"][0]["pair_token"]
    preview = _run_coro_sync(preview_invite_link(rohan_tok))
    assert preview["member_name"] == "Rohan"
    assert preview["expired"] is False

    app1 = _run_coro_sync(
        approve_invite_link(
            rohan_tok,
            ApproveInviteRequest(subscription={"endpoint": "https://push.example/rohan-phone", "keys": {"p256dh": "a", "auth": "b"}}),
        )
    )
    assert app1["status"] == "active"
    assert app1["push_enabled"] is True
    rohan_id = app1["member_id"]
    rohan_gtok = app1["guardian_token"]

    # Adding second push device for Rohan does NOT overwrite the first
    assert save_member_push_subscription(
        rohan_id,
        dev_id,
        {"endpoint": "https://push.example/rohan-laptop", "keys": {"p256dh": "c", "auth": "d"}},
    ) is True
    assert len(list_member_subscriptions(rohan_id)) == 2

    # Approve Priya (DANGER only)
    priya_tok = res["added"][1]["pair_token"]
    app2 = _run_coro_sync(approve_invite_link(priya_tok, ApproveInviteRequest()))
    assert app2["status"] == "active"

    # Guardian token can read alerts, but CANNOT delete members (owner only)
    alerts = _run_coro_sync(get_recent_alerts(dev_id, x_guardian_token=rohan_gtok))
    assert alerts["alerts"] == []
    with pytest.raises(HTTPException) as exc2:
        _run_coro_sync(delete_family_member(rohan_id, x_owner_token=rohan_gtok))
    assert exc2.value.status_code == 401

    # CAUTION alert fans out ONLY to Rohan (CAUTION+), NOT Priya (DANGER only), and prunes 410 subscription
    push_calls = []

    async def _fake_push_status(sub_json, payload, is_critical):
        ep = json.loads(sub_json)["endpoint"]
        push_calls.append(ep)
        if ep.endswith("rohan-laptop"):
            return False, 410  # Expired subscription -> must be pruned!
        return True, 201

    async def _fake_twilio(to_number, body, use_whatsapp=True):
        return False

    monkeypatch.setattr("services.guardian_notifier._send_web_push_with_status", _fake_push_status)
    monkeypatch.setattr("services.guardian_notifier.send_twilio_message", _fake_twilio)

    caution_ev = ForensicEvidence(upi_vpas=["scam@okaxis"])
    caution_verdict = RiskVerdict(
        risk_score=45,
        severity="CAUTION",
        confidence=0.9,
        scam_archetype=ScamArchetype.UNKNOWN_SUSPICIOUS,
        actionable_advisory="Be careful",
    )
    alert = _run_coro_sync(
        dispatch_guardian_alert(
            device_id=dev_id,
            session_id="CG-MULTI-1",
            raw_unredacted_text="Pay Rs 5000 to scam@okaxis",
            evidence=caution_ev,
            verdict=caution_verdict,
            coercion=CoercionAnalysis(coercion_score=30),
        )
    )
    assert alert is not None
    assert len(alert["member_results"]) == 1
    assert alert["member_results"][0]["name"] == "Rohan"
    assert alert["member_results"][0]["pruned_subscriptions"] == 1
    # Dead laptop subscription was automatically deleted
    assert len(list_member_subscriptions(rohan_id)) == 1

    # DANGER alert reaches BOTH Rohan and Priya
    danger_verdict = RiskVerdict(
        risk_score=95,
        severity="DANGER",
        confidence=0.98,
        scam_archetype=ScamArchetype.APK_TROJAN_MALWARE,
        actionable_advisory="Do not install",
    )
    alert2 = _run_coro_sync(
        dispatch_guardian_alert(
            device_id=dev_id,
            session_id="CG-MULTI-2",
            raw_unredacted_text="Install KYC.apk immediately",
            evidence=ForensicEvidence(apk_analysis=ApkInspectionResult(is_valid_apk=True, filename="KYC.apk", sms_interception_risk=True)),
            verdict=danger_verdict,
            coercion=CoercionAnalysis(coercion_score=60),
        )
    )
    assert alert2 is not None
    names = {mr["name"] for mr in alert2["member_results"]}
    assert names == {"Rohan", "Priya"}

    # Owner can pause & remove a single member without affecting others
    upd = _run_coro_sync(
        patch_family_member(rohan_id, UpdateMemberRequest(status="paused", alert_threshold="DANGER"), x_owner_token=owner_token)
    )
    assert upd["status"] == "paused"
    assert upd["alert_threshold"] == "DANGER"

    rem = _run_coro_sync(delete_family_member(rohan_id, x_owner_token=owner_token))
    assert rem["status"] == "removed"
    circle_after = _run_coro_sync(get_family_members(dev_id, x_owner_token=owner_token))
    assert circle_after["total_count"] == 2

