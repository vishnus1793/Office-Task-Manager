import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { Avatar } from '../ui';
const items = [['/dashboard','Dashboard'],['/projects','Projects'],['/normal','Normal'],['/tasks','My Tasks'],['/time','Time & Timer'],['/security','Security']];
export default function Sidebar({ isOpen, onClose }) {
  const { user, logout } = useAuth();
  const { dark, toggle } = useTheme();
  const navigate = useNavigate();
  return <>{isOpen && <button className="sidebar-overlay" aria-label="Close navigation" onClick={onClose}/>}<aside id="app-sidebar" className={`app-sidebar ${isOpen ? 'is-open' : ''}`}><div className="sidebar-brand"><span>T</span>Taskflow<button className="sidebar-close" aria-label="Close navigation" onClick={onClose}>×</button></div><nav aria-label="Main navigation">{(user?.role === 'admin' ? [...items.slice(0, 2), ['/admin/members','Members'], ...items.slice(2)] : items).map(([to,label]) => <NavLink key={to} to={to} onClick={onClose} className={({isActive}) => isActive ? 'nav-link active' : 'nav-link'}>{label}</NavLink>)}</nav><footer className="sidebar-footer"><div className="flex items-center gap-3"><Avatar user={user} size="sm"/><div className="min-w-0"><strong className="truncate">{user?.name}</strong><div className="text-xs text-surface-500">{user?.role}</div></div></div><button className="btn-secondary w-full" onClick={toggle}>{dark ? 'Light mode' : 'Dark mode'}</button><button className="btn-secondary w-full" onClick={() => { logout(); navigate('/login'); }}>Sign out</button></footer></aside></>;
}
