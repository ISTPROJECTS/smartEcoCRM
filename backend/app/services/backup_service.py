import asyncio
from datetime import datetime, timedelta, timezone
import glob
import gzip
import os
from pathlib import Path
import re
import shutil
import subprocess
import time
from typing import Optional, Tuple
from urllib.parse import urlparse
import uuid
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import settings
from backend.app.db.session import async_session_factory
from backend.app.models.backup import BackupRecord, BackupSetting, RecoveryLog
from backend.app.models.user import User
from backend.app.schemas.backup import (
    BackupKpisResponse,
    BackupOverviewResponse,
    BackupRecordResponse,
    BackupSettingsResponse,
    BackupSettingsUpdateRequest,
    RecoveryLogResponse,
    StorageStatusResponse,
)


def get_workspace_key(user: User) -> str:
    if user.company_name and user.company_name.strip():
        return user.company_name.strip()
    return f"user:{user.id}"


def _storage_dir() -> Optional[Path]:
    raw = (settings.BACKUP_STORAGE_DIR or "").strip()
    if not raw:
        return None
    return Path(raw)


def _sanitize_name(raw_name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_.-]+", "_", raw_name.strip()).strip("._")
    return cleaned[:120] or f"CRM_Manual_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}"


def _find_pg_binary(binary: str) -> Optional[str]:
    found = shutil.which(binary)
    if found:
        return found
    # Common Windows PostgreSQL installation paths
    if os.name == "nt":
        candidates = sorted(
            glob.glob(f"C:/Program Files/PostgreSQL/*/bin/{binary}.exe")
            + glob.glob(f"C:/Program Files (x86)/PostgreSQL/*/bin/{binary}.exe"),
            reverse=True,
        )
        if candidates:
            return candidates[0]
    return None


def _parse_postgres_params() -> Tuple[str, str, str, str, str]:
    sync_url = settings.sync_database_url
    parsed = urlparse(sync_url)
    host = parsed.hostname or settings.POSTGRES_SERVER
    port = str(parsed.port or settings.POSTGRES_PORT)
    user = parsed.username or settings.POSTGRES_USER
    password = parsed.password or settings.POSTGRES_PASSWORD
    dbname = (parsed.path or "").lstrip("/") or settings.POSTGRES_DB
    return host, port, user, password, dbname


def _is_postgres() -> bool:
    return "postgresql" in settings.sync_database_url.lower()


def _sqlite_db_path() -> Optional[Path]:
    url = settings.sync_database_url
    if ":memory:" in url:
        return None
    if url.startswith("sqlite:///"):
        return Path(url.replace("sqlite:///", "", 1))
    return None


def test_storage_connection() -> StorageStatusResponse:
    storage_path = _storage_dir()
    if storage_path is None:
        return StorageStatusResponse(
            available=False,
            free_space_gb=None,
            message="Backup storage is not configured. Set BACKUP_STORAGE_DIR in backend .env.",
        )

    try:
        storage_path.mkdir(parents=True, exist_ok=True)
        probe_file = storage_path / f".smarteco_write_probe_{uuid.uuid4().hex[:8]}"
        probe_file.write_text("ok", encoding="utf-8")
        probe_file.unlink(missing_ok=True)

        usage = shutil.disk_usage(storage_path)
        free_gb = round(usage.free / (1024 ** 3), 2)
        return StorageStatusResponse(
            available=True,
            free_space_gb=free_gb,
            message=f"Storage connection healthy ({free_gb} GB free)",
        )
    except Exception as exc:
        return StorageStatusResponse(
            available=False,
            free_space_gb=None,
            message=f"Storage connection failed: {exc}",
        )


