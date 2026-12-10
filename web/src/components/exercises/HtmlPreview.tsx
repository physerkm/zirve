import { useEffect, useRef, type RefObject } from 'react';
import { connectFrame, EXERCISE_FRAME_URL, type FrameController } from '@/lib/exercises/htmlFrame';
import { useDebouncedValue } from '@/lib/hooks';

interface HtmlPreviewProps {
  /** Gösterilecek HTML; yazarken her tuşta değil, kısa bir duraklamadan sonra güncellenir. */
  html: string;
  /** Denetimleri çalıştırmak için önizleme sayfasıyla konuşan nesne buraya yazılır. */
  controllerRef: RefObject<FrameController | null>;
  title: string;
  className?: string;
}

/**
 * HTML/CSS alıştırmasının canlı önizlemesi (bkz. public/exercise-frame/). Önizleme sayfası aynı kökende
 * açılır; denetimlerin kullanıcının sayfasını okuyabilmesi için bu gerekir: sandbox bayrakları iç içe
 * çerçevelere de geçtiğinden, dış çerçeve opak kökende olsaydı içteki önizleme de ayrı bir opak köken
 * alır ve okunamazdı. Kullanıcının HTML'i içteki çerçevede betiksiz ve formsuz gösterilir; önizleme
 * sayfasının güvenlik politikası da dışarıya her türlü isteği engeller.
 */
export function HtmlPreview({ html, controllerRef, title, className }: HtmlPreviewProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const debounced = useDebouncedValue(html, 400);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const controller = connectFrame(iframe);
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, [controllerRef]);

  useEffect(() => {
    // Önizleme gecikirse ya da sayfa kapanırsa yapılacak bir şey yok; bir sonraki değişiklik yeniden dener.
    controllerRef.current?.render(debounced).catch(() => {});
  }, [debounced, controllerRef]);

  return <iframe ref={iframeRef} src={EXERCISE_FRAME_URL} sandbox="allow-scripts allow-same-origin" title={title} className={className} />;
}
