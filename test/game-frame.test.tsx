// A game's frame on page stand-ins (`game-frame.tsx`): a refused address shows its words in the frame's place, never a
// blank player. The robot here is a snapshot of a held stand-in object (`SpeechAttempts`, the lab's own) with the
// frame's two methods: the frame's action names it (`Player` is `Owned`). Run with `node --conditions=source --import @earendil-works/p4/v1/testing/page --test
// test/game-frame.test.tsx`.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/p4/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/p4/v1/testing/page";
import { useHeld } from "@earendil-works/p4/v1/web";
import { waitFor } from "@testing-library/dom";
import { useMemo } from "react";
import { type GameId, SpeechAttempts } from "../contract.ts";
import { GameFrame } from "../game-frame.tsx";

let page: PageStandIns | undefined;
afterEach(() => page?.close(context));

/** A page serving the lab's staging object, whose snapshot the frame's robot is. */
function opened(): Promise<PageStandIns> {
	return pageStandIns(
		{
			builtIns: ["things"],
			serve: [
				{
					serve: (host) =>
						host.serve(SpeechAttempts, () => ({ stage: async () => ({ attempt: "a" }) }), {
							admit: () => constant(allow({})),
						}),
				},
			],
		},
		context,
	);
}

/** The frame over a robot whose address `gameUrl` answers: a snapshot of the held object with the frame's methods. */
function Framed({ gameUrl }: { readonly gameUrl: () => Promise<{ url: string }> }) {
	const hold = useHeld(SpeechAttempts, {}, []);
	const plain = hold.kind === "ready" ? hold.held.plain : undefined;
	const player = useMemo(() => plain && { ...plain, gameUrl, reportErrors: async () => null }, [plain, gameUrl]);
	return player === undefined ? null : <GameFrame game={"g" as GameId} player={player} revision={1} title="Game" />;
}

describe("a game's frame", () => {
	// Astra, milestone 4: a refused address left the player blank, its words only in the console.
	it("shows a refused address's words in its place", async () => {
		page = await opened();
		const refused = async () => {
			throw new Error("game refused");
		};
		page.render(<Framed gameUrl={refused} />);
		await waitFor(() =>
			assert.match(
				document.querySelector("[data-error-line]")?.textContent ?? "",
				/game refused/,
				"a refused game's words in the frame",
			),
		);
		assert.ok(document.querySelector("iframe") === null);
		assert.deepEqual(page.errors, []);
	});
});
