import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';
import { slugify } from '../src/utils/slug.js';

const prisma = new PrismaClient();

const POST_COUNT = Number(process.env.SEED_POSTS ?? 2500);
const USER_COUNT = 150;
const PASSWORD = 'password123';

let seed = 42;
function rand(): number {
  seed = (seed * 1664525 + 1013904223) % 2 ** 32;
  return seed / 2 ** 32;
}
function pick<T>(items: readonly T[]): T {
  return items[Math.floor(rand() * items.length)];
}
function randomDate(daysBack: number): Date {
  return new Date(Date.now() - Math.floor(rand() * daysBack * 86_400_000));
}

const COMMUNITIES = [
  ['webdev', 'A place for web developers to share projects and ask questions.'],
  ['programming', 'Computer programming discussions, news, and help.'],
  ['javascript', 'Everything about JavaScript and the web platform.'],
  ['reactjs', 'A community for React developers.'],
  ['learnprogramming', 'A subreddit for learning how to program.'],
  ['computerscience', 'Computer science theory, papers, and careers.'],
  ['gaming', 'A community for (almost) anything gaming related.'],
  ['movies', 'News and discussion about films.'],
  ['music', 'The musical world: news, releases, and discussion.'],
  ['books', 'A community for readers and book recommendations.'],
  ['todayilearned', 'You learn something new every day.'],
  ['askscience', 'Got a science question? Ask it here.'],
  ['cooking', 'Recipes, techniques, and kitchen talk.'],
  ['fitness', 'Training, nutrition, and progress.'],
  ['photography', 'Photos, gear, and technique.'],
  ['university', 'Student life, courses, and campus talk.'],
  ['cscareerquestions', 'Questions about careers in software.'],
  ['design', 'Design inspiration, critique, and resources.'],
  ['startups', 'Building and launching new products.'],
  ['datascience', 'Data, statistics, and machine learning.'],
] as const;

type CommunityName = (typeof COMMUNITIES)[number][0];

interface CommunityContent {
  titles: readonly string[];
  bodies: readonly string[];
}

