"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Briefcase,
  Building2,
  Globe,
  Loader2,
  Mail,
  Phone,
  Plus,
  User as UserIcon,
  X,
} from "lucide-react";
import { Company, Contact, Lead, User } from "@/types/crm";
import { api, ApiError } from "@/lib/api-client";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import {
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
} from "@/lib/lead-constants";

const ContactForm = dynamic(
  () => import("./contact-form").then((m) => m.ContactForm),
  { ssr: false }
);
const CompanyForm = dynamic(
  () => import("./company-form").then((m) => m.CompanyForm),
  { ssr: false }
);

interface LeadSidePanelProps {
  open: boolean;
  lead: Lead | null;
  onClose: () => void;
  onSave: (lead: Lead, isEdit: boolean) => void;
}

const INPUT_CLASS =
  "w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#00AEEF] focus:outline-none focus:ring-2 focus:ring-[#00AEEF]/20";

const ERROR_INPUT_CLASS =
  "border-rose-400 focus:border-rose-500 focus:ring-rose-200";

function getContactDisplayName(c: Contact): string {
  return `${c.first_name || ""} ${c.last_name || ""}`.trim() || c.email || "Unnamed Contact";
}

export function LeadSidePanel({ open, lead, onClose, onSave }: LeadSidePanelProps) {
  const { showToast } = useToast();
  const isEdit = Boolean(lead);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // CRM Lookups
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);

  // 1. Lead Information
  const [leadTitle, setLeadTitle] = useState("");
  const [leadSource, setLeadSource] = useState<string>("Website");
  const [leadStatus, setLeadStatus] = useState<string>("New");
  const [leadPriority, setLeadPriority] = useState<string>("Medium");
  const [responsibleUserId, setResponsibleUserId] = useState<string>("");
  const [notes, setNotes] = useState<string>("");

  // 2. Linked Contact & Company
  const [contactId, setContactId] = useState<string>("");
  const [companyId, setCompanyId] = useState<string>("");

  // Quick Add Modals (reusing existing ContactForm & CompanyForm)
  const [quickAddContactOpen, setQuickAddContactOpen] = useState(false);
  const [quickAddCompanyOpen, setQuickAddCompanyOpen] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});

  // Load Users, Contacts, and Companies when panel opens
  useEffect(() => {
    if (!open) return;
    let mounted = true;
    Promise.all([
      api.getCurrentUser().catch(() => null),
      api.getUsersLookup().catch(() => []),
      api.getContacts({ limit: 100 }).catch(() => ({ items: [] as Contact[] })),
      api.getCompanies({ limit: 100 }).catch(() => ({ items: [] as Company[] })),
    ]).then(([me, userList, contactRes, compRes]) => {
      if (!mounted) return;
      if (me) setCurrentUser(me);
      setUsers(userList);
      setContacts(contactRes.items || []);
      setCompanies(compRes.items || []);
      if (!lead && me) {
        setResponsibleUserId((prev) => prev || me.id);
      }
    });
    return () => {
      mounted = false;
    };
  }, [open, lead]);

  // Reset / hydrate form when panel opens or lead changes
  useEffect(() => {
    if (!open) return;
    setErrors({});

    if (lead) {
      setLeadTitle(lead.lead_title);
      setLeadSource(lead.lead_source || "Website");
      setLeadStatus(lead.lead_status || "New");
      setLeadPriority(lead.lead_priority || "Medium");
      setResponsibleUserId(lead.responsible_user_id || currentUser?.id || "");
      setNotes(lead.notes || "");
      setContactId(lead.contact_id || "");
      setCompanyId(lead.company_id || "");
    } else {
      setLeadTitle("");
      setLeadSource("Website");
      setLeadStatus("New");
      setLeadPriority("Medium");
      setResponsibleUserId(currentUser?.id || "");
      setNotes("");
      setContactId("");
      setCompanyId("");
    }
  }, [open, lead, currentUser]);

  // Close on Escape (only when Quick Add modals are closed)
  useEffect(() => {
    if (!open || quickAddContactOpen || quickAddCompanyOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, quickAddContactOpen, quickAddCompanyOpen, onClose]);

  const contactOptions = useMemo(
    () =>
      contacts.map((c) => ({
        value: c.id,
        label: getContactDisplayName(c),
        sublabel: [c.email, c.phone, c.company?.name].filter(Boolean).join(" · "),
      })),
    [contacts]
  );

  const companyOptions = useMemo(
    () =>
      companies.map((comp) => ({
        value: comp.id,
        label: comp.name,
        sublabel: [comp.industry, comp.website].filter(Boolean).join(" · "),
      })),
    [companies]
  );

  const selectedContact = useMemo(
    () => contacts.find((c) => c.id === contactId) || null,
    [contacts, contactId]
  );

  const selectedCompany = useMemo(
    () => companies.find((c) => c.id === companyId) || null,
    [companies, companyId]
  );

  const clearFieldError = (key: string) => {
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  function handleContactChange(newContactId: string) {
    setContactId(newContactId);
    clearFieldError("contactId");
    // Auto-link the contact's company if none is selected yet
    const matched = contacts.find((c) => c.id === newContactId);
    if (matched?.company_id && !companyId) {
      setCompanyId(matched.company_id);
    }
  }

  function handleContactQuickCreated(created: Contact) {
    setContacts((prev) =>
      prev.some((c) => c.id === created.id) ? prev : [created, ...prev]
    );
    setContactId(created.id);
    clearFieldError("contactId");
    if (created.company_id && !companyId) {
      setCompanyId(created.company_id);
    }
    setQuickAddContactOpen(false);
  }

  function handleCompanyQuickCreated(created: Company) {
    setCompanies((prev) =>
      prev.some((c) => c.id === created.id) ? prev : [created, ...prev]
    );
    setCompanyId(created.id);
    setQuickAddCompanyOpen(false);
  }

  function validate(): Record<string, string> {
    const nextErrors: Record<string, string> = {};
    if (!leadTitle.trim()) {
      nextErrors.leadTitle = "Lead Title is required.";
    }
    if (!leadSource.trim()) {
      nextErrors.leadSource = "Lead Source is required.";
    }
    if (!leadStatus.trim()) {
      nextErrors.leadStatus = "Lead Status is required.";
    }
    if (!responsibleUserId && !currentUser) {
      nextErrors.responsibleUserId = "Responsible Person is required.";
    }
    if (!contactId) {
      nextErrors.contactId = "Please select a Contact or create one using Quick Add.";
    }
    return nextErrors;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const resolvedUserId = responsibleUserId || currentUser?.id || null;
    setIsSubmitting(true);
    try {
      if (isEdit && lead) {
        const updatePayload: Record<string, unknown> = {
          lead_title: leadTitle.trim(),
          lead_source: leadSource,
          lead_priority: leadPriority || "Medium",
          responsible_user_id: resolvedUserId,
          contact_id: contactId,
          company_id: companyId || null,
          notes: notes.trim() || null,
        };
        if (lead.lead_status !== "Converted") {
          updatePayload.lead_status = leadStatus;
        }
        const updated = await api.updateLead(lead.id, updatePayload);
        onSave(updated, true);
        onClose();
      } else {
        const created = await api.createLead({
          lead_title: leadTitle.trim(),
          lead_source: leadSource,
          lead_status: leadStatus,
          lead_priority: leadPriority || "Medium",
          responsible_user_id: resolvedUserId,
          contact_id: contactId,
          company_id: companyId || null,
          notes: notes.trim() || null,
        });
        onSave(created, false);
        onClose();
      }
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.detail : "Failed to save lead. Please try again.";
      showToast(msg, "error");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!open) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 flex justify-end">
        {/* Backdrop */}
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px] transition-opacity"
          onClick={onClose}
          aria-hidden="true"
        />

        {/* Slide-over Panel */}
        <div
          role="dialog"
          aria-modal="true"
          className="relative z-50 flex h-full w-full max-w-2xl bg-[#eef2f4] shadow-2xl animate-in slide-in-from-right duration-200"
        >
          {/* Left Blue Accent Rail */}
          <div className="flex w-10 shrink-0 flex-col items-center bg-[#00AEEF] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-md text-white hover:bg-white/20 transition-colors cursor-pointer"
              title="Close panel"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Main Form Container */}
          <form onSubmit={handleSubmit} className="flex flex-1 flex-col min-w-0 h-full">
            {/* Sticky Header */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-4 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900 truncate">
                    {isEdit ? lead?.lead_title : "New Lead"}
                  </h2>
                  <span className="inline-flex items-center rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-[11px] font-semibold text-[#00AEEF]">
                    {leadStatus}
                  </span>
                  {leadPriority && (
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                        leadPriority === "High"
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : leadPriority === "Medium"
                            ? "bg-amber-50 text-amber-700 border-amber-200"
                            : "bg-slate-100 text-slate-600 border-slate-200"
                      )}
                    >
                      {leadPriority} Priority
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Enter lead details and link an existing or new Contact &amp; Company.
                </p>
              </div>
            </div>

            {/* Scrollable Form Sections */}
            <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* SECTION 1: LEAD INFORMATION */}
              <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-[#00AEEF]">
                    <Briefcase className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">1. Lead Information</h3>
                    <p className="text-[11px] text-slate-500">
                      Core enquiry details, source, status, priority, and ownership.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Lead Title */}
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Lead Title <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={leadTitle}
                      onChange={(e) => {
                        setLeadTitle(e.target.value);
                        clearFieldError("leadTitle");
                      }}
                      placeholder="Indoor Air Quality Monitoring Enquiry"
                      className={cn(INPUT_CLASS, errors.leadTitle && ERROR_INPUT_CLASS)}
                    />
                    {errors.leadTitle && (
                      <p className="text-[11px] font-medium text-rose-600">{errors.leadTitle}</p>
                    )}
                  </div>

                  {/* Lead Source */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Lead Source <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={leadSource}
                      onChange={(e) => {
                        setLeadSource(e.target.value);
                        clearFieldError("leadSource");
                      }}
                      className={cn(INPUT_CLASS, errors.leadSource && ERROR_INPUT_CLASS)}
                    >
                      {LEAD_SOURCES.map((src) => (
                        <option key={src} value={src}>
                          {src}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Lead Status */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Lead Status <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={leadStatus}
                      disabled={lead?.lead_status === "Converted"}
                      onChange={(e) => {
                        setLeadStatus(e.target.value);
                        clearFieldError("leadStatus");
                      }}
                      className={cn(
                        INPUT_CLASS,
                        "disabled:bg-slate-50 disabled:text-slate-500",
                        errors.leadStatus && ERROR_INPUT_CLASS
                      )}
                    >
                      {LEAD_STATUSES.map((st) => (
                        <option key={st} value={st} disabled={st === "Converted"}>
                          {st === "Converted" ? "Converted (System controlled)" : st}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Lead Priority */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Lead Priority</label>
                    <select
                      value={leadPriority}
                      onChange={(e) => setLeadPriority(e.target.value)}
                      className={INPUT_CLASS}
                    >
                      {LEAD_PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Responsible Person — Admin only; auto-assigned to logged-in user for agents */}
                  {currentUser?.role === "admin" && (
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700">
                        Responsible Person <span className="text-rose-500">*</span>
                      </label>
                      <select
                        value={responsibleUserId}
                        onChange={(e) => {
                          setResponsibleUserId(e.target.value);
                          clearFieldError("responsibleUserId");
                        }}
                        className={cn(INPUT_CLASS, errors.responsibleUserId && ERROR_INPUT_CLASS)}
                      >
                        {users.length === 0 && currentUser && (
                          <option value={currentUser.id}>{currentUser.full_name}</option>
                        )}
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.full_name} {u.id === currentUser?.id ? "(You)" : ""}
                          </option>
                        ))}
                      </select>
                      {errors.responsibleUserId && (
                        <p className="text-[11px] font-medium text-rose-600">
                          {errors.responsibleUserId}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Notes / Requirements */}
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Notes / Requirements
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Additional lead enquiry notes..."
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </section>

              {/* SECTION 2: CONTACT & COMPANY (Lookup + Quick Add) */}
              <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-5">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                    <UserIcon className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      2. Contact &amp; Company
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Select an existing CRM Contact and Company, or use Quick Add to create one.
                    </p>
                  </div>
                </div>

                {/* Contact Lookup + Quick Add */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Contact <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <SearchableSelect
                        options={contactOptions}
                        value={contactId}
                        onChange={handleContactChange}
                        placeholder="Search & choose contact..."
                        searchPlaceholder="Search contacts by name, email, or phone..."
                        icon={UserIcon}
                        error={Boolean(errors.contactId)}
                        allowClear
                        emptyText="No contacts found. Use Quick Add to create one."
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setQuickAddContactOpen(true)}
                      className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-[#00AEEF] hover:bg-sky-100 transition-colors shrink-0 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Quick Add</span>
                    </button>
                  </div>
                  {errors.contactId && (
                    <p className="text-[11px] font-medium text-rose-600">{errors.contactId}</p>
                  )}

                  {selectedContact && (
                    <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="font-semibold text-slate-900">
                        {getContactDisplayName(selectedContact)}
                      </span>
                      {selectedContact.job_title && (
                        <span className="text-slate-500">{selectedContact.job_title}</span>
                      )}
                      {selectedContact.email && (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="h-3 w-3 text-slate-400" />
                          {selectedContact.email}
                        </span>
                      )}
                      {selectedContact.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3 text-slate-400" />
                          {selectedContact.phone}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Company Lookup + Quick Add */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Company</label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <SearchableSelect
                        options={companyOptions}
                        value={companyId}
                        onChange={setCompanyId}
                        placeholder="Search & choose company..."
                        searchPlaceholder="Search companies by name or industry..."
                        icon={Building2}
                        allowClear
                        emptyText="No companies found. Use Quick Add to create one."
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setQuickAddCompanyOpen(true)}
                      className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-[#00AEEF] hover:bg-sky-100 transition-colors shrink-0 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Quick Add</span>
                    </button>
                  </div>

                  {selectedCompany && (
                    <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="font-semibold text-slate-900">
                        {selectedCompany.name}
                      </span>
                      {selectedCompany.industry && (
                        <span className="text-slate-500">{selectedCompany.industry}</span>
                      )}
                      {selectedCompany.website && (
                        <span className="inline-flex items-center gap-1">
                          <Globe className="h-3 w-3 text-slate-400" />
                          {selectedCompany.website}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </section>
            </div>

            {/* Sticky Footer Action Bar */}
            <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-white px-6 py-3 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 uppercase tracking-wider transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center gap-1.5 rounded bg-[#80c200] hover:bg-[#72ad00] disabled:opacity-60 px-6 py-2 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition-colors cursor-pointer"
              >
                {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{isEdit ? "Update Lead" : "Save"}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Reused CRM Quick Add Modals */}
      <ContactForm
        open={quickAddContactOpen}
        onOpenChange={setQuickAddContactOpen}
        defaultCompanyId={companyId || null}
        onSuccess={handleContactQuickCreated}
      />

      <CompanyForm
        open={quickAddCompanyOpen}
        onOpenChange={setQuickAddCompanyOpen}
        onSuccess={handleCompanyQuickCreated}
      />
    </>
  );
}
