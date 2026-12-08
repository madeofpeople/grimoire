import { store } from '../../lib/alpine';

// Extract logic from DatePicker.astro
const miniCalendar = (channel) => {
  const selected = store(channel, 'selected', null);
  const title = store(channel, 'title', '');
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const days = [];
  const blanks = [];

  const shift = (offset) => {
    const date = new Date(selected);
    date.setMonth(date.getMonth() + offset);
    updateCalendar(date);
  };

  const pick = (date) => {
    selected.value = date;
    updateCalendar(date);
  };

  const updateCalendar = (date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const firstDayOfWeek = firstDay.getDay();

    // Update title
    title.value = `${firstDay.toLocaleString('default', { month: 'long' })} ${year}`;

    // Generate days
    days.value = [];
    for (let i = 0; i < daysInMonth; i++) {
      const day = new Date(year, month, i + 1);
      days.value.push({
        date: day.toISOString().split('T')[0],
        num: day.getDate(),
      });
    }

    // Generate blanks
    blanks.value = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      blanks.value.push(i);
    }
  };

  // Initialize
  updateCalendar(new Date());

  return {
    selected,
    title,
    weekdays,
    days,
    blanks,
    shift,
    pick,
  };
};

export default miniCalendar;