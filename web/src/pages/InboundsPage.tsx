import { useQuery } from "@tanstack/react-query";
import {
  Copy,
  Dices,
  KeyRound,
  Network,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Badge, Button, Card, InlineAlert, Input } from "@/components/ui/primitives";
import { AppSelect } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { api, proxyApi, type InboundRecord } from "@/lib/api";
import { EASE_OUT, SPRING_RAIL, STAGGER_CONTAINER, STAGGER_ITEM } from "@/lib/motion";
import { formatLabel } from "@/lib/utils";

const ALL_PROTOCOLS = [
  { id: "vless", label: "VLESS" },
  { id: "hysteria2", label: "Hysteria 2" },
  { id: "tuic_v5", label: "TUIC v5" },
  { id: "xhttp", label: "XHTTP" },
  { id: "anytls", label: "AnyTLS" },
  { id: "trojan", label: "Trojan" },
  { id: "shadowsocks_2022", label: "Shadowsocks 2022" },
  { id: "vmess", label: "VMess AEAD" },
  { id: "wireguard", label: "WireGuard" },
  { id: "amneziawg", label: "AmneziaWG" },
  { id: "shadowtls_v3", label: "ShadowTLS v3" },
  { id: "ssh", label: "SSH" },
  { id: "mixed", label: "Mixed" },
];

type SecurityMode = "none" | "tls" | "reality";

