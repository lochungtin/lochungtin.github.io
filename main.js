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

// The hand: a spade for each of the 13 hidden things that was found. It is kept between
// visits and shown in the footer, from 0/13 as a hint that there is something to find. The
// four is found on a project page, see project.js. Two jokers join in once the suit is
// complete: until then they can't be found, and nothing mentions them
const SUIT_SIZE = 13;
const PACK_SIZE = 15;
const readHand = () => JSON.parse(localStorage.getItem('hand') ?? '[]');

// The whole pack unlocks the card theme, see theme.js. In there every shuffle is a false
// one: it looks much like the real thing, but undoes itself, so the deck stays in order
const isRigged = () => document.documentElement.dataset.theme === 'cards';

// The label under the dots. On the 404 page it says which card is missing, until that
// has been found on a project page, see project.js
const cardLabel = deck.querySelector('.hero-card');
const missing = deck.querySelector('.missing');
let usualLabel = missing ? cardLabel.innerHTML : cardOfTheWeek(new Date());
if (missing && localStorage.getItem('found-card')) {
  missing.classList.remove('missing');
  usualLabel = `${nameOf(missing)} is back`;
}
/** What it says when nothing happens. It leads to the card theme first, and to what is odd about it. */
function restingLabel() {
  if (readHand().length < PACK_SIZE || localStorage.getItem('false-shuffle')) return usualLabel;
  return isRigged() ? 'Try shuffling again' : 'New theme unlocked ↓';
}
cardLabel.innerHTML = restingLabel();

// Name the card under the mouse
let isAnnouncing = false;
const nameCard = card => {
  // The label can be in use, see arrange(), announce() and the field to type in
  if (isBusy() || isAnnouncing || document.activeElement === field) return;
  cardLabel.innerHTML = card ? nameOf(card) : restingLabel();
};
deck.addEventListener('mouseover', ev => nameCard(ev.target.closest('span:not(.missing)')));
deck.addEventListener('mouseleave', () => nameCard(null));

// A touch screen has no keys until there is something to type in: this invisible field, which
// lies over the label there. The label shows what is typed. See moveFor() for what it can be
const field = document.createElement('input');
field.className = 'hero-type';
field.tabIndex = -1;
field.maxLength = 20;
Object.entries({ autocomplete: 'off', autocorrect: 'off', autocapitalize: 'characters', spellcheck: 'false' })
  .forEach(([name, value]) => field.setAttribute(name, value));
deck.append(field);
const showTyped = () => { cardLabel.textContent = field.value.trim().toUpperCase() || 'Type a card, like QH'; };
field.addEventListener('focus', showTyped);
field.addEventListener('blur', () => {
  field.value = '';
  nameCard(null);
});
field.addEventListener('keydown', ev => {
  ev.stopPropagation(); // these are not for the page
  if (ev.key === 'Enter') field.blur();
});
field.addEventListener('input', () => {
  showTyped();
  const move = moveFor(field.value.replace(/\s/g, '').toUpperCase());
  if (!move) return;
  field.blur();
  setTimeout(play, 400, move); // once the keyboard is out of the way
});

// Cards that were found, but not announced yet
const news = [];
async function showHand() {
  const hand = await import('./hand.js');
  hand.showHand(readHand(), () => bringUp(celebrate));
}
function find(rank) {
  const hand = readHand();
  const isJoker = rank.startsWith('joker');
  if (hand.includes(rank) || (isJoker && hand.length < SUIT_SIZE)) return;
  hand.push(rank);
  localStorage.setItem('hand', JSON.stringify(hand));
  news.push(isJoker
    ? `Joker found · ${hand.length}/${PACK_SIZE}`
    : `${rank}<i class="spade"></i> found · ${hand.length}/${SUIT_SIZE}`);
  showHand();
  dispatchEvent(new Event('hand')); // for theme.js
}

/** Say what was found once the deck is at rest, and celebrate a full suit or pack the first time. */
function announce() {
  if (isBusy()) return;
  const { length } = readHand();
  const complete = [PACK_SIZE, SUIT_SIZE, 0].find(size => length >= size);
  if (news.length) {
    isAnnouncing = true;
    cardLabel.innerHTML = news.shift();
    setTimeout(() => {
      isAnnouncing = false;
      nameCard(null);
      announce();
    }, 2500);
  } else if (complete > Number(localStorage.getItem('celebrated'))) {
    localStorage.setItem('celebrated', complete);
    if (length === SUIT_SIZE) news.push(`Two jokers left · ${SUIT_SIZE}/${PACK_SIZE}`); // for after it
    play(celebrate);
  }
}
showHand();
addEventListener('pageshow', showHand); // it can have grown on a project page

