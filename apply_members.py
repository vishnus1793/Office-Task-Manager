#!/usr/bin/env python3
"""Apply admin member management feature to Taskflow's repository root."""
from pathlib import Path
import sys
root=Path.cwd()
required=['backend/server.js','frontend/src/App.jsx','frontend/src/components/ui/Sidebar.jsx']
for name in required:
    if not (root/name).is_file():
        sys.exit(f'Run from Office-Task-Manager-docker root; missing {name}')

def replace_once(name,old,new):
    path=root/name
    value=path.read_text()
    if new in value:
        print('ALREADY UPDATED',name)
        return
    if value.count(old)!=1:
        sys.exit(f'Expected exactly one match in {name}; found {value.count(old)}. No change to this file.')
    path.write_text(value.replace(old,new,1))
    print('UPDATED',name)

def add(name,content):
    target=root/name
    target.parent.mkdir(parents=True,exist_ok=True)
    if target.exists() and target.read_text()!=content:
        sys.exit(f'{name} already exists and differs. Back it up before applying.')
    target.write_text(content)
    print('ADDED',name)

add('backend/routes/admin.js',r'''const express = require('express');
const crypto = require('node:crypto');
const { Op } = require('sequelize');
const { sequelize, User, Project, ProjectMember } = require('../models');
const { verifyToken, checkRole } = require('../middleware/auth');
const { rateLimit } = require('express-rate-limit');

const router = express.Router();
const wrap = handler => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
router.use(verifyToken, checkRole('admin'));
router.use((req,res,next) => { res.set('Cache-Control', 'no-store'); next(); });
router.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 80, standardHeaders: true, legacyHeaders: false }));

const safeUser = user => ({ id: user.id, name: user.name, email: user.email, role: user.role, avatar: user.avatar });
const createPassword = () => crypto.randomBytes(24).toString('base64url') + '!7';

router.get('/members', wrap(async (req, res) => {
  const users = await User.findAll({
    attributes: ['id','name','email','role','avatar','createdAt'],
    order: [['createdAt','DESC']],
    limit: 500,
  });
  const links = await ProjectMember.findAll({
    attributes: ['userId','projectId','role'],
    include: [{ model: Project, as: 'project', attributes: ['id','name'] }],
  });
  res.json({ members: users.map(u => ({ ...u.toJSON(), projects: links.filter(m => m.userId === u.id)
    .map(m => ({ projectId: m.projectId, name: m.project?.name, role: m.role })) })) });
}));

router.get('/projects', wrap(async (req,res) => {
  const projects = await Project.findAll({ attributes: ['id','name'], order: [['name','ASC']], limit: 500 });
  res.json({ projects });
}));

// Creates a normal member account. The password is generated server-side and returned exactly once.
router.post('/members', wrap(async (req,res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const projectId = req.body?.projectId || null;
  if (name.length < 2 || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) {
    return res.status(400).json({ message: 'Provide a valid name and email address.' });
  }
  if (projectId && !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(projectId)) {
    return res.status(400).json({ message: 'Invalid project.' });
  }
  if (await User.findOne({ where: { email: { [Op.iLike]: email } } })) {
    return res.status(409).json({ message: 'An account already exists with that email. Assign it to a project instead.' });
  }
  if (projectId && !await Project.findByPk(projectId)) return res.status(404).json({ message: 'Project not found.' });
  const password = createPassword();
  let user;
  try {
    user = await sequelize.transaction(async transaction => {
      const created = await User.create({ name, email, password, role: 'member' }, { transaction });
      if (projectId) await ProjectMember.create({ userId: created.id, projectId, role: 'member' }, { transaction });
      return created;
    });
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') return res.status(409).json({message:'Email already registered.'});
    throw error;
  }
  res.status(201).json({ message: 'Member created.', member: safeUser(user), temporaryPassword: password });
}));

router.post('/members/:userId/projects', wrap(async (req,res) => {
  const member = await User.findByPk(req.params.userId);
  if (!member) return res.status(404).json({ message: 'Member not found.' });
  const projectId = req.body?.projectId;
  if (!projectId || !await Project.findByPk(projectId)) return res.status(404).json({ message: 'Project not found.' });
  const existing = await ProjectMember.findOne({ where: { userId: member.id, projectId } });
  if (existing) return res.status(409).json({ message: 'Already assigned to this project.' });
  await ProjectMember.create({userId: member.id, projectId, role: 'member'});
  res.status(201).json({ message: 'Member assigned.' });
}));

router.delete('/members/:userId/projects/:projectId', wrap(async (req,res) => {
  const { userId, projectId } = req.params;
  const project = await Project.findByPk(projectId);
  if (!project) return res.status(404).json({ message: 'Project not found.' });
  if (project.createdBy === userId) return res.status(400).json({ message: 'Cannot remove the project creator.' });
  const membership = await ProjectMember.findOne({ where: { userId, projectId } });
  if (!membership) return res.status(404).json({ message: 'Membership not found.' });
  if (membership.role === 'admin') {
    const admins = await ProjectMember.count({where: {projectId, role: 'admin'}});
    if (admins <= 1) return res.status(400).json({message:'Cannot remove the last project admin.'});
  }
  await membership.destroy();
  res.json({message:'Project access removed.'});
}));

// Replaces a member's lost temporary password; never reset another administrator's password.
router.post('/members/:userId/reset-password', wrap(async (req,res) => {
  const member = await User.findByPk(req.params.userId);
  if (!member) return res.status(404).json({message:'Member not found.'});
  if (member.role !== 'member') return res.status(403).json({message:'Administrator passwords cannot be reset here.'});
  const temporaryPassword = createPassword();
  await member.update({password: temporaryPassword});
  res.json({message:'Password reset.', temporaryPassword});
}));

module.exports = router;
''')

