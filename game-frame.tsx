// A game in a frame: its page at a single-use address (`gameUrl`, asked again for each game shown), in a frame
// sandboxed as its own CSP sandboxes it (scripts, pointer lock; an opaque origin: no pi cookie, storage or link), its
// errors posted by the page's relay reported to the robot (`reportErrors`) for the agent to read. Both calls go through
// the frame's `useAction` (the address asked again for a new game or revision only, never for another language).

import { reportError } from "@earendil-works/p4/v1";
import { useAction } from "@earendil-works/p4/v1/web";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { GAME_MESSAGE, type GameId } from "./contract.ts";
import type { Play } from "./robot-held.ts";

/** What a frame needs of the robot: its single-use game addresses and the error report (Play gives both). */
type Player = Pick<Play, "gameUrl" | "reportErrors">;

/**
 * `game` of `player`'s robot in a frame filling its place, at its `revision` (when it was last changed): a new revision
 * (the agent edited the game while it is open) loads the page again at a fresh address.
 */
export function GameFrame({
	player,
	game,
	revision,
	title,
}: {
	readonly player: Player;
	readonly game: GameId;
	readonly revision: number | undefined;
	readonly title: string;
}) {
	const [url, setUrl] = useState<string | undefined>(undefined);
	const frame = useRef<HTMLIFrameElement>(null);
	const action = useAction();
	const run = useEffectEvent(action.run);
	useEffect(() => {
		let gone = false;
		setUrl(undefined);
		void run((ctx) => player.gameUrl({ game }, ctx)).then((answer) => {
			if (answer.kind === "failed") reportError("gamelab: a game's address", answer.error);
			else if (!gone) setUrl(answer.value.url);
		});
		return () => {
			gone = true;
		};
	}, [player, game, revision]);
	useEffect(() => {
		const onMessage = (event: MessageEvent) => {
			if (event.source !== frame.current?.contentWindow) return;
			const data = event.data as { [GAME_MESSAGE]?: unknown; errors?: unknown } | null;
			if (data?.[GAME_MESSAGE] !== "errors" || !Array.isArray(data.errors)) return;
			const errors = data.errors.filter((line): line is string => typeof line === "string").slice(0, 20);
			if (errors.length === 0) return;
			const lines = errors.map((line) => line.slice(0, 2000));
			void run((ctx) => player.reportErrors({ game, errors: lines }, ctx)).then((reported) => {
				if (reported.kind === "failed") reportError("gamelab: a game's errors", reported.error);
			});
		};
		addEventListener("message", onMessage);
		return () => removeEventListener("message", onMessage);
	}, [player, game]);
	if (url === undefined) return null;
	return (
		<iframe
			allow="fullscreen; autoplay; gamepad"
			data-game={game}
			data-revision={revision ?? ""}
			// A new address is a new page: the frame keeps its place (full screen), the game starts again.
			key={url}
			ref={frame}
			// The page's own CSP sandboxes it too; the frame's attribute keeps it so whatever the page says.
			sandbox="allow-scripts allow-pointer-lock"
			src={url}
			title={title}
		/>
	);
}
