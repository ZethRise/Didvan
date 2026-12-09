import { useQuery } from "@tanstack/react-query";
import {
  Copy,
  Dices,
  KeyRound,
  Network,
  Pencil,
  Plus,
  RefreshCw,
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
  { id: "vmess", label: "VMess AEAD" },
  { id: "trojan", label: "Trojan" },
  { id: "shadowsocks", label: "Shadowsocks 2022" },
  { id: "hysteria2", label: "Hysteria 2" },
  { id: "tuic", label: "TUIC v5" },
  { id: "any-tls", label: "AnyTLS" },
  { id: "wire-guard", label: "WireGuard" },
  { id: "mixed", label: "Mixed" },
  { id: "socks", label: "SOCKS5" },
  { id: "http", label: "HTTP Proxy" },
];

const SS_METHODS = [
  { value: "2022-blake3-aes-128-gcm", label: "2022-blake3-aes-128-gcm" },
  { value: "2022-blake3-aes-256-gcm", label: "2022-blake3-aes-256-gcm" },
  { value: "2022-blake3-chacha20-poly1305", label: "2022-blake3-chacha20-poly1305" },
  { value: "aes-256-gcm", label: "aes-256-gcm" },
  { value: "aes-128-gcm", label: "aes-128-gcm" },
  { value: "chacha20-poly1305", label: "chacha20-poly1305" },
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

function randomUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const hex = () => Math.floor(Math.random() * 16).toString(16);
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16) || hex();
  });
}

function randomBase64Key(byteLen: number): string {
  const bytes = new Uint8Array(byteLen);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLen; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let bin = "";
  for (const b of bytes) {
    bin += String.fromCharCode(b);
  }
  return btoa(bin);
}

function randomHex(bytesLen: number): string {
  const bytes = new Uint8Array(bytesLen);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytesLen; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomPassword(len = 20): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = new Uint8Array(len);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  }
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

function supportsTransport(proto: string): boolean {
  return proto === "vless" || proto === "vmess" || proto === "trojan";
}

function supportsSecurity(proto: string): boolean {
  return (
    proto === "vless" ||
    proto === "vmess" ||
    proto === "trojan" ||
    proto === "hysteria2" ||
    proto === "tuic" ||
    proto === "any-tls"
  );
}

