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
  trail: Array<{ x: number; y: number }>;
}

interface BokehOrb {
  xFrac: number;
  yFrac: number;
  radius: number;
  phase: number;
  speed: number;
  color: string;
  maxAlpha: number;
}

interface GoldFleck {
  x: number;
  y: number;
  size: number;
  vx: number;
  vy: number;
  alpha: number;
  phase: number;
  rot: number;
  vRot: number;
  color: string;
}

const SNOW_COLORS_DARK = ["#FFFFFF", "#E2EFFA", "#BAE6FD", "#F8FAFC"];
const SNOW_COLORS_LIGHT = ["#5B8DBE", "#4A78A8", "#7BA7CC", "#6796C2"];

const BOKEH_COLORS_DARK = ["#F59E0B", "#EF4444", "#10B981", "#FDE68A"];
const BOKEH_COLORS_LIGHT = ["#D97706", "#DC2626", "#059669", "#93C5FD"];

const PEGASUS_COLORS_DARK = ["#FDE68A", "#FBBF24", "#FCA5A5"];
const PEGASUS_COLORS_LIGHT = ["#B87A14", "#C6281E", "#D97706"];

const GOLD_FLECK_DARK = ["#FDE68A", "#FBBF24", "#FB7185", "#F59E0B"];
const GOLD_FLECK_LIGHT = ["#C6281E", "#B88424", "#D97706", "#DC2626"];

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
  ctx.lineWidth = Math.max(0.9, r * 0.16);

  if (variant === 0) {
    for (let k = 0; k < 6; k++) {
      ctx.save();
      ctx.rotate((k * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -r);
      ctx.moveTo(0, -r * 0.62);
      ctx.lineTo(-r * 0.24, -r * 0.82);
      ctx.moveTo(0, -r * 0.62);
      ctx.lineTo(r * 0.24, -r * 0.82);
      ctx.moveTo(0, -r * 0.34);
      ctx.lineTo(-r * 0.16, -r * 0.48);
      ctx.moveTo(0, -r * 0.34);
      ctx.lineTo(r * 0.16, -r * 0.48);
      ctx.stroke();
      ctx.restore();
    }
  } else if (variant === 1) {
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
 * Draws a graceful flying winged horse (丙午天马 / Pegasus) silhouette facing right.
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

  ctx.lineWidth = 0.14;
  ctx.beginPath();
  ctx.moveTo(-0.52, -0.05);
  ctx.quadraticCurveTo(-0.98, -0.25 + wingFlap * 0.08, -1.16, 0.06);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-0.54, 0.04);
  ctx.quadraticCurveTo(-0.1, -0.14, 0.28, -0.12);
  ctx.quadraticCurveTo(0.46, -0.36, 0.62, -0.54);
  ctx.lineTo(0.84, -0.44);
  ctx.lineTo(0.79, -0.34);
  ctx.quadraticCurveTo(0.58, -0.32, 0.45, -0.02);
  ctx.quadraticCurveTo(0.05, 0.16, -0.54, 0.04);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0.6, -0.54);
  ctx.lineTo(0.64, -0.66);
  ctx.lineTo(0.69, -0.51);
  ctx.closePath();
  ctx.fill();

  ctx.lineWidth = 0.11;
  ctx.beginPath();
  ctx.moveTo(0.36, 0.02);
  ctx.quadraticCurveTo(0.62, 0.12, 0.82, 0.02);
  ctx.moveTo(0.28, 0.06);
  ctx.lineTo(0.5, 0.24);
  ctx.moveTo(-0.42, 0.06);
  ctx.quadraticCurveTo(-0.72, 0.18, -0.9, 0.26);
  ctx.moveTo(-0.34, 0.08);
  ctx.lineTo(-0.62, 0.34);
  ctx.stroke();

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

