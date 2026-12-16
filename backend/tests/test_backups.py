from pathlib import Path
import pytest
from httpx import AsyncClient

from backend.app.core.config import settings


@pytest.mark.asyncio
async def test_backup_endpoints_require_admin_role(client: AsyncClient):
    """Non-admin agents receive 403 Forbidden on backup & recovery endpoints."""
    res = await client.get("/api/v1/admin/backups/overview")
    assert res.status_code == 403


@pytest.mark.asyncio
async def test_backup_full_lifecycle(
    client: AsyncClient,
    admin_token: str,
    tmp_path: Path,
    monkeypatch,
):
    """Verify overview, manual backup, settings toggle, storage test, restore, and delete."""
    monkeypatch.setattr(settings, "BACKUP_STORAGE_DIR", str(tmp_path))
    monkeypatch.setattr(settings, "DATABASE_URL", "sqlite+aiosqlite:///:memory:")

    headers = {"Authorization": f"Bearer {admin_token}"}

    # 1. Initial overview is empty with auto_enabled=False
    overview_res = await client.get("/api/v1/admin/backups/overview", headers=headers)
    assert overview_res.status_code == 200
    overview = overview_res.json()
    assert overview["backups"] == []
    assert overview["recoveries"] == []
    assert overview["settings"]["auto_enabled"] is False
    assert overview["storage"]["available"] is True
    assert "directory" not in overview["storage"]

    # 2. Storage connection test endpoint
    storage_res = await client.post("/api/v1/admin/backups/storage/test", headers=headers)
    assert storage_res.status_code == 200
    assert storage_res.json()["available"] is True

    # 3. Update settings (toggle automatic backup ON, then OFF)
    settings_res = await client.put(
        "/api/v1/admin/backups/settings",
        headers=headers,
        json={
            "auto_enabled": True,
            "frequency": "daily",
            "scheduled_time": "03:00",
            "timezone": "Asia/Kolkata",
            "retention_days": 14,
            "notify_on_failure": True,
        },
    )
    assert settings_res.status_code == 200
    assert settings_res.json()["auto_enabled"] is True
    assert settings_res.json()["retention_days"] == 14

    disable_res = await client.put(
        "/api/v1/admin/backups/settings",
        headers=headers,
        json={
            "auto_enabled": False,
            "frequency": "daily",
            "scheduled_time": "03:00",
            "timezone": "Asia/Kolkata",
            "retention_days": 14,
            "notify_on_failure": True,
        },
    )
    assert disable_res.status_code == 200
    assert disable_res.json()["auto_enabled"] is False

    # 4. Create manual backup
    create_res = await client.post(
        "/api/v1/admin/backups",
        headers=headers,
        json={
            "name": "Pre_Release_Snapshot",
            "description": "Before deploying v2",
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["name"] == "Pre_Release_Snapshot"
    assert created["backup_type"] == "manual"
    assert created["status"] == "completed"
    assert created["size_bytes"] > 0
    backup_id = created["id"]
    assert Path(created["file_path"]).exists()

    # 5. Restore backup & verify recovery log
    restore_res = await client.post(
        f"/api/v1/admin/backups/{backup_id}/restore",
        headers=headers,
    )
    assert restore_res.status_code == 200
    recovery = restore_res.json()
    assert recovery["backup_name"] == "Pre_Release_Snapshot"
    assert recovery["status"] == "completed"

    # 6. Overview now reflects 1 completed backup and 1 recovery log
    after_res = await client.get("/api/v1/admin/backups/overview", headers=headers)
    assert after_res.status_code == 200
    after_data = after_res.json()
    assert after_data["kpis"]["available_count"] == 1
    assert after_data["kpis"]["failed_count"] == 0
    assert len(after_data["recoveries"]) == 1

    # 7. Delete backup removes DB row and file on disk
    del_res = await client.delete(
        f"/api/v1/admin/backups/{backup_id}",
        headers=headers,
    )
    assert del_res.status_code == 204
    assert not Path(created["file_path"]).exists()