function supportsReality(proto: string): boolean {
  return proto === "vless" || proto === "trojan";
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
  const [applyBusy, setApplyBusy] = useState(false);

  const [isEnabled, setIsEnabled] = useState(true);
  const [remark, setRemark] = useState("");
  const [protocol, setProtocol] = useState("vless");
  const [listen, setListen] = useState("0.0.0.0");
  const [port, setPort] = useState("443");
  const [sniffEnabled, setSniffEnabled] = useState(true);

  const [clientUuid, setClientUuid] = useState("");
  const [clientPassword, setClientPassword] = useState("");
  const [flow, setFlow] = useState("xtls-rprx-vision");
  const [vmessSecurity, setVmessSecurity] = useState("auto");
  const [ssMethod, setSsMethod] = useState("2022-blake3-aes-128-gcm");
  const [hy2UpMbps, setHy2UpMbps] = useState("100");
  const [hy2DownMbps, setHy2DownMbps] = useState("100");
  const [hy2ObfsPassword, setHy2ObfsPassword] = useState("");
  const [tuicCc, setTuicCc] = useState("bbr");

  const [transport, setTransport] = useState("tcp");
  const [transportPath, setTransportPath] = useState("/");
  const [transportHost, setTransportHost] = useState("");
  const [grpcServiceName, setGrpcServiceName] = useState("grpc");
  const [xhttpMode, setXhttpMode] = useState("auto");

  const [security, setSecurity] = useState<SecurityMode>("reality");
  const [dest, setDest] = useState("www.cloudflare.com:443");
  const [sni, setSni] = useState("www.cloudflare.com");
  const [fingerprint, setFingerprint] = useState("chrome");
  const [privateKey, setPrivateKey] = useState("");
  const [publicKey, setPublicKey] = useState("");
  const [shortId, setShortId] = useState("");
  const [spiderX, setSpiderX] = useState("/");
  const [certPath, setCertPath] = useState("");
  const [keyPath, setKeyPath] = useState("");
  const [alpn, setAlpn] = useState("h2,http/1.1");
  const [allowInsecure, setAllowInsecure] = useState(false);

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

  const applyProtocolDefaults = (nextProto: string) => {
    setProtocol(nextProto);
    if (nextProto === "vless") {
      setSecurity("reality");
      setTransport("tcp");
      setFlow("xtls-rprx-vision");
      if (!clientUuid) setClientUuid(randomUuid());
    } else if (nextProto === "vmess") {
      setSecurity("none");
      setTransport("ws");
      setTransportPath("/vmess");
      if (!clientUuid) setClientUuid(randomUuid());
    } else if (nextProto === "trojan") {
      setSecurity("tls");
      setTransport("tcp");
      setAlpn("h2,http/1.1");
      if (!clientPassword) setClientPassword(randomPassword(20));
    } else if (nextProto === "shadowsocks") {
      setSecurity("none");
      setSsMethod("2022-blake3-aes-128-gcm");
      setClientPassword(randomBase64Key(16));
    } else if (nextProto === "hysteria2") {
      setSecurity("tls");
      setAlpn("h3");
      if (!clientPassword) setClientPassword(randomPassword(20));
    } else if (nextProto === "tuic") {
      setSecurity("tls");
      setAlpn("h3");
      if (!clientUuid) setClientUuid(randomUuid());
      if (!clientPassword) setClientPassword(randomPassword(20));
    } else if (nextProto === "any-tls") {
      setSecurity("tls");
      setAlpn("h2,http/1.1");
      if (!clientPassword) setClientPassword(randomPassword(20));
    } else {
      setSecurity("none");
    }
  };

  const openAddModal = () => {
    setEditingId(null);
    setErrorMsg(null);
    setIsEnabled(true);
    setRemark("VLESS-Reality");
    setProtocol("vless");
    setListen("0.0.0.0");
    setPort(String(Math.floor(Math.random() * 40000 + 10000)));
    setSniffEnabled(true);
    setClientUuid(randomUuid());
    setClientPassword(randomPassword(20));
    setFlow("xtls-rprx-vision");
    setVmessSecurity("auto");
    setSsMethod("2022-blake3-aes-128-gcm");
    setHy2UpMbps("100");
    setHy2DownMbps("100");
    setHy2ObfsPassword("");
    setTuicCc("bbr");
    setTransport("tcp");
    setTransportPath("/");
    setTransportHost("");
    setGrpcServiceName("grpc");
    setXhttpMode("auto");
    setSecurity("reality");
    setDest("www.cloudflare.com:443");
    setSni("www.cloudflare.com");
    setFingerprint("chrome");
    setPrivateKey("");
    setPublicKey("");
    setShortId(randomHex(8));
    setSpiderX("/");
    setCertPath("");
    setKeyPath("");
    setAlpn("h2,http/1.1");
    setAllowInsecure(false);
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
    setSniffEnabled(ib.sniff_enabled);

    setClientUuid(typeof settings.uuid === "string" ? settings.uuid : randomUuid());
    setClientPassword(typeof settings.password === "string" ? settings.password : "");
    setFlow(typeof settings.flow === "string" ? settings.flow : "none");
    setVmessSecurity(typeof settings.security === "string" ? settings.security : "auto");
    setSsMethod(typeof settings.method === "string" ? settings.method : "2022-blake3-aes-128-gcm");
    setHy2UpMbps(settings.up_mbps ? String(settings.up_mbps) : "100");
    setHy2DownMbps(settings.down_mbps ? String(settings.down_mbps) : "100");
    setHy2ObfsPassword(typeof settings.obfs_password === "string" ? settings.obfs_password : "");
    setTuicCc(
      typeof settings.congestion_control === "string" ? settings.congestion_control : "bbr",
    );

    setTransport(typeof tr.type === "string" ? tr.type : "tcp");
    setTransportPath(typeof tr.path === "string" ? tr.path : "/");
    setTransportHost(typeof tr.host === "string" ? tr.host : "");
    setGrpcServiceName(typeof tr.service_name === "string" ? tr.service_name : "grpc");
    setXhttpMode(typeof tr.mode === "string" ? tr.mode : "auto");

    const sec: SecurityMode =
      tls.security === "reality" || typeof tls.public_key === "string"
        ? "reality"
        : tls.security === "tls" || tls.enabled
          ? "tls"
          : "none";
    setSecurity(sec);
    setDest(typeof tls.dest === "string" ? tls.dest : "www.cloudflare.com:443");
    const sniList = Array.isArray(tls.server_names)
      ? tls.server_names.join(",")
      : typeof tls.server_name === "string"
        ? tls.server_name
        : "";
    setSni(sniList);
    setFingerprint(typeof tls.fingerprint === "string" ? tls.fingerprint : "chrome");
    setPrivateKey(typeof tls.private_key === "string" ? tls.private_key : "");
    setPublicKey(typeof tls.public_key === "string" ? tls.public_key : "");
    const sidList = Array.isArray(tls.short_ids)
      ? tls.short_ids.join(",")
      : typeof tls.short_id === "string"
        ? tls.short_id
        : "";
    setShortId(sidList);
    setSpiderX(typeof tls.spider_x === "string" ? tls.spider_x : "/");
    setCertPath(typeof tls.certificate_path === "string" ? tls.certificate_path : "");
    setKeyPath(typeof tls.key_path === "string" ? tls.key_path : "");
    setAlpn(
      Array.isArray(tls.alpn)
        ? tls.alpn.join(",")
        : typeof tls.alpn === "string"
          ? tls.alpn
          : "h2,http/1.1",
    );
    setAllowInsecure(Boolean(tls.allow_insecure));
    setModalOpen(true);
  };

  const handleApplyAndReload = async () => {
    setApplyBusy(true);
    try {
      const synth = await proxyApi.synthesizeConfig();
      await proxyApi.reloadConfig(synth.config_toml, "Apply inbounds from panel");
      toast.success("Zurvan Core reloaded with active inbounds");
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

    if (supportsSecurity(protocol) && security === "reality" && (!privateKey.trim() || !publicKey.trim())) {
      setErrorMsg("REALITY requires Private Key and Public Key. Click 'Get New Keys' to generate them.");
      return;
    }

    const settings: Record<string, unknown> = {};
    if (protocol === "vless") {
      settings.uuid = clientUuid.trim() || randomUuid();
      settings.decryption = "none";
      if (transport === "tcp" && (security === "tls" || security === "reality") && flow !== "none") {
        settings.flow = flow;
      }
    } else if (protocol === "vmess") {
      settings.uuid = clientUuid.trim() || randomUuid();
      settings.security = vmessSecurity;
    } else if (protocol === "trojan" || protocol === "any-tls") {
      settings.password = clientPassword.trim() || randomPassword(20);
    } else if (protocol === "shadowsocks") {
      settings.method = ssMethod;
      const keyBytes = ssMethod.includes("128") ? 16 : 32;
      settings.password = clientPassword.trim() || randomBase64Key(keyBytes);
    } else if (protocol === "hysteria2") {
      settings.password = clientPassword.trim() || randomPassword(20);
      const up = Number(hy2UpMbps);
      const down = Number(hy2DownMbps);
      if (Number.isFinite(up) && up > 0) settings.up_mbps = up;
      if (Number.isFinite(down) && down > 0) settings.down_mbps = down;
      if (hy2ObfsPassword.trim()) {
        settings.obfs_type = "salamander";
        settings.obfs_password = hy2ObfsPassword.trim();
      }
    } else if (protocol === "tuic") {
      settings.uuid = clientUuid.trim() || randomUuid();
      settings.password = clientPassword.trim() || randomPassword(20);
      settings.congestion_control = tuicCc;
    }

    const sniList = sni
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const sidList = shortId
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const alpnList = alpn
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const tls: Record<string, unknown> =
      !supportsSecurity(protocol) || security === "none"
        ? {}
        : security === "reality"
          ? {
              enabled: true,
              security: "reality",
              dest: dest.trim() || "www.cloudflare.com:443",
              server_name: sniList[0] ?? "www.cloudflare.com",
              server_names: sniList.length > 0 ? sniList : ["www.cloudflare.com"],
              fingerprint,
              private_key: privateKey.trim(),
              public_key: publicKey.trim(),
              short_id: sidList[0] ?? "",
              short_ids: sidList,
              spider_x: spiderX.trim() || "/",
            }
          : {
              enabled: true,
              security: "tls",
              server_name: sniList[0] ?? "",
              fingerprint,
              alpn: alpnList,
              certificate_path: certPath.trim(),
              key_path: keyPath.trim(),
              allow_insecure: allowInsecure,
            };

    const transportObj: Record<string, unknown> = !supportsTransport(protocol) || transport === "tcp"
      ? {}
      : transport === "ws"
        ? {
            type: "ws",
            path: transportPath.trim() || "/",
            ...(transportHost.trim() ? { host: transportHost.trim() } : {}),
          }
        : transport === "grpc"
          ? {
              type: "grpc",
              service_name: grpcServiceName.trim() || "grpc",
            }
          : transport === "http-upgrade"
            ? {
                type: "http-upgrade",
                path: transportPath.trim() || "/",
                ...(transportHost.trim() ? { host: transportHost.trim() } : {}),
              }
            : {
                type: "xhttp",
                path: transportPath.trim() || "/",
                ...(transportHost.trim() ? { host: transportHost.trim() } : {}),
                mode: xhttpMode,
              };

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
            Configure encrypted proxy listeners, transports, TLS, and REALITY settings for Zurvan Core
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge tone="grey" className="font-mono">
            {(inbounds ?? []).length} Total
          </Badge>
          <Badge tone="blue" className="font-mono">
            {enabledCount} Enabled
          </Badge>
          <Button
            size="sm"
            variant="secondary"
            disabled={applyBusy}
            onClick={() => void handleApplyAndReload()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${applyBusy ? "animate-spin" : ""}`} />
            {applyBusy ? "Reloading..." : "Apply & Reload"}
          </Button>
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
                      : tls.security === "tls" || tls.enabled
                        ? "TLS"
                        : ib.protocol === "shadowsocks"
                          ? "AEAD"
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
                className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-xl border border-[#6E6E6E]/35 bg-[#242424] p-6 shadow-2xl text-[#FDFDFD] space-y-4"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold">
                      {editingId ? "Edit Inbound" : "Add Inbound"}
                    </h2>
                    <p className="text-xs text-[#6E6E6E]">
                      Full protocol, credentials, transport, TLS, and REALITY configuration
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
                        onValueChange={applyProtocolDefaults}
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
                    {supportsTransport(protocol) && (
                      <div className="space-y-1.5">
                        <label className="block text-xs font-medium text-[#FDFDFD]/80">Transmission</label>
                        <AppSelect
                          value={transport}
                          onValueChange={setTransport}
                          options={[
                            { value: "tcp", label: "TCP" },
                            { value: "ws", label: "WebSocket" },
                            { value: "grpc", label: "gRPC" },
                            { value: "http-upgrade", label: "HTTPUpgrade" },
                            { value: "xhttp", label: "XHTTP" },
                          ]}
                        />
                      </div>
                    )}
                  </div>

                  {(protocol === "vless" || protocol === "vmess") && (
                    <div className="rounded-lg bg-[#161616] p-3.5 space-y-3">
                      <div className="text-xs font-medium text-[#FDFDFD]">
                        {protocol === "vless" ? "VLESS Settings" : "VMess Settings"}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label className="block text-[11px] text-[#6E6E6E]">Default Client UUID</label>
                          <div className="flex gap-1.5">
                            <Input
                              value={clientUuid}
                              onChange={(e) => setClientUuid(e.target.value)}
                              className="font-mono text-xs h-9"
                            />
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() => setClientUuid(randomUuid())}
                              title="Generate UUID"
                            >
                              <Dices className="h-4 w-4 text-[#FDFDFD]" />
                            </Button>
                          </div>
                        </div>
                        {protocol === "vless" ? (
                          <div className="space-y-1">
                            <label className="block text-[11px] text-[#6E6E6E]">Flow</label>
                            <AppSelect
                              value={flow}
                              onValueChange={setFlow}
                              className="h-9 text-xs bg-[#242424]"
                              options={[
                                { value: "xtls-rprx-vision", label: "xtls-rprx-vision" },
                                { value: "none", label: "None" },
                              ]}
                            />
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <label className="block text-[11px] text-[#6E6E6E]">Cipher / Security</label>
                            <AppSelect
                              value={vmessSecurity}
                              onValueChange={setVmessSecurity}
                              className="h-9 text-xs bg-[#242424]"
                              options={[
                                { value: "auto", label: "Auto" },
                                { value: "aes-128-gcm", label: "AES-128-GCM" },
                                { value: "chacha20-poly1305", label: "ChaCha20-Poly1305" },
                                { value: "none", label: "None" },
                              ]}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {protocol === "shadowsocks" && (
                    <div className="rounded-lg bg-[#161616] p-3.5 space-y-3">
                      <div className="text-xs font-medium text-[#FDFDFD]">Shadowsocks Encryption</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label className="block text-[11px] text-[#6E6E6E]">Method</label>
                          <AppSelect
                            value={ssMethod}
                            onValueChange={(m) => {
                              setSsMethod(m);
                              setClientPassword(randomBase64Key(m.includes("128") ? 16 : 32));
                            }}
                            className="h-9 text-xs bg-[#242424]"
                            options={SS_METHODS}
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[11px] text-[#6E6E6E]">Server Password / Key</label>
                          <div className="flex gap-1.5">
                            <Input
                              value={clientPassword}
                              onChange={(e) => setClientPassword(e.target.value)}
                              className="font-mono text-xs h-9"
                            />
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() =>
                                setClientPassword(randomBase64Key(ssMethod.includes("128") ? 16 : 32))
                              }
                              title="Generate Key"
                            >
                              <Dices className="h-4 w-4 text-[#FDFDFD]" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {(protocol === "trojan" || protocol === "any-tls") && (
                    <div className="rounded-lg bg-[#161616] p-3.5 space-y-2.5">
                      <div className="text-xs font-medium text-[#FDFDFD]">
                        {protocol === "trojan" ? "Trojan Authentication" : "AnyTLS Authentication"}
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] text-[#6E6E6E]">Default Password</label>
                        <div className="flex gap-1.5">
                          <Input
                            value={clientPassword}
                            onChange={(e) => setClientPassword(e.target.value)}
                            className="font-mono text-xs h-9"
                          />
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => setClientPassword(randomPassword(20))}
                            title="Generate Password"
                          >
                            <Dices className="h-4 w-4 text-[#FDFDFD]" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}

                  {protocol === "hysteria2" && (
                    <div className="rounded-lg bg-[#161616] p-3.5 space-y-3">
                      <div className="text-xs font-medium text-[#FDFDFD]">Hysteria 2 Settings</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label className="block text-[11px] text-[#6E6E6E]">Password</label>
                          <div className="flex gap-1.5">
                            <Input
                              value={clientPassword}
                              onChange={(e) => setClientPassword(e.target.value)}
                              className="font-mono text-xs h-9"
                            />
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() => setClientPassword(randomPassword(20))}
                              title="Generate Password"
                            >
                              <Dices className="h-4 w-4 text-[#FDFDFD]" />
                            </Button>
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[11px] text-[#6E6E6E]">Salamander Obfs Password (Optional)</label>
                          <Input
                            value={hy2ObfsPassword}
                            onChange={(e) => setHy2ObfsPassword(e.target.value)}
                            placeholder="Leave blank for none"
                            className="font-mono text-xs h-9"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[11px] text-[#6E6E6E]">Up Mbps</label>
                          <Input
                            value={hy2UpMbps}
                            onChange={(e) => setHy2UpMbps(e.target.value)}
                            className="font-mono text-xs h-9"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[11px] text-[#6E6E6E]">Down Mbps</label>
                          <Input
                            value={hy2DownMbps}
                            onChange={(e) => setHy2DownMbps(e.target.value)}
                            className="font-mono text-xs h-9"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {protocol === "tuic" && (
                    <div className="rounded-lg bg-[#161616] p-3.5 space-y-3">
                      <div className="text-xs font-medium text-[#FDFDFD]">TUIC v5 Settings</div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="space-y-1">
                          <label className="block text-[11px] text-[#6E6E6E]">UUID</label>
                          <Input
                            value={clientUuid}
                            onChange={(e) => setClientUuid(e.target.value)}
                            className="font-mono text-xs h-9"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[11px] text-[#6E6E6E]">Password</label>
                          <Input
                            value={clientPassword}
                            onChange={(e) => setClientPassword(e.target.value)}
                            className="font-mono text-xs h-9"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[11px] text-[#6E6E6E]">Congestion Control</label>
                          <AppSelect
                            value={tuicCc}
                            onValueChange={setTuicCc}
                            className="h-9 text-xs bg-[#242424]"
                            options={[
                              { value: "bbr", label: "BBR" },
                              { value: "cubic", label: "CUBIC" },
                              { value: "new_reno", label: "New Reno" },
                            ]}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {supportsTransport(protocol) && transport !== "tcp" && (
                    <div className="rounded-lg bg-[#161616] p-3.5 space-y-3">
                      <div className="text-xs font-medium text-[#FDFDFD]">
                        {transport.toUpperCase()} Transport Settings
                      </div>
                      {transport === "grpc" ? (
                        <div className="space-y-1">
                          <label className="block text-[11px] text-[#6E6E6E]">Service Name</label>
                          <Input
                            value={grpcServiceName}
                            onChange={(e) => setGrpcServiceName(e.target.value)}
                            placeholder="grpc"
                            className="font-mono text-xs h-9"
                          />
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="space-y-1">
                            <label className="block text-[11px] text-[#6E6E6E]">Path</label>
                            <Input
                              value={transportPath}
                              onChange={(e) => setTransportPath(e.target.value)}
                              placeholder="/ws"
                              className="font-mono text-xs h-9"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="block text-[11px] text-[#6E6E6E]">Host Header (Optional)</label>
                            <Input
                              value={transportHost}
                              onChange={(e) => setTransportHost(e.target.value)}
                              placeholder="cdn.example.com"
                              className="font-mono text-xs h-9"
                            />
                          </div>
                          {transport === "xhttp" && (
                            <div className="space-y-1">
                              <label className="block text-[11px] text-[#6E6E6E]">XHTTP Mode</label>
                              <AppSelect
                                value={xhttpMode}
                                onValueChange={setXhttpMode}
                                className="h-9 text-xs bg-[#242424]"
                                options={[
                                  { value: "auto", label: "Auto" },
                                  { value: "packet-up", label: "Packet Up" },
                                  { value: "stream-up", label: "Stream Up" },
                                  { value: "stream-one", label: "Stream One" },
                                ]}
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {supportsSecurity(protocol) && (
                    <div className="space-y-2 pt-1">
                      <label className="block text-xs font-medium text-[#FDFDFD]/80">Security</label>
                      <div className="inline-flex rounded-lg border border-[#6E6E6E]/30 bg-[#161616] p-1">
                        {(supportsReality(protocol)
                          ? (["none", "tls", "reality"] as const)
                          : (["none", "tls"] as const)
                        ).map((mode) => {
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
                  )}

                  <AnimatePresence mode="wait" initial={false}>
                    {supportsSecurity(protocol) && security === "reality" && (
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
                              <label className="block text-[11px] text-[#6E6E6E]">Target (Dest)</label>
                              <Input
                                value={dest}
                                onChange={(e) => setDest(e.target.value)}
                                placeholder="www.cloudflare.com:443"
                                className="font-mono text-xs h-9"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[11px] text-[#6E6E6E]">Server Names (SNI, CSV)</label>
                              <Input
                                value={sni}
                                onChange={(e) => setSni(e.target.value)}
                                placeholder="www.cloudflare.com"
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
                                  { value: "android", label: "Android" },
                                  { value: "random", label: "Random" },
                                ]}
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[11px] text-[#6E6E6E]">Short IDs (CSV)</label>
                              <div className="flex gap-1.5">
                                <Input
                                  value={shortId}
                                  onChange={(e) => setShortId(e.target.value)}
                                  placeholder="c63a039fafaab3c2"
                                  className="font-mono text-xs h-9"
                                />
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  onClick={() => setShortId(randomHex(8))}
                                  title="Random Short ID"
                                >
                                  <Dices className="h-4 w-4 text-[#FDFDFD]" />
                                </Button>
                              </div>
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
                              <label className="block text-[11px] text-[#6E6E6E]">Public Key (pbk)</label>
                              <Input
                                value={publicKey}
                                onChange={(e) => setPublicKey(e.target.value)}
                                className="font-mono text-xs h-9"
                              />
                            </div>
                          </div>
                          <div className="space-y-1">
                            <label className="block text-[11px] text-[#6E6E6E]">SpiderX</label>
                            <Input
                              value={spiderX}
                              onChange={(e) => setSpiderX(e.target.value)}
                              placeholder="/"
                              className="font-mono text-xs h-9"
                            />
                          </div>
                        </div>
                      </motion.div>
                    )}

                    {supportsSecurity(protocol) && security === "tls" && (
                      <motion.div
                        key="security-tls"
                        initial={{ opacity: 0, height: 0, y: -6 }}
                        animate={{ opacity: 1, height: "auto", y: 0 }}
                        exit={{ opacity: 0, height: 0, y: -6 }}
                        transition={{ duration: 0.22, ease: EASE_OUT }}
                        className="overflow-hidden"
                      >
                        <div className="space-y-3 rounded-lg bg-[#161616] p-3.5">
                          <div className="text-xs font-medium text-[#FDFDFD]">TLS Certificate Settings</div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div className="space-y-1">
                              <label className="block text-[11px] text-[#6E6E6E]">Server Name (SNI)</label>
                              <Input
                                value={sni}
                                onChange={(e) => setSni(e.target.value)}
                                placeholder="edge.example.com"
                                className="font-mono text-xs h-9"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[11px] text-[#6E6E6E]">ALPN (CSV)</label>
                              <Input
                                value={alpn}
                                onChange={(e) => setAlpn(e.target.value)}
                                placeholder="h2,http/1.1"
                                className="font-mono text-xs h-9"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[11px] text-[#6E6E6E]">
                                Cert Path (Blank = Auto Self-Signed)
                              </label>
                              <Input
                                value={certPath}
                                onChange={(e) => setCertPath(e.target.value)}
                                placeholder="/etc/didvan/certs/panel.crt"
                                className="font-mono text-xs h-9"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[11px] text-[#6E6E6E]">
                                Key Path (Blank = Auto Self-Signed)
                              </label>
                              <Input
                                value={keyPath}
                                onChange={(e) => setKeyPath(e.target.value)}
                                placeholder="/etc/didvan/certs/panel.key"
                                className="font-mono text-xs h-9"
                              />
                            </div>
                          </div>
                          <label className="flex items-center gap-2.5 cursor-pointer select-none text-xs text-[#FDFDFD]/85">
                            <Switch checked={allowInsecure} onCheckedChange={setAllowInsecure} />
                            <span>Allow Insecure (Self-Signed Certs)</span>
                          </label>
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
