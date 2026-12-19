import { notFound } from 'next/navigation';
import { PUBLIC_SCREENS } from '../../../../lib/screener-presets.mjs';
import { readScreenerScreensRoom } from '../../../../lib/rooms-server.mjs';
import { pageMeta } from '../../../../lib/seo';
import ResearchScreen from './ResearchScreen';

export const revalidate = 300;
export const dynamicParams = false;
export function generateStaticParams() {
  return PUBLIC_SCREENS.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const def = PUBLIC_SCREENS.find(s => s.slug === slug);
  if (!def) notFound();
  return pageMeta({
    title: def.heading,
    description: def.question + ' View ranked matches, screening rules and company research.',
    path: '/research/screens/' + slug,
  });
}

export default async function Page({ params }) {
  const { slug } = await params;
  const def = PUBLIC_SCREENS.find(s => s.slug === slug);
  if (!def) notFound();
  // All seven destinations reuse the existing cached public list. Never fetch member quotes here.
  const snapshot = await readScreenerScreensRoom();
  const result = snapshot?.screens.find(s => s.slug === slug);
  return <ResearchScreen slug={slug} result={result || null} rebuilt={result ? snapshot.updatedAt : null} />;
}
