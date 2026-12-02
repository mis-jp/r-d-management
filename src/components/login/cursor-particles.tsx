"use client";

import { useEffect, useRef } from "react";

/**
 * Plain circular motes in brand indigo, with faint links between nearby motes and back to the cursor,
 * like a network graph. Values mirror the brand accent used across the login page.
 */
const MOTE_RGB = "129,140,248";

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  seed: number;
  // Set each frame by the physics pass: normalized lifetime progress and current opacity.
  t: number;
  alpha: number;
};

const MAX_PARTICLES = 34;
const MAX_STEP_MS = 50;
// Mote-to-mote links and mote-to-cursor links, in CSS pixels.
const LINK_DIST = 120;
const POINTER_LINK_DIST = 170;

/**
 * A slow cloud of small circular motes that orbits the pointer, linked into a faint network.
 * Restrained on purpose: few items, soft glow, no bursts. Off for touch and reduced motion.
 */
export function CursorParticles() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const finePointer = window.matchMedia("(pointer: fine)").matches;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!finePointer || reduceMotion) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const particles: Particle[] = [];
    let pointerX = width / 2;
    let pointerY = height / 2;
    let prevX = pointerX;
    let prevY = pointerY;
    let pointerInside = false;
    let frame = 0;
    let last = performance.now();
    let elapsed = 0;

    const spawn = (count: number) => {
      for (let i = 0; i < count && particles.length < MAX_PARTICLES; i++) {
        const angle = Math.random() * Math.PI * 2;
        const radius = 6 + Math.random() * 10;
        particles.push({
          x: pointerX + Math.cos(angle) * radius,
          y: pointerY + Math.sin(angle) * radius,
          vx: (Math.random() - 0.5) * 18,
          vy: (Math.random() - 0.5) * 18,
          age: 0,
          life: 1.6 + Math.random() * 1.4,
          size: 0.9 + Math.random() * 0.6,
          seed: Math.random() * Math.PI * 2,
          t: 0,
          alpha: 0,
        });
      }
    };

    // Faint lines between nearby motes, and from the cursor to motes close to it.
    // Lines are drawn before the motes so the nodes sit on top.
    const drawLinks = () => {
      ctx.lineWidth = 0.6;
      ctx.lineCap = "round";
      const maxSq = LINK_DIST * LINK_DIST;
      for (let i = 0; i < particles.length; i++) {
        const a = particles[i];
        for (let j = i + 1; j < particles.length; j++) {
          const b = particles[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= maxSq) continue;
          const alpha = (1 - Math.sqrt(d2) / LINK_DIST) * Math.min(a.alpha, b.alpha) * 0.4;
          if (alpha < 0.01) continue;
          ctx.strokeStyle = `rgba(${MOTE_RGB},${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      if (!pointerInside) return;
      for (const p of particles) {
        const d = Math.hypot(p.x - pointerX, p.y - pointerY);
        if (d >= POINTER_LINK_DIST) continue;
        const alpha = (1 - d / POINTER_LINK_DIST) * p.alpha * 0.5;
        if (alpha < 0.01) continue;
        ctx.strokeStyle = `rgba(${MOTE_RGB},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(pointerX, pointerY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(MAX_STEP_MS, now - last) / 1000;
      last = now;
      elapsed += dt;
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";

      // Keep a gentle trickle while the pointer rests inside the window.
      if (pointerInside && particles.length < 10 && Math.random() < dt * 3) spawn(1);

      // 1. Physics and lifetime. Each mote's progress and opacity are stored for the passes below.
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.age += dt;
        if (p.age >= p.life) {
          particles.splice(i, 1);
          continue;
        }

        // Soft spring toward the pointer, a slow swirl for orbiting motion, and a little noise.
        const dx = pointerX - p.x;
        const dy = pointerY - p.y;
        const dist = Math.hypot(dx, dy) || 1;
        const swirl = 14 / (1 + dist / 40);
        p.vx += (dx * 1.1 - (dy / dist) * swirl + Math.sin(elapsed * 1.3 + p.seed) * 6) * dt;
        p.vy += (dy * 1.1 + (dx / dist) * swirl + Math.cos(elapsed * 1.1 + p.seed) * 6) * dt;
        const damping = Math.pow(0.9, dt * 60);
        p.vx *= damping;
        p.vy *= damping;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        // Fade in quickly, then fade out over the rest of the life.
        p.t = p.age / p.life;
        p.alpha = Math.min(1, p.t * 5) * (1 - p.t) * 0.7;
      }

      // 2. Network links.
      drawLinks();

      // 3. The motes themselves: a soft halo with a solid circular core.
      for (const p of particles) {
        const haloR = 9 * p.size;
        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, haloR);
        glow.addColorStop(0, `rgba(${MOTE_RGB},${(p.alpha * 0.45).toFixed(3)})`);
        glow.addColorStop(1, `rgba(${MOTE_RGB},0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x, p.y, haloR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(${MOTE_RGB},${p.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, (1.6 + 0.4 * (1 - p.t)) * p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = "source-over";
      frame = particles.length || pointerInside ? requestAnimationFrame(tick) : 0;
    };

    // Declared after tick so the move handler can (re)start the loop when it has stopped.
    const start = () => {
      if (!frame && !document.hidden) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };

    const onMove = (event: PointerEvent) => {
      prevX = pointerX;
      prevY = pointerY;
      pointerX = event.clientX;
      pointerY = event.clientY;
      pointerInside = true;
      const speed = Math.hypot(pointerX - prevX, pointerY - prevY);
      // Emit in proportion to movement so a still cursor holds a calm cloud.
      if (speed > 2) spawn(Math.min(2, Math.ceil(speed / 30)));
      start();
    };
    const onLeave = () => {
      pointerInside = false;
    };

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Above the glass so the blur doesn't smear the motes; pointer-events-none keeps every control clickable.
  return <canvas ref={canvasRef} aria-hidden className="pointer-events-none fixed inset-0 z-[15] size-full" />;
}
