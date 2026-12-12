import { IssueSubjectContainer } from './IssueSubjectContainer';
import { statusKind } from '../../shared/workflow';
import { statusLead } from '../view-models/menuLeads';
import { useEffect, useState } from 'react';
import type { CommandResult } from '../../shared/commands';
import type { IssueStatus } from '../../shared/data/models';
import { runCommand } from '../hooks/useCommands';
import { menuOrigin } from '../hooks/menuHost';
import { useContextMenu } from '../hooks/useContextMenu';
import { useStore } from '../hooks/useStore';
import { PlaybookRunPresenter } from '../presenters/PlaybookRunPresenter';
import { playbookRunView } from '../view-models/playbookRun';
import { offByDefault, runSummary } from '../../shared/playbooks';
import type { PlaybookRunRequest } from '../view-models/dialogRequests';
import { errorMessage } from '../../shared/errors';

type Plan = CommandResult<'playbooks.plan'>;

/**
 * A playbook's run dialog (docs/plans/playbooks.md › Playbooks): its plan
 * on the issue (`playbooks.plan`), the optional steps to tick and the
 * statuses to pick, then `playbooks.run`. With nothing to choose, it runs at
 * once; how it went is a toast.
 */
export function PlaybookRunContainer({
  request,
  onClose,
}: {
  request: PlaybookRunRequest;
  onClose: () => void;
}) {
  const playbook = useStore('playbooks').find((one) => one.id === request.id);
  const openMenu = useContextMenu();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const [statuses, setStatuses] = useState<Record<string, IssueStatus>>({});
  const [remember, setRemember] = useState(true);

  const run = async (
    planned: Plan,
    unticked: ReadonlySet<string>,
    picked: Record<string, IssueStatus>,
  ) => {
    onClose();
    const result = await runCommand('playbooks.run', {
      id: request.id,
      keys: [planned.key],
      skip: [...unticked],
      statuses: Object.fromEntries(
        Object.entries(picked).map(([step, status]) => [step, status.id]),
      ),
      remember,
    });
    if (result) {
      void runCommand('app.toast', {
        message: runSummary(playbook?.name ?? 'Playbook', result.runs),
      });
    }
  };

  useEffect(() => {
    let live = true;
    void runCommand('playbooks.plan', request).then(
      (planned) => {
        if (!live || !planned) return;
        const initial = new Set(offByDefault(planned));
        // Nothing to choose: run it.
        const choosing =
          planned.steps.some((step) => step.optional && !step.skip) ||
          Object.values(planned.moves).some((move) => !move.statusId);
        if (!choosing) void run(planned, initial, {});
        else {
          setSkip(initial);
          setPlan(planned);
        }
      },
      (error: unknown) => {
        onClose();
        void runCommand('app.toast', {
          message: errorMessage(error),
        });
      },
    );
    return () => {
      live = false;
    };
    // oxlint-disable-next-line react/exhaustive-deps -- planned once, as the dialog opens: planning again could run the playbook twice
  }, []);

  if (!plan || !playbook) return null;
  const view = playbookRunView(plan, { skip, statuses, remember });
  return (
    <PlaybookRunPresenter
      title={playbook.name}
      subject={<IssueSubjectContainer issueKey={plan.key} />}
      steps={view.steps}
      stepsState={view.stepsState}
      picks={view.picks.map((pick) => ({
        ...pick,
        onPick: () =>
          void openMenu(
            pick.choices.map((status) => ({
              label: status.name,
              lead: statusLead(statusKind(status)),
              checked: statuses[pick.stepId]?.id === status.id,
              run: () =>
                setStatuses((now) => ({ ...now, [pick.stepId]: status })),
            })),
            menuOrigin(),
            { label: pick.label },
          ),
      }))}
      remember={view.remember}
      runLabel={view.runLabel}
      canRun={view.canRun}
      onToggle={(id, checked) =>
        setSkip((now) => {
          const next = new Set(now);
          if (checked) next.delete(id);
          else next.add(id);
          return next;
        })
      }
      onRemember={setRemember}
      onRun={() => void run(plan, skip, statuses)}
      onCancel={onClose}
    />
  );
}
