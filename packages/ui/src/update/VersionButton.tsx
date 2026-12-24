import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { pushNotice } from '../app/sync';
import { t } from '../i18n';
import { updateErrorText, updateReasonText } from './UpdateNotice';
import { updateActions, useUpdateState, useUpdateStore } from './updateStore';

const APP_VERSION = import.meta.env.VITE_APP_VERSION as string | undefined;

/** 사이드바 왼쪽 아래 버전 (ADR-153). 데스크톱은 누르면 업데이트를 확인하고, 웹은 글자만 보인다 */
export function VersionButton() {
  const state = useUpdateState();
  const [pending, setPending] = useState(false);
  const version = state?.currentVersion ?? APP_VERSION;
  const label = version ? `v${version}` : 'octobooks';

  if (!updateActions.available()) return <span data-app-version="" className="px-1.5 py-1 tabular-nums">{label}</span>;

  const busy = pending || state?.status === 'checking';

  const run = async () => {
    const now = useUpdateStore.getState().state;
    if (now?.mode === 'disabled') {
      pushNotice(updateReasonText(now.modeReason));
      return;
    }
    // 이미 받는 중이거나 받아 둔 업데이트가 있으면 다시 확인하지 않고 그 카드를 보여준다
    if (now?.status === 'downloading' || now?.status === 'downloaded' || now?.status === 'installing') {
      updateActions.showNotice();
      return;
    }
    setPending(true);
    try {
      await updateActions.check();
      const next = useUpdateStore.getState().state;
      if (next?.mode === 'disabled') pushNotice(updateReasonText(next.modeReason));
      else if (next?.error?.during === 'check') pushNotice(updateErrorText(next.error.kind));
      // 새 버전이 있으면 업데이트 카드가 스스로 뜬다
      else if (next?.status === 'up-to-date') pushNotice(t('update.settings.upToDate'));
    } catch {
      pushNotice(updateErrorText('unknown'));
    } finally {
      setPending(false);
    }
  };

  return (
    <button
      type="button"
      data-app-version=""
      onClick={() => void run()}
      disabled={busy}
      aria-label={`${label} · ${busy ? t('update.settings.checking') : t('update.settings.check')}`}
      title={busy ? t('update.settings.checking') : t('update.settings.check')}
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 tabular-nums transition-colors hover:bg-surface-2 hover:text-fg disabled:cursor-default"
    >
      {label}
      {busy && <Loader2 size={11} className="animate-spin" />}
    </button>
  );
}
