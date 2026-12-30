// Hamburger menu toggle
const hamburger = document.getElementById('hamburger');
const mobileMenu = document.getElementById('mobileMenu');

hamburger.addEventListener('click', () => {
  const isOpen = hamburger.classList.toggle('open');
  mobileMenu.classList.toggle('open', isOpen);
  document.body.style.overflow = isOpen ? 'hidden' : '';
});

// Close menu when a link is tapped
mobileMenu.querySelectorAll('.mobile-menu-item').forEach(link => {
  link.addEventListener('click', () => {
    hamburger.classList.remove('open');
    mobileMenu.classList.remove('open');
    document.body.style.overflow = '';
  });
});

// Fade in on scroll + trigger skill bar animations
const fadeEls = document.querySelectorAll('.fade-in');
const io = new IntersectionObserver((entries) => {
  entries.forEach(e => {
    if (e.isIntersecting) {
      e.target.classList.add('visible');
      e.target.querySelectorAll('.skill-bar-fill').forEach((bar, i) => {
        bar.style.transitionDelay = `${i * 0.06}s`;
      });
    }
  });
}, { threshold: 0.08 });
fadeEls.forEach(el => io.observe(el));

// ── The 52 dots are a deck of cards ─────────────────────────────────
const deck = document.querySelector('.hero-dot-grid');
let dots = [...deck.querySelectorAll('span')];
const newDeck = dots; // the order they start in
const HALF = dots.length / 2;
const isBusy = () => deck.classList.contains('dealing');
const isPlaying = () => deck.classList.contains('playing'); // snake

const suitOf = card => card.classList[0];
const nameOf = card => `${card.dataset.rank}<i class="${suitOf(card)}"></i>`;

/** 52 cards for 52 weeks, in new deck order. That leaves a day, or two in a leap year, for the jokers. */
function cardOfTheWeek(date) {
  const [year, month, day] = [date.getFullYear(), date.getMonth(), date.getDate()];
  const dayOfYear = (Date.UTC(year, month, day) - Date.UTC(year, 0, 0)) / 864e5;
  const week = Math.ceil(dayOfYear / 7);
  return week > 52 ? `Day ${dayOfYear} · Joker` : `Week ${week} · ${nameOf(newDeck[week - 1])}`;
}

// The label under the dots. On the 404 page it says which card is missing, until that
// has been found on a project page, see project.js
const cardLabel = deck.querySelector('.hero-card');
const missing = deck.querySelector('.missing');
let restingLabel = missing ? cardLabel.innerHTML : cardOfTheWeek(new Date());
if (missing && localStorage.getItem('found-card')) {
  missing.classList.remove('missing');
  restingLabel = `${nameOf(missing)} is back`;
}
cardLabel.innerHTML = restingLabel;

// Name the card under the mouse
let isAnnouncing = false;
const nameCard = card => {
  if (isBusy() || isAnnouncing) return; // the label is in use, see arrange() and announce()
  cardLabel.innerHTML = card ? nameOf(card) : restingLabel;
};
deck.addEventListener('mouseover', ev => nameCard(ev.target.closest('span:not(.missing)')));
deck.addEventListener('mouseleave', () => nameCard(null));

// The hand: a spade for each of the 13 hidden things that was found. It is kept between
// visits and shown in the footer, from 0/13 as a hint that there is something to find. The
// four is found on a project page, see project.js
const HAND_SIZE = 13;
const readHand = () => JSON.parse(localStorage.getItem('hand') ?? '[]');
const news = []; // found, but not announced yet
async function showHand() {
  const hand = await import('./hand.js');
  hand.showHand(readHand(), () => bringUp(fullSuit));
}
function find(rank) {
  const hand = readHand();
  if (hand.includes(rank)) return;
  localStorage.setItem('hand', JSON.stringify([...hand, rank]));
  news.push(rank);
  showHand();
}

/** Say what was found once the deck is at rest, and celebrate a full hand the first time. */
function announce() {
  if (isBusy()) return;
  const { length } = readHand();
  if (news.length) {
    isAnnouncing = true;
    cardLabel.innerHTML = `${news.shift()}<i class="spade"></i> found · ${length - news.length}/${HAND_SIZE}`;
    setTimeout(() => {
      isAnnouncing = false;
      nameCard(null);
      announce();
    }, 2500);
  } else if (length === HAND_SIZE && !localStorage.getItem('full-suit')) {
    localStorage.setItem('full-suit', 'yes');
    play(fullSuit);
  }
}
showHand();
addEventListener('pageshow', showHand); // it can have grown on a project page

