const LEAVE_MS = 250;

/**
 * A window that closes moves out the way it came in. The window itself is gone at once, so nothing has to wait: what moves
 * is a picture of it, which cannot be tapped, has no focus and is not read out. It is taken while the window is still
 * there, with what was typed and how far it was scrolled, and stands beside where it was. So it goes at once with a part of
 * the app that goes, such as the other person's.
 */
export function pictureOf(window: HTMLElement): () => void {
  const parent = window.parentElement, {top} = window.getBoundingClientRect(), picture = document.createElement('div'), swiped = window.style.translate !== '', all = [...window.querySelectorAll<HTMLElement>('*')], scrolled = [window, ...all].map(({scrollTop, scrollLeft}) => [scrollTop, scrollLeft]);
  if (!parent || !picture.showPopover || matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  picture.className = `${window.className} leaving`;
  picture.inert = true;
  picture.ariaHidden = 'true';
  // In front of the form that it stood over, too.
  picture.popover = 'manual';
  picture.append(...window.cloneNode(true).childNodes);
  const copies = [picture, ...picture.querySelectorAll<HTMLElement>('*')];
  for (const [index, copy] of copies.entries()) {
    // Nothing in the page finds these instead of its own, and no choice there is undone by them.
    for (const name of ['id', 'name', 'for', 'autofocus']) copy.removeAttribute(name);
    // What is said in it was said already.
    if (copy.role === 'status' || copy.role === 'alert') copy.role = null;
    const typed = all[index - 1];
    if (copy instanceof HTMLSelectElement && typed instanceof HTMLSelectElement) copy.selectedIndex = typed.selectedIndex;
  }
  return () => {
    // It was not taken away after all, or everything around it was, too.
    if (window.isConnected || !parent.isConnected) return;
    parent.append(picture);
    picture.showPopover();
    for (const [index, [down, across]] of scrolled.entries()) if (down || across) copies[index].scrollTo(across, down);
    const place = picture.getBoundingClientRect().top;
    picture.style.setProperty('--from', `${top - place}px`);
    picture.style.setProperty('--to', `${innerHeight - place}px`);
    // A finger has moved it already, so it does not start from a stand.
    picture.dataset.moving = swiped ? 'swiped' : '';
    setTimeout(() => picture.remove(), LEAVE_MS);
  };
}
