import React, { useState } from 'react';

import * as wasm from '@minotaur-ergo/ergo-lib';
import { StateWallet } from '@minotaur-ergo/types';
import { BLOCK_TIME_SECONDS, NodeIdentityError } from '@minotaur-ergo/utils';

import { sendSignedTx } from '@/action/tx';

import SuccessSend from '../success-send/SuccessSend';
import { StatusEnum } from './TxSignContext';
import TxSubmitContext from './TxSubmitContext';

interface TxSubmitContextHandlerPropsType {
  wallet: StateWallet;
  children: React.ReactNode;
  close?: () => unknown;
  status?: StatusEnum;
  setStatus?: (newStatus: StatusEnum) => unknown;
}

const TxSubmitContextHandler = (props: TxSubmitContextHandlerPropsType) => {
  const [txId, setTxId] = useState('');
  const [error, setError] = useState('');
  const [internalStatus, internalSetStatus] = useState<StatusEnum>(
    StatusEnum.WAITING,
  );
  const usedStatus = props.status ?? internalStatus;
  const usedSetStatus = props.setStatus ?? internalSetStatus;

  const submitTx = (signed: wasm.Transaction) => {
    usedSetStatus(StatusEnum.SENDING);
    // getChainStrict throws for an unknown network label; run it inside the
    // promise so the error is shown instead of escaping. sendSignedTx
    // refuses a node that is not a YOLO node.
    return Promise.resolve()
      .then(() => sendSignedTx(props.wallet.networkType, signed))
      .then(() => {
        usedSetStatus(StatusEnum.SENT);
        setTxId(signed.id().to_str());
      })
      .catch((err) => {
        if (err instanceof NodeIdentityError) {
          setError(err.message);
        } else if (err.response) {
          setError(err.response.data.reason);
        } else {
          setError('unknown error occurred. check application logs');
          console.log(err);
        }
        usedSetStatus(StatusEnum.ERROR);
      });
  };

  const close = () => {
    if (props.close) {
      props.close();
    }
    usedSetStatus(StatusEnum.WAITING);
  };

  return (
    <TxSubmitContext.Provider
      value={{
        submit: submitTx,
      }}
    >
      {props.children}
      <SuccessSend
        networkType={props.wallet.networkType}
        open={usedStatus === StatusEnum.SENT || usedStatus === StatusEnum.ERROR}
        id={txId}
        isSuccess={usedStatus === StatusEnum.SENT}
        msg={
          usedStatus === StatusEnum.SENT
            ? `It can take about ${BLOCK_TIME_SECONDS} seconds to mine your transaction. Also syncing your wallet may be slow.`
            : error
        }
        handleClose={close}
      />
    </TxSubmitContext.Provider>
  );
};

export default TxSubmitContextHandler;
