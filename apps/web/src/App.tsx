import { useState } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { api, auth, useAuth } from './api';
import { Dashboard } from './pages/Dashboard';
import { SignUp } from './pages/SignUp';
import { FieldTeam } from './pages/FieldTeam';
import { ResidentSim } from './pages/ResidentSim';
import { About } from './pages/About';

const links: [string, string][] = [['/', 'Coordinator'], ['/resident', 'Resident simulator'], ['/team/Team-A', 'Field team'], ['/signup', 'Sign up'], ['/about', 'How it works']];

export function Mark() {
  // Roll-call tick: a checked box, the product's one recurring mark.
  return <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden><rect x="1" y="1" width="20" height="20" fill="#fff" /><path d="M5.5 11.5l3.5 3.5 7.5-8" stroke="#000" strokeWidth="2.6" fill="none" strokeLinecap="square" /></svg>;
}

export function App() {
  const { token, user } = useAuth();
  const loc = useLocation();
  const publicPage = loc.pathname.startsWith('/signup') || loc.pathname.startsWith('/about');
  return (
    <div className="flex h-full flex-col">
      <nav className="flex h-12 shrink-0 items-stretch bg-ink text-paper" aria-label="Main">
        <span className="mr-6 flex items-center gap-2.5 pl-5 text-lg font-bold tracking-tight"><Mark />RollCall</span>
        {links.map(([to, label]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex items-center border-b-[3px] px-4 text-sm ${isActive ? 'border-paper font-bold' : 'border-transparent text-mist hover:text-paper'}`}>{label}</NavLink>
        ))}
        <span className="ml-auto flex items-center pr-4 text-xs text-mist">Synthetic demo data</span>
        {user && <button className="border-l border-graphite px-4 text-sm text-mist hover:text-paper" onClick={() => auth.set(null, null)}>Log out {user}</button>}
      </nav>
      <div className="min-h-0 flex-1 overflow-auto">
        {!token && !publicPage ? <Login /> : (
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/resident" element={<ResidentSim />} />
            <Route path="/team/:team" element={<FieldTeam />} />
            <Route path="/signup" element={<SignUp />} />
            <Route path="/about" element={<About />} />
          </Routes>
        )}
      </div>
    </div>
  );
}

function Login() {
  const [name, setName] = useState('Coordinator Sam');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const input = 'mt-1 block h-10 w-full rounded-sm border border-steel px-3';
  return (
    <form className="mx-auto mt-28 max-w-sm border border-rule bg-paper p-8" onSubmit={async (e) => {
      e.preventDefault();
      try { const r = await api<{ token: string; name: string }>('/login', { body: { name, password } }); auth.set(r.token, r.name); } catch (x) { setErr((x as Error).message); }
    }}>
      <h1 className="text-2xl font-bold tracking-tight">Log in to RollCall</h1>
      <p className="mt-1 text-sm text-steel">Coordinator access for this demo.</p>
      <label className="mt-6 block text-sm font-bold">Your name<input className={input} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="mt-4 block text-sm font-bold">Password<input type="password" className={input} value={password} onChange={(e) => setPassword(e.target.value)} autoFocus /></label>
      <p className="mt-2 text-xs text-steel">The password is <code>DEMO_LOGIN_PASSWORD</code> in <code>.env</code> (default: rollcall).</p>
      {err && <p role="alert" className="mt-3 border-l-4 border-ink pl-2 text-sm font-bold">{err}</p>}
      <button className="mt-6 h-10 w-full rounded-sm bg-ink font-bold text-paper hover:bg-graphite">Log in</button>
    </form>
  );
}