add('frontend/src/features/admin/MembersPage.jsx',r'''import { useEffect, useState } from 'react';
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
''')

add('frontend/src/features/admin/members.css',r'''.member-admin{max-width:1120px;margin:0 auto;display:flex;flex-direction:column;gap:22px}
.member-admin-header{display:flex;justify-content:space-between;align-items:center;gap:16px}
.member-admin-header h1{font-size:25px;font-weight:700;margin:0}
.member-admin-header p,.member-create p,.member-credentials p{color:var(--color-muted);font-size:13px;margin:5px 0 0}
.member-toolbar{display:flex;align-items:center;justify-content:space-between;gap:16px;color:var(--color-muted);font-size:13px}
.member-toolbar input{max-width:330px}
.member-list{display:grid;gap:12px}
.member-item{padding:20px;border-radius:14px;display:grid;grid-template-columns:minmax(200px,1fr) auto;gap:16px;align-items:center}
.member-identity{display:flex;align-items:center;gap:12px;min-width:0}
.member-identity strong,.member-identity span{display:block;overflow:hidden;text-overflow:ellipsis}
.member-identity span{font-size:12px;color:var(--color-muted);margin-top:4px}
.member-meta{display:flex;align-items:center;gap:12px;color:var(--color-muted);font-size:12px}
.member-role{border:1px solid var(--color-border);padding:5px 9px;border-radius:6px;text-transform:capitalize;color:var(--color-text)}
.member-projects{display:flex;flex-wrap:wrap;gap:7px;min-width:0}
.member-project-chip{border:1px solid var(--color-border);border-radius:7px;padding:6px 9px;font-size:12px;display:inline-flex;align-items:center;gap:8px}
.member-project-chip button{border:0;background:none;color:var(--color-muted);font-size:18px;line-height:12px;padding:0 1px}
.member-muted{font-size:12px;color:var(--color-muted)}
.member-actions{display:flex;gap:8px;justify-content:flex-end;align-items:center;flex-wrap:wrap}
.member-actions .input{width:auto;max-width:240px;padding:9px 12px}
.member-actions .btn-secondary,.member-actions .btn-primary{white-space:nowrap;padding:9px 12px;border-radius:8px}
.member-create,.member-credentials{padding:22px;border-radius:14px}
.member-create h2{font-size:17px;margin:0}
.member-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:18px 0}
.member-form-grid label,.member-credentials label{font-size:12px;font-weight:600;color:var(--color-muted)}
.member-form-grid .input,.member-credentials .input{margin-top:8px}
.member-credentials{border:1px solid var(--color-brand);background:var(--color-surface);display:grid;gap:12px}
.member-credentials .member-actions{justify-content:flex-start}
.member-empty{padding:36px;text-align:center;color:var(--color-muted)}
@media(max-width:760px){.member-admin-header,.member-toolbar{align-items:stretch;flex-direction:column}.member-toolbar input{max-width:none}.member-item{grid-template-columns:1fr}.member-meta{justify-content:flex-start}.member-actions{justify-content:flex-start}.member-form-grid{grid-template-columns:1fr}}
''')

replace_once('backend/server.js',"app.use('/api/normal', require('./routes/normal'));","app.use('/api/normal', require('./routes/normal'));\napp.use('/api/admin', require('./routes/admin'));")
replace_once('frontend/src/App.jsx',"import NormalPage from './components/tasks/NormalPage';","import NormalPage from './components/tasks/NormalPage';\nimport MembersPage from './features/admin/MembersPage';\nimport './features/admin/members.css';")
replace_once('frontend/src/App.jsx',"    <Route path=\"/projects\" element={<PrivateRoute><Layout><ProjectsPage /></Layout></PrivateRoute>} />","    <Route path=\"/projects\" element={<PrivateRoute><Layout><ProjectsPage /></Layout></PrivateRoute>} />\n    <Route path=\"/admin/members\" element={<PrivateRoute><Layout><MembersPage /></Layout></PrivateRoute>} />")
replace_once('frontend/src/components/ui/Sidebar.jsx',"const items = [['/dashboard','Dashboard'],['/projects','Projects'],['/normal','Normal'],['/tasks','My Tasks'],['/time','Time & Timer'],['/security','Security']];","const items = [['/dashboard','Dashboard'],['/projects','Projects'],['/normal','Normal'],['/tasks','My Tasks'],['/time','Time & Timer'],['/security','Security']];") if False else None
replace_once('frontend/src/components/ui/Sidebar.jsx',"{items.map(([to,label]) => <NavLink", "{(user?.role === 'admin' ? [...items.slice(0, 2), ['/admin/members','Members'], ...items.slice(2)] : items).map(([to,label]) => <NavLink")
print('Feature applied. Run frontend build and Docker compose validation.')
