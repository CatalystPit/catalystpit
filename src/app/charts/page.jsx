import ChartsWorkspace from './ChartsWorkspace';
import { pageMeta } from '../../lib/seo';

export const metadata = pageMeta({
  title: { absolute: 'Stock Charts & Technical Analysis · CatalystPit' },
  description: 'Research stocks with interactive charts, drawing tools, technical indicators, multiple chart layouts and source-linked market catalysts.',
  path: '/charts',
  // A query-driven tool, not thousands of indexable symbol/layout variants.
  robots: { index: false, follow: true },
});

export default function ChartsPage() { return <ChartsWorkspace />; }
