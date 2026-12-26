Create a JSON file with a unique lowercase hyphenated filename such as field-notes.json.
The filename becomes /blog/field-notes/ so keep it stable. Include title, summary,
date (YYYY-MM-DD) and an array of blocks in reading order. Each block has one key:

- p, h2 or quote takes plain text.
- link takes an object with label and an HTTPS url.
- images takes an array of objects with src, width, height, alt and caption.
  Add a source object with label and HTTPS url when a credit is needed. Put new
  images in writing/media and use their filenames, or reference an existing
  /assets/portfolio/ image. One image displays on its own. Two or more share a
  coverflow gallery.

Set "thumbnail" to an optional image object with src, width, height and alt (no caption required) for the rounded square blog index thumbnail. Use the same local or portfolio image source rules as image blocks.
Set "project" to a project slug to add an article link to its case page.
Set "draft": true while reviewing a post. Drafts and their case links appear only
in Vercel previews or with BLOG_DRAFTS=1 locally. Drafts are excluded from the
sitemap. A published post requires a date. Run npm run build and serve dist/.
