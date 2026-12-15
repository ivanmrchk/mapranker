import { useCallback, useState } from 'react';
import { Outlet } from 'react-router-dom';
import type { AppLayoutContext } from '../lib/useRefreshSidebar';
import { Sidebar } from './Sidebar';

/** The sidebar beside every page. */
export function AppLayout() {
  // Bumped by pages after they add, rename or delete projects or keywords, so the sidebar re-reads them.
  const [sidebarVersion, setSidebarVersion] = useState(0);
  const refreshSidebar = useCallback(() => setSidebarVersion((v) => v + 1), []);

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar reloadKey={sidebarVersion} />
      <main className="min-w-0 flex-1">
        <Outlet context={{ refreshSidebar } satisfies AppLayoutContext} />
      </main>
    </div>
  );
}
