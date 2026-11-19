import { CSSProperties } from 'react';

// The chain mark. YOLO uses a full-colour picture, so it is not tinted by the
// parent's fill colour the way the Ergo outline was.
const ErgoIcon = (props: { styles: CSSProperties }) => (
  <img src="/yolo-logo.png" alt="" style={props.styles} />
);

export default ErgoIcon;
