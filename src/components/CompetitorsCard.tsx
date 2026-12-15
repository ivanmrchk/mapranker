import { useState } from 'react';
import { Link, type To } from 'react-router-dom';
import type { ProjectCompetitor, ProjectCompetitors } from '../types/project';
import { useApiData } from '../lib/useApiData';
import { BusinessName } from './BusinessName';
import { RankMovement } from './RankMovement';
import { ReviewChange } from './ReviewChange';

type SortKey = 'avgRank' | 'movement' | 'visibility' | 'top20Share' | 'reviewCount' | 'reviewChange';

const COLUMNS: readonly { key: SortKey; label: string; hint: string }[] = [
  { key: 'visibility', label: 'Visibility', hint: '% of pins in the top 3' },
  { key: 'avgRank', label: 'Avg Rank', hint: 'A pin outside the top 20 counts as 21' },
  { key: 'movement', label: 'Movement', hint: 'Spots gained or lost in average rank, on the pins scanned both times' },
  { key: 'top20Share', label: 'In Top 20', hint: '% of all pin checks where the business is in the top 20' },
  { key: 'reviewCount', label: 'Google Reviews', hint: "Reviews on the business's Google profile" },
  { key: 'reviewChange', label: 'Review Growth', hint: 'Change since the scan closest to a week earlier' },
];

const COLLAPSED_ROW_COUNT = 10;

interface Sort {
  readonly key: SortKey;
  readonly order: 'bestFirst' | 'worstFirst';
}

/** The project page compares every keyword's latest scan; a keyword's map, the run it shows. */
type Scope = 'project' | 'keywordRun';

interface CompetitorsCardProps {
  scope: Scope;
  /** Where to load the competitors from; null while the scan is still running. */
  path: string | null;
  /** Changes whenever the scans behind the data change (a keyword added, a pin re-checked), to reload it. */
  reloadKey: string;
  /** On a keyword's map: rows link to the map showing that business's ranks. */
  mapView?: MapView;
}

interface MapView {
  /** The business whose ranks the map shows now. */
  shownPlaceId: string;
  linkTo: (competitor: ProjectCompetitor) => To;
}

