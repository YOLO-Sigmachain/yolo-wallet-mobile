import { useEffect, useRef, useState } from 'react';

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography,
} from '@mui/material';

import { setManualPasteHandler } from '@/utils/clipboard';

type Pending = {
  resolve: (text: string) => void;
  reject: (reason: Error) => void;
};

// Shown when the browser refuses to let the app read the clipboard. The user
// pastes into the box with the keyboard or the context menu.
const ManualPasteDialog = () => {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const pending = useRef<Pending | undefined>(undefined);

  useEffect(() => {
    setManualPasteHandler(
      () =>
        new Promise<string>((resolve, reject) => {
          pending.current?.reject(new Error('Paste cancelled'));
          pending.current = { resolve, reject };
          setText('');
          setOpen(true);
        }),
    );
    return () => setManualPasteHandler(undefined);
  }, []);

  const finish = (value: string | undefined) => {
    const current = pending.current;
    pending.current = undefined;
    setOpen(false);
    if (!current) return;
    if (value === undefined) current.reject(new Error('Paste cancelled'));
    else current.resolve(value);
  };

  return (
    <Dialog open={open} onClose={() => finish(undefined)} fullWidth>
      <DialogTitle>Paste here</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ mb: 2 }}>
          Your browser did not let the wallet read the clipboard. Paste the text
          into this box.
        </Typography>
        <TextField
          autoFocus
          fullWidth
          multiline
          minRows={3}
          maxRows={8}
          label="Pasted text"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={() => finish(undefined)}>Cancel</Button>
        <Button
          variant="contained"
          disabled={text.trim() === ''}
          onClick={() => finish(text.trim())}
        >
          Use this text
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ManualPasteDialog;
