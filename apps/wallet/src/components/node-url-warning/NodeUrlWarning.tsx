import { useSelector } from 'react-redux';

import { GlobalStateType, MAIN_NET_LABEL } from '@minotaur-ergo/types';
import { isPlaceholderUrl, YOLO_NETWORKS } from '@minotaur-ergo/utils';
import { Alert } from '@mui/material';

interface NodeUrlWarningPropsType {
  networkType: string;
}

// Shown while a network still uses the placeholder node URL. YOLO mainnet has
// no public node yet, so the user has to enter their own.
const NodeUrlWarning = (props: NodeUrlWarningPropsType) => {
  const network = useSelector((state: GlobalStateType) =>
    props.networkType === MAIN_NET_LABEL
      ? state.config.network.mainnet
      : state.config.network.testnet,
  );
  if (!isPlaceholderUrl(network.node)) return null;
  const name =
    YOLO_NETWORKS.find((item) => item.label === props.networkType)
      ?.displayName ?? props.networkType;
  return (
    <Alert severity="warning" sx={{ mb: 2 }}>
      No node is set for {name}. Enter the URL of a YOLO node with extraIndex
      enabled in Settings, Network Settings.
    </Alert>
  );
};

export default NodeUrlWarning;
