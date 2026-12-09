import { useAutoAnimate } from "@formkit/auto-animate/react";
import { useQuery } from "@tanstack/react-query";
import { ShieldAlert, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { motion } from "motion/react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Drawer } from "vaul";
import { CopyableField, PasswordStrengthInput } from "@/components/ui/origin-inputs";
import { Badge, Button, Card, InlineAlert, Input } from "@/components/ui/primitives";
import { AppSelect } from "@/components/ui/select";
import { api, type AdminRole, type AdminView, type TotpEnrollResponse } from "@/lib/api";
import { STAGGER_CONTAINER, STAGGER_ITEM } from "@/lib/motion";

export function SecurityPage({
  currentAdmin,
  onAdminUpdated,
}: {
  currentAdmin: AdminView;
  onAdminUpdated: () => void;
}) {
  const { data: admins, refetch: refetchAdmins } = useQuery({
    queryKey: ["admins"],
    queryFn: api.listAdmins,
  });
  const { data: auditLogs, refetch: refetchAudit } = useQuery({
    queryKey: ["audit-logs"],
    queryFn: () => api.auditLogs(40),
  });

  const [newUser, setNewUser] = useState("");
  const [newPass, setNewPass] = useState("");
  const [newRole, setNewRole] = useState<AdminRole>("admin");
  const [formError, setFormError] = useState<string | null>(null);

  const [totpDrawerOpen, setTotpDrawerOpen] = useState(false);
  const [totpEnrollment, setTotpEnrollment] = useState<TotpEnrollResponse | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [adminRowsRef] = useAutoAnimate();

  const handleCreateAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      await api.createAdmin(newUser, newPass, newRole);
      setNewUser("");
      setNewPass("");
      toast.success("Admin account created");
      void refetchAdmins();
      void refetchAudit();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create admin";
      setFormError(msg);
      toast.error(msg);
    }
  };

  const handleDeleteAdmin = async (id: string) => {
    try {
      await api.deleteAdmin(id);
      toast.success("Admin account removed");
      void refetchAdmins();
      void refetchAudit();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const startTotpEnroll = async () => {
    try {
      const res = await api.enrollTotp();
      setTotpEnrollment(res);
      setTotpDrawerOpen(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "2FA enrollment failed");
    }
  };

  const confirmTotp = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.verifyTotp(verifyCode);
      toast.success("Two-factor authentication enabled");
      setTotpDrawerOpen(false);
      setVerifyCode("");
      onAdminUpdated();
      void refetchAudit();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid TOTP code");
    }
  };

  const disableTotp = async () => {
    try {
      await api.disableTotp();
      toast.warning("Two-factor authentication disabled");
      onAdminUpdated();
      void refetchAudit();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to disable 2FA");
    }
  };

  return (
    <motion.div
      variants={STAGGER_CONTAINER}
      initial="hidden"
      animate="show"
      className="space-y-5"
    >
      <motion.div variants={STAGGER_ITEM}>
        <h1 className="text-xl font-semibold tracking-tight text-[#FDFDFD]">
          Security, RBAC &amp; Audit Trail
        </h1>
        <p className="text-xs text-[#6E6E6E]">
          Argon2id passwords, AES-256-GCM encrypted TOTP secrets, and immutable operator audit logs
        </p>
      </motion.div>

      <InlineAlert message={formError} onDismiss={() => setFormError(null)} />

      <motion.div variants={STAGGER_ITEM} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-5 p-5 space-y-3 hover-lift">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium">
              {currentAdmin.totp_enabled ? (
                <ShieldCheck className="h-4 w-4 text-[#007BB5]" strokeWidth={1.75} />
              ) : (
                <ShieldAlert className="h-4 w-4 text-[#F08700]" strokeWidth={1.75} />
              )}
              Two-Factor Authentication
            </div>
            <Badge tone={currentAdmin.totp_enabled ? "blue" : "orange"}>
              {currentAdmin.totp_enabled ? "Enabled" : "Disabled"}
            </Badge>
          </div>
          <p className="text-xs text-[#6E6E6E] leading-relaxed">
            Require RFC 6238 authenticator codes on sign-in with 8 encrypted single-use recovery
            codes.
          </p>
          <div className="pt-1">
            {currentAdmin.totp_enabled ? (
              <Button size="sm" variant="danger" onClick={disableTotp}>
                Disable 2FA
              </Button>
            ) : (
              <Button size="sm" onClick={startTotpEnroll}>
                Enroll TOTP 2FA
              </Button>
            )}
          </div>
        </Card>

        {currentAdmin.role === "super_admin" && (
          <Card className="lg:col-span-7 p-5 space-y-3 hover-lift">
            <div className="flex items-center gap-2 text-sm font-medium">
              <UserPlus className="h-4 w-4 text-[#007BB5]" strokeWidth={1.75} />
              Create Operator Account
            </div>
            <form onSubmit={handleCreateAdmin} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <Input
                  required
                  value={newUser}
                  onChange={(e) => setNewUser(e.target.value)}
                  placeholder="Username"
                />
                <AppSelect
                  value={newRole}
                  onValueChange={(v) => setNewRole(v as AdminRole)}
                  options={[
                    { value: "read_only", label: "Read Only" },
                    { value: "reseller", label: "Reseller" },
                    { value: "admin", label: "Admin" },
                    { value: "super_admin", label: "Super Admin" },
                  ]}
                />
              </div>
              <PasswordStrengthInput
                value={newPass}
                onChange={setNewPass}
                placeholder="Password (min 8 characters)"
                showStrength
              />
              <Button size="sm" type="submit">
                Create Account
              </Button>
            </form>
          </Card>
        )}
      </motion.div>

      <motion.div variants={STAGGER_ITEM}>
        <Card className="p-5 space-y-3">
          <div className="text-sm font-medium">Operator Accounts</div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="text-[#6E6E6E] border-b border-[#6E6E6E]/25">
                <tr>
                  <th className="py-2 text-start font-medium">Username</th>
                  <th className="py-2 text-start font-medium">Role</th>
                  <th className="py-2 text-start font-medium">2FA</th>
                  <th className="py-2 text-start font-medium">Last login</th>
                  <th className="py-2 text-end font-medium">Actions</th>
                </tr>
              </thead>
              <tbody ref={adminRowsRef} className="divide-y divide-[#6E6E6E]/20">
                {(admins ?? []).map((adm) => (
                  <tr key={adm.id}>
                    <td className="py-2.5 font-medium text-[#FDFDFD]">{adm.username}</td>
                    <td className="py-2.5 font-mono text-[#6E6E6E]">{adm.role}</td>
                    <td className="py-2.5">
                      <Badge tone={adm.totp_enabled ? "blue" : "grey"}>
                        {adm.totp_enabled ? "TOTP" : "Off"}
                      </Badge>
                    </td>
                    <td className="py-2.5 font-mono text-[#6E6E6E]">
                      {adm.last_login_at ? new Date(adm.last_login_at).toLocaleString() : "Never"}
                    </td>
                    <td className="py-2.5 text-end">
                      {currentAdmin.role === "super_admin" && adm.id !== currentAdmin.id && (
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => handleDeleteAdmin(adm.id)}
                          title="Delete admin"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-[#F08700]" strokeWidth={1.75} />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </motion.div>

      <motion.div variants={STAGGER_ITEM}>
        <Card className="p-5 space-y-3">
          <div className="text-sm font-medium">Recent Audit Logs</div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[#6E6E6E] border-b border-[#6E6E6E]/25">
                <tr>
                  <th className="py-2 text-start font-medium">Timestamp</th>
                  <th className="py-2 text-start font-medium">Actor</th>
                  <th className="py-2 text-start font-medium">Action</th>
                  <th className="py-2 text-start font-medium">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#6E6E6E]/20 font-mono">
                {(auditLogs ?? []).map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-2 text-[#6E6E6E]">
                      {new Date(entry.created_at).toLocaleString()}
                    </td>
                    <td className="py-2 text-[#FDFDFD]">{entry.admin_username ?? "system"}</td>
                    <td className="py-2 text-[#007BB5]">{entry.action}</td>
                    <td className="py-2 text-[#6E6E6E]">{entry.ip_address}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </motion.div>

      <Drawer.Root open={totpDrawerOpen} onOpenChange={setTotpDrawerOpen} direction="right">
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 bg-[#161616]/80 backdrop-blur-sm z-40" />
          <Drawer.Content className="fixed top-0 bottom-0 end-0 w-full max-w-md bg-[#242424] border-s border-[#6E6E6E]/35 p-6 z-50 flex flex-col gap-4 overflow-y-auto text-[#FDFDFD]">
            <Drawer.Title className="text-base font-semibold">Enroll TOTP 2FA</Drawer.Title>
            {totpEnrollment && (
              <>
                <CopyableField label="Base32 secret" value={totpEnrollment.secret_base32} />
                <CopyableField label="otpauth URI" value={totpEnrollment.otpauth_uri} />
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-[#FDFDFD]/75">Recovery codes</div>
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#6E6E6E]/35 bg-[#161616] p-3 font-mono text-xs text-[#FDFDFD]">
                    {totpEnrollment.recovery_codes.map((code) => (
                      <div key={code}>{code}</div>
                    ))}
                  </div>
                </div>
                <form onSubmit={confirmTotp} className="space-y-3 pt-2">
                  <Input
                    required
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value)}
                    placeholder="Enter 6-digit code to activate"
                    className="font-mono tracking-widest"
                  />
                  <Button type="submit" className="w-full">
                    Verify And Enable 2FA
                  </Button>
                </form>
              </>
            )}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </motion.div>
  );
}
