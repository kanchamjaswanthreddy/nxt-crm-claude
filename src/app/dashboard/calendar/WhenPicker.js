'use client';

import React from 'react';
import s from './whenPicker.module.css';

// A friendlier way to say when something happens: tap a day, pick a start time from a list, tap how long.
// It reads and writes the same values the form already keeps:
//   timed event   start / end as "YYYY-MM-DDTHH:mm"
//   all-day event start / end as "YYYY-MM-DD"

const p2 = (n) => String(n).padStart(2, '0');
const dateStr = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const stamp = (d) => `${dateStr(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
const timeLabel = (h, m) => `${((h + 11) % 12) + 1}:${p2(m)} ${h < 12 ? 'AM' : 'PM'}`;
const LENGTHS = [[15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 hour'], [90, '1.5 hours'], [120, '2 hours']];
const PARTS = [['Morning', 6, 12], ['Afternoon', 12, 17], ['Evening', 17, 22], ['Late night and early morning', 22, 30]];

function lengthText(min) {
  if (min < 60) return `${min} minutes`;
  const h = Math.floor(min / 60); const m = min % 60;
  return `${h} ${h === 1 ? 'hour' : 'hours'}${m ? ` ${m} minutes` : ''}`;
}

const QUICK = [['09:00', '9 AM'], ['12:00', '12 PM'], ['15:00', '3 PM'], ['17:00', '5 PM']];

// With `single`, it picks one moment (a due date and time): no length, no all-day. Only `start` is used.
export default function WhenPicker({ allDay = false, start, end: endValue, onChange, onAllDay, single = false, legend = 'When', lead = '' }) {
  const end = single ? start : endValue;
  const startDate = new Date(allDay ? `${start}T00:00` : start);
  const endDate = new Date(allDay ? `${end}T00:00` : end);
  const valid = !Number.isNaN(startDate.getTime()) && !Number.isNaN(endDate.getTime());
  const day = dateStr(valid ? startDate : new Date());
  const minutes = valid ? Math.round((endDate - startDate) / 60000) : 60;
  const sameDay = valid && dateStr(startDate) === dateStr(endDate);
  const preset = !allDay && sameDay && LENGTHS.some(([m]) => m === minutes);
  const [custom, setCustom] = React.useState(false);
  const showEnd = !allDay && (custom || !preset);

  // The next seven days as one-tap choices.
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return { key: dateStr(d), top: i === 0 ? 'Today' : d.toLocaleDateString([], { weekday: 'short' }), num: d.getDate(), month: d.toLocaleDateString([], { month: 'short' }) }; });

  const setDay = (value) => {
    if (!value) return;
    if (allDay) { const span = Math.max(0, Math.round((endDate - startDate) / 86400000)); const e = new Date(`${value}T00:00`); e.setDate(e.getDate() + span); onChange({ start: value, end: dateStr(e) }); return; }
    const st = new Date(`${value}T${valid ? `${p2(startDate.getHours())}:${p2(startDate.getMinutes())}` : '09:00'}`);
    if (single) { onChange({ start: stamp(st) }); return; }
    onChange({ start: stamp(st), end: stamp(new Date(st.getTime() + Math.max(15, minutes) * 60000)) });
  };
  const setTime = (hm) => {
    const st = new Date(`${day}T${hm}`);
    if (single) { onChange({ start: stamp(st) }); return; }
    onChange({ start: stamp(st), end: stamp(new Date(st.getTime() + Math.max(15, minutes) * 60000)) });
  };
  const setLength = (min) => { setCustom(false); onChange({ start, end: stamp(new Date(startDate.getTime() + min * 60000)) }); };

  const startHM = `${p2(startDate.getHours())}:${p2(startDate.getMinutes())}`;
  const onGrid = startDate.getMinutes() % 15 === 0;

  return (
    <fieldset className={s.when}>
      <legend>{legend}</legend>

      <div className={s.days} role="group" aria-label="Day">
        {days.map(d => (
          <button key={d.key} type="button" className={valid && day === d.key ? s.dayOn : ''} aria-pressed={valid && day === d.key} onClick={() => setDay(d.key)}>
            <span>{d.top}</span><strong>{d.num}</strong><em>{d.month}</em>
          </button>
        ))}
        <label className={s.other}>
          <span>Another date</span>
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Pick another date" />
        </label>
      </div>

      {!single && <label className={s.allDay}><input type="checkbox" checked={allDay} onChange={(e) => onAllDay(e.target.checked)} /><span>All day</span></label>}

      {allDay ? (
        <label className={s.field}><span>Last day <em>same day if it is one day</em></span>
          <input type="date" min={start} value={end} onChange={(e) => onChange({ start, end: e.target.value || start })} />
        </label>
      ) : (
        <>
          <div className={s.row}>
            <label className={s.field}><span>{single ? 'Time' : 'Starts at'}</span>
              <select value={startHM} onChange={(e) => setTime(e.target.value)}>
                {!onGrid && <option value={startHM}>{timeLabel(startDate.getHours(), startDate.getMinutes())}</option>}
                {PARTS.map(([label, from, to]) => (
                  <optgroup key={label} label={label}>
                    {Array.from({ length: (to - from) * 4 }, (_, i) => { const h = (from + Math.floor(i / 4)) % 24; const m = (i % 4) * 15; return <option key={`${h}:${m}`} value={`${p2(h)}:${p2(m)}`}>{timeLabel(h, m)}</option>; })}
                  </optgroup>
                ))}
              </select>
            </label>
            {single ? (
              <div className={s.field}><span>Quick times</span>
                <div className={s.lengths} role="group" aria-label="Quick times">
                  {QUICK.map(([hm, label]) => <button key={hm} type="button" className={valid && startHM === hm ? s.lenOn : ''} aria-pressed={valid && startHM === hm} onClick={() => setTime(hm)}>{label}</button>)}
                </div>
              </div>
            ) : (
            <div className={s.field}><span>How long</span>
              <div className={s.lengths} role="group" aria-label="How long">
                {LENGTHS.map(([m, label]) => <button key={m} type="button" className={!showEnd && minutes === m ? s.lenOn : ''} aria-pressed={!showEnd && minutes === m} onClick={() => setLength(m)}>{label}</button>)}
                <button type="button" className={showEnd ? s.lenOn : ''} aria-pressed={showEnd} onClick={() => setCustom(true)}>Other</button>
              </div>
            </div>
            )}
          </div>
          {showEnd && !single && (
            <label className={s.field}><span>Ends <em>pick the day and time</em></span>
              <input type="datetime-local" min={start} value={end} onChange={(e) => onChange({ start, end: e.target.value || end })} />
            </label>
          )}
        </>
      )}

      {valid && single && <p className={s.summary} aria-live="polite">{lead}{startDate.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })} at {timeLabel(startDate.getHours(), startDate.getMinutes())}</p>}
      {valid && !single && (
        <p className={s.summary} aria-live="polite">
          {allDay
            ? (start === end ? `${startDate.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}, all day` : `${startDate.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} to ${endDate.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}, all day`)
            : minutes <= 0 ? 'The end must be after the start.'
              : sameDay ? `${startDate.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}, ${timeLabel(startDate.getHours(), startDate.getMinutes())} to ${timeLabel(endDate.getHours(), endDate.getMinutes())} (${lengthText(minutes)})`
                : `${startDate.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} ${timeLabel(startDate.getHours(), startDate.getMinutes())} to ${endDate.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} ${timeLabel(endDate.getHours(), endDate.getMinutes())}`}
        </p>
      )}
    </fieldset>
  );
}
