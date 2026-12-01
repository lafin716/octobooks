import { describe, expect, it } from 'vitest';
import {
  dropTitle,
  externalLinkMarkdown,
  httpUrl,
  isVideoSrc,
  mediaKindOfUrl,
  mediaMarkdown,
  parseCanvas,
  readDropData,
  serializeCanvas,
  urlName,
} from '../src';

describe('readDropData', () => {
  it('브라우저 링크 → 링크(제목은 링크 글)', () => {
    expect(
      readDropData({ uriList: 'https://example.com/a', html: '<meta charset="utf-8"><a href="https://example.com/a">예시 &amp; 문서</a>', text: 'https://example.com/a' }),
    ).toEqual({ kind: 'link', url: 'https://example.com/a', title: '예시 & 문서' });
  });

  it('주석 줄은 건너뛰고, 제목이 없으면 주소', () => {
    expect(readDropData({ uriList: '# comment\r\nhttps://example.com/' })).toEqual({ kind: 'link', url: 'https://example.com/', title: 'https://example.com/' });
  });

  it('그림을 끌면(HTML에 글 없이 img) 링크 안이어도 그림 주소를 이미지로', () => {
    expect(
      readDropData({ uriList: 'https://example.com/post', html: '<a href="https://example.com/post"><img src="https://cdn.example.com/p/cat.jpg?w=1" alt="고양이"></a>' }),
    ).toEqual({ kind: 'image', url: 'https://cdn.example.com/p/cat.jpg?w=1', name: '고양이' });
  });

  it('주소 확장자가 이미지·영상이면 그것으로', () => {
    expect(readDropData({ uriList: 'https://x.com/a/clip.MP4' })).toEqual({ kind: 'video', url: 'https://x.com/a/clip.MP4', name: 'clip.MP4' });
    expect(readDropData({ uriList: 'https://x.com/pic.webp' })).toEqual({ kind: 'image', url: 'https://x.com/pic.webp', name: 'pic.webp' });
  });

  it('http(s)가 아닌 주소는 버리고 글로 남긴다', () => {
    expect(readDropData({ uriList: 'javascript:alert(1)', text: 'javascript:alert(1)' })).toEqual({ kind: 'text', text: 'javascript:alert(1)' });
    expect(readDropData({ uriList: 'file:///etc/passwd' })).toBeNull();
  });

  it('글 → 글, 주소 하나만 있는 글 → 링크', () => {
    expect(readDropData({ text: '첫 줄\r\n둘째 줄', html: '<p>첫 줄</p>' })).toEqual({ kind: 'text', text: '첫 줄\n둘째 줄' });
    expect(readDropData({ text: ' https://example.com/x ' })).toEqual({ kind: 'link', url: 'https://example.com/x', title: 'https://example.com/x' });
    expect(readDropData({ text: '   ' })).toBeNull();
  });
});

describe('주소 도우미', () => {
  it('httpUrl·mediaKindOfUrl·isVideoSrc·urlName', () => {
    expect(httpUrl('ftp://a')).toBeNull();
    expect(httpUrl('https://a.com/b c')).toBeNull();
    expect(mediaKindOfUrl('https://a.com/x.png?y=.mp4')).toBe('image');
    expect(mediaKindOfUrl('https://a.com/watch?v=1')).toBeNull();
    expect(isVideoSrc('data:video/mp4;base64,AAAA')).toBe(true);
    expect(isVideoSrc('data:image/png;base64,AAAA')).toBe(false);
    expect(isVideoSrc('https://a.com/v.webm')).toBe(true);
    expect(isVideoSrc('https://a.com/v.png')).toBe(false);
    expect(urlName('https://a.com/dir/%ED%95%9C.png')).toBe('한.png');
    expect(urlName('https://a.com/')).toBe('a.com');
  });

  it('마크다운: 괄호·공백 인코딩, 제목 이스케이프', () => {
    expect(externalLinkMarkdown('a [b]', 'https://w.org/A_(b)')).toBe('[a \\[b\\]](https://w.org/A_%28b%29)');
    expect(externalLinkMarkdown('  ', 'https://w.org/')).toBe('[https://w.org/](https://w.org/)');
    expect(mediaMarkdown('clip.mp4', 'data:video/mp4;base64,AA==', '영상')).toBe('![clip.mp4](data:video/mp4;base64,AA==)');
  });

  it('dropTitle: 첫 줄, 제목 표시 빼고 40자', () => {
    expect(dropTitle('\n# 제목\n본문', '글')).toBe('제목');
    expect(dropTitle('', '글')).toBe('글');
    expect(dropTitle('a'.repeat(50), '글')).toBe(`${'a'.repeat(40)}…`);
  });
});

describe('캔버스 영상 항목', () => {
  const box = { id: 'v1', x: 0, y: 0, w: 320, h: 180 };
  it('영상 data URL·영상 주소는 살리고, 다른 형식은 버린다', () => {
    const doc = parseCanvas(
      JSON.stringify({
        v: 1,
        strokes: [],
        items: [
          { ...box, type: 'video', src: 'data:video/mp4;base64,AAAA', name: 'a.mp4' },
          { ...box, id: 'v2', type: 'video', src: 'https://a.com/b.webm' },
          { ...box, id: 'v3', type: 'video', src: 'data:text/html;base64,AAAA' },
          { ...box, id: 'v4', type: 'video', src: 'javascript:alert(1)//.mp4' },
        ],
      }),
    );
    expect(doc.items.map((i) => i.id)).toEqual(['v1', 'v2']);
    expect(parseCanvas(serializeCanvas(doc)).items).toEqual(doc.items);
  });
});
