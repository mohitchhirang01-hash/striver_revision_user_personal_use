import { Fragment, useState } from 'react';
import type { A2ZStep, ProgressMap, SolutionMap } from '../types';
import { getDifficultyClass, getTopicTags, hasSavedSolution } from '../lib/roadmap';
import { CollapsibleContent, RoadmapHeaderButton } from './RoadmapHeaderButton';
import { LinkCell, SolutionButton, StatusCheckboxCell } from './RoadmapCells';

interface RoadmapDsaProps {
  data: A2ZStep[];
  progress: ProgressMap;
  solutions: SolutionMap;
  syncingIds: Set<string>;
  onOpenSolution: (topicId: string, questionTitle: string) => void;
  onProgressChange: (topicId: string, checked: boolean) => void;
}

const subStepKey = (stepNo: number, subStepNo: number) => `${stepNo}:${subStepNo}`;

export function RoadmapDsa({
  data,
  progress,
  solutions,
  syncingIds,
  onOpenSolution,
  onProgressChange,
}: RoadmapDsaProps) {
  const [openSteps, setOpenSteps] = useState<Set<number>>(() => new Set());
  const [openSubSteps, setOpenSubSteps] = useState<Set<string>>(() => new Set());
  const [selectedStep, setSelectedStep] = useState<number | null>(null);
  const [selectedSubs, setSelectedSubs] = useState<Record<number, number>>({});

  const hasExpanded = openSteps.size > 0 || openSubSteps.size > 0;

  const toggleAll = () => {
    if (!hasExpanded) {
      setOpenSteps(new Set(data.map((step) => step.step_no)));
      const allSubs = new Set<string>();
      data.forEach((step) => {
        (step.sub_steps || []).forEach((subStep) => {
          allSubs.add(subStepKey(step.step_no, subStep.sub_step_no));
        });
      });
      setOpenSubSteps(allSubs);
    } else {
      setOpenSteps(new Set());
      setOpenSubSteps(new Set());
    }
  };

  return (
    <>
      <div className="roadmap-header">
        <h1>DSA Sheet</h1>
        <button type="button" id="toggle-all" className="toggle-all-btn" onClick={toggleAll}>
          {hasExpanded ? 'Collapse all' : 'Expand all'}
        </button>
      </div>

      {data.map((step, stepIndex) => {
        let totalStepTopics = 0;
        let completedStepTopics = 0;

        const subStepElements = (step.sub_steps || []).map((subStep, subIndex) => {
          const totalSubStepTopics = subStep.topics.length;
          const completedSubStepTopics = subStep.topics.filter((topic) => progress[topic.id]).length;
          const isSubStepComplete =
            totalSubStepTopics > 0 && completedSubStepTopics === totalSubStepTopics;
          const subStepPercentage =
            totalSubStepTopics > 0 ? (completedSubStepTopics / totalSubStepTopics) * 100 : 0;
          totalStepTopics += totalSubStepTopics;
          completedStepTopics += completedSubStepTopics;

          const key = subStepKey(step.step_no, subStep.sub_step_no);
          const isOpen = openSubSteps.has(key);
          const isSelected = selectedSubs[step.step_no] === subStep.sub_step_no;

          const subStepClass = [
            'sub-collapsible',
            isSubStepComplete ? 'completed' : '',
            isOpen ? 'active' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <Fragment key={key}>
              <RoadmapHeaderButton
                index={subIndex}
                className={subStepClass}
                progressWidth={subStepPercentage}
                stepNo={step.step_no}
                subStepNo={subStep.sub_step_no}
                selected={isSelected}
                onClick={() => {
                  setSelectedSubs((previous) => ({
                    ...previous,
                    [step.step_no]: subStep.sub_step_no,
                  }));
                  setOpenSubSteps((previous) => {
                    const next = new Set(previous);
                    if (next.has(key)) next.delete(key);
                    else next.add(key);
                    return next;
                  });
                }}
              >
                <span className="collapsible-title">
                  {subStep.sub_step_no}. {subStep.sub_step_title.replace(/\n/g, ' ')}
                </span>
                <span className="progress-counter">
                  {completedSubStepTopics}/{totalSubStepTopics}
                </span>
              </RoadmapHeaderButton>

              <CollapsibleContent open={isOpen} className="sub-content">
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Topic</th>
                        <th title="Blog">BLOG</th>
                        <th title="YouTube">YT</th>
                        <th title="LeetCode">LC</th>
                        <th title="GeeksForGeeks">GFG</th>
                        <th title="CodingNinjas">CN</th>
                        <th title="TakeUForward+">TUF</th>
                        <th title="Saved in this browser">Solution</th>
                        <th>Done</th>
                      </tr>
                    </thead>
                    <tbody>
                      {subStep.topics.map((topic) => {
                        const isCompleted = Boolean(progress[topic.id]);
                        const difficultyClass = getDifficultyClass(topic.difficulty);
                        const tags = getTopicTags(topic);
                        const rowClass = [
                          difficultyClass,
                          isCompleted ? 'completed' : '',
                        ]
                          .filter(Boolean)
                          .join(' ');

                        return (
                          <tr key={topic.id} className={rowClass} data-topic-id={topic.id}>
                            <td className="topic-cell" title={tags}>
                              <div className="topic-title">{topic.question_title}</div>
                            </td>
                            <LinkCell url={topic.post_link} label="BLOG" />
                            <LinkCell url={topic.yt_link} label="YT" />
                            <LinkCell url={topic.lc_link} label="LC" />
                            <LinkCell url={topic.gfg_link} label="GFG" />
                            <LinkCell url={topic.cs_link} label="CN" />
                            <LinkCell url={topic.plus_link} label="TUF" />
                            <SolutionButton
                              topicId={topic.id}
                              questionTitle={topic.question_title}
                              hasSolution={hasSavedSolution(solutions[topic.id])}
                              onOpenSolution={onOpenSolution}
                            />
                            <StatusCheckboxCell
                              topicId={topic.id}
                              checked={isCompleted}
                              disabled={syncingIds.has(topic.id)}
                              onChange={(checked) => onProgressChange(topic.id, checked)}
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
        });

        const isStepComplete =
          totalStepTopics > 0 && completedStepTopics === totalStepTopics;
        const stepPercentage =
          totalStepTopics > 0 ? (completedStepTopics / totalStepTopics) * 100 : 0;
        const isStepOpen = openSteps.has(step.step_no);
        const stepClass = [
          'collapsible',
          isStepComplete ? 'completed' : '',
          isStepOpen ? 'active' : '',
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <Fragment key={step.step_no}>
            <RoadmapHeaderButton
              index={stepIndex}
              className={stepClass}
              progressWidth={stepPercentage}
              stepNo={step.step_no}
              selected={selectedStep === step.step_no}
              onClick={() => {
                setSelectedStep(step.step_no);
                setOpenSteps((previous) => {
                  const next = new Set(previous);
                  if (next.has(step.step_no)) next.delete(step.step_no);
                  else next.add(step.step_no);
                  return next;
                });
              }}
            >
              <span className="collapsible-title">
                Step {step.step_no}: {step.step_title}
              </span>
              <span className="progress-counter">
                {completedStepTopics}/{totalStepTopics}
              </span>
            </RoadmapHeaderButton>

            <CollapsibleContent open={isStepOpen} className="content">
              {subStepElements}
            </CollapsibleContent>
          </Fragment>
        );
      })}
    </>
  );
}
