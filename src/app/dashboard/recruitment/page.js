'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useUser } from '@/context/UserContext';
import { fetchRecruitmentLeaderboard } from '@/app/actions/leaderboard';
import { getOrCreateReferralCode } from '@/app/actions/agents';
import Avatar from '@/components/Avatar';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import SegTabs from '@/components/ui/SegTabs';
import { useToast } from '@/components/ui/Toast';
import s from './recruitment.module.css';

// Team sizes worth celebrating on the way up.
const MILESTONES = [
  { at: 1, name: 'First recruit' },
  { at: 3, name: 'Team of three' },
  { at: 5, name: 'Team of five' },
  { at: 10, name: 'Team of ten' },
  { at: 25, name: '25 strong' },
  { at: 50, name: '50 strong' },
];

// Small, doable actions for the week. Ticks are kept on this device and start fresh every Monday.
const WEEKLY = [
  'Send your link to three people who have asked what you do',
  'Follow up with one person who said "not right now"',
  'Ask one client or friend who they know that wants a change',
  'Share one post about the work you do',
  'Check in with someone on your team who is still setting up',
];

// Honest answers to the questions people ask before they join.
const QUESTIONS = [
  { q: '"I don’t have the time."', a: 'Most people start part-time around the job they already have. The first step is the licensing course, and you study for it at your own pace.' },
  { q: '"I’m not a salesperson."', a: 'Most of the work is listening and explaining options clearly. There is training from day one, and a manager who works alongside you.' },
  { q: '"What does it cost to start?"', a: 'There is a pre-licensing course, a state exam and license fee, and an NXT platform subscription. The amounts depend on your state, so offer to walk them through the exact numbers.' },
  { q: '"How do I know this is real?"', a: 'You earn your own state insurance license and are appointed with the insurance carriers directly. Nothing can be sold without both.' },
];

const STATUS = {
  active: { label: 'Active', tone: 'good' },
  invited: { label: 'Invited', tone: 'wait' },
  terminated: { label: 'Left', tone: 'off' },
  suspended: { label: 'Paused', tone: 'off' },
};
const statusOf = (v) => STATUS[v] || { label: 'Getting set up', tone: 'wait' };

function weekKey() {
  const d = new Date(); const day = (d.getDay() + 6) % 7; d.setDate(d.getDate() - day);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}
function ago(isoStr) {
  if (!isoStr) return '';
  const days = Math.floor((Date.now() - new Date(isoStr).getTime()) / 86400000);
  if (days < 1) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  if (days < 60) return 'last month';
  return new Date(isoStr).toLocaleDateString([], { month: 'short', year: 'numeric' });
}

/** A number that counts up to its value when it first appears. */
// Scores can be part numbers (a shared recruit counts 0.5 or 0.25), shown without trailing zeros: 2, 2.5, 3.25.
const num = (n) => String(Math.round((Number(n) || 0) * 100) / 100);
const pctOf = (share) => `${Math.round(share * 100)}%`;

function CountUp({ value }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setShown(value); return undefined; }
    let frame; const start = performance.now(); const from = 0;
    const tick = (now) => { const t = Math.min(1, (now - start) / 900); const v = from + (value - from) * (1 - Math.pow(1 - t, 3)); setShown(t < 1 ? Math.round(v) : value); if (t < 1) frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{num(shown)}</>;
}

