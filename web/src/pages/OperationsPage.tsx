import { useQuery } from "@tanstack/react-query";
import { Bell, Flame, Layers, Send, ShieldBan, Trash2, Users, Waypoints } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, InlineAlert, Input } from "@/components/ui/primitives";
import { AppSelect } from "@/components/ui/select";
import { api, opsApi, type RouteTraceResponse } from "@/lib/api";
import { EASE_OUT, SPRING_RAIL, STAGGER_CONTAINER, STAGGER_ITEM } from "@/lib/motion";
import { formatLabel } from "@/lib/utils";

type OpsTab = "presets" | "resellers" | "notifications" | "firewall";

export function OperationsPage() {
  const [tab, setTab] = useState<OpsTab>("presets");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: presets, refetch: refetchPresets } = useQuery({
    queryKey: ["presets"],
    queryFn: opsApi.listPresets,
  });
  const { data: channels, refetch: refetchChannels } = useQuery({
    queryKey: ["notifications"],
    queryFn: opsApi.listNotifications,
  });
  const { data: bans, refetch: refetchBans } = useQuery({
    queryKey: ["firewall-bans"],
    queryFn: opsApi.listBans,
  });
  const { data: nftPreview, refetch: refetchNft } = useQuery({
    queryKey: ["nft-preview"],
    queryFn: opsApi.nftablesPreview,
  });
  const { data: admins } = useQuery({
    queryKey: ["admins"],
    queryFn: api.listAdmins,
  });
  const { data: resellerQuotas, refetch: refetchQuotas } = useQuery({
    queryKey: ["reseller-quotas"],
    queryFn: opsApi.listResellerQuotas,
  });
  const [selectedResellerId, setSelectedResellerId] = useState("");
  const [quotaMaxUsers, setQuotaMaxUsers] = useState("100");
  const [quotaMaxTrafficGb, setQuotaMaxTrafficGb] = useState("1000");
  const [quotaCredit, setQuotaCredit] = useState("0");

  const [presetName, setPresetName] = useState("Pro 100GB / 30d");
  const [presetGb, setPresetGb] = useState("100");
  const [presetDays, setPresetDays] = useState("30");

  const [chName, setChName] = useState("Ops Webhook");
  const [chType, setChType] = useState("discord");
  const [chTarget, setChTarget] = useState("");
  const [chSecondary, setChSecondary] = useState("");

  const [banIp, setBanIp] = useState("");
  const [banReason, setBanReason] = useState("Active TLS probe / brute force");
  const [traceDomain, setTraceDomain] = useState("api.openai.com");
  const [traceIp, setTraceIp] = useState("");
  const [traceOut, setTraceOut] = useState<RouteTraceResponse | null>(null);

  const handleCreatePreset = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await opsApi.createPreset({
        name: presetName,
        traffic_limit_gb: Number(presetGb) || 50,
        expire_days: Number(presetDays) || 30,
        ip_limit: 2,
        reset_strategy: "monthly",
      });
      toast.success("Plan preset created");
      void refetchPresets();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create preset");
    }
  };

  const handleCreateChannel = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    let cfg: Record<string, string>;
    if (chType === "discord" || chType === "slack") {
      cfg = { webhook_url: chTarget.trim() };
    } else if (chType === "telegram") {
      cfg = { bot_token: chTarget.trim(), chat_id: chSecondary.trim() };
    } else if (chType === "smtp") {
      cfg = { relay_url: chTarget.trim(), to: chSecondary.trim() || "admin@localhost" };
    } else {
      cfg = { url: chTarget.trim() };
    }
    try {
      await opsApi.createNotification({
        name: chName,
        channel_type: chType,
        config_json: JSON.stringify(cfg),
        events_json: '["*"]',
      });
      setChTarget("");
      setChSecondary("");
      toast.success("Notification channel encrypted and saved");
      void refetchChannels();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save channel");
    }
  };

  const handleCreateBan = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await opsApi.createBan({ ip_address: banIp, reason: banReason, ttl_minutes: 1440 });
      setBanIp("");
      toast.success("IP added to blocklist");
      void refetchBans();
      void refetchNft();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to ban IP");
    }
  };

  const handleTrace = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await opsApi.traceRoute({
        domain: traceDomain || null,
        ip: traceIp || null,
        protocol: null,
      });
      setTraceOut(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Route trace failed");
    }
  };

  return (
    <motion.div variants={STAGGER_CONTAINER} initial="hidden" animate="show" className="space-y-5">
      <motion.div variants={STAGGER_ITEM}>
        <h1 className="text-xl font-semibold tracking-tight text-[#FDFDFD]">
          Operations, Alerts &amp; Firewall Guard
        </h1>
        <p className="text-xs text-[#6E6E6E]">
          Reseller plan presets, Discord &amp; Webhook alerts, nftables port sync, and Route Simulator
        </p>
      </motion.div>

      <motion.div variants={STAGGER_ITEM} className="inline-flex rounded-lg border border-[#6E6E6E]/30 bg-[#161616] p-1">
        {(
          [
            { key: "presets", label: "Plan Presets", icon: Layers },
            { key: "resellers", label: "Reseller Quotas", icon: Users },
            { key: "notifications", label: "Notifications", icon: Bell },
            { key: "firewall", label: "Firewall & Route Trace", icon: Flame },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className="relative flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer"
            >
              {active && (
                <motion.div
                  layoutId="ops-tab-pill"
                  transition={SPRING_RAIL}
                  className="absolute inset-0 rounded-md bg-[#007BB5]"
                />
              )}
              <Icon
                className={`relative z-10 h-3.5 w-3.5 ${active ? "text-[#FDFDFD]" : "text-[#6E6E6E]"}`}
                strokeWidth={1.75}
              />
              <span className={`relative z-10 ${active ? "text-[#FDFDFD]" : "text-[#FDFDFD]/70"}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </motion.div>

      <InlineAlert message={errorMsg} onDismiss={() => setErrorMsg(null)} />

      <AnimatePresence mode="wait">
        {tab === "presets" && (
          <motion.div
            key="presets"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-4"
          >
            <Card className="lg:col-span-5 p-5 space-y-3">
              <div className="text-sm font-medium">Create Plan Preset</div>
              <form onSubmit={handleCreatePreset} className="space-y-3">
                <Input required value={presetName} onChange={(e) => setPresetName(e.target.value)} />
                <div className="grid grid-cols-2 gap-2">
                  <Input value={presetGb} onChange={(e) => setPresetGb(e.target.value)} placeholder="GB" className="font-mono" />
                  <Input value={presetDays} onChange={(e) => setPresetDays(e.target.value)} placeholder="Days" className="font-mono" />
                </div>
                <Button type="submit" size="sm">
                  Save Preset
                </Button>
              </form>
            </Card>
            <Card className="lg:col-span-7 p-5 space-y-2.5">
              <div className="text-sm font-medium">Reusable Plan Presets</div>
              {(presets ?? []).map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg border border-[#6E6E6E]/25 bg-[#161616] px-4 py-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-[#FDFDFD]">{p.name}</div>
                    <div className="font-mono text-[#6E6E6E]">
                      {p.traffic_limit_gb} GB · {p.expire_days} days · {p.ip_limit} IPs · {p.reset_strategy}
                    </div>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={async () => {
                      await opsApi.deletePreset(p.id);
                      void refetchPresets();
                    }}
                  >
                    <Trash2 className="h-4 w-4 text-[#F08700]" />
                  </Button>
                </div>
              ))}
            </Card>
          </motion.div>
        )}

        {tab === "resellers" && (
          <motion.div
            key="resellers"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-4"
          >
            <Card className="lg:col-span-5 p-5 space-y-3">
              <div className="text-sm font-medium">Assign Reseller Quota</div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setErrorMsg(null);
                  const resellers = (admins ?? []).filter((a) => a.role === "reseller");
                  const targetId = selectedResellerId || resellers[0]?.id;
                  if (!targetId) {
                    setErrorMsg("Create a Reseller admin account in Security first");
                    return;
                  }
                  try {
                    await opsApi.upsertResellerQuota({
                      admin_id: targetId,
                      max_users: Number(quotaMaxUsers) || 0,
                      max_traffic_gb: Number(quotaMaxTrafficGb) || 0,
                      credit_balance: Number(quotaCredit) || 0,
                    });
                    toast.success("Reseller quota updated");
                    void refetchQuotas();
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : "Failed to save quota");
                  }
                }}
                className="space-y-3"
              >
                <AppSelect
                  value={
                    selectedResellerId ||
                    (admins ?? []).find((a) => a.role === "reseller")?.id ||
                    ""
                  }
                  onValueChange={setSelectedResellerId}
                  placeholder="Select Reseller Account"
                  options={(admins ?? [])
                    .filter((a) => a.role === "reseller")
                    .map((a) => ({ value: a.id, label: a.username }))}
                />
                <div className="grid grid-cols-3 gap-2">
                  <Input
                    value={quotaMaxUsers}
                    onChange={(e) => setQuotaMaxUsers(e.target.value)}
                    placeholder="Max Users"
                    className="font-mono text-xs"
                  />
                  <Input
                    value={quotaMaxTrafficGb}
                    onChange={(e) => setQuotaMaxTrafficGb(e.target.value)}
                    placeholder="Max GB"
                    className="font-mono text-xs"
                  />
                  <Input
                    value={quotaCredit}
                    onChange={(e) => setQuotaCredit(e.target.value)}
                    placeholder="Credit"
                    className="font-mono text-xs"
                  />
                </div>
                <Button type="submit" size="sm">
                  Save Reseller Quota
                </Button>
              </form>
            </Card>
            <Card className="lg:col-span-7 p-5 space-y-2.5">
              <div className="text-sm font-medium">Active Reseller Quotas</div>
              {(resellerQuotas ?? []).length === 0 ? (
                <div className="text-xs text-[#6E6E6E]">
                  No reseller quotas configured yet.
                </div>
              ) : (
                (resellerQuotas ?? []).map((q) => {
                  const adm = (admins ?? []).find((a) => a.id === q.admin_id);
                  return (
                    <div
                      key={q.admin_id}
                      className="flex items-center justify-between rounded-lg border border-[#6E6E6E]/25 bg-[#161616] px-4 py-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-[#FDFDFD]">
                          {adm?.username ?? q.admin_id}
                        </div>
                        <div className="font-mono text-[#6E6E6E]">
                          Max {q.max_users} Users · {q.max_traffic_gb} GB Cap · Credit{" "}
                          {q.credit_balance}
                        </div>
                      </div>
                      <Badge tone="blue">Reseller</Badge>
                    </div>
                  );
                })
              )}
            </Card>
          </motion.div>
        )}

        {tab === "notifications" && (
          <motion.div
            key="notifications"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-4"
          >
            <Card className="lg:col-span-5 p-5 space-y-3">
              <div className="text-sm font-medium">Add Notification Channel</div>
              <form onSubmit={handleCreateChannel} className="space-y-3">
                <Input required value={chName} onChange={(e) => setChName(e.target.value)} />
                <AppSelect
                  value={chType}
                  onValueChange={(v) => {
                    setChType(v);
                    setChTarget("");
                    setChSecondary("");
                  }}
                  options={[
                    { value: "discord", label: "Discord Webhook" },
                    { value: "telegram", label: "Telegram Bot" },
                    { value: "slack", label: "Slack Webhook" },
                    { value: "smtp", label: "Email Relay" },
                    { value: "webhook", label: "Generic JSON Webhook" },
                  ]}
                />
                <Input
                  required
                  value={chTarget}
                  onChange={(e) => setChTarget(e.target.value)}
                  placeholder={
                    chType === "telegram"
                      ? "Telegram Bot Token (123456:ABC...)"
                      : chType === "smtp"
                        ? "Email Relay HTTP Endpoint URL"
                        : "Webhook URL"
                  }
                  className="font-mono text-xs"
                />
                {(chType === "telegram" || chType === "smtp") && (
                  <Input
                    required
                    value={chSecondary}
                    onChange={(e) => setChSecondary(e.target.value)}
                    placeholder={
                      chType === "telegram" ? "Chat ID (e.g. -1001234567890)" : "Recipient Email"
                    }
                    className="font-mono text-xs"
                  />
                )}
                <Button type="submit" size="sm">
                  Save Channel
                </Button>
              </form>
            </Card>

            <Card className="lg:col-span-7 p-5 space-y-2.5">
              <div className="text-sm font-medium">Configured Alert Channels</div>
              {(channels ?? []).map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-lg border border-[#6E6E6E]/25 bg-[#161616] px-4 py-3 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#FDFDFD]">{c.name}</span>
                    <Badge tone="blue">{formatLabel(c.channel_type)}</Badge>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        try {
                          await opsApi.testNotification(c.id);
                          toast.success("Test alert dispatched");
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : "Dispatch failed");
                        }
                      }}
                    >
                      <Send className="h-3 w-3" /> Test
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={async () => {
                        await opsApi.deleteNotification(c.id);
                        void refetchChannels();
                      }}
                    >
                      <Trash2 className="h-4 w-4 text-[#F08700]" />
                    </Button>
                  </div>
                </div>
              ))}
            </Card>
          </motion.div>
        )}

        {tab === "firewall" && (
          <motion.div
            key="firewall"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-4"
          >
            <Card className="lg:col-span-5 p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-medium">
                <ShieldBan className="h-4 w-4 text-[#F08700]" strokeWidth={1.75} />
                IP Auto-Ban Blocklist
              </div>
              <form onSubmit={handleCreateBan} className="space-y-2.5">
                <Input required value={banIp} onChange={(e) => setBanIp(e.target.value)} placeholder="203.0.113.42" className="font-mono" />
                <Input value={banReason} onChange={(e) => setBanReason(e.target.value)} />
                <Button type="submit" size="sm" variant="danger">
                  Ban IP (24h)
                </Button>
              </form>
              <div className="space-y-2 pt-2 border-t border-[#6E6E6E]/25">
                {(bans ?? []).map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-lg border border-[#F08700]/35 bg-[#161616] px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-mono text-[#FDFDFD]">{b.ip_address}</div>
                      <div className="text-[11px] text-[#6E6E6E]">{b.reason}</div>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={async () => {
                        await opsApi.deleteBan(b.id);
                        void refetchBans();
                        void refetchNft();
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#F08700]" />
                    </Button>
                  </div>
                ))}
              </div>
            </Card>

            <div className="lg:col-span-7 space-y-4">
              <Card className="p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Waypoints className="h-4 w-4 text-[#007BB5]" strokeWidth={1.75} />
                  Route Simulator
                </div>
                <form onSubmit={handleTrace} className="flex flex-wrap gap-2">
                  <Input
                    value={traceDomain}
                    onChange={(e) => setTraceDomain(e.target.value)}
                    placeholder="Domain (e.g. api.openai.com)"
                    className="font-mono text-xs flex-1 min-w-[180px]"
                  />
                  <Input
                    value={traceIp}
                    onChange={(e) => setTraceIp(e.target.value)}
                    placeholder="IP (optional)"
                    className="font-mono text-xs w-40"
                  />
                  <Button type="submit" size="sm">
                    Trace Route
                  </Button>
                </form>
                {traceOut && (
                  <div className="rounded-lg border border-[#007BB5]/45 bg-[#161616] p-3 text-xs space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[#6E6E6E]">Selected outbound:</span>
                      <Badge tone="blue" className="font-mono">
                        {traceOut.outbound_tag}
                      </Badge>
                    </div>
                    <div className="text-[#FDFDFD]/85">{traceOut.reason}</div>
                  </div>
                )}
              </Card>

              <Card className="p-5 space-y-2.5">
                <div className="flex items-center justify-between text-sm font-medium">
                  <span>Generated `nftables` Policy Preview</span>
                  <Badge tone="grey" className="font-mono">
                    {nftPreview?.port_count ?? 0} inbound ports
                  </Badge>
                </div>
                <pre className="rounded-lg border border-[#6E6E6E]/30 bg-[#161616] p-3 text-xs font-mono text-[#FDFDFD]/90 overflow-x-auto max-h-52">
                  {nftPreview?.script ?? "Loading nftables preview..."}
                </pre>
              </Card>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
