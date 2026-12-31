// Merging in Sort into functions (0.39.0b4): what a set of ticked rows can become. What a merge of functions comes to, and doing it,
// is the integration's (merging.py, 0.39.0b9).

// What ticked rows can be merged into. rows: [{ fn: its label, or null for a group that isn't a function yet }]
//  'none'       fewer than two
//  'groups'     only new groups: one group, still to be imported
//  'into'       one function and groups: their pieces join the function
//  'functions'  two functions or more (and any groups): one stays, the others' pieces join it and they are deleted
export function mergeKind(rows) {
  const list = rows || [], fns = list.filter((r) => r && r.fn).length;
  if (list.length < 2) return 'none';
  return fns === 0 ? 'groups' : fns === 1 ? 'into' : 'functions';
}
