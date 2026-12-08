import { COURSE_LABELS, isOverFull, isUnderHalf, type DinnerBalance, type DinnerCourse } from "@/lib/dinner";

/**
 * Fixed dish ideas, one per course, written for the sample dinner. Static
 * text only: nothing is generated, fetched or stored, and only the sample
 * dinner shows them. An idea is nobody's promise until someone uses it,
 * which only prefills the add-dish form.
 *
 * `note` is "serves N" unless the idea was picked for a dietary gap, in
 * which case it names the need it answers. A dish's dietary fit is never
 * claimed when nobody asked for it.
 */
export interface DinnerIdea {
  name: string;
  course: DinnerCourse;
  serves: number;
  note: string;
}

const IDEAS: Partial<Record<DinnerCourse, { name: string; serves: number }>> = {
  starter: { name: "Hummus and flatbreads", serves: 8 },
  main: { name: "Lentil and mushroom pie", serves: 6 },
  side: { name: "Green beans with lemon", serves: 8 },
  dessert: { name: "Poached pears", serves: 6 },
  drinks: { name: "Sparkling elderflower", serves: 10 },
};

/** The lentil pie is vegan, so it answers a vegetarian gap as well. */
const MEAT_FREE_NOTE = "vegan";

/**
 * Matches `dinner.ts`'s meat-free warnings in both forms: "Nothing yet for
 * the vegan." and "Nothing yet for the two vegans." (or a numeral past
 * twelve).
 */
export const MEAT_FREE_GAP = /^Nothing yet for the (?:\S+ )?(?:vegans?|vegetarians?)\.$/;

function idea(course: DinnerCourse, note?: string): DinnerIdea | null {
  const base = IDEAS[course];
  if (!base) return null;
  return { ...base, course, note: note ?? `serves ${base.serves}` };
}

/**
 * The one idea worth showing: a meat-free main when the balance says a vegan
 * or vegetarian has nothing yet, otherwise the most under-covered course.
 */
export function dinnerIdea(balance: Pick<DinnerBalance, "bars" | "warnings">): DinnerIdea | null {
  if (balance.warnings.some((warning) => MEAT_FREE_GAP.test(warning))) {
    return idea("main", MEAT_FREE_NOTE);
  }
  let best: { course: DinnerCourse; ratio: number } | null = null;
  for (const bar of balance.bars) {
    if (bar.target <= 0 || bar.covered >= bar.target || !IDEAS[bar.course]) continue;
    const ratio = bar.covered / bar.target;
    if (!best || ratio < best.ratio) best = { course: bar.course, ratio };
  }
  return best ? idea(best.course) : null;
}

/** Prefills the add-dish form by URL, so it works as a plain link. */
export function dinnerIdeaHref(idea: DinnerIdea, path: string): string {
  const params = new URLSearchParams({
    add_name: idea.name,
    add_course: idea.course,
    add_quantity_needed: String(idea.serves),
  });
  return `${path}?${params.toString()}#add-dish`;
}

const ASK_FOR: Partial<Record<DinnerCourse, string>> = {
  starter: "a starter",
  main: "another main",
  side: "something green",
  dessert: "a pudding",
  drinks: "something to drink",
};

/**
 * For the host only, when one course is heaped and another nearly empty.
 * Uses the same thresholds as the lopsided warning, so the two agree.
 */
export function hostNudge(balance: Pick<DinnerBalance, "bars">): string | null {
  const rated = balance.bars.filter((bar) => bar.target > 0);
  const over = rated.filter((bar) => isOverFull(bar.covered, bar.target));
  const under = rated.filter((bar) => isUnderHalf(bar.covered, bar.target) && ASK_FOR[bar.course]);
  if (over.length === 0 || under.length === 0) return null;
  const most = over.reduce((a, b) => (b.covered / b.target > a.covered / a.target ? b : a));
  const least = under.reduce((a, b) => (b.covered / b.target < a.covered / a.target ? b : a));
  const heaped = most.covered >= most.target * 2 ? "covered twice over" : "well covered";
  return `${COURSE_LABELS[most.course]} are ${heaped}. You could ask the group for ${ASK_FOR[least.course]}.`;
}
