// ── Hamburger menu (same logic as main.js) ───────────────────────────
const hamburger = document.getElementById('hamburger');
const mobileMenu = document.getElementById('mobileMenu');

hamburger.addEventListener('click', () => {
  const isOpen = hamburger.classList.toggle('open');
  mobileMenu.classList.toggle('open', isOpen);
  document.body.style.overflow = isOpen ? 'hidden' : '';
});

mobileMenu.querySelectorAll('.mobile-menu-item').forEach(link => {
  link.addEventListener('click', () => {
    hamburger.classList.remove('open');
    mobileMenu.classList.remove('open');
    document.body.style.overflow = '';
  });
});

// ── TOC dropdown toggle (mobile) ─────────────────────────────────────
const tocToggle = document.getElementById('tocToggle');
const tocLinks  = document.getElementById('tocLinks');

if (tocToggle && tocLinks) {
  tocToggle.addEventListener('click', () => {
    const isOpen = tocToggle.classList.toggle('open');
    tocLinks.classList.toggle('open', isOpen);
  });

  // Close TOC when a section link is tapped
  tocLinks.querySelectorAll('.proj-toc-item').forEach(link => {
    link.addEventListener('click', () => {
      tocToggle.classList.remove('open');
      tocLinks.classList.remove('open');
    });
  });
}

// ── Sidebar active section highlight ────────────────────────────────
const sidebarLinks = document.querySelectorAll('.proj-sidebar-link');
const sections = document.querySelectorAll('.proj-section[id]');

const inView = new Set();

const observer = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) inView.add(entry.target);
    else inView.delete(entry.target);
  });
  // Short sections can be in view together: the topmost is the current one
  const current = [...sections].find(section => inView.has(section));
  if (!current) return;
  sidebarLinks.forEach(link => {
    link.classList.toggle('active', link.dataset.section === current.id);
  });
}, {
  rootMargin: '-65px 0px -60% 0px', // 1px past the nav, so a section that ends there is out of view
  threshold: 0
});

sections.forEach(s => observer.observe(s));

// ── Number the "What's Next" list items ─────────────────────────────
document.querySelectorAll('.proj-next-list li').forEach((li, i) => {
  li.setAttribute('data-n', String(i + 1).padStart(2, '0'));
});

// ── Stagger dot cluster opacity on load ─────────────────────────────
document.querySelectorAll('.proj-dot-cluster span').forEach((dot, i) => {
  dot.style.opacity = 0;
  dot.style.transition = `opacity .4s ease ${i * 0.05}s`;
  setTimeout(() => { dot.style.opacity = 1; }, 80);
});

// ── Without a mouse, the dots turn into their suit when tapped ───────
addEventListener('pointerdown', ev => {
  if (ev.pointerType === 'mouse') return;
  document.querySelector('.proj-dot-cluster .touched')?.classList.remove('touched');
  ev.target.closest('.proj-dot-cluster span')?.classList.add('touched');
});

// ── The hand in the footer ───────────────────────────────────────────
// The cards found so far, see main.js. The dots that celebrate a full hand
// are on the main page, and do so if they haven't yet
const readHand = () => JSON.parse(localStorage.getItem('hand') ?? '[]');
async function showHand() {
  const hand = await import('../hand.js');
  hand.showHand(readHand(), () => {
    localStorage.removeItem('celebrated');
    location.href = document.querySelector('.nav-logo').href;
  });
}
showHand();
addEventListener('pageshow', showHand); // it can have grown on the main page

// ── The card that is missing from the 404 page ──────────────────────
// It hides among the dots of one project. Clicking it puts it back in the
// deck on the 404 page (see main.js), and clicking it again hides it again
if (/\/project_website(\.html)?$/.test(location.pathname)) {
  const cluster = document.querySelector('.proj-dot-cluster');
  const card = cluster.lastElementChild; // the fourth heart, in rows of ♠ ♦ ♣ ♥
  const label = document.createElement('a');
  label.className = 'proj-found-card';
  label.href = '/404.html';
  label.innerHTML = '4<i class="heart"></i> found. Back to the deck &rarr;';
  const show = () => {
    const isFound = Boolean(localStorage.getItem('found-card'));
    card.classList.toggle('found', isFound);
    if (isFound) cluster.append(label);
    else label.remove();
  };
  card.classList.add('heart');
  card.addEventListener('click', () => {
    if (localStorage.getItem('found-card')) localStorage.removeItem('found-card');
    else localStorage.setItem('found-card', 'yes');
    // It is also the four in the hand that main.js keeps, and stays there
    const hand = readHand();
    if (!hand.includes('4')) localStorage.setItem('hand', JSON.stringify([...hand, '4']));
    showHand();
    show();
  });
  show();
}

// ── Horizontal galleries: prev/next buttons + counter ───────────────
document.querySelectorAll('.proj-gallery').forEach(gallery => {
  const track = gallery.querySelector('.proj-gallery-track');
  const items = [...track.querySelectorAll('.proj-gallery-item')];
  const current = gallery.querySelector('.proj-gallery-current');
  const [prev, next] = gallery.querySelectorAll('.proj-gallery-btn');

  const index = () => {
    const left = track.scrollLeft;
    let best = 0;
    items.forEach((item, i) => {
      if (Math.abs(item.offsetLeft - track.offsetLeft - left) <
          Math.abs(items[best].offsetLeft - track.offsetLeft - left)) best = i;
    });
    return best;
  };

  const update = () => {
    const i = index();
    current.textContent = String(i + 1).padStart(2, '0');
    const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
    prev.disabled = i === 0 && track.scrollLeft <= 2;
    next.disabled = atEnd;
  };

  const go = dir => {
    const target = items[Math.max(0, Math.min(items.length - 1, index() + dir))];
    track.scrollTo({ left: target.offsetLeft - track.offsetLeft, behavior: 'smooth' });
  };

  prev.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => go(1));
  track.addEventListener('keydown', ev => {
    if (ev.key === 'ArrowLeft')  { ev.preventDefault(); go(-1); }
    if (ev.key === 'ArrowRight') { ev.preventDefault(); go(1); }
  });
  track.addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
  window.addEventListener('resize', update);
  update();
});
