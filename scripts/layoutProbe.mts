/**
 * Measures the rendered layout instead of eyeballing it.
 *
 * A downscaled screenshot cannot reliably distinguish "tight spacing" from "clipped text",
 * and 11px labels are exactly where that ambiguity lives. This walks the rendered tree and
 * reports three defects by geometry:
 *
 *  1. clipped   — the element's content is wider or taller than its box and overflow hides
 *                 it, so a number is being cut off rather than shown.
 *  2. overlap   — two positioned elements sharing an offset parent intersect, so one is
 *                 drawing over the other.
 *  3. escaped   — a child's box extends past a clipping ancestor's padding box.
 *  4. offscreen — the same, but the ancestor scrolls, so the content is reachable.
 *  5. over-committed — a container's children do not fit it, and it neither clips nor
 *                 scrolls, so the excess draws outside the box.
 *
 * 3 and 4 are separated deliberately. The first draft reported both as "escaped" because it
 * only asked whether overflow was `visible`, and that lumped 19 findings on two `overflow:
 * auto` cards — where the operator can scroll to the content — in with genuinely destroyed
 * text under `overflow: hidden`. A tool that cannot tell "hidden" from "needs a scroll" will
 * send you to rewrite the wrong component.
 *
 * 5 exists because 1 and 2 between them still had a blind spot: check 1 only looked at
 * elements with their own text, and check 2 only at positioned elements. An over-committed
 * flex row is neither — it has no text nodes of its own and its children are static — so a
 * row whose groups did not fit reported clean while visibly colliding on screen.
 *
 * It runs in the page (Chrome --dump-dom executes scripts, then prints the DOM), so the
 * report comes back as text with no browser automation dependency.
 */
