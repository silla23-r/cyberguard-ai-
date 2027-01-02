"""
SQLite Persistence Store for CyberGuard AI Family Circle (Multi-Member Guardian Alerts).

Supports:
- Unlimited family members per protected device (bulk import from phone contacts)
- Mutual consent via QR / magic-link approval OR 6-digit SMS/WhatsApp OTP
- Scoped bearer token hashing (owner_token for protected device, guardian_token per member)
- Multi-device Web Push subscriptions per member (no overwriting)
- Per-member alert thresholds ('CAUTION' | 'DANGER') and pause controls
- SHA-256 alert cooldown deduplication and 24-hour audit history
- Automatic idempotent migration from legacy single-guardian `guardian_links` table
"""
import hashlib
import json
import re
import secrets
import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from config import settings

E164_RE = re.compile(r"^\+[1-9]\d{6,14}$")
VALID_THRESHOLDS = {"CAUTION", "DANGER"}
VALID_STATUSES = {"pending", "active", "paused"}


def _get_conn() -> sqlite3.Connection:
    db_path = settings.GUARDIAN_DB_PATH
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def hash_token(raw_token: str) -> str:
    return hashlib.sha256((raw_token or "").encode("utf-8")).hexdigest()


def verify_token_hash(raw_token: str, stored_hash: str) -> bool:
    if not raw_token or not stored_hash:
        return False
    return secrets.compare_digest(hash_token(raw_token.strip()), stored_hash)


def normalize_phone_e164(raw_phone: str, default_country_code: str = "+91") -> str:
    """Normalizes common local/international phone strings into strict E.164 format."""
    if not raw_phone:
        return ""
    cleaned = re.sub(r"[\s\-\(\)\.]", "", raw_phone.strip())
    if cleaned.startswith("whatsapp:"):
        cleaned = cleaned[len("whatsapp:") :]
    if cleaned.startswith("00") and len(cleaned) > 4:
        cleaned = "+" + cleaned[2:]
    elif not cleaned.startswith("+"):
        digits = re.sub(r"\D", "", cleaned)
        if len(digits) == 10 and digits[0] in "6789" and default_country_code == "+91":
            cleaned = f"+91{digits}"
        elif len(digits) == 11 and digits.startswith("0") and default_country_code == "+91":
            cleaned = f"+91{digits[1:]}"
        elif len(digits) == 12 and digits.startswith("91") and default_country_code == "+91":
            cleaned = f"+{digits}"
        else:
            cleaned = f"{default_country_code}{digits}" if digits else ""
    else:
        cleaned = "+" + re.sub(r"\D", "", cleaned[1:])

    return cleaned if E164_RE.match(cleaned) else ""


def _table_exists(conn: sqlite3.Connection, table_name: str) -> bool:
    row = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
        (table_name,),
    ).fetchone()
    return row is not None


def _migrate_legacy_links(conn: sqlite3.Connection) -> None:
    """Idempotently migrates rows from the old single-guardian `guardian_links` table."""
    if not _table_exists(conn, "guardian_links"):
        return

    rows = conn.execute("SELECT * FROM guardian_links").fetchall()
    for r in rows:
        row = dict(r)
        dev_id = (row.get("device_id") or "").strip()
        if not dev_id:
            continue
        created_at = row.get("created_at") or datetime.now(timezone.utc).isoformat()
        conn.execute(
            """
            INSERT OR IGNORE INTO protected_devices (
                device_id, protected_label, protected_phone, owner_token_hash,
                share_raw_context, is_paused, created_at
            ) VALUES (?, ?, ?, '', ?, ?, ?)
            """,
            (
                dev_id,
                row.get("protected_label") or "Mom",
                row.get("protected_phone") or "",
                int(row.get("share_raw_context", 1)),
                int(row.get("is_paused", 0)),
                created_at,
            ),
        )
        phone = normalize_phone_e164(row.get("guardian_phone") or "") or (row.get("guardian_phone") or "").strip()
        if not phone:
            continue
        status = "active" if int(row.get("is_verified", 0)) == 1 else "pending"
        existing = conn.execute(
            "SELECT member_id FROM guardian_members WHERE device_id = ? AND phone = ?",
            (dev_id, phone),
        ).fetchone()
        if existing:
            member_id = existing["member_id"]
        else:
            member_id = f"MEM-{uuid.uuid4().hex[:8].upper()}"
            conn.execute(
                """
                INSERT INTO guardian_members (
                    member_id, device_id, name, relation, phone, status,
                    guardian_token_hash, consent_method, alert_threshold, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, '', 'otp', 'CAUTION', ?)
                """,
                (
                    member_id,
                    dev_id,
                    row.get("guardian_name") or "Family Guardian",
                    "Guardian",
                    phone,
                    status,
                    created_at,
                ),
            )
        sub_json = row.get("push_subscription_json")
        if sub_json:
            try:
                parsed = json.loads(sub_json)
                endpoint = parsed.get("endpoint") or ""
                if endpoint:
                    conn.execute(
                        """
                        INSERT OR IGNORE INTO guardian_subscriptions (
                            sub_id, member_id, device_id, endpoint, subscription_json, user_agent, created_at
                        ) VALUES (?, ?, ?, ?, ?, 'migrated', ?)
                        """,
                        (f"SUB-{uuid.uuid4().hex[:8].upper()}", member_id, dev_id, endpoint, sub_json, created_at),
                    )
            except Exception:
                pass


