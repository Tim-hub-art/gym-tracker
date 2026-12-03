export function dayKey(value) {
  if (!value) return "";
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return "";
  return [d.getFullYear(), d.getMonth()+1, d.getDate()].map((v,i) => String(v).padStart(i ? 2 : 4,"0")).join("-");
}

export function weekBounds(now) {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  monday.setDate(monday.getDate() - (monday.getDay()+6)%7);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate()+6);
  return [dayKey(monday), dayKey(sunday)];
}

export function groupHistory(rows) {
  const groups = new Map();
  for (const entry of [...rows].sort((a,b) => Date.parse(b.savedAt)-Date.parse(a.savedAt))) {
    const day = dayKey(entry.savedAt);
    const key = entry.sharedSessionId ? "shared:"+entry.sharedSessionId : "day:"+day;
    if (!groups.has(key)) groups.set(key,{key,day,shared:Boolean(entry.sharedSessionId),entries:[]});
    groups.get(key).entries.push(entry);
  }
  return [...groups.values()];
}

export function weeklyRecap(rows, now) {
  const [start,end] = weekBounds(now);
  const groups = groupHistory(rows).filter(g => g.day >= start && g.day <= end);
  const weekly = rows.filter(r => dayKey(r.savedAt) >= start && dayKey(r.savedAt) <= end);
  const earlier = new Map(), current = new Map();
  for (const row of rows) {
    const day = dayKey(row.savedAt);
    if (!day || day > end) continue;
    const best = day < start ? earlier : current;
    for (const set of row.sets) {
      const kg = Number(set.weight);
      if (set.duration != null || !Number.isFinite(kg) || kg <= 0 || !(Number(set.reps)>0)) continue;
      best.set(row.exercise, Math.max(best.get(row.exercise) || 0, kg));
    }
  }
  const comparable = [...current.keys()].filter(name => earlier.has(name));
  return {start,end, workouts:groups.filter(g=>g.shared).length, legacyDays:groups.filter(g=>!g.shared).length,
    sets:weekly.reduce((n,r)=>n+r.sets.length,0),
    records:comparable.length ? comparable.filter(name=>current.get(name)>earlier.get(name)) : null};
}
