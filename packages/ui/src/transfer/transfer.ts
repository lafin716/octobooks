import {
  STUDY_LIMITS,
  buildStudyArchive,
  collectStudy,
  readStudyArchive,
  studyArchiveFileName,
  subsetStudyBundle,
  type ID,
  type StudyArchive,
  type StudyBundle,
} from '@branch/core';
import { actions } from '../app/store';
import { syncClient } from '../app/sync';
import { saveBytesFile } from '../lib/download';
import { t } from '../i18n';

/** 여러 학습·세션을 골라 한 번에 내보내기·가져오기 (ADR-152, 꾸러미 형식은 ADR-043) */

const LOAD_TIMEOUT_MS = 20_000;

/** 가져오기 실패 코드(내부 id) → 안내 문구. 렌더 시점에 번역한다 */
function importFailMessages(): Record<string, string> {
  return {
    offline: t('transfer.importFail.offline'),
    timeout: t('transfer.importFail.timeout'),
    conflict: t('transfer.importFail.conflict'),
    forbidden: t('transfer.importFail.forbidden'),
    invalid: t('transfer.importFail.invalid'),
    'rate-limit': t('transfer.importFail.rateLimit'),
  };
}

/** 원격 기기: 고른 세션의 메시지를 PC에서 받아 올 때까지 기다린다. PC 앱은 바로 끝난다 */
async function loadMessages(ids: readonly ID[]): Promise<void> {
  const c = syncClient;
  if (!c) return;
  const missing = () => ids.filter((id) => !c.state.getState().loaded[id]);
  if (!missing().length) return;
  if (c.state.getState().status !== 'online') throw new Error(importFailMessages().offline);
  for (const id of missing()) c.ensureMessages(id);
  await new Promise<void>((resolve, reject) => {
    let unsub = () => {};
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      unsub();
      if (err) reject(err);
      else resolve();
    };
    const timer = setTimeout(() => finish(new Error(t('transfer.study.loadTimeout'))), LOAD_TIMEOUT_MS);
    unsub = c.state.subscribe((s) => {
      if (s.status !== 'online') finish(new Error(importFailMessages().offline));
      else if (!missing().length) finish();
    });
    if (!missing().length) finish();
  });
}

/** 고른 학습·세션을 zip 하나로 저장한다. 안내 문구를 돌려준다 */
export async function exportPicked(rootIds: readonly ID[], picked: ReadonlySet<ID>): Promise<string> {
  const ids = [...picked].filter((id) => actions().sessions[id]);
  await loadMessages(ids);
  const bundles: StudyBundle[] = [];
  for (const rootId of rootIds) {
    if (!picked.has(rootId)) continue;
    const full = collectStudy(actions(), rootId);
    const sub = full && subsetStudyBundle(full, picked);
    if (sub) bundles.push(sub);
  }
  if (!bundles.length) throw new Error(t('transfer.study.notFound'));
  await saveBytesFile(studyArchiveFileName(bundles), buildStudyArchive(bundles), 'application/zip');
  return t('transfer.modal.exported', { count: bundles.length });
}

export async function readArchiveFile(file: File): Promise<StudyArchive> {
  if (file.size > STUDY_LIMITS.unzipBytes) throw new Error(t('transfer.study.tooBig'));
  return readStudyArchive(new Uint8Array(await file.arrayBuffer()));
}

export interface ImportOutcome {
  lines: { tone: 'ok' | 'error'; text: string }[];
  ok: number;
  total: number;
  /** 처음으로 가져온 학습 (열기 버튼) */
  firstRootId: ID | null;
}

/** 꾸러미마다 고른 세션만 가져온다. 하나가 실패해도 나머지는 계속한다 */
export async function importPicked(bundles: readonly StudyBundle[], picked: ReadonlySet<ID>): Promise<ImportOutcome> {
  const out: ImportOutcome = { lines: [], ok: 0, total: 0, firstRootId: null };
  for (const full of bundles) {
    const bundle = subsetStudyBundle(full, picked);
    if (!bundle) continue;
    out.total++;
    const title = bundle.title;
    try {
      if (syncClient) {
        try {
          await syncClient.importStudy(bundle);
        } catch (e) {
          const code = e instanceof Error ? e.message : '';
          throw new Error(importFailMessages()[code] ?? t('transfer.study.importFailPc'), { cause: e });
        }
        out.lines.push({ tone: 'ok', text: t('transfer.modal.importedPc', { title }) });
      } else {
        const r = actions().importStudy(bundle);
        const parts = [
          t('transfer.study.partAdded', { count: r.added }),
          t('transfer.study.partUpdated', { count: r.updated }),
          t('transfer.study.partKept', { count: r.kept }),
          ...(r.skipped ? [t('transfer.study.partSkipped', { count: r.skipped })] : []),
        ];
        out.lines.push({ tone: 'ok', text: t('transfer.modal.importedLocal', { title, parts: parts.join(' · ') }) });
      }
      out.ok++;
      out.firstRootId ??= bundle.rootId;
    } catch (e) {
      out.lines.push({ tone: 'error', text: t('transfer.modal.importFailed', { title, error: e instanceof Error ? e.message : String(e) }) });
    }
  }
  return out;
}
