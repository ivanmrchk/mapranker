import type { AllKeywordsRun } from '../types/project';

interface AllKeywordsRunControlsProps {
  allKeywordsRun: AllKeywordsRun | null;
  hasKeywords: boolean;
  isStarting: boolean;
  isStopping: boolean;
  onStart: () => void;
  onStop: () => void;
}

/** "Run All Keywords", or, while it's going, which keyword is being checked and a Stop button. */
export function AllKeywordsRunControls({
  allKeywordsRun,
  hasKeywords,
  isStarting,
  isStopping,
  onStart,
  onStop,
}: AllKeywordsRunControlsProps) {
  if (allKeywordsRun?.status !== 'Running') {
    return (
      <div className="flex flex-col items-end gap-1">
        <button
          type="button"
          onClick={onStart}
          disabled={isStarting || !hasKeywords}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
        >
          {isStarting ? 'Starting…' : 'Run All Keywords'}
        </button>
        {allKeywordsRun?.status === 'Stopped' && (
          <p className="max-w-sm text-right text-xs text-amber-700">
            The last run of all keywords stopped ({allKeywordsRun.keywordsDone} of{' '}
            {allKeywordsRun.keywordsTotal} done). {allKeywordsRun.stopReason}
          </p>
        )}
      </div>
    );
  }

  const { current, keywordsDone, keywordsTotal } = allKeywordsRun;
  const percent = current && current.pinsTotal > 0 ? (current.pinsChecked / current.pinsTotal) * 100 : 0;
  return (
    <div className="flex items-center gap-3">
      <div className="w-64">
        <div className="flex justify-between gap-2 text-xs text-gray-500">
          <span className="truncate">
            {isStopping
              ? 'Finishing the current pin…'
              : `Keyword ${Math.min(keywordsDone + 1, keywordsTotal)} of ${keywordsTotal}${current ? `: ${current.keywordText}` : ''}`}
          </span>
          {current && (
            <span className="whitespace-nowrap font-medium text-gray-700">
              {current.pinsChecked} / {current.pinsTotal}
            </span>
          )}
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-200">
          <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${percent}%` }} />
        </div>
      </div>
      <button
        type="button"
        onClick={onStop}
        disabled={isStopping}
        className="rounded-md border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isStopping ? 'Stopping…' : 'Stop'}
      </button>
    </div>
  );
}
