import { useAutoAnimate } from "@formkit/auto-animate/react";
import { useQuery } from "@tanstack/react-query";
import createGlobe from "cobe";
import { Globe2, MapPin, Plus, Server, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { CountryFlag, getCountryName } from "@/components/ui/country-flag";
import { CopyableField } from "@/components/ui/origin-inputs";
import { Badge, Button, Card, InlineAlert, Input } from "@/components/ui/primitives";
import { AppSelect } from "@/components/ui/select";
import { opsApi } from "@/lib/api";
import { STAGGER_CONTAINER, STAGGER_ITEM } from "@/lib/motion";
import { formatBytes, formatLabel } from "@/lib/utils";

const CITY_PRESETS: Array<{
  label: string;
  cc: string | null;
  lat: number | null;
  lon: number | null;
}> = [
  { label: "Auto-Detect From IP", cc: null, lat: null, lon: null },
  { label: "Helsinki (Finland)", cc: "FI", lat: 60.17, lon: 24.94 },
  { label: "Frankfurt (Germany)", cc: "DE", lat: 50.11, lon: 8.68 },
  { label: "Amsterdam (Netherlands)", cc: "NL", lat: 52.37, lon: 4.89 },
  { label: "London (United Kingdom)", cc: "GB", lat: 51.51, lon: -0.13 },
  { label: "Paris (France)", cc: "FR", lat: 48.86, lon: 2.35 },
  { label: "Stockholm (Sweden)", cc: "SE", lat: 59.33, lon: 18.07 },
  { label: "Istanbul (Turkey)", cc: "TR", lat: 41.01, lon: 28.97 },
  { label: "Singapore (Singapore)", cc: "SG", lat: 1.35, lon: 103.82 },
  { label: "Tokyo (Japan)", cc: "JP", lat: 35.68, lon: 139.76 },
  { label: "New York (United States)", cc: "US", lat: 40.71, lon: -74.0 },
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
            {(nodes ?? []).map((n) => {
              const regionName = getCountryName(n.country_code);
              return (
                <div
                  key={n.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[#6E6E6E]/25 bg-[#161616] px-4 py-3.5 hover-lift"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <CountryFlag code={n.country_code} size="lg" />
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#FDFDFD] truncate">
                          {n.name}
                        </span>
                        <Badge tone={n.status === "online" ? "blue" : "orange"}>
                          {formatLabel(n.status)}
                        </Badge>
                        {n.is_local && <Badge tone="grey">Primary</Badge>}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                        <span className="font-mono text-[#FDFDFD]/85">
                          {n.address}:{n.api_port}
                        </span>
                        {regionName && (
                          <span className="inline-flex items-center gap-1 text-[#FDFDFD]/75">
                            <MapPin className="h-3 w-3 text-[#007BB5] shrink-0" strokeWidth={2} />
                            <span>{regionName}</span>
                            {n.country_code && (
                              <span className="font-mono text-[#6E6E6E]">
                                ({n.country_code.toUpperCase()})
                              </span>
                            )}
                          </span>
                        )}
                        {n.last_seen_at && (
                          <span className="font-mono text-[#6E6E6E]">
                            · {new Date(n.last_seen_at).toLocaleTimeString()}
                          </span>
                        )}
                      </div>
                      {!n.is_local &&
                        ((n.cpu_percent ?? 0) > 0 ||
                          (n.memory_used_bytes ?? 0) > 0 ||
                          (n.active_connections ?? 0) > 0) && (
                          <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#6E6E6E]">
                            <span>CPU {(n.cpu_percent ?? 0).toFixed(1)}%</span>
                            <span>RAM {formatBytes(n.memory_used_bytes ?? 0)}</span>
                            <span>{n.active_connections ?? 0} Conns</span>
                          </div>
                        )}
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
              );
            })}
          </div>
        </Card>
      </motion.div>
    </motion.div>
  );
}
