import type { VMT } from '../lib/vmt/parser';
import { vmtValue } from '../lib/vmt/parser';

interface Props {
  vmt: VMT;
  t: (k: string) => string;
}

export default function VMTViewer({ vmt, t }: Props) {
  return (
    <div className="vmt-view">
      <div className="vmt-shader">
        <span className="vmt-shader-tag">SHADER</span>
        <code>{vmt.shader}</code>
      </div>

      {vmt.root.length > 0 && (
        <>
          <h4 className="vmt-sub">{t('vmt.values')}</h4>
          <div className="vmt-table">
            {vmt.root.map((v, i) => (
              <div className="vmt-row" key={i}>
                <span className="vmt-k">{v.key}</span>
                <span className="vmt-v">{v.value}</span>
              </div>
            ))}
            {!vmt.root.length && <span className="muted">{t('meta.none')}</span>}
          </div>
        </>
      )}

      {vmt.groups.length > 0 && (
        <>
          <h4 className="vmt-sub">{t('vmt.groups')}</h4>
          {vmt.groups.map((g, i) => (
            <details className="vmt-group" key={i} open>
              <summary>{g.name}</summary>
              <div className="vmt-table">
                {g.entries.map((e, j) => (
                  <div className="vmt-row" key={j}>
                    <span className="vmt-k">{e.key}</span>
                    <span className="vmt-v">{e.value}</span>
                  </div>
                ))}
              </div>
            </details>
          ))}
        </>
      )}

      {(vmtValue(vmt, '$basetexture') || '') && <p className="vmt-note">→ {vmtValue(vmt, '$basetexture')}</p>}
    </div>
  );
}
