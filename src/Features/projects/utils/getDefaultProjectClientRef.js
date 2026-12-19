// Default reference of a new project: the creation date and time, as
// DDMMYY-HHMM (e.g. "111226-0810" for the 11th of December 2026, 08:10).
export default function getDefaultProjectClientRef(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  const day = pad(date.getDate());
  const month = pad(date.getMonth() + 1);
  const year = pad(date.getFullYear() % 100);
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `${day}${month}${year}-${hours}${minutes}`;
}
