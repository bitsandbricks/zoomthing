import { useEffect, useRef, useState } from 'react';
import { CANVAS_H, CANVAS_W } from '../design/tokens';
import { Slide } from './Slide';
import type { SlideProps } from './Slide';

/** Scales the fixed 1920x1080 canvas to fit the available box (plan §5), centered. */
export function ScaledSlide(props: SlideProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      setScale(Math.min(r.width / CANVAS_W, r.height / CANVAS_H));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: CANVAS_W,
          height: CANVAS_H,
          transform: `translate(-50%, -50%) scale(${scale})`,
          transformOrigin: 'center center',
        }}
      >
        <Slide {...props} />
      </div>
    </div>
  );
}
