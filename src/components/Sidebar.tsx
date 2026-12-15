import { Link, NavLink, useParams } from 'react-router-dom';
import type { ActiveRun, Project, ProjectDetail, ProjectStatus } from '../types/project';
import { useApiData } from '../lib/useApiData';
import { useActiveRun } from '../lib/useActiveRun';

const STATUS_DOT_STYLES: Record<ProjectStatus, string> = {
  Active: 'bg-blue-600',
  Paused: 'bg-gray-400',
  Inactive: 'bg-gray-200',
};

/** Projects to switch between, the open project's keywords, and the run in progress. */
export function Sidebar({ reloadKey }: { reloadKey: number }) {
  const { id: openProjectId, keywordId: openKeywordId } = useParams<{ id: string; keywordId: string }>();
  const projects = useApiData<Project[]>('/api/projects', reloadKey);
  const openProject = useApiData<ProjectDetail>(openProjectId ? `/api/projects/${openProjectId}` : null, reloadKey);
  const { activeRun, error: activeRunError } = useActiveRun();

  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-gray-200 bg-white">
      <Link to="/" className="px-5 pt-6 pb-4 text-lg font-bold text-gray-900">
        Map Ranker
      </Link>

      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `block rounded-md px-2 py-1.5 text-sm font-semibold ${
              isActive ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-100'
            }`
          }
        >
          All Projects
        </NavLink>

        <p className="mt-5 mb-1 px-2 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Projects</p>
        {projects.error && <p className="px-2 text-xs text-red-600">Couldn't load projects: {projects.error}</p>}
        <ul>
          {projects.data?.map((project) => (
            <li key={project.id}>
              <ProjectLink project={project} isOpen={project.id === openProjectId} />
              {project.id === openProjectId && (
                <KeywordLinks
                  project={openProject.data}
                  error={openProject.error}
                  openKeywordId={openKeywordId ?? null}
                  activeRun={activeRun}
                />
              )}
            </li>
          ))}
        </ul>
      </nav>

      <RunStatus activeRun={activeRun} error={activeRunError} />
    </aside>
  );
}

function ProjectLink({ project, isOpen }: { project: Project; isOpen: boolean }) {
  return (
    <NavLink
      to={`/projects/${project.id}`}
      end
      className={({ isActive }) =>
        `flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
          isActive ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-100'
        } ${isOpen ? 'font-semibold text-gray-900' : 'text-gray-700'}`
      }
    >
      <span
        title={project.status}
        className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT_STYLES[project.status]}`}
      />
      <span className="truncate" title={project.name}>
        {project.name}
      </span>
    </NavLink>
  );
}

function KeywordLinks({
  project,
  error,
  openKeywordId,
  activeRun,
}: {
  project: ProjectDetail | null;
  error: string | null;
  openKeywordId: string | null;
  activeRun: ActiveRun | null;
}) {
  if (error) return <p className="py-1 pl-6 text-xs text-red-600">Couldn't load keywords: {error}</p>;
  if (!project) return <p className="py-1 pl-6 text-xs text-gray-400">Loading…</p>;
  if (project.keywords.length === 0) return <p className="py-1 pl-6 text-xs text-gray-400">No keywords yet</p>;

  return (
    <ul className="mb-1 ml-3 border-l border-gray-200 pl-2">
      {project.keywords.map((keyword) => (
        <li key={keyword.id}>
          <Link
            to={`/projects/${project.id}/keywords/${keyword.id}/map`}
            className={`flex items-center gap-2 rounded-md px-2 py-1 text-[13px] ${
              keyword.id === openKeywordId ? 'bg-blue-50 font-semibold text-blue-700' : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            <span className="truncate" title={keyword.text}>
              {keyword.text}
            </span>
            {activeRun?.keywordId === keyword.id && <RunningDot />}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function RunStatus({ activeRun, error }: { activeRun: ActiveRun | null; error: string | null }) {
  return (
    <div className="border-t border-gray-200 px-5 py-4 text-sm">
      {error ? (
        <p className="text-red-600">{error}</p>
      ) : activeRun ? (
        <Link
          to={`/projects/${activeRun.projectId}/keywords/${activeRun.keywordId}/map`}
          className="block rounded-md hover:text-blue-700"
        >
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-blue-600">
            <RunningDot /> Running
          </span>
          <span className="mt-1 block truncate font-semibold text-gray-900">{activeRun.keywordText}</span>
          <span className="block truncate text-xs text-gray-500">{activeRun.projectName}</span>
          <ProgressBar done={activeRun.pinsChecked} total={activeRun.pinsTotal} />
        </Link>
      ) : (
        <p className="text-gray-400">No run in progress</p>
      )}
    </div>
  );
}

function ProgressBar({ done, total }: { done: number; total: number }) {
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <span className="mt-2 block">
      <span className="block h-1.5 overflow-hidden rounded-full bg-gray-100">
        <span className="block h-full rounded-full bg-blue-600" style={{ width: `${percent}%` }} />
      </span>
      <span className="mt-1 block text-xs text-gray-500">
        {done} / {total} pins
      </span>
    </span>
  );
}

function RunningDot() {
  return <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-blue-600" />;
}
