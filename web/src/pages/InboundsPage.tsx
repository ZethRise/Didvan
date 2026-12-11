import { useQuery } from "@tanstack/react-query";
import {
  Copy,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { InboundEditorModal } from "@/components/inbounds/InboundEditorModal";
import { Badge, Button, Card, Input } from "@/components/ui/primitives";
import { Switch } from "@/components/ui/switch";
import { proxyApi, type InboundRecord } from "@/lib/api";
import { STAGGER_CONTAINER, STAGGER_ITEM } from "@/lib/motion";
import { formatLabel } from "@/lib/utils";

function parseJsonObj(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(val >= 100 ? 0 : 1)} ${units[idx]}`;
}

export function InboundsPage() {
  const { data: inbounds, refetch } = useQuery({
    queryKey: ["inbounds"],
    queryFn: proxyApi.listInbounds,
  });

  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingInbound, setEditingInbound] = useState<InboundRecord | null>(null);
  const [applyBusy, setApplyBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (inbounds ?? []).filter((ib) => {
      if (!q) return true;
      return (
        ib.tag.toLowerCase().includes(q) ||
        ib.remark.toLowerCase().includes(q) ||
        ib.protocol.toLowerCase().includes(q) ||
        String(ib.port).includes(q)
      );
    });
  }, [inbounds, search]);

  const enabledCount = (inbounds ?? []).filter((i) => i.is_enabled).length;

  const handleApplyAndReload = async () => {
    setApplyBusy(true);
    try {
      const synth = await proxyApi.synthesizeConfig();
      await proxyApi.reloadConfig(synth.config_toml, "Apply inbounds from panel");
      toast.success("Zurvan Core hot-reloaded with active inbounds");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to apply config");
    } finally {
      setApplyBusy(false);
    }
  };

  const handleToggleEnable = async (ib: InboundRecord) => {
    try {
      await proxyApi.updateInbound(ib.id, {
        tag: ib.tag,
        remark: ib.remark,
        protocol: ib.protocol,
        listen: ib.listen,
        port: ib.port,
        share_address_strategy: ib.share_address_strategy,
        share_host_override: ib.share_host_override,
        sub_sort_order: ib.sub_sort_order,
        traffic_limit_bytes: ib.traffic_limit_bytes,
        traffic_reset_strategy: ib.traffic_reset_strategy,
        expire_at: ib.expire_at,
        settings_json: ib.settings_json,
        tls_json: ib.tls_json,
        transport_json: ib.transport_json,
        sniff_enabled: ib.sniff_enabled,
        sniff_override_destination: ib.sniff_override_destination,
        sniff_protocols_json: ib.sniff_protocols_json,
        sockopt_json: ib.sockopt_json,
        finalmask_json: ib.finalmask_json,
        fallbacks_json: ib.fallbacks_json,
        allow_all_users: ib.allow_all_users,
        is_enabled: !ib.is_enabled,
      });
      toast.success(`${ib.remark || ib.tag} ${ib.is_enabled ? "disabled" : "enabled"}`);
      void refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Toggle failed");
    }
  };

  const handleClone = async (ib: InboundRecord) => {
    const newPort = Math.floor(Math.random() * 40000 + 10000);
    try {
      await proxyApi.createInbound({
        tag: `${ib.tag}-Copy`,
        remark: `${ib.remark || ib.tag} Copy`,
        protocol: ib.protocol,
        listen: ib.listen,
        port: newPort,
        share_address_strategy: ib.share_address_strategy,
        share_host_override: ib.share_host_override,
        sub_sort_order: ib.sub_sort_order + 1,
        traffic_limit_bytes: ib.traffic_limit_bytes,
        traffic_reset_strategy: ib.traffic_reset_strategy,
        expire_at: ib.expire_at,
        settings_json: ib.settings_json,
        tls_json: ib.tls_json,
        transport_json: ib.transport_json,
        sniff_enabled: ib.sniff_enabled,
        sniff_override_destination: ib.sniff_override_destination,
        sniff_protocols_json: ib.sniff_protocols_json,
        sockopt_json: ib.sockopt_json,
        finalmask_json: ib.finalmask_json,
        fallbacks_json: ib.fallbacks_json,
        allow_all_users: ib.allow_all_users,
        is_enabled: false,
      });
      toast.success(`Cloned '${ib.remark || ib.tag}' on port ${newPort}`);
      void refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Clone failed");
    }
  };

  const handleDelete = async (ib: InboundRecord) => {
    try {
      await proxyApi.deleteInbound(ib.id);
      toast.success(`Deleted '${ib.remark || ib.tag}'`);
      void refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  };

  return (
    <motion.div
      variants={STAGGER_CONTAINER}
      initial="hidden"
      animate="show"
      className="space-y-6"
    >
      <motion.div
        variants={STAGGER_ITEM}
        className="flex flex-wrap items-center justify-between gap-4"
      >
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#FDFDFD]">Inbounds</h1>
          <p className="text-xs text-[#6E6E6E]">
            {enabledCount} active of {(inbounds ?? []).length} configured Zurvan Build 82 listeners
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-60">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E6E]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter remark, protocol, port..."
              className="pl-8"
            />
          </div>
          <Button
            variant="secondary"
            onClick={() => void handleApplyAndReload()}
            disabled={applyBusy}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${applyBusy ? "animate-spin" : ""}`} />
            Apply & Reload
          </Button>
          <Button
            onClick={() => {
              setEditingInbound(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add Inbound
          </Button>
        </div>
      </motion.div>

      <motion.div variants={STAGGER_ITEM}>
        <Card className="overflow-hidden p-0">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <Network className="h-8 w-8 text-[#6E6E6E]" />
              <p className="text-sm font-medium text-[#FDFDFD]">No Inbounds Configured</p>
              <p className="text-xs text-[#6E6E6E]">
                Create your first Zurvan Build 82 inbound with TLS, REALITY, or VLESS Encryption.
              </p>
              <Button
                onClick={() => {
                  setEditingInbound(null);
                  setModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Add Inbound
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#6E6E6E]/25 bg-[#1D1D1D] text-[11px] font-semibold tracking-wider text-[#6E6E6E] uppercase">
                    <th className="px-4 py-3">Enabled</th>
                    <th className="px-4 py-3">Remark</th>
                    <th className="px-4 py-3">Port</th>
                    <th className="px-4 py-3">Protocol & Stack</th>
                    <th className="px-4 py-3">Traffic</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#6E6E6E]/15">
                  {filtered.map((ib) => {
                    const tls = parseJsonObj(ib.tls_json);
                    const tr = parseJsonObj(ib.transport_json);
                    const settings = parseJsonObj(ib.settings_json);
                    const sec =
                      typeof tls.security === "string" && tls.security !== "none"
                        ? tls.security
                        : tls.enabled
                          ? "tls"
                          : "none";
                    const net = typeof tr.type === "string" ? tr.type : "tcp";
                    const hasVlessEnc =
                      typeof settings.encryption === "string" &&
                      settings.encryption !== "none" &&
                      settings.encryption.length > 0;

                    return (
                      <tr
                        key={ib.id}
                        className="transition-colors duration-150 hover:bg-[#1D1D1D]/70"
                      >
                        <td className="px-4 py-3">
                          <Switch
                            checked={ib.is_enabled}
                            onCheckedChange={() => void handleToggleEnable(ib)}
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#FDFDFD]">{ib.remark || ib.tag}</div>
                          <div className="font-mono text-[11px] text-[#6E6E6E]">
                            {ib.listen}:{ib.port}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono font-medium text-[#FDFDFD]">
                          {ib.port}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone="blue">{formatLabel(ib.protocol)}</Badge>
                            <Badge tone="grey">{formatLabel(net)}</Badge>
                            {sec !== "none" && (
                              <Badge tone={sec === "reality" ? "blue" : "grey"}>
                                {formatLabel(sec)}
                              </Badge>
                            )}
                            {hasVlessEnc && <Badge tone="blue">Encrypted</Badge>}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#FDFDFD]/80">
                          {formatBytes(ib.traffic_used_bytes)} /{" "}
                          {ib.traffic_limit_bytes > 0 ? formatBytes(ib.traffic_limit_bytes) : "∞"}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              title="Edit Inbound"
                              onClick={() => {
                                setEditingInbound(ib);
                                setModalOpen(true);
                              }}
                              className="rounded-md bg-transparent p-1.5 text-[#6E6E6E] transition-colors hover:text-[#FDFDFD]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Clone Inbound"
                              onClick={() => void handleClone(ib)}
                              className="rounded-md bg-transparent p-1.5 text-[#6E6E6E] transition-colors hover:text-[#FDFDFD]"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Delete Inbound"
                              onClick={() => void handleDelete(ib)}
                              className="rounded-md bg-transparent p-1.5 text-[#F08700] transition-colors hover:text-[#FDFDFD]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </motion.div>

      <InboundEditorModal
        open={modalOpen}
        editing={editingInbound}
        onClose={() => setModalOpen(false)}
        onSaved={() => void refetch()}
      />
    </motion.div>
  );
}
