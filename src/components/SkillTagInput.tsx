import React, { useMemo, useState } from 'react';
import { CheckCircle, Plus, X } from '@phosphor-icons/react';
import { UMKM_PRESET_SKILLS } from '../lib/domain';

interface SkillTagInputProps {
  selectedSkills: string[];
  onChange: (nextSkills: string[]) => void;
  minSkills?: number;
  maxSkills?: number;
  exactCount?: number;
  presets?: readonly string[];
  placeholder?: string;
  label?: string;
  recommendationLabel?: string;
}

export const SkillTagInput: React.FC<SkillTagInputProps> = ({
  selectedSkills,
  onChange,
  minSkills,
  maxSkills = 10,
  exactCount,
  presets = UMKM_PRESET_SKILLS,
  placeholder = 'Ketik keahlian khusus (mis. Latte Art, CapCut, Kasir POS) lalu Enter...',
  label,
  recommendationLabel = 'Rekomendasi keahlian populer UMKM (klik untuk menambah):',
}) => {
  const [query, setQuery] = useState('');
  const [hint, setHint] = useState('');

  const normalizedSelected = useMemo(
    () => new Set(selectedSkills.map((s) => s.trim().toLowerCase())),
    [selectedSkills]
  );

  const addSkill = (rawSkill: string) => {
    const clean = rawSkill.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    if (clean.length > 60) {
      setHint('Nama keahlian maksimal 60 karakter.');
      return;
    }
    if (normalizedSelected.has(clean.toLowerCase())) {
      setHint('Keahlian ini sudah ditambahkan.');
      return;
    }
    if (selectedSkills.length >= maxSkills) {
      setHint(`Maksimal ${maxSkills} keahlian dapat dipilih.`);
      return;
    }
    setHint('');
    onChange([...selectedSkills, clean]);
    setQuery('');
  };

  const removeSkill = (skill: string) => {
    setHint('');
    onChange(selectedSkills.filter((s) => s !== skill));
  };

  const filteredPresets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return presets
      .filter((p) => !normalizedSelected.has(p.toLowerCase()))
      .filter((p) => (!q ? true : p.toLowerCase().includes(q)))
      .slice(0, 12);
  }, [presets, normalizedSelected, query]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addSkill(query);
    }
  };

  const meetsMinimum = typeof minSkills === 'number' ? selectedSkills.length >= minSkills : false;

  return (
    <div className="space-y-3">
      {(label || typeof minSkills === 'number') && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {label && <label className="text-sm font-bold text-ink">{label}</label>}
          {typeof minSkills === 'number' ? (
            <span
              data-testid="skill-min-progress"
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums ${
                meetsMinimum
                  ? 'bg-status-success-bg text-status-success-text'
                  : 'bg-subtle text-muted'
              }`}
            >
              {meetsMinimum && <CheckCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              {meetsMinimum
                ? `${selectedSkills.length} skill dipilih (min. ${minSkills} terpenuhi)`
                : `Minimal ${minSkills} skill (${selectedSkills.length}/${minSkills})`}
            </span>
          ) : (
            <span className="text-xs font-bold tabular-nums text-muted">
              {selectedSkills.length}/{exactCount ?? maxSkills}
            </span>
          )}
        </div>
      )}

      {/* Selected skill chips */}
      <div className="flex flex-wrap gap-2 min-h-[42px] rounded-[var(--radius-md)] border border-line bg-canvas p-2.5">
        {selectedSkills.length === 0 ? (
          <span className="text-xs text-muted self-center px-1">
            Belum ada keahlian dipilih. Ketik di bawah atau klik rekomendasi yang relevan.
          </span>
        ) : (
          selectedSkills.map((skill) => (
            <span
              key={skill}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-brand-fg"
            >
              <span>{skill}</span>
              <button
                type="button"
                onClick={() => removeSkill(skill)}
                aria-label={`Hapus keahlian ${skill}`}
                className="rounded-full p-0.5 hover:bg-black/15"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </span>
          ))
        )}
      </div>

      {/* Custom skill text input + Add button */}
      <div className="flex gap-2">
        <input
          type="text"
          data-testid="skill-tag-input"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (hint) setHint('');
          }}
          onKeyDown={handleKeyDown}
          disabled={selectedSkills.length >= maxSkills}
          placeholder={
            selectedSkills.length >= maxSkills
              ? `Batas ${maxSkills} keahlian tercapai (hapus salah satu untuk mengganti)`
              : placeholder
          }
          className="flex-1 rounded-[var(--radius-md)] border border-line bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70"
        />
        <button
          type="button"
          onClick={() => addSkill(query)}
          disabled={!query.trim() || selectedSkills.length >= maxSkills}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-md)] bg-brand px-4 text-sm font-bold text-brand-fg hover:bg-brand-hover transition-colors whitespace-nowrap"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Tambah</span>
        </button>
      </div>

      {hint && <p className="text-xs font-semibold text-status-error-text">{hint}</p>}

      {/* Dynamic skill suggestions */}
      {selectedSkills.length < maxSkills && filteredPresets.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-muted">{recommendationLabel}</p>
          <div className="flex flex-wrap gap-1.5">
            {filteredPresets.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => addSkill(preset)}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-brand hover:bg-subtle transition-colors"
              >
                <Plus className="h-3 w-3 text-muted" aria-hidden="true" />
                <span>{preset}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
