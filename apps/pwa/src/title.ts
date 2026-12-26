import {useEffect, useRef, useState} from 'react';

/** True once the large title has scrolled under the top bar, so the bar shows the title instead. */
export function useTitleCollapsed() {
  const bar = useRef<HTMLElement>(null), title = useRef<HTMLParagraphElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    let observer: IntersectionObserver | undefined;
    // The bar's height depends on the safe area, so measure again when the device turns.
    const observe = () => {
      observer?.disconnect();
      if (!bar.current || !title.current) return;
      const covered = Math.round(bar.current.getBoundingClientRect().height) + 4;
      observer = new IntersectionObserver(([entry]) => setCollapsed(entry.intersectionRatio < .98), {rootMargin: `-${covered}px 0px 0px 0px`, threshold: [0, .98, 1]});
      observer.observe(title.current);
    };
    observe();
    addEventListener('resize', observe);
    return () => {observer?.disconnect(); removeEventListener('resize', observe)};
  }, []);
  return {bar, title, collapsed};
}