def init_guardian_db() -> None:
    """Initializes Family Circle tables idempotently and migrates legacy records."""
    with _get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS protected_devices (
                device_id TEXT PRIMARY KEY,
                protected_label TEXT NOT NULL DEFAULT 'Mom',
                protected_phone TEXT NOT NULL DEFAULT '',
                owner_token_hash TEXT NOT NULL DEFAULT '',
                share_raw_context INTEGER NOT NULL DEFAULT 1,
                is_paused INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS guardian_members (
                member_id TEXT PRIMARY KEY,
                device_id TEXT NOT NULL,
                name TEXT NOT NULL,
                relation TEXT NOT NULL DEFAULT 'Family',
                phone TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                guardian_token_hash TEXT NOT NULL DEFAULT '',
                consent_method TEXT NOT NULL DEFAULT 'qr_link',
                alert_threshold TEXT NOT NULL DEFAULT 'CAUTION',
                created_at TEXT NOT NULL,
                UNIQUE(device_id, phone),
                FOREIGN KEY(device_id) REFERENCES protected_devices(device_id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS pairing_challenges (
                challenge_id TEXT PRIMARY KEY,
                member_id TEXT NOT NULL UNIQUE,
                device_id TEXT NOT NULL,
                otp_code TEXT NOT NULL,
                pair_token TEXT NOT NULL UNIQUE,
                attempts INTEGER NOT NULL DEFAULT 0,
                expires_at TEXT NOT NULL,
                FOREIGN KEY(member_id) REFERENCES guardian_members(member_id) ON DELETE CASCADE,
                FOREIGN KEY(device_id) REFERENCES protected_devices(device_id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS guardian_subscriptions (
                sub_id TEXT PRIMARY KEY,
                member_id TEXT NOT NULL,
                device_id TEXT NOT NULL,
                endpoint TEXT NOT NULL,
                subscription_json TEXT NOT NULL,
                user_agent TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                UNIQUE(member_id, endpoint),
                FOREIGN KEY(member_id) REFERENCES guardian_members(member_id) ON DELETE CASCADE,
                FOREIGN KEY(device_id) REFERENCES protected_devices(device_id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS alert_cooldowns (
                dedup_key TEXT PRIMARY KEY,
                last_alerted_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS guardian_alerts (
                alert_id TEXT PRIMARY KEY,
                device_id TEXT NOT NULL,
                session_id TEXT NOT NULL,
                severity TEXT NOT NULL,
                risk_score INTEGER NOT NULL,
                scam_archetype TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                delivery_channels TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )
        _migrate_legacy_links(conn)


# ---------------------------------------------------------------------------
# Protected Device & Ownership Token Management
# ---------------------------------------------------------------------------

def get_protected_device(device_id: str) -> Optional[Dict[str, Any]]:
    if not device_id:
        return None
    init_guardian_db()
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM protected_devices WHERE device_id = ?",
            (device_id.strip(),),
        ).fetchone()
        return dict(row) if row else None


def ensure_protected_device(
    device_id: str,
    protected_label: Optional[str] = None,
    protected_phone: Optional[str] = None,
    share_raw_context: Optional[bool] = None,
    issue_owner_token: bool = True,
) -> Tuple[Dict[str, Any], Optional[str]]:
    """
    Ensures a protected device row exists and optionally updates its metadata.
    Returns (device_dict, newly_issued_raw_owner_token_or_None).
    """
    init_guardian_db()
    clean_id = device_id.strip()
    now_iso = datetime.now(timezone.utc).isoformat()
    issued_token: Optional[str] = None

    with _get_conn() as conn:
        existing = conn.execute(
            "SELECT * FROM protected_devices WHERE device_id = ?",
            (clean_id,),
        ).fetchone()
        if not existing:
            token_hash = ""
            if issue_owner_token:
                issued_token = f"own_{secrets.token_urlsafe(24)}"
                token_hash = hash_token(issued_token)
            conn.execute(
                """
                INSERT INTO protected_devices (
                    device_id, protected_label, protected_phone, owner_token_hash,
                    share_raw_context, is_paused, created_at
                ) VALUES (?, ?, ?, ?, ?, 0, ?)
                """,
                (
                    clean_id,
                    (protected_label or "Mom").strip() or "Mom",
                    (protected_phone or "").strip(),
                    token_hash,
                    int(True if share_raw_context is None else share_raw_context),
                    now_iso,
                ),
            )
        else:
            existing_d = dict(existing)
            token_hash = existing_d.get("owner_token_hash") or ""
            if not token_hash and issue_owner_token:
                issued_token = f"own_{secrets.token_urlsafe(24)}"
                token_hash = hash_token(issued_token)
            conn.execute(
                """
                UPDATE protected_devices
                SET protected_label = ?,
                    protected_phone = ?,
                    share_raw_context = ?,
                    owner_token_hash = ?
                WHERE device_id = ?
                """,
                (
                    (protected_label.strip() if protected_label is not None else existing_d["protected_label"]) or "Mom",
                    protected_phone.strip() if protected_phone is not None else existing_d["protected_phone"],
                    int(share_raw_context) if share_raw_context is not None else int(existing_d["share_raw_context"]),
                    token_hash,
                    clean_id,
                ),
            )
        row = conn.execute(
            "SELECT * FROM protected_devices WHERE device_id = ?",
            (clean_id,),
        ).fetchone()
        return dict(row), issued_token


def is_valid_owner_token(device_id: str, raw_token: str) -> bool:
    device = get_protected_device(device_id)
    if not device:
        return False
    stored_hash = device.get("owner_token_hash") or ""
    if not stored_hash:
        return True
    return verify_token_hash(raw_token, stored_hash)


def is_valid_guardian_token(device_id: str, raw_token: str) -> Optional[Dict[str, Any]]:
    """Returns the matching guardian_member row if raw_token belongs to an active/paused member of device_id."""
    if not device_id or not raw_token:
        return None
    init_guardian_db()
    target_hash = hash_token(raw_token.strip())
    with _get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM guardian_members WHERE device_id = ? AND guardian_token_hash != ''",
            (device_id.strip(),),
        ).fetchall()
        for r in rows:
            if secrets.compare_digest(r["guardian_token_hash"], target_hash):
                return dict(r)
    return None


def update_protected_device_settings(
    device_id: str,
    protected_label: Optional[str] = None,
    protected_phone: Optional[str] = None,
    share_raw_context: Optional[bool] = None,
    is_paused: Optional[bool] = None,
) -> Optional[Dict[str, Any]]:
    init_guardian_db()
    clean_id = device_id.strip()
    with _get_conn() as conn:
        row = conn.execute("SELECT * FROM protected_devices WHERE device_id = ?", (clean_id,)).fetchone()
        if not row:
            return None
        cur = dict(row)
        conn.execute(
            """
            UPDATE protected_devices
            SET protected_label = ?,
                protected_phone = ?,
                share_raw_context = ?,
                is_paused = ?
            WHERE device_id = ?
            """,
            (
                (protected_label.strip() if protected_label is not None else cur["protected_label"]) or "Mom",
                protected_phone.strip() if protected_phone is not None else cur["protected_phone"],
                int(share_raw_context) if share_raw_context is not None else int(cur["share_raw_context"]),
                int(is_paused) if is_paused is not None else int(cur["is_paused"]),
                clean_id,
            ),
        )
        updated = conn.execute("SELECT * FROM protected_devices WHERE device_id = ?", (clean_id,)).fetchone()
        return dict(updated) if updated else None


# ---------------------------------------------------------------------------
# Family Circle Member Management (Unlimited Contacts)
# ---------------------------------------------------------------------------

def _create_challenge_locked(
    conn: sqlite3.Connection,
    member_id: str,
    device_id: str,
    ttl_minutes: int = 10,
) -> Dict[str, Any]:
    otp = f"{secrets.randbelow(900000) + 100000}"
    pair_token = secrets.token_urlsafe(24)
    expires_at = (datetime.now(timezone.utc) + timedelta(minutes=ttl_minutes)).isoformat()
    challenge_id = f"CHL-{uuid.uuid4().hex[:8].upper()}"
    conn.execute(
        """
        INSERT INTO pairing_challenges (challenge_id, member_id, device_id, otp_code, pair_token, attempts, expires_at)
        VALUES (?, ?, ?, ?, ?, 0, ?)
        ON CONFLICT(member_id) DO UPDATE SET
            challenge_id=excluded.challenge_id,
            otp_code=excluded.otp_code,
            pair_token=excluded.pair_token,
            attempts=0,
            expires_at=excluded.expires_at
        """,
        (challenge_id, member_id, device_id, otp, pair_token, expires_at),
    )
    return {
        "challenge_id": challenge_id,
        "otp_code": otp,
        "pair_token": pair_token,
        "expires_at": expires_at,
    }


def upsert_guardian_member(
    device_id: str,
    name: str,
    phone: str,
    relation: str = "Family",
    alert_threshold: str = "CAUTION",
    consent_method: str = "qr_link",
    issue_challenge: bool = True,
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    """
    Adds or updates a family member on `device_id` (deduplicated by normalized phone).
    Does NOT overwrite or disturb other family members!
    Returns (member_dict, challenge_dict_or_None).
    """
    init_guardian_db()
    clean_id = device_id.strip()
    norm_phone = normalize_phone_e164(phone) or phone.strip()
    clean_name = (name or "Family Member").strip() or "Family Member"
    clean_relation = (relation or "Family").strip() or "Family"
    clean_threshold = alert_threshold.upper() if (alert_threshold or "").upper() in VALID_THRESHOLDS else "CAUTION"
    now_iso = datetime.now(timezone.utc).isoformat()

    with _get_conn() as conn:
        # Ensure device exists if called standalone
        conn.execute(
            """
            INSERT OR IGNORE INTO protected_devices (
                device_id, protected_label, protected_phone, owner_token_hash,
                share_raw_context, is_paused, created_at
            ) VALUES (?, 'Mom', '', '', 1, 0, ?)
            """,
            (clean_id, now_iso),
        )

        existing = conn.execute(
            "SELECT * FROM guardian_members WHERE device_id = ? AND phone = ?",
            (clean_id, norm_phone),
        ).fetchone()

        if existing:
            member_id = existing["member_id"]
            conn.execute(
                """
                UPDATE guardian_members
                SET name = ?, relation = ?, alert_threshold = ?, consent_method = ?
                WHERE member_id = ?
                """,
                (clean_name, clean_relation, clean_threshold, consent_method, member_id),
            )
        else:
            member_id = f"MEM-{uuid.uuid4().hex[:8].upper()}"
            conn.execute(
                """
                INSERT INTO guardian_members (
                    member_id, device_id, name, relation, phone, status,
                    guardian_token_hash, consent_method, alert_threshold, created_at
                ) VALUES (?, ?, ?, ?, ?, 'pending', '', ?, ?, ?)
                """,
                (member_id, clean_id, clean_name, clean_relation, norm_phone, consent_method, clean_threshold, now_iso),
            )

        challenge = None
        if issue_challenge:
            challenge = _create_challenge_locked(conn, member_id, clean_id)

        row = conn.execute("SELECT * FROM guardian_members WHERE member_id = ?", (member_id,)).fetchone()
        return dict(row), challenge


def get_member_by_id(member_id: str) -> Optional[Dict[str, Any]]:
    if not member_id:
        return None
    init_guardian_db()
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM guardian_members WHERE member_id = ?",
            (member_id.strip(),),
        ).fetchone()
        return dict(row) if row else None


def refresh_member_challenge(member_id: str, ttl_minutes: int = 10) -> Optional[Tuple[Dict[str, Any], Dict[str, Any]]]:
    init_guardian_db()
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM guardian_members WHERE member_id = ?",
            (member_id.strip(),),
        ).fetchone()
        if not row:
            return None
        challenge = _create_challenge_locked(conn, row["member_id"], row["device_id"], ttl_minutes=ttl_minutes)
        return dict(row), challenge


def list_guardian_members(device_id: str) -> List[Dict[str, Any]]:
    """Lists all family members for a protected device with subscription counts and pending invite info."""
    if not device_id:
        return []
    init_guardian_db()
    with _get_conn() as conn:
        rows = conn.execute(
            """
            SELECT m.member_id, m.device_id, m.name, m.relation, m.phone, m.status,
                   m.consent_method, m.alert_threshold, m.created_at,
                   (SELECT COUNT(*) FROM guardian_subscriptions s WHERE s.member_id = m.member_id) AS push_count,
                   c.pair_token, c.expires_at AS challenge_expires_at
            FROM guardian_members m
            LEFT JOIN pairing_challenges c ON c.member_id = m.member_id
            WHERE m.device_id = ?
            ORDER BY m.created_at ASC
            """,
            (device_id.strip(),),
        ).fetchall()
        now = datetime.now(timezone.utc)
        results: List[Dict[str, Any]] = []
        for r in rows:
            d = dict(r)
            exp = d.get("challenge_expires_at")
            has_valid_challenge = False
            if exp:
                try:
                    has_valid_challenge = now <= datetime.fromisoformat(exp)
                except Exception:
                    has_valid_challenge = False
            d["push_enabled"] = int(d.get("push_count") or 0) > 0
            d["invite_active"] = has_valid_challenge
            if not has_valid_challenge:
                d["pair_token"] = None
            results.append(d)
        return results


def update_guardian_member(
    member_id: str,
    status: Optional[str] = None,
    alert_threshold: Optional[str] = None,
    name: Optional[str] = None,
    relation: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    init_guardian_db()
    with _get_conn() as conn:
        row = conn.execute("SELECT * FROM guardian_members WHERE member_id = ?", (member_id.strip(),)).fetchone()
        if not row:
            return None
        cur = dict(row)
        next_status = cur["status"]
        if status and status.lower() in VALID_STATUSES:
            # Don't allow activating a pending member without verification
            if not (cur["status"] == "pending" and status.lower() == "active"):
                next_status = status.lower()
        next_threshold = (
            alert_threshold.upper()
            if alert_threshold and alert_threshold.upper() in VALID_THRESHOLDS
            else cur["alert_threshold"]
        )
        next_name = (name.strip() if name is not None else cur["name"]) or cur["name"]
        next_relation = (relation.strip() if relation is not None else cur["relation"]) or cur["relation"]
        conn.execute(
            """
            UPDATE guardian_members
            SET status = ?, alert_threshold = ?, name = ?, relation = ?
            WHERE member_id = ?
            """,
            (next_status, next_threshold, next_name, next_relation, member_id.strip()),
        )
        updated = conn.execute("SELECT * FROM guardian_members WHERE member_id = ?", (member_id.strip(),)).fetchone()
        return dict(updated) if updated else None


def remove_guardian_member(member_id: str) -> Optional[str]:
    """Deletes a member (plus their challenges & push subscriptions). Returns device_id if deleted."""
    init_guardian_db()
    with _get_conn() as conn:
        row = conn.execute("SELECT device_id FROM guardian_members WHERE member_id = ?", (member_id.strip(),)).fetchone()
        if not row:
            return None
        device_id = row["device_id"]
        conn.execute("DELETE FROM pairing_challenges WHERE member_id = ?", (member_id.strip(),))
        conn.execute("DELETE FROM guardian_subscriptions WHERE member_id = ?", (member_id.strip(),))
        conn.execute("DELETE FROM guardian_members WHERE member_id = ?", (member_id.strip(),))
        return device_id


# ---------------------------------------------------------------------------
# Mutual Consent Verification (QR / Magic Link OR 6-digit OTP)
# ---------------------------------------------------------------------------

def get_invite_preview(pair_token: str) -> Optional[Dict[str, Any]]:
    """Returns safe non-sensitive preview metadata for a QR/magic-link invite token."""
    if not pair_token:
        return None
    init_guardian_db()
    with _get_conn() as conn:
        row = conn.execute(
            """
            SELECT c.pair_token, c.expires_at, c.member_id, c.device_id,
                   m.name AS member_name, m.relation, m.status AS member_status, m.alert_threshold,
                   d.protected_label, d.share_raw_context
            FROM pairing_challenges c
            JOIN guardian_members m ON m.member_id = c.member_id
            JOIN protected_devices d ON d.device_id = c.device_id
            WHERE c.pair_token = ?
            """,
            (pair_token.strip(),),
        ).fetchone()
        if not row:
            return None
        d = dict(row)
        try:
            expired = datetime.now(timezone.utc) > datetime.fromisoformat(d["expires_at"])
        except Exception:
            expired = True
        d["expired"] = expired
        d["share_raw_context"] = bool(d["share_raw_context"])
        return d


def approve_invite_token(pair_token: str) -> Optional[Tuple[Dict[str, Any], str]]:
    """
    Approves mutual consent via a QR / magic-link token.
    Marks the member active, issues a scoped guardian_token, deletes the challenge.
    Returns (member_dict, raw_guardian_token) or None if invalid/expired.
    """
    if not pair_token:
        return None
    init_guardian_db()
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM pairing_challenges WHERE pair_token = ?",
            (pair_token.strip(),),
        ).fetchone()
        if not row:
            return None
        if datetime.now(timezone.utc) > datetime.fromisoformat(row["expires_at"]):
            return None

        raw_guardian_token = f"grd_{secrets.token_urlsafe(24)}"
        conn.execute(
            """
            UPDATE guardian_members
            SET status = 'active', consent_method = 'qr_link', guardian_token_hash = ?
            WHERE member_id = ?
            """,
            (hash_token(raw_guardian_token), row["member_id"]),
        )
        conn.execute("DELETE FROM pairing_challenges WHERE member_id = ?", (row["member_id"],))
        member = conn.execute(
            "SELECT * FROM guardian_members WHERE member_id = ?",
            (row["member_id"],),
        ).fetchone()
        return (dict(member), raw_guardian_token) if member else None


def verify_member_otp(member_id: str, otp_code: str) -> Optional[Tuple[Dict[str, Any], str]]:
    """
    Verifies a member's 6-digit consent OTP with strict 5-attempt and 10-minute expiry limit.
    Returns (member_dict, raw_guardian_token) on success, None on failure.
    """
    init_guardian_db()
    clean_mid = member_id.strip()
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM pairing_challenges WHERE member_id = ?",
            (clean_mid,),
        ).fetchone()
        if not row or row["attempts"] >= 5:
            return None
        if datetime.now(timezone.utc) > datetime.fromisoformat(row["expires_at"]):
            return None
        if not secrets.compare_digest(row["otp_code"], (otp_code or "").strip()):
            conn.execute(
                "UPDATE pairing_challenges SET attempts = attempts + 1 WHERE member_id = ?",
                (clean_mid,),
            )
            return None

        raw_guardian_token = f"grd_{secrets.token_urlsafe(24)}"
        conn.execute(
            """
            UPDATE guardian_members
            SET status = 'active', consent_method = 'otp', guardian_token_hash = ?
            WHERE member_id = ?
            """,
            (hash_token(raw_guardian_token), clean_mid),
        )
        conn.execute("DELETE FROM pairing_challenges WHERE member_id = ?", (clean_mid,))
        member = conn.execute("SELECT * FROM guardian_members WHERE member_id = ?", (clean_mid,)).fetchone()
        return (dict(member), raw_guardian_token) if member else None


# ---------------------------------------------------------------------------
# Multi-Device Web Push Subscriptions
# ---------------------------------------------------------------------------

def save_member_push_subscription(
    member_id: str,
    device_id: str,
    subscription: Dict[str, Any],
    user_agent: str = "",
) -> bool:
    """Stores a Web Push subscription for a member without overwriting their other devices."""
    init_guardian_db()
    endpoint = (subscription or {}).get("endpoint") or ""
    if not endpoint:
        return False
    now_iso = datetime.now(timezone.utc).isoformat()
    sub_json = json.dumps(subscription)
    with _get_conn() as conn:
        member = conn.execute(
            "SELECT status FROM guardian_members WHERE member_id = ? AND device_id = ?",
            (member_id.strip(), device_id.strip()),
        ).fetchone()
        if not member or member["status"] == "pending":
            return False
        conn.execute(
            """
            INSERT INTO guardian_subscriptions (
                sub_id, member_id, device_id, endpoint, subscription_json, user_agent, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(member_id, endpoint) DO UPDATE SET
                subscription_json=excluded.subscription_json,
                user_agent=excluded.user_agent
            """,
            (
                f"SUB-{uuid.uuid4().hex[:8].upper()}",
                member_id.strip(),
                device_id.strip(),
                endpoint,
                sub_json,
                (user_agent or "")[:200],
                now_iso,
            ),
        )
        return True


def list_member_subscriptions(member_id: str) -> List[Dict[str, Any]]:
    init_guardian_db()
    with _get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM guardian_subscriptions WHERE member_id = ?",
            (member_id.strip(),),
        ).fetchall()
        return [dict(r) for r in rows]


def delete_push_subscription_by_id(sub_id: str) -> None:
    init_guardian_db()
    with _get_conn() as conn:
        conn.execute("DELETE FROM guardian_subscriptions WHERE sub_id = ?", (sub_id,))


def get_active_members_with_subscriptions(
    device_id: str,
    severity: str = "DANGER",
    member_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Returns active (unpaused) family members for a device eligible for `severity`, with all push subscriptions."""
    device = get_protected_device(device_id)
    if not device or device.get("is_paused"):
        return []
    init_guardian_db()
    with _get_conn() as conn:
        if member_id:
            rows = conn.execute(
                "SELECT * FROM guardian_members WHERE device_id = ? AND member_id = ? AND status = 'active'",
                (device_id.strip(), member_id.strip()),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM guardian_members WHERE device_id = ? AND status = 'active' ORDER BY created_at ASC",
                (device_id.strip(),),
            ).fetchall()

        members: List[Dict[str, Any]] = []
        for r in rows:
            m = dict(r)
            if not member_id and severity == "CAUTION" and m.get("alert_threshold") == "DANGER":
                continue
            subs = conn.execute(
                "SELECT * FROM guardian_subscriptions WHERE member_id = ?",
                (m["member_id"],),
            ).fetchall()
            m["subscriptions"] = [dict(s) for s in subs]
            members.append(m)
        return members


# ---------------------------------------------------------------------------
# Alert Cooldowns & Audit History
# ---------------------------------------------------------------------------

def is_in_cooldown(dedup_key: str, window_minutes: int = 15) -> bool:
    """Suppresses duplicate CAUTION notifications for identical indicators inside the cooldown window."""
    init_guardian_db()
    now = datetime.now(timezone.utc)
    cutoff = (now - timedelta(minutes=window_minutes)).isoformat()
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT last_alerted_at FROM alert_cooldowns WHERE dedup_key = ?",
            (dedup_key,),
        ).fetchone()
        if row and row["last_alerted_at"] > cutoff:
            return True
        conn.execute(
            """
            INSERT INTO alert_cooldowns (dedup_key, last_alerted_at) VALUES (?, ?)
            ON CONFLICT(dedup_key) DO UPDATE SET last_alerted_at=excluded.last_alerted_at
            """,
            (dedup_key, now.isoformat()),
        )
        return False


def record_guardian_alert(
    alert_id: str,
    device_id: str,
    session_id: str,
    severity: str,
    risk_score: int,
    scam_archetype: str,
    payload: Dict[str, Any],
    delivery_channels: List[str],
) -> None:
    """Logs dispatched alert telemetry for 24-hour audit and in-app Guardian alert inbox."""
    init_guardian_db()
    now_iso = datetime.now(timezone.utc).isoformat()
    with _get_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO guardian_alerts (
                alert_id, device_id, session_id, severity, risk_score,
                scam_archetype, payload_json, delivery_channels, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                alert_id,
                device_id.strip(),
                session_id,
                severity,
                int(risk_score),
                scam_archetype,
                json.dumps(payload),
                json.dumps(delivery_channels),
                now_iso,
            ),
        )


def list_guardian_alerts(device_id: str, limit: int = 20) -> List[Dict[str, Any]]:
    """Lists recent alerts for a linked protected device."""
    if not device_id:
        return []
    init_guardian_db()
    with _get_conn() as conn:
        rows = conn.execute(
            """
            SELECT alert_id, device_id, session_id, severity, risk_score,
                   scam_archetype, payload_json, delivery_channels, created_at
            FROM guardian_alerts
            WHERE device_id = ?
            ORDER BY created_at DESC
            LIMIT ?
            """,
            (device_id.strip(), limit),
        ).fetchall()
        results: List[Dict[str, Any]] = []
        for r in rows:
            d = dict(r)
            try:
                d["payload"] = json.loads(d.pop("payload_json"))
            except Exception:
                d["payload"] = {}
            try:
                d["delivery_channels"] = json.loads(d["delivery_channels"])
            except Exception:
                d["delivery_channels"] = []
            results.append(d)
        return results


def revoke_guardian(device_id: str) -> None:
    """Immediately deletes protected device, ALL family members, push subscriptions, OTPs, and alerts."""
    init_guardian_db()
    clean_id = device_id.strip()
    with _get_conn() as conn:
        conn.execute("DELETE FROM pairing_challenges WHERE device_id = ?", (clean_id,))
        conn.execute("DELETE FROM guardian_subscriptions WHERE device_id = ?", (clean_id,))
        conn.execute("DELETE FROM guardian_members WHERE device_id = ?", (clean_id,))
        conn.execute("DELETE FROM protected_devices WHERE device_id = ?", (clean_id,))
        conn.execute("DELETE FROM guardian_alerts WHERE device_id = ?", (clean_id,))


def purge_expired_guardian_records(max_age_hours: int = 24) -> int:
    """Purges expired OTPs/pair tokens, stale cooldown keys, and alert logs older than max_age_hours."""
    init_guardian_db()
    now = datetime.now(timezone.utc)
    cutoff_alerts = (now - timedelta(hours=max_age_hours)).isoformat()
    cutoff_otps = now.isoformat()
    with _get_conn() as conn:
        c1 = conn.execute("DELETE FROM pairing_challenges WHERE expires_at < ?", (cutoff_otps,)).rowcount
        c2 = conn.execute("DELETE FROM alert_cooldowns WHERE last_alerted_at < ?", (cutoff_alerts,)).rowcount
        c3 = conn.execute("DELETE FROM guardian_alerts WHERE created_at < ?", (cutoff_alerts,)).rowcount
        return (c1 or 0) + (c2 or 0) + (c3 or 0)


# ---------------------------------------------------------------------------
# Backwards-Compatible Single-Guardian Adapters (for legacy callers & tests)
# ---------------------------------------------------------------------------

def create_pairing_otp(
    device_id: str,
    guardian_phone: str,
    protected_label: str = "Mom",
    guardian_name: str = "Family Guardian",
    protected_phone: str = "",
    share_raw_context: bool = True,
) -> str:
    ensure_protected_device(
        device_id=device_id,
        protected_label=protected_label,
        protected_phone=protected_phone,
        share_raw_context=share_raw_context,
        issue_owner_token=False,
    )
    _, challenge = upsert_guardian_member(
        device_id=device_id,
        name=guardian_name,
        phone=guardian_phone,
        relation="Guardian",
        consent_method="otp",
        issue_challenge=True,
    )
    return challenge["otp_code"] if challenge else ""


def verify_pairing_otp(device_id: str, otp_code: str) -> bool:
    init_guardian_db()
    with _get_conn() as conn:
        rows = conn.execute(
            "SELECT member_id FROM pairing_challenges WHERE device_id = ?",
            (device_id.strip(),),
        ).fetchall()
    for r in rows:
        if verify_member_otp(r["member_id"], otp_code):
            return True
    return False


def save_guardian_push_subscription(device_id: str, subscription: Dict[str, Any]) -> bool:
    init_guardian_db()
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT member_id FROM guardian_members WHERE device_id = ? AND status != 'pending' ORDER BY created_at DESC LIMIT 1",
            (device_id.strip(),),
        ).fetchone()
    if not row:
        return False
    return save_member_push_subscription(row["member_id"], device_id, subscription)


def set_guardian_paused(device_id: str, paused: bool) -> bool:
    members = list_guardian_members(device_id)
    if not any(m["status"] in ("active", "paused") for m in members):
        return False
    res = update_protected_device_settings(device_id, is_paused=paused)
    return res is not None


def get_guardian_link(device_id: str) -> Optional[Dict[str, Any]]:
    """Legacy adapter returning combined device + first verified member metadata."""
    device = get_protected_device(device_id)
    if not device:
        return None
    members = [m for m in list_guardian_members(device_id) if m["status"] in ("active", "paused")]
    if not members:
        return None
    first = members[0]
    subs = list_member_subscriptions(first["member_id"])
    return {
        "device_id": device["device_id"],
        "protected_label": device["protected_label"],
        "protected_phone": device["protected_phone"],
        "guardian_name": first["name"],
        "guardian_phone": first["phone"],
        "share_raw_context": device["share_raw_context"],
        "is_verified": 1,
        "is_paused": device["is_paused"],
        "push_subscription_json": subs[0]["subscription_json"] if subs else None,
        "active_count": sum(1 for m in members if m["status"] == "active"),
        "total_count": len(members),
    }


def get_active_guardian(device_id: str) -> Optional[Dict[str, Any]]:
    link = get_guardian_link(device_id)
    if link and not link.get("is_paused"):
        return link
    return None
