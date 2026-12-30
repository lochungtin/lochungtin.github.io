// More things for the 52 dots to do. main.js loads this when one of them is asked for, and
// passes the table: the deck and what is needed to move it, see there.

const isStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const centre = ({ left, top, width, height }) => ({ x: left + width / 2, y: top + height / 2 });
const shift = ({ x, y }) => ({ transform: `translate(${x}px, ${y}px)` });

/** How far a dot is from its place in the grid. */
function offset(dot) {
  const { e: x, f: y } = new DOMMatrix(getComputedStyle(dot).transform);
  return { x, y };
}

/** Drop a dot from where it is now. It bounces off the floor and the walls, and stays there. */
function drop(dot, { left, right, floor }, speed) {
  const now = offset(dot);
  const box = dot.getBoundingClientRect();
  const walls = [now.x + left - box.left, now.x + right - box.right];
  const ground = now.y + floor - box.bottom;
  const step = 1 / 40; // seconds
  let { x, y } = now;
  let [vx, vy] = [(Math.random() - .5) * speed, -Math.random() * speed / 3];
  const points = [now];
  while (points.length < 120) {
    vy += 2600 * step;
    x += vx * step;
    y += vy * step;
    if (x < walls[0] || x > walls[1]) {
      x = Math.max(walls[0], Math.min(walls[1], x));
      vx = -vx;
    }
    if (y >= ground) {
      y = ground;
      vy *= -(.3 + Math.random() * .25);
      vx *= .7;
    }
    points.push({ x, y });
    if (y === ground && vy > -130) break;
  }
  dot.getAnimations().forEach(animation => animation.cancel());
  return dot.animate(points.map(shift), { duration: points.length * step * 1000, fill: 'forwards' });
}

/** Bring a dot back to its place in the grid. */
function goHome(dot, delay = 0) {
  const now = offset(dot);
  dot.getAnimations().forEach(animation => animation.cancel());
  return dot.animate([shift(now), { transform: 'none' }],
    { duration: 450, delay, easing: 'cubic-bezier(.3, 0, .2, 1)', fill: 'backwards' });
}

/** 52 pickup: all the cards fall on the floor. Touch them to pick them up, or wait. */
export function pickup({ deck, dots, say, settle, setEnd }) {
  if (isStill()) {
    say('52 pickup');
    return settle(1500);
  }
  const panel = deck.parentElement.getBoundingClientRect();
  const room = { left: panel.left + 14, right: panel.right - 14, floor: Math.min(panel.bottom, innerHeight) - 10 };
  const lying = new Set(dots);
  let timer;

  const pick = dot => {
    if (!lying.delete(dot)) return;
    const { finished } = goHome(dot);
    say(`${dots.length - lying.size}/${dots.length} picked up`);
    if (lying.size) return;
    clearTimeout(timer);
    deck.removeEventListener('pointerover', touch);
    deck.classList.remove('scattered');
    finished.then(() => settle(1200));
  };
  const pickAll = () => [...lying].forEach((dot, i) => setTimeout(pick, i * 25, dot));
  const touch = ev => {
    if (!lying.has(ev.target)) return;
    pick(ev.target);
    clearTimeout(timer);
    if (lying.size) timer = setTimeout(pickAll, 6000);
  };

  say('52 pickup');
  dots.forEach(dot => drop(dot, room, 1100));
  deck.classList.add('scattered');
  deck.addEventListener('pointerover', touch);
  timer = setTimeout(pickAll, 8000);
  setEnd(pickAll);
}

/**
 * A house of cards. Its three storeys take fifteen cards: a leaning card is made of three
 * dots and a flat one of five, which leaves one for the top. It falls down when the
 * visitor is back.
 */
export function house({ deck, dots, say, settle, setEnd }) {
  const box = deck.getBoundingClientRect();
  const width = Math.min(box.width, 138) / 3; // of two cards that lean on each other
  const gap = width * .28; // between storeys, with the flat cards halfway
  const floor = box.top + 3 * width + 2 * gap + 8;
  const middle = box.left + box.width / 2;
  const cards = [];
  for (let storey = 0; storey < 3; storey++) {
    const pairs = 3 - storey;
    const left = middle - pairs * width / 2;
    const base = floor - storey * (width + gap);
    for (let i = 0; i < pairs; i++) {
      for (const foot of [i, i + 1]) {
        cards.push([.06, .44, .82].map(t => (
          { x: left + (foot + (i + .5 - foot) * t) * width, y: base - t * width })));
      }
    }
    // The flat cards lie end to end
    const flat = pairs - 1;
    const [from, to] = [.28, pairs - .28];
    for (let i = 0; i < flat; i++) {
      cards.push([0, 1, 2, 3, 4].map(n => (
        { x: left + (from + (to - from) * (i * 5 + n) / (flat * 5 - 1)) * width, y: base - width - gap / 2 })));
    }
  }
  cards.push([{ x: middle, y: floor - 3 * width - 2 * gap - 2 }]);
  const places = cards.flatMap((card, i) => card.map(place => ({ ...place, delay: i * 380 })));

  say('');
  deck.classList.add('house');
  dots.forEach((dot, i) => {
    const { x, y } = centre(dot.getBoundingClientRect());
    dot.animate([{ transform: 'none' }, shift({ x: places[i].x - x, y: places[i].y - y })],
      { duration: 700, delay: places[i].delay, easing: 'ease-in-out', fill: 'forwards' });
  });

  setEnd(async () => {
    setEnd(null);
    deck.classList.remove('house');
    const room = { left: box.left - 40, right: Math.min(box.right + 40, innerWidth), floor: floor + 3 };
    await Promise.all(dots.map(dot => drop(dot, room, 420).finished));
    await Promise.all(dots.map((dot, i) => goHome(dot, i * 8).finished));
    say('House of cards');
    settle(1500);
  });
}

