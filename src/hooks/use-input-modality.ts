import { useEffect } from "react";

export type InputModality = "keyboard" | "pointer";

const ATTR = "data-input-modality";

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "Fn"]);
const NON_TEXT_INPUTS = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/** True for fields where keys edit text (typing, Enter, arrows) rather than move focus. */
function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(target.type);
}

/** Whether a key press is keyboard navigation, after which focus rings should show. */
export function isNavigationKey(
  e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey">,
  inTextField: boolean,
): boolean {
  // Tab moves focus and Escape closes menus and dialogs, even from inside a text field.
  if (e.key === "Tab" || e.key === "Escape") return true;
  if (MODIFIER_KEYS.has(e.key) || e.metaKey || e.ctrlKey || e.altKey) return false;
  return !inTextField;
}

/**
 * Records how the user last interacted as `data-input-modality` on <html>: "keyboard"
 * or "pointer". The global focus style shows the red outline only for keyboard use.
 *
 * Browsers match :focus-visible whenever a script moves focus (a dropdown, dialog or
 * popover handing focus back to its trigger) and for every text field, even after a
 * mouse click or a tap. This attribute lets the style tell those cases apart.
 */
export function useInputModality() {
  useEffect(() => {
    const root = document.documentElement;
    const set = (m: InputModality) => {
      if (root.getAttribute(ATTR) !== m) root.setAttribute(ATTR, m);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isNavigationKey(e, isTextEntry(e.target))) set("keyboard");
    };
    const onPointerDown = () => set("pointer");
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      root.removeAttribute(ATTR);
    };
  }, []);
}
