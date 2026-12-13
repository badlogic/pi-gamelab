// A game in a frame: its page at a single-use address (`gameUrl`, asked again for each game shown), in a frame
// sandboxed as its own CSP sandboxes it (scripts, pointer lock; an opaque origin: no pi cookie, storage or link), its
// errors posted by the page's relay reported to the robot (`reportErrors`) for the agent to read.

import { BACKGROUND_CONTEXT, reportError } from "@earendil-works/p4/v1";
import { useEffect, useRef, useState } from "react";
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
	useEffect(() => {
		let gone = false;
		setUrl(undefined);
		player.gameUrl({ game }, BACKGROUND_CONTEXT).then(
			(answer) => {
				if (!gone) setUrl(answer.url);
			},
			(error: unknown) => reportError("gamelab: a game's address", error, BACKGROUND_CONTEXT),
		);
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
			player
				.reportErrors({ game, errors: errors.map((line) => line.slice(0, 2000)) }, BACKGROUND_CONTEXT)
				.catch((error: unknown) => reportError("gamelab: a game's errors", error, BACKGROUND_CONTEXT));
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
