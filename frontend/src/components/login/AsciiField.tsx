"use client";

/*
 * SRT-B&W ambient ASCII field: a slowly moving grid of DM Mono characters in
 * greys only. It is the design system's one piece of motion and its one
 * decoration, used to fill genuinely empty space such as the login screen.
 *
 * It exposes the same handle the login page used for the old vortex canvas,
 * so busy / failed / succeeded states still show: the field speeds up while a
 * sign-in is in flight, flickers once on failure, and runs out on success.
 */

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

export type AsciiMode = "wave" | "noise" | "orbit" | "rain";

export interface AsciiHandle {
  setBusy: (busy: boolean) => void;
  fail: () => void;
  /** Resolves when it is time to navigate away. */
  succeed: () => Promise<void>;
}

const RAMP = " .:-=+*#%@";

function hash(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

interface FieldState {
  cols: number;
  rows: number;
  drops: number[];
}

const FIELDS: Record<AsciiMode, (x: number, y: number, t: number, s: FieldState) => number> = {
  wave: (x, y, t) =>
    (Math.sin(x * 0.12 + t * 1.1) + Math.sin(y * 0.22 - t * 0.8) + Math.sin((x + y) * 0.07 + t * 0.5)) / 6 + 0.5,
  noise: (x, y, t) => {
    const v = noise(x * 0.08 + t * 0.3, y * 0.14 - t * 0.15) * 0.7 + noise(x * 0.2 - t * 0.2, y * 0.35 + t * 0.1) * 0.3;
    return v * v * 1.5;
  },
  orbit: (x, y, t, s) => {
    const dx = ((x - s.cols / 2) / s.cols) * 2, dy = ((y - s.rows / 2) / s.rows) * 2;
    const r = Math.sqrt(dx * dx + dy * dy), a = Math.atan2(dy, dx);
    return (0.5 + 0.5 * Math.sin(r * 14 - t * 2 + Math.sin(a * 3 + t) * 1.2)) * Math.max(0, 1 - r * 0.85);
  },
  rain: (x, y, _t, s) => {
    const d = s.drops[x] - y, len = s.rows * 0.6;
    if (d < 0 || d >= len) return 0;
    const v = 1 - d / len;
    return v * v;
  },
};

export const AsciiField = forwardRef<AsciiHandle, { mode?: AsciiMode; className?: string }>(
  function AsciiField({ mode = "orbit", className }, ref) {
    const hostRef = useRef<HTMLDivElement>(null);
    const preRef = useRef<HTMLPreElement>(null);
    const speedRef = useRef(1);
    const targetSpeedRef = useRef(1);

    useImperativeHandle(ref, () => ({
      setBusy(busy) {
        targetSpeedRef.current = busy ? 3 : 1;
      },
      fail() {
        const host = hostRef.current;
        if (!host) return;
        host.dataset.state = "fail";
        window.setTimeout(() => { if (host.dataset.state === "fail") delete host.dataset.state; }, 600);
      },
      succeed() {
        targetSpeedRef.current = 6;
        return new Promise((resolve) => window.setTimeout(resolve, 450));
      },
    }));

    useEffect(() => {
      const host = hostRef.current, pre = preRef.current;
      if (!host || !pre) return;
      const s: FieldState = { cols: 1, rows: 1, drops: [] };
      let t = 0, raf = 0, last = 0, visible = true;
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

      const measure = () => {
        const cs = getComputedStyle(pre);
        const fs = parseFloat(cs.fontSize) || 12;
        const lh = parseFloat(cs.lineHeight) || fs * 1.2;
        s.cols = Math.max(1, Math.ceil(host.clientWidth / (fs * 0.6)) + 1);
        s.rows = Math.max(1, Math.ceil(host.clientHeight / lh) + 1);
        s.drops = Array.from({ length: s.cols }, () => Math.random() * s.rows * 2 - s.rows);
      };
      const draw = () => {
        const f = FIELDS[mode] ?? FIELDS.wave;
        const n = RAMP.length - 1;
        const out: string[] = new Array(s.rows);
        for (let y = 0; y < s.rows; y++) {
          let line = "";
          for (let x = 0; x < s.cols; x++) {
            let v = f(x, y, t, s);
            v = v < 0 ? 0 : v > 1 ? 1 : v;
            line += RAMP.charAt(Math.round(v * n));
          }
          out[y] = line;
        }
        pre.textContent = out.join("\n");
      };
      const tick = (now: number) => {
        raf = requestAnimationFrame(tick);
        if (now - last < 50) return; // ~20 fps is plenty for text
        const dt = Math.min((now - last) / 1000, 0.1);
        last = now;
        speedRef.current += (targetSpeedRef.current - speedRef.current) * 0.15;
        t += dt * speedRef.current;
        if (mode === "rain") {
          for (let i = 0; i < s.cols; i++) {
            s.drops[i] += dt * speedRef.current * (8 + hash(i, 0) * 14);
            if (s.drops[i] - s.rows * 0.6 > s.rows) s.drops[i] = -Math.random() * s.rows;
          }
        }
        draw();
      };
      const start = () => {
        if (!raf && !reduce && visible && !document.hidden) {
          last = performance.now();
          raf = requestAnimationFrame(tick);
        }
      };
      const stop = () => {
        cancelAnimationFrame(raf);
        raf = 0;
      };

      measure();
      draw();
      const ro = new ResizeObserver(() => { measure(); draw(); });
      ro.observe(host);
      const io = new IntersectionObserver((e) => {
        visible = e[0].isIntersecting;
        if (visible) start(); else stop();
      });
      io.observe(host);
      const onVis = () => (document.hidden ? stop() : start());
      document.addEventListener("visibilitychange", onVis);
      start();

      return () => {
        stop();
        ro.disconnect();
        io.disconnect();
        document.removeEventListener("visibilitychange", onVis);
      };
    }, [mode]);

    return (
      <div ref={hostRef} className={className} aria-hidden="true">
        <pre ref={preRef} />
      </div>
    );
  },
);
