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
    The app asks for no chrome (`chrome: "app"`, `useChrome(false)`; live after the base restart).
  - **Parent** (Editor):
    - the robot session's own view (transcript, composer, tool cards) beside the games, or under tabs on a phone;
    - each game has Play, Rename, Undo, Hidden and Delete;
    - ⚙ opens the lab's Settings, and "View as child" shows the robot;
    - a target the Settings open (Robot rules, Pi's Speech service) shows in the app under a header with ←.
- **Agent tools** (`demo__gamelab__robot`): list, read, make, rewrite, edit, undo, open, close, errors. A prompt
  section makes the agent the child's robot: it speaks the lab's language in short sentences, makes games, and knows
  which hosts a game may load from.
- **Games** are self-contained HTML pages in the plugin's table (at most 512 KiB; the page before the last change is
  kept for one undo). Each is served by `GET /x/demo.gamelab/game/<lab>/<robot>/<game>` at a single-use address:
  - Its CSP sandboxes it to an opaque origin (no p4 cookie, storage or link).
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
| `plugin.ts` | the name maker and the texts (en, de) |
| `contract.ts` | the kinds, the app, the routes, the schemas |
| `store.ts` | the tables: robots, games, speech services |
| `server.ts` | the kinds' servers, the lab's making and its session, the game route, the CSP |
| `speech.ts` | the nearest speech service, its token for one call, its voices |
| `voice.ts` | the voice room's bridge |
| `worker.ts` | the agent's tools and prompt section |
| `web.tsx` | the page's registrations, the lab's make form |
| `lab-app.tsx` | the app: parent view, focus, games list |
| `kid-view.tsx` | the child's screen, the face, the voice hook |
| `game-frame.tsx` | a game in a sandboxed frame |
| `robot-settings.tsx`, `speech-parts.tsx` | Settings parts and the speech service's make form |
| `robot-face.ts` | pibot's face, ported as is |
| `voice/` | p2's voice pipeline, ported (engine, barge-in, playback, interruption, transcripts, protocol) |

Type check: `/tmp/rework/game-lab/tc/check.sh` (a copy of this folder beside the base worktree's node_modules).
