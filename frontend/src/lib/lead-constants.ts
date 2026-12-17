export const LEAD_SOURCES = [
  "Website",
  "Email",
  "Phone Enquiry",
  "Cold Call",
  "LinkedIn",
  "Social Media",
  "Referral",
  "Partner Referral",
  "Trade Show / Event",
  "Existing Customer",
  "Advertisement",
  "Other",
] as const;

export const LEAD_STATUSES = [
  "New",
  "Contacted",
  "In Qualification",
  "Qualified",
  "On Hold",
  "Disqualified",
  "Converted",
] as const;

export const LEAD_PRIORITIES = ["High", "Medium", "Low"] as const;

export interface LeadItem {
  id: string;
  // 1. Lead Information
  lead_title: string;
  lead_source: string;
  lead_status: string;
  lead_priority: string;
  responsible_user_id: string;
  responsible_user_name: string;
  notes?: string;
  // 2. Linked Contact (reuses CRM Contacts)
  contact_id: string;
  contact_name: string;
  contact_email?: string;
  contact_phone?: string;
  contact_job_title?: string;
  // 3. Linked Company (reuses CRM Companies)
  company_id?: string | null;
  company_name?: string;
  company_industry?: string;
  company_website?: string;
  // Metadata
  created_at: string;
}