// How often the same move was made in a row
let run = {};
function countRun(move, most) {
  run = { move, count: run.move === move ? run.count % most + 1 : 1 };
  return run.count;
}

// After a move the deck pauses to show its message, then settles. endPause does that at once
let endPause = null;
function settle(pause = 0) {
  const done = () => {
    clearTimeout(timer);
    endPause = null;
    cardLabel.innerHTML = restingLabel;
    deck.classList.remove('dealing');
    playIfSeen();
    announce();
  };
  const timer = setTimeout(done, pause);
  endPause = done;
}

/**
 * Put the cards in a new order. path(card) returns the points on screen that a card
 * passes through, as keyframes with x and y, where card is { from, to, was, now }: its
 * old and new place on screen and in the deck. say is shown during the move, and
 * finally for a moment after it. Times are in milliseconds.
 */
function arrange(order, path, { duration, stagger = 0, say = restingLabel, finally: after }) {
  const centre = dot => {
    const box = dot.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  };
  const old = new Map(dots.map((dot, was) => [dot, { was, from: centre(dot) }]));
  dots = order;
  deck.prepend(...dots);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    cardLabel.innerHTML = after || say;
    deck.classList.remove('dealing');
    setTimeout(announce, 1500);
    return;
  }
  cardLabel.innerHTML = say;
  deck.classList.add('dealing');
  Promise.all(dots.map((dot, now) => {
    const to = centre(dot);
    // The dots are already in their new places, so each move is relative to those
    const frames = path({ ...old.get(dot), to, now }).map(({ x, y, scale = 1, ...timing }) => (
      { transform: `translate(${x - to.x}px, ${y - to.y}px) scale(${scale})`, ...timing }));
    return dot.animate(frames, { duration, delay: stagger * now, fill: 'backwards' }).finished;
  })).then(() => {
    if (after) cardLabel.innerHTML = after;
    settle(after ? (due ? 600 : 1500) : 0);
  });
}

/** Each card first moves to loosen(card), then they are dealt back one by one. */
function deal(order, loosen, { gather, between, travel, ...options }) {
  const duration = gather + between * (dots.length - 1) + travel;
  arrange(order, card => {
    const loose = loosen(card);
    const dealt = gather + between * card.now;
    return [
      { ...card.from, easing: 'cubic-bezier(.2, .8, .3, 1)' },
      { ...loose, offset: gather / duration },
      { ...loose, offset: dealt / duration, easing: 'ease-in-out' },
      { ...card.to, offset: (dealt + travel) / duration },
      card.to,
    ];
  }, { duration, ...options });
}

/** Points along a curve, for t from 0 to 1. */
const trace = (curve, steps = 24) => Array.from({ length: steps + 1 }, (_, i) => curve(i / steps));

/** A value that eases between [t, value] stops. */
const ease = stops => t => {
  const next = Math.max(1, stops.findIndex(([at]) => at >= t));
  const [[t0, a], [t1, b]] = [stops[next - 1], stops[next]];
  return a + (b - a) * (1 - Math.cos(Math.PI * (t - t0) / (t1 - t0))) / 2;
};

/** The spring: the cards fly in from the left in one long arc, as if from hand to hand. */
function spring() {
  const table = deck.parentElement.getBoundingClientRect();
  const hand = { x: table.left - 12, y: table.top + table.height * .7 };
  arrange(dots, ({ to }) => {
    const bend = { x: table.left + table.width * .2 + Math.random() * 14, y: table.top + Math.random() * 14 };
    return trace(t => {
      const s = 1 - (1 - t) ** 1.6; // fast out of the hand, slower into the other
      const along = axis => (1 - s) ** 2 * hand[axis] + 2 * (1 - s) * s * bend[axis] + s ** 2 * to[axis];
      return { x: along('x'), y: along('y') };
    });
  }, { duration: 620, stagger: 15 });
}

