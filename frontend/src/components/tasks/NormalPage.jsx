import { useState } from 'react';
import { useFetch } from '../../hooks';
import { Spinner } from '../ui';
import TaskBoard from './TaskBoard';
import CreateTaskModal from './CreateTaskModal';

export default function NormalPage() {
  const [creating, setCreating] = useState(false);
  const { data, loading, error, refetch } = useFetch('/normal');
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Normal</h1>
          <p className="text-sm text-surface-500">Private tasks outside projects</p>
        </div>
        <button className="btn-primary" onClick={() => setCreating(true)}>+ Add Task</button>
      </div>
      {error ? <p role="alert">{error}</p> : loading ? <Spinner /> :
        <TaskBoard personal isAdmin tasks={data?.tasks || []} onUpdate={refetch} />}
      {creating && <CreateTaskModal personal open onClose={() => setCreating(false)}
        onCreated={() => { setCreating(false); refetch(); }} />}
    </div>
  );
}
