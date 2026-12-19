'use client';

import { useState } from 'react';

const cases = [
  {
    "symbol": "SYY",
    "company": "Sysco",
    "question": "What does a $5.05 billion sale tell you?",
    "context": "Ki Atlantic reported selling 66,725,133 Sysco shares at $75.67 each on December 16. Does the S code alone prove the shares hit the public market?",
    "options": [
      "Yes, S always means a public sale.",
      "No, a private sale can use S too.",
      "Yes, because the filing shows a price."
    ],
    "answer": 1,
    "why": "The first footnote identifies the buyer as Cherry Hill Investments, an affiliate of Ki Atlantic. It bought the entire block immediately after the merger closed. Check the buyer before interpreting a sale.",
    "href": "/research",
    "label": "Learn the Form 4 codes",
    "source": "https://www.sec.gov/Archives/edgar/data/2134688/000114036126048884/form4.xml"
  },
  {
    "symbol": "DAL",
    "company": "Delta Air Lines",
    "question": "What did Berkshire spend on Delta on Friday?",
    "context": "The largest line in the December 18 filing was about $160.1 million. Two other purchase rows that day added about $36.5 million. Which number captures Friday’s buying?",
    "options": [
      "$160.1 million",
      "$308.4 million",
      "$196.6 million"
    ],
    "answer": 2,
    "why": "Add the three rows for Friday. The $308.4 million figure spans three days. Each row can group multiple trades at a weighted average price.",
    "href": "/research/berkshire-delta-december-2026",
    "label": "Check all three days",
    "source": "https://www.sec.gov/Archives/edgar/data/27904/000119312526503585/xslF345X06/ownership.xml"
  },
  {
    "symbol": "HSY",
    "company": "Hershey",
    "question": "How many common shares did Hershey Trust have after selling?",
    "context": "Hershey Trust started with 176,119 direct common shares. It converted 2 million Class B shares into common shares and sold 30,000 common shares. What was the ending direct common share balance?",
    "options": [
      "2,146,119",
      "146,119",
      "2,176,119"
    ],
    "answer": 0,
    "why": "The conversion increased the common share count without a new purchase. Add the shares received in the conversion, then subtract the sales.",
    "href": "/research/hershey-trust-share-conversion-december-2026",
    "label": "See both Hershey filings",
    "source": "https://www.sec.gov/Archives/edgar/data/47111/000095014226003303/0000950142-26-003303-index.html"
  }
];
const button = { display: 'block', width: '100%', padding: '14px', margin: '10px 0', borderRadius: 8, border: '1px solid var(--cp-border)', background: 'transparent', color: 'inherit', font: 'inherit', cursor: 'pointer', textAlign: 'left' };
const primary = { ...button, textAlign: 'center', background: '#1E5C38', color: '#fff', fontWeight: 700 };
const link = { color: 'var(--cp-green)', textDecoration: 'underline' };

export default function Challenge({ url }) {
  const [round, setRound] = useState(0);
  const [picks, setPicks] = useState([]);
  const [shareStatus, setShareStatus] = useState('');
  const current = cases[round];
  const answered = picks.length > round;
  const score = picks.filter((pick, i) => pick === cases[i].answer).length;
  const shareUrl = url + '?utm_source=reader&utm_medium=referral&utm_campaign=filing_challenge';

  async function share() {
    const text = 'I scored ' + score + ' out of ' + cases.length + ' on Catalyst Pit’s SEC filing challenge. Can you beat my score?';
    try {
      if (navigator.share) await navigator.share({ text, url: shareUrl });
      else {
        await navigator.clipboard.writeText(text + ' ' + shareUrl);
        setShareStatus('Score and link copied.');
      }
    } catch (error) {
      if (error.name !== 'AbortError') setShareStatus('Copy this link to share: ' + shareUrl);
    }
  }

  if (!current) return <section aria-live="polite">
    <h2>You scored {score} out of {cases.length}</h2>
    <p>Check the buyer, group rows by date and watch for changes in share class.</p>
    <button style={primary} onClick={share}>Share your score</button>
    <p style={{ overflowWrap: 'anywhere' }}>{shareStatus}</p>
    <p><a style={link} href="/insiders/ceo-cfo-buying">Try reading another purchase</a> or follow a stock with a <a style={link} href="/watchlist">free watchlist</a>.</p>
    <a style={link} href="/pricing">Compare free access with ad free Pro</a>
    <button style={button} onClick={() => { setRound(0); setPicks([]); setShareStatus(''); }}>Play again</button>
  </section>;

  return <section aria-label="Filing challenge">
    <p><strong>{round + 1} of {cases.length} · {current.company} ({current.symbol})</strong></p>
    <h2 style={{ lineHeight: 1.25 }}>{current.question}</h2>
    <p>{current.context}</p>
    {current.options.map((option, i) => <button key={option} style={button} disabled={answered}
      onClick={() => setPicks([...picks, i])}>
      {answered && (i === current.answer ? 'Correct answer · ' : i === picks[round] ? 'Your answer · ' : '')}{option}
    </button>)}
    <div aria-live="polite">
      {answered && <>
        <p><strong>{picks[round] === current.answer ? 'Correct. ' : 'Take another look. '}</strong>{current.why}</p>
        <a style={link} href={current.href} target="_blank" rel="noopener">{current.label}</a> · <a style={link} href={current.source} target="_blank" rel="noopener">SEC filing</a>
        <button style={primary} onClick={() => setRound(round + 1)}>{round + 1 === cases.length ? 'See my score' : 'Next filing'}</button>
      </>}
    </div>
  </section>;
}
