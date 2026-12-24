// The DOM of the unit tests (jsdom) lacks what a browser has for layout and for what opens over a page: a
// ResizeObserver that reports a width, the popovers and the modal dialogs.
class FixedResizeObserver implements ResizeObserver {
  private readonly callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
  }
  observe(target: Element) {
    const entry = { target, contentRect: { width: 1200, height: 600 } } as unknown as ResizeObserverEntry;
    this.callback([entry], this);
  }
  unobserve() {
    // Nothing is observed beyond the first report.
  }
  disconnect() {
    // Nothing to release.
  }
}

globalThis.ResizeObserver = FixedResizeObserver;
if (typeof HTMLElement !== "undefined") {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1200 });
}

// What opens over the page (components/v2/Surface.tsx): an `auto` popover closes the one that is open, and
// is closed by Escape and by a press outside it that is not on its own button; a modal dialog hears Escape as "cancel".
// jsdom hides a dialog without `open`, so an open popover carries it here.
if (typeof HTMLDialogElement !== "undefined" && !("showPopover" in HTMLElement.prototype)) {
  let popover: HTMLElement | null = null;
  const show = (element: HTMLElement) => {
    if (popover) hide(popover);
    popover = element;
    element.setAttribute("open", "");
    element.dispatchEvent(Object.assign(new Event("toggle"), { oldState: "closed", newState: "open" }));
  };
  const hide = (element: HTMLElement) => {
    if (popover !== element) return;
    element.dispatchEvent(Object.assign(new Event("beforetoggle"), { oldState: "open", newState: "closed" }));
    popover = null;
    element.removeAttribute("open");
    element.dispatchEvent(Object.assign(new Event("toggle"), { oldState: "open", newState: "closed" }));
  };
  Object.assign(HTMLElement.prototype, {
    showPopover(this: HTMLElement) {
      show(this);
    },
    hidePopover(this: HTMLElement) {
      hide(this);
    },
  });
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
      this.dataset["modal"] = "";
    },
    close(this: HTMLDialogElement) {
      this.removeAttribute("open");
      delete this.dataset["modal"];
      this.dispatchEvent(new Event("close"));
    },
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    const modal = document.querySelector("dialog[data-modal]");
    if (modal) modal.dispatchEvent(new Event("cancel", { cancelable: true }));
    else if (popover) hide(popover);
  });
  document.addEventListener("pointerup", (event) => {
    if (!popover || !(event.target instanceof Element) || popover.contains(event.target)) return;
    if (event.target.closest("[popovertarget]")?.getAttribute("popovertarget") !== popover.id) hide(popover);
  });
}
