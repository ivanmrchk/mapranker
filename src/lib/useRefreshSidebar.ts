import { useOutletContext } from 'react-router-dom';

/** What AppLayout passes to the pages it shows. */
export interface AppLayoutContext {
  refreshSidebar: () => void;
}

/** For pages: call after changing projects or keywords, so the sidebar's lists stay current. */
export function useRefreshSidebar() {
  return useOutletContext<AppLayoutContext>().refreshSidebar;
}
