/* ---------- what an answer that can be "none" may say (0.39.0b8) ----------
   A screen that says "nothing" can mean three things, and a person can't tell them apart: there was nothing to look at,
   it was looked at and there is none, or it couldn't be looked at. Four screens said the second for the first (a usability
   audit): a rule no check had been run with, a change tried on a day nothing happened, a run the logbook never has, a
   function whose only arrows are shared settings. So an answer carries how much it looked at, and this one place says
   which of the four it is; each screen has its own words for them.

   of      how much was looked at (checks run, changes recorded, rows read), counted where it was looked at
   found   how much of it is an answer
   failed  something of it couldn't be looked at
   → 'found' | 'none' | 'nothing' | 'cant' */
export function looked({ of = 0, found = 0, failed = false } = {}) {
  if (+found > 0) return 'found';
  if (failed) return 'cant';
  return +of > 0 ? 'none' : 'nothing';
}
