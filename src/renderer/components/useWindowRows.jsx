import React, { useLayoutEffect, useRef, useState } from 'react';

// Draws only the rows near the screen of a very long table; the rest is one empty spacer row above
// and one below, so the table still scrolls as one piece with every row in it (no pages).
// 2026-12-20: Market › Listings drew 11,000+ listings with inputs and buttons at once and the
// window took ~4 GB and lagged. Rows may differ in height: the average of the drawn rows is used.
const OVERSCAN = 40;
export function useWindowRows(count, guess = 40) {
  const ref = useRef(null); // the <tbody>, or an element around the table
  const height = useRef(guess);
  const [range, setRange] = useState([0, Math.min(count, 2 * OVERSCAN)]);
  useLayoutEffect(() => {
    let frame = 0;
    const calc = () => {
      frame = 0;
      const body = ref.current?.tagName === 'TBODY' ? ref.current : ref.current?.querySelector('tbody');
      if (!body) return;
      let sum = 0, n = 0;
      for (const tr of body.rows) if (!tr.classList.contains('wr-pad')) { sum += tr.offsetHeight; n += 1; }
      if (n && sum / n > 8) height.current = sum / n;
      const top = body.getBoundingClientRect().top;
      const h = height.current;
      const first = Math.max(0, Math.min(count, Math.floor(-top / h) - OVERSCAN));
      const last = Math.max(first, Math.min(count, Math.ceil((window.innerHeight - top) / h) + OVERSCAN));
      setRange(r => (r[0] === first && r[1] === last ? r : [first, last]));
    };
    const later = () => { if (!frame) frame = requestAnimationFrame(calc); };
    calc();
    document.addEventListener('scroll', later, { passive: true, capture: true });
    window.addEventListener('resize', later);
    return () => { document.removeEventListener('scroll', later, { capture: true }); window.removeEventListener('resize', later); cancelAnimationFrame(frame); };
  }, [count]);
  const first = Math.min(range[0], count), last = Math.min(Math.max(range[1], first), count);
  return { ref, first, last, top: first * height.current, bottom: (count - last) * height.current };
}

export function PadRow({ height, cols }) {
  return height > 0 ? <tr className="wr-pad" aria-hidden="true" style={{ height }}><td colSpan={cols} style={{ padding: 0, border: 0 }} /></tr> : null;
}
