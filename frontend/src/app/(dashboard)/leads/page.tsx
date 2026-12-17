"use client";

import React, { useCallback, useEffect, useState } from "react";
import { LeadsToolbar } from "@/components/crm/leads-toolbar";
import { LeadsTable } from "@/components/crm/leads-table";
import { LeadSidePanel } from "@/components/crm/lead-side-panel";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api-client";
import { Lead } from "@/types/crm";

export default function LeadsPage() {
  const { showToast } = useToast();

  const [leads, setLeads] = useState<Lead[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [panelOpen, setPanelOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchLeads = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await api.getLeads({
        skip: 0,
        limit: 100,
        search: debouncedSearch || undefined,
        status: statusFilter,
        source: sourceFilter,
        priority: priorityFilter,
        sort_order: sortOrder,
      });
      setLeads(res.items);
      setTotal(res.total);
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.detail : "Failed to load leads from server.";
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, statusFilter, sourceFilter, priorityFilter, sortOrder]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  const handleResetFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setSourceFilter("all");
    setPriorityFilter("all");
  };

  const handleToggleSelectAll = () => {
    if (selectedIds.length === leads.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(leads.map((l) => l.id));
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleOpenCreate = () => {
    setEditingLead(null);
    setPanelOpen(true);
  };

  const handleOpenEdit = (lead: Lead) => {
    setEditingLead(lead);
    setPanelOpen(true);
  };

  const handleSaveLead = (saved: Lead, isEdit: boolean) => {
    if (isEdit) {
      setLeads((prev) => prev.map((l) => (l.id === saved.id ? saved : l)));
      showToast(`Lead "${saved.lead_title}" updated.`, "success");
    } else {
      setLeads((prev) => [saved, ...prev]);
      setTotal((prev) => prev + 1);
      showToast(`Lead "${saved.lead_title}" created.`, "success");
    }
  };

  const handleConvertLead = async (lead: Lead) => {
    try {
      const converted = await api.convertLead(lead.id);
      setLeads((prev) => prev.map((l) => (l.id === converted.id ? converted : l)));
      showToast(
        `Lead "${converted.lead_title}" converted into a Deal!`,
        "success"
      );
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.detail : "Failed to convert lead to deal.";
      showToast(msg, "error");
    }
  };

  const handleDeleteLead = async (lead: Lead) => {
    try {
      await api.deleteLead(lead.id);
      setLeads((prev) => prev.filter((l) => l.id !== lead.id));
      setTotal((prev) => Math.max(0, prev - 1));
      setSelectedIds((prev) => prev.filter((id) => id !== lead.id));
      showToast(`Lead "${lead.lead_title}" deleted.`, "info");
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.detail : "Failed to delete lead.";
      showToast(msg, "error");
    }
  };

  return (
    <div className="flex flex-col min-h-full bg-slate-50">
      <LeadsToolbar
        total={total}
        search={search}
        onSearchChange={setSearch}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        sourceFilter={sourceFilter}
        onSourceFilterChange={setSourceFilter}
        priorityFilter={priorityFilter}
        onPriorityFilterChange={setPriorityFilter}
        onResetFilters={handleResetFilters}
        onCreateClick={handleOpenCreate}
        onRefresh={fetchLeads}
        isLoading={isLoading}
      />

      <div className="p-4 sm:p-6">
        {isLoading && leads.length === 0 ? (
          <LoadingState message="Loading leads..." />
        ) : error && leads.length === 0 ? (
          <ErrorState message={error} onRetry={fetchLeads} />
        ) : (
          <LeadsTable
            leads={leads}
            sortOrder={sortOrder}
            onSortToggle={() => setSortOrder((prev) => (prev === "desc" ? "asc" : "desc"))}
            selectedIds={selectedIds}
            onToggleSelectAll={handleToggleSelectAll}
            onToggleSelect={handleToggleSelect}
            onRowClick={handleOpenEdit}
            onConvertClick={handleConvertLead}
            onDeleteClick={handleDeleteLead}
            onCreateClick={handleOpenCreate}
          />
        )}
      </div>

      <LeadSidePanel
        open={panelOpen}
        lead={editingLead}
        onClose={() => setPanelOpen(false)}
        onSave={handleSaveLead}
      />
    </div>
  );
}
