import { useState } from 'react';
import Sidebar from './Sidebar';
export default function Layout({ children }) {
  const [open, setOpen] = useState(false);
  return <div className="app-shell"><Sidebar isOpen={open} onClose={() => setOpen(false)}/><main className="app-main"><header className="mobile-header"><button className="btn-secondary" aria-expanded={open} aria-controls="app-sidebar" onClick={() => setOpen(true)}>Menu</button><strong>Taskflow</strong></header><div className="app-content">{children}</div></main></div>;
}
