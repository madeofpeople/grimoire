import { getDate, setDate, subscribeToDate } from './date-channels';

let calendarDate = getDate('biwheel') ?? new Date().toISOString().slice(0, 10);

function registerMiniCalendar() {
  const chartDayDate = document.querySelector('#chart-day-date');
  const chartDayTime = document.querySelector('#chart-day-time');
  const chartDayChart = document.querySelector('#chart-day-chart');

  subscribeToDate('biwheel', (date) => {
    if (date === calendarDate) return;
    calendarDate = date;
    updateChartDay();
  });

  function updateChartDay() {
    if (!chartDayChart) return;
    chartDayDate.value = calendarDate;
    chartDayTime.value = '12:00';
    document.body.dispatchEvent(new Event('chart-day-changed'));
  }
}

export { registerMiniCalendar };