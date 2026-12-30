// Reading edition. Keep the shorter in-world entries in portfolio-content.js.
export const PROJECT_BRIEFS = {
  rae: {
    lead: 'Account managers were asking Rae the right questions in the wrong mode.',
    overview: 'I lead product for Rae, an AI platform for enterprise sales teams. I worked on getting Rae to choose between internal documents and web search automatically, then ran sessions with account managers to see where they still got stuck. Across product changes and hands-on training, monthly active users grew from 15 to 175.',
    chapters: [
      {
        title: 'What happens after the demo?',
        paragraphs: [
          'There were 350+ registered users on Rae. At one point, only 15 were active in a month. I wanted to understand what happened when an account manager went back to their desk and had an actual proposal to write.',
          'I started Rae Wednesdays. I’d sit with account managers across different industries and walk through how they researched a lead, found product information and put a proposal together. Sometimes the feature they were asking for already existed. That changed what I needed to work on.',
        ],
      },
      {
        title: 'The answer depended on a setting',
        paragraphs: [
          'Looking through conversation data, I could see people moving from writing an email to asking about a product or researching a competitor. They’d stay in the default mode throughout. That meant Rae could answer a product question without ever looking at our product documents.',
          'I worked through the response flow with Claude Code and Codex, rewrote prompts and adjusted the retrieval rules and automatic routing. The AI team reviewed the changes and validated them in staging.',
        ],
        image: 'rae-chat',
        caption: 'The sources beside the answer give an account manager a way to check what Rae used.',
      },
      {
        title: 'How would I know if it got better?',
        paragraphs: [
          'I built a set of 104 evaluation cases from roughly 4,000 conversations, covering English, Malay and Chinese. It gave us a repeatable way to revisit the kinds of questions people actually asked when we changed the response engine.',
          'I had a separate problem with adoption data. Conversation logs and product events were telling different stories about usage. I compared 30 months of activity across both sources and looked at which features people came back to. Proposal Generator stood out on both growth and depth of use, so I moved it up the roadmap.',
        ],
      },
      {
        title: 'Planning for the second visit',
        paragraphs: [
          'When we launched Competency Profiling with demos and group sessions, we saw both new users and people who’d stopped using Rae. I started treating the launch plan as part of the feature. Who would show it to the team? What would they try with it the next day?',
        ],
        takeaway: 'It’s hard to isolate the effect of any one release. The recovery happened across product changes, demos and repeated work with the sales teams.',
      },
    ],
  },
  sage: {
    lead: 'How much of the last two weeks can you actually remember when you get to physio?',
    overview: 'I built Sage on my own in a day at the Lovable Vibeathon. You can talk through how you’re feeling, check what Sage picked up and save it alongside your visits. The prototype made the final. It’s a way to keep track of your health between appointments, not a clinical tool.',
    chapters: [
      {
        title: 'The days in between',
        paragraphs: [
          'A couple of friends were recovering from ACL surgery. They’d go to physio, get their exercises and spend most of the week figuring out at home whether things were getting better.',
          'I was already asking ChatGPT questions about my own health. Every time, I had to decide which bits of history to explain again. I wanted one place where a question I had on Tuesday would still make sense at my next appointment.',
        ],
      },
      {
        title: 'Some days I just want to tap',
        paragraphs: [
          'I borrowed an idea from games I play every day. Give me a small set of things I can finish and let me get on with my day. For Sage, that became a daily check-in for mood, pain, medication and symptoms.',
          'A slider is great for recording how much something hurts. It’s pretty bad at capturing what you were doing when it started. That’s where voice came in.',
        ],
        image: 'sage-daily-check-in',
        caption: 'The quick check-in uses the same controls each day. The demo shows sample data.',
      },
      {
        title: 'Let me ramble first',
        paragraphs: [
          'I love how Todoist lets me say a task, a due date and a reminder in one breath. I wanted to be able to talk about my day in the same way, even if I jumped between a symptom, a medication and something I wanted to ask later.',
          'I built the interface in Lovable, used the Web Speech API for voice input and the Claude API to structure the note. Supabase held the record. The important screen for me was the one after I finished talking, where I could check the suggested entries before saving them.',
        ],
      },
      {
        title: 'What I’d test over a few weeks',
        paragraphs: [
          'I brought check-ins, documents and visit notes together in a timeline and spoke with physiotherapists about where that history might help their patients. A one-day build let me show the whole flow. It couldn’t tell me whether I’d still be using it three weeks later.',
        ],
        takeaway: 'The test I’d run next is simple. At the next appointment, can you find something you would otherwise have forgotten to mention?',
      },
    ],
  },
  reengage: {
    lead: 'Someone asking about a mobile plan could be a potential customer. Or they could have a complaint.',
    overview: 'I owned Rae Engage from discovery through launch and weekly experiments. We built a conversation that helps business visitors compare plans and gives sales enough context to follow up. In one pilot test, we cut the form from seven fields to three. Completion rose from 25% to 46%.',
    chapters: [
      {
        title: 'Which enquiries belong with sales?',
        paragraphs: [
          'Support requests, general enquiries and buying interest were coming through the same website. I worked with sales and customer experience teams to map what each visitor needed and what a salesperson would actually do with the information we collected.',
          'Business mobile plans had the highest volume. Keeping the pilot to one category meant we could work through the details of a useful conversation before trying to cover an entire catalogue.',
        ],
      },
      {
        title: 'Give people a reason to continue',
        paragraphs: [
          'If I’m comparing plans, I want to know what I get, what it costs and how long I’m signing up for. We let visitors explore those details in the conversation before deciding whether to speak to someone.',
          'I prototyped the journey and helped build it. I worked with the web, privacy and engineering teams on consent, what the agent should collect and how to pass a lead into Salesforce. We tested the handoff in staging before launch.',
        ],
        image: 'reengage-plan-details',
        caption: 'Visitors can expand a plan to check roaming and contract terms.',
      },
      {
        title: 'Where did people drop off?',
        paragraphs: [
          'Each week I looked at the funnel alongside what sales was hearing on calls. The form was one place we could run a fairly clean experiment. Which details did we need up front, and which could wait for a follow-up?',
          'A shorter form helped more people finish that step. I still wanted to see how many of the people who started a conversation went on to become leads. That’s a different denominator.',
        ],
        takeaway: 'In the earlier pilot, the share of engaged visitors who became leads rose from 7% to 18.1%. After launch, Rae Engage captured 400+ leads in under four months.',
      },
    ],
  },
  wattmana: {
    lead: 'My electricity bill went up. Was it the air conditioner, or was I just home more often?',
    overview: 'I built web and mobile prototypes of WattMana at a hackathon to see how far I could get with a Malaysian electricity bill and a few details about my routine. The app shows which appliances might explain the total and how much is still a mystery, without installing another meter.',
    chapters: [
      {
        title: 'Start with the bill I already have',
        paragraphs: [
          'I could look up how much electricity an appliance uses. The trouble was working backwards from a bill in ringgit to something I recognised in my day. Before I could try that, I needed a reliable monthly total.',
          'I built the reader to look for embedded text first and fall back to optical character recognition for scans. You get to review the figures before saving. A misread digit here would throw off every comparison that followed.',
        ],
      },
      {
        title: 'Leave the gap visible',
        paragraphs: [
          'The meter knows what the whole household used. I can only estimate what each device contributed from its power rating and how long I think I ran it.',
          'I could have scaled those estimates to fill the chart. That would have made my guesses look a lot more accurate than they were. Instead, I kept the difference visible so I could go back and question my assumptions.',
        ],
        image: 'wattmana-my-use',
        caption: 'In this example, 582 of 929 kWh are accounted for by estimates. That leaves 347 kWh unexplained.',
      },
      {
        title: 'One question per screen',
        paragraphs: [
          'On mobile I broke the bill into a short story. How much do I owe? What changed since last month? How much of that usage can I explain? I kept the history alongside it for anyone who wanted to look further back.',
        ],
        takeaway: 'I’d like to compare those estimates against readings from individual appliances. Until then, WattMana gives me a place to start investigating a high bill.',
      },
    ],
  },
  'ocean-world': {
    lead: 'I’ve been diving since I was ten. I wanted to give people a sense of why I keep going back.',
    overview: 'I designed and built this Three.js reef with help from Claude Code and Codex. You can swim up to a landmark to find a project, follow a guided dive or stay on the surface and read. The tricky part was letting people get a little lost without losing their way back.',
    chapters: [
      {
        title: 'How do you navigate a reef?',
        paragraphs: [
          'On a dive, I remember the shape of a reef or something I saw along the way. I wanted that same feeling of recognition here. I placed projects at distinct landmarks so you could remember where you’d been by what you’d seen.',
          'That works if you’re in the mood to explore. If you came here looking for a specific piece of work, swimming around to find it would get old pretty quickly. That’s why the same projects are available on the reading site.',
        ],
      },
      {
        title: 'Two ways through the water',
        paragraphs: [
          'I designed a guided route for people who want to look around without learning the controls. When you take over, the map and dive computer help you orient yourself. The route has to make sense from wherever you leave it.',
          'I tested that transition on a keyboard and a touch screen. On a phone, my thumbs occupy a good chunk of the view. A label can be perfectly legible and still be impossible to tap if it sits behind a control.',
        ],
        image: 'reef-portfolio-dive-hud',
        caption: 'Depth, direction and controls share the edges of the screen, leaving the reef in view.',
      },
      {
        title: 'Testing a place that keeps moving',
        paragraphs: [
          'I used Claude Code and Codex to work on the scene and reviewed the code as the world grew. I wrote repository instructions and added checks for things I didn’t want to have to rediscover on every dive, like overlapping labels and what happens when you return from a project.',
          'There’s a limit to what I can tell from a passing test. I still need to swim the route to feel whether the camera banks too abruptly or moves on before I’ve had time to look around.',
        ],
        takeaway: 'One of my favourite parts is the dive log. Two people can open the same portfolio and leave with a different record of where they went.',
      },
    ],
  },
  'rim-rush': {
    lead: 'I wanted a basketball game my friends and I couldn’t figure out in a week.',
    overview: 'We used to spend computer lab playing arcade basketball. Once we knew how to beat the defence, every game started to look the same. I designed Rim Rush and built it with Astra, adding passing, team tactics and opponents that adapt when you keep taking the same shot.',
    chapters: [
      {
        title: 'What changes when you can pass?',
        paragraphs: [
          'The thing I missed most in the 2v2 games I grew up with was being able to give my teammate the ball. I play basketball every week. Half the fun is seeing a defender commit and finding the person they’ve left open.',
          'Adding a pass opened up plays I’d wanted to try for years. I could use a screen, hit the player rolling to the rim or kick the ball out for a catch-and-shoot three. Now I needed a teammate who knew where to go.',
        ],
      },
      {
        title: 'Give the other three players a job',
        paragraphs: [
          'I added offensive and defensive tactics so you can influence how your teammate plays without controlling both players. On harder settings, the defence adjusts to repeated shots. A move that worked on the last possession might get you into trouble on the next one.',
          'The ten players have different ratings and signature moves. That gave me another lever to change the game before tip-off. Picking a different teammate changes which plays are worth trying.',
        ],
        image: 'rim-rush-tactics',
        caption: 'You can adjust how your team attacks and defends before going back on court.',
      },
      {
        title: 'One more game',
        paragraphs: [
          'I built 1v1, 2v2 and a four-round cup. The feature I cared about most was the invite link. My old computer lab friends and I could finally play each other again from different places.',
          'During one online match, a friend and I came up with a few changes. I sent them to Astra while we were playing. By the time the game ended we could refresh the page and try them.',
        ],
        takeaway: 'That became my favourite way to test the game. We could still remember exactly how the last possession felt when we tried the change.',
      },
    ],
  },
  openclaw: {
    lead: 'The first time my laptop replied to me on Telegram, I opened my API dashboard.',
    overview: 'I ran OpenClaw for three weeks to see which parts of my day could use an always-on assistant. I set up a knowledge base, recurring jobs and Git sync. The convenience was real. So was the cost of sending a whole workspace’s worth of instructions with a very short question.',
    chapters: [
      {
        title: 'Something I could message from anywhere',
        paragraphs: [
          'It took a few reinstalls and restarts before I got that first reply. I’d connected Telegram to an agent on my laptop using the Gemini API. I could send it something I wanted to read while I was out and come back to it later.',
          'I wrote rules for how the agent should use the workspace, set up a personal knowledge base and tried scheduled jobs. Git sync gave me a history of what changed between sessions.',
        ],
      },
      {
        title: 'The most interesting bill was for a status update',
        paragraphs: [
          'I asked for a quick update on the system. My message was about ten tokens long. The request carried roughly 20,000 additional input tokens once the agent’s identity, memory, instructions and tool calls came along for the ride.',
          'I spent about RM200 on API calls over the three weeks. That was my setup and my usage. What worried me was how easily I could repeat that overhead on a schedule without ever opening Telegram.',
        ],
      },
      {
        title: 'Always on means somewhere to run',
        paragraphs: [
          'My laptop was already juggling calls, browser tabs and coding tools. I was getting slow replies and timeouts and kept having to restart the agent. Moving the setup to my desktop made a noticeable difference.',
          'I published the setup and wrote about the failures. The part I’ve kept thinking about is how often I actually need the agent to be there when I’m away.',
        ],
        takeaway: 'Before scheduling a job now, I ask what it needs to remember from last time and what it needs to do before I come back. If both answers are “nothing”, I can probably just open a chat.',
      },
    ],
  },
};
