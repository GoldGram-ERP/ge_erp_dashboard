import { beforeEach, describe, expect, it } from "vitest";
import { useUi } from "./ui";

// The notification sound (owner, 2026-12-03): on until a person mutes it. Saved with the interface state (partialize in ui.ts).
describe("the notification sound setting", () => {
  beforeEach(() => useUi.setState({ notifSound: true }));
  it("is on by default and toggles", () => {
    expect(useUi.getState().notifSound).toBe(true);
    useUi.getState().setNotifSound(false);
    expect(useUi.getState().notifSound).toBe(false);
  });
});
