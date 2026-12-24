import { isBookSession, type ID } from '@branch/core';
import { BookDown, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { headerButton, HEADER_ICON } from '../components/headerButton';
import { useApp } from '../app/store';
import { pushNotice } from '../app/sync';
import { exportBookPdf } from './exportBook';
import { t } from '../i18n';

/** /book 세션 헤더의 [책 PDF로 저장] (ADR-044) */
export function BookPdfButton({ sessionId, compact }: { sessionId: ID; compact?: boolean }) {
  const isBook = useApp((s) => isBookSession(s.messages[sessionId]));
  const streaming = useApp((s) => !!s.streaming[sessionId]);
  const [busy, setBusy] = useState(false);
  if (!isBook) return null;

  const run = async () => {
    setBusy(true);
    try {
      pushNotice(await exportBookPdf(sessionId));
    } catch (e) {
      pushNotice(e instanceof Error && e.message && e.message !== 'timeout' ? e.message : t('book.pdf.failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void run()}
      disabled={busy || streaming}
      aria-label={t('book.pdf.save')}
      title={streaming ? t('book.pdf.waitTitle') : t('book.pdf.saveTitle')}
      className={headerButton()}
    >
      {busy ? <Loader2 size={HEADER_ICON} className="animate-spin" /> : <BookDown size={HEADER_ICON} />}
      <span className={compact ? 'hidden' : 'hidden sm:inline'}>{t('book.pdf.label')}</span>
    </button>
  );
}
