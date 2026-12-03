'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { auth } from '@/lib/firebase/clientApp';
import { callAction } from '@/lib/actionHandler';
import { resignAgreements } from '@/app/actions/agreements';
import { AGREEMENT_TITLES, formatAgreementDate } from '@/lib/agreements';
import s from './AgreementResignGate.module.css';

// Shown instead of the CRM to an agent who signed the ICA or AOA while the PDFs still said
// "21 October 2026". Each agreement now carries the day they first signed as its Effective
// Date, and they sign again to confirm it. One agreement per step; saving the last one
// stores them all and lets the agent straight in.
export default function AgreementResignGate({ userProfile, pending, onSaved }) {
  const fullName = [userProfile.first_name, userProfile.middle_name, userProfile.last_name].filter(Boolean).join(' ') || userProfile.full_name || '';
  const [step, setStep] = useState(0);
  const [signatures, setSignatures] = useState(() => Object.fromEntries(pending.map(p => [p.doc, { signatureName: '', printName: fullName, consent: false }])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [leaving, setLeaving] = useState(false);

  const current = pending[step];
  const sig = signatures[current.doc];
  const title = AGREEMENT_TITLES[current.doc];
  const effective = formatAgreementDate(new Date(current.firstSignedAt));
  const isLast = step === pending.length - 1;
  const ready = sig.signatureName.trim() && sig.printName.trim() && sig.consent;

  const setField = (field, value) => setSignatures(prev => ({ ...prev, [current.doc]: { ...prev[current.doc], [field]: value } }));
  const logOut = async () => { setLeaving(true); try { await auth.signOut(); } finally { window.location.href = '/auth/login'; } };

  const submit = async (e) => {
    e.preventDefault();
    if (!ready || busy) return;
    setError('');
    if (!isLast) { setStep(step + 1); return; }
    setBusy(true);
    try {
      const result = await callAction(resignAgreements, signatures);
      if (!result?.success) { setError(result?.error || 'Your signature could not be saved. Please try again.'); setBusy(false); return; }
      await onSaved();
    } catch {
      setError('Your signature could not be saved. Check your connection and try again.');
      setBusy(false);
    }
  };

  return (
    <div className={s.page} role="dialog" aria-modal="true" aria-labelledby="resign-title">
      <div className={s.card}>
        <div className={s.doc}>
          <iframe key={current.doc} src={`/api/documents/preview?doc=${current.doc}&for=me#toolbar=1&navpanes=0`} className={s.frame} title={title} />
          <a className={s.open} href={`/api/documents/preview?doc=${current.doc}&for=me`} target="_blank" rel="noopener noreferrer">Open the agreement in a new tab</a>
        </div>

        <form className={s.side} onSubmit={submit}>
          <Image src="/new-nxt-logo.png" alt="NXT Financial Group" width={150} height={48} style={{ objectFit: 'contain' }} priority />
          {pending.length > 1 && <p className={s.step}>Agreement {step + 1} of {pending.length}</p>}
          <h1 id="resign-title" className={s.title}>Please sign your {title} again<span>.</span></h1>
          <p className={s.text}>
            The agreement you signed showed 21 October 2026 as its Effective Date. It now shows the day you signed it,
            {' '}<strong>{effective}</strong>. Nothing else in the agreement has changed. Read it, then sign below to confirm.
          </p>

          <label className={s.label} htmlFor="resign-signature">Signature (type your full name)</label>
          <input id="resign-signature" className={`${s.input} ${s.signature}`} type="text" autoComplete="off" maxLength={100}
            value={sig.signatureName} onChange={(e) => setField('signatureName', e.target.value)} placeholder="Your full name" />

          <label className={s.label} htmlFor="resign-print">Print name</label>
          <input id="resign-print" className={s.input} type="text" autoComplete="name" maxLength={100}
            value={sig.printName} onChange={(e) => setField('printName', e.target.value)} />

          <label className={s.check} htmlFor="resign-consent">
            <input id="resign-consent" type="checkbox" checked={sig.consent} onChange={(e) => setField('consent', e.target.checked)} />
            <span>I have read the {title} with an Effective Date of {effective}, and I agree to it. Typing my name is my electronic signature.</span>
          </label>

          {error && <p className={s.error} role="alert">{error}</p>}

          <button type="submit" className={s.save} disabled={!ready || busy}>
            {busy ? 'Saving your signature' : isLast ? 'Sign and continue' : 'Sign and go to the next agreement'}
          </button>
          {step > 0 && <button type="button" className={s.out} onClick={() => { setError(''); setStep(step - 1); }} disabled={busy}>Back to the previous agreement</button>}
          <button type="button" className={s.out} onClick={logOut} disabled={leaving || busy}>{leaving ? 'Logging out' : 'Log me out'}</button>
          <p className={s.small}>You will see this screen each time you sign in until you have signed. Questions? Contact your upline or NXT support.</p>
        </form>
      </div>
    </div>
  );
}
