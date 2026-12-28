# Project links and internal navigation

The project CTA's visual placement is independent of whether it leaves the site.
The articles and interactive portfolio are on-site destinations; opening them
should count as their corresponding internal navigation intents and arrivals,
not outbound clicks. Genuine external project links still record a click once.

When interpreting historical data recorded before this fix, filter out all of
the portfolio's own destination aliases before counting outbound clicks.
Historical journey-only totals without a destination field may be inflated;
report them as approximate instead of rewriting historical events.

Synthetic browser tests cover the article and reef link paths plus a real
external-link click without following that third-party destination.
