// Snake on the 52 dots. main.js loads this for an arrow key or a swipe. The snake plays
// by itself until it is steered, and again when it is left alone. The edges wrap around.

const COLUMNS = 13;
const ROWS = 4;
const CELLS = COLUMNS * ROWS;
const HEADINGS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const wrap = (n, size) => (n % size + size) % size;
const step = (cell, [dx, dy]) =>
  wrap(cell % COLUMNS + dx, COLUMNS) + wrap(Math.floor(cell / COLUMNS) + dy, ROWS) * COLUMNS;

// A loop through every dot: along the rows in turn, and back up the first column.
// A snake that keeps to it can't run into itself, so it always fills the board
const LOOP = [];
for (let row = 0; row < ROWS; row++) {
  const cells = Array.from({ length: COLUMNS - 1 }, (_, i) => row * COLUMNS + i + 1);
  LOOP.push(...(row % 2 ? cells.reverse() : cells));
}
for (let row = ROWS - 1; row >= 0; row--) LOOP.push(row * COLUMNS);

// The same loop moved over the edges and mirrored, for a snake that was steered off it.
// Each one lists the cell after every cell, and the place of every cell along the loop
const LOOPS = [];
for (const flipX of [1, -1]) {
  for (const flipY of [1, -1]) {
    for (let shift = 0; shift < CELLS; shift++) {
      const cells = LOOP.map(cell => step(shift, [cell % COLUMNS * flipX, Math.floor(cell / COLUMNS) * flipY]));
      const loop = { after: [], place: [] };
      cells.forEach((cell, i) => {
        loop.after[cell] = cells[(i + 1) % CELLS];
        loop.place[cell] = i;
      });
      LOOPS.push(loop);
    }
  }
}
const ahead = (loop, from, to) => (loop.place[to] - loop.place[from] + CELLS) % CELLS; // steps along it

/** The snake after one move, or null if it runs into itself. Its head comes first. */
export function move(snake, next, food) {
  const rest = next === food ? snake : snake.slice(0, -1);
  return rest.includes(next) ? null : [next, ...rest];
}

/** How far it is along the loop from the head to the tail, or 0 if the body isn't in loop order. */
function room(loop, snake) {
  let length = 0;
  for (let i = 1; i < snake.length; i++) length += ahead(loop, snake[i], snake[i - 1]);
  return Math.max(0, CELLS - length);
}

/** Whether the snake can follow the loop from here until its whole body is on it. */
function canJoin(loop, snake, food) {
  let cell = snake[0];
  let length = snake.length;
  for (let moves = 1; moves <= snake.length; moves++) {
    cell = loop.after[cell];
    if (cell === food) length++;
    const part = snake.indexOf(cell);
    if (part >= 0 && part + moves < length) return false; // that part won't have moved away yet
  }
  return true;
}

/** Returns a function that gives the next cell for a snake that plays by itself. */
export function autopilot() {
  let loop = LOOPS[0];
  const around = cell => Object.values(HEADINGS).map(heading => step(cell, heading));
  const join = (snake, food) => [loop, ...LOOPS].find(any => canJoin(any, snake, food));

  return (snake, food) => {
    const [head] = snake;
    const free = room(loop, snake);
    if (free) {
      // Cut corners towards the food, without passing it or the tail
      const most = Math.min(ahead(loop, head, food), free - 1);
      const jumps = around(head).filter(cell => ahead(loop, head, cell) <= most);
      return jumps.sort((a, b) => ahead(loop, head, b) - ahead(loop, head, a))[0] ?? loop.after[head];
    }
    // It was steered off the loop: join another, or find the shortest way to where it can
    const other = join(snake, food);
    if (other) {
      loop = other;
      return loop.after[head];
    }
    const queue = [{ snake }];
    for (let i = 0; i < queue.length && queue.length < 100; i++) {
      for (const cell of around(queue[i].snake[0])) {
        const next = move(queue[i].snake, cell, food);
        if (!next) continue;
        const first = queue[i].first ?? cell;
        if (join(next, food)) return first;
        queue.push({ snake: next, first });
      }
    }
    // Take one of the ways it survives longest, at random so that it can't go round in circles
    return queue[Math.floor(queue.length * (1 - Math.random() / 4))].first ?? loop.after[head];
  };
}

/** A snake of three on one of the middle rows, already on the loop. */
export const start = heading => (heading === 'ArrowLeft' ? [19, 20, 21] : [33, 32, 31]);

