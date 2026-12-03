import { useId, useState } from "react";

export interface EditableFieldProps {
  /** The saved value. */
  value: string;
  /** Accessible name of the input. */
  name: string;
  /** Returns the sentence to show when the draft is not acceptable, else null. */
  validate: (draft: string) => string | null;
  /** Called with a valid draft that differs from `value`. */
  onCommit: (draft: string) => void;
  /** `data-field` of the input (label, url, surah). */
  field: string;
  /** The config cannot be written (newer version): show, never edit. */
  readOnly?: boolean;
}

/**
 * A text input that saves on Enter or when it loses focus, never per keystroke (US-041-AC2).
 * An invalid draft shows its sentence inline and is not saved; the saved value is unchanged
 * (US-041-AC3, AC4, AC5). The draft is shown exactly as typed.
 */
export function EditableField({ value, name, validate, onCommit, field, readOnly = false }: EditableFieldProps) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [savedShown, setSavedShown] = useState(value);
  const errorId = useId();

  // The saved value changed elsewhere (for example Restore default list): show it.
  if (savedShown !== value) {
    setSavedShown(value);
    setDraft(value);
    setError(null);
  }

  const commit = () => {
    if (readOnly) return;
    if (draft === value) {
      setError(null);
      return;
    }
    const problem = validate(draft);
    setError(problem);
    if (problem === null) onCommit(draft);
  };

  return (
    <span className="field">
      <input
        className="field-input"
        data-field={field}
        aria-label={name}
        aria-invalid={error !== null}
        aria-describedby={error ? errorId : undefined}
        readOnly={readOnly}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
        }}
      />
      {error && (
        <span id={errorId} role="alert" className="field-error">
          {error}
        </span>
      )}
    </span>
  );
}
