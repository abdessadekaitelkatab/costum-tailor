'use client';
import { useEffect } from 'react';

/** On phones, `.table` rows are shown as cards (see globals.css). This copies each column title into its cells
 *  (data-label) so every value keeps its label; it follows page updates. */
export function TableLabels() {
  useEffect(() => {
    const apply = () => document.querySelectorAll<HTMLTableElement>('table.table').forEach((tb) => {
      const heads = [...tb.querySelectorAll('thead th')].map((th) => th.textContent?.trim() ?? '');
      tb.querySelectorAll('tbody tr, tfoot tr').forEach((tr) => {
        let col = 0;
        tr.querySelectorAll<HTMLTableCellElement>('td').forEach((td) => {
          if (!td.dataset.label && heads[col]) td.dataset.label = heads[col];
          col += td.colSpan || 1;
        });
      });
    });
    apply();
    const mo = new MutationObserver(apply);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);
  return null;
}
