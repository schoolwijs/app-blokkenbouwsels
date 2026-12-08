// Adaptief oefenen: elke vaardigheid heeft een eigen niveau (0 = gemakkelijk, top = moeilijk).
//  - Meteen juist (zonder tip), 2 keer na elkaar: een niveau hoger. Tot de eerste fout bij die
//    vaardigheid al na elk juist antwoord, zodat een sterke leerling snel stijgt.
//  - Niet meteen juist, 2 keer na elkaar: een niveau lager.
//  - 3 keer na elkaar meteen juist op het hoogste niveau: de leerling beheerst de vaardigheid.
export const UP_AFTER = 2;
export const DOWN_AFTER = 2;
export const MASTER_AFTER = 3;

export function createTracker(skills, start, top) {
  const t = { top, skills: {} };
  for (const s of skills) t.skills[s] = { level: start, right: 0, wrong: 0, missed: false, mastered: false };
  return t;
}

// Verwerkt een afgewerkte vraag. Geeft 'up', 'down', 'mastered' of null terug.
export function update(t, skill, firstTry) {
  const st = t.skills[skill];
  if (firstTry) {
    st.right += 1;
    st.wrong = 0;
    if (st.level < t.top && (!st.missed || st.right >= UP_AFTER)) {
      st.level += 1;
      st.right = 0;
      return 'up';
    }
    if (st.level === t.top && !st.mastered && st.right >= MASTER_AFTER) {
      st.mastered = true;
      return 'mastered';
    }
    return null;
  }
  st.missed = true;
  st.right = 0;
  st.wrong += 1;
  if (st.wrong >= DOWN_AFTER && st.level > 0) {
    st.level -= 1;
    st.wrong = 0;
    st.mastered = false;
    return 'down';
  }
  return null;
}

// Welke vaardigheid nu? Eerst wat de leerling nog niet beheerst, en liefst niet twee keer
// na elkaar dezelfde. Beheerst de leerling alles, dan wisselen alle vaardigheden af.
export function nextSkill(t, last, rnd = Math.random) {
  const all = Object.keys(t.skills);
  let pool = all.filter((s) => !t.skills[s].mastered);
  if (!pool.length) pool = all;
  const others = pool.filter((s) => s !== last);
  if (others.length) pool = others;
  return pool[Math.floor(rnd() * pool.length)];
}

export const allMastered = (t) => Object.values(t.skills).every((s) => s.mastered);
