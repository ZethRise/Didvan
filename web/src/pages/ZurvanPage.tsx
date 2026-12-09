import { useAutoAnimate } from "@formkit/auto-animate/react";
import { useQuery } from "@tanstack/react-query";
import { KeyRound, Radar, Stethoscope } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { toast } from "sonner";
import { CopyableField } from "@/components/ui/origin-inputs";
import { Badge, Button, Card, InlineAlert, Input } from "@/components/ui/primitives";
import { api, type CliCommandOutput } from "@/lib/api";
import { STAGGER_CONTAINER, STAGGER_ITEM } from "@/lib/motion";
import { formatLabel } from "@/lib/utils";

export function ZurvanPage() {
  const { data: status } = useQuery({
    queryKey: ["zurvan-status"],
    queryFn: api.zurvanStatus,
    refetchInterval: 5000,
  });

  const [doctorOut, setDoctorOut] = useState<CliCommandOutput | null>(null);
  const [keygenOut, setKeygenOut] = useState<CliCommandOutput | null>(null);
  const [realityTarget, setRealityTarget] = useState("www.cloudflare.com:443");
  const [realityOut, setRealityOut] = useState<CliCommandOutput | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toolError, setToolError] = useState<string | null>(null);
  const [keysParent] = useAutoAnimate();

  const runTool = async (
    name: string,
    fn: () => Promise<CliCommandOutput>,
    setter: (out: CliCommandOutput) => void,
  ) => {
    setBusy(name);
    setToolError(null);
    try {
      const out = await fn();
      setter(out);
      toast.success(`${name} completed in ${out.duration_ms}ms`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : `${name} failed`;
      setToolError(msg);
      toast.error(msg);
    } finally {
      setBusy(null);
    }
  };

  return (
    <motion.div
      variants={STAGGER_CONTAINER}
      initial="hidden"
      animate="show"
      className="space-y-5"
    >
      <motion.div variants={STAGGER_ITEM} className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#FDFDFD]">
            Zurvan Core Diagnostics
          </h1>
          <p className="text-xs text-[#6E6E6E]">
            Native CLI bridge to <span className="font-mono text-[#FDFDFD]/80">{status?.binary_path ?? "zurvan"}</span>
          </p>
        </div>
        <Badge tone={status?.supervisor_state === "running" ? "blue" : "orange"}>
          {formatLabel(status?.supervisor_state ?? "unknown")}
        </Badge>
      </motion.div>

      <InlineAlert message={toolError} onDismiss={() => setToolError(null)} />

      <motion.div variants={STAGGER_ITEM} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-7 p-5 space-y-3 hover-lift">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Stethoscope className="h-4 w-4 text-[#007BB5]" strokeWidth={1.75} />
              Host Offloads (`zurvan doctor`)
            </div>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy === "doctor"}
              onClick={() => runTool("doctor", api.zurvanDoctor, setDoctorOut)}
            >
              {busy === "doctor" ? "Probing..." : "Run Doctor"}
            </Button>
          </div>
          <pre className="rounded-lg border border-[#6E6E6E]/30 bg-[#161616] p-3.5 text-xs font-mono text-[#FDFDFD]/90 overflow-x-auto max-h-72 whitespace-pre-wrap">
            {doctorOut
              ? doctorOut.stdout || doctorOut.stderr || "No output returned."
              : "Run doctor to inspect Linux splice, kTLS, io_uring, BBR, IPv6, and hardware crypto."}
          </pre>
        </Card>

        <Card className="lg:col-span-5 p-5 space-y-3 hover-lift">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-medium">
              <KeyRound className="h-4 w-4 text-[#007BB5]" strokeWidth={1.75} />
              Credential Workshop
            </div>
            <Button
              size="sm"
              disabled={busy === "keygen"}
              onClick={() => runTool("keygen", api.zurvanKeygen, setKeygenOut)}
            >
              {busy === "keygen" ? "Generating..." : "Generate Keys"}
            </Button>
          </div>
          <div ref={keysParent} className="space-y-2.5 max-h-72 overflow-y-auto pe-1">
            {keygenOut ? (
              keygenOut.stdout
                .split("\n")
                .map((line) => line.trim())
                .filter((line) => line.includes(":"))
                .map((line, i) => {
                  const idx = line.indexOf(":");
                  const k = line.slice(0, idx).trim();
                  const v = line.slice(idx + 1).trim();
                  return <CopyableField key={`${k}-${i}`} label={k} value={v} />;
                })
            ) : (
              <div className="rounded-lg border border-[#6E6E6E]/25 bg-[#161616] p-3.5 text-xs text-[#6E6E6E] leading-relaxed">
                Generate fresh UUID, X25519 REALITY keypairs, shortIds, WireGuard keys, ML-KEM-768,
                and Shadowsocks 2022 PSKs.
              </div>
            )}
          </div>
        </Card>
      </motion.div>

      <motion.div variants={STAGGER_ITEM}>
        <Card className="p-5 space-y-3 hover-lift">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Radar className="h-4 w-4 text-[#F08700]" strokeWidth={1.75} />
              REALITY Camouflage Prober
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Input
                value={realityTarget}
                onChange={(e) => setRealityTarget(e.target.value)}
                placeholder="www.example.com:443"
                className="font-mono text-xs sm:w-64"
              />
              <Button
                size="sm"
                variant="secondary"
                disabled={busy === "reality"}
                onClick={() =>
                  runTool(
                    "reality-check",
                    () => api.zurvanRealityCheck(realityTarget),
                    setRealityOut,
                  )
                }
              >
                {busy === "reality" ? "Probing..." : "Probe Target"}
              </Button>
            </div>
          </div>
          {realityOut && (
            <pre className="rounded-lg border border-[#6E6E6E]/30 bg-[#161616] p-3.5 text-xs font-mono text-[#FDFDFD]/90 overflow-x-auto max-h-56 whitespace-pre-wrap">
              {realityOut.stdout || realityOut.stderr}
            </pre>
          )}
        </Card>
      </motion.div>
    </motion.div>
  );
}