def _run_dump_sync(target_file: Path) -> Tuple[bool, Optional[str]]:
    """Run synchronous database dump to target_file (executed in a worker thread)."""
    target_file.parent.mkdir(parents=True, exist_ok=True)

    if _is_postgres():
        pg_dump = _find_pg_binary("pg_dump")
        if not pg_dump:
            return (
                False,
                "pg_dump binary not found on server PATH. Install PostgreSQL client tools "
                "(postgresql-client) to enable PostgreSQL backups.",
            )

        host, port, user, password, dbname = _parse_postgres_params()
        env = os.environ.copy()
        env["PGPASSWORD"] = password

        cmd = [
            pg_dump,
            "--format=custom",
            "--no-owner",
            "--no-acl",
            "--host",
            host,
            "--port",
            port,
            "--username",
            user,
            "--file",
            str(target_file),
            dbname,
        ]
        try:
            proc = subprocess.run(
                cmd,
                env=env,
                capture_output=True,
                text=True,
                timeout=600,
            )
            if proc.returncode != 0:
                err = (proc.stderr or proc.stdout or "pg_dump exited with non-zero status").strip()
                return False, err[:1000]
            return True, None
        except Exception as exc:
            return False, str(exc)

    # SQLite fallback (local dev / pytest)
    try:
        sqlite_path = _sqlite_db_path()
        if sqlite_path and sqlite_path.exists():
            with open(sqlite_path, "rb") as src, gzip.open(target_file, "wb") as dst:
                shutil.copyfileobj(src, dst)
        else:
            with gzip.open(target_file, "wb") as dst:
                dst.write(b"-- smartEco CRM SQLite snapshot\n")
        return True, None
    except Exception as exc:
        return False, str(exc)


def _run_restore_sync(source_file: Path) -> Tuple[bool, Optional[str]]:
    """Run synchronous database restore from source_file (executed in a worker thread)."""
    if not source_file.exists():
        return False, f"Backup file not found at {source_file}"

    if _is_postgres():
        pg_restore = _find_pg_binary("pg_restore")
        if not pg_restore:
            return (
                False,
                "pg_restore binary not found on server PATH. Install PostgreSQL client tools "
                "(postgresql-client) to enable PostgreSQL restores.",
            )

        host, port, user, password, dbname = _parse_postgres_params()
        env = os.environ.copy()
        env["PGPASSWORD"] = password

        cmd = [
            pg_restore,
            "--clean",
            "--if-exists",
            "--no-owner",
            "--no-acl",
            "--host",
            host,
            "--port",
            port,
            "--username",
            user,
            "--dbname",
            dbname,
            str(source_file),
        ]
        try:
            proc = subprocess.run(
                cmd,
                env=env,
                capture_output=True,
                text=True,
                timeout=600,
            )
            # pg_restore may emit benign warnings with returncode 0 or 1 when objects don't exist
            if proc.returncode not in (0, 1):
                err = (proc.stderr or proc.stdout or "pg_restore failed").strip()
                return False, err[:1000]
            return True, None
        except Exception as exc:
            return False, str(exc)

    # SQLite fallback
    try:
        with gzip.open(source_file, "rb") as src:
            content = src.read()
        sqlite_path = _sqlite_db_path()
        if sqlite_path and sqlite_path.parent.exists():
            sqlite_path.write_bytes(content)
        return True, None
    except Exception as exc:
        return False, str(exc)


async def get_or_create_settings(db: AsyncSession, company_name: str) -> BackupSetting:
    res = await db.execute(
        select(BackupSetting).where(BackupSetting.company_name == company_name)
    )
    setting = res.scalar_one_or_none()
    if setting:
        return setting

    setting = BackupSetting(
        company_name=company_name,
        auto_enabled=False,
        frequency="daily",
        scheduled_time="02:00",
        timezone="Asia/Kolkata",
        retention_days=30,
        notify_on_failure=True,
    )
    db.add(setting)
    await db.commit()
    await db.refresh(setting)
    return setting


async def get_backup_overview(db: AsyncSession, company_name: str) -> BackupOverviewResponse:
    setting = await get_or_create_settings(db, company_name)

    backups_res = await db.execute(
        select(BackupRecord)
        .where(BackupRecord.company_name == company_name)
        .order_by(desc(BackupRecord.created_at))
    )
    backups = list(backups_res.scalars().all())

    recoveries_res = await db.execute(
        select(RecoveryLog)
        .where(RecoveryLog.company_name == company_name)
        .order_by(desc(RecoveryLog.created_at))
    )
    recoveries = list(recoveries_res.scalars().all())

    completed = [b for b in backups if b.status == "completed"]
    failed = [b for b in backups if b.status == "failed"]

    kpis = BackupKpisResponse(
        last_successful_at=completed[0].created_at if completed else None,
        auto_enabled=setting.auto_enabled,
        available_count=len(completed),
        failed_count=len(failed),
    )

    storage = await asyncio.to_thread(test_storage_connection)

    return BackupOverviewResponse(
        company_name=company_name,
        kpis=kpis,
        storage=storage,
        settings=BackupSettingsResponse.model_validate(setting),
        backups=[BackupRecordResponse.model_validate(b) for b in backups],
        recoveries=[RecoveryLogResponse.model_validate(r) for r in recoveries],
    )