// The last few moves, and how often the last one was made in a row, starting over after most
const CASINO_SHUFFLE = ['riffle', 'riffle', 'strip', 'riffle', 'cut']; // earns a joker
const SHUFFLES = ['shuffle', 'faro', 'riffle', 'strip'];
let moves = [];
let run = {};
function logMove(name, most = 1) {
  moves = [...moves, name].slice(-CASINO_SHUFFLE.length);
  run = { name, count: run.name === name ? run.count % most + 1 : 1 };
  if (isRigged() && SHUFFLES.includes(name)) localStorage.setItem('false-shuffle', 'yes');
  return run.count;
}

// After a move the deck pauses to show its message, then settles. endPause does that at once
let endPause = null;
function settle(pause = 0) {
  turnUp();
  const done = () => {
    clearTimeout(timer);
    endPause = null;
    cardLabel.innerHTML = restingLabel();
    deck.classList.remove('dealing');
    playIfSeen();
    announce();
  };
  const timer = setTimeout(done, pause);
  endPause = done;
}

function reorder(order) {
  dots = order;
  deck.prepend(...dots);
}

/**
 * The end of a move that the cards spent face down. That only shows in the card theme, where
 * they are suits at rest. A deck that was shuffled before the theme was chosen is put in
 * order here, while the cards still all look the same.
 */
function turnUp() {
  if (!deck.classList.contains('face-down')) return;
  if (isRigged()) reorder(newDeck);
  deck.getBoundingClientRect(); // makes the browser notice, so that they turn from here
  deck.classList.remove('face-down');
}

/** The middle of a dot on screen. */
function centre(dot) {
  const box = dot.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * Put the cards in a new order. path(card) returns the points on screen that a card
 * passes through, as keyframes with x and y, where card is { from, to, was, now }: its
 * old and new place on screen and in the deck. say is shown during the move, and
 * finally for a moment after it. Times are in milliseconds.
 */
function arrange(order, path, { duration, stagger = 0, say = restingLabel(), finally: after }) {
  const old = new Map(dots.map((dot, was) => [dot, { was, from: centre(dot) }]));
  reorder(order);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    if (isRigged()) reorder(newDeck);
    const message = after || say;
    cardLabel.innerHTML = message;
    deck.classList.remove('dealing');
    isAnnouncing = message !== restingLabel(); // or the card that is now under the mouse would replace it
    setTimeout(() => {
      isAnnouncing = false;
      nameCard(null);
      announce();
    }, 1500);
    return;
  }
  cardLabel.innerHTML = say;
  deck.getBoundingClientRect(); // as in turnUp()
  deck.classList.add('dealing', 'face-down');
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

/** The false shuffle: the cards are washed around the table, but each goes full circle. */
function wash() {
  const table = deck.parentElement.getBoundingClientRect();
  const away = ease([[0, 0], [.3, 1], [.62, 1], [1, 0]]); // 0 is in the deck, 1 on the table
  arrange(dots, ({ from }) => {
    const start = Math.random() * 2 * Math.PI;
    const reach = .1 + .32 * Math.sqrt(Math.random());
    return trace(t => {
      const angle = start + 2.4 * Math.PI * t;
      const x = table.left + table.width * (.5 + reach * Math.cos(angle));
      const y = table.top + table.height * (.5 + reach * Math.sin(angle));
      return { x: from.x + (x - from.x) * away(t), y: from.y + (y - from.y) * away(t) };
    }, 48);
  }, { duration: 2100, stagger: 5, finally: 'New deck order' });
}

/** The cards scatter over the whole panel, and come back in a random order. */
function shuffle() {
  find('A');
  logMove('shuffle');
  if (isRigged()) return wash();
  const order = [...dots];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const table = deck.parentElement.getBoundingClientRect();
  const anywhere = () => ({ x: table.left + table.width * Math.random(), y: table.top + table.height * Math.random() });
  deal(order, anywhere, { gather: 500, between: 22, travel: 350 });
}

/** A false faro: the halves are woven together, and slide apart again. */
function unweave(message) {
  const slots = dots.map(centre);
  const duration = 2000;
  const at = ms => ms / duration;
  arrange(dots, ({ from, was }) => {
    const isTop = was < HALF;
    const place = isTop ? was * 2 : (was - HALF) * 2 + 1;
    const apart = { x: from.x + (isTop ? -12 : 12), y: from.y };
    const leave = 250 + 10 * place;
    return [
      { ...from, easing: 'cubic-bezier(.2, .8, .3, 1)' },
      { ...apart, offset: at(250) },
      { ...apart, offset: at(leave), easing: 'ease-in-out' },
      { ...slots[place], offset: at(leave + 300) },
      { ...slots[place], offset: at(1150), easing: 'ease-in-out' },
      { x: slots[place].x, y: slots[place].y + (isTop ? -12 : 46), offset: at(1500), easing: 'ease-in-out' },
      from,
    ];
  }, { duration, say: '', finally: message }); // no label meanwhile, as the bottom half passes over it
}

/** A perfect faro: cut the deck in half, and weave the halves together one by one. Eight restore the order. */
function faro() {
  const order = dots.map((_, i) => dots[i % 2 ? HALF + (i - 1) / 2 : i / 2]);
  const apart = ({ from, was }) => ({ x: from.x + (was < HALF ? -12 : 12), y: from.y });
  const count = logMove('faro', 8);
  find('6');
  if (count === 8) find('8');
  if (isRigged()) return unweave(count < 8 ? `Faro ${count}/8` : 'New deck order');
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
  logMove('cut');
  find('2');
  if (moves.join() === CASINO_SHUFFLE.join()) find('joker2');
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
  }, { duration: 1100, say: '', finally: !isRigged() && 'Charlier cut' });
}

