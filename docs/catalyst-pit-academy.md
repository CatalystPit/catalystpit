# Catalyst Pit Academy (December 26, 2026 review candidate)

Twenty free lessons in eight modules; 42,874 editorial words, 60 knowledge checks, final examination (100 points) and applied equity research project (100 points). The final video inventory totals 33,258 seconds (9 hours 14 minutes). The approved revised curriculum and media inventory supersede the December 24 prototype, not its design and routing architecture.

- Lessons 1–2 are public; 3–20 are unlisted as of December 26. The owner-channel read-only listing returned all 20 IDs, titles, actual durations, thumbnails, and processed status. Every duration matches the reviewed master within one second, including lessons 12, 13, 16, 17, and 18. The local expected SHA-256 is not an assertion that YouTube's encoded bytes match the MP4.
- Each registered upload is embedded on its lesson; the Academy index uses lazy thumbnails, no players. Only public videos have dedicated indexable watch pages and VideoObject markup. Do not claim an unverified transcript or upload changes.
- The owner controls YouTube publication. To update visibility later, verify it through the owner channel and change the record in youtube-videos.mjs. No automatic provider API or database access from the website.
- Progress is local-browser only. The final exam scores the 20 questions client-side; the cases, memo and project use self-assessed rubrics. Not an accredited qualification.
- No additional paid services, MP4 hosting, API keys, database usage, quotas, or cron jobs. Do not merge or deploy without owner approval.
- Run node scripts/verify-academy.mjs, then the existing Verify CI and Next production build. Verify all embeds with a referrer on a signed-out browser on the review preview before production approval. No re-uploading, re-rendering, or changing visibility.
