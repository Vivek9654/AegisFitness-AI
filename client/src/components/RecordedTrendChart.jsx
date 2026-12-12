import { formatDate } from './ui.jsx';

const DAYS = { '7d': 7, '30d': 30, '3m': 92, '6m': 183 };

export function RecordedTrendChart({ title, points = [], range = '30d', unit = '', now = new Date() }) {
  const cutoff = new Date(now.getTime() - (DAYS[range] ?? 30) * 86_400_000);
  const visible = points.filter((point) => Number.isFinite(Number(point.value)) && new Date(point.date) >= cutoff && new Date(point.date) <= now).slice(-100);
  if (visible.length < 2) return <div className="recorded-chart-empty"><strong>{title}</strong><p>No enough progress data yet.</p></div>;
  const values = visible.map(({ value }) => Number(value));
  const minimum = Math.min(...values); const maximum = Math.max(...values); const spread = maximum - minimum || 1;
  const coordinates = visible.map((point, index) => `${visible.length === 1 ? 50 : 8 + (index * 84) / (visible.length - 1)},${86 - ((Number(point.value) - minimum) / spread) * 68}`).join(' ');
  return <article className="recorded-trend-chart"><div className="panel-heading"><div><p className="eyebrow">Recorded values</p><h3>{title}</h3></div><strong>{values.at(-1)}{unit ? ` ${unit}` : ''}</strong></div><svg viewBox="0 0 100 100" role="img" aria-label={`${title} chart from ${visible.length} saved measurements`}><polyline points={coordinates} fill="none" stroke="currentColor" strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>{visible.map((point, index) => <circle key={`${point.date}-${index}`} cx={8 + (index * 84) / (visible.length - 1)} cy={86 - ((Number(point.value) - minimum) / spread) * 68} r="2.1"/> )}</svg><div className="activity-trend-labels"><span>{formatDate(visible[0].date)}</span><span>{formatDate(visible.at(-1).date)}</span></div></article>;
}