function parseJsonObj(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function InboundsPage() {
  const { data: inbounds, refetch } = useQuery({
    queryKey: ["inbounds"],
    queryFn: proxyApi.listInbounds,
  });

  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [keygenBusy, setKeygenBusy] = useState(false);

  const [isEnabled, setIsEnabled] = useState(true);
  const [remark, setRemark] = useState("");
  const [protocol, setProtocol] = useState("vless");
  const [listen, setListen] = useState("0.0.0.0");
  const [port, setPort] = useState("443");
  const [transport, setTransport] = useState("tcp");
  const [security, setSecurity] = useState<SecurityMode>("reality");
  const [flow, setFlow] = useState("xtls-rprx-vision");
  const [dest, setDest] = useState("www.cloudflare.com:443");
  const [sni, setSni] = useState("www.cloudflare.com");
  const [fingerprint, setFingerprint] = useState("chrome");
  const [privateKey, setPrivateKey] = useState("");
  const [publicKey, setPublicKey] = useState("");
  const [shortId, setShortId] = useState("");
  const [pqcEnabled, setPqcEnabled] = useState(true);
  const [sniffEnabled, setSniffEnabled] = useState(true);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (inbounds ?? []).filter((ib) => {
      if (!q) return true;
      return (
        ib.tag.toLowerCase().includes(q) ||
        ib.protocol.toLowerCase().includes(q) ||
        String(ib.port).includes(q)
      );
    });
  }, [inbounds, search]);

  const enabledCount = (inbounds ?? []).filter((i) => i.is_enabled).length;

  const openAddModal = () => {
    setEditingId(null);
    setErrorMsg(null);
    setIsEnabled(true);
    setRemark("VLESS-Reality");
    setProtocol("vless");
    setListen("0.0.0.0");
    setPort(String(Math.floor(Math.random() * 40000 + 10000)));
    setTransport("tcp");
    setSecurity("reality");
    setFlow("xtls-rprx-vision");
    setDest("www.cloudflare.com:443");
    setSni("www.cloudflare.com");
    setFingerprint("chrome");
    setPrivateKey("");
    setPublicKey("");
    setShortId("");
    setPqcEnabled(true);
    setSniffEnabled(true);
    setModalOpen(true);
  };

  const openEditModal = (ib: InboundRecord) => {
    const settings = parseJsonObj(ib.settings_json);
    const tls = parseJsonObj(ib.tls_json);
    const tr = parseJsonObj(ib.transport_json);

    setEditingId(ib.id);
    setErrorMsg(null);
    setIsEnabled(ib.is_enabled);
    setRemark(ib.tag);
    setProtocol(ib.protocol);
    setListen(ib.listen);
    setPort(String(ib.port));
    setTransport(typeof tr.type === "string" ? tr.type : "tcp");
    const sec: SecurityMode =
      tls.security === "reality" || typeof tls.public_key === "string"
        ? "reality"
        : tls.enabled
          ? "tls"
          : "none";
    setSecurity(sec);
    setFlow(typeof settings.flow === "string" ? settings.flow : "xtls-rprx-vision");
    setDest(typeof tls.dest === "string" ? tls.dest : "www.cloudflare.com:443");
    setSni(typeof tls.server_name === "string" ? tls.server_name : "");
    setFingerprint(typeof tls.fingerprint === "string" ? tls.fingerprint : "chrome");
    setPrivateKey(typeof tls.private_key === "string" ? tls.private_key : "");
    setPublicKey(typeof tls.public_key === "string" ? tls.public_key : "");
    setShortId(typeof tls.short_id === "string" ? tls.short_id : "");
    setPqcEnabled(Boolean(tls.pqc_x25519_mlkem768 ?? true));
    setSniffEnabled(ib.sniff_enabled);
    setModalOpen(true);
  };

  const handleToggleEnable = async (ib: InboundRecord) => {
    try {
      await proxyApi.updateInbound(ib.id, {
        tag: ib.tag,
        protocol: ib.protocol,
        listen: ib.listen,
        port: ib.port,
        settings_json: ib.settings_json,
        tls_json: ib.tls_json,
        transport_json: ib.transport_json,
        sniff_enabled: ib.sniff_enabled,
        is_enabled: !ib.is_enabled,
      });
      toast.success(`${ib.tag} ${ib.is_enabled ? "disabled" : "enabled"}`);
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
        protocol: ib.protocol,
        listen: ib.listen,
        port: newPort,
        settings_json: ib.settings_json,
        tls_json: ib.tls_json,
        transport_json: ib.transport_json,
        sniff_enabled: ib.sniff_enabled,
        is_enabled: false,
      });
      toast.success(`Cloned '${ib.tag}' on port ${newPort}`);
      void refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Clone failed");
    }
  };

  const handleGenerateKeys = async () => {
    setKeygenBusy(true);
    try {
      const out = await api.zurvanKeygen();
      for (const rawLine of out.stdout.split("\n")) {
        const line = rawLine.trim();
        const lower = line.toLowerCase();
        const idx = line.indexOf(":");
        if (idx === -1) continue;
        const val = line.slice(idx + 1).trim();
        if (lower.includes("x25519") && lower.includes("private")) setPrivateKey(val);
        else if (lower.includes("x25519") && lower.includes("public")) setPublicKey(val);
        else if (lower.includes("short")) setShortId(val);
      }
      toast.success("Generated fresh REALITY keypair and Short ID");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Keygen failed");
    } finally {
      setKeygenBusy(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const parsedPort = Number(port);
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      setErrorMsg("Port must be between 1 and 65535.");
      return;
    }

    const settings: Record<string, unknown> = {};
    if (protocol === "vless") {
      settings.flow = flow;
      settings.pq_kex = pqcEnabled ? "mlkem768x25519plus" : "none";
    }

    const tls: Record<string, unknown> =
      security === "none"
        ? {}
        : security === "reality"
          ? {
              enabled: true,
              security: "reality",
              dest,
              server_name: sni,
              fingerprint,
              private_key: privateKey,
              public_key: publicKey,
              short_id: shortId,
              pqc_x25519_mlkem768: pqcEnabled,
            }
          : {
              enabled: true,
              security: "tls",
              server_name: sni,
              fingerprint,
              pqc_x25519_mlkem768: pqcEnabled,
            };

    const transportObj = transport === "tcp" ? {} : { type: transport };
    const payload = {
      tag: remark.trim(),
      protocol,
      listen: listen.trim(),
      port: parsedPort,
      settings_json: JSON.stringify(settings),
      tls_json: JSON.stringify(tls),
      transport_json: JSON.stringify(transportObj),
      sniff_enabled: sniffEnabled,
      is_enabled: isEnabled,
    };

    try {
      if (editingId) {
        await proxyApi.updateInbound(editingId, payload);
        toast.success(`Inbound '${payload.tag}' updated`);
      } else {
        await proxyApi.createInbound(payload);
        toast.success(`Inbound '${payload.tag}' added`);
      }
      setModalOpen(false);
      void refetch();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save inbound";
      setErrorMsg(msg);
      toast.error(msg);
    }
  };

  return (
    <motion.div variants={STAGGER_CONTAINER} initial="hidden" animate="show" className="space-y-5">
      <motion.div variants={STAGGER_ITEM} className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#FDFDFD]">Inbounds</h1>
          <p className="text-xs text-[#6E6E6E]">
            Configure proxy listeners, transports, TLS, and REALITY settings for Zurvan Core
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Badge tone="grey" className="font-mono">
            {(inbounds ?? []).length} Total
          </Badge>
          <Badge tone="blue" className="font-mono">
            {enabledCount} Enabled
          </Badge>
          <Button size="sm" onClick={openAddModal}>
            <Plus className="h-3.5 w-3.5" strokeWidth={2} /> Add Inbound
          </Button>
        </div>
      </motion.div>

      <InlineAlert message={errorMsg} onDismiss={() => setErrorMsg(null)} />

      <motion.div variants={STAGGER_ITEM} className="flex items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="h-3.5 w-3.5 text-[#6E6E6E] absolute start-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Remark, Protocol, Or Port..."
            className="ps-9 h-9 text-xs"
          />
        </div>
      </motion.div>

      <motion.div variants={STAGGER_ITEM}>
        <Card className="p-4 overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="text-[#6E6E6E] border-b border-[#6E6E6E]/25">
              <tr>
                <th className="py-2.5 text-start font-medium">Enable</th>
                <th className="py-2.5 text-start font-medium">Remark</th>
                <th className="py-2.5 text-start font-medium">Protocol</th>
                <th className="py-2.5 text-start font-medium">Port</th>
                <th className="py-2.5 text-start font-medium">Transport &amp; Security</th>
                <th className="py-2.5 text-start font-medium">Sniffing</th>
                <th className="py-2.5 text-end font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#6E6E6E]/20">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#6E6E6E]">
                    <div className="flex flex-col items-center gap-2">
                      <Network className="h-5 w-5 text-[#6E6E6E]" />
                      <span>No inbounds configured yet. Click &ldquo;Add Inbound&rdquo; to create one.</span>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((ib) => {
                  const tls = parseJsonObj(ib.tls_json);
                  const tr = parseJsonObj(ib.transport_json);
                  const trLabel = typeof tr.type === "string" ? tr.type.toUpperCase() : "TCP";
                  const secLabel =
                    tls.security === "reality" || typeof tls.public_key === "string"
                      ? "REALITY"
                      : tls.enabled
                        ? "TLS"
                        : "None";

                  return (
                    <tr
                      key={ib.id}
                      className="hover:bg-[#161616]/60 transition-[background-color] duration-100"
                    >
                      <td className="py-3">
                        <Switch
                          size="sm"
                          checked={ib.is_enabled}
                          onCheckedChange={() => void handleToggleEnable(ib)}
                          aria-label={`Toggle ${ib.tag}`}
                        />
                      </td>
                      <td className="py-3 font-medium text-[#FDFDFD]">{ib.tag}</td>
                      <td className="py-3">
                        <Badge tone="blue" className="font-mono">
                          {formatLabel(ib.protocol)}
                        </Badge>
                      </td>
                      <td className="py-3 font-mono text-[#FDFDFD]">
                        {ib.listen}:{ib.port}
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-1.5">
                          <Badge tone="grey" className="font-mono">
                            {trLabel}
                          </Badge>
                          <Badge tone={secLabel === "None" ? "orange" : "blue"} className="font-mono">
                            {secLabel}
                          </Badge>
                        </div>
                      </td>
                      <td className="py-3">
                        <Badge tone={ib.sniff_enabled ? "grey" : "orange"}>
                          {ib.sniff_enabled ? "Enabled" : "Off"}
                        </Badge>
                      </td>
                      <td className="py-3 text-end">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => openEditModal(ib)}
                            title="Edit Inbound"
                          >
                            <Pencil className="h-3.5 w-3.5 text-[#FDFDFD]" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => void handleClone(ib)}
                            title="Clone Inbound"
                          >
                            <Copy className="h-3.5 w-3.5 text-[#FDFDFD]" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={async () => {
                              await proxyApi.deleteInbound(ib.id);
                              toast.success(`Deleted '${ib.tag}'`);
                              void refetch();
                            }}
                            title="Delete Inbound"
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
          {modalOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4"
              onClick={() => setModalOpen(false)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 6 }}
                transition={{ duration: 0.18, ease: EASE_OUT }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-xl max-h-[88dvh] overflow-y-auto rounded-xl border border-[#6E6E6E]/35 bg-[#242424] p-6 shadow-2xl text-[#FDFDFD] space-y-4"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold">
                      {editingId ? "Edit Inbound" : "Add Inbound"}
                    </h2>
                    <p className="text-xs text-[#6E6E6E]">
                      Protocol, port, transport, and TLS / REALITY configuration
                    </p>
                  </div>
                  <Button size="icon" variant="ghost" onClick={() => setModalOpen(false)}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                <form onSubmit={handleSave} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#FDFDFD]/80">Remark</label>
                      <Input
                        required
                        autoFocus
                        value={remark}
                        onChange={(e) => setRemark(e.target.value)}
                        placeholder="VLESS-Reality-443"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#FDFDFD]/80">Protocol</label>
                      <AppSelect
                        value={protocol}
                        onValueChange={setProtocol}
                        options={ALL_PROTOCOLS.map((p) => ({ value: p.id, label: p.label }))}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#FDFDFD]/80">Listen IP</label>
                      <Input
                        value={listen}
                        onChange={(e) => setListen(e.target.value)}
                        className="font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[#FDFDFD]/80">Port</label>
                      <div className="flex gap-1.5">
                        <Input
                          value={port}
                          onChange={(e) => setPort(e.target.value)}
                          className="font-mono"
                        />
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => setPort(String(Math.floor(Math.random() * 40000 + 10000)))}
                          title="Random Port"
                        >
                          <Dices className="h-4 w-4 text-[#FDFDFD]" />
                        </Button>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#FDFDFD]/80">Transmission</label>
                      <AppSelect
                        value={transport}
                        onValueChange={setTransport}
                        options={[
                          { value: "tcp", label: "TCP" },
                          { value: "xhttp", label: "XHTTP" },
                          { value: "ws", label: "WebSocket" },
                          { value: "grpc", label: "gRPC" },
                          { value: "httpupgrade", label: "HTTPUpgrade" },
                          { value: "sing-mux", label: "Sing Mux" },
                        ]}
                      />
                    </div>
                  </div>

                  <div className="space-y-2 pt-1">
                    <label className="block text-xs font-medium text-[#FDFDFD]/80">Security</label>
                    <div className="inline-flex rounded-lg border border-[#6E6E6E]/30 bg-[#161616] p-1">
                      {(["none", "tls", "reality"] as const).map((mode) => {
                        const active = security === mode;
                        const label =
                          mode === "none" ? "None" : mode === "tls" ? "TLS" : "REALITY";
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setSecurity(mode)}
                            className="relative rounded-md px-4 py-1.5 text-xs font-medium cursor-pointer border-0 bg-transparent"
                          >
                            {active && (
                              <motion.div
                                layoutId="inbound-security-pill"
                                transition={SPRING_RAIL}
                                className="absolute inset-0 rounded-md bg-[#007BB5]"
                              />
                            )}
                            <span
                              className={`relative z-10 ${active ? "text-[#FDFDFD]" : "text-[#FDFDFD]/70"}`}
                            >
                              {label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <AnimatePresence mode="wait" initial={false}>
                    {security === "reality" && (
                      <motion.div
                        key="security-reality"
                        initial={{ opacity: 0, height: 0, y: -6 }}
                        animate={{ opacity: 1, height: "auto", y: 0 }}
                        exit={{ opacity: 0, height: 0, y: -6 }}
                        transition={{ duration: 0.22, ease: EASE_OUT }}
                        className="overflow-hidden"
                      >
                        <div className="space-y-3 rounded-lg bg-[#161616] p-3.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-[#FDFDFD]">REALITY Settings</span>
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              disabled={keygenBusy}
                              onClick={() => void handleGenerateKeys()}
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                              {keygenBusy ? "Generating..." : "Get New Keys"}
                            </Button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div className="space-y-1">
                              <label className="block text-[11px] text-[#6E6E6E]">Dest</label>
                              <Input
                                value={dest}
                                onChange={(e) => setDest(e.target.value)}
                                className="font-mono text-xs h-9"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[11px] text-[#6E6E6E]">Server Names (SNI)</label>
                              <Input
                                value={sni}
                                onChange={(e) => setSni(e.target.value)}
                                className="font-mono text-xs h-9"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[11px] text-[#6E6E6E]">uTLS Fingerprint</label>
                              <AppSelect
                                value={fingerprint}
                                onValueChange={setFingerprint}
                                className="h-9 text-xs bg-[#242424]"
                                options={[
                                  { value: "chrome", label: "Chrome" },
                                  { value: "firefox", label: "Firefox" },
                                  { value: "safari", label: "Safari" },
                                  { value: "edge", label: "Edge" },
                                  { value: "ios", label: "iOS" },
                                ]}
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[11px] text-[#6E6E6E]">Short ID</label>
                              <Input
                                value={shortId}
                                onChange={(e) => setShortId(e.target.value)}
                                placeholder="a1b2c3d4"
                                className="font-mono text-xs h-9"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div className="space-y-1">
                              <label className="block text-[11px] text-[#6E6E6E]">Private Key</label>
                              <Input
                                value={privateKey}
                                onChange={(e) => setPrivateKey(e.target.value)}
                                className="font-mono text-xs h-9"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[11px] text-[#6E6E6E]">Public Key</label>
                              <Input
                                value={publicKey}
                                onChange={(e) => setPublicKey(e.target.value)}
                                className="font-mono text-xs h-9"
                              />
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}

                    {security === "tls" && (
                      <motion.div
                        key="security-tls"
                        initial={{ opacity: 0, height: 0, y: -6 }}
                        animate={{ opacity: 1, height: "auto", y: 0 }}
                        exit={{ opacity: 0, height: 0, y: -6 }}
                        transition={{ duration: 0.22, ease: EASE_OUT }}
                        className="overflow-hidden"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg bg-[#161616] p-3.5">
                          <div className="space-y-1">
                            <label className="block text-[11px] text-[#6E6E6E]">Domain / SNI</label>
                            <Input
                              value={sni}
                              onChange={(e) => setSni(e.target.value)}
                              placeholder="edge.example.com"
                              className="font-mono text-xs h-9"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="block text-[11px] text-[#6E6E6E]">Flow</label>
                            <Input
                              value={flow}
                              onChange={(e) => setFlow(e.target.value)}
                              className="font-mono text-xs h-9"
                            />
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="flex flex-wrap items-center gap-6 pt-1 text-xs text-[#FDFDFD]/90">
                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <Switch checked={isEnabled} onCheckedChange={setIsEnabled} />
                      <span>Enable Inbound</span>
                    </label>
                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <Switch checked={sniffEnabled} onCheckedChange={setSniffEnabled} />
                      <span>Sniffing</span>
                    </label>
                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <Switch checked={pqcEnabled} onCheckedChange={setPqcEnabled} />
                      <span>Post Quantum TLS</span>
                    </label>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                      Cancel
                    </Button>
                    <Button type="submit">{editingId ? "Save Changes" : "Create Inbound"}</Button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </motion.div>
  );
}
