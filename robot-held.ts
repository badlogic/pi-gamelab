// The robot and the speech service as the page holds them: what every reader of the robot reads (`ROBOT_READ`, the
// app's hold: Play gives each), the robot's snapshot (`RobotHeld`), and what a tick lets a reader do (`Play`: the
// child; `Configure`: a parent, Play's and Build's members too; `SpeechManage`: an Admin of the lab). Types and data only.

import type { Access, Held } from "@earendil-works/pi-roam/v1/web";
import type { RobotKind, SpeechKind } from "./contract.ts";

/** What the lab's app reads of its robot: the settings, its session, the games and the one shown (Play gives each). */
export const ROBOT_READ = ["settings", "session", "games", "showing"] as const;

/** The robot as the lab's app holds it. */
export type RobotHeld = Held<typeof RobotKind.contract, typeof ROBOT_READ>;

/** The robot as Play gives it (the child). */
export type Play = Access<typeof RobotKind.contract, "play">;

/** The robot as Configure gives it (a parent: Play's and Build's members too). */
export type Configure = Access<typeof RobotKind.contract, "configure">;

/** The speech service as Manage gives it (an Admin of the lab). */
export type SpeechManage = Access<typeof SpeechKind.contract, "manage">;
