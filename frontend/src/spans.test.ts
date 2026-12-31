import { expect, it } from "vitest";
import { pages, split, rules, normalize } from "./spans";
const text = "[Page 1]\n📝 First term\n\n[Page 3]\nAfter 45 days.";
it("counts code points and retains PDF numbering", () => {
  const page = pages(text)[1];
  expect(page.num).toBe(3);
  expect(Array.from(text).slice(page.start).join("")).toBe(page.body);
});
it("locates numeric deadlines without relying on AI", () => {
  const [found] = rules(text, 30);
  expect(found.page).toBe(3);
  expect(split(pages(text)[1].body, pages(text)[1].start, found)).toEqual([
    "After ",
    "45 days",
    ".",
  ]);
  expect(rules(text, 60)).toHaveLength(0);
});
it("keeps both halves of a page-spanning citation", () => {
  const s = { page: 1, end_page: 3, text: "", start: 11, end: 37 };
  const [a, b] = pages(text);
  expect(split(a.body, a.start, s)[1]).toBe("First term");
  expect(split(b.body, b.start, s)[1]).toBe("After");
});
it("normalizes typographic quotes and layout whitespace", () =>
  expect(normalize("It’s\nDue")).toBe("it'sdue"));
