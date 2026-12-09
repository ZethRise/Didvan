import { motion } from "motion/react";
import { EASE_OUT } from "@/lib/motion";

export function Sparkline({
  values,
  stroke = "#007BB5",
  height = 56,
}: {
  values: number[];
  stroke?: string;
  height?: number;
}) {
  if (values.length < 2) {
    return (
      <div
        className="flex items-center justify-center rounded-lg bg-[#161616] border border-[#6E6E6E]/20 text-xs text-[#6E6E6E] font-mono"
        style={{ height }}
      >
        Awaiting telemetry samples
      </div>
    );
  }

  const max = Math.max(...values, 1);
  const width = 280;
  const coords = values.map((val, i) => ({
    x: (i / (values.length - 1)) * width,
    y: height - (val / max) * (height - 10) - 5,
  }));
  const points = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const last = coords[coords.length - 1];

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible" style={{ height }}>
      <motion.polyline
        fill="none"
        stroke={stroke}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
        initial={{ pathLength: 0.7, opacity: 0.6 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.25, ease: EASE_OUT }}
      />
      {last && (
        <motion.circle
          cx={last.x}
          cy={last.y}
          r="3.2"
          fill={stroke}
          initial={{ scale: 0.8 }}
          animate={{ scale: [1, 1.35, 1] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
        />
      )}
    </svg>
  );
}
