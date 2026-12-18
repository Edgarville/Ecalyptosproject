/* One real calendar month in Paris equals one fictional Gregorian year.
   1 December 2026, 00:00 Paris = 1 January 2093, 00:00. */
(function (root) {
  'use strict';

  const realTimeZone = 'Europe/Paris';
  const anchor = Object.freeze({ realYear: 2026, realMonth: 11, fictionalYear: 2093 });
  const realFormatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: realTimeZone, calendar: 'gregory', numberingSystem: 'latn',
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23'
  });

  function parisParts(timestamp) {
    return Object.fromEntries(realFormatter.formatToParts(timestamp)
      .filter(part => part.type !== 'literal')
      .map(part => [part.type, Number(part.value)]));
  }

  function monthStart(year, month) {
    const utc = Date.UTC(year, month, 1);
    const parts = parisParts(utc);
    const offset = Date.UTC(parts.year, parts.month - 1, parts.day,
      parts.hour, parts.minute, parts.second) - utc;
    return utc - offset;
  }

  function dateAt(timestamp = Date.now()) {
    const parts = parisParts(timestamp);
    const month = parts.month - 1;
    const year = anchor.fictionalYear + (parts.year - anchor.realYear) * 12
      + month - anchor.realMonth;
    const start = monthStart(parts.year, month);
    const end = monthStart(parts.year, month + 1);
    const fictionalStart = Date.UTC(year, 0, 1);
    const fictionalEnd = Date.UTC(year + 1, 0, 1);
    const progress = (timestamp - start) / (end - start);
    // UTC represents the fictional calendar, so it has no daylight-saving jumps.
    return new Date(fictionalStart + Math.floor(progress * (fictionalEnd - fictionalStart)));
  }

  const calendar = Object.freeze({ dateAt, anchor, realTimeZone });
  if (typeof module !== 'undefined' && module.exports) module.exports = calendar;
  if (!root.document) return;
  root.MapCalendar = calendar;

  const clock = root.document.getElementById('calendar-clock');
  const time = root.document.getElementById('calendar-datetime');
  if (!clock || !time) return;
  const dateLabel = time.querySelector('.calendar-date');
  const timeLabel = time.querySelector('.calendar-time');
  const dateFormatter = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'UTC', day: '2-digit', month: 'long', year: 'numeric'
  });
  const timeFormatter = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  let lastMinute = '';

  function render() {
    // Always derive time from the real timestamp; never from timer tick counts.
    const date = dateAt();
    const minute = date.toISOString().slice(0, 16);
    if (minute === lastMinute) return;
    lastMinute = minute;
    const day = dateFormatter.format(date);
    const hour = timeFormatter.format(date);
    time.setAttribute('datetime', minute);
    time.setAttribute('aria-label', day + ' à ' + hour);
    dateLabel.textContent = day;
    timeLabel.textContent = hour;
  }

  render();
  root.setInterval(render, 1000);
  root.document.addEventListener('visibilitychange', render);
  root.addEventListener('pageshow', render);
  root.addEventListener('focus', render);
})(typeof window !== 'undefined' ? window : globalThis);