/**
 * A riffle shuffle, seen from the side: the two packets drop their cards onto one pile,
 * bottom card first, which is squared up, bent into a bridge and let go. Unlike a faro
 * it isn't perfect, so cards from the same packet can fall together. It famously takes
 * seven to mix a deck well. The false one is a push-through: instead of being squared up,
 * the packets are pushed out of each other on the far side, and put back on top of each other.
 */
function riffle() {
  const inTop = dots.map(() => Math.random() < .5); // which packet each place is filled from
  const cut = inTop.filter(Boolean).length;
  let [top, bottom] = [0, cut];
  const pileUp = inTop.map(isTop => (isTop ? top++ : bottom++));
  const isFalse = isRigged();

  const box = deck.getBoundingClientRect();
  const middle = box.left + box.width / 2;
  const table = box.top + 112;
  const last = dots.length - 1;
  const duration = isFalse ? 2700 : 2350;
  const at = ms => ms / duration;
  const count = logMove('riffle', 7);
  find('5');
  if (count === 7) find('7');
  arrange(isFalse ? dots : pileUp.map(was => dots[was]), ({ from, to, was }) => {
    const now = pileUp.indexOf(was); // its place in the pile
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
    const riffled = [
      { ...from, easing: 'ease-in-out' },
      { ...packet, offset: at(350) },
      { ...packet, offset: at(drop), easing: 'ease-in' },
      { ...pile, x: middle + side * 4.5, offset: at(drop + 130) },
      { ...pile, x: middle + side * 4.5, offset: at(1260), easing: 'ease-in-out' },
    ];
    if (isFalse) {
      const through = middle - side * 34;
      return [
        ...riffled,
        { ...pile, x: through, offset: at(1620), easing: 'ease-in-out' },
        { x: through, y: table - below * 2.2, offset: at(1790), easing: 'ease-in-out' },
        { x: middle, y: table - (last - was) * 2.2, offset: at(2060), easing: 'ease-in-out' },
        { x: middle, y: table - (last - was) * 2.2, offset: at(2100 + 5 * was), easing: 'ease-in-out' },
        { ...to, offset: at(2100 + 5 * was + 320) },
        to,
      ];
    }
    return [
      ...riffled,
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
deck.addEventListener('click', ev => {
  if (isBusy() || due || wasHeld || ev.target === field) return;
  if (pending) {
    clearTimeout(pending);
    pending = null;
    faro();
  } else {
    pending = setTimeout(() => {
      pending = null;
      if (!isBusy()) shuffle();
    }, run.name === 'faro' ? 500 : 300);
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

// Changing between light and dark cuts the deck. The card theme is all about the deck, so
// that also goes back up to it
let theme = document.documentElement.dataset.theme;
new MutationObserver(() => {
  if (document.documentElement.dataset.theme === theme) return;
  theme = document.documentElement.dataset.theme;
  (isRigged() ? bringUp : play)(charlierCut);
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
  logMove('snake');
  find('10');
  endPause = game.play(dots, key, say, result => {
    if (result) say(result);
    settle(result ? 2500 : 0);
  });
});

/** Make a move from tricks.js. */
const trick = (name, ...details) => load('./tricks.js', tricks => {
  const setEnd = end => { endPause = end; };
  tricks[name]({ deck, dots, newDeck, arrange, reorder, say, settle, setEnd, isRigged: isRigged() }, ...details);
});
/** The same for a move that a visitor asks for. rank is the card it earns. */
const makeMove = (name, rank, ...details) => {
  logMove(name);
  find(rank);
  trick(name, ...details);
};
const celebrate = () => trick(readHand().length < PACK_SIZE ? 'fullSuit' : 'ace');

// Sweeping across the dots, with a finger or the mouse, turns them all over. Holding them
// starts a strip cut, which goes on until they are let go
let press = null; // where it began, and the timer that makes it a hold
let isHeld = false;
let wasHeld = false; // the click that follows isn't meant as one
function letGo() {
  clearTimeout(press?.timer);
  press = null;
  isHeld = false;
}
deck.addEventListener('pointerdown', ev => {
  if (ev.button || !ev.isPrimary || ev.target === field) return;
  import('./tricks.js'); // have it ready in time
  wasHeld = false;
  press = { x: ev.clientX, y: ev.clientY, timer: setTimeout(() => {
    press = null;
    if (!inView || isBusy()) return;
    isHeld = wasHeld = true;
    play(() => makeMove('strip', 'joker1', () => isHeld));
  }, 450) };
});
addEventListener('pointermove', ev => {
  if (press && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > 8) clearTimeout(press.timer);
});
addEventListener('pointerup', ev => {
  const distance = press ? ev.clientX - press.x : 0;
  letGo();
  if (Math.abs(distance) > deck.offsetWidth * .4) play(() => makeMove('ribbon', '3', Math.sign(distance)));
});
addEventListener('pointercancel', letGo);
addEventListener('blur', letGo);
deck.addEventListener('contextmenu', ev => { if (isHeld) ev.preventDefault(); }); // phones open it on a hold

/** The move that a text in capitals asks for with its last letters, if any. */
function moveFor(text) {
  if (text.endsWith('52')) return () => makeMove('pickup', 'K');
  if (text.endsWith('SORT')) return () => makeMove('sort', 'J');
  const [, rank, suit] = text.match(/(10|[2-9AJQK])([SDCH])$/) ?? [];
  const card = rank && newDeck.find(dot => dot.dataset.rank === rank && suitOf(dot)[0].toUpperCase() === suit);
  return card && (() => turnOver(card));
}

/** Start a game of snake. key is the arrow key for the way it goes at first. */
function startSnake(key) {
  if (isPlaying() || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (deck.getBoundingClientRect().bottom < 64) return; // it is out of sight, behind the nav
  bringUp(() => snake(key));
}

// Typing the name of a card, such as QH or 10s, turns it over. 52 and SORT are special.
// The left and right arrow keys start a game of snake: up and down are for scrolling
// until it has begun
let typed = '';
addEventListener('keydown', ev => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.key.length === 1) {
    typed = (typed + ev.key).toUpperCase().slice(-4);
    const move = moveFor(typed);
    if (!move) return;
    typed = '';
    play(move);
  } else if (['ArrowLeft', 'ArrowRight'].includes(ev.key) && !ev.shiftKey) {
    startSnake(ev.key);
  }
});

// On a touch screen that is a swipe to the left or right, on the panel around the dots
let swipe = null;
deck.parentElement.addEventListener('pointerdown', ev => {
  const isSwipe = ev.pointerType !== 'mouse' && ev.isPrimary && !deck.contains(ev.target);
  swipe = isSwipe ? { x: ev.clientX, y: ev.clientY } : null;
});
deck.parentElement.addEventListener('pointermove', ev => {
  if (!swipe) return;
  const [x, y] = [ev.clientX - swipe.x, ev.clientY - swipe.y];
  if (Math.abs(x) < 50 || Math.abs(x) < Math.abs(y) * 2) return;
  swipe = null;
  startSnake(x < 0 ? 'ArrowLeft' : 'ArrowRight');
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
    if (inView && !isBusy() && !document.hidden) {
      find('Q');
      trick('house');
    } else {
      wake();
    }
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
