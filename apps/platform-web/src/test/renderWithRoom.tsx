import { vi } from "vitest";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import type { CommandResult, RoomSummary } from "@party-games/platform-contracts";
import { RoomContext, type RoomContextValue } from "../features/room/RoomContext.js";

export const testRoom: RoomSummary = {
  code: "1234",
  hostId: "p1",
  game: "alibi",
  players: [
    { id: "p1", name: "Alice", presence: "online" },
    { id: "p2", name: "Bob", presence: "offline" },
  ],
  spectators: [{ id: "s1", name: "Zed", presence: "online" }],
  settings: { visibility: "private", allowSpectators: true },
};

/** Renders `ui` inside a RoomContext (default: me = Alice, the host); `send` resolves ok. */
export function renderWithRoom(ui: ReactElement, over: Partial<RoomContextValue> = {}) {
  const value: RoomContextValue = {
    room: testRoom,
    myId: "p1",
    gameToken: null,
    connected: true,
    send: vi.fn(async (): Promise<CommandResult> => ({ ok: true })),
    leave: vi.fn(),
    ...over,
  };
  return { ...render(<RoomContext.Provider value={value}>{ui}</RoomContext.Provider>), value };
}
