// A game in a frame: its page at a single-use address (`gameUrl`, asked again for each game shown), in a frame
// sandboxed as its own CSP sandboxes it (scripts, pointer lock; an opaque origin: no pi cookie, storage or link), its
// errors posted by the page's relay reported to the robot (`reportErrors`) for the agent to read. Both calls go through
// the frame's `useAction` (the address asked again for a new game or revision only, never for another language); a
// refused address shows its words in the frame's place, for that game and revision.

import { reportError } from "@earendil-works/pi-roam/v1";
import { ErrorLine, type Owned, useAction } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { GAME_MESSAGE, type GameId } from "./contract.ts";
import type { Play } from "./robot-held.ts";

/** What a frame needs of the robot: its single-use game addresses and the error report (Play gives both). */
type Player = Owned & Pick<Play, "gameUrl" | "reportErrors">;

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
	// The game's address, or why it couldn't be had; none while it is asked.
	const [page, setPage] = useState<
		{ readonly kind: "url"; readonly url: string } | { readonly kind: "failed"; readonly error: string }
	>();
	const frame = useRef<HTMLIFrameElement>(null);
	// Of the robot: held while an address or a report is out.
	const action = useAction(player);
	// A new game's or revision's address is asked at once, the one before dropped (`overlap`).
	const run = useEffectEvent(action.overlap);
	useEffect(() => {
		let gone = false;
		setPage(undefined);
		void run((ctx) => player.gameUrl({ game }, ctx)).then((answer) => {
			if (!gone) setPage(answer.kind === "done" ? { kind: "url", url: answer.value.url } : answer);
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
	if (page === undefined) return null;
	if (page.kind === "failed") return <ErrorLine text={page.error} />;
	const { url } = page;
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
