import { useCallback, useRef } from "react";

type AutoFocusHandler = (event: Event) => void;

/**
 * Auto-focus handlers for Radix Dialog and Sheet content that hand focus back, on close,
 * to whatever had it when the dialog opened. Radix only returns focus to a DialogTrigger;
 * dialogs opened from app state (Upload, Export, data quality, shortcuts) have none, so
 * focus used to fall back to <body> and a keyboard user lost their place.
 */
export function useReturnFocus(props: {
  onOpenAutoFocus?: AutoFocusHandler | undefined;
  onCloseAutoFocus?: AutoFocusHandler | undefined;
}) {
  const { onOpenAutoFocus: onOpen, onCloseAutoFocus: onClose } = props;
  const returnTo = useRef<HTMLElement | null>(null);

  const onOpenAutoFocus = useCallback(
    (event: Event) => {
      // Runs before Radix moves focus into the dialog, so this is the opener.
      const active = document.activeElement;
      returnTo.current = active instanceof HTMLElement && active !== document.body ? active : null;
      onOpen?.(event);
    },
    [onOpen],
  );

  const onCloseAutoFocus = useCallback(
    (event: Event) => {
      onClose?.(event);
      const el = returnTo.current;
      returnTo.current = null;
      if (event.defaultPrevented || !el?.isConnected) return;
      event.preventDefault();
      el.focus();
    },
    [onClose],
  );

  return { onOpenAutoFocus, onCloseAutoFocus };
}