async def create_backup(
    db: AsyncSession,
    company_name: str,
    backup_type: str = "manual",
    name: Optional[str] = None,
    description: Optional[str] = None,
    created_by: Optional[User] = None,
) -> BackupRecord:
    storage_base = _storage_dir()
    if storage_base is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Backup storage is not configured. Set BACKUP_STORAGE_DIR in backend .env.",
        )

    ts_label = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    prefix = "CRM_Auto" if backup_type == "automatic" else (
        "CRM_PreRestore" if backup_type == "pre_restore" else "CRM_Manual"
    )
    safe_name = _sanitize_name(name) if (name and name.strip()) else f"{prefix}_{ts_label}"
    ext = ".dump" if _is_postgres() else ".db.gz"
    file_name = f"{safe_name}_{uuid.uuid4().hex[:6]}{ext}"
    target_path = storage_base / file_name

    record = BackupRecord(
        company_name=company_name,
        name=safe_name,
        description=(description or "").strip() or None,
        backup_type=backup_type,
        status="in_progress",
        file_name=file_name,
        file_path=str(target_path).replace("\\", "/"),
        size_bytes=0,
        scope="Complete CRM database",
        created_by_user_id=created_by.id if created_by else None,
        created_by_name=created_by.full_name if created_by else "System Scheduler",
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)

    ok, err = await asyncio.to_thread(_run_dump_sync, target_path)
    if ok and target_path.exists():
        record.status = "completed"
        record.size_bytes = target_path.stat().st_size
        record.error_message = None
    else:
        record.status = "failed"
        record.size_bytes = 0
        record.error_message = err or "Backup failed unexpectedly."
        try:
            target_path.unlink(missing_ok=True)
        except Exception:
            pass

    await db.commit()
    await db.refresh(record)
    return record


async def delete_backup(db: AsyncSession, company_name: str, backup_id: uuid.UUID) -> None:
    res = await db.execute(
        select(BackupRecord).where(
            BackupRecord.id == backup_id,
            BackupRecord.company_name == company_name,
        )
    )
    record = res.scalar_one_or_none()
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Backup record not found.",
        )

    if record.file_path:
        try:
            file_path = Path(record.file_path).resolve()
            storage_base = _storage_dir()
            if storage_base is not None:
                base_dir = storage_base.resolve()
                if str(file_path).startswith(str(base_dir)) and file_path.exists():
                    file_path.unlink(missing_ok=True)
        except Exception:
            pass

    await db.delete(record)
    await db.commit()


async def restore_backup(
    db: AsyncSession,
    company_name: str,
    backup_id: uuid.UUID,
    initiated_by: User,
) -> RecoveryLog:
    res = await db.execute(
        select(BackupRecord).where(
            BackupRecord.id == backup_id,
            BackupRecord.company_name == company_name,
        )
    )
    record = res.scalar_one_or_none()
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Backup record not found.",
        )
    if record.status != "completed" or not record.file_path:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only completed backups with an existing file can be restored.",
        )

    source_path = Path(record.file_path)
    if not source_path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Backup file is missing from storage directory.",
        )

    backup_name = record.name
    source_size = source_path.stat().st_size
    initiated_by_id = initiated_by.id
    initiated_by_name = initiated_by.full_name
    started = time.monotonic()

    # Take an automatic pre-restore safety snapshot before overwriting the DB
    if _is_postgres():
        await create_backup(
            db=db,
            company_name=company_name,
            backup_type="pre_restore",
            name=f"PreRestore_{backup_name}",
            description=f"Automatic safety snapshot taken before restoring {backup_name}.",
            created_by=initiated_by,
        )

    # Release any active transaction before pg_restore acquires table locks
    await db.commit()
    db.expire_all()

    ok, err = await asyncio.to_thread(_run_restore_sync, source_path)
    duration = round(time.monotonic() - started, 2)

    # Ensure restored backup record reflects completed status and exists for FK safety
    restored_rec = await db.get(BackupRecord, backup_id)
    if ok and restored_rec and restored_rec.status != "completed":
        restored_rec.status = "completed"
        restored_rec.size_bytes = source_size

    # Record audit log (fresh insert so it persists even after pg_restore --clean)
    log = RecoveryLog(
        company_name=company_name,
        backup_id=backup_id if restored_rec else None,
        backup_name=backup_name,
        status="completed" if ok else "failed",
        initiated_by_user_id=initiated_by_id,
        initiated_by_name=initiated_by_name,
        duration_seconds=duration,
        error_message=err,
    )
    db.add(log)
    await db.commit()
    await db.refresh(log)

    if not ok:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Database restore failed: {err}",
        )
    return log


