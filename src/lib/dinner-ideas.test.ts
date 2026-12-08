import { describe, expect, it } from "vitest";
import { dinnerIdea, dinnerIdeaHref, hostNudge } from "@/lib/dinner-ideas";
import type { CourseBar } from "@/lib/dinner";

function bar(course: CourseBar["course"], covered: number, target: number): CourseBar {
  return { course, label: course, covered, target, gapLine: null };
}

const sample = [bar("main", 12, 12), bar("side", 5, 12), bar("dessert", 26, 12), bar("drinks", 12, 12)];

describe("dinnerIdea", () => {
  it("offers a meat-free main when a vegan has nothing yet", () => {
    expect(dinnerIdea({ bars: sample, warnings: ["Nothing yet for the vegan."] })?.name).toBe(
      "Lentil and mushroom pie",
    );
  });

  it("catches the plural warning too", () => {
    const idea = dinnerIdea({ bars: sample, warnings: ["Nothing yet for the two vegans."] });
    expect(idea?.name).toBe("Lentil and mushroom pie");
    expect(idea?.note).toBe("vegan");
  });

  it("catches vegetarians, singular and plural", () => {
    for (const warning of ["Nothing yet for the vegetarian.", "Nothing yet for the three vegetarians."]) {
      expect(dinnerIdea({ bars: sample, warnings: [warning] })?.course).toBe("main");
    }
  });

  it("ignores other needs", () => {
    expect(
      dinnerIdea({ bars: sample, warnings: ["Nothing yet for the two halal guests."] })?.course,
    ).toBe("side");
  });

  it("otherwise picks the most under-covered course, with no dietary note", () => {
    const idea = dinnerIdea({ bars: sample, warnings: [] });
    expect(idea?.course).toBe("side");
    expect(idea?.note).toBe("serves 8");
  });

  it("offers nothing when every course is covered", () => {
    expect(dinnerIdea({ bars: [bar("main", 12, 12)], warnings: [] })).toBeNull();
  });
});

describe("dinnerIdeaHref", () => {
  it("prefills the add-dish form by URL", () => {
    const idea = dinnerIdea({ bars: sample, warnings: [] })!;
    expect(dinnerIdeaHref(idea, "/trips/t")).toBe(
      "/trips/t?add_name=Green+beans+with+lemon&add_course=side&add_quantity_needed=8#add-dish",
    );
  });
});

describe("hostNudge", () => {
  it("names the heaped course and what to ask for", () => {
    expect(hostNudge({ bars: sample })).toBe(
      "Puddings are covered twice over. You could ask the group for something green.",
    );
  });

  it("stays quiet when the table is balanced", () => {
    expect(hostNudge({ bars: [bar("main", 12, 12), bar("side", 12, 12)] })).toBeNull();
  });
});
