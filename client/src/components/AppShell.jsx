import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { Button, Icon, Loading } from './ui.jsx';

const NavigationContext = createContext(null);
export function useNavigate() { return useContext(NavigationContext); }

export function AppRouter({ children }) {
  const [pathname, setPathname] = useState(window.location.pathname || '/');
  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname || '/');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const navigate = useMemo(() => (path, options = {}) => {
    if (options.replace) window.history.replaceState({}, '', path);
    else window.history.pushState({}, '', path);
    setPathname(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);
  return <NavigationContext.Provider value={{ pathname, navigate }}>{children}</NavigationContext.Provider>;
}

const sections = [
  { label: 'Workspace', links: [['/dashboard', 'Home', 'home'], ['/assessment', 'Assessment', 'assessment'], ['/workouts', 'Workouts', 'workout'], ['/injuries', 'Safety profile', 'profile'], ['/running', 'Running', 'running'], ['/yoga', 'Yoga', 'yoga']] },
  { label: 'Wellbeing', links: [['/nutrition', 'Nutrition', 'nutrition'], ['/progress', 'Progress', 'progress'], ['/coach', 'Fitness Coach', 'workout'], ['/recommendations', 'AI recommendations', 'recommendations'], ['/fitness-report', 'Fitness report', 'report']] },
  { label: 'Explore', links: [['/vision', 'Vision AI', 'vision'], ['/leaderboard', 'Leaderboard', 'leaderboard'], ['/achievements', 'Achievements', 'achievement'], ['/products', 'Products', 'products'], ['/cart', 'Cart', 'cart']] },
];

const routeTitles = Object.fromEntries(sections.flatMap(({ links }) => links.map(([to, label]) => [to, label])));

export function AppLink({ to, children, className = '', ...props }) {
  const { navigate } = useNavigate();
  const callerClick = props.onClick;
  return <a href={to} className={className} {...props} onClick={(event) => { callerClick?.(event); if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); navigate(to); } }}>{children}</a>;
}

export function AppShell({ children }) {
  const { user, logout } = useAuth();
  const { pathname } = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  return <div className="app-frame">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <aside id="primary-navigation" className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`} aria-label="Main navigation" aria-hidden={!menuOpen && window.innerWidth <= 850} inert={!menuOpen && window.innerWidth <= 850}>
      <AppLink to="/dashboard" className="brand-lockup" onClick={() => setMenuOpen(false)}><span className="brand-mark">A</span><span><strong>AegisFit AI</strong><small>PERSONAL FITNESS</small></span></AppLink>
      <div className="sidebar-user"><span className="avatar">{user?.name?.trim()?.[0]?.toUpperCase() ?? 'A'}</span><span><strong>{user?.name ?? 'Member'}</strong><small>Personal workspace</small></span></div>
      <nav className="nav-groups">{sections.map((section) => <div className="nav-group" key={section.label}><p>{section.label}</p>{section.links.map(([to, label, icon]) => <AppLink key={to} to={to} className={`nav-link ${pathname === to ? 'nav-link-active' : ''}`} aria-current={pathname === to ? 'page' : undefined} onClick={() => setMenuOpen(false)}><Icon name={icon} size={17}/><span>{label}</span></AppLink>)}</div>)}</nav>
      <div className="sidebar-footer"><AppLink to="/profile" className={`nav-link ${pathname === '/profile' ? 'nav-link-active' : ''}`} aria-current={pathname === '/profile' ? 'page' : undefined} onClick={() => setMenuOpen(false)}><Icon name="profile" size={17}/><span>Profile</span></AppLink><Button variant="ghost" className="sidebar-logout" onClick={async () => { await logout(); setMenuOpen(false); window.history.replaceState({}, '', '/login'); window.dispatchEvent(new PopStateEvent('popstate')); }}><Icon name="logout" size={17}/>Log out</Button><small>Safety rules are project-defined.</small></div>
    </aside>
    {menuOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
    <div className="app-column">
      <header className="topbar"><button className="mobile-menu-button" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-controls="primary-navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}><span className="sr-only">{menuOpen ? 'Close navigation' : 'Open navigation'}</span><span aria-hidden="true">{menuOpen ? '×' : '☰'}</span></button><div className="breadcrumb"><span>Workspace</span><b>/</b><strong>{routeTitles[pathname] ?? 'Profile'}</strong></div><div className="topbar-actions"><span className="topbar-avatar"><span className="avatar">{user?.name?.trim()?.[0]?.toUpperCase() ?? 'A'}</span><span><strong>{user?.name ?? 'Member'}</strong><small>{user?.email}</small></span></span></div></header>
      <main className="main-content" id="main-content" tabIndex="-1">{children}</main>
      <footer className="app-footer"><span>AegisFit AI <span aria-hidden="true">·</span> fitness planning workspace</span><span>Information only — not medical advice</span></footer>
    </div>
  </div>;
}

export function Protected({ children }) {
  const { user, loading } = useAuth();
  const { navigate } = useNavigate();
  useEffect(() => { if (!loading && !user) navigate('/login', { replace: true }); }, [loading, user, navigate]);
  if (loading) return <Loading label="Checking your secure session…" />;
  if (!user) return null;
  return <AppShell>{children}</AppShell>;
}
