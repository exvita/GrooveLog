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
  size: number;
  vx: number;
  vy: number;
  alpha: number;
  phase: number;
  rotation: number;
  vRot: number;
  variant: number;
  color: string;
}

const SNOW_COLORS_DARK = ["#F8FAFC", "#E2E8F0", "#CBD5E1"];
const SNOW_COLORS_LIGHT = ["#64748B", "#94A3B8", "#475569"];

const PEGASUS_COLORS_DARK = ["#FDE68A", "#FBBF24", "#FCA5A5"];
const PEGASUS_COLORS_LIGHT = ["#B45309", "#C8231C", "#D97706"];

/**
 * Draws 4 distinct 6-petaled / 6-branched crystalline snowflake geometries centered at (0,0).
 */
function drawSixPetalSnowflake(
  ctx: CanvasRenderingContext2D,
  r: number,
  variant: number,
  color: string
) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(0.85, r * 0.16);

  if (variant === 0) {
    // Classic 6-branch dendrite crystal with crisp chevron barbs
    for (let k = 0; k < 6; k++) {
      ctx.save();
      ctx.rotate((k * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -r);
      // Outer barb
      ctx.moveTo(0, -r * 0.62);
      ctx.lineTo(-r * 0.24, -r * 0.82);
      ctx.moveTo(0, -r * 0.62);
      ctx.lineTo(r * 0.24, -r * 0.82);
      // Inner barb
      ctx.moveTo(0, -r * 0.34);
      ctx.lineTo(-r * 0.16, -r * 0.48);
      ctx.moveTo(0, -r * 0.34);
      ctx.lineTo(r * 0.16, -r * 0.48);
      ctx.stroke();
      ctx.restore();
    }
  } else if (variant === 1) {
    // 6-petal rounded flower crystal
    for (let k = 0; k < 6; k++) {
      ctx.save();
      ctx.rotate((k * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.16);
      ctx.quadraticCurveTo(r * 0.26, -r * 0.56, 0, -r);
      ctx.quadraticCurveTo(-r * 0.26, -r * 0.56, 0, -r * 0.16);
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  } else if (variant === 2) {
    // Hexagonal ring + 6 tipped crystal rays
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const ang = (k * Math.PI) / 3;
      const hx = Math.sin(ang) * r * 0.42;
      const hy = -Math.cos(ang) * r * 0.42;
      if (k === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.stroke();

    for (let k = 0; k < 6; k++) {
      ctx.save();
      ctx.rotate((k * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.22);
      ctx.lineTo(0, -r);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, -r, r * 0.11, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else {
    // 6-pointed star rosette with fine midribs
    ctx.beginPath();
    for (let k = 0; k < 12; k++) {
      const ang = (k * Math.PI) / 6;
      const rad = k % 2 === 0 ? r : r * 0.38;
      const px = Math.sin(ang) * rad;
      const py = -Math.cos(ang) * rad;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }
}

/**
 * Draws a graceful flying winged horse (飞马 / Pegasus) silhouette facing right.
 */
function drawFlyingPegasus(
  ctx: CanvasRenderingContext2D,
  scale: number,
  wingFlap: number,
  color: string
) {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Flowing tail
  ctx.lineWidth = 0.14;
  ctx.beginPath();
  ctx.moveTo(-0.52, -0.05);
  ctx.quadraticCurveTo(-0.98, -0.25 + wingFlap * 0.08, -1.16, 0.06);
  ctx.stroke();

  // Body + arched neck + head silhouette
  ctx.beginPath();
  ctx.moveTo(-0.54, 0.04); // rump
  ctx.quadraticCurveTo(-0.1, -0.14, 0.28, -0.12); // back to shoulders
  ctx.quadraticCurveTo(0.46, -0.36, 0.62, -0.54); // arched neck
  ctx.lineTo(0.84, -0.44); // muzzle
  ctx.lineTo(0.79, -0.34); // jaw
  ctx.quadraticCurveTo(0.58, -0.32, 0.45, -0.02); // chest
  ctx.quadraticCurveTo(0.05, 0.16, -0.54, 0.04); // belly
  ctx.closePath();
  ctx.fill();

  // Ear
  ctx.beginPath();
  ctx.moveTo(0.6, -0.54);
  ctx.lineTo(0.64, -0.66);
  ctx.lineTo(0.69, -0.51);
  ctx.closePath();
  ctx.fill();

  // Galloping legs
  ctx.lineWidth = 0.11;
  ctx.beginPath();
  // Front stretched leg
  ctx.moveTo(0.36, 0.02);
  ctx.quadraticCurveTo(0.62, 0.12, 0.82, 0.02);
  // Front tucked leg
  ctx.moveTo(0.28, 0.06);
  ctx.lineTo(0.5, 0.24);
  // Hind stretched leg
  ctx.moveTo(-0.42, 0.06);
  ctx.quadraticCurveTo(-0.72, 0.18, -0.9, 0.26);
  // Hind trailing leg
  ctx.moveTo(-0.34, 0.08);
  ctx.lineTo(-0.62, 0.34);
  ctx.stroke();

  // Animated feathered wings
  ctx.save();
  ctx.translate(0.06, -0.08);
  ctx.rotate(-0.35 + wingFlap * 0.45);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-0.32, -0.68, -0.82, -0.54);
  ctx.quadraticCurveTo(-0.56, -0.26, -0.42, -0.18);
  ctx.quadraticCurveTo(-0.22, -0.05, 0, 0);
  ctx.closePath();
  ctx.fill();

  // Secondary upper wing feather tip
  ctx.globalAlpha *= 0.72;
  ctx.beginPath();
  ctx.moveTo(-0.04, -0.04);
  ctx.quadraticCurveTo(-0.18, -0.56, -0.58, -0.68);
  ctx.quadraticCurveTo(-0.36, -0.34, -0.04, -0.04);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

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

    const isSnow = effectType === "snow";
    const colors = isSnow
      ? isDark
        ? SNOW_COLORS_DARK
        : SNOW_COLORS_LIGHT
      : isDark
        ? PEGASUS_COLORS_DARK
        : PEGASUS_COLORS_LIGHT;

    const count = isSnow
      ? prefersReduced
        ? 10
        : 20
      : prefersReduced
        ? 5
        : 9;

    const createParticle = (initial = false): Particle => {
      if (isSnow) {
        return {
          x: Math.random() * width,
          y: initial ? Math.random() * height : -18,
          size: 3.6 + Math.random() * 3.0,
          vx: (Math.random() - 0.5) * 0.24 * speedFactor,
          vy: (0.34 + Math.random() * 0.42) * speedFactor,
          alpha: isDark ? 0.24 + Math.random() * 0.22 : 0.2 + Math.random() * 0.18,
          phase: Math.random() * Math.PI * 2,
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.012 * speedFactor,
          variant: Math.floor(Math.random() * 4),
          color: colors[Math.floor(Math.random() * colors.length)],
        };
      }

      // Flying Pegasus: glides left-to-right with gentle upward lift
      return {
        x: initial ? Math.random() * width : -36,
        y: initial ? Math.random() * height : height * (0.2 + Math.random() * 0.78),
        size: 8.5 + Math.random() * 4.5,
        vx: (0.48 + Math.random() * 0.42) * speedFactor,
        vy: -(0.12 + Math.random() * 0.18) * speedFactor,
        alpha: isDark ? 0.22 + Math.random() * 0.16 : 0.18 + Math.random() * 0.14,
        phase: Math.random() * Math.PI * 2,
        rotation: -0.06 + (Math.random() - 0.5) * 0.08,
        vRot: 0,
        variant: 0,
        color: colors[Math.floor(Math.random() * colors.length)],
      };
    };

    const particles: Particle[] = Array.from({ length: count }, () =>
      createParticle(true)
    );

    let tick = 0;
    const render = () => {
      tick += 0.02 * speedFactor;
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        if (isSnow) {
          p.x += p.vx + Math.sin(tick + p.phase) * 0.2 * speedFactor;
          p.y += p.vy;
          p.rotation += p.vRot;

          if (p.y > height + 24 || p.x < -28 || p.x > width + 28) {
            particles[i] = createParticle(false);
            continue;
          }

          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          drawSixPetalSnowflake(ctx, p.size, p.variant, p.color);
          ctx.restore();
        } else {
          // Pegasus glide wave
          p.x += p.vx;
          p.y += p.vy + Math.sin(tick * 1.1 + p.phase) * 0.22 * speedFactor;

          if (p.x > width + 44 || p.y < -44) {
            particles[i] = createParticle(false);
            continue;
          }

          const wingFlap = Math.sin(tick * 3.4 + p.phase);
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation + Math.cos(tick * 1.1 + p.phase) * 0.04);
          drawFlyingPegasus(ctx, p.size, wingFlap, p.color);
          ctx.restore();
        }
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