/** The cards scatter over the whole panel, and come back in a random order. */
function shuffle() {
  find('A');
  const order = [...dots];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const table = deck.parentElement.getBoundingClientRect();
  const anywhere = () => ({ x: table.left + table.width * Math.random(), y: table.top + table.height * Math.random() });
  run = {};
  deal(order, anywhere, { gather: 500, between: 22, travel: 350 });
}

/** A perfect faro: cut the deck in half, and weave the halves together one by one. Eight restore the order. */
function faro() {
  const order = dots.map((_, i) => dots[i % 2 ? HALF + (i - 1) / 2 : i / 2]);
  const apart = ({ from, was }) => ({ x: from.x + (was < HALF ? -12 : 12), y: from.y });
  const count = countRun(faro, 8);
  find('6');
  if (count === 8) find('8');
  deal(order, apart, {
    gather: 250, between: 10, travel: 300, say: `Faro ${count}/8`,
    finally: order.every((dot, i) => dot === newDeck[i]) && 'New deck order',
  });
}

/**
 * A Charlier cut, done with one hand: the bottom half drops open like a jaw, hinged on
 * the right, then swings up in front of the top half and closes over it.
 */
function charlierCut() {
  const box = deck.getBoundingClientRect();
  const lower = {
    hinge: { x: box.right, y: box.top + box.height * .75 },
    turn: ease([[0, 0], [.36, -32], [.74, 8], [1, 0]]), // degrees; below zero, the left end hangs down
    shift: ease([[0, 0], [.3, 0], [.74, 1.1], [1, 1]]),  // 0 is the old place, 1 the new one
    scale: ease([[0, 1], [.3, 1.2], [.55, 1.7], [1, 1]]),
  };
  const upper = {
    hinge: { x: box.left + box.width / 2, y: box.top + box.height * .25 },
    turn: ease([[0, 0], [.36, 5], [.7, -3], [1, 0]]),
    shift: ease([[0, 0], [.4, -.1], [.8, 1], [1, 1]]),
    scale: ease([[0, 1], [.55, .8], [1, 1]]),
  };
  run = {};
  find('2');
  arrange([...dots.slice(HALF), ...dots.slice(0, HALF)], ({ from, to, was }) => {
    const { hinge, turn, shift, scale } = was < HALF ? upper : lower;
    const [x, y] = [from.x - hinge.x, from.y - hinge.y];
    return trace(t => {
      const angle = turn(t) * Math.PI / 180;
      return {
        x: hinge.x + x * Math.cos(angle) - y * Math.sin(angle),
        y: hinge.y + x * Math.sin(angle) + y * Math.cos(angle) + (to.y - from.y) * shift(t),
        scale: scale(t),
      };
    }, 40);
  }, { duration: 1100, say: '', finally: 'Charlier cut' });
}

/**
 * A riffle shuffle, seen from the side: the two packets drop their cards onto one pile,
 * bottom card first, which is squared up, bent into a bridge and let go. Unlike a faro
 * it isn't perfect, so cards from the same packet can fall together. It famously takes
 * seven to mix a deck well.
 */
function riffle() {
  const inTop = dots.map(() => Math.random() < .5); // which packet each place is filled from
  const cut = inTop.filter(Boolean).length;
  let [top, bottom] = [0, cut];
  const order = inTop.map(isTop => dots[isTop ? top++ : bottom++]);

  const box = deck.getBoundingClientRect();
  const middle = box.left + box.width / 2;
  const table = box.top + 112;
  const last = dots.length - 1;
  const duration = 2350;
  const at = ms => ms / duration;
  const count = countRun(riffle, 7);
  find('5');
  if (count === 7) find('7');
  arrange(order, ({ from, to, was, now }) => {
    const side = was < cut ? -1 : 1;
    const below = (was < cut ? cut - 1 : last) - was; // cards under it in its packet
    const drop = 430 + 13 * (last - now);
    // The packets curve away from each other towards the top. A big one is packed tighter
    const height = below / Math.max(25, (was < cut ? cut : dots.length - cut) - 1);
    const packet = { x: middle + side * (14 + height ** 2 * 31), y: table - 6 - height * 100 };
    const pile = { x: middle, y: table - (last - now) * 2.2 };
    const along = Math.PI * now / last;
    const bridge = { x: middle - Math.cos(along) * box.width * .42, y: box.top + 62 - Math.sin(along) * 62 };
    const fall = 1720 + 6 * now;
    return [
      { ...from, easing: 'ease-in-out' },
      { ...packet, offset: at(350) },
      { ...packet, offset: at(drop), easing: 'ease-in' },
      { ...pile, x: middle + side * 4.5, offset: at(drop + 130) },
      { ...pile, x: middle + side * 4.5, offset: at(1260), easing: 'ease-in-out' },
      { ...pile, offset: at(1370), easing: 'ease-in-out' },
      { ...bridge, offset: at(1680) },
      { ...bridge, offset: at(fall), easing: 'ease-in' },
      { ...to, offset: at(fall + 280) },
      to,
    ];
  }, { duration, say: '', finally: count < 7 ? `Riffle ${count}/7` : '7 riffles: well shuffled' });
}

