// The robot as the page holds it: what every reader of the robot reads (`ROBOT_READ`, the
// app's hold: Play gives each), the robot's snapshot (`RobotHeld`), and what a tick lets a reader do (`Play`: the
// child; `Configure`: a parent, Play's and Build's members too). Types and data only.

import type { Access, Held } from "@earendil-works/pi-roam/v1/web";
import type { RobotKind } from "./contract.ts";

/** What the lab's app reads of its robot: the settings, its session, the games and the one shown (Play gives each). */
export const ROBOT_READ = ["settings", "session", "games", "showing"] as const;

/** The robot as the lab's app holds it. */
export type RobotHeld = Held<typeof RobotKind.contract, typeof ROBOT_READ>;

/** The robot as Play gives it (the child). */
export type Play = Access<typeof RobotKind.contract, "play">;

/** The robot as Configure gives it (a parent: Play's and Build's members too). */
export type Configure = Access<typeof RobotKind.contract, "configure">;