const COMMUNITY_CONTENT: Record<CommunityName, CommunityContent> = {
  webdev: {
    titles: [
      'Finally shipped my first full-stack web app after 3 months',
      'What CSS trick saved you the most time this year?',
      'Looking for honest feedback on my portfolio site',
      'REST vs GraphQL for a mid-size team project',
      'How do you handle responsive tables on mobile?',
      'Why I switched my side project from a monolith to Vite + Express',
      'Favorite free tools for checking web accessibility?',
      'How do you structure environment variables across dev and prod?',
    ],
    bodies: [
      'I kept the stack deliberately minimal—React, Express, and Postgres—and focused on clean API boundaries instead of chasing trends. Happy to share lessons learned.',
      'After testing three different layouts on mobile Safari, flexbox with a simple card fallback beat every CSS grid hack I tried.',
      'Would love a quick critique on typography, spacing, and load times. Everything is deployed on free tiers right now.',
    ],
  },
  programming: {
    titles: [
      'The best debugging advice I ever received',
      'Why does this SQL query return duplicate rows on a LEFT JOIN?',
      'What is the hardest bug you have ever fixed?',
      'A beginner-friendly explanation of database indexes',
      'Postgres vs MySQL for a production backend in 2026',
      'Notes from refactoring a 4,000-line legacy service',
      'How do you write tests for race conditions?',
      'What is one engineering habit you wish you started earlier?',
    ],
    bodies: [
      'The short version: measure first, then optimize. I spent two days guessing before running EXPLAIN ANALYZE and finding the real bottleneck in one query.',
      'Writing a minimal reproduction test before touching production code saved me twice this week. Curious how everyone else approaches flaky bugs.',
      'Sometimes the boring, explicit solution beats the clever abstraction every single time.',
    ],
  },
  javascript: {
    titles: [
      'What is the most underrated feature of modern JavaScript?',
      'Is it worth learning TypeScript before diving deep into Node?',
      'Understanding AbortController for cancelling stale fetch calls',
      'Common async/await pitfalls that still trip up senior devs',
      'Why structuredClone replaced my deep-copy helper everywhere',
      'ESM vs CommonJS quirks in Node 22',
      'How do you avoid floating-point surprises in JS?',
      'Favorite lightweight alternatives to heavy date libraries?',
    ],
    bodies: [
      'AbortController is one of those built-in APIs I ignored for years, and now I use it in almost every search box and data-fetching hook.',
      'Once you get past the initial config friction, strict TypeScript catches an entire category of undefined-property bugs before you even save the file.',
      'Curious what modern browser or Node APIs replaced third-party npm packages in your projects recently.',
    ],
  },
  reactjs: {
    titles: [
      'How do you structure a medium-sized React + Vite app in 2026?',
      'A practical guide to optimistic UI updates with rollback',
      'When do you actually need useMemo and useCallback?',
      'Fixing infinite re-render loops caused by unstable effect dependencies',
      'Context API vs Zustand for auth and UI state',
      'How do you handle infinite scroll without duplicate items?',
      'Clean patterns for modal dialogs and focus management in React',
      'Lessons learned after migrating a Next.js app to a pure React SPA',
    ],
    bodies: [
      'Separating the request key, loader ref, and pagination state eliminated every duplicate-item bug in our infinite feed.',
      'Optimistic updates make voting and bookmarking feel instant, as long as you cleanly roll back when the server rejects the request.',
      'For auth state that rarely changes, plain React Context keeps things completely transparent and easy to debug.',
    ],
  },
  learnprogramming: {
    titles: [
      'What should I build after finishing the HTML/CSS/JS basics?',
      'How do you stay motivated when stuck on a bug for hours?',
      'I built a tiny Pomodoro study timer—my first real project!',
      'Is reading documentation supposed to feel this overwhelming at first?',
      'How long did it take before Git stopped feeling scary?',
      'Best free resources for understanding HTTP and REST APIs?',
      'Should I learn SQL deeply before using an ORM like Prisma?',
      'Finally understood recursion today and it feels amazing',
    ],
    bodies: [
      'I used to jump from tutorial to tutorial without building anything myself. Building one small project from scratch taught me more in two weeks than six months of videos.',
      'Every time I get stuck now, I rubber-duck the problem in a text file line by line. Half the time I spot the typo before I finish typing.',
      'Any advice for a beginner trying to move from small scripts to a full client-server project?',
    ],
  },
  computerscience: {
    titles: [
      'Intuitive explanation of B-Trees and why databases love them',
      'Favorite CS paper that every undergrad should read?',
      'How consistent hashing works in distributed caches',
      'Why Big-O notation hides real-world CPU cache effects',
      'Graph algorithms you actually run into outside of interviews',
      'Understanding ACID isolation levels with concrete examples',
      'Compiler design: is writing a tiny interpreter a good weekend project?',
      'How TLS handshakes establish trust in milliseconds',
    ],
    bodies: [
      'Once I visualized B-Tree node splits and disk page reads, composite database indexes finally clicked.',
      'Writing a small tree-walk interpreter in 500 lines demystified lexing, parsing, and closures more than any textbook chapter.',
      'What classic computer science concept surprised you by showing up in everyday software engineering?',
    ],
  },
  gaming: {
    titles: [
      'What indie game completely stole your weekend recently?',
      'Unpopular opinion: shorter 12-hour games are better than 100-hour open worlds',
      'What is the most memorable boss fight you have ever played?',
      'Co-op games that are actually fun for a group of 4 friends?',
      'Does anyone else miss split-screen couch multiplayer?',
      'Soundtracks that instantly take you back to your childhood',
      'What game had the best tutorial without feeling like a tutorial?',
      'Finally 100% completed my backlog game after two years',
    ],
    bodies: [
      'Give me a tightly paced 15-hour campaign with zero filler over a giant map packed with repetitive collectibles any day.',
      'We tried three different co-op games this weekend and ended up laughing for four hours straight on an indie puzzle platformer.',
      'Drop your favorite hidden gems—especially games that run smoothly on a regular laptop.',
    ],
  },
  movies: {
    titles: [
      'What movie has the best opening 10 minutes of all time?',
      'Sci-fi films that aged surprisingly well over the last 20 years',
      'What is a movie you loved way more on the second rewatch?',
      'Practical effects vs CGI: which scenes still blow your mind?',
      'Recommend a tight thriller under 100 minutes',
      'Movies where the score completely elevates a quiet scene',
      'What director never misses for you?',
      'Watched a classic black-and-white courtroom drama last night and was hooked',
    ],
    bodies: [
      'Rewatched it last night with fresh eyes and noticed at least five foreshadowing details I completely missed the first time.',
      'There is something unbeatable about a lean 95-minute thriller that gets straight to the tension without a bloated third act.',
      'Looking for weekend recommendations—bonus points for smart mysteries or character-driven sci-fi.',
    ],
  },
  music: {
    titles: [
      'What album do you consider a true 10/10 with zero skips?',
      'Best instrumental playlists for deep focus and studying?',
      'Songs with an unexpected key change that gives you chills',
      'What live performance is even better than the studio recording?',
      'How do you discover new artists outside of algorithm playlists?',
      'Underrated basslines that carry the entire track',
      'What genre did you unexpectedly fall in love with this year?',
      'First concert you ever went to—how did it hold up?',
    ],
    bodies: [
      'I put on a full album from start to finish while commuting this morning instead of shuffling singles, and it completely changed how the tracks flowed.',
      'Always on the lookout for atmospheric jazz, lo-fi, or film scores that keep me focused without distracting lyrics.',
      'Share one track you have had on repeat all week and what makes it stand out.',
    ],
  },
  books: {
    titles: [
      'What book got you out of a long reading slump?',
      'Best non-fiction books that read like a thriller?',
      'How do you decide when to DNF (did not finish) a book?',
      'Favorite sci-fi trilogy with a satisfying ending?',
      'Physical books vs e-readers vs audiobooks—what is your setup?',
      'A short novel under 200 pages that stayed with you for years',
      'What classic novel actually lived up to the hype?',
      'Just finished my 15th book of the year—mini reviews inside',
    ],
    bodies: [
      'I used to force myself to finish every book I started, which made reading feel like homework. Giving myself permission to drop a book after 50 pages doubled how much I read.',
      'Switching to 20 minutes of reading before bed instead of scrolling my phone was the easiest habit upgrade I made all year.',
      'Looking for my next read—open to mystery, historical fiction, or hard sci-fi.',
    ],
  },
  todayilearned: {
    titles: [
      'TIL that honey found in ancient Egyptian tombs is still edible thousands of years later',
      'TIL octopuses have three hearts and blue copper-based blood',
      'TIL the Eiffel Tower grows up to 15 cm taller during hot summer days',
      'TIL astronauts cannot burp properly in microgravity due to lack of buoyancy',
      'TIL Oxford University is older than the Aztec Empire',
      'TIL bananas are botanically berries, while strawberries are not',
      'TIL the shortest war in recorded history lasted less than 45 minutes',
      'TIL sharks have existed on Earth longer than trees',
    ],
    bodies: [
      'Low moisture content, natural acidity, and trace hydrogen peroxide create an environment where bacteria simply cannot survive.',
      'Thermal expansion in the iron lattice causes the structure to expand noticeably on peak summer afternoons and contract back in winter.',
      'Fell down a Wikipedia rabbit hole during lunch and thought this was too neat not to share.',
    ],
  },
  askscience: {
    titles: [
      'Why does the sky turn orange and red at sunset but stay blue at noon?',
      'How do noise-cancelling headphones cancel sound in real time?',
      'Why does hot water sometimes freeze faster than cold water?',
      'How do satellites stay in orbit without constantly burning fuel?',
      'Why do we hear the ocean when we hold a seashell to our ear?',
      'How do migrating birds navigate thousands of miles accurately?',
      'What actually happens at the molecular level when metal rusts?',
      'Why is lightning hotter than the surface of the Sun?',
    ],
    bodies: [
      'I know it relates to Rayleigh scattering and the longer atmospheric path at low angles, but I would love a clear breakdown of why green skies rarely happen.',
      'Curious about the physics and engineering constraints—especially how fast the DSP loop has to run to invert ambient sound waves.',
      'Trying to explain this clearly to a high-school student without oversimplifying the underlying physics.',
    ],
  },
  cooking: {
    titles: [
      'What one technique immediately leveled up your home cooking?',
      'Best 20-minute weeknight dinners that actually taste amazing',
      'Cast iron vs stainless steel skillet—which do you reach for first?',
      'How do you get crispy roasted potatoes every single time?',
      'Finally nailed homemade garlic flatbread on the first try',
      'Underrated pantry spices that belong in every kitchen',
      'Meal prep ideas that do not get soggy by Thursday?',
      'Why salting your pasta water properly makes such a huge difference',
    ],
    bodies: [
      'Preheating the pan properly and drying proteins with a paper towel before searing changed my weeknight dinners overnight.',
      'Parboiling the potatoes with a pinch of baking soda before tossing them in olive oil gave me the crunchiest edges I have ever made.',
      'Looking for budget-friendly recipes that use overlapping ingredients so nothing goes to waste in the fridge.',
    ],
  },
  fitness: {
    titles: [
      'Consistency over perfection: 6 months of 3x/week strength training',
      'Best mobility warm-up if you sit at a desk all day?',
      'How do you balance running and lifting in the same week?',
      'Simple high-protein breakfasts that take under 5 minutes',
      'Finally hit my first strict bodyweight pull-ups!',
      'How much sleep improved my recovery more than any supplement',
      'Home dumbbell routine for busy exam weeks',
      'What gym myth did you believe when you first started?',
    ],
    bodies: [
      'Dropping from an unrealistic 6-day split to 3 focused full-body sessions meant I actually showed up every single week for six months.',
      'Ten minutes of thoracic rotations and hip flexor stretches before lifting completely fixed my lower-back tightness.',
      'Tracking workouts in a plain notebook kept me progressing steadily without overthinking macros.',
    ],
  },
  photography: {
    titles: [
      'Golden hour street shot from my walk home—feedback welcome',
      'Is a 35mm or 50mm prime lens better as your first upgrade?',
      'Tips for shooting sharp handheld photos at night without a tripod',
      'How learning composition mattered way more than upgrading my camera body',
      'Favorite lightweight travel tripod that fits in a backpack?',
      'Shooting RAW vs JPEG when you are just starting out',
      'How do you organize and back up thousands of photos?',
      'Before and after: subtle color grading makes all the difference',
    ],
    bodies: [
      'Spent a whole month shooting with a single prime lens and zooming with my feet—easily the fastest way I improved my framing.',
      'Keeping shutter speed above 1/125 and leaning against a wall let me capture clean night street scenes without cranking ISO too high.',
      'Would appreciate constructive critique on exposure and cropping.',
    ],
  },
  university: {
    titles: [
      'How do you organize group projects so one person does not do everything?',
      'Best study methods for heavy final exam weeks?',
      'Tips for balancing a full course load with a part-time job',
      'Show off your desk setup for late-night studying',
      'How early do you start preparing for midterms?',
      'What campus resource do most students forget exists?',
      'Surviving 8 AM lectures: what actually works?',
      'Just submitted my semester capstone project—feels unreal!',
    ],
    bodies: [
      'Breaking our semester project into clearly owned modules with weekly check-ins saved us from a last-minute integration nightmare.',
      'Active recall with short practice quizzes beat re-reading lecture slides by a mile this semester.',
      'Good luck to everyone heading into finals and project demos!',
    ],
  },
  cscareerquestions: {
    titles: [
      'The one thing I wish I knew before my first software internship',
      'How many real projects should be on a new-grad resume?',
      'Tips for explaining your architecture clearly in technical interviews',
      'Startup vs big tech for your first full-time engineering role?',
      'How do you prepare for system design questions as a junior?',
      'What actually stands out when reviewing student portfolios?',
      'Negotiating your first offer politely without burning bridges',
      'Transitioning from student side projects to production codebases',
    ],
    bodies: [
      'Being able to explain *why* you chose a database index, transaction lock, or auth flow matters way more in interviews than listing twenty frameworks.',
      'Ask questions early during your first week and keep a running doc of everything you learn—teammates love seeing steady ramp-up.',
      'Happy to review resumes or share what worked during my internship search.',
    ],
  },
  design: {
    titles: [
      'How whitespace and hierarchy fix 90% of cluttered UIs',
      'Favorite font pairings for clean web applications?',
      'Designing dark mode properly instead of just inverting colors',
      'Why consistent 4px/8px spacing grids make interfaces feel effortless',
      'Critique request: minimalist card layout for a social feed',
      'Micro-interactions that make a web app feel alive without slowing it down',
      'How do you test color contrast and accessibility quickly?',
      'Lessons from studying real-world product redesigns',
    ],
    bodies: [
      'Reducing our palette to one brand accent, two neutrals, and clear typographic contrast immediately made the whole app look twice as polished.',
      'Subtle hover states and clear focus rings help both keyboard users and everyday navigation.',
      'What small UI details do you notice right away when trying a new web app?',
    ],
  },
  startups: {
    titles: [
      'How we got our first 50 beta users without spending on ads',
      'Building an MVP in 2 weeks: what we deliberately left out',
      'Talking to users before writing a single line of code',
      'Bootstrapping vs raising a pre-seed round right out of college',
      'Lessons from a launch that got zero signups on day one',
      'How do you price a B2B SaaS tool when you are just starting?',
      'Finding a technical co-founder who complements your skills',
      'Why shipping weekly beat waiting for a "perfect" v1',
    ],
    bodies: [
      'We cut half our roadmap and launched with one core workflow that solved a real pain point. User feedback in week one was worth months of guessing.',
      'Direct outreach to 20 people who actually had the problem taught us more than any landing page A/B test.',
      'Curious how other small teams validate ideas quickly while keeping burn rate near zero.',
    ],
  },
  datascience: {
    titles: [
      'Why clean data beats a fancier model almost every time',
      'Practical tips for evaluating LLM summaries objectively',
      'Pandas vs Polars for medium-sized tabular datasets',
      'Common data leakage mistakes that ruin cross-validation scores',
      'How do you explain precision vs recall to non-technical stakeholders?',
      'Favorite visualization libraries for interactive dashboards?',
      'Building a fast baseline model before touching deep learning',
      'SQL window functions every data scientist should memorize',
    ],
    bodies: [
      'Fixing missing-value handling and deduplicating training rows boosted our F1 score by 9% before we even tuned a single hyperparameter.',
      'Always start with a simple, interpretable baseline—it gives you a sanity check and catches pipeline bugs immediately.',
      'What data-cleaning horror story taught you the biggest lesson?',
    ],
  },
};

