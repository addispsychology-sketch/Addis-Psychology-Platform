/** Stored practitioner hours use the Western 24-hour clock in Addis Ababa (UTC+3). */
export function chatClock(value: string, amharic = false) {
  const [hour, minute] = value.split(':').map(Number);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute < 0 || minute > 59) return { western: '—', ethiopian: '—' };
  const minutes = String(minute).padStart(2, '0');
  return {
    western: `${hour % 12 || 12}:${minutes} ${hour < 12 ? 'AM' : 'PM'}`,
    ethiopian: `${(hour + 6) % 12 || 12}:${minutes} ${hour >= 6 && hour < 18 ? (amharic ? 'ቀን' : 'daytime') : (amharic ? 'ሌሊት' : 'night')}`,
  };
}

export function messageClock(value: string, amharic = false) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return { western: '—', ethiopian: '—' };
  const local = new Date(date.getTime() + 3 * 60 * 60 * 1000);
  return chatClock(`${local.getUTCHours()}:${local.getUTCMinutes()}`, amharic);
}

export function nextChatDay(days: number[], start: string, end: string, now: number, amharic = false) {
  const local = new Date(now + 3 * 60 * 60 * 1000);
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  const toMinutes = (v: string) => Number(v.split(':')[0]) * 60 + Number(v.split(':')[1]);
  const from = toMinutes(start), until = toMinutes(end);
  if (!days.length || !Number.isFinite(from) || !Number.isFinite(until) || from === until) return amharic ? 'ሰዓት ገና አልተገለጸም' : 'Schedule not published';
  if (until < from && minute < until && days.includes((local.getUTCDay() + 6) % 7)) return amharic ? 'የዛሬ የሥራ ሰዓት' : 'Scheduled today';
  for (let offset = 0; offset < 8; offset++) {
    const date = new Date(local.getTime() + offset * 86400000);
    if (!days.includes(date.getUTCDay()) || (offset === 0 && minute >= (until < from ? 1440 : until))) continue;
    if (offset === 0) return amharic ? 'የዛሬ የሥራ ሰዓት' : 'Scheduled today';
    if (offset === 1) return amharic ? 'ቀጣይ የሥራ ሰዓት · ነገ' : 'Next scheduled · Tomorrow';
    return `${amharic ? 'ቀጣይ የሥራ ሰዓት' : 'Next scheduled'} · ${date.toLocaleDateString(amharic ? 'am-ET' : 'en-GB', { weekday: 'long', timeZone: 'UTC' })}`;
  }
  return amharic ? 'ሰዓት ገና አልተገለጸም' : 'Schedule not published';
}
