import React, { useContext, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

import {
  ColdSigningRequestData,
  GlobalStateType,
  MAIN_NET_LABEL,
} from '@minotaur-ergo/types';
import { Inventory2Outlined } from '@mui/icons-material';
import { Alert, Button, IconButton } from '@mui/material';

import BackButton from '@/components/back-button/BackButton';
import LoadingPage from '@/components/loading-page/LoadingPage';
import SignButtonLabel from '@/components/sign-button-label/SignButtonLabel';
import { SelectableWalletContext } from '@/components/sign/context/SelectableWalletContext';
import { TxDataContext } from '@/components/sign/context/TxDataContext';
import TxSignContext from '@/components/sign/context/TxSignContext';
import TransactionBoxes from '@/components/sign/transaction-boxes/TransactionBoxes';
import CenterMessage from '@/components/state-message/CenterMessage';
import SvgIcon from '@/icons/SvgIcon';
import AppFrame from '@/layouts/AppFrame';
import SignTx from '@/pages/wallet-page/send/sign-tx/SignTx';

import {
  checkColdSignRequest,
  COLD_SIGN_CHAIN_WARNING,
} from './coldSignWallet';

interface ColdSigningRequestPropsType {
  scanned: string;
  close: () => unknown;
}

const ColdSigningRequestInternal = (props: ColdSigningRequestPropsType) => {
  const [loaded, setLoaded] = useState('');
  const [loading, setLoading] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [error, setError] = useState('');
  const walletContext = useContext(SelectableWalletContext);
  const [displayBoxes, setDisplayBoxes] = useState(false);
  const txSignContext = useContext(TxSignContext);
  const context = useContext(TxDataContext);
  const wallets = useSelector((state: GlobalStateType) => state.wallet.wallets);
  const networkConfig = useSelector(
    (state: GlobalStateType) => state.config.network,
  );
  const [nodeChecked, setNodeChecked] = useState(false);
  useEffect(() => {
    if (props.scanned !== loaded && !loading) {
      setLoading(true);
      setError('');
      const scanned = props.scanned;
      // Refuse a request without a YOLO sender address of one of the
      // wallets. Upstream also matched input addresses when the sender was
      // missing; an Ergo box re-encoded with the YOLO prefix would match.
      // The boxes must match the inputs and belong to the wallet, and when
      // the device is online with a node set, the inputs are checked on it.
      Promise.resolve()
        .then(() =>
          checkColdSignRequest(
            JSON.parse(scanned) as ColdSigningRequestData,
            wallets,
            navigator.onLine,
            (networkType) =>
              networkType === MAIN_NET_LABEL
                ? networkConfig.mainnet.node
                : networkConfig.testnet.node,
          ),
        )
        .then((found) => {
          if (found.wallet && found.reduced) {
            walletContext.setWallet(found.wallet);
            txSignContext.setReducedTx(found.reduced);
            txSignContext.setTx(found.reduced.unsigned_tx(), found.boxes);
            setNodeChecked(found.nodeChecked);
            setHasError(false);
          } else {
            setError(found.error);
            setHasError(true);
          }
        })
        .catch((exp) => {
          console.error(exp);
          setError('Invalid Data Scanned');
          setHasError(true);
        })
        .finally(() => {
          setLoaded(scanned);
          setLoading(false);
        });
    }
  }, [
    props.scanned,
    loaded,
    loading,
    txSignContext,
    wallets,
    walletContext,
    networkConfig,
  ]);
  if (loading || walletContext.wallet === undefined) {
    return <LoadingPage />;
  }
  return (
    <AppFrame
      title="Cold Signing Request"
      navigation={<BackButton onClick={props.close} />}
      actions={
        context.tx ? (
          <IconButton onClick={() => setDisplayBoxes(true)}>
            <Inventory2Outlined />
          </IconButton>
        ) : undefined
      }
      toolbar={
        context.tx &&
        walletContext.wallet &&
        error === '' &&
        txSignContext.signed === '' ? (
          <Button disabled={hasError} onClick={() => txSignContext.handle()}>
            <SignButtonLabel wallet={walletContext.wallet} />
          </Button>
        ) : undefined
      }
    >
      {error ? (
        <CenterMessage
          icon={
            <SvgIcon
              icon="warning"
              color="error"
              style={{ marginBottom: -8 }}
            />
          }
          color="error.dark"
          description={[error]}
        />
      ) : (
        <React.Fragment>
          {nodeChecked ? null : (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {COLD_SIGN_CHAIN_WARNING}
            </Alert>
          )}
          <SignTx
            wallet={walletContext.wallet}
            setHasError={setHasError}
            hideLoading={true}
          />
          <TransactionBoxes
            open={displayBoxes}
            handleClose={() => setDisplayBoxes(false)}
          />
        </React.Fragment>
      )}
    </AppFrame>
  );
};

export default ColdSigningRequestInternal;