// Click to shuffle, double-click for a faro. A click waits to see if another follows,
// for longer once there is a run of faros to lose
let pending = null;
deck.addEventListener('click', () => {
  if (isBusy() || due) return;
  if (pending) {
    clearTimeout(pending);
    pending = null;
    faro();
  } else {
    pending = setTimeout(() => {
      pending = null;
      if (!isBusy()) shuffle();
    }, run.move === faro ? 500 : 300);
  }
});

// Moves set off from elsewhere on the page wait until the deck is back in view
let due = null;
let inView = false;
function playIfSeen() {
  if (!due || !inView || isBusy()) return;
  const move = due;
  due = null;
  move();
}
function play(move) {
  due = move;
  if (endPause) endPause();
  else playIfSeen();
}
function bringUp(move) {
  scrollTo({ top: 0 });
  play(move);
}
new IntersectionObserver(([entry]) => {
  inView = entry.intersectionRatio > .99;
  if (!entry.isIntersecting && isPlaying()) endPause(); // snake ends once it is out of sight
  setTimeout(playIfSeen, 250); // let the scrolling settle
}, { threshold: [0, 1], rootMargin: '-64px 0px 0px' }).observe(deck);

// Changing between light and dark cuts the deck
let theme = document.documentElement.dataset.theme;
new MutationObserver(() => {
  if (document.documentElement.dataset.theme === theme) return;
  theme = document.documentElement.dataset.theme;
  play(charlierCut);
}).observe(document.documentElement, { attributeFilter: ['data-theme'] });

// The logo riffles it, after going back to the top. On the 404 page it leads home instead
document.querySelector('.nav-logo[href="#"]')?.addEventListener('click', ev => {
  if (ev.detail < 2) play(riffle); // once for a double-click
});

/** Show a card's face for a while. It stays up if the deck is moved, so it can be followed. */
let turned = null;
function turnOver(card) {
  find('9');
  turned?.card.classList.remove('turned');
  clearTimeout(turned?.timer);
  card.classList.add('turned');
  isAnnouncing = false;
  nameCard(card === missing && card.matches('.missing') ? null : card);
  turned = { card, timer: setTimeout(() => {
    card.classList.remove('turned');
    nameCard(null);
    announce();
  }, 5000) };
}

/** Start something from a file of its own, which is loaded the first time it is needed. */
async function load(file, start) {
  run = {};
  deck.classList.add('dealing');
  try {
    const module = await import(file);
    if (due || !inView) return settle(); // something else happened while it loaded
    start(module);
  } catch (error) {
    console.error(error);
    settle();
  }
}

const say = text => { cardLabel.textContent = text; };

const snake = key => load('./snake.js', game => {
  find('10');
  endPause = game.play(dots, key, say, result => {
    if (result) say(result);
    settle(result ? 2500 : 0);
  });
});

/** Make a move from tricks.js. rank is the card it earns. */
const trick = (name, rank, ...details) => load('./tricks.js', tricks => {
  if (rank) find(rank);
  tricks[name]({ deck, dots, newDeck, arrange, say, settle, setEnd: end => { endPause = end; } }, ...details);
});
const fullSuit = () => trick('fullSuit');

