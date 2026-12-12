import {
  ActionIcon,
  Box,
  Burger,
  Group,
  Menu,
  Title,
  Tooltip,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core';
import IconCheck from '@tabler/icons-react/icons/IconCheck';
import IconLanguage from '@tabler/icons-react/icons/IconLanguage';
import IconMoon from '@tabler/icons-react/icons/IconMoon';
import IconSun from '@tabler/icons-react/icons/IconSun';
import { LANGUAGES } from '../i18n';
import { useLayoutSettings, useLocale, useSettingsActions } from '../state/settingsContext';

export const AppHeader = ({ navOpened, onToggleNav }) => {
  const { locale, t } = useLocale();
  const { showHeaderThemeButton, showHeaderLanguageButton } = useLayoutSettings();
  const { setLocale } = useSettingsActions();
  const { setColorScheme } = useMantineColorScheme();
  const computedColorScheme = useComputedColorScheme('light');

  const toggleColorScheme = () => {
    setColorScheme(computedColorScheme === 'dark' ? 'light' : 'dark');
  };

  return (
    <Group h="100%" px="md" justify="space-between" wrap="nowrap">
      <Group gap="sm" wrap="nowrap">
        <Burger
          opened={navOpened}
          onClick={onToggleNav}
          hiddenFrom="sm"
          size="sm"
          aria-label={t.toggleNavigation}
        />
        <Title order={4}>{t.appName}</Title>
      </Group>

      {showHeaderThemeButton || showHeaderLanguageButton ? (
        <Group gap="xs" wrap="nowrap">
          {showHeaderThemeButton ? (
            <Tooltip label={t.themeStyle} withArrow>
              <ActionIcon
                variant="default"
                size="lg"
                aria-label={t.themeStyle}
                onClick={toggleColorScheme}
              >
                {computedColorScheme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
              </ActionIcon>
            </Tooltip>
          ) : null}

          {showHeaderLanguageButton ? (
            <Menu shadow="md" width={160} position="bottom-end">
              <Tooltip label={t.language} withArrow>
                <Box component="span" style={{ display: 'inline-flex' }}>
                  <Menu.Target>
                    <ActionIcon variant="default" size="lg" aria-label={t.language}>
                      <IconLanguage size={18} />
                    </ActionIcon>
                  </Menu.Target>
                </Box>
              </Tooltip>
              <Menu.Dropdown>
                {LANGUAGES.map((lang) => (
                  <Menu.Item
                    key={lang.code}
                    onClick={() => setLocale(lang.code)}
                    rightSection={locale === lang.code ? <IconCheck size={14} /> : null}
                  >
                    {lang.label}
                  </Menu.Item>
                ))}
              </Menu.Dropdown>
            </Menu>
          ) : null}
        </Group>
      ) : null}
    </Group>
  );
};
