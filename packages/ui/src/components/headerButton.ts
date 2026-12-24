import { cn } from '../lib/cn';

/** 세션 헤더 안 아이콘 크기 (ADR-154) */
export const HEADER_ICON = 16;

const TONE = {
  default: 'text-fg-2 hover:bg-surface-2 hover:text-fg',
  accent: 'bg-accent-soft text-accent hover:brightness-95',
  anchor: 'bg-anchor/50 text-anchor-line hover:bg-anchor',
};

/** 세션 헤더 버튼 모양 (ADR-154). IconButton size="sm"과 높이·모서리·색이 같고, 글자가 없으면 32px 정사각형이다 */
export function headerButton(tone: keyof typeof TONE = 'default', className?: string): string {
  return cn(
    'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 text-[12.5px] font-medium whitespace-nowrap transition-colors select-none disabled:opacity-40',
    TONE[tone],
    className,
  );
}
