"use client";

import React from "react";
import {
  ArrowRightCircle,
  Building2,
  ChevronDown,
  ChevronUp,
  Edit2,
  Mail,
  Phone,
  Trash2,
  UserPlus,
} from "lucide-react";
import { Lead } from "@/types/crm";
import { cn } from "@/lib/utils";

function formatB24Date(dateStr?: string | null): string {
  if (!dateStr) return "—";
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    const day = String(d.getDate()).padStart(2, "0");
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const year = d.getFullYear();
    return `${day}.${month}.${year}`;
  } catch {
    return dateStr;
  }
}

interface LeadsTableProps {
  leads: Lead[];
  sortOrder: "asc" | "desc";
  onSortToggle: () => void;
  selectedIds: string[];
  onToggleSelectAll: () => void;
  onToggleSelect: (id: string) => void;
  onRowClick: (lead: Lead) => void;
  onConvertClick?: (lead: Lead) => void;
  onDeleteClick: (lead: Lead) => void;
  onCreateClick: () => void;
}

function getStatusBadgeClass(status: string): string {
  switch (status.toLowerCase()) {
    case "new":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "contacted":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "in qualification":
      return "bg-violet-50 text-violet-700 border-violet-200";
    case "qualified":
      return "bg-indigo-50 text-indigo-700 border-indigo-200";
    case "on hold":
      return "bg-slate-100 text-slate-600 border-slate-200";
    case "converted":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "disqualified":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

function getPriorityBadgeClass(priority: string): string {
  switch (priority.toLowerCase()) {
    case "high":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "medium":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "low":
      return "bg-slate-100 text-slate-600 border-slate-200";
    default:
      return "bg-slate-100 text-slate-600 border-slate-200";
  }
}

function getInitials(name?: string | null): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || name[0].toUpperCase();
}

export function LeadsTable({
  leads,
  sortOrder,
  onSortToggle,
  selectedIds,
  onToggleSelectAll,
  onToggleSelect,
  onRowClick,
  onConvertClick,
  onDeleteClick,
  onCreateClick,
}: LeadsTableProps) {
  const allSelected = leads.length > 0 && selectedIds.length === leads.length;

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              <th scope="col" className="w-10 px-3 py-3 text-center">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleSelectAll}
                  aria-label="Select all leads"
                  className="h-4 w-4 rounded border-slate-300 accent-[#00AEEF] cursor-pointer"
                />
              </th>
              <th scope="col" className="px-4 py-3 min-w-[220px]">
                Lead
              </th>
              <th scope="col" className="px-4 py-3 min-w-[210px]">
                Contact
              </th>
              <th scope="col" className="px-4 py-3 min-w-[165px]">
                Company
              </th>
              <th scope="col" className="px-4 py-3 min-w-[130px]">
                Status
              </th>
              <th scope="col" className="px-4 py-3 min-w-[95px]">
                Priority
              </th>
              <th scope="col" className="px-4 py-3 min-w-[150px]">
                Responsible
              </th>
              <th scope="col" className="px-4 py-3 min-w-[115px]">
                <button
                  type="button"
                  onClick={onSortToggle}
                  className="flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900 focus:outline-none uppercase cursor-pointer"
                  title="Click to toggle sort direction"
                >
                  <span>Created</span>
                  {sortOrder === "desc" ? (
                    <ChevronDown className="h-3.5 w-3.5 text-[#1c9be8]" />
                  ) : (
                    <ChevronUp className="h-3.5 w-3.5 text-[#1c9be8]" />
                  )}
                </button>
              </th>
              <th scope="col" className="w-20 px-4 py-3 text-right">
                Actions
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 text-sm">
            {leads.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-16 px-4 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-sky-50 text-[#00AEEF]">
                    <UserPlus className="h-6 w-6" />
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-slate-900">No leads yet</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Click Create to add your first lead or adjust your filters.
                  </p>
                  <button
                    type="button"
                    onClick={onCreateClick}
                    className="mt-4 inline-flex items-center gap-1.5 rounded bg-[#80c200] hover:bg-[#72ad00] px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition-colors cursor-pointer"
                  >
                    Create Lead
                  </button>
                </td>
              </tr>
            ) : (
              leads.map((lead) => {
                const isSelected = selectedIds.includes(lead.id);

                return (
                  <tr
                    key={lead.id}
                    onClick={() => onRowClick(lead)}
                    className={cn(
                      "hover:bg-slate-50/80 transition-colors cursor-pointer",
                      isSelected && "bg-blue-50/50"
                    )}
                  >
                    {/* Checkbox */}
                    <td
                      className="px-3 py-3 text-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(lead.id)}
                        aria-label={`Select ${lead.lead_title}`}
                        className="h-4 w-4 rounded border-slate-300 accent-[#00AEEF] cursor-pointer"
                      />
                    </td>

                    {/* Lead Title + Source */}
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#1c9be8] hover:underline truncate max-w-[240px]">
                        {lead.lead_title}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 truncate max-w-[240px]">
                        Source: <span className="font-medium text-slate-600">{lead.lead_source}</span>
                      </div>
                    </td>

                    {/* Contact */}
                    <td className="px-4 py-3">
                      <div className="flex items-start gap-2.5">
                        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-50 border border-sky-200 text-[11px] font-bold text-[#1c9be8]">
                          {getInitials(lead.contact_name)}
                        </div>
                        <div className="min-w-0 text-xs">
                          <div className="font-semibold text-slate-900 truncate max-w-[170px]">
                            {lead.contact_name}
                          </div>
                          {lead.contact_email && (
                            <div className="flex items-center gap-1 text-[11px] text-slate-500 truncate max-w-[170px]">
                              <Mail className="h-3 w-3 shrink-0 text-slate-400" />
                              <span className="truncate">{lead.contact_email}</span>
                            </div>
                          )}
                          {lead.contact_phone && (
                            <div className="flex items-center gap-1 text-[11px] text-slate-500 truncate max-w-[170px]">
                              <Phone className="h-3 w-3 shrink-0 text-slate-400" />
                              <span className="truncate">{lead.contact_phone}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Company */}
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {lead.company_name ? (
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-medium text-slate-800 truncate max-w-[160px]">
                            <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span className="truncate">{lead.company_name}</span>
                          </div>
                          {lead.company_industry && (
                            <div className="text-[11px] text-slate-400 pl-5 truncate max-w-[160px]">
                              {lead.company_industry}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    {/* Status */}
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
                          getStatusBadgeClass(lead.lead_status)
                        )}
                      >
                        {lead.lead_status}
                      </span>
                    </td>

                    {/* Priority */}
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
                          getPriorityBadgeClass(lead.lead_priority)
                        )}
                      >
                        {lead.lead_priority}
                      </span>
                    </td>

                    {/* Responsible */}
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-2 text-xs text-slate-700">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-600">
                          {getInitials(lead.responsible_user_name)}
                        </span>
                        <span className="truncate max-w-[110px]">
                          {lead.responsible_user_name || "Unassigned"}
                        </span>
                      </div>
                    </td>

                    {/* Created */}
                    <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                      {formatB24Date(lead.created_at)}
                    </td>

                    {/* Actions */}
                    <td
                      className="px-4 py-3 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-1">
                        {onConvertClick && lead.lead_status !== "Converted" && (
                          <button
                            type="button"
                            onClick={() => onConvertClick(lead)}
                            title="Convert lead to deal"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600 transition-colors cursor-pointer"
                          >
                            <ArrowRightCircle className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRowClick(lead)}
                          title="Edit lead"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-sky-50 hover:text-[#00AEEF] transition-colors cursor-pointer"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteClick(lead)}
                          title="Delete lead"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
