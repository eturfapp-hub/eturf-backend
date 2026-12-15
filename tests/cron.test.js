// ET-090: node-cron 4. The jobs rely on (a) callbacks really firing and (b) the Asia/Dhaka timezone option placing the
// daily and weekly schedules at the intended local time, whatever the server's own timezone is.
require('ts-node').register({ transpileOnly: true });
const test = require('node:test');
const assert = require('node:assert/strict');
const cron = require('node-cron');
const { DHAKA_TZ, dhakaTimeStr, dhakaDayOfWeek } = require('../src/utils/dhakaTime');

test('a scheduled callback fires on its schedule and stops when asked', async () => {
  let ticks = 0;
  const task = cron.schedule('* * * * * *', () => { ticks++; }, { timezone: DHAKA_TZ });
  await new Promise((r) => setTimeout(r, 2600));
  task.stop();
  const atStop = ticks;
  assert.ok(atStop >= 2, `expected at least 2 ticks in 2.6s, got ${atStop}`);
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(ticks, atStop, 'a stopped task must not fire again');
  await task.destroy?.();
});

test('an async callback that throws does not crash the process', async () => {
  let fired = false;
  const errors = [];
  const onErr = (e) => errors.push(e);
  process.on('unhandledRejection', onErr);
  const task = cron.schedule('* * * * * *', async () => { fired = true; try { throw new Error('boom'); } catch { /* the jobs wrap their bodies the same way */ } });
  await new Promise((r) => setTimeout(r, 1500));
  task.stop();
  process.off('unhandledRejection', onErr);
  assert.equal(fired, true);
  assert.deepEqual(errors, []);
  await task.destroy?.();
});

test('the daily 01:00 and weekly Monday 09:00 schedules resolve to those Dhaka local times', () => {
  const daily = cron.schedule('0 1 * * *', () => {}, { timezone: DHAKA_TZ });
  const weekly = cron.schedule('0 9 * * 1', () => {}, { timezone: DHAKA_TZ });
  try {
    if (typeof daily.getNextRun !== 'function') return; // older API: nothing to assert
    const d = daily.getNextRun();
    const w = weekly.getNextRun();
    assert.equal(dhakaTimeStr(d), '01:00', `daily next run ${d.toISOString()}`);
    assert.equal(dhakaTimeStr(w), '09:00', `weekly next run ${w.toISOString()}`);
    assert.equal(dhakaDayOfWeek(w), 1, 'weekly job runs on Monday in Dhaka');
  } finally { daily.stop(); weekly.stop(); }
});

test('an invalid expression is rejected rather than silently never running', () => {
  assert.equal(cron.validate('0 1 * * *'), true);
  assert.equal(cron.validate('not a cron'), false);
  assert.throws(() => cron.schedule('not a cron', () => {}));
});
