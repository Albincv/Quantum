/**
 * Changes the words in an element that holds nothing else, in place. Setting
 * textContent swaps the text node for a new one, and each swap makes the
 * browser check the page's :has() rules again, which a figure counting up or
 * the scroll clock would do on every frame.
 */
export function setText(el: Element | null, text: string) {
  if (!el) return;
  const node = el.firstChild;
  if (node?.nodeType === Node.TEXT_NODE && !node.nextSibling) {
    if (node.nodeValue !== text) node.nodeValue = text;
  } else el.textContent = text;
}
