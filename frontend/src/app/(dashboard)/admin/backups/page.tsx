"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Building2,
  CheckCircle2,
  Clock,
  Database,
  History,
  Info,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import {
  BackupFrequency,
  BackupOverview,
  BackupRecord,
  BackupStorageStatus,
  User,
} from "@/types/crm";

type BackupTab = "backups" | "settings" | "recovery";

const FALLBACK_TIMEZONES = [
  "UTC",
  "Pacific/Honolulu",
  "America/Anchorage",
  "America/Los_Angeles",
  "America/Denver",
  "America/Chicago",
  "America/New_York",
  "America/Toronto",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Madrid",
  "Europe/Rome",
  "Europe/Amsterdam",
  "Europe/Stockholm",
  "Europe/Zurich",
  "Africa/Johannesburg",
  "Africa/Cairo",
  "Asia/Dubai",
  "Asia/Karachi",
  "Asia/Kolkata",
  "Asia/Dhaka",
  "Asia/Bangkok",
  "Asia/Singapore",
  "Asia/Hong_Kong",
  "Asia/Shanghai",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Australia/Perth",
  "Australia/Sydney",
  "Pacific/Auckland",
];

function formatTimezoneOffset(tz: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      timeZoneName: "shortOffset",
    }).formatToParts(new Date());
    const offset = parts.find((p) => p.type === "timeZoneName")?.value || "GMT";
    return offset.replace("GMT", "UTC");
  } catch {
    return "UTC";
  }
}

function getAllTimezoneOptions(): { value: string; label: string }[] {
  let zones: string[];
  try {
    const supported = (
      Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
    ).supportedValuesOf?.("timeZone");
    zones = supported && supported.length > 0 ? ["UTC", ...supported.filter((z) => z !== "UTC")] : FALLBACK_TIMEZONES;
  } catch {
    zones = FALLBACK_TIMEZONES;
  }
  return zones.map((tz) => ({
    value: tz,
    label: `(${formatTimezoneOffset(tz)}) ${tz.replace(/_/g, " ")}`,
  }));
}

