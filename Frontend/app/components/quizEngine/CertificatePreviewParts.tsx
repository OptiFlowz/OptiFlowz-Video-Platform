import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '~/i18n';
import { CheckSVG, DeleteSVG } from '~/constants';
import { Notice, styles } from './shared';
import type { CertificateTemplate, CertificateTemplateInput } from './certificateApi';
import { certificateHtmlDocument, certificatePaper } from './certificatePreview';
import { certificateQrImages } from './certificateQrStyles';

export function CertificateTemplateCard({ template, disabled = false, onOpen, onDelete, selected }: {
  template: CertificateTemplate; disabled?: boolean; onOpen: () => void; onDelete?: () => void; selected?: boolean;
}) {
  const { t } = useI18n();
  const choosing = selected !== undefined;
  return <article className={`${styles.certificateCard} ${choosing ? styles.certificateChoice : ''}`} data-selected={selected}>
    <button type="button" className={styles.certificateCardOpen} aria-label={`${t(choosing ? 'quizCertificateChoose' : 'adminEdit')}: ${template.name}`}
      aria-pressed={selected} disabled={disabled} onClick={onOpen}><span className="sr-only">{t(choosing ? 'quizCertificateChoose' : 'adminEdit')}</span></button>
    <div className={styles.certificateThumbnail} aria-hidden="true" inert><CertificateHtmlPreview template={template} thumbnail /></div>
    <div className={styles.certificateCardBody}>
      <div className={styles.certificateCardTop}><h2>{template.name}</h2>{template.is_system && <span className={styles.badge}>{t(template.is_default ? 'quizCertificateDefault' : 'quizCertificateSystem')}</span>}</div>
      {template.description && <p>{template.description}</p>}
      <div className={styles.certificateCardBottom}><span>{template.page_format} · {t(template.orientation === 'portrait' ? 'quizCertificatePortrait' : 'quizCertificateLandscape')}</span>
        {choosing && <span className={styles.certificateChoiceCheck} aria-hidden="true">{selected && CheckSVG}</span>}
        {onDelete && <span className="managementRowActions"><button type="button" className={`danger ${styles.certificateCardDelete}`} aria-label={`${t('adminDelete')}: ${template.name}`} title={t('adminDelete')} disabled={disabled} onClick={onDelete}>{DeleteSVG}</button></span>}
      </div>
    </div>
  </article>;
}

export function CertificateHtmlPreview({ template, thumbnail = false }: { template: CertificateTemplateInput; thumbnail?: boolean }) {
  const { t } = useI18n();
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // Commit the complete document once, with its QR images already resolved. Keep
  // the previous document visible while an edited version is being prepared.
  const [rendered, setRendered] = useState<{ template: CertificateTemplateInput; images: Record<string, string>; error: string } | null>(() =>
    template.html_template.includes('certificate.qr_code_data_uri') ? null : { template, images: {}, error: '' });
  const prepared = useRef(false);
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void certificateQrImages(template.html_template).then(images => {
        if (!cancelled) { prepared.current = true; setRendered({ template, images, error: '' }); }
      }).catch(error => {
        if (!cancelled) { prepared.current = true; setRendered({ template, images: {}, error: error instanceof Error ? error.message : String(error) }); }
      });
    }, prepared.current ? 180 : 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [template.html_template, template.css_template, template.page_format, template.orientation]);
  const paper = certificatePaper(rendered?.template ?? template);
  const document = useMemo(() => rendered ? certificateHtmlDocument(rendered.template, rendered.images) : '', [rendered]);
  useLayoutEffect(() => {
    const element = container.current; if (!element) return;
    const update = () => setWidth(element.clientWidth);
    update(); const observer = new ResizeObserver(update); observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <>{!thumbnail && rendered && <Notice error={rendered.error} />}<div ref={container} className={styles.certificatePaper} style={{ aspectRatio: `${paper.width} / ${paper.height}`, ...(thumbnail ? { width: `${Math.max(1, paper.width / paper.height) * 100}%` } : {}) }}>
    {document && <iframe loading={thumbnail ? "lazy" : "eager"} tabIndex={thumbnail ? -1 : undefined} title={`HTML ${t('postPreview')}`} sandbox="" referrerPolicy="no-referrer" srcDoc={document} style={{ width: paper.width, height: paper.height, transform: `scale(${width / paper.width})` }} />}
  </div></>;
}
