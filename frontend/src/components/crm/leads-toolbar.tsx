"use client";

import React from "react";
import { Plus, RefreshCw, Search, RotateCcw, X } from "lucide-react";
import { LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STATUSES } from "@/lib/lead-constants";

interface LeadsToolbarProps {
  total: number;
  search: string;
  onSearchChange: (search: string) => void;
  statusFilter: string;
  onStatusFilterChange: (status: string) => void;
  sourceFilter: string;
  onSourceFilterChange: (source: string) => void;
  priorityFilter: string;
  onPriorityFilterChange: (priority: string) => void;
  onResetFilters: () => void;
  onCreateClick: () => void;
  onRefresh: () => void;
  isLoading?: boolean;
}

export function LeadsToolbar({
  total,
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  sourceFilter,
  onSourceFilterChange,
  priorityFilter,
  onPriorityFilterChange,
  onResetFilters,
  onCreateClick,
  onRefresh,
  isLoading,
}: LeadsToolbarProps) {
  const hasActiveFilters = Boolean(
    search.trim() ||
      statusFilter !== "all" ||
      sourceFilter !== "all" ||
      priorityFilter !== "all"
  );

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-slate-200 bg-white px-6 py-3">
      {/* Left: Module Title & Count Badge */}
      <div className="flex items-center gap-3 shrink-0">
        <h1 className="text-xl font-bold tracking-tight text-slate-900">Leads</h1>
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-[#1c9be8] border border-blue-200">
          {total}
        </span>
      </div>

      {/* Center: Search & Filter Bar */}
      <div className="flex flex-1 flex-wrap items-center gap-2 max-w-4xl lg:px-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter and search leads..."
            className="w-full rounded-md border border-slate-200 bg-slate-50/70 py-1.5 pl-9 pr-8 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#00AEEF] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]/20"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              title="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <select
          value={statusFilter}
          onChange={(e) => onStatusFilterChange(e.target.value)}
          className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-[#00AEEF] focus:outline-none focus:ring-2 focus:ring-[#00AEEF]/20"
        >
          <option value="all">All Statuses</option>
          {LEAD_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>

        <select
          value={sourceFilter}
          onChange={(e) => onSourceFilterChange(e.target.value)}
          className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-[#00AEEF] focus:outline-none focus:ring-2 focus:ring-[#00AEEF]/20"
        >
          <option value="all">All Sources</option>
          {LEAD_SOURCES.map((src) => (
            <option key={src} value={src}>
              {src}
            </option>
          ))}
        </select>

        <select
          value={priorityFilter}
          onChange={(e) => onPriorityFilterChange(e.target.value)}
          className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-[#00AEEF] focus:outline-none focus:ring-2 focus:ring-[#00AEEF]/20"
        >
          <option value="all">All Priorities</option>
          {LEAD_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer"
            title="Reset filters"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* Right: Actions Bar */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="p-2 rounded border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
          title="Refresh leads"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
        </button>

        {/* Primary CTA: + Create */}
        <button
          type="button"
          onClick={onCreateClick}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-[#80c200] hover:bg-[#72ad00] text-white text-xs font-bold uppercase tracking-wider shadow-sm transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          <span>Create</span>
        </button>
      </div>
    </div>
  );
}