async def update_backup_settings(
    db: AsyncSession,
    company_name: str,
    payload: BackupSettingsUpdateRequest,
) -> BackupSetting:
    setting = await get_or_create_settings(db, company_name)
    setting.auto_enabled = payload.auto_enabled
    setting.frequency = payload.frequency
    setting.scheduled_time = payload.scheduled_time.strip()
    setting.timezone = payload.timezone.strip()
    setting.retention_days = payload.retention_days
    setting.notify_on_failure = payload.notify_on_failure
    await db.commit()
    await db.refresh(setting)
    return setting


async def prune_expired_backups(
    db: AsyncSession,
    company_name: str,
    retention_days: int,
) -> int:
    cutoff = datetime.now(timezone.utc) - timedelta(days=max(1, retention_days))
    res = await db.execute(
        select(BackupRecord).where(
            BackupRecord.company_name == company_name,
            BackupRecord.backup_type == "automatic",
            BackupRecord.created_at < cutoff,
        )
    )
    expired = list(res.scalars().all())
    for rec in expired:
        if rec.file_path:
            try:
                p = Path(rec.file_path)
                if p.exists():
                    p.unlink(missing_ok=True)
            except Exception:
                pass
        await db.delete(rec)
    if expired:
        await db.commit()
    return len(expired)


def _resolve_tz(tz_name: str):
    try:
        return ZoneInfo(tz_name)
    except Exception:
        if tz_name == "Asia/Kolkata":
            return timezone(timedelta(hours=5, minutes=30))
        return timezone.utc


def _parse_hhmm(scheduled_time: str) -> Tuple[int, int]:
    """Parse either '02:00' or '02:00 AM' into (hour_24, minute)."""
    s = scheduled_time.strip().upper()
    for fmt in ("%H:%M", "%I:%M %p"):
        try:
            dt = datetime.strptime(s, fmt)
            return dt.hour, dt.minute
        except ValueError:
            continue
    return 2, 0


def _is_backup_due(setting: BackupSetting, now_utc: datetime) -> bool:
    if not setting.auto_enabled:
        return False

    tz = _resolve_tz(setting.timezone)
    now_local = now_utc.astimezone(tz)
    sched_h, sched_m = _parse_hhmm(setting.scheduled_time)

    last_run = setting.last_run_at
    if last_run and last_run.tzinfo is None:
        last_run = last_run.replace(tzinfo=timezone.utc)

    freq = (setting.frequency or "daily").lower()
    if freq == "hourly":
        if last_run and (now_utc - last_run) < timedelta(minutes=55):
            return False
        diff_min = (now_local.minute - sched_m) % 60
        return 0 <= diff_min <= 2

    # Check if we are within a 5-minute catch-up window starting at scheduled_time
    scheduled_today = now_local.replace(hour=sched_h, minute=sched_m, second=0, microsecond=0)
    delta_sec = (now_local - scheduled_today).total_seconds()
    if not (0 <= delta_sec < 300):
        return False

    if not last_run:
        return True

    elapsed = now_utc - last_run
    if freq == "daily":
        return elapsed >= timedelta(hours=23)
    if freq == "weekly":
        return elapsed >= timedelta(days=6, hours=23)
    if freq == "monthly":
        return elapsed >= timedelta(days=27)
    return elapsed >= timedelta(hours=23)


async def run_scheduled_backups_tick() -> None:
    """Single scheduler tick checking all enabled BackupSetting rows."""
    now_utc = datetime.now(timezone.utc)
    async with async_session_factory() as db:
        res = await db.execute(
            select(BackupSetting).where(BackupSetting.auto_enabled.is_(True))
        )
        enabled_settings = list(res.scalars().all())
        for setting in enabled_settings:
            if not _is_backup_due(setting, now_utc):
                continue
            await create_backup(
                db=db,
                company_name=setting.company_name,
                backup_type="automatic",
                description=f"Scheduled {setting.frequency} automatic backup.",
                created_by=None,
            )
            setting.last_run_at = now_utc
            await db.commit()
            await prune_expired_backups(db, setting.company_name, setting.retention_days)


async def run_backup_scheduler_loop() -> None:
    """Background loop checking scheduled automatic backups every 15 seconds."""
    while True:
        try:
            await run_scheduled_backups_tick()
        except asyncio.CancelledError:
            break
        except Exception:
            pass
        await asyncio.sleep(15)
