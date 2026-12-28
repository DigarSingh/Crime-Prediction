import React from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Title,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import { useTheme } from '../context/ThemeContext';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

export function useChartTheme() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  return {
    text: isDark ? '#b1c0ca' : '#3f525c',
    muted: isDark ? '#8ea0ac' : '#5b6f7a',
    grid: isDark ? '#243440' : '#e2e8ea',
    surface: isDark ? '#121c24' : '#ffffff',
    accent: isDark ? '#4aa3c4' : '#175c76',
    palette: isDark
      ? ['#f06a56', '#4aa3c4', '#44ba99', '#e6a844', '#8fa4b2']
      : ['#be3422', '#175c76', '#186954', '#a9660e', '#5b6f7a'],
  };
}

export default function CrimeCharts({ data, type = 'bar', ariaLabel = 'Crime distribution chart' }) {
  const ct = useChartTheme();
  if (!data || Object.keys(data).length === 0) {
    return <div className="flex items-center justify-center h-60 text-xs text-ink-muted">No chart data available</div>;
  }

  const labels = Object.keys(data).slice(0, 10);
  const values = Object.values(data).slice(0, 10);

  const chartData = {
    labels,
    datasets: [
      {
        label: 'Records',
        data: values,
        backgroundColor: type === 'doughnut' ? ct.palette.slice(0, labels.length) : ct.accent,
        borderColor: type === 'doughnut' ? ct.surface : ct.accent,
        borderWidth: type === 'doughnut' ? 2 : 0,
        borderRadius: type === 'bar' ? 4 : 0,
        tension: 0.3,
        fill: type === 'line',
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    layout: { padding: { left: 8, right: 4, top: 4, bottom: 0 } },
    plugins: {
      legend: {
        display: type === 'doughnut',
        position: 'bottom',
        labels: { color: ct.text, boxWidth: 10, font: { family: 'Public Sans', size: 11 } },
      },
      tooltip: {
        backgroundColor: ct.surface,
        titleColor: ct.text,
        bodyColor: ct.text,
        borderColor: ct.grid,
        borderWidth: 1,
      },
    },
    scales:
      type === 'doughnut'
        ? undefined
        : {
            x: {
              grid: { display: false },
              ticks: { color: ct.muted, font: { family: 'Public Sans', size: 10 } },
            },
            y: {
              beginAtZero: true,
              grid: { color: ct.grid },
              ticks: { color: ct.muted, padding: 6, font: { family: 'Public Sans', size: 10 } },
            },
          },
  };

  return (
    <div className="h-60 w-full" role="img" aria-label={ariaLabel}>
      {type === 'doughnut' ? (
        <Doughnut data={chartData} options={options} />
      ) : type === 'line' ? (
        <Line data={chartData} options={options} />
      ) : (
        <Bar data={chartData} options={options} />
      )}
    </div>
  );
}
