import { useState } from 'react';
import { useFetch, useDebounce } from '../../hooks';
import { Avatar, Spinner, EmptyState } from '../ui';
import { formatDate, statusConfig, priorityConfig, isOverdue } from '../../utils';
import EditTaskModal from './EditTaskModal';
import ReminderCountdown from '../../features/reminders/ReminderCountdown';

const TaskRow = ({ task, onEdit }) => {
  const sc = statusConfig[task.status];
  const pc = priorityConfig[task.priority];
  const over = isOverdue(task.dueDate, task.status);

  return (
    <div
      onClick={() => onEdit(task)}
      className="task-line px-4 py-3.5 hover:bg-surface-50 dark:hover:bg-surface-700/30 transition-colors cursor-pointer group"
    >
      <span className={`w-2 h-2 rounded-full ${sc.dot} shrink-0`} />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-surface-900 dark:text-white truncate group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors">
          {task.title}
        </p>
        <p className="text-xs text-surface-400 mt-0.5">{task.project?.name}</p>
        {task.reminderAt && task.status !== 'done' && <ReminderCountdown at={task.reminderAt} />}
      </div>
      <span className={`badge text-xs task-status ${sc.color}`}>{sc.label}</span>
      <span className={`badge text-xs task-priority ${pc.color}`}>{pc.label}</span>
      {task.dueDate ? (
        <span className={`text-xs task-date ${over ? 'text-red-500 font-medium' : 'text-surface-400'}`}>
          {over ? '⚠ ' : ''}{formatDate(task.dueDate)}
        </span>
      ) : <span className="w-24 task-date" />}
      {task.assignee ? <Avatar user={task.assignee} size="sm" /> : <div className="w-7 h-7" />}
    </div>
  );
};

const TasksPage = () => {
  const [filters, setFilters] = useState({ status: '', priority: '', assignedTo: '' });
  const [search, setSearch] = useState('');
  const [editTask, setEditTask] = useState(null);
  const debouncedSearch = useDebounce(search);

  const params = new URLSearchParams();
  if (filters.status) params.set('status', filters.status);
  if (filters.priority) params.set('priority', filters.priority);
  if (filters.assignedTo) params.set('assignedTo', filters.assignedTo);
  if (debouncedSearch) params.set('search', debouncedSearch);

  const { data, loading, refetch } = useFetch(`/tasks?${params.toString()}`);
  const tasks = data?.tasks || [];

  const setFilter = (k, v) =>
    setFilters((f) => ({ ...f, [k]: f[k] === v ? '' : v }));

  const FilterBtn = ({ label, field, value, active }) => (
    <button aria-pressed={active} onClick={() => setFilter(field, value)}
      className={active ? 'btn-primary' : 'btn-secondary'}>
      {label}
    </button>
  );

  return (
    <div className="space-y-6 ">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-display font-bold text-surface-900 dark:text-white">
          My Tasks
        </h1>
        <p className="text-sm text-surface-500 dark:text-surface-400 mt-0.5">
          {data?.pagination?.total ?? 0} tasks across all projects
        </p>
      </div>

      {/* 🔥 FILTERS */}
      <div className="task-filters">

        {/* Search */}
        <div className="relative">
          <input
            className="input w-56"
            placeholder="Search tasks..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* Status */}
        <div className="flex items-center gap-2">

          <FilterBtn label="To Do" field="status" value="todo" active={filters.status === 'todo'} />
          <FilterBtn label="In Progress" field="status" value="in_progress" active={filters.status === 'in_progress'} />
          <FilterBtn label="Done" field="status" value="done" active={filters.status === 'done'} />
        </div>

        <label className="flex items-center gap-2 text-sm">Priority
          <select className="input" value={filters.priority} onChange={e => setFilters(f => ({ ...f, priority: e.target.value }))}>
            <option value="">All priorities</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
          </select>
        </label>

        {/* Assigned */}
        <div className="flex items-center gap-2">

          <FilterBtn label="Assigned to me" field="assignedTo" value="me" active={filters.assignedTo === 'me'} />
        </div>

        {/* Clear */}
        {(filters.status || filters.assignedTo || filters.priority || search) && (
          <button
            onClick={() => {
              setFilters({ status: '', priority: '', assignedTo: '' });
              setSearch('');
            }}
            className="text-sm px-3 py-2 rounded-lg border  hover:bg-surface-100 dark:hover:bg-surface-800"
            style={{
              borderColor: 'var(--color-border)',
              color: 'var(--color-muted)'
            }}
          >
            Clear filters
          </button>
        )}
      </div>

      {/* TASK LIST */}
      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner size="lg" />
        </div>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon="✅"
          title="No tasks found"
          description="No tasks match your current filters."
        />
      ) : (
        <div className="card divide-y divide-surface-100 dark:divide-surface-700">
          {/* Header */}
          <div className="task-line px-4 py-2.5 bg-surface-50 dark:bg-surface-800/50 rounded-t-2xl">
            <div className="w-2" />
            <p className="flex-1 text-xs font-semibold text-surface-500 uppercase">Task</p>
            <p className="text-xs font-semibold text-surface-500 w-20 task-status">Status</p>
            <p className="text-xs font-semibold text-surface-500 w-20 task-priority">Priority</p>
            <p className="text-xs font-semibold text-surface-500 w-24 task-date">Due Date</p>
            <p className="text-xs font-semibold text-surface-500">User</p>
          </div>

          {tasks.map((task) => (
            <TaskRow key={task.id} task={task} onEdit={setEditTask} />
          ))}
        </div>
      )}

      {editTask && (
        <EditTaskModal
          open={!!editTask}
          task={editTask}
          onClose={() => setEditTask(null)}
          isAdmin={false}
          onUpdated={() => {
            setEditTask(null);
            refetch();
          }}
        />
      )}
    </div>
  );
};

export default TasksPage;