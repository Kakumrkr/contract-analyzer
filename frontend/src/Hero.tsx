import { useEffect, useRef, useState } from "react";
import Pleat, { useGlide } from "./Pleat";

const TRAVEL = 150;

/** One real sentence with one real word folded out of it. */
export default function Hero() {
  const [target, setTarget] = useState(0);
  const [held, setHeld] = useState<number | null>(null);
  const drag = useRef({ y: 0, from: 0, moved: false });
  const glide = useGlide(target);
  const open = held ?? glide;
  const seen = target === 1;

  useEffect(() => {
    // Lift the crease once so it is clear the sheet can move
    const lift = setTimeout(() => setTarget((t) => t || 0.16), 900);
    const drop = setTimeout(() => setTarget((t) => (t === 0.16 ? 0 : t)), 1700);
    return () => {
      clearTimeout(lift);
      clearTimeout(drop);
    };
  }, []);

  return (
    <section className="hero">
      <h1>
        Every word below is in the contract.{" "}
        <span>The contract says the opposite.</span>
      </h1>
      <div
        className={"sheet big" + (held === null ? "" : " held")}
        onPointerDown={(e) => {
          if ((e.target as Element).closest("button")) return;
          drag.current = { y: e.clientY, from: open, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
          setHeld(open);
        }}
        onPointerMove={(e) => {
          if (held === null) return;
          const move = (e.clientY - drag.current.y) / TRAVEL;
          if (Math.abs(move) > 0.04) drag.current.moved = true;
          setHeld(Math.min(1, Math.max(0, drag.current.from + move)));
        }}
        onPointerUp={() => {
          if (held === null) return;
          const next = drag.current.moved ? held > 0.35 : target !== 1;
          setTarget(next ? 1 : 0);
          setHeld(null);
        }}
        onPointerCancel={() => setHeld(null)}
      >
        <p className="edge above">
          <i>4.2</i> The cap does
        </p>
        <Pleat open={open}>
          <p>not</p>
        </Pleat>
        <p className="edge below">
          apply to Client’s liability for IP infringement claims.
        </p>
        <button
          className="pull"
          aria-expanded={seen}
          style={{ marginTop: open * 20 }}
          onClick={() => setTarget(seen ? 0 : 1)}
        >
          {seen ? "Fold it back" : "Pull it open"}
        </button>
      </div>
      <div className="under">
        <p aria-live="polite">
          {seen ? (
            <>
              One word was folded away. A normal search would still call that
              quote genuine, because each piece of it is on page 2.
            </>
          ) : (
            <>
              A model, or a person in a hurry, can quote a clause word for word
              and drop the part that matters behind three dots.
            </>
          )}
        </p>
        <p>
          <b>Crease</b> finds a quote in the contract, then opens up everything
          the quote left out.
        </p>
      </div>
    </section>
  );
}
