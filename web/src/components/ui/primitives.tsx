import { cva, type VariantProps } from "class-variance-authority";
import { AlertTriangle, X } from "lucide-react";
import { AnimatePresence, motion, type HTMLMotionProps } from "motion/react";
import type { HTMLAttributes, InputHTMLAttributes } from "react";
import { EASE_OUT, SPRING_TACTILE } from "@/lib/motion";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-[background-color,color,opacity] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007BB5] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1D1D1D] disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none border-0",
  {
    variants: {
      variant: {
        primary: "bg-[#007BB5] text-[#FDFDFD] hover:bg-[#0D8CC7]",
        secondary: "bg-[#6E6E6E] text-[#FDFDFD] hover:bg-[#7D7D7D]",
        ghost: "bg-transparent text-[#FDFDFD]/75 hover:text-[#FDFDFD] hover:bg-[#242424]",
        danger: "bg-[#F08700] text-[#1D1D1D] font-semibold hover:bg-[#FF9614]",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-9 px-4",
        lg: "h-10 px-5",
        icon: "h-8 w-8 p-0 bg-transparent hover:bg-[#242424]",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends Omit<HTMLMotionProps<"button">, "ref">,
    VariantProps<typeof buttonVariants> {}

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      transition={SPRING_TACTILE}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-[#6E6E6E]/25 bg-[#242424] text-[#FDFDFD]",
        className,
      )}
      {...props}
    />
  );
}

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-0.5 text-xs font-medium border-0",
  {
    variants: {
      tone: {
        blue: "bg-[#007BB5] text-[#FDFDFD]",
        grey: "bg-[#6E6E6E] text-[#FDFDFD]",
        orange: "bg-[#F08700] text-[#1D1D1D] font-semibold",
      },
    },
    defaultVariants: {
      tone: "grey",
    },
  },
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "flex h-10 w-full rounded-lg border border-[#6E6E6E]/40 bg-[#161616] px-3 py-2 text-sm text-[#FDFDFD] placeholder:text-[#6E6E6E] transition-[border-color,box-shadow] duration-150 focus:border-[#007BB5] focus:outline-none focus:ring-2 focus:ring-[#007BB5]/30 disabled:opacity-45",
        className,
      )}
      {...props}
    />
  );
}

export function InlineAlert({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss?: () => void;
}) {
  return (
    <AnimatePresence initial={false}>
      {message && (
        <motion.div
          role="alert"
          initial={{ opacity: 0, y: -6, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.97 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          className="flex items-start justify-between gap-3 rounded-lg bg-[#F08700] px-3.5 py-2.5 text-xs font-medium text-[#1D1D1D]"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#1D1D1D] mt-0.5" strokeWidth={2} />
            <span className="leading-relaxed">{message}</span>
          </div>
          {onDismiss && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={onDismiss}
              className="text-[#1D1D1D]/80 hover:text-[#1D1D1D] cursor-pointer border-0 bg-transparent"
              aria-label="Dismiss alert"
            >
              <X className="h-3.5 w-3.5" />
            </motion.button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
