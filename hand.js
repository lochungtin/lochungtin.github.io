// The hand in the footer: a spade for each hidden thing that was found, see find() in
// main.js.

const CARDS = [ // rank, name, hint
  ['A', 'Shuffle', 'Click the 52 dots on the main page.'],
  ['2', 'Charlier cut', 'Change the light, then go back up.'],
  ['3', 'Ribbon spread', 'Sweep across the dots.'],
  ['4', 'The missing four', 'It fell out of the 404 page, into one of the projects.'],
  ['5', 'Riffle shuffle', 'Click the initials.'],
  ['6', 'Perfect faro', 'Click the dots twice.'],
  ['7', 'Seven riffles', 'How many does it take to mix a deck?'],
  ['8', 'Eight faros', 'Keep weaving until the deck is back in order.'],
  ['9', 'Name a card', 'Type the short name of any card.'],
  ['10', 'Snake', 'Left or right?'],
  ['J', 'Insertion sort', 'The deck is a mess. Type what it needs.'],
  ['Q', 'House of cards', 'Do nothing for a while.'],
  ['K', '52 pickup', 'Type the size of the deck.'],
];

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

const toggle = open => {
  panel.hidden = !open;
  count.setAttribute('aria-expanded', open);
};
count.addEventListener('click', () => toggle(panel.hidden));
addEventListener('keydown', ev => { if (ev.key === 'Escape') toggle(false); });
addEventListener('pointerdown', ev => { if (!hand.contains(ev.target)) toggle(false); });

/** Show the found ranks. again() plays the reward for a full hand once more. */
export function showHand(found, again) {
  const isFull = found.length === CARDS.length;
  count.innerHTML = `<i class="spade"></i>${found.length}/${CARDS.length}`;
  count.setAttribute('aria-label', `${found.length} of ${CARDS.length} hidden cards found`);
  row.replaceChildren(...CARDS.map(([rank, name, hint]) => {
    const isFound = found.includes(rank);
    const card = document.createElement('button');
    card.textContent = isFound ? rank : '';
    card.setAttribute('aria-label', isFound ? `${rank}: ${name}` : `${rank}: not found. ${hint}`);
    const tell = () => { note.textContent = isFound ? name : hint; };
    card.addEventListener('pointerenter', tell);
    card.addEventListener('focus', tell);
    card.addEventListener('click', tell);
    return card;
  }));
  note.textContent = isFull ? '' : 'Every dot has a hint.';
  if (isFull) {
    const button = document.createElement('button');
    button.textContent = 'A full suit. Show it again ↑';
    button.addEventListener('click', () => {
      toggle(false);
      again();
    });
    note.append(button);
  }
  if (!hand.isConnected) document.querySelector('.footer-dots').after(hand);
}
