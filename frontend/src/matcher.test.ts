import { expect, it } from "vitest";
import { Evidence } from "./matcher";
import parity from "./parity.json";

it.each(parity.map((g, i) => [i, g] as const))(
  "gives the same answers as Python, text %i",
  (_, group) => {
    const index = new Evidence(group.text);
    for (const { quote, hit } of group.checks)
      expect(index.locate(quote), quote).toEqual(hit);
  },
);
