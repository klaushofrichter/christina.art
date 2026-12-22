// Loaded in <head> without defer, on purpose: the `js` class must be on <html>
// before the body paints, or the reveal styles would hide what was already
// shown. Everything else waits for the DOM. Without JS the page is complete:
// nothing is hidden and every work links to its largest picture.
document.documentElement.classList.add('js');

document.addEventListener('DOMContentLoaded', () => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- each picture waits over its own muted colour, then fades in ----
  // On error too: a picture that fails must not stay invisible (the browser
  // shows its alt text instead).
  function fadeIn(img) {
    img.classList.toggle('pending', !img.complete);
    if (img.complete) return;
    const done = () => img.classList.remove('pending');
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
  }
  for (const img of document.querySelectorAll('img[data-color]')) {
    img.style.backgroundColor = img.dataset.color;
    fadeIn(img);
  }

  // ---- each work's frame holds its picture's size before the file arrives ----
  // The img is width:auto (so a tall work keeps its height cap), which leaves
  // Firefox and Safari no width to hang the width/height aspect on: until a
  // lazy picture loaded it took no space, the page grew by thousands of
  // pixels as they arrived, and a section link scrolled to where its section
  // used to be. Sizing the frame from the picture's aspect (the same rule as
  // its `sizes`: full width, but no taller than the height cap) makes the box
  // right from the first layout in every browser.
  for (const frame of document.querySelectorAll('.frame')) {
    const img = frame.querySelector('img');
    const w = Number(img && img.getAttribute('width'));
    const h = Number(img && img.getAttribute('height'));
    if (w > 0 && h > 0) {
      frame.style.setProperty('--ar', String(w / h));
      frame.classList.add('sized');
    }
  }

  // ---- slow reveal as things come into view ----
  const reveals = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduced) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('in');
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    reveals.forEach((el) => io.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add('in'));
  }

  // ---- the bar shows the name once the big one has scrolled away ----
  const bar = document.querySelector('.bar');
  const intro = document.querySelector('.intro h1');
  if (bar && intro && 'IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => bar.classList.toggle('scrolled', !e.isIntersecting), {
      rootMargin: '-56px 0px 0px 0px',
    }).observe(intro);
  }

  // ---- lightbox ----
  const dialog = document.querySelector('.lightbox');
  if (!dialog || typeof dialog.showModal !== 'function') return;

  // The enlarged view reuses each work's own <picture>: cloned, then told how
  // wide it will be drawn there (`.stage img` in site.css, upright and on a
  // phone held sideways: the room left by the words), so the browser picks
  // the file that fits from the same srcset. Nothing read from the page is ever
  // turned into markup or a URL string here, which is what keeps this free of
  // DOM-based injection.
  const works = Array.from(document.querySelectorAll('figure.work'));
  const stage = dialog.querySelector('.stage');
  const title = dialog.querySelector('.title');
  const meta = dialog.querySelector('.meta');
  const count = dialog.querySelector('.count');
  let index = 0;
  let opener = null;
  // A reload keeps the history entry of an open view; it is not ours anymore.
  if (history.state && history.state.lightbox) history.replaceState(null, '', location.pathname + location.search);
  // history.back() is asynchronous. While one from close() is on its way, no
  // history call is made: Chrome would undo a new entry, Firefox would drop the
  // back. A view opened meanwhile gets its entry when the popstate arrives.
  let backPending = false;

  function enlarged(figure) {
    const pic = figure.querySelector('picture').cloneNode(true);
    const img = pic.querySelector('img');
    const aspect = Number(img.getAttribute('width')) / Number(img.getAttribute('height'));
    const sizes =
      `(max-height: 500px) and (orientation: landscape) min(calc(100vw - 224px), calc((100vh - 24px) * ${aspect})), ` +
      `min(calc(100vw - 24px), calc((100vh - 190px) * ${aspect}))`;
    for (const el of pic.querySelectorAll('source, img')) el.sizes = sizes;
    img.loading = 'eager'; // the colour behind it came with the clone
    return pic;
  }

  function render(i) {
    index = (i + works.length) % works.length;
    const figure = works[index];
    const pic = enlarged(figure);
    fadeIn(pic.querySelector('img'));
    stage.replaceChildren(pic);
    title.textContent = figure.querySelector('figcaption .title').textContent;
    meta.textContent = figure.querySelector('figcaption .meta').textContent;
    count.textContent = `${index + 1} / ${works.length}`;
  }

  function open(i, el) {
    opener = el;
    render(i);
    dialog.showModal();
    document.body.classList.add('locked');
    // Back closes the picture, as people expect on a phone.
    if (!backPending) history.pushState({ lightbox: true }, '', `#view-${index + 1}`);
  }

  function close(fromHistory) {
    if (!dialog.open) return;
    dialog.close();
    document.body.classList.remove('locked');
    if (!fromHistory && !backPending && history.state && history.state.lightbox) {
      backPending = true;
      history.back();
    }
    if (opener) opener.focus({ preventScroll: true });
  }

  function step(d) {
    render(index + d);
    if (!backPending) history.replaceState({ lightbox: true }, '', `#view-${index + 1}`);
  }

  works.forEach((figure, i) => {
    const a = figure.querySelector('.frame');
    a.addEventListener('click', (ev) => {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return; // let new-tab clicks through
      ev.preventDefault();
      open(i, a);
    });
  });

  dialog.querySelector('.lb-close').addEventListener('click', () => close(false));
  dialog.querySelector('.lb-prev').addEventListener('click', () => step(-1));
  dialog.querySelector('.lb-next').addEventListener('click', () => step(1));
  dialog.addEventListener('cancel', (ev) => {
    ev.preventDefault(); // Escape: close through our path, so history stays tidy
    close(false);
  });
  dialog.addEventListener('click', (ev) => {
    // Beside the picture (the stage now fills the space around it), or the frame.
    if (ev.target === dialog || ev.target === stage || ev.target.tagName === 'FIGURE') close(false);
  });
  dialog.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowRight') step(1);
    else if (ev.key === 'ArrowLeft') step(-1);
  });
  window.addEventListener('popstate', () => {
    if (!backPending) {
      close(true);
      return;
    }
    backPending = false; // our own close, already done
    if (dialog.open) history.pushState({ lightbox: true }, '', `#view-${index + 1}`);
  });

  // Swipe: a mostly horizontal drag of 50px or more pages; anything else is
  // left to the browser (pinch-zoom, vertical scroll).
  // A gesture that ever had a second finger (a pinch) is not a swipe, even
  // when its last finger lifts alone.
  let sx = 0;
  let sy = 0;
  let swiping = false;
  // Zoomed in, one finger looks around the picture: no paging then, and
  // site.css lets it pan in every direction.
  const zoomed = () => Boolean(window.visualViewport) && window.visualViewport.scale > 1.01;
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => dialog.classList.toggle('zoomed', zoomed()));
  }
  stage.addEventListener('touchstart', (ev) => {
    swiping = ev.touches.length === 1 && !zoomed();
    if (!swiping) return;
    sx = ev.touches[0].clientX;
    sy = ev.touches[0].clientY;
  }, { passive: true });
  stage.addEventListener('touchend', (ev) => {
    if (!swiping || ev.changedTouches.length !== 1) return;
    swiping = false;
    const dx = ev.changedTouches[0].clientX - sx;
    const dy = ev.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  }, { passive: true });
});
