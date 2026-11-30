'use client';

import React, { useCallback, useEffect, useState } from 'react';
import PageHeader from '@/components/ui/PageHeader';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import SegTabs from '@/components/ui/SegTabs';
import Modal from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { listAgentPages, reviewAgentPage, sendAgentPageTasks } from '@/app/actions/agentPage';
import s from './agentPages.module.css';

// Admins check each agent's public page before it goes on the website.

const SOCIAL_LABEL = { facebook: 'Facebook', instagram: 'Instagram', x: 'X', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn' };
const WORD = { pending: 'Waiting for you', returned: 'Sent back', live: 'Live', off: 'Switched off' };
const when = (iso) => iso ? new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : '';

export default function AgentPagesAdmin() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('pending');
  const [busy, setBusy] = useState('');
  const [back, setBack] = useState(null);     // page being sent back
  const [note, setNote] = useState('');
  const [starting, setStarting] = useState(false);

  const apply = useCallback((r) => {
    if (r.success) setData(r); else setError(r.error === 'Unauthorized' ? 'Only admins can open this screen.' : (r.error || 'Could not load the pages.'));
  }, []);
  const load = useCallback(() => listAgentPages().catch(() => ({ success: false })).then(apply), [apply]);
  useEffect(() => { let live = true; listAgentPages().catch(() => ({ success: false })).then(r => { if (live) apply(r); }); return () => { live = false; }; }, [apply]);

  if (error) return <div><PageHeader title="Agent Public Pages" /><p className={s.error} role="alert">{error}</p></div>;
  if (!data) return <LoadingSpinner label="Loading pages" />;

  const count = (k) => data.pages.filter(p => p.status === k).length;
  const shown = data.pages.filter(p => tab === 'all' || p.status === tab);
  const decide = async (p, decision, why) => {
    setBusy(p.id + decision);
    const r = await reviewAgentPage(p.id, decision, why).catch(() => ({ success: false }));
    setBusy('');
    if (!r.success) { toast.error(r.error || 'That did not work. Please try again.'); return false; }
    toast.success(decision === 'approve' ? `${p.name}'s page is live. The link was sent to them.` : decision === 'return' ? `Sent back to ${p.name}` : decision === 'off' ? 'Page switched off' : 'Page switched on');
    load(); return true;
  };
  const start = async () => {
    setStarting(true);
    const r = await sendAgentPageTasks().catch(() => ({ success: false }));
    setStarting(false);
    if (!r.success) { toast.error(r.error || 'Could not send the tasks.'); return; }
    toast.success(r.sent > 0 ? `Task sent to ${r.sent} ${r.sent === 1 ? 'agent' : 'agents'}` : 'Everyone already has the task or a page'); load();
  };

  return (
    <div>
      <PageHeader title="Agent Public Pages" subtitle="Each advisor's page on nxtfinancialgroup.com. Nothing goes public until you approve it."
        actions={<button type="button" className="nxt-btn nxt-btn-primary" onClick={start} disabled={starting}>{starting ? 'Sending…' : data.launched ? 'Send task to anyone missing it' : 'Start: send the task to all agents'}</button>} />

      <section className={s.intro}>
        <p>{data.launched
          ? <>The “Set up your public page” task is on. New agents get it automatically. <b>{data.without.length}</b> active {data.without.length === 1 ? 'agent has' : 'agents have'} not sent a page yet.</>
          : <>Nothing has been sent to agents yet. Press <b>Start</b> and every active agent gets a task to add their photo, bio and contact details. New agents will get it automatically after that.</>}</p>
        {data.launched && data.without.length > 0 && <details><summary>Who has not sent one</summary><p>{data.without.join(', ')}</p></details>}
      </section>

      <div className={s.tabs}>
        <SegTabs label="Which pages" value={tab} onChange={setTab} tabs={[{ key: 'pending', label: `Waiting (${count('pending')})` }, { key: 'live', label: `Live (${count('live')})` }, { key: 'returned', label: `Sent back (${count('returned')})` }, { key: 'all', label: `All (${data.pages.length})` }]} />
      </div>

      {shown.length === 0 && <div className={s.empty}><p>{tab === 'pending' ? 'No pages are waiting for you.' : 'Nothing here yet.'}</p></div>}

      <ul className={s.list}>
        {shown.map(p => (
          <li key={p.id} className={s.item} data-status={p.status}>
            <span className={s.photo}>{p.photo ? <img src={p.photo} alt={`Photo ${p.name} sent`} /> : <em>{p.status === 'pending' ? 'No photo' : 'Photo on page'}</em>}</span>
            <div className={s.body}>
              <header>
                <h3>{p.name}</h3>
                <span className={s.pill}>{WORD[p.status]}</span>
              </header>
              <p className={s.meta}>{p.title}{p.city ? `, ${p.city}` : ''}{p.submittedAt ? ` · sent ${when(p.submittedAt)}` : ''}</p>
              <p className={s.bio}>{p.bio}</p>
              {p.accountTitle && p.accountTitle.toLowerCase() !== String(p.title).toLowerCase() && <p className={s.note} data-soft>The title on this page, <b>{p.title}</b>, was written by the agent. Their level in the back office is <b>{p.accountTitle}</b>.</p>}
              <dl className={s.contact}>
                <div><dt>Email shown</dt><dd>{p.email}</dd></div>
                <div><dt>Phone shown</dt><dd>{p.phone || 'None (not shown)'}</dd></div>
                <div><dt>Social profiles</dt><dd>{Object.keys(p.socials).length === 0 ? 'None added' : Object.entries(p.socials).map(([k, url], i) => <React.Fragment key={k}>{i > 0 && ', '}<a href={url} target="_blank" rel="noopener noreferrer">{SOCIAL_LABEL[k] || k}</a></React.Fragment>)}</dd></div>
                <div><dt>Address</dt><dd>{p.link ? <a href={p.link} target="_blank" rel="noopener noreferrer">{p.link.replace('https://', '')}</a> : `…/agent/${p.slug} (after approval)`}</dd></div>
              </dl>
              {p.status === 'returned' && p.note && <p className={s.note}><b>Your note:</b> {p.note}</p>}
              {p.status === 'pending' && p.hasLive && <p className={s.note} data-soft>This is a change to a page that is already live. The current page stays up until you decide.</p>}
              <div className={s.actions}>
                {p.status === 'pending' && <>
                  <button type="button" className="nxt-btn nxt-btn-primary" disabled={!!busy} onClick={() => decide(p, 'approve')}>{busy === p.id + 'approve' ? 'Approving…' : 'Approve and publish'}</button>
                  <button type="button" className="nxt-btn" disabled={!!busy} onClick={() => { setNote(''); setBack(p); }}>Send back with a note</button>
                </>}
                {p.status === 'live' && <button type="button" className="nxt-btn nxt-btn-danger" disabled={!!busy} onClick={() => decide(p, 'off')}>Switch off</button>}
                {p.status === 'off' && <button type="button" className="nxt-btn" disabled={!!busy} onClick={() => decide(p, 'on')}>Switch back on</button>}
              </div>
            </div>
          </li>
        ))}
      </ul>

      <Modal isOpen={!!back} onClose={() => setBack(null)} title={back ? `Send back to ${back.name}` : ''} size="sm"
        footer={back && (<div className={s.foot}><button type="button" className="nxt-btn" onClick={() => setBack(null)}>Cancel</button><button type="button" className="nxt-btn nxt-btn-primary" disabled={note.trim().length < 5 || !!busy} onClick={async () => { if (await decide(back, 'return', note)) setBack(null); }}>Send back</button></div>)}>
        {back && (
          <label className={s.noteField}>
            <span>What should they change?</span>
            <textarea rows={4} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: please use a clearer photo of your face." autoFocus />
            <small>They see this note, and their task opens again.</small>
          </label>
        )}
      </Modal>
    </div>
  );
}
