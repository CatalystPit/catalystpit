import FilingStory, { filingStoryMetadata } from '../FilingStory';
import { FILING_STORIES } from '../../../lib/research/filing-stories.mjs';

const story = FILING_STORIES.find(item => item.slug === 'hb-fuller-ams-acquisition-financing-december-2026');
export const metadata = filingStoryMetadata(story);
export default function Page() { return <FilingStory story={story} />; }
