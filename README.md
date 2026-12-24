# Quiz Night

**A live quiz for your friends. You run the show; everyone answers on their own screen, at the same moment.**

[Try a round in the browser](https://ardattoprak.github.io/quiz-night/en/) · [Install your own](#put-it-online) · [Türkçe](README.tr.md)

![The host's screen: question, live votes and scores](docs/img/en/host-question.webp)

- **Text, pictures and video.** Paste a YouTube link and pick the exact seconds while you watch. The clip starts on every screen at once, and the answers open when it ends.
- **Fast and right wins.** A correct answer is worth 500 to 1,000 points, depending on how quick it was.
- **The proof.** After the answer, play the scene that settles the argument.
- **Alone or in teams.** A team scores its members' average, so a bigger team has no advantage.
- **Hands free.** Automatic mode moves the night along; you can always step back when you press the wrong button.
- **No accounts for players.** They type a six-digit PIN, choose a name and an avatar (or a photo).
- **English and Turkish**, light and dark, phone and computer.

This is a hobby project. There is no central server and no shared game: you install your own copy, in your own free accounts, and your questions and players stay there.

## Try it on your computer

You need [Node.js](https://nodejs.org) 20.9 or newer. No account.

```bash
git clone https://github.com/ardattoprak/quiz-night.git
cd quiz-night
npm install
npm run demo
```

The terminal shows the address and the host's sign-in. Open the player page in a few more tabs and play against yourself. Nothing is kept: it all disappears when you stop it.

## Put it online

You need a free [GitHub](https://github.com), [Supabase](https://supabase.com) (the database) and [Vercel](https://vercel.com) (the site) account.

**1. Create a Supabase project.** Any name, and the region closest to your friends. For the database password press *Generate a password*; the game never uses it. The other options can stay as they are.

**2. Add yourself as the host.** [Authentication → Users](https://supabase.com/dashboard/project/_/auth/users) → *Add user* → *Create new user*. This e-mail and password are how you will sign in to the game. Do this before step 4: the installation makes the only account it finds the host.

**3. Let players in.** [Authentication → Sign In / Providers](https://supabase.com/dashboard/project/_/auth/providers) → turn on *Allow anonymous sign-ins* → *Save changes*. The orange warning next to it is expected; the file in the next step limits what players can see.

**4. Install the database.** Copy the whole of [`supabase/setup.sql`](supabase/setup.sql), paste it into the [SQL Editor](https://supabase.com/dashboard/project/_/sql/new) and press *Run*. If Supabase asks you to confirm, accept. The result should say `Ready. Host: your e-mail`. If it says *there is no host yet*, do step 2, then run `select private.add_host('your e-mail');` in a new query.

**5. Publish the site.**

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fardattoprak%2Fquiz-night&project-name=quiz-night&repository-name=quiz-night&env=NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY&envDescription=From%20the%20Connect%20window%20of%20your%20Supabase%20project&envLink=https%3A%2F%2Fgithub.com%2Fardattoprak%2Fquiz-night%23put-it-online)

Choose *GitHub* on the page that opens. If this is your first time connecting Vercel, give it access with *Select Git Scope* → *Add GitHub Scope*. Press *Create*, and Vercel makes your own private copy of this repository and asks for two values. Both are in the [*Connect*](https://supabase.com/dashboard/project/_?showConnect=true) window of your Supabase project, under `.env.local`, with the same names. Paste them and press *Deploy*:

| Name | Looks like |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://abcdefgh.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` |

> Never use the *secret* key here. The app does not need it, and visitors could read it.

**6. Check, and play.** Open `/setup` on your new address. It checks all of this live and tells you what is missing. Four green ticks, and you can sign in at `/admin`, add the sample quiz and open a game.

## On the night

1. Open a game. You get a PIN and a QR code; send either to your friends.
2. Everyone joins from their own phone or computer. A video call next to it is half the fun.
3. Press *Start*. From there you press one big button, or turn on automatic mode and join in yourself with *Open a player screen in a new tab*. Keep the host tab open: it is what moves the game along.

## Good to know

- **It fell asleep.** Supabase pauses a free project after about a week without use, and e-mails you before it does. Open the project in the dashboard and press *Restore*.
- **Everyone on one Wi-Fi.** Supabase allows 30 new players per hour from one address. With a bigger crowd in one room, raise it under *Authentication → Rate Limits*.
- **Keep the tab.** A refreshed page carries on where it was; closing the tab and opening it again joins as a new player.
- **Another host.** Add the user as in step 2, then run `select private.add_host('friend@example.com');` in the SQL Editor.
- **Your quizzes as files.** Download any quiz as JSON and import it elsewhere. [`public/samples/quiz.en.json`](public/samples/quiz.en.json) shows the format.
- **Pictures, music and clips** you add are your responsibility: use what you are allowed to use. Anyone who knows the random address of an uploaded file can open it.

## How it works

| | |
| --- | --- |
| **App** | Next.js 16, React 19, Tailwind CSS 4, TypeScript |
| **Data, sign-in, live updates** | Supabase: Postgres, Auth, Realtime, Storage |
| **Rules of the game** | Postgres functions in one file, [`supabase/setup.sql`](supabase/setup.sql) |

- **One clock.** Every device measures its distance to the database clock, so a question, a clip and the countdown start together. Points are calculated from the database's time, not from the player's.
- **Nothing to peek at.** A player's browser never receives the correct answer before the host reveals it. Row level security decides who can read what, and the tests try to break it.
- **It picks itself up.** A dropped connection, a refreshed page or a locked phone comes back to the right question with the right score.

## Development

```bash
npm run demo       # the game with a throw-away local database
npm run dev        # the game with your own Supabase project (copy .env.example to .env.local)
npm test           # rules, permissions and translations, on a real Postgres in memory
npm run test:e2e   # a whole game in Chrome, one host and three players
```

Every sentence is written in English in the code; [`src/core/tr.ts`](src/core/tr.ts) holds the Turkish. The avatars, the stickers and the music are made by the scripts in [`scripts/`](scripts).

## Licence

[MIT](LICENSE). Use it, change it, share it.

The sample quiz plays a few seconds of *Big Buck Bunny* from YouTube, © Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
