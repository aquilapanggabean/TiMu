import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CaretDown, Check, MagnifyingGlass, Plus, X } from '@phosphor-icons/react';
import { GROUPED_CAREER_FIELDS, getCareerGroupForField } from '../lib/domain';

interface CareerFieldComboboxProps {
  id?: string;
  value: string;
  onChange: (nextField: string) => void;
  label?: string;
  placeholder?: string;
}

export const CareerFieldCombobox: React.FC<CareerFieldComboboxProps> = ({
  id = 'career-field-combobox',
  value,
  onChange,
  label = 'Bidang Karier & Peran Utama',
  placeholder = 'Cari peran (mis. Barista, UI/UX, Video Editor, Admin)...',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setQuery(value);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [value]);

  const trimmedQuery = query.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();

  // If query equals current selected value while opened via click, show all groups so user can browse freely
  const effectiveFilter = open && trimmedQuery === value.trim() ? '' : normalizedQuery;

  const filteredGroups = useMemo(() => {
    if (!effectiveFilter) return GROUPED_CAREER_FIELDS;
    return GROUPED_CAREER_FIELDS.map((entry) => {
      const groupMatches = entry.group.toLowerCase().includes(effectiveFilter);
      const matchedRoles = groupMatches
        ? entry.roles
        : entry.roles.filter((role) => role.toLowerCase().includes(effectiveFilter));
      return {
        group: entry.group,
        roles: matchedRoles,
      };
    }).filter((entry) => entry.roles.length > 0);
  }, [effectiveFilter]);

  const allExactRoles = useMemo(
    () =>
      new Set(
        GROUPED_CAREER_FIELDS.flatMap((g) => [g.group.toLowerCase(), ...g.roles.map((r) => r.toLowerCase())])
      ),
    []
  );

  const showCustomOption = trimmedQuery.length >= 2 && !allExactRoles.has(normalizedQuery);
  const detectedGroup = getCareerGroupForField(value);

  const selectRole = (role: string) => {
    const clean = role.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    onChange(clean);
    setQuery(clean);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setOpen(false);
      setQuery(value);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (trimmedQuery.length < 2) return;
      // Pick exact role match if present, otherwise use custom typed text
      const firstExact = GROUPED_CAREER_FIELDS.flatMap((g) => g.roles).find(
        (r) => r.toLowerCase() === normalizedQuery
      );
      if (firstExact) {
        selectRole(firstExact);
      } else if (filteredGroups.length === 1 && filteredGroups[0].roles.length === 1) {
        selectRole(filteredGroups[0].roles[0]);
      } else {
        selectRole(trimmedQuery);
      }
    }
  };

  return (
    <div ref={containerRef} className="relative space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="block text-sm font-bold text-ink">
          {label}
        </label>
        {detectedGroup && (
          <span className="rounded-lg bg-subtle px-2.5 py-0.5 text-[11px] font-bold text-brand">
            Kategori: {detectedGroup}
          </span>
        )}
      </div>

      <div className="relative">
        <MagnifyingGlass
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={`${id}-listbox`}
          data-testid="career-field-combobox-input"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="w-full min-h-[46px] rounded-[var(--radius-md)] border border-line-strong bg-canvas pl-10 pr-16 text-sm font-medium text-ink placeholder:text-muted/70 focus:border-brand focus:outline-none"
        />
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setOpen(true);
              }}
              aria-label="Hapus teks pencarian bidang"
              className="rounded-lg p-1.5 text-muted hover:bg-subtle hover:text-ink"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-label="Buka daftar bidang karier"
            className="rounded-lg p-1.5 text-muted hover:bg-subtle hover:text-ink"
          >
            <CaretDown
              className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {open && (
        <div
          id={`${id}-listbox`}
          role="listbox"
          data-testid="career-field-listbox"
          className="z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-[var(--radius-lg)] border border-line-strong bg-surface p-2 shadow-card space-y-2"
        >
          {filteredGroups.map((entry) => (
            <div key={entry.group} className="space-y-1">
              <p className="px-2.5 pt-1 text-[11px] font-extrabold tracking-normal text-brand">
                {entry.group}
              </p>
              {entry.roles.map((role) => {
                const isSelected = value.trim().toLowerCase() === role.toLowerCase();
                return (
                  <button
                    key={role}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => selectRole(role)}
                    className={`flex w-full items-center justify-between gap-2 rounded-[var(--radius-md)] px-3 py-2 text-left text-sm transition-colors ${
                      isSelected
                        ? 'bg-brand text-brand-fg font-bold'
                        : 'text-ink hover:bg-subtle'
                    }`}
                  >
                    <span>{role}</span>
                    {isSelected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          ))}

          {filteredGroups.length === 0 && !showCustomOption && (
            <p className="px-3 py-2 text-xs text-muted">
              Ketik minimal 2 huruf untuk mencari atau menambahkan peran khusus.
            </p>
          )}

          {showCustomOption && (
            <div className="border-t border-line pt-2">
              <button
                type="button"
                role="option"
                aria-selected={false}
                data-testid="career-field-custom-option"
                onClick={() => selectRole(trimmedQuery)}
                className="flex w-full items-center gap-2 rounded-[var(--radius-md)] border border-dashed border-brand bg-subtle px-3 py-2.5 text-left text-sm font-bold text-brand hover:bg-brand hover:text-brand-fg transition-colors"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Gunakan &ldquo;{trimmedQuery}&rdquo;</span>
              </button>
            </div>
          )}
        </div>
      )}

      <p className="text-xs text-muted">
        Pilih dari 6 kelompok bidang atau ketik peran khusus Anda lalu tekan Enter.
      </p>
    </div>
  );
};
