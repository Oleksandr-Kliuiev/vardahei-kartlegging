// Chromium scrolls a readonly textarea on navigation keys. Make it possible
// to choose an exact passage without a pointer or showing an editing keyboard.
import type { KeyboardEvent } from 'react';

// Setting the selection in a readonly textarea does not scroll to it in Chromium. Measure the text
// before it once per jump, with the same wrapping and font as the reader.
export function lineAt(input: HTMLTextAreaElement, at: number) {
  const measure = input.cloneNode(false) as HTMLTextAreaElement;
  measure.removeAttribute('id');
  measure.removeAttribute('aria-describedby');
  measure.tabIndex = -1;
  measure.setAttribute('aria-hidden', 'true');
  const style = getComputedStyle(input);
  Object.assign(measure.style, {
    position: 'fixed',
    inset: '0 auto auto 0',
    visibility: 'hidden',
    overflow: 'hidden',
    boxSizing: 'border-box',
    border: '0',
    width: input.clientWidth + 'px',
    height: '0',
    minHeight: '0',
    fontSize: style.fontSize,
    lineHeight: style.lineHeight,
    padding: style.padding,
  });
  measure.value = input.value.slice(0, at) + '\u200b';
  input.after(measure);
  const height = parseFloat(style.lineHeight);
  const top = measure.scrollHeight - height - parseFloat(style.paddingBottom);
  measure.remove();
  return { top, bottom: top + height };
}

/** The end of the selection the keys move stays in view; holding a key measures once per frame. */
let frame = 0;
function keepInView(node: HTMLTextAreaElement, at: number) {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    if (node.scrollHeight <= node.clientHeight) return;
    const { top, bottom } = lineAt(node, at);
    if (top < node.scrollTop) node.scrollTop = top;
    else if (bottom > node.scrollTop + node.clientHeight)
      node.scrollTop = bottom - node.clientHeight;
  });
}

export function readerKey(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (
    event.altKey ||
    event.nativeEvent.isComposing ||
    !['Home', 'End', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)
  )
    return;
  const key = event.key,
    whole = event.ctrlKey || event.metaKey;
  if (whole && key !== 'Home' && key !== 'End') return;
  event.preventDefault();
  const node = event.currentTarget,
    { value: text, selectionStart: start, selectionEnd: end } = node;
  const backward = node.selectionDirection === 'backward';
  const anchor = backward ? end : start,
    at = backward ? start : end;
  const after = (index: number) => {
    const i = text.indexOf('\n', index);
    return i < 0 ? text.length : i;
  };
  const before = (index: number) => (index <= 0 ? 0 : text.lastIndexOf('\n', index - 1) + 1);
  let to = at;
  switch (key) {
    case 'Home':
      to = whole ? 0 : before(at);
      break;
    case 'End':
      to = whole ? text.length : after(at);
      break;
    case 'ArrowLeft':
      to = !event.shiftKey && end > start ? start : Math.max(0, at - 1);
      break;
    case 'ArrowRight':
      to = !event.shiftKey && end > start ? end : Math.min(text.length, at + 1);
      break;
    case 'ArrowUp': {
      const line = before(at);
      to = line ? Math.min(line - 1, before(line - 1) + at - line) : 0;
      break;
    }
    case 'ArrowDown': {
      const line = after(at) + 1;
      to = Math.min(after(line), line + at - before(at));
      break;
    }
  }
  // Offsets use UTF-16 in the textarea and server. Do not split a surrogate pair.
  if (to > 0 && to < text.length && text.charCodeAt(to) >= 0xdc00 && text.charCodeAt(to) <= 0xdfff)
    to += to < at ? -1 : 1;
  const from = event.shiftKey ? anchor : to;
  node.setSelectionRange(
    Math.min(from, to),
    Math.max(from, to),
    to < from ? 'backward' : 'forward',
  );
  keepInView(node, to);
}
