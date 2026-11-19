import { MAIN_NET_LABEL, StateWallet } from '@minotaur-ergo/types';
import { getChain, PRICE_FEEDS_ENABLED, TICKER } from '@minotaur-ergo/utils';
import { Box, Card, CardContent, Typography } from '@mui/material';

import ErgAmountDisplay from '@/components/amounts-display/ErgAmount';
import BalanceDisplay from '@/components/balance-display/BalanceDisplay';
import { WalletTypeLabel } from '@/db/entities/Wallet';
import BalanceChart from '@/pages/wallets/components/BalanceChart';

interface WalletCardPropsType {
  wallet: StateWallet;
}

const WalletCard = (props: WalletCardPropsType) => {
  return (
    <Card
      sx={{
        mb: 3,
        mx: -1,
        position: 'relative',
        zIndex: 1,
        backgroundColor: 'transparent',
      }}
      elevation={3}
    >
      <Box
        sx={{
          position: 'absolute',
          zIndex: -1,
          width: '100%',
          height: '100%',
          backgroundColor: 'secondary.light',
        }}
      >
        <Box
          sx={{
            position: 'absolute',
            top: -220,
            right: -100,
            width: 280,
            height: 280,
            bgcolor: 'secondary.main',
            opacity: 0.25,
            borderRadius: '50%',
          }}
        />
        <Box
          sx={{
            position: 'absolute',
            bottom: -200,
            left: -100,
            width: 300,
            height: 300,
            bgcolor: 'secondary.main',
            opacity: 0.2,
            borderRadius: '50%',
          }}
        />
      </Box>
      <CardContent>
        <Box display="flex" alignItems="end">
          <Box flexGrow={1}>
            <Typography variant="body2" color="textSecondary">
              Current Balance
            </Typography>
          </Box>
          <Box>
            <Typography variant="body2" color="textSecondary" textAlign="right">
              {getChain(props.wallet.networkType).label}
            </Typography>
            <Typography variant="body2" color="textSecondary" textAlign="right">
              {WalletTypeLabel[props.wallet.type]}
            </Typography>
          </Box>
        </Box>
        <Box
          display="flex"
          alignItems="center"
          justifyContent="space-between"
          mt={1}
        >
          <Typography sx={{ fontSize: '2rem', fontWeight: 500 }}>
            <ErgAmountDisplay amount={BigInt(props.wallet.balance)} />
            <Typography
              component="span"
              color="text.secondary"
              style={{ fontSize: '1.4rem' }}
              ml={1}
            >
              {TICKER}
            </Typography>
          </Typography>
        </Box>
        <Typography color="text.secondary">
          <BalanceDisplay
            amount={BigInt(props.wallet.balance)}
            tokenBalances={props.wallet.tokens}
            networkType={props.wallet.networkType}
          />
        </Typography>
        <Box sx={{ height: 56 }} />
      </CardContent>
      {PRICE_FEEDS_ENABLED && props.wallet.networkType === MAIN_NET_LABEL ? (
        <BalanceChart walletId={props.wallet.id} />
      ) : null}
    </Card>
  );
};
export default WalletCard;