export const PROBE_SCRIPT = String.raw`
(function () {
  const IGNORE_TAGS = new Set(["SCRIPT", "STYLE", "CANVAS", "SVG", "PATH", "INPUT", "SELECT", "TEXTAREA"]);
  const findings = [];

  function describe(el) {
    const cls = typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).join(".") : "";
    return el.tagName.toLowerCase() + cls;
  }

  function ownText(el) {
    let text = "";
    for (const node of el.childNodes) if (node.nodeType === 3) text += node.textContent;
    return text.trim();
  }

  const all = Array.from(document.querySelectorAll("*"));

  /**
   * Only elements that are actually being rendered. A closed <details> keeps its children in
   * the DOM with a skipped layout subtree, and their stale rects reported as 12 spill findings
   * on a card whose scrollHeight equalled its clientHeight — the card was not overflowing at
   * all. checkVisibility is the difference between measuring the page and measuring the DOM.
   */
  function rendered(el) {
    if (typeof el.checkVisibility === "function") {
      return el.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true });
    }
    return el.getClientRects().length > 0;
  }

  function isVisuallyHiddenSrOnly(el, style) {
    const hasSrClass = Boolean(
      el.classList && (el.classList.contains("sr-only") || el.classList.contains("visually-hidden"))
    );
    if (!hasSrClass) return false;
    const cs = style || getComputedStyle(el);
    if (cs.position !== "absolute" && cs.position !== "fixed") return false;
    if (el.clientWidth > 1 || el.clientHeight > 1) return false;
    const r = el.getBoundingClientRect();
    if (r.width > 2 || r.height > 2) return false;
    const clipPath = cs.clipPath || "";
    const clip = cs.clip || "";
    return (
      clipPath.includes("inset(50%)") ||
      /^rect\(\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*\)$/.test(clip)
    );
  }

  // 1. Clipped content.
  for (const el of all) {
    if (IGNORE_TAGS.has(el.tagName) || !rendered(el)) continue;
    if (el instanceof SVGElement) continue;
    const style = getComputedStyle(el);
    if (isVisuallyHiddenSrOnly(el, style)) continue;
    const clipsX = style.overflowX === "hidden" || style.overflowX === "clip";
    const clipsY = style.overflowY === "hidden" || style.overflowY === "clip";
    const overX = el.scrollWidth - el.clientWidth;
    const overY = el.scrollHeight - el.clientHeight;
    if (clipsX && overX > 1 && el.textContent.trim()) {
      findings.push({ kind: "clipped-x", el: describe(el), byPx: overX, text: el.textContent.trim().slice(0, 70) });
    }
    if (clipsY && overY > 1 && el.textContent.trim()) {
      findings.push({ kind: "clipped-y", el: describe(el), byPx: overY, text: el.textContent.trim().slice(0, 70) });
    }
    // A text-bearing element narrower than its own single line, even without a clip, will
    // be overlapped by whatever comes next.
    if (!clipsX && overX > 1 && ownText(el)) {
      findings.push({ kind: "overflow-x", el: describe(el), byPx: overX, text: ownText(el).slice(0, 70) });
    }
    /**
     * A container over-committed by its children, with nothing to catch it.
     *
     * This is the case the first two checks both miss. The overflow-x check above requires
     * the element to have its own text, so a flex row whose children do not fit reported
     * nothing: the row itself has no text nodes, and each child is happily inside its own
     * box. The overflow lives in the container's layout, one level above every element the
     * probe was looking at. Neither clipped nor scrollable, so the excess simply draws
     * outside — over a sibling, or off the edge of whatever clips further up.
     *
     * Excludes the scrollers on purpose: an auto/scroll ancestor being over-committed is
     * the normal state of a scrolling column, not a defect. (No backticks in here: this
     * whole script is a String.raw template, and a stray backtick ends it mid-comment.)
     */
    const scrollsX = /auto|scroll/.test(style.overflowX);
    const scrollsY = /auto|scroll/.test(style.overflowY);
    if (!clipsX && !scrollsX && overX > 1 && !ownText(el) && el.firstElementChild) {
      findings.push({
        kind: "over-committed",
        el: describe(el),
        byPx: overX,
        text: Array.from(el.children).map((c) => describe(c)).join(" + ").slice(0, 90)
      });
    }
    if (!clipsY && !scrollsY && overY > 1 && !ownText(el) && el.firstElementChild) {
      findings.push({
        kind: "over-committed-y",
        el: describe(el),
        byPx: overY,
        text: Array.from(el.children).map((c) => describe(c)).join(" + ").slice(0, 90)
      });
    }
  }

  // 2. Overlap between positioned elements. Compared in viewport coordinates, because
  // "do these two boxes cover the same pixels" is a screen question, not a containing-block
  // question. An earlier draft required a shared offsetParent and that is precisely how it
  // missed the worst overlap in the app: .hud-top-ribbon resolves against .vessel-viewport
  // and .stage-layout-controls against .stage-panel, so the pair was skipped without ever
  // being measured, while the ribbon drew an opaque status pill over three live buttons.
  const positioned = all.filter((el) => {
    if (IGNORE_TAGS.has(el.tagName) || !rendered(el)) return false;
    const style = getComputedStyle(el);
    if (isVisuallyHiddenSrOnly(el, style)) return false;
    const position = style.position;
    return position === "absolute" || position === "fixed";
  });
  for (let i = 0; i < positioned.length; i++) {
    for (let j = i + 1; j < positioned.length; j++) {
      const a = positioned[i];
      const b = positioned[j];
      if (a.contains(b) || b.contains(a)) continue;
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > 1 && h > 1) {
        findings.push({
          kind: "overlap",
          el: describe(a),
          other: describe(b),
          byPx: Math.round(w) + "x" + Math.round(h),
          text: (a.textContent.trim().slice(0, 40) + " || " + b.textContent.trim().slice(0, 40))
        });
      }
    }
  }

  // 3. Content escaping a clipping ancestor. An ancestor that scrolls is reported
  // separately: the content is off-screen, not destroyed.
  for (const el of all) {
    if (IGNORE_TAGS.has(el.tagName) || !rendered(el)) continue;
    if (isVisuallyHiddenSrOnly(el, getComputedStyle(el))) continue;
    if (!ownText(el)) continue;
    let ancestor = el.parentElement;
    let scrolls = false;
    while (ancestor) {
      const style = getComputedStyle(ancestor);
      if (style.overflow !== "visible") {
        scrolls = /auto|scroll/.test(style.overflowX) || /auto|scroll/.test(style.overflowY);
        break;
      }
      ancestor = ancestor.parentElement;
    }
    if (!ancestor) continue;
    const child = el.getBoundingClientRect();
    const box = ancestor.getBoundingClientRect();
    const spillBottom = child.bottom - box.bottom;
    const spillRight = child.right - box.right;
    if (spillBottom > 2 || spillRight > 2) {
      findings.push({
        kind: scrolls ? "offscreen" : "escaped",
        el: describe(el),
        other: describe(ancestor),
        byPx: "r" + Math.round(spillRight) + " b" + Math.round(spillBottom),
        text: ownText(el).slice(0, 50)
      });
    }
  }

  const pre = document.createElement("pre");
  pre.id = "layout-report";
  pre.textContent = "LAYOUT-REPORT-BEGIN\n" + findings.map((f) => JSON.stringify(f)).join("\n") + "\nLAYOUT-REPORT-END";
  document.body.appendChild(pre);

  // Box sizes for the containers whose height budget is in question. "wants" vs "has" is
  // the number that decides whether a card is over-committed or merely tight, and it is
  // not inferable from a spill measurement alone.
  const MEASURE = [
    ".dashboard-grid", ".vessel-viewport", ".operator-rail", ".provenance-stack",
    ".recording-card", ".field-graphs", ".field-cards",
    ".extrema-card", ".link-card", ".timing-card", ".setup-card",
    ".plots-grid", ".plot", ".plot-header", ".plot-legend", ".plot-stats",
    ".hud-top-ribbon", ".hud-bottom-stack", ".hud-bottom-dock", ".instrument-header"
  ];
  const sizes = [];
  for (const selector of MEASURE) {
    const el = document.querySelector(selector);
    if (!el) { sizes.push({ selector, missing: true }); continue; }
    sizes.push({
      selector,
      w: Math.round(el.clientWidth),
      h: Math.round(el.clientHeight),
      wantsW: Math.round(el.scrollWidth),
      wantsH: Math.round(el.scrollHeight)
    });
  }
  const sizePre = document.createElement("pre");
  sizePre.id = "size-report";
  sizePre.textContent = "SIZE-REPORT-BEGIN\n" + sizes.map((s) => JSON.stringify(s)).join("\n") + "\nSIZE-REPORT-END";
  document.body.appendChild(sizePre);
})();
`;
