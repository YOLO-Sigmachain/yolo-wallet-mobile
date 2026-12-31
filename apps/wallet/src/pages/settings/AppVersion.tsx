import { APP_NAME } from '@minotaur-ergo/utils';
import { Box, Typography } from '@mui/material';

import { version } from '@/../package.json';
import AppLogo from '@/components/splash/AppLogo';

const AppVersion = () => {
  return (
    <Box mt={16} display="flex" flexDirection="column" alignItems="center">
      <AppLogo style={{ width: 64, marginBottom: -8 }} />
      <Typography variant="body2" textAlign="center">
        {APP_NAME} {version}
      </Typography>
    </Box>
  );
};

export default AppVersion;
