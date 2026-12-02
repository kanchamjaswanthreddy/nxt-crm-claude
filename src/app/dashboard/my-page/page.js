'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import PageHeader from '@/components/ui/PageHeader';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { useToast } from '@/components/ui/Toast';
import { fetchMyAgentPage, submitAgentPage, saveAgentSocials } from '@/app/actions/agentPage';
import { COMPANY_DOCS, protectedTitleIn } from '@/lib/companyDocs';
import s from './myPage.module.css';

// The agent's own public page: photo, bio and contact details. Sending the form closes the
// "Set up your public page" task; the page goes live once an admin approves it.

const STATUS = {
  pending: { tone: 'wait', title: 'Waiting for approval', text: 'Your page has been sent. You will get the link in your Messages as soon as it is approved.' },
  returned: { tone: 'fix', title: 'Sent back for a change', text: 'Make the change below and send it again.' },
  live: { tone: 'ok', title: 'Your page is live', text: 'Share the link with clients and with people you would like on your team.' },
  off: { tone: 'fix', title: 'Your page is switched off', text: 'An admin has switched your page off. Speak to your admin if you think this is a mistake.' },
};

/** Shrinks a chosen picture to a square JPEG so it loads fast on a phone. */
function squarePhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      const side = Math.min(img.naturalWidth, img.naturalHeight); const out = Math.min(1200, side);
      const canvas = document.createElement('canvas'); canvas.width = out; canvas.height = out;
      // keep the top of tall pictures, where the face usually is
      const sx = (img.naturalWidth - side) / 2; const sy = Math.max(0, (img.naturalHeight - side) * 0.25);
      canvas.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, out, out);
      URL.revokeObjectURL(url);
      // Keep it sharp, but small enough to send: step the quality down only if the file is too big.
      let data = canvas.toDataURL('image/jpeg', 0.92);
      for (const q of [0.88, 0.84, 0.78, 0.7]) { if (data.length <= 680000) break; data = canvas.toDataURL('image/jpeg', q); }
      resolve({ data, side: out });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
    img.src = url;
  });
}

