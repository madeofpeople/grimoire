export async function fetchChartData(personName) {
  // Logic to fetch chart data from Starluck API
  const response = await fetch(`http://starluck:8000/api/v1/natal?person=${personName}`);
  if (!response.ok) {
    throw new Error('Failed to fetch chart data');
  }
  return response.json();
}

export function renderChart(data) {
  // Logic to render chart using astrochart
  // astrochart is available on window in the browser, but not on the server
  const chart = typeof window !== 'undefined' ? window.astrochart.createChart() : null;
  if (chart) {
    chart.setData(data);
  }
  return chart;
}
