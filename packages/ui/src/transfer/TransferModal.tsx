import { bundleSessions, listedRootSessions, orderedChildrenOf, pickState, togglePick, type ID, type SessionMap, type StudyArchive } from '@branch/core';
import { ChevronRight, FileDown, FileText, FileUp, Folder, GitBranch, PenLine, X } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { actions, useApp, useAppShallow } from '../app/store';
import { Button, IconButton } from '../components/Button';
import { Modal } from '../components/Modal';
import { cn } from '../lib/cn';
import { Segmented } from '../settings/controls';
import { exportPicked, importPicked, readArchiveFile, type ImportOutcome } from './transfer';
import { t } from '../i18n';

/**
 * 내보내기 · 가져오기 팝업 (ADR-152). 학습(루트 세션)과 그 안의 세션을 체크해 zip 하나로 내보내고,
 * 가져온 zip에서도 학습·세션을 골라 한 번에 가져온다.
 */
export function TransferModal() {
  const open = useApp((s) => s.overlay === 'transfer');
  const close = () => actions().setOverlay('none');
  return (
    <Modal open={open} onClose={close} label={t('transfer.modal.label')} className="md:max-w-2xl" size="tall">
      {open && <TransferBody onClose={close} />}
    </Modal>
  );
}

type Tab = 'export' | 'import';
type Notice = { tone: 'ok' | 'error'; text: string } | null;

function useRunner() {
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    try {
      const text = await fn();
      setNotice(text ? { tone: 'ok', text } : null);
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  return { notice, setNotice, busy, run };
}

function TransferBody({ onClose }: { onClose(): void }) {
  const [tab, setTab] = useState<Tab>('export');
  return (
    <>
      <div className="flex h-13 shrink-0 items-center gap-2 border-b border-line px-4">
        <h2 className="min-w-0 flex-1 truncate text-[16px] font-semibold">{t('transfer.modal.label')}</h2>
        <IconButton label={t('transfer.modal.close')} onClick={onClose}>
          <X size={18} />
        </IconButton>
      </div>
      <div className="shrink-0 px-4 pt-3 md:px-5">
        <Segmented<Tab>
          value={tab}
          options={[
            ['export', t('transfer.modal.tabExport')],
            ['import', t('transfer.modal.tabImport')],
          ]}
          onChange={setTab}
        />
      </div>
      {tab === 'export' ? <ExportPane /> : <ImportPane onClose={onClose} />}
    </>
  );
}

function Footer({ notice, children }: { notice: Notice; children: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {notice && (
        <p role="status" className={cn('w-full text-[12.5px]', notice.tone === 'error' ? 'text-danger' : 'text-muted')}>
          {notice.text}
        </p>
      )}
      {children}
    </div>
  );
}

function PickSummary({ rootIds, picked }: { rootIds: readonly ID[]; picked: ReadonlySet<ID> }) {
  const roots = rootIds.filter((id) => picked.has(id)).length;
  return <span className="mr-auto text-[12.5px] text-muted">{t('transfer.modal.picked', { roots, count: picked.size })}</span>;
}

function ExportPane() {
  const sessions = useApp((s) => s.sessions);
  const rootIds = useAppShallow((s) => listedRootSessions(s.sessions, s.messages).map((r) => r.id));
  const [picked, setPicked] = useState<Set<ID>>(() => new Set());
  const { notice, busy, run } = useRunner();
  // 지워진 세션은 고른 목록에서 뺀다
  const live = useMemo(() => new Set([...picked].filter((id) => sessions[id])), [picked, sessions]);
  const all = () => {
    let next = new Set<ID>();
    for (const id of rootIds) next = togglePick(sessions, next, id, true);
    setPicked(next);
  };
  return (
    <>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 py-3 md:px-5">
        <p className="mb-2 text-[13px] text-muted">{t('transfer.modal.exportHint')}</p>
        {rootIds.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-[14px] text-muted">{t('transfer.modal.emptyExport')}</div>
        ) : (
          <>
            <SelectAllBar onAll={all} onNone={() => setPicked(new Set())} />
            <PickTree sessions={sessions} rootIds={rootIds} picked={live} onChange={setPicked} />
          </>
        )}
      </div>
      <Footer notice={notice}>
        <PickSummary rootIds={rootIds} picked={live} />
        <Button
          variant="primary"
          size="sm"
          icon={<FileDown size={14} />}
          disabled={busy || !rootIds.some((id) => live.has(id))}
          onClick={() => void run(() => exportPicked(rootIds, live))}
        >
          {t('transfer.modal.export')}
        </Button>
      </Footer>
    </>
  );
}

