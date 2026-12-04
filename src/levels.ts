import type { EnemyDef, LevelDef, MoverDef } from './engine';

// Maps are written as the inside of the room, bottom-aligned: the last row sits on the floor.
// Short rows are padded with empty space. The helper adds the outer wall (open at the bottom
// if openBottom, so falling out is fatal). Mover and enemy coordinates are inner tile coords.
//   #  sticky stone    ~  glass (not sticky, bouncy)    ^ v < >  thorns (point that way)
//   S  start    G  gate (goal)    *  glint (collectible)    .  empty
interface Spec {
  name: string; hint?: string; w?: number; h?: number; openBottom?: boolean;
  rows: string[]; movers?: MoverDef[]; enemies?: EnemyDef[]; par: [number, number];
}
function lvl(o: Spec): LevelDef {
  const w = o.w ?? 30, h = o.h ?? 16;
  if (o.rows.length > h) throw new Error(`${o.name}: ${o.rows.length} rows > ${h}`);
  const inner = [...Array(h - o.rows.length).fill(''), ...o.rows].map(r => {
    if (r.length > w) throw new Error(`${o.name}: row too long: ${r}`);
    return r.padEnd(w, '.');
  });
  const wall = '#'.repeat(w + 2);
  const map = [wall, ...inner.map(r => `#${r}#`), ...(o.openBottom ? [] : [wall])];
  const shift = <T extends { x: number; y: number }>(a?: T[]) => a?.map(v => ({ ...v, x: v.x + 1, y: v.y + 1 }));
  return { name: o.name, hint: o.hint, map, movers: shift(o.movers), enemies: shift(o.enemies), parJumps: o.par[0], parTime: o.par[1] };
}
const rep = (s: string, n: number) => Array(n).fill(s);

// For the big late levels: draw the map from rectangles instead of typing every row.
function draw(w: number, h: number, f: (rect: (x: number, y: number, rw: number, rh: number, ch: string) => void) => void): string[] {
  const g = Array.from({ length: h }, () => Array(w).fill('.'));
  f((x, y, rw, rh, ch) => {
    for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) if (i >= 0 && j >= 0 && i < w && j < h) g[j][i] = ch;
  });
  return g.map(r => r.join(''));
}

export const WORLDS = [
  { name: 'The Ember Spire', start: 0, count: 20 },
  { name: 'The Rift', start: 20, count: 10 },
];

