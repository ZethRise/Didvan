import { useAutoAnimate } from "@formkit/auto-animate/react";
import { useQuery } from "@tanstack/react-query";
import createGlobe from "cobe";
import { Globe2, Plus, Server, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { CopyableField } from "@/components/ui/origin-inputs";
import { Badge, Button, Card, InlineAlert, Input } from "@/components/ui/primitives";
import { AppSelect } from "@/components/ui/select";
import { opsApi } from "@/lib/api";
import { STAGGER_CONTAINER, STAGGER_ITEM } from "@/lib/motion";

const CITY_PRESETS = [
  { label: "Frankfurt (DE)", cc: "DE", lat: 50.11, lon: 8.68 },
  { label: "Amsterdam (NL)", cc: "NL", lat: 52.37, lon: 4.89 },
  { label: "Istanbul (TR)", cc: "TR", lat: 41.01, lon: 28.97 },
  { label: "Tokyo (JP)", cc: "JP", lat: 35.68, lon: 139.76 },
  { label: "New York (US)", cc: "US", lat: 40.71, lon: -74.0 },
  { label: "Singapore (SG)", cc: "SG", lat: 1.35, lon: 103.82 },
];

export function NodesPage() {
  const { data: nodes, refetch } = useQuery({
    queryKey: ["nodes"],
    queryFn: opsApi.listNodes,
    refetchInterval: 10_000,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [listRef] = useAutoAnimate();
  const [name, setName] = useState("eu-fra-01");
  const [address, setAddress] = useState("198.51.100.10");
  const [apiPort, setApiPort] = useState("9090");
  const [tags, setTags] = useState("EU-Edge, Exit");
  const [cityIdx, setCityIdx] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const markers = (nodes ?? [])
      .filter((n) => typeof n.lat === "number" && typeof n.lon === "number")
      .map((n) => ({
        location: [n.lat as number, n.lon as number] as [number, number],
        size: n.is_local ? 0.09 : 0.06,
      }));
    if (markers.length === 0) {
      markers.push({ location: [50.11, 8.68], size: 0.06 });
    }

    let phi = 0.6;
    const globe = createGlobe(canvas, {
      devicePixelRatio: 2,
      width: 560,
      height: 560,
      phi,
      theta: 0.25,
      dark: 1,
      diffuse: 1.2,
      mapSamples: 14_000,
      mapBrightness: 5.5,
      baseColor: [0.14, 0.14, 0.14],
      markerColor: [0, 0.48, 0.71],
      glowColor: [0.08, 0.18, 0.25],
      markers,
    });

    let rafId = 0;
    const tick = () => {
      phi += 0.003;
      globe.update({ phi });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      globe.destroy();
    };
  }, [nodes]);

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const city = CITY_PRESETS[cityIdx] ?? CITY_PRESETS[0];
    try {
      await opsApi.createNode({
        name,
        address,
        api_port: Number(apiPort) || 9090,
        tags: tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        country_code: city.cc,
        lat: city.lat,
        lon: city.lon,
      });
      toast.success(`Edge node '${name}' registered`);
      setName("");
      void refetch();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Node registration failed";
      setErrorMsg(msg);
      toast.error(msg);
    }
  };

  return (
    <motion.div variants={STAGGER_CONTAINER} initial="hidden" animate="show" className="space-y-5">
      <motion.div variants={STAGGER_ITEM}>
        <h1 className="text-xl font-semibold tracking-tight text-[#FDFDFD]">
          Multi-Node Fleet &amp; Global Topology
        </h1>
        <p className="text-xs text-[#6E6E6E]">
          Register remote `didvan-agent` edge/exit servers and monitor live fleet presence
        </p>
      </motion.div>

      <InlineAlert message={errorMsg} onDismiss={() => setErrorMsg(null)} />

      <motion.div variants={STAGGER_ITEM} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-5 p-5 flex flex-col items-center justify-center gap-3">
          <div className="flex items-center gap-2 text-xs font-mono text-[#6E6E6E] self-start">
            <Globe2 className="h-4 w-4 text-[#007BB5]" strokeWidth={1.75} />
            Live Fleet Globe ({(nodes ?? []).length} nodes)
          </div>
          <canvas ref={canvasRef} className="w-[280px] h-[280px] max-w-full" />
        </Card>

        <Card className="lg:col-span-7 p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Plus className="h-4 w-4 text-[#007BB5]" strokeWidth={1.75} />
            Register Remote Edge Node
          </div>
          <form onSubmit={handleRegister} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="eu-fra-01" />
              <Input
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="IP or Hostname"
                className="font-mono"
              />
              <Input value={apiPort} onChange={(e) => setApiPort(e.target.value)} className="font-mono" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <AppSelect
                value={String(cityIdx)}
                onValueChange={(v) => setCityIdx(Number(v))}
                options={CITY_PRESETS.map((c, idx) => ({ value: String(idx), label: c.label }))}
              />
              <Input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="EU-Edge, Relay-Entry"
              />
            </div>
            <Button type="submit" size="sm">
              Register Node
            </Button>
          </form>

          <div className="pt-2 border-t border-[#6E6E6E]/25">
            <CopyableField
              label="Remote Agent Launch Command"
              value={`didvan-agent --controller-url ${window.location.origin} --node-name ${name || "eu-fra-01"}`}
            />
          </div>
        </Card>
      </motion.div>

      <motion.div variants={STAGGER_ITEM}>
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Server className="h-4 w-4 text-[#007BB5]" strokeWidth={1.75} />
            Registered Nodes
          </div>
          <div ref={listRef} className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(nodes ?? []).map((n) => (
              <div
                key={n.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-[#6E6E6E]/25 bg-[#161616] px-4 py-3 hover-lift"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#FDFDFD]">{n.name}</span>
                    <Badge tone={n.status === "online" ? "blue" : "orange"}>{n.status}</Badge>
                    {n.country_code && (
                      <Badge tone="grey" className="font-mono">
                        {n.country_code}
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs font-mono text-[#6E6E6E]">
                    {n.address}:{n.api_port}
                    {n.last_seen_at ? ` · seen ${new Date(n.last_seen_at).toLocaleTimeString()}` : ""}
                  </div>
                </div>
                {!n.is_local && (
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={async () => {
                      await opsApi.deleteNode(n.id);
                      toast.success(`Removed node '${n.name}'`);
                      void refetch();
                    }}
                  >
                    <Trash2 className="h-4 w-4 text-[#F08700]" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Card>
      </motion.div>
    </motion.div>
  );
}
