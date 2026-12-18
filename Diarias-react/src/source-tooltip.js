let dismissActive;

export function createSourceTooltip(doc, code, { status, buttonArea, button, beforeOpen }) {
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
    const box = status.getBoundingClientRect();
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
    // React can update input.value without an attribute mutation or event.
    beforeOpen();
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
            !status.contains(event.target) &&
            !buttonArea.contains(event.target) &&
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
      if (
        !status.matches(":hover, :focus") &&
        !buttonArea.matches(":hover, :focus-within") &&
        !tooltip.matches(":hover")
      )
        close();
    }, 140);
  }

  for (const node of [status, buttonArea]) {
    node.addEventListener("pointerenter", open);
    node.addEventListener("pointerleave", deferClose);
    node.addEventListener("click", open);
  }
  for (const node of [status, button]) {
    node.addEventListener("focus", open);
    node.addEventListener("blur", deferClose);
  }
  tooltip.addEventListener("pointerenter", () => win.clearTimeout(timer));
  tooltip.addEventListener("pointerleave", deferClose);

  function setSource(source) {
    if (label.textContent === source) return;
    label.textContent = source;
    if (source) {
      status.setAttribute("aria-describedby", tooltip.id);
      status.setAttribute("tabindex", "0");
      button.setAttribute("aria-describedby", tooltip.id);
      if (tooltip.matches(":popover-open")) place();
    } else {
      close();
      status.removeAttribute("aria-describedby");
      status.removeAttribute("tabindex");
      button.removeAttribute("aria-describedby");
    }
  }

  return { tooltip, setSource };
}
