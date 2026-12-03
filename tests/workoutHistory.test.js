import test from 'node:test';
import assert from 'node:assert/strict';
import {dayKey, groupHistory, weeklyRecap, weekBounds} from '../src/lib/workoutHistory.js';
const row=(id,date,session,weight=40)=>({id,exercise:'Press',savedAt:date,sharedSessionId:session,sets:[{weight,reps:8}]});
test('local Monday to Sunday across a year and daylight saving',()=>{
  assert.deepEqual(weekBounds(new Date(2027,0,3)),['2026-12-28','2027-01-03']);
  assert.deepEqual(weekBounds(new Date(2026,2,8)),['2026-03-02','2026-03-08']);
  assert.equal(dayKey(new Date(2026,11,6,23,59).toISOString()),'2026-12-06');
});
test('same-day shared sessions stay separate and unlinked rows do not inflate workouts',()=>{
  const rows=['a','a','b',null,null].map((s,i)=>row(i,'2026-12-03T12:00:00',s));
  assert.deepEqual(groupHistory(rows).map(g=>g.entries.length),[2,1,2]);
  const recap=weeklyRecap(rows,new Date(2026,11,3));
  assert.deepEqual([recap.workouts,recap.legacyDays,recap.sets,recap.records],[2,1,5,null]);
});
test('earlier best needed, ties excluded, current week includes Monday and Sunday only',()=>{
  const rows=[row(1,'2026-11-29T23:59:59','prev'),row(2,'2026-11-30T00:00:00','one'),row(3,'2026-12-06T23:59:59','two',45),row(4,'2026-12-07T00:00:00','next',60)];
  const recap=weeklyRecap(rows,new Date(2026,11,4));
  assert.deepEqual([recap.workouts,recap.sets,recap.records],[2,2,['Press']]);
  assert.deepEqual(weeklyRecap(rows.slice(0,2),new Date(2026,11,4)).records,[]);
});
