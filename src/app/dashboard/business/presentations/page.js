import PageHeader from '@/components/ui/PageHeader';
import { PRESENTATIONS } from '@/data/presentations';
import s from './presentations.module.css';

export const metadata = { title: 'Presentations' };

export default function PresentationsPage() {
  return (
    <div>
      <PageHeader title="Presentations" subtitle="NXT slide decks to present on screen. Each one opens in a new tab." />
      <ul className={s.grid}>
        {PRESENTATIONS.map(p => (
          <li key={p.slug}>
            <a href={`/dashboard/business/presentations/${p.slug}/deck`} target="_blank" rel="noopener" className={s.card}>
              <span className={s.thumb} style={{ backgroundImage: `url(/presentations/${p.slug}.jpg)` }} aria-hidden="true" />
              <span className={s.cardBody}>
                <span className={s.meta}><span>{p.audience}</span><span>{p.slides} slides</span></span>
                <span className={s.cardTitle}>{p.title}</span>
                <span className={s.cardSummary}>{p.summary}</span>
                <span className={s.cardOpen}>Open presentation</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
      <p className={s.tips}>
        In a deck, use the arrow keys or the on-screen buttons to move between slides. The Full screen button hides the browser, and Notes shows the speaker notes.
        On each cover, click the name and date to type your own.
      </p>
    </div>
  );
}