function ImportPane({ onClose }: { onClose(): void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; archive: StudyArchive } | null>(null);
  const [picked, setPicked] = useState<Set<ID>>(() => new Set());
  const [result, setResult] = useState<ImportOutcome | null>(null);
  const { notice, setNotice, busy, run } = useRunner();
  const sessions = useMemo(() => (file ? bundleSessions(file.archive.bundles) : {}), [file]);
  const rootIds = useMemo(() => file?.archive.bundles.map((b) => b.rootId) ?? [], [file]);
  const choose = () => input.current?.click();
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".zip,.json,application/zip,application/json"
        className="hidden"
        aria-label={t('transfer.modal.importFileLabel')}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setResult(null);
          void run(async () => {
            const archive = await readArchiveFile(f);
            setFile({ name: f.name, archive });
            setPicked(new Set(Object.keys(bundleSessions(archive.bundles))));
            return archive.skipped ? t('transfer.modal.fileSkipped', { count: archive.skipped }) : null;
          });
        }}
      />
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 py-3 md:px-5">
        {!file ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line px-4 py-8 text-center text-[14px] text-muted">
            <p>{t('transfer.modal.importHint')}</p>
            <Button variant="primary" size="sm" icon={<FileUp size={14} />} disabled={busy} onClick={choose}>
              {t('transfer.modal.pickFile')}
            </Button>
          </div>
        ) : (
          <>
            <p className="mb-2 truncate text-[13px] text-muted">{t('transfer.modal.fileInfo', { name: file.name, count: file.archive.bundles.length })}</p>
            <SelectAllBar onAll={() => setPicked(new Set(Object.keys(sessions)))} onNone={() => setPicked(new Set())} />
            <PickTree sessions={sessions} rootIds={rootIds} picked={picked} onChange={setPicked} />
            {result && (
              <ul className="mt-3 space-y-1 rounded-xl bg-surface-2/60 px-3 py-2 text-[12.5px]" data-testid="transfer-result">
                {result.lines.map((l, i) => (
                  <li key={i} className={l.tone === 'error' ? 'text-danger' : 'text-fg-2'}>
                    {l.text}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      <Footer notice={notice}>
        {file && <PickSummary rootIds={rootIds} picked={picked} />}
        {file && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={choose}>
            {t('transfer.modal.otherFile')}
          </Button>
        )}
        {result?.firstRootId && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              actions().openSession(result.firstRootId!, 'main');
              onClose();
            }}
          >
            {t('transfer.modal.open')}
          </Button>
        )}
        {file && (
          <Button
            variant="primary"
            size="sm"
            icon={<FileUp size={14} />}
            disabled={busy || !rootIds.some((id) => picked.has(id))}
            onClick={() =>
              void run(async () => {
                setNotice(null);
                const r = await importPicked(file.archive.bundles, picked);
                setResult(r);
                return t('transfer.modal.importDone', { ok: r.ok, total: r.total });
              })
            }
          >
            {t('transfer.modal.import')}
          </Button>
        )}
      </Footer>
    </>
  );
}

function SelectAllBar({ onAll, onNone }: { onAll(): void; onNone(): void }) {
  return (
    <div className="mb-1 flex gap-1">
      <Button size="sm" variant="ghost" onClick={onAll}>
        {t('transfer.modal.selectAll')}
      </Button>
      <Button size="sm" variant="ghost" onClick={onNone}>
        {t('transfer.modal.selectNone')}
      </Button>
    </div>
  );
}

interface TreeProps {
  sessions: SessionMap;
  picked: ReadonlySet<ID>;
  onChange(next: Set<ID>): void;
}

function PickTree({ rootIds, ...rest }: TreeProps & { rootIds: readonly ID[] }) {
  const [open, setOpen] = useState<ReadonlySet<ID>>(() => new Set());
  const toggleOpen = (id: ID) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <ul role="tree" aria-multiselectable className="space-y-0.5" data-testid="transfer-tree">
      {rootIds.map((id) => (
        <PickRow key={id} id={id} depth={0} open={open} onToggleOpen={toggleOpen} {...rest} />
      ))}
    </ul>
  );
}

function PickRow({ id, depth, open, onToggleOpen, sessions, picked, onChange }: TreeProps & { id: ID; depth: number; open: ReadonlySet<ID>; onToggleOpen(id: ID): void }) {
  const s = sessions[id];
  if (!s) return null;
  const kids = orderedChildrenOf(sessions, id);
  const state = pickState(sessions, picked, id);
  const expanded = open.has(id);
  const Icon = s.kind === 'page' ? FileText : s.kind === 'canvas' ? PenLine : depth === 0 ? Folder : GitBranch;
  return (
    <li role="treeitem" aria-selected={state === 'all'} aria-expanded={kids.length ? expanded : undefined}>
      <div className="flex h-9 items-center gap-1 rounded-md pr-2 hover:bg-surface-2/70" style={{ paddingLeft: `${Math.min(depth, 6) * 16}px` }}>
        <button
          type="button"
          aria-label={expanded ? t('transfer.modal.collapse') : t('transfer.modal.expand')}
          tabIndex={kids.length ? undefined : -1}
          onClick={() => onToggleOpen(id)}
          className={cn('grid size-6 shrink-0 place-items-center rounded text-muted hover:text-fg', !kids.length && 'invisible')}
        >
          <ChevronRight size={14} className={cn('transition-transform', expanded && 'rotate-90')} />
        </button>
        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-[13.5px]">
          <input
            type="checkbox"
            checked={state === 'all'}
            ref={(el) => {
              if (el) el.indeterminate = state === 'some';
            }}
            onChange={(e) => onChange(togglePick(sessions, picked, id, e.target.checked))}
            className="size-4 shrink-0 cursor-pointer accent-accent"
          />
          <Icon size={depth === 0 ? 15 : 14} className={cn('shrink-0', depth === 0 && !s.kind ? 'text-accent' : 'text-muted')} />
          <span className={cn('truncate', depth === 0 ? 'font-medium text-fg' : 'text-fg-2')}>{s.title}</span>
          {kids.length > 0 && <span className="shrink-0 text-[12px] text-muted">{descCount(sessions, id)}</span>}
        </label>
      </div>
      {expanded && kids.length > 0 && (
        <ul role="group" className="space-y-0.5">
          {kids.map((k) => (
            <PickRow key={k.id} id={k.id} depth={depth + 1} open={open} onToggleOpen={onToggleOpen} sessions={sessions} picked={picked} onChange={onChange} />
          ))}
        </ul>
      )}
    </li>
  );
}

function descCount(sessions: SessionMap, id: ID): number {
  let n = 0;
  const walk = (p: ID) => {
    for (const c of orderedChildrenOf(sessions, p)) {
      n++;
      walk(c.id);
    }
  };
  walk(id);
  return n;
}
