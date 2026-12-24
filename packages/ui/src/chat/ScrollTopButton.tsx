import { ArrowUp } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useBreakpoint } from '../app/useBreakpoint';
import { cn } from '../lib/cn';
import { t } from '../i18n';

/** 이만큼 내려가면 버튼이 보인다 (px) */
const SHOW_AFTER = 240;
/** 내비게이션 툴바와 버튼 사이 간격 (px) */
const DOCK_GAP = 8;
/** 가운데 아래 '응답 중' 버튼(ChatPanel): 반폭과, 이 영역 바닥에서 버튼 위끝까지의 높이 (px) */
const RESPONDING_HALF_W = 26;
const RESPONDING_H = 30;

export interface ScrollTopButtonProps {
  scrollRef: RefObject<HTMLElement | null>;
  /** 오른쪽 가장자리에 붙은 툴바 — 아래쪽에서 겹치면 버튼이 왼쪽으로 비킨다. y는 0(위)~1(아래) */
  dock?: { w: number; h: number; y: number } | null;
  /** 응답이 이어지는 중. 바로 옮기고(부드럽게 올리면 바닥 따라가기가 다시 켜질 수 있다), 좁으면 '응답 중' 버튼 위로 비킨다 */
  responding?: boolean;
  /** 부드럽게 움직이지 않고 바로 옮긴다 */
  instant?: boolean;
  onJump?: () => void;
  className?: string;
}

/** 세션 오른쪽 아래의 [맨 위로] (ADR-153). 스크롤 영역을 감싼 relative 상자 안에 둔다 */
export function ScrollTopButton({ scrollRef, dock, responding, instant, onJump, className }: ScrollTopButtonProps) {
  const size = useBreakpoint() === 'mobile' ? 40 : 32;
  const area = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const read = () => {
      setShown(root.scrollTop > SHOW_AFTER);
      const w = area.current?.clientWidth ?? 0;
      const h = area.current?.clientHeight ?? 0;
      setBox((p) => (p.w === w && p.h === h ? p : { w, h }));
    };
    read();
    root.addEventListener('scroll', read, { passive: true });
    const ro = new ResizeObserver(read);
    ro.observe(root);
    if (root.firstElementChild) ro.observe(root.firstElementChild);
    return () => {
      root.removeEventListener('scroll', read);
      ro.disconnect();
    };
  }, [scrollRef]);

  /** 툴바 아래에 남는 높이 */
  const below = dock ? Math.max(0, box.h - dock.h) * (1 - dock.y) : Infinity;
  const rightFor = (lift: number) => (dock && below < lift + size + DOCK_GAP ? dock.w + DOCK_GAP : 0);
  const crowded = !!responding && box.w / 2 < rightFor(0) + size + RESPONDING_HALF_W + DOCK_GAP;
  const bottom = crowded ? RESPONDING_H + DOCK_GAP : 0;
  const right = rightFor(bottom);

  return (
    <div ref={area} className={cn('pointer-events-none absolute inset-2.5 z-10', className)}>
      {shown && (
        <button
          type="button"
          data-scroll-top=""
          aria-label={t('chat.nav.scrollTop')}
          title={t('chat.nav.scrollTop')}
          // 페이지를 쓰던 중이면 편집기 포커스(모바일 키보드)를 그대로 둔다
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onJump?.();
            const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            scrollRef.current?.scrollTo({ top: 0, behavior: instant || responding || reduce ? 'auto' : 'smooth' });
          }}
          style={{ right, bottom, width: size, height: size }}
          className="animate-pop-in pointer-events-auto absolute inline-flex items-center justify-center rounded-xl border border-line bg-surface/95 text-fg-2 shadow-pop backdrop-blur transition-colors hover:bg-surface-2 hover:text-fg"
        >
          <ArrowUp size={size === 40 ? 18 : 16} />
        </button>
      )}
    </div>
  );
}
