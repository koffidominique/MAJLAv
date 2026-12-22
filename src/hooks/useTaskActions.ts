import { generateId, sanitizeText } from '../utils/format';
import type { ERPDatabase, Station } from '../types';
import type { AppPermissions } from '../lib/permissions';
import type { AppActions, FireToast } from './appDeps';
import { useAlertDialog } from '../components/ui/AlertDialogProvider';

/** Daily tasks: toggle, add, delete, urgent-stack completion. */
export interface TaskActionsDeps {
  db: ERPDatabase;
  activeStation: Station | null;
  permissions: AppPermissions;
  updateOperations: AppActions['updateOperations'];
  fireToast: FireToast;
}

export function useTaskActions(deps: TaskActionsDeps) {
  const { confirm } = useAlertDialog();
  const {
    db,
    activeStation,
    permissions,
    updateOperations,
    fireToast,
  } = deps;
const handleToggleTask = (taskId: string) => {
  const task = db.tasks.find((t) => t.id === taskId);
  updateOperations((operations) => ({
    ...operations,
    tasks: operations.tasks.map((t) =>
      t.id === taskId
        ? {
            ...t,
            completed: !t.completed,
            completedAt: !t.completed ? new Date().toISOString() : undefined,
          }
        : t
    ),
  }));
  if (task && !task.completed) {
    fireToast('Tâche accomplie !', task.title, 'success');
  }
};

const handleAddTask = (title: string, kind: 'urgent' | 'routine') => {
  if (!activeStation) return;
  updateOperations((operations) => ({
    ...operations,
    tasks: [
      {
        id: generateId('tsk'),
        stationId: activeStation.id,
        title: sanitizeText(title, 120),
        description:
          kind === 'urgent'
            ? 'Tâche prioritaire ajoutée pour suivi immédiat.'
            : 'Routine quotidienne ajoutée par la direction.',
        kind,
        completed: false,
        icon: kind === 'urgent' ? 'clock' : 'sparkles',
      },
      ...operations.tasks,
    ],
  }));
  fireToast('Nouvelle tâche ajoutée', kind === 'urgent' ? 'Classée en urgente.' : 'Classée en habituelle.', 'info');
};

  const handleDeleteTask = async (taskId: string) => {
    const task = db.tasks.find((item) => item.id === taskId);
    if (!task || !activeStation || task.stationId !== activeStation.id || !permissions.canManageTeam) return;
    if (!await confirm({
      title: 'Supprimer cette tâche ?',
      description: `La tâche « ${task.title} » sera supprimée de la station.`,
      confirmLabel: 'Supprimer la tâche',
      variant: 'destructive',
    })) return;
    updateOperations((operations) => ({
      ...operations,
      tasks: operations.tasks.filter((item) => item.id !== taskId),
    }));
    fireToast('Tâche supprimée', task.title, 'info');
  };

const handleCompleteTask = (taskId: string) => {
  const task = db.tasks.find((t) => t.id === taskId);
  const nowIso = new Date().toISOString();
  updateOperations((operations) => ({
    ...operations,
    tasks: operations.tasks.map((t) =>
      t.id === taskId
        ? { ...t, completed: true, completedAt: nowIso }
        : t
    ),
  }));
  if (task) {
    fireToast('Tâche urgente validée !', task.title, 'success');
  }
};

  return {
    handleToggleTask,
    handleAddTask,
    handleDeleteTask,
    handleCompleteTask,
  };
}
