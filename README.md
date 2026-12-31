# Game lab

A third-party plugin in p4.mariozechner.at's plugin root (`data/plugins/`), applied live like `hello`
(`p4 apply --dir /home/badlogic/p4.mariozechner.at/data`). Plugin name `demo.gamelab`. Needs Pi Roam 1.13 or newer.

## What it is

- **Game lab** (`demo.gamelab.lab`), a workspace kind. It opens with its own app and is made with:
  - its **Robot**, fixed: the settings, the games, and the game on the child's screen;
  - starter **Robot rules** (the prompt plugin's instructions, kid-safety text the parent edits);
  - its **Robot tools**, fixed: the tools the robot makes games with, the lab's own, so they are there also once the lab is
    closed to things from above (its robot still needs a model, Code mode and Subagent tools let in then);
  - **Coding tools** with every tool switched off: the robot has no files and no shell.

  Its session ("Robot") is made right after it, shared, so the lab's people talk to the robot.
  The make form asks for the child, age, language and the robot's name.
- **The robot's voice** comes from the Voice mode plugin (`badlogic.voice`,
  [pi-roam-voice](https://github.com/badlogic/pi-roam-voice)), where it is installed. The lab doesn't need it: without it the
  robot works in the chat, the child sees a quiet face and the games, and the Robot tab says in one line how to get voice.
  - With it, each lab is given a Speech service of its own (that plugin's thing), once: right after the lab is made, or, for a
    lab made before, as soon as the plugin is there. Its first model and voice fit the robot's language; the parent changes
    them in the Robot tab. A parent who deletes it has the nearest one above speak instead, in the end Global's.
  - The speech server, its downloads and its models are the Pi's, set up once in Global.
  - The lab finds the plugin at run time (`voice-door.ts`: its door for server code, by name and version). No address or
    token reaches the lab, a page or a worker, and the page names no voice. Nothing of it is imported or required.
  - Whoever holds Play on the robot talks to it; the lab checks that.
  - Labs made before this had an address and a token each. The next start deletes both by itself (`retired.ts`); the old
    things are fixed in their labs, so they stay, with nothing in them and shown to nobody.
- **Agents set a lab up** (`demo__gamelab__lab__make`, at Admin of the place): the lab with all of the robot's
  settings; then `demo__gamelab__robot__settings`, `__configure` change it.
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
    - **Robot**: the robot's Settings part, its voice (above), the Robot rules', the people here, an invite link,
      and the lab's whole Settings;
    - beside the chat on a desktop; on a phone Chat, Games and Robot, each tab a history step (`~games`, `~robot`).
    - A game played (`~game/<id>`) fills the main area under a bar: Back, Show on the child's screen, Start again, ⋯.
    - A target the Settings open (Robot rules) shows in the app under ← back to the lab; it names
      itself (a Settings face in its own head, with its way up, "‹ <place> Settings").
    - The app draws the main area to its edges: each screen insets itself (Elanor's `Container`), but the child's.
  - **No lab** (the app named at home): the labs right below Pi as cards, and New game lab.
- **The agents' tools come from sets**, a switch per tool, in Settings → Things → Agent tools. One of each is at Global
  with every tool on; a place overrides or disables them, and a closed place has none but its own:
  - **Robot tools** (`demo.gamelab.robot-tools`): the tools in `demo__gamelab__robot`. A lab's own have the games' tools on
    and `settings`, `configure` and "Agents in here can change this" off. The robot's prompt
    promises only what is on: with `make` off it still changes and opens the games there are.
  - **Game lab tools** (`demo.gamelab.lab-tools`): `demo__gamelab__lab__make`.

  A lab made before the plugin had sets has no Robot tools of its own: while it is closed, its robot makes no games until
  somebody makes one there (**+ New** in the lab's Settings, Robot tools) or lets Global's in. Agents disable a robot at a
  place only as Admin.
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
- **Voice**: `WS /x/demo.gamelab/room/<lab>/<robot>` (single-use address) is bridged to a voice room of the lab's
  Speech service (room `p2-gamelab-<robot>`). The speaker is the person holding Play, and the socket closes when they lose it.

## Files

| File | What |
| --- | --- |
| `plugin.json` | the plugin's name, version and listing on the Plugins page |
| `plugin.ts`, `messages.ts` | the name maker and the texts (en, de) |
| `contract.ts` | the kinds, the app, the routes, the schemas |
| `store.ts` | the tables: robots, games, the labs given a Speech service, what old labs' speech services kept |
| `retired.ts` | drops that, and serves the old kinds empty |
| `server.ts` | the kinds' servers, the lab's making, its session and its Speech service, the game route, the CSP |
| `gamepad.ts` | the script that turns a controller into keys in a game |
| `voice-door.ts` | the Voice mode plugin's door as the lab uses it |
| `speech.ts` | gives each lab its Speech service, once; the one that applies at a lab |
| `voice-state.ts` | whether the robot can hear and speak, on the page |
| `voice.ts` | the voice room's bridge |
| `worker.ts` | the agents' tools (a lab's make, the robot's games and settings), given through their sets, and the robot's prompt section |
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
| `robot-settings.tsx`, `robot-voice.tsx` | the robot's Settings part; its voice in the Robot tab |
| `voice/` | p2's voice pipeline, ported (engine, barge-in, playback, interruption, transcripts, protocol) |

Type check: `/home/badlogic/.cache/gamelab-tc/check.sh` (a copy of this folder beside p4-live's node_modules).
