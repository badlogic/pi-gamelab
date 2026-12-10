// The lab's app's piece of the address (`LabRoute`, `labRoute`) and the steps its parts take: the parent view on a
// tab, the Settings face, View as child, a game played; Back one step.

import { checkValue, type WorkspaceId } from "@earendil-works/p4/v1";
import type { AppProps, RouteShape } from "@earendil-works/p4/v1/web";
import { GameId } from "./contract.ts";

/** The parent view's tabs: on a phone each one screen, on a desktop Chat beside the other two. */
export type LabTab = "chat" | "games" | "robot";

/**
 * The app's piece, each visible step one history entry: the parent view on a tab (`main`; `~games`, `~robot`, then the
 * hosted session view's segments), the focus's Settings face (`~settings`, the app's Settings piece), "View as child"
 * (`~child`), a game the parent plays (`~game/<id>`).
 */
export type LabRoute =
	| { readonly kind: "main"; readonly tab: LabTab }
	| { readonly kind: "settings" }
	| { readonly kind: "child" }
	| { readonly kind: "game"; readonly game: GameId };

/** The piece showing the focus's Settings face (`appView`'s `settings`). */
export const LAB_SETTINGS: LabRoute = { kind: "settings" };

/** The parent view on its first tab. */
export const MAIN: LabRoute = { kind: "main", tab: "chat" };

/** The parent view on tab `tab`. */
export function tabRoute(tab: LabTab): LabRoute {
	return tab === "chat" ? MAIN : { kind: "main", tab };
}

export const labRoute: RouteShape<LabRoute> = {
	parse: (segments) => {
		const [first, id, ...rest] = segments;
		if (first === "~settings") return segments.length === 1 ? { value: LAB_SETTINGS, inner: [] } : undefined;
		if (first === "~child") return segments.length === 1 ? { value: { kind: "child" }, inner: [] } : undefined;
		if (first === "~games" || first === "~robot")
			return { value: tabRoute(first === "~games" ? "games" : "robot"), inner: segments.slice(1) };
		if (first === "~game")
			return id === undefined || checkValue(GameId, id) !== undefined || rest.length > 0
				? undefined
				: { value: { kind: "game", game: id as GameId }, inner: [] };
		return { value: MAIN, inner: segments };
	},
	format: (value) => {
		switch (value.kind) {
			case "main":
				return value.tab === "chat" ? [] : [`~${value.tab}`];
			case "game":
				return ["~game", value.game];
			default:
				return [`~${value.kind}`];
		}
	},
};

/** The app's route, as its parts get it. */
export type Route = AppProps<LabRoute>["route"];

/** Back one step: the browser's Back where the page has one, else to the parent view (a link opened cold). */
export function stepBack(route: Route): void {
	const navigation = (globalThis as { navigation?: { canGoBack?: boolean } }).navigation;
	if (navigation?.canGoBack === true) history.back();
	else route.replace(MAIN);
}

/** What the parts of a lab's screen need of where it is: its path from Pi and how the address names the app. */
export type LabAt = {
	readonly lab: WorkspaceId;
	readonly path: readonly WorkspaceId[];
	readonly choice: AppProps<LabRoute>["choice"];
	readonly route: Route;
};
