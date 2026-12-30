// Reading-project-only screenshots of the playable reef.
// Source: verified current-main desktop CI captures; the immersive case and shared copy remain unchanged.
export const REEF_GALLERY_MEDIA = {
  'reef-portfolio-dive-hud': { src: './assets/portfolio/reef-portfolio-dive-hud.webp', alt: "A view of the underwater reef with the dive computer and on-screen controls", caption: "Underwater dive controls", description: "Depth and dive information stay visible while navigating the reef.", kind: 'scene', width: 1280, height: 800 },
  'reef-portfolio-helmet': { src: './assets/portfolio/reef-portfolio-helmet.webp', alt: "The Helmet underwater landmark with a sea turtle nearby", caption: "The Helmet", description: "The guided route visits the Helmet, one of the portfolio’s underwater landmarks.", kind: 'scene', width: 1280, height: 800 },
  'reef-portfolio-nautilus': { src: './assets/portfolio/reef-portfolio-nautilus.webp', alt: "The Nautilus underwater landmark in the playable reef", caption: "The Nautilus", description: "One of the project stops to discover while exploring.", kind: 'scene', width: 1280, height: 800 },
  'reef-portfolio-guided-reef': { src: './assets/portfolio/reef-portfolio-guided-reef.webp', alt: "Coral and the reef during a guided flyby through the underwater world", caption: "Guided reef exploration", description: "Follow a guided route through the reef.", kind: 'scene', width: 1280, height: 800 },
  'reef-portfolio-dive-log': { src: './assets/portfolio/reef-portfolio-dive-log.webp', alt: "The interactive dive log showing a test dive’s timeline and recorded milestones", caption: "Dive log", description: "A completed test dive illustrates the logged route and milestones.", kind: 'scene', width: 1280, height: 800 },
  'reef-portfolio-island-sailing': { src: './assets/portfolio/reef-portfolio-island-sailing.webp', alt: "The island and boat helm in the playable ocean world", caption: "At the boat helm", description: "Explore above the waterline as well as below it.", kind: 'scene', width: 1280, height: 800 },
};
export const extraReefScreens = (projectId) => projectId === 'ocean-world' ? Object.keys(REEF_GALLERY_MEDIA) : [];
