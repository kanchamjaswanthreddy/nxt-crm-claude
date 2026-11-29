'use client';

import React, { useMemo, useState } from 'react';
import { autoStage, followingStage, isClosedStage, sortStages } from '@/lib/pipelineRules';
import s from './pipelineLog.module.css';

/* What an agent can log, most used first. `past` reads naturally in the timeline. */
export const LOG_KINDS = [
  { value: 'called', label: 'Call', past: 'Called', icon: 'M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1 1 .4 1.9.7 2.8a2 2 0 01-.5 2.1L8.1 9.9a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.8.7a2 2 0 011.7 2z' },
  { value: 'texted', label: 'Text', past: 'Texted', icon: 'M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z' },
  { value: 'whatsapp', label: 'WhatsApp', past: 'Messaged on WhatsApp', icon: 'M21 11.5a8.4 8.4 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.4 8.4 0 01-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.4 8.4 0 013.8-.9h.5a8.5 8.5 0 018 8z' },
  { value: 'emailed', label: 'Email', past: 'Emailed', icon: 'M4 4h16a2 2 0 012 2v12a2 2 0 01-2 2H4a2 2 0 01-2-2V6a2 2 0 012-2zM22 6l-10 7L2 6' },
  { value: 'met_in_person', label: 'Met in person', past: 'Met in person', icon: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8M23 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8' },
  { value: 'zoom', label: 'Video call', past: 'Had a video call', icon: 'M23 7l-7 5 7 5V7zM3 5h11a2 2 0 012 2v10a2 2 0 01-2 2H3a2 2 0 01-2-2V7a2 2 0 012-2z' },
  { value: 'voicemail', label: 'Voicemail', past: 'Left a voicemail', icon: 'M5.5 16a4.5 4.5 0 100-9 4.5 4.5 0 000 9zM18.5 16a4.5 4.5 0 100-9 4.5 4.5 0 000 9zM5.5 16h13' },
  { value: 'meeting_booked', label: 'Booked a meeting', past: 'Booked a meeting', icon: 'M19 4H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V6a2 2 0 00-2-2zM16 2v4M8 2v4M3 10h18M9 16l2 2 4-4' },
  { value: 'sent_presentation', label: 'Sent presentation', past: 'Sent a presentation', icon: 'M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z' },
  { value: 'sent_documents', label: 'Sent documents', past: 'Sent documents', icon: 'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6M12 18v-6M9 15l3-3 3 3' },
  { value: 'received_documents', label: 'Got documents', past: 'Received documents', icon: 'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6M12 12v6M9 15l3 3 3-3' },
  { value: 'note', label: 'Note', past: 'Note', icon: 'M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z' },
];
const KIND = Object.fromEntries(LOG_KINDS.map(k => [k.value, k]));
const STAGE_ICON = 'M5 12h14M13 6l6 6-6 6';

const Icon = ({ d, size = 18 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

function dayLabel(isoStr) {
  const d = new Date(isoStr); const today = new Date(); const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}
const clock = (isoStr) => new Date(isoStr).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
/** Local "YYYY-MM-DDTHH:mm" for a date-time field, `days` from now at the given hour. */
function localStamp(days, hour) { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }

/** Where the contact is, as a row of steps, with one button to move on and a menu for anything else. */
export function StageTrack({ contact, stages, onProgress, busy }) {
  const list = useMemo(() => sortStages(stages), [stages]);
  const current = contact.stage || list[0]?.name || '';
  const idx = Math.max(0, list.findIndex(x => x.name === current));
  const next = followingStage(list, current);
  const open = list.filter(x => !/not interested|lost|declined|withdrew/i.test(x.name));
  const openIdx = open.findIndex(x => x.name === current);
  return (
    <section className={s.track} aria-label="Stage">
      <div className={s.trackTop}>
        <div><span className={s.small}>Stage {openIdx >= 0 ? `${openIdx + 1} of ${open.length}` : ''}</span><strong style={{ color: 'var(--text-primary)' }}><i style={{ background: list[idx]?.color || '#6B7280' }} />{current}</strong></div>
        {next && <button type="button" className="nxt-btn nxt-btn-primary nxt-btn-sm" disabled={busy} onClick={() => onProgress({ moveTo: next })}>Move to {next}</button>}
      </div>
      {openIdx >= 0 && (
        <ol className={s.steps}>
          {open.map((st, i) => (
            <li key={st.name} className={i < openIdx ? s.stepDone : i === openIdx ? s.stepNow : ''} title={st.name}>
              <button type="button" disabled={busy || i === openIdx} onClick={() => onProgress({ moveTo: st.name })} aria-label={`Move to ${st.name}`} aria-current={i === openIdx ? 'step' : undefined} />
            </li>
          ))}
        </ol>
      )}
      <label className={s.jump}>
        <span>Something else happened</span>
        <select value="" disabled={busy} onChange={e => { if (e.target.value) onProgress({ moveTo: e.target.value }); }} aria-label="Move to another stage">
          <option value="">Move to another stage…</option>
          {list.filter(x => x.name !== current).map(x => <option key={x.name} value={x.name}>{x.name}</option>)}
        </select>
      </label>
    </section>
  );
}

/** Log what happened in two taps. Says beforehand if the contact will move, and lets the agent keep it where it is. */
export function QuickLog({ contact, stages, onProgress, busy, compact }) {
  const [kind, setKind] = useState('');
  const [note, setNote] = useState('');
  const [when, setWhen] = useState('');
  const [keep, setKeep] = useState(false);
  const [more, setMore] = useState(false);
  const current = contact.stage || sortStages(stages)[0]?.name || '';
  const target = kind ? autoStage(stages, current, kind) : null;
  const shown = more || compact === false ? LOG_KINDS : LOG_KINDS.slice(0, 8);
  const first = (contact.fullName || 'This contact').split(' ')[0];

  const pick = (k) => { setKind(kind === k ? '' : k); setKeep(false); if (k === 'meeting_booked' && !when) setWhen(localStamp(1, 10)); };
  const save = async () => {
    if (!kind) return;
    const res = await onProgress({ type: kind, note, followUpAt: when || undefined, moveTo: keep ? 'stay' : 'auto' });
    if (res?.success) { setKind(''); setNote(''); setWhen(''); setKeep(false); }
  };
  const needsNote = kind === 'note' && !note.trim();
  const needsDate = kind === 'meeting_booked' && !when;

  return (
    <section className={s.log} aria-label="Log what happened">
      <h3>What happened?</h3>
      <div className={s.kinds}>
        {shown.map(k => (
          <button key={k.value} type="button" className={`${s.kind} ${kind === k.value ? s.kindOn : ''}`} aria-pressed={kind === k.value} onClick={() => pick(k.value)}>
            <Icon d={k.icon} /><span>{k.label}</span>
          </button>
        ))}
        {!more && compact !== false && <button type="button" className={`${s.kind} ${s.kindMore}`} onClick={() => setMore(true)}><span>More</span></button>}
      </div>

      {kind && (
        <div className={s.form}>
          <textarea className={s.note} rows={2} maxLength={5000} placeholder={kind === 'note' ? 'Write your note' : 'Add a note (optional)'} value={note} onChange={e => setNote(e.target.value)} aria-label="Note" autoFocus />
          <div className={s.whenRow}>
            <span>{kind === 'meeting_booked' ? 'Meeting date and time' : 'Next follow-up (optional)'}</span>
            <div className={s.quick}>
              {[['Tomorrow', 1], ['In 3 days', 3], ['Next week', 7]].map(([label, days]) => <button key={label} type="button" className={when === localStamp(days, 10) ? s.quickOn : ''} onClick={() => setWhen(localStamp(days, 10))}>{label}</button>)}
              <input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} aria-label="Date and time" />
              {when && kind !== 'meeting_booked' && <button type="button" onClick={() => setWhen('')}>Clear</button>}
            </div>
          </div>
          {target && (
            <label className={s.moveHint}>
              <input type="checkbox" checked={!keep} onChange={e => setKeep(!e.target.checked)} />
              <span>Move {first} to <strong>{target}</strong></span>
            </label>
          )}
          <div className={s.formFoot}>
            <button type="button" className="nxt-btn nxt-btn-sm" onClick={() => { setKind(''); setNote(''); setWhen(''); }}>Cancel</button>
            <button type="button" className="nxt-btn nxt-btn-primary nxt-btn-sm" disabled={busy || needsNote || needsDate} onClick={save}>{busy ? 'Saving…' : `Save ${KIND[kind].label.toLowerCase()}`}</button>
          </div>
        </div>
      )}
    </section>
  );
}

const FILTERS = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'contact', label: 'Contact made', test: (a) => !['note', 'stage'].includes(a.type) },
  { key: 'note', label: 'Notes', test: (a) => a.type === 'note' && !/^Stage changed to /.test(a.note || '') },
  { key: 'stage', label: 'Stage changes', test: (a) => a.type === 'stage' || /^Stage changed to /.test(a.note || '') },
];