const LONG_BODIES = [
  `Background

I started this project at the beginning of the semester with a very naive plan: build the database, build the API, build the UI, done. Three months later I have a much better appreciation for why people say the hard part is not writing code, it is deciding what the code should do.

The first version stored a post score as a plain integer on the post row and incremented it whenever someone clicked an arrow. It worked perfectly in my demo. It fell apart the moment I opened two browser tabs and voted from both of them at the same time. The score jumped by two, but only one vote row existed.

What I changed

I moved the counter updates into a transaction that locks the post row first, reads the previous vote value, and applies a delta. The key insight was that the database should own the invariant, not the application. I added a check constraint so that score must equal ups minus downs, which means a bug now fails loudly instead of quietly corrupting data.

The second change was pagination. My original feed used OFFSET, which is fine until posts are created while you scroll. Halfway down page three you start seeing duplicates, and if you are unlucky you skip posts entirely. I switched to keyset pagination with a composite cursor of rank plus id.

What I would tell a first-year student

Do not optimize before you have a query plan. EXPLAIN ANALYZE would have saved me four hours. Also, write the test that reproduces the bug before you fix it.`,

  `The short version: I lost a weekend to a bug that was one missing await.

Long version

I was building the create-post flow. The client sent a title and body, the server inserted a row, and then it immediately returned the post so the UI could navigate to the discussion page. Everything looked fine in development because the request finished in about forty milliseconds.

Then I added an automatic self-upvote. I created the vote row and updated the post counters in a second query. I forgot to await the update. Most of the time it finished before the response was serialized, so the client saw the right score. Occasionally it did not, and the page showed zero until you refreshed.

A checklist I now use

1. Does this write need to succeed before the response is sent?
2. If it fails, what does the user see?
3. Can a retry create a duplicate row?
4. Is there a unique constraint that makes the retry safe?
5. Can I reproduce the failure with a test?

If you are building something similar, make the happy path boring and explicit. Clever shortcuts around async code are how you end up debugging at 2am.`,

  `I rewrote my feed component three times and the third version is the one I am keeping.

Version one used a single useEffect that fetched everything and stored it in one state variable. Adding a sort dropdown meant refetching, which meant clearing the list, which meant the page jumped to the top while the user was reading.

Version two moved the fetching into a custom hook, but I put the fetch function in the dependency array and DDOSed my own API on every render.

Version three separates three things: the request key, the loader ref, and the state machine. Infinite scroll now works without duplicates, stale responses are ignored via request IDs, and deleting a post updates local state immediately without refetching everything.

If you are building a feed for a class project, start with the boring version. Get one page rendering, then add a cursor, then add a second page.`,
];

