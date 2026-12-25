// The two pages that are neither the portfolio nor a project: the privacy notice and the page for an address that does
// not exist. Both wear the reading site's chrome (daybreak-chrome.mjs) and are written here, in one place, so the build
// only has to write them out. Titles come from IDENTITY, like every other page's.
import {IDENTITY} from '../ocean-refined/portfolio-content.js';
import {daybreakUtilityPage} from './daybreak-chrome.mjs';

const bare = (title) => title.replace(' · ' + IDENTITY.name, '');

// What the privacy notice says is a record of what the site does: change a sentence only when the behaviour changes.
const PRIVACY = `<h1>Privacy</h1>
<h2>Feedback</h2>
<p>When you choose Send feedback, your star rating, optional reason and note, and dive depth (zero for reading-page or surface log feedback) are saved privately in Supabase for Anshul. Name and email are optional and stored only when you choose to include them; asking to get in touch requires an email so Anshul can reply. Feedback and contact details are not published or included in visit analytics.</p>
<h2>Reef photos</h2>
<p>Taking a photo downloads it to your device. Only choosing “Send to Anshul” uploads a reduced-size copy to private Supabase storage. Photos you send are not published automatically.</p>
<h2>Analytics</h2>
<p>PostHog analytics measures page visits and actions such as opening a project, diving, clicking a résumé link or successfully sending a note. On the reading pages it also records how quickly the page loaded and responded, and how much its layout shifted. Once per visit it records whether the 3D ocean loaded and how smoothly it ran: the graphics family (such as Apple or Adreno), the quality level, a screen-width class and frame times, and the name of a script that failed. None of this identifies your device.</p>
<p>No person profiles are created and your IP address is not stored in analytics. PostHog uses a pseudonymous browser ID; this is not a promise of complete anonymity. Session recordings and automatic form capture are disabled. Messages, feedback reasons, contact details and photo contents are not included in analytics; URL queries and fragments are removed.</p>
<p>Analytics is on by default and can be turned off here or in Settings; it stays off if your browser sends Do Not Track or Global Privacy Control.</p>
<button type="button" data-analytics-toggle hidden>Analytics on · turn off</button>
<p>A separate tab-session journey records a finite set of sections seen, project actions, coarse dive checkpoints and tour outcomes. Sections count as seen after two visible seconds; ten active seconds is an engagement signal, not proof of reading. A random journey ID resets after 30 minutes without active-page measurement or a recorded action. Detailed swim tracks, coordinates, species lists, images and raw dive logs stay local. Only approved campaign labels are carried across pages in the same tab-session; names, emails and arbitrary link tags are discarded. The owner dashboard summarises journeys without displaying their IDs or joining them across sessions.</p>
<h2>Storage and retention</h2>
<p>Preferences, analytics choices and local exploration records may be stored in your browser. Clearing site data removes these local records. Submitted feedback, photos and FAQ questions and answers remain privately stored until Anshul deletes them. To request deletion, <a href="mailto:anshulramprasad@gmail.com">contact Anshul</a> with the approximate submission date and details that identify your submission.</p>
<p>Submission protection uses temporary request counters and a keyed hash of a network address, removed on the next submission after two days. Supabase, PostHog and the hosting provider may process technical request logs. External links have their own privacy practices.</p>`;

const NOT_FOUND = `<h1>This part of the reef is uncharted.</h1><a href="/ocean.html">${IDENTITY.actions.dive}</a> · <a href="/">${IDENTITY.actions.read}</a>`;

export const privacyPage = () => daybreakUtilityPage({title: bare(IDENTITY.titles.privacy), content: PRIVACY});
export const notFoundPage = () => daybreakUtilityPage({title: bare(IDENTITY.titles.notFound), analytics: false, content: NOT_FOUND});
