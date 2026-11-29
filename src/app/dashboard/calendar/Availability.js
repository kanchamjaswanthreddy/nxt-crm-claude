'use client';

import React from 'react';
import Avatar from '@/components/Avatar';
import s from './availability.module.css';

// Shows, for the chosen day, when the organiser and the invited people are busy, the time picked,
// and the times when everyone is free. Only busy times are known here, never what the other event is.
//   rows   [{ id, name, photo }]   the organiser first
//   busy   { id: [[startISO, endISO], ...] }  or null while it loads
//   start / end   "YYYY-MM-DDTHH:mm" in the viewer's own time
//   onPick({ start, end })

const p2 = (n) => String(n).padStart(2, '0');
const stamp = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
const clock = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const hourLabel = (h) => `${((h + 11) % 12) + 1} ${h % 24 < 12 ? 'AM' : 'PM'}`;
const list = (names) => names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
const MAX_ROWS = 8;

export default function Availability({ rows, busy, start, end, onPick }) {
  const a = new Date(start); const b = new Date(end);
  const [showAll, setShowAll] = React.useState(false);
  const [now] = React.useState(() => Date.now());
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || b <= a || a.toDateString() !== b.toDateString()) return null;

  const day0 = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const at = (h, m = 0) => day0 + (h * 60 + m) * 60000;
  const length = b - a;
  const spans = (id) => ((busy || {})[id] || []).map(([x, y]) => [new Date(x).getTime(), new Date(y).getTime()]);
  const everyone = rows.map(r => ({ ...r, spans: spans(r.id) }));
  const hits = (list_, x, y) => list_.some(([p, q]) => p < y && q > x);

  // The strip shows 7 AM to 9 PM, and stretches if the pick or a busy time falls outside that.
  let lo = 7; let hi = 21;
  const stretch = (x, y) => { lo = Math.max(0, Math.min(lo, Math.floor((x - day0) / 36e5))); hi = Math.min(24, Math.max(hi, Math.ceil((y - day0) / 36e5))); };
  stretch(a.getTime(), b.getTime());
  everyone.forEach(r => r.spans.forEach(([x, y]) => { if (y > day0 && x < day0 + 864e5) stretch(Math.max(x, day0), Math.min(y, day0 + 864e5)); }));
  const from = at(lo); const total = at(hi) - from;
  const pos = (x, y) => { const l = Math.max(0, (x - from) / total); const r = Math.min(1, (y - from) / total); return { left: `${l * 100}%`, width: `${Math.max(0, r - l) * 100}%` }; };
  const hours = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const every = hi - lo > 15 ? 3 : 2;

  const clashing = everyone.filter(r => hits(r.spans, a.getTime(), b.getTime()));
  const others = everyone.length > 1;

  // Start times, every 30 minutes from 8 AM to 8 PM, when nobody has anything on.
  const free = [];
  for (let t = at(8); t + length <= at(20); t += 30 * 60000) {
    if (t < now) continue;
    if (everyone.every(r => !hits(r.spans, t, t + length))) free.push(t);
  }
  const next = free.find(t => t > a.getTime()) ?? free[0];
  const pick = (t) => onPick({ start: stamp(new Date(t)), end: stamp(new Date(t + length)) });
  const shown = showAll ? free : free.slice(0, 10);

  // Clicking the strip moves the start to the nearest quarter hour.
  const onStrip = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const t = from + ((e.clientX - box.left) / box.width) * total;
    pick(Math.round((t - length / 2) / 9e5) * 9e5);
  };

  const visible = everyone.slice(0, MAX_ROWS);
  const hiddenCount = everyone.length - visible.length;

  return (
    <section className={s.box} aria-label="Who is free">
      <header className={s.head}>
        <h3>{others ? 'Who is free' : 'Your day'} <span>{a.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</span></h3>
        <p className={s.key}><i data-k="busy" />Busy<i data-k="pick" />Your pick</p>
      </header>

      <div className={s.chart} data-loading={!busy || undefined}>
        <div className={s.scale} aria-hidden="true">
          <span />
          <div>{hours.map((h, i) => (i % every === 0 && h < hi) ? <b key={h} style={{ left: `${((h - lo) / (hi - lo)) * 100}%` }}>{hourLabel(h)}</b> : null)}</div>
        </div>
        {visible.map(r => {
          const bad = hits(r.spans, a.getTime(), b.getTime());
          const text = r.spans.length ? `busy ${r.spans.map(([x, y]) => `${clock(new Date(x))} to ${clock(new Date(y))}`).join(', ')}` : 'free all day';
          return (
            <div key={r.id} className={s.line}>
              <span className={s.who}><Avatar name={r.name} photoUrl={r.photo} size={24} /><em>{r.label || r.name}</em></span>
              <div className={s.track} onClick={onStrip} title={`${r.label || r.name}: ${text}`} style={{ backgroundSize: `${100 / (hi - lo)}% 100%` }}>
                {r.spans.map(([x, y], i) => <i key={i} className={s.block} style={pos(x, y)} />)}
                <i className={s.pick} data-bad={bad || undefined} style={pos(a.getTime(), b.getTime())} />
                <span className={s.sr}>{r.label || r.name}: {text}</span>
              </div>
            </div>
          );
        })}
        {hiddenCount > 0 && <p className={s.more}>and {hiddenCount} more invited. The free times below count everyone.</p>}
      </div>

      {!busy ? <p className={s.note}>Checking calendars…</p> : clashing.length > 0 ? (
        <p className={s.warn} role="status">
          <span><b>{list(clashing.map(r => r.label || r.name))}</b> {clashing.length === 1 && !clashing[0].label ? 'is' : 'are'} busy at {clock(a)}.</span>
          {next !== undefined && <button type="button" className="nxt-btn nxt-btn-sm nxt-btn-primary" onClick={() => pick(next)}>Move to {clock(new Date(next))}</button>}
        </p>
      ) : (
        <p className={s.ok} role="status">{others ? 'Everyone is free at this time.' : 'You are free at this time.'}</p>
      )}

      {busy && (
        <div className={s.free}>
          <h4>{others ? 'Times when everyone is free' : 'Times when you are free'}</h4>
          {free.length === 0 ? <p className={s.note}>No free time left on this day between 8 AM and 8 PM. Try another day or a shorter meeting.</p> : (
            <div className={s.slots}>
              {shown.map(t => <button key={t} type="button" className={t === a.getTime() ? s.slotOn : ''} aria-pressed={t === a.getTime()} onClick={() => pick(t)}>{clock(new Date(t))}</button>)}
              {free.length > shown.length && <button type="button" className={s.moreBtn} onClick={() => setShowAll(true)}>Show {free.length - shown.length} more</button>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