const TECH_COMMUNITIES = new Set<CommunityName>([
  'webdev',
  'programming',
  'javascript',
  'reactjs',
  'learnprogramming',
  'computerscience',
  'cscareerquestions',
  'datascience',
]);

async function main() {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  const demoUsers = [
    { username: 'demo', email: 'demo@example.com', displayName: 'Demo User' },
    { username: 'alice', email: 'alice@example.com', displayName: 'Alice' },
    { username: 'bob', email: 'bob@example.com', displayName: 'Bob' },
  ];

  const users = [...demoUsers];
  for (let i = 1; i <= USER_COUNT; i += 1) {
    users.push({
      username: `user${i}`,
      email: `user${i}@example.com`,
      displayName: `User ${i}`,
    });
  }

  await prisma.user.createMany({
    data: users.map((user) => ({ ...user, passwordHash })),
    skipDuplicates: true,
  });

  const allUsers = await prisma.user.findMany({
    where: { username: { in: users.map((u) => u.username) } },
    select: { id: true, username: true },
  });
  const userIds = allUsers.map((u) => u.id);

  const communities = [];
  for (const [index, [name, description]] of COMMUNITIES.entries()) {
    const creatorId = userIds[index % userIds.length];
    const community = await prisma.community.upsert({
      where: { name },
      update: {},
      create: { name, description, creatorId },
    });
    await prisma.communityMember.upsert({
      where: {
        userId_communityId: { userId: creatorId, communityId: community.id },
      },
      update: { role: 'MODERATOR' },
      create: {
        userId: creatorId,
        communityId: community.id,
        role: 'MODERATOR',
      },
    });
    communities.push(community);
  }

  const memberMap = new Map<string, string[]>();
  for (const community of communities) {
    const members = new Set<string>();
    const creator = await prisma.communityMember.findFirst({
      where: { communityId: community.id, role: 'MODERATOR' },
      select: { userId: true },
    });
    if (creator) members.add(creator.userId);

    const joinCount = 8 + Math.floor(rand() * 20);
    while (members.size < joinCount) {
      members.add(pick(userIds));
    }

    const memberIds = [...members];
    await prisma.communityMember.createMany({
      data: memberIds.map((userId) => ({
        userId,
        communityId: community.id,
        role: 'MEMBER',
      })),
      skipDuplicates: true,
    });
    memberMap.set(community.id, memberIds);
  }

  const existingPosts = await prisma.post.count();
  if (existingPosts > 0 && process.env.FORCE_SEED_POSTS !== '1') {
    console.log(
      `Skipping post seed: ${existingPosts} posts already exist. ` +
        'Run "prisma migrate reset" or set FORCE_SEED_POSTS=1 for a reseed.'
    );
    return;
  }

  const posts: Array<{
    id: string;
    communityId: string;
    authorId: string;
    title: string;
    body: string | null;
    type: 'TEXT' | 'LINK';
    url: string | null;
    slug: string;
    createdAt: Date;
  }> = [];

  for (let i = 0; i < POST_COUNT; i += 1) {
    const community = pick(communities);
    const communityName = community.name as CommunityName;
    const pool = COMMUNITY_CONTENT[communityName] ?? COMMUNITY_CONTENT.programming;
    const members = memberMap.get(community.id) ?? userIds;
    const authorId = pick(members);
    const title = pick(pool.titles);

    // Long-form TL;DR write-ups only appear in tech communities so they match the topic
    const isLong = TECH_COMMUNITIES.has(communityName) && rand() < 0.2;
    const isLink = !isLong && rand() < 0.12;

    posts.push({
      id: randomUUID(),
      communityId: community.id,
      authorId,
      title: isLong ? `TL;DR: ${title}` : title,
      body: isLink ? null : isLong ? pick(LONG_BODIES) : pick(pool.bodies),
      type: isLink ? 'LINK' : 'TEXT',
      url: isLink ? `https://example.com/${communityName}/${slugify(title)}-${i}` : null,
      slug: slugify(title),
      createdAt: randomDate(90),
    });
  }

  for (let i = 0; i < posts.length; i += 1000) {
    await prisma.post.createMany({ data: posts.slice(i, i + 1000) });
  }

  const votes: Array<{ userId: string; postId: string; value: number }> = [];
  for (const post of posts) {
    votes.push({ userId: post.authorId, postId: post.id, value: 1 });

    const voters = new Set<string>([post.authorId]);
    const extraVotes = Math.floor(rand() * 45);
    for (let i = 0; i < extraVotes; i += 1) {
      const userId = pick(userIds);
      if (voters.has(userId)) continue;
      voters.add(userId);
      const roll = rand();
      votes.push({
        userId,
        postId: post.id,
        value: roll < 0.78 ? 1 : roll < 0.94 ? -1 : 0,
      });
    }
  }

  for (let i = 0; i < votes.length; i += 5000) {
    await prisma.postVote.createMany({
      data: votes.slice(i, i + 5000),
      skipDuplicates: true,
    });
  }

  const commentRows: Array<{
    id: string;
    postId: string;
    authorId: string;
    body: string;
  }> = [];

  for (const post of posts.slice(0, Math.min(900, posts.length))) {
    const count = 1 + Math.floor(rand() * 5);
    for (let i = 0; i < count; i += 1) {
      commentRows.push({
        id: randomUUID(),
        postId: post.id,
        authorId: pick(userIds),
        body: pick([
          'This is really helpful, thanks for sharing!',
          'I ran into something similar last month—simplifying it made all the difference.',
          'Great write-up. Saving this to come back to later.',
          'Totally agree with this take, especially the last point.',
          'Thanks for the recommendation, going to try this out over the weekend.',
          'How long did this take you from start to finish?',
        ]),
      });
    }
  }

  for (let i = 0; i < commentRows.length; i += 2000) {
    await prisma.comment.createMany({
      data: commentRows.slice(i, i + 2000),
    });
  }

  await prisma.$executeRaw`
    WITH stats AS (
      SELECT p.id,
             COUNT(v.value) FILTER (WHERE v.value = 1)::int AS ups,
             COUNT(v.value) FILTER (WHERE v.value = -1)::int AS downs,
             COALESCE(SUM(v.value), 0)::int AS score
      FROM "Post" p
      LEFT JOIN "PostVote" v ON v."postId" = p.id
      GROUP BY p.id
    ), comments AS (
      SELECT "postId", COUNT(*)::int AS cnt
      FROM "Comment"
      WHERE status = 'ACTIVE'
      GROUP BY "postId"
    )
    UPDATE "Post" p
    SET ups = s.ups,
        downs = s.downs,
        score = s.score,
        "commentCount" = COALESCE(c.cnt, 0),
        "hotRank" = sign(s.score::double precision)
                  * log(greatest(abs(s.score), 1)::double precision)
                  + ((extract(epoch FROM p."createdAt") - 1134028003) / 45000.0)::double precision
    FROM stats s
    LEFT JOIN comments c ON c."postId" = s.id
    WHERE p.id = s.id
  `;

  console.log(
    `Seeded ${users.length} users, ${communities.length} communities, ` +
      `${posts.length} posts, ${votes.length} votes, ${commentRows.length} comments.`
  );
  console.log(`Demo login: demo / ${PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
