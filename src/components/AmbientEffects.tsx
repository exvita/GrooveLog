import { useEffect, useRef } from "react";
import type { AmbientEffectType } from "../lib/theme";

interface AmbientEffectsProps {
  effectType: AmbientEffectType;
  enabled: boolean;
  isDark?: boolean;
}

interface Particle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  phase: number;
  rotation: number;
  vRot: number;
  color: string;
}

const DARK_PALETTES: Record<Exclude<AmbientEffectType, "none">, string[]> = {
  snow: ["#F8FAFC", "#E2E8F0", "#CBD5E1"],
  embers: ["#FBBF24", "#F59E0B", "#FCA5A5"],
  petals: ["#FBCFE8", "#F9A8D4", "#FCE7F3"],
  fireflies: ["#D9F99D", "#FDE047", "#A5F3FC"],
  leaves: ["#F59E0B", "#FB923C", "#FBBF24"],
};

const LIGHT_PALETTES: Record<Exclude<AmbientEffectType, "none">, string[]> = {
  snow: ["#64748B", "#94A3B8", "#475569"],
  embers: ["#D97706", "#EA580C", "#B45309"],
  petals: ["#EC4899", "#F472B6", "#DB2777"],
  fireflies: ["#65A30D", "#0284C7", "#CA8A04"],
  leaves: ["#B45309", "#C2410C", "#9A3412"],
};

export function AmbientEffects({
  effectType,
  enabled,
  isDark = false,
}: AmbientEffectsProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!enabled || effectType === "none") return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const speedFactor = prefersReduced ? 0.35 : 1;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const colors = isDark
      ? DARK_PALETTES[effectType]
      : LIGHT_PALETTES[effectType];
    // Ultra-restrained count modeled after Google Antigravity's quiet ambient snow
    const count = prefersReduced
      ? 10
      : effectType === "snow" || effectType === "fireflies"
        ? 20
        : 16;

    const createParticle = (randomY = false): Particle => {
      const isRising = effectType === "embers" || effectType === "fireflies";
      const startY = randomY
        ? Math.random() * height
        : isRising
          ? height + 12
          : -12;

      const baseAlpha = isDark ? 0.22 + Math.random() * 0.24 : 0.18 + Math.random() * 0.2;

      return {
        x: Math.random() * width,
        y: startY,
        r:
          effectType === "leaves"
            ? 2.2 + Math.random() * 1.6
            : effectType === "petals"
              ? 1.9 + Math.random() * 1.4
              : effectType === "embers"
                ? 1.2 + Math.random() * 1.1
                : 1.2 + Math.random() * 1.3,
        vx: (Math.random() - 0.5) * 0.22 * speedFactor,
        vy:
          (effectType === "embers"
            ? -(0.28 + Math.random() * 0.38)
            : effectType === "fireflies"
              ? -(0.12 + Math.random() * 0.22)
              : 0.34 + Math.random() * 0.42) * speedFactor,
        alpha: baseAlpha,
        phase: Math.random() * Math.PI * 2,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.015 * speedFactor,
        color: colors[Math.floor(Math.random() * colors.length)],
      };
    };

    const particles: Particle[] = Array.from({ length: count }, () =>
      createParticle(true)
    );

    let tick = 0;
    const render = () => {
      tick += 0.015 * speedFactor;
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx + Math.sin(tick + p.phase) * 0.18 * speedFactor;
        p.y += p.vy;
        p.rotation += p.vRot;

        const isRising = effectType === "embers" || effectType === "fireflies";
        if (
          (!isRising && p.y > height + 16) ||
          (isRising && p.y < -16) ||
          p.x < -20 ||
          p.x > width + 20
        ) {
          particles[i] = createParticle(false);
          continue;
        }

        const pulse =
          effectType === "fireflies" || effectType === "embers"
            ? 0.45 + 0.55 * Math.abs(Math.sin(tick * 1.3 + p.phase))
            : 1;

        ctx.save();
        ctx.globalAlpha = p.alpha * pulse;
        ctx.fillStyle = p.color;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);

        if (effectType === "petals" || effectType === "leaves") {
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r * 1.3, p.r * 0.65, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      animId = window.requestAnimationFrame(render);
    };

    animId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
      ctx.clearRect(0, 0, width, height);
    };
  }, [effectType, enabled, isDark]);

  if (!enabled || effectType === "none") return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-20"
    />
  );
}
