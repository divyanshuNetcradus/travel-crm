import { useEffect, useRef, useState } from 'react';
import { fmtDay, money, moneyShort } from '../lib/format';

/** Validated 2-series palette (scripts/validate_palette.js: all checks pass on white). */
export const SERIES = { cash: '#1a8060', upi: '#c98418' };

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function Legend({ items }: { items: { label: string; color: string; value?: string }[] }) {
  return (
    <div className="row" style={{ gap: 14, fontSize: 12, color: 'var(--ink-2)' }}>
      {items.map((i) => (
        <span key={i.label} className="row" style={{ gap: 6 }}>
          <span className="legend-dot" style={{ background: i.color, width: 8, height: 8 }} />
          {i.label}
          {i.value && <b className="money" style={{ fontWeight: 600 }}>{i.value}</b>}
        </span>
      ))}
    </div>
  );
}

/** Stacked daily bars: cash (bottom) + UPI (top), with a per-bar hover tooltip. */
export function CollectionsChart({ data, height = 200 }: { data: { date: string; cash: number; upi: number }[]; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const padL = 44;
  const padB = 24;
  const padT = 8;
  const plotW = Math.max(100, width - padL - 4);
  const plotH = height - padB - padT;
  const max = Math.max(1000, ...data.map((d) => d.cash + d.upi));
  const step = niceStep(max / 3);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const slot = plotW / data.length;
  const bw = Math.min(26, slot * 0.58);
  const y = (v: number) => padT + plotH - (v / top) * plotH;
  const every = data.length > 20 ? 4 : data.length > 10 ? 2 : 1;

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <svg className="chart" width={width} height={height} role="img" aria-label="Daily collections, cash and UPI">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={width - 4} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#d8d5cc' : '#efede8'} />
            <text x={padL - 8} y={y(t) + 3.5} textAnchor="end">{t === 0 ? '0' : moneyShort(t).replace('₹', '₹')}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = padL + i * slot + (slot - bw) / 2;
          const cashH = (d.cash / top) * plotH;
          const upiH = (d.upi / top) * plotH;
          const gap = d.cash > 0 && d.upi > 0 ? 2 : 0;
          const dim = hover !== null && hover !== i;
          return (
            <g key={d.date} opacity={dim ? 0.45 : 1} style={{ transition: 'opacity .15s' }}>
              {d.cash > 0 && <path className="bar-rect" d={barPath(x, y(0) - cashH, bw, cashH, d.upi === 0)} fill={SERIES.cash} />}
              {d.upi > 0 && <path className="bar-rect" d={barPath(x, y(0) - cashH - upiH - gap, bw, upiH, true)} fill={SERIES.upi} />}
              {i % every === (data.length - 1) % every && (
                <text x={x + bw / 2} y={height - 6} textAnchor="middle">{i === data.length - 1 ? 'Today' : fmtDay(d.date).split(', ')[1]}</text>
              )}
              <rect x={padL + i * slot} y={padT} width={slot} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: padL + hover * slot + slot / 2, top: y(data[hover].cash + data[hover].upi) }}>
          <div style={{ color: '#b8bab9', marginBottom: 3 }}>{fmtDay(data[hover].date)}</div>
          <div className="row" style={{ gap: 6 }}><span className="legend-dot" style={{ background: SERIES.cash }} />Cash <span className="grow" /> <b>{money(data[hover].cash)}</b></div>
          <div className="row" style={{ gap: 6 }}><span className="legend-dot" style={{ background: SERIES.upi }} />UPI <span className="grow" /> <b>{money(data[hover].upi)}</b></div>
          <div className="row" style={{ gap: 6, borderTop: '1px solid #3a3c40', marginTop: 4, paddingTop: 4 }}>Total <span className="grow" /> <b>{money(data[hover].cash + data[hover].upi)}</b></div>
        </div>
      )}
    </div>
  );
}

function barPath(x: number, yTop: number, w: number, h: number, roundTop: boolean): string {
  if (h <= 0) return '';
  const r = roundTop ? Math.min(4, h, w / 2) : 0;
  return `M${x},${yTop + h} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + w - r} Q${x + w},${yTop} ${x + w},${yTop + r} V${yTop + h} Z`;
}

function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

/** Horizontal magnitude bars (single hue), with values as text. */
export function HBars({ rows, color = 'var(--accent)', format = money }: { rows: { label: string; value: number; sub?: string }[]; color?: string; format?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="stack" style={{ gap: 10 }}>
      {rows.map((r) => (
        <div key={r.label} title={`${r.label}: ${format(r.value)}`}>
          <div className="row" style={{ fontSize: 12.5, marginBottom: 5 }}>
            <span className="ellipsis">{r.label}</span>
            {r.sub && <span className="faint" style={{ fontSize: 11.5 }}>{r.sub}</span>}
            <span className="grow" />
            <b className="money" style={{ fontWeight: 600 }}>{format(r.value)}</b>
          </div>
          <div className="bar"><span style={{ width: `${(r.value / max) * 100}%`, background: color, borderRadius: 999 }} /></div>
        </div>
      ))}
    </div>
  );
}
