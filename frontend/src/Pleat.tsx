import { useEffect, useRef, useState, type ReactNode } from "react";

/** Ease a value towards its target. Jumps when the reader prefers less motion. */
export function useGlide(target: number, from = target, ms = 900) {
  const [value, setValue] = useState(from);
  const now = useRef(from);
  useEffect(() => {
    const start = now.current;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const began = performance.now();
    let frame = requestAnimationFrame(function step(t) {
      const p = still ? 1 : Math.min(1, Math.max(0, (t - began) / ms));
      now.current = start + (target - start) * (1 - (1 - p) ** 4);
      setValue(now.current);
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, ms]);
  return value;
}

const EYE = 1100;

/**
 * A strip of paper folded back on itself. Closed, it takes no height and the lines
 * above and below read as one. Each half is hinged at its outer edge.
 */
export default function Pleat({
  open,
  children,
}: {
  open: number;
  children: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = content.current!;
    const watch = new ResizeObserver(() => setHeight(el.offsetHeight));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const angle = (1 - open) * 90;
  // How tall one half looks once it leans away, so the halves always meet
  const turned = (angle * Math.PI) / 180;
  const side = height / 2;
  const seen =
    (side * Math.cos(turned) * EYE) / (EYE + side * Math.sin(turned));
  const flat = open > 0.999; // one piece, so no seam shows on scaled screens
  const half = (turn: number) => ({
    height: flat ? height : side,
    transform: flat ? "none" : `perspective(${EYE}px) rotateX(${turn}deg)`,
  });
  const shade = (
    <span className="shade" style={{ opacity: (1 - open) * 0.75 }} />
  );
  return (
    <div
      className="pleat"
      aria-hidden={open < 0.02}
      style={{ height: 2 * seen }}
    >
      <div className="half upper" style={half(-angle)}>
        <div ref={content}>{children}</div>
        {shade}
      </div>
      {!flat && (
        <div className="half lower" style={half(angle)} aria-hidden="true">
          <div style={{ marginTop: -side }}>{children}</div>
          {shade}
        </div>
      )}
    </div>
  );
}
