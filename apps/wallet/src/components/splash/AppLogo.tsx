import { CSSProperties } from 'react';

import { APP_NAME } from '@minotaur-ergo/utils';

interface PropsType {
  style?: CSSProperties;
}

// The YOLO logo, a 256 px picture in the public folder.
const AppLogo = (props: PropsType) => (
  <img src="/yolo-logo.png" alt={APP_NAME} style={props.style} />
);

export default AppLogo;