function drawFourPointSpark(
  ctx: CanvasRenderingContext2D,
  r: number,
  color: string
) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(r * 0.18, -r * 0.18, r, 0);
  ctx.quadraticCurveTo(r * 0.18, r * 0.18, 0, r);
  ctx.quadraticCurveTo(-r * 0.18, r * 0.18, -r, 0);
  ctx.quadraticCurveTo(-r * 0.18, -r * 0.18, 0, -r);
  ctx.closePath();
  ctx.fill();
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

    const bokehColors = isDark ? BOKEH_COLORS_DARK : BOKEH_COLORS_LIGHT;
    const bokehOrbs: BokehOrb[] = isSnow
      ? [
          { xFrac: 0.12, yFrac: 0.14, radius: 48, phase: 0.2, speed: 0.7, color: bokehColors[0], maxAlpha: isDark ? 0.11 : 0.055 },
          { xFrac: 0.86, yFrac: 0.18, radius: 56, phase: 1.8, speed: 0.55, color: bokehColors[1], maxAlpha: isDark ? 0.09 : 0.045 },
          { xFrac: 0.28, yFrac: 0.38, radius: 38, phase: 3.1, speed: 0.85, color: bokehColors[2], maxAlpha: isDark ? 0.08 : 0.045 },
          { xFrac: 0.74, yFrac: 0.62, radius: 52, phase: 4.4, speed: 0.6, color: bokehColors[3], maxAlpha: isDark ? 0.09 : 0.05 },
          { xFrac: 0.15, yFrac: 0.78, radius: 44, phase: 2.5, speed: 0.75, color: bokehColors[0], maxAlpha: isDark ? 0.09 : 0.045 },
          { xFrac: 0.9, yFrac: 0.84, radius: 40, phase: 5.0, speed: 0.65, color: bokehColors[2], maxAlpha: isDark ? 0.08 : 0.04 },
        ]
      : [
          { xFrac: 0.16, yFrac: 0.16, radius: 54, phase: 0.6, speed: 0.65, color: isDark ? "#F46A50" : "#C6281E", maxAlpha: isDark ? 0.09 : 0.045 },
          { xFrac: 0.84, yFrac: 0.22, radius: 50, phase: 2.3, speed: 0.55, color: isDark ? "#EAB34D" : "#D97706", maxAlpha: isDark ? 0.1 : 0.05 },
          { xFrac: 0.82, yFrac: 0.76, radius: 48, phase: 4.1, speed: 0.7, color: isDark ? "#F46A50" : "#B88424", maxAlpha: isDark ? 0.08 : 0.04 },
        ];

    const count = isSnow
      ? prefersReduced
        ? 12
        : 24
      : prefersReduced
        ? 4
        : 7;

    const createParticle = (initial = false): Particle => {
      if (isSnow) {
        const size = 3.4 + Math.random() * 3.8;
        // Larger flakes drift slightly slower for natural depth parallax
        const speedDepth = size > 5.5 ? 0.75 : 1.05;
        return {
          x: Math.random() * width,
          y: initial ? Math.random() * height : -18,
          size,
          vx: (Math.random() - 0.5) * 0.24 * speedFactor,
          vy: (0.3 + Math.random() * 0.42) * speedDepth * speedFactor,
          alpha: isDark ? 0.28 + Math.random() * 0.26 : 0.22 + Math.random() * 0.22,
          phase: Math.random() * Math.PI * 2,
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.012 * speedFactor,
          variant: Math.floor(Math.random() * 4),
          color: colors[Math.floor(Math.random() * colors.length)],
          trail: [],
        };
      }

      return {
        x: initial ? Math.random() * width : -36,
        y: initial ? Math.random() * height : height * (0.2 + Math.random() * 0.75),
        size: 8.8 + Math.random() * 4.2,
        vx: (0.5 + Math.random() * 0.4) * speedFactor,
        vy: -(0.12 + Math.random() * 0.18) * speedFactor,
        alpha: isDark ? 0.24 + Math.random() * 0.16 : 0.2 + Math.random() * 0.14,
        phase: Math.random() * Math.PI * 2,
        rotation: -0.06 + (Math.random() - 0.5) * 0.08,
        vRot: 0,
        variant: 0,
        color: colors[Math.floor(Math.random() * colors.length)],
        trail: [],
      };
    };

    const fleckColors = isDark ? GOLD_FLECK_DARK : GOLD_FLECK_LIGHT;
    const fleckCount = !isSnow ? (prefersReduced ? 5 : 12) : 0;
    const createGoldFleck = (initial = false): GoldFleck => ({
      x: Math.random() * width,
      y: initial ? Math.random() * height : -12,
      size: 2.2 + Math.random() * 2.6,
      vx: (Math.random() - 0.4) * 0.22 * speedFactor,
      vy: (0.24 + Math.random() * 0.34) * speedFactor,
      alpha: isDark ? 0.22 + Math.random() * 0.22 : 0.18 + Math.random() * 0.16,
      phase: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI,
      vRot: (Math.random() - 0.5) * 0.025 * speedFactor,
      color: fleckColors[Math.floor(Math.random() * fleckColors.length)],
    });

    const particles: Particle[] = Array.from({ length: count }, () =>
      createParticle(true)
    );
    const goldFlecks: GoldFleck[] = Array.from({ length: fleckCount }, () =>
      createGoldFleck(true)
    );

    let tick = 0;
    let frameCounter = 0;
    const render = () => {
      tick += 0.02 * speedFactor;
      frameCounter += 1;
      ctx.clearRect(0, 0, width, height);

      // Soft ambient bokeh orbs (warm Christmas lights or lantern glow)
      for (const orb of bokehOrbs) {
        const pulse = 0.55 + 0.45 * Math.sin(tick * orb.speed + orb.phase);
        const cx = orb.xFrac * width;
        const cy = orb.yFrac * height;
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, orb.radius);
        grad.addColorStop(0, orb.color);
        grad.addColorStop(1, "transparent");
        ctx.save();
        ctx.globalAlpha = orb.maxAlpha * pulse;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, orb.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Gold leaf & auspicious sparks for Lunar Horse Year
      for (let i = 0; i < goldFlecks.length; i++) {
        const f = goldFlecks[i];
        f.x += f.vx + Math.sin(tick + f.phase) * 0.16 * speedFactor;
        f.y += f.vy;
        f.rot += f.vRot;
        if (f.y > height + 16 || f.x < -20 || f.x > width + 20) {
          goldFlecks[i] = createGoldFleck(false);
          continue;
        }
        const twinkle = 0.65 + 0.35 * Math.sin(tick * 2.2 + f.phase);
        ctx.save();
        ctx.globalAlpha = f.alpha * twinkle;
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        drawFourPointSpark(ctx, f.size, f.color);
        ctx.restore();
      }

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        if (isSnow) {
          p.x += p.vx + Math.sin(tick + p.phase) * 0.22 * speedFactor;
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
          p.x += p.vx;
          p.y += p.vy + Math.sin(tick * 1.1 + p.phase) * 0.22 * speedFactor;

          if (frameCounter % 6 === 0) {
            p.trail.unshift({ x: p.x - p.size * 0.75, y: p.y + p.size * 0.08 });
            if (p.trail.length > 4) p.trail.pop();
          }

          if (p.x > width + 48 || p.y < -48) {
            particles[i] = createParticle(false);
            continue;
          }

          // Gilded stardust trail behind Pegasus
          for (let tIdx = 0; tIdx < p.trail.length; tIdx++) {
            const pt = p.trail[tIdx];
            const fade = (1 - (tIdx + 1) / (p.trail.length + 1)) * 0.55;
            ctx.save();
            ctx.globalAlpha = p.alpha * fade;
            ctx.translate(pt.x, pt.y);
            drawFourPointSpark(ctx, Math.max(1.4, p.size * 0.22 * (1 - tIdx * 0.18)), p.color);
            ctx.restore();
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
