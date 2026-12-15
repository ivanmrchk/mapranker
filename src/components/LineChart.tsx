import { useEffect, useRef, useState, type PointerEvent } from 'react';

interface LineChartPoint {
  label: string;
  value: number;
  /** Shown in the hover tooltip instead of `label` when given. */
  detail?: string;
}

interface LineChartProps {
  points: LineChartPoint[];
  color: string;
  domainTop: number;
  domainBottom: number;
  tickCount?: number;
  /** At most this many x-axis labels are drawn (always including the latest point). */
  maxXLabels?: number;
  /** Height in pixels; the width follows the container. */
  height?: number;
  formatTick?: (value: number) => string;
  formatValue?: (value: number) => string;
}

const FONT_SIZE = 11;
const PAD_LEFT = 36;
// Room for half of the last x-axis label (e.g. "11/11"), which is centered on the last point.
const PAD_RIGHT = 18;
const PAD_TOP = 10;
const PAD_BOTTOM = 24;

/**
 * Drawn at the container's real pixel width, not stretched from a fixed viewBox: stretching
 * made the text and dots grow with the card (about 3x on a wide screen).
 */
export function LineChart({
  points,
  color,
  domainTop,
  domainBottom,
  tickCount = 4,
  maxXLabels = 8,
  height = 180,
  formatTick = (v) => String(v),
  formatValue = (v) => String(v),
}: LineChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const { containerRef, width } = useContainerWidth();
  const labelStep = Math.max(1, Math.ceil(points.length / maxXLabels));
  const plotWidth = Math.max(0, width - PAD_LEFT - PAD_RIGHT);
  const plotHeight = height - PAD_TOP - PAD_BOTTOM;

  const x = (i: number) =>
    PAD_LEFT + (points.length === 1 ? plotWidth / 2 : (i / (points.length - 1)) * plotWidth);
  const y = (value: number) =>
    PAD_TOP + ((value - domainTop) / (domainBottom - domainTop)) * plotHeight;

  const ticks = Array.from({ length: tickCount }, (_, i) =>
    domainTop + (i / (tickCount - 1)) * (domainBottom - domainTop),
  );

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${y(p.value)}`).join(' ');

  function handlePointerMove(e: PointerEvent<SVGSVGElement>) {
    const relX = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const idx = Math.round(((relX - PAD_LEFT) / plotWidth) * (points.length - 1));
    setHoverIndex(Math.min(points.length - 1, Math.max(0, idx)));
  }

  const hovered = hoverIndex !== null ? points[hoverIndex] : null;

  return (
    <div ref={containerRef} className="relative" style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          className="block touch-none"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverIndex(null)}
        >
          {ticks.map((tick, i) => (
            <g key={i}>
              <line
                x1={PAD_LEFT}
                x2={width - PAD_RIGHT}
                y1={y(tick)}
                y2={y(tick)}
                stroke="#e5e7eb"
                strokeWidth={1}
              />
              <text
                x={PAD_LEFT - 8}
                y={y(tick)}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-gray-400"
                fontSize={FONT_SIZE}
              >
                {formatTick(tick)}
              </text>
            </g>
          ))}

          {points.map((p, i) =>
            (points.length - 1 - i) % labelStep === 0 ? (
              <text
                key={i}
                x={x(i)}
                y={height - 6}
                textAnchor="middle"
                className="fill-gray-400"
                fontSize={FONT_SIZE}
              >
                {p.label}
              </text>
            ) : null,
          )}

          {hoverIndex !== null && (
            <line
              x1={x(hoverIndex)}
              x2={x(hoverIndex)}
              y1={PAD_TOP}
              y2={height - PAD_BOTTOM}
              stroke="#9ca3af"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
          )}

          <path
            d={linePath}
            fill="none"
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {points.map((p, i) => (
            <circle
              key={i}
              cx={x(i)}
              cy={y(p.value)}
              r={hoverIndex === i ? 4.5 : 3.5}
              fill="white"
              stroke={color}
              strokeWidth={2}
            />
          ))}
        </svg>
      )}

      {hovered && hoverIndex !== null && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[calc(100%+10px)] whitespace-nowrap rounded-md border border-gray-200 bg-white px-2 py-1 text-xs shadow-md"
          style={{ left: x(hoverIndex), top: y(hovered.value) }}
        >
          <div className="font-semibold text-gray-900">{formatValue(hovered.value)}</div>
          <div className="text-gray-400">{hovered.detail ?? hovered.label}</div>
        </div>
      )}
    </div>
  );
}

/** The width of the element given containerRef, kept current as it resizes. */
function useContainerWidth() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return { containerRef, width };
}
