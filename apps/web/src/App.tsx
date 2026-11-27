import { useState } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { api, auth, useAuth } from './api';
import { Dashboard } from './pages/Dashboard';
import { SignUp } from './pages/SignUp';
import { FieldTeam } from './pages/FieldTeam';
import { ResidentSim } from './pages/ResidentSim';
import { About } from './pages/About';

const links: [string, string][] = [['/', 'Coordinator'], ['/resident', 'Resident Simulator'], ['/team/Team-A', 'Field Team'], ['/signup', 'Sign up'], ['/about', 'How it works']];

export function App() {
  const { token, user } = useAuth();
  const loc = useLocation();
  const publicPage = loc.pathname.startsWith('/signup') || loc.pathname.startsWith('/about');
  return (
    <div className="flex h-full flex-col">
      <nav className="flex items-center gap-1 bg-slate-900 px-3 text-white" aria-label="Main">
        <span className="mr-4 py-2 text-lg font-bold tracking-tight"><span className="text-red-400">●</span> RollCall</span>
        {links.map(([to, label]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `rounded px-3 py-1.5 text-sm font-semibold ${isActive ? 'bg-white text-slate-900' : 'hover:bg-slate-700'}`}>{label}</NavLink>
        ))}
        <span className="ml-auto text-xs text-slate-300">All data synthetic · demo</span>
        {user && <button className="ml-3 rounded px-2 py-1 text-sm hover:bg-slate-700" onClick={() => auth.set(null, null)}>{user} · Log out</button>}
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
  return (
    <form className="mx-auto mt-24 max-w-sm space-y-3 rounded-lg border border-slate-300 bg-white p-6" onSubmit={async (e) => {
      e.preventDefault();
      try { const r = await api<{ token: string; name: string }>('/login', { body: { name, password } }); auth.set(r.token, r.name); } catch (x) { setErr((x as Error).message); }
    }}>
      <h1 className="text-2xl font-bold">Demo login</h1>
      <label className="block font-semibold">Your name<input className="mt-1 block w-full rounded border border-slate-400 px-2 py-1" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="block font-semibold">Password<input type="password" className="mt-1 block w-full rounded border border-slate-400 px-2 py-1" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus /></label>
      <p className="text-sm text-slate-600">Demo password is in <code>.env</code> (<code>DEMO_LOGIN_PASSWORD</code>, default “rollcall”).</p>
      {err && <p role="alert" className="text-red-800">{err}</p>}
      <button className="w-full rounded bg-blue-700 py-2 font-bold text-white">Log in</button>
    </form>
  );
}