// Sweeping across the dots, with a finger or the mouse, turns them all over
let sweep = null;
deck.addEventListener('pointerdown', ev => { sweep = ev.clientX; });
addEventListener('pointercancel', () => { sweep = null; });
addEventListener('pointerup', ev => {
  const distance = sweep === null ? 0 : ev.clientX - sweep;
  sweep = null;
  if (Math.abs(distance) > deck.offsetWidth * .4) play(() => trick('ribbon', '3', Math.sign(distance)));
});

// Typing the name of a card, such as QH or 10s, turns it over. 52 and SORT are special.
// The left and right arrow keys start a game of snake: up and down are for scrolling
// until it has begun
let typed = '';
addEventListener('keydown', ev => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.key.length === 1) {
    typed = (typed + ev.key).toUpperCase().slice(-4);
    const word = ['52', 'SORT'].find(any => typed.endsWith(any));
    if (word) {
      typed = '';
      play(() => (word === 'SORT' ? trick('sort', 'J') : trick('pickup', 'K')));
      return;
    }
    const [, rank, suit] = typed.match(/(10|[2-9AJQK])([SDCH])$/) ?? [];
    if (!rank) return;
    typed = '';
    const card = newDeck.find(dot => dot.dataset.rank === rank && suitOf(dot)[0].toUpperCase() === suit);
    play(() => turnOver(card));
  } else if (['ArrowLeft', 'ArrowRight'].includes(ev.key) && !ev.shiftKey && !isPlaying()
      && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    if (deck.getBoundingClientRect().bottom < 64) return; // it is out of sight, behind the nav
    bringUp(() => snake(ev.key));
  }
});

// Left alone for 30 seconds, the dots build a house of cards. It falls down at the first
// sign of life. Browsers also report a mouse that didn't move, when the page changes under it
const IDLE = 30000;
let idle = null;
let pointer = '';
function wake(ev) {
  if (ev?.type === 'pointermove') {
    const now = `${ev.screenX},${ev.screenY}`;
    if (now === pointer) return;
    pointer = now;
  }
  if (deck.classList.contains('house')) endPause();
  clearTimeout(idle);
  idle = setTimeout(() => {
    if (inView && !isBusy() && !document.hidden) trick('house', 'Q');
    else wake();
  }, IDLE);
}

/** A card for anyone who opens the console, drawn by density like the art in Charcoal. */
function drawCard({ dataset: { rank } }, suit) {
  const points = getComputedStyle(document.documentElement).getPropertyValue(`--${suit}`)
    .match(/[\d.]+/g).map(n => n / 100);
  const isInside = (x, y) => {
    let inside = false;
    for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
      const [x1, y1, x2, y2] = [points[i], points[i + 1], points[j], points[j + 1]];
      if (y1 > y !== y2 > y && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1) inside = !inside;
    }
    return inside;
  };
  const [width, height, samples] = [20, 10, 4];
  const range = length => Array.from({ length }, (_, i) => i);
  const rows = range(height).map(row => range(width).map(column => {
    const hits = range(samples ** 2).filter(i => isInside(
      (column + (i % samples + .5) / samples) / width,
      (row + (Math.floor(i / samples) + .5) / samples) / height));
    // No % for the second darkest, since the console shows %% as a single %
    return ' .:-=+*#&@'[Math.round(hits.length / samples ** 2 * 9)];
  }).join(''));
  const line = '─'.repeat(width + 6);
  return [
    `┌${line}┐`,
    `│ ${rank.padEnd(width + 4)} │`,
    ...rows.map(row => `│   ${row}   │`),
    `│ ${rank.padStart(width + 4)} │`,
    `└${line}┘`,
  ].join('\n');
}

// The dashboard's preview is a frame that reloads on every edit, so it skips the opening
if (window === window.top) {
  spring();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    ['pointermove', 'pointerdown', 'keydown', 'wheel', 'scroll', 'visibilitychange']
      .forEach(type => document.addEventListener(type, wake, { capture: true, passive: true }));
    wake();
  }
  const card = newDeck[Math.floor(Math.random() * newDeck.length)];
  console.log(`${drawCard(card, suitOf(card))}

Is this your card?
If not, type its name on the page, such as QH or 10S, and it will turn over.
Then click the page and press the left or right arrow key.`);
}
