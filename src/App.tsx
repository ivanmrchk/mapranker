import { BrowserRouter, Route, Routes, useParams } from 'react-router-dom';
import { ProjectsPage } from './components/ProjectsPage';
import { ProjectDetailPage } from './components/ProjectDetailPage';
import { KeywordMapPage } from './components/KeywordMapPage';
import { AppLayout } from './components/AppLayout';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<ProjectsPage />} />
          <Route path="/projects/:id" element={<ProjectRoute />} />
          <Route path="/projects/:id/keywords/:keywordId/map" element={<KeywordMapRoute />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

// The sidebar switches projects and keywords without leaving the page. A page's state (the
// selected run, pin edits, a run's progress) belongs to one project or keyword, so each one
// gets a fresh page rather than carrying the previous one's state over.
function ProjectRoute() {
  const { id } = useParams();
  return <ProjectDetailPage key={id} />;
}

function KeywordMapRoute() {
  const { keywordId } = useParams();
  return <KeywordMapPage key={keywordId} />;
}

export default App;
