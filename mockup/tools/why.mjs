// Welke zichtbaarheidsregel faalt het vaakst? (diagnose)
import { randomFigure, VIEW_KEYS } from '../src/model.js';
import { evaluate } from '../src/visibility.js';
import { arrowHeights } from '../src/layout.js';
const rad = (d) => (d * Math.PI) / 180;
for (const h of [2, 3]) for (const arrows of [[], VIEW_KEYS]) {
  const why = {};
  let figsOk = 0;
  for (let i = 0; i < 150; i++) {
    const f = randomFigure(h);
    let any = false;
    for (const el of [26, 33, 40, 47]) for (const az of [20, 28, 36, 44, 52].flatMap((d) => [d, -d])) {
      const ys = arrowHeights(f);
      let best = null;
      for (const y of ys) {
        const r = evaluate(f, rad(az), rad(90 - el), arrows, { voor: y, links: y, rechts: y, boven: 0 });
        if (r.ok) { best = r; break; }
        best = r;
      }
      if (best.ok) any = true; else why[best.why] = (why[best.why] || 0) + 1;
    }
    if (any) figsOk++;
  }
  console.log(`hoogte ${h}, pijlen ${arrows.length}: ${figsOk}/150 bouwsels ok`, why);
}
