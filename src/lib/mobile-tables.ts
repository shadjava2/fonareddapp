import { useEffect } from 'react';

/**
 * Sur téléphone, les tableaux s'affichent en cartes (voir globals.css,
 * `.m-cards`). Ce crochet pose sur chaque cellule le libellé de sa colonne
 * (`data-label`) pour que la carte affiche « Colonne : valeur », et marque
 * la colonne d'actions et la cellule titre. Il suit les tableaux qui
 * apparaissent ou changent (chargement, pagination, filtres).
 *
 * Un tableau peut garder son rendu d'origine avec la classe `keep-table`.
 */
export function useMobileTableCards(root: React.RefObject<HTMLElement>) {
  useEffect(() => {
    const el = root.current;
    if (!el || typeof MutationObserver === 'undefined') return;

    const label = (table: HTMLTableElement) => {
      if (table.classList.contains('keep-table')) return;
      const headRow =
        table.tHead?.rows[table.tHead.rows.length - 1] ??
        (table.rows[0]?.querySelectorAll('th').length ? table.rows[0] : null);
      const headers: string[] = [];
      if (headRow) {
        for (const th of Array.from(headRow.cells)) {
          const text = (th.textContent || '').replace(/\s+/g, ' ').trim();
          for (let k = 0; k < (th.colSpan || 1); k++) headers.push(text);
        }
      }
      table.classList.add('m-cards');
      const bodies = table.tBodies.length ? Array.from(table.tBodies) : [table];
      for (const body of bodies) {
        for (const row of Array.from((body as HTMLTableSectionElement).rows)) {
          if (row === headRow) continue;
          let col = 0;
          let titled = false;
          const cells = Array.from(row.cells);
          for (const cell of cells) {
            const h = headers[col] ?? '';
            col += cell.colSpan || 1;
            const full = cells.length === 1 || (cell.colSpan || 1) >= Math.max(2, headers.length - 1);
            const isAction =
              !full && (!h || /^actions?$/i.test(h)) && !!cell.querySelector('button, a, input, select');
            const isEmptyHead = !h || h === '#';
            const next =
              full ? 'full' : isAction ? 'actions' : !titled && !isEmptyHead ? 'title' : isEmptyHead ? 'plain' : 'field';
            if (next === 'title') titled = true;
            if (cell.getAttribute('data-m') !== next) cell.setAttribute('data-m', next);
            const lab = next === 'field' ? h : '';
            if (cell.getAttribute('data-label') !== lab) cell.setAttribute('data-label', lab);
          }
        }
      }
    };

    let frame = 0;
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.querySelectorAll('table').forEach((t) => label(t as HTMLTableElement));
      });
    };
    run();
    const obs = new MutationObserver((muts) => {
      // Ignorer nos propres changements d'attributs
      if (muts.every((m) => m.type === 'attributes')) return;
      run();
    });
    obs.observe(el, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      obs.disconnect();
    };
  }, [root]);
}
