import { create } from "zustand";

export type ReviewStatus = "unreviewed" | "reviewed" | "false_alarm" | "investigate";

export const REVIEW_LABELS: Record<ReviewStatus, string> = {
  unreviewed: "Unreviewed",
  reviewed: "Reviewed",
  false_alarm: "False alarm",
  investigate: "Investigate further",
};

export interface Review {
  status: ReviewStatus;
  note: string;
}

const KEY = "motorlab.reviews.v1";
const EMPTY: Review = { status: "unreviewed", note: "" };

interface ReviewState {
  reviews: Record<string, Review>;
  hydrated: boolean;
  /** Read saved reviews from this browser. Call from an effect. */
  hydrate: () => void;
  setStatus: (eventId: string, status: ReviewStatus) => void;
  setNote: (eventId: string, note: string) => void;
}

function save(reviews: Record<string, Review>) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(reviews));
  } catch {
    // Storage unavailable: reviews stay for this session only.
  }
}

export const useReviews = create<ReviewState>((set, get) => ({
  reviews: {},
  hydrated: false,
  hydrate: () => {
    if (get().hydrated) return;
    let reviews: Record<string, Review> = {};
    try {
      const raw = window.localStorage.getItem(KEY);
      if (raw) reviews = JSON.parse(raw) as Record<string, Review>;
    } catch {
      reviews = {};
    }
    set({ reviews, hydrated: true });
  },
  setStatus: (eventId, status) => {
    const prev = get().reviews[eventId] ?? EMPTY;
    const reviews = { ...get().reviews, [eventId]: { ...prev, status } };
    set({ reviews });
    save(reviews);
  },
  setNote: (eventId, note) => {
    const prev = get().reviews[eventId] ?? EMPTY;
    const reviews = { ...get().reviews, [eventId]: { ...prev, note } };
    set({ reviews });
    save(reviews);
  },
}));

export function reviewOf(reviews: Record<string, Review>, eventId: string): Review {
  return reviews[eventId] ?? EMPTY;
}
