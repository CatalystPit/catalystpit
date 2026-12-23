import FilingStory, { filingStoryMetadata } from '../FilingStory';
import { FILING_STORIES } from '../../../lib/research/filing-stories.mjs';

const story = FILING_STORIES.find(item => item.slug === 'form-4-vs-13f-vs-congress-stock-trades');
export const metadata = filingStoryMetadata(story);
export default function Page() { return <FilingStory story={story} />; }
