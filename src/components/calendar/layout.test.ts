import { describe, expect, it } from "vitest";
import { layoutColumns } from "./layout";

describe("layoutColumns", () => {
  it("met côte à côte les éléments qui se chevauchent, et seulement eux", () => {
    const out = layoutColumns([
      { key: "a", start: 0, end: 60, item: null },
      { key: "b", start: 30, end: 90, item: null },
      { key: "c", start: 120, end: 180, item: null },
    ]);
    const get = (k: string) => out.find((p) => p.key === k)!;
    expect([get("a").col, get("a").cols]).toEqual([0, 2]);
    expect([get("b").col, get("b").cols]).toEqual([1, 2]);
    expect([get("c").col, get("c").cols]).toEqual([0, 1]);
  });
});
