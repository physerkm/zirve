import { Check, Copy, SquareTerminal } from 'lucide-react';
import { lazy, memo, Suspense, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import { Link } from 'react-router';
import dart from 'highlight.js/lib/languages/dart';
import rehypeHighlight from 'rehype-highlight';
import { common } from 'lowlight';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import { defineMessages, useMessages } from '@/i18n/messages';
import { cn, languageLabels } from '@/lib/format';
import type { Language } from '@/lib/types';
import { isStaticSite } from '@/lib/staticSite';

const messages = defineMessages({
  tr: {
    code: 'Kod',
    languages: { shell: 'Kabuk', text: 'Metin' },
    tryIt: 'Dene',
    copied: 'Kopyalandı',
    copyCode: 'Kodu kopyala',
    copy: 'Kopyala',
    table: 'Tablo (yatay kaydırılabilir)',
  },
  en: {
    code: 'Code',
    languages: { shell: 'Shell', text: 'Text' },
    tryIt: 'Try it',
    copied: 'Copied',
    copyCode: 'Copy code',
    copy: 'Copy',
    table: 'Table (scrolls horizontally)',
  },
});

const MermaidDiagram = lazy(() => import('./MermaidDiagram'));

type Plugins = NonNullable<ComponentProps<typeof ReactMarkdown>['rehypePlugins']>;

const remarkPlugins: Plugins = [remarkGfm];
const rehypePlugins: Plugins = [
  rehypeSlug,
  // detect: false -> yalnızca dili belirtilmiş bloklar renklendirilir (yanlış tahmin yok).
  // Dart, lowlight'ın "common" kümesinde yok; Flutter dersleri için eklenir.
  [rehypeHighlight, { detect: false, languages: { ...common, dart }, aliases: { plaintext: ['text', 'txt'], csharp: ['cs'], bash: ['sh', 'shell', 'powershell'] } }],
];

/**
 * Başlıkları `shift` seviye yükseltir (ör. 1: `###` → h2). Sayfa başlığının (h1) hemen altında `###` ile başlayan
 * metinlerde başlık sırası atlanmasın diye (WCAG 1.3.1). Hiçbir başlık h2'den yukarı çıkmaz: sayfanın tek h1'i kalır.
 */
function rehypeShiftHeadings(shift: number) {
  const visit = (node: HastNode) => {
    const level = node.tagName ? /^h([1-6])$/.exec(node.tagName)?.[1] : undefined;
    if (level) node.tagName = `h${Math.max(2, Number(level) - shift)}`;
    node.children?.forEach(visit);
  };
  return (tree: HastNode) => visit(tree);
}

/** Yatayda taşan bir alan klavyeyle de kaydırılabilsin diye odaklanabilir olur (WCAG 2.1.1); taşmayan alan sekme durağı olmaz. */
function useOverflowFocus<T extends HTMLElement>() {
  // Geri çağırma ref'i durumda tutulur: öğe takılınca etki yeniden çalışır, render sırasında ref okunmaz.
  const [element, setElement] = useState<T | null>(null);
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    if (!element || typeof ResizeObserver === 'undefined') return;
    // ResizeObserver gözlemeye başlarken de bir kez çağrılır; ilk ölçüm buradan gelir.
    const observer = new ResizeObserver(() => setOverflowing(element.scrollWidth > element.clientWidth + 1));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  return [setElement, overflowing] as const;
}

const codeLanguageLabels: Record<string, string> = {
  ...languageLabels,
  ts: 'TypeScript',
  js: 'JavaScript',
  cs: 'C#',
  tsx: 'TSX',
  jsx: 'JSX',
  json: 'JSON',
  sql: 'SQL',
  yaml: 'YAML',
  xml: 'XML',
  html: 'HTML',
  css: 'CSS',
  scss: 'SCSS',
  http: 'HTTP',
  dart: 'Dart',
};

// Adı dile göre değişen kod dilleri; etiketleri sözlükten gelir.
const localizedLanguageLabels: Record<string, 'shell' | 'text'> = {
  bash: 'shell',
  sh: 'shell',
  text: 'text',
  txt: 'text',
  plaintext: 'text',
};

const runnableLanguages: Record<string, Language> = {
  csharp: 'csharp',
  cs: 'csharp',
  javascript: 'javascript',
  js: 'javascript',
  typescript: 'typescript',
  ts: 'typescript',
};

interface HastNode {
  type: string;
  value?: string;
  tagName?: string;
  properties?: { className?: unknown };
  children?: HastNode[];
}

function textOf(node: HastNode | undefined): string {
  if (!node) return '';
  if (node.type === 'text') return node.value ?? '';
  return (node.children ?? []).map(textOf).join('');
}

function languageOf(node: HastNode | undefined): string | undefined {
  const code = node?.children?.find((child) => child.tagName === 'code');
  const classes = Array.isArray(code?.properties?.className) ? (code.properties.className as unknown[]) : [];
  const match = classes.map(String).find((name) => name.startsWith('language-'));
  return match?.slice('language-'.length);
}

function CopyButton({ text }: { text: string }) {
  const t = useMessages(messages);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Pano erişimi reddedildi; sessizce geç.
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-fg"
      aria-label={copied ? t.copied : t.copyCode}
    >
      {copied ? <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      <span aria-live="polite">{copied ? t.copied : t.copy}</span>
    </button>
  );
}

function CodeBlock({ node, children, playground }: { node?: HastNode; children?: ReactNode; playground: boolean }) {
  const t = useMessages(messages);
  const [attachScroll, scrollable] = useOverflowFocus<HTMLPreElement>();
  const language = languageOf(node);
  const text = textOf(node).replace(/\n$/, '');

  if (language === 'mermaid') {
    return (
      <Suspense fallback={<div className="not-prose my-6 h-40 animate-pulse rounded-xl bg-surface-2" />}>
        <MermaidDiagram code={text} />
      </Suspense>
    );
  }

  const runnable = language ? runnableLanguages[language] : undefined;
  const localizedLabel = language ? localizedLanguageLabels[language] : undefined;
  const languageLabel = !language ? t.code : localizedLabel ? t.languages[localizedLabel] : (codeLanguageLabels[language] ?? language);

  return (
    <div className="not-prose group my-5 overflow-hidden rounded-xl border border-border bg-code-bg">
      <div className="flex h-9 items-center justify-between border-b border-border px-3">
        <span className="text-xs font-medium text-muted">{languageLabel}</span>
        <div className="flex items-center gap-1">
          {playground && runnable && !isStaticSite && (
            <Link
              to="/playground"
              state={{ language: runnable, code: text }}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <SquareTerminal className="size-3.5" aria-hidden />
              {t.tryIt}
            </Link>
          )}
          <CopyButton text={text} />
        </div>
      </div>
      <pre ref={attachScroll} tabIndex={scrollable ? 0 : undefined} className="scrollbar-thin overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-code-fg">
        {children}
      </pre>
    </div>
  );
}

function ScrollableTable({ children }: { children?: ReactNode }) {
  const t = useMessages(messages);
  const [attachScroll, scrollable] = useOverflowFocus<HTMLDivElement>();

  // Odaklanabilen kaydırma alanı ekran okuyucuya bir bölge olarak, adıyla duyurulur.
  return (
    <div
      ref={attachScroll}
      tabIndex={scrollable ? 0 : undefined}
      role={scrollable ? 'region' : undefined}
      aria-label={scrollable ? t.table : undefined}
      className="scrollbar-thin my-6 overflow-x-auto rounded-xl border border-border"
    >
      <table className="my-0!">{children}</table>
    </div>
  );
}

function createComponents(playground: boolean): Components {
  return {
    pre: ({ node, children }) => (
      <CodeBlock node={node as HastNode | undefined} playground={playground}>
        {children}
      </CodeBlock>
    ),
    a: ({ href = '', children }) => {
      if (href.startsWith('/')) return <Link to={href}>{children}</Link>;
      if (href.startsWith('#')) return <a href={href}>{children}</a>;

      return (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      );
    },
    table: ({ children }) => <ScrollableTable>{children}</ScrollableTable>,
    // Karşılaştırma tablolarının boş sol üst köşesi başlık değildir: boş <th> ekran okuyucuda adsız bir başlık olur,
    // W3C tablo rehberindeki gibi <td> olarak çizilir.
    th: ({ node, children, ...rest }) =>
      textOf(node as HastNode | undefined).trim() ? <th {...rest}>{children}</th> : <td {...(rest as ComponentProps<'td'>)} />,
    img: ({ src, alt }) => <img src={src} alt={alt ?? ''} loading="lazy" className="rounded-xl border border-border" />,
  };
}

const componentsWithPlayground = createComponents(true);
const componentsPlain = createComponents(false);

const inlineComponents: Components = { p: ({ children }) => <>{children}</> };
const inlineElements = ['p', 'code', 'strong', 'em', 'del'];

/** Tek satırlık metinler (ör. test şıkları) için: yalnızca satır içi biçimlendirme, blok öğesi yok. */
export const InlineMarkdown = memo(function InlineMarkdown({ children }: { children: string }) {
  return (
    <span className="[&_code]:rounded [&_code]:border [&_code]:border-border [&_code]:bg-surface-2 [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.875em]">
      <ReactMarkdown components={inlineComponents} allowedElements={inlineElements} unwrapDisallowed>
        {children}
      </ReactMarkdown>
    </span>
  );
});

interface MarkdownProps {
  children: string;
  className?: string;
  /** Çalıştırılabilir kod bloklarında "Dene" bağlantısı gösterir. */
  playground?: boolean;
  size?: 'base' | 'sm';
  /** Başlıkları bu kadar seviye yükseltir (bkz. rehypeShiftHeadings). */
  headingShift?: number;
}

/** Güvenilir (depodaki) Markdown içeriğini işler. Ham HTML bilerek desteklenmez. */
export const Markdown = memo(function Markdown({ children, className, playground = false, size = 'base', headingShift = 0 }: MarkdownProps) {
  const plugins = useMemo<Plugins>(
    () => (headingShift > 0 ? [[rehypeShiftHeadings, headingShift], ...rehypePlugins] : rehypePlugins),
    [headingShift],
  );

  return (
    <div className={cn('prose prose-zirve', size === 'sm' && 'prose-sm', className)}>
      <ReactMarkdown
        remarkPlugins={remarkPlugins}
        rehypePlugins={plugins}
        components={playground ? componentsWithPlayground : componentsPlain}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
});
