Create a JSON file with a unique lowercase hyphenated filename such as field-notes.json.
The filename becomes /blog/field-notes/ so keep it stable. Include title, summary,
date (YYYY-MM-DD) and an array of blocks. Each block has one key, such as p, h2
or quote for plain text, link for an HTTPS link, or figures for named screenshots.

Set "draft": true while reviewing a post. Drafts appear only in Vercel previews
or with BLOG_DRAFTS=1 locally, and are excluded from the sitemap. A published
post requires a date. Run npm run build and serve dist/ to review the output.