export const LEVELS: LevelDef[] = [
  // 1 ─ drag to aim, release to launch
  lvl({
    name: 'First Fling', hint: 'Drag back and let go to launch. Kibo sticks to stone.',
    par: [4, 16],
    rows: [
      '...........................*',
      '..........*',
      '',
      '.....................*....G',
      '.................#############',
      ...rep('.................#############', 4),
      '.S...............#############',
    ],
  }),
  // 2 ─ walls are sticky too
  lvl({
    name: 'Wall Hop', hint: 'Walls are sticky. Bounce up the shaft one cling at a time.',
    par: [3, 12],
    rows: [
      '',
      '.............G',
      '',
      '..........*',
      ...rep('###########.....##############', 2),
      '###########..*..##############',
      ...rep('###########.....##############', 3),
      '###########*....##############',
      ...rep('###########.....##############', 4),
      '###########..S..##############',
    ],
  }),
  // 3 ─ ceilings
  lvl({
    name: 'Upside Down', hint: 'Ceilings are sticky as well. Hang on and fling down.',
    par: [3, 12],
    rows: [
      '......####################',
      '......####################',
      '..........*',
      '...............*',
      '',
      '..............##',
      ...rep('..............##', 3),
      '..............##..........*',
      '..............##........G',
      '..............##',
      '.S............##',
    ],
  }),
  // 4 ─ pits
  lvl({
    name: 'Mind the Gap', hint: 'Fall into a pit and it is back to the start.', openBottom: true,
    par: [3, 13],
    rows: [
      '.............*',
      '',
      '......*',
      '...................*',
      '',
      '..........####',
      '..........####..............G',
      '..S.......####......###',
      '#####.....####......###....###',
      '#####.....####......###....###',
    ],
  }),
  // 5 ─ thorns
  lvl({
    name: 'Thorn Garden', hint: 'Thorns are sharp. Cling to the pillars instead.',
    par: [4, 15],
    rows: [
      ...rep('.........#.........#', 7),
      '',
      '.........*.........*',
      '..............#',
      '..............*',
      '',
      '',
      '',
      '...........................G',
      '.S...^^^^^^^^^^^^^^^^^^^^.....',
    ],
  }),
  // 6 ─ thorny walls
  lvl({
    name: 'Needle Shaft', hint: 'Only the bare stone is safe to cling to.', h: 24,
    par: [5, 18],
    rows: [
      '',
      '...............G',
      '',
      '.........*',
      ...[...Array(20)].map((_, i) => {
        const r = i + 4;
        const left = (r >= 6 && r <= 9) || (r >= 15 && r <= 18) ? '>' : '.';
        const right = (r >= 10 && r <= 13) || (r >= 19 && r <= 21) ? '<' : '.';
        const mid = r === 12 ? '..*.......' : r === 7 ? '.......*..' : r === 23 ? '.....S....' : '..........';
        return `#########${left}${mid}${right}#########`;
      }),
    ],
  }),
  // 7 ─ glass
  lvl({
    name: 'Glass Floor', hint: 'Glass is slippery: Kibo bounces off it and slides along glass floors. You can launch again while sliding.',
    par: [4, 21],
    rows: [
      '',
      '',
      '',
      '',
      '..............*',
      '...........................G',
      '........................######',
      '',
      '..............~',
      '.S............~',
      '#####.........~',
      '..............~',
      '........*.....~',
      '..............~',
      '..............~.......*',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
  }),
  // 8 ─ bank shots
  lvl({
    name: 'Bank Shot', hint: 'Use the glass to ricochet into the pocket.',
    par: [3, 14],
    rows: [
      '..............~~~~~~~~~~~~~~~~',
      '.............................~',
      '.............................~',
      '.............................~',
      '..........*..................~',
      '.............................~',
      '.............................~',
      '.............................~',
      '....................~~~~..~~~~',
      '....................#........#',
      '....................#........#',
      '....................#.....*..#',
      '.....*..............#........#',
      '....................#........#',
      '....................#......G.#',
      '.S..................##########',
    ],
  }),
  // 9 ─ sliding on glass
  lvl({
    name: 'Ice Rink', hint: 'Glass floors slide. A gentle launch goes a long way.',
    par: [3, 16],
    rows: [
      '............#',
      '............#',
      '............#',
      '............#',
      '............#',
      '............*',
      '...........................G',
      '.........................#####',
      '',
      '',
      '........................*',
      '',
      '..........*',
      '',
      '.S',
      '####~~~~~~~~~~~~~~~~~~^^^^^###',
    ],
  }),
  // 10 ─ moving platforms
  lvl({
    name: 'First Ride', hint: 'Moving stone carries Kibo along. Time your leap.', openBottom: true,
    par: [3, 13],
    movers: [{ x: 7, y: 11, w: 3, h: 1, dx: 13, dy: 0, period: 6 }],
    rows: [
      '',
      '',
      '',
      '',
      '',
      '',
      '......................*',
      '',
      '',
      '.............*',
      '',
      '',
      '...................*',
      '..S........................G',
      '######..................######',
      '######..................######',
    ],
  }),
  // 11 ─ lifts
  lvl({
    name: 'Lift Shaft', hint: 'Ride the lifts up. Do not touch the thorns.', h: 24,
    par: [7, 29],
    movers: [
      { x: 6, y: 14, w: 3, h: 1, dx: 0, dy: 6, period: 4 },
      { x: 13, y: 8, w: 3, h: 1, dx: 0, dy: 7, period: 5, phase: 0.5 },
      { x: 20, y: 3, w: 3, h: 1, dx: 0, dy: 7, period: 4.5 },
    ],
    rows: [
      '',
      '...........................G',
      '.........................#####',
      '',
      '',
      '.................*',
      '',
      '',
      '',
      '',
      '.........*',
      '',
      '........................*',
      '', '', '', '', '', '', '', '', '',
      '.S',
      '####^^^^^^^^^^^^^^^^^^^^^^^^^^',
    ],
  }),
  // 12 ─ ferries over thorns
  lvl({
    name: 'Thorn Ferry', hint: 'Thorns above and below. Hop between the ferries.',
    par: [3, 14],
    movers: [
      { x: 5, y: 8, w: 3, h: 1, dx: 7, dy: 0, period: 4 },
      { x: 17, y: 6, w: 3, h: 1, dx: 6, dy: 0, period: 4, phase: 0.5 },
    ],
    rows: [
      '.....vvvvvvvvvvvvvvvvvvvv',
      '',
      '',
      '',
      '..........*.........*',
      '',
      '',
      '',
      '',
      '',
      '',
      '.S............##',
      '####..........##.........G',
      '####..........*#.......######',
      '####..........##.......######',
      '####^^^^^^^^^^##^^^^^^^######',
    ],
  }),
  // 13 ─ glass lift
  lvl({
    name: 'Glass Elevator', hint: 'Glass lifts will not hold you. Land on top and ride.', h: 20,
    par: [5, 26],
    movers: [{ x: 12, y: 10, w: 4, h: 1, dx: 0, dy: 7, period: 5, slick: true }],
    rows: [
      '...~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '',
      '',
      '...........................G',
      '........................######',
      '......................~',
      '.............*........~',
      '......................~',
      '........~.............~',
      '........~.............~',
      '........~.............~',
      '........~.............~',
      '........~..........*..~',
      '........~.............~',
      '........~.............~',
      '........~.............~',
      '......*.~',
      '........~',
      '........~',
      '.S..^^^^^^^^^^^^^^^^^^^^^.....',
    ],
  }),
  // 14 ─ shades
  lvl({
    name: 'Shades', hint: 'Shades are bad news. Leap over them, never into them.',
    par: [3, 13],
    enemies: [
      { x: 7.5, y: 13.5, dx: 14, period: 5 },
      { x: 18.5, y: 8.5, dy: 4, period: 3 },
    ],
    rows: [
      ...rep('.....####################', 7),
      '........................*',
      '',
      '..............*',
      '',
      '',
      '',
      '..............*.............G',
      '.S',
    ],
  }),
  // 15 ─ sentries over pits
  lvl({
    name: 'Sentry Gaps', hint: 'Wait for each shade to drift away, then go.', openBottom: true,
    par: [3, 13],
    enemies: [
      { x: 10, y: 4, dy: 9, period: 3.5 },
      { x: 17, y: 4, dy: 9, period: 3.5, phase: 0.33 },
      { x: 24, y: 4, dy: 9, period: 3.5, phase: 0.66 },
    ],
    rows: [
      '',
      '',
      '',
      '..........*',
      '',
      '',
      '',
      '.................*',
      '......##.....##.....##',
      '......##.....##.....##',
      '......##.....##.....##......G',
      '......##.....##.....##',
      '......##.....##.....##..*',
      '.S....##.....##.....##.....###',
      '###...##.....##.....##.....###',
      '###...##.....##.....##.....###',
    ],
  }),
  // 16 ─ orbiters
  lvl({
    name: 'Orbit', hint: 'Shades circle the gate. Slip in between them.',
    par: [3, 13],
    enemies: [
      { x: 15.5, y: 6.5, orbit: 3, period: 4.5 },
      { x: 15.5, y: 6.5, orbit: 3, period: 4.5, phase: 0.5 },
      { x: 5.5, y: 6.5, orbit: 2, period: 3, phase: 0.25 },
    ],
    rows: [
      '',
      '',
      '',
      '',
      '',
      '',
      '...............G',
      '',
      '',
      '.....*',
      '',
      '.............#####.......*',
      '.....................#####',
      '..........*',
      '.S',
      '####^^^^^^^^^^^^^^^^^^^^^^^^^^',
    ],
  }),
  // 17 ─ everything so far, stacked into a tower
  lvl({
    name: 'Clockwork Tower', hint: 'The left wall is safe between the thorns. Ferries cross the shaft.', h: 30,
    par: [8, 32],
    movers: [
      { x: 5, y: 24, w: 3, h: 1, dx: 15, dy: 0, period: 5 },
      { x: 18, y: 15, w: 3, h: 1, dx: -12, dy: 0, period: 4.5 },
      { x: 6, y: 7, w: 3, h: 1, dx: 14, dy: 0, period: 4, phase: 0.5 },
    ],
    enemies: [{ x: 7, y: 3.5, dx: 15, period: 5 }],
    rows: draw(30, 30, r => {
      r(0, 3, 4, 27, '#'); r(26, 3, 1, 27, '~'); r(27, 3, 3, 27, '#');
      r(4, 8, 1, 4, '>'); r(4, 19, 1, 4, '>');
      r(8, 29, 18, 1, '^');
      r(5, 28, 1, 1, 'S'); r(15, 1, 1, 1, 'G');
      r(15, 20, 1, 1, '*'); r(20, 11, 1, 1, '*'); r(5, 1, 1, 1, '*');
    }),
  }),
  // 18 ─ glass maze with shades
  lvl({
    name: 'Glass Garden', hint: 'Most of this garden is glass. Find the stone and plan your bounces.',
    par: [6, 25],
    enemies: [
      { x: 14, y: 8, orbit: 2.5, period: 4 },
      { x: 18, y: 4, dx: 6, period: 3.5 },
      { x: 8, y: 7, dy: 5, period: 3, phase: 0.5 },
    ],
    rows: draw(30, 16, r => {
      r(25, 2, 5, 1, '#'); r(27, 1, 1, 1, 'G');
      r(5, 3, 5, 1, '~'); r(17, 3, 4, 1, '~');
      r(0, 6, 4, 1, '~'); r(10, 6, 4, 1, '#'); r(20, 6, 4, 1, '~');
      r(10, 9, 8, 1, '~');
      r(5, 10, 1, 2, '#'); r(20, 11, 4, 1, '#');
      r(11, 13, 4, 1, '~');
      r(4, 15, 26, 1, '~'); r(1, 15, 1, 1, 'S');
      r(2, 5, 1, 1, '*'); r(14, 5, 1, 1, '*'); r(25, 9, 1, 1, '*');
    }),
  }),
  // 19 ─ the long gauntlet
  lvl({
    name: 'Gauntlet', hint: 'A long run over the pits. Take it one cling at a time.', w: 46, openBottom: true,
    par: [7, 29],
    movers: [
      { x: 12, y: 9, w: 3, h: 1, dx: 6, dy: 0, period: 4 },
      { x: 38, y: 5, w: 3, h: 1, dx: 0, dy: 7, period: 4.5 },
    ],
    enemies: [
      { x: 28, y: 3, dy: 9, period: 3.5 },
      { x: 23.5, y: 7, orbit: 2, period: 3, phase: 0.5 },
    ],
    rows: draw(46, 16, r => {
      r(0, 13, 4, 3, '#'); r(1, 12, 1, 1, 'S');
      r(9, 6, 2, 10, '#'); r(9, 5, 2, 1, '^');
      r(22, 12, 4, 4, '#'); r(22, 11, 4, 1, '^');
      r(31, 0, 1, 9, '~');
      r(33, 11, 4, 5, '#');
      r(42, 12, 4, 4, '#'); r(44, 11, 1, 1, 'G');
      r(16, 0, 6, 1, 'v');
      r(10, 3, 1, 1, '*'); r(23, 4, 1, 1, '*'); r(39, 2, 1, 1, '*');
    }),
  }),
  // 20 ─ the crown of the spire
  lvl({
    name: 'Crown of the Spire', hint: 'The last climb. Everything you have learned, all at once.', h: 40,
    par: [13, 47],
    movers: [
      { x: 12, y: 33, w: 3, h: 1, dx: 9, dy: 0, period: 4.5 },
    ],
    enemies: [
      { x: 17, y: 25.5, orbit: 2, period: 4 },
      { x: 9, y: 14.5, dx: 11, period: 4.5 },
      { x: 15.5, y: 4.5, orbit: 5, period: 7 },
      { x: 15.5, y: 4.5, orbit: 5, period: 7, phase: 0.5 },
    ],
    rows: draw(30, 40, r => {
      // the base: thorn floor, a glass pillar and a ferry to the ledge
      r(6, 39, 24, 1, '^'); r(2, 38, 1, 1, 'S');
      r(10, 30, 1, 9, '~');
      r(25, 31, 5, 3, '#');
      // the middle: a stone post beside thorny wall, glass shelf on the left
      r(22, 23, 1, 5, '#'); r(29, 25, 1, 3, '<');
      r(0, 22, 13, 1, '~'); r(8, 26, 1, 1, '#');
      // the upper hall: thorn-topped slab, the stone chimney on the right
      r(8, 18, 13, 1, '#'); r(8, 17, 13, 1, '^');
      r(24, 12, 1, 9, '#');
      // the crown, ringed by shades
      r(11, 1, 1, 6, '#'); r(19, 1, 1, 6, '#'); r(11, 7, 9, 1, '#');
      r(15, 4, 1, 1, 'G');
      r(19, 30, 1, 1, '*'); r(27, 20, 1, 1, '*'); r(15, 0, 1, 1, '*');
    }),
  }),
  // ───────────── World 2: The Rift ─ warp rings (1↔2, 3↔4) ─────────────
  // 21 ─ meet the warp ring
  lvl({
    name: 'First Warp', hint: 'Fly into a warp ring and you pop out of its twin, just as fast.',
    par: [3, 12],
    rows: draw(30, 16, r => {
      r(15, 0, 1, 16, '#');
      r(2, 15, 1, 1, 'S'); r(8, 9, 1, 1, '1'); r(22, 9, 1, 1, '2'); r(27, 14, 1, 1, 'G');
      r(4, 11, 1, 1, '*'); r(22, 5, 1, 1, '*'); r(20, 14, 1, 1, '*');
    }),
  }),
  // 22 ─ rings lift you up
  lvl({
    name: 'Up and Over', hint: 'No way up? Then go through.',
    par: [4, 15],
    rows: draw(30, 16, r => {
      r(0, 6, 30, 1, '#');
      r(1, 15, 1, 1, 'S'); r(20, 11, 1, 1, '1'); r(4, 3, 1, 1, '2'); r(25, 4, 1, 1, 'G');
      r(10, 10, 1, 1, '*'); r(12, 1, 1, 1, '*'); r(16, 4, 1, 1, '*');
    }),
  }),
  // 23 ─ momentum carries through
  lvl({
    name: 'Keep Your Speed', hint: 'Dive in fast and you come out fast. Use it to clear the thorns.',
    par: [4, 15],
    rows: draw(30, 16, r => {
      r(4, 15, 22, 1, '^'); r(4, 0, 22, 1, 'v');
      r(1, 15, 1, 1, 'S'); r(7, 12, 1, 1, '1'); r(3, 3, 1, 1, '2'); r(28, 14, 1, 1, 'G');
      r(14, 6, 1, 1, '*'); r(22, 9, 1, 1, '*'); r(1, 8, 1, 1, '*');
    }),
  }),
  // 24 ─ two pairs
  lvl({
    name: 'Two Pairs', hint: 'Teal rings go together, and so do violet ones.',
    par: [3, 13],
    rows: draw(30, 16, r => {
      r(10, 0, 1, 16, '#'); r(20, 0, 1, 16, '#');
      r(2, 15, 1, 1, 'S'); r(6, 8, 1, 1, '1'); r(13, 12, 1, 1, '2'); r(17, 6, 1, 1, '3'); r(24, 10, 1, 1, '4'); r(27, 14, 1, 1, 'G');
      r(3, 4, 1, 1, '*'); r(15, 3, 1, 1, '*'); r(25, 4, 1, 1, '*');
    }),
  }),
  // 25 ─ glass and rings
  lvl({
    name: 'Glass Rift', hint: 'Bank off the glass to line up with the ring.',
    par: [3, 12],
    rows: draw(30, 16, r => {
      r(0, 15, 4, 1, '#'); r(4, 15, 26, 1, '~'); r(0, 0, 30, 1, '~'); r(14, 4, 1, 11, '~');
      r(20, 7, 10, 1, '#'); r(20, 7, 1, 9, '#');
      r(1, 14, 1, 1, 'S'); r(9, 3, 1, 1, '1'); r(24, 10, 1, 1, '2'); r(26, 13, 1, 1, 'G');
      r(6, 12, 1, 1, '*'); r(17, 3, 1, 1, '*'); r(28, 12, 1, 1, '*');
    }),
  }),
  // 26 ─ ride to the ring
  lvl({
    name: 'Ring Ferry', hint: 'Ride the ferry, then leap for the ring.', openBottom: true,
    par: [3, 12],
    movers: [{ x: 6, y: 11, w: 3, h: 1, dx: 8, dy: 0, period: 5 }],
    rows: draw(30, 16, r => {
      r(0, 13, 4, 3, '#'); r(25, 13, 5, 3, '#');
      r(1, 12, 1, 1, 'S'); r(17, 5, 1, 1, '1'); r(27, 6, 1, 1, '2'); r(27, 12, 1, 1, 'G');
      r(10, 8, 1, 1, '*'); r(17, 9, 1, 1, '*'); r(23, 3, 1, 1, '*');
    }),
  }),
  // 27 ─ a shade guards the exit
  lvl({
    name: 'Shade Warp', hint: 'A shade drifts past the exit ring. Wait for it to pass.',
    par: [2, 10],
    enemies: [{ x: 22, y: 1, dy: 10, period: 3 }],
    rows: draw(30, 16, r => {
      r(15, 0, 1, 16, '#'); r(16, 15, 10, 1, '^');
      r(2, 15, 1, 1, 'S'); r(6, 10, 1, 1, '1'); r(19, 4, 1, 1, '2'); r(27, 14, 1, 1, 'G');
      r(4, 6, 1, 1, '*'); r(24, 8, 1, 1, '*'); r(18, 1, 1, 1, '*');
    }),
  }),
  // 28 ─ ring loops
  lvl({
    name: 'Loop de Loop', hint: 'Out of one ring and straight into the next.',
    par: [2, 10],
    rows: draw(30, 16, r => {
      r(10, 0, 1, 16, '#'); r(20, 0, 1, 16, '#'); r(11, 15, 9, 1, '^');
      r(2, 15, 1, 1, 'S'); r(5, 12, 1, 1, '1'); r(15, 2, 1, 1, '2'); r(15, 8, 1, 1, '3'); r(25, 3, 1, 1, '4'); r(25, 14, 1, 1, 'G');
      r(3, 4, 1, 1, '*'); r(17, 12, 1, 1, '*'); r(27, 8, 1, 1, '*');
    }),
  }),
  // 29 ─ thorny corridors
  lvl({
    name: 'Thorn Maze', hint: 'Three floors, two ring pairs, lots of thorns.',
    par: [4, 16],
    rows: draw(30, 16, r => {
      r(4, 10, 26, 1, '#'); r(4, 9, 11, 1, '^');
      r(0, 5, 24, 1, '#'); r(0, 6, 11, 1, 'v');
      r(1, 15, 1, 1, 'S'); r(27, 13, 1, 1, '1'); r(27, 7, 1, 1, '2'); r(2, 8, 1, 1, '3'); r(27, 2, 1, 1, '4'); r(2, 2, 1, 1, 'G');
      r(14, 13, 1, 1, '*'); r(18, 7, 1, 1, '*'); r(14, 2, 1, 1, '*');
    }),
  }),
  // 30 ─ the heart of the rift
  lvl({
    name: 'Rift Heart', hint: 'The last rift. Rings, glass, thorns and a shade, all together.', h: 24,
    par: [4, 18],
    enemies: [{ x: 22, y: 6, orbit: 2.5, period: 4 }],
    rows: draw(30, 24, r => {
      r(5, 23, 25, 1, '^'); r(9, 16, 1, 7, '~');
      r(17, 12, 6, 1, '#'); r(23, 4, 7, 1, '~'); r(8, 0, 10, 1, 'v');
      r(2, 23, 1, 1, 'S'); r(6, 18, 1, 1, '1'); r(20, 9, 1, 1, '2'); r(26, 16, 1, 1, '3'); r(4, 3, 1, 1, '4'); r(26, 2, 1, 1, 'G');
      r(3, 13, 1, 1, '*'); r(20, 15, 1, 1, '*'); r(14, 3, 1, 1, '*');
    }),
  }),
];
