import { useSettings } from '../state/settingsContext';
import { AlertModal } from './AlertModal';
import { UpdateModal } from './UpdateModal';

export const UpdateCheckModals = ({ result, error, onClearResult, onClearError, onError }) => {
  const { t } = useSettings();
  const isUnsupportedPlatform = Boolean(result && result.platformSupported === false);

  return (
    <>
      <UpdateModal update={result} onClose={onClearResult} onError={onError} />

      <AlertModal
        opened={Boolean(result && !result.updateAvailable)}
        title={isUnsupportedPlatform ? t.noBuildAvailableTitle : t.noUpdatesTitle}
        message={isUnsupportedPlatform ? t.noBuildAvailableMessage : t.noUpdatesMessage}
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
