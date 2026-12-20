import React, { useMemo, useState } from 'react';
import {
  flexRender,
  type RowData,
} from '@tanstack/react-table';
import {
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useLegacyTable,
  type LegacyColumnDef,
} from '@tanstack/react-table/legacy';
import { MagnifyingGlass, CaretLeft, CaretRight } from '@phosphor-icons/react';
import { Input } from './input';
import { Button } from './button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './table';

export type AdminColumnDef<TData extends RowData> = LegacyColumnDef<TData, unknown>;

interface DataTableProps<TData extends RowData> {
  columns: AdminColumnDef<TData>[];
  data: TData[];
  searchPlaceholder?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  pageSize?: number;
}

export function DataTable<TData extends RowData>({
  columns,
  data,
  searchPlaceholder = 'Cari data...',
  emptyTitle = 'Belum ada data',
  emptyDescription = 'Data akan muncul di sini saat aktivitas tercatat.',
  pageSize = 10,
}: DataTableProps<TData>) {
  const [globalFilter, setGlobalFilter] = useState('');
  const [pageIndex, setPageIndex] = useState(0);

  const table = useLegacyTable({
    data,
    columns,
    state: useMemo(
      () => ({
        globalFilter,
        pagination: { pageIndex, pageSize },
      }),
      [globalFilter, pageIndex, pageSize]
    ),
    onGlobalFilterChange: (updater) => {
      setPageIndex(0);
      setGlobalFilter((prev) => (typeof updater === 'function' ? updater(prev) : updater));
    },
    onPaginationChange: (updater) => {
      setPageIndex((prev) => {
        const next =
          typeof updater === 'function' ? updater({ pageIndex: prev, pageSize }) : updater;
        return next.pageIndex;
      });
    },
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  const rows = table.getRowModel().rows;
  const pageCount = Math.max(1, table.getPageCount());

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <MagnifyingGlass
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            weight="bold"
            aria-hidden="true"
          />
          <Input
            value={globalFilter}
            onChange={(e) => {
              setPageIndex(0);
              setGlobalFilter(e.target.value);
            }}
            placeholder={searchPlaceholder}
            className="pl-10"
            aria-label={searchPlaceholder}
          />
        </div>
        <p className="text-xs font-semibold text-muted tabular-nums">
          {table.getFilteredRowModel().rows.length} entri ditemukan
        </p>
      </div>

      <div className="rounded-[var(--radius-lg)] border border-line bg-surface overflow-hidden">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="hover:bg-transparent">
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id}>
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {rows.length > 0 ? (
              rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={columns.length} className="py-12 text-center">
                  <p className="font-display text-sm font-bold text-ink">{emptyTitle}</p>
                  <p className="mt-1 text-xs text-muted">{emptyDescription}</p>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {pageCount > 1 && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted tabular-nums">
            Halaman {pageIndex + 1} dari {pageCount}
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
              disabled={!table.getCanPreviousPage()}
            >
              <CaretLeft className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
              Sebelumnya
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPageIndex((p) => Math.min(pageCount - 1, p + 1))}
              disabled={!table.getCanNextPage()}
            >
              Berikutnya
              <CaretRight className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
