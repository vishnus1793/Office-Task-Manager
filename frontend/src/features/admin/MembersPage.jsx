import { useEffect, useState } from 'react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { useAuth } from '../../contexts/AuthContext';
import { Avatar, Spinner } from '../../components/ui';

export default function MembersPage() {
  const { user } = useAuth();
  const [members, setMembers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({name:'',email:'',projectId:''});
  const [credentials, setCredentials] = useState(null);
  const [selection, setSelection] = useState({});
  const [showCreate, setShowCreate] = useState(false);

  const refresh = async () => {
    const [memberResponse, projectResponse] = await Promise.all([
      api.get('/admin/members'), api.get('/admin/projects')
    ]);
    setMembers(memberResponse.data.members);
    setProjects(projectResponse.data.projects);
  };
  useEffect(() => {
    refresh().catch(err => toast.error(err.response?.data?.message || 'Unable to load members'))
      .finally(() => setLoading(false));
  }, []);
  const run = async action => {
    setBusy(true);
    try { await action(); await refresh(); }
    catch(err) { toast.error(err.response?.data?.message || 'Request failed'); }
    finally { setBusy(false); }
  };
  const create = async event => {
    event.preventDefault();
    await run(async () => {
      const {data} = await api.post('/admin/members', form);
      setCredentials({email:data.member.email,password:data.temporaryPassword});
      setForm({name:'',email:'',projectId:''});
      setShowCreate(false);
      toast.success('Member created');
    });
  };
  const addToProject = member => {
    if (!selection[member.id]) return;
    run(async () => {
      await api.post(`/admin/members/${member.id}/projects`, {projectId:selection[member.id]});
      toast.success('Project access granted');
      setSelection(previous => ({...previous,[member.id]:''}));
    });
  };
  const removeFromProject = (member, project) => {
    if (!window.confirm(`Remove ${member.name} from ${project.name}?`)) return;
    run(async () => {
      await api.delete(`/admin/members/${member.id}/projects/${project.projectId}`);
      toast.success('Project access removed');
    });
  };
  const resetPassword = member => {
    if (!window.confirm(`Reset the password for ${member.email}? This immediately invalidates their old password.`)) return;
    run(async () => {
      const {data} = await api.post(`/admin/members/${member.id}/reset-password`);
      setCredentials({email:member.email,password:data.temporaryPassword});
    });
  };
  if (user?.role !== 'admin') return <p role="alert">Only administrators can manage members.</p>;
  const visible = members.filter(m => `${m.name} ${m.email}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <div className="member-admin">
      <div className="member-admin-header">
        <div><h1>Members</h1><p>Manage accounts and project access.</p></div>
        <button className="btn-primary" onClick={() => setShowCreate(!showCreate)} disabled={busy}>
          {showCreate ? 'Cancel' : '+ Add member'}
        </button>
      </div>
      {credentials && <section className="member-credentials" role="status">
        <div><strong>Account credentials — shown only once</strong><p>Share securely. This password will not be displayed again. Ask the member to change it promptly.</p></div>
        <label>Email<input readOnly className="input" value={credentials.email}/></label>
        <label>Temporary password<input readOnly className="input" value={credentials.password}/></label>
        <div className="member-actions">
          <button className="btn-secondary" onClick={() => navigator.clipboard?.writeText(credentials.password).then(() => toast.success('Password copied')).catch(() => toast.error('Unable to copy'))}>Copy password</button>
          <button className="btn-primary" onClick={() => setCredentials(null)}>I've saved it</button>
        </div>
      </section>}
      {showCreate && <form className="card member-create" onSubmit={create}>
        <h2>Create member account</h2>
        <p>A secure temporary password is generated automatically. You can assign the member to a project now or later.</p>
        <div className="member-form-grid">
          <label>Full name<input className="input" minLength={2} maxLength={100} required value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Team member"/></label>
          <label>Email<input className="input" type="email" required value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="person@company.com"/></label>
          <label>Assign to project (optional)<select className="input" value={form.projectId} onChange={e=>setForm({...form,projectId:e.target.value})}>
            <option value="">No project yet</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
          </select></label>
        </div>
        <button type="submit" disabled={busy} className="btn-primary">Create member</button>
      </form>}
      <div className="member-toolbar">
        <span>{members.length} account{members.length===1?'':'s'}</span>
        <input aria-label="Search members" className="input" placeholder="Search by name or email" value={search} onChange={e=>setSearch(e.target.value)}/>
      </div>
      {loading ? <Spinner/> : <div className="member-list">
        {visible.length===0 ? <div className="card member-empty">No members found.</div> : visible.map(m=>
          <section key={m.id} className="card member-item">
            <div className="member-identity"><Avatar user={m} size="md"/><div><strong>{m.name}</strong><span>{m.email}</span></div></div>
            <div className="member-meta"><span className="member-role">{m.role}</span><span>{m.projects.length} project{m.projects.length===1?'':'s'}</span></div>
            <div className="member-projects">
              {m.projects.map(p=><span className="member-project-chip" key={p.projectId}>{p.name} · {p.role}
                <button aria-label={`Remove ${m.name} from ${p.name}`} disabled={busy} onClick={()=>removeFromProject(m,p)}>×</button>
              </span>)}
              {m.projects.length===0&&<span className="member-muted">No project access</span>}
            </div>
            <div className="member-actions">
              <select aria-label={`Project for ${m.name}`} className="input" value={selection[m.id]||''} onChange={e=>setSelection({...selection,[m.id]:e.target.value})}>
                <option value="">Select project</option>
                {projects.filter(p=>!m.projects.some(mp=>mp.projectId===p.id)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <button className="btn-secondary" disabled={busy||!selection[m.id]} onClick={()=>addToProject(m)}>Assign</button>
              {m.role==='member'&&<button className="btn-secondary" disabled={busy} onClick={()=>resetPassword(m)}>Reset password</button>}
            </div>
          </section>
        )}
      </div>}
    </div>
  );
}
