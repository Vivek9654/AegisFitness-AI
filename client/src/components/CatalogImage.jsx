import { useState } from 'react';
import { imageFor } from '../data/imageCatalog.js';

export function CatalogImage({ kind, itemKey, alt, className = '' }) {
  const src = imageFor(kind, itemKey);
  const [failed, setFailed] = useState(!src);
  return <span className={`catalog-image ${className}`}>
    {src && !failed ? <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} /> : <span className="catalog-image-fallback" role="img" aria-label={`${alt}: image unavailable`}>Image unavailable</span>}
  </span>;
}
