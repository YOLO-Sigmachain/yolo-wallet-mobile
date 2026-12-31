import { useCallback, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import {
  BackendUrlGenerator,
  ConfigType,
  EXPLORER_NETWORK,
  GlobalStateType,
  MAIN_NET_LABEL,
  NETWORK_BACKEND,
  NODE_NETWORK,
} from '@minotaur-ergo/types';
import {
  DEFAULT_NETWORK_LABEL,
  EXPLORER_BACKEND_ENABLED,
  YOLO_NETWORKS,
} from '@minotaur-ergo/utils';
import { Box, Stack, Tab, Tabs } from '@mui/material';

import { ConfigDbAction } from '@/action/db';
import BackButtonRouter from '@/components/back-button/BackButtonRouter';
import NodeUrlWarning from '@/components/node-url-warning/NodeUrlWarning';
import SolitarySelectField from '@/components/solitary/SolitarySelectField';
import SolitaryTextField from '@/components/solitary/SolitaryTextField';
import AppFrame from '@/layouts/AppFrame';
import { setBackend, setExplorerUrl, setNodeUrl } from '@/store/reducer/config';

const NetworkSettings = () => {
  const [tab, setTab] = useState<string>(DEFAULT_NETWORK_LABEL);
  // YOLO has no explorer API, so only the node URL is shown.
  const backends = EXPLORER_BACKEND_ENABLED
    ? [EXPLORER_NETWORK, NODE_NETWORK]
    : [NODE_NETWORK];

  const dispatch = useDispatch();
  const activePinType = useSelector(
    (state: GlobalStateType) => state.config.pin.activePinType,
  );

  const config = useSelector((state: GlobalStateType) => state.config.network);
  const network = useMemo(
    () => (tab === MAIN_NET_LABEL ? config.mainnet : config.testnet),
    [config, tab],
  );
  const setUrl = useCallback(
    async (backend: string, url: string) => {
      await ConfigDbAction.getInstance().setConfig(
        BackendUrlGenerator(tab, backend),
        url,
        activePinType,
      );
      const dispatchFn = backend === NODE_NETWORK ? setNodeUrl : setExplorerUrl;
      dispatch(dispatchFn({ network: tab, url }));
    },
    [activePinType, dispatch, tab],
  );

  const setDataBackend = useCallback(
    async (backend: string) => {
      await ConfigDbAction.getInstance().setConfig(
        tab === MAIN_NET_LABEL
          ? ConfigType.MainnetBackend
          : ConfigType.TestnetBackend,
        backend,
        activePinType,
      );
      const backendValue =
        backend === EXPLORER_NETWORK
          ? NETWORK_BACKEND.EXPLORER
          : NETWORK_BACKEND.NODE;
      dispatch(setBackend({ backend: backendValue, network: tab }));
    },
    [activePinType, dispatch, tab],
  );
  return (
    <AppFrame title={`Network Settings`} navigation={<BackButtonRouter />}>
      <Box mx={2}>
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          variant="fullWidth"
          textColor="primary"
          indicatorColor="primary"
          sx={{
            'minHeight': 40,
            'mb': 2,
            'borderBottom': '1px solid',
            'borderColor': 'divider',
            '& .MuiTab-root': {
              flex: 1,
              textTransform: 'none',
              fontWeight: 500,
              fontSize: 15,
              leadingTrim: 'NONE',
              lineHeight: '16px',
              letterSpacing: '0.16px',
            },
          }}
          TabIndicatorProps={{
            sx: {
              height: 2,
              borderRadius: 2,
              bottom: 0,
            },
          }}
        >
          {YOLO_NETWORKS.map((item, index) => (
            <Tab
              key={item.label}
              tabIndex={index}
              value={item.label}
              label={item.displayName}
            />
          ))}
        </Tabs>
        <NodeUrlWarning networkType={tab} />
        <Stack spacing={2}>
          {backends.map((item) => (
            <SolitaryTextField
              key={item}
              value={item === NODE_NETWORK ? network.node : network.explorer}
              label={`${item} URL`}
              helperText={
                item === NODE_NETWORK
                  ? 'A YOLO node with extraIndex enabled.'
                  : undefined
              }
              onChange={(url) => setUrl(item, url)}
            />
          ))}
          {EXPLORER_BACKEND_ENABLED ? (
            <SolitarySelectField
              key={tab}
              label="Type"
              value={network.backend}
              options={[{ value: EXPLORER_NETWORK }, { value: NODE_NETWORK }]}
              onChange={setDataBackend}
            />
          ) : undefined}
        </Stack>
      </Box>
    </AppFrame>
  );
};

export default NetworkSettings;
