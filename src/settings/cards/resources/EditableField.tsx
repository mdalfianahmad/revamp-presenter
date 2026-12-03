import { useId, useState } from "react";

export interface EditableFieldProps {
  /** The saved value. */
  value: string;
  /** Accessible name of the input. */
  name: string;
  /** Returns a message when the draft is not acceptable. */
  validate: (draft: string) => string | null;
  /** Called with a validated draft that differs from `value`. */
  onCommit: (draft: string) => void;
  field: string;
}

/**
 * A text input that saves on Enter or when it loses focus, never per keystroke
 * (US-041-AC2). An invalid draft shows its message inline and is not saved; the saved value
 * stays as it was.
 */
export function EditableField({ value, name, validate, onCommit, field }: EditableFieldProps) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(value);
  const errorId = useId();

  // The saved value changed elsewhere (Restore default list): show it.
  if (shown !== value) {
    setShown(value);
    setDraft(value);
    setError(null);
  }

  const commit = () => {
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
