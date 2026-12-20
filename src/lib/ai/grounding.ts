import type { ToolResult } from "@/lib/ai/tools";

/**
 * Checks that every number in an answer can be traced to a tool result (or to the question).
 * It is a guard against the LLM writing numbers of its own, not a proof of correctness.
 */
export interface GroundingReport {
  /** Numbers found in the answer. */
  checked: number;
  /** Numbers that match no tool result value at the precision written. */
  untraced: string[];
}

const TIME_RE = /\b(\d{1,2}):(\d{2})\b/g;
const NUM_RE = /[-−+]?\d+(?:\.\d+)?/g;

function collect(value: unknown, out: number[]): void {
  if (typeof value === "number") {
    if (Number.isFinite(value)) out.push(value);
    return;
  }
  if (typeof value === "string") {
    for (const m of value.matchAll(TIME_RE)) out.push(Number(m[1]) * 60 + Number(m[2]));
    for (const m of value.replace(TIME_RE, " ").matchAll(NUM_RE))
      out.push(Number(m[0].replace("−", "-")));
    return;
  }
  if (Array.isArray(value)) {
    for (const v of value) collect(v, out);
    return;
  }
  if (value && typeof value === "object") {
    for (const v of Object.values(value)) collect(v, out);
  }
}

function decimals(token: string): number {
  const i = token.indexOf(".");
  return i < 0 ? 0 : token.length - i - 1;
}

export function checkGrounding(
  answer: string,
  results: readonly ToolResult[],
  question = "",
): GroundingReport {
  const known: number[] = [];
  for (const r of results) {
    collect(r.result, known);
    collect(r.args, known);
  }
  collect(question, known);

  const untraced: string[] = [];
  let checked = 0;
  const matches = (v: number, digits: number) => {
    const tol = 0.5 * 10 ** -digits + 1e-9;
    return known.some((k) => Math.abs(k - v) <= tol || Math.abs(Math.abs(k) - Math.abs(v)) <= tol);
  };

  // Times first (mm:ss), then plain numbers with the times removed.
  for (const m of answer.matchAll(TIME_RE)) {
    checked += 1;
    const s = Number(m[1]) * 60 + Number(m[2]);
    if (!matches(s, 0)) untraced.push(m[0]);
  }
  // Ride letters and labels such as "Ride C" carry no digits; skip ordinal words in text.
  const plain = answer.replace(TIME_RE, " ");
  for (const m of plain.matchAll(NUM_RE)) {
    const token = m[0];
    const v = Number(token.replace("−", "-"));
    checked += 1;
    if (!matches(v, decimals(token))) untraced.push(token);
  }
  return { checked, untraced: [...new Set(untraced)] };
}