function formatTimestamp(iso?: string | null): string {
  if (!iso) return "None yet";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "None yet";
  return d.toLocaleString("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatBackupType(type: string): string {
  if (type === "automatic") return "Automatic";
  if (type === "pre_restore") return "Pre-Restore";
  return "Manual";
}

function formatStatusLabel(status: string): string {
  if (status === "in_progress") return "In Progress";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export default function BackupRecoveryPage() {
  const { showToast } = useToast();

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [overview, setOverview] = useState<BackupOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<BackupTab>("backups");

  // Editable settings form state (hydrated from backend DB)
  const [autoEnabled, setAutoEnabled] = useState(false);
  const [frequency, setFrequency] = useState<BackupFrequency>("daily");
  const [scheduledTime, setScheduledTime] = useState("02:00");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [retentionDays, setRetentionDays] = useState(30);
  const [notifyOnFailure, setNotifyOnFailure] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  // Live storage status (from backend .env)
  const [storageStatus, setStorageStatus] = useState<BackupStorageStatus | null>(null);
  const [testingStorage, setTestingStorage] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newBackupName, setNewBackupName] = useState("");
  const [newBackupDesc, setNewBackupDesc] = useState("");
  const [creatingBackup, setCreatingBackup] = useState(false);

  const [detailsTarget, setDetailsTarget] = useState<BackupRecord | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<BackupRecord | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BackupRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const hydrateFromOverview = useCallback((data: BackupOverview) => {
    setOverview(data);
    setStorageStatus(data.storage);
    setAutoEnabled(data.settings.auto_enabled);
    setFrequency((data.settings.frequency as BackupFrequency) || "daily");
    setScheduledTime(data.settings.scheduled_time || "02:00");
    setTimezone(data.settings.timezone || "Asia/Kolkata");
    setRetentionDays(data.settings.retention_days || 30);
    setNotifyOnFailure(data.settings.notify_on_failure);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const user = await api.getCurrentUser();
      setCurrentUser(user);
      if (user.role !== "admin") {
        setLoading(false);
        return;
      }
      const data = await api.getBackupOverview();
      hydrateFromOverview(data);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.detail
          : "Failed to load Backup & Recovery data from backend.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [hydrateFromOverview]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const timezoneOptions = useMemo(() => getAllTimezoneOptions(), []);

  const filteredBackups = useMemo(() => {
    if (!overview) return [];
    const q = searchQuery.trim().toLowerCase();
    return overview.backups.filter((b) => {
      const matchesSearch =
        !q ||
        b.name.toLowerCase().includes(q) ||
        (b.description || "").toLowerCase().includes(q) ||
        b.created_by_name.toLowerCase().includes(q);
      const matchesType = typeFilter === "all" || b.backup_type === typeFilter;
      const matchesStatus = statusFilter === "all" || b.status === statusFilter;
      return matchesSearch && matchesType && matchesStatus;
    });
  }, [overview, searchQuery, typeFilter, statusFilter]);

  async function handleCreateBackup(e: React.FormEvent) {
    e.preventDefault();
    setCreatingBackup(true);
    try {
      const created = await api.createBackup({
        name: newBackupName.trim() || undefined,
        description: newBackupDesc.trim() || undefined,
      });
      setCreateModalOpen(false);
      setNewBackupName("");
      setNewBackupDesc("");
      setActiveTab("backups");

      if (created.status === "completed") {
        showToast(`Backup "${created.name}" created successfully.`, "success");
      } else {
        showToast(
          created.error_message || `Backup "${created.name}" failed.`,
          "error"
        );
      }
      const refreshed = await api.getBackupOverview();
      hydrateFromOverview(refreshed);
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.detail : "Failed to create database backup.";
      showToast(msg, "error");
    } finally {
      setCreatingBackup(false);
    }
  }

  async function handleConfirmRestore() {
    if (!restoreTarget) return;
    setRestoring(true);
    try {
      await api.restoreBackup(restoreTarget.id);
      showToast(`Database restored from "${restoreTarget.name}".`, "success");
      setRestoreTarget(null);
      setActiveTab("recovery");
      const refreshed = await api.getBackupOverview();
      hydrateFromOverview(refreshed);
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.detail : "Database restore failed.";
      showToast(msg, "error");
    } finally {
      setRestoring(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const removedName = deleteTarget.name;
      await api.deleteBackup(deleteTarget.id);
      setDeleteTarget(null);
      showToast(`Deleted backup "${removedName}".`, "info");
      const refreshed = await api.getBackupOverview();
      hydrateFromOverview(refreshed);
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.detail : "Failed to delete backup.";
      showToast(msg, "error");
    } finally {
      setDeleting(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await api.updateBackupSettings({
        auto_enabled: autoEnabled,
        frequency,
        scheduled_time: scheduledTime,
        timezone,
        retention_days: retentionDays,
        notify_on_failure: notifyOnFailure,
      });
      showToast(
        autoEnabled
          ? `Automatic backup enabled (${frequency} at ${scheduledTime}).`
          : "Automatic backup disabled. Scheduled backups will not run.",
        "success"
      );
      const refreshed = await api.getBackupOverview();
      hydrateFromOverview(refreshed);
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.detail : "Failed to save backup settings.";
      showToast(msg, "error");
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleTestStorage() {
    setTestingStorage(true);
    try {
      const res = await api.testBackupStorage();
      setStorageStatus(res);
      showToast(res.message, res.available ? "success" : "error");
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.detail : "Failed to test storage connection.";
      showToast(msg, "error");
    } finally {
      setTestingStorage(false);
    }
  }

  if (loading && !overview) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="flex items-center gap-3 text-slate-500">
          <RefreshCw className="h-5 w-5 animate-spin text-[#00AEEF]" />
          <span>Loading backup &amp; recovery console...</span>
        </div>
      </div>
    );
  }

  if (currentUser && currentUser.role !== "admin") {
    return (
      <div className="p-8 max-w-2xl mx-auto mt-12 text-center bg-white rounded-xl shadow-xs border border-red-200">
        <ShieldAlert className="h-12 w-12 text-red-500 mx-auto mb-4" />
        <h2 className="text-xl font-bold text-slate-900">Access Restricted</h2>
        <p className="text-sm text-slate-600 mt-2">
          This section is exclusively for company administrators. Please contact your company
          administrator to manage database backups and recovery.
        </p>
      </div>
    );
  }

  if (error && !overview) {
    return (
      <div className="p-6">
        <ErrorState message={error} onRetry={loadData} />
      </div>
    );
  }

  if (!overview) return null;

  const companyName = overview.company_name || currentUser?.company_name || "Company Workspace";
  const currentStorage = storageStatus || overview.storage;

  return (
    <div className="w-full p-4 md:p-6 space-y-5">
      {/* Top Admin Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 uppercase tracking-wider mb-1">
            <ShieldCheck className="h-4 w-4" />
            <span>Administrator Control Panel</span>
          </div>
          <h1 className="text-2xl font-bold text-foreground flex flex-wrap items-center gap-2">
            <span>Backup &amp; Recovery</span>
            <Badge variant="outline" className="text-xs bg-sky-50 text-sky-700 border-sky-200">
              <Building2 className="h-3 w-3 mr-1" />
              {companyName}
            </Badge>
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Manage database backups, scheduled snapshots, recovery history, and data protection.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#00AEEF] hover:bg-[#0098d4] text-white font-medium text-sm transition-all shadow-xs self-start sm:self-auto cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Create Backup</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card border border-border rounded-xl p-4 shadow-2xs flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-medium text-muted-foreground">
              Last Successful Backup
            </span>
            <div className="text-sm font-bold text-foreground mt-1.5 truncate">
              {formatTimestamp(overview.kpis.last_successful_at)}
            </div>
          </div>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-[#00AEEF]">
            <Database className="h-4 w-4" />
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-4 shadow-2xs flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-medium text-muted-foreground">Automatic Backup</span>
            <div
              className={cn(
                "text-xl font-bold mt-1",
                autoEnabled ? "text-emerald-600" : "text-slate-500"
              )}
            >
              {autoEnabled ? "Enabled" : "Disabled"}
            </div>
          </div>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <Clock className="h-4 w-4" />
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-4 shadow-2xs flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-medium text-muted-foreground">Available Backups</span>
            <div className="text-2xl font-bold text-foreground mt-1">
              {overview.kpis.available_count}
            </div>
          </div>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-[#00AEEF]">
            <Archive className="h-4 w-4" />
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-4 shadow-2xs flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-medium text-muted-foreground">Failed Backups</span>
            <div
              className={cn(
                "text-2xl font-bold mt-1",
                overview.kpis.failed_count > 0 ? "text-rose-600" : "text-foreground"
              )}
            >
              {overview.kpis.failed_count}
            </div>
          </div>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
            <AlertCircle className="h-4 w-4" />
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-1 border-b border-border">
        {(
          [
            { id: "backups", label: "Backups", icon: Database },
            { id: "settings", label: "Settings", icon: Settings },
            { id: "recovery", label: "Recovery", icon: History },
          ] as {
            id: BackupTab;
            label: string;
            icon: React.ComponentType<{ className?: string }>;
          }[]
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors cursor-pointer",
                isActive
                  ? "border-[#00AEEF] text-[#00AEEF] font-semibold"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:border-slate-300"
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {tab.id === "recovery" && overview.recoveries.length > 0 && (
                <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-sky-50 px-1.5 text-[11px] font-semibold text-[#00AEEF] border border-sky-200">
                  {overview.recoveries.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: BACKUPS */}
      {activeTab === "backups" && (
        <div className="space-y-4">
          {/* Search & Filter Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search backups..."
                  className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border border-border bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-[#00AEEF]"
                />
              </div>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="px-3 py-2 text-sm rounded-lg border border-border bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-[#00AEEF]"
              >
                <option value="all">All Types</option>
                <option value="automatic">Automatic</option>
                <option value="manual">Manual</option>
                <option value="pre_restore">Pre-Restore</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 text-sm rounded-lg border border-border bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-[#00AEEF]"
              >
                <option value="all">All Statuses</option>
                <option value="completed">Completed</option>
                <option value="failed">Failed</option>
                <option value="in_progress">In Progress</option>
              </select>
            </div>

            <span className="text-xs text-muted-foreground font-medium">
              Showing {filteredBackups.length} of {overview.backups.length} backups
            </span>
          </div>

          {/* Backup History Table */}
          <div className="bg-card border border-border rounded-xl shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <th className="py-3 px-4">Backup Name</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Size</th>
                    <th className="py-3 px-4">Created</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-sm">
                  {filteredBackups.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-12 px-4 text-center text-sm text-muted-foreground"
                      >
                        {overview.backups.length === 0
                          ? "No backups created yet. Click \"Create Backup\" to take your first snapshot."
                          : "No backups match your current search or filter criteria."}
                      </td>
                    </tr>
                  ) : (
                    filteredBackups.map((backup) => (
                      <tr
                        key={backup.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-[#00AEEF] border border-sky-100">
                              <Database className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-foreground truncate">
                                {backup.name}
                              </div>
                              {backup.description && (
                                <div className="text-xs text-muted-foreground truncate max-w-xs">
                                  {backup.description}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-xs font-medium",
                              backup.backup_type === "automatic"
                                ? "bg-sky-50 text-sky-700 border-sky-200"
                                : backup.backup_type === "pre_restore"
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : "bg-slate-100 text-slate-700 border-slate-200"
                            )}
                          >
                            {formatBackupType(backup.backup_type)}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium text-foreground whitespace-nowrap">
                          {formatBytes(backup.size_bytes)}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-muted-foreground whitespace-nowrap">
                          {formatTimestamp(backup.created_at)}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium border",
                              backup.status === "completed"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : backup.status === "failed"
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : "bg-sky-50 text-sky-700 border-sky-200"
                            )}
                          >
                            <span
                              className={cn(
                                "h-1.5 w-1.5 rounded-full",
                                backup.status === "completed"
                                  ? "bg-emerald-500"
                                  : backup.status === "failed"
                                  ? "bg-rose-500"
                                  : "bg-sky-500"
                              )}
                            />
                            {formatStatusLabel(backup.status)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setDetailsTarget(backup)}
                            >
                              Details
                            </Button>
                            {backup.status === "completed" && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="border-sky-200 text-[#00AEEF] hover:bg-sky-50 hover:text-[#0098d4]"
                                onClick={() => setRestoreTarget(backup)}
                              >
                                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                                Restore
                              </Button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(backup)}
                              title="Delete backup"
                              className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SETTINGS */}
      {activeTab === "settings" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Automatic Backup Settings Card */}
          <form
            onSubmit={handleSaveSettings}
            className="bg-card border border-border rounded-xl p-5 shadow-2xs space-y-4 flex flex-col justify-between"
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-border">
                <div>
                  <h2 className="text-base font-semibold text-foreground">Automatic Backup</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Configure scheduled snapshots and retention policy for your database.
                  </p>
                </div>

                {/* Enable / Disable Toggle Switch */}
                <div className="flex items-center gap-2 shrink-0 pt-0.5">
                  <span
                    className={cn(
                      "text-xs font-semibold",
                      autoEnabled ? "text-emerald-600" : "text-slate-400"
                    )}
                  >
                    {autoEnabled ? "Enabled" : "Disabled"}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoEnabled}
                    aria-label="Toggle automatic backup"
                    onClick={() => setAutoEnabled((prev) => !prev)}
                    className={cn(
                      "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00AEEF] focus-visible:ring-offset-2",
                      autoEnabled ? "bg-[#00AEEF]" : "bg-slate-200"
                    )}
                  >
                    <span
                      className={cn(
                        "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition-transform",
                        autoEnabled ? "translate-x-5" : "translate-x-0"
                      )}
                    />
                  </button>
                </div>
              </div>

              {!autoEnabled && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    Automatic backups are disabled. Scheduled snapshots will not run until enabled.
                  </span>
                </div>
              )}

              <div
                className={cn(
                  "grid grid-cols-1 sm:grid-cols-2 gap-4 transition-opacity",
                  !autoEnabled && "opacity-60"
                )}
              >
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Frequency</label>
                  <select
                    value={frequency}
                    disabled={!autoEnabled}
                    onChange={(e) => setFrequency(e.target.value as BackupFrequency)}
                    className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00AEEF]"
                  >
                    <option value="hourly">Hourly</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    Scheduled time
                  </label>
                  <input
                    type="time"
                    value={scheduledTime}
                    disabled={!autoEnabled}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00AEEF]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Time zone</label>
                  <select
                    value={timezone}
                    disabled={!autoEnabled}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00AEEF]"
                  >
                    {timezoneOptions.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    Retention period
                  </label>
                  <select
                    value={retentionDays}
                    disabled={!autoEnabled}
                    onChange={(e) => setRetentionDays(Number(e.target.value))}
                    className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00AEEF]"
                  >
                    <option value={7}>7 days</option>
                    <option value={14}>14 days</option>
                    <option value={30}>30 days</option>
                    <option value={60}>60 days</option>
                    <option value={90}>90 days</option>
                  </select>
                </div>
              </div>

              <label
                className={cn(
                  "flex items-center gap-2.5 pt-1 text-sm font-medium select-none",
                  autoEnabled
                    ? "text-foreground cursor-pointer"
                    : "text-slate-400 cursor-not-allowed"
                )}
              >
                <input
                  type="checkbox"
                  disabled={!autoEnabled}
                  checked={notifyOnFailure}
                  onChange={(e) => setNotifyOnFailure(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#00AEEF] cursor-pointer disabled:cursor-not-allowed"
                />
                Notify on backup failure
              </label>
            </div>

            <div className="pt-4 border-t border-border">
              <Button type="submit" disabled={savingSettings} className="w-full">
                {savingSettings && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Settings
              </Button>
            </div>
          </form>

          {/* Storage Connection Card (Path strictly configured in backend .env) */}
          <div className="bg-card border border-border rounded-xl p-5 shadow-2xs space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="pb-3 border-b border-border">
                <h2 className="text-base font-semibold text-foreground">
                  Storage Connection
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Verify server backup storage availability and write access.
                </p>
              </div>

              <div className="space-y-3">
                <div
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium",
                    currentStorage.available
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-rose-200 bg-rose-50 text-rose-700"
                  )}
                >
                  {currentStorage.available ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <span>{currentStorage.message}</span>
                </div>

                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  Backup storage location is securely managed on the server.
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-border">
              <Button
                type="button"
                variant="outline"
                disabled={testingStorage}
                onClick={handleTestStorage}
                className="w-full"
              >
                {testingStorage && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Test Storage Connection
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: RECOVERY */}
      {activeTab === "recovery" && (
        <div className="bg-card border border-border rounded-xl shadow-2xs overflow-hidden">
          <div className="px-5 py-4 border-b border-border flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-foreground">Recovery History</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Audit log of database restore operations performed on this workspace.
              </p>
            </div>
            <Badge variant="secondary" className="text-xs">
              {overview.recoveries.length} operations
            </Badge>
          </div>

          {overview.recoveries.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <History className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-medium text-foreground">
                No recovery operations yet.
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                When you restore a snapshot from the Backups tab, it will be logged here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <th className="py-3 px-4">Restored Snapshot</th>
                    <th className="py-3 px-4">Restored At</th>
                    <th className="py-3 px-4">Initiated By</th>
                    <th className="py-3 px-4">Duration</th>
                    <th className="py-3 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-sm">
                  {overview.recoveries.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-foreground">
                        {rec.backup_name}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-muted-foreground">
                        {formatTimestamp(rec.created_at)}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-foreground">
                        {rec.initiated_by_name}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-muted-foreground">
                        {rec.duration_seconds != null ? `${rec.duration_seconds}s` : "—"}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <Badge
                          className={cn(
                            rec.status === "completed"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                              : "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-50"
                          )}
                        >
                          {formatStatusLabel(rec.status)}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* CREATE MANUAL BACKUP MODAL */}
      <Dialog
        open={createModalOpen}
        onOpenChange={(open) => {
          if (!open && !creatingBackup) setCreateModalOpen(false);
        }}
        title="Create Manual Backup"
        description="Take an on-demand snapshot of your complete CRM database."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateBackup} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700">Backup name</label>
            <input
              type="text"
              value={newBackupName}
              onChange={(e) => setNewBackupName(e.target.value)}
              placeholder="Optional backup name"
              className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground placeholder:text-slate-400 focus:border-[#00AEEF] focus:outline-none focus:ring-2 focus:ring-[#00AEEF]/20"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700">
              Description (optional)
            </label>
            <textarea
              rows={3}
              value={newBackupDesc}
              onChange={(e) => setNewBackupDesc(e.target.value)}
              placeholder="Reason for backup"
              className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground placeholder:text-slate-400 focus:border-[#00AEEF] focus:outline-none focus:ring-2 focus:ring-[#00AEEF]/20"
            />
          </div>

          <div className="rounded-lg border border-border bg-slate-50 p-3 space-y-1 text-xs text-slate-600">
            <div>
              <span className="font-semibold text-slate-700">Scope:</span> Complete CRM database
            </div>
            <div>
              <span className="font-semibold text-slate-700">Destination:</span> Managed server
              storage
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={creatingBackup}
              onClick={() => setCreateModalOpen(false)}
            >
              Close
            </Button>
            <Button type="submit" disabled={creatingBackup}>
              {creatingBackup && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirm Backup
            </Button>
          </div>
        </form>
      </Dialog>

      {/* BACKUP DETAILS MODAL */}
      <Dialog
        open={Boolean(detailsTarget)}
        onOpenChange={(open) => {
          if (!open) setDetailsTarget(null);
        }}
        title="Backup Details"
        maxWidth="max-w-md"
      >
        {detailsTarget && (
          <div className="space-y-4 text-sm">
            <div className="rounded-lg border border-border bg-slate-50 p-4 space-y-2.5">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Name</span>
                <span className="font-semibold text-foreground text-right break-all">
                  {detailsTarget.name}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Created</span>
                <span className="text-foreground">
                  {formatTimestamp(detailsTarget.created_at)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Type</span>
                <span className="text-foreground">
                  {formatBackupType(detailsTarget.backup_type)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Size</span>
                <span className="text-foreground">
                  {formatBytes(detailsTarget.size_bytes)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Status</span>
                <span
                  className={cn(
                    "font-semibold",
                    detailsTarget.status === "completed"
                      ? "text-emerald-600"
                      : "text-rose-600"
                  )}
                >
                  {formatStatusLabel(detailsTarget.status)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Initiated by</span>
                <span className="text-foreground">{detailsTarget.created_by_name}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Scope</span>
                <span className="text-foreground">{detailsTarget.scope}</span>
              </div>
              {detailsTarget.file_path && (
                <div className="pt-2 border-t border-border">
                  <div className="text-xs text-muted-foreground">File path</div>
                  <div className="mt-0.5 font-mono text-xs text-foreground break-all">
                    {detailsTarget.file_path}
                  </div>
                </div>
              )}
              {detailsTarget.description && (
                <div className="pt-2 border-t border-border">
                  <div className="text-xs text-muted-foreground">Description</div>
                  <div className="mt-0.5 text-xs text-foreground">
                    {detailsTarget.description}
                  </div>
                </div>
              )}
            </div>

            {detailsTarget.error_message && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <Info className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{detailsTarget.error_message}</span>
              </div>
            )}

            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setDetailsTarget(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* RESTORE CONFIRMATION MODAL */}
      <Dialog
        open={Boolean(restoreTarget)}
        onOpenChange={(open) => {
          if (!open && !restoring) setRestoreTarget(null);
        }}
        title="Restore Database Backup"
        description="Restoring a backup replaces the current CRM database state with the selected snapshot."
        maxWidth="max-w-md"
      >
        {restoreTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
              <div>
                You are about to restore{" "}
                <span className="font-semibold">{restoreTarget.name}</span> (
                {formatTimestamp(restoreTarget.created_at)}). An automatic pre-restore safety
                backup will be created before restoring.
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                disabled={restoring}
                onClick={() => setRestoreTarget(null)}
              >
                Cancel
              </Button>
              <Button disabled={restoring} onClick={handleConfirmRestore}>
                {restoring && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Confirm Restore
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* DELETE CONFIRMATION MODAL */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
        title="Delete Backup"
        description="This action permanently removes the backup file from storage."
        maxWidth="max-w-md"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Are you sure you want to delete{" "}
              <span className="font-semibold text-foreground">{deleteTarget.name}</span>?
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={deleting}
                onClick={handleConfirmDelete}
              >
                {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Delete Backup
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