/** Every business seen in the scans, ranked against yours. */
export function CompetitorsCard({ scope, path, reloadKey, mapView }: CompetitorsCardProps) {
  // Switching to another run never shows the previous run's table (useApiData).
  const { data, error } = useApiData<ProjectCompetitors>(path, reloadKey);

  return (
    <div className="mt-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-bold text-gray-900">Competitor Analysis</h2>
      {!path && <p className="mt-2 text-sm text-gray-400">Competitors show once this run finishes.</p>}
      {path && error && <p className="mt-2 text-sm text-red-600">Couldn't load competitors: {error}</p>}
      {path && !error && !data && <p className="mt-2 text-sm text-gray-400">Loading competitors…</p>}
      {data && data.competitors.length === 0 && (
        <p className="mt-2 text-sm text-gray-400">
          {scope === 'project'
            ? 'No competitor data yet. Run a keyword to see who ranks.'
            : 'No businesses were found in this run.'}
        </p>
      )}
      {data && data.competitors.length > 0 && <CompetitorsTable scope={scope} data={data} mapView={mapView} />}
    </div>
  );
}

function CompetitorsTable({
  scope,
  data,
  mapView,
}: {
  scope: Scope;
  data: ProjectCompetitors;
  mapView: MapView | undefined;
}) {
  const [sort, setSort] = useState<Sort>({ key: 'visibility', order: 'bestFirst' });
  const [showAll, setShowAll] = useState(false);

  const sorted = sortWithPlaces(data.competitors, sort);
  // Your own row always shows, at its real place, even below the collapsed list.
  const visible = showAll
    ? sorted
    : sorted.filter(({ competitor }, i) => i < COLLAPSED_ROW_COUNT || competitor.isYou);
  const youListed = data.competitors.some((c) => c.isYou);

  return (
    <>
      <p className="mt-1 text-sm text-gray-400">
        {describeScans(scope, data)} Click a column to sort by it, again to reverse.
      </p>
      <p className="text-sm text-gray-400">{describeComparison(scope, data)}</p>
      {!youListed && (
        <p className="mt-3 rounded-md bg-gray-50 px-3 py-2 text-sm text-gray-500">
          Your business isn't in the top 20 at any pin in {scope === 'project' ? 'these scans' : 'this run'}.
        </p>
      )}
      <div className="mt-5 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400">
              <th className="pb-2 pr-3 pl-2 font-semibold">#</th>
              <th className="pb-2 pr-3 font-semibold">Business</th>
              {COLUMNS.map(({ key, label, hint }) => (
                <th key={key} className="pb-2 pr-3 font-semibold" aria-sort={sort.key === key ? valueOrder(sort) : undefined}>
                  <button
                    type="button"
                    title={hint}
                    onClick={() => setSort(nextSort(sort, key))}
                    className={`whitespace-nowrap uppercase tracking-wide hover:text-gray-700 ${
                      sort.key === key ? 'text-gray-900' : ''
                    }`}
                  >
                    {label} <SortArrow order={sort.key === key ? valueOrder(sort) : null} />
                  </button>
                </th>
              ))}
              {mapView && <th className="pb-2 pr-2" aria-label="Map" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {visible.map(({ competitor, place }) => (
              <CompetitorRow key={competitor.placeId} competitor={competitor} place={place} mapView={mapView} />
            ))}
          </tbody>
        </table>
      </div>
      {sorted.length > COLLAPSED_ROW_COUNT && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="mt-3 text-sm font-semibold text-blue-600 hover:underline"
        >
          {showAll ? 'Show fewer' : `Show all ${sorted.length}`}
        </button>
      )}
    </>
  );
}

/** ↑ lowest value on top, ↓ highest on top, faint ↕ on columns that aren't sorted by. */
function SortArrow({ order }: { order: 'ascending' | 'descending' | null }) {
  if (order === null) return <span className="text-gray-300">{'\u2195\uFE0E'}</span>;
  return <span>{order === 'ascending' ? '↑' : '↓'}</span>;
}

function CompetitorRow({
  competitor: c,
  place,
  mapView,
}: {
  competitor: ProjectCompetitor;
  place: number;
  mapView: MapView | undefined;
}) {
  const isOnMap = mapView?.shownPlaceId === c.placeId;
  return (
    <tr className={c.isYou ? 'bg-blue-50' : isOnMap ? 'bg-violet-50' : undefined}>
      <td className="py-3 pr-3 pl-2 text-gray-400">{place}</td>
      <td className="py-3 pr-3">
        <span className={c.isYou ? 'font-bold text-blue-700' : 'font-medium text-gray-900'}>
          <BusinessName business={c} />
        </span>
        {c.isYou && <span className="text-blue-500"> (you)</span>}
        {c.rating !== null && <span className="ml-2 text-xs text-gray-400">★ {c.rating.toFixed(1)}</span>}
      </td>
      <td className="py-3 pr-3 text-gray-700">{c.visibility}%</td>
      <td className="py-3 pr-3 text-gray-700">#{c.avgRank}</td>
      <td className="py-3 pr-3">
        <RankMovement movement={c.movement} />
      </td>
      <td className="py-3 pr-3 text-gray-700">{c.top20Share}%</td>
      <td className="py-3 pr-3 text-gray-700">{c.reviewCount?.toLocaleString('en-US') ?? '—'}</td>
      <td className="py-3 pr-3 text-gray-700">
        {c.reviewChange === null ? (
          '—'
        ) : (
          <ReviewChange change={c.reviewChange} since={c.reviewsSince} seenAt={c.reviewsSeenAt} />
        )}
      </td>
      {mapView && (
        <td className="whitespace-nowrap py-3 pr-2 text-right">
          {isOnMap ? (
            <span className="text-xs text-gray-400">On map</span>
          ) : (
            <Link
              to={mapView.linkTo(c)}
              // The map is at the top of the page; the table is below it.
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              View map
            </Link>
          )}
        </td>
      )}
    </tr>
  );
}

/** A new column starts best first; clicking the current one flips it. */
function nextSort(current: Sort, key: SortKey): Sort {
  if (current.key !== key) return { key, order: 'bestFirst' };
  return { key, order: current.order === 'bestFirst' ? 'worstFirst' : 'bestFirst' };
}

/**
 * The rows in display order. `place` always counts from the best, so it means the same in
 * either direction, and businesses without a value stay at the bottom in both.
 */
function sortWithPlaces(competitors: readonly ProjectCompetitor[], { key, order }: Sort) {
  const bestFirst = [...competitors]
    .sort((a, b) => compareBestFirst(a, b, key))
    .map((competitor, i) => ({ competitor, place: i + 1 }));
  if (order === 'bestFirst') return bestFirst;
  const hasValue = (row: { competitor: ProjectCompetitor }) => sortValue(row.competitor, key) !== null;
  return [...bestFirst.filter(hasValue).reverse(), ...bestFirst.filter((row) => !hasValue(row))];
}

/** Best first: a lower average rank is better, everything else higher. Missing values go last. */
function compareBestFirst(a: ProjectCompetitor, b: ProjectCompetitor, key: SortKey): number {
  const [valueA, valueB] = [sortValue(a, key), sortValue(b, key)];
  if (valueA === null || valueB === null) {
    if (valueA !== valueB) return valueA === null ? 1 : -1;
  } else if (valueA !== valueB) {
    return key === 'avgRank' ? valueA - valueB : valueB - valueA;
  }
  return a.avgRank - b.avgRank || a.name.localeCompare(b.name);
}

function sortValue(competitor: ProjectCompetitor, key: SortKey): number | null {
  return key === 'movement' ? (competitor.movement?.spotsGained ?? null) : competitor[key];
}

/** Which way the values run down the column: the best average rank is the lowest number. */
function valueOrder({ key, order }: Sort): 'ascending' | 'descending' {
  const lowestOnTop = (key === 'avgRank') === (order === 'bestFirst');
  return lowestOnTop ? 'ascending' : 'descending';
}

function describeScans(scope: Scope, { scans }: ProjectCompetitors): string {
  const pinChecks = scans.reduce((total, s) => total + s.pinsChecked, 0);
  const days = scans.map((s) => s.date).sort();
  const [oldest, newest] = [shortDay(days[0]), shortDay(days[days.length - 1])];
  if (scope === 'keywordRun') return `This run (${newest}), ${pinChecks} pin checks.`;
  const when = oldest === newest ? oldest : `${oldest} – ${newest}`;
  const keywords = scans.length === 1 ? '1 keyword' : `${scans.length} keywords`;
  return `Latest scan of ${keywords} (${when}), ${pinChecks} pin checks; visibility and rank are averaged over keywords.`;
}

function describeComparison(scope: Scope, { scans, comparison }: ProjectCompetitors): string {
  const { pinChecksCompared, keywordsCompared, daysApart } = comparison;
  if (daysApart === null) {
    return scope === 'project'
      ? 'Movement shows once a keyword has been scanned on two different days.'
      : 'Movement shows once this keyword has a scan from an earlier day.';
  }
  const days = daysApart <= 1 ? 'a day' : `${daysApart} days`;
  const where = scope === 'project' ? `, in ${keywordsCompared} of ${scans.length} keywords` : '';
  return `Movement compares with about ${days} earlier: ${pinChecksCompared} pin checks made both times${where}.`;
}

function shortDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
