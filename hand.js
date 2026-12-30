// The hand in the footer: a spade for each hidden thing that was found, see find() in
// main.js.

const CARDS = [ // rank, name, hint, and another one for touch screens where that doesn't fit
  ['A', 'Shuffle', 'Click the 52 dots on the main page.'],
  ['2', 'Charlier cut', 'Change the light, then go back up.'],
  ['3', 'Ribbon spread', 'Sweep across the dots.'],
  ['4', 'The missing four', 'It fell out of the 404 page, into one of the projects.'],
  ['5', 'Riffle shuffle', 'Click the initials.'],
  ['6', 'Perfect faro', 'Click the dots twice.'],
  ['7', 'Seven riffles', 'How many does it take to mix a deck?'],
  ['8', 'Eight faros', 'Keep weaving until the deck is back in order.'],
  ['9', 'Name a card', 'Type the short name of any card.', 'Tap the line under the dots, and type a card.'],
  ['10', 'Snake', 'Left or right?', 'Swipe below the dots. Left or right?'],
  ['J', 'Insertion sort', 'The deck is a mess. Type what it needs.'],
  ['Q', 'House of cards', 'Do nothing for a while.'],
  ['K', '52 pickup', 'Type the size of the deck.'],
];
const JOKERS = [ // these join in once all of the above are found
  ['joker1', 'Strip cut', 'Hold on to the deck.'],
  ['joker2', 'Casino shuffle', 'Shuffle like a casino dealer, in five moves.'],
];

const isTouch = matchMedia('(hover: none)').matches;

const hand = document.createElement('div');
hand.className = 'hand';
hand.innerHTML = `
  <button class="hand-count" aria-expanded="false"></button>
  <div class="hand-cards" hidden>
    <div class="hand-row"></div>
    <p class="hand-note" aria-live="polite"></p>
  </div>`;
const [count, panel] = hand.children;
const [row, note] = panel.children;

let rest = () => {}; // shows the note for when no card is pointed at
const toggle = open => {
  if (open) rest();
  panel.hidden = !open;
  count.setAttribute('aria-expanded', open);
};
count.addEventListener('click', () => toggle(panel.hidden));
row.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') rest(); });
addEventListener('keydown', ev => { if (ev.key === 'Escape') toggle(false); });
addEventListener('pointerdown', ev => { if (!hand.contains(ev.target)) toggle(false); });

/** Show the cards that were found. again() plays the reward for a full suit once more. */
export function showHand(found, again) {
  const isFull = found.length >= CARDS.length;
  const cards = isFull ? [...CARDS, ...JOKERS] : CARDS;
  count.innerHTML = `<i class="spade"></i>${found.length}/${cards.length}`;
  count.setAttribute('aria-label', `${found.length} of ${cards.length} hidden cards found`);
  row.style.setProperty('--cards', cards.length);
  row.replaceChildren(...cards.map(([rank, name, usual, touch = usual]) => {
    const hint = isTouch ? touch.replace('Click', 'Tap') : usual;
    const isFound = found.includes(rank);
    const [sign, spoken] = rank.startsWith('joker') ? ['★', 'Joker'] : [rank, rank];
    const card = document.createElement('button');
    card.textContent = isFound ? sign : '';
    card.setAttribute('aria-label', isFound ? `${spoken}: ${name}` : `${spoken}: not found. ${hint}`);
    const tell = () => { note.textContent = isFound ? name : hint; };
    card.addEventListener('pointerenter', tell);
    card.addEventListener('focus', tell);
    card.addEventListener('click', tell);
    return card;
  }));

  const replay = document.createElement('button');
  replay.textContent = `${found.length === cards.length ? 'The whole pack' : 'A full suit'}. Show it again ↑`;
  replay.addEventListener('click', () => {
    toggle(false);
    again();
  });
  rest = () => note.replaceChildren(isFull ? replay : 'Every dot has a hint.');
  rest();
  if (!hand.isConnected) document.querySelector('.footer-dots').after(hand);
}
