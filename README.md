# Game lab

A third-party plugin in p4.mariozechner.at's plugin root (`data/plugins/`), applied live like `hello`
(`p4 apply --dir /home/badlogic/p4.mariozechner.at/data`). Plugin name `demo.gamelab`. Needs Pi Roam 1.13 or newer.

## What it is

- **Game lab** (`demo.gamelab.lab`), a workspace kind. It opens with its own app and is made with:
  - its **Robot**, fixed: the settings, the games, and the game on the child's screen;
  - starter **Robot rules** (the prompt plugin's instructions, kid-safety text the parent edits);
  - its **Robot tools**, fixed: the tools the robot makes games with, the lab's own, so they are there also once the lab is
    closed to things from above (its robot still needs a model, Code mode and Subagent tools let in then);
  - **Coding tools** with every tool switched off: the robot has no files and no shell;
  - its **Speech service**, fixed (below).

  Its session ("Robot") is made right after it, shared, so the lab's people talk to the robot.
  The make form asks for the child, age, language, the robot's name, and the speech service's address
  (`voice.mariozechner.at` prefilled) and token (optional: set later in the Robot tab).
- **Speech service** (`demo.gamelab.speech`): the sts-server's address and token, one per lab, made with it. The make
  form's token is staged by `SpeechAttempts` (no make input holds it); a later one goes to its `setToken`. It is kept
  in Secrets; no page or worker gets it back. Admins of the lab (its maker) manage it. Without a token the child's
  voice says so (the room closes with 1013 and its reason, retried every 10 s).
- **Agents set a lab up** (`demo__gamelab__lab__make`, at Admin of the place): the lab with all of the robot's settings,
  the speech service's address and token; then `demo__gamelab__robot__settings`, `__configure`, `__voices` and
  `demo__gamelab__speech__read`, `__configure` change it.
- **The app** (`demo.gamelab.app`) shows different things depending on who reads it:
  - **Child** (Participant): the robot (a round face with two glowing eyes that follow the voice: listening, hearing,
    thinking, speaking), what he said, and his games as big buttons. The voice (p2's voice pipeline, `voice/`) starts
    with the screen. A game shown fills the screen, with the same robot, small, as the button back. A microphone
    button (on the robot's screen and beside the robot over a game) turns the microphone off and on; each start of the
    voice begins with it on. The screen goes to the browser's full screen with the press that opened it or the first
    tap on it (an iPhone's browser has none: add Pi to its home screen).
    The app asks for no chrome (`frame: "app"`, `useChrome(false)`).
  - **Parent** (Editor): p4's chrome around the app (the window's title bar: the statuses and the account), one title
    row (the lab's name; the robot, the child and the language; View as child; the gear to the lab's Settings, whose
    face renames the lab in its head), the robot session's own view (chat, composer, tool cards), and tabs:
    - **Games**: what the child's screen shows now, with Show the robot; the games as cards (a tap plays one for the
      parent, ⋯ opens its sheet: Play here, Show on the child's screen, Rename, Undo, Hidden, Delete behind a confirm);
    - **Robot**: the robot's Settings part, the Speech service's, the Robot rules', the people here, an invite link,
      and the lab's whole Settings;
    - beside the chat on a desktop; on a phone Chat, Games and Robot, each tab a history step (`~games`, `~robot`).
    - A game played (`~game/<id>`) fills the main area under a bar: Back, Show on the child's screen, Start again, ⋯.
    - A target the Settings open (Robot rules, the Speech service) shows in the app under ← back to the lab; it names
      itself (a Settings face in its own head, with its way up, "‹ <place> Settings").
    - The app draws the main area to its edges: each screen insets itself (Elanor's `Container`), but the child's.
  - **No lab** (the app named at home): the labs right below Pi as cards, and New game lab.
- **The agents' tools come from sets**, a switch per tool, in Settings → Things → Agent tools. One of each is at Global
  with every tool on; a place overrides or disables them, and a closed place has none but its own:
  - **Robot tools** (`demo.gamelab.robot-tools`): the tools in `demo__gamelab__robot`. A lab's own have the games' tools on
    and `settings`, `configure`, `voices` and "Agents in here can change this" off. The robot's prompt
    promises only what is on: with `make` off it still changes and opens the games there are.
  - **Game lab tools** (`demo.gamelab.lab-tools`): `demo__gamelab__lab__make`.
  - **Game lab speech tools** (`demo.gamelab.speech-tools`): the tools in `demo__gamelab__speech`.

  A lab made before the plugin had sets has no Robot tools of its own: while it is closed, its robot makes no games until
  somebody makes one there (**+ New** in the lab's Settings, Robot tools) or lets Global's in. Agents disable a robot or a
  speech service at a place only as Admin.
- **The robot's tools** (`demo__gamelab__robot`): list, read, make, rewrite, edit, undo, open, close, errors. A prompt
  section splits the robot's session in two. The main conversation is the child's robot: it speaks the lab's language
  in short sentences, says what will happen, and hands every game's making or change to a builder subagent
  (`pi__subagents__tools__spawn`, tools `demo__gamelab__robot`), never waiting for it. So a child's barge-in (which
  stops the main run, by design) only stops its talk, and it answers what the child just said; the builder's report
  comes back as a message, and the robot tells the child. The builder makes and changes the games and knows which
  hosts a game may load from.
- **Games** are self-contained HTML pages in the plugin's table (at most 512 KiB; the page before the last change is
  kept for one undo). Each is served by `GET /x/demo.gamelab/game/<lab>/<robot>/<game>` at a single-use address:
  - Its CSP sandboxes it to an opaque origin (no pi cookie, storage or link).
  - It may load scripts, styles, fonts, images and media from the lab's allowed hosts (default jsdelivr, unpkg,
    cdnjs), from inline code, `data:` and `blob:`.
  - `connect-src 'none'`: it sends nothing anywhere.
  - `frame-ancestors` names the page's origin (`'self'` matches nothing for a sandboxed document) and, when the page is
    opened through Radius, the Radius shell around it (`request.framer`).
  - A relay script posts the game's errors to the app, which reports them to the robot for the agent's `errors` tool.
  - A controller plays it (`gamepad.ts`): its stick and buttons press arrow keys, Space, E and Enter, unless the game
    reads the controllers itself; the builder is told to make games that do, with a player for each controller.
- **Voice**: `WS /x/demo.gamelab/room/<lab>/<robot>` (single-use address) is bridged to the speech service's `/room`
  (room `p2-gamelab-<robot>`). The speaker is the person holding Play, and the socket closes when they lose it.

## Files

| File | What |
| --- | --- |
| `plugin.json` | the plugin's name, version and listing on the Plugins page |
| `plugin.ts`, `messages.ts` | the name maker and the texts (en, de) |
| `contract.ts` | the kinds, the app, the routes, the schemas |
| `store.ts` | the tables: robots, games, speech services |
| `server.ts` | the kinds' servers, the lab's making and its session, the game route, the CSP |
| `gamepad.ts` | the script that turns a controller into keys in a game |
| `speech.ts` | the lab's speech service, its token for one call, its voices |
| `voice.ts` | the voice room's bridge |
| `worker.ts` | the agents' tools (a lab's make, the robot's games and settings, the speech service), given through their sets, and the robot's prompt section |
| `web.tsx` | the page's registrations |
| `lab-make.tsx` | the lab's make form |
| `lab-app.tsx` | the app: who reads it, the parent view or the child's, a focused target |
| `lab-route.ts` | the app's piece of the address (tabs, Settings, View as child, a game played), Back |
| `parent-view.tsx` | the parent view: title row, chat, tabs, the player |
| `games-panel.tsx` | the Games tab: the child's screen now, the game cards, a game's sheet |
| `robot-panel.tsx` | the Robot tab: the robot's and the rules' Settings parts, the people |
| `lab-list.tsx` | the app without a lab: the labs in Pi, New game lab |
| `kid-view.tsx` | the child's screen, the face, the voice hook |
| `fullscreen.ts` | the child's screen in the browser's full screen |
| `game-frame.tsx` | a game in a sandboxed frame |
| `robot-settings.tsx`, `speech-parts.tsx` | Settings parts, the speech service's rows in the make form |
| `voice/` | p2's voice pipeline, ported (engine, barge-in, playback, interruption, transcripts, protocol) |

Type check: `/home/badlogic/.cache/gamelab-tc/check.sh` (a copy of this folder beside p4-live's node_modules).
