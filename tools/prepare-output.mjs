// The former handcrafted Build Output API bundle only contained static files.
// It silently omitted /api/ask, so a successful upload could break live FAQ.
// Deploy the repository source via Vercel's integrated build instead.
console.error('Static-only prebuilt deploy disabled: it omits the FAQ function. Deploy repository source through the Vercel integrated build; see release/DEPLOYMENT.md.');
process.exitCode = 1;
