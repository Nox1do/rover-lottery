let dismissActive;

export function createSourceTooltip(doc, trigger, code) {
  const win = doc.defaultView;
  const tooltip = doc.createElement("span");
  tooltip.id = `diarias-react-source-${code}`;
  tooltip.className = "diarias-react-source";
  tooltip.setAttribute("role", "tooltip");
  tooltip.setAttribute("popover", "manual");
  const label = doc.createElement("strong");
  tooltip.append(label);
  let listeners;
  let timer;

  function close() {
    win.clearTimeout(timer);
    listeners?.abort();
    listeners = null;
    if (dismissActive === close) dismissActive = null;
    if (tooltip.matches(":popover-open")) tooltip.hidePopover();
  }

  function place() {
    const box = trigger.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = tooltip;
    const right = box.right + 6;
    const maxLeft = win.innerWidth - width - 8;
    const fitsRight = right <= maxLeft;
    const left = fitsRight ? right : Math.max(8, Math.min(box.left, maxLeft));
    const above = box.top - height - 6;
    const top = fitsRight
      ? box.top + (box.height - height) / 2
      : above >= 0
        ? above
        : box.bottom + 6;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  }

  function open() {
    win.clearTimeout(timer);
    if (!label.textContent || !tooltip.isConnected) return;
    if (!tooltip.matches(":popover-open")) {
      dismissActive?.();
      tooltip.showPopover();
      dismissActive = close;
      listeners = new AbortController();
      const { signal } = listeners;
      doc.addEventListener(
        "keydown",
        (event) => {
          if (event.key === "Escape") close();
        },
        { signal },
      );
      doc.addEventListener(
        "pointerdown",
        (event) => {
          if (
            !trigger.contains(event.target) &&
            !tooltip.contains(event.target)
          )
            close();
        },
        { signal },
      );
      win.addEventListener("scroll", close, { capture: true, signal });
      win.addEventListener("resize", place, { signal });
    }
    place();
  }

  function deferClose() {
    win.clearTimeout(timer);
    timer = win.setTimeout(() => {
      if (!trigger.matches(":hover, :focus") && !tooltip.matches(":hover"))
        close();
    }, 140);
  }

  for (const type of ["pointerenter", "focus", "click"])
    trigger.addEventListener(type, open);
  for (const type of ["pointerleave", "blur"])
    trigger.addEventListener(type, deferClose);
  tooltip.addEventListener("pointerenter", () => win.clearTimeout(timer));
  tooltip.addEventListener("pointerleave", deferClose);

  function setSource(source) {
    if (label.textContent === source) return;
    label.textContent = source;
    if (source) {
      trigger.setAttribute("aria-describedby", tooltip.id);
      trigger.setAttribute("tabindex", "0");
      if (tooltip.matches(":popover-open")) place();
    } else {
      close();
      trigger.removeAttribute("aria-describedby");
      trigger.removeAttribute("tabindex");
    }
  }

  return { tooltip, setSource };
}
