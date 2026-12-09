import { useAutoAnimate } from "@formkit/auto-animate/react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2, Waypoints, Zap } from "lucide-react";
import { motion } from "motion/react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, InlineAlert, Input } from "@/components/ui/primitives";
import { AppSelect } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { proxyApi } from "@/lib/api";
import { STAGGER_CONTAINER, STAGGER_ITEM } from "@/lib/motion";

export function OutboundsPage() {
  const { data: outbounds, refetch } = useQuery({
    queryKey: ["outbounds"],
    queryFn: proxyApi.listOutbounds,
  });

  const [tag, setTag] = useState("warp-exit");
  const [protocol, setProtocol] = useState("wireguard");
  const [detour, setDetour] = useState("");
  const [members, setMembers] = useState("direct, warp-exit");
  const [isDefault, setIsDefault] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [listRef] = useAutoAnimate();

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const settings: Record<string, unknown> = {};
    if (detour.trim()) settings.detour = detour.trim();
    if (["selector", "urltest", "fallback", "load_balancer"].includes(protocol)) {
      settings.outbounds = members
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    }

    try {
      await proxyApi.createOutbound({
        tag,
        protocol,
        settings_json: JSON.stringify(settings),
        is_default: isDefault,
      });
      toast.success(`Outbound '${tag}' added`);
      setTag("");
      void refetch();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create outbound";
      setErrorMsg(msg);
      toast.error(msg);
    }
  };

  const addWarpPreset = async () => {
    try {
      await proxyApi.createOutbound({
        tag: `warp-${Math.floor(Math.random() * 900 + 100)}`,
        protocol: "wireguard",
        settings_json: JSON.stringify({
          endpoint: "engage.cloudflareclient.com:2408",
          mtu: 1280,
          reserved: [0, 0, 0],
        }),
        is_default: false,
      });
      toast.success("Cloudflare WARP outbound preset added");
      void refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add WARP preset");
    }
  };

  return (
    <motion.div variants={STAGGER_CONTAINER} initial="hidden" animate="show" className="space-y-5">
      <motion.div variants={STAGGER_ITEM} className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#FDFDFD]">
            Outbounds, Detours &amp; WARP
          </h1>
          <p className="text-xs text-[#6E6E6E]">
            Manage direct/block exits, Selector/URLTest/Fallback groups, detour chains, and Cloudflare WARP
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={addWarpPreset}>
          <Zap className="h-3.5 w-3.5 text-[#F08700]" strokeWidth={1.75} /> Add WARP Preset
        </Button>
      </motion.div>

      <InlineAlert message={errorMsg} onDismiss={() => setErrorMsg(null)} />

      <motion.div variants={STAGGER_ITEM} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-5 p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Plus className="h-4 w-4 text-[#007BB5]" strokeWidth={1.75} />
            Add Outbound or Group
          </div>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="space-y-1.5">
              <label className="text-xs text-[#FDFDFD]/75">Tag</label>
              <Input required value={tag} onChange={(e) => setTag(e.target.value)} placeholder="eu-relay" />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-[#FDFDFD]/75">Type</label>
              <AppSelect
                value={protocol}
                onValueChange={setProtocol}
                options={[
                  { value: "direct", label: "Direct" },
                  { value: "block", label: "Block" },
                  { value: "wireguard", label: "WireGuard / WARP" },
                  { value: "vless", label: "VLESS (Chain Exit)" },
                  { value: "hysteria2", label: "Hysteria 2 (Chain Exit)" },
                  { value: "selector", label: "Selector Group" },
                  { value: "urltest", label: "URLTest Group" },
                  { value: "fallback", label: "Fallback Group" },
                  { value: "load_balancer", label: "Load Balancer Group" },
                ]}
              />
            </div>
            {["selector", "urltest", "fallback", "load_balancer"].includes(protocol) ? (
              <div className="space-y-1.5">
                <label className="text-xs text-[#FDFDFD]/75">Group Members (comma-separated)</label>
                <Input value={members} onChange={(e) => setMembers(e.target.value)} className="font-mono" />
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="text-xs text-[#FDFDFD]/75">Detour Outbound Tag (optional)</label>
                <Input
                  value={detour}
                  onChange={(e) => setDetour(e.target.value)}
                  placeholder="upstream-relay"
                  className="font-mono"
                />
              </div>
            )}
            <label className="flex items-center gap-2.5 text-xs text-[#FDFDFD]/90 cursor-pointer select-none">
              <Switch checked={isDefault} onCheckedChange={setIsDefault} />
              <span>Set As Default Route Final Outbound</span>
            </label>
            <Button type="submit" className="w-full">
              Create Outbound
            </Button>
          </form>
        </Card>

        <Card className="lg:col-span-7 p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Waypoints className="h-4 w-4 text-[#007BB5]" strokeWidth={1.75} />
            Configured Outbounds
          </div>
          <div ref={listRef} className="space-y-2.5">
            {(outbounds ?? []).map((ob) => (
              <div
                key={ob.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-[#6E6E6E]/25 bg-[#161616] px-4 py-3 hover-lift"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#FDFDFD]">{ob.tag}</span>
                    <Badge tone="blue" className="font-mono">
                      {ob.protocol}
                    </Badge>
                    {ob.is_default && <Badge tone="orange">Default</Badge>}
                  </div>
                  <div className="text-xs font-mono text-[#6E6E6E] truncate max-w-md">
                    {ob.settings_json}
                  </div>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={async () => {
                    await proxyApi.deleteOutbound(ob.id);
                    toast.success(`Removed '${ob.tag}'`);
                    void refetch();
                  }}
                >
                  <Trash2 className="h-4 w-4 text-[#F08700]" strokeWidth={1.75} />
                </Button>
              </div>
            ))}
          </div>
        </Card>
      </motion.div>
    </motion.div>
  );
}
