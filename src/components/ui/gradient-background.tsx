'use client';
import { useState, useEffect } from 'react';
import { cn } from '@/lib/utils';

type GradientBackgroundProps = React.HTMLAttributes<HTMLDivElement> & {
  dark?: boolean;
  duration?: number;
  overlay?: boolean;
  overlayOpacity?: number;
};

const DARK_GRADIENTS = [
  "linear-gradient(135deg, #0f1629 0%, #2d1b69 40%, #1a1035 70%, #0f1629 100%)",
  "linear-gradient(135deg, #0f1629 0%, #1b0e3a 25%, #2a1845 50%, #0d1528 80%, #0f1629 100%)",
  "linear-gradient(135deg, #10182d 0%, #1e1045 30%, #134e5e 60%, #10182d 100%)",
  "linear-gradient(135deg, #0f1629 0%, #301a5e 40%, #2a1545 70%, #0f1629 100%)",
  "linear-gradient(135deg, #111833 0%, #1a2855 30%, #2d1b69 60%, #111833 100%)",
];

const LIGHT_GRADIENTS = [
  "linear-gradient(135deg, #f0e6ff 0%, #ddd6f3 30%, #c3aed6 60%, #f0e6ff 100%)",
  "linear-gradient(135deg, #e8dff5 0%, #d4c5f9 25%, #b8a9e8 50%, #e8dff5 100%)",
  "linear-gradient(135deg, #e0f4ff 0%, #c5e8f7 30%, #a8d8ea 60%, #e0f4ff 100%)",
  "linear-gradient(135deg, #f5e6ff 0%, #e8c8f5 30%, #d4a5e8 60%, #f5e6ff 100%)",
  "linear-gradient(135deg, #e6f0ff 0%, #c5d8f5 30%, #a8bfe8 60%, #e6f0ff 100%)",
];

const DARK_BLOBS = [
  "bg-[#402fb5]/[0.15] blur-[120px]",
  "bg-[#cf30aa]/[0.1] blur-[100px]",
  "bg-[#6C5CE7]/[0.08] blur-[80px]",
];

const LIGHT_BLOBS = [
  "bg-[#6C5CE7]/[0.2] blur-[120px]",
  "bg-[#cf30aa]/[0.15] blur-[100px]",
  "bg-[#402fb5]/[0.12] blur-[80px]",
];

export function GradientBackground({
  children,
  className = '',
  dark = true,
  duration = 8000,
  overlay = false,
  overlayOpacity = 0,
  ...rest
}: GradientBackgroundProps) {
  const gradients = dark ? DARK_GRADIENTS : LIGHT_GRADIENTS;
  const blobs = dark ? DARK_BLOBS : LIGHT_BLOBS;
  const [active, setActive] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setActive((p) => (p + 1) % gradients.length);
    }, duration);
    return () => clearInterval(id);
  }, [gradients.length, duration]);

  const fadeTime = `${Math.max(duration / 3, 1500)}ms`;

  return (
    <div className={cn('relative overflow-hidden', className)} {...rest}>
      {/* Gradient layers — smooth crossfade */}
      {gradients.map((bg, i) => (
        <div
          key={i}
          className="absolute inset-0 transition-opacity ease-in-out"
          style={{
            background: bg,
            opacity: i === active ? 1 : 0,
            transitionDuration: fadeTime,
          }}
        />
      ))}

      {/* Glow accents */}
      <div className="pointer-events-none absolute inset-0">
        <div className={cn("absolute -top-32 -left-32 h-[400px] w-[400px] rounded-full", blobs[0])} />
        <div className={cn("absolute top-1/3 -right-16 h-[350px] w-[350px] rounded-full", blobs[1])} />
        <div className={cn("absolute bottom-0 left-1/4 h-[280px] w-[280px] rounded-full", blobs[2])} />
      </div>

      {/* Optional overlay */}
      {overlay && (
        <div className="absolute inset-0 bg-black" style={{ opacity: overlayOpacity }} />
      )}

      {/* Content */}
      {children && <div className="relative z-10">{children}</div>}
    </div>
  );
}
