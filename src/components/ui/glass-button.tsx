import React from 'react'
import { cn } from '@/lib/utils'
import { VariantProps, cva } from "class-variance-authority";

const glassButtonVariants = cva(
  "relative isolate cursor-pointer rounded-full transition-all",
  {
    variants: {
      variant: {
        default: "",
        solid: "",
      },
      size: {
        default: "text-sm font-medium",
        sm: "text-xs font-medium",
        lg: "text-base font-medium",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

const glassButtonTextVariants = cva(
  "relative block select-none",
  {
    variants: {
      variant: {
        default: "",
        solid: "",
      },
      size: {
        default: "px-6 py-2.5",
        sm: "px-4 py-1.5",
        lg: "px-8 py-3.5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof glassButtonVariants> {
  dark?: boolean;
  contentClassName?: string;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, dark = true, size, variant, contentClassName, children, ...props }, ref) => {
    const isDarkDefault = dark && variant === "default";
    const isLightDefault = !dark && variant === "default";
    const isSolid = variant === "solid";

    return (
      <div className={cn("cursor-pointer rounded-full shrink-0", className)}>
        <button
          className={cn(
            "glass-button relative rounded-full transition-all duration-200",
            glassButtonVariants({ size }),
            // Dark default — glass
            isDarkDefault && "border border-white/[0.08] bg-white/[0.05] text-white/60 hover:bg-white/[0.1] hover:text-white/90 hover:border-white/[0.15]",
            // Light default — frosted glass
            isLightDefault && "border border-gray-300/60 bg-white/50 text-gray-600 hover:bg-white/70 hover:text-gray-900 hover:border-gray-400/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_1px_3px_rgba(0,0,0,0.05)]",
            // Solid — accent (both themes)
            isSolid && "border border-transparent bg-[#6C5CE7] text-white hover:brightness-110",
          )}
          ref={ref}
          {...props}
        >
          <span
            className={cn(
              glassButtonTextVariants({ variant, size }),
              contentClassName,
            )}
          >
            {children}
          </span>
        </button>
        {/* Glass shadow */}
        <div className={cn(
          "glass-button-shadow pointer-events-none absolute -inset-px -z-10 rounded-full transition-opacity duration-200",
          isDarkDefault && "shadow-[0_2px_12px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.04)] opacity-60",
          isLightDefault && "shadow-[0_2px_10px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] opacity-70",
          isSolid && "shadow-[0_0_20px_rgba(108,92,231,0.25)] opacity-80",
        )} />
      </div>
    );
  }
);

Button.displayName = 'Button';

export { Button, glassButtonVariants };
