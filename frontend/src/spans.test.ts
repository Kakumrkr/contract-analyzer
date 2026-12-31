import { expect, it } from "vitest";
import { pages, segments, rules, normalize } from "./spans";
import { Evidence } from "./matcher";
const text = "[Page 1]\n📝 First term\n\n[Page 3]\nAfter 45 days.";
it("counts code points and retains PDF numbering", () => {
  const page = pages(text)[1];
  expect(page.num).toBe(3);
  expect(Array.from(text).slice(page.start).join("")).toBe(page.body);
});
it("locates numeric deadlines without relying on AI", () => {
  const [found] = rules(text, 30);
  expect(found.page).toBe(3);
  const { body, start } = pages(text)[1];
  expect(segments(body, start, found).map((s) => s.text)).toEqual([
    "After ",
    "45 days",
    ".",
  ]);
  expect(rules(text, 60)).toHaveLength(0);
});
it("keeps both halves of a page-spanning citation", () => {
  const s = { page: 1, end_page: 3, text: "", start: 11, end: 37 };
  const [a, b] = pages(text);
  const quoted = (p: typeof a) =>
    segments(p.body, p.start, s).find((part) => part.kind === "quote")?.text;
  expect(quoted(a)).toBe("First term");
  expect(quoted(b)).toBe("After");
});
it("separates quoted words from the words a quote skipped", () => {
  const body = "The cap does not apply 📝 here.";
  const hit = new Evidence(body).locate("The cap does … apply")!;
  expect(segments(body, 0, hit)).toEqual([
    { text: "", kind: "plain" },
    { text: "The cap does ", kind: "quote" },
    { text: "not", kind: "left" },
    { text: " apply", kind: "quote" },
    { text: " 📝 here.", kind: "plain" },
  ]);
});
it("normalizes typographic quotes and layout whitespace", () =>
  expect(normalize("It’s\nDue")).toBe("it'sdue"));
