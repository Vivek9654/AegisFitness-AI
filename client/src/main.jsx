import React, { Component, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthProvider, useAuth } from './auth/AuthContext.jsx';
import { AppRouter, AppShell, Protected, useNavigate } from './components/AppShell.jsx';
import { Loading } from './components/ui.jsx';
import { LoginPage, RegisterPage } from './pages/AuthPages.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { AssessmentPage, ProfilePage } from './pages/AssessmentProfilePages.jsx';
import { InjuriesPage, WorkoutPage } from './pages/WorkoutInjuryPages.jsx';
import { NutritionPage, ProgressPage } from './pages/NutritionProgressPages.jsx';
import { RecommendationsPage } from './pages/RecommendationsPage.jsx';
import { CartPage, ProductsPage } from './pages/CommercePages.jsx';
import { VisionPage } from './pages/VisionPage.jsx';
import { AchievementsPage, FitnessReportPage, LeaderboardPage, RunningPage, YogaPage } from './pages/FitnessPages.jsx';
import { CoachPage } from './pages/CoachPage.jsx';
import './styles.css';

const protectedPages = {
  '/dashboard': DashboardPage,
  '/assessment': AssessmentPage,
  '/profile': ProfilePage,
  '/workouts': WorkoutPage,
  '/injuries': InjuriesPage,
  '/nutrition': NutritionPage,
  '/progress': ProgressPage,
  '/recommendations': RecommendationsPage,
  '/coach': CoachPage,
  '/products': ProductsPage,
  '/cart': CartPage,
  '/vision': VisionPage,
  '/running': RunningPage,
  '/yoga': YogaPage,
  '/leaderboard': LeaderboardPage,
  '/achievements': AchievementsPage,
  '/fitness-report': FitnessReportPage,
};

function AuthOnly({ children }) {
  const { user, loading } = useAuth(); const { navigate } = useNavigate();
  useEffect(() => { if (!loading && user) navigate('/dashboard', { replace: true }); }, [loading, user, navigate]);
  if (loading) return <Loading label="Checking your secure session…"/>;
  if (user) return null;
  return children;
}

function RouteView() {
  const { pathname, navigate } = useNavigate(); const { user, loading } = useAuth();
  useEffect(() => {
    if (loading) return;
    if (pathname === '/') navigate(user ? '/dashboard' : '/login', { replace: true });
    else if (!protectedPages[pathname] && !['/login', '/register'].includes(pathname)) navigate(user ? '/dashboard' : '/login', { replace: true });
  }, [loading, pathname, user, navigate]);
  if (pathname === '/login') return <AuthOnly><LoginPage/></AuthOnly>;
  if (pathname === '/register') return <AuthOnly><RegisterPage/></AuthOnly>;
  const Page = protectedPages[pathname];
  if (!Page) return <Loading label="Opening AegisFit…"/>;
  return <Protected><Page/></Protected>;
}

class AppErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.error('Frontend rendering error:', error?.name ?? 'Error'); }
  render() { if (this.state.failed) return <main className="fatal-error"><div><p className="eyebrow">AegisFit</p><h1>That page could not be displayed.</h1><p>Refresh the page. Your saved account and records have not been changed by this display error.</p><button className="button button-primary" onClick={() => window.location.reload()}>Refresh application</button></div></main>; return this.props.children; }
}

createRoot(document.getElementById('root')).render(<React.StrictMode><AppErrorBoundary><AuthProvider><AppRouter><RouteView/></AppRouter></AuthProvider></AppErrorBoundary></React.StrictMode>);
