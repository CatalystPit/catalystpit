// Deterministic fixtures: public /news has a separate, readable news and SEC stream.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeNewsText, newsSections, newsStoryKey } from '../src/lib/news-display.mjs';
import { normalizeArticles, filterArticles } from '../src/lib/news-feed-view.mjs';
import { impactOf } from '../src/lib/impact.js';
let n=0;
const check=(label,fn)=>{fn();console.log('PASS '+label);n++;};
const eq=(a,b)=>assert.deepEqual(a,b);
const mut=process.env.VERIFY_MUTATE;
const decode=mut==='nodecode'?v=>v:decodeNewsText;
const partition=mut==='mixfilings'?a=>({reporting:a,filings:[]}):newsSections;
check('single-encoded publisher quotes',()=>eq(decode('Why &#x2018;AI&#x2019; matters'),'Why ‘AI’ matters'));
check('double-encoded publisher quotes',()=>eq(decode('&amp;#x2018;News&amp;#8217;'),'‘News’'));
check('named entities and financial symbols',()=>eq(decode('M&amp;A &mdash; $5&nbsp;billion'),'M&A — $5 billion'));
check('ordinary ampersand unchanged',()=>eq(decode('S&P 500'),'S&P 500'));
check('invalid Unicode cannot throw',()=>eq(decode('&#x110000; &#xD800; &#0;'),'&#x110000; &#xD800; &#0;'));
check('unrecognized entities unchanged',()=>eq(decode('&notarealentity;'),'&notarealentity;'));
const raw=[
 {title:'What &amp;#x2018;AI&amp;#x2019; means',source:'Reuters',category:'AI',ticker:'NVDA',summary:'A &amp; B',url:'https://example.com/a',published:'2026-12-18T10:00:00Z'},
 {title:'NVDA · material agreement',source:'SEC 8-K',category:'SEC',ticker:'NVDA',url:'https://sec.gov/a'},
 {title:'SEC proposes rule',source:'Bloomberg',category:'SEC',url:'https://example.com/b'},
 {title:'AAPL · board change',source:'SEC 8-K',category:'SEC',ticker:'AAPL',url:'https://sec.gov/b'},
 {title:'Closing bell',source:'Reuters',category:'MARKETS',url:'https://example.com/c'},
];
const articles=normalizeArticles(raw,{now:Date.parse('2026-12-18T11:00:00Z')});
check('shared SSR/client normalizer decodes text, preserves identity and dates',()=>{
 eq(articles[0].headline,'What ‘AI’ means');eq(articles[0].summary,'A & B');
 eq(articles[0].published,'2026-12-18T10:00:00.000Z');eq(articles[0].mins,60);eq(articles[0].url,raw[0].url);
});
check('split retains every article and its relative order',()=>{
 const {reporting,filings}=partition(articles);
 eq(reporting,[articles[0],articles[2],articles[4]]);eq(filings,[articles[1],articles[3]]);
});
check('source alone does not mislabel newspaper SEC reporting as a filing',()=>eq(partition(articles).reporting[1],articles[2]));
check('ticker filter reaches both sections',()=>{
 const {reporting,filings}=partition(filterArticles(articles,{ticker:'nvda',impactOf}));
 eq(reporting,[articles[0]]);eq(filings,[articles[1]]);
});
check('a filing-only ticker still has its row',()=>{
 const {reporting,filings}=partition(filterArticles(articles,{ticker:'aapl',impactOf}));
 eq(reporting,[]);eq(filings,[articles[3]]);
});
check('category and source filtering still apply before grouping',()=>{
 const {reporting,filings}=partition(filterArticles(articles,{category:'SEC',hiddenSources:new Set(['Bloomberg']),impactOf}));
 eq(reporting,[]);eq(filings,[articles[1],articles[3]]);
});
check('stable keys differ across distinct URLs',()=>assert.notEqual(newsStoryKey(articles[1]),newsStoryKey({...articles[1],url:'https://sec.gov/other'})));
check('decoded markup is still plain text and never injected as HTML',()=>{
 eq(decode('&lt;img src=x onerror=alert(1)&gt;'),'<img src=x onerror=alert(1)>');
 const card=readFileSync(new URL('../src/components/NewsStoryCard.jsx',import.meta.url),'utf8');
 assert.doesNotMatch(card,/dangerouslySetInnerHTML|innerHTML/);
 assert.match(card,/\{n\.headline\}/);assert.match(card,/\{n\.summary\}/);
});
const feed=readFileSync(new URL('../src/components/NewsFeed.jsx',import.meta.url),'utf8');
check('actual NewsFeed renders the grouped filtered results',()=>{
 assert.match(feed,/newsSections\(filtered\)/);
 assert.match(feed,/reporting\.slice\(1,reportLimit\)/);
 assert.match(feed,/filings\.slice\(0,filingLimit\)/);
 assert.match(feed,/setReportLimit\(v=>v\+15\)/);
 assert.match(feed,/setFilingLimit\(v=>v\+15\)/);
});
console.log(n+' passed');
