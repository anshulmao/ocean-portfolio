Copy sample.json to a unique lowercase hyphenated filename such as field-notes.json.
The filename becomes /blog/field-notes/ so keep it stable. Replace all sample text,
then add a top-level "date" in YYYY-MM-DD format. Every JSON file except sample.json
is published on deployment. Keep drafts outside this folder. Blocks each contain
one plain text key (p, h2 or quote). Run npm run build and serve dist/.
The noindex sample appears only in Vercel previews or with BLOG_SAMPLE=1 locally.
