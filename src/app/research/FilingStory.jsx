import ResearchShare from './ResearchShare';
import { BrandStyles, Footer, TopNav } from '../../lib/cp-shared';
import { canonical, pageMeta, SITE_NAME } from '../../lib/seo';
import { FILING_STORIES, storyArticleSchema, storyPath } from '../../lib/research/filing-stories.mjs';

const link = { color: 'var(--cp-green)', textDecoration: 'underline', textUnderlineOffset: 3 };
const panel = { border: '1px solid var(--cp-border)', borderRadius: 10, padding: 18, background: 'var(--cp-white)' };
const cell = { padding: '10px 12px', textAlign: 'left', borderBottom: '1px solid var(--cp-border)', verticalAlign: 'top' };
const displayDate = date => new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'));

export function filingStoryMetadata(story) {
  // Search title stays concise; preserve the original headline for readers, schema and social.
  const meta = pageMeta({ title: story.seoTitle ?? story.title, description: story.description, path: storyPath(story), ogType: 'article' });
  return { ...meta, openGraph: { ...meta.openGraph, title: story.title }, twitter: { ...meta.twitter, title: story.title } };
}

export function FilingStoryList({ exclude = null }) {
  return <ul style={{ padding: 0, margin: '16px 0', listStyle: 'none', display: 'grid', gap: 12 }}>
    {FILING_STORIES.filter(story => story.slug !== exclude).map(story => <li key={story.slug} style={panel}>
      <a href={storyPath(story)} style={{ ...link, fontWeight: 700, fontSize: 18 }}>{story.title}</a>
      <p style={{ margin: '6px 0', fontSize: 15 }}>{story.description}</p>
      <time dateTime={story.published} style={{ color: 'var(--cp-muted)', fontSize: 13 }}>{displayDate(story.published)}</time>
    </li>)}
  </ul>;
}

export default function FilingStory({ story }) {
  const path = storyPath(story);
  const schema = storyArticleSchema(story, canonical, SITE_NAME);
  return <>
    <BrandStyles />
    <TopNav />
    <main style={{ color: 'var(--cp-text)', background: 'var(--cp-bg)' }}>
      <article style={{ maxWidth: 800, margin: '0 auto', padding: '32px 18px', fontSize: 17, lineHeight: 1.65, minWidth: 0, overflowWrap: 'break-word' }}>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replaceAll('<', '\\u003c') }} />
        <nav aria-label="Research breadcrumb" style={{ fontSize: 14, marginBottom: 16 }}>
          <a style={link} href="/">Home</a> / <a style={link} href="/research">Research</a>
        </nav>
        <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--cp-green)' }}>
          <a style={link} href="/research/editorial-standards">CATALYST PIT RESEARCH</a> · <time dateTime={story.published}>{displayDate(story.published)}</time>
        </div>
        <h1 style={{ fontSize: 'clamp(29px,5vw,46px)', lineHeight: 1.12, margin: '12px 0 18px', color: 'var(--cp-ink)' }}>{story.title}</h1>
        <p style={{ ...panel, margin: '16px 0' }}>{story.answer}</p>
        <p style={{ fontSize: 14 }}><a href="#sources" style={link}>Verify the source documents</a> · <a href="#research-tools" style={link}>Explore the stock research</a></p>
        <ResearchShare title={story.title} url={canonical(path)} />
        <div role="region" aria-label={story.table.caption} tabIndex={0}
          style={{ ...panel, overflowX: 'auto', maxWidth: '100%', margin: '24px 0' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 15, fontVariantNumeric: 'tabular-nums' }}>
            <caption style={{ textAlign: 'left', fontWeight: 700, padding: '0 0 12px' }}>{story.table.caption}</caption>
            <thead><tr>{story.table.headings.map(heading => <th key={heading} scope="col" style={cell}>{heading}</th>)}</tr></thead>
            <tbody>{story.table.rows.map((row, i) => <tr key={i}>{row.map((value, j) => j === 0
              ? <th key={j} scope="row" style={cell}>{value}</th>
              : <td key={j} style={cell}>{value}</td>)}</tr>)}</tbody>
          </table>
        </div>
        {story.sections.map(section => <section key={section.heading}>
          <h2 style={{ lineHeight: 1.25, fontSize: 24, marginTop: 30 }}>{section.heading}</h2>
          {section.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
        </section>)}
        <section id="sources" style={{ ...panel, marginTop: 28, scrollMarginTop: 80 }}>
          <h2 style={{ fontSize: 22, marginTop: 0 }}>Sources and methodology</h2>
          <p style={{ fontSize: 15 }}>{story.method}</p>
          <ol style={{ paddingLeft: 24, fontSize: 15 }}>{story.sources.map(([name, href]) =>
            <li key={href} style={{ margin: '8px 0' }}><a href={href} style={link}>{name}</a></li>)}</ol>
          <p style={{ fontSize: 13, color: 'var(--cp-muted)', marginBottom: 0 }}>Historical filing analysis, not an investment recommendation.</p>
        </section>
        <section id="research-tools" style={{ scrollMarginTop: 80 }}>
          <h2 style={{ fontSize: 24, marginTop: 30 }}>Continue your research</h2>
          <ul style={{ paddingLeft: 24 }}>{story.links.map(([label, href]) => <li key={href}><a href={href} style={link}>{label}</a></li>)}</ul>
          <p><a href="/watchlist" style={link}>Sign in to save stocks to your free watchlist</a> or <a data-google-vignette="false" href="/research/feed.xml" style={link}>follow research via RSS</a>. <a data-google-vignette="false" href="https://newsletter.catalystpit.com/?utm_source=catalystpit&utm_medium=website&utm_campaign=filing_story" style={link}>Get the free market brief</a>.</p>
        </section>
        <aside style={{ borderTop: '1px solid var(--cp-border)', marginTop: 24 }}>
          <h2 style={{ fontSize: 24 }}>More filing research</h2>
          <FilingStoryList exclude={story.slug} />
          <p><a href="/research" style={link}>Read our SEC Form 4 guide and all research notes</a></p>
        </aside>
      </article>
    </main>
    <Footer />
  </>;
}


