import { Fragment, useState } from 'react';
import type { CodeforcesSection, ProgressMap, SolutionMap } from '../types';
import {
  codeforcesProblemId,
  getCodeforcesRatingClass,
  getMainRoadmapUrl,
  hasSavedSolution,
} from '../lib/roadmap';
import { CollapsibleContent, RoadmapHeaderButton } from './RoadmapHeaderButton';
import { SolutionButton, StatusCheckboxCell } from './RoadmapCells';

interface RoadmapCpProps {
  data: CodeforcesSection[];
  progress: ProgressMap;
  solutions: SolutionMap;
  syncingIds: Set<string>;
  onOpenSolution: (topicId: string, questionTitle: string) => void;
  onProgressChange: (topicId: string, checked: boolean) => void;
  onSwitchToDsa: () => void;
}

export function RoadmapCp({
  data,
  progress,
  solutions,
  syncingIds,
  onOpenSolution,
  onProgressChange,
  onSwitchToDsa,
}: RoadmapCpProps) {
  const [openSections, setOpenSections] = useState<Set<number>>(() => new Set());
  const [selectedSection, setSelectedSection] = useState<number | null>(null);

  const totalProblems = data.reduce((sum, section) => sum + section.problems.length, 0);
  const completedProblems = data.reduce(
    (sum, section) =>
      sum +
      section.problems.filter((problem) => progress[codeforcesProblemId(problem)]).length,
    0,
  );
  const percentage = totalProblems > 0 ? (completedProblems / totalProblems) * 100 : 0;
  const displayPercentage =
    percentage > 0 && percentage < 10 ? percentage.toFixed(1) : String(Math.round(percentage));
  const hasExpanded = openSections.size > 0;

  const toggleAll = () => {
    if (!hasExpanded) {
      setOpenSections(new Set(data.map((_, index) => index)));
    } else {
      setOpenSections(new Set());
    }
  };

  return (
    <>
      <div className="roadmap-header">
        <h1>Codeforces DSA Master Roadmap</h1>
        <button type="button" id="toggle-all" className="toggle-all-btn" onClick={toggleAll}>
          {hasExpanded ? 'Collapse all' : 'Expand all'}
        </button>
      </div>

      <p className="cf-subtitle">
        {totalProblems} curated Codeforces problems across {data.length} topics ·{' '}
        <a
          className="cf-back-link"
          href={getMainRoadmapUrl()}
          onClick={(event) => {
            if (
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            ) {
              return;
            }
            event.preventDefault();
            onSwitchToDsa();
          }}
        >
          ← Back to DSA sheet
        </a>
      </p>

      <div className="cf-summary" id="cf-summary">
        <span className="cf-summary-count">
          {completedProblems} / {totalProblems} solved
        </span>
        <div
          className="cf-summary-bar"
          role="progressbar"
          aria-label="Codeforces roadmap progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(percentage)}
        >
          <span className="cf-summary-fill" style={{ width: `${percentage}%` }} />
        </div>
        <span className="cf-summary-percent">{displayPercentage}%</span>
      </div>

      {data.map((section, sectionIndex) => {
        const total = section.problems.length;
        const completed = section.problems.filter(
          (problem) => progress[codeforcesProblemId(problem)],
        ).length;
        const sectionPercentage = total > 0 ? (completed / total) * 100 : 0;
        const isComplete = total > 0 && completed === total;
        const isOpen = openSections.has(sectionIndex);
        const sectionClass = [
          'collapsible',
          isComplete ? 'completed' : '',
          isOpen ? 'active' : '',
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <Fragment key={`${sectionIndex}-${section.title}`}>
            <RoadmapHeaderButton
              index={sectionIndex}
              className={sectionClass}
              progressWidth={sectionPercentage}
              cfSection={section.title}
              selected={selectedSection === sectionIndex}
              onClick={() => {
                setSelectedSection(sectionIndex);
                setOpenSections((previous) => {
                  const next = new Set(previous);
                  if (next.has(sectionIndex)) next.delete(sectionIndex);
                  else next.add(sectionIndex);
                  return next;
                });
              }}
            >
              <span className="collapsible-title">{section.title}</span>
              <span className="progress-counter">
                {completed}/{total}
              </span>
            </RoadmapHeaderButton>

            <CollapsibleContent open={isOpen} className="content">
              <div className="table-container">
                <table className="cf-table">
                  <thead>
                    <tr>
                      <th>Problem</th>
                      <th>Rating</th>
                      <th title="Saved in this browser">Solution</th>
                      <th>Done</th>
                    </tr>
                  </thead>
                  <tbody>
                    {section.problems.map((problem) => {
                      const problemId = codeforcesProblemId(problem);
                      const isCompleted = Boolean(progress[problemId]);
                      const questionTitle = `${problem.code} — ${problem.title}`;
                      const ratingClass = getCodeforcesRatingClass(problem.rating);

                      return (
                        <tr
                          key={problemId}
                          className={isCompleted ? 'completed' : ''}
                          data-topic-id={problemId}
                        >
                          <td className="topic-cell" title={questionTitle}>
                            <div className="topic-title">
                              <a
                                className="cf-problem-link"
                                href={problem.url}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <span className="cf-code">{problem.code}</span>
                                {problem.title}
                              </a>
                            </div>
                          </td>
                          <td className="cf-rating-cell">
                            <span className={`cf-rating ${ratingClass}`}>{problem.rating}</span>
                          </td>
                          <SolutionButton
                            topicId={problemId}
                            questionTitle={questionTitle}
                            hasSolution={hasSavedSolution(solutions[problemId])}
                            onOpenSolution={onOpenSolution}
                          />
                          <StatusCheckboxCell
                            topicId={problemId}
                            checked={isCompleted}
                            disabled={syncingIds.has(problemId)}
                            onChange={(checked) => onProgressChange(problemId, checked)}
                          />
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CollapsibleContent>
          </Fragment>
        );
      })}
    </>
  );
}
