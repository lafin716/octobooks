import { t } from '../i18n';
import { remoteMode } from '../app/capabilities';
import { cn } from '../lib/cn';
import { Library } from 'lucide-react';
import { useState } from 'react';
import { headerButton, HEADER_ICON } from '../components/headerButton';
import type { ID } from '@branch/core';
import { knowledgeApi } from './api';
import { KnowledgeDialog } from './KnowledgeDialog';
import { useSessionKnowledge } from './sessionKnowledge';

/**
 * 세션 상단의 지식베이스 버튼 (ADR-107, ADR-113). 세션마다 여러 지식베이스를 고르고, 가지는 부모 설정을 물려받는다.
 * 원격 모드(웹·모바일)는 버튼이 보이고, 대화상자는 PC의 지식베이스를 sync RPC로 관리한다. PC가 구버전이면 업데이트를 안내한다.
 */
export function KnowledgeButton({ sessionId, compact }: { sessionId: ID; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const { ids, inherited, all } = useSessionKnowledge(sessionId);
  const linked = all || ids.length > 0;
  if (!remoteMode && !knowledgeApi()) return null;
  const label = t('knowledge.button.title');
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        data-knowledge-button=""
        data-linked={linked ? '' : undefined}
        data-inherited={linked && inherited ? '' : undefined}
        data-all={all ? '' : undefined}
        onClick={() => setOpen(true)}
        className={headerButton('default', 'relative')}
      >
        <Library size={HEADER_ICON} />
        <span className={cn(compact ? 'hidden' : 'hidden sm:inline')}>{t('knowledge.button.label')}</span>
        {linked && <span aria-hidden className="absolute top-1 left-5 size-2 rounded-full bg-accent ring-2 ring-surface" />}
      </button>
      <KnowledgeDialog open={open} onClose={() => setOpen(false)} sessionId={sessionId} />
    </>
  );
}
