/** Fila de browser ascunsă: sondajele periodice sar peste cerere (pe telefon nu există document). */
export const hidden = () => typeof document !== 'undefined' && document.hidden;