export default function MyPublicPage() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ title: '', bio: '', email: '', phone: '', city: '', photo: '' });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [social, setSocial] = useState({});              // what is typed in the social profile boxes
  const [socialNote, setSocialNote] = useState(null);     // result of the last save: { ok, text }
  const [socialSaving, setSocialSaving] = useState(false);
  const [photoSide, setPhotoSide] = useState(0);        // width of the chosen picture, to warn when it is too small to look sharp
  const fileRef = useRef(null);

  const apply = useCallback((r) => {
    if (!r.success) { setError(r.error || 'Could not load your page.'); return; }
    setData(r); setSocial(r.socials || {});
    setForm({ title: r.page?.title || r.account.title || '', bio: r.page?.bio || '', email: r.page?.email || r.account.email || '', phone: r.page?.phone || '', city: r.page?.city || '', photo: r.page?.photo || (r.account.profilePhoto ? 'profile' : '') });
  }, []);
  const load = useCallback(() => fetchMyAgentPage().catch(() => ({ success: false })).then(apply), [apply]);
  useEffect(() => { let live = true; fetchMyAgentPage().catch(() => ({ success: false })).then(r => { if (live) apply(r); }); return () => { live = false; }; }, [apply]);

  if (error) return <div><PageHeader title="My Public Page" /><p className={s.error} role="alert">{error}</p></div>;
  if (!data) return <LoadingSpinner label="Loading your page" />;

  const { account, page, limits } = data;
  const photoSrc = form.photo === 'profile' ? account.profilePhoto : form.photo;
  const status = page ? STATUS[page.status] : null;
  const locked = page?.status === 'off';
  const bioLeft = limits.bioMax - form.bio.length;

  const choosePhoto = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setFormError('Choose a JPG or PNG picture.'); return; }
    try { const { data: photo } = await squarePhoto(file); setForm(f => ({ ...f, photo })); setFormError(''); } catch { setFormError('That picture could not be opened. Try another one.'); }
  };

  const submit = async (e) => {
    e.preventDefault(); if (saving) return;
    if (!photoSrc) { setFormError('Add a photo of yourself for the page.'); return; }
    if (form.bio.trim().length < limits.bioMin) { setFormError(`Write a little more about yourself: at least ${limits.bioMin} characters.`); return; }
    setSaving(true); setFormError('');
    const r = await submitAgentPage(form).catch(() => ({ success: false, error: 'Could not reach the server. Check your connection and try again.' }));
    setSaving(false);
    if (!r.success) { setFormError(r.error || 'Could not send your page.'); return; }
    toast.success('Sent for approval'); load(); window.scrollTo?.(0, 0); document.getElementById('main-content')?.scrollTo?.({ top: 0, behavior: 'smooth' });
  };
  const saveSocial = async (e) => {
    e.preventDefault(); if (socialSaving) return;
    setSocialSaving(true); setSocialNote(null);
    const r = await saveAgentSocials(social).catch(() => ({ success: false, error: 'Could not reach the server. Check your connection and try again.' }));
    setSocialSaving(false);
    if (!r.success) { setSocialNote({ ok: false, text: r.error || 'Could not save.' }); return; }
    setSocial(r.socials); setData(d => ({ ...d, socials: r.socials }));
    const n = Object.keys(r.socials).length;
    setSocialNote({ ok: true, text: n === 0 ? 'Saved. No social profiles are shown on your page.' : page?.link ? `Saved. ${n === 1 ? 'It is' : 'They are'} on your page now.` : 'Saved. They will show as soon as your page is live.' });
  };
  const copy = async () => { try { await navigator.clipboard.writeText(page.link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { toast.error('Could not copy. Select the link and copy it.'); } };

  return (
    <div>
      <PageHeader title="My Public Page" subtitle="Your own page on nxtfinancialgroup.com, with your photo, your story and how to reach you." />

      {status && (
        <section className={s.status} data-tone={status.tone} role="status">
          <div>
            <h2>{status.title}</h2>
            <p>{page.status === 'pending' && page.changedSinceLive ? 'Your changes have been sent. Your current page stays up until they are approved.' : status.text}</p>
            {page.status === 'returned' && page.hasLive && <p>Your current page stays up in the meantime.</p>}
            {page.status === 'returned' && page.note && <p className={s.note}><b>Note from your admin:</b> {page.note}</p>}
          </div>
          {page.link && (
            <div className={s.linkRow}>
              <code>{page.link}</code>
              <button type="button" className="nxt-btn nxt-btn-primary" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
              <a className="nxt-btn" href={page.link} target="_blank" rel="noopener noreferrer">Open page</a>
            </div>
          )}
        </section>
      )}

      <div className={s.layout}>
        <div className={s.col}>
        <form className={s.form} onSubmit={submit} noValidate>
          <fieldset disabled={locked || saving} className={s.fields}>
            <div className={s.block}>
              <h3>Your Photo</h3>
              <div className={s.photoRow}>
                <span className={s.photo}>{photoSrc ? <img src={photoSrc} alt="" onLoad={(e) => setPhotoSide(Math.min(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight))} /> : <em>No photo yet</em>}</span>
                <div className={s.photoActions}>
                  <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} hidden aria-label="Choose a photo" />
                  <button type="button" className="nxt-btn" onClick={() => fileRef.current?.click()}>{photoSrc ? 'Choose a different photo' : 'Upload a photo'}</button>
                  {account.profilePhoto && form.photo !== 'profile' && <button type="button" className="nxt-btn" onClick={() => setForm(f => ({ ...f, photo: 'profile' }))}>Use my profile photo</button>}
                  <p>A clear, friendly picture of your face works best. It is cropped to a square.</p>
                  {photoSrc && photoSide > 0 && photoSide < 700 && (
                    <p className={s.soft} role="status">
                      {form.photo === 'profile'
                        ? 'Your profile photo is saved small, for the little round picture in the back office. On your public page it will look blurry. Upload the original photo from your phone or computer instead.'
                        : `This picture is small (${photoSide} pixels wide) and will look blurry on your page. Use the original photo if you have it: at least 800 pixels wide looks sharp.`}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className={s.block}>
              <h3>Your Name and Title</h3>
              <p className={s.fixed}><b>{account.name}</b><span>Your name comes from your account.</span></p>
              <label className={s.titleField}>
                <span>Title shown under your name</span>
                <input type="text" maxLength={60} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={account.title} />
              </label>
              <p className={s.hint}>Write your own title, for example “Financial Associate”. Use one that is true for your licence and role: an admin checks it before your page goes live. Leave it empty to use “{account.title}”.</p>
              {protectedTitleIn(form.title) && (
                <p className={s.warn} role="status">“{protectedTitleIn(form.title).replace(/\b\w/g, c => c.toUpperCase())}” is a protected title. Use it only if you hold the licence, registration or credential for it. See section 5 of the <a href={COMPANY_DOCS.socialMedia.url} target="_blank" rel="noopener noreferrer">{COMPANY_DOCS.socialMedia.title}</a>.</p>
              )}
            </div>

            <label className={s.block}>
              <h3>Your Bio</h3>
              <textarea rows={6} maxLength={limits.bioMax} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })}
                placeholder="Who you are, who you help, and why you do this work. Write it the way you would say it to a new client." />
              <span className={s.count} data-low={bioLeft < 60 || undefined}>{form.bio.length < limits.bioMin ? `At least ${limits.bioMin} characters. ${limits.bioMin - form.bio.length} to go.` : `${bioLeft} characters left`}</span>
            </label>

            <label className={s.block}>
              <h3>Email</h3>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" autoComplete="email" />
              <span className={s.hint}>Shown on your page so people can write to you.</span>
            </label>

            <label className={s.block}>
              <h3>Phone Number <em>optional</em></h3>
              <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="(555) 123-4567" autoComplete="tel" />
              <span className={s.warn}>Anyone on the internet can see this page. Add your number only if you are happy for it to be public. Leave it empty and no number is shown.</span>
            </label>

            <label className={s.block}>
              <h3>City and State <em>optional</em></h3>
              <input type="text" maxLength={60} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Malden, Massachusetts" />
            </label>
          </fieldset>

          {formError && <p className={s.error} role="alert">{formError}</p>}
          {!locked && (
            <div className={s.send}>
              <button type="submit" className="nxt-cta" disabled={saving}>{saving ? 'Sending…' : page ? 'Send changes for approval' : 'Send for approval'}</button>
              <span>An admin checks every page before it goes public. Sending this also closes your “Set up your public page” task.</span>
            </div>
          )}
        </form>

        <form className={s.form} onSubmit={saveSocial} noValidate>
          <div className={s.block}>
            <h3>Your Social Profiles <em>optional</em></h3>
            <p className={s.hint}>Add the ones you use for work. Only the ones you fill in show on your page, as round buttons beside your contact details. No approval is needed: they appear as soon as you save. To take one off, clear its box and save.</p>
            <p className={s.hint}>Your profiles represent you and NXT. Name them as the <a href={COMPANY_DOCS.socialMedia.url} target="_blank" rel="noopener noreferrer">{COMPANY_DOCS.socialMedia.title}</a> (PDF) says, and get approval before posting anything that uses the NXT name or logo.</p>
          </div>
          <fieldset disabled={locked || socialSaving} className={s.socials}>
            {data.networks.map(n => (
              <label key={n.key} className={s.socialRow}>
                <span className={s.socialName} data-net={n.key}>{n.label}</span>
                <input type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={300} value={social[n.key] || ''} placeholder={n.example}
                  onChange={(e) => { setSocialNote(null); setSocial({ ...social, [n.key]: e.target.value }); }} />
              </label>
            ))}
          </fieldset>
          <p className={s.hint}>Paste the link to your profile, or type just your username.</p>
          {socialNote && <p className={socialNote.ok ? s.saved : s.error} role={socialNote.ok ? 'status' : 'alert'}>{socialNote.text}</p>}
          {!locked && <div className={s.send}><button type="submit" className="nxt-btn nxt-btn-primary" disabled={socialSaving}>{socialSaving ? 'Saving…' : 'Save social profiles'}</button></div>}
        </form>
        </div>

        <aside className={s.preview} aria-label="Preview">
          <p className={s.previewLabel}>How your card will look</p>
          <div className={s.card}>
            <span className={s.cardPhoto}>{photoSrc ? <img src={photoSrc} alt="" /> : null}</span>
            <h4>{account.name}</h4>
            <p className={s.cardTitle}>{form.title.trim() || account.title}{form.city ? `, ${form.city}` : ''}</p>
            <p className={s.cardBio}>{form.bio || 'Your bio will show here as you type.'}</p>
            <ul>
              <li>{form.email || 'your email'}</li>
              {form.phone && <li>{form.phone}</li>}
              {Object.keys(data.socials || {}).length > 0 && <li className={s.cardSocial}>{data.networks.filter(n => data.socials[n.key]).map(n => <span key={n.key}>{n.label}</span>)}</li>}
            </ul>
          </div>
          <p className={s.previewHint}>The rest of the page is the same for every advisor: what NXT does for families, a form to ask you for a consultation, and a button to join your team.</p>
        </aside>
      </div>
    </div>
  );
}