export default function RecruitmentPage() {
  const { userProfile } = useUser();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [referralCode, setReferralCode] = useState(null);
  const [tab, setTab] = useState('allTime');
  const [expandedId, setExpandedId] = useState(null);
  const [channel, setChannel] = useState('text');
  const [message, setMessage] = useState('');
  const [edited, setEdited] = useState(false);
  const [ticks, setTicks] = useState([]);
  const [perMonth, setPerMonth] = useState(2);
  const [each, setEach] = useState(1);
  const [openQ, setOpenQ] = useState(0);
  const [origin, setOrigin] = useState('');

  const uid = userProfile?.uid;
  const load = useCallback(async () => {
    if (!uid) return;
    setIsLoading(true);
    const [res, refRes] = await Promise.all([fetchRecruitmentLeaderboard(uid), getOrCreateReferralCode(uid)]);
    if (res.success) setData(res);
    if (refRes.success) setReferralCode(refRes.referralCode);
    setIsLoading(false);
  }, [uid]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    setOrigin(window.location.origin);
    if (!uid) return;
    try { setTicks(JSON.parse(localStorage.getItem(`nxt_recruit_week_${uid}_${weekKey()}`) || '[]')); } catch { setTicks([]); }
  }, [uid]);

  const inviteLink = referralCode ? `${origin}/join?ref=${referralCode}` : '';
  const firstName = userProfile?.first_name || (userProfile?.full_name || '').split(' ')[0] || '';

  const templates = useMemo(() => ({
    text: `Hi! I’ve been working with NXT Financial Group, helping families with life insurance and retirement planning. They are bringing on new agents, with training and help getting licensed. You came to mind. Here is my link if you want a look: ${inviteLink}`,
    email: `Hi,\n\nI wanted to share something I have been doing. I work with NXT Financial Group, helping families with life insurance and retirement planning.\n\nNXT is bringing on new agents. You get training, help with licensing, and a manager who works with you from the start. I thought it could suit you.\n\nIf you would like to look, this is my personal link:\n${inviteLink}\n\nHappy to answer any questions.\n\n${firstName}`,
    social: `I help families protect what matters with NXT Financial Group. We are growing, and I am looking for people who want to learn the business, with training and licensing support. If that sounds interesting, message me or start here: ${inviteLink}`,
  }), [inviteLink, firstName]);
  useEffect(() => { if (!edited) setMessage(templates[channel]); }, [templates, channel, edited]);

  const copy = async (text, what) => {
    try { await navigator.clipboard.writeText(text); toast.success(`${what} copied`); } catch { toast.error('Could not copy. Select the text and copy it by hand.'); }
  };
  const toggleTick = (i) => {
    const next = ticks.includes(i) ? ticks.filter(x => x !== i) : [...ticks, i];
    setTicks(next);
    try { localStorage.setItem(`nxt_recruit_week_${uid}_${weekKey()}`, JSON.stringify(next)); } catch { /* private mode */ }
    if (next.length === WEEKLY.length && !ticks.includes(i)) toast.success('All five done this week');
  };

  if (isLoading) return <LoadingSpinner label="Loading your team" />;

  const board = data?.leaderboard || [];
  const monthly = data?.monthlyLeaderboard || [];
  const me = board.find(r => r.id === uid);
  // Only the owner, admins and IT see who recruited whom; everyone else sees their own people only.
  const canSeeAll = !!data?.canSeeAll;
  const myCount = me?.recruitCount || 0;
  const myActive = me?.activeRecruits || 0;
  const myMonth = monthly.find(r => r.id === uid)?.recruitCount || 0;
  const myRank = me ? board.findIndex(r => r.id === uid) + 1 : 0;
  const nextM = MILESTONES.find(m => m.at > myCount);
  const toGo = nextM ? Math.round((nextM.at - myCount) * 100) / 100 : 0;
  const shared = (me?.recruits || []).some(r => r.share < 1);
  const pct = nextM ? Math.round((myCount / nextM.at) * 100) : 100;
  const settingUp = (me?.recruits || []).filter(r => statusOf(r.status).tone === 'wait');
  const ahead = myRank > 1 ? board[myRank - 2] : null;

  const list = tab === 'allTime' ? board : monthly;
  const top = list[0]?.recruitCount || 1;
  const joins = board.flatMap(r => r.recruits.map(x => ({ ...x, by: r.name, byId: r.id }))).filter(x => x.joinedAt).sort((a, b) => b.joinedAt.localeCompare(a.joinedAt)).slice(0, 6);

  // Growth picture: you bring in `perMonth` people a month for a year; each of them brings in `each` people a year,
  // counted from the month they join. An illustration of how teams compound, not a forecast.
  const direct = perMonth * 12;
  const second = Math.round(perMonth * each * 5.5);
  const teamSize = direct + second;
  const dots = Math.min(teamSize, 120);
  const directDots = Math.round((direct / teamSize) * dots);

  const ring = 2 * Math.PI * 54;
  const shareHref = {
    text: `sms:?&body=${encodeURIComponent(message)}`,
    email: `mailto:?subject=${encodeURIComponent('Something I thought you might like')}&body=${encodeURIComponent(message)}`,
    social: `https://wa.me/?text=${encodeURIComponent(message)}`,
  }[channel];
  const shareLabel = { text: 'Open in Messages', email: 'Open in Email', social: 'Share on WhatsApp' }[channel];

  return (
    <div className={s.page}>
      {/* Where you stand and what you are reaching for */}
      <header className={s.hero}>
        <div className={s.heroMain}>
          <p className={s.kicker}>Build your team</p>
          <h1 data-plain className={s.heroTitle}>
            {myCount === 0 ? <>{firstName ? `${firstName}, your` : 'Your'} team starts with one conversation</>
              : <>{firstName ? `${firstName}, your` : 'Your'} {Number.isInteger(myCount) ? `team is ${myCount} strong` : `recruitment score is ${num(myCount)}`}</>}
          </h1>
          <p className={s.heroText}>
            {myCount === 0 ? 'Share your link with one person today. Everyone on this board began with their first recruit.'
              : nextM ? `${num(toGo)} more and you reach “${nextM.name}”.`
                : 'You have passed every milestone on the board. Keep going.'}
          </p>
          <dl className={s.stats}>
            <div><dt>Active</dt><dd><CountUp value={myActive} /></dd></div>
            <div><dt>Joined this month</dt><dd><CountUp value={myMonth} /></dd></div>
            <div><dt>Your rank</dt><dd>{myRank ? <>#{myRank}<small> of {board.length}</small></> : <small>Not on the board yet</small>}</dd></div>
          </dl>
          <div className={s.heroCta}>
            <a className="nxt-cta" data-tone="gold" href={inviteLink || '/join'} target="_blank" rel="noopener noreferrer">Get started</a>
            <span>Opens your sign-up page. Anyone who joins there is added to your team.</span>
          </div>
        </div>

        <div className={s.ringWrap} role="img" aria-label={nextM ? `${num(myCount)} of ${nextM.at} toward ${nextM.name}` : `${num(myCount)} recruits`}>
          <svg viewBox="0 0 124 124" className={s.ring}>
            <circle cx="62" cy="62" r="54" className={s.ringTrack} />
            <circle cx="62" cy="62" r="54" className={s.ringFill} strokeDasharray={ring} strokeDashoffset={ring - (ring * pct) / 100} />
          </svg>
          <div className={s.ringText}><strong><CountUp value={myCount} /></strong><span>{nextM ? `of ${nextM.at}` : 'recruits'}</span></div>
        </div>

        <ol className={s.miles} aria-label="Milestones">
          {MILESTONES.map(m => {
            const earned = myCount >= m.at; const next = nextM?.at === m.at;
            return (
              <li key={m.at} className={`${earned ? s.mileOn : ''} ${next ? s.mileNext : ''}`}>
                <span aria-hidden="true">{earned ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg> : m.at}</span>
                <em>{m.name}{earned ? <b className={s.sr}> (reached)</b> : next ? <b className={s.sr}> (next)</b> : null}</em>
              </li>
            );
          })}
        </ol>
      </header>

      {/* Share kit */}
      {referralCode && (
        <section className={s.card} aria-labelledby="share-h">
          <div className={s.cardHead}>
            <div><h2 id="share-h">Invite someone</h2><p>Anyone who joins through your link is added to your team automatically.</p></div>
          </div>
          <div className={s.linkRow}>
            <code className={s.link}>{inviteLink}</code>
            <button type="button" className="nxt-btn nxt-btn-primary" onClick={() => copy(inviteLink, 'Link')}>Copy link</button>
            <a className="nxt-btn" href={inviteLink} target="_blank" rel="noopener noreferrer">Preview</a>
          </div>
          <div className={s.compose}>
            <div className={s.composeTop}>
              <SegTabs label="Message type" size="sm" value={channel} onChange={(v) => { setChannel(v); setEdited(false); }} tabs={[{ key: 'text', label: 'Text message' }, { key: 'email', label: 'Email' }, { key: 'social', label: 'Social post' }]} />
              {edited && <button type="button" className={s.textBtn} onClick={() => setEdited(false)}>Reset wording</button>}
            </div>
            <textarea className={s.message} rows={channel === 'email' ? 9 : 4} value={message} onChange={(e) => { setMessage(e.target.value); setEdited(true); }} aria-label="Message to send" />
            <div className="nxt-actions">
              <button type="button" className="nxt-btn" onClick={() => copy(message, 'Message')}>Copy message</button>
              <a className="nxt-btn nxt-btn-primary" href={shareHref} target={channel === 'social' ? '_blank' : undefined} rel="noopener noreferrer">{shareLabel}</a>
            </div>
          </div>
        </section>
      )}

      <div className={s.two}>
        {/* The people you brought in */}
        <section className={s.card} aria-labelledby="people-h">
          <div className={s.cardHead}><div><h2 id="people-h">Your people</h2><p>{myCount === 0 ? 'Nobody yet. Your first recruit will appear here.' : settingUp.length ? `${settingUp.length} still getting set up. A quick check-in helps them finish.` : 'Everyone you brought in is up and running.'}{shared && ' A recruit you share with someone else counts by your share of the commission split.'}</p></div></div>
          {me?.recruits?.length > 0 ? (
            <ul className={s.people}>
              {me.recruits.map(r => { const st = statusOf(r.status); return (
                <li key={r.id}>
                  <Link href={`/dashboard/team/${r.id}`} className={s.person}>
                    <Avatar name={r.name} size={38} />
                    <span className={s.personText}><strong>{r.name}</strong><span>Joined {ago(r.joinedAt)}{r.share < 1 ? ` · shared, your part is ${pctOf(r.share)} (counts ${num(r.share)})` : ''}</span></span>
                    <span className={`${s.pill} ${s[st.tone]}`}>{st.label}</span>
                  </Link>
                </li>
              ); })}
            </ul>
          ) : (
            <div className={s.emptyBox}><strong>Start with one name.</strong><span>Think of someone who is good with people and wants more control over their time. Send them your link.</span></div>
          )}
        </section>

        {/* Five small things this week */}
        <section className={s.card} aria-labelledby="week-h">
          <div className={s.cardHead}>
            <div><h2 id="week-h">Five for this week</h2><p>Small steps that add up. They start fresh every Monday.</p></div>
            <span className={s.count}>{ticks.length}/{WEEKLY.length}</span>
          </div>
          <div className={s.weekBar} aria-hidden="true"><i style={{ width: `${(ticks.length / WEEKLY.length) * 100}%` }} /></div>
          <ul className={s.todo}>
            {WEEKLY.map((t, i) => (
              <li key={t}>
                <label className={ticks.includes(i) ? s.todoDone : ''}>
                  <input type="checkbox" checked={ticks.includes(i)} onChange={() => toggleTick(i)} />
                  <span className={s.box} aria-hidden="true"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg></span>
                  <span>{t}</span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* How a team compounds */}
      <section className={`${s.card} ${s.grow}`} aria-labelledby="grow-h">
        <div className={s.growControls}>
          <h2 id="grow-h">See how a team grows</h2>
          <p>Move the sliders. Each dot is one person on your team a year from now.</p>
          <label className={s.slider}>
            <span>People you bring in each month <strong>{perMonth}</strong></span>
            <input type="range" min="1" max="6" value={perMonth} onChange={e => setPerMonth(+e.target.value)} />
          </label>
          <label className={s.slider}>
            <span>People each of them brings in per year <strong>{each}</strong></span>
            <input type="range" min="0" max="4" value={each} onChange={e => setEach(+e.target.value)} />
          </label>
          <p className={s.fine}>An illustration of how recruiting compounds, not a forecast or a promise.</p>
        </div>
        <div className={s.growOut} aria-live="polite">
          <div className={s.growNum}><strong>{teamSize}</strong><span>people in 12 months</span></div>
          <div className={s.legend}><span><i className={s.dotA} />{direct} you brought in</span><span><i className={s.dotB} />{second} they brought in</span></div>
          <div className={s.dots} aria-hidden="true">
            {Array.from({ length: dots }, (_, i) => <i key={i} className={i < directDots ? s.dotA : s.dotB} style={{ animationDelay: `${Math.min(i * 9, 700)}ms` }} />)}
          </div>
          {teamSize > dots && <p className={s.fine}>Showing {dots} of {teamSize}.</p>}
        </div>
      </section>

      {/* Leaderboard */}
      <section className={s.card} aria-labelledby="board-h">
        <div className={s.cardHead}>
          <div><h2 id="board-h">Leaderboard</h2><p>{ahead && tab === 'allTime' ? (ahead.recruitCount - myCount > 0 ? `${num(ahead.recruitCount - myCount)} more and you draw level with ${ahead.name.split(' ')[0]}.` : `One more recruit and you pass ${ahead.name.split(' ')[0]}.`) : myRank === 1 && tab === 'allTime' ? 'You are in first place. Stay there.' : `${data?.totalAgents || 0} people in the agency, ${board.length} of them recruiting.`}</p></div>
          <SegTabs label="Leaderboard period" size="sm" value={tab} onChange={setTab} tabs={[{ key: 'allTime', label: 'All time' }, { key: 'month', label: 'This month' }]} />
        </div>
        {list.length === 0 ? (
          <div className={s.emptyBox}><strong>{tab === 'month' ? 'No one has recruited yet this month.' : 'The board is empty.'}</strong><span>The first recruit {tab === 'month' ? 'of the month ' : ''}takes the top spot. It could be yours.</span></div>
        ) : (
          <ol className={s.board}>
            {list.map((r, i) => (
              <li key={r.id} className={`${r.id === uid ? s.rowMe : ''} ${i < 3 ? s.rowTop : ''}`}>
                <button type="button" className={s.row} aria-expanded={r.recruits.length > 0 ? expandedId === r.id : undefined} aria-disabled={r.recruits.length === 0 || undefined}
                  onClick={() => { if (r.recruits.length > 0) setExpandedId(expandedId === r.id ? null : r.id); }}>
                  <span className={s.rank}>{i + 1}</span>
                  <Avatar name={r.name} photoUrl={r.photoUrl} size={40} />
                  <span className={s.rowName}><strong>{r.name}{r.id === uid && <em> You</em>}</strong><span className={s.bar}><i style={{ width: `${Math.max(6, (r.recruitCount / top) * 100)}%` }} /></span></span>
                  <span className={s.rowCount}><strong>{num(r.recruitCount)}</strong><span>{Number.isInteger(r.recruitCount) ? (r.recruitCount === 1 ? 'recruit' : 'recruits') : 'score'}</span></span>
                </button>
                {expandedId === r.id && r.recruits.length > 0 && (
                  <ul className={s.rowMore}>
                    {r.recruits.map(x => <li key={x.id}><span>{x.name}{x.share < 1 && <em className={s.muted}> · {pctOf(x.share)} share</em>}</span><span className={`${s.pill} ${s[statusOf(x.status).tone]}`}>{statusOf(x.status).label}</span><span className={s.muted}>{ago(x.joinedAt)}</span></li>)}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      <div className={s.two}>
        {/* Recently joined */}
        <section className={s.card} aria-labelledby="joins-h">
          <div className={s.cardHead}><div><h2 id="joins-h">Recently joined</h2><p>{canSeeAll ? 'New people across the agency.' : 'New people on your team.'}</p></div></div>
          {joins.length ? (
            <ul className={s.joins}>
              {joins.map(j => <li key={j.id}><Avatar name={j.name} size={32} /><span><strong>{j.name}</strong> joined {j.byId === uid ? 'your' : `${j.by.split(' ')[0]}’s`} team</span><span className={s.muted}>{ago(j.joinedAt)}</span></li>)}
            </ul>
          ) : <div className={s.emptyBox}><span>{canSeeAll ? 'New joiners will show here.' : 'People who join your team will show here.'}</span></div>}
        </section>

        {/* What to say */}
        <section className={s.card} aria-labelledby="say-h">
          <div className={s.cardHead}><div><h2 id="say-h">When they ask</h2><p>Straight answers to the four questions you will hear most.</p></div></div>
          <div className={s.qa}>
            {QUESTIONS.map((item, i) => (
              <div key={item.q} className={openQ === i ? s.qaOpen : ''}>
                <button type="button" aria-expanded={openQ === i} onClick={() => setOpenQ(openQ === i ? -1 : i)}>
                  <span>{item.q}</span>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
                </button>
                {openQ === i && <p>{item.a}</p>}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
