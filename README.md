# gamelab: a robot that makes games for a child

A third-party plugin in p4.mariozechner.at's plugin root (`data/plugins/`), applied live like `hello`
(`p4 apply --dir /home/badlogic/p4.mariozechner.at/data`). Plugin name `demo.gamelab`.

## What it is

- **Game lab** (`demo.gamelab.lab`), a workspace kind. It opens with its own app and is made with:
  - its **Robot**, fixed: the settings, the games, and the game on the child's screen;
  - starter **Robot rules** (the prompt plugin's instructions, kid-safety text the parent edits);
  - **Coding tools** with every tool switched off: the robot has no files and no shell.

  Its session ("Robot") is made right after it, shared, so the lab's people talk to the robot.
- **Speech service** (`demo.gamelab.speech`): the sts-server's address and token. The owner makes it once in Pi. The
  token is staged by `SpeechAttempts` (no make input holds it) and kept in Secrets; no page or worker ever gets it.
- **The app** (`demo.gamelab.app`) shows different things depending on who reads it:
  - **Child** (Participant): the robot's face (pibot's WebGL face), what he said, and his games as big buttons. A tap
    wakes the voice (p2's voice pipeline, `voice/`). A game shown fills the screen, with a robot button back.
    The app asks for no chrome (`frame: "app"`, `useChrome(false)`).
  - **Parent** (Editor): p4's chrome around the app (the window's title bar: the statuses and the account), one title
    row (the lab's name; the robot, the child and the language; View as child; the gear to the lab's Settings, whose
    face renames the lab in its head), the robot session's own view (chat, composer, tool cards), and tabs:
    - **Games**: what the child's screen shows now, with Show the robot; the games as cards (a tap plays one for the
      parent, ⋯ opens its sheet: Play here, Show on the child's screen, Rename, Undo, Hidden, Delete behind a confirm);
    - **Robot**: the robot's Settings part, the Robot rules' Settings part, the people here, an invite link, and the
      lab's whole Settings;
    - beside the chat on a desktop; on a phone Chat, Games and Robot, each tab a history step (`~games`, `~robot`).
    - A game played (`~game/<id>`) fills the main area under a bar: Back, Show on the child's screen, Start again, ⋯.
    - A target the Settings open (Robot rules, Pi's Speech service) shows in the app under ← back to the lab; it names
      itself (a Settings face in its own head, with its way up, "‹ <place> Settings").
    - The app draws the main area to its edges: each screen insets itself (Elanor's `Container`), but the child's.
  - **No lab** (the app named at home): the labs right below Pi as cards, and New game lab.
- **Agent tools** (`demo__gamelab__robot`): list, read, make, rewrite, edit, undo, open, close, errors. A prompt
  section makes the agent the child's robot: it speaks the lab's language in short sentences, makes games, and knows
  which hosts a game may load from.
- **Games** are self-contained HTML pages in the plugin's table (at most 512 KiB; the page before the last change is
  kept for one undo). Each is served by `GET /x/demo.gamelab/game/<lab>/<robot>/<game>` at a single-use address:
  - Its CSP sandboxes it to an opaque origin (no pi cookie, storage or link).
  - It may load scripts, styles, fonts, images and media from the lab's allowed hosts (default jsdelivr, unpkg,
    cdnjs), from inline code, `data:` and `blob:`.
  - `connect-src 'none'`: it sends nothing anywhere.
  - `frame-ancestors` names the page's origin (`'self'` matches nothing for a sandboxed document).
  - A relay script posts the game's errors to the app, which reports them to the robot for the agent's `errors` tool.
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
| `speech.ts` | the nearest speech service, its token for one call, its voices |
| `voice.ts` | the voice room's bridge |
| `worker.ts` | the agent's tools and prompt section |
| `web.tsx` | the page's registrations, the lab's make form |
| `lab-app.tsx` | the app: who reads it, the parent view or the child's, a focused target |
| `lab-route.ts` | the app's piece of the address (tabs, Settings, View as child, a game played), Back |
| `parent-view.tsx` | the parent view: title row, chat, tabs, the player |
| `games-panel.tsx` | the Games tab: the child's screen now, the game cards, a game's sheet |
| `robot-panel.tsx` | the Robot tab: the robot's and the rules' Settings parts, the people |
| `lab-list.tsx` | the app without a lab: the labs in Pi, New game lab |
| `kid-view.tsx` | the child's screen, the face, the voice hook |
| `game-frame.tsx` | a game in a sandboxed frame |
| `robot-settings.tsx`, `speech-parts.tsx` | Settings parts and the speech service's make form |
| `robot-face.ts` | pibot's face, ported as is |
| `voice/` | p2's voice pipeline, ported (engine, barge-in, playback, interruption, transcripts, protocol) |

Type check: `/tmp/rework/game-lab/tc/check.sh` (a copy of this folder beside the base worktree's node_modules).
