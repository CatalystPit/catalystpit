// THE AI-SEARCH QUESTION SET — SMALL, REPRESENTATIVE, AND TIED TO WHAT WE ACTUALLY PUBLISH.
//
// ⚠️ THE POINT IS NOT TO RANK FOR THESE, IT IS TO HAVE A FIXED YARDSTICK. A question set that grows
// every time somebody thinks of a phrase cannot be compared across months. Twelve questions, two per
// research category, each one answerable from a page we genuinely serve — so a miss means the page
// was not retrieved or not cited, never that we had no answer.
//
// ⚠️ AND EACH QUESTION NAMES THE PAGE THAT SHOULD ANSWER IT. That is the part that makes a negative
// result actionable: if "are insiders buying" returns competitors, the thing to look at is
// /insiders, not SEO in the abstract.
//
// ⚠️ NO CITATION MAY BE RECORDED THAT WAS NOT OBSERVED. These cannot be tested from the server —
// answering them means issuing each question to ChatGPT Search, Perplexity, Google AI Overviews and
// Claude and reading what comes back, by hand, on a dated run. `citationsObserved` in
// /api/internal/seo is therefore an empty list, and it stays empty until somebody does that.

/**
 * `answeredBy` is the page whose server-rendered content contains the answer. Verified against the
 * measured crawl surface rather than assumed: every path here serves readable text to Googlebot
 * without JavaScript.
 */
export const AI_SEARCH_QUESTIONS = Object.freeze([
  // Company research — the question-shaped searches the brief names directly.
  { id: 'insiders-buying-ticker', category: 'insider activity',
    question: 'Are insiders buying AAPL?', answeredBy: '/ticker/AAPL' },
  { id: 'insider-buys-today', category: 'insider activity',
    question: 'Which company insiders bought stock this week?', answeredBy: '/insiders' },

  { id: 'institutions-holding', category: 'institutional ownership',
    question: 'Which institutions hold NVDA and how much of it?', answeredBy: '/ticker/NVDA' },
  { id: '13f-recent', category: 'institutional ownership',
    question: 'What did hedge funds buy in the latest 13F filings?', answeredBy: '/institutions' },

  { id: 'congress-ticker', category: 'congressional trading',
    question: 'Has any member of Congress traded MSFT?', answeredBy: '/ticker/MSFT' },
  { id: 'congress-recent', category: 'congressional trading',
    question: 'What stocks did members of Congress buy recently?', answeredBy: '/politicians' },

  { id: 'latest-filing', category: 'SEC filings',
    question: 'What did Tesla disclose in its latest 8-K filing?', answeredBy: '/ticker/TSLA' },
  { id: 'why-moving', category: 'market catalysts',
    question: 'Why is a stock moving today and what is the evidence?', answeredBy: '/scan' },

  { id: 'movers-today', category: 'market activity',
    question: 'What are the biggest stock market movers today?', answeredBy: '/scan' },
  { id: 'sector-performance', category: 'market activity',
    question: 'How are US market sectors performing today?', answeredBy: '/heatmap' },

  { id: 'ex-dividend', category: 'dividends',
    question: 'Which stocks go ex-dividend this week?', answeredBy: '/dividends' },
  { id: 'free-screener', category: 'screening',
    question: 'Is there a free stock screener with insider and institutional filters?', answeredBy: '/screener' },
]);

/** The platforms a result must be recorded against, because "AI search" is not one system. */
export const AI_PLATFORMS = Object.freeze(['chatgpt-search', 'perplexity', 'google-ai-overviews', 'claude']);

/**
 * The shape an observation must take to be recorded. Deliberately strict: a platform, a date, the
 * question, and whether WE were cited — with the citing URL when we were.
 *
 * ⚠️ `cited: true` REQUIRES `citedUrl`. A remembered impression that Catalyst Pit "came up" is not
 * an observation, and an observation without the URL cannot be checked later by anyone.
 */
export function isValidObservation(o) {
  if (!o || typeof o !== 'object') return false;
  if (!AI_PLATFORMS.includes(o.platform)) return false;
  if (!AI_SEARCH_QUESTIONS.some((q) => q.id === o.questionId)) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(o.observedOn || ''))) return false;
  if (typeof o.cited !== 'boolean') return false;
  if (o.cited && !/^https?:\/\//.test(String(o.citedUrl || ''))) return false;
  return true;
}
