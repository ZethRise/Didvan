import { Globe2 } from "lucide-react";
import { cn } from "@/lib/utils";

const rawFlagModules = import.meta.glob<string>(
  "../../../node_modules/flag-icons/flags/4x3/*.svg",
  {
    eager: true,
    query: "?url",
    import: "default",
  },
);

const FLAG_URL_MAP: Record<string, string> = {};
for (const [path, url] of Object.entries(rawFlagModules)) {
  const match = /\/([a-z0-9-]+)\.svg$/i.exec(path);
  if (match?.[1]) {
    FLAG_URL_MAP[match[1].toLowerCase()] = url;
  }
}

const regionNames =
  typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

export function getCountryName(code?: string | null): string | null {
  const normalized = code?.trim().toUpperCase();
  if (!normalized || normalized.length !== 2) return null;
  try {
    return regionNames?.of(normalized) ?? normalized;
  } catch {
    return normalized;
  }
}

const SIZE_CLASSES = {
  sm: "h-[15px] w-5",
  md: "h-[21px] w-7",
  lg: "h-[27px] w-9",
} as const;

export function CountryFlag({
  code,
  size = "md",
  className,
}: {
  code?: string | null;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
}) {
  const normalized = code?.trim().toLowerCase() ?? "";
  const flagUrl = normalized ? FLAG_URL_MAP[normalized] : undefined;
  const label = getCountryName(code) ?? "Unknown Region";

  if (!flagUrl) {
    return (
      <span
        title={label}
        aria-label={label}
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-[4px] border border-[#6E6E6E]/35 bg-[#1D1D1D] text-[#6E6E6E]",
          SIZE_CLASSES[size],
          className,
        )}
      >
        <Globe2 className="h-3.5 w-3.5" strokeWidth={1.75} />
      </span>
    );
  }

  return (
    <span
      title={label}
      className={cn(
        "inline-flex shrink-0 overflow-hidden rounded-[4px] border border-[#6E6E6E]/35 bg-[#1D1D1D]",
        SIZE_CLASSES[size],
        className,
      )}
    >
      <img
        src={flagUrl}
        alt={label}
        loading="lazy"
        decoding="async"
        className="h-full w-full object-cover saturate-[0.88] contrast-[1.04]"
      />
    </span>
  );
}
