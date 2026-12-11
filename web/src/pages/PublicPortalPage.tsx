import { useQuery } from "@tanstack/react-query";
import { Shield } from "lucide-react";
import { motion } from "motion/react";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { CopyableField } from "@/components/ui/origin-inputs";
import { Badge, Card, InlineAlert, Input } from "@/components/ui/primitives";
import { proxyApi } from "@/lib/api";
import { EASE_OUT } from "@/lib/motion";
import { formatBytes, formatLabel } from "@/lib/utils";

function applyResolverOverride(uri: string, customResolver: string): string {
  const clean = customResolver.trim();
  if (!clean || !uri.startsWith("dnst://")) return uri;
  const [withoutHash, hash] = uri.split("#");
  const [base, query] = withoutHash.split("?");
  const params = new URLSearchParams(query ?? "");
  params.set("resolvers", clean);
  return `${base}?${params.toString()}${hash ? `#${hash}` : ""}`;
}

export function PublicPortalPage({ token }: { token: string }) {
  const [customResolver, setCustomResolver] = useState("");
  const { data, isLoading, error } = useQuery({
    queryKey: ["public-portal", token],
    queryFn: () => proxyApi.publicPortal(token),
  });

  if (isLoading) {
    return (
      <div className="min-h-[100dvh] bg-[#1D1D1D] flex items-center justify-center p-6">
        <div className="h-32 w-full max-w-md rounded-xl bg-[#242424] animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-[100dvh] bg-[#1D1D1D] flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <InlineAlert message="Subscription link not found or revoked." />
        </div>
      </div>
    );
  }

  const pct =
    data.traffic_limit_bytes > 0
      ? Math.min((data.traffic_used_bytes / data.traffic_limit_bytes) * 100, 100)
      : 0;

  return (
    <div className="min-h-[100dvh] bg-[#1D1D1D] didvan-grid-bg px-4 py-10 flex justify-center">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: EASE_OUT }}
        className="w-full max-w-xl space-y-5"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-[#007BB5] flex items-center justify-center text-[#FDFDFD]">
              <Shield className="h-4 w-4" strokeWidth={2} />
            </div>
            <div>
              <div className="text-base font-semibold text-[#FDFDFD]">{data.username}</div>
              <div className="text-xs text-[#6E6E6E]">Zurvan Subscription Portal</div>
            </div>
          </div>
          <Badge tone={data.status === "active" ? "blue" : "orange"}>{data.status}</Badge>
        </div>

        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-[#6E6E6E]">Data usage</span>
            <span className="text-[#FDFDFD]">
              {formatBytes(data.traffic_used_bytes)} /{" "}
              {data.traffic_limit_bytes > 0 ? formatBytes(data.traffic_limit_bytes) : "Unlimited"}
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-[#161616] overflow-hidden border border-[#6E6E6E]/25">
            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: pct / 100 }}
              transition={{ duration: 0.35, ease: EASE_OUT }}
              className="h-full w-full origin-left rounded-full"
              style={{ backgroundColor: pct > 85 ? "#F08700" : "#007BB5" }}
            />
          </div>
          <div className="text-xs font-mono text-[#6E6E6E]">
            Expires: {data.expire_at ? new Date(data.expire_at).toLocaleString() : "Never"}
          </div>
        </Card>

        <Card className="p-5 space-y-4">
          <div className="flex justify-center rounded-xl bg-[#FDFDFD] p-4">
            <QRCodeSVG value={data.sub_url} size={184} bgColor="#FDFDFD" fgColor="#1D1D1D" />
          </div>
          <CopyableField label="Subscription URL" value={data.sub_url} />
          <div className="space-y-2.5 pt-2 border-t border-[#6E6E6E]/25">
            {data.uris.some((u) => u.uri.startsWith("dnst://")) && (
              <div className="space-y-1.5 pb-1">
                <label className="text-xs font-medium text-[#FDFDFD]/80">
                  Custom DNS Resolver Override (Optional)
                </label>
                <Input
                  value={customResolver}
                  onChange={(e) => setCustomResolver(e.target.value)}
                  placeholder="e.g. 8.8.8.8:53 or your local ISP DNS IP:53"
                  className="font-mono text-xs"
                />
              </div>
            )}
            {data.uris.map((item) => (
              <CopyableField
                key={item.tag}
                label={`${item.tag} (${formatLabel(item.protocol)})`}
                value={applyResolverOverride(item.uri, customResolver)}
              />
            ))}
          </div>
        </Card>
      </motion.div>
    </div>
  );
}
