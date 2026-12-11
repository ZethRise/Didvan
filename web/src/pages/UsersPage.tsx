import { useQuery } from "@tanstack/react-query";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Info,
  PauseCircle,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users as UsersIcon,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { QRCodeSVG } from "qrcode.react";
import { useMemo, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { CopyableField } from "@/components/ui/origin-inputs";
import { Badge, Button, Card, InlineAlert, Input } from "@/components/ui/primitives";
import { AppSelect } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { opsApi, proxyApi, type ShareUriItem, type UserRecord } from "@/lib/api";
import { EASE_OUT, SPRING_RAIL, STAGGER_CONTAINER, STAGGER_ITEM } from "@/lib/motion";
import { copyToClipboard, formatBytes, formatLabel } from "@/lib/utils";

const STATUS_TABS = ["all", "active", "on_hold", "limited", "expired", "disabled"] as const;

function defaultDateInDays(days: number): string {
  const dt = new Date(Date.now() + days * 86_400_000);
  return dt.toISOString().slice(0, 10);
}

export function UsersPage() {
  const { data: users, refetch } = useQuery({
    queryKey: ["users"],
    queryFn: opsApi.listUsers,
  });
  const { data: presets } = useQuery({
    queryKey: ["presets"],
    queryFn: opsApi.listPresets,
  });
  const { data: inbounds } = useQuery({
    queryKey: ["inbounds"],
    queryFn: proxyApi.listInbounds,
  });

  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_TABS)[number]>("all");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [createOpen, setCreateOpen] = useState(false);
  const [editUser, setEditUser] = useState<UserRecord | null>(null);
  const [editEmail, setEditEmail] = useState("");
  const [editStatus, setEditStatus] = useState("active");
  const [editLimitGb, setEditLimitGb] = useState("0");
  const [editExpireDays, setEditExpireDays] = useState("");
  const [editIpLimit, setEditIpLimit] = useState("0");
  const [editResetStrategy, setEditResetStrategy] = useState("none");
  const [editInboundIds, setEditInboundIds] = useState<string[]>([]);
  const [editRotateToken, setEditRotateToken] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [customDnsResolver, setCustomDnsResolver] = useState("");

  const openEditModal = async (u: UserRecord) => {
    setEditUser(u);
    setEditEmail(u.email ?? "");
    setEditStatus(u.status);
    setEditLimitGb(
      u.traffic_limit_bytes > 0
        ? String(Math.round(u.traffic_limit_bytes / (1024 * 1024 * 1024)))
        : "0",
    );
    setEditExpireDays("");
    setEditIpLimit(String(u.ip_limit));
    setEditResetStrategy(u.reset_strategy || "none");
    setEditRotateToken(false);
    try {
      const bound = await opsApi.userBindings(u.id);
      setEditInboundIds(bound);
    } catch {
      setEditInboundIds([]);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editUser) return;
    setEditSaving(true);
    try {
      await opsApi.updateUser(editUser.id, {
        email: editEmail.trim() || null,
        status: editStatus,
        traffic_limit_gb: Math.max(0, Number(editLimitGb) || 0),
        expire_days: editExpireDays.trim() ? Number(editExpireDays) : null,
        ip_limit: Math.max(0, Number(editIpLimit) || 0),
        reset_strategy: editResetStrategy,
        inbound_ids: editInboundIds,
        rotate_token: editRotateToken,
      });
      toast.success(`Updated client '${editUser.username}'`);
      setEditUser(null);
      void refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update client");
    } finally {
      setEditSaving(false);
    }
  };
  const [infoClient, setInfoClient] = useState<UserRecord | null>(null);
  const [infoUris, setInfoUris] = useState<ShareUriItem[]>([]);
  const [copiedSub, setCopiedSub] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [limitGb, setLimitGb] = useState("100");
  const [expireDate, setExpireDate] = useState(() => defaultDateInDays(30));
  const [onHold, setOnHold] = useState(false);
  const [ipLimit, setIpLimit] = useState("2");
  const [resetStrategy, setResetStrategy] = useState("monthly");
  const [chosenInbounds, setChosenInbounds] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (users ?? []).filter((u) => {
      if (statusFilter !== "all" && u.status !== statusFilter) return false;
      if (q && !u.username.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [users, statusFilter, search]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleInboundChoice = (id: string) => {
    setChosenInbounds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openCreateModal = () => {
    setErrorMsg(null);
    setChosenInbounds(new Set((inbounds ?? []).filter((i) => i.is_enabled).map((i) => i.id)));
    setCreateOpen(true);
  };

  const openInfoModal = async (client: UserRecord) => {
    setInfoClient(client);
    setCopiedSub(false);
    try {
      const uris = await proxyApi.subscriptionUris(client.sub_token);
      setInfoUris(uris);
    } catch {
      setInfoUris([]);
    }
  };

  const runBulk = async (action: string) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    try {
      await opsApi.bulkUserAction(ids, action);
      toast.success(`Applied '${action}' to ${ids.length} client(s)`);
      setSelectedIds(new Set());
      void refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bulk action failed");
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    let expireDays: number | null = null;
    if (expireDate) {
      const diffMs = new Date(`${expireDate}T23:59:59Z`).getTime() - Date.now();
      expireDays = Math.max(1, Math.ceil(diffMs / 86_400_000));
    }

    try {
      const created = await opsApi.createUser({
        username,
        email: email.trim() || null,
        traffic_limit_gb: Number(limitGb) || 0,
        expire_days: onHold ? null : expireDays,
        on_hold_days: onHold ? expireDays ?? 30 : null,
        ip_limit: Number(ipLimit) || 0,
        reset_strategy: resetStrategy,
        inbound_ids: Array.from(chosenInbounds),
      });
      setUsername("");
      setEmail("");
      setChosenInbounds(new Set());
      setCreateOpen(false);
      toast.success(`Client '${created.username}' created`);
      void refetch();
      void openInfoModal(created);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create client";
      setErrorMsg(msg);
      toast.error(msg);
    }
  };

  const baseOrigin = window.location.origin;

  const copySubUrl = async (token: string) => {
    const ok = await copyToClipboard(`${baseOrigin}/sub/${token}`);
    if (ok) {
      setCopiedSub(true);
      toast.success("Subscription link copied");
      setTimeout(() => setCopiedSub(false), 1800);
    } else {
      toast.error("Failed to copy link");
    }
  };

  return (
    <motion.div variants={STAGGER_CONTAINER} initial="hidden" animate="show" className="space-y-5">
      <motion.div variants={STAGGER_ITEM} className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#FDFDFD]">Clients</h1>
          <p className="text-xs text-[#6E6E6E]">
            Manage client accounts, traffic quotas, expiry dates, inbound bindings, and subscription links
          </p>
        </div>
        <Button size="sm" onClick={openCreateModal}>
          <Plus className="h-3.5 w-3.5" strokeWidth={2} /> Create a Client
        </Button>
      </motion.div>

      <InlineAlert message={errorMsg} onDismiss={() => setErrorMsg(null)} />

      <motion.div variants={STAGGER_ITEM} className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-lg border border-[#6E6E6E]/30 bg-[#161616] p-1">
          {STATUS_TABS.map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className="relative rounded-md px-3 py-1 text-xs font-medium cursor-pointer border-0 bg-transparent"
              >
                {active && (
                  <motion.div
                    layoutId="clients-status-pill"
                    transition={SPRING_RAIL}
                    className="absolute inset-0 rounded-md bg-[#007BB5]"
                  />
                )}
                <span className={`relative z-10 ${active ? "text-[#FDFDFD]" : "text-[#FDFDFD]/70"}`}>
                  {formatLabel(st)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-3.5 w-3.5 text-[#6E6E6E] absolute start-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search clients..."
            className="ps-9 h-9 text-xs"
          />
        </div>
      </motion.div>

      <AnimatePresence>
        {selectedIds.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: EASE_OUT }}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#242424] border border-[#007BB5] px-4 py-2.5 text-xs"
          >
            <span className="font-mono text-[#FDFDFD]">{selectedIds.size} selected</span>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="primary" onClick={() => runBulk("enable")}>
                <CheckCircle2 className="h-3.5 w-3.5" /> Enable
              </Button>
              <Button size="sm" variant="secondary" onClick={() => runBulk("disable")}>
                <PauseCircle className="h-3.5 w-3.5" /> Disable
              </Button>
              <Button size="sm" variant="secondary" onClick={() => runBulk("reset_traffic")}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset Traffic
              </Button>
              <Button size="sm" variant="danger" onClick={() => runBulk("delete")}>
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div variants={STAGGER_ITEM}>
        <Card className="p-4 overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="text-[#6E6E6E] border-b border-[#6E6E6E]/25">
              <tr>
                <th className="py-2.5 w-12">
                  <Switch
                    size="sm"
                    checked={filtered.length > 0 && selectedIds.size === filtered.length}
                    onCheckedChange={(checked) =>
                      setSelectedIds(checked ? new Set(filtered.map((u) => u.id)) : new Set())
                    }
                    aria-label="Select All Clients"
                  />
                </th>
                <th className="py-2.5 text-start font-medium">Client</th>
                <th className="py-2.5 text-start font-medium">Status</th>
                <th className="py-2.5 text-start font-medium">Quota Usage</th>
                <th className="py-2.5 text-start font-medium">IP / Reset</th>
                <th className="py-2.5 text-start font-medium">Expires</th>
                <th className="py-2.5 text-end font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#6E6E6E]/20">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#6E6E6E]">
                    <div className="flex flex-col items-center gap-2">
                      <UsersIcon className="h-5 w-5 text-[#6E6E6E]" />
                      <span>No clients yet. Click &ldquo;Create a Client&rdquo; to add one.</span>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((u) => {
                  const pct =
                    u.traffic_limit_bytes > 0
                      ? Math.min((u.traffic_used_bytes / u.traffic_limit_bytes) * 100, 100)
                      : 0;
                  const tone =
                    u.status === "active" ? "blue" : u.status === "on_hold" ? "grey" : "orange";
                  return (
                    <tr key={u.id} className="hover:bg-[#161616]/60 transition-[background-color] duration-100">
                      <td className="py-3">
                        <Switch
                          size="sm"
                          checked={selectedIds.has(u.id)}
                          onCheckedChange={() => toggleSelect(u.id)}
                          aria-label={`Select ${u.username}`}
                        />
                      </td>
                      <td className="py-3">
                        <div className="font-medium text-[#FDFDFD]">{u.username}</div>
                        {u.email && <div className="text-[11px] text-[#6E6E6E]">{u.email}</div>}
                      </td>
                      <td className="py-3">
                        <Badge tone={tone}>{formatLabel(u.status)}</Badge>
                      </td>
                      <td className="py-3 min-w-[170px]">
                        <div className="space-y-1">
                          <div className="font-mono text-[11px] text-[#FDFDFD]/90">
                            {formatBytes(u.traffic_used_bytes)} /{" "}
                            {u.traffic_limit_bytes > 0 ? formatBytes(u.traffic_limit_bytes) : "Unlimited"}
                          </div>
                          <div className="h-1.5 w-36 rounded-full bg-[#161616] overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: pct > 85 ? "#F08700" : "#007BB5",
                              }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-3 font-mono text-[#6E6E6E]">
                        {u.ip_limit > 0 ? `${u.ip_limit} IPs` : "∞ IPs"} · {u.reset_strategy}
                      </td>
                      <td className="py-3 font-mono text-[#6E6E6E]">
                        {u.expire_at
                          ? new Date(u.expire_at).toLocaleDateString()
                          : u.on_hold_duration_secs
                            ? `On-Hold (${Math.round(u.on_hold_duration_secs / 86400)}d)`
                            : "Never"}
                      </td>
                      <td className="py-3 text-end">
                        <div className="inline-flex items-center gap-1.5">
                          <Button size="sm" variant="secondary" onClick={() => void openEditModal(u)}>
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </Button>
                          <Button size="sm" variant="primary" onClick={() => void openInfoModal(u)}>
                            <Info className="h-3.5 w-3.5" /> Info
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={async () => {
                              await opsApi.bulkUserAction([u.id], "delete");
                              toast.success(`Client '${u.username}' deleted`);
                              void refetch();
                            }}
                            title="Delete client"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[#F08700]" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </Card>
      </motion.div>

      {createPortal(
        <AnimatePresence>
          {editUser && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
              className="fixed inset-0 z-[100] flex items-center justify-end bg-black/75"
              onClick={() => setEditUser(null)}
            >
              <motion.div
                initial={{ opacity: 0, x: 40 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 40 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
                onClick={(e) => e.stopPropagation()}
                className="flex h-full w-full max-w-md flex-col border-l border-[#6E6E6E]/35 bg-[#242424] p-6 text-[#FDFDFD] shadow-2xl"
              >
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold">Edit Client: {editUser.username}</h2>
                    <p className="font-mono text-xs text-[#6E6E6E]">{editUser.id}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditUser(null)}
                    className="p-1.5 text-[#6E6E6E] hover:text-[#FDFDFD]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <form
                  onSubmit={(e) => void handleSaveEdit(e)}
                  className="flex flex-1 flex-col space-y-4 overflow-y-auto"
                >
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#6E6E6E]">Status</label>
                    <AppSelect
                      value={editStatus}
                      onValueChange={setEditStatus}
                      options={[
                        { value: "active", label: "Active" },
                        { value: "disabled", label: "Disabled" },
                        { value: "on_hold", label: "On Hold" },
                        { value: "limited", label: "Limited" },
                        { value: "expired", label: "Expired" },
                      ]}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#6E6E6E]">Email</label>
                    <Input
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      placeholder="client@example.com"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#6E6E6E]">Traffic Limit (GB)</label>
                      <Input
                        type="number"
                        value={editLimitGb}
                        onChange={(e) => setEditLimitGb(e.target.value)}
                        className="font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#6E6E6E]">Extend Expiry (Days)</label>
                      <Input
                        type="number"
                        value={editExpireDays}
                        onChange={(e) => setEditExpireDays(e.target.value)}
                        placeholder="Keep current"
                        className="font-mono"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#6E6E6E]">IP Limit</label>
                      <Input
                        type="number"
                        value={editIpLimit}
                        onChange={(e) => setEditIpLimit(e.target.value)}
                        className="font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#6E6E6E]">Reset Strategy</label>
                      <AppSelect
                        value={editResetStrategy}
                        onValueChange={setEditResetStrategy}
                        options={[
                          { value: "none", label: "Never" },
                          { value: "daily", label: "Daily" },
                          { value: "weekly", label: "Weekly" },
                          { value: "monthly", label: "Monthly" },
                        ]}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-[#6E6E6E]">Bound Inbounds</label>
                    <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-[#6E6E6E]/25 bg-[#1D1D1D] p-3">
                      {(inbounds ?? []).map((ib) => {
                        const checked = editInboundIds.includes(ib.id);
                        return (
                          <div key={ib.id} className="flex items-center justify-between text-xs">
                            <span className="truncate text-[#FDFDFD]">
                              {ib.remark || ib.tag}{" "}
                              <span className="font-mono text-[#6E6E6E]">:{ib.port}</span>
                            </span>
                            <Switch
                              checked={checked}
                              onCheckedChange={(v) =>
                                setEditInboundIds((prev) =>
                                  v ? [...prev, ib.id] : prev.filter((x) => x !== ib.id),
                                )
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-[#6E6E6E]/25 bg-[#1D1D1D] px-3 py-2.5">
                    <div>
                      <div className="text-xs font-medium text-[#FDFDFD]">Rotate Subscription Token</div>
                      <div className="text-[11px] text-[#6E6E6E]">
                        Invalidates old share links and rotates protocol secrets
                      </div>
                    </div>
                    <Switch checked={editRotateToken} onCheckedChange={setEditRotateToken} />
                  </div>
                  <div className="mt-auto flex items-center justify-end gap-2 border-t border-[#6E6E6E]/25 pt-4">
                    <Button type="button" variant="secondary" onClick={() => setEditUser(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" disabled={editSaving}>
                      {editSaving ? "Saving..." : "Save & Sync"}
                    </Button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      {createPortal(
        <AnimatePresence>
          {createOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4"
              onClick={() => setCreateOpen(false)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 6 }}
                transition={{ duration: 0.18, ease: EASE_OUT }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-lg max-h-[88dvh] overflow-y-auto rounded-xl border border-[#6E6E6E]/35 bg-[#242424] p-6 shadow-2xl text-[#FDFDFD] space-y-4"
              >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold">Create a Client</h2>
                  <p className="text-xs text-[#6E6E6E]">
                    Configure client credentials, data cap, expiry date, and assigned inbounds
                  </p>
                </div>
                <Button size="icon" variant="ghost" onClick={() => setCreateOpen(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>

              {(presets ?? []).length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs text-[#6E6E6E]">Quick Plan Presets</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(presets ?? []).map((p) => (
                      <Button
                        key={p.id}
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setLimitGb(String(p.traffic_limit_gb));
                          setExpireDate(defaultDateInDays(p.expire_days));
                          setIpLimit(String(p.ip_limit));
                          setResetStrategy(p.reset_strategy);
                          toast.info(`Applied preset '${p.name}'`);
                        }}
                      >
                        {p.name}
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={handleCreate} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#FDFDFD]/80">Client ID / Name</label>
                    <Input
                      required
                      autoFocus
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="alice-01"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#FDFDFD]/80">Email / Note (optional)</label>
                    <Input
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="alice@example.com"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#FDFDFD]/80">GB Limit (0 = ∞)</label>
                    <Input
                      type="number"
                      min={0}
                      value={limitGb}
                      onChange={(e) => setLimitGb(e.target.value)}
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#FDFDFD]/80">Expiry Date</label>
                    <Input
                      type="date"
                      value={expireDate}
                      onChange={(e) => setExpireDate(e.target.value)}
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#FDFDFD]/80">IP Limit</label>
                    <Input
                      type="number"
                      min={0}
                      value={ipLimit}
                      onChange={(e) => setIpLimit(e.target.value)}
                      className="font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#FDFDFD]/80">Traffic Reset</label>
                    <AppSelect
                      value={resetStrategy}
                      onValueChange={setResetStrategy}
                      options={[
                        { value: "none", label: "None" },
                        { value: "daily", label: "Daily" },
                        { value: "weekly", label: "Weekly" },
                        { value: "monthly", label: "Monthly" },
                      ]}
                    />
                  </div>
                  <label className="flex items-center gap-2.5 text-xs text-[#FDFDFD]/90 cursor-pointer select-none h-10">
                    <Switch checked={onHold} onCheckedChange={setOnHold} />
                    <span>On Hold (Start On First Use)</span>
                  </label>
                </div>

                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-[#FDFDFD]/80">
                      Choose Inbounds ({chosenInbounds.size} selected)
                    </label>
                    {(inbounds ?? []).length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setChosenInbounds(
                            chosenInbounds.size === (inbounds ?? []).length
                              ? new Set()
                              : new Set((inbounds ?? []).map((i) => i.id)),
                          )
                        }
                        className="text-[11px] text-[#007BB5] hover:underline cursor-pointer border-0 bg-transparent"
                      >
                        {chosenInbounds.size === (inbounds ?? []).length ? "Clear all" : "Select all"}
                      </button>
                    )}
                  </div>
                  {(inbounds ?? []).length === 0 ? (
                    <div className="rounded-lg bg-[#161616] p-3 text-xs text-[#6E6E6E]">
                      No inbounds configured yet. You can create inbounds anytime and they will attach automatically.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto rounded-lg bg-[#161616] p-2.5">
                      {(inbounds ?? []).map((ib) => {
                        const checked = chosenInbounds.has(ib.id);
                        return (
                          <div
                            key={ib.id}
                            onClick={() => toggleInboundChoice(ib.id)}
                            className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs cursor-pointer select-none transition-[background-color] duration-150 ${
                              checked ? "bg-[#007BB5] text-[#FDFDFD]" : "bg-[#242424] text-[#FDFDFD]/80 hover:bg-[#2C2C2C]"
                            }`}
                          >
                            <Switch
                              size="sm"
                              checked={checked}
                              onCheckedChange={() => toggleInboundChoice(ib.id)}
                              onClick={(e) => e.stopPropagation()}
                            />
                            <span className="truncate font-medium">{ib.tag}</span>
                            <span className="ms-auto font-mono text-[10px] opacity-80">
                              {ib.protocol}:{ib.port}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Create Client</Button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>,
        document.body,
      )}

      {createPortal(
        <AnimatePresence>
          {infoClient && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4"
              onClick={() => setInfoClient(null)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 6 }}
                transition={{ duration: 0.18, ease: EASE_OUT }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-lg max-h-[88dvh] overflow-y-auto rounded-xl border border-[#6E6E6E]/35 bg-[#242424] p-6 shadow-2xl text-[#FDFDFD] space-y-4"
              >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-base font-semibold">{infoClient.username}</h2>
                  <Badge tone={infoClient.status === "active" ? "blue" : "orange"}>
                    {formatLabel(infoClient.status)}
                  </Badge>
                </div>
                <Button size="icon" variant="ghost" onClick={() => setInfoClient(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>

              <div className="grid grid-cols-3 gap-2.5 rounded-lg bg-[#161616] p-3 text-xs font-mono">
                <div>
                  <div className="text-[#6E6E6E] text-[11px]">Quota</div>
                  <div className="text-[#FDFDFD] mt-0.5">
                    {infoClient.traffic_limit_bytes > 0
                      ? formatBytes(infoClient.traffic_limit_bytes)
                      : "Unlimited"}
                  </div>
                </div>
                <div>
                  <div className="text-[#6E6E6E] text-[11px]">Expires</div>
                  <div className="text-[#FDFDFD] mt-0.5">
                    {infoClient.expire_at
                      ? new Date(infoClient.expire_at).toLocaleDateString()
                      : "Never"}
                  </div>
                </div>
                <div>
                  <div className="text-[#6E6E6E] text-[11px]">IP Limit</div>
                  <div className="text-[#FDFDFD] mt-0.5">
                    {infoClient.ip_limit > 0 ? `${infoClient.ip_limit} IPs` : "Unlimited"}
                  </div>
                </div>
              </div>

              <div className="flex justify-center rounded-xl bg-[#FDFDFD] p-4">
                <QRCodeSVG
                  value={`${baseOrigin}/sub/${infoClient.sub_token}`}
                  size={172}
                  bgColor="#FDFDFD"
                  fgColor="#1D1D1D"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <Button className="flex-1" onClick={() => void copySubUrl(infoClient.sub_token)}>
                  {copiedSub ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copiedSub ? "Copied Sub Link" : "Copy Subscription Link"}
                </Button>
                <a
                  href={`${baseOrigin}/portal/${infoClient.sub_token}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#6E6E6E] px-3.5 text-xs font-medium text-[#FDFDFD] hover:bg-[#7D7D7D]"
                >
                  Portal <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>

              <CopyableField
                label="Subscription URL"
                value={`${baseOrigin}/sub/${infoClient.sub_token}`}
              />

              {infoUris.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[#6E6E6E]/25">
                  <div className="text-xs font-medium text-[#6E6E6E]">Inbound Share Links</div>
                  {infoUris.some((u) => u.uri.startsWith("dnst://")) && (
                    <div className="space-y-1">
                      <label className="text-[11px] text-[#FDFDFD]/75">
                        Custom DNS Resolver Override (Optional)
                      </label>
                      <Input
                        value={customDnsResolver}
                        onChange={(e) => setCustomDnsResolver(e.target.value)}
                        placeholder="e.g. 8.8.8.8:53 or local ISP DNS IP:53"
                        className="h-8 font-mono text-xs"
                      />
                    </div>
                  )}
                  {infoUris.map((item) => {
                    let finalUri = item.uri;
                    const cleanRes = customDnsResolver.trim();
                    if (cleanRes && finalUri.startsWith("dnst://")) {
                      const [withoutHash, hash] = finalUri.split("#");
                      const [base, query] = withoutHash.split("?");
                      const params = new URLSearchParams(query ?? "");
                      params.set("resolvers", cleanRes);
                      finalUri = `${base}?${params.toString()}${hash ? `#${hash}` : ""}`;
                    }
                    return (
                      <CopyableField
                        key={item.tag}
                        label={`${item.tag} (${formatLabel(item.protocol)})`}
                        value={finalUri}
                      />
                    );
                  })}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>,
        document.body,
      )}
    </motion.div>
  );
}
