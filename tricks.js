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

/**
 * A strip cut: small packets are pulled off the top of the deck and dropped on a new pile
 * below it, so the first one ends up at the bottom. It goes round for as long as isHeld()
 * says so. After that the rest is dropped on top, though there are always a few packets.
 * The false one drops them to the left and the right by turns, but each below its own place.
 */
export async function strip({ deck, dots, arrange, reorder, say, settle, setEnd, isRigged }, isHeld) {
  const cut = left => (left > 9 ? 5 + Math.floor(Math.random() * 5) : left);
  if (isStill()) {
    const packets = [];
    for (let top = 0; top < dots.length; top += packets[0].length) {
      packets.unshift(dots.slice(top, top + cut(dots.length - top)));
    }
    return arrange(packets.flat(), null, { finally: 'Strip cut' });
  }

  let isStopped = false;
  setEnd(() => { isStopped = true; });
  const goesOn = () => isHeld() && !isStopped;
  const wait = time => new Promise(done => { setTimeout(done, time); });
  const slots = dots.map(dot => centre(dot.getBoundingClientRect()));
  const gap = slots[1].x - slots[0].x;
  const table = slots.at(-1).y - slots[0].y + gap * 2; // how far below
  say('');
  deck.classList.add('face-down');
  let hand = dots;
  do {
    let pile = [];
    const falls = [];
    const aside = new Map();
    for (let packets = 1; hand.length; packets++) {
      const packet = hand.slice(0, goesOn() || packets < 4 ? cut(hand.length) : hand.length);
      const top = dots.length - hand.length;
      hand = hand.slice(packet.length);
      packet.forEach((dot, i) => {
        const [from, to] = [slots[top + i], slots[(isRigged ? top : hand.length) + i]];
        aside.set(dot, isRigged ? (packets % 2 ? -1.5 : 1.5) * gap : 0);
        const [x, y] = [to.x - from.x + aside.get(dot), to.y - from.y + table];
        falls.push(dot.animate([
          { transform: 'none', easing: 'ease-out' },
          { transform: `translate(${x * .4}px, ${y * .4 - 8}px) scale(1.5)`, easing: 'ease-in' },
          shift({ x, y }),
        ], { duration: 340, fill: 'forwards' }));
      });
      pile = isRigged ? [...pile, ...packet] : [...packet, ...pile];
      await wait(210);
    }
    await Promise.all(falls.map(fall => fall.finished));
    // Pick up the pile, which is the deck now
    falls.forEach(fall => fall.cancel());
    reorder(pile);
    hand = pile;
    await Promise.all(pile.map(dot => dot.animate([shift({ x: aside.get(dot), y: table }), { transform: 'none' }],
      { duration: 260, easing: 'ease-in-out' }).finished));
  } while (goesOn());
  say('Strip cut');
  settle(1500);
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

/** The spot right after the last letter of the name, as tall as that letter if there is room. */
function besideName(deck) {
  const name = document.querySelector('.hero-name').lastChild;
  const letter = document.createRange();
  letter.setStart(name, name.length - 1);
  letter.setEnd(name, name.length);
  const box = letter.getBoundingClientRect(); // of the whole line, so the font has to tell the rest
  const { fontWeight, fontSize, fontFamily } = getComputedStyle(name.parentElement);
  const pen = document.createElement('canvas').getContext('2d');
  pen.font = `${fontWeight} ${fontSize} ${fontFamily}`;
  const font = pen.measureText(letter.toString());
  const left = box.right + parseFloat(fontSize) * .14;
  const room = deck.parentElement.getBoundingClientRect().right - 16 - left;
  return {
    left,
    bottom: box.top + font.fontBoundingBoxAscent + font.actualBoundingBoxDescent,
    size: Math.min(font.actualBoundingBoxAscent + font.actualBoundingBoxDescent, room),
  };
}

/** The corners of the spade in style.css, with x and y from 0 to 1. */
function spade() {
  const numbers = getComputedStyle(document.documentElement).getPropertyValue('--spade').match(/[\d.]+/g);
  return Array.from({ length: numbers.length / 2 }, (_, i) => ({ x: numbers[i * 2] / 100, y: numbers[i * 2 + 1] / 100 }));
}

/** Spread count spots evenly along an outline. gap is the distance between them. */
function spread(outline, count) {
  const sides = outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length];
    return { a, b, length: Math.hypot(b.x - a.x, b.y - a.y) };
  });
  const gap = sides.reduce((sum, { length }) => sum + length, 0) / count;
  const spots = Array.from({ length: count }, (_, i) => {
    let along = i * gap;
    const { a, b, length } = sides.find(side => along <= side.length || (along -= side.length, false)) ?? sides[0];
    const t = along / length;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  });
  return { spots, gap };
}

