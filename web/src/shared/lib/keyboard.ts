const EDITABLE_TAG_NAMES = new Set(["INPUT", "TEXTAREA", "SELECT"]);

function isElementEditable(element: Element): boolean {
  if (EDITABLE_TAG_NAMES.has(element.tagName)) {
    return true;
  }

  if ("isContentEditable" in element && (element as HTMLElement).isContentEditable) {
    return true;
  }

  const contentEditable = element.getAttribute("contenteditable");
  if (contentEditable === "" || contentEditable === "true") {
    return true;
  }

  return element.closest('[contenteditable=""], [contenteditable="true"]') !== null;
}

/**
 * Returns true when focus or an event target is inside an interactive text/form control
 * where global single-key or command shortcuts must not hijack input.
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") {
    return false;
  }

  if (target instanceof Element) {
    return isElementEditable(target);
  }

  if (target instanceof Node && target.parentElement) {
    return isElementEditable(target.parentElement);
  }

  return false;
}

export function hasNavigationModifier(
  event: Pick<KeyboardEvent, "metaKey" | "ctrlKey" | "altKey">,
): boolean {
  return event.metaKey || event.ctrlKey || event.altKey;
}

export function isQuickSwitcherShortcut(event: KeyboardEvent): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "k"
  );
}

const MODAL_DIALOG_SELECTOR = '[role="dialog"], [role="alertdialog"]';

function getOpenModalDialogs(): Element[] {
  if (typeof document === "undefined") {
    return [];
  }
  return Array.from(document.querySelectorAll(MODAL_DIALOG_SELECTOR)).filter(
    (element) =>
      element.getAttribute("data-state") !== "closed" &&
      element.getAttribute("aria-hidden") !== "true",
  );
}

export function hasOpenModalDialog(): boolean {
  return getOpenModalDialogs().length > 0;
}

export function isTopmostModalDialog(dialogElement: Element | null): boolean {
  if (!dialogElement) {
    return false;
  }
  const openDialogs = getOpenModalDialogs();
  return openDialogs.length > 0 && openDialogs[openDialogs.length - 1] === dialogElement;
}
