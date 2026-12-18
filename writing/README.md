# Field Notes

Add one Markdown file per post in this folder. The filename is its permanent URL: `my-note.md` becomes `/blog/my-note/`. The build generates the index, canonical URLs, article metadata and sitemap. No account, database or CMS is needed.

Use this header:

```markdown
---
title: My note
date: 2026-12-18
topic: AI agents
summary: One line that explains what a reader will take away.
kind: article
---
Start writing here.

## A section heading

Use paragraphs, **bold**, inline `code`, HTTPS Markdown links, and simple ordered or unordered lists. Raw HTML is rendered as text.
```

- Only commit material ready for public review. Keep private drafts outside this folder.
- For a post originally published elsewhere, use `kind: linked` and an `original: https://…` URL. Its local page is clearly labeled as an overview and links to the full piece.
- Optional: `project: sage` adds a link to the matching portfolio project. Leave `date` out when the public publication date isn't established.
- Run `npm run test:build` and `node tools/test-field-notes-browser.mjs` before opening a PR. Nothing goes live until the PR is merged.
