// The game lab plugin's name maker and messages. Keep the catalog's templates out of the file p4 reads for the name.

import { plugin } from "@earendil-works/pi-roam/v1";
import { CATALOG } from "./messages.ts";

/** The maker of every name in the game lab (`demo.gamelab.<short>`). */
export const gamelabPlugin = plugin("demo.gamelab");

/** The game lab's messages, in the plugin's namespace. */
export const messages = gamelabPlugin.messages(CATALOG);
