import { useSettings } from '../state/settingsContext';
import { AlertModal } from './AlertModal';
import { UpdateModal } from './UpdateModal';

export const UpdateCheckModals = ({ result, error, onClearResult, onClearError }) => {
  const { t } = useSettings();

  return (
    <>
      <UpdateModal update={result} onClose={onClearResult} />

      <AlertModal
        opened={Boolean(result && !result.updateAvailable)}
        title={t.noUpdatesTitle}
        message={t.noUpdatesMessage}
        onClose={onClearResult}
      />

      <AlertModal
        opened={Boolean(error)}
        title={t.errorTitle}
        message={error}
        onClose={onClearError}
      />
    </>
  );
};