/** The reward for finding all thirteen: the dots form a spade next to the name. */
export function fullSuit({ deck, dots, arrange }) {
  const { left, bottom, size } = besideName(deck);
  const { spots, gap } = spread(spade(), dots.length);
  // Small enough not to touch each other, and inside the height of the letters
  const width = gap * size * .8;
  const scale = width / dots[0].offsetWidth;
  const [minX, minY] = ['x', 'y'].map(axis => Math.min(...spots.map(spot => spot[axis])));
  const stretch = (size - width) / (Math.max(...spots.map(({ y }) => y)) - minY);
  const places = spots.map(({ x, y }) => ({
    x: left + width / 2 + (x - minX) * stretch,
    y: bottom - size + width / 2 + (y - minY) * stretch,
    scale,
  }));

  arrange([...dots], ({ from, to, now }) => [
    { ...from, easing: 'ease-in-out' },
    { ...places[now], offset: .22 },
    { ...places[now], offset: .8, easing: 'ease-in-out' },
    to,
  ], { duration: 4200, stagger: 10, say: '', finally: '13/13: a full suit' });
}

/**
 * The reward for the whole pack: the top of the page becomes the ace of spades, the card
 * that carries the name of its maker. The dots are the edge of the spade.
 */
export function ace({ deck, dots, arrange, settle, setEnd }) {
  const panel = deck.parentElement;
  const middle = { x: 125, y: 175 }; // on a card of 250 by 350
  const size = 118;
  const points = scale => spade()
    .map(({ x, y }) => `${middle.x + (x - .5) * size * scale},${middle.y + (y - .5) * size * scale}`).join(' ');
  const index = `
    <text x="24" y="42">A</text>
    <polygon points="${spade().map(({ x, y }) => `${15 + x * 18},${49 + y * 18}`).join(' ')}"/>`;
  const card = document.createElement('div');
  card.className = 'ace';
  card.innerHTML = `
    <svg viewBox="0 0 250 350" aria-hidden="true">
      <defs>
        <path id="ace-over" d="M 35 175 A 90 90 0 0 1 215 175"/>
        <path id="ace-under" d="M 23 175 A 102 102 0 0 0 227 175"/>
      </defs>
      <rect x="1" y="1" width="248" height="348" rx="13"/>
      <g class="ace-index">${index}</g>
      <g class="ace-index" transform="rotate(180 125 175)">${index}</g>
      <g class="ace-spade">
        <polygon points="${points(.84)}"/>
        <text x="125" y="186">${document.querySelector('.nav-logo').textContent}</text>
      </g>
      <g class="ace-ring">
        <text class="ace-name"><textPath href="#ace-over" startOffset="50%"></textPath></text>
        <text class="ace-pack"><textPath href="#ace-under" startOffset="50%">52 cards · 2 jokers</textPath></text>
      </g>
    </svg>`;
  card.querySelector('.ace-name textPath').textContent = document.querySelector('.footer-name').textContent.replace('.', '');
  panel.parentElement.append(card);
  if (isStill()) {
    const end = () => {
      clearTimeout(timer);
      card.remove();
      settle();
    };
    const timer = setTimeout(end, 6000);
    return setEnd(end);
  }

  const duration = 7000;
  const box = card.firstElementChild.getBoundingClientRect();
  const unit = box.width / 250;
  const { spots, gap } = spread(spade(), dots.length);
  const scale = gap * size * unit * .6 / dots[0].offsetWidth;
  const places = spots.map(({ x, y }) => ({
    x: box.left + (middle.x + (x - .5) * size) * unit,
    y: box.top + (middle.y + (y - .5) * size) * unit,
    scale,
  }));

  panel.classList.add('under-ace');
  card.animate([{ opacity: 0 }, { opacity: 1, offset: .07 }, { opacity: 1, offset: .9 }, { opacity: 0 }], { duration });
  const appear = (part, delay, from) => card.querySelector(part).animate([{ opacity: 0, ...from }, {}],
    { duration: 900, delay, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'backwards' });
  appear('.ace-spade', 1500, { transform: 'scale(.2)' });
  appear('.ace-ring', 1900, { transform: 'rotate(-50deg)' });
  setTimeout(() => {
    card.remove();
    panel.classList.remove('under-ace');
  }, duration);
  arrange([...dots], ({ from, to, now }) => [
    { ...from, easing: 'ease-in-out' },
    { ...places[now], offset: .2 },
    { ...places[now], offset: .88, easing: 'ease-in-out' },
    to,
  ], { duration: duration - 300, stagger: 5, say: '' });
}
