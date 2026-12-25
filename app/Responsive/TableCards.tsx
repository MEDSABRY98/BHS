'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Phones only: writes each column's header on its cells (data-label), so Responsive.css
 * can show every table row of a `.ca-tables` page as a card. Does nothing on wider screens.
 */
const PHONE = '(max-width: 639px)';

/** Modules already checked on small screens: their root gets data-rs, which turns the shared rules on. */
const MODULES = [
  '/Admin', '/AnalyticAllocation', '/CashFlow', '/CollectionsAnalysis', '/CreditNotes',
  '/CustomerProfile', '/CustomersDiscounts', '/DataBase', '/DataUpdate', '/DebitNotes', '/DocumentsTracking', '/FinancialReports',
  '/PettyCash', '/PurchasePriceTracking', '/ROI', '/Reports', '/SalesAnalysis', '/SalespersonAnalysis', '/StaffAdvances', '/StaffEntitlements', '/SuppliersAnalysis', '/Templates', '/ToDoList', '/TransferRequests', '/ValueChain', '/Vouchers',
  '/Forms', '/InventoryCounting', '/InventoryItemCode', '/InventoryScrap', '/InventoryTransfer', '/InvoicesTracking', '/MailCenter', '/Notes',
];
const SCOPE = ':is(.ca-tables, [data-rs])';

function markModule(path: string) {
  const on = MODULES.some((m) => path === m || path.startsWith(`${m}/`));
  document.querySelectorAll('.app-main-wrapper > *').forEach((el) => {
    if (el.hasAttribute('data-rs') !== on) el.toggleAttribute('data-rs', on);
  });
}

function headerLabels(table: HTMLTableElement): string[] {
  const grid: string[][] = [];
  const rows = table.tHead ? Array.from(table.tHead.rows) : [];
  rows.forEach((row, r) => {
    let col = 0;
    Array.from(row.cells).forEach((cell) => {
      while (grid[r]?.[col] !== undefined) col++;
      const text = (cell.textContent || '').replace(/[↑↓↕▲▼]/g, '').trim();
      for (let y = r; y < r + cell.rowSpan; y++) {
        grid[y] = grid[y] || [];
        for (let x = col; x < col + cell.colSpan; x++) grid[y][x] = text;
      }
      col += cell.colSpan;
    });
  });
  const width = Math.max(0, ...grid.map((g) => g.length));
  return Array.from({ length: width }, (_, x) =>
    Array.from(new Set(grid.map((g) => g[x]).filter(Boolean))).join(' - '),
  );
}

function labelTables() {
  document.querySelectorAll<HTMLTableElement>(`${SCOPE} table`).forEach((table) => {
    const labels = headerLabels(table);
    if (!labels.length) return;
    table.setAttribute('data-cards', '');
    const bodies = [...Array.from(table.tBodies), ...(table.tFoot ? [table.tFoot] : [])];
    bodies.forEach((body) => {
      Array.from(body.rows).forEach((row) => {
        let col = 0;
        Array.from(row.cells).forEach((cell) => {
          const label = cell.colSpan > 1 ? '' : labels[col] || '';
          if (cell.getAttribute('data-label') !== label) cell.setAttribute('data-label', label);
          const text = cell.textContent?.trim() ?? '';
          const isNumber = /^[\d.,%\s-]*$/.test(text);
          cell.toggleAttribute('data-wide', cell.colSpan > 1 || (!isNumber && (text.length > 30 || /name|^(customer|supplier|product)s?$|description|اسم/i.test(label))));
          col += cell.colSpan;
        });
      });
    });
  });
}

/** A4 previews: stores how much the page must shrink to fit (used on screen only, never in print). */
function fitPaper() {
  document.querySelectorAll<HTMLElement>('.app-main-wrapper [style*="210mm"]').forEach((page) => {
    const box = page.parentElement;
    if (!box || !box.clientWidth) return;
    const fit = Math.min(1, box.clientWidth / 794).toFixed(3);
    if (page.style.getPropertyValue('--a4-fit') !== fit) page.style.setProperty('--a4-fit', fit);
  });
}

export default function TableCards() {
  const path = usePathname() || '';

  useEffect(() => {
    const phone = window.matchMedia(PHONE);
    let frame = 0;
    const run = () => {
      markModule(path);
      fitPaper();
      if (phone.matches) labelTables();
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(run);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    phone.addEventListener('change', schedule);
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      phone.removeEventListener('change', schedule);
      window.removeEventListener('resize', schedule);
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [path]);
  return null;
}
