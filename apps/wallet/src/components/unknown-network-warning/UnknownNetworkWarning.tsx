import { useSelector } from 'react-redux';

import { GlobalStateType } from '@minotaur-ergo/types';
import { Alert } from '@mui/material';

// One banner for all stored wallets whose network is not a YOLO network.
// They are hidden from the wallet list; their data is kept.
const UnknownNetworkWarning = () => {
  const count = useSelector(
    (state: GlobalStateType) => state.wallet.unknownNetworkWallets,
  );
  if (!count) return null;
  return (
    <Alert severity="warning" sx={{ mb: 2 }}>
      {count === 1 ? '1 stored wallet is' : `${count} stored wallets are`} not
      on a YOLO network and {count === 1 ? 'is' : 'are'} hidden. Their data is
      kept on this device.
    </Alert>
  );
};

export default UnknownNetworkWarning;
