/** Replaces a part of the text as if it was typed, so it can be undone. The cursor ends up after the new text. */
export function replaceText(textarea: HTMLTextAreaElement, from: number, to: number, text: string): void {
  textarea.focus({ preventScroll: true });
  textarea.setSelectionRange(from, to);
  if (from === to && !text) return;
  const wanted = textarea.value.slice(0, from) + text + textarea.value.slice(to), page = textarea.ownerDocument;
  if (text) page.execCommand('insertText', false, text);
  else page.execCommand('delete');
  if (textarea.value === wanted) return;
  textarea.value = wanted;
  textarea.setSelectionRange(from + text.length, from + text.length);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}
