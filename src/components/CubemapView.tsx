import CanvasView from './CanvasView';

interface FaceGridProps {
  rgbaFaces: { rgba: Uint8Array; w: number; h: number; label: string }[] | null;
}

/** Shows cubemap faces (6) in a 3x2 grid. */
export default function CubemapView({ rgbaFaces }: FaceGridProps) {
  if (!rgbaFaces) return <div className="canvas-empty">—</div>;
  return (
    <div className="cube-grid">
      {rgbaFaces.map((f, i) => (
        <CanvasView key={i} rgba={f.rgba} width={f.w} height={f.h} label={f.label} className="cube-cell" />
      ))}
    </div>
  );
}