/** An insertion sort back to new deck order, the way people sort a hand. */
export function sort({ dots, newDeck, arrange, say, settle }) {
  if (dots.every((dot, i) => dot === newDeck[i])) {
    say('Already in order');
    return settle(1500);
  }
  const slots = dots.map(dot => centre(dot.getBoundingClientRect()));
  const worth = dots.map(dot => newDeck.indexOf(dot));
  const order = [...dots.keys()];
  const tracks = dots.map((_, card) => [card]); // the place of every card after each step
  for (let i = 1; i < order.length; i++) {
    const [card] = order.splice(i, 1);
    let place = i;
    while (place > 0 && worth[order[place - 1]] > worth[card]) place--;
    order.splice(place, 0, card);
    order.forEach((moved, at) => tracks[moved].push(at));
  }

  const steps = dots.length - 1;
  const columns = 13;
  arrange([...newDeck], ({ was }) => {
    const track = tracks[was];
    const frames = [{ ...slots[was], offset: 0 }];
    for (let step = 0; step < steps; step++) {
      const [a, b] = [track[step], track[step + 1]];
      if (a === b) continue;
      const [from, to] = [slots[a], slots[b]];
      const [start, half, end] = [0, .5, 1].map(part => (step + part) / steps);
      frames.push({ ...from, offset: start });
      if (b < a) { // the card that is put in its place
        frames.push({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, scale: 2.4, offset: half });
      } else if (Math.floor(a / columns) !== Math.floor(b / columns)) { // on to the next row
        frames.push({ ...from, scale: 0, offset: half }, { ...to, scale: 0, offset: half });
      }
      frames.push({ ...to, offset: end });
    }
    return [...frames, { ...slots[track[steps]], offset: 1 }];
  }, { duration: steps * 90, say: 'Insertion sort', finally: 'New deck order' });
}

/** A ribbon spread: the whole deck turns over in a wave, and back again. direction is 1 or -1. */
export function ribbon({ dots, say, settle }, direction) {
  say('Ribbon spread');
  dots.forEach((dot, i) => {
    const column = i % 13;
    const delay = isStill() ? 0 : (direction > 0 ? column : 12 - column) * 55 + Math.floor(i / 13) * 18;
    setTimeout(() => dot.classList.add('face'), delay);
    setTimeout(() => dot.classList.remove('face'), delay + 1100);
    if (isStill()) return;
    dot.animate([{ transform: 'none' }, { transform: 'translateY(-7px)' }, { transform: 'none' }],
      { duration: 420, delay, easing: 'ease-in-out' });
  });
  settle(2300);
}

/** The reward for finding all thirteen: the dots turn into spades, and form a big one. */
export function fullSuit({ deck, dots, arrange }) {
  const panel = deck.parentElement.getBoundingClientRect();
  const size = Math.min(230, panel.width * .5);
  const corner = { x: panel.left + (panel.width - size) / 2, y: deck.getBoundingClientRect().top };
  const numbers = getComputedStyle(document.documentElement).getPropertyValue('--spade').match(/[\d.]+/g);
  const outline = [];
  for (let i = 0; i < numbers.length; i += 2) outline.push({ x: numbers[i] / 100 * size, y: numbers[i + 1] / 100 * size });

  // Spread the dots evenly along the outline
  const sides = outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length];
    return { a, b, length: Math.hypot(b.x - a.x, b.y - a.y) };
  });
  const gap = sides.reduce((sum, { length }) => sum + length, 0) / dots.length;
  const places = dots.map((_, i) => {
    let left = i * gap;
    const { a, b, length } = sides.find(side => left <= side.length || (left -= side.length, false)) ?? sides[0];
    const t = left / length;
    return { x: corner.x + a.x + (b.x - a.x) * t, y: corner.y + a.y + (b.y - a.y) * t };
  });

  deck.classList.add('full-suit');
  setTimeout(() => deck.classList.remove('full-suit'), 3600);
  arrange([...dots], ({ from, to, now }) => [
    { ...from, easing: 'ease-in-out' },
    { ...places[now], offset: .22 },
    { ...places[now], offset: .8, easing: 'ease-in-out' },
    to,
  ], { duration: 4200, stagger: 10, say: '', finally: '13/13: a full suit' });
}
