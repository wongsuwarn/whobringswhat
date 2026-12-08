"use client";

import { useDinnerBalance } from "@/components/DinnerBalance";
import { dinnerIdea } from "@/lib/dinner-ideas";
import type { ItemWithClaims } from "@/types/models";

const FALLBACK_PLACEHOLDER = "Roast potatoes, a salad, the wine…";

/**
 * The dish-name field for a dinner. On the sample dinner its placeholder
 * carries the current idea, so the suggestion sits where someone is already
 * deciding; a real dinner always gets the plain placeholder. Server-rendered
 * from the store's initial state, so it reads the same with JavaScript off.
 */
export function DinnerDishInput({
  listId,
  serverItems,
  defaultValue,
  className,
  isDemo,
}: {
  listId: string;
  serverItems: ItemWithClaims[];
  defaultValue?: string;
  className: string;
  isDemo: boolean;
}) {
  const balance = useDinnerBalance(listId, serverItems);
  const idea = isDemo && balance ? dinnerIdea(balance) : null;
  return (
    <input
      name="name"
      required
      defaultValue={defaultValue}
      placeholder={idea ? `${idea.name}, perhaps?` : FALLBACK_PLACEHOLDER}
      aria-label="What are you bringing?"
      className={className}
    />
  );
}
