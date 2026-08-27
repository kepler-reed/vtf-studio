import { useEffect, useRef } from 'react';

interface CanvasViewProps {
  rgba: Uint8Array | null;
  width: number;
  height: number;
  label?: string;
  className?: string;
}

/** Renders an RGBA buffer to a <canvas> at 1:1 pixel density (browser downscales via CSS). */
export default function CanvasView({ rgba, width, height, label, className }: CanvasViewProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !rgba) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = ctx.createImageData(width, height);
    img.data.set(rgba);
    ctx.putImageData(img, 0, 0);
  }, [rgba, width, height]);

  if (!rgba) {
    return (
      <div className={"canvas-empty " + (className ?? '')}>
        <span>{label ?? '—'}</span>
      </div>
    );
  }

  return (
    <div className={"canvas-wrap " + (className ?? '')}>
      <canvas ref={ref} style={{ imageRendering: 'pixelated' }} />
      {label && <div className="canvas-label">{label}</div>}
    </div>
  );
}
