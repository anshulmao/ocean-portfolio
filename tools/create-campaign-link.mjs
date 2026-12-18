import {campaignProperties} from '../ocean-refined/analytics-privacy.js';
const [page='profile',source='linkedin',medium='social',campaign='portfolio']=process.argv.slice(2);
const paths={profile:'/profile.html',ocean:'/ocean.html',rae:'/projects/rae/',reengage:'/projects/reengage/'};
const params=new URLSearchParams({utm_source:source,utm_medium:medium,utm_campaign:campaign});
if(!paths[page]||Object.keys(campaignProperties(params.toString())).length!==3)throw Error('Use approved page/source/medium/campaign labels from release/JOURNEY_ANALYTICS.md; no recipient names or arbitrary tags.');
console.log(`https://anshulramprasad-portfolio.vercel.app${paths[page]}?${params}`);
