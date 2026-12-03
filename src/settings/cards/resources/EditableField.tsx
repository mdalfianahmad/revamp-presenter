// STUB (US-041 test-first rewrite): same exports, renders nothing.
export interface EditableFieldProps {
  value: string;
  name: string;
  validate: (draft: string) => string | null;
  onCommit: (draft: string) => void;
  field: string;
}

export function EditableField(_props: EditableFieldProps) {
  return null;
}
