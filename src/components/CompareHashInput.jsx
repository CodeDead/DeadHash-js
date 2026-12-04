import { TextInput } from '@mantine/core';
import { useSettings } from '../state/settingsContext';
import { ContextMenuArea } from './ContextMenuArea';

export const CompareHashInput = ({ value, onChange }) => {
  const { t } = useSettings();

  const handlePaste = () => {
    navigator.clipboard.readText().then((text) => {
      onChange(text);
    });
  };

  return (
    <ContextMenuArea onCopy={() => navigator.clipboard.writeText(value)} onPaste={handlePaste}>
      <TextInput
        w="100%"
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
        placeholder={t.compareHash}
      />
    </ContextMenuArea>
  );
};
