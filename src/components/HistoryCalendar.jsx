import { useState } from "react";
import { dayKey } from "../lib/workoutHistory";

export default function HistoryCalendar({ days, selected, choose }) {
  const [month, setMonth] = useState(() => {
    const d = selected ? new Date(selected+"T12:00:00") : new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const move = n => setMonth(d => new Date(d.getFullYear(),d.getMonth()+n,1));
  const length = new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
  return <section className="card"><header className="history-month">
    <button aria-label="Previous month" onClick={()=>move(-1)}>‹</button>
    <h3 aria-live="polite">{month.toLocaleDateString(undefined,{month:"long",year:"numeric"})}</h3>
    <button aria-label="Next month" onClick={()=>move(1)}>›</button>
  </header><div className="history-calendar">
    {["Mo","Tu","We","Th","Fr","Sa","Su"].map(d=><small key={d}>{d}</small>)}
    {Array.from({length:(month.getDay()+6)%7},(_,i)=><span key={"blank"+i}/>)}
    {Array.from({length},(_,i)=>{
      const date=new Date(month.getFullYear(),month.getMonth(),i+1);
      const key=dayKey(date), logged=days.has(key);
      return <button key={key} className={logged?"has-workout":""} aria-pressed={selected===key}
        aria-label={date.toLocaleDateString(undefined,{dateStyle:"long"})+(logged?", workout history":"")}
        onClick={()=>choose(key)}>{i+1}</button>;
    })}
  </div><small>Underlined dates have workout history.</small></section>;
}
