import React from 'react';

import { STORAGE_RENT_PERIOD_BLOCKS } from '@minotaur-ergo/utils';
import { Typography } from '@mui/material';

import ConsolidateIndicator from './ConsolidateIndicator';
import { STORAGE_RENT_AGE_YEARS } from './parameters';

interface OldestBoxAgePropsType {
  age: number;
  consolidate: boolean;
}

const OldestBoxAge = (props: OldestBoxAgePropsType) => {
  return (
    <React.Fragment>
      <Typography variant="body2" color="textSecondary">
        Age of oldest box
      </Typography>
      <Typography mb={1}>
        <Typography component="span" fontSize="large">
          {props.age.toFixed(2)}
        </Typography>{' '}
        years
      </Typography>
      <ConsolidateIndicator consolidate={props.consolidate} />
      <Typography variant="body2" color="textSecondary" pl={4} mb={3}>
        Storage rent applies to boxes older than{' '}
        {STORAGE_RENT_PERIOD_BLOCKS.toLocaleString('en-US')} blocks, about{' '}
        {STORAGE_RENT_AGE_YEARS.toFixed(1)} years at 30 second blocks.
      </Typography>
    </React.Fragment>
  );
};

export default OldestBoxAge;
