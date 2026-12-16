import { PLATFORM_LOGOS } from '../lib/roadmap';
import type { LinkLabel } from '../types';
import { SolutionIcon } from './SolutionIcon';

export function LinkCell({ url, label }: { url: string | null; label: LinkLabel }) {
  if (url) {
    return (
      <td className="link-cell">
        <a href={url} target="_blank" rel="noopener noreferrer" title={label}>
          <img src={PLATFORM_LOGOS[label]} alt={label} />
        </a>
      </td>
    );
  }
  return <td className="na-cell">-</td>;
}

interface SolutionButtonProps {
  topicId: string;
  questionTitle: string;
  hasSolution: boolean;
  onOpenSolution: (topicId: string, questionTitle: string) => void;
}

export function SolutionButton({
  topicId,
  questionTitle,
  hasSolution,
  onOpenSolution,
}: SolutionButtonProps) {
  const action = hasSolution ? 'Edit saved solution and remarks' : 'Add solution and remarks';
  const ariaLabel = `${hasSolution ? 'Edit saved solution and remarks for' : 'Add solution and remarks for'} ${questionTitle}`;

  return (
    <td className="solution-cell">
      <button
        type="button"
        className={`solution-btn${hasSolution ? ' has-solution' : ''}`}
        data-solution-id={topicId}
        data-question-title={questionTitle}
        title={action}
        aria-label={ariaLabel}
        onClick={() => onOpenSolution(topicId, questionTitle)}
      >
        <SolutionIcon />
      </button>
    </td>
  );
}

interface StatusCheckboxCellProps {
  topicId: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}

export function StatusCheckboxCell({
  topicId,
  checked,
  disabled,
  onChange,
}: StatusCheckboxCellProps) {
  return (
    <td
      className="status-cell"
      onClick={(event) => {
        if (event.target === event.currentTarget && !disabled) {
          onChange(!checked);
        }
      }}
    >
      <input
        type="checkbox"
        className="status-checkbox"
        data-id={topicId}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </td>
  );
}
