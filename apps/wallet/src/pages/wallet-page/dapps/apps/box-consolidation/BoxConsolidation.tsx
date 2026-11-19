import React, { useState } from 'react';

import { DAppPropsType, UnsignedGeneratedTx } from '@minotaur-ergo/types';
import { boxesToArrayBox } from '@minotaur-ergo/utils';
import {
  Button,
  Divider,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  SelectChangeEvent,
  Typography,
} from '@mui/material';

import { getReduced } from '@/action/tx';
import DisplayId from '@/components/display-id/DisplayId';
import LoadingPage from '@/components/loading-page/LoadingPage';

import { buildConsolidationTx } from './buildConsolidationTx';
import getColor from './getColor';
import OldestBoxAge from './OldestBoxAge';
import { CONSOLIDATE_AGE_YEARS } from './parameters';
import UnspentBoxesCount from './UnspentBoxesCount';
import useAddressBoxes from './useAddressBoxes';
import useAddresses from './useAddresses';

const BoxConsolidation = (props: DAppPropsType) => {
  const addresses = useAddresses(props);
  const [selectedAddress, setSelectedAddress] = useState(0);
  const state = useAddressBoxes(addresses.addresses, selectedAddress, props);
  const [generating, setGenerating] = useState(false);
  const handleChangeAddress = (event: SelectChangeEvent) => {
    const index = parseInt(event.target.value);
    if (!isNaN(index) && index >= 0 && index < addresses.addresses.length) {
      setSelectedAddress(index);
    }
  };
  const boxCountConsolidate = state.boxesCount >= 100;
  const ageConsolidate = state.oldestAge >= CONSOLIDATE_AGE_YEARS;
  const consolidate = boxCountConsolidate || ageConsolidate;
  const generateTransaction = () => {
    if (!generating) {
      setGenerating(true);
      props
        .getCoveringForErgAndToken(
          999999999000000000n,
          [],
          addresses.addresses[selectedAddress],
        )
        .then(async (covering) => {
          const tx = buildConsolidationTx(
            covering.boxes,
            addresses.addresses[selectedAddress],
            state.height,
          );
          // Reduce against the node's real context, not the fake one.
          const reduced = await getReduced(
            props.networkType,
            tx,
            boxesToArrayBox(covering.boxes),
          );
          const request: UnsignedGeneratedTx = {
            boxes: covering.boxes,
            tx: reduced,
          };
          props.signAndSendTx(request);
          setGenerating(false);
        })
        .catch((e) => {
          props.showNotification(`${e}`, 'error');
          setGenerating(false);
        });
    }
  };
  return (
    <React.Fragment>
      <FormControl sx={{ mb: 2 }}>
        <InputLabel>Address</InputLabel>
        <Select
          value={selectedAddress.toString()}
          onChange={handleChangeAddress}
        >
          {addresses.addresses.map((item, index) => (
            <MenuItem key={item} value={index.toString()}>
              <DisplayId id={item} />
            </MenuItem>
          ))}
        </Select>
      </FormControl>
      {addresses.loading || state.loading ? (
        <LoadingPage title="Loading address boxes" description="Please wait" />
      ) : state.boxesCount === 0 ? (
        <Typography>There is no boxes in this address</Typography>
      ) : (
        <React.Fragment>
          <UnspentBoxesCount
            consolidate={boxCountConsolidate}
            boxCount={state.boxesCount}
          />
          <OldestBoxAge age={state.oldestAge} consolidate={ageConsolidate} />
          <Divider />

          <Typography
            textAlign="center"
            fontSize="x-large"
            color={getColor(consolidate)}
            mt={3}
            mb={2}
          >
            {consolidate ? 'Consider consolidation' : 'You are fine!'}
          </Typography>
          <Typography
            textAlign="center"
            variant="body2"
            color="textSecondary"
            mb={3}
          >
            You can renew {state.boxesCount} box
            {state.boxesCount > 1 ? 'es' : ''}{' '}
            {consolidate ? '' : ', but it is not necessary.'}
          </Typography>
          <Button onClick={generateTransaction}>
            {/* {generating ? <Loading/> : undefined} */}
            Renew {state.boxesCount} box{state.boxesCount > 1 ? 'es' : ''}
          </Button>
        </React.Fragment>
      )}
    </React.Fragment>
  );
};

export default BoxConsolidation;
