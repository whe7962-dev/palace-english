import { useEffect, useRef, useState } from 'react';
import { getAssessmentTargets } from '../../domain/assessmentGate';
import type { LearningSession } from '../../hooks/useLearningSession';
import { measureQuality } from '../../hooks/useRecorder';
import { listRecordings } from '../../storage/recordingStore';
import type { UnitManifest } from '../../types/course';
import { SecondaryButton } from '../shared/UiBits';

interface Props { manifest: UnitManifest; itemId: string; session: LearningSession; }

export function AssessmentSubmit({ manifest, itemId, session }: Props) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const active = session.view.mode === 'formal' && session.assessmentService.isConfigured();
  async function submit() {
    if (!active || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const request = getAssessmentTargets(manifest, itemId);
      if (!request) { setMessage('本条的评测目标待确认。'); return; }
      const rows = await listRecordings(itemId);
      const last = rows.filter(row => row.unitId === manifest.id).at(-1);
      if (!last) { setMessage('请先录下并保存这一条，再提交评测。'); return; }
      const quality = await measureQuality(last.blob);
      if (!alive.current) return;
      if (!quality.ok) { setMessage(quality.message ?? '请重录这一条。'); return; }
      const result = await session.assessmentService.assess({ ...request, audioBlob: last.blob });
      if (!alive.current) return;
      const decision = session.dispatch({
        type: request.targetType === 'expression' ? 'RECORD_EXPRESSION_RESULT' : 'RECORD_SHADOWING_RESULT',
        itemId, result,
      });
      setMessage(decision.applied ? '这一条已通过。' : decision.message);
    } catch {
      if (alive.current) setMessage('暂时无法完成本次评测。请保留录音，稍后再试。');
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  return <>
    <SecondaryButton data-testid="submit-assessment" disabled={!active || busy} onClick={() => void submit()}>
      {busy ? '评测中…' : '提交打分'}
    </SecondaryButton>
    <p role="status" className="muted">{message || (!active ? '可在本机录音和回听。正式评分尚未开启。' : '')}</p>
  </>;
}
