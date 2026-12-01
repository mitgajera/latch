import { describe, expect, it } from "vitest";
import { affectsUnit, readUnit, saveUnit, UNIT_KEY, writeUnit } from "./preferences";

function memory(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

const throwing = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
};

describe("readUnit", () => {
  it("defaults to SOL when nothing is saved", () => {
    expect(readUnit(memory())).toBe("sol");
    expect(readUnit(null)).toBe("sol");
  });

  it("returns a saved unit", () => {
    expect(readUnit(memory({ [UNIT_KEY]: "usd" }))).toBe("usd");
    expect(readUnit(memory({ [UNIT_KEY]: "sol" }))).toBe("sol");
  });

  it("ignores unknown values and storage that throws", () => {
    expect(readUnit(memory({ [UNIT_KEY]: "eur" }))).toBe("sol");
    expect(readUnit(throwing)).toBe("sol");
  });
});

describe("writeUnit", () => {
  it("saves the unit so it reads back", () => {
    const storage = memory();
    expect(writeUnit(storage, "usd")).toBe(true);
    expect(readUnit(storage)).toBe("usd");
  });

  it("reports a failed save instead of throwing", () => {
    expect(writeUnit(throwing, "usd")).toBe(false);
    expect(writeUnit(null, "usd")).toBe(false);
  });
});

describe("affectsUnit", () => {
  it("reacts to the unit key and to storage being cleared", () => {
    expect(affectsUnit(UNIT_KEY)).toBe(true);
    expect(affectsUnit(null)).toBe(true);
  });

  it("ignores other keys", () => {
    expect(affectsUnit("latch:reminders")).toBe(false);
  });
});

describe("saveUnit", () => {
  it("keeps nothing in memory once storage holds the unit", () => {
    const storage = memory();
    expect(saveUnit(storage, "usd")).toBeNull();
    expect(readUnit(storage)).toBe("usd");
  });

  it("keeps the unit in memory when storage refuses it", () => {
    expect(saveUnit(throwing, "usd")).toBe("usd");
    expect(saveUnit(null, "sol")).toBe("sol");
  });
});