export function placeFood(snake) {
  const empty = LOOP.filter(cell => !snake.includes(cell));
  return empty[Math.floor(Math.random() * empty.length)]; // undefined once the board is full
}

/**
 * Play on the dots, which are listed row by row. key is the arrow key that started it,
 * and say(text) shows a message. Returns a function that ends the game, which also ends
 * by itself. onEnd(result) is called once either way, with a last message if there is one.
 */
export function play(dots, key, say, onEnd) {
  const board = dots[0].parentElement;
  const steerless = autopilot();
  let snake = start(key);
  let food = placeFood(snake);
  let turns = []; // that are yet to be followed
  let heading = HEADINGS[key];
  let steered = -Infinity; // when the player last made one
  let hungry = 0; // moves since it last ate

  const draw = () => {
    dots.forEach((dot, cell) => {
      dot.classList.toggle('snake', snake.includes(cell));
      dot.classList.toggle('snake-head', cell === snake[0]);
      dot.classList.toggle('food', cell === food);
    });
    say(`Snake ${snake.length}/${CELLS}`);
  };

  const follow = key => {
    steered = performance.now();
    if (turns.length < 3) turns.push(HEADINGS[key]);
  };

  const steer = ev => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key === 'Escape') end();
    if (!HEADINGS[ev.key]) return;
    ev.preventDefault(); // no scrolling
    follow(ev.key);
  };

  // On a touch screen it goes where the finger goes, and a tap ends the game
  const finger = { isUsed: false, last: null }; // last is where it made a turn, and which way
  const touch = {
    pointerdown(ev) {
      if (ev.pointerType !== 'mouse' && ev.isPrimary) finger.last = { x: ev.clientX, y: ev.clientY, way: null };
    },
    pointermove(ev) {
      if (ev.pointerType === 'mouse' || !ev.isPrimary) return;
      const { clientX: x, clientY: y } = ev;
      finger.last ??= { x, y, way: key }; // still the swipe that started the game
      const [right, down] = [x - finger.last.x, y - finger.last.y];
      if (Math.max(Math.abs(right), Math.abs(down)) < 20) return;
      const way = Math.abs(right) > Math.abs(down)
        ? (right < 0 ? 'ArrowLeft' : 'ArrowRight')
        : (down < 0 ? 'ArrowUp' : 'ArrowDown');
      if (way !== finger.last.way) follow(way);
      finger.isUsed = true;
      finger.last = { x, y, way };
    },
    pointerup() {
      if (finger.last && !finger.last.way) end();
      finger.last = null;
    },
    touchmove(ev) {
      if (ev.cancelable) ev.preventDefault(); // no scrolling
    },
  };

  const tick = () => {
    const byHand = performance.now() - steered < 2500;
    let next;
    if (byHand) {
      const turn = turns.shift();
      if (turn && step(snake[0], turn) !== snake[1]) heading = turn; // it can't turn back on itself
      next = step(snake[0], heading);
    }
    // Swipes are slower than keys, so with those it only crashes when there is no way out
    if (!byHand || (finger.isUsed && !move(snake, next, food))) {
      turns = [];
      next = steerless(snake, food);
      heading = Object.values(HEADINGS).find(way => step(snake[0], way) === next);
    }
    const moved = move(snake, next, food);
    hungry = next === food ? 0 : hungry + 1;
    if (!moved || hungry > CELLS * 3) return end(`Game over: ${snake.length}/${CELLS}`);
    snake = moved;
    if (!hungry) food = placeFood(snake);
    draw();
    if (snake.length === CELLS) return end(`${CELLS}/${CELLS}: the whole deck`);
    timer = setTimeout(tick, byHand ? 160 : 60);
  };

  const end = result => {
    clearTimeout(timer);
    removeEventListener('keydown', steer);
    Object.entries(touch).forEach(([type, listener]) => removeEventListener(type, listener));
    board.classList.remove('playing');
    dots.forEach(dot => dot.classList.remove('snake', 'snake-head', 'food'));
    onEnd(result);
  };

  let timer = setTimeout(tick, 400);
  addEventListener('keydown', steer);
  Object.entries(touch).forEach(([type, listener]) => addEventListener(type, listener, { passive: false }));
  board.classList.add('playing');
  draw();
  return end;
}

export { step, HEADINGS, CELLS, LOOPS }; // for testing
