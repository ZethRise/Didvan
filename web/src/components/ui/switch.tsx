import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "@/lib/utils";

export function Switch({
  className,
  size = "default",
  ...props
}: SwitchPrimitive.Root.Props & {
  size?: "sm" | "default";
}) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      className={cn(
        "peer group/switch relative inline-flex shrink-0 cursor-pointer items-center rounded-full border-2 transition-[background-color,border-color] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] outline-none after:absolute after:-inset-x-2 after:-inset-y-2 focus-visible:ring-2 focus-visible:ring-[#007BB5]/50 data-[size=default]:h-5 data-[size=default]:w-11 data-[size=sm]:h-4 data-[size=sm]:w-8 data-checked:border-[#007BB5] data-checked:bg-[#007BB5] data-unchecked:border-[#6E6E6E]/45 data-unchecked:bg-[#161616] data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block rounded-full bg-[#FDFDFD] shadow-sm ring-0 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-data-[size=default]/switch:h-4 group-data-[size=default]/switch:w-6 group-data-[size=sm]/switch:h-3 group-data-[size=sm]/switch:w-4 data-checked:translate-x-[calc(100%-8px)] rtl:data-checked:-translate-x-[calc(100%-8px)] group-data-[size=sm]/switch:data-checked:translate-x-[calc(100%-4px)] rtl:group-data-[size=sm]/switch:data-checked:-translate-x-[calc(100%-4px)] data-unchecked:translate-x-0 rtl:data-unchecked:-translate-x-0"
      />
    </SwitchPrimitive.Root>
  );
}
