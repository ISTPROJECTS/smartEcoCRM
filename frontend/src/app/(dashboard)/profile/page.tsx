"use client";

import React from "react";
import {
  User as UserIcon,
  ShieldCheck,
  Building2,
  Mail,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Lock,
  Calendar,
  Sparkles,
  Users,
  Eye,
  EyeOff,
  ArrowRight,
  SlidersHorizontal,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api-client";
import { User } from "@/types/crm";
import { formatDate } from "@/lib/utils";

export default function ProfilePage() {
  const [user, setUser] = React.useState<User | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [activeTab, setActiveTab] = React.useState<"details" | "security" | "permissions">("details");

  const { showToast } = useToast();

  // Profile Edit State
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [companyName, setCompanyName] = React.useState("");
  const [isSavingProfile, setIsSavingProfile] = React.useState(false);

  // Password Change State
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [showCurrentPassword, setShowCurrentPassword] = React.useState(false);
  const [showNewPassword, setShowNewPassword] = React.useState(false);
  const [isSavingPassword, setIsSavingPassword] = React.useState(false);

  // Load Current User
  React.useEffect(() => {
    async function loadUser() {
      setIsLoading(true);
      try {
        const u = await api.getCurrentUser();
        if (u) {
          setUser(u);
          setFullName(u.full_name || "");
          setEmail(u.email || "");
          setCompanyName(u.company_name || "");
        }
      } catch (err: any) {
        showToast(err.detail || err.message || "Failed to load profile details.", "error");
      } finally {
        setIsLoading(false);
      }
    }
    loadUser();
  }, [showToast]);

  // Save Profile Details
  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();

    if (!fullName.trim()) {
      showToast("Full name cannot be blank.", "error");
      return;
    }

    if (!email.trim() || !email.includes("@")) {
      showToast("Please enter a valid email address.", "error");
      return;
    }

    setIsSavingProfile(true);
    try {
      const updated = await api.updateCurrentUserProfile({
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        company_name: user?.role === "admin" ? companyName.trim() : undefined,
      });
      setUser(updated);
      setFullName(updated.full_name || "");
      setEmail(updated.email || "");
      setCompanyName(updated.company_name || "");
      showToast("Your profile details have been saved successfully.", "success");
    } catch (err: any) {
      showToast(err.detail || err.message || "Failed to update profile details.", "error");
    } finally {
      setIsSavingProfile(false);
    }
  }

  // Change Password
  async function handleSavePassword(e: React.FormEvent) {
    e.preventDefault();

    if (!currentPassword) {
      showToast("Please enter your current password.", "error");
      return;
    }

    if (newPassword.length < 8) {
      showToast("New password must be at least 8 characters in length.", "error");
      return;
    }

    if (newPassword !== confirmPassword) {
      showToast("New password and confirmation do not match.", "error");
      return;
    }

    setIsSavingPassword(true);
    try {
      await api.updateCurrentUserProfile({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      showToast("Your account password was updated successfully.", "success");
    } catch (err: any) {
      showToast(
        err.detail || err.message || "Failed to update password. Verify your current password.",
        "error"
      );
    } finally {
      setIsSavingPassword(false);
    }
  }

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-50 p-6">
        <div className="flex items-center gap-3 text-slate-500 text-sm font-medium">
          <Loader2 className="h-5 w-5 animate-spin text-[#00AEEF]" />
          <span>Loading user profile...</span>
        </div>
      </div>
    );
  }

  const isAdmin = user?.role === "admin";
  const roleDisplayLabel =
    user?.role === "admin"
      ? "Administrator"
      : user?.role === "manager"
      ? "Manager"
      : user?.role === "agent"
      ? "Agent"
      : "Standard User";
  const roleSubtitleLabel =
    user?.role === "admin"
      ? "Workspace Administrator"
      : user?.role === "manager"
      ? "Team Manager"
      : "Team Member";
  const workspaceDisplayName = user?.company_name || "smartEco Workspace";
  const initials = user?.full_name
    ? user.full_name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "U";

  return (
    <div className="h-full overflow-y-auto bg-slate-50/70">
      <div className="w-full p-4 md:p-6 space-y-5">
        {/* Profile Header Card */}
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              {/* User Avatar */}
              <div className="flex h-14 w-14 sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#00AEEF] to-[#0284c7] text-white text-lg sm:text-xl font-bold shadow-sm">
                {initials}
              </div>

              {/* User Meta */}
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
                    {user?.full_name || "User Profile"}
                  </h1>
                  <Badge
                    variant="outline"
                    className={`text-[11px] px-2.5 py-0.5 font-semibold uppercase tracking-wider ${
                      isAdmin
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-sky-50 text-sky-700 border-sky-200"
                    }`}
                  >
                    {roleDisplayLabel}
                  </Badge>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Active Account
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span className="flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{user?.email}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>{workspaceDisplayName}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Quick Admin Shortcuts */}
            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link href="/admin/users">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 text-xs border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <Users className="h-3.5 w-3.5 text-[#00AEEF]" />
                    <span>Company Users</span>
                  </Button>
                </Link>
                <Link href="/admin/forms">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 text-xs border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[#00AEEF]" />
                    <span>Form Builder</span>
                  </Button>
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab("details")}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 -mb-px transition-colors cursor-pointer ${
              activeTab === "details"
                ? "border-[#00AEEF] text-[#00AEEF]"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <UserIcon className="h-4 w-4" />
            <span>Profile Details</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("security")}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 -mb-px transition-colors cursor-pointer ${
              activeTab === "security"
                ? "border-[#00AEEF] text-[#00AEEF]"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <KeyRound className="h-4 w-4" />
            <span>Security &amp; Password</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("permissions")}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 -mb-px transition-colors cursor-pointer ${
              activeTab === "permissions"
                ? "border-[#00AEEF] text-[#00AEEF]"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Role &amp; Privileges</span>
          </button>
        </div>

        {/* TAB 1: EDITABLE PROFILE DETAILS */}
        {activeTab === "details" && (
          <div className="rounded-xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs space-y-5">
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-base font-bold text-slate-900">Edit Profile Information</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Update your account display name, email address, and workspace settings.
              </p>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {/* Full Name */}
                <div className="space-y-1.5">
                  <label className="flex items-center justify-between min-h-[18px] text-xs font-semibold text-slate-700">
                    <span>
                      Full Name <span className="text-red-500">*</span>
                    </span>
                  </label>
                  <Input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your Full Name"
                    className="h-10 bg-white border-slate-300 shadow-none text-sm text-slate-800 focus-visible:ring-[#00AEEF]/30 focus-visible:border-[#00AEEF]"
                    required
                  />
                </div>

                {/* Email Address */}
                <div className="space-y-1.5">
                  <label className="flex items-center justify-between min-h-[18px] text-xs font-semibold text-slate-700">
                    <span>
                      Email Address <span className="text-red-500">*</span>
                    </span>
                  </label>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="user@example.com"
                    className="h-10 bg-white border-slate-300 shadow-none text-sm text-slate-800 focus-visible:ring-[#00AEEF]/30 focus-visible:border-[#00AEEF]"
                    required
                  />
                </div>

                {/* User Role (Read-only badge info) */}
                <div className="space-y-1.5">
                  <label className="flex items-center justify-between min-h-[18px] text-xs font-semibold text-slate-700">
                    <span>Assigned Account Role</span>
                    <span className="text-[11px] text-slate-400 font-normal">Read-only</span>
                  </label>
                  <div className="flex h-10 items-center justify-between rounded-md border border-slate-300 bg-slate-50 px-3 text-xs text-slate-700">
                    <span className="font-bold uppercase tracking-wider text-[#00AEEF]">
                      {user?.role}
                    </span>
                    <span className="text-[11px] text-slate-500 font-medium">
                      {roleSubtitleLabel}
                    </span>
                  </div>
                </div>

                {/* Company Name */}
                <div className="space-y-1.5">
                  <label className="flex items-center justify-between min-h-[18px] text-xs font-semibold text-slate-700">
                    <span>Company Workspace</span>
                    {isAdmin ? (
                      <span className="text-[11px] text-emerald-600 font-medium">Editable by Admin</span>
                    ) : (
                      <span className="text-[11px] text-slate-400 font-normal">Managed by Admin</span>
                    )}
                  </label>
                  <Input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    disabled={!isAdmin}
                    placeholder="Company Name"
                    className={`h-10 shadow-none text-sm ${
                      !isAdmin
                        ? "border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
                        : "bg-white border-slate-300 text-slate-800 focus-visible:ring-[#00AEEF]/30 focus-visible:border-[#00AEEF]"
                    }`}
                  />
                </div>
              </div>

              {/* Action Footer */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
                <span className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  Account created: {formatDate(user?.created_at)}
                </span>

                <Button
                  type="submit"
                  variant="bitrix"
                  size="sm"
                  disabled={isSavingProfile}
                  className="h-9 gap-2 text-xs font-semibold text-white px-5 shadow-xs"
                >
                  {isSavingProfile ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Saving Profile...
                    </>
                  ) : (
                    "Save Changes"
                  )}
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* TAB 2: SECURITY & PASSWORD CHANGE */}
        {activeTab === "security" && (
          <div className="rounded-xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs space-y-5">
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-base font-bold text-slate-900">Change Password</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ensure your CRM account remains protected by choosing a strong, distinct password.
              </p>
            </div>

            <form onSubmit={handleSavePassword} className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-start">
                {/* Current Password */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Current Password <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Input
                      type={showCurrentPassword ? "text" : "password"}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                      className="h-10 bg-white border-slate-300 shadow-none text-sm text-slate-800 pr-9 focus-visible:ring-[#00AEEF]/30 focus-visible:border-[#00AEEF]"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      tabIndex={-1}
                    >
                      {showCurrentPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* New Password */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    New Password <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Input
                      type={showNewPassword ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Min. 8 characters"
                      className="h-10 bg-white border-slate-300 shadow-none text-sm text-slate-800 pr-9 focus-visible:ring-[#00AEEF]/30 focus-visible:border-[#00AEEF]"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      tabIndex={-1}
                    >
                      {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Confirm New Password */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Confirm New Password <span className="text-red-500">*</span>
                  </label>
                  <Input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-type new password"
                    className="h-10 bg-white border-slate-300 shadow-none text-sm text-slate-800 focus-visible:ring-[#00AEEF]/30 focus-visible:border-[#00AEEF]"
                    required
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
                <p className="text-xs text-slate-500">
                  Must be at least 8 characters. Use letters, numbers, and symbols for best security.
                </p>
                <Button
                  type="submit"
                  variant="bitrix"
                  size="sm"
                  disabled={isSavingPassword}
                  className="h-9 gap-2 text-xs font-semibold text-white px-5 shadow-xs shrink-0"
                >
                  {isSavingPassword ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Updating Password...
                    </>
                  ) : (
                    "Update Password"
                  )}
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* TAB 3: ROLE & PRIVILEGES BREAKDOWN */}
        {activeTab === "permissions" && (
          <div className="rounded-xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Role Privileges: {roleDisplayLabel}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Your assigned account privileges within the &ldquo;{workspaceDisplayName}&rdquo; workspace.
                </p>
              </div>
              <Badge
                variant="outline"
                className={`text-xs px-2.5 py-1 self-start sm:self-auto ${
                  isAdmin ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-sky-50 text-sky-700 border-sky-200"
                }`}
              >
                {isAdmin ? "Full Access Control" : "Standard Operational Access"}
              </Badge>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-xs text-slate-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>CRM Modules &amp; Pipelines</span>
                </div>
                <p className="text-xs text-slate-600 pl-6 leading-relaxed">
                  Full capability to create, view, edit, search, and manage Deals, Contacts, Companies, Tasks, and Activities.
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-xs text-slate-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>Bulk Operations &amp; Currency</span>
                </div>
                <p className="text-xs text-slate-600 pl-6 leading-relaxed">
                  Access to multi-row quick addition grids, Excel/CSV imports, multi-select checkboxes, and bulk operations with safety validation.
                </p>
              </div>

              <div
                className={`rounded-lg border p-4 space-y-1.5 ${
                  isAdmin ? "border-slate-200 bg-slate-50/70" : "border-slate-200/60 bg-slate-50/40 opacity-75"
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-xs text-slate-800">
                  {isAdmin ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Lock className="h-4 w-4 text-slate-400 shrink-0" />
                  )}
                  <span>Company User Management</span>
                </div>
                <p className="text-xs text-slate-600 pl-6 leading-relaxed">
                  {isAdmin
                    ? "Create, edit, activate, deactivate, and assign roles for all employees in your company workspace."
                    : "Restricted to administrators. Non-admin users cannot modify other user accounts."}
                </p>
              </div>

              <div
                className={`rounded-lg border p-4 space-y-1.5 ${
                  isAdmin ? "border-slate-200 bg-slate-50/70" : "border-slate-200/60 bg-slate-50/40 opacity-75"
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-xs text-slate-800">
                  {isAdmin ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Lock className="h-4 w-4 text-slate-400 shrink-0" />
                  )}
                  <span>Dynamic Form Builder</span>
                </div>
                <p className="text-xs text-slate-600 pl-6 leading-relaxed">
                  {isAdmin
                    ? "Add, remove, toggle, and configure custom fields on deal, contact, and company creation forms."
                    : "Creation forms automatically adjust to configurations set by your company administrator."}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
