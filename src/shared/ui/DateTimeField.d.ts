export type DateTimeFieldProps = {
  label: string;
  mode: 'date' | 'time';
  value: string;
  onChange: (next: string) => void;
  optional?: boolean;
};
export declare function DateTimeField(props: DateTimeFieldProps): import('react').ReactElement;
