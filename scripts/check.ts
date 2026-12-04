import { LEVELS } from '../src/levels';
LEVELS.forEach((d, i) => { const a = d.map.join(''); const w = new Set(d.map.map(r => r.length));
  console.log(i + 1, d.name, 'S', a.split('S').length - 1, 'G', a.split('G').length - 1, '*', a.split('*').length - 1, 'widths', [...w].join(','), d.map.length); });