/** Everything that has happened with the contact, newest first, grouped by day. */
export function Timeline({ activities, loading }) {
  const [filter, setFilter] = useState('all');
  const test = FILTERS.find(f => f.key === filter).test;
  const shown = (activities || []).filter(test);
  const groups = [];
  shown.forEach(a => { const label = dayLabel(a.createdAt); const g = groups[groups.length - 1]; if (g && g.label === label) g.items.push(a); else groups.push({ label, items: [a] }); });

  return (
    <section className={s.timeline} aria-label="History">
      <div className={s.timelineHead}>
        <h3>History</h3>
        <div className={s.filters} role="group" aria-label="Show">
          {FILTERS.map(f => { const n = (activities || []).filter(f.test).length; return <button key={f.key} type="button" className={filter === f.key ? s.filterOn : ''} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}{f.key !== 'all' && n > 0 ? ` ${n}` : ''}</button>; })}
        </div>
      </div>
      {loading ? <p className={s.empty}>Loading history…</p>
        : !shown.length ? <p className={s.empty}>{filter === 'all' ? 'Nothing logged yet. Tap what happened above and it will appear here.' : 'Nothing of this kind yet.'}</p>
          : groups.map(g => (
            <div key={g.label} className={s.day}>
              <h4>{g.label}</h4>
              <ul>
                {g.items.map(a => {
                  const legacyMove = a.type === 'note' && /^Stage changed to /.test(a.note || '');
                  const isStage = a.type === 'stage' || legacyMove;
                  const k = KIND[a.type] || KIND.note;
                  return (
                    <li key={a.id} className={isStage ? s.itemStage : ''}>
                      <span className={s.itemIcon}><Icon d={isStage ? STAGE_ICON : k.icon} size={16} /></span>
                      <div className={s.itemBody}>
                        <div className={s.itemTop}>
                          <strong>{isStage ? (a.type === 'stage' ? <>Moved to {a.to}</> : (a.note || '').replace(/^Stage changed to "?([^"]*)"?$/, 'Moved to $1')) : k.past}</strong>
                          <time dateTime={a.createdAt}>{clock(a.createdAt)}</time>
                        </div>
                        {isStage && a.type === 'stage' && <p className={s.itemMeta}>From {a.from}{a.automatic ? ' · moved automatically' : ''}</p>}
                        {!isStage && a.note && <p className={s.itemNote}>{a.note}</p>}
                        {a.followUpAt && <p className={s.itemMeta}>{a.type === 'meeting_booked' ? 'Meeting' : 'Follow-up'}: {new Date(a.followUpAt).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>}
                        {a.createdByName && <p className={s.itemBy}>{a.createdByName}</p>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
    </section>
  );
}

/** The two buttons on a board card: log something, or move on a stage. No dragging needed. */
export function CardActions({ contact, stages, onLog, onProgress }) {
  const next = isClosedStage(contact.stage) ? null : followingStage(stages, contact.stage || sortStages(stages)[0]?.name);
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
  return (
    <div className={s.cardActions} onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
      <button type="button" onClick={stop(onLog)}>Log</button>
      {next && <button type="button" className={s.cardNext} onClick={stop(() => onProgress({ moveTo: next }))} title={`Move to ${next}`}><span>{next}</span><Icon d={STAGE_ICON} size={14} /></button>}
    </div>
  );
}
