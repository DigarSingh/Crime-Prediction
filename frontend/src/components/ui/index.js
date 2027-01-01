import React from 'react';
import { AlertTriangle, Inbox } from 'lucide-react';

export function Card({ children, className = '', padding = 'p-5', ...props }) {
  return (
    <div
      className={`bg-surface border border-line rounded-lg shadow-plane ${padding} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function PageHeader({ title, description, actions }) {
  return (
    <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 pb-3 sm:pb-5 border-b border-line">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-ink leading-tight">{title}</h1>
        {description && (
          <p className="mt-1.5 text-[13px] sm:text-sm text-ink-secondary max-w-[70ch] leading-relaxed">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 sm:max-w-[50%]">{actions}</div>}
    </header>
  );
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}) {
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold rounded-md transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap';
  const sizes = {
    sm: 'text-xs px-3 py-1.5',
    md: 'text-sm px-4 py-2',
    lg: 'text-sm px-5 py-2.5',
  };
  const variants = {
    primary: 'bg-[#175c76] text-white hover:bg-[#11475c] border border-transparent',
    danger: 'bg-[#be3422] text-white hover:bg-[#9f291a] border border-transparent',
    secondary: 'bg-surface text-ink hover:bg-subtle border border-line-strong',
    ghost: 'bg-transparent text-ink-secondary hover:bg-subtle hover:text-ink border border-transparent',
  };
  return (
    <button
      type={type}
      className={`${base} ${sizes[size] || sizes.md} ${variants[variant] || variants.primary} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Badge({ children, tone = 'neutral', className = '' }) {
  const tones = {
    neutral: 'bg-subtle text-ink-secondary border-line',
    accent: 'bg-accent-soft text-accent border-accent/25',
    high: 'bg-risk-high-soft text-risk-high border-risk-high/30',
    med: 'bg-risk-med-soft text-risk-med border-risk-med/30',
    low: 'bg-risk-low-soft text-risk-low border-risk-low/30',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold rounded-full border leading-tight ${
        tones[tone] || tones.neutral
      } ${className}`}
    >
      {children}
    </span>
  );
}

export function StatCell({ label, value, detail, tone = 'default' }) {
  const valueTone =
    tone === 'high'
      ? 'text-risk-high'
      : tone === 'med'
      ? 'text-risk-med'
      : tone === 'low'
      ? 'text-risk-low'
      : tone === 'accent'
      ? 'text-accent'
      : 'text-ink';

  return (
    <div className="bg-surface p-4 sm:p-5 flex flex-col justify-between min-w-0">
      <span className="text-xs font-semibold text-ink-muted tracking-wide">{label}</span>
      <span className={`mt-2 text-2xl font-bold tracking-tight tabular-nums leading-none truncate ${valueTone}`}>
        {value}
      </span>
      {detail && <span className="mt-2 text-xs text-ink-secondary leading-snug">{detail}</span>}
    </div>
  );
}

export function Skeleton({ className = 'h-4 w-full' }) {
  return <div className={`skeleton-line rounded ${className}`} aria-hidden="true" />;
}

export function EmptyState({ title, description, action, icon: Icon = Inbox }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-4 border border-dashed border-line-strong rounded-lg bg-canvas/60">
      <Icon className="w-7 h-7 text-ink-muted mb-2.5" strokeWidth={1.6} />
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {description && <p className="mt-1 text-xs text-ink-secondary max-w-sm leading-relaxed">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = 'Unable to load data', message, onRetry }) {
  return (
    <div
      role="alert"
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg border border-risk-high/35 bg-risk-high-soft text-sm"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-risk-high mt-0.5 shrink-0" strokeWidth={2} />
        <div>
          <p className="font-semibold text-risk-high">{title}</p>
          {message && <p className="text-xs text-ink-secondary mt-0.5">{message}</p>}
        </div>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

export function RiskMeter({ score, uncertainty, label }) {
  const clamped = Math.max(0, Math.min(100, Number(score) || 0));
  const lo = uncertainty ? Math.max(0, Number(uncertainty.lower)) : null;
  const hi = uncertainty ? Math.min(100, Number(uncertainty.upper)) : null;
  const barColor =
    clamped > 65 ? 'bg-risk-high' : clamped > 35 ? 'bg-risk-med' : 'bg-risk-low';

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold text-ink-secondary">{label || 'Composite Risk Estimate'}</span>
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-bold font-mono tabular-nums text-ink">{clamped.toFixed(1)}%</span>
          {lo !== null && hi !== null && (
            <span className="text-xs font-mono tabular-nums text-ink-muted">
              [{lo.toFixed(0)}–{hi.toFixed(0)}%]
            </span>
          )}
        </div>
      </div>
      <div className="relative h-3 w-full rounded-full bg-subtle overflow-hidden border border-line">
        {lo !== null && hi !== null && (
          <div
            className="absolute top-0 bottom-0 bg-ink/10"
            style={{ left: `${lo}%`, width: `${Math.max(1, hi - lo)}%` }}
            aria-hidden="true"
          />
        )}
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${clamped}%` }}
          role="progressbar"
          aria-valuenow={Math.round(clamped)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={label || 'Risk score'}
        />
      </div>
      <div className="flex justify-between text-[11px] font-mono tabular-nums text-ink-muted">
        <span>0% Low</span>
        <span>35% Moderate</span>
        <span>65% High</span>
        <span>100%</span>
      </div>
    </div>
  );
}
